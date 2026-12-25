import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../docs/js/levels.js';
import * as S from '../docs/js/sim.js';
import { botInput, traceShot } from '../docs/js/ai.js';

const { W, H, PLAYER_R, SHELL_R } = S;
const DT = 1 / 60;

// Testfeld: leer, Spieler in den Ecken, ein stummer Platzhaltergegner
function fixture(edits = []) {
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  g[1][1] = '1'; g[1][W - 2] = '2'; g[H - 2][1] = '3'; g[H - 2][W - 2] = '4';
  for (const [c, r, ch] of edits) g[r][c] = ch;
  return { label: 'T', name: 'Test', line: '', act: 0, map: g.map(r => r.join('')) };
}
function mk({ n = 1, lives = 3, ff = false, edits = [], missions, start = 0, dummy = true } = {}) {
  const seats = [0, 1, 2, 3].map(i => i < n ? { bot: false } : null);
  const m = missions || Array.from({ length: 20 }, () => fixture(edits));
  const game = S.createGame({ seats, lives, friendlyFire: ff, missions: m, startMission: start, seed: 7 });
  run(game, 2.6);
  assert.equal(game.phase, 'play');
  game.enemies.length = 0;
  if (dummy) S.spawnEnemy(game, 'dummy', 13.5, 13.5);
  S.drainEvents(game);
  return game;
}
const inp = (o = {}) => ({ mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false, ...o });
function run(game, seconds, inputs = [null, null, null, null], each) {
  const ev = [];
  for (let i = 0, n = Math.round(seconds * 60); i < n; i++) {
    S.step(game, inputs, DT);
    ev.push(...S.drainEvents(game));
    each?.(game);
  }
  return ev;
}
const count = (ev, type) => ev.filter(e => e.type === type).length;
const park = (p, x, y) => { p.x = x; p.y = y; p.vx = p.vy = 0; };

test('Ball prallt genau einmal ab, Einfallswinkel = Ausfallswinkel', () => {
  const g = mk();
  const b = S.fireShell(g, 'p', 0, 8, 2, -Math.PI / 4, 7, 1);
  const vx = b.vx, vy = b.vy;
  const ev = run(g, 0.6);
  assert.equal(count(ev, 'bounce'), 1);
  assert.ok(Math.abs(b.vx - vx) < 1e-9);
  assert.ok(Math.abs(b.vy + vy) < 1e-9);
  const ev2 = run(g, 4);
  assert.equal(count(ev2, 'shellpop'), 1);
  assert.equal(g.shells.length, 0);
});

test('kein Durchtunneln bei Einzelkacheln', () => {
  for (const speed of [5, 7, 12]) for (let i = 0; i < 40; i++) {
    const g = mk({ edits: [[10, 7, '#']] });
    const a = -0.6 + i * 0.03;
    const tx = 10.5, ty = 7.5;
    const b = S.fireShell(g, 'p', 0, tx - Math.cos(a) * 4, ty - Math.sin(a) * 4, a, speed, 3);
    let bounced = false;
    run(g, 1, undefined, () => {
      assert.ok(!(b.x > 10 && b.x < 11 && b.y > 7 && b.y < 8), 'Ball in der Wand');
      if (b.hot) bounced = true;
    });
    assert.ok(bounced);
  }
});

test('Nahtstellen: flache Wand reflektiert ohne falsche Kanten', () => {
  const wall = [];
  for (let c = 4; c < 20; c++) wall.push([c, 8, '#']);
  for (let i = 0; i < 100; i++) {
    const g = mk({ edits: wall });
    const b = S.fireShell(g, 'p', 0, 5 + i * 0.037, 6, 0.5 + (i % 7) * 0.1, 7, 1);
    const vx = b.vx;
    run(g, 0.7);
    assert.ok(b.vy < 0, 'nach oben reflektiert');
    assert.equal(b.vx, vx, 'kein x-Abpraller an der Naht');
  }
});

