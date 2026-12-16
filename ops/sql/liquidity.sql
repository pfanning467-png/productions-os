-- Productions OS: SQL used to build the dashboard (SQLite dialect, runs in ops/build_data.py)
-- Each query is named with a "-- name:" header so the build script can run them one by one.

-- name: liquidity_by_pair
-- Seven-day demand vs capacity per language pair. Utilization over 0.85 means the
-- pair cannot absorb a demand spike without TAT slipping.
SELECT
    p.code                                        AS pair,
    p.producers                                   AS active_producers,
    p.capacity_per_day * 7                        AS capacity_7d,
    SUM(d.minutes)                                AS demand_7d,
    ROUND(SUM(d.minutes) * 1.0 / (p.capacity_per_day * 7), 3) AS utilization_7d,
    ROUND(MAX(d.minutes) * 1.0 / p.capacity_per_day, 3)       AS peak_day_utilization,
    SUM(CASE WHEN d.minutes > p.capacity_per_day * 0.85 THEN 1 ELSE 0 END) AS days_over_85
FROM pairs p
JOIN demand d ON d.pair = p.code
GROUP BY p.code
ORDER BY peak_day_utilization DESC;

-- name: exception_queue
-- Exception-based management: only what a human must look at today.
-- Anything scoring >= 96 is auto-delivered and never appears here.
SELECT
    pr.id, pr.client, pr.title, pr.pair, pr.qc_score,
    CASE WHEN pr.qc_score >= 85 THEN 'human_review' ELSE 'redispatch' END AS lane,
    pr.due_in_min,
    ROUND(pr.due_in_min / 60.0, 1)               AS hours_to_sla,
    c.tier                                       AS account_tier,
    (SELECT COUNT(*) FROM flags f WHERE f.project_id = pr.id) AS open_flags
FROM projects pr
JOIN clients c ON c.name = pr.client
WHERE pr.stage = 'qc' AND pr.qc_score < 96
ORDER BY (c.tier = 'Enterprise') DESC, pr.due_in_min ASC;

-- name: bench_for_surge
-- Bench and Tier-2 producers who could be invited into a pair that is running hot.
SELECT
    pp.pair, pd.id, pd.name, pd.tier, pd.first_pass_rate, pd.avg_tat_h, pd.utilization
FROM producers pd
JOIN producer_pairs pp ON pp.producer_id = pd.id
JOIN (
    SELECT p.code
    FROM pairs p JOIN demand d ON d.pair = p.code
    GROUP BY p.code
    HAVING MAX(d.minutes) * 1.0 / p.capacity_per_day > 0.85
) hot ON hot.code = pp.pair
WHERE pd.tier IN ('Bench', 'Tier 2') AND pd.available = 1
ORDER BY pp.pair, pd.first_pass_rate DESC;

-- name: producer_leaderboard
-- Telemetry that drives auto-tiering: first-pass QC approval, turnaround, on-time.
SELECT
    pd.id, pd.name, pd.role, pd.tier, pp.pair,
    pd.first_pass_rate, pd.avg_tat_h, pd.on_time_rate, pd.jobs_30d,
    ROUND(0.5 * pd.first_pass_rate + 0.3 * pd.on_time_rate
          + 0.2 * MAX(0, MIN(1, (48 - pd.avg_tat_h) / 36.0)), 3) AS reliability_score
FROM producers pd
JOIN producer_pairs pp ON pp.producer_id = pd.id
ORDER BY reliability_score DESC
LIMIT 15;

-- name: defects_by_pattern
-- Root-cause view: group QC flags by pattern rather than fixing them one by one.
SELECT
    f.pattern,
    COUNT(*)                         AS flags,
    COUNT(DISTINCT f.project_id)     AS projects,
    COUNT(DISTINCT pr.client)        AS clients,
    SUM(CASE WHEN f.severity = 'major' THEN 1 ELSE 0 END) AS major
FROM flags f
JOIN projects pr ON pr.id = f.project_id
GROUP BY f.pattern
ORDER BY flags DESC;
