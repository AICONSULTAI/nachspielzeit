// Hängt jeder eigenen Datei in docs/index.html eine Prüfsumme an (?v=…). GitHub Pages lässt Browser Dateien zehn Minuten
// aufheben: Ohne den Stempel träfe nach einer Veröffentlichung die neue Startseite auf alte Programmteile und das Spiel startet nicht.
// Vor jedem Veröffentlichen: node werkzeug/stempel.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const docs = new URL('../docs/', import.meta.url);
const mark = (f) => `./${f}?v=${createHash('sha256').update(readFileSync(new URL(f, docs))).digest('hex').slice(0, 10)}`;

export function stamp(html) {
  const files = readdirSync(new URL('js/', docs), { recursive: true }).map((f) => `js/${String(f).replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js')).sort();
  const imports = { three: './vendor/three/three.module.min.js', ...Object.fromEntries(files.filter((f) => f !== 'js/main.js').map((f) => [`./${f}`, mark(f)])) };
  return html
    .replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">${JSON.stringify({ imports })}</script>`)
    .replace(/href="\.\/css\/style\.css[^"]*"/, `href="${mark('css/style.css')}"`)
    .replace(/src="\.\/js\/main\.js[^"]*"/, `src="${mark('js/main.js')}"`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = new URL('index.html', docs), old = readFileSync(page, 'utf8'), html = stamp(old);
  if (html !== old) writeFileSync(page, html);
  console.log(html === old ? 'Stempel waren aktuell' : 'Stempel erneuert');
}
