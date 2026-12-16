import { useEffect, useMemo, useReducer, useState } from 'react';
import { reducer, initialState, decorate, DATA, PAIR } from './lib/store.js';
import * as E from './lib/engine.js';
import { Icon } from './components/ui.jsx';
import BriefPlayer from './components/BriefPlayer.jsx';
import Inspector from './components/Inspector.jsx';
import { CodeDrawer } from './components/Code.jsx';
import SlaRadar from './layers/SlaRadar.jsx';
import Liquidity from './layers/Liquidity.jsx';
import Economics from './layers/Economics.jsx';
import OpsCode from './layers/OpsCode.jsx';
import { hm, eurK, ts, pct } from './lib/format.js';

const LAYERS = [
  { id: 'radar', n: 1, label: 'SLA Radar' },
  { id: 'liquidity', n: 2, label: 'Talent Liquidity' },
  { id: 'economics', n: 3, label: 'Unit Economics' },
  { id: 'code', n: 4, label: 'Ops-as-Code' },
];
const T0 = Date.now();

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const [layer, setLayer] = useState(() => (LAYERS.find((l) => `#${l.id}` === window.location.hash) ? window.location.hash.slice(1) : 'radar'));
  const [inspect, setInspect] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [focusPair, setFocusPair] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!state.toast) return; const t = setTimeout(() => dispatch({ type: 'TOAST', msg: null }), 3200); return () => clearTimeout(t); }, [state.toast]);
  useEffect(() => { window.history.replaceState(null, '', `#${layer}`); window.scrollTo({ top: 0 }); }, [layer]);

  const elapsed = (now - T0) / 60000;
  const view = useMemo(() => state.projects.map((p) => decorate(p, state.th)), [state.projects, state.th]);
  const openReviews = view.filter((p) => p.stage === 'qc' && !p.resolution && (p.lane === 'human_review' || p.lane === 'redispatch'));
  const deficitPairs = DATA.pairs.filter((p) => E.surgeStatus(p, state.pairActions[p.pair] || []).status === 'deficit');
  const pendingTiers = state.producers.filter((p) => E.tierChange(p) !== 'hold').length;
  const defects = E.clusterDefects(state.projects, DATA.patterns).filter((d) => DATA.lexicon_fixes[d.pattern]);

  const goto = (l) => { setLayer(l); setDrawer(false); };
  const queue = [];
  const top = [...openReviews].sort((a, b) => (b.enterprise - a.enterprise) || (a.due_in_min - b.due_in_min))[0];
  if (top) {
    const f = top.flags.find((x) => x.pattern === 'PAT-LSD') || top.flags[0];
    queue.push({ k: 'review', t: `Review: ${top.title}`, s: `${f ? `${E_issue(f.pattern)} at ${ts(f.t)} · ` : ''}SLA ${hm(top.due_in_min - elapsed)}`, icon: 'eye', go: () => { goto('radar'); setInspect(top.id); } });
  }
  if (deficitPairs.length) {
    const worst = [...deficitPairs].sort((a, b) => E.surgeStatus(b, state.pairActions[b.pair] || []).peak_utilization - E.surgeStatus(a, state.pairActions[a.pair] || []).peak_utilization)[0];
    queue.push({ k: 'surge', t: `${deficitPairs.length} language pairs over capacity`, s: `${deficitPairs.map((p) => p.pair).join(', ')} · approve bench invites`, icon: 'alert', go: () => { goto('liquidity'); setFocusPair(worst.pair); } });
  }
  if (defects[0]) queue.push({ k: 'lex', t: `Push lexicon: ${defects[0].name}`, s: `${defects[0].flags} flags across ${defects[0].projects} projects`, icon: 'book', go: () => goto('radar') });
  if (pendingTiers) queue.push({ k: 'tier', t: `Approve ${pendingTiers} tier changes`, s: 'From freelancer performance data', icon: 'up', go: () => goto('liquidity') });
  const ja = E.compare(PAIR['EN-JA'], 0.18, 0.35);
  queue.push({ k: 'price', t: 'Japanese rush pricing: +18% payout', s: `Turnaround ${ja.base.rush_tat_h}h → ${ja.scenario.rush_tat_h}h · +${eurK(ja.profit_delta)}/mo`, icon: 'euro', go: () => goto('economics') });

  const badges = { radar: openReviews.length, liquidity: deficitPairs.length };
  const project = inspect ? view.find((p) => p.id === inspect) : null;
  const d = new Date(now);

  return (
    <>
      <div className="sandbox-banner">
        <span className="dot" />
        <span><strong>Interactive Marketplace Ops prototype</strong>, built by Paul Fanning for ElevenLabs Productions.</span>
        <span>Independent work sample, not an ElevenLabs product. All data is fictional.</span>
      </div>
      <header className="header">
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            <svg width="16" height="16" viewBox="0 0 16 16"><g fill="#ffffff"><rect x="1" y="6" width="2" height="4" rx="1" /><rect x="4.5" y="3" width="2" height="10" rx="1" /><rect x="8" y="1" width="2" height="14" rx="1" /><rect x="11.5" y="4.5" width="2" height="7" rx="1" /></g></svg>
          </div>
          <div><div className="brand-name">Productions OS</div><div className="brand-sub">Marketplace operations control room</div></div>
        </div>
        <nav className="tabs" aria-label="Layers">
          {LAYERS.map((l) => (
            <button key={l.id} className={`tab ${layer === l.id ? 'active' : ''}`} onClick={() => goto(l.id)}>
              <span className="k">{l.n}</span>{l.label}{badges[l.id] ? <span className="badge">{badges[l.id]}</span> : null}
            </button>
          ))}
        </nav>
        <div className="header-right">
          <div className="clock"><b>{d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Dublin' })}</b> Dublin<br />{d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' })} New York</div>
          <span className={`toggle ${drawer ? 'on' : ''}`} role="switch" aria-checked={drawer} tabIndex={0} onClick={() => setDrawer(!drawer)} onKeyDown={(e) => e.key === 'Enter' && setDrawer(!drawer)}>
            <span className="sw" /> <Icon name="code" /> Under the hood
          </span>
        </div>
      </header>

      <main>
        <BriefPlayer />
        <div className="queue" aria-label="Action queue">
          {queue.map((q) => (
            <button key={q.k} className="qitem" onClick={q.go}>
              <Icon name={q.icon} size={16} />
              <span><div className="qt">{q.t}</div><div className="qs">{q.s}</div></span>
            </button>
          ))}
        </div>

        {layer === 'radar' && <SlaRadar view={view} state={state} dispatch={dispatch} elapsed={elapsed} openInspector={setInspect} />}
        {layer === 'liquidity' && <Liquidity state={state} dispatch={dispatch} focusPair={focusPair} setFocusPair={setFocusPair} />}
        {layer === 'economics' && <Economics state={state} />}
        {layer === 'code' && <OpsCode state={state} dispatch={dispatch} />}
      </main>

      <footer>
        <b>© 2026 Paul Fanning.</b> Productions OS is an independent prototype made as a job-application work sample for the Marketplace Operations role at ElevenLabs.<br />
        It is not affiliated with, endorsed by or connected to ElevenLabs. All projects, volumes, prices, producers and client activity are fictional;<br />
        client and brand names are used for illustration only and imply no relationship. Source code: ops/ (Python, SQL) and web/ (React).
      </footer>

      <CodeDrawer open={drawer} layer={layer} onClose={() => setDrawer(false)} />
      {project && <Inspector project={project} th={state.th} producers={state.producers} elapsed={elapsed} dispatch={dispatch} onClose={() => setInspect(null)} />}
      {state.toast && <div className="toast" role="status">{state.toast}</div>}
    </>
  );
}

function E_issue(p) {
  return { 'PAT-LSD': 'Lip-sync drift', 'PAT-PRS': 'Flat prosody', 'PAT-LUF': 'Loudness' }[p] || 'Pronunciation';
}
