// Tests für die reinen Teile des Mehrspielers. Start: node --test tests/net.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseJoinHash, encodeSnapshot, decodeSnapshot, encodeMission, decodeMission, encodeEvents, decodeEvents,
  encodeLobby, decodeLobby, validateClientCommand, createReplica, applyTiles, createSnapshotBuffer, createClock,
  lerpAngle, EXTRAPOLATE_MS, INTERP_MS,
} from '../docs/js/net.js';
import { createRateLimiter, validatePadMessage } from '../docs/js/remote.js';
import { createGame, step, drainEvents, spawnEnemy, dropMine, W, H } from '../docs/js/sim.js';
import { botInput } from '../docs/js/ai.js';
import { MISSIONS } from '../docs/js/levels.js';
import { ENEMY_TYPES } from '../docs/js/types.js';

const wire = (m) => JSON.parse(JSON.stringify(m));
const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const DT = 1 / 60;

function running(seconds = 6, mission = 7) {
  const game = createGame({ seats: [{ bot: true }, { bot: true }, { bot: true }, { bot: true }], lives: Infinity, startMission: mission, seed: 5 });
  const events = [];
  for (let i = 0; i < seconds / DT; i++) {
    step(game, game.players.map((p) => botInput(game, p.id, DT)), DT);
    events.push(...drainEvents(game));
  }
  return { game, events };
}
function withEverything() {
  const { game, events } = running();
  ENEMY_TYPES.forEach((t, i) => spawnEnemy(game, t, 3 + i * 2, 8.5));
  game.enemies.at(-2).alive = false;
  game.shells.push({ id: 900, x: 5.123456, y: 6, vx: 5, vy: 1, rocket: false, owner: { kind: 'p', id: 1 } });
  game.shells.push({ id: 901, x: 9, y: 6, vx: -10, vy: 2, rocket: true, owner: { kind: 'e', id: 2 } });
  dropMine(game, 'p', 0, 4, 4);
  game.tally = { braun: 3, schwarz: 1 };
  return { game, events };
}

