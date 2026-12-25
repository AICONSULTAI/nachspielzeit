// Regeln des Spiels. Start: node --test tests/sim.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, startMission, restartMission, step, drainEvents, dropMine, spawnEnemy, W, H, PLAYER_R, MINE_R, BRIEFING, FAILED, CLEARED, MINE_FUSE,
} from '../docs/js/sim.js';
import { traceShot, botInput } from '../docs/js/ai.js';
import { ENEMY, SHELL_SPEED, ROCKET_SPEED, PLAYER_SPEED, ROCKETS } from '../docs/js/types.js';

const DT = 1 / 60;
const field = (...put) => { // put: [Zeichen, Spalte, Zeile]
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  [['1', 1, 3], ['2', 1, 13], ['3', 1, 6], ['4', 1, 10], ...put].forEach(([ch, c, r]) => { g[r][c] = ch; });
  return { map: g.map((r) => r.join('')) };
};
const FAR = ['B', 20, 15];
const make = (o = {}) => {
  const { put = [FAR], seats = [{}], ...rest } = o;
  const g = createGame({ seats: [0, 1, 2, 3].map((i) => seats[i] || null), missions: [field(...put), field(FAR)], seed: 3, ...rest });
  g.enemies.forEach((e) => { e.ai = null; });
  return g;
};
const idle = { mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false };
const run = (g, sec, inputs = []) => { const ev = []; for (let i = 0; i < Math.round(sec / DT); i++) { step(g, [0, 1, 2, 3].map((k) => (typeof inputs === 'function' ? inputs(i)[k] : inputs[k]) || idle), DT); ev.push(...drainEvents(g)); } return ev; };
const play = (g) => { run(g, BRIEFING + DT); assert.equal(g.phase, 'play'); return g; };
const calm = (g) => { g.enemies.forEach((e) => { e.ai = { cd: 1e9, aimT: 1e9, off: 0, want: 0, solved: null, scan: 0, turnT: 1e9, mineT: 1e9, seen: 0, care: false, checkT: 0 }; }); return g; };
const shell = (g, x, y, vx, vy, o = {}) => { const b = { id: g.nextId++, x, y, vx, vy, rocket: false, bounces: 1, hops: 0, owner: { kind: 'e', id: -1 }, dead: false, ...o }; g.shells.push(b); return b; };

describe('Fahren', () => {
  test('Panzer dreht erst, dann rollt er mit voller Fahrt', () => {
    const g = calm(play(make())), p = g.players[0], x = p.x, y = p.y;
    p.dir = 0;
    run(g, 0.05, [{ ...idle, my: 1 }]);
    assert.ok(Math.hypot(p.x - x, p.y - y) < 0.01, 'steht noch, während die Wanne dreht');
    run(g, 0.95, [{ ...idle, my: 1 }]);
    assert.ok(p.y - y > PLAYER_SPEED * 0.6 && p.y - y < PLAYER_SPEED);
    assert.ok(Math.abs(p.x - x) < 0.25);
  });
  test('rückwärts geht ohne Drehen', () => {
    const g = calm(play(make())), p = g.players[0];
    p.x = 8; p.dir = 0;
    run(g, 0.5, [{ ...idle, mx: -1 }]);
    assert.ok(p.x < 8 - PLAYER_SPEED * 0.4);
    assert.ok(Math.abs(p.dir) < 0.01);
  });
  test('Klötze und Löcher halten Panzer auf', () => {
    for (const ch of ['#', 'x', 'o']) {
      const g = calm(play(make({ put: [FAR, [ch, 4, 3]] }))), p = g.players[0];
      run(g, 2, [{ ...idle, mx: 1 }]);
      assert.ok(p.x <= 4 - PLAYER_R + 1e-6, ch);
    }
  });
});

