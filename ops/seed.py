"""
Deterministic sandbox data for Productions OS.

ALL DATA IS FICTIONAL. Client names are used purely as illustrative examples of the
kind of creators, publishers and broadcasters a managed audio marketplace serves.
No figure here reflects a real customer, contract, volume or price.

Every number is generated from a fixed seed so the dashboard, the SQL queries and
the unit tests always agree.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field, asdict

from rules_engine import auto_tier

SEED = 11
rng = random.Random(SEED)

# --------------------------------------------------------------------------------------
# Reference tables
# --------------------------------------------------------------------------------------

# code, label, producers, finished-min capacity / day, base TAT (h),
# client price / finished min (EUR), base producer payout / finished min (EUR)
LANGUAGE_PAIRS = [
    ("EN-ES",    "English → Spanish",        14, 610, 30, 6.40, 2.10),
    ("EN-PT-BR", "English → Portuguese (BR)", 9, 380, 34, 6.20, 1.95),
    ("EN-DE",    "English → German",          8, 340, 36, 7.10, 2.55),
    ("EN-FR",    "English → French",         10, 430, 32, 6.90, 2.35),
    ("EN-IT",    "English → Italian",         7, 300, 34, 6.80, 2.30),
    ("EN-JA",    "English → Japanese",        5, 190, 48, 8.90, 3.40),
    ("EN-PL",    "English → Polish",          6, 260, 30, 5.90, 1.80),
    ("EN-HI",    "English → Hindi",           7, 320, 28, 4.90, 1.35),
    ("EN-KO",    "English → Korean",          4, 170, 44, 8.40, 3.10),
    ("EN-ZH",    "English → Mandarin",        5, 220, 40, 7.60, 2.70),
    ("EN-AR",    "English → Arabic",          4, 160, 42, 7.20, 2.60),
    ("EN-NL",    "English → Dutch",           4, 180, 32, 6.70, 2.30),
    ("EN-TR",    "English → Turkish",         3, 140, 36, 5.80, 1.85),
    ("EN-SV",    "English → Swedish",         3, 120, 34, 7.00, 2.45),
    ("ES-EN",    "Spanish → English",         6, 270, 28, 6.10, 2.00),
    ("DE-EN",    "German → English",          4, 170, 30, 6.30, 2.10),
]

# Demand shocks the morning brief talks about (multiplier on 7-day demand).
DEMAND_SHOCKS = {
    "EN-PT-BR": 1.34,  # creator dubbing spike overnight
    "EN-DE": 1.41,     # German audiobook catalogue wave
    "EN-JA": 1.18,     # anime/creator rush orders
}

# Illustrative accounts only (see module docstring). Kept in one list so they are
# trivially swappable.
CLIENTS = [
    # name, segment, tier
    ("Lex Fridman Podcast", "Creator", "Enterprise"),
    ("Headspace", "Publisher", "Enterprise"),
    ("Mediaset", "Broadcaster", "Enterprise"),
    ("RTÉ", "Broadcaster", "Enterprise"),
    ("Storytel", "Publisher", "Enterprise"),
    ("Northlight Audiobooks", "Publisher", "Growth"),
    ("Kinetic Kids TV", "Broadcaster", "Growth"),
    ("Atlas Learning", "Publisher", "Growth"),
    ("Brightwave Studios", "Creator", "Growth"),
    ("Coastline Docs", "Creator", "Self-serve+"),
]

CONTENT_TYPES = ["Dub", "Audiobook", "Podcast dub", "Voice clone", "E-learning"]

# Root-cause patterns QC flags are grouped into.
DEFECT_PATTERNS = [
    ("PAT-ACR", "Tech acronyms read as words", "pronunciation",
     "Acronyms like SQL, GPU, API, LLM voiced as words instead of letters"),
    ("PAT-MED", "Medical terminology", "pronunciation",
     "Clinical terms (e.g. 'dyspnoea', 'tachycardia') stressed incorrectly"),
    ("PAT-BRD", "Brand & proper names", "pronunciation",
     "Client brand names and guest names not in the project lexicon"),
    ("PAT-NUM", "Numerals, dates & currency", "linguistic",
     "'1/2' read as 'one slash two', currency read in source-locale order"),
    ("PAT-LSD", "Lip-sync drift on fast cuts", "timing",
     "Dub segment overruns on-screen mouth movement after rapid edits"),
    ("PAT-PRS", "Flat prosody on emotional beats", "prosody",
     "Emotional peaks delivered at narration energy"),
    ("PAT-LUF", "Loudness out of spec", "technical",
     "Integrated loudness outside delivery spec (EBU R128 / -16 LUFS streaming)"),
]

# Lexicon entries the "push global pronunciation update" action applies.
LEXICON_FIXES = {
    "PAT-ACR": [("SQL", "ess-kew-ell"), ("GPU", "gee-pee-you"), ("API", "ay-pee-eye"), ("LLM", "ell-ell-em")],
    "PAT-MED": [("dyspnoea", "disp-NEE-uh"), ("tachycardia", "tack-ee-KAR-dee-uh")],
    "PAT-BRD": [("Fridman", "FREED-man"), ("Headspace", "HED-space"), ("Mediaset", "MEH-dee-ah-set")],
    "PAT-NUM": [("1/2", "one half"), ("€14k", "fourteen thousand euro")],
}

FIRST = ["Aoife", "Mateo", "Lucía", "Jonas", "Hana", "Bruno", "Kasia", "Arjun", "Min-jun", "Wei",
         "Layla", "Sven", "Elif", "Chiara", "Thiago", "Yuki", "Pierre", "Marta", "Ravi", "Noor",
         "Daan", "Ingrid", "Diego", "Sofia", "Tomasz", "Akira", "Camille", "Rafael", "Priya", "Lena",
         "Omar", "Beatriz", "Felix", "Ji-woo", "Nadia", "Paolo", "Zofia", "Kenji", "Isabel", "Emre"]
LAST = ["Byrne", "Silva", "Moreno", "Weber", "Sato", "Costa", "Nowak", "Mehta", "Park", "Chen",
        "Haddad", "Lind", "Yilmaz", "Romano", "Alves", "Tanaka", "Laurent", "Kowalska", "Iyer", "Saleh",
        "de Vries", "Berg", "Ruiz", "Ferreira", "Wójcik", "Mori", "Dubois", "Santos", "Rao", "Fischer"]

LANG_NAME = {code: label.split("→ ")[1] for code, label, *_ in LANGUAGE_PAIRS}

ROLES = ["Audio Engineer", "Linguist", "Voice Director"]

# --------------------------------------------------------------------------------------
# Records
# --------------------------------------------------------------------------------------


@dataclass
class Producer:
    id: str
    name: str
    role: str
    pairs: list[str]
    tier: str              # current tier before auto-tiering runs
    first_pass_rate: float  # share of deliveries approved by QC first time
    avg_tat_h: float
    on_time_rate: float
    jobs_30d: int
    utilization: float
    available: bool
    country: str


@dataclass
class Flag:
    t: float          # seconds into the asset
    pattern: str      # DEFECT_PATTERNS id
    severity: str     # minor | major
    detail: str
    source: str
    output: str
    fix: str


@dataclass
class Project:
    id: str
    client: str
    segment: str
    title: str
    content_type: str
    pair: str
    minutes: float
    due_in_min: int        # minutes from snapshot to SLA deadline
    stage: str             # in-production | qc | review | delivered
    producer: str | None
    complexity: int        # 1..5
    lipsync_drift_ms: float | None
    prosody: float         # 0..100 naturalness MOS-like
    phoneme_flags: int
    lufs: float
    lufs_target: float
    duration_s: int
    flags: list[Flag] = field(default_factory=list)


# --------------------------------------------------------------------------------------
# Generators
# --------------------------------------------------------------------------------------


def _producers() -> list[Producer]:
    out: list[Producer] = []
    countries = {"ES": "Spain", "PT-BR": "Brazil", "DE": "Germany", "FR": "France", "IT": "Italy",
                 "JA": "Japan", "PL": "Poland", "HI": "India", "KO": "Korea", "ZH": "Taiwan",
                 "AR": "UAE", "NL": "Netherlands", "TR": "Türkiye", "SV": "Sweden", "EN": "Ireland"}
    i = 0
    for code, _label, n, *_ in LANGUAGE_PAIRS:
        target = code.split("-", 1)[1]
        n_active = max(2, n // 2)
        n_bench = rng.randint(1, 2)
        for k in range(n_active + n_bench):
            i += 1
            bench = k >= n_active
            # latent skill drives telemetry; bench producers are newer / less proven
            skill = rng.uniform(0.25, 0.60) if bench else rng.betavariate(5, 2)
            fpr = round(min(0.99, 0.70 + 0.28 * skill + rng.uniform(-0.03, 0.03)), 3)
            tat = round(max(9.0, 40 - 24 * skill + rng.uniform(-4, 6)), 1)
            otr = round(min(0.995, 0.78 + 0.2 * skill + rng.uniform(-0.04, 0.03)), 3)
            jobs = int(8 + 30 * skill + rng.randint(0, 9))
            tier = "Tier 1" if skill > 0.78 else "Tier 2" if skill > 0.55 else "Bench"
            if skill > 0.9 and rng.random() < 0.5:
                tier = "VIP"
            # Current tier = what last quarter's telemetry earned (slightly different from today's)
            past = {"first_pass_rate": fpr - rng.gauss(0.004, 0.018), "on_time_rate": otr,
                    "avg_tat_h": tat + rng.gauss(0, 2.5), "jobs_30d": jobs}
            tier = auto_tier(past)
            if bench:
                tier = "Bench"
                jobs = rng.randint(3, 14)
            out.append(Producer(
                id=f"P-{i:03d}",
                name=f"{FIRST[i % len(FIRST)]} {LAST[(i * 7) % len(LAST)]}",
                role=ROLES[i % 3],
                pairs=[code],
                tier=tier,
                first_pass_rate=fpr,
                avg_tat_h=tat,
                on_time_rate=otr,
                jobs_30d=jobs,
                utilization=round(min(1.0, rng.uniform(0.45, 1.0) if tier != "Bench" else rng.uniform(0.05, 0.4)), 2),
                available=tier == "Bench" or rng.random() < 0.35,
                country=countries.get(target, "Remote"),
            ))
    return out


TITLES = {
    "Lex Fridman Podcast": ["Episode #455", "Episode #458", "Episode #461"],
    "Headspace": ["Sleep Stories Ch. 12–14", "Basics Course – Day 4", "Managing Anxiety Pack"],
    "Mediaset": ["Prime-time Drama S2E07", "Docuseries 'Mare Nostrum' E03"],
    "RTÉ": ["'Ireland's Edge' Nature Doc", "Six One News Explainer Clips"],
    "Storytel": ["Thriller 'Cold Harbour' Ch. 1–9", "Business Classic Abridged"],
    "Northlight Audiobooks": ["'The Salt Road' Ch. 20–28", "Cardiology for Nurses (Med)"],
    "Kinetic Kids TV": ["'Robo Rangers' E11", "'Robo Rangers' E12"],
    "Atlas Learning": ["Cloud Fundamentals Module 3", "GPU Programming 101"],
    "Brightwave Studios": ["Tech Review: Mobile Chips", "Creator Q&A Live Cut"],
    "Coastline Docs": ["'Deep Blue' Short Doc"],
}

SNIPPETS = {
    "PAT-ACR": ("We benchmarked the GPU against the SQL pipeline via the API.",
                "Comparamos la 'gpu' con el 'squel' a través de la 'api'."),
    "PAT-MED": ("Patients presenting with dyspnoea and tachycardia…",
                "Pacientes con 'dis-PNO-ea' y 'taqui-CAR-dia'…"),
    "PAT-BRD": ("I'm Lex Fridman, and this is the podcast.",
                "Soy Lex 'FRID-man', y este es el podcast."),
    "PAT-NUM": ("Add 1/2 a cup and it costs €14k a year.",
                "Añade 'uno barra dos' taza y cuesta 'catorce k euro' al año."),
    "PAT-LSD": ("[Fast cut – speaker turns to camera]",
                "Dub segment overruns mouth closure by 240 ms"),
    "PAT-PRS": ("'I never thought I'd see her again.'",
                "Delivered at narration energy (arousal −38% vs source)"),
    "PAT-LUF": ("Programme loudness",
                "Measured −19.4 LUFS integrated vs −16 target"),
}


def _flags(pattern_weights: dict[str, float], n: int, duration_s: int) -> list[Flag]:
    flags = []
    pats = list(pattern_weights)
    w = list(pattern_weights.values())
    for _ in range(n):
        p = rng.choices(pats, weights=w)[0]
        src, outp = SNIPPETS[p]
        fix = ", ".join(f"{a} → /{b}/" for a, b in LEXICON_FIXES.get(p, [])[:2]) or {
            "PAT-LSD": "Time-stretch segment −6% and re-align to shot boundary",
            "PAT-PRS": "Regenerate with higher style exaggeration on this line",
            "PAT-LUF": "Apply −16 LUFS normalisation pass, true-peak −1 dBTP",
        }[p]
        flags.append(Flag(
            t=round(rng.uniform(20, duration_s - 20), 1),
            pattern=p,
            severity="major" if p in ("PAT-LSD", "PAT-BRD") or rng.random() < 0.3 else "minor",
            detail=next(d for pid, _n, _c, d in DEFECT_PATTERNS if pid == p),
            source=src,
            output=outp,
            fix=fix,
        ))
    return sorted(flags, key=lambda f: f.t)


def _projects(producers: list[Producer]) -> list[Project]:
    out: list[Project] = []
    pid = 3100
    pair_codes = [p[0] for p in LANGUAGE_PAIRS]
    # Hand-placed hero projects the morning brief references.
    heroes = [
        ("Lex Fridman Podcast", "Episode #452 – Spanish Dub", "Podcast dub", "EN-ES", 168, 270, 4,
         {"PAT-BRD": 3, "PAT-LSD": 2, "PAT-ACR": 2}, 4),
        ("Headspace", "Sleep Stories Ch. 12–14", "Audiobook", "EN-PT-BR", 96, 410, 3,
         {"PAT-NUM": 1, "PAT-PRS": 2}, 2),
        ("Headspace", "Managing Anxiety Pack", "Audiobook", "EN-DE", 74, 520, 3,
         {"PAT-MED": 2, "PAT-PRS": 1}, 2),
        ("Northlight Audiobooks", "Cardiology for Nurses (Med)", "Audiobook", "EN-ES", 212, 940, 5,
         {"PAT-MED": 4, "PAT-ACR": 1}, 4),
        ("Atlas Learning", "GPU Programming 101", "E-learning", "EN-JA", 58, 180, 4,
         {"PAT-ACR": 4, "PAT-NUM": 1}, 4),
        ("Mediaset", "Prime-time Drama S2E07", "Dub", "EN-IT", 52, 1320, 4,
         {"PAT-LSD": 3, "PAT-PRS": 1}, 3),
    ]
    for client, title, ctype, pair, mins, due, cx, pw, nflags in heroes:
        pid += 1
        if "Dub" not in title:
            title = f"{title} – {LANG_NAME[pair]}"
        out.append(_mk_project(pid, client, title, ctype, pair, mins, due, cx, pw, nflags, producers, hero=True))

    for _ in range(34):
        pid += 1
        client, seg, _tier = rng.choice(CLIENTS)
        ctype = rng.choice(CONTENT_TYPES)
        pair = rng.choice(pair_codes)
        title = f"{rng.choice(TITLES[client])} – {LANG_NAME[pair]}"
        mins = round(rng.uniform(8, 180), 0)
        due = rng.randint(90, 4300)
        cx = rng.randint(1, 5)
        quality = rng.random()
        nflags = 0 if quality > 0.40 else rng.randint(1, 3) if quality > 0.12 else rng.randint(3, 6)
        weights = {p[0]: 1.0 for p in DEFECT_PATTERNS}
        if "GPU" in title or "Cloud" in title or "Tech" in title:
            weights["PAT-ACR"] = 6
        if "Med" in title or "Anxiety" in title:
            weights["PAT-MED"] = 6
        if ctype != "Dub" and ctype != "Podcast dub":
            weights["PAT-LSD"] = 0.0001
        out.append(_mk_project(pid, client, title, ctype, pair, mins, due, cx, weights, nflags, producers))

    # A render that fails pre-air QC outright (re-dispatch lane).
    pid += 1
    out.append(_mk_project(pid, "Kinetic Kids TV", "'Robo Rangers' E11 – Portuguese (BR)", "Dub", "EN-PT-BR", 22, 600, 3,
                           {"PAT-LSD": 3, "PAT-PRS": 2, "PAT-LUF": 1}, 6, producers, hero=True))
    return out


def _mk_project(pid, client, title, ctype, pair, mins, due, cx, pattern_weights, nflags, producers, hero=False):
    seg = next(s for c, s, _ in CLIENTS if c == client)
    is_dub = ctype in ("Dub", "Podcast dub")
    duration_s = int(min(mins, 60) * 60)
    flags = _flags(pattern_weights, nflags, duration_s) if nflags else []
    has = lambda p: sum(1 for f in flags if f.pattern == p)
    drift = None
    if is_dub:
        drift = round(rng.uniform(18, 60) + 95 * has("PAT-LSD"), 0)
    prosody = round(min(99.5, rng.uniform(95.8, 99.5) - 4.5 * has("PAT-PRS") - (1.5 if nflags > 3 else 0)), 1)
    phon = sum(1 for f in flags if f.pattern in ("PAT-ACR", "PAT-MED", "PAT-BRD", "PAT-NUM"))
    target = -23.0 if seg == "Broadcaster" else -16.0
    lufs = round(target + rng.uniform(-0.6, 0.6) + (rng.choice([-3.4, 2.8]) if has("PAT-LUF") else 0), 1)
    tier_ok = ("VIP", "Tier 1") if next(t for c, _s, t in CLIENTS if c == client) == "Enterprise" else ("VIP", "Tier 1", "Tier 2")
    cands = [p for p in producers if pair in p.pairs and p.tier in tier_ok] or [p for p in producers if pair in p.pairs]
    stage = "qc" if (nflags or hero) else rng.choice(["in-production", "qc", "qc", "delivered"])
    return Project(
        id=f"PRJ-{pid}",
        client=client,
        segment=seg,
        title=title,
        content_type=ctype,
        pair=pair,
        minutes=float(mins),
        due_in_min=int(due),
        stage=stage,
        producer=rng.choice(cands).id if cands else None,
        complexity=cx,
        lipsync_drift_ms=drift,
        prosody=prosody,
        phoneme_flags=phon,
        lufs=lufs,
        lufs_target=target,
        duration_s=duration_s,
        flags=flags,
    )


def _demand(producers: list[Producer]):
    """Seven-day finished-minute demand forecast per language pair."""
    rows = []
    for code, label, n, cap, tat, price, payout in LANGUAGE_PAIRS:
        shock = DEMAND_SHOCKS.get(code, 1.0)
        base_util = rng.uniform(0.70, 0.76) if code in DEMAND_SHOCKS else rng.uniform(0.50, 0.74)
        days = []
        for d in range(7):
            weekday = 0.82 if d in (5, 6) else 1.0           # snapshot is a Wednesday
            ramp = 1 + (shock - 1) * min(1, (d + 1) / 3)      # shocks build over ~3 days
            noise = rng.uniform(0.95, 1.06)
            days.append(round(cap * base_util * weekday * ramp * noise))
        rows.append({
            "pair": code, "label": label, "producers": n, "capacity_per_day": cap,
            "base_tat_h": tat, "price_per_min": price, "payout_per_min": payout,
            "demand_7d": days, "shock": shock,
            "bench_available": sum(1 for p in producers if code in p.pairs and p.tier == "Bench"),
        })
    return rows


def _history(days: int = 30):
    """Thirty days of QC outcomes for back-testing routing thresholds.

    Each record has the automated QC score and whether a client-visible defect
    would have escaped had it been auto-delivered (the ground truth from client
    feedback / spot audits).
    """
    recs = []
    for d in range(days):
        for _ in range(rng.randint(70, 95)):
            if rng.random() < 0.06:
                score = rng.gauss(83, 5)                       # genuinely broken renders
            else:
                score = 100 - abs(rng.gauss(0, 3.3))
            score = min(100.0, max(55.0, score))
            # Probability a real defect escapes falls steeply with score.
            p_escape = 1 / (1 + math.exp((score - 90.5) / 1.6))
            recs.append({"day": d, "score": round(score, 2), "defect": rng.random() < p_escape,
                         "minutes": round(rng.uniform(6, 90), 1)})
    return recs


def build():
    producers = _producers()
    projects = _projects(producers)
    return {
        "producers": [asdict(p) for p in producers],
        "projects": [asdict(p) for p in projects],
        "pairs": _demand(producers),
        "clients": [{"name": c, "segment": s, "tier": t} for c, s, t in CLIENTS],
        "patterns": [{"id": i, "name": n, "category": c, "detail": d} for i, n, c, d in DEFECT_PATTERNS],
        "lexicon_fixes": {k: [{"term": a, "say": b} for a, b in v] for k, v in LEXICON_FIXES.items()},
        "history": _history(),
    }
