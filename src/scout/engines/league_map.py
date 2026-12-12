"""League map: one summary per current club for the dashboard's UK map (ADR-0003).

The map is a new view over facts the engine already has, so nothing here is new maths:
the stadium (Wikidata), colour and home crowds (ESPN), the league table (FPL results,
``standings.sql``), team KPIs with league percentiles (``team_needs``), the summed
Transfermarkt estimated market value of the players a club has used this season, and the
club's top need from ``diagnose``. Every number keeps its source and as-of date, and a
missing fact stays ``None`` (CLAUDE.md rules 2-3).
"""

from __future__ import annotations

from collections.abc import Hashable
from dataclasses import dataclass
from typing import Any

import pandas as pd
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from scout.config import AppConfig
from scout.db.models import DimMatch, DimTeam, TeamVenue
from scout.db.queries import (
    home_attendance,
    iso_timestamp,
    latest_market_values,
    player_profiles,
    standings,
)
from scout.engines.diagnosis import SeasonContext, diagnose
from scout.engines.recommend import preferred_market_value
from scout.engines.team_needs import team_kpi_values, team_percentiles, team_totals

FPL = "fpl"
ESPN = "espn"


@dataclass(frozen=True)
class Venue:
    """Home stadium (Wikidata)."""

    stadium: str
    lat: float
    lon: float
    capacity: int | None
    source: str
    as_of: str | None


@dataclass(frozen=True)
class TableRow:
    """League table position from scored matches (FPL results)."""

    position: int
    played: int
    points: int
    goals_for: int
    goals_against: int
    goal_difference: int
    source: str
    as_of: str | None


@dataclass(frozen=True)
class Crowd:
    """Average home attendance this season (ESPN)."""

    average: float
    matches: int
    source: str
    as_of: str | None


@dataclass(frozen=True)
class MapKpi:
    """A team KPI with its league percentile (0-100, higher always better)."""

    kpi: str
    label: str
    value: float
    percentile: float
    n_peers: int
    higher_is_better: bool
    matches: int
    source: str
    as_of: str | None


@dataclass(frozen=True)
class SquadValue:
    """Summed Transfermarkt estimated market value of the players used this season.

    ``players_valued`` of ``players`` have a value; the total covers only those, so the UI
    shows the coverage next to it. ``oldest_tm_date`` is the oldest Transfermarkt as-of
    date in the sum.
    """

    total_eur: int
    players_valued: int
    players: int
    stale_players: int
    oldest_tm_date: str | None
    sources: tuple[str, ...]


@dataclass(frozen=True)
class TopNeed:
    """The club's highest-ranked position-group need."""

    need_id: str
    position_group: str
    severity: float


@dataclass(frozen=True)
class ClubOnMap:
    """Everything the map shows for one club."""

    team_id: int
    name: str
    short_name: str | None
    color: str | None
    venue: Venue | None
    table: TableRow | None
    crowd: Crowd | None
    kpis: list[MapKpi]
    squad_value: SquadValue | None
    top_need: TopNeed | None


def _records(frame: pd.DataFrame) -> dict[int, dict[Hashable, Any]]:
    return {int(r["team_id"]): r for r in frame.to_dict(orient="records")}


def squad_values(
    profiles: pd.DataFrame, values: pd.DataFrame, precedence: list[str]
) -> dict[int, SquadValue]:
    """Sum each club's players' preferred valuations (config precedence, PRD §8.9).

    Args:
        profiles: ``player_profiles`` rows (current club = club of the latest match).
        values: ``latest_market_values`` rows (newest valuation per player and source).
        precedence: Source order, e.g. override, live, stale snapshot.
    """
    by_player: dict[int, list[dict[Hashable, Any]]] = {}
    for r in values.to_dict(orient="records"):
        by_player.setdefault(int(r["player_id"]), []).append(r)
    out: dict[int, SquadValue] = {}
    for team_id, squad in profiles.groupby("current_team_id"):
        picked = [
            mv
            for pid in squad["player_id"]
            if (mv := preferred_market_value(by_player.get(int(pid), []), precedence)) is not None
        ]
        if not picked:
            continue
        dates = [str(mv.tm_last_updated) for mv in picked if mv.tm_last_updated is not None]
        out[int(str(team_id))] = SquadValue(
            total_eur=sum(mv.value_eur for mv in picked),
            players_valued=len(picked),
            players=len(squad),
            stale_players=sum(mv.is_stale for mv in picked),
            oldest_tm_date=min(dates) if dates else None,
            sources=tuple(sorted({mv.source for mv in picked})),
        )
    return out


