// Nachspielzeit: Gegnerverhalten und Bot-Mitspieler. Importierte Konstanten nur in Funktionen benutzen (Zirkelimport).
import { W, H, PLAYER_R, SHELL_R, MINE_R, moveShell, angleDiff, blockedForVehicle } from './sim.js';

const TAU = Math.PI * 2;
const WINDUP = 0.25, GRACE = 1.5;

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
      const v = t[(py | 0) * W + (px | 0)];
      if (v === 1 || v === 2) return false;
    }
  }
  return true;
}
// Gegner im Rauch sieht man nur aus der Nähe
export function visibleEnemy(game, x, y, e) {
  if (Math.hypot(e.x - x, e.y - y) > 2) {
    for (const s of game.smokes) if (Math.hypot(e.x - s.x, e.y - s.y) < s.r) return false;
  }
  return lineOfSight(game, x, y, e.x, e.y);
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

const way = { x: 0, y: 0, ok: false };
// Richtung zum Ziel (Einheitsvektor in `way`), mit Flussfeld um Hindernisse
function pathDir(game, x, y, tx, ty) {
  const cx = Math.min(W - 1, Math.max(0, x | 0)), cy = Math.min(H - 1, Math.max(0, y | 0));
  const f = flowField(game, Math.min(W - 1, Math.max(0, tx | 0)), Math.min(H - 1, Math.max(0, ty | 0)));
  let gx = tx, gy = ty;
  const here = f[cy * W + cx];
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
const shot = { kind: null, ref: null, t: 0 };
// Schuss vorausrechnen: was wird zuerst getroffen? (Gegner, man selbst, Mitspieler, nichts)
export function traceShot(game, src, angle, speed, bounces, selfId, maxLen = 30) {
  const cos = Math.cos(angle), sin = Math.sin(angle), len = (src.r ?? PLAYER_R) + SHELL_R + 0.05;
  shot.kind = null; shot.ref = null; shot.t = 0;
  probe.x = src.x; probe.y = src.y; probe.vx = cos * speed; probe.vy = sin * speed;
  if (moveShell(game.tiles, probe, len / speed / 2) || moveShell(game.tiles, probe, len / speed / 2)) return shot;
  const h = 0.12 / speed;
  let left = bounces, hot = false;
  for (let i = 1, n = Math.ceil(maxLen / 0.12); i <= n; i++) {
    if (moveShell(game.tiles, probe, h)) { if (left-- <= 0) return shot; hot = true; }
    const t = i * h;
    shot.t = t;
    if (selfId !== null) {
      for (const e of game.enemies) {
        if (!e.alive || (e.type === 'bunker' && e.up <= 0.5)) continue;
        const lead = Math.min(t, 0.6), dx = probe.x - e.x - (e.vx || 0) * lead, dy = probe.y - e.y - (e.vy || 0) * lead;
        const rad = e.r + SHELL_R * 0.5;
        if (dx * dx + dy * dy < rad * rad) {
          if (e.type === 'schild' && Math.abs(angleDiff(Math.atan2(dy, dx), e.dir)) <= 1.15) { shot.kind = 'shield'; return shot; }
          shot.kind = 'enemy'; shot.ref = e; return shot;
        }
      }
    }
    for (const p of game.players) {
      if (!p || !p.alive) continue;
      const self = p.id === selfId;
      if (self && !hot) continue;
      if (!self && selfId !== null && !game.settings.friendlyFire) continue;
      const rad = PLAYER_R + SHELL_R + 0.12;
      if ((probe.x - p.x) ** 2 + (probe.y - p.y) ** 2 < rad * rad) { shot.kind = self ? 'self' : 'player'; shot.ref = p; return shot; }
    }
  }
  return shot;
}

// --- Gegner ---

function nearestPlayer(game, e) {
  let best = null, bd = Infinity;
  for (const p of game.players) {
    if (!p || !p.alive) continue;
    const d = Math.hypot(p.x - e.x, p.y - e.y) + (p.protectT > 0 ? 30 : 0);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function init(e, api) {
  const a = e.ai || (e.ai = {});
  a.cd ??= 0.6 + api.rng() * 1.6;
  a.t = a.t || api.rng() * 2;
  a.wx = e.x; a.wy = e.y; a.wt = 0;
  a.lx = e.x; a.ly = e.y; a.stuckT = 0; a.escapeT = 0; a.ex = 0; a.ey = 0;
  a.lock = 0; a.salvo = 0; a.salvoT = 0; a.attack = 0; a.alert = 0; a.mine = 3 + api.rng() * 3; a.smoke = 2 + api.rng() * 3;
  a.bank = null; a.bankA = api.rng() * TAU; a.ready = true;
  return a;
}
function aimAt(game, e, p, speed, api) {
  const k = Math.min(1, game.missionIndex / 19);
  const t = Math.hypot(p.x - e.x, p.y - e.y) / speed * (0.15 + 0.6 * k);
  return Math.atan2(p.y + p.vy * t - e.y, p.x + p.vx * t - e.x) + (api.rng() - 0.5) * 2 * (0.15 - 0.09 * k);
}
function pickWaypoint(game, a, e, api, target) {
  if (target && api.rng() < 0.45) { a.wx = target.x; a.wy = target.y; }
  else for (let i = 0; i < 12; i++) {
    const x = ((e.x + (api.rng() - 0.5) * 12) | 0) + 0.5, y = ((e.y + (api.rng() - 0.5) * 9) | 0) + 0.5;
    if (!api.blockedForVehicle(x, y, 0.45)) { a.wx = x; a.wy = y; break; }
  }
  a.wt = 3 + api.rng() * 3;
}
// Ausweichen vor Töpfen und Bällen, mit Absicht nicht perfekt
function avoid(game, e) {
  let ax = 0, ay = 0;
  for (const o of game.mines) {
    const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 0.01;
    if (d < MINE_R + 0.5 && o.owner.kind === 'p') { ax += dx / d * 2; ay += dy / d * 2; }
  }
  for (const b of game.shells) {
    if (b.owner.kind !== 'p' || (b.id * 7 + e.id * 3) % 10 >= 5) continue;
    const v2 = b.vx * b.vx + b.vy * b.vy, rx = e.x - b.x, ry = e.y - b.y;
    const t = (rx * b.vx + ry * b.vy) / v2;
    if (t < 0 || t > 0.7) continue;
    const dx = rx - b.vx * t, dy = ry - b.vy * t, d = Math.hypot(dx, dy);
    if (d > e.r + 0.4) continue;
    const s = d > 0.01 ? 1 / d : 0;
    ax += s ? dx * s : -b.vy / Math.sqrt(v2); ay += s ? dy * s : b.vx / Math.sqrt(v2);
  }
  way.x = ax; way.y = ay;
  return ax !== 0 || ay !== 0;
}
function drive(game, e, a, dt, api, dx, dy, speed) {
  if (avoid(game, e)) { dx = way.x; dy = way.y; }
  // Festgefahren? Dann kurz in eine freie Richtung ausbrechen
  a.stuckT += dt;
  if (a.stuckT > 0.8) {
    if ((dx || dy) && Math.hypot(e.x - a.lx, e.y - a.ly) < speed * 0.2) {
      for (let i = 0; i < 8; i++) {
        const g = api.rng() * TAU;
        if (!api.blockedForVehicle(e.x + Math.cos(g) * 0.7, e.y + Math.sin(g) * 0.7, e.r)) { a.ex = Math.cos(g); a.ey = Math.sin(g); a.escapeT = 0.6; break; }
      }
      a.wt = 0;
    }
    a.stuckT = 0; a.lx = e.x; a.ly = e.y;
  }
  if (a.escapeT > 0) { a.escapeT -= dt; dx = a.ex; dy = a.ey; }
  const l = Math.hypot(dx, dy);
  if (l < 0.01) return;
  e.vx = dx / l * speed; e.vy = dy / l * speed;
}
function turnHull(e, dt, rate) {
  if (!e.vx && !e.vy) return;
  const d = angleDiff(Math.atan2(e.vy, e.vx), e.dir);
  e.dir += Math.max(-rate * dt, Math.min(rate * dt, d));
}
function patrol(game, e, a, dt, api, target, speed) {
  a.wt -= dt;
  if (a.wt <= 0 || Math.hypot(a.wx - e.x, a.wy - e.y) < 0.3) pickWaypoint(game, a, e, api, target);
  const w = pathDir(game, e.x, e.y, a.wx, a.wy);
  if (!w.ok) a.wt = 0;
  drive(game, e, a, dt, api, w.x, w.y, speed);
}
// Ansage (windup) und Schuss; want = darf jetzt ansetzen. Gibt true im Moment des Schusses zurück.
function windup(game, e, a, dt, want, time = WINDUP) {
  if (e.windup <= 0 && !(want && a.cd <= 0 && game.phaseT >= GRACE - time)) return false;
  e.windup = Math.min(1, e.windup + dt / time);
  if (e.windup < 1 || game.phaseT < GRACE) return false;
  e.windup = 0;
  return true;
}
// Sichtlinie zum Spieler (nur Wände)
const sees = (game, e, p) => lineOfSight(game, e.x, e.y, p.x, p.y);

const BRAINS = {
  bunker(game, e, a, dt, api, p) {
    a.t = (a.t + dt) % 4.4;
    e.up = Math.max(0, Math.min(1, e.up + (a.t < 2.6 ? dt : -dt) / 0.25));
    if (a.t >= 2.6) { e.windup = 0; return; }
    if (p && !e.windup) e.aim = e.dir = Math.atan2(p.y - e.y, p.x - e.x);
    const want = p && e.up >= 1 && a.t < 2.2 && sees(game, e, p);
    if (want && !e.windup && a.cd <= 0) e.aim = aimAt(game, e, p, 5, api);
    if (windup(game, e, a, dt, want)) { api.fire(e, e.aim, { speed: 5, bounces: 0 }); a.cd = 1.9 * game.cooldownScale; }
  },
  spaeher(game, e, a, dt, api, p) {
    if (!e.windup) patrol(game, e, a, dt, api, p, 1.6);
    turnHull(e, dt, 8);
    const want = p && sees(game, e, p);
    if (p && !e.windup) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
    if (want && !e.windup && a.cd <= 0) e.aim = aimAt(game, e, p, 5.5, api);
    if (windup(game, e, a, dt, want)) { api.fire(e, e.aim, { speed: 5.5, bounces: 1 }); a.cd = 1.8 * game.cooldownScale; }
  },
  kreuzer(game, e, a, dt, api, p) {
    e.dir += 1.1 * dt; e.aim = e.dir;
    patrol(game, e, a, dt, api, p, 0.9);
    if (windup(game, e, a, dt, !!p)) {
      for (let k = 0; k < 4; k++) api.fire(e, e.dir + k * TAU / 4, { speed: 5, bounces: 1 });
      a.cd = 2.4 * game.cooldownScale;
    }
  },
  ramme(game, e, a, dt, api, p) {
    if (e.stunned > 0) { e.stunned = Math.max(0, e.stunned - dt); return; }
    if (e.charging) {
      a.alert += dt;
      if (e.bumped || a.alert > 5) { e.charging = false; e.stunned = 1.2; return; }
      e.vx = Math.cos(e.dir) * 6; e.vy = Math.sin(e.dir) * 6;
      return;
    }
    if (a.alert > 0) {
      if (p && a.alert < 0.45) e.dir = Math.atan2(p.y - e.y, p.x - e.x);
      a.alert += dt; e.windup = Math.min(1, a.alert / 0.6);
      if (a.alert >= 0.6) { e.charging = true; e.windup = 0; a.alert = 0; e.bumped = false; }
      return;
    }
    if (p && a.cd <= 0 && game.phaseT >= GRACE && clearRun(e, p, api)) {
      a.alert = dt; a.cd = 1.8 * game.cooldownScale;
      e.dir = e.aim = Math.atan2(p.y - e.y, p.x - e.x);
      game.events.push({ type: 'alert', id: e.id, x: e.x, y: e.y });
      return;
    }
    patrol(game, e, a, dt, api, p, 1.4);
    turnHull(e, dt, 6); e.aim = e.dir;
  },
  querschlaeger(game, e, a, dt, api, p) {
    if (!e.windup) patrol(game, e, a, dt, api, p, 1.2);
    turnHull(e, dt, 5);
    // Banden-Schuss schrittweise suchen: 6 Winkel pro Schritt
    if (a.bank === null && a.cd <= 0.6) {
      for (let i = 0; i < 6 && a.bank === null; i++) {
        a.bankA = (a.bankA + 0.0898) % TAU;
        const s = traceShot(game, e, a.bankA, 6.5, 2, null);
        if (s.kind === 'player') a.bank = a.bankA;
      }
    }
    if (a.bank !== null && !e.windup) {
      if (traceShot(game, e, a.bank, 6.5, 2, null).kind !== 'player') a.bank = null;
      else e.aim = a.bank;
    }
    if (windup(game, e, a, dt, a.bank !== null, 0.4)) {
      const err = 0.04 * (1 - Math.min(1, game.missionIndex / 19));
      api.fire(e, e.aim + (api.rng() - 0.5) * err, { speed: 6.5, bounces: 2 });
      a.cd = 2.6 * game.cooldownScale; a.bank = null;
    }
  },
  schild(game, e, a, dt, api, p) {
    if (!p) return;
    const want = Math.atan2(p.y - e.y, p.x - e.x), d = angleDiff(want, e.dir);
    if (!e.windup) e.dir += Math.max(-1.3 * dt, Math.min(1.3 * dt, d));
    e.shieldAngle = e.aim = e.dir;
    const see = sees(game, e, p);
    if (!e.windup && !(see && Math.hypot(p.x - e.x, p.y - e.y) < 3.5)) {
      const w = pathDir(game, e.x, e.y, p.x, p.y);
      drive(game, e, a, dt, api, w.x, w.y, 1);
    }
    if (windup(game, e, a, dt, see && Math.abs(d) < 0.25)) { api.fire(e, e.aim, { speed: 5.5, bounces: 1 }); a.cd = 2.8 * game.cooldownScale; }
  },
  salve(game, e, a, dt, api, p) {
    if (a.salvo > 0) {
      a.salvoT -= dt;
      if (a.salvoT <= 0) {
        api.fire(e, e.aim + (5 - a.salvo - 2) * 0.16, { speed: 5.5, bounces: 1 });
        a.salvo--; a.salvoT += 0.12;
      }
      return;
    }
    if (!e.windup) patrol(game, e, a, dt, api, p, 1.3);
    turnHull(e, dt, 6);
    const want = p && sees(game, e, p);
    if (p && !e.windup) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
    if (windup(game, e, a, dt, want, 0.4)) { e.aim = aimAt(game, e, p || e, 5.5, api); a.salvo = 5; a.salvoT = 0; a.cd = 3.5 * game.cooldownScale + 0.48; }
  },
  nebler(game, e, a, dt, api, p) {
    a.mine -= dt; a.smoke -= dt;
    const d = p ? Math.hypot(p.x - e.x, p.y - e.y) : Infinity;
    if (d < 4) { // wegfahren, auf die freieste Seite
      const away = Math.atan2(e.y - p.y, e.x - p.x);
      let dx = 0, dy = 0;
      for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) {
        const x = Math.cos(away + off), y = Math.sin(away + off);
        if (!api.blockedForVehicle(e.x + x, e.y + y, e.r)) { dx = x; dy = y; break; }
      }
      drive(game, e, a, dt, api, dx, dy, 2);
    } else patrol(game, e, a, dt, api, p, 2);
    turnHull(e, dt, 9); e.aim = e.dir;
    if (game.phaseT < GRACE) return;
    if (a.smoke <= 0 && d < 9) { api.dropSmoke(e); a.smoke = 9 * game.cooldownScale; }
    if (a.mine <= 0) { api.dropMine(e); a.mine = 5 * game.cooldownScale; }
  },
  koloss(game, e, a, dt, api, p) {
    for (let i = 0; i < 3; i++) e.panels[i] = (e.panels[i] + 0.9 * dt) % TAU;
    if (!p) return;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (!e.windup) {
      e.aim = e.dir = Math.atan2(p.y - e.y, p.x - e.x);
      if (d > 6 && a.salvo === 0) { e.vx = (p.x - e.x) / d * 0.5; e.vy = (p.y - e.y) / d * 0.5; }
    }
    if (a.salvo > 0) {
      a.salvoT -= dt;
      if (a.salvoT <= 0) { api.fire(e, aimAt(game, e, p, 6, api), { speed: 6, bounces: 1 }); a.salvo--; a.salvoT += 0.22; }
      return;
    }
    if (windup(game, e, a, dt, true, 0.6)) {
      if (a.attack++ % 2 === 0) { // Ring mit Lücke von 60°
        const gap = e.aim + (api.rng() - 0.5) * 2.4;
        for (let k = 0; k < 12; k++) api.fire(e, gap + TAU / 12 + k * (TAU * 5 / 6) / 11, { speed: 4.2, bounces: 0 });
      } else { a.salvo = 3; a.salvoT = 0; }
      a.cd = 2.8 * game.cooldownScale;
    }
  },
};

function clearRun(e, p, api) {
  const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
  if (d > 14) return false;
  for (let s = 0.3; s < d - 0.4; s += 0.3) if (api.blockedForVehicle(e.x + dx / d * s, e.y + dy / d * s, 0.36)) return false;
  return true;
}

export function enemyThink(game, enemy, dt, api) {
  const brain = BRAINS[enemy.type];
  if (!brain) return;
  const a = enemy.ai && enemy.ai.ready ? enemy.ai : init(enemy, api);
  if (a.cd > 0) a.cd -= dt;
  brain(game, enemy, a, dt, api, nearestPlayer(game, enemy));
}

// --- Bots ---

const bots = new WeakMap();
function botState(game, id) {
  let list = bots.get(game);
  if (!list) bots.set(game, list = []);
  return list[id] || (list[id] = {
    input: { mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false },
    mission: -1, think: id * 0.03, aim: 0, fire: false, bankA: id * 1.7, strafe: id % 2 ? 1 : -1, strafeT: 1 + id * 0.3,
    lx: 0, ly: 0, stuckT: 0, escapeT: 0, ex: 0, ey: 0, mineCd: 2,
  });
}
const danger = { x: 0, y: 0, t: 0 };
function dodge(game, p) {
  let best = 9;
  for (const b of game.shells) {
    if (b.owner.kind === 'p') {
      if (b.owner.id === p.id ? !b.hot && b.bounces <= 0 : !game.settings.friendlyFire) continue;
    }
    if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 > 49) continue;
    probe.x = b.x; probe.y = b.y; probe.vx = b.vx; probe.vy = b.vy;
    let left = b.bounces, hot = b.hot || b.owner.kind !== 'p' || b.owner.id !== p.id;
    for (let i = 1; i <= 27; i++) {
      if (moveShell(game.tiles, probe, 1 / 30)) { if (left-- <= 0) break; hot = true; }
      const t = i / 30;
      if (t >= best) break;
      const dx = p.x - probe.x, dy = p.y - probe.y;
      if (hot && dx * dx + dy * dy < 0.6 * 0.6) {
        const v = Math.hypot(probe.vx, probe.vy), nx = -probe.vy / v, ny = probe.vx / v;
        const s = (dx * nx + dy * ny) >= 0 ? 1 : -1;
        best = t; danger.x = nx * s; danger.y = ny * s; danger.t = t;
        break;
      }
    }
  }
  for (const e of game.enemies) {
    if (!e.alive || e.type !== 'ramme' || !(e.charging || e.windup > 0)) continue;
    const cos = Math.cos(e.dir), sin = Math.sin(e.dir), dx = p.x - e.x, dy = p.y - e.y;
    const along = dx * cos + dy * sin, side = -dx * sin + dy * cos;
    if (along > 0 && along / 6 < best && Math.abs(side) < 1.2) {
      const s = side >= 0 ? 1 : -1;
      best = along / 6; danger.x = -sin * s; danger.y = cos * s;
    }
  }
  return best < 9;
}
function inMine(game, x, y, px, py) {
  for (const o of game.mines) {
    const d = Math.hypot(x - o.x, y - o.y);
    if (d < MINE_R + 0.25 && d < Math.hypot(px - o.x, py - o.y)) return true;
  }
  return false;
}
// Wunschrichtung so drehen, dass weder Wand noch Mine im Weg ist
function steer(game, p, out, dx, dy) {
  const l = Math.hypot(dx, dy);
  if (l < 0.01) return;
  const g = Math.atan2(dy, dx);
  for (let i = 0; i < 8; i++) {
    const off = (i + 1 >> 1) * (i % 2 ? 0.75 : -0.75), x = Math.cos(g + off), y = Math.sin(g + off);
    const px = p.x + x * 0.45, py = p.y + y * 0.45;
    if (i < 7 && blockedForVehicle(game.tiles, px, py, PLAYER_R - 0.06)) continue;
    if (inMine(game, px, py, p.x, p.y)) continue;
    out.mx = x; out.my = y;
    return;
  }
}

function botShoot(game, p, s, target) {
  s.fire = false;
  if (target) {
    const t = Math.hypot(target.x - p.x, target.y - p.y) / 7;
    s.aim = Math.atan2(target.y + (target.vy || 0) * t - p.y, target.x + (target.vx || 0) * t - p.x);
  }
  // nächstgelegene direkte Ziele zuerst
  let bd = Infinity;
  for (const e of game.enemies) {
    if (!e.alive || (e.type === 'bunker' && e.up <= 0.5) || !visibleEnemy(game, p.x, p.y, e)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d >= bd) continue;
    const t = d / 7, a = Math.atan2(e.y + e.vy * t - p.y, e.x + e.vx * t - p.x);
    if (traceShot(game, p, a, 7, 1, p.id).kind === 'enemy') { bd = d; s.aim = a; s.fire = true; }
  }
  if (s.fire) return;
  for (let i = 0; i < 10; i++) { // Abpraller über die Bande
    s.bankA = (s.bankA + 0.1337) % TAU;
    if (traceShot(game, p, s.bankA, 7, 1, p.id).kind === 'enemy') { s.aim = s.bankA; s.fire = true; return; }
  }
}

export function botInput(game, playerId, dt) {
  const s = botState(game, playerId), out = s.input, p = game.players[playerId];
  out.mx = 0; out.my = 0; out.fire = false; out.mine = false; out.aim = null;
  if (!p || !p.alive) return out;
  if (s.mission !== game.missionIndex) { s.mission = game.missionIndex; s.fire = false; s.escapeT = 0; s.aim = p.aim; s.lx = p.x; s.ly = p.y; s.stuckT = 0; }

  let target = null, bd = Infinity;
  for (const e of game.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) + (e.type === 'bunker' && e.up <= 0.5 ? 8 : 0);
    if (d < bd) { bd = d; target = e; }
  }
  s.think -= dt; s.mineCd -= dt; s.strafeT -= dt;
  if (s.strafeT <= 0) { s.strafe = -s.strafe; s.strafeT = 1.2 + ((playerId * 37 + (game.time * 10 | 0)) % 17) / 10; }
  if (s.think <= 0) { s.think = 0.12; botShoot(game, p, s, target); }
  out.aim = s.aim;
  // kurz vor dem Schuss noch einmal prüfen, damit niemand sich selbst trifft
  if (s.fire && game.phase === 'play' && p.cooldown <= 0) {
    const k = traceShot(game, p, s.aim, 7, 1, p.id).kind;
    out.fire = k !== 'self' && k !== 'player';
  }
  if (game.phase !== 'play') return out;

  if (dodge(game, p)) { steer(game, p, out, danger.x, danger.y); return out; }
  let px = 0, py = 0;
  for (const o of game.mines) {
    const d = Math.hypot(p.x - o.x, p.y - o.y);
    if (d < MINE_R + 0.3) { px += (p.x - o.x) / (d * d + 0.05) + 0.01; py += (p.y - o.y) / (d * d + 0.05); }
  }
  if (px || py) { steer(game, p, out, px, py); return out; }
  if (!target) return out;

  const d = Math.hypot(target.x - p.x, target.y - p.y);
  let dx, dy;
  const see = lineOfSight(game, p.x, p.y, target.x, target.y);
  // hinter die Anzeigetafel fahren
  const front = target.type === 'schild' && Math.abs(angleDiff(Math.atan2(p.y - target.y, p.x - target.x), target.dir)) < 1.2;
  if (see && d < 7 && !front) {
    const nx = (target.x - p.x) / (d || 1), ny = (target.y - p.y) / (d || 1);
    const radial = d < 3.2 + target.r ? -1 : d > 5.5 ? 0.6 : 0;
    dx = -ny * s.strafe + nx * radial; dy = nx * s.strafe + ny * radial;
    if (blockedForVehicle(game.tiles, p.x + dx * 0.6, p.y + dy * 0.6, PLAYER_R)) s.strafe = -s.strafe;
  } else {
    const w = pathDir(game, p.x, p.y, target.x, target.y);
    dx = w.x; dy = w.y;
    if (!w.ok) { // abgeschnitten: Kisten mit einer Mine aufsprengen oder neue Schussposition suchen
      let best = Infinity;
      for (let i = 0; i < W * H; i++) {
        if (game.tiles[i] !== 2) continue;
        const cx = i % W + 0.5, cy = (i / W | 0) + 0.5, v = Math.hypot(cx - p.x, cy - p.y) + Math.hypot(cx - target.x, cy - target.y);
        if (v < best) { best = v; dx = cx - p.x; dy = cy - p.y; }
      }
      if (best === Infinity) { dx = target.x - p.x - (target.y - p.y) * s.strafe * 0.5; dy = target.y - p.y + (target.x - p.x) * s.strafe * 0.5; }
    }
  }
  // Rauchtopf: nah am Gegner, an Kisten ohne Weg, oder gegen Schilde
  if (s.mineCd <= 0 && p.minesLeft > 0 && mineUseful(game, p, target, d)) { out.mine = true; s.mineCd = 5; }

  s.stuckT += dt;
  if (s.stuckT > 1) {
    if (Math.hypot(p.x - s.lx, p.y - s.ly) < 0.5) {
      const g = (game.time * 2.3 + playerId * 1.9) % TAU;
      s.ex = Math.cos(g); s.ey = Math.sin(g); s.escapeT = 0.7; s.strafe = -s.strafe;
    }
    s.stuckT = 0; s.lx = p.x; s.ly = p.y;
  }
  if (s.escapeT > 0) { s.escapeT -= dt; dx = s.ex; dy = s.ey; }
  // Abstand zu Mitspielern
  for (const q of game.players) {
    if (!q || q === p || !q.alive) continue;
    const m = Math.hypot(p.x - q.x, p.y - q.y);
    if (m < 1.4 && m > 0.01) { dx += (p.x - q.x) / m * 0.6; dy += (p.y - q.y) / m * 0.6; }
  }
  steer(game, p, out, dx, dy);
  return out;
}

function mineUseful(game, p, target, d) {
  if (game.settings.friendlyFire)
    for (const q of game.players) if (q && q !== p && q.alive && Math.hypot(p.x - q.x, p.y - q.y) < 3) return false;
  if (target.type !== 'ramme' && d < 2.6 + target.r) return true;
  const w = flowField(game, target.x | 0, target.y | 0);
  if (w[(p.y | 0) * W + (p.x | 0)] >= 0) return false;
  for (let i = 0; i < W * H; i++)
    if (game.tiles[i] === 2 && Math.hypot(i % W + 0.5 - p.x, (i / W | 0) + 0.5 - p.y) < 1.4) return true;
  return false;
}
