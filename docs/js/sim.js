// Kettenreaktion: reine Spiellogik (kein DOM, deterministisch über den Seed)
import { MISSIONS } from './levels.js';
import { enemyThink, lineOfSight, visibleEnemy } from './ai.js';

export const W = 26, H = 15, PLAYER_R = 0.42, SHELL_R = 0.12, MINE_R = 2.1;

const PLAYER_SPEED = 3.2, ACCEL = PLAYER_SPEED / 0.08, HULL_TURN = 9, AUTO_TURN = 14;
const PLAYER_BALL = 7, FIRE_PAUSE = 0.22, MAX_BALLS = 4, MAX_POTS = 2;
const BRIEFING = 2.6, CLEARED = 2.4, RESPAWN = 2.5, PROTECT = 2;
const SUB = 3; // Unterschritte für Bälle
const TAU = Math.PI * 2;
const SHIELD_HALF = Math.PI / 3, PANEL_HALF = Math.PI * 40 / 180;
const TYPES = { p: 'bunker', o: 'spaeher', d: 'kreuzer', k: 'ramme', b: 'querschlaeger', t: 'schild', w: 'salve', n: 'nebler', r: 'koloss' };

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
  return t === 1 || t === 2;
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

export function createGame({ seats, lives = 3, friendlyFire = false, startMission: first = 0, seed = 1, missions = MISSIONS }) {
  const game = {
    time: 0, missionIndex: first, phase: 'briefing', phaseT: 0,
    settings: { lives, friendlyFire: !!friendlyFire },
    tiles: new Uint8Array(W * H), tilesVersion: 0,
    players: [0, 1, 2, 3].map(i => seats[i] ? {
      id: i, bot: !!seats[i].bot, x: 0, y: 0, dir: 0, aim: 0, vx: 0, vy: 0, alive: true, out: false,
      lives, maxLives: lives, respawnT: 0, protectT: 0, shots: 0, minesLeft: MAX_POTS, kills: 0, deaths: 0,
      cooldown: 0, mineHeld: false, startX: 0, startY: 0,
    } : null),
    enemies: [], shells: [], mines: [], smokes: [], events: [],
    missions, rngState: seed | 0, nextId: 1, playerCount: seats.filter(Boolean).length, cooldownScale: 1, api: null,
  };
  game.cooldownScale = game.playerCount <= 1 ? 1.15 : game.playerCount >= 4 ? 0.9 : 1;
  game.api = {
    fire: (e, angle, o = {}) => enemyFire(game, e, angle, o.speed ?? 5.5, o.bounces ?? 1),
    dropMine: e => dropMine(game, 'e', e.id, e.x, e.y),
    dropSmoke: e => {
      game.smokes.push({ id: game.nextId++, x: e.x, y: e.y, r: 3, t: 0, life: 6 });
      emit(game, { type: 'smoke', x: e.x, y: e.y, r: 3 });
    },
    rng: () => rand(game),
    lineOfSight: (x1, y1, x2, y2) => lineOfSight(game, x1, y1, x2, y2),
    blockedForVehicle: (x, y, r) => blockedForVehicle(game.tiles, x, y, r),
  };
  startMission(game, first);
  return game;
}

export function spawnEnemy(game, type, x, y) {
  const boss = type === 'koloss';
  let hp = 1;
  if (boss) {
    hp = 10 + 4 * game.playerCount;
    if (game.missionIndex === 9) hp = Math.ceil(hp / 2);
  }
  const e = {
    id: game.nextId++, type, x, y, vx: 0, vy: 0, dir: Math.atan2(H / 2 - y, W / 2 - x), aim: 0, alive: true,
    hp, maxHp: hp, r: boss ? 1.3 : PLAYER_R, windup: 0, up: 1, charging: false, stunned: 0,
    shieldAngle: 0, panels: boss ? [0, TAU / 3, 2 * TAU / 3] : null, bumped: false, phaseNo: 0, ai: null,
  };
  e.aim = e.shieldAngle = e.dir;
  game.enemies.push(e);
  return e;
}

