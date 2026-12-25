// Prüft alle 100 Einsätze. Start: node --test tests/levels.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, FIRST_RUN, enemyTypes } from '../docs/js/levels.js';
import { ENEMY, TYPE_OF } from '../docs/js/types.js';
import { createGame, step, drainEvents, W, H } from '../docs/js/sim.js';
import { botInput } from '../docs/js/ai.js';

const each = (fn) => MISSIONS.forEach((m, i) => fn(m.map, i + 1));
const find = (map, want) => { const out = []; map.forEach((row, r) => [...row].forEach((ch, c) => { if (want(ch)) out.push([c, r, ch]); })); return out; };

test('100 Einsätze in richtiger Größe mit erlaubten Zeichen', () => {
  assert.equal(MISSIONS.length, 100); assert.equal(FIRST_RUN, 20);
  each((map, n) => { assert.equal(map.length, H, `${n}`); for (const row of map) assert.match(row, new RegExp(`^[.#Hxo1-4${Object.keys(TYPE_OF).join('')}${Object.keys(TYPE_OF).join('').toLowerCase()}]{${W}}$`), `${n}`); });
});
test('vier Startplätze, alle auf derselben Seite und frei', () => each((map, n) => {
  const s = find(map, (ch) => ch >= '1' && ch <= '4');
  assert.equal(s.map((x) => x[2]).sort().join(''), '1234', `${n}`);
  assert.equal(new Set(s.map(([c]) => c < W / 2)).size, 1, `${n}`);
}));
test('Feinde stehen weit genug weg und nicht aufeinander', () => each((map, n) => {
  const s = find(map, (ch) => ch >= '1' && ch <= '4'), f = find(map, (ch) => TYPE_OF[ch.toUpperCase()]);
  for (const [c, r] of f) for (const [x, y] of s) assert.ok(Math.hypot(c - x, r - y) >= 6, `${n}: ${c},${r}`);
  f.forEach(([c, r], i) => f.slice(i + 1).forEach(([x, y]) => assert.ok(Math.hypot(c - x, r - y) >= 1.5, `${n}`)));
}));
test('jede Farbe tritt zum richtigen Einsatz zum ersten Mal auf', () => {
  const seen = {};
  MISSIONS.forEach((_, i) => enemyTypes(i, 1).forEach((t) => { seen[t] ??= i + 1; }));
  assert.deepEqual(seen, Object.fromEntries(Object.entries(ENEMY).map(([t, o]) => [t, o.first])));
  MISSIONS.forEach((_, i) => enemyTypes(i, 4).forEach((t) => assert.ok(ENEMY[t].first <= i + 1, `${t} in ${i + 1}`)));
});
test('zwischen 1 und 12 Feinde, ab drei Spielern nie weniger', () => MISSIONS.forEach((_, i) => {
  const a = enemyTypes(i, 1).length, b = enemyTypes(i, 4).length;
  assert.ok(a >= 1 && b >= a && b <= 12, `${i + 1}: ${a}/${b}`);
}));
test('keine zwei Einsätze gleich', () => assert.equal(new Set(MISSIONS.map((m) => m.map.join())).size, 100));
test('Stichproben sind für die KI zu viert schaffbar', () => {
  for (const m of [0, 4, 9, 14, 19, 29, 49, 74, 99]) {
    const g = createGame({ seats: Array(4).fill({ bot: true }), lives: 40, startMission: m, last: m, seed: m + 1 });
    let i = 0;
    for (; i < 60 * 300 && g.phase !== 'finale'; i++) { step(g, g.players.map((p, k) => botInput(g, k, 1 / 60)), 1 / 60); drainEvents(g); }
    assert.equal(g.phase, 'finale', `Einsatz ${m + 1}`);
  }
});