describe('Spielstand hin und zurück', () => {
  test('laufendes 4er-Spiel mit allen Gegnern und endlosen Leben', () => {
    const { game } = withEverything();
    const m = decodeMission(wire(encodeMission(game, { seq: 1, gen: 3, at: 1000 })));
    assert.ok(m);
    const r = createReplica(m, MISSIONS);
    assert.equal(r.gen, 3);
    assert.equal(r.missionIndex, game.missionIndex);
    assert.equal(r.phase, game.phase);
    assert.equal(r.settings.lives, Infinity);
    assert.equal(r.lives, Infinity);
    assert.deepEqual(r.tally, { braun: 3, schwarz: 1 });
    assert.deepEqual(Array.from(r.tiles), Array.from(game.tiles));
    for (const [i, p] of game.players.entries()) {
      const q = r.players[i];
      assert.equal(q.alive, p.alive);
      assert.equal(q.minesLeft, p.minesLeft);
      assert.equal(q.kills, p.kills);
      near(q.x, p.x); near(q.y, p.y); near(Math.sin(q.aim), Math.sin(p.aim));
    }
    assert.equal(r.enemies.length, game.enemies.length);
    assert.deepEqual(new Set(r.enemies.map((e) => e.type)), new Set(game.enemies.map((e) => e.type)));
    for (const [i, e] of game.enemies.entries()) {
      const q = r.enemies[i];
      assert.equal(q.id, e.id);
      assert.equal(q.alive, e.alive);
      if (!e.alive) continue;
      near(q.x, e.x); near(q.y, e.y);
    }
    assert.equal(r.shells.length, game.shells.length);
    assert.deepEqual(r.shells.at(-1).owner, { kind: 'e', id: 2 });
    assert.deepEqual(r.shells.slice(-2).map((b) => b.rocket), [false, true]);
    assert.equal(r.mines.length, game.mines.length);
  });
  test('geänderte Kacheln kommen an, die Fläche bleibt dasselbe Array', () => {
    const { game } = running(1, 0);
    const r = createReplica(decodeMission(wire(encodeMission(game, {}))), MISSIONS);
    const tiles = r.tiles;
    const k = game.tiles.findIndex((t) => t !== 0);
    game.tiles[k] = 0; game.tilesVersion++;
    applyTiles(r, decodeMission(wire(encodeMission(game, {}))));
    assert.equal(r.tiles, tiles);
    assert.equal(r.tiles[k], 0);
    assert.equal(r.tilesVersion, game.tilesVersion);
  });
  test('Größe bleibt klein genug für 25 Stände pro Sekunde', () => {
    const { game } = withEverything();
    assert.ok(JSON.stringify(encodeSnapshot(game, { seq: 100000, gen: 9, at: 1e7 })).length < 2500);
    assert.ok(JSON.stringify(encodeMission(game, {})).length < 16000, 'PeerJS-Grenze für eine Nachricht');
  });
  test('Ereignisse, auch mit unendlichen Leben', () => {
    const { events } = running(12, 3);
    events.push({ type: 'missionfail', index: 3, left: Infinity }, { type: 'kill', kind: 'p', id: 2, enemyType: null, x: 1, y: 2, by: { kind: 'e', id: 7 } });
    const d = decodeEvents(wire(encodeEvents(events, { gen: 1, at: 5, cleared: { kills: [[0, 3]], bonus: true, news: ['rakete', 'Unfug'] } })));
    assert.equal(d.events.length, Math.min(200, events.length));
    assert.deepEqual(d.events.map((e) => e.type), events.slice(0, 200).map((e) => e.type));
    const lost = decodeEvents(wire(encodeEvents(events.slice(-2), {}))).events;
    assert.equal(lost[0].left, Infinity);
    assert.deepEqual(lost[1].by, { kind: 'e', id: 7 });
    assert.deepEqual(d.cleared, { kills: [[0, 3]], bonus: true, news: ['rakete'] });
  });
  test('Raketenkiste, Ladung und was freigeschaltet ist', () => {
    const { game } = running(1, 0);
    game.arsenal = 2;
    game.box = { id: 77, x: 8.5, y: 6.5, kind: 'prall', age: 1.25 };
    game.players[1].load = 'rakete'; game.players[1].rounds = 2;
    const r = createReplica(decodeMission(wire(encodeMission(game, {}))), MISSIONS);
    assert.equal(r.arsenal, 2);
    assert.deepEqual([r.box.id, r.box.x, r.box.y, r.box.kind], [77, 8.5, 6.5, 'prall']);
    assert.deepEqual([r.players[1].load, r.players[1].rounds], ['rakete', 2]);
    assert.deepEqual([r.players[0].load, r.players[0].rounds], [null, 0]);
    const ev = [{ type: 'boxdrop', x: 3, y: 4, rocket: 'prall' }, { type: 'boxtake', x: 3, y: 4, id: 2, rocket: 'prall' }, { type: 'unlock', rocket: 'rakete' }];
    assert.deepEqual(decodeEvents(wire(encodeEvents(ev, {}))).events, ev);
    const bad = wire(encodeSnapshot(game, {})); bad.x = [1, 2, 3, 9, 0];
    assert.equal(decodeSnapshot(bad).box, null);
  });
  test('Aufstellung', () => {
    const l = decodeLobby(wire(encodeLobby({
      screen: 'lobby', seat: 1, seats: [{ device: 'mouse' }, { device: 'phone0', view: 'phone' }, { device: 'bot' }, null],
      lives: Infinity, mission: 4, reached: 9, paused: false, gen: 2,
    })));
    assert.equal(l.lives, Infinity);
    assert.equal(l.seat, 1);
    assert.deepEqual(l.seats[1], { device: 'phone0', view: 'phone' });
    assert.equal(l.seats[3], null);
  });
  test('bereit, kurz weg und die Quittungen für Eingaben kommen an', () => {
    const l = decodeLobby(wire(encodeLobby({ seats: [{ device: 'touch' }, { device: 'phone0', view: 'phone', ready: true }, null, null], lives: 3, away: true })));
    assert.equal(l.away, true);
    assert.deepEqual([l.seats[0].ready, l.seats[1].ready], [undefined, true]);
    const { game } = running(1);
    const s = decodeSnapshot(wire(encodeSnapshot(game, { acks: [null, [17, 12.4], null, null] })));
    assert.deepEqual(s.acks, [null, { n: 17, age: 12 }, null, null]);
    assert.deepEqual(decodeSnapshot(wire(encodeSnapshot(game, {}))).acks, [null, null, null, null]);
    assert.deepEqual(validateClientCommand({ t: 'ready', on: true, x: 1 }), { t: 'ready', on: true });
    assert.equal(validateClientCommand({ t: 'ready', on: 1 }), null);
  });
});

