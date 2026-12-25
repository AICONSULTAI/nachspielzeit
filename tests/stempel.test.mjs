import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamp } from '../werkzeug/stempel.mjs';

test('die Startseite nennt den aktuellen Stand jeder Datei', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  assert.equal(html, stamp(html), 'erst „node werkzeug/stempel.mjs" laufen lassen');
  for (const f of ['css/style.css', 'js/main.js', 'js/input.js', 'js/ui.js', 'js/render/camera.js']) assert.match(html, new RegExp(`\\./${f.replaceAll('.', '\\.')}\\?v=[0-9a-f]{10}`), f);
});
