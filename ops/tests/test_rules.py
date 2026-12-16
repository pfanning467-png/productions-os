"""Unit tests for the rules engine and pricing model.  Run: python -m unittest discover ops/tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pricing  # noqa: E402
import rules_engine as r  # noqa: E402
import seed  # noqa: E402

CLEAN = {"lipsync_drift_ms": 30, "prosody": 98.0, "phoneme_flags": 0, "lufs": -16.2, "lufs_target": -16.0}


class QcRouting(unittest.TestCase):
    def test_clean_render_auto_delivers(self):
        self.assertEqual(r.qc_score(CLEAN), 100.0)
        self.assertEqual(r.route(r.qc_score(CLEAN)), "auto_deliver")

    def test_band_edges(self):
        self.assertEqual(r.route(96.0), "auto_deliver")
        self.assertEqual(r.route(95.9), "human_review")
        self.assertEqual(r.route(85.0), "human_review")
        self.assertEqual(r.route(84.9), "redispatch")

    def test_each_check_costs_points(self):
        for key, val in [("lipsync_drift_ms", 250), ("prosody", 90), ("phoneme_flags", 4), ("lufs", -20)]:
            with self.subTest(key=key):
                self.assertLess(r.qc_score({**CLEAN, key: val}), 100)

    def test_no_lipsync_penalty_for_audiobooks(self):
        self.assertEqual(r.qc_breakdown({**CLEAN, "lipsync_drift_ms": None})["lipsync"], 0)


class Dispatch(unittest.TestCase):
    PROJECT = {"pair": "EN-DE", "complexity": 4, "due_in_min": 600}

    def producer(self, **kw):
        base = {"id": "P", "name": "x", "pairs": ["EN-DE"], "tier": "Tier 1", "first_pass_rate": 0.95,
                "on_time_rate": 0.95, "avg_tat_h": 12, "utilization": 0.5}
        return {**base, **kw}

    def test_language_is_a_hard_rule(self):
        self.assertIsNone(r.dispatch_score(self.PROJECT, self.producer(pairs=["EN-FR"]), False))

    def test_enterprise_needs_tier1(self):
        self.assertIsNone(r.dispatch_score(self.PROJECT, self.producer(tier="Tier 2"), True))
        self.assertIsNotNone(r.dispatch_score(self.PROJECT, self.producer(tier="Tier 2"), False))

    def test_better_first_pass_rate_ranks_higher(self):
        a = r.dispatch_score(self.PROJECT, self.producer(first_pass_rate=0.97), False)
        b = r.dispatch_score(self.PROJECT, self.producer(first_pass_rate=0.80), False)
        self.assertGreater(a, b)

    def test_underqualified_penalised_more_than_overqualified(self):
        self.assertLess(r.skill_fit(5, "Bench"), r.skill_fit(1, "VIP"))


class Tiering(unittest.TestCase):
    def test_top_performer_promoted_to_vip(self):
        pr = {"tier": "Tier 1", "first_pass_rate": 0.98, "on_time_rate": 0.98, "avg_tat_h": 12, "jobs_30d": 30}
        self.assertEqual(r.auto_tier(pr), "VIP")
        self.assertEqual(r.tier_change(pr), "promote")

    def test_vip_needs_volume(self):
        pr = {"tier": "Tier 1", "first_pass_rate": 0.98, "on_time_rate": 0.98, "avg_tat_h": 12, "jobs_30d": 5}
        self.assertEqual(r.auto_tier(pr), "Tier 1")


class Liquidity(unittest.TestCase):
    PAIR = {"pair": "EN-DE", "producers": 8, "capacity_per_day": 340, "bench_available": 3,
            "demand_7d": [300, 330, 360, 350, 340, 280, 280]}

    def test_surge_detected(self):
        self.assertEqual(r.surge_status(self.PAIR)["status"], "deficit")

    def test_actions_relieve_surge(self):
        before = r.surge_status(self.PAIR)["peak_utilization"]
        after = r.surge_status(self.PAIR, ["invite_bench", "rush_bounty"])["peak_utilization"]
        self.assertLess(after, before)


class Backtest(unittest.TestCase):
    def test_stricter_auto_threshold_means_more_human_hours_fewer_escapes(self):
        hist = seed.build()["history"]
        loose, strict = r.backtest(hist, 92, 85), r.backtest(hist, 98, 85)
        self.assertGreater(strict["human_qc_hours"], loose["human_qc_hours"])
        self.assertLessEqual(strict["escaped_defects"], loose["escaped_defects"])


class Pricing(unittest.TestCase):
    PAIR = {"pair": "EN-JA", "capacity_per_day": 190, "base_tat_h": 48, "price_per_min": 8.9, "payout_per_min": 3.4}

    def test_rush_uplift_cuts_tat(self):
        self.assertEqual(pricing.rush_tat(48, 0), 48)
        self.assertLess(pricing.rush_tat(48, 0.18), 24)

    def test_waterfall_adds_up(self):
        wf = pricing.waterfall(8.9, 3.4, "Dub", 0.2, 0.05)
        self.assertAlmostEqual(sum(s["value"] for s in wf[:-1]), wf[-1]["value"], places=2)

    def test_scenario_unlocks_rush_fees(self):
        c = pricing.compare(self.PAIR, 0.18, 0.35)
        self.assertGreater(c["rush_fees_unlocked"], 0)


if __name__ == "__main__":
    unittest.main()
