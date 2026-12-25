// Kettenreaktion: Verhalten der Feindpanzer und der KI-Mitspieler.
// Importierte Konstanten nur in Funktionen benutzen (Zirkelimport mit sim.js).
import { W, H, PLAYER_R, SHELL_R, MINE_R, MUZZLE, MAX_SHELLS, ammo, moveShell, angleDiff, blockedForVehicle } from './sim.js';
import { ENEMY, SHELL_SPEED, ROCKET_SPEED } from './types.js';

const TAU = Math.PI * 2;
const wall = (t) => t !== 0 && t !== 3;

// --- Sicht, Wege, Flugbahnen ---

export function lineOfSight(game, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  const n = Math.ceil(d / 0.2), ox = -dy / d * SHELL_R, oy = dx / d * SHELL_R, t = game.tiles;
  for (let i = 1; i < n; i++) {
    const x = x1 + dx * i / n, y = y1 + dy * i / n;
    for (let s = -1; s <= 1; s += 2) {
      const px = x + s * ox, py = y + s * oy;
      if (px < 0 || py < 0 || px >= W || py >= H) return false;
      if (wall(t[(py | 0) * W + (px | 0)])) return false;
    }
  }
  return true;
}

/** Für Geräte ohne eigenes Zielen: nächster sichtbarer Feind. */
export function autoTarget(game, p) {
  let best = null, bd = Infinity;
  for (const e of game.enemies) {
    if (!e.alive || e.hidden) continue;
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d < bd && lineOfSight(game, p.x, p.y, e.x, e.y)) { bd = d; best = e; }
  }
  return best;
}

const caches = new WeakMap();
function flowField(game, tc, tr) {
  let c = caches.get(game);
  if (!c || c.version !== game.tilesVersion) {
    c = { version: game.tilesVersion, fields: new Map(), queue: new Int16Array(W * H) };
    caches.set(game, c);
  }
  const target = tr * W + tc;
  let f = c.fields.get(target);
  if (f) return f;
  f = new Int16Array(W * H).fill(-1);
  const q = c.queue, t = game.tiles;
  let head = 0, tail = 0;
  f[target] = 0; q[tail++] = target;
  while (head < tail) {
    const i = q[head++], x = i % W, d = f[i] + 1;
    if (x > 0 && f[i - 1] < 0 && !t[i - 1]) { f[i - 1] = d; q[tail++] = i - 1; }
    if (x < W - 1 && f[i + 1] < 0 && !t[i + 1]) { f[i + 1] = d; q[tail++] = i + 1; }
    if (i >= W && f[i - W] < 0 && !t[i - W]) { f[i - W] = d; q[tail++] = i - W; }
    if (i < W * (H - 1) && f[i + W] < 0 && !t[i + W]) { f[i + W] = d; q[tail++] = i + W; }
  }
  c.fields.set(target, f);
  return f;
}
const cell = (v, n) => Math.min(n - 1, Math.max(0, v | 0));

const way = { x: 0, y: 0, ok: false };
// Richtung zum Ziel (Einheitsvektor in `way`), um Hindernisse herum
function pathDir(game, x, y, tx, ty) {
  const cx = cell(x, W), cy = cell(y, H), f = flowField(game, cell(tx, W), cell(ty, H)), here = f[cy * W + cx];
  let gx = tx, gy = ty;
  way.ok = here >= 0;
  if (here > 1) {
    let best = here, bx = cx, by = cy;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (dx && dy && (game.tiles[cy * W + nx] || game.tiles[ny * W + cx])) continue; // keine Ecken schneiden
      const v = f[ny * W + nx];
      if (v >= 0 && v < best) { best = v; bx = nx; by = ny; }
    }
    gx = bx + 0.5; gy = by + 0.5;
  }
  const d = Math.hypot(gx - x, gy - y);
  way.x = d > 0.05 ? (gx - x) / d : 0; way.y = d > 0.05 ? (gy - y) / d : 0;
  return way;
}

const probe = { x: 0, y: 0, vx: 0, vy: 0 };
const shot = { kind: null, ref: null, t: 0, hops: 0 };
/**
 * Schuss vorausrechnen: Wen trifft er zuerst? shot.kind = 'p' | 'e' | 'self' | null.
 * wide > 0 macht Panzer der Gegenseite etwas größer, damit auch knappe Bahnen als Treffer gelten.
 */