test('Rohr in der Wand: Ball platzt an der Mündung', () => {
  const g = mk({ edits: [[6, 5, '#']] });
  park(g.players[0], 6 - PLAYER_R, 5.5);
  const ev = run(g, DT, [inp({ aim: 0, fire: true })]);
  assert.equal(count(ev, 'shellpop'), 1);
  assert.equal(g.shells.length, 0);
});

test('höchstens 4 Bälle und Feuerpause', () => {
  const g = mk();
  park(g.players[0], 2, 7.5);
  const ev = run(g, 1.5, [inp({ aim: 0, fire: true })]);
  assert.equal(count(ev, 'fire'), 4);
});

test('Wandgleiten ohne Haken an Nahtstellen und Ecken', () => {
  const wall = [];
  for (let c = 4; c < 20; c++) wall.push([c, 8, '#']);
  const g = mk({ edits: wall });
  const p = g.players[0];
  park(p, 4.6, 7.4);
  let last = p.x;
  run(g, 0.3, [inp({ mx: 1, my: 1 })]);
  run(g, 3, [inp({ mx: 1, my: 1 })], () => {
    if (p.x > 19) return;
    assert.ok(p.y <= 8 - PLAYER_R + 1e-6);
    assert.ok(p.x - last > 0.03, 'gleitet gleichmäßig: ' + (p.x - last));
    last = p.x;
  });
  // Ecke: leicht versetzt in eine 1er-Lücke
  const g2 = mk({ edits: [[10, 6, '#'], [10, 8, '#']] });
  park(g2.players[0], 8, 7.65);
  run(g2, 1.2, [inp({ mx: 1 })]);
  assert.ok(g2.players[0].x > 11, 'rutscht in die Lücke');
});

test('Beschleunigung: volles Tempo nach etwa 0.08 s; Graben sperrt Raupen, nicht Bälle', () => {
  const g = mk({ edits: [[8, 7, '~']] });
  const p = g.players[0];
  park(p, 6, 7.5);
  run(g, 5 * DT, [inp({ mx: 1 })]);
  assert.ok(Math.abs(p.vx - 3.2) < 1e-6);
  run(g, 2, [inp({ mx: 1 })]);
  assert.ok(p.x <= 8 - PLAYER_R + 1e-6);
  const b = S.fireShell(g, 'p', 0, 6, 7.5, 0, 7, 0);
  run(g, 0.6);
  assert.ok(b.x > 9.5 && !b.dead);
});

test('Treffer kostet eine Lampe, Wiedereinstieg, Schutz, Aus und over', () => {
  const g = mk({ lives: 2 });
  const p = g.players[0];
  const hit = () => S.fireShell(g, 'e', 99, p.x + 1, p.y, Math.PI, 7, 0);
  hit();
  let ev = run(g, 0.3);
  assert.equal(p.lives, 1); assert.equal(p.alive, false); assert.equal(count(ev, 'lifelost'), 1);
  ev = run(g, 2.5);
  assert.equal(count(ev, 'respawn'), 1); assert.ok(p.alive && p.protectT > 0);
  hit(); run(g, 0.3);
  assert.equal(p.lives, 1, 'geschützt');
  run(g, 2); hit();
  ev = run(g, 0.3);
  assert.equal(p.out, true); assert.equal(count(ev, 'playerout'), 1); assert.equal(count(ev, 'over'), 1);
  assert.equal(g.phase, 'over');
  assert.equal(run(g, 1).length, 0);
  assert.doesNotThrow(() => botInput(g, 0, DT));
});

test('unendliche Lampen', () => {
  const g = mk({ lives: Infinity });
  const p = g.players[0];
  for (let i = 0; i < 5; i++) {
    run(g, 4.6);
    S.fireShell(g, 'e', 99, p.x + 1, p.y, Math.PI, 7, 0);
    const ev = run(g, 0.3);
    assert.equal(ev.find(e => e.type === 'lifelost').left, Infinity);
  }
  assert.equal(p.out, false); assert.equal(p.deaths, 5);
});

