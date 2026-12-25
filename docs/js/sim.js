// Kettenreaktion: reine Spiellogik (kein DOM, deterministisch über den Seed). Regeln: notizen/SPEC.md
import { MISSIONS, heightsOf } from './levels.js';
import { ENEMY, TYPE_OF, SHELL_SPEED, ROCKET_SPEED, PLAYER_SPEED, ROCKETS, ROCKET_KINDS } from './types.js';
import { enemyThink, autoTarget } from './ai.js';

export const W = 22, H = 17, PLAYER_R = 0.42, SHELL_R = 0.12, MINE_R = 2.1;
export const BRIEFING = 4, BANNER = 2.3, CLEARED = 2.6, FAILED = 2.4;
export const MAX_SHELLS = 5, MAX_MINES = 2, MINE_FUSE = 10, PLAYER_BOUNCES = 1;

const PLAYER_TURN = 8, AUTO_TURN = 9, FIRE_TAP = 0.09, FIRE_HOLD = 0.26, STUN = 0.08;
const MINE_ARM = 0.8, MINE_NEAR = 1.2;
const BOX_FROM = 4, BOX_TO = 9, BOX_REACH = 0.8;  // Kiste: kommt nach so vielen Sekunden, so nah muss man heran
const SUB = 3; // Unterschritte für Geschosse
const TAU = Math.PI * 2;

