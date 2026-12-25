// Vorhersage des eigenen Panzers: Gastgeber und Mitspieler mit nachgestellter Leitung.
// Start: node --test tests/predict.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createPredictor } from '../docs/js/predict.js';
import { encodeSnapshot, decodeSnapshot, encodeMission, decodeMission, createReplica, createSnapshotBuffer, createClock, SNAP_MS, INPUT_MS } from '../docs/js/net.js';
import { createGame, step, drainEvents, angleDiff, PLAYER_R } from '../docs/js/sim.js';
import { MISSIONS } from '../docs/js/levels.js';

const DT = 1000 / 60;
function dice(seed) { let t = seed; return () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }

// way: einfacher Weg in ms, wobble: zufällig dazu, loss: Anteil verlorener Pakete
function play({ way = 50, wobble = 0, loss = 0, seconds = 6, thumb, mission = 0, tune, seed = 1 }) {
  const rnd = dice(seed);
  const host = createGame({ seats: [{ bot: true }, {}, null, null], lives: Infinity, startMission: mission, seed: 3, friendlyFire: false });
  host.enemies.length = 1;                         // einer bleibt stehen, damit der Einsatz läuft
  for (let i = 0; i < 245; i++) step(host, [null, null, null, null], 1 / 60); // Ansage vorbei
  tune?.(host);
  drainEvents(host);
  const skew = 123456;                             // die Uhren der Geräte haben nichts miteinander zu tun
  const toHost = [], toClient = [];
  const post = (line, at, data) => { if (rnd() >= loss) line.push({ at: at + way + rnd() * wobble, data }); };
  const take = (line, now) => { const due = line.filter((m) => m.at <= now).sort((a, b) => a.at - b.at); for (const m of due) line.splice(line.indexOf(m), 1); return due.map((m) => m.data); };
  let held = null, ack = null, tap = false, seen = 0, seq = 0, snapAt = 0;
  const buffer = createSnapshotBuffer(), clock = createClock(), pre = createPredictor();
  const game = createReplica(decodeMission(JSON.parse(JSON.stringify(encodeMission(host, { seq: ++seq, gen: 1, at: skew })))), MISSIONS);
  let n = 0, shots = 0, sentAt = -1e9;
  const frames = [];
  const truth = [];
  let knalls = 0, hostShots = 0;
  const news = [];                                 // Ereignisse vom Gastgeber mit Uhrzeit
  for (let now = 0; now < seconds * 1000; now += DT) {
    // Gastgeber
    for (const m of take(toHost, now)) {
      if (ack && m.n <= ack.n) continue;
      ack = { n: m.n, at: now };
      if (m.fc > seen) tap = true;
      seen = m.fc; held = m;
    }
    const inp = held && { ...held, fire: held.fire || tap };
    if (tap) host.players[1].fireHeld = false;
    tap = false;
    step(host, [null, inp, null, null], 1 / 60);
    for (const e of drainEvents(host)) if (e.type === 'fire' && e.owner.kind === 'p') { hostShots++; news.push({ at: now + skew, seen: now + way + wobble }); }
    truth.push({ now, x: host.players[1].x, y: host.players[1].y });
    if (now - snapAt >= SNAP_MS - 1) {
      snapAt = now;
      post(toClient, now, JSON.stringify(encodeSnapshot(host, { seq: ++seq, gen: 1, at: now + skew, acks: [null, ack && [ack.n, now - ack.at], null, null] })));
    }
    // Mitspieler
    for (const raw of take(toClient, now)) {
      const s = decodeSnapshot(JSON.parse(raw));
      if (!buffer.push(s)) continue;
      clock.sample(s.at, now);
      pre.correct(s, 1, now);
    }
    const t = clock.play(now);
    if (t === null) continue;
    const want = { mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false, ...thumb(now, frames) };
    if (want.tap) shots++;
    buffer.sample(t, game);
    for (const e of pre.advance(game, want, buffer.latest.phase, now)) if (e.type === 'fire') knalls++;
    while (news.length && news[0].seen <= now && news[0].at <= t) { news.shift(); if (!pre.already()) knalls++; }
    pre.show(game, 1, clock.delay);
    if (want.tap || now - sentAt >= INPUT_MS - 1) { sentAt = now; post(toHost, now, { n: ++n, mx: want.mx, my: want.my, aim: want.aim, autoAim: false, fire: want.fire, mine: false, fc: shots }); pre.sent(n, now); }
    const o = game.players[1];
    frames.push({ now, x: o.x, y: o.y, aim: o.aim, active: pre.active, shells: game.shells.map((b) => ({ id: b.id, x: b.x, y: b.y, own: b.owner.kind === 'p', rocket: b.rocket })) });
  }
  return { host, game, frames, truth, pre, clock, knalls, hostShots };
}
const jumps = (frames) => frames.slice(1).map((f, i) => Math.hypot(f.x - frames[i].x, f.y - frames[i].y));

