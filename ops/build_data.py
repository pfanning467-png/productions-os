"""
Build the sandbox dataset the dashboard reads.

    python ops/build_data.py

1. Generates fictional seed data (ops/seed.py)
2. Scores and routes every project through the rules engine (ops/rules_engine.py)
3. Loads everything into an in-memory SQLite database and runs ops/sql/liquidity.sql
4. Runs the unit-economics model (ops/pricing.py)
5. Writes web/src/data/ops.json (the dashboard) and web/src/data/parity.json
   (fixtures the JavaScript engine is checked against)
"""
from __future__ import annotations

import json
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ops"))

import pricing  # noqa: E402
import rules_engine as re_  # noqa: E402
import seed  # noqa: E402


def load_sql_queries(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    parts = re.split(r"^-- name: (\w+)\s*$", text, flags=re.M)
    return {parts[i]: parts[i + 1].strip() for i in range(1, len(parts), 2)}


def to_sqlite(data: dict) -> sqlite3.Connection:
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE pairs (code TEXT PRIMARY KEY, label TEXT, producers INT, capacity_per_day INT,
                            base_tat_h REAL, price_per_min REAL, payout_per_min REAL);
        CREATE TABLE demand (pair TEXT, day INT, minutes INT);
        CREATE TABLE clients (name TEXT PRIMARY KEY, segment TEXT, tier TEXT);
        CREATE TABLE producers (id TEXT PRIMARY KEY, name TEXT, role TEXT, tier TEXT, first_pass_rate REAL,
                                avg_tat_h REAL, on_time_rate REAL, jobs_30d INT, utilization REAL, available INT);
        CREATE TABLE producer_pairs (producer_id TEXT, pair TEXT);
        CREATE TABLE projects (id TEXT PRIMARY KEY, client TEXT, title TEXT, pair TEXT, stage TEXT,
                               minutes REAL, due_in_min INT, qc_score REAL);
        CREATE TABLE flags (project_id TEXT, t REAL, pattern TEXT, severity TEXT);
    """)
    for p in data["pairs"]:
        db.execute("INSERT INTO pairs VALUES (?,?,?,?,?,?,?)",
                   (p["pair"], p["label"], p["producers"], p["capacity_per_day"], p["base_tat_h"],
                    p["price_per_min"], p["payout_per_min"]))
        for d, m in enumerate(p["demand_7d"]):
            db.execute("INSERT INTO demand VALUES (?,?,?)", (p["pair"], d, m))
    for c in data["clients"]:
        db.execute("INSERT INTO clients VALUES (?,?,?)", (c["name"], c["segment"], c["tier"]))
    for pr in data["producers"]:
        db.execute("INSERT INTO producers VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (pr["id"], pr["name"], pr["role"], pr["tier"], pr["first_pass_rate"], pr["avg_tat_h"],
                    pr["on_time_rate"], pr["jobs_30d"], pr["utilization"], int(pr["available"])))
        for pair in pr["pairs"]:
            db.execute("INSERT INTO producer_pairs VALUES (?,?)", (pr["id"], pair))
    for p in data["projects"]:
        db.execute("INSERT INTO projects VALUES (?,?,?,?,?,?,?,?)",
                   (p["id"], p["client"], p["title"], p["pair"], p["stage"], p["minutes"], p["due_in_min"],
                    p["qc_score"]))
        for f in p["flags"]:
            db.execute("INSERT INTO flags VALUES (?,?,?,?)", (p["id"], f["t"], f["pattern"], f["severity"]))
    return db


def main() -> None:
    data = seed.build()
    tiers = {c["name"]: c["tier"] for c in data["clients"]}

    for p in data["projects"]:
        p["qc_breakdown"] = re_.qc_breakdown(p)
        p["qc_score"] = re_.qc_score(p)
        p["lane"] = re_.route(p["qc_score"]) if p["stage"] == "qc" else None
        p["candidates"] = re_.rank_producers(p, data["producers"], tiers[p["client"]] == "Enterprise")

    for pr in data["producers"]:
        pr["reliability"] = re_.reliability_score(pr)
        pr["auto_tier"] = re_.auto_tier(pr)
        pr["tier_change"] = re_.tier_change(pr)

    for pair in data["pairs"]:
        pair["utilization_7d"] = re_.utilization(pair)
        pair["surge"] = re_.surge_status(pair)

    db = to_sqlite(data)
    queries = load_sql_queries(ROOT / "ops" / "sql" / "liquidity.sql")
    sql_results = {name: [dict(r) for r in db.execute(q).fetchall()] for name, q in queries.items()}

    backtest_default = re_.backtest(data["history"], re_.AUTO_DELIVER_AT, re_.HUMAN_REVIEW_AT)
    defects = re_.cluster_defects(data["projects"], data["patterns"])

    out = {
        "meta": {
            "snapshot": "Wednesday 09:00 (Dublin)",
            "disclaimer": "Sandbox data. All figures, volumes, prices and client activity are fictional.",
            "thresholds": {"auto": re_.AUTO_DELIVER_AT, "review": re_.HUMAN_REVIEW_AT, "surge": re_.SURGE_AT},
        },
        **{k: data[k] for k in ("producers", "projects", "pairs", "clients", "patterns", "lexicon_fixes")},
        "history": data["history"],
        "sql": sql_results,
        "backtest_default": backtest_default,
        "defects": defects,
    }
    dest = ROOT / "web" / "src" / "data"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "ops.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Parity fixtures: the JS engine must reproduce these exactly.
    sample = data["projects"][:12]
    ja = next(p for p in data["pairs"] if p["pair"] == "EN-JA")
    parity = {
        "qc": [{"id": p["id"], "score": p["qc_score"], "lane": re_.route(p["qc_score"])} for p in sample],
        "dispatch": [{"id": p["id"], "top": p["candidates"]} for p in sample],
        "tiers": [{"id": pr["id"], "reliability": pr["reliability"], "tier": pr["auto_tier"]} for pr in data["producers"]],
        "surge": [re_.surge_status(pr, ["invite_bench", "rush_bounty"]) for pr in data["pairs"]],
        "backtest": [re_.backtest(data["history"], a, r) for a, r in [(96, 85), (94, 88), (98, 80)]],
        "defects": defects,
        "pricing": [pricing.compare(ja, u, 0.35) for u in (0.0, 0.1, 0.18, 0.3)],
    }
    (dest / "parity.json").write_text(json.dumps(parity, ensure_ascii=False, indent=1), encoding="utf-8")

    queue = sql_results["exception_queue"]
    print(f"projects: {len(data['projects'])}  producers: {len(data['producers'])}  pairs: {len(data['pairs'])}")
    print(f"exception queue: {len(queue)}  defects patterns: {len(defects)}")
    print(f"backtest @96/85: auto {backtest_default['auto_rate']:.1%}, human QC hours saved "
          f"{backtest_default['hours_saved_pct']:.1%}, escaped {backtest_default['escaped_defects']}")
    for name in ("liquidity_by_pair",):
        for r in sql_results[name][:5]:
            print("  ", r)
    jac = pricing.compare(ja, 0.18, 0.35)
    print("JA +18%:", jac)


if __name__ == "__main__":
    main()