export function startMission(game, index) {
  const m = game.missions[index];
  game.missionIndex = index; game.phase = 'briefing'; game.phaseT = 0;
  game.enemies.length = 0; game.shells.length = 0; game.mines.length = 0; game.smokes.length = 0;
  game.tiles.fill(0); game.tilesVersion++;
  const corners = [[1.5, 1.5], [W - 1.5, 1.5], [1.5, H - 1.5], [W - 1.5, H - 1.5]];
  const spawns = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = m.map[r]?.[c] ?? '.';
    if (ch === '#') game.tiles[r * W + c] = 1;
    else if (ch === 'X') game.tiles[r * W + c] = 2;
    else if (ch === '~') game.tiles[r * W + c] = 3;
    else if (ch >= '1' && ch <= '4') corners[+ch - 1] = [c + 0.5, r + 0.5];
    else {
      const type = TYPES[ch.toLowerCase()];
      if (type && (ch === ch.toUpperCase() || game.playerCount >= 3)) spawns.push([type, c + 0.5, r + 0.5]);
    }
  }
  for (const [type, x, y] of spawns) {
    const e = spawnEnemy(game, type, x, y);
    resolveCircle(game.tiles, e, e.r);
  }
  for (const p of game.players) {
    if (!p) continue;
    [p.startX, p.startY] = corners[p.id];
    p.x = p.startX; p.y = p.startY; p.vx = p.vy = 0;
    p.dir = p.aim = Math.atan2(H / 2 - p.y, W / 2 - p.x);
    p.alive = !p.out; p.respawnT = 0; p.protectT = 0; p.cooldown = 0; p.minesLeft = MAX_POTS; p.mineHeld = false;
  }
  emit(game, { type: 'missionstart', index });
}

// --- Schießen, Töpfe, Treffer ---

function muzzleBlocked(game, x, y, cos, sin, len) {
  const e = SHELL_R - 1e-6;
  for (let i = 1; i <= 6; i++) {
    const px = x + cos * len * i / 6, py = y + sin * len * i / 6;
    if (shellSolid(game.tiles, px - e, py - e) || shellSolid(game.tiles, px + e, py - e) ||
        shellSolid(game.tiles, px - e, py + e) || shellSolid(game.tiles, px + e, py + e)) return i;
  }
  return 0;
}
export function fireShell(game, kind, id, x, y, angle, speed, bounces, type) {
  const b = { id: game.nextId++, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, bounces, owner: { kind, id }, type: type || (kind === 'p' ? 'player' : 'enemy'), hot: false, dead: false };
  game.shells.push(b);
  return b;
}
function shoot(game, kind, src, r, angle, speed, bounces, type) {
  const cos = Math.cos(angle), sin = Math.sin(angle), len = r + SHELL_R + 0.05;
  const owner = { kind, id: src.id };
  const blocked = muzzleBlocked(game, src.x, src.y, cos, sin, len);
  if (blocked) { // Rohr steckt in der Wand: Granate platzt an der Mündung
    const d = len * (blocked - 1) / 6;
    emit(game, { type: 'fire', x: src.x + cos * d, y: src.y + sin * d, angle, owner });
    emit(game, { type: 'shellpop', x: src.x + cos * d, y: src.y + sin * d });
    return null;
  }
  const b = fireShell(game, kind, src.id, src.x + cos * len, src.y + sin * len, angle, speed, bounces, type);
  emit(game, { type: 'fire', x: b.x, y: b.y, angle, owner });
  return b;
}
function enemyFire(game, e, angle, speed, bounces) {
  return shoot(game, 'e', e, e.r, angle, speed, bounces, e.type);
}
function countMines(game, kind, id) {
  let n = 0;
  for (const p of game.mines) if (p.owner.kind === kind && p.owner.id === id) n++;
  return n;
}
export function dropMine(game, kind, id, x, y) {
  if (countMines(game, kind, id) >= MAX_POTS) return null;
  const mine = { id: game.nextId++, x, y, owner: { kind, id }, fuse: 7, armed: false, age: 0, dead: false };
  game.mines.push(mine);
  emit(game, { type: 'minedrop', x, y, owner: mine.owner });
  return mine;
}

