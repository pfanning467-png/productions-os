import { readFileSync } from 'node:fs';
import { runParity } from '../src/lib/parity.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const res = runParity(load('../src/data/ops.json'), load('../src/data/parity.json'));
const bad = res.filter((r) => !r.ok);
for (const r of bad) console.log(`✗ ${r.name}\n  js: ${JSON.stringify(r.js)}\n  py: ${JSON.stringify(r.py)}`);
console.log(bad.length ? `${bad.length}/${res.length} parity checks FAILED` : `All ${res.length} parity checks pass: JS engine == Python engine`);
process.exit(bad.length ? 1 : 0);