describe('Schießen', () => {
  test('höchstens fünf Geschosse in der Luft', () => {
    const g = calm(play(make())), p = g.players[0];
    p.x = 2; p.y = 8.5;
    let most = 0;
    run(g, 3, () => { most = Math.max(most, g.shells.length); return [{ ...idle, aim: 0, fire: true }]; });
    assert.equal(most, 5);
  });
  test('schnelles Tippen schießt schneller als Festhalten', () => {
    const shots = (f) => { const g = calm(play(make())); g.players[0].y = 8.5; return run(g, 0.7, (i) => [{ ...idle, aim: 0, fire: f(i) }]).filter((e) => e.type === 'fire').length; };
    assert.ok(shots((i) => i % 6 < 3) > shots(() => true));
  });
  test('ein Abpraller, der zweite zerplatzt', () => {
    const g = calm(play(make()));
    shell(g, 20, 8, SHELL_SPEED, 0);
    const ev = run(g, 6);
    assert.equal(ev.filter((e) => e.type === 'bounce').length, 1);
    assert.equal(ev.filter((e) => e.type === 'shellpop').length, 1);
    assert.equal(g.shells.length, 0);
  });
  test('Geschosse fliegen über Löcher, nicht durch Holz oder Kork', () => {
    for (const [ch, through] of [['o', true], ['#', false], ['x', false]]) {
      const g = calm(play(make({ put: [FAR, [ch, 10, 8]] })));
      const b = shell(g, 8.5, 8.5, SHELL_SPEED, 0);
      run(g, 1);
      assert.equal(b.x > 11, through, ch);
    }
  });
  test('Geschosse löschen sich gegenseitig', () => {
    const g = calm(play(make()));
    shell(g, 8, 8, SHELL_SPEED, 0); shell(g, 12, 8, -SHELL_SPEED, 0, { owner: { kind: 'p', id: 0 } });
    run(g, 1);
    assert.equal(g.shells.length, 0);
  });
  test('der eigene Abpraller trifft einen selbst', () => {
    const g = calm(play(make({ put: [FAR, ['#', 4, 3]] })));
    const ev = run(g, 2, (i) => [{ ...idle, aim: 0, fire: i === 1 }]);
    assert.deepEqual(ev.find((e) => e.type === 'kill')?.by, { kind: 'p', id: 0 });
  });
  test('Treffer untereinander nur, wenn eingeschaltet', () => {
    for (const ff of [true, false]) {
      const g = calm(play(make({ seats: [{}, {}], friendlyFire: ff })));
      g.players[0].x = 5; g.players[0].y = 8.5; g.players[1].x = 8; g.players[1].y = 8.5;
      run(g, 0.7, [{ ...idle, aim: 0, fire: true }]);
      assert.equal(g.players[1].alive, !ff);
    }
  });
  test('Feinde treffen sich gegenseitig, das zählt für die Summe, aber für keinen Spieler', () => {
    const g = calm(play(make({ put: [FAR, ['B', 12, 8]] })));
    shell(g, 9, 8.5, SHELL_SPEED, 0, { owner: { kind: 'e', id: g.enemies[1].id } });
    run(g, 1);
    assert.deepEqual(g.tally, { braun: 1 });
    assert.equal(g.players[0].kills, 0);
  });
});

describe('Minen', () => {
  test('gehen nach zehn Sekunden hoch, sprengen Kork und treffen auch den Leger', () => {
    const g = calm(play(make({ put: [FAR, ['x', 9, 9], ['#', 9, 7]] })));
    g.players[0].x = 8; g.players[0].y = 8.5;
    dropMine(g, 'p', 0, 8, 8.5);
    let ev = run(g, MINE_FUSE - 0.2);
    assert.ok(!ev.some((e) => e.type === 'explode'));
    ev = run(g, 0.3);
    assert.ok(ev.some((e) => e.type === 'explode' && e.r === MINE_R));
    assert.equal(g.tiles[9 * W + 9], 0);
    assert.equal(g.tiles[7 * W + 9], 1);
    assert.equal(g.players[0].alive, false);
  });
  test('höchstens zwei auf einmal, ein Knopfdruck legt eine', () => {
    const g = calm(play(make()));
    run(g, 1, [{ ...idle, mine: true }]);
    assert.equal(g.mines.length, 1);
    run(g, 0.6, (i) => [{ ...idle, mine: i % 10 < 5 }]);
    assert.equal(g.mines.length, 2);
  });
  test('ein Feind in der Nähe zündet sofort, der Leger nicht', () => {
    const g = calm(play(make({ put: [FAR, ['B', 14, 8]] })));
    dropMine(g, 'p', 0, 13.5, 8.5); dropMine(g, 'p', 0, g.players[0].x, g.players[0].y);
    run(g, 1.5);
    assert.equal(g.enemies.find((e) => Math.round(e.x) !== 21).alive, false);
    assert.equal(g.mines.length, 1);
    assert.equal(g.players[0].alive, true);
  });
  test('ein Schuss zündet sie, Minen zünden einander', () => {
    const g = calm(play(make()));
    dropMine(g, 'p', 0, 10, 8); dropMine(g, 'p', 0, 11.5, 8);
    shell(g, 6, 8, SHELL_SPEED, 0);
    assert.equal(run(g, 1.5).filter((e) => e.type === 'explode').length, 2);
  });
});

