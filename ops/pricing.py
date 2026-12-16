"""
Unit economics per finished audio minute, and the what-if rush-payout simulator.

Marketplace ops lives on the spread between what a client pays per finished minute
and what it costs to produce that minute: AI compute, producer payout, targeted human
review and QC rework. All prices are fictional sandbox values in EUR.
"""
from __future__ import annotations

import math


def rnd(x: float, n: int = 0):
    """Round half up, exactly like JavaScript's Math.round(x * 10**n) / 10**n.

    Python's round() uses banker's rounding, which would make the browser engine and
    this engine disagree on the last digit.
    """
    f = 10 ** n
    v = math.floor(x * f + 0.5) / f
    return int(v) if n == 0 else v

# AI compute cost per finished minute by content type (TTS / dubbing inference,
# alignment, automated QC passes). Fictional.
AI_COMPUTE = {"Dub": 0.42, "Podcast dub": 0.36, "Audiobook": 0.21, "Voice clone": 0.55, "E-learning": 0.24}

# Producer payout scales with how much human craft the format needs.
PAYOUT_FACTOR = {"Dub": 1.15, "Podcast dub": 1.0, "Audiobook": 0.80, "Voice clone": 1.35, "E-learning": 0.70}
PRICE_FACTOR = {"Dub": 1.20, "Podcast dub": 1.0, "Audiobook": 0.78, "Voice clone": 1.45, "E-learning": 0.72}

REVIEWER_COST_PER_HOUR = 38.0
REVIEW_MIN_PER_FINISHED_MIN = 0.35
REWORK_COST_SHARE = 0.55   # a re-dispatch costs ~55% of the original payout again

RUSH_SLA_H = 24.0
RUSH_PREMIUM = 0.45        # rush jobs bill +45%
TAT_ELASTICITY = 4.3       # rush-lane TAT falls exp(-4.3 * uplift)
MIN_TAT_H = 12.0


def waterfall(price: float, payout: float, content_type: str, review_rate: float, redispatch_rate: float) -> list[dict]:
    """Revenue to contribution margin for one finished minute."""
    rev = price * PRICE_FACTOR[content_type]
    ai = AI_COMPUTE[content_type]
    pay = payout * PAYOUT_FACTOR[content_type]
    review = review_rate * REVIEW_MIN_PER_FINISHED_MIN * REVIEWER_COST_PER_HOUR / 60
    rework = redispatch_rate * pay * REWORK_COST_SHARE
    margin = rev - ai - pay - review - rework
    return [
        {"step": "Client price", "value": rnd(rev, 3), "kind": "total"},
        {"step": "AI compute", "value": rnd(-ai, 3), "kind": "cost"},
        {"step": "Producer payout", "value": rnd(-pay, 3), "kind": "cost"},
        {"step": "Human QC review", "value": rnd(-review, 3), "kind": "cost"},
        {"step": "QC rework", "value": rnd(-rework, 3), "kind": "cost"},
        {"step": "Contribution", "value": rnd(margin, 3), "kind": "total"},
    ]


def rush_tat(base_tat_h: float, uplift: float) -> float:
    return rnd(max(MIN_TAT_H, base_tat_h * math.exp(-TAT_ELASTICITY * uplift)), 1)


def rush_served_share(tat_h: float) -> float:
    """Share of rush demand we can win: enterprise rush buyers need ~24h."""
    return 1 / (1 + math.exp((tat_h - RUSH_SLA_H) / 3))


def simulate(pair: dict, uplift: float, rush_share: float, review_rate: float = 0.22,
             redispatch_rate: float = 0.04, content_type: str = "Dub") -> dict:
    """Monthly P&L for a language pair's dubbing lane at a given rush payout uplift."""
    monthly = pair["capacity_per_day"] * 22
    std_min = monthly * (1 - rush_share)
    rush_demand = monthly * rush_share
    tat = rush_tat(pair["base_tat_h"], uplift)
    served = rush_served_share(tat)
    rush_min = rush_demand * served

    wf = waterfall(pair["price_per_min"], pair["payout_per_min"], content_type, review_rate, redispatch_rate)
    price = wf[0]["value"]
    unit_cost_ex_payout = -(wf[1]["value"] + wf[3]["value"] + wf[4]["value"])
    payout = -wf[2]["value"]

    revenue = std_min * price + rush_min * price * (1 + RUSH_PREMIUM)
    cost = (std_min + rush_min) * unit_cost_ex_payout + std_min * payout + rush_min * payout * (1 + uplift)
    rush_fees = rush_min * price * RUSH_PREMIUM
    return {
        "pair": pair["pair"], "uplift": uplift, "rush_tat_h": tat,
        "rush_served": rnd(served, 3), "rush_minutes": rnd(rush_min),
        "revenue": rnd(revenue), "cost": rnd(cost), "profit": rnd(revenue - cost),
        "net_margin": rnd((revenue - cost) / revenue, 4) if revenue else 0.0,
        "rush_fees": rnd(rush_fees),
    }


def compare(pair: dict, uplift: float, rush_share: float, **kw) -> dict:
    base = simulate(pair, 0.0, rush_share, **kw)
    new = simulate(pair, uplift, rush_share, **kw)
    return {"base": base, "scenario": new,
            "rush_fees_unlocked": new["rush_fees"] - base["rush_fees"],
            "profit_delta": new["profit"] - base["profit"]}