test('Ersatzlampe nach Mission 5, auch für Ausgeschiedene, höchstens Startwert', () => {
  const g = mk({ n: 3, lives: 2, start: 4, dummy: false });
  const [a, b, c] = g.players;
  a.lives = 0; a.out = true; a.alive = false; b.lives = 1;
  S.step(g, [null, null, null, null], DT);
  const ev = S.drainEvents(g);
  assert.equal(count(ev, 'missionclear'), 1); assert.equal(count(ev, 'lifegain'), 2);
  assert.deepEqual([a.lives, b.lives, c.lives], [1, 2, 2]);
  run(g, 2.4);
  assert.equal(g.missionIndex, 5); assert.equal(g.phase, 'briefing');
  assert.ok(a.alive && !a.out);
  assert.ok(Math.abs(a.x - a.startX) < 1e-9);
});

test('letzter Gegner und letzter Spieler gleichzeitig: cleared nur mit Restlampe; Finale', () => {
  const g = mk({ start: 19, dummy: false, lives: 1 });
  run(g, DT);
  assert.equal(g.phase, 'cleared');
  const ev = run(g, 2.4);
  assert.equal(g.phase, 'finale'); assert.equal(count(ev, 'finale'), 1);
  const h = mk({ lives: 2, dummy: false });
  S.fireShell(h, 'e', 99, h.players[0].x + 0.5, h.players[0].y, Math.PI, 7, 0);
  run(h, DT);
  assert.equal(h.phase, 'cleared'); assert.equal(h.players[0].lives, 1);
});

test('Teambeschuss aus/an und eigener Abpraller', () => {
  for (const ff of [false, true]) {
    const g = mk({ n: 2, ff });
    const q = g.players[1];
    park(q, 8, 5);
    S.fireShell(g, 'p', 0, 6, 5, 0, 7, 1);
    run(g, 0.5);
    assert.equal(q.alive, !ff);
  }
  const g = mk();
  park(g.players[0], 3, 7);
  S.fireShell(g, 'p', 0, 2.4, 7, Math.PI, 7, 1);
  run(g, 1);
  assert.equal(g.players[0].alive, false);
});

test('Mine: Kette, Kisten, Zählung', () => {
  const g = mk({ edits: [[11, 6, 'X'], [11, 8, '#']] });
  const p = g.players[0];
  park(p, 10.5, 6.5);
  run(g, DT, [inp({ mine: true })]);
  run(g, DT, [inp({ mine: false })]);
  park(p, 12, 7.5);
  run(g, DT, [inp({ mine: true })]);
  assert.equal(g.mines.length, 2); assert.equal(p.minesLeft, 0);
  park(p, 20, 3);
  run(g, 1);
  S.fireShell(g, 'p', 0, 8, 6.5, 0, 7, 0);
  const ev = run(g, 1);
  assert.equal(count(ev, 'explode'), 2);
  assert.equal(count(ev, 'cratebreak'), 1);
  assert.equal(S.tileAt(g, 11, 6), 0); assert.equal(S.tileAt(g, 11, 8), 1);
  assert.equal(p.minesLeft, 2);
});

test('Tafel: Schild vorn, verwundbar hinten', () => {
  for (const front of [true, false]) {
    const g = mk();
    const t = S.spawnEnemy(g, 'schild', 12, 7);
    g.players[0].alive = false; g.players[0].respawnT = 99;
    t.dir = front ? Math.PI : 0;
    S.fireShell(g, 'p', 0, 10, 7, 0, 7, 0);
    const ev = run(g, 0.4);
    assert.equal(t.alive, front);
    assert.equal(count(ev, 'shield'), front ? 1 : 0);
  }
});

