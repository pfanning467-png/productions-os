import { useMemo, useState } from 'react';
import { Slider, Modal, Icon, Pill, useTip, TipBody } from '../components/ui.jsx';
import { CodeView, FILES } from '../components/Code.jsx';
import { DATA } from '../lib/store.js';
import { pct, int, clock } from '../lib/format.js';
import { runParity } from '../lib/parity.js';
import parityFx from '../data/parity.json';
import * as E from '../lib/engine.js';

function LaneChart({ autoAt, reviewAt }) {
  const tip = useTip();
  // Histogram of 30-day QC scores, coloured by the lane the policy would route them to.
  const bins = [];
  for (let s = 70; s < 100; s += 1) bins.push({ s, n: 0, d: 0 });
  for (const r of DATA.history) {
    const i = Math.min(bins.length - 1, Math.max(0, Math.floor(r.score) - 70));
    bins[i].n += 1; bins[i].d += r.defect ? 1 : 0;
  }
  const W = 560, H = 170, L = 36, R = 8, T = 10, B = 24;
  const max = Math.max(...bins.map((b) => b.n));
  const bw = (W - L - R) / bins.length;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const color = (s) => (s >= autoAt ? 'var(--good)' : s >= reviewAt ? 'var(--warning)' : 'var(--critical)');
  return (
    <div style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="QC score distribution by routing lane">
        {[0, max / 2, max].map((t, i) => <g key={i}><line className="gl" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{Math.round(t)}</text></g>)}
        {bins.map((b, i) => (
          <g key={b.s} onMouseMove={(e) => tip.show(e, <TipBody title={`QC score ${b.s} to ${b.s + 1}`} rows={[['Jobs (30 days)', int(b.n)], ['Real defects', b.d], ['Lane', E.route(b.s + 0.5, autoAt, reviewAt).replace('_', ' ')]]} />)} onMouseLeave={tip.hide}>
            <rect x={L + i * bw + 1} y={y(b.n)} width={bw - 2} height={Math.max(0, y(0) - y(b.n))} rx="2" fill={color(b.s + 0.5)} />
            <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
          </g>
        ))}
        <line className="ax" x1={L} x2={W - R} y1={y(0)} y2={y(0)} />
        {[70, 75, 80, 85, 90, 95, 100].map((s) => <text key={s} x={L + (s - 70) * bw} y={H - 7} textAnchor="middle">{s}{s === 70 ? '−' : ''}</text>)}
      </svg>
      {tip.node}
    </div>
  );
}

function buildSpec(th, bt, base, state) {
  const today = new Date().toISOString().slice(0, 10);
  const d = (a, b, f = (x) => x) => `${f(a)} → ${f(b)}`;
  return `# Spec: Exception-based pre-air QC routing (v1)

Author: Paul Fanning (Marketplace Operations, sandbox)
Date: ${today}
Status: Proposed for Productions Engineering
Source: ops/rules_engine.py (qc_breakdown, qc_score, route, backtest)

## Problem
Every finished render is listened to in full by a human before delivery. That is
${int(base.baseline_qc_hours)} engineer-hours per 30 days at current volume, and it scales
linearly with every new language pair.

## Proposal
Score each render on four automated checks and route by score:

| Lane | Rule | Action |
|---|---|---|
| Auto-deliver | score >= ${th.auto} | Ship to client, no human listen |
| Human review | ${th.review} <= score < ${th.auto} | Ticket with timestamps of each flag |
| Re-dispatch | score < ${th.review} | Back to best-match producer (dispatch_score) |

Score = 100 minus penalties:
- Lip-sync: 1 pt per 30 ms of drift beyond 40 ms (dubs only)
- Prosody: 0.9 pt per point below 97 naturalness
- Pronunciation: 1.2 pt per phoneme flag
- Loudness: 2 pt per LU outside +/-1 LU of delivery spec (-16 LUFS streaming, -23 broadcast)

## Back-test (30 days, ${int(bt.jobs)} renders, fictional sandbox data)

| Metric | Default 96/85 | Proposed ${th.auto}/${th.review} |
|---|---|---|
| Auto-delivered | ${pct(base.auto_rate, 1)} | ${pct(bt.auto_rate, 1)} |
| Human QC hours | ${base.human_qc_hours} | ${bt.human_qc_hours} |
| Hours saved vs full listen | ${pct(base.hours_saved_pct, 1)} | ${pct(bt.hours_saved_pct, 1)} |
| Escaped defects | ${base.escaped_defects} | ${bt.escaped_defects} |
| Escapes per 1k auto-deliveries | ${base.escape_rate_per_1k} | ${bt.escape_rate_per_1k} |

## Edge cases
1. Enterprise accounts: keep a 5% random human spot-check even when auto-delivered, to
   keep measuring the escape rate the thresholds depend on.
2. New language pair or new voice model: force human review for the first 50 renders
   until there is enough history to back-test.
3. Client lexicon changes: re-score every in-flight project when a pronunciation
   dictionary is pushed (implemented as apply_lexicon_fix + qc_score).
4. SLA pressure: if a human-review ticket is within 2h of SLA and score >= ${(th.review + th.auto) / 2},
   escalate to on-call reviewer rather than breach.
5. Loudness-only failures are auto-fixed by a normalisation pass, not re-dispatched.

## Rollout
- Week 1: shadow mode, log the lane but keep the human listen. Compare escapes.
- Week 2: enable for Self-serve+ and Growth accounts.
- Week 4: enable for Enterprise with spot-check (edge case 1).
- Guardrail: auto-revert to full review for a pair if escapes exceed 15 per 1k in 7 days.

## Interfaces for Engineering
- qc_score(project) -> float, route(score, auto_at, review_at) -> lane
- Thresholds as config per account tier, not code constants
- Emit lane + penalty breakdown to the events table for the dashboard
- Parity: JS mirror checked against Python fixtures (${parityFx.qc.length + parityFx.dispatch.length + parityFx.tiers.length + 24} checks)

## Session audit trail
${state.log.slice(0, 8).map((l) => `- ${clock(l.t)} ${l.msg}`).join('\n')}
`;
}