export function hitPlayer(game, p, by) {
  if (!p || !p.alive || p.out || p.protectT > 0 || game.phase !== 'play') return false;
  p.alive = false; p.vx = p.vy = 0; p.deaths++;
  p.lives -= 1;
  emit(game, { type: 'kill', kind: 'p', id: p.id, enemyType: null, x: p.x, y: p.y, by });
  emit(game, { type: 'lifelost', player: p.id, left: p.lives });
  if (p.lives <= 0) { p.lives = 0; p.out = true; emit(game, { type: 'playerout', player: p.id }); }
  else p.respawnT = RESPAWN;
  return true;
}

function damageEnemy(game, e, dmg, by) {
  if (!e.alive || game.phase !== 'play') return;
  e.hp -= dmg;
  if (e.type === 'koloss') emit(game, { type: 'bosshit', id: e.id, hp: Math.max(0, e.hp), maxHp: e.maxHp, x: e.x, y: e.y });
  if (e.hp <= 0) {
    e.hp = 0; e.alive = false;
    if (by.kind === 'p' && game.players[by.id]) game.players[by.id].kills++;
    emit(game, { type: 'kill', kind: 'e', id: e.id, enemyType: e.type, x: e.x, y: e.y, by });
  }
  if (e.type === 'koloss') {
    while (e.phaseNo < 2 && e.hp <= e.maxHp * (e.phaseNo === 0 ? 0.66 : 0.33)) {
      e.phaseNo++;
      emit(game, { type: 'bossphase', id: e.id, phase: e.phaseNo });
      if (e.alive) summon(game, 2);
    }
  }
}
function summon(game, n) {
  for (let k = 0; k < n; k++) {
    let bx = W / 2, by = H / 2, best = -1;
    for (let tries = 0; tries < 60; tries++) {
      const x = ((rand(game) * W) | 0) + 0.5, y = ((rand(game) * H) | 0) + 0.5;
      if (game.tiles[(y | 0) * W + (x | 0)]) continue;
      let near = 8;
      for (const p of game.players) if (p && !p.out) near = Math.min(near, Math.hypot(p.x - x, p.y - y), Math.hypot(p.startX - x, p.startY - y));
      for (const e of game.enemies) if (e.alive && Math.hypot(e.x - x, e.y - y) < e.r + 0.9) near -= 6;
      if (near > best) { best = near; bx = x; by = y; }
      if (near >= 6) break;
    }
    const e = spawnEnemy(game, 'spaeher', bx, by);
    e.ai = { cd: 1.5 };
  }
}

function explode(game, mine) {
  mine.dead = true;
  const { x, y, owner } = mine;
  emit(game, { type: 'explode', x, y, r: MINE_R });
  const c0 = Math.max(0, Math.floor(x - MINE_R)), c1 = Math.min(W - 1, Math.floor(x + MINE_R));
  const r0 = Math.max(0, Math.floor(y - MINE_R)), r1 = Math.min(H - 1, Math.floor(y + MINE_R));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (game.tiles[r * W + c] === 2 && Math.hypot(c + 0.5 - x, r + 0.5 - y) <= MINE_R) {
      game.tiles[r * W + c] = 0; game.tilesVersion++;
      emit(game, { type: 'cratebreak', c, r });
    }
  }
  for (const o of game.mines) if (!o.dead && Math.hypot(o.x - x, o.y - y) < MINE_R) o.fuse = Math.min(o.fuse, 0.08);
  for (const p of game.players) {
    if (!p || Math.hypot(p.x - x, p.y - y) >= MINE_R) continue;
    const mate = owner.kind === 'p' && owner.id !== p.id;
    if (!mate || game.settings.friendlyFire) hitPlayer(game, p, owner);
  }
  if (owner.kind === 'p') {
    const n = game.enemies.length; // Beschworene bleiben verschont
    for (let i = 0; i < n; i++) {
      const e = game.enemies[i];
      if (e.alive && Math.hypot(e.x - x, e.y - y) - (e.r - PLAYER_R) < MINE_R && !(e.type === 'bunker' && e.up <= 0.5))
        damageEnemy(game, e, e.type === 'koloss' ? 2 : 1, owner);
    }
  }
}

