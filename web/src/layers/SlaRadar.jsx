import { useMemo, useState } from 'react';
import { Tile, LanePill, ScoreBar, Icon, Pill } from '../components/ui.jsx';
import { hm, pct, int } from '../lib/format.js';
import { DATA, PATTERN, topIssue } from '../lib/store.js';
import * as E from '../lib/engine.js';

function DefectTracker({ projects, fixed, dispatch }) {
  const clusters = useMemo(() => E.clusterDefects(projects, DATA.patterns), [projects]);
  const fixedRows = fixed.map((id) => ({ pattern: id, name: PATTERN[id].name, fixed: true }));
  const max = Math.max(1, ...clusters.map((c) => c.flags));
  return (
    <div className="card">
      <div className="card-h">
        <div>
          <h3 className="card-t">Root-cause defect tracker</h3>
          <p className="card-s">Fix the pattern once, everywhere.</p>
        </div>
      </div>
      {clusters.map((c) => {
        const lex = DATA.lexicon_fixes[c.pattern];
        return (
          <div className="defect" key={c.pattern}>
            <div className="defect-h">
              <span className="name">{c.name}</span>
              <b className="num">{c.flags}</b>
            </div>
            <div className="bar"><div style={{ width: `${(c.flags / max) * 100}%` }} /></div>
            <div className="meta">
              <span>{c.projects} projects · {c.clients.length} clients · {int(c.minutes)} min</span>
              {lex ? (
                <button className="btn sm" onClick={() => dispatch({ type: 'PUSH_LEXICON', pattern: c.pattern })}
                  title={lex.map((l) => `${l.term} → /${l.say}/`).join('\n')}>
                  <Icon name="book" size={12} /> Push lexicon update
                </button>
              ) : <span className="faint">{c.category === 'timing' ? 'Route to dub editor' : c.category === 'technical' ? 'Auto-normalise on export' : 'Director note'}</span>}
            </div>
          </div>
        );
      })}
      {fixedRows.map((c) => (
        <div className="defect fixed" key={c.pattern}>
          <div className="defect-h"><span className="name">{c.name}</span><Pill tone="good" icon="check">Prevented</Pill></div>
        </div>
      ))}
    </div>
  );
}