describe('Müll wird abgewiesen', () => {
  const junk = [null, undefined, 1, 'x', [], {}, { t: 's' }, { t: 'mission', tiles: 'x'.repeat(W * H) }, { t: 'ev', l: 1 }, { t: 'lobby' }];
  test('Decoder liefern null statt zu werfen', () => {
    for (const j of junk) {
      for (const f of [decodeSnapshot, decodeMission, decodeEvents, decodeLobby, validateClientCommand]) assert.equal(f(j), null);
    }
  });
  test('Werte werden begrenzt, Fremdes fällt weg, kein Text rutscht durch', () => {
    const s = decodeSnapshot({
      t: 's', n: 1, g: 1, at: 1, m: 1e9, ph: 1, pt: NaN, tm: -5, l: 500, k: [-3, 'x', 7], p: [[1e9, -1e9, 'a', {}, 0, 0, 1, '<b>', 500], 'x', null, null],
      e: [[1, 99], ['<img>', 0], [2, 1, 1e99], null], b: Array.from({ length: 5000 }, (_, i) => [i, 1, 1, 0, 0, 0, 0]), mn: 'x',
    });
    assert.equal(s.players[0].x, W);
    assert.equal(s.players[0].y, 0);
    assert.equal(s.players[0].alive, true);
    assert.equal(s.lives, 99);
    assert.deepEqual(s.tally, { tuerkis: 7 });
    assert.equal(s.enemies.length, 1);
    assert.ok(s.shells.length <= 96);
    assert.deepEqual(s.mines, []);
    const e = decodeEvents({ t: 'ev', g: 1, at: 1, l: [{ type: '__proto__' }, { type: 'toString' }, { type: 'corkbreak', c: 1e9, r: -4, evil: 1 }] });
    assert.deepEqual(e.events, [{ type: 'corkbreak', c: W - 1, r: 0 }]);
    const l = decodeLobby({ t: 'lobby', seats: [{ device: '<script>' }, { device: '__proto__' }, { device: 'phone1', view: 'x' }], screen: 'evil', seat: 77 });
    assert.equal(l.seats[0], null);
    assert.equal(l.seats[1], null);
    assert.deepEqual(l.seats[2], { device: 'phone1', view: null });
    assert.equal(l.screen, 'lobby');
    assert.equal(l.seat, 3);
    assert.equal(decodeMission({ t: 'mission', tv: 1, tiles: '9'.repeat(W * H), s: {} }), null);
  });
  test('Bitten und Eingaben der Mitspieler', () => {
    assert.deepEqual(validateClientCommand({ t: 'pause', on: true, x: 1 }), { t: 'pause', on: true });
    assert.equal(validateClientCommand({ t: 'pause', on: 'ja' }), null);
    assert.equal(validateClientCommand({ t: 'start' }), null);
    assert.equal(validatePadMessage({ t: 'in', mx: Infinity, my: 0, aim: null, autoAim: true, fire: false, mine: false }), null);
  });
  test('Nachrichtenflut wird gedrosselt', () => {
    let now = 0;
    const ok = createRateLimiter(3, () => now);
    assert.deepEqual([ok(), ok(), ok(), ok()], [true, true, true, false]);
    now = 1000;
    assert.equal(ok(), true);
  });
  test('Beitrittslink', () => {
    assert.equal(parseJoinHash('#raum-ABC23'), 'ABC23');
    assert.equal(parseJoinHash('#raum-abc23'), 'ABC23');
    for (const h of ['', '#ABC23', '#raum-', '#raum-ABC0D', '#raum-ABC23<', null]) assert.equal(parseJoinHash(h), null);
  });
});

