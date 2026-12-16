// JavaScript mirror of ops/rules_engine.py and ops/pricing.py.
// Keep line-for-line equivalent: `npm run test:parity` checks it against fixtures
// produced by the Python build (web/src/data/parity.json).

const r1 = (x) => Math.round(x * 10) / 10;
const rn = (x, n) => { const f = 10 ** n; return Math.round(x * f) / f; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- 1. QC scoring
export const AUTO_DELIVER_AT = 96;
export const HUMAN_REVIEW_AT = 85;
export const PENALTY = {
  lipsync_per_ms_over: 1 / 30, lipsync_tolerance_ms: 40,
  prosody_target: 97, prosody_per_pt: 0.9,
  phoneme_flag: 1.2,
  lufs_tolerance_lu: 1, lufs_per_lu: 2,
};

export function qcBreakdown(p) {
  const drift = p.lipsync_drift_ms;
  const lip = drift == null ? 0 : Math.max(0, drift - PENALTY.lipsync_tolerance_ms) * PENALTY.lipsync_per_ms_over;
  const pros = Math.max(0, PENALTY.prosody_target - p.prosody) * PENALTY.prosody_per_pt;
  const phon = p.phoneme_flags * PENALTY.phoneme_flag;
  const loud = Math.max(0, Math.abs(p.lufs - p.lufs_target) - PENALTY.lufs_tolerance_lu) * PENALTY.lufs_per_lu;
  return { lipsync: rn(lip, 2), prosody: rn(pros, 2), phoneme: rn(phon, 2), loudness: rn(loud, 2) };
}

export function qcScore(p) {
  const b = qcBreakdown(p);
  return r1(Math.max(0, 100 - (b.lipsync + b.prosody + b.phoneme + b.loudness)));
}

export function route(score, autoAt = AUTO_DELIVER_AT, reviewAt = HUMAN_REVIEW_AT) {
  if (score >= autoAt) return 'auto_deliver';
  if (score >= reviewAt) return 'human_review';
  return 'redispatch';
}

// ---------------------------------------------------------------- 2. Dispatch
export const TIER_RANK = { Bench: 1, 'Tier 2': 2, 'Tier 1': 3, VIP: 4 };
export const DISPATCH_WEIGHTS = { quality: 0.3, skill_fit: 0.25, reliability: 0.2, speed: 0.15, capacity: 0.1 };

export function skillFit(complexity, tier) {
  const gap = complexity - (TIER_RANK[tier] + 1);
  return gap > 0 ? Math.max(0, 1 - 0.35 * gap) : Math.max(0, 1 - 0.08 * -gap);
}

export function dispatchParts(project, producer) {
  const hoursLeft = Math.max(1, project.due_in_min / 60);
  return {
    quality: producer.first_pass_rate,
    skill_fit: skillFit(project.complexity, producer.tier),
    reliability: producer.on_time_rate,
    speed: clamp(1 - producer.avg_tat_h / (hoursLeft * 1.5), 0, 1),
    capacity: 1 - producer.utilization,
  };
}

export function dispatchScore(project, producer, enterprise) {
  if (!producer.pairs.includes(project.pair)) return null;
  if (enterprise && TIER_RANK[producer.tier] < TIER_RANK['Tier 1']) return null;
  const parts = dispatchParts(project, producer);
  let s = 0;
  for (const k of Object.keys(DISPATCH_WEIGHTS)) s += DISPATCH_WEIGHTS[k] * parts[k];
  return r1(100 * s);
}

export function rankProducers(project, producers, enterprise, top = 3) {
  const out = [];
  for (const pr of producers) {
    const s = dispatchScore(project, pr, enterprise);
    if (s != null) out.push({ producer: pr.id, name: pr.name, tier: pr.tier, score: s });
  }
  out.sort((a, b) => b.score - a.score || (a.producer < b.producer ? -1 : 1));
  return out.slice(0, top);
}

// ---------------------------------------------------------------- 3. Tiering
export function reliabilityScore(pr) {
  const speed = clamp((48 - pr.avg_tat_h) / 36, 0, 1);
  return rn(0.5 * pr.first_pass_rate + 0.3 * pr.on_time_rate + 0.2 * speed, 3);
}
export function autoTier(pr) {
  const s = reliabilityScore(pr);
  if (s >= 0.9 && pr.jobs_30d >= 25) return 'VIP';
  if (s >= 0.86) return 'Tier 1';
  if (s >= 0.8) return 'Tier 2';
  return 'Bench';
}
export function tierChange(pr) {
  const d = TIER_RANK[autoTier(pr)] - TIER_RANK[pr.tier];
  return d > 0 ? 'promote' : d < 0 ? 'demote' : 'hold';
}

// ---------------------------------------------------------------- 4. Liquidity
export const SURGE_AT = 0.85;
export const SURGE_ACTIONS = {
  invite_bench: { label: 'Auto-invite Bench Tier-2 freelancers', short: 'Invite bench', days: 1 },
  assessment: { label: 'Launch targeted micro-assessment', short: 'Micro-assessment', days: 4 },
  rush_bounty: { label: 'Activate +15% Rush Bounty', short: '+15% Rush Bounty', days: 0 },
};

export function effectiveCapacity(pair, actions = []) {
  const perProducer = pair.capacity_per_day / pair.producers;
  const caps = [];
  for (let d = 0; d < 7; d++) {
    let c = pair.capacity_per_day;
    if (actions.includes('invite_bench') && d >= 1) c += pair.bench_available * perProducer * 0.6;
    if (actions.includes('assessment') && d >= 4) c += 2 * perProducer * 0.8;
    if (actions.includes('rush_bounty')) c *= 1.12;
    caps.push(r1(c));
  }
  return caps;
}

export function utilization(pair, actions = []) {
  const caps = effectiveCapacity(pair, actions);
  return pair.demand_7d.map((dm, i) => rn(dm / caps[i], 3));
}

export function surgeStatus(pair, actions = []) {
  const u = utilization(pair, actions);
  const caps = effectiveCapacity(pair, actions);
  const peak = Math.max(...u);
  let deficit = 0;
  pair.demand_7d.forEach((dm, i) => { deficit += Math.max(0, dm - caps[i] * SURGE_AT); });
  return {
    pair: pair.pair, peak_utilization: peak,
    days_over: u.filter((x) => x > SURGE_AT).length,
    deficit_minutes: Math.round(deficit),
    status: peak > SURGE_AT ? 'deficit' : peak > 0.75 ? 'watch' : 'ok',
  };
}

// ---------------------------------------------------------------- 5. Root cause
export const PHONEME_PATTERNS = ['PAT-ACR', 'PAT-MED', 'PAT-BRD', 'PAT-NUM'];

export function clusterDefects(projects, patterns, fixed = new Set()) {
  const agg = new Map();
  for (const p of projects) {
    const seen = new Set();
    for (const f of p.flags) {
      if (fixed.has(f.pattern)) continue;
      if (!agg.has(f.pattern)) agg.set(f.pattern, { flags: 0, projects: new Set(), minutes: 0, clients: new Set() });
      const a = agg.get(f.pattern);
      a.flags += 1;
      if (!seen.has(f.pattern)) {
        a.projects.add(p.id); a.minutes += p.minutes; a.clients.add(p.client); seen.add(f.pattern);
      }
    }
  }
  const out = [];
  for (const pat of patterns) {
    const a = agg.get(pat.id);
    if (!a) continue;
    out.push({ pattern: pat.id, name: pat.name, category: pat.category, flags: a.flags,
      projects: a.projects.size, minutes: Math.round(a.minutes), clients: [...a.clients].sort() });
  }
  return out.sort((x, y) => y.flags - x.flags || (x.pattern < y.pattern ? -1 : 1));
}

export function applyLexiconFix(project, pattern) {
  const kept = project.flags.filter((f) => f.pattern !== pattern);
  const removed = project.flags.length - kept.length;
  const phonRemoved = PHONEME_PATTERNS.includes(pattern) ? removed : 0;
  return { ...project, flags: kept, phoneme_flags: Math.max(0, project.phoneme_flags - phonRemoved) };
}

// ---------------------------------------------------------------- 6. Back-test
export const REVIEW_MIN_PER_FINISHED_MIN = 0.35;
export const FULL_REVIEW_MIN_PER_FINISHED_MIN = 1.2;

export function backtest(history, autoAt, reviewAt) {
  let auto = 0, review = 0, redis = 0, escaped = 0, caught = 0, reviewMinutes = 0, total = 0;
  for (const r of history) {
    total += r.minutes;
    const lane = route(r.score, autoAt, reviewAt);
    if (lane === 'auto_deliver') { auto++; escaped += r.defect ? 1 : 0; }
    else if (lane === 'human_review') { review++; reviewMinutes += r.minutes; caught += r.defect ? 1 : 0; }
    else { redis++; caught += r.defect ? 1 : 0; }
  }
  const n = history.length;
  const humanH = (reviewMinutes * REVIEW_MIN_PER_FINISHED_MIN) / 60;
  const baseH = (total * FULL_REVIEW_MIN_PER_FINISHED_MIN) / 60;
  return {
    jobs: n, auto_rate: rn(auto / n, 4), review_rate: rn(review / n, 4), redispatch_rate: rn(redis / n, 4),
    escaped_defects: escaped, escape_rate_per_1k: rn((1000 * escaped) / Math.max(1, auto), 2),
    caught_defects: caught, human_qc_hours: r1(humanH), baseline_qc_hours: r1(baseH),
    hours_saved_pct: rn(1 - humanH / baseH, 4),
  };
}

// ---------------------------------------------------------------- 7. Pricing (ops/pricing.py)
export const AI_COMPUTE = { Dub: 0.42, 'Podcast dub': 0.36, Audiobook: 0.21, 'Voice clone': 0.55, 'E-learning': 0.24 };
export const PAYOUT_FACTOR = { Dub: 1.15, 'Podcast dub': 1.0, Audiobook: 0.8, 'Voice clone': 1.35, 'E-learning': 0.7 };
export const PRICE_FACTOR = { Dub: 1.2, 'Podcast dub': 1.0, Audiobook: 0.78, 'Voice clone': 1.45, 'E-learning': 0.72 };
export const REVIEWER_COST_PER_HOUR = 38;
export const REWORK_COST_SHARE = 0.55;
export const RUSH_SLA_H = 24;
export const RUSH_PREMIUM = 0.45;
export const TAT_ELASTICITY = 4.3;
export const MIN_TAT_H = 12;

export function waterfall(price, payout, contentType, reviewRate, redispatchRate) {
  const rev = price * PRICE_FACTOR[contentType];
  const ai = AI_COMPUTE[contentType];
  const pay = payout * PAYOUT_FACTOR[contentType];
  const review = (reviewRate * REVIEW_MIN_PER_FINISHED_MIN * REVIEWER_COST_PER_HOUR) / 60;
  const rework = redispatchRate * pay * REWORK_COST_SHARE;
  const margin = rev - ai - pay - review - rework;
  return [
    { step: 'Client price', value: rn(rev, 3), kind: 'total' },
    { step: 'AI compute', value: rn(-ai, 3), kind: 'cost' },
    { step: 'Producer payout', value: rn(-pay, 3), kind: 'cost' },
    { step: 'Human QC review', value: rn(-review, 3), kind: 'cost' },
    { step: 'QC rework', value: rn(-rework, 3), kind: 'cost' },
    { step: 'Contribution', value: rn(margin, 3), kind: 'total' },
  ];
}

export const rushTat = (base, uplift) => r1(Math.max(MIN_TAT_H, base * Math.exp(-TAT_ELASTICITY * uplift)));
export const rushServedShare = (tat) => 1 / (1 + Math.exp((tat - RUSH_SLA_H) / 3));

export function simulate(pair, uplift, rushShare, reviewRate = 0.22, redispatchRate = 0.04, contentType = 'Dub') {
  const monthly = pair.capacity_per_day * 22;
  const stdMin = monthly * (1 - rushShare);
  const rushDemand = monthly * rushShare;
  const tat = rushTat(pair.base_tat_h, uplift);
  const served = rushServedShare(tat);
  const rushMin = rushDemand * served;
  const wf = waterfall(pair.price_per_min, pair.payout_per_min, contentType, reviewRate, redispatchRate);
  const price = wf[0].value;
  const unitEx = -(wf[1].value + wf[3].value + wf[4].value);
  const payout = -wf[2].value;
  const revenue = stdMin * price + rushMin * price * (1 + RUSH_PREMIUM);
  const cost = (stdMin + rushMin) * unitEx + stdMin * payout + rushMin * payout * (1 + uplift);
  return {
    pair: pair.pair, uplift, rush_tat_h: tat, rush_served: rn(served, 3), rush_minutes: Math.round(rushMin),
    revenue: Math.round(revenue), cost: Math.round(cost), profit: Math.round(revenue - cost),
    net_margin: revenue ? rn((revenue - cost) / revenue, 4) : 0, rush_fees: Math.round(rushMin * price * RUSH_PREMIUM),
  };
}

export function compare(pair, uplift, rushShare, ...rest) {
  const base = simulate(pair, 0, rushShare, ...rest);
  const scenario = simulate(pair, uplift, rushShare, ...rest);
  return { base, scenario, rush_fees_unlocked: scenario.rush_fees - base.rush_fees, profit_delta: scenario.profit - base.profit };
}
