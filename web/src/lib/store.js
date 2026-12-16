import ops from '../data/ops.json';
import * as E from './engine.js';

export const DATA = ops;
export const CLIENT_TIER = Object.fromEntries(ops.clients.map((c) => [c.name, c.tier]));
export const PATTERN = Object.fromEntries(ops.patterns.map((p) => [p.id, p]));
export const PAIR = Object.fromEntries(ops.pairs.map((p) => [p.pair, p]));

const stamp = () => new Date();

export function initialState() {
  return {
    projects: ops.projects.map((p) => ({ ...p, resolution: null })),
    producers: ops.producers.map((p) => ({ ...p })),
    pairActions: {},
    fixed: [],
    th: { auto: E.AUTO_DELIVER_AT, review: E.HUMAN_REVIEW_AT },
    log: [{ t: stamp(), msg: 'Sandbox loaded: 40 projects scored by the rules engine, 16 language pairs forecast.' }],
    toast: null,
  };
}

const log = (s, msg) => [{ t: stamp(), msg }, ...s.log].slice(0, 80);

export function reducer(s, a) {
  switch (a.type) {
    case 'APPROVE': {
      const p = s.projects.find((x) => x.id === a.id);
      return { ...s, projects: s.projects.map((x) => (x.id === a.id ? { ...x, resolution: 'approved' } : x)),
        log: log(s, `Approved ${p.title} (${p.client}) for delivery after targeted review.`),
        toast: `Approved and released to ${p.client}` };
    }
    case 'REDISPATCH': {
      const p = s.projects.find((x) => x.id === a.id);
      return { ...s, projects: s.projects.map((x) => (x.id === a.id ? { ...x, resolution: 'redispatched', producer: a.producer } : x)),
        log: log(s, `Re-dispatched ${p.title} to ${a.name} (match score ${a.score}).`),
        toast: `Re-dispatched to ${a.name}` };
    }
    case 'FIX_PROJECT': {
      const p = s.projects.find((x) => x.id === a.id);
      const before = E.qcScore(p);
      const q = E.applyLexiconFix(p, a.pattern);
      const after = E.qcScore(q);
      return { ...s, projects: s.projects.map((x) => (x.id === a.id ? q : x)),
        log: log(s, `Applied ${E_name(a.pattern)} fix to ${p.title}: QC ${before} → ${after}.`),
        toast: `Re-scored: ${before} → ${after}` };
    }
    case 'PUSH_LEXICON': {
      let touched = 0, nowAuto = 0;
      const projects = s.projects.map((p) => {
        if (!p.flags.some((f) => f.pattern === a.pattern)) return p;
        touched++;
        const q = E.applyLexiconFix(p, a.pattern);
        if (p.stage === 'qc' && !p.resolution && E.route(E.qcScore(p), s.th.auto, s.th.review) !== 'auto_deliver'
          && E.route(E.qcScore(q), s.th.auto, s.th.review) === 'auto_deliver') nowAuto++;
        return q;
      });
      return { ...s, projects, fixed: [...s.fixed, a.pattern],
        log: log(s, `Pushed global pronunciation dictionary update for "${E_name(a.pattern)}" across ${touched} active projects; ${nowAuto} now clear auto-delivery.`),
        toast: `Lexicon pushed to ${touched} projects · ${nowAuto} now auto-deliver` };
    }
    case 'TOGGLE_SURGE': {
      const cur = s.pairActions[a.pair] || [];
      const on = cur.includes(a.action);
      const next = on ? cur.filter((x) => x !== a.action) : [...cur, a.action];
      return { ...s, pairActions: { ...s.pairActions, [a.pair]: next },
        log: log(s, `${on ? 'Cancelled' : 'Triggered'} "${E.SURGE_ACTIONS[a.action].label}" for ${a.pair}.`),
        toast: on ? `Cancelled for ${a.pair}` : `${E.SURGE_ACTIONS[a.action].short} triggered for ${a.pair}` };
    }
    case 'APPLY_TIERS': {
      let up = 0, down = 0;
      const producers = s.producers.map((p) => {
        const c = E.tierChange(p);
        if (c === 'hold') return p;
        c === 'promote' ? up++ : down++;
        return { ...p, tier: E.autoTier(p) };
      });
      return { ...s, producers, log: log(s, `Auto-tiering applied: ${up} promoted, ${down} moved down. VIP pool feeds enterprise accounts.`),
        toast: `${up} promoted · ${down} moved down` };
    }
    case 'SET_TH':
      return { ...s, th: a.th, log: log(s, `Routing policy set: auto-deliver ≥ ${a.th.auto}, human review ≥ ${a.th.review}.`),
        toast: `Live routing policy updated (${a.th.auto} / ${a.th.review})` };
    case 'LOG':
      return { ...s, log: log(s, a.msg), toast: a.toast ?? s.toast };
    case 'TOAST':
      return { ...s, toast: a.msg };
    case 'RESET':
      return { ...initialState(), toast: 'Sandbox reset' };
    default:
      return s;
  }
}

function E_name(id) { return PATTERN[id]?.name ?? id; }

export function decorate(p, th) {
  const score = E.qcScore(p);
  const lane = p.resolution || (p.stage === 'qc' ? E.route(score, th.auto, th.review) : null);
  return { ...p, score, lane, breakdown: E.qcBreakdown(p), enterprise: CLIENT_TIER[p.client] === 'Enterprise' };
}

export function topIssue(p) {
  const b = p.breakdown;
  const k = Object.entries(b).sort((a, c) => c[1] - a[1])[0];
  if (!k || k[1] === 0) return null;
  return { lipsync: 'Lip-sync drift', prosody: 'Prosody', phoneme: 'Pronunciation', loudness: 'Loudness' }[k[0]];
}
