-- Average home crowd per club this season (ESPN; the dashboard map's "population").
-- ESPN's attendance is stored on the home team's row only, so every row counted is a home
-- match; matches with an unknown crowd are left out of both the average and the count.
SELECT
    f.team_id,
    AVG(f.attendance) AS average,
    COUNT(*) AS matches,
    MAX(f.fetched_at) AS as_of
FROM fact_team_match AS f
JOIN dim_match AS m ON m.match_id = f.match_id
JOIN dim_season AS s ON s.season_id = m.season_id
WHERE f.source = 'espn' AND f.attendance IS NOT NULL AND s.is_current
GROUP BY f.team_id
ORDER BY f.team_id
