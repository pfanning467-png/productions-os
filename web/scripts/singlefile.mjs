// Packs web/dist into one self-contained HTML file (JS, CSS, brief audio and timing inlined)
// so the prototype can be opened by double-clicking, with no server. Run after `npm run build`.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const out = process.argv[2] || join(dist, 'productions-os.html');
let html = readFileSync(join(dist, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g,
  (_, f) => `<style>${readFileSync(join(dist, f), 'utf8')}</style>`);
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
const scripts = [];
html = html.replace(/<script type="module"[^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/g, (_, f) => {
  scripts.push(readFileSync(join(dist, f), 'utf8').replace(/<\/script/gi, '<\\/script'));
  return '';
});
const brief = {
  alignment: JSON.parse(readFileSync(join(dist, 'brief/alignment.json'), 'utf8')),
  audio: 'data:audio/mpeg;base64,' + readFileSync(join(dist, 'brief/morning-brief.mp3')).toString('base64'),
};
const tail = `<script>window.__BRIEF=${JSON.stringify(brief)}</script>\n` +
  scripts.map((s) => `<script type="module">${s}</script>`).join('\n');
html = html.replace("</body>", () => `${tail}\n</body>`);
writeFileSync(out, html);
console.log(`Wrote ${out} (${(html.length / 1e6).toFixed(1)} MB)`);
