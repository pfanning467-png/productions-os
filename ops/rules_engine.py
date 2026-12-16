"""
Productions OS rules engine.

Pure functions, no I/O, so they are easy to unit test and easy for Engineering to lift
into the production dispatch service. The web dashboard runs a line-for-line
JavaScript mirror of this file (web/src/lib/engine.js) and `npm run test:parity` checks that
both produce identical results on the sandbox data.
"""
from __future__ import annotations

import math
from collections import defaultdict


def rnd(x: float, n: int = 0):
    """Round half up, exactly like JavaScript's Math.round(x * 10**n) / 10**n.

    Python's round() uses banker's rounding, which would make the browser engine and
    this engine disagree on the last digit.
    """
    f = 10 ** n
    v = math.floor(x * f + 0.5) / f
    return int(v) if n == 0 else v

# --------------------------------------------------------------------------------------
# 1. Pre-air QC scoring and exception-only routing
# --------------------------------------------------------------------------------------

AUTO_DELIVER_AT = 96.0   # score >= this ships to the client with no human touch
HUMAN_REVIEW_AT = 85.0   # 85 <= score < 96 opens a timestamped review ticket
#                          score < 85 is re-dispatched to a producer

PENALTY = {
    "lipsync_per_ms_over": 1 / 30,   # every 30 ms of drift beyond tolerance costs 1 pt
    "lipsync_tolerance_ms": 40,
    "prosody_target": 97.0,
    "prosody_per_pt": 0.9,
    "phoneme_flag": 1.2,
    "lufs_tolerance_lu": 1.0,
    "lufs_per_lu": 2.0,
}


def qc_breakdown(p: dict) -> dict:
    """Return the penalty contributed by each automated check."""
    drift = p.get("lipsync_drift_ms")
    lip = 0.0
    if drift is not None:
        lip = max(0.0, drift - PENALTY["lipsync_tolerance_ms"]) * PENALTY["lipsync_per_ms_over"]
    pros = max(0.0, PENALTY["prosody_target"] - p["prosody"]) * PENALTY["prosody_per_pt"]
    phon = p["phoneme_flags"] * PENALTY["phoneme_flag"]
    lufs_dev = abs(p["lufs"] - p["lufs_target"])
    loud = max(0.0, lufs_dev - PENALTY["lufs_tolerance_lu"]) * PENALTY["lufs_per_lu"]
    return {"lipsync": rnd(lip, 2), "prosody": rnd(pros, 2),
            "phoneme": rnd(phon, 2), "loudness": rnd(loud, 2)}


def qc_score(p: dict) -> float:
    return rnd(max(0.0, 100.0 - sum(qc_breakdown(p).values())), 1)


def route(score: float, auto_at: float = AUTO_DELIVER_AT, review_at: float = HUMAN_REVIEW_AT) -> str:
    if score >= auto_at:
        return "auto_deliver"
    if score >= review_at:
        return "human_review"
    return "redispatch"


# --------------------------------------------------------------------------------------
# 2. Dispatch: match a project to the best available producer
# --------------------------------------------------------------------------------------

TIER_RANK = {"Bench": 1, "Tier 2": 2, "Tier 1": 3, "VIP": 4}
DISPATCH_WEIGHTS = {"quality": 0.30, "skill_fit": 0.25, "reliability": 0.20, "speed": 0.15, "capacity": 0.10}


def skill_fit(complexity: int, tier: str) -> float:
    """1.0 when the producer's tier covers the job's complexity.

    Under-qualified matches lose 0.35 per level of gap. Over-qualified matches lose a
    little (0.08 per level) because burning VIP hours on simple work hurts margin.
    """
    capability = TIER_RANK[tier] + 1          # Bench handles 2, VIP handles 5
    gap = complexity - capability
    if gap > 0:
        return max(0.0, 1 - 0.35 * gap)
    return max(0.0, 1 - 0.08 * (-gap))


