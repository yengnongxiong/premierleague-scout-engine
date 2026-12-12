import pandas as pd

from scout.engines.league_map import squad_values

PRECEDENCE = ["override", "transfermarkt", "transfermarkt_datasets"]


def _value(pid: int, source: str, eur: int, updated: str, stale: bool = False) -> dict[str, object]:
    return {
        "player_id": pid,
        "source": source,
        "value_eur": eur,
        "tm_last_updated": updated,
        "is_stale": stale,
        "fetched_at": "2026-12-01T00:00:00+00:00",
    }


def test_squad_value_sums_preferred_values_and_reports_coverage() -> None:
    profiles = pd.DataFrame({"player_id": [1, 2, 3, 4], "current_team_id": [10, 10, 10, 20]})
    values = pd.DataFrame(
        [
            _value(1, "transfermarkt", 50_000_000, "2026-11-01"),
            _value(1, "transfermarkt_datasets", 40_000_000, "2026-06-01", stale=True),
            _value(2, "transfermarkt_datasets", 10_000_000, "2026-06-01", stale=True),
        ]
    )
    out = squad_values(profiles, values, PRECEDENCE)
    club = out[10]
    # Live value beats the stale snapshot for player 1; player 3 has none and isn't guessed.
    assert club.total_eur == 60_000_000
    assert (club.players_valued, club.players, club.stale_players) == (2, 3, 1)
    assert club.oldest_tm_date == "2026-06-01"
    assert club.sources == ("transfermarkt", "transfermarkt_datasets")
    assert 20 not in out  # no valued players → no squad value, not zero