export function traceShot(game, side, src, angle, rocket, bounces, wide = 0) {
  const v = rocket ? ROCKET_SPEED : SHELL_SPEED, h = 0.14 / v, cos = Math.cos(angle), sin = Math.sin(angle);
  shot.kind = null; shot.ref = null; shot.t = 0; shot.hops = 0;
  probe.x = src.x; probe.y = src.y; probe.vx = cos * v; probe.vy = sin * v;
  if (moveShell(game.tiles, probe, MUZZLE / v / 2) || moveShell(game.tiles, probe, MUZZLE / v / 2)) return shot;
  const hit = PLAYER_R + SHELL_R, foe = (hit + wide) ** 2, mate = (hit + 0.12) ** 2;
  for (let i = 1; i < 400; i++) {
    if (moveShell(game.tiles, probe, h) && shot.hops++ >= bounces) return shot;
    shot.t = i * h;
    for (const e of game.enemies) {
      if (!e.alive || (e === src && !shot.hops)) continue;
      if ((probe.x - e.x) ** 2 + (probe.y - e.y) ** 2 < (side === 'p' ? foe : mate)) { shot.kind = e === src ? 'self' : 'e'; shot.ref = e; return shot; }
    }
    for (const p of game.players) {
      if (!p?.alive || (p === src && !shot.hops)) continue;
      if ((probe.x - p.x) ** 2 + (probe.y - p.y) ** 2 < (side === 'e' ? foe : mate)) { shot.kind = p === src ? 'self' : 'p'; shot.ref = p; return shot; }
    }
  }
  return shot;
}

const MAGNET = 0.075;                                // gut vier Grad
/** Zielhilfe für den Daumen: steht ein sichtbarer Feind frei und fast in der Linie, rastet die Richtung auf ihm ein. */
export function assistAim(game, p, angle) {
  let best = angle, least = MAGNET;
  for (const e of game.enemies) {
    if (!e.alive || e.hidden) continue;
    const to = Math.atan2(e.y - p.y, e.x - p.x), d = Math.abs(Math.atan2(Math.sin(to - angle), Math.cos(to - angle)));
    if (d >= least) continue;
    const s = traceShot(game, 'p', p, to, false, 0);
    if (s.kind === 'e' && s.ref === e) { best = to; least = d; }
  }
  return best;
}

/** Wo ein Schuss von p in Richtung angle auf die erste Wand trifft: bis dorthin geht die Ziellinie. */
export function aimEnd(game, p, angle) {
  const b = { x: p.x, y: p.y, vx: Math.cos(angle), vy: Math.sin(angle) };
  let { x, y } = b;
  for (let i = 0; i < 400 && !moveShell(game.tiles, b, 0.1); i++) ({ x, y } = b);
  return { x, y };
}

// --- Gemeinsames Lenken: zwölf Richtungen bewerten, die beste nehmen ---

function freeAhead(game, x, y, a, max) { // wie weit kommt ein Panzer in Richtung a?
  const c = Math.cos(a), s = Math.sin(a);
  for (let d = 0.35; d <= max; d += 0.35) if (blockedForVehicle(game.tiles, x + c * d, y + s * d, PLAYER_R * 0.96)) return d - 0.35;
  return max;
}
// Wie gefährlich ist es bei (x, y) wegen der Minen?
function mineRisk(game, x, y) {
  let r = 0;
  for (const o of game.mines) {
    const d = Math.hypot(o.x - x, o.y - y), lim = MINE_R + 0.5;
    if (d < lim) r += (lim - d) * (o.fuse < 4 ? 4 : 2.2);
  }
  return r;
}
function choose(game, o, heading, bias, rnd, wild) {
  let best = -Infinity, pick = heading;
  for (let k = 0; k < 12; k++) {
    const a = k * TAU / 12, free = freeAhead(game, o.x, o.y, a, 2.1);
    if (free < 0.35) continue;
    const reach = Math.min(free, 1.6), x = o.x + Math.cos(a) * reach, y = o.y + Math.sin(a) * reach;
    let s = Math.cos(a - heading) * 0.7 + free * 0.55 + rnd() * wild - mineRisk(game, x, y);
    if (bias) s += (Math.cos(a) * bias.x + Math.sin(a) * bias.y) * bias.w;
    for (const e of game.enemies) if (e !== o && e.alive && Math.hypot(e.x - x, e.y - y) < 1.3) s -= 1;
    if (s > best) { best = s; pick = a; }
  }
  return pick;
}
const esc = { x: 0, y: 0, t: 0 };
// Fliegt gleich ein Geschoss durch (x, y)? Dann steht in esc, wohin man ausweicht.
function incoming(game, o, kind, horizon, care) {
  let soon = horizon;
  esc.t = 0;
  for (const b of game.shells) {
    if (b.dead || (!b.hops && b.owner.kind === kind && b.owner.id === o.id)) continue;
    const v2 = b.vx * b.vx + b.vy * b.vy, rx = o.x - b.x, ry = o.y - b.y, t = (rx * b.vx + ry * b.vy) / v2;
    if (t <= 0 || t >= soon) continue;
    const mx = rx - b.vx * t, my = ry - b.vy * t; // von der Bahn zum Panzer
    if (mx * mx + my * my > 0.72 * 0.72 || !lineOfSight(game, b.x, b.y, o.x, o.y) || !care(b)) continue;
    const v = Math.sqrt(v2), px = -b.vy / v, py = b.vx / v;
    let side = mx * px + my * py >= 0 ? 1 : -1;
    const a = Math.atan2(py * side, px * side);
    if (freeAhead(game, o.x, o.y, a, 0.9) < 0.7 && freeAhead(game, o.x, o.y, a + Math.PI, 0.9) >= 0.7) side = -side;
    esc.x = px * side; esc.y = py * side; esc.t = t; soon = t;
  }
  return esc.t > 0;
}