function deflect(game, b, cx, cy, rad) {
  let nx = b.x - cx, ny = b.y - cy;
  const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
  const dot = b.vx * nx + b.vy * ny;
  if (dot >= 0) return;
  b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.hot = true;
  const x = cx + nx * rad, y = cy + ny * rad;
  if (!shellSolid(game.tiles, x, y)) { b.x = x; b.y = y; }
  emit(game, { type: 'shield', x: b.x, y: b.y });
}

function popShell(game, b) { if (!b.dead) { b.dead = true; emit(game, { type: 'shellpop', x: b.x, y: b.y }); } }

function shellHits(game, b) {
  for (const mine of game.mines) {
    if (!mine.dead && (b.x - mine.x) ** 2 + (b.y - mine.y) ** 2 < 0.1) { popShell(game, b); explode(game, mine); return; }
  }
  if (b.owner.kind === 'p') {
    for (const e of game.enemies) {
      if (!e.alive || (e.type === 'bunker' && e.up <= 0.5)) continue;
      const rad = e.r + SHELL_R, dx = b.x - e.x, dy = b.y - e.y;
      if (dx * dx + dy * dy >= rad * rad) continue;
      const a = Math.atan2(dy, dx);
      if (e.type === 'schild' && Math.abs(angleDiff(a, e.dir)) <= SHIELD_HALF) { deflect(game, b, e.x, e.y, rad); return; }
      if (e.type === 'koloss') {
        for (const pa of e.panels) if (Math.abs(angleDiff(a, pa)) <= PANEL_HALF) { deflect(game, b, e.x, e.y, rad); return; }
      }
      popShell(game, b);
      damageEnemy(game, e, 1, b.owner);
      return;
    }
  }
  for (const p of game.players) {
    if (!p || !p.alive || p.protectT > 0) continue;
    const rad = PLAYER_R + SHELL_R;
    if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 >= rad * rad) continue;
    if (b.owner.kind === 'p') {
      if (b.owner.id === p.id) { if (!b.hot) continue; }
      else if (!game.settings.friendlyFire) continue;
    }
    popShell(game, b);
    hitPlayer(game, p, b.owner);
    return;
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
        b.bounces--; b.hot = true; b.hops = (b.hops || 0) + 1;
        emit(game, { type: 'bounce', x: b.x, y: b.y, n: b.hops - 1 });
      }
      shellHits(game, b);
    }
    for (let i = 0; i < shells.length; i++) {
      const a = shells[i];
      if (a.dead) continue;
      for (let j = i + 1; j < shells.length; j++) {
        const b = shells[j];
        if (b.dead || (a.owner.kind === 'e' && b.owner.kind === 'e')) continue;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < 4 * SHELL_R * SHELL_R) { popShell(game, a); popShell(game, b); break; }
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
    mine.armed = mine.age >= 0.8;
    let go = mine.fuse <= 0;
    if (!go && mine.armed) {
      if (mine.owner.kind === 'p') {
        for (const e of game.enemies)
          if (e.alive && e.type !== 'ramme' && !(e.type === 'bunker' && e.up <= 0.5) && Math.hypot(e.x - mine.x, e.y - mine.y) - (e.r - PLAYER_R) < 1.1) { go = true; break; }
      } else {
        for (const p of game.players) if (p && p.alive && Math.hypot(p.x - mine.x, p.y - mine.y) < 1.1) { go = true; break; }
      }
    }
    if (go) explode(game, mine);
  }
  compact(game.mines);
}

// --- Fahrzeuge ---

function autoTarget(game, p) {
  let best = null, bd = Infinity, down = null, dd = Infinity;
  for (const e of game.enemies) {
    if (!e.alive || !visibleEnemy(game, p.x, p.y, e)) continue;
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (e.type === 'bunker' && e.up <= 0.5) { if (d < dd) { dd = d; down = e; } }
    else if (d < bd) { bd = d; best = e; }
  }
  return best || down;
}

function updateAim(game, p, inp, dt) {
  if (!inp) return;
  if (inp.aim !== null && inp.aim !== undefined && Number.isFinite(inp.aim)) { p.aim = inp.aim; return; }
  if (!inp.autoAim) return;
  const t = autoTarget(game, p);
  let want = p.dir;
  if (t) {
    const lead = Math.hypot(t.x - p.x, t.y - p.y) / PLAYER_BALL * 0.7;
    want = Math.atan2(t.y + t.vy * lead - p.y, t.x + t.vx * lead - p.x);
  }
  p.aim = turnTo(p.aim, want, AUTO_TURN * dt);
}

