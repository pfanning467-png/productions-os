import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, LanePill, Pill, ScoreBar, Icon } from './ui.jsx';
import { rng, ts, hm } from '../lib/format.js';
import { PATTERN, DATA, CLIENT_TIER } from '../lib/store.js';
import * as E from '../lib/engine.js';

const CAT_COLOR = { pronunciation: 'var(--series-1)', linguistic: 'var(--series-3)', timing: 'var(--series-2)', prosody: 'var(--series-5)', technical: 'var(--series-4)' };

function Waveform({ project, selected, onSelect, playhead }) {
  const canvas = useRef(null);
  const dur = project.duration_s || 600;
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const r = rng(project.id);
    const n = Math.floor(w / 3);
    let env = 0.5;
    // shade flagged regions
    for (const f of project.flags) {
      const x = (f.t / dur) * w;
      g.fillStyle = 'rgba(241,138,89,0.10)';
      g.fillRect(x - 10, 0, 20, h);
    }
    for (let i = 0; i < n; i++) {
      env += (r() - 0.5) * 0.18;
      env = Math.max(0.15, Math.min(0.95, env));
      const pause = r() < 0.06;
      const a = pause ? 0.04 : env * (0.45 + r() * 0.55);
      const x = i * 3;
      const t = (x / w) * dur;
      g.fillStyle = playhead != null && t <= playhead ? '#efefef' : '#4a4a4a';
      const bh = a * (h - 8);
      g.fillRect(x, (h - bh) / 2, 2, bh);
    }
  }, [project, playhead, dur]);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ts(f * dur));
  return (
    <div className="wavebox">
      <canvas ref={canvas} />
      {project.flags.map((f, i) => (
        <button key={i} className={`marker ${selected === i ? 'sel' : ''}`} title={`${ts(f.t)} · ${PATTERN[f.pattern].name}`}
          style={{ left: `calc(10px + (100% - 20px) * ${f.t / dur})`, background: CAT_COLOR[PATTERN[f.pattern].category] }}
          onClick={() => onSelect(i)} aria-label={`Flag at ${ts(f.t)}`} />
      ))}
      <div className="timeaxis">{ticks.map((t, i) => <span key={i}>{t}</span>)}</div>
    </div>
  );
}