export function angleDiff(a, b) { // kürzester Weg von b nach a
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
function turnTo(from, to, max) {
  const d = angleDiff(to, from);
  return Math.abs(d) <= max ? to : from + Math.sign(d) * max;
}
function rand(game) { // mulberry32
  let t = game.rngState = (game.rngState + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function tileAt(game, c, r) {
  if (c < 0 || r < 0 || c >= W || r >= H) return 1;
  return game.tiles[r * W + c];
}
function shellSolid(tiles, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return true;
  const t = tiles[(y | 0) * W + (x | 0)];
  return t !== 0 && t !== 3;
}

// Granate um h Sekunden bewegen, achsgetrennt: nur freie Seitenflächen zählen, keine Kanten an Nahtstellen.
// Gibt true zurück, wenn reflektiert wurde.
export function moveShell(tiles, b, h) {
  let hit = false;
  const e = SHELL_R - 1e-6;
  if (b.vx !== 0) {
    const nx = b.x + b.vx * h, s = b.vx > 0 ? 1 : -1, edge = nx + s * SHELL_R;
    if (shellSolid(tiles, edge, b.y - e) || shellSolid(tiles, edge, b.y + e)) {
      const face = s > 0 ? Math.floor(edge) : Math.floor(edge) + 1;
      const limit = face - s * SHELL_R;
      b.x = 2 * limit - nx; b.vx = -b.vx; hit = true;
    } else b.x = nx;
  }
  if (b.vy !== 0) {
    const ny = b.y + b.vy * h, s = b.vy > 0 ? 1 : -1, edge = ny + s * SHELL_R;
    if (shellSolid(tiles, b.x - e, edge) || shellSolid(tiles, b.x + e, edge)) {
      const face = s > 0 ? Math.floor(edge) : Math.floor(edge) + 1;
      const limit = face - s * SHELL_R;
      b.y = 2 * limit - ny; b.vy = -b.vy; hit = true;
    } else b.y = ny;
  }
  return hit;
}

// Kreis aus Wänden schieben: immer zuerst die tiefste Überlappung, dadurch gleitet man ohne Haken.
export function resolveCircle(tiles, o, r) {
  let touched = false;
  if (o.x < r) { o.x = r; touched = true; } else if (o.x > W - r) { o.x = W - r; touched = true; }
  if (o.y < r) { o.y = r; touched = true; } else if (o.y > H - r) { o.y = H - r; touched = true; }
  for (let it = 0; it < 6; it++) {
    let best = r * r - 1e-9, bx = 0, by = 0, bc = -1, br = -1;
    const c0 = Math.max(0, Math.floor(o.x - r)), c1 = Math.min(W - 1, Math.floor(o.x + r));
    const r0 = Math.max(0, Math.floor(o.y - r)), r1 = Math.min(H - 1, Math.floor(o.y + r));
    for (let ry = r0; ry <= r1; ry++) for (let c = c0; c <= c1; c++) {
      if (tiles[ry * W + c] === 0) continue;
      const px = o.x < c ? c : o.x > c + 1 ? c + 1 : o.x;
      const py = o.y < ry ? ry : o.y > ry + 1 ? ry + 1 : o.y;
      const d = (o.x - px) ** 2 + (o.y - py) ** 2;
      if (d < best) { best = d; bx = px; by = py; bc = c; br = ry; }
    }
    if (bc < 0) break;
    touched = true;
    if (best > 1e-12) {
      const d = Math.sqrt(best);
      o.x = bx + (o.x - bx) / d * r; o.y = by + (o.y - by) / d * r;
    } else { // Mittelpunkt steckt in der Kachel: zur nächsten freien Seite hinaus
      let m = Infinity, nx = o.x, ny = o.y;
      const free = (c, ry) => c >= 0 && ry >= 0 && c < W && ry < H && tiles[ry * W + c] === 0;
      if (free(bc - 1, br) && o.x - bc < m) { m = o.x - bc; nx = bc - r; ny = o.y; }
      if (free(bc + 1, br) && bc + 1 - o.x < m) { m = bc + 1 - o.x; nx = bc + 1 + r; ny = o.y; }
      if (free(bc, br - 1) && o.y - br < m) { m = o.y - br; nx = o.x; ny = br - r; }
      if (free(bc, br + 1) && br + 1 - o.y < m) { m = br + 1 - o.y; nx = o.x; ny = br + 1 + r; }
      if (m === Infinity) { const f = nearestFree(tiles, bc, br); nx = f.x; ny = f.y; }
      o.x = nx; o.y = ny;
    }
  }
  return touched;
}
function nearestFree(tiles, c, r) {
  let best = Infinity, x = c + 0.5, y = r + 0.5;
  for (let i = 0; i < W * H; i++) {
    if (tiles[i]) continue;
    const cx = i % W, cy = (i / W) | 0, d = (cx - c) ** 2 + (cy - r) ** 2;
    if (d < best) { best = d; x = cx + 0.5; y = cy + 0.5; }
  }
  return { x, y };
}
export function blockedForVehicle(tiles, x, y, r) {
  if (x < r || y < r || x > W - r || y > H - r) return true;
  for (let ry = Math.floor(y - r); ry <= Math.floor(y + r) && ry < H; ry++)
    for (let c = Math.floor(x - r); c <= Math.floor(x + r) && c < W; c++) {
      if (tiles[ry * W + c] === 0) continue;
      const dx = x - Math.max(c, Math.min(c + 1, x)), dy = y - Math.max(ry, Math.min(ry + 1, y));
      if (dx * dx + dy * dy < r * r - 1e-9) return true;
    }
  return false;
}

function emit(game, ev) { game.events.push(ev); }
export function drainEvents(game) { const e = game.events; game.events = []; return e; }

/** last: Nummer des letzten Einsatzes, danach kommt das Finale. arsenal: so viele Raketenarten sind freigeschaltet. */
export function createGame({ seats, lives = 3, friendlyFire = true, startMission: first = 0, last, seed = 1, arsenal = 0, missions = MISSIONS }) {
  const game = {
    time: 0, missionIndex: first, last: last ?? missions.length - 1, retry: false, phase: 'briefing', phaseT: 0,
    settings: { lives, friendlyFire: !!friendlyFire }, lives, tally: {},
    tiles: new Uint8Array(W * H), high: new Uint8Array(W * H), tilesVersion: 0,
    players: [0, 1, 2, 3].map((i) => (seats[i] ? {
      id: i, bot: !!seats[i].bot, x: 0, y: 0, dir: 0, aim: 0, vx: 0, vy: 0, rev: false, speed: 0, stun: 0, alive: true,
      minesLeft: MAX_MINES, kills: 0, deaths: 0, cooldown: 0, fireHeld: false, mineHeld: false, load: null, rounds: 0,
    } : null)),
    enemies: [], shells: [], mines: [], events: [], arsenal, box: null, boxT: Infinity,
    missions, rngState: seed | 0, nextId: 1, api: null, lost: null, save: null,
  };
  game.api = {
    rng: () => rand(game),
    fire: (e) => enemyFire(game, e),
    mine: (e) => dropMine(game, 'e', e.id, e.x, e.y),
    mines: (e) => countMines(game, 'e', e.id),
    shells: (e) => countShells(game, 'e', e.id),
  };
  startMission(game, first);
  return game;
}

/** lost: Nummern der Startplätze, deren Panzer schon zerstört sind (Wiederholung nach einem Fehlschlag). */
export function startMission(game, index, lost = null) {
  const m = game.missions[index];
  game.missionIndex = index; game.retry = !!lost; game.phase = 'briefing'; game.phaseT = 0; game.lost = lost || new Set();
  if (!lost) game.save = { lives: game.lives, tally: { ...game.tally }, players: game.players.map((p) => p && [p.kills, p.deaths]) };
  game.enemies.length = 0; game.shells.length = 0; game.mines.length = 0;
  game.box = null; game.boxT = game.arsenal > 0 ? BOX_FROM + rand(game) * (BOX_TO - BOX_FROM) : Infinity;
  game.tiles.fill(0); game.tilesVersion++; game.high = heightsOf(m);
  const starts = [[1.5, 3.5], [1.5, 13.5], [1.5, 6.5], [1.5, 10.5]];
  let spot = 0;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = m.map[r]?.[c] ?? '.', i = r * W + c;
    if (ch === '#') game.tiles[i] = 1;
    else if (ch === 'x') game.tiles[i] = 2;
    else if (ch === 'o') game.tiles[i] = 3;
    else if (ch >= '1' && ch <= '4') starts[+ch - 1] = [c + 0.5, r + 0.5];
    else {
      if (!TYPE_OF[ch]) continue;
      const n = spot++;
      if (!game.lost.has(n)) spawnEnemy(game, TYPE_OF[ch], c + 0.5, r + 0.5, n);
    }
  }
  for (const p of game.players) {
    if (!p) continue;
    [p.x, p.y] = starts[p.id];
    p.vx = p.vy = p.speed = p.stun = p.cooldown = 0;
    p.dir = p.aim = p.x < W / 2 ? 0 : Math.PI;
    p.alive = true; p.rev = false; p.minesLeft = MAX_MINES; p.fireHeld = p.mineHeld = true; p.load = null; p.rounds = 0;
  }
  emit(game, { type: 'missionstart', index, retry: game.retry });
}

/** Einsatz ganz von vorn: Leben und Abschüsse wie beim ersten Betreten. */
export function restartMission(game) {
  const s = game.save;
  game.lives = s.lives; game.tally = { ...s.tally };
  game.players.forEach((p, i) => { if (p) [p.kills, p.deaths] = s.players[i]; });
  startMission(game, game.missionIndex);
}

export function spawnEnemy(game, type, x, y, spot = -1) {
  const e = {
    id: game.nextId++, type, spot, x, y, vx: 0, vy: 0, dir: x < W / 2 ? 0 : Math.PI, aim: 0, alive: true, hidden: false,
    rev: false, speed: 0, stun: 0, mx: 0, my: 0, bumped: false, ai: null,
  };
  e.aim = Math.atan2(H / 2 - y, -x);
  resolveCircle(game.tiles, e, PLAYER_R);
  game.enemies.push(e);
  return e;
}

// --- Fahren: erst die Wanne drehen, dann rollen. Vorwärts und rückwärts sind gleichwertig. ---

function drive(o, mx, my, top, turn, dt) {
  const len = Math.min(1, Math.hypot(mx, my));
  let want = 0;
  if (o.stun > 0) o.stun -= dt;
  else if (len > 0.05) {
    const a = Math.atan2(my, mx);
    let d = angleDiff(a, o.dir);
    // an der Grenze nicht zwischen vor und zurück flattern
    if (Math.abs(d) > Math.PI / 2 + (o.rev ? -0.25 : 0.25)) { o.rev = true; d = angleDiff(a + Math.PI, o.dir); } else o.rev = false;
    const by = Math.max(-turn * dt, Math.min(turn * dt, d));
    o.dir = angleDiff(o.dir + by, 0);
    const off = Math.abs(d - by);
    want = top * len * (off < 0.3 ? 1 : off < 0.8 ? (0.8 - off) * 2 : 0) * (o.rev ? -1 : 1);
  }
  const acc = top / 0.07 * dt;
  o.speed += Math.max(-acc, Math.min(acc, want - o.speed));
  o.vx = Math.cos(o.dir) * o.speed; o.vy = Math.sin(o.dir) * o.speed;
}
function move(game, o, dt) {
  o.bumped = false;
  if (!o.vx && !o.vy) return;
  const ox = o.x, oy = o.y;
  o.x += o.vx * dt; o.y += o.vy * dt;
  if (!resolveCircle(game.tiles, o, PLAYER_R)) return;
  const sp = Math.hypot(o.vx, o.vy), nx = (o.x - ox) / dt, ny = (o.y - oy) / dt;
  if (nx * o.vx + ny * o.vy < sp * sp * 0.4) o.bumped = true;
  o.vx = nx; o.vy = ny;
}

// --- Schießen, Minen, Treffer ---

function muzzleBlocked(game, x, y, cos, sin, len) {
  const e = SHELL_R - 1e-6;
  for (let i = 1; i <= 6; i++) {
    const px = x + cos * len * i / 6, py = y + sin * len * i / 6;
    if (shellSolid(game.tiles, px - e, py - e) || shellSolid(game.tiles, px + e, py - e) ||
        shellSolid(game.tiles, px - e, py + e) || shellSolid(game.tiles, px + e, py + e)) return i;
  }
  return 0;
}
export const MUZZLE = PLAYER_R + SHELL_R + 0.08;
function shoot(game, kind, src, angle, rocket, bounces) {
  const cos = Math.cos(angle), sin = Math.sin(angle), owner = { kind, id: src.id };
  src.stun = STUN;
  const blocked = muzzleBlocked(game, src.x, src.y, cos, sin, MUZZLE);
  if (blocked) { // Rohr steckt im Klotz: Geschoss platzt an der Mündung
    const d = MUZZLE * (blocked - 1) / 6;
    emit(game, { type: 'fire', x: src.x + cos * d, y: src.y + sin * d, angle, owner, rocket });
    emit(game, { type: 'shellpop', x: src.x + cos * d, y: src.y + sin * d });
    return null;
  }
  const v = rocket ? ROCKET_SPEED : SHELL_SPEED;
  const b = { id: game.nextId++, x: src.x + cos * MUZZLE, y: src.y + sin * MUZZLE, vx: cos * v, vy: sin * v, rocket, bounces, hops: 0, owner, dead: false };
  game.shells.push(b);
  emit(game, { type: 'fire', x: b.x, y: b.y, angle, owner, rocket });
  return b;
}
function enemyFire(game, e) {
  const t = ENEMY[e.type];
  if (countShells(game, 'e', e.id) >= t.shells) return null;
  return shoot(game, 'e', e, e.aim, t.rocket, t.bounces);
}
/** Was der nächste Schuss dieses Spielers ist: eine geladene Rakete oder ein gewöhnliches Geschoss. */
export function ammo(p, rounds = p.rounds) {
  const r = rounds > 0 && ROCKETS[p.load];
  return r ? { rocket: true, bounces: r.bounces, speed: ROCKET_SPEED } : { rocket: false, bounces: PLAYER_BOUNCES, speed: SHELL_SPEED };
}
function countShells(game, kind, id) {
  let n = 0;
  for (const b of game.shells) if (!b.dead && b.owner.kind === kind && b.owner.id === id) n++;
  return n;
}
function countMines(game, kind, id) {
  let n = 0;
  for (const o of game.mines) if (!o.dead && o.owner.kind === kind && o.owner.id === id) n++;
  return n;
}
export function dropMine(game, kind, id, x, y) {
  const max = kind === 'p' ? MAX_MINES : ENEMY[game.enemies.find((e) => e.id === id)?.type]?.mines ?? 0;
  if (countMines(game, kind, id) >= max) return null;
  const mine = { id: game.nextId++, x, y, owner: { kind, id }, fuse: MINE_FUSE, age: 0, dead: false };
  game.mines.push(mine);
  emit(game, { type: 'minedrop', x, y, owner: mine.owner });
  return mine;
}

export function hitPlayer(game, p, by) {
  if (!p?.alive || game.phase !== 'play') return false;
  p.alive = false; p.vx = p.vy = p.speed = 0; p.deaths++;
  emit(game, { type: 'kill', kind: 'p', id: p.id, enemyType: null, x: p.x, y: p.y, by });
  return true;
}
export function hitEnemy(game, e, by) {
  if (!e.alive || game.phase !== 'play') return false;
  e.alive = false; e.vx = e.vy = e.speed = 0;
  game.tally[e.type] = (game.tally[e.type] || 0) + 1;
  if (by.kind === 'p' && game.players[by.id]) game.players[by.id].kills++;
  emit(game, { type: 'kill', kind: 'e', id: e.id, enemyType: e.type, x: e.x, y: e.y, by });
  return true;
}
// darf ein Schuss oder eine Mine von `owner` den Spieler p verletzen?
const harms = (game, owner, p) => owner.kind === 'e' || owner.id === p.id || game.settings.friendlyFire;

function explode(game, mine) {
  mine.dead = true;
  const { x, y, owner } = mine;
  emit(game, { type: 'explode', x, y, r: MINE_R });
  const c0 = Math.max(0, Math.floor(x - MINE_R)), c1 = Math.min(W - 1, Math.floor(x + MINE_R));
  const r0 = Math.max(0, Math.floor(y - MINE_R)), r1 = Math.min(H - 1, Math.floor(y + MINE_R));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (game.tiles[r * W + c] === 2 && Math.hypot(c + 0.5 - x, r + 0.5 - y) <= MINE_R) {
      game.tiles[r * W + c] = 0; game.tilesVersion++;
      emit(game, { type: 'corkbreak', c, r });
    }
  }
  const near = (o) => (o.x - x) ** 2 + (o.y - y) ** 2 < MINE_R * MINE_R;
  for (const o of game.mines) if (!o.dead && near(o)) o.fuse = Math.min(o.fuse, 0.08);
  for (const b of game.shells) if (!b.dead && near(b)) popShell(game, b);
  for (const p of game.players) if (p && near(p) && harms(game, owner, p)) hitPlayer(game, p, owner);
  for (const e of game.enemies) if (e.alive && near(e)) hitEnemy(game, e, owner);
}

function popShell(game, b) { if (!b.dead) { b.dead = true; emit(game, { type: 'shellpop', x: b.x, y: b.y }); } }

function shellHits(game, b) {
  for (const mine of game.mines) {
    if (!mine.dead && (b.x - mine.x) ** 2 + (b.y - mine.y) ** 2 < 0.13) { popShell(game, b); explode(game, mine); return; }
  }
  const rad = (PLAYER_R + SHELL_R) ** 2;
  // das eigene Geschoss zählt erst nach dem ersten Abpraller
  const own = (kind, id) => !b.hops && b.owner.kind === kind && b.owner.id === id;
  for (const e of game.enemies) {
    if (!e.alive || (b.x - e.x) ** 2 + (b.y - e.y) ** 2 >= rad || own('e', e.id)) continue;
    popShell(game, b); hitEnemy(game, e, b.owner); return;
  }
  for (const p of game.players) {
    if (!p?.alive || (b.x - p.x) ** 2 + (b.y - p.y) ** 2 >= rad || own('p', p.id) || !harms(game, b.owner, p)) continue;
    popShell(game, b); hitPlayer(game, p, b.owner); return;
  }
}

function updateShells(game, dt) {
  const h = dt / SUB, shells = game.shells;
  for (let s = 0; s < SUB; s++) {
    for (let i = 0; i < shells.length; i++) {
      const b = shells[i];
      if (b.dead) continue;
      const ox = b.x, oy = b.y;
      if (moveShell(game.tiles, b, h)) {
        if (b.bounces <= 0) { b.x = ox; b.y = oy; popShell(game, b); continue; }
        b.bounces--;
        emit(game, { type: 'bounce', x: b.x, y: b.y, n: b.hops++ });
      }
      shellHits(game, b);
    }
    for (let i = 0; i < shells.length; i++) {
      const a = shells[i];
      if (a.dead) continue;
      for (let j = i + 1; j < shells.length; j++) {
        const b = shells[j];
        if (!b.dead && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 5 * SHELL_R * SHELL_R) { popShell(game, a); popShell(game, b); break; }
      }
    }
  }
  compact(shells);
}
function compact(a) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (!a[i].dead) a[n++] = a[i];
  a.length = n;
}