describe('Eigener Panzer beim Mitspieler', () => {
  test('fährt im selben Bild los, in dem der Daumen drückt', () => {
    const r = play({ way: 80, seconds: 3, thumb: (now) => (now > 1500 ? { mx: 1 } : {}) });
    const first = r.frames.find((f) => f.now > 1500);
    const still = r.frames.findLast((f) => f.now <= 1500);
    const later = r.frames.find((f) => f.now > 1500 + 70);
    assert.ok(first.active);
    assert.ok(later.x - still.x > 0.08, `nach 70 ms erst ${later.x - still.x} Kacheln, obwohl der Weg hin und zurück 160 ms dauert`);
  });

  const zigzag = (now) => { const k = Math.floor(now / 700) % 4; return { mx: [1, 0, -1, 0][k], my: [0, 1, 0, -1][k] }; };
  for (const [name, line] of [['WLAN', { way: 8, wobble: 6 }], ['Mobilfunk', { way: 45, wobble: 40, loss: 0.03 }], ['schlecht', { way: 90, wobble: 80, loss: 0.12 }]]) {
    test(`bleibt beim Gastgeber und ruckelt nicht (${name})`, () => {
      const r = play({ ...line, seconds: 8, thumb: (now) => (now < 7000 ? zigzag(now) : {}) });
      const end = r.frames.at(-1), real = r.truth.at(-1);
      assert.ok(Math.hypot(end.x - real.x, end.y - real.y) < 0.05, `steht am Ende ${Math.hypot(end.x - real.x, end.y - real.y)} daneben`);
      const moving = jumps(r.frames.filter((f) => f.now > 600));
      assert.ok(Math.max(...moving) < 0.16, `größter Satz in einem Bild: ${Math.max(...moving)}`); // volle Fahrt sind 0,052
      for (const f of r.frames) assert.ok(f.x >= PLAYER_R - 1e-9 && f.y >= PLAYER_R - 1e-9);
    });
  }

  test('ein Tipp zählt trotz verlorener Pakete genau einmal, auch im Ohr', () => {
    let next = 1000, fired = 0;
    const r = play({
      way: 50, wobble: 30, loss: 0.2, seconds: 9, seed: 5,
      thumb: (now) => { const tap = now >= next && fired < 7; if (tap) { next += 900; fired++; } return { aim: 0.3 + fired * 0.11, my: Math.floor(now / 450) % 2 ? 1 : -1, tap }; },
    });
    assert.equal(fired, 7);
    assert.ok(r.host.players[1].alive);
    assert.equal(r.hostShots, 7);
    assert.equal(r.knalls, 7);
  });

  test('das eigene Geschoss ist sofort da und geht ohne Sprung in das echte über', () => {
    let done = false;
    const r = play({ way: 60, wobble: 10, seconds: 3.2, thumb: (now) => { const tap = now > 1500 && !done; if (tap) done = true; return { aim: 0, tap }; } });
    const seen = r.frames.filter((f) => f.now > 1500 && f.shells.some((b) => b.own));
    assert.ok(seen[0].now - 1500 < 40, 'im selben Bild zu sehen');
    const ids = new Set(seen.flatMap((f) => f.shells.filter((b) => b.own).map((b) => b.id)));
    assert.equal(ids.size, 1, 'eine durchgehende Spur');
    const path = seen.map((f) => f.shells.find((b) => b.own)).filter(Boolean);
    const steps = path.slice(1).map((b, i) => b.x - path[i].x);
    assert.ok(Math.min(...steps) > -0.02 && Math.max(...steps) < 0.25, `Schritte von ${Math.min(...steps)} bis ${Math.max(...steps)}`);
  });

  test('geladene Raketen fliegen sofort als Raketen los, danach wieder gewöhnliche Geschosse', () => {
    let next = 1200, n = 0;
    const r = play({
      way: 60, wobble: 10, seconds: 7, tune: (host) => { host.players[1].load = 'rakete'; host.players[1].rounds = 2; },
      thumb: (now) => { const tap = now >= next && n < 3; if (tap) { next += 1700; n++; } return { aim: 0, tap }; },
    });
    assert.equal(r.hostShots, 3); assert.equal(r.knalls, 3);
    assert.equal(r.host.players[1].rounds, 0);
    const first = [1200, 2900, 4600].map((at) => r.frames.find((f) => f.now > at + 20 && f.shells.some((b) => b.own)));
    assert.ok(first.every((f, i) => f.now - [1200, 2900, 4600][i] < 60), 'sofort zu sehen');
    assert.deepEqual(first.map((f) => f.shells.findLast((b) => b.own).rocket), [true, true, false]);
  });

  test('der Turm folgt sofort', () => {
    const r = play({ way: 100, seconds: 2.5, thumb: (now) => ({ aim: now > 1500 ? 2 : 0 }) });
    const f = r.frames.find((x) => x.now > 1500);
    assert.ok(Math.abs(angleDiff(f.aim, 2)) < 1e-6);
  });

  test('der Rückstand der Anzeige richtet sich nach der Leitung', () => {
    const calm = play({ way: 8, wobble: 2, seconds: 6, thumb: () => ({}) }), rough = play({ way: 60, wobble: 120, seconds: 6, thumb: () => ({}) });
    assert.ok(calm.clock.delay < 70, `ruhig: ${calm.clock.delay}`);
    assert.ok(rough.clock.delay > 100, `wacklig: ${rough.clock.delay}`);
  });
});