def club_kpis(engine: Engine, config: AppConfig, season: SeasonContext) -> dict[int, list[MapKpi]]:
    """Blended team KPIs with league percentiles, as the diagnosis computes them."""
    team_kpis = config.kpis.team_kpis
    totals = team_totals(engine, [k.source for k in team_kpis.values()])
    if totals.empty:
        return {}
    method = config.settings.methodology
    values = team_kpi_values(
        totals,
        team_kpis,
        current=season.current,
        previous=season.previous,
        lam=method.blend_lambda,
        prev_minutes_cap=method.prev_season_minutes_cap,
    )
    ranked = team_percentiles(values, list(season.team_names), team_kpis)
    out: dict[int, list[MapKpi]] = {}
    for r in ranked.sort_values(["team_id", "kpi"]).to_dict(orient="records"):
        kpi = team_kpis[str(r["kpi"])]
        out.setdefault(int(r["team_id"]), []).append(
            MapKpi(
                kpi=str(r["kpi"]),
                label=kpi.label,
                value=float(r["value"]),
                percentile=float(r["percentile"]),
                n_peers=int(r["n_peers"]),
                higher_is_better=kpi.higher_is_better,
                matches=int(r["matches"]),
                source=str(r["source"]),
                as_of=iso_timestamp(r["as_of"]),
            )
        )
    return out


def _table(engine: Engine, season: SeasonContext, results_as_of: str | None) -> dict[int, TableRow]:
    return {
        team: TableRow(
            position=int(r["position"]),
            played=int(r["played"]),
            points=int(r["points"]),
            goals_for=int(r["goals_for"]),
            goals_against=int(r["goals_against"]),
            goal_difference=int(r["goal_difference"]),
            source=FPL,
            as_of=results_as_of,
        )
        for team, r in _records(standings(engine, season.current)).items()
    }


def _last_result(session: Session, season: SeasonContext) -> str | None:
    kickoff = session.scalar(
        select(DimMatch.kickoff)
        .where(DimMatch.season_id == season.current, DimMatch.home_score.is_not(None))
        .order_by(DimMatch.kickoff.desc())
        .limit(1)
    )
    return iso_timestamp(kickoff)


def league_map(engine: Engine, config: AppConfig, season: SeasonContext) -> list[ClubOnMap]:
    """One entry per current club, alphabetically."""
    with Session(engine) as session:
        teams = session.scalars(
            select(DimTeam).where(DimTeam.team_id.in_(list(season.team_names)))
        ).all()
        venues = {
            v.team_id: Venue(
                stadium=v.stadium,
                lat=v.lat,
                lon=v.lon,
                capacity=v.capacity,
                source=v.source,
                as_of=iso_timestamp(v.fetched_at),
            )
            for v in session.scalars(select(TeamVenue))
        }
        results_as_of = _last_result(session, season)
    table = _table(engine, season, results_as_of)
    crowds = {
        team: Crowd(
            average=float(r["average"]),
            matches=int(r["matches"]),
            source=ESPN,
            as_of=iso_timestamp(r["as_of"]),
        )
        for team, r in _records(home_attendance(engine)).items()
    }
    kpis = club_kpis(engine, config, season)
    values = squad_values(
        player_profiles(engine),
        latest_market_values(engine),
        list(config.settings.recommend.market_value_precedence),
    )
    out: list[ClubOnMap] = []
    for team in sorted(teams, key=lambda t: t.name):
        needs = [n for n in diagnose(engine, team.team_id, config).needs if n.severity is not None]
        top = needs[0] if needs else None
        out.append(
            ClubOnMap(
                team_id=team.team_id,
                name=team.name,
                short_name=team.short_name,
                color=team.color,
                venue=venues.get(team.team_id),
                table=table.get(team.team_id),
                crowd=crowds.get(team.team_id),
                kpis=kpis.get(team.team_id, []),
                squad_value=values.get(team.team_id),
                top_need=TopNeed(top.need_id, top.position_group, float(top.severity))
                if top is not None and top.severity is not None
                else None,
            )
        )
    return out