function updateMines(game, dt) {
  for (let i = 0; i < game.mines.length; i++) {
    const mine = game.mines[i];
    if (mine.dead) continue;
    mine.age += dt; mine.fuse -= dt;
    if (mine.age >= MINE_ARM && mine.fuse > 0.25) {
      const foes = mine.owner.kind === 'p' ? game.enemies : game.players;
      for (const o of foes) if (o?.alive && Math.hypot(o.x - mine.x, o.y - mine.y) < MINE_NEAR) { mine.fuse = 0.25; break; }
    }
    if (mine.fuse <= 0) explode(game, mine);
  }
  compact(game.mines);
}

// --- Raketenkiste: höchstens eine je Einsatz, irgendwo, wo die Spieler hinkommen ---

function boxSpot(game) {
  const { tiles } = game, seen = new Uint8Array(W * H), todo = [], spots = [];
  const add = (c, r) => { const i = r * W + c; if (c >= 0 && r >= 0 && c < W && r < H && !seen[i] && !tiles[i]) { seen[i] = 1; todo.push(i); } };
  for (const p of game.players) if (p?.alive) add(p.x | 0, p.y | 0);
  while (todo.length) {
    const i = todo.pop(), c = i % W, r = (i / W) | 0, x = c + 0.5, y = r + 0.5;
    add(c - 1, r); add(c + 1, r); add(c, r - 1); add(c, r + 1);
    const near = (o, d) => o && o.alive !== false && Math.hypot(o.x - x, o.y - y) < d;
    if (c < 4 || c > 17 || r < 1 || r > 15 || tiles[i + W]) continue; // in die Mitte, und nicht verdeckt hinter einem Klotz
    if (game.players.some((o) => near(o, 4)) || game.enemies.some((o) => near(o, 2.5)) || game.mines.some((o) => near(o, MINE_R))) continue;
    spots.push([x, y]);
  }
  return spots.length ? spots[(rand(game) * spots.length) | 0] : null;
}
function updateBox(game, dt) {
  const { box } = game;
  if (!box) {
    if ((game.boxT -= dt) > 0) return;
    const at = boxSpot(game);
    game.boxT = at ? Infinity : 1;
    if (!at) return;
    const kind = ROCKET_KINDS[(rand(game) * Math.min(game.arsenal, ROCKET_KINDS.length)) | 0];
    game.box = { id: game.nextId++, x: at[0], y: at[1], kind, age: 0 };
    emit(game, { type: 'boxdrop', x: at[0], y: at[1], rocket: kind });
    return;
  }
  box.age += dt;
  for (const p of game.players) {
    if (!p?.alive || Math.hypot(p.x - box.x, p.y - box.y) > BOX_REACH) continue;
    p.load = box.kind; p.rounds = ROCKETS[box.kind].shots;
    game.box = null;
    emit(game, { type: 'boxtake', x: box.x, y: box.y, id: p.id, rocket: box.kind });
    return;
  }
}

