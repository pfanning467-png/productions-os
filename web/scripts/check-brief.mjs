// Every number the voice brief says must match the sandbox data.
import { readFileSync } from 'node:fs';
import * as E from '../src/lib/engine.js';

const ops = JSON.parse(readFileSync(new URL('../src/data/ops.json', import.meta.url)));
const script = readFileSync(new URL('../../ops/brief/script.txt', import.meta.url), 'utf8');
const qc = ops.projects.filter((p) => p.stage === 'qc').map((p) => ({ ...p, lane: E.route(E.qcScore(p)) }));
const pair = (c) => ops.pairs.find((p) => p.pair === c);
const lex = ops.projects.find((p) => p.title.startsWith('Episode #452'));
const lsd = lex.flags.find((f) => f.pattern === 'PAT-LSD');
const acr = E.clusterDefects(ops.projects, ops.patterns).find((d) => d.pattern === 'PAT-ACR');
const checks = [
  ['PT-BR spike 34%', pair('EN-PT-BR').shock === 1.34, /thirty-four percent/],
  ['DE spike 41%', pair('EN-DE').shock === 1.41, /forty-one percent/],
  ['DE past capacity Friday', E.utilization(pair('EN-DE'))[2] > 1, /German runs past capacity on Friday/],
  ['PT-BR at capacity by weekend', Math.max(...E.utilization(pair('EN-PT-BR')).slice(3, 5)) > 0.98, /Portuguese hits it by the weekend/],
  ['31 scored', qc.length === 31, /thirty-one projects/],
  ['18 auto', qc.filter((p) => p.lane === 'auto_deliver').length === 18, /Eighteen passed/],
  ['13 exceptions', qc.filter((p) => p.lane !== 'auto_deliver').length === 13, /Thirteen need attention/],
  ['Lex lip-sync 9:40', Math.floor(lsd.t / 60) === 9 && Math.floor(lsd.t % 60) === 40, /nine minutes forty/],
  ['4 Headspace flagged', qc.filter((p) => p.client === 'Headspace' && p.lane !== 'auto_deliver').length === 4, /Four Headspace/],
  ['acronyms 8 projects', acr.projects === 8, /across eight projects/],
];
let bad = 0;
for (const [name, ok, re] of checks) {
  const said = re.test(script);
  if (!ok || !said) { bad++; console.log(`✗ ${name} (data ${ok ? 'ok' : 'MISMATCH'}, script ${said ? 'ok' : 'MISSING'})`); }
}
console.log(bad ? `${bad} brief checks failed` : `All ${checks.length} brief claims match the data`);
process.exit(bad ? 1 : 0);
