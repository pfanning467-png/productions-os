# Productions OS

**An interactive marketplace operations control room for an AI audio production marketplace.**
Built by Paul Fanning as a work sample for the Marketplace Operations role at ElevenLabs Productions.

> Independent prototype. Not an ElevenLabs product and not affiliated with ElevenLabs.
> **All data is fictional.** Client names are used for illustration only.

**Live demo:** https://productions-os-paulfanning.netlify.app/ (mirror: https://pfanning467-png.github.io/productions-os/)

---

## The idea

I spent 18 years in 24/7 broadcast operations (TV3, Virgin Media Ireland), where master control
works on one rule: everything green runs automatically, and human attention goes only to
exceptions. Productions has the same shape: thousands of finished minutes of dubs and
audiobooks, a freelancer marketplace behind them, and margins that live in the spread between
client price and producer payout. So I built the control room I would want on day one.

## Four layers

| Layer | What it does |
|---|---|
| **1. Live Production & SLA Radar** | Every render passes four automated checks (lip-sync drift, prosody, phoneme flags, LUFS). Score ≥ 96 auto-delivers, 85 to 96 opens a timestamped review ticket, below 85 re-dispatches. A waveform & diff inspector shows exactly where a dub drifted. A root-cause tracker groups flags by pattern and pushes one lexicon fix across every affected project. |
| **2. Talent Liquidity** | 7-day demand vs producer capacity for 16 language pairs. Pairs past 85% get one-click surge levers (invite bench, micro-assessment, rush bounty) with the effect modelled instantly. Producers are auto-tiered from first-pass QC rate, turnaround and on-time delivery. |
| **3. Unit Economics** | Margin waterfall per finished minute and a what-if simulator: how much does a rush payout uplift cut turnaround, and how much enterprise rush revenue does that win? |
| **4. Ops-as-Code** | The Python and SQL behind every number, a routing-policy sandbox back-tested on 30 days of history, an audit trail, and a one-click *Promote to Engineering Spec*. |

Plus a **Morning Ops Brief** voiced with ElevenLabs text-to-speech, with word-by-word transcript
highlighting from the API's timestamp alignment.

## How it is built

```
ops/                      Python: the actual logic
  seed.py                 deterministic fictional data (fixed seed)
  rules_engine.py         QC scoring, routing, dispatch matching, tiering, surge, back-test
  pricing.py              unit economics + rush payout simulator
  sql/liquidity.sql       liquidity, exception queue, bench, leaderboard queries (SQLite)
  build_data.py           runs everything, executes the SQL, writes the dashboard dataset
  tests/test_rules.py     unit tests
  brief/generate_brief.py renders the morning brief with the ElevenLabs API
web/                      React + Vite dashboard, no backend
  src/lib/engine.js       JavaScript mirror of the Python rules (instant controls)
  scripts/parity.mjs      proves JS and Python give identical answers (120 checks)
  scripts/check-brief.mjs proves every number in the voice brief matches the data
```

## Run it

```bash
python3 ops/build_data.py                 # build dataset (Python 3.10+, stdlib only)
python3 -m unittest discover ops/tests    # 16 unit tests
cd web && npm install && npm test && npm run dev
```

Re-render the voice brief (needs your own key, never committed):

```bash
export ELEVENLABS_API_KEY=...
python3 ops/brief/generate_brief.py
```

© 2026 Paul Fanning. All rights reserved. See LICENSE.