describe('Leben und Ablauf', () => {
  const kill = (g, i) => { const p = g.players[i]; shell(g, p.x + 0.5, p.y, -1, 0); };
  test('wer getroffen ist, wartet; erst wenn alle weg sind, kostet es ein Leben', () => {
    const g = calm(play(make({ seats: [{}, {}], lives: 3 })));
    kill(g, 0); run(g, 5);
    assert.equal(g.players[0].alive, false);
    assert.equal(g.lives, 3);
    kill(g, 1);
    const ev = run(g, 0.1);
    assert.deepEqual(ev.find((e) => e.type === 'missionfail'), { type: 'missionfail', index: 0, left: 2 });
  });
  test('beim neuen Versuch bleiben zerstörte Feinde weg, Kork steht wieder', () => {
    const g = calm(play(make({ put: [FAR, ['A', 12, 8], ['x', 9, 9]] })));
    g.enemies.forEach((e) => { if (e.type === 'grau') shell(g, e.x - 0.5, e.y, 1, 0, { owner: { kind: 'p', id: 0 } }); });
    g.tiles[9 * W + 9] = 0;
    run(g, 0.1); kill(g, 0); run(g, FAILED + 0.2);
    assert.equal(g.phase, 'briefing'); assert.equal(g.retry, true);
    assert.deepEqual(g.enemies.map((e) => e.type), ['braun']);
    assert.equal(g.tiles[9 * W + 9], 2);
    assert.equal(g.players[0].alive, true);
    assert.equal(g.players[0].kills, 1);
  });
  test('letztes Leben weg: Schluss; endlos: nie', () => {
    const g = calm(play(make({ lives: 1 })));
    kill(g, 0); assert.ok(run(g, 0.1).some((e) => e.type === 'over')); assert.equal(g.phase, 'over');
    const h = calm(play(make({ lives: Infinity })));
    kill(h, 0); run(h, 0.1); assert.equal(h.phase, 'failed'); assert.equal(h.lives, Infinity);
  });
  test('alle Feinde weg: nächster Einsatz, alle wieder dabei; nach dem letzten das Finale', () => {
    const g = calm(play(make({ seats: [{}, {}] })));
    kill(g, 0); run(g, 0.1);
    const e = g.enemies[0]; shell(g, e.x - 0.5, e.y, 1, 0, { owner: { kind: 'p', id: 1 } });
    assert.ok(run(g, 0.1).some((x) => x.type === 'missionclear'));
    run(g, CLEARED + 0.1);
    assert.equal(g.missionIndex, 1); assert.equal(g.players[0].alive, true); assert.equal(g.retry, false);
    calm(play(g)); shell(g, g.enemies[0].x - 0.5, g.enemies[0].y, 1, 0); run(g, CLEARED + 0.3);
    assert.equal(g.phase, 'finale');
  });
  test('nach jedem fünften Einsatz ein Leben mehr', () => {
    const missions = Array.from({ length: 10 }, () => field(FAR));
    const g = make({ missions, startMission: 4, lives: 2 }); calm(play(g));
    shell(g, g.enemies[0].x - 0.5, g.enemies[0].y, 1, 0);
    assert.ok(run(g, 0.1).some((e) => e.type === 'lifegain' && e.left === 3));
  });
  test('Neustart stellt Leben und Abschüsse vom Beginn des Einsatzes her', () => {
    const g = calm(play(make({ lives: 3 })));
    kill(g, 0); run(g, FAILED + 0.2);
    g.players[0].kills = 4; g.tally.grau = 4;
    restartMission(g);
    assert.equal(g.lives, 3); assert.equal(g.players[0].kills, 0); assert.deepEqual(g.tally, {}); assert.equal(g.retry, false);
  });
  test('gleich viele Feinde, egal wie viele mitspielen', () => {
    for (const seats of [[{}], [{}, {}, {}, { bot: true }]]) assert.equal(make({ put: [FAR, ['B', 15, 5]], seats }).enemies.length, 2);
  });
  test('Klotzhöhen gehören zum Einsatz', () => {
    const g = createGame({ seats: [{}], startMission: 0 });
    assert.equal(g.high[3 * W + 5], 2); assert.equal(g.high[0], 0);
  });
  test('in der Ansage steht alles, zielen geht', () => {
    const g = make(); const x = g.players[0].x;
    run(g, 1, [{ ...idle, mx: 1, aim: 1.2, fire: true }]);
    assert.equal(g.players[0].x, x); assert.equal(g.players[0].aim, 1.2); assert.equal(g.shells.length, 0);
  });
});