// --- Spieler und Feinde ---

function updateAim(game, p, inp, dt) {
  if (!inp) return;
  if (inp.aim !== null && inp.aim !== undefined && Number.isFinite(inp.aim)) { p.aim = inp.aim; return; }
  if (!inp.autoAim) return;
  const t = autoTarget(game, p);
  let want = p.rev ? p.dir + Math.PI : p.dir;
  if (t) {
    const lead = Math.hypot(t.x - p.x, t.y - p.y) / ammo(p).speed * 0.6;
    want = Math.atan2(t.y + t.vy * lead - p.y, t.x + t.vx * lead - p.x);
  } else if (Math.hypot(inp.mx || 0, inp.my || 0) < 0.05) return;
  p.aim = turnTo(p.aim, want, AUTO_TURN * dt);
}

// Fahren, zielen und die Frage, ob jetzt ein Schuss fällt. Auch die Vorhersage am Gerät eines Mitspielers rechnet damit.
export function steerPlayer(game, p, inp, dt, phase, shells) {
  if (p.cooldown > 0) p.cooldown -= dt;
  drive(p, inp?.mx || 0, inp?.my || 0, PLAYER_SPEED, PLAYER_TURN, dt);
  move(game, p, dt);
  updateAim(game, p, inp, dt);
  if (phase !== 'play') return false;
  const fire = !!inp?.fire;
  const shot = fire && p.cooldown <= (p.fireHeld ? 0 : FIRE_HOLD - FIRE_TAP) && shells < MAX_SHELLS;
  if (shot) { p.cooldown = FIRE_HOLD; p.stun = STUN; } // Dauerfeuer langsamer als schnelles Tippen
  p.fireHeld = fire;
  return shot;
}
/** Steckt das Rohr nicht im Klotz? Dann Startpunkt des Geschosses, sonst null. */
export function muzzlePoint(game, p) {
  const cos = Math.cos(p.aim), sin = Math.sin(p.aim);
  return muzzleBlocked(game, p.x, p.y, cos, sin, MUZZLE) ? null : { x: p.x + cos * MUZZLE, y: p.y + sin * MUZZLE };
}