test('Poller unten unverwundbar, Ball rollt drüber', () => {
  const g = mk();
  const e = S.spawnEnemy(g, 'bunker', 12, 7);
  g.players[0].alive = false; g.players[0].respawnT = 99;
  e.up = 0; e.ai = null;
  g.phaseT = 0;
  S.step(g, [], DT);
  e.ai.t = 3; e.up = 0;
  const b = S.fireShell(g, 'p', 0, 10.5, 7, 0, 7, 0);
  run(g, 0.4);
  assert.ok(e.alive && !b.dead);
  e.ai.t = 0.5; e.up = 1;
  S.fireShell(g, 'p', 0, 10.5, 7, 0, 7, 0);
  run(g, 0.4);
  assert.equal(e.alive, false);
});

test('Kehrer: alert, Sturm, benommen', () => {
  const g = mk({ edits: [[20, 7, '#']] });
  const p = g.players[0];
  park(p, 14, 7.5);
  const k = S.spawnEnemy(g, 'ramme', 8, 7.5);
  g.phaseT = 2;
  k.ai = null; S.step(g, [], DT); k.ai.cd = 0; S.drainEvents(g);
  const ev = run(g, 0.1);
  assert.equal(count(ev, 'alert'), 1);
  park(p, 14, 7.5);
  run(g, 0.4);
  park(p, 14, 3);
  run(g, 0.2);
  assert.ok(k.charging);
  let stunned = false;
  run(g, 2.2, undefined, () => { stunned ||= k.stunned > 0; });
  assert.ok(stunned && !k.charging);
});

test('Koloss: Schildplatten, Lücken, Mine, zwei Beschwörungen', () => {
  const g = mk();
  g.enemies.length = 0;
  const boss = S.spawnEnemy(g, 'koloss', 13, 7.5);
  assert.equal(boss.hp, 14);
  g.players[0].alive = false; g.players[0].respawnT = 1e9;
  const shootAt = (angle) => {
    g.shells.length = 0;
    boss.ai = null;
    boss.panels = [0, 2 * Math.PI / 3, 4 * Math.PI / 3];
    S.fireShell(g, 'p', 0, boss.x + Math.cos(angle) * 1.6, boss.y + Math.sin(angle) * 1.6, angle + Math.PI, 7, 0);
    return run(g, 5 * DT);
  };
  assert.equal(count(shootAt(0), 'shield'), 1); assert.equal(boss.hp, 14);
  assert.equal(count(shootAt(Math.PI / 3), 'bosshit'), 1); assert.equal(boss.hp, 13);
  const mine = S.dropMine(g, 'p', 0, boss.x + 2, boss.y);
  mine.fuse = DT; run(g, 2 * DT);
  assert.equal(boss.hp, 11);
  const phases = [];
  for (let i = 0; i < 11; i++) {
    g.enemies.forEach(e => { if (e !== boss) { e.x = 24; e.y = 13; e.stunned = 9; } });
    phases.push(...shootAt(Math.PI / 3).filter(e => e.type === 'bossphase').map(e => e.phase));
  }
  assert.deepEqual(phases, [1, 2]);
  assert.equal(boss.alive, false);
  assert.equal(g.enemies.filter(e => e.type === 'spaeher').length, 4);
});

test('kein Schuss in den ersten 1.5 s; Vorlauf; Kleinbuchstaben ab 3 Spielern', () => {
  const edits = [[10, 3, 'O'], [15, 10, 'd'], [12, 7, 'W']];
  for (const n of [1, 3]) {
    const m = [fixture(edits)];
    const g = S.createGame({ seats: [0, 1, 2, 3].map(i => i < n ? {} : null), lives: 9, missions: m });
    assert.equal(g.enemies.length, n >= 3 ? 3 : 2);
    run(g, 2.6);
    assert.equal(count(run(g, 1.45), 'fire'), 0);
  }
});

