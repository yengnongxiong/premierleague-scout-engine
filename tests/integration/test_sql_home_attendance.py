"""``home_attendance.sql`` checked against its pandas twin on a fixture-built warehouse."""

from pathlib import Path

import pandas as pd
import pytest

from scout.config import PROJECT_ROOT, Settings, load_config
from scout.db.build import build_warehouse
from scout.db.queries import home_attendance
from scout.db.session import make_engine
from tests.integration.test_build import _seed

CONFIG = load_config(PROJECT_ROOT / "config")


def pandas_twin(facts: pd.DataFrame, matches: pd.DataFrame, seasons: pd.DataFrame) -> pd.DataFrame:
    current = set(seasons.loc[seasons["is_current"].astype(bool), "season_id"])
    df = facts[(facts["source"] == "espn") & facts["attendance"].notna()].merge(
        matches[["match_id", "season_id"]], on="match_id"
    )
    df = df[df["season_id"].isin(current)]
    grouped = df.groupby("team_id")["attendance"]
    return pd.DataFrame({"average": grouped.mean(), "matches": grouped.size()}).reset_index()


def test_matches_pandas_twin(tmp_path: Path) -> None:
    settings = Settings(data_dir=tmp_path / "data", database_url=f"sqlite:///{tmp_path / 'w.db'}")
    _seed(settings.data_dir)
    build_warehouse(settings, CONFIG)
    engine = make_engine(settings.database_url)
    facts = pd.read_sql_table("fact_team_match", engine)
    matches = pd.read_sql_table("dim_match", engine)
    seasons = pd.read_sql_table("dim_season", engine)
    # Make the fixture's ESPN season current so the query has rows to aggregate.
    with engine.begin() as conn:
        conn.exec_driver_sql("UPDATE dim_season SET is_current = (season_id = '2025-26')")
    seasons["is_current"] = seasons["season_id"] == "2025-26"
    sql = home_attendance(engine)
    twin = pandas_twin(facts, matches, seasons)
    engine.dispose()
    assert len(twin) == 1  # only the one home crowd ESPN reported
    pd.testing.assert_frame_equal(
        sql[["team_id", "average", "matches"]].astype(float),
        twin[["team_id", "average", "matches"]].astype(float),
    )
    assert sql["as_of"].iloc[0] is not None
    assert twin["average"].iloc[0] == pytest.approx(52113)