function updatePlayer(game, p, inp, dt) {
  if (!p.alive) return;
  if (steerPlayer(game, p, inp, dt, game.phase, countShells(game, 'p', p.id))) {
    const a = ammo(p);
    if (shoot(game, 'p', p, p.aim, a.rocket, a.bounces) && a.rocket && --p.rounds === 0) p.load = null;
  }
  if (game.phase !== 'play') return;
  const mine = !!inp?.mine;
  if (mine && !p.mineHeld && dropMine(game, 'p', p.id, p.x, p.y)) p.stun = STUN * 2;
  p.mineHeld = mine;
}

function updateEnemy(game, e, dt) {
  if (!e.alive) return;
  const t = ENEMY[e.type];
  e.mx = e.my = 0;
  enemyThink(game, e, dt, game.api);
  if (!t.speed) return;
  drive(e, e.mx, e.my, t.speed, t.turn, dt);
  move(game, e, dt);
}

const movers = [];
function separate(game) { // Panzer schieben sich gegenseitig
  movers.length = 0;
  for (const p of game.players) if (p?.alive) movers.push(p);
  for (const e of game.enemies) if (e.alive) movers.push(e);
  const min = PLAYER_R * 2;
  for (let i = 0; i < movers.length; i++) for (let j = i + 1; j < movers.length; j++) {
    const a = movers[i], b = movers[j];
    let dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) continue;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
    const k = (min - d) / d * 0.35;
    a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k;
    resolveCircle(game.tiles, a, PLAYER_R); resolveCircle(game.tiles, b, PLAYER_R);
  }
}

