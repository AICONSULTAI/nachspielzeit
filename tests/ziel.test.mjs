import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assistAim } from '../docs/js/ai.js';
import { createGame } from '../docs/js/sim.js';

test('Zielhilfe rastet nur auf sichtbare, freie Feinde nahe der Linie ein', () => {
  const g = createGame({ seats: [{ bot: false }, null, null, null], lives: 3, startMission: 0, seed: 1 }), p = g.players[0], e = g.enemies[0];
  g.enemies.length = 1;
  Object.assign(p, { x: 3.5, y: 15.5 }); Object.assign(e, { x: 12.5, y: 15.5, hidden: false });
  assert.equal(assistAim(g, p, 0.05), 0);
  assert.equal(assistAim(g, p, 0.12), 0.12, 'zu weit daneben');
  e.hidden = true;
  assert.equal(assistAim(g, p, 0.05), 0.05, 'verrät keine unsichtbaren Feinde');
  e.hidden = false; Object.assign(e, { x: 3.5, y: 3.5 });
  assert.equal(assistAim(g, p, -Math.PI / 2 + 0.05), -Math.PI / 2 + 0.05, 'Wand dazwischen');
});
