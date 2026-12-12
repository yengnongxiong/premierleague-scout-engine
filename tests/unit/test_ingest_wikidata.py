import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pandas as pd
import pytest

from scout.config import PROJECT_ROOT, load_config
from scout.errors import DataValidationError
from scout.ingest.base import PoliteClient, RawSnapshot, SnapshotStore
from scout.ingest.wikidata import (
    SNAPSHOT,
    WikidataVenueAdapter,
    build_query,
    club_name,
    load_venue_overrides,
    parse_point,
)

FIXTURE = PROJECT_ROOT / "tests" / "fixtures" / "wikidata" / "synthetic_venues.json"
FETCHED_AT = datetime(2026, 12, 1, tzinfo=UTC)
CFG = load_config(PROJECT_ROOT / "config").settings.ingest
BASE = "https://wikidata.test/sparql"


def _snapshots(tmp_path: Path, payload: dict[str, Any] | None = None) -> list[RawSnapshot]:
    store = SnapshotStore(tmp_path, clock=lambda: FETCHED_AT)
    body = json.dumps(payload) if payload is not None else FIXTURE.read_text()
    return [store.write("wikidata", SNAPSHOT, body.encode())]


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("Arsenal F.C.", "Arsenal"),
        ("AFC Bournemouth", "Bournemouth"),
        ("Hull City A.F.C.", "Hull City"),
        ("Brighton & Hove Albion F.C.", "Brighton & Hove Albion"),
        ("Sunderland AFC", "Sunderland"),
    ],
)
def test_club_name_strips_legal_suffix(label: str, expected: str) -> None:
    assert club_name(label) == expected


def test_parse_point_is_lat_lon() -> None:
    assert parse_point("Point(-0.108333 51.555)") == (51.555, -0.108333)
    for bad in ("Point(1)", "LINESTRING(0 0, 1 1)", "Point(200 10)"):
        with pytest.raises(DataValidationError):
            parse_point(bad)


def test_query_lists_leagues_and_override_venues() -> None:
    query = build_query(["Q9448", "Q19510"], ["Q4961609"])
    assert "VALUES ?league { wd:Q9448 wd:Q19510 }" in query
    assert "UNION { VALUES ?venue { wd:Q4961609 } ?venue wdt:P625" in query
    assert "UNION" not in build_query(["Q9448"], [])
    with pytest.raises(DataValidationError):
        build_query(["Q9448 } DROP"], [])  # ids are checked before they reach SPARQL


def test_parse_one_row_per_club(tmp_path: Path) -> None:
    df = WikidataVenueAdapter(BASE, ["Q9448"]).parse(_snapshots(tmp_path))
    assert list(df["team_name"]) == ["Fixture Town", "Old Opponents", "Synthetic Rovers"]
    rovers = df.set_index("team_name").loc["Synthetic Rovers"]
    assert (rovers["lat"], rovers["lon"]) == (53.46, -2.29)
    assert rovers["capacity"] == 74000  # largest listed capacity (expansions)
    town = df.set_index("team_name").loc["Fixture Town"]
    assert town["stadium"] == "New Ground"  # preferred-rank statement wins
    assert pd.isna(town["capacity"])  # missing stays missing
    assert set(df["source"]) == {"wikidata"} and (df["fetched_at"] == FETCHED_AT).all()


def test_override_points_club_at_another_venue(tmp_path: Path) -> None:
    adapter = WikidataVenueAdapter(BASE, ["Q9448"], {"Old Opponents": "Q910005"})
    row = adapter.parse(_snapshots(tmp_path)).set_index("team_name").loc["Old Opponents"]
    assert (row["stadium"], row["wikidata_venue_id"], row["capacity"]) == (
        "Override Arena",
        "Q910005",
        20000,
    )
    missing = WikidataVenueAdapter(BASE, ["Q9448"], {"Old Opponents": "Q999"})
    with pytest.raises(DataValidationError, match="not returned"):
        missing.parse(_snapshots(tmp_path))


def test_schema_changed_fails(tmp_path: Path) -> None:
    adapter = WikidataVenueAdapter(BASE, ["Q9448"])
    with pytest.raises(DataValidationError, match="schema changed"):
        adapter.parse(_snapshots(tmp_path, {"head": {}, "rows": []}))
    broken = {"results": {"bindings": [{"venue": {"value": "Q1"}}]}}
    with pytest.raises(DataValidationError, match="schema changed"):
        adapter.parse(_snapshots(tmp_path, broken))


def test_overrides_file(tmp_path: Path) -> None:
    good = tmp_path / "venue_overrides.csv"
    good.write_text(
        "team_name,wikidata_venue_id,reason,date\nBrentford,Q4961609,moved,2026-12-12\n"
    )
    assert load_venue_overrides(good) == {"Brentford": "Q4961609"}
    bad = tmp_path / "bad.csv"
    bad.write_text("team_name,wikidata_venue_id,reason,date\nBrentford,Q4961609,,2026-12-12\n")
    with pytest.raises(DataValidationError):
        load_venue_overrides(bad)
    assert load_venue_overrides(PROJECT_ROOT / "data" / "overrides" / "venue_overrides.csv")


def test_fetch_is_one_request(tmp_path: Path) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, content=FIXTURE.read_bytes())

    store = SnapshotStore(tmp_path, clock=lambda: FETCHED_AT)
    adapter = WikidataVenueAdapter(BASE, ["Q9448"], {"Old Opponents": "Q910005"})
    with PoliteClient("wikidata", CFG, transport=httpx.MockTransport(handler)) as client:
        snaps = adapter.fetch(client, store)
    assert len(seen) == 1 and seen[0].url.params["format"] == "json"
    assert "wd:Q910005" in seen[0].url.params["query"]
    assert len(adapter.parse(snaps)) == 3