function respawn(game, p) {
  let x = p.startX, y = p.startY;
  const occupied = (x, y) => blockedForVehicle(game.tiles, x, y, PLAYER_R) ||
    game.enemies.some(e => e.alive && Math.hypot(e.x - x, e.y - y) < e.r + PLAYER_R + 0.3) ||
    game.mines.some(o => Math.hypot(o.x - x, o.y - y) < MINE_R);
  if (occupied(x, y)) {
    let found = false;
    for (let ring = 1; ring <= 3 && !found; ring++)
      for (let k = 0; k < 8 && !found; k++) {
        const nx = p.startX + Math.round(Math.cos(k * TAU / 8)) * ring, ny = p.startY + Math.round(Math.sin(k * TAU / 8)) * ring;
        if (!occupied(nx, ny)) { x = nx; y = ny; found = true; }
      }
    if (!found) { p.respawnT = 0.25; return; }
  }
  p.x = x; p.y = y; p.vx = p.vy = 0; p.alive = true; p.respawnT = 0; p.protectT = PROTECT;
  p.dir = p.aim = Math.atan2(H / 2 - y, W / 2 - x);
  emit(game, { type: 'respawn', player: p.id, x, y });
}

function updatePlayer(game, p, inp, dt) {
  if (p.out) return;
  if (!p.alive) {
    p.mineHeld = !!inp?.mine;
    if (game.phase !== 'play') return;
    p.respawnT -= dt;
    if (p.respawnT <= 0) respawn(game, p);
    return;
  }
  if (p.protectT > 0) p.protectT = Math.max(0, p.protectT - dt);
  if (p.cooldown > 0) p.cooldown -= dt;
  let mx = inp?.mx || 0, my = inp?.my || 0;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const dvx = mx * PLAYER_SPEED - p.vx, dvy = my * PLAYER_SPEED - p.vy, dv = Math.hypot(dvx, dvy), step = ACCEL * dt;
  if (dv <= step) { p.vx += dvx; p.vy += dvy; } else { p.vx += dvx / dv * step; p.vy += dvy / dv * step; }
  if (len > 0.05) p.dir = turnTo(p.dir, Math.atan2(my, mx), HULL_TURN * dt);
  const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  p.x = nx; p.y = ny;
  if (resolveCircle(game.tiles, p, PLAYER_R)) { // Anteil in die Wand wegnehmen
    const cx = p.x - nx, cy = p.y - ny, c = Math.hypot(cx, cy);
    if (c > 1e-9) {
      const dot = (p.vx * cx + p.vy * cy) / c;
      if (dot < 0) { p.vx -= dot * cx / c; p.vy -= dot * cy / c; }
    }
  }
  updateAim(game, p, inp, dt);
  if (game.phase !== 'play') return;
  if (!inp) { p.mineHeld = false; return; }
  if (inp.fire && p.cooldown <= 0) {
    let n = 0;
    for (const b of game.shells) if (b.owner.kind === 'p' && b.owner.id === p.id) n++;
    if (n < MAX_BALLS) { shoot(game, 'p', p, PLAYER_R, p.aim, PLAYER_BALL, 1); p.cooldown = FIRE_PAUSE; p.shots++; }
  }
  if (inp.mine && !p.mineHeld) dropMine(game, 'p', p.id, p.x, p.y);
  p.mineHeld = !!inp.mine;
}

function updateEnemy(game, e, dt) {
  if (!e.alive) return;
  e.vx = 0; e.vy = 0;
  enemyThink(game, e, dt, game.api);
  e.bumped = false;
  if (e.vx === 0 && e.vy === 0) return;
  const sp = Math.hypot(e.vx, e.vy), ox = e.x, oy = e.y;
  e.x += e.vx * dt; e.y += e.vy * dt;
  if (resolveCircle(game.tiles, e, e.r)) {
    const along = ((e.x - ox) * e.vx + (e.y - oy) * e.vy) / sp;
    if (along < sp * dt * 0.5) e.bumped = true;
  }
}

