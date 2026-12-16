import rulesPy from '../../../ops/rules_engine.py?raw';
import pricingPy from '../../../ops/pricing.py?raw';
import liquiditySql from '../../../ops/sql/liquidity.sql?raw';
import buildPy from '../../../ops/build_data.py?raw';
import testsPy from '../../../ops/tests/test_rules.py?raw';
import briefPy from '../../../ops/brief/generate_brief.py?raw';
import { Icon } from './ui.jsx';

export const FILES = {
  'rules_engine.py': rulesPy,
  'pricing.py': pricingPy,
  'sql/liquidity.sql': liquiditySql,
  'build_data.py': buildPy,
  'tests/test_rules.py': testsPy,
  'brief/generate_brief.py': briefPy,
};

const PY_KW = /\b(def|return|if|elif|else|for|in|not|and|or|import|from|as|class|None|True|False|with|lambda|while|continue|break|try|except|raise|yield|is)\b/;
const SQL_KW = /\b(SELECT|FROM|JOIN|ON|WHERE|GROUP BY|ORDER BY|HAVING|AS|AND|OR|IN|CASE|WHEN|THEN|ELSE|END|SUM|COUNT|MAX|MIN|ROUND|DISTINCT|DESC|ASC|LIMIT)\b/;

function highlight(line, lang) {
  const parts = [];
  const re = lang === 'sql'
    ? /(--.*$)|('(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Z_]{2,}(?: BY)?\b)/g
    : /(#.*$)|("""[^]*?"""|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|(@\w+|\b[A-Za-z_]\w*\b)/g;
  let last = 0, m;
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push(line.slice(last, m.index));
    const [tok] = m;
    let cls = null;
    if (m[1]) cls = 'tok-c';
    else if (m[2]) cls = 'tok-s';
    else if (m[3]) cls = 'tok-n';
    else if (m[4]) {
      if (lang === 'sql') cls = SQL_KW.test(tok) ? 'tok-k' : null;
      else if (PY_KW.test(tok) && tok.match(PY_KW)[0] === tok) cls = 'tok-k';
      else if (tok.startsWith('@')) cls = 'tok-d';
      else if (line.slice(re.lastIndex).startsWith('(')) cls = 'tok-f';
    }
    parts.push(cls ? <span key={m.index} className={cls}>{tok}</span> : tok);
    last = re.lastIndex;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

export function CodeView({ source, lang = 'py', maxHeight }) {
  // Mask triple-quoted docstrings line-wise for a simple, dependency-free highlighter.
  let inDoc = false;
  const lines = source.replace(/\s+$/, '').split('\n');
  return (
    <div className="code" style={maxHeight ? { maxHeight } : undefined}>
      <pre>
        {lines.map((l, i) => {
          const q = (l.match(/"""/g) || []).length;
          let content;
          if (lang === 'py' && (inDoc || q)) {
            content = <span className="tok-s">{l}</span>;
            if (q % 2 === 1) inDoc = !inDoc;
          } else content = highlight(l, lang);
          return <span className="ln" key={i}>{content}{'\n'}</span>;
        })}
      </pre>
    </div>
  );
}

// Pull one top-level Python function (or SQL query) out of a file for the drawer.
export function extract(file, name) {
  const src = FILES[file];
  if (file.endsWith('.sql')) {
    const m = src.split(/^(?=-- name: )/m).find((b) => b.startsWith(`-- name: ${name}`));
    return m ? m.trim() : '';
  }
  const lines = src.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`def ${name}(`) || l.startsWith(`${name} =`) || l.startsWith(`${name}: `));
  if (start < 0) return '';
  let end = start + 1;
  while (end < lines.length && !(/^\S/.test(lines[end]) && !lines[end].startsWith(')'))) end++;
  return lines.slice(start, end).join('\n').trimEnd();
}

const DRAWER = {
  radar: {
    title: 'Pre-air QC scoring and exception routing',
    blurb: 'Every render is scored on four automated checks. Only the exceptions reach a human: ≥ 96 ships, 85 to 96 opens a timestamped review ticket, below 85 is re-dispatched.',
    parts: [['rules_engine.py', 'qc_breakdown'], ['rules_engine.py', 'route'], ['rules_engine.py', 'cluster_defects'], ['sql/liquidity.sql', 'exception_queue']],
  },
  liquidity: {
    title: 'Supply liquidity, surge triggers and auto-tiering',
    blurb: 'Freelancer capacity is treated like grid capacity: forecast demand against producer minutes per pair, flag anything past 85% and model what each surge lever buys.',
    parts: [['rules_engine.py', 'effective_capacity'], ['rules_engine.py', 'surge_status'], ['rules_engine.py', 'auto_tier'], ['sql/liquidity.sql', 'liquidity_by_pair']],
  },
  economics: {
    title: 'Unit economics and the rush payout simulator',
    blurb: 'Margin per finished minute, and the trade-off between paying producers more for rush work and winning enterprise rush fees.',
    parts: [['pricing.py', 'waterfall'], ['pricing.py', 'rush_tat'], ['pricing.py', 'simulate']],
  },
  code: {
    title: 'Dispatch matching',
    blurb: 'Weighted match between a project’s complexity and SLA and each producer’s telemetry. Hard rules first (language, enterprise tier), then a transparent weighted score Engineering can tune.',
    parts: [['rules_engine.py', 'skill_fit'], ['rules_engine.py', 'dispatch_score'], ['rules_engine.py', 'backtest']],
  },
};

export function CodeDrawer({ open, layer, onClose }) {
  const d = DRAWER[layer];
  return (
    <aside className={`drawer ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="drawer-h">
        <div>
          <div className="eyebrow">Under the hood</div>
          <div className="card-t" style={{ marginTop: 3 }}>{d.title}</div>
          <p className="card-s">{d.blurb}</p>
        </div>
        <button className="x" onClick={onClose} aria-label="Close drawer">✕</button>
      </div>
      <div className="drawer-b stack">
        {d.parts.map(([file, fn]) => (
          <div key={file + fn}>
            <div className="row between" style={{ marginBottom: 6 }}>
              <span className="mono muted"><Icon name="code" size={12} /> ops/{file} · {fn}</span>
            </div>
            <CodeView source={extract(file, fn)} lang={file.endsWith('.sql') ? 'sql' : 'py'} />
          </div>
        ))}
        <p className="faint" style={{ fontSize: 12.5 }}>
          This is the code that produced the numbers on screen. Python builds the dataset and runs the SQL; the browser runs a JavaScript mirror of the same rules so the controls respond instantly, and the two are checked for identical results.
        </p>
      </div>
    </aside>
  );
}