def dispatch_score(project: dict, producer: dict, enterprise: bool) -> float | None:
    """Weighted 0-100 match score, or None if a hard rule excludes the producer."""
    if project["pair"] not in producer["pairs"]:
        return None
    if enterprise and TIER_RANK[producer["tier"]] < TIER_RANK["Tier 1"]:
        return None                                # enterprise accounts: Tier 1+ only
    hours_left = max(1.0, project["due_in_min"] / 60)
    parts = {
        "quality": producer["first_pass_rate"],
        "skill_fit": skill_fit(project["complexity"], producer["tier"]),
        "reliability": producer["on_time_rate"],
        "speed": max(0.0, min(1.0, 1 - producer["avg_tat_h"] / (hours_left * 1.5))),
        "capacity": 1 - producer["utilization"],
    }
    return rnd(100 * sum(DISPATCH_WEIGHTS[k] * v for k, v in parts.items()), 1)


def rank_producers(project: dict, producers: list[dict], enterprise: bool, top: int = 3) -> list[dict]:
    scored = []
    for pr in producers:
        s = dispatch_score(project, pr, enterprise)
        if s is not None:
            scored.append({"producer": pr["id"], "name": pr["name"], "tier": pr["tier"], "score": s})
    return sorted(scored, key=lambda r: (-r["score"], r["producer"]))[:top]


# --------------------------------------------------------------------------------------
# 3. Producer telemetry and auto-tiering
# --------------------------------------------------------------------------------------

def reliability_score(pr: dict) -> float:
    speed = max(0.0, min(1.0, (48 - pr["avg_tat_h"]) / 36))
    return rnd(0.5 * pr["first_pass_rate"] + 0.3 * pr["on_time_rate"] + 0.2 * speed, 3)


def auto_tier(pr: dict) -> str:
    s = reliability_score(pr)
    if s >= 0.90 and pr["jobs_30d"] >= 25:
        return "VIP"
    if s >= 0.86:
        return "Tier 1"
    if s >= 0.80:
        return "Tier 2"
    return "Bench"


def tier_change(pr: dict) -> str:
    new = auto_tier(pr)
    d = TIER_RANK[new] - TIER_RANK[pr["tier"]]
    return "promote" if d > 0 else "demote" if d < 0 else "hold"


# --------------------------------------------------------------------------------------
# 4. Supply / demand liquidity and surge triggers
# --------------------------------------------------------------------------------------

SURGE_AT = 0.85

SURGE_ACTIONS = {
    # capacity multiplier, days until effective, payout uplift on surge minutes
    "invite_bench":   {"label": "Auto-invite Bench Tier-2 freelancers", "days": 1, "uplift": 0.0},
    "assessment":     {"label": "Launch targeted micro-assessment",     "days": 4, "uplift": 0.0},
    "rush_bounty":    {"label": "Activate +15% Rush Bounty",            "days": 0, "uplift": 0.15},
}


def effective_capacity(pair: dict, actions: list[str]) -> list[float]:
    """Capacity per day for the next seven days after applying surge actions."""
    per_producer = pair["capacity_per_day"] / pair["producers"]
    caps = []
    for d in range(7):
        c = float(pair["capacity_per_day"])
        if "invite_bench" in actions and d >= 1:
            c += pair["bench_available"] * per_producer * 0.6   # bench ramps at 60% output
        if "assessment" in actions and d >= 4:
            c += 2 * per_producer * 0.8                          # two new passes, 80% output
        if "rush_bounty" in actions:
            c *= 1.12                                            # existing pool takes ~12% more
        caps.append(rnd(c, 1))
    return caps


def utilization(pair: dict, actions: list[str] | None = None) -> list[float]:
    caps = effective_capacity(pair, actions or [])
    return [rnd(dm / c, 3) for dm, c in zip(pair["demand_7d"], caps)]


