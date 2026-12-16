import { useMemo, useState } from 'react';
import { Tile, Slider, useTip, TipBody } from '../components/ui.jsx';
import { eur, eurK, pct, int } from '../lib/format.js';
import { DATA, PAIR } from '../lib/store.js';
import * as E from '../lib/engine.js';

const TYPES = ['Dub', 'Podcast dub', 'Audiobook', 'Voice clone', 'E-learning'];

function Waterfall({ steps }) {
  const tip = useTip();
  const W = 760, H = 300, L = 48, R = 10, T = 20, B = 44;
  const max = steps[0].value * 1.08;
  const n = steps.length;
  const bw = (W - L - R) / n;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  let run = 0;
  const bars = steps.map((s) => {
    let top, bot;
    if (s.kind === 'total') { top = s.value; bot = 0; run = s.value; }
    else { top = run; bot = run + s.value; run = bot; }
    return { ...s, top, bot };
  });
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => +(max * f).toFixed(1));
  return (
    <div style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Margin waterfall per finished minute">
        {ticks.map((t) => <g key={t}><line className="gl" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">€{t.toFixed(t < 10 ? 1 : 0)}</text></g>)}
        <line className="ax" x1={L} x2={W - R} y1={y(0)} y2={y(0)} />
        {bars.map((b, i) => {
          const x = L + i * bw + bw * 0.18;
          const w = bw * 0.64;
          const color = b.kind === 'total' ? (i === 0 ? 'var(--series-1)' : 'var(--series-3)') : 'var(--series-2)';
          const h = Math.max(2, y(b.bot) - y(b.top));
          return (
            <g key={b.step} onMouseMove={(e) => tip.show(e, <TipBody title={b.step} rows={[['Per finished minute', eur(b.value, 2)], ['Share of price', pct(Math.abs(b.value) / steps[0].value, 1)]]} />)} onMouseLeave={tip.hide}>
              {i > 0 && <line x1={L + (i - 1) * bw + bw * 0.82} x2={x} y1={y(b.kind === 'total' ? b.top : b.top)} y2={y(b.kind === 'total' ? b.top : b.top)} stroke="var(--axis)" />}
              <rect x={x} y={y(b.top)} width={w} height={h} rx="4" fill={color} />
              <rect x={x - 6} y={T} width={w + 12} height={H - T - B} fill="transparent" />
              <text x={x + w / 2} y={y(b.top) - 6} textAnchor="middle" style={{ fill: 'var(--text-primary)', fontSize: 11.5 }}>{b.value < 0 ? '−' : ''}€{Math.abs(b.value).toFixed(2)}</text>
              <text x={x + w / 2} y={H - 26} textAnchor="middle">{b.step.split(' ')[0]}</text>
              <text x={x + w / 2} y={H - 12} textAnchor="middle">{b.step.split(' ').slice(1).join(' ')}</text>
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}

function SweepChart({ points, cur, yKey, fmt, label, refLine, refLabel, color }) {
  const tip = useTip();
  const W = 300, H = 160, L = 44, R = 10, T = 14, B = 26;
  const vals = points.map((p) => p[yKey]);
  const lo = Math.min(0, ...vals, refLine ?? Infinity);
  const rawHi = Math.max(...vals, refLine ?? -Infinity) * 1.1;
  const step = rawHi > 1000 ? 5000 : 10;
  const hi = Math.ceil(rawHi / step) * step;
  const x = (u) => L + (u / 0.4) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.uplift)},${y(p[yKey])}`).join('');
  return (
    <div style={{ position: 'relative' }}>
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 4 }}>{label}</div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const u = Math.max(0, Math.min(0.4, (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * 0.4));
          const p = points[Math.round(u / 0.01)];
          tip.show(e, <TipBody title={`Rush payout +${Math.round(p.uplift * 100)}%`} rows={[[label, fmt(p[yKey])]]} />);
        }} onMouseLeave={tip.hide}>
        {[lo, (lo + hi) / 2, hi].map((t, i) => <g key={i}><line className="gl" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
        {[0, 0.1, 0.2, 0.3, 0.4].map((u) => <text key={u} x={x(u)} y={H - 8} textAnchor="middle">+{u * 100}%</text>)}
        {refLine != null && <><line x1={L} x2={W - R} y1={y(refLine)} y2={y(refLine)} stroke="var(--text-tertiary)" /><text x={W - R} y={y(refLine) - 5} textAnchor="end">{refLabel}</text></>}
        <path d={d} fill="none" stroke={color} strokeWidth="2" />
        <line x1={x(cur.uplift)} x2={x(cur.uplift)} y1={T} y2={H - B} stroke="var(--text-tertiary)" />
        <circle cx={x(cur.uplift)} cy={y(cur[yKey])} r="5" fill={color} stroke="var(--surface-1)" strokeWidth="2" />
      </svg>
      {tip.node}
    </div>
  );
}

export default function Economics({ state }) {
  const [ctype, setCtype] = useState('Dub');
  const [wfPair, setWfPair] = useState('EN-ES');
  const [simPair, setSimPair] = useState('EN-JA');
  const [uplift, setUplift] = useState(0.18);
  const [rushShare, setRushShare] = useState(0.35);

  // Routing policy (Layer 4) feeds straight into unit economics.
  const bt = useMemo(() => E.backtest(DATA.history, state.th.auto, state.th.review), [state.th]);
  const rr = bt.review_rate, rd = bt.redispatch_rate;
  const wf = E.waterfall(PAIR[wfPair].price_per_min, PAIR[wfPair].payout_per_min, ctype, rr, rd);
  const margin = wf[5].value / wf[0].value;

  const byPair = DATA.pairs.map((p) => {
    const w = E.waterfall(p.price_per_min, p.payout_per_min, ctype, rr, rd);
    return { pair: p.pair, m: w[5].value / w[0].value, c: w[5].value };
  }).sort((a, b) => b.m - a.m);

  const P = PAIR[simPair];
  const cmp = E.compare(P, uplift, rushShare, rr, rd, 'Dub');
  const sweep = useMemo(() => Array.from({ length: 41 }, (_, i) => E.simulate(P, i / 100, rushShare, rr, rd, 'Dub')), [P, rushShare, rr, rd]);
  const best = sweep.reduce((a, b) => (b.profit > a.profit ? b : a));
  const lang = P.label.split('→ ')[1];

  return (
    <>
      <div className="layer-h">
        <div>
          <div className="eyebrow">Layer 3 · Margin optimisation</div>
          <h1>Unit Economics &amp; Dynamic Pricing</h1>
          <p>The spread between client price and producer payout, per finished minute.</p>
        </div>
        <div className="seg">{TYPES.map((t) => <button key={t} className={ctype === t ? 'on' : ''} onClick={() => setCtype(t)}>{t}</button>)}</div>
      </div>

      <div className="tiles" style={{ "--tiles": 4 }}>
        <Tile icon="euro" label={`Client price / min · ${wfPair}`} value={eur(wf[0].value, 2)} delta={ctype} />
        <Tile icon="euro" label="Contribution / min" value={eur(wf[5].value, 2)} delta={`${pct(margin, 1)} gross margin`} dir="up" />
        <Tile icon="eye" label="Human review rate (live policy)" value={pct(rr, 1)} delta={`Costs ${eur(wf[3].value * -1, 2)}/min vs ${eur((E.FULL_REVIEW_MIN_PER_FINISHED_MIN * E.REVIEWER_COST_PER_HOUR) / 60, 2)} for a full human listen`} />
        <Tile icon="redo" label="QC rework rate" value={pct(rd, 1)} delta="Re-dispatched renders" />
      </div>

      <div className="grid g-3-2">
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">Gross margin waterfall per finished minute</h3>
              <p className="card-s">Per finished minute. Review and rework costs follow the live routing policy.</p>
            </div>
            <select value={wfPair} onChange={(e) => setWfPair(e.target.value)} aria-label="Language pair">
              {DATA.pairs.map((p) => <option key={p.pair} value={p.pair}>{p.label}</option>)}
            </select>
          </div>
          <Waterfall steps={wf} />
          <div className="legend" style={{ marginTop: 6 }}>
            <span><span className="sw" style={{ background: 'var(--series-1)' }} />Price</span>
            <span><span className="sw" style={{ background: 'var(--series-2)' }} />Cost</span>
            <span><span className="sw" style={{ background: 'var(--series-3)' }} />Contribution</span>
          </div>
        </div>
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">Contribution margin by pair</h3>
              <p className="card-s">{ctype}, at today’s payout rates.</p>
            </div>
          </div>
          <div className="stack" style={{ gap: 7 }}>
            {byPair.map((r) => (
              <div key={r.pair} style={{ display: 'grid', gridTemplateColumns: '74px 1fr 52px', gap: 10, alignItems: 'center', fontSize: 12.5, cursor: 'pointer' }} onClick={() => setWfPair(r.pair)} title={`${eur(r.c, 2)} per minute`}>
                <span className="mono" style={{ color: r.pair === wfPair ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{r.pair}</span>
                <span style={{ height: 8, background: 'var(--surface-3)', borderRadius: 4, overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${r.m * 100}%`, background: 'var(--series-1)', borderRadius: 4, opacity: r.pair === wfPair ? 1 : 0.55 }} />
                </span>
                <span className="num" style={{ textAlign: 'right' }}>{pct(r.m, 0)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-h">
          <div>
            <h3 className="card-t">What-if: rush payout &amp; dispatch simulator</h3>
            <p className="card-s">Pay more for rush work, cut turnaround, win enterprise rush fees.<span className="info" title="Higher rush payouts pull bench capacity forward and shorten turnaround. Enterprise rush buyers need about 24 hours, so faster turnaround wins more rush work.">i</span></p>
          </div>
          <select value={simPair} onChange={(e) => setSimPair(e.target.value)} aria-label="Simulator pair">
            {DATA.pairs.map((p) => <option key={p.pair} value={p.pair}>{p.label}</option>)}
          </select>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr)', gap: 22 }}>
          <div className="stack">
            <Slider label="Rush payout uplift" value={uplift} min={0} max={0.4} step={0.01} onChange={setUplift} fmt={(v) => `+${Math.round(v * 100)}%`} />
            <Slider label="Share of demand that is rush" value={rushShare} min={0.1} max={0.6} step={0.01} onChange={setRushShare} fmt={(v) => pct(v)} />
            <div className="kv">
              <div><div className="k">Rush TAT</div><div className="v">{cmp.base.rush_tat_h}h → {cmp.scenario.rush_tat_h}h</div></div>
              <div><div className="k">Rush fees unlocked / mo</div><div className="v">{eurK(cmp.rush_fees_unlocked)}</div></div>
              <div><div className="k">Net margin</div><div className="v">{pct(cmp.scenario.net_margin, 1)}</div></div>
              <div><div className="k">Profit Δ / mo</div><div className="v" style={{ color: cmp.profit_delta >= 0 ? 'var(--good-text)' : 'var(--serious)' }}>{cmp.profit_delta >= 0 ? '+' : '−'}{eurK(Math.abs(cmp.profit_delta))}</div></div>
            </div>
            <div className="callout">
              If we raise producer rush payouts by <b>{Math.round(uplift * 100)}%</b> for {lang} dubbing, rush turnaround drops from <b>{cmp.base.rush_tat_h}h to {cmp.scenario.rush_tat_h}h</b>, we win <b>{pct(cmp.scenario.rush_served)}</b> of rush demand ({int(cmp.scenario.rush_minutes)} min/mo), unlocking <b>{eurK(cmp.rush_fees_unlocked)}</b> in enterprise rush fees and <b>{cmp.profit_delta >= 0 ? '+' : '−'}{eurK(Math.abs(cmp.profit_delta))}</b> monthly contribution, with net margin at <b>{pct(cmp.scenario.net_margin, 1)}</b>.
              <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Profit-maximising uplift for this pair: +{Math.round(best.uplift * 100)}% ({eurK(best.profit)}/mo).</div>
            </div>
          </div>
          <div className="grid g-2" style={{ alignContent: 'start' }}>
            <SweepChart points={sweep} cur={cmp.scenario} yKey="rush_tat_h" fmt={(v) => `${Math.round(v)}h`} label="Rush turnaround (hours)" refLine={24} refLabel="24h enterprise SLA" color="var(--series-1)" />
            <SweepChart points={sweep} cur={cmp.scenario} yKey="profit" fmt={(v) => eurK(v)} label="Monthly contribution (EUR)" color="var(--series-3)" />
          </div>
        </div>
      </div>
    </>
  );
}
