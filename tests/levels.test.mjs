// Prüft alle 100 Einsätze. Start: node --test tests/levels.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, FIRST_RUN, enemyTypes, heightsOf } from '../docs/js/levels.js';
import { ENEMY, TYPE_OF } from '../docs/js/types.js';
import { createGame, step, drainEvents, W, H } from '../docs/js/sim.js';
import { botInput } from '../docs/js/ai.js';

const each = (fn) => MISSIONS.forEach((m, i) => fn(m.map, i + 1));
const find = (map, want) => { const out = []; map.forEach((row, r) => [...row].forEach((ch, c) => { if (want(ch)) out.push([c, r, ch]); })); return out; };
const isStart = (ch) => ch >= '1' && ch <= '4';

test('100 Einsätze in richtiger Größe mit erlaubten Zeichen', () => {
  assert.equal(MISSIONS.length, 100); assert.equal(FIRST_RUN, 20);
  each((map, n) => { assert.equal(map.length, H, `${n}`); for (const row of map) assert.match(row, new RegExp(`^[.#xo1-4${Object.keys(TYPE_OF).join('')}]{${W}}$`), `${n}`); });
});
test('jeder Klotz hat eine Höhe, alles andere keine', () => MISSIONS.forEach((m, i) => {
  const high = heightsOf(m);
  [...m.map.join('')].forEach((ch, k) => assert.equal(high[k] >= 2 && high[k] <= 8, ch === '#' || ch === 'x', `${i + 1}: ${k % W},${k / W | 0}`));
}));
test('Panzerzahlen: 11 bis Einsatz 5, 32 bis 10, 84 bis 20, 125 bis 30, 540 insgesamt', () => {
  let sum = 0; const at = {};
  MISSIONS.forEach((_, i) => { sum += enemyTypes(i).length; at[i + 1] = sum; });
  assert.deepEqual([5, 10, 20, 30, 100].map((n) => at[n]), [11, 32, 84, 125, 540]);
});
test('vier freie Startplätze mit Abstand zueinander', () => each((map, n) => {
  const s = find(map, isStart);
  assert.equal(s.map((x) => x[2]).sort().join(''), '1234', `${n}`);
  s.forEach(([c, r], i) => s.slice(i + 1).forEach(([x, y]) => assert.ok(Math.hypot(c - x, r - y) >= 2, `${n}`)));
}));
test('Feinde stehen nicht aufeinander und nie direkt neben einem Startplatz', () => each((map, n) => {
  const s = find(map, isStart), f = find(map, (ch) => TYPE_OF[ch]);
  for (const [c, r] of f) for (const [x, y] of s) assert.ok(Math.hypot(c - x, r - y) >= 4, `${n}: ${c},${r}`);
  f.forEach(([c, r], i) => f.slice(i + 1).forEach(([x, y]) => assert.ok(Math.hypot(c - x, r - y) >= 1.9, `${n}`)));
}));
test('jede Farbe tritt zum richtigen Einsatz zum ersten Mal auf', () => {
  const seen = {};
  MISSIONS.forEach((_, i) => enemyTypes(i).forEach((t) => { seen[t] ??= i + 1; }));
  assert.deepEqual(seen, Object.fromEntries(Object.entries(ENEMY).map(([t, o]) => [t, o.first])));
});
test('keine zwei Einsätze gleich', () => assert.equal(new Set(MISSIONS.map((m) => m.map.join())).size, 100));
test('Stichproben sind für die KI zu viert schaffbar', () => {
  for (const m of [0, 4, 9, 14, 19, 29, 49, 74, 99]) {
    const g = createGame({ seats: Array(4).fill({ bot: true }), lives: 40, startMission: m, last: m, seed: m + 1 });
    let i = 0;
    for (; i < 60 * 300 && g.phase !== 'finale'; i++) { step(g, g.players.map((p, k) => botInput(g, k, 1 / 60)), 1 / 60); drainEvents(g); }
    assert.equal(g.phase, 'finale', `Einsatz ${m + 1}`);
  }
});