function clearField(game) {
  for (const b of game.shells) popShell(game, b);
  game.shells.length = 0; game.mines.length = 0; game.box = null; game.boxT = Infinity;
}
function cleared(game) {
  game.phase = 'cleared'; game.phaseT = 0;
  clearField(game);
  emit(game, { type: 'missionclear', index: game.missionIndex });
  if ((game.missionIndex + 1) % 5 === 0 && Number.isFinite(game.lives) && game.lives < 99) {
    game.lives++;
    emit(game, { type: 'lifegain', left: game.lives });
  }
  ROCKET_KINDS.forEach((kind, i) => {
    if (game.arsenal > i || game.missionIndex + 1 < ROCKETS[kind].after) return;
    game.arsenal = i + 1;
    emit(game, { type: 'unlock', rocket: kind });
  });
}
function failed(game) {
  game.phaseT = 0;
  game.lives--;
  clearField(game);
  if (game.lives <= 0) { game.lives = 0; game.phase = 'over'; emit(game, { type: 'over' }); return; }
  game.phase = 'failed';
  emit(game, { type: 'missionfail', index: game.missionIndex, left: game.lives });
}

export function step(game, inputs, dt) {
  const phase = game.phase;
  if (phase === 'over' || phase === 'finale') return;
  game.time += dt; game.phaseT += dt;
  if (phase === 'briefing') {
    for (const p of game.players) if (p) {
      updateAim(game, p, inputs[p.id], dt);
      p.fireHeld = !!inputs[p.id]?.fire; p.mineHeld = !!inputs[p.id]?.mine; // Gehaltenes zählt nicht als neuer Druck
      if (p.fireHeld) p.cooldown = FIRE_HOLD;
    }
    if (game.phaseT >= BRIEFING - 1e-9) { game.phase = 'play'; game.phaseT = 0; emit(game, { type: 'play' }); }
    return;
  }
  if (phase === 'failed') {
    if (game.phaseT < FAILED - 1e-9) return;
    const lost = new Set(game.lost);
    for (const e of game.enemies) if (!e.alive) lost.add(e.spot);
    startMission(game, game.missionIndex, lost);
    return;
  }
  for (const p of game.players) if (p) updatePlayer(game, p, inputs[p.id], dt);
  if (phase === 'cleared') {
    separate(game);
    if (game.phaseT >= CLEARED - 1e-9) {
      if (game.missionIndex >= game.last) { game.phase = 'finale'; game.phaseT = 0; emit(game, { type: 'finale' }); }
      else startMission(game, game.missionIndex + 1);
    }
    return;
  }
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.type === 'weiss' && e.alive && !e.hidden && game.phaseT >= 0.5) { e.hidden = true; emit(game, { type: 'vanish', id: e.id, x: e.x, y: e.y }); }
    updateEnemy(game, e, dt);
  }
  separate(game);
  updateShells(game, dt);
  updateMines(game, dt);
  updateBox(game, dt);

  let foes = 0, mates = 0;
  for (const e of game.enemies) if (e.alive) foes++;
  for (const p of game.players) if (p) { p.minesLeft = MAX_MINES - countMines(game, 'p', p.id); if (p.alive) mates++; }
  if (!foes) cleared(game);
  else if (!mates) failed(game);
}