// --- Feindpanzer ---

const between = (api, [a, b]) => a + api.rng() * (b - a);

function nearestPlayer(game, e) {
  let best = null, bd = Infinity;
  for (const p of game.players) {
    if (!p?.alive) continue;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function enemyThink(game, e, dt, api) {
  const t = ENEMY[e.type];
  const a = e.ai ||= {
    cd: 0.9 + api.rng() * 1.6, aimT: 0, off: (api.rng() - 0.5) * 2 * t.err, want: e.dir, solved: null, scan: api.rng() * TAU,
    turnT: 0, mineT: t.mineEvery ? between(api, t.mineEvery) : 0, seen: 0, care: false, checkT: 0,
  };
  const p = nearestPlayer(game, e);
  if (!p) return;
  aimAndFire(game, e, a, t, p, dt, api);
  if (t.speed) steerEnemy(game, e, a, t, p, dt, api);
}

function aimAndFire(game, e, a, t, p, dt, api) {
  a.cd -= dt; a.aimT -= dt;
  if (a.aimT <= 0) { a.aimT = between(api, t.every); a.off = (api.rng() * 2 - 1) * t.err; }
  const v = t.rocket ? ROCKET_SPEED : SHELL_SPEED;
  const lead = Math.hypot(p.x - e.x, p.y - e.y) / v * t.lead;
  let want = Math.atan2(p.y + p.vy * lead - e.y, p.x + p.vx * lead - e.x) + a.off;
  if (t.solve && !lineOfSight(game, e.x, e.y, p.x, p.y)) want = solveBounce(game, e, a, t, want, api);
  else a.solved = null;
  const d = angleDiff(want, e.aim), max = t.aimRate * dt;
  e.aim = Math.abs(d) <= max ? want : e.aim + Math.sign(d) * max;
  if (a.cd > 0) return;
  // Nur schießen, wenn die Bahn wirklich zu einem Spieler führt und kein eigener Panzer im Weg steht
  a.checkT -= dt;
  if (a.checkT > 0) return;
  a.checkT = 0.05;
  if (api.shells(e) >= t.shells) return;
  // über Banden muss die Bahn genau stimmen, geradeaus reicht ungefähr
  if (traceShot(game, 'e', e, e.aim, t.rocket, t.bounces, a.solved === null ? 0.3 : 0).kind !== 'p') return;
  api.fire(e);
  a.solved = null;
  a.cd = between(api, t.cd);
}
// Banden suchen: je Bild ein paar Winkel prüfen, die beste gefundene Lösung behalten
function solveBounce(game, e, a, t, fallback, api) {
  if (a.solved !== null) {
    if (traceShot(game, 'e', e, a.solved, t.rocket, t.bounces, 0).kind === 'p') return a.solved;
    a.solved = null;
  }
  for (let k = 0; k < 5; k++) {
    a.scan += 2.39996 + api.rng() * 0.05; // goldener Winkel: deckt den Kreis schnell gleichmäßig ab
    if (traceShot(game, 'e', e, a.scan, t.rocket, t.bounces, 0).kind === 'p') { a.solved = angleDiff(a.scan, 0); return a.solved; }
  }
  return fallback;
}

const bias = { x: 0, y: 0, w: 0 };
function steerEnemy(game, e, a, t, p, dt, api) {
  const care = (b) => {
    if (a.seen !== b.id) { a.seen = b.id; a.care = api.rng() < t.dodge; }
    return a.care;
  };
  if (incoming(game, e, 'e', 0.75, care)) { e.mx = esc.x; e.my = esc.y; a.turnT = 0; }
  else {
    a.turnT -= dt;
    const danger = mineRisk(game, e.x, e.y) > 0;
    if (a.turnT <= 0 || e.bumped) {
      a.turnT = danger ? 0.2 : 0.35 + api.rng() * 0.6;
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (t.chase > 0 && d > 3.5) { const w = pathDir(game, e.x, e.y, p.x, p.y); bias.x = w.x; bias.y = w.y; bias.w = w.ok ? t.chase * 1.6 : 0; }
      else { // zu nah oder scheu: Abstand halten
        bias.x = (p.x - e.x) / (d || 1); bias.y = (p.y - e.y) / (d || 1);
        bias.w = d < 3.5 ? -1 : d < 7 ? Math.min(0, t.chase) * 2 : 0;
      }
      if (e.bumped) a.want += Math.PI * (0.5 + api.rng());
      a.want = choose(game, e, a.want, bias, api.rng, 0.9);
    }
    e.mx = Math.cos(a.want); e.my = Math.sin(a.want);
  }
  if (!t.mines) return;
  a.mineT -= dt;
  if (a.mineT > 0) return;
  a.mineT = 0.5;
  if (api.mines(e) >= t.mines || game.phaseT < 1.5) return;
  // nicht neben eigene Panzer legen und nur, wo man auch wieder wegkommt
  for (const o of game.enemies) if (o !== e && o.alive && Math.hypot(o.x - e.x, o.y - e.y) < MINE_R + 0.6) return;
  for (const o of game.mines) if (Math.hypot(o.x - e.x, o.y - e.y) < MINE_R) return;
  if (e.type !== 'gelb' && Math.hypot(p.x - e.x, p.y - e.y) > 6 && !corkNear(game, e.x, e.y, 1.6)) return;
  if (!api.mine(e)) return;
  a.mineT = between(api, t.mineEvery); a.turnT = 0;
}
function corkNear(game, x, y, r) {
  for (let i = 0; i < W * H; i++) if (game.tiles[i] === 2 && Math.hypot(i % W + 0.5 - x, (i / W | 0) + 0.5 - y) < r) return true;
  return false;
}

// --- KI-Mitspieler ---

const bots = new WeakMap();
function botState(game, id) {
  let m = bots.get(game);
  if (!m) bots.set(game, m = [null, null, null, null]);
  return m[id] ||= {
    input: { mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false }, start: -1,
    think: id * 0.03, aim: 0, ready: false, scan: id, want: 0, turnT: 0, seen: 0, care: true, fireT: 0, mineT: 3, side: id % 2 ? 1 : -1, still: 0, lx: 0, ly: 0,
  };
}

export function botInput(game, playerId, dt) {
  const s = botState(game, playerId), out = s.input, p = game.players[playerId], rng = game.api.rng;
  out.mx = out.my = 0; out.fire = out.mine = false; out.aim = null;
  if (!p?.alive) return out;
  if (s.start !== game.tilesVersion && game.phase === 'briefing') { s.start = game.tilesVersion; s.aim = p.aim; s.want = p.dir; s.ready = false; s.mineT = 3; s.fireT = 0.4 + playerId * 0.2; }

  // Ziel: der nächste Feind, den man sieht; unsichtbare nur, wenn sie gerade geschossen haben
  let target = null, bd = Infinity;
  for (const e of game.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) + (lineOfSight(game, p.x, p.y, e.x, e.y) ? 0 : 6) + (e.hidden ? 12 : 0);
    if (d < bd) { bd = d; target = e; }
  }
  s.think -= dt; s.fireT -= dt; s.mineT -= dt; s.turnT -= dt;
  if (s.think <= 0) { s.think = 0.1; botAim(game, p, s, target, rng); }
  const d = angleDiff(s.aim, p.aim);
  out.aim = p.aim + Math.max(-7 * dt, Math.min(7 * dt, d));
  if (game.phase !== 'play') return out;

  if (s.ready && s.fireT <= 0 && Math.abs(d) < 0.04) {
    const a = ammo(p);
    if (traceShot(game, 'p', p, out.aim, a.rocket, a.bounces, 0).kind === 'e') {
      let n = 0;
      for (const b of game.shells) if (b.owner.kind === 'p' && b.owner.id === playerId) n++;
      if (n < MAX_SHELLS - 1) { out.fire = true; s.fireT = 0.45 + rng() * 0.5; }
    }
  }

  const care = (b) => {
    if (s.seen !== b.id) { s.seen = b.id; s.care = rng() < 0.9; }
    return s.care;
  };
  if (incoming(game, p, 'p', 0.9, care)) { out.mx = esc.x; out.my = esc.y; s.turnT = 0; return out; }
  if (!target) return out;

  if (s.turnT <= 0 || p.speed === 0) {
    s.turnT = 0.25 + rng() * 0.3;
    const dist = Math.hypot(target.x - p.x, target.y - p.y), see = lineOfSight(game, p.x, p.y, target.x, target.y);
    const w = pathDir(game, p.x, p.y, target.x, target.y);
    if (see && dist < 8) { // in Bewegung bleiben, Abstand halten
      const nx = (target.x - p.x) / (dist || 1), ny = (target.y - p.y) / (dist || 1), r = dist < 5 ? -0.9 : 0.4;
      if (rng() < 0.15) s.side = -s.side;
      bias.x = nx * r - ny * s.side; bias.y = ny * r + nx * s.side; bias.w = 1.1;
    } else if (w.ok) { bias.x = w.x; bias.y = w.y; bias.w = 2.2; } else {
      const c = nearestCork(game, p, target);
      const dx = (c ? c.x : target.x) - p.x, dy = (c ? c.y : target.y) - p.y, l = Math.hypot(dx, dy) || 1;
      bias.x = dx / l; bias.y = dy / l; bias.w = 1.6;
    }
    // festgefahren: kräftig würfeln
    s.still = Math.hypot(p.x - s.lx, p.y - s.ly) < 0.15 ? s.still + 1 : 0;
    s.lx = p.x; s.ly = p.y;
    s.want = choose(game, p, s.want, bias, rng, s.still > 3 ? 4 : 0.5);
  }
  out.mx = Math.cos(s.want); out.my = Math.sin(s.want);

  if (s.mineT <= 0 && p.minesLeft > 0) {
    s.mineT = 0.4;
    const blocked = !pathDir(game, p.x, p.y, target.x, target.y).ok && corkNear(game, p.x, p.y, 1.5);
    // eingesperrt am Kork: sprengen, auch wenn Freunde in der Nähe sind, die haben zehn Sekunden Zeit
    const mates = !blocked && game.players.some((q) => q && q !== p && q.alive && Math.hypot(q.x - p.x, q.y - p.y) < MINE_R + 1.5);
    if (!mates && (blocked || Math.hypot(target.x - p.x, target.y - p.y) < 2.6)) { out.mine = true; s.mineT = 6; s.turnT = 0; }
  }
  return out;
}
function nearestCork(game, p, target) {
  let best = Infinity, c = null;
  for (let i = 0; i < W * H; i++) {
    if (game.tiles[i] !== 2) continue;
    const x = i % W + 0.5, y = (i / W | 0) + 0.5, v = Math.hypot(x - p.x, y - p.y) + Math.hypot(x - target.x, y - target.y);
    if (v < best) { best = v; c = { x, y }; }
  }
  return c;
}
function botAim(game, p, s, target, rng) {
  s.ready = false;
  if (!target) return;
  const a = ammo(p);
  if (lineOfSight(game, p.x, p.y, target.x, target.y)) {
    const lead = Math.hypot(target.x - p.x, target.y - p.y) / a.speed * 0.75;
    s.aim = Math.atan2(target.y + target.vy * lead - p.y, target.x + target.vx * lead - p.x) + (rng() - 0.5) * 0.1;
    s.ready = true;
    return;
  }
  // über die Bande: letzte Lösung prüfen, sonst weitersuchen
  if (traceShot(game, 'p', p, s.aim, a.rocket, a.bounces, 0).kind === 'e') { s.ready = true; return; }
  for (let k = 0; k < 14; k++) {
    s.scan += 2.39996;
    if (traceShot(game, 'p', p, s.scan, a.rocket, a.bounces, -0.1).kind === 'e') { s.aim = angleDiff(s.scan, 0); s.ready = true; return; }
  }
  s.aim = Math.atan2(target.y - p.y, target.x - p.x);
}
