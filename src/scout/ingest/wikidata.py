"""Wikidata adapter: each club's home stadium, its coordinates and capacity.

The dashboard map places every club at its home ground (ADR-0003). None of the match-data
sources carry coordinates, so they come from Wikidata, the free, CC0 knowledge base, with
one SPARQL request: items whose league (P118) is one of the configured leagues, their home
venue (P115, statements without an end time, deprecated ones skipped) and the venue's
coordinates (P625) and capacity (P1083). Items that aren't clubs (a "2022-23 Manchester City
F.C. season" article) never match an FPL club name, so the build ignores them; filtering on
"instance of" instead would drop real clubs typed differently (Chelsea).

Wikidata can lag a move (it still lists Brentford at Griffin Park), so a committed
``data/overrides/venue_overrides.csv`` can point a club at another Wikidata venue, with a
reason. The coordinates still come from Wikidata, so every number keeps its receipt.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Mapping, Sequence
from pathlib import Path

import pandas as pd

from scout.errors import DataValidationError
from scout.ingest.base import PoliteClient, RawSnapshot, SnapshotStore, SourceAdapter

logger = logging.getLogger(__name__)

SOURCE = "wikidata"
SNAPSHOT = "venues.json"
_QID_RE = re.compile(r"^Q\d+$")
_POINT_RE = re.compile(r"^Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)$")
# Wikidata labels carry the legal suffix; other sources don't ("Arsenal F.C." / "Arsenal").
_CLUB_SUFFIX_RE = re.compile(r"(\s+(A\.?F\.?C\.?|F\.?C\.?))+$|^A\.?F\.?C\.?\s+")
_OVERRIDE_COLS = ("team_name", "wikidata_venue_id", "reason", "date")
_PREFERRED = "http://wikiba.se/ontology#PreferredRank"


def club_name(label: str) -> str:
    """``"Arsenal F.C."`` → ``"Arsenal"``, ``"AFC Bournemouth"`` → ``"Bournemouth"``."""
    return _CLUB_SUFFIX_RE.sub("", label.strip()).strip()


def parse_point(wkt: str) -> tuple[float, float]:
    """Wikidata's ``"Point(lon lat)"`` → ``(lat, lon)``.

    Raises:
        DataValidationError: If the text isn't a point or lies outside the globe.
    """
    match = _POINT_RE.match(wkt.strip())
    if match is None:
        raise DataValidationError(f"wikidata coordinate {wkt!r} is not a point")
    lon, lat = float(match.group(1)), float(match.group(2))
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        raise DataValidationError(f"wikidata coordinate {wkt!r} is out of range")
    return lat, lon


def load_venue_overrides(path: Path) -> dict[str, str]:
    """``data/overrides/venue_overrides.csv`` → ``club name → Wikidata venue id``.

    Raises:
        DataValidationError: On a missing column, an empty field or a malformed id.
    """
    frame = pd.read_csv(path, dtype=str, keep_default_na=False)
    missing = set(_OVERRIDE_COLS) - set(frame.columns)
    if missing:
        raise DataValidationError(f"{path.name} is missing columns {sorted(missing)}")
    out: dict[str, str] = {}
    for i, rec in enumerate(frame.to_dict(orient="records"), start=2):
        empty = [c for c in _OVERRIDE_COLS if not str(rec[c]).strip()]
        qid = str(rec["wikidata_venue_id"]).strip()
        if empty or not _QID_RE.match(qid):
            raise DataValidationError(f"{path.name} line {i}: empty {empty} or bad id {qid!r}")
        out[str(rec["team_name"]).strip()] = qid
    return out


def venue_overrides(overrides_dir: Path) -> dict[str, str]:
    """The committed venue overrides, or none if the file is absent."""
    path = overrides_dir / "venue_overrides.csv"
    return load_venue_overrides(path) if path.exists() else {}


def build_query(league_ids: Sequence[str], override_venue_ids: Sequence[str]) -> str:
    """The SPARQL query: league clubs' current venues, plus any override venues."""
    for qid in (*league_ids, *override_venue_ids):
        if not _QID_RE.match(qid):
            raise DataValidationError(f"{qid!r} is not a Wikidata id")
    leagues = " ".join(f"wd:{q}" for q in league_ids)
    extra = " ".join(f"wd:{q}" for q in override_venue_ids)
    # Each branch binds its own coordinates: a shared pattern after a UNION makes the
    # Wikidata planner time out.
    venue = "?venue wdt:P625 ?coord . OPTIONAL { ?venue wdt:P1083 ?capacity } "
    union = f" UNION {{ VALUES ?venue {{ {extra} }} {venue}}}" if extra else ""
    return (
        "SELECT ?club ?clubLabel ?venue ?venueLabel ?coord ?capacity ?rank WHERE { "
        f"{{ VALUES ?league {{ {leagues} }} "
        "?club wdt:P118 ?league ; p:P115 ?vst . "
        "?vst ps:P115 ?venue ; wikibase:rank ?rank . "
        "FILTER(?rank != wikibase:DeprecatedRank) "
        f"FILTER NOT EXISTS {{ ?vst pq:P582 ?end }} {venue}}}{union} "
        'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }'
    )