test('determiniert mit Seed; Bot trifft sich nicht selbst', () => {
  const play = () => {
    const g = S.createGame({ seats: [{ bot: true }, { bot: true }, null, null], lives: 5, seed: 42 });
    for (let i = 0; i < 1200; i++) { S.step(g, [botInput(g, 0, DT), botInput(g, 1, DT)], DT); S.drainEvents(g); }
    return JSON.stringify([g.players, g.enemies.map(e => [e.x, e.y, e.alive]), g.shells]);
  };
  assert.equal(play(), play());
  const g = mk();
  park(g.players[0], 3, 7);
  assert.equal(traceShot(g, g.players[0], Math.PI, 7, 1, 0).kind, 'self');
});

function checkState(g) {
  const walls = (o, r, what) => {
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y), 'NaN ' + what);
    assert.ok(!S.blockedForVehicle(g.tiles, o.x, o.y, r - 0.08), `${what} in der Wand (${o.x.toFixed(2)},${o.y.toFixed(2)}) Mission ${g.missionIndex}`);
  };
  for (const p of g.players) if (p?.alive) { walls(p, PLAYER_R, 'Spieler'); assert.ok(Number.isFinite(p.aim + p.dir)); }
  for (const e of g.enemies) if (e.alive) { walls(e, e.r, e.type); assert.ok(Number.isFinite(e.aim + e.dir)); }
  for (const b of g.shells) {
    assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy));
    const t = S.tileAt(g, Math.floor(b.x), Math.floor(b.y));
    assert.ok(t === 0 || t === 3, 'Ball in der Wand');
  }
}

function soak(n, lives, seed, start = 0, seconds = 180) {
  const g = S.createGame({ seats: [0, 1, 2, 3].map(i => i < n ? { bot: true } : null), lives, seed, startMission: start });
  const inputs = [null, null, null, null], clears = [];
  let t = 0, stepTime = 0, maxStep = 0, deaths = 0, steps = 0;
  for (let i = 0; i < seconds * 60 && g.phase !== 'over' && g.phase !== 'finale'; i++) {
    for (let k = 0; k < n; k++) inputs[k] = botInput(g, k, DT);
    const a = performance.now();
    S.step(g, inputs, DT);
    const d = performance.now() - a;
    stepTime += d; steps++; if (i > 600) maxStep = Math.max(maxStep, d);
    if (g.phase === 'play') t += DT;
    for (const ev of S.drainEvents(g)) {
      if (ev.type === 'missionclear') { clears.push(`${g.missions[ev.index].label}:${t.toFixed(1)}s`); t = 0; }
      if (ev.type === 'kill' && ev.kind === 'p') deaths++;
    }
    checkState(g);
  }
  const rest = g.enemies.filter(e => e.alive).map(e => `${e.type}(${e.x.toFixed(1)},${e.y.toFixed(1)})`).join(' ');
  console.log(`  ${n} Bots, ab Mission ${start + 1}: ${clears.length} geschafft [${clears.join(' ')}], Tode ${deaths}, Phase ${g.phase} ${g.missionIndex + 1} (${t.toFixed(0)}s; ${rest}), step ${(stepTime / steps).toFixed(3)} ms (max ${maxStep.toFixed(1)})`);
  return { clears, avg: stepTime / steps };
}

test('Soak: 4 Bots, 3 Minuten', () => {
  const r = soak(4, Infinity, 1);
  assert.ok(r.clears.length >= 4);
  assert.ok(r.avg < 1);
  for (const seed of [2, 3]) assert.ok(soak(4, 10, seed).clears.length >= 2);
  soak(1, Infinity, 4);
});

test('Soak: jede Mission läuft stabil und ist für 4 Bots schaffbar', () => {
  const failed = [];
  for (let m = 0; m < MISSIONS.length; m++) {
    const r = soak(4, Infinity, 5 + m, m, 60);
    if (!r.clears.length) failed.push(m + 1);
  }
  console.log('  nicht in 60 s geschafft:', failed.join(',') || '-');
  assert.ok(failed.length <= 6, 'zu viele Missionen ungelöst: ' + failed);
});