const movers = [];
function separate(game) {
  movers.length = 0;
  for (const p of game.players) if (p && p.alive) movers.push(p);
  for (const e of game.enemies) if (e.alive && !(e.type === 'bunker' && e.up <= 0.5)) movers.push(e);
  for (let i = 0; i < movers.length; i++) for (let j = i + 1; j < movers.length; j++) {
    const a = movers[i], b = movers[j];
    const ra = a.r ?? PLAYER_R, rb = b.r ?? PLAYER_R, min = ra + rb;
    let dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) continue;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
    const fa = a.type === 'bunker' || a.type === 'koloss', fb = b.type === 'bunker' || b.type === 'koloss';
    if (fa && fb) continue;
    const push = (min - d) * (fa || fb ? 1 : 0.35);
    const wa = fa ? 0 : fb ? 1 : 0.5, wb = fb ? 0 : fa ? 1 : 0.5;
    const k = fa || fb ? push / d : push * 2 / d;
    a.x -= dx * k * wa; a.y -= dy * k * wa;
    b.x += dx * k * wb; b.y += dy * k * wb;
    resolveCircle(game.tiles, a, ra); resolveCircle(game.tiles, b, rb);
  }
}

function sweepers(game) {
  for (const e of game.enemies) {
    if (!e.alive || e.type !== 'ramme') continue;
    for (const mine of game.mines) if (!mine.dead && Math.hypot(mine.x - e.x, mine.y - e.y) < e.r + 0.25) mine.dead = true;
    if (!e.charging) continue;
    for (const p of game.players)
      if (p && p.alive && Math.hypot(p.x - e.x, p.y - e.y) < e.r + PLAYER_R + 0.05) hitPlayer(game, p, { kind: 'e', id: e.id });
  }
  compact(game.mines);
}

function cleared(game) {
  game.phase = 'cleared'; game.phaseT = 0;
  for (const b of game.shells) popShell(game, b);
  game.shells.length = 0; game.mines.length = 0;
  emit(game, { type: 'missionclear', index: game.missionIndex });
  const i = game.missionIndex;
  if (i === 4 || i === 9 || i === 14) {
    for (const p of game.players) {
      if (!p || p.lives >= p.maxLives) continue;
      p.lives++; p.out = false;
      emit(game, { type: 'lifegain', player: p.id, left: p.lives });
    }
  }
}

export function step(game, inputs, dt) {
  const phase = game.phase;
  if (phase === 'over' || phase === 'finale') return;
  game.time += dt; game.phaseT += dt;
  if (phase === 'briefing') {
    for (const p of game.players) if (p && p.alive) {
      updateAim(game, p, inputs[p.id], dt);
      p.mineHeld = !!inputs[p.id]?.mine; // gehaltene Taste zählt nicht als neue Flanke
    }
    if (game.phaseT >= BRIEFING - 1e-9) { game.phase = 'play'; game.phaseT = 0; emit(game, { type: 'play' }); }
    return;
  }
  for (const p of game.players) if (p) updatePlayer(game, p, inputs[p.id], dt);
  if (phase === 'cleared') {
    separate(game);
    if (game.phaseT >= CLEARED - 1e-9) {
      if (game.missionIndex >= game.missions.length - 1) { game.phase = 'finale'; game.phaseT = 0; emit(game, { type: 'finale' }); }
      else startMission(game, game.missionIndex + 1);
    }
    return;
  }
  for (let i = 0; i < game.enemies.length; i++) updateEnemy(game, game.enemies[i], dt);
  separate(game);
  sweepers(game);
  updateShells(game, dt);
  updateMines(game, dt);
  compact(game.smokes);
  for (const s of game.smokes) { s.t += dt; if (s.t >= s.life) s.dead = true; }

  let enemies = 0, lit = 0;
  for (const e of game.enemies) if (e.alive) enemies++;
  for (const p of game.players) if (p) {
    p.minesLeft = MAX_POTS - countMines(game, 'p', p.id);
    if (!p.out) lit++;
  }
  if (!lit) { game.phase = 'over'; game.phaseT = 0; emit(game, { type: 'over' }); }
  else if (!enemies) cleared(game);
}
