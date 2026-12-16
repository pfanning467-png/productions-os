// Parity checks: the browser engine must reproduce the Python engine's results exactly.
// Used by `npm run test:parity` (Node) and by the live badge in Layer 4 (browser).
import * as E from './engine.js';

export function runParity(ops, fx) {
  const results = [];
  const eq = (name, a, b) => results.push({ name, ok: JSON.stringify(a) === JSON.stringify(b), js: a, py: b });
  const tiers = Object.fromEntries(ops.clients.map((c) => [c.name, c.tier]));
  const byId = Object.fromEntries(ops.projects.map((p) => [p.id, p]));
  const prById = Object.fromEntries(ops.producers.map((p) => [p.id, p]));

  for (const q of fx.qc) {
    const s = E.qcScore(byId[q.id]);
    eq(`qc ${q.id}`, [s, E.route(s)], [q.score, q.lane]);
  }
  for (const d of fx.dispatch) {
    const p = byId[d.id];
    eq(`dispatch ${d.id}`, E.rankProducers(p, ops.producers, tiers[p.client] === 'Enterprise'), d.top);
  }
  for (const t of fx.tiers) eq(`tier ${t.id}`, [E.reliabilityScore(prById[t.id]), E.autoTier(prById[t.id])], [t.reliability, t.tier]);
  ops.pairs.forEach((p, i) => eq(`surge ${p.pair}`, E.surgeStatus(p, ['invite_bench', 'rush_bounty']), fx.surge[i]));
  [[96, 85], [94, 88], [98, 80]].forEach(([a, r], i) => eq(`backtest ${a}/${r}`, E.backtest(ops.history, a, r), fx.backtest[i]));
  eq('defects', E.clusterDefects(ops.projects, ops.patterns), fx.defects);
  const ja = ops.pairs.find((p) => p.pair === 'EN-JA');
  [0, 0.1, 0.18, 0.3].forEach((u, i) => eq(`pricing +${u * 100}%`, E.compare(ja, u, 0.35), fx.pricing[i]));
  return results;
}