describe('Feindpanzer', () => {
  const sees = (type, sec = 25) => { // offenes Feld, Spieler unsterblich genug: nach jedem Treffer wiederbelebt
    const g = play(make({ put: [[ENEMY[type].char, 14, 8]], seed: 9 }));
    const p = g.players[0]; const out = { shells: 0, mines: 0, moved: 0, rocket: false, fired: 0, hidden: false };
    const e = g.enemies[0]; let ox = e.x, oy = e.y;
    for (let i = 0; i < sec / DT && e.alive; i++) {
      p.x = 7 + Math.sin(i / 90) * 2; p.y = 8.5 + Math.cos(i / 70) * 4; p.alive = true;
      step(g, [idle], DT);
      if (g.phase !== 'play') { g.phase = 'play'; g.lives = 3; }
      for (const ev of drainEvents(g)) if (ev.type === 'fire') { out.fired++; out.rocket ||= ev.rocket; }
      out.shells = Math.max(out.shells, g.shells.length); out.mines = Math.max(out.mines, g.mines.length);
      out.moved += Math.hypot(e.x - ox, e.y - oy); ox = e.x; oy = e.y; out.hidden ||= e.hidden;
      out.fast = Math.max(out.fast || 0, Math.hypot(e.vx, e.vy));
    }
    return out;
  };
  for (const [type, t] of Object.entries(ENEMY)) {
    test(type, () => {
      const o = sees(type);
      assert.ok(o.fired > 0, 'schießt');
      assert.ok(o.shells <= t.shells, 'Geschosse');
      assert.ok(o.mines <= t.mines, 'Minen');
      assert.equal(o.rocket, t.rocket);
      assert.equal(o.hidden, type === 'weiss');
      if (t.speed) { assert.ok(o.moved > 3, 'fährt'); assert.ok(o.fast <= t.speed + 1e-6, 'Tempo'); } else assert.equal(o.moved, 0);
      if (type === 'gelb') assert.ok(o.mines >= 2, 'legt fleißig Minen');
    });
  }
  test('Grün trifft über zwei Banden um die Ecke', () => {
    const wall = Array.from({ length: 13 }, (_, r) => ['#', 10, r + 2]);
    const g = play(make({ put: [['G', 17, 8], ...wall] }));
    let hit = false;
    for (let i = 0; i < 40 / DT && !hit; i++) { step(g, [idle], DT); hit = drainEvents(g).some((e) => e.type === 'kill' && e.kind === 'p'); }
    assert.ok(hit);
  });
  test('Raketen sind schneller', () => assert.ok(ROCKET_SPEED > SHELL_SPEED * 1.6));
  test('Schussbahn erkennt eigene Leute im Weg', () => {
    const g = calm(play(make({ put: [['A', 16, 8], ['A', 12, 8]] }))), p = g.players[0];
    p.x = 6; p.y = 8.5;
    assert.equal(traceShot(g, 'e', g.enemies.find((e) => e.x > 15), Math.PI, false, 1).kind, 'e');
  });
});