export default function Inspector({ project, th, producers, elapsed, dispatch, onClose }) {
  const [sel, setSel] = useState(0);
  const [playhead, setPlayhead] = useState(project.flags[0]?.t ?? null);
  const flag = project.flags[sel];
  const enterprise = CLIENT_TIER[project.client] === 'Enterprise';
  const candidates = useMemo(() => E.rankProducers(project, producers, enterprise, 3).filter((c) => c.producer !== project.producer), [project, producers, enterprise]);
  const current = producers.find((p) => p.id === project.producer);
  const due = project.due_in_min - elapsed;
  const parts = [['Lip-sync drift', project.breakdown.lipsync, project.lipsync_drift_ms != null ? `${project.lipsync_drift_ms} ms` : 'n/a'],
    ['Prosody', project.breakdown.prosody, `${project.prosody} / 100`],
    ['Pronunciation', project.breakdown.phoneme, `${project.phoneme_flags} phoneme flags`],
    ['Loudness', project.breakdown.loudness, `${project.lufs} LUFS (target ${project.lufs_target})`]];
  const maxPen = Math.max(4, ...parts.map((p) => p[1]));
  const resolved = !!project.resolution;

  useEffect(() => { if (flag) setPlayhead(flag.t); }, [sel]); // eslint-disable-line

  const fixWith = flag && !resolved && ['PAT-ACR', 'PAT-MED', 'PAT-BRD', 'PAT-NUM'].includes(flag.pattern);
  const after = fixWith ? E.qcScore(E.applyLexiconFix(project, flag.pattern)) : null;

  return (
    <Modal onClose={onClose} wide
      title={<div className="row"><span className="card-t" style={{ fontSize: 17 }}>{project.title}</span><LanePill lane={project.lane} /></div>}
      sub={<>{project.client} · {project.content_type} · {project.pair} · {project.minutes} finished min · SLA <span className={due < 360 ? 'sla risk' : 'sla'}>{hm(due)}</span> · {project.id}</>}
      footer={resolved ? <span className="muted">Resolved: {project.resolution === 'approved' ? 'approved and delivered' : 're-dispatched'}. Logged to the audit trail.</span> : <>
        {fixWith && (
          <button className="btn" onClick={() => dispatch({ type: 'FIX_PROJECT', id: project.id, pattern: flag.pattern })}>
            <Icon name="book" /> Apply lexicon fix &amp; re-score ({project.score} → {after})
          </button>
        )}
        {candidates[0] && (
          <button className="btn" onClick={() => { dispatch({ type: 'REDISPATCH', id: project.id, producer: candidates[0].producer, name: candidates[0].name, score: candidates[0].score }); onClose(); }}>
            <Icon name="redo" /> Re-dispatch to {candidates[0].name}
          </button>
        )}
        <button className="btn primary" onClick={() => { dispatch({ type: 'APPROVE', id: project.id }); onClose(); }}>
          <Icon name="check" /> Approve &amp; deliver
        </button>
      </>}>
      <div className="grid g-3-2">
        <div className="stack">
          <div>
            <div className="row between" style={{ marginBottom: 8 }}>
              <span className="eyebrow">Waveform &amp; diff inspector</span>
              <span className="faint" style={{ fontSize: 12 }}>{project.flags.length} flags · click a marker</span>
            </div>
            <Waveform project={project} selected={sel} onSelect={setSel} playhead={playhead} />
            <div className="legend" style={{ marginTop: 8 }}>
              {Object.entries(CAT_COLOR).map(([k, c]) => <span key={k}><span className="sw" style={{ background: c }} />{k}</span>)}
            </div>
          </div>
          {flag ? (
            <div>
              <div className="row between">
                <div className="row">
                  <b className="num">{ts(flag.t)}</b>
                  <span>{PATTERN[flag.pattern].name}</span>
                  <Pill tone={flag.severity === 'major' ? 'serious' : 'neutral'}>{flag.severity}</Pill>
                </div>
                <div className="row">
                  <button className="btn sm ghost" disabled={sel === 0} onClick={() => setSel(sel - 1)}>← Prev</button>
                  <button className="btn sm ghost" disabled={sel >= project.flags.length - 1} onClick={() => setSel(sel + 1)}>Next →</button>
                </div>
              </div>
              <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{flag.detail}</p>
              <div className="diff">
                <div><div className="lbl">Source</div>{flag.source}</div>
                <div><div className="lbl">AI output at {ts(flag.t)}</div><span className="bad">{flag.output}</span></div>
                <div className="fix"><div className="lbl">Suggested fix</div>{flag.fix}</div>
              </div>
            </div>
          ) : <div className="empty">No open flags. The score is held back by small, distributed penalties only.</div>}
        </div>
        <div className="stack">
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <div className="row between" style={{ marginBottom: 10 }}>
              <span className="eyebrow">Automated QC</span>
              <ScoreBar score={project.score} auto={th.auto} review={th.review} />
            </div>
            <div className="breakdown">
              {parts.map(([k, pen, raw]) => (
                <div className="row" key={k}>
                  <span>{k}</span>
                  <span className="track" title={raw}><div style={{ width: `${(pen / maxPen) * 100}%` }} /></span>
                  <span className="num muted" style={{ textAlign: 'right' }}>−{pen.toFixed(1)}</span>
                </div>
              ))}
            </div>
            <p className="faint" style={{ fontSize: 12, margin: '10px 0 0' }}>Penalty points by check. Auto-deliver ≥ {th.auto}, human review ≥ {th.review}.</p>
          </div>
          <div className="card" style={{ background: 'var(--surface-2)' }}>
            <span className="eyebrow">Dispatch</span>
            <p style={{ margin: '6px 0 10px', fontSize: 13 }}>Current: <b>{current?.name ?? 'Unassigned'}</b> {current && <span className="muted">({current.tier}, first-pass {Math.round(current.first_pass_rate * 100)}%)</span>}</p>
            <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Best re-dispatch matches {enterprise && '(enterprise: Tier 1+ only)'}</div>
            {candidates.length ? candidates.map((c) => (
              <div key={c.producer} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
                <span>{c.name} <span className="faint">· {c.tier}</span></span>
                <b className="num">{c.score}</b>
              </div>
            )) : <div className="faint">No eligible producer: trigger surge actions in Layer 2.</div>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export { DATA };