def surge_status(pair: dict, actions: list[str] | None = None) -> dict:
    u = utilization(pair, actions)
    peak = max(u)
    deficit = sum(max(0.0, dm - c * SURGE_AT) for dm, c in zip(pair["demand_7d"], effective_capacity(pair, actions or [])))
    return {"pair": pair["pair"], "peak_utilization": peak,
            "days_over": sum(1 for x in u if x > SURGE_AT),
            "deficit_minutes": rnd(deficit),
            "status": "deficit" if peak > SURGE_AT else "watch" if peak > 0.75 else "ok"}


# --------------------------------------------------------------------------------------
# 5. Root-cause clustering of QC flags (pre-air error prevention)
# --------------------------------------------------------------------------------------

def cluster_defects(projects: list[dict], patterns: list[dict], fixed: set[str] | None = None) -> list[dict]:
    fixed = fixed or set()
    agg = defaultdict(lambda: {"flags": 0, "projects": set(), "minutes": 0.0, "clients": set()})
    for p in projects:
        seen = set()
        for f in p["flags"]:
            if f["pattern"] in fixed:
                continue
            a = agg[f["pattern"]]
            a["flags"] += 1
            if f["pattern"] not in seen:
                a["projects"].add(p["id"])
                a["minutes"] += p["minutes"]
                a["clients"].add(p["client"])
                seen.add(f["pattern"])
    out = []
    for pat in patterns:
        a = agg.get(pat["id"])
        if not a:
            continue
        out.append({"pattern": pat["id"], "name": pat["name"], "category": pat["category"],
                    "flags": a["flags"], "projects": len(a["projects"]),
                    "minutes": rnd(a["minutes"]), "clients": sorted(a["clients"])})
    return sorted(out, key=lambda r: (-r["flags"], r["pattern"]))


def apply_lexicon_fix(project: dict, pattern: str) -> dict:
    """Return a copy of the project as QC would re-score it after a global lexicon push."""
    kept = [f for f in project["flags"] if f["pattern"] != pattern]
    removed = len(project["flags"]) - len(kept)
    phon_removed = removed if pattern in ("PAT-ACR", "PAT-MED", "PAT-BRD", "PAT-NUM") else 0
    q = dict(project)
    q["flags"] = kept
    q["phoneme_flags"] = max(0, project["phoneme_flags"] - phon_removed)
    return q


# --------------------------------------------------------------------------------------
# 6. Threshold back-test (how much human QC does a routing policy need?)
# --------------------------------------------------------------------------------------

REVIEW_MIN_PER_FINISHED_MIN = 0.35   # targeted review: ~21 min of engineer time per finished hour
FULL_REVIEW_MIN_PER_FINISHED_MIN = 1.2  # baseline: a human listens to everything, plus notes


def backtest(history: list[dict], auto_at: float, review_at: float) -> dict:
    auto = review = redis = escaped = caught = 0
    review_minutes = 0.0
    total_minutes = 0.0
    for r in history:
        total_minutes += r["minutes"]
        lane = route(r["score"], auto_at, review_at)
        if lane == "auto_deliver":
            auto += 1
            escaped += r["defect"]
        elif lane == "human_review":
            review += 1
            review_minutes += r["minutes"]
            caught += r["defect"]
        else:
            redis += 1
            caught += r["defect"]
    n = len(history)
    human_h = review_minutes * REVIEW_MIN_PER_FINISHED_MIN / 60
    baseline_h = total_minutes * FULL_REVIEW_MIN_PER_FINISHED_MIN / 60
    return {
        "jobs": n,
        "auto_rate": rnd(auto / n, 4),
        "review_rate": rnd(review / n, 4),
        "redispatch_rate": rnd(redis / n, 4),
        "escaped_defects": escaped,
        "escape_rate_per_1k": rnd(1000 * escaped / max(1, auto), 2),
        "caught_defects": caught,
        "human_qc_hours": rnd(human_h, 1),
        "baseline_qc_hours": rnd(baseline_h, 1),
        "hours_saved_pct": rnd(1 - human_h / baseline_h, 4),
    }


def sigmoid(x: float) -> float:
    return 1 / (1 + math.exp(-x))