describe('Raketenkiste', () => {
  const box = (g, kind, at = g.players[0]) => { g.box = { id: g.nextId++, x: at.x, y: at.y, kind, age: 1 }; };
  test('kommt erst, wenn etwas freigeschaltet ist, und höchstens einmal je Einsatz', () => {
    const drops = (arsenal) => { const g = calm(play(make({ arsenal }))); const ev = run(g, 15); return { g, n: ev.filter((e) => e.type === 'boxdrop').length }; };
    assert.equal(drops(0).n, 0);
    const { g, n } = drops(1);
    assert.equal(n, 1); assert.equal(g.box.kind, 'rakete');
    assert.equal(g.tiles[Math.floor(g.box.y) * W + Math.floor(g.box.x)], 0);
    g.players[0].x = g.box.x; g.players[0].y = g.box.y;
    assert.ok(run(g, 0.1).some((e) => e.type === 'boxtake' && e.id === 0));
    assert.ok(!run(g, 20).some((e) => e.type === 'boxdrop'));
  });
  test('liegt nur, wo die Spieler ohne Sprengen hinkommen', () => {
    const wall = Array.from({ length: H }, (_, r) => ['#', 9, r]);
    for (let seed = 1; seed < 12; seed++) {
      const g = calm(play(make({ put: [FAR, ...wall], arsenal: 2, seed })));
      run(g, 10);
      assert.ok(g.box.x < 9, `Kiste bei ${g.box.x}`);
    }
  });
  test('Rakete: drei schnelle Schüsse ohne Abpraller, danach wieder gewöhnliche', () => {
    const g = calm(play(make())), p = g.players[0];
    p.x = 6; p.y = 8.5; box(g, 'rakete'); run(g, DT);
    assert.deepEqual([p.load, p.rounds, g.box], ['rakete', 3, null]);
    const shots = [];
    for (let k = 0; k < 4; k++) { shots.push(...run(g, 0.05, [{ ...idle, aim: 0, fire: true }])); shots.push(...run(g, 4)); }
    assert.deepEqual(shots.filter((e) => e.type === 'fire').map((e) => e.rocket), [true, true, true, false]);
    assert.equal(shots.filter((e) => e.type === 'bounce').length, 1);   // nur das gewöhnliche Geschoss prallt ab
    assert.deepEqual([p.load, p.rounds], [null, 0]);
  });
  test('Prallrakete: so schnell wie die von Grün und zwei Abpraller', () => {
    const g = calm(play(make())), p = g.players[0];
    p.x = 6; p.y = 8.5; box(g, 'prall'); run(g, DT);
    run(g, DT, [{ ...idle, aim: 0, fire: true }]);
    assert.equal(p.rounds, ROCKETS.prall.shots - 1);
    assert.ok(Math.abs(Math.hypot(g.shells[0].vx, g.shells[0].vy) - ROCKET_SPEED) < 1e-6);
    p.y = 2.5;
    assert.equal(run(g, 8).filter((e) => e.type === 'bounce').length, 2);
  });
  test('getroffen oder neuer Einsatz: Ladung und Kiste sind weg', () => {
    const g = calm(play(make({ arsenal: 2 }))), p = g.players[0];
    p.load = 'prall'; p.rounds = 2; box(g, 'rakete', { x: 12, y: 8 });
    startMission(g, 1);
    assert.deepEqual([p.load, p.rounds, g.box], [null, 0, null]);
  });
  test('freigeschaltet wird mit dem geschafften Einsatz, und nur einmal', () => {
    const missions = Array.from({ length: 13 }, () => field(FAR));
    const won = (index, arsenal) => { const g = play(make({ missions, startMission: index, arsenal })); for (const e of g.enemies) e.alive = false; return [g, run(g, 0.1).filter((e) => e.type === 'unlock').map((e) => e.rocket)]; };
    assert.deepEqual(won(ROCKETS.rakete.after - 2, 0)[1], []);
    const [g, news] = won(ROCKETS.rakete.after - 1, 0);
    assert.deepEqual(news, ['rakete']); assert.equal(g.arsenal, 1);
    assert.deepEqual(won(ROCKETS.rakete.after - 1, 1)[1], []);
    assert.deepEqual(won(ROCKETS.prall.after - 1, 1)[1], ['prall']);
  });
  test('die KI holt keine Punkte mit falscher Flugbahn: sie zielt mit dem, was geladen ist', () => {
    const wall = Array.from({ length: 9 }, (_, r) => ['#', 12, r + 4]);
    const g = calm(play(make({ put: [['B', 17, 8], ...wall], seats: [{ bot: true }] }))), p = g.players[0];
    for (const e of g.enemies) { e.x = 17.5; e.y = 8.5; }
    let bad = 0;
    for (let i = 0; i < 20 / DT && g.phase === 'play'; i++) {
      if (!p.rounds) { p.load = 'rakete'; p.rounds = 3; }
      const inp = botInput(g, 0, DT);
      if (inp.fire && !p.fireHeld && traceShot(g, 'p', p, inp.aim ?? p.aim, true, 0).kind === '#') bad++;
      step(g, [inp], DT); drainEvents(g);
    }
    assert.ok(bad < 4, `${bad} Raketen in die Wand`);
  });
});

test('gleicher Seed, gleicher Verlauf', () => {
  const go = () => {
    const g = createGame({ seats: [{ bot: true }, { bot: true }, null, null], startMission: 7, seed: 42 });
    for (let i = 0; i < 1500; i++) { step(g, g.players.map((p, k) => p && botInput(g, k, DT)), DT); drainEvents(g); }
    return JSON.stringify([g.players, g.enemies.map((e) => [e.x, e.y, e.alive]), g.shells]);
  };
  assert.equal(go(), go());
});
test('startMission räumt auf', () => {
  const g = calm(play(make())); dropMine(g, 'p', 0, 4, 4); shell(g, 5, 5, 1, 0); spawnEnemy(g, 'rosa', 10, 10);
  startMission(g, 1);
  assert.equal(g.mines.length + g.shells.length, 0); assert.equal(g.enemies.length, 1);
});