describe('Folgenummern und Interpolation', () => {
  const base = () => {
    const game = createGame({ seats: [{}, null, null, null], seed: 1 });
    game.phase = 'play';
    game.enemies.length = 0;
    return game;
  };
  const snap = (game, n, at) => decodeSnapshot(wire(encodeSnapshot(game, { seq: n, gen: 1, at })));
  const replicaOf = (game) => createReplica(decodeMission(wire(encodeMission(game, { seq: 0, gen: 1, at: 0 }))), MISSIONS);

  test('veraltete und doppelte Stände fallen weg', () => {
    const b = createSnapshotBuffer();
    const g = base();
    assert.equal(b.push(snap(g, 5, 100)), true);
    assert.equal(b.push(snap(g, 4, 90)), false);
    assert.equal(b.push(snap(g, 5, 100)), false);
    assert.equal(b.push(snap(g, 6, 140)), true);
    assert.equal(b.latest.n, 6);
    b.reset();
    assert.equal(b.push(snap(g, 1, 1)), true);
  });
  test('Position und Winkel werden dazwischen gerechnet, Winkel auf kurzem Weg', () => {
    const g = base(), p = g.players[0];
    Object.assign(p, { x: 2, y: 3, aim: 3.1 });
    const r = replicaOf(g), b = createSnapshotBuffer();
    b.push(snap(g, 1, 100));
    Object.assign(p, { x: 2.4, aim: -3.1 });
    b.push(snap(g, 2, 140));
    assert.equal(b.sample(120, r), true);
    near(r.players[0].x, 2.2);
    near(Math.cos(r.players[0].aim), -1, 0.001);
    near(Math.abs(lerpAngle(3.1, -3.1, 0.5)), Math.PI, 0.001);
  });
  test('höchstens 100 ms vorausrechnen', () => {
    const g = base();
    Object.assign(g.players[0], { x: 5, y: 3, vx: 3, vy: 0 });
    const r = replicaOf(g), b = createSnapshotBuffer();
    b.push(snap(g, 1, 100));
    b.sample(150, r);
    near(r.players[0].x, 5.15);
    b.sample(5000, r);
    near(r.players[0].x, 5 + 3 * EXTRAPOLATE_MS / 1000);
  });
  test('Versetzte Panzer springen, anderes Spiel oder anderer Einsatz zählt nicht', () => {
    const g = base();
    Object.assign(g.players[0], { x: 2, y: 2 });
    const r = replicaOf(g), b = createSnapshotBuffer();
    b.push(snap(g, 1, 100));
    g.players[0].x = 20;
    b.push(snap(g, 2, 140));
    b.sample(120, r);
    near(r.players[0].x, 2);
    r.gen = 2;
    assert.equal(b.sample(120, r), false);
  });
  test('Uhr: Anzeige läuft gleichmäßig hinterher, Ausreißer zählen nicht', () => {
    const c = createClock();
    assert.equal(c.play(0), null);
    c.sample(1000, 5020);
    c.sample(1040, 5200);     // verspätet
    c.sample(1080, 5100);
    assert.equal(c.play(5120), 5120 - 4020 - INTERP_MS);
  });
});
