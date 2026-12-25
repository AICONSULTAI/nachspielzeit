import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createBuzz, signFor } from '../docs/js/buzz.js';

const me = (i) => i === 1, p = { x: 5, y: 5, alive: true };
const hit = { type: 'kill', kind: 'e', id: 3, by: { kind: 'p', id: 1 } }, lost = { type: 'kill', kind: 'p', id: 1, by: { kind: 'e', id: 3 } };
const fire = { type: 'fire', owner: { kind: 'p', id: 1 } };

describe('Vibration', () => {
  test('nur eigene Treffer, Verluste und Schüsse sind zu spüren', () => {
    assert.equal(signFor([hit], me, p), 'hit');
    assert.equal(signFor([lost], me, p), 'lost');
    assert.equal(signFor([fire], me, p), 'shot');
    assert.equal(signFor([{ ...hit, by: { kind: 'p', id: 0 } }, { ...lost, id: 0 }, { type: 'fire', owner: { kind: 'e', id: 1 } }], me, p), null);
    assert.equal(signFor([fire, hit, { type: 'boxtake', id: 1 }], me, p), 'hit');
  });
  test('Minen nur in der Nähe und solange man fährt', () => {
    assert.equal(signFor([{ type: 'explode', x: 7, y: 5 }], me, p), 'blast');
    assert.equal(signFor([{ type: 'explode', x: 17, y: 5 }], me, p), null);
    assert.equal(signFor([{ type: 'explode', x: 7, y: 5 }], me, { ...p, alive: false }), null);
  });
  test('ein Schuss schneidet den Treffer nicht ab, der eigene Verlust geht vor', () => {
    const got = []; let t = 0;
    const b = createBuzz((ms) => { got.push(ms); return true; }, () => t);
    assert.equal(b.give('hit'), true);
    t = 50; assert.equal(b.give('shot'), false);
    t = 60; assert.equal(b.give('lost'), true);
    t = 5000; assert.equal(b.give('shot'), true);
    assert.equal(got.length, 3);
  });
  test('ohne Vibration im Browser passiert nichts', () => {
    const b = createBuzz(null);
    assert.equal(b.able, false);
    assert.equal(b.give('hit'), false);
  });
});
