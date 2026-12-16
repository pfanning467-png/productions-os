import { useMemo, useState } from 'react';
import { Tile, StatusPill, Pill, Icon, useTip, TipBody } from '../components/ui.jsx';
import { DAYS, pct, int } from '../lib/format.js';
import { DATA } from '../lib/store.js';
import * as E from '../lib/engine.js';

// Sequential blue ramp, light to dark: low utilisation recedes, high reads strong.
const RAMP = ['#e8f1fd', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac'];
const rampColor = (u) => RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.floor(((u - 0.5) / 0.55) * RAMP.length)))];
const inkOn = (u) => (u > 0.85 ? '#ffffff' : '#0b0b0b');

function DemandChart({ pair, actions }) {
  const tip = useTip();
  const caps = E.effectiveCapacity(pair, actions);
  const base = E.effectiveCapacity(pair, []);
  const W = 520, H = 190, L = 40, R = 12, T = 12, B = 26;
  const max = Math.max(...pair.demand_7d, ...caps) * 1.12;
  const x = (i) => L + (i / 6) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((max * f) / 50) * 50);
  return (
    <div style={{ position: 'relative' }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${pair.pair} demand vs capacity`}>
        {ticks.map((t) => <g key={t}><line className="gl" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        <line className="ax" x1={L} x2={W - R} y1={y(0)} y2={y(0)} />
        {DAYS.map((d, i) => <text key={d} x={x(i)} y={H - 8} textAnchor="middle">{d}</text>)}
        <path d={line(caps.map((c) => c * E.SURGE_AT))} fill="none" stroke="var(--text-tertiary)" strokeWidth="1" />
        {actions.length > 0 && <path d={line(base)} fill="none" stroke="var(--series-1)" strokeOpacity=".35" strokeWidth="2" />}
        <path d={line(caps)} fill="none" stroke="var(--series-1)" strokeWidth="2" />
        <path d={line(pair.demand_7d)} fill="none" stroke="var(--series-2)" strokeWidth="2" />
        {pair.demand_7d.map((v, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r="4" fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth="2" />
            <rect x={x(i) - 30} y={T} width="60" height={H - T - B} fill="transparent"
              onMouseMove={(e) => tip.show(e, <TipBody title={`${DAYS[i]} · ${pair.pair}`} rows={[['Demand', `${int(v)} min`], ['Capacity', `${int(caps[i])} min`], ['Utilisation', pct(v / caps[i])]]} />)}
              onMouseLeave={tip.hide} />
          </g>
        ))}
        <text x={x(6) + 2} y={y(pair.demand_7d[6]) - 9} textAnchor="end" style={{ fill: 'var(--text-primary)' }}>Demand</text>
        <text x={x(6) + 2} y={y(caps[6]) - 9} textAnchor="end" style={{ fill: 'var(--text-primary)' }}>Capacity</text>
        <text x={x(3)} y={y(caps[3] * E.SURGE_AT) + 14} textAnchor="middle" style={{ fontSize: 10.5 }}>85% surge line</text>
      </svg>
      {tip.node}
    </div>
  );
}

export default function Liquidity({ state, dispatch, focusPair, setFocusPair }) {
  const tip = useTip();
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [pairFilter, setPairFilter] = useState('all');
  const pairs = DATA.pairs;
  const status = useMemo(() => Object.fromEntries(pairs.map((p) => [p.pair, E.surgeStatus(p, state.pairActions[p.pair] || [])])), [pairs, state.pairActions]);
  const sel = pairs.find((p) => p.pair === focusPair) || pairs.find((p) => status[p.pair].status === 'deficit') || pairs[0];
  const actions = state.pairActions[sel.pair] || [];
  const deficits = pairs.filter((p) => status[p.pair].status === 'deficit');
  const totalDeficit = pairs.reduce((s, p) => s + status[p.pair].deficit_minutes, 0);
  const bench = state.producers.filter((p) => p.tier === 'Bench');
  const benchForPair = state.producers.filter((p) => p.pairs.includes(sel.pair) && (p.tier === 'Bench' || p.tier === 'Tier 2'))
    .sort((a, b) => b.first_pass_rate - a.first_pass_rate).slice(0, 4);

  const prods = state.producers
    .map((p) => ({ ...p, rel: E.reliabilityScore(p), next: E.autoTier(p), change: E.tierChange(p) }))
    .filter((p) => (!onlyChanges || p.change !== 'hold') && (pairFilter === 'all' || p.pairs.includes(pairFilter)))
    .sort((a, b) => b.rel - a.rel);
  const pending = state.producers.filter((p) => E.tierChange(p) !== 'hold').length;
  const sorted = [...pairs].sort((a, b) => status[b.pair].peak_utilization - status[a.pair].peak_utilization);

  return (
    <>
      <div className="layer-h">
        <div>
          <div className="eyebrow">Layer 2 · Freelancer marketplace</div>
          <h1>Dynamic Supply &amp; Talent Liquidity</h1>
          <p>Freelancer capacity treated like live grid capacity, with levers when a pair runs hot.</p>
        </div>
      </div>
      <div className="tiles" style={{ "--tiles": 4 }}>
        <Tile icon="users" label="Active producers" value={state.producers.filter((p) => p.tier !== 'Bench').length} delta={`${bench.length} on the bench`} />
        <Tile icon="alert" label="Pairs over 85% utilisation" value={deficits.length} delta={deficits.map((p) => p.pair).join(', ') || 'All clear'} dir={deficits.length ? 'down' : 'up'} />
        <Tile icon="clock" label="7-day minute deficit" value={int(totalDeficit)} delta="Finished minutes above the surge line" dir={totalDeficit ? 'down' : 'up'} />
        <Tile icon="up" label="Pending auto-tier changes" value={pending} delta="From first-pass, TAT and on-time telemetry" />
      </div>

      <div className="grid g-3-2">
        <div className="card">
          <div className="card-h">
            <div>
              <h3 className="card-t">Language-pair capacity heatmap</h3>
              <p className="card-s">7-day forecast of demand ÷ capacity. Click a pair to act.</p>
            </div>
            <div className="legend">
              <span>50%<span className="ramp">{RAMP.map((c) => <span key={c} style={{ background: c }} />)}</span>110%</span>
              <span><span className="sw" style={{ background: 'transparent', boxShadow: 'inset 0 0 0 2px var(--critical)' }} />Over 85%</span>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div className="heat" style={{ gridTemplateColumns: 'minmax(150px,auto) repeat(7, minmax(46px,1fr)) 84px', minWidth: 620 }}>
              <div />{DAYS.map((d) => <div key={d} className="hd">{d}</div>)}<div className="hd">Status</div>
              {sorted.map((p) => {
                const u = E.utilization(p, state.pairActions[p.pair] || []);
                return [
                  <div key={p.pair + 'l'} className={`rl ${sel.pair === p.pair ? 'sel' : ''}`} onClick={() => setFocusPair(p.pair)}>
                    <span className="mono">{p.pair}</span><span className="faint" style={{ fontSize: 11.5 }}>{p.producers} prod.</span>
                  </div>,
                  ...u.map((v, i) => (
                    <div key={p.pair + i} className={`cell ${v > E.SURGE_AT ? 'hot' : ''}`} style={{ background: rampColor(v), color: inkOn(v) }}
                      onClick={() => setFocusPair(p.pair)}
                      onMouseMove={(e) => tip.show(e, <TipBody title={`${p.label} · ${DAYS[i]}`} rows={[['Demand', `${int(p.demand_7d[i])} min`], ['Capacity', `${int(E.effectiveCapacity(p, state.pairActions[p.pair] || [])[i])} min`], ['Utilisation', pct(v)]]} />)}
                      onMouseLeave={tip.hide}>
                      {v > E.SURGE_AT ? pct(v) : ''}
                    </div>
                  )),
                  <div key={p.pair + 's'} style={{ display: 'grid', placeItems: 'center' }}>{status[p.pair].status !== 'ok' ? <StatusPill status={status[p.pair].status} /> : <span className="faint" style={{ fontSize: 12 }}>OK</span>}</div>,
                ];
              })}
            </div>
          </div>
          {tip.node}
        </div>

        <div className="card">
          <div className="card-h">
            <div>
              <div className="eyebrow">Surge &amp; bench triggers</div>
              <h3 className="card-t" style={{ marginTop: 3 }}>{sel.label}</h3>
              <p className="card-s">{sel.producers} producers · {int(sel.capacity_per_day)} finished min/day · demand shock ×{sel.shock}</p>
            </div>
            <StatusPill status={status[sel.pair].status} />
          </div>
          <DemandChart pair={sel} actions={actions} />
          <div className="legend" style={{ margin: '4px 0 14px' }}>
            <span><span className="sw" style={{ background: 'var(--series-2)' }} />Demand</span>
            <span><span className="sw" style={{ background: 'var(--series-1)' }} />Capacity{actions.length ? ' (after actions)' : ''}</span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {Object.entries(E.SURGE_ACTIONS).map(([k, a]) => {
              const on = actions.includes(k);
              const after = E.surgeStatus(sel, on ? actions : [...actions, k]);
              return (
                <button key={k} className={`btn ${on ? 'on' : ''}`} style={{ justifyContent: 'space-between', borderRadius: 12, padding: '9px 12px' }}
                  onClick={() => dispatch({ type: 'TOGGLE_SURGE', pair: sel.pair, action: k })}>
                  <span className="row" style={{ gap: 8 }}><Icon name={on ? 'check' : 'bolt'} />{a.label}</span>
                  <span className="muted num" style={{ fontSize: 12 }}>{on ? 'Active' : `peak → ${pct(after.peak_utilization)}`}</span>
                </button>
              );
            })}
          </div>
          <div className="kv" style={{ marginTop: 12 }}>
            <div><div className="k">Peak utilisation</div><div className="v">{pct(status[sel.pair].peak_utilization)}</div></div>
            <div><div className="k">Days over 85%</div><div className="v">{status[sel.pair].days_over}</div></div>
            <div><div className="k">Deficit (min)</div><div className="v">{int(status[sel.pair].deficit_minutes)}</div></div>
          </div>
          <div style={{ marginTop: 14 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Bench &amp; Tier-2 producers who would get the invite</div>
            {benchForPair.map((p) => (
              <div key={p.id} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}>
                <span>{p.name} <span className="faint">· {p.tier} · {p.country}</span></span>
                <span className="num muted">first-pass {pct(p.first_pass_rate)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-h">
          <div>
            <h3 className="card-t">Producer telemetry &amp; auto-tiering</h3>
            <p className="card-s">Tiers follow performance automatically.<span className="info" title="Reliability = 50% first-pass QC approval + 30% on-time delivery + 20% turnaround speed. VIP needs 0.90+ and 25+ jobs in 30 days. Only VIP and Tier 1 producers are matched to enterprise accounts.">i</span></p>
          </div>
          <div className="row">
            <select value={pairFilter} onChange={(e) => setPairFilter(e.target.value)} aria-label="Filter by pair">
              <option value="all">All pairs</option>
              {pairs.map((p) => <option key={p.pair} value={p.pair}>{p.pair}</option>)}
            </select>
            <button className={`btn sm ${onlyChanges ? 'on' : ''}`} onClick={() => setOnlyChanges(!onlyChanges)}>Only tier changes</button>
            <button className="btn sm primary" disabled={!pending} onClick={() => dispatch({ type: 'APPLY_TIERS' })}>Apply {pending} tier changes</button>
          </div>
        </div>
        <div className="tbl-wrap" style={{ maxHeight: 440, overflowY: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Producer</th><th>Pair</th><th>Role</th><th className="r">First-pass QC</th><th className="r">Avg TAT</th><th className="r">On-time</th><th className="r">Jobs 30d</th><th className="r">Reliability</th><th>Tier</th><th>Auto-tier</th></tr></thead>
            <tbody>
              {prods.map((p) => (
                <tr key={p.id}>
                  <td><div className="title">{p.name}</div><div className="sub">{p.country}</div></td>
                  <td className="mono">{p.pairs.join(', ')}</td>
                  <td className="muted">{p.role}</td>
                  <td className="r">{pct(p.first_pass_rate, 1)}</td>
                  <td className="r">{p.avg_tat_h}h</td>
                  <td className="r">{pct(p.on_time_rate, 1)}</td>
                  <td className="r">{p.jobs_30d}</td>
                  <td className="r"><b>{p.rel.toFixed(3)}</b></td>
                  <td>{p.tier}</td>
                  <td>{p.change === 'promote' ? <Pill tone="good" icon="up">{p.next}</Pill> : p.change === 'demote' ? <Pill tone="serious" icon="down">{p.next}</Pill> : <span className="faint">Hold</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