def _qid(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


class WikidataVenueAdapter(SourceAdapter):
    """Fetch and parse club home stadiums from Wikidata."""

    source = SOURCE

    def __init__(
        self,
        base_url: str,
        league_ids: Sequence[str],
        overrides: Mapping[str, str] | None = None,
    ) -> None:
        self.base_url = base_url
        self.league_ids = list(league_ids)
        self.overrides = dict(overrides or {})

    def fetch(self, client: PoliteClient, store: SnapshotStore) -> list[RawSnapshot]:
        """One SPARQL request, stored untouched."""
        query = build_query(self.league_ids, sorted(set(self.overrides.values())))
        body = client.get(self.base_url, params={"query": query, "format": "json"})
        return [store.write(SOURCE, SNAPSHOT, body)]

    def parse(self, snapshots: Sequence[RawSnapshot]) -> pd.DataFrame:
        """One row per club: its stadium, coordinates and capacity."""
        snap = next((s for s in snapshots if s.name == SNAPSHOT), None)
        if snap is None:
            raise DataValidationError("wikidata venues snapshot missing from this run")
        try:
            bindings = json.loads(snap.read_bytes())["results"]["bindings"]
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            raise DataValidationError("wikidata schema changed: no results.bindings") from exc
        venues: dict[str, dict[str, object]] = {}
        capacities: dict[str, int] = {}
        clubs: dict[str, list[tuple[bool, str, str]]] = {}
        try:
            for b in bindings:
                venue = _qid(b["venue"]["value"])
                lat, lon = parse_point(b["coord"]["value"])
                capacity = int(float(b["capacity"]["value"])) if "capacity" in b else None
                venues.setdefault(
                    venue, {"stadium": b["venueLabel"]["value"], "lat": lat, "lon": lon}
                )
                # Venues can list several capacities (expansions); the largest is the current.
                if capacity is not None:
                    capacities[venue] = max(capacity, capacities.get(venue, 0))
                if "club" in b:
                    name = club_name(b["clubLabel"]["value"])
                    preferred = b.get("rank", {}).get("value") == _PREFERRED
                    clubs.setdefault(name, []).append(
                        (not preferred, venue, _qid(b["club"]["value"]))
                    )
        except (KeyError, TypeError, ValueError) as exc:
            raise DataValidationError(f"wikidata schema changed: {exc!r}") from exc
        rows = []
        for name, options in sorted(clubs.items()):
            # Deterministic: preferred-rank statements first, then the lowest venue id.
            _, venue, club = min(options)
            if name in self.overrides:
                venue = self.overrides[name]
                if venue not in venues:
                    raise DataValidationError(f"override venue {venue} for {name} not returned")
            rows.append(
                {
                    "team_name": name,
                    "wikidata_club_id": club,
                    "wikidata_venue_id": venue,
                    **venues[venue],
                    "capacity": capacities.get(venue),
                    "source": SOURCE,
                    "fetched_at": snap.fetched_at,
                }
            )
        logger.info("wikidata venues parsed", extra={"rows": len(rows)})
        columns = [
            "team_name",
            "wikidata_club_id",
            "wikidata_venue_id",
            "stadium",
            "lat",
            "lon",
            "capacity",
            "source",
            "fetched_at",
        ]
        return pd.DataFrame(rows, columns=columns)