export default function OpsCode({ state, dispatch }) {
  const [file, setFile] = useState('rules_engine.py');
  const [autoAt, setAutoAt] = useState(state.th.auto);
  const [reviewAt, setReviewAt] = useState(state.th.review);
  const [query, setQuery] = useState('liquidity_by_pair');
  const [spec, setSpec] = useState(null);
  const [showFails, setShowFails] = useState(false);
  const bt = useMemo(() => E.backtest(DATA.history, autoAt, reviewAt), [autoAt, reviewAt]);
  const base = DATA.backtest_default;
  const parity = useMemo(() => runParity(DATA, parityFx), []);
  const pOk = parity.filter((r) => r.ok).length;
  const rows = DATA.sql[query];
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const live = state.th.auto === autoAt && state.th.review === reviewAt;
  const delta = (a, b, fmt, goodWhenUp) => {
    if (a === b) return null;
    const up = b > a;
    return <span style={{ color: up === goodWhenUp ? 'var(--good-text)' : 'var(--serious)', fontSize: 12 }}> ({up ? '+' : ''}{fmt(b - a)})</span>;
  };

  return (
    <>
      <div className="layer-h">
        <div>
          <div className="eyebrow">Layer 4 · Engineering bridge</div>
          <h1>Ops-as-Code</h1>
          <p>The rules behind every number in this dashboard, as clean Python and SQL. Tune a policy in the sandbox, back-test it on 30 days of history, then promote it to an engineering spec.</p>
        </div>
        <Pill tone={pOk === parity.length ? 'good' : 'critical'} icon={pOk === parity.length ? 'check' : 'alert'}>
          {pOk}/{parity.length} JS ↔ Python parity checks pass (run in your browser just now)
        </Pill>
      </div>

      <div className="grid g-3-2">
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">Routing policy sandbox</h3>
              <p className="card-s">Move the thresholds and the 30-day back-test re-runs instantly: how many renders still need a human, and how many real defects would have reached a client.</p>
            </div>
          </div>
          <div className="grid g-2" style={{ gap: 18, marginBottom: 14 }}>
            <Slider label="Auto-deliver at score ≥" value={autoAt} min={88} max={99.5} step={0.5} onChange={(v) => setAutoAt(Math.max(v, reviewAt + 1))} />
            <Slider label="Human review at score ≥" value={reviewAt} min={70} max={94} step={0.5} onChange={(v) => setReviewAt(Math.min(v, autoAt - 1))} />
          </div>
          <LaneChart autoAt={autoAt} reviewAt={reviewAt} />
          <div className="legend" style={{ margin: '4px 0 14px' }}>
            <span><span className="sw" style={{ background: 'var(--good)' }} />Auto-deliver</span>
            <span><span className="sw" style={{ background: 'var(--warning)' }} />Human review</span>
            <span><span className="sw" style={{ background: 'var(--critical)' }} />Re-dispatch</span>
            <span className="faint">{int(bt.jobs)} renders, last 30 days</span>
          </div>
          <div className="kv">
            <div><div className="k">Auto-delivered</div><div className="v">{pct(bt.auto_rate, 1)}{delta(base.auto_rate, bt.auto_rate, (x) => pct(x, 1), true)}</div></div>
            <div><div className="k">Human QC hours</div><div className="v">{bt.human_qc_hours}{delta(base.human_qc_hours, bt.human_qc_hours, (x) => x.toFixed(1), false)}</div></div>
            <div><div className="k">Saved vs full listen</div><div className="v">{pct(bt.hours_saved_pct, 1)}</div></div>
            <div><div className="k">Escaped defects</div><div className="v">{bt.escaped_defects}{delta(base.escaped_defects, bt.escaped_defects, (x) => x, false)}</div></div>
            <div><div className="k">Escapes / 1k auto</div><div className="v">{bt.escape_rate_per_1k}</div></div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" disabled={live} onClick={() => dispatch({ type: 'SET_TH', th: { auto: autoAt, review: reviewAt } })}>
              <Icon name="bolt" /> {live ? 'This policy is live' : 'Apply to live queue'}
            </button>
            <button className="btn primary" onClick={() => setSpec(buildSpec({ auto: autoAt, review: reviewAt }, bt, base, state))}>
              <Icon name="doc" /> Promote to Engineering Spec
            </button>
            {(autoAt !== 96 || reviewAt !== 85) && <button className="btn ghost sm" onClick={() => { setAutoAt(96); setReviewAt(85); }}>Reset to 96 / 85</button>}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-h">
              <div>
                <h3 className="card-t">Ops audit trail</h3>
                <p className="card-s">Every action taken in this session, time-stamped. Governance by default.</p>
              </div>
              <button className="btn sm ghost" onClick={() => dispatch({ type: 'RESET' })}>Reset sandbox</button>
            </div>
            <div className="log">
              {state.log.map((l, i) => <div key={i}><time>{clock(l.t)}</time><span>{l.msg}</span></div>)}
            </div>
          </div>
          <div className="card">
            <div className="card-h"><div><h3 className="card-t">Parity checks</h3><p className="card-s">The dashboard runs a JavaScript mirror of the Python rules so controls respond instantly. These checks prove both give identical answers.</p></div></div>
            <div className="row">
              <Pill tone="good" icon="check">{pOk} pass</Pill>
              {pOk < parity.length && <Pill tone="critical" icon="alert">{parity.length - pOk} fail</Pill>}
              <button className="btn sm ghost" onClick={() => setShowFails(!showFails)}>{showFails ? 'Hide' : 'Show'} checks</button>
            </div>
            {showFails && <div className="log" style={{ marginTop: 8 }}>{parity.map((r) => <div key={r.name}><time>{r.ok ? '✓' : '✗'}</time><span className="mono">{r.name}</span></div>)}</div>}
          </div>
        </div>
      </div>

      <div className="grid g-2" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">Dispatch logic inspector</h3>
              <p className="card-s">Source of the rules engine, pricing model, SQL, build pipeline, tests and the ElevenLabs brief renderer.</p>
            </div>
          </div>
          <div className="filetabs">
            {Object.keys(FILES).map((f) => <button key={f} className={f === file ? 'on' : ''} onClick={() => setFile(f)}>{f}</button>)}
          </div>
          <CodeView source={FILES[file]} lang={file.endsWith('.sql') ? 'sql' : 'py'} />
        </div>
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">SQL liquidity queries · results</h3>
              <p className="card-s">Output of ops/sql/liquidity.sql, run against SQLite by the Python build.</p>
            </div>
            <select value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Query">
              {Object.keys(DATA.sql).map((q) => <option key={q} value={q}>{q}</option>)}
            </select>
          </div>
          <div className="tbl-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
            <table className="tbl nowrap">
              <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className={typeof r[c] === 'number' ? 'r' : ''}>{typeof r[c] === 'number' && !Number.isInteger(r[c]) ? r[c].toFixed(3) : String(r[c])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>
      </div>

      {spec && (
        <Modal onClose={() => setSpec(null)} title={<span className="card-t">Engineering spec, ready for Productions Engineering</span>}
          sub="Metrics, edge cases, rollout and interfaces packaged from the sandbox."
          footer={<>
            <button className="btn" onClick={() => { navigator.clipboard?.writeText(spec); dispatch({ type: 'LOG', msg: 'Engineering spec copied to clipboard.', toast: 'Spec copied' }); }}>Copy markdown</button>
            <button className="btn primary" onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([spec], { type: 'text/markdown' }));
              a.download = 'spec-exception-qc-routing.md'; a.click();
              dispatch({ type: 'LOG', msg: 'Engineering spec downloaded (spec-exception-qc-routing.md).', toast: 'Spec downloaded' });
            }}>Download .md</button>
          </>}>
          <div className="spec">{spec}</div>
        </Modal>
      )}
    </>
  );
}