export default function SlaRadar({ view, state, dispatch, elapsed, openInspector }) {
  const [showAuto, setShowAuto] = useState(false);
  const [allEx, setAllEx] = useState(false);
  const th = state.th;
  const inQc = view.filter((p) => p.stage === 'qc');
  const lanes = { auto_deliver: 0, human_review: 0, redispatch: 0, approved: 0, redispatched: 0 };
  inQc.forEach((p) => { lanes[p.lane] += 1; });
  const exceptions = inQc
    .filter((p) => p.lane === 'human_review' || p.lane === 'redispatch' || p.resolution)
    .sort((a, b) => (!!a.resolution - !!b.resolution) || (b.enterprise - a.enterprise) || (a.due_in_min - b.due_in_min));
  const open = exceptions.filter((p) => !p.resolution);
  const atRisk = open.filter((p) => p.due_in_min - elapsed < 6 * 60).length;
  const autoList = inQc.filter((p) => p.lane === 'auto_deliver');
  const minutesAuto = autoList.reduce((s, p) => s + p.minutes, 0);
  const total = inQc.length;
  const seg = [
    ['Auto-deliver', lanes.auto_deliver + lanes.approved, 'var(--good)'],
    ['Human review', lanes.human_review, 'var(--warning)'],
    ['Re-dispatch', lanes.redispatch + lanes.redispatched, 'var(--critical)'],
  ];

  return (
    <>
      <div className="layer-h">
        <div>
          <div className="eyebrow">Layer 1 · Delivery &amp; quality control</div>
          <h1>Live Production &amp; SLA Radar</h1>
          <p>Green runs itself. Only exceptions reach a human.</p>
        </div>
      </div>

      <div className="tiles" style={{ "--tiles": 5 }}>
        <Tile icon="radar" label="Scored by pre-air QC" value={total} delta={`${view.length} active projects`} />
        <Tile icon="check" label="Auto-delivered, no human touch" value={pct((lanes.auto_deliver + lanes.approved) / total)} delta={`${int(minutesAuto)} finished min`} dir="up" />
        <Tile icon="eye" label="Open human reviews" value={open.filter((p) => p.lane === 'human_review').length} delta="Targeted, timestamped tickets" />
        <Tile icon="redo" label="Re-dispatch needed" value={open.filter((p) => p.lane === 'redispatch').length} delta={`QC score below ${th.review}`} />
        <Tile icon="clock" label="Exceptions inside 6h of SLA" value={atRisk} delta={atRisk ? 'Prioritised to top of queue' : 'None'} dir={atRisk ? 'down' : 'up'} />
      </div>

      <div className="grid g-main">
        <div className="stack">
          <div className="card">
            <div className="card-h">
              <div>
                <h3 className="card-t">AI-first pre-air QC triage</h3>
                <p className="card-s">Four automated checks, then each render routes itself.</p>
              </div>
            </div>
            <div className="flow">
              <div className="flow-src">
                <div className="eyebrow">Incoming renders</div>
                <div style={{ fontSize: 22, fontWeight: 600, marginTop: 2 }} className="num">{total} stems</div>
                <div className="checks">
                  <span><Icon name="check" size={12} /> Lip-sync drift (ms)</span>
                  <span><Icon name="check" size={12} /> Prosody naturalness</span>
                  <span><Icon name="check" size={12} /> Phoneme flags</span>
                  <span><Icon name="check" size={12} /> LUFS loudness</span>
                </div>
              </div>
              <div className="flow-arrow"><Icon name="arrow" size={22} /></div>
              <div className="lanes">
                {[['auto_deliver', `Score ≥ ${th.auto}`, lanes.auto_deliver + lanes.approved, 'Ships to client'],
                  ['human_review', `${th.review} to ${th.auto}`, lanes.human_review, 'Review ticket at timestamp'],
                  ['redispatch', `Below ${th.review}`, lanes.redispatch + lanes.redispatched, 'Back to best-match producer']].map(([k, rule, n, what]) => (
                  <div className="lane" key={k}>
                    <span style={{ color: k === 'auto_deliver' ? 'var(--good)' : k === 'human_review' ? 'var(--warning)' : 'var(--critical)' }}>
                      <Icon name={k === 'auto_deliver' ? 'check' : k === 'human_review' ? 'eye' : 'redo'} size={16} />
                    </span>
                    <span><b style={{ fontWeight: 500 }}>{rule}</b><div className="faint" style={{ fontSize: 12 }}>{what}</div></span>
                    <span className="n num">{n}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="segbar" aria-hidden>{seg.map(([k, n, c]) => n > 0 && <div key={k} style={{ flex: n, background: c }} title={`${k}: ${n}`} />)}</div>
            <div className="legend">{seg.map(([k, n, c]) => <span key={k}><span className="sw" style={{ background: c }} />{k} {n}</span>)}</div>
          </div>

          <div className="card">
            <div className="card-h">
              <div>
                <h3 className="card-t">Exception queue</h3>
                <p className="card-s">Enterprise first, then time to SLA. Click a row to inspect.</p>
              </div>
              <span className="pill neutral">{open.length} open</span>
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Project</th><th>Pair</th><th>QC score</th><th>Main issue</th><th>Flags</th><th className="r">SLA</th><th>Route</th></tr></thead>
                <tbody>
                  {(allEx ? exceptions : exceptions.slice(0, 8)).map((p) => {
                    const due = p.due_in_min - elapsed;
                    return (
                      <tr key={p.id} className={`click ${p.resolution ? 'done' : ''}`} onClick={() => openInspector(p.id)}>
                        <td><div className="title">{p.title}</div><div className="sub">{p.client}{p.enterprise ? ' · Enterprise' : ''}</div></td>
                        <td className="mono">{p.pair}</td>
                        <td><ScoreBar score={p.score} auto={th.auto} review={th.review} /></td>
                        <td>{topIssue(p) ?? '—'}</td>
                        <td className="num">{p.flags.length}</td>
                        <td className={`r sla ${due < 0 ? 'breach' : due < 360 ? 'risk' : ''}`}>{hm(due)}</td>
                        <td><LanePill lane={p.lane} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {exceptions.length > 8 && (
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <button className="btn sm" onClick={() => setAllEx(!allEx)}>{allEx ? 'Show fewer' : `Show all ${exceptions.length}`}</button>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-h">
              <div>
                <h3 className="card-t">Auto-delivered</h3>
                <p className="card-s">{autoList.length} projects cleared every check and shipped without a human listen.</p>
              </div>
              <button className="btn sm" onClick={() => setShowAuto(!showAuto)}>{showAuto ? 'Hide' : 'Show'}</button>
            </div>
            {showAuto && (
              <div className="tbl-wrap"><table className="tbl"><tbody>
                {autoList.map((p) => (
                  <tr key={p.id} className="click" onClick={() => openInspector(p.id)}>
                    <td><div className="title">{p.title}</div><div className="sub">{p.client}</div></td>
                    <td className="mono">{p.pair}</td>
                    <td><ScoreBar score={p.score} auto={th.auto} review={th.review} /></td>
                    <td><LanePill lane={p.lane} /></td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </div>
        </div>
        <div className="stack">
          <DefectTracker projects={state.projects} fixed={state.fixed} dispatch={dispatch} />
        </div>
      </div>
    </>
  );
}
