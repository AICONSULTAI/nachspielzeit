// Mehrspieler über mehrere Geräte: Protokoll, Prüfung und Interpolation.
// Nur reine Funktionen, kein DOM, kein PeerJS (siehe tests/net.test.mjs). Die Verbindung steckt in remote.js.
// Der Gastgeber rechnet, Mitspieler zeichnen nur. Alles, was ankommt, gilt als ungeprüft.
import { normalizeCode } from './remote.js';
import { DEVICES } from './input.js';
import { W, H, PLAYER_R } from './sim.js';
import { MISSIONS } from './levels.js';

export const SNAP_MS = 40;          // etwa 25 Stände pro Sekunde
export const SNAP_PAUSED_MS = 200;
export const INPUT_MS = 33;
export const INTERP_MS = 90;        // so weit läuft die Anzeige hinter dem Gastgeber
export const EXTRAPOLATE_MS = 100;  // höchstens so weit wird vorausgerechnet
export const ENEMY_TYPES = ['bunker', 'spaeher', 'kreuzer', 'ramme', 'querschlaeger', 'schild', 'salve', 'nebler', 'koloss'];
export const PHASES = ['briefing', 'play', 'cleared', 'over', 'finale'];
export const SCREENS = ['lobby', 'game', 'end'];
const MAX = { enemies: 64, shells: 96, mines: 32, smokes: 24, events: 200 };
const LAST_MISSION = MISSIONS.length - 1;

/* ---------- kleine Prüfer ---------- */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, a, b, d = 0) => (isNum(v) ? clamp(v, a, b) : d);
const int = (v, a, b, d = 0) => (isNum(v) ? clamp(Math.round(v), a, b) : d);
const r2 = (v) => Math.round(v * 100) / 100 || 0;
const posX = (v) => r2(num(v, -1, W + 1));
const posY = (v) => r2(num(v, -1, H + 1));
const ang = (v) => (isNum(v) ? r2(Math.atan2(Math.sin(v), Math.cos(v))) : 0);
const vel = (v) => r2(num(v, -20, 20));
// Leben: Infinity überlebt JSON als "inf"
export const packLives = (v) => (v === Infinity || v === 'inf' ? 'inf' : int(v, 0, 99));
export const unpackLives = (v) => (v === 'inf' ? Infinity : int(v, 0, 99));
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

/** "#raum-ABCDE" → Code oder null. */
export function parseJoinHash(hash) {
  const m = /^#raum-([A-Za-z0-9]{1,12})$/.exec(String(hash || ''));
  return m ? normalizeCode(m[1]) : null;
}

/* ---------- Spielstand ---------- */
const packPlayer = (p) => p && [
  posX(p.x), posY(p.y), ang(p.dir), ang(p.aim), vel(p.vx), vel(p.vy), (p.alive ? 1 : 0) | (p.out ? 2 : 0),
  packLives(p.lives), packLives(p.maxLives), r2(num(p.respawnT, 0, 10)), r2(num(p.protectT, 0, 10)),
  int(p.minesLeft, 0, 9), int(p.kills, 0, 9999), int(p.deaths, 0, 9999),
];
function packEnemy(e) {
  const type = Math.max(0, ENEMY_TYPES.indexOf(e.type));
  if (!e.alive) return [e.id, type];
  const a = [e.id, type, posX(e.x), posY(e.y), ang(e.dir), ang(e.aim), int(e.hp, 0, 999), int(e.maxHp, 1, 999),
    r2(num(e.windup, 0, 1)), r2(num(e.up, 0, 1, 1)), r2(num(e.stunned, 0, 10)), e.charging ? 1 : 0, ang(e.shieldAngle)];
  if (e.panels) a.push(...e.panels.slice(0, 3).map(ang));
  return a;
}

/** Laufendes Spiel → kompakte Nachricht. at = Uhr des Gastgebers in ms. */
export function encodeSnapshot(game, { seq = 0, gen = 0, at = 0, paused = false } = {}) {
  return {
    t: 's', n: seq, g: gen, at: Math.round(at), m: game.missionIndex, ph: Math.max(0, PHASES.indexOf(game.phase)),
    pt: r2(game.phaseT), tm: r2(game.time), pa: paused ? 1 : 0,
    p: game.players.map((p) => p && packPlayer(p)),
    e: game.enemies.map(packEnemy),
    b: game.shells.slice(0, MAX.shells).map((b) => [b.id, posX(b.x), posY(b.y), vel(b.vx), vel(b.vy), b.owner.kind === 'p' ? 0 : 1, b.owner.id, b.hot ? 1 : 0]),
    mn: game.mines.slice(0, MAX.mines).map((o) => [o.id, posX(o.x), posY(o.y), o.owner.kind === 'p' ? 0 : 1, o.owner.id, r2(num(o.fuse, 0, 10)), o.armed ? 1 : 0]),
    sm: game.smokes.slice(0, MAX.smokes).map((s) => [s.id, posX(s.x), posY(s.y), r2(num(s.r, 0, 10)), r2(num(s.t, 0, 60)), r2(num(s.life, 0, 60))]),
  };
}

const ID = 1e9;
const ownerOf = (kind, id) => ({ kind: kind === 0 ? 'p' : 'e', id: int(id, 0, ID) });

function unpackPlayer(a, i) {
  if (!Array.isArray(a)) return null;
  return {
    id: i, bot: false, x: num(a[0], 0, W), y: num(a[1], 0, H), dir: num(a[2], -4, 4), aim: num(a[3], -4, 4),
    vx: num(a[4], -20, 20), vy: num(a[5], -20, 20), alive: !!(a[6] & 1), out: !!(a[6] & 2),
    lives: unpackLives(a[7]), maxLives: unpackLives(a[8]), respawnT: num(a[9], 0, 10), protectT: num(a[10], 0, 10),
    minesLeft: int(a[11], 0, 9), kills: int(a[12], 0, 9999), deaths: int(a[13], 0, 9999),
  };
}
function unpackEnemy(a) {
  if (!Array.isArray(a)) return null;
  const type = ENEMY_TYPES[a[1]];
  if (!type || !isNum(a[0])) return null;
  const alive = a.length > 2;
  return {
    id: int(a[0], 0, ID), type, alive, x: num(a[2], 0, W), y: num(a[3], 0, H), dir: num(a[4], -4, 4), aim: num(a[5], -4, 4),
    hp: int(a[6], 0, 999), maxHp: int(a[7], 1, 999, 1), windup: num(a[8], 0, 1), up: num(a[9], 0, 1, 1),
    stunned: num(a[10], 0, 10), charging: !!a[11], shieldAngle: num(a[12], -4, 4), r: type === 'koloss' ? 1.3 : PLAYER_R,
    panels: type === 'koloss' ? [num(a[13], -4, 4), num(a[14], -4, 4), num(a[15], -4, 4)] : null,
    vx: 0, vy: 0,
  };
}
const list = (v, max, fn) => arr(v, max).map((a) => (Array.isArray(a) && isNum(a[0]) ? fn(a) : null)).filter(Boolean);

/** Nachricht → geprüfter Stand oder null. */
export function decodeSnapshot(msg) {
  if (!isObj(msg) || msg.t !== 's' || !isNum(msg.n) || !isNum(msg.g) || !isNum(msg.at) || !isNum(msg.m)) return null;
  if (!Array.isArray(msg.p) || msg.p.length !== 4 || !PHASES[msg.ph]) return null;
  return {
    n: msg.n, g: msg.g, at: msg.at, m: int(msg.m, 0, LAST_MISSION), phase: PHASES[msg.ph],
    pt: num(msg.pt, 0, 1e6), tm: num(msg.tm, 0, 1e9), paused: msg.pa === 1,
    players: msg.p.map(unpackPlayer),
    enemies: arr(msg.e, MAX.enemies).map(unpackEnemy).filter(Boolean),
    shells: list(msg.b, MAX.shells, (a) => ({
      id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), vx: num(a[3], -20, 20), vy: num(a[4], -20, 20),
      owner: ownerOf(a[5], a[6]), hot: !!a[7], type: a[5] === 0 ? 'player' : 'enemy', bounces: 0,
    })),
    mines: list(msg.mn, MAX.mines, (a) => ({
      id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), owner: ownerOf(a[3], a[4]), fuse: num(a[5], 0, 10), armed: !!a[6],
    })),
    smokes: list(msg.sm, MAX.smokes, (a) => ({
      id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), r: num(a[3], 0, 10), t: num(a[4], 0, 60), life: num(a[5], 0, 60),
    })),
  };
}

/* ---------- Einsatz (Kacheln, nur beim Laden und wenn sie sich ändern) ---------- */
export function encodeMission(game, meta = {}) {
  return {
    t: 'mission', tv: game.tilesVersion, tiles: Array.from(game.tiles).join(''),
    lives: packLives(game.settings.lives), ff: !!game.settings.friendlyFire, s: encodeSnapshot(game, meta),
  };
}
export function decodeMission(msg) {
  if (!isObj(msg) || msg.t !== 'mission' || typeof msg.tiles !== 'string') return null;
  if (msg.tiles.length !== W * H || !/^[0-3]+$/.test(msg.tiles) || !isNum(msg.tv)) return null;
  const snap = decodeSnapshot(msg.s);
  if (!snap) return null;
  return { snap, tilesVersion: msg.tv, tiles: Uint8Array.from(msg.tiles, Number), lives: unpackLives(msg.lives), ff: msg.ff === true };
}

/** Leeres Spielobjekt in der Form, die renderer, HUD und Ton erwarten. */
export function createReplica(mission, missions) {
  const game = {
    gen: mission.snap.g, time: 0, missionIndex: mission.snap.m, phase: 'briefing', phaseT: 0,
    settings: { lives: mission.lives, friendlyFire: mission.ff },
    tiles: Uint8Array.from(mission.tiles), tilesVersion: mission.tilesVersion,
    players: [null, null, null, null], enemies: [], shells: [], mines: [], smokes: [], missions,
  };
  applySnapshot(game, mission.snap);
  return game;
}
/** Kacheln an Ort und Stelle nachführen, damit der Renderer nur die kaputten Kisten abbaut. */
export function applyTiles(game, mission) {
  game.tiles.set(mission.tiles);
  game.tilesVersion = mission.tilesVersion;
}

/* ---------- Interpolation ---------- */
const lerp = (a, b, k) => a + (b - a) * k;
export function lerpAngle(a, b, k) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}
const jumped = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1.5; // Wiedereinstieg: nicht gleiten

function blend(a, b, k, ext) {
  const o = { ...a };
  if (b) {
    if (!jumped(a, b)) {
      o.x = lerp(a.x, b.x, k); o.y = lerp(a.y, b.y, k);
      for (const key of ['dir', 'aim', 'shieldAngle']) if (key in a && key in b) o[key] = lerpAngle(a[key], b[key], k);
      if (a.panels && b.panels) o.panels = a.panels.map((p, i) => lerpAngle(p, b.panels[i], k));
      for (const key of ['windup', 'up']) if (key in a && key in b) o[key] = lerp(a[key], b[key], k);
    }
  } else if (ext > 0) {
    o.x = clamp(a.x + (a.vx || 0) * ext, 0, W); o.y = clamp(a.y + (a.vy || 0) * ext, 0, H);
  }
  return o;
}
function blendList(a, b, k, ext) {
  const next = b && new Map(b.map((o) => [o.id, o]));
  return a.map((o) => {
    const n = next?.get(o.id);
    // Fehlt im nächsten Stand: bis dahin stehen lassen
    return blend(o, n && n.alive !== false ? n : null, k, n ? 0 : ext);
  });
}

/** Stand a (und optional den nächsten b) zum Zeitpunkt t ins Spielobjekt schreiben. */
export function applySnapshot(game, a, b = null, t = a.at) {
  const k = b ? clamp((t - a.at) / Math.max(1, b.at - a.at), 0, 1) : 0;
  const ext = b || a.paused || a.phase === 'over' || a.phase === 'finale' ? 0 : clamp(t - a.at, 0, EXTRAPOLATE_MS) / 1000;
  game.phase = a.phase;
  game.phaseT = b && b.phase === a.phase ? lerp(a.pt, b.pt, k) : a.pt + ext;
  game.time = b ? lerp(a.tm, b.tm, k) : a.tm + ext;
  game.players = a.players.map((p, i) => p && blend(p, b?.players[i], k, p.alive ? ext : 0));
  game.enemies = blendList(a.enemies, b?.enemies, k, ext);
  game.shells = blendList(a.shells, b?.shells, k, ext);
  game.mines = a.mines.map((o) => ({ ...o }));
  game.smokes = a.smokes.map((o) => ({ ...o }));
  return game;
}

/** Puffer der letzten Stände. Veraltete und doppelte (nach Folgenummer) fallen weg. */
export function createSnapshotBuffer(size = 40) {
  let items = [];
  let last = -1;
  return {
    push(snap) {
      if (!snap || snap.n <= last) return false;
      last = snap.n;
      items.push(snap);
      if (items.length > size) items.shift();
      return true;
    },
    /** Schreibt den Stand zur Zeit t ins Spiel. Nur Stände desselben Spiels und Einsatzes zählen. */
    sample(t, game) {
      let a = null, b = null;
      for (const s of items) {
        if (s.g !== game.gen || s.m !== game.missionIndex) continue;
        if (s.at <= t) a = s; else { b = s; break; }
      }
      if (!a && !b) return false;
      if (!a) { applySnapshot(game, b); return true; }
      applySnapshot(game, a, b, t);
      return true;
    },
    get latest() { return items[items.length - 1] || null; },
    reset() { items = []; last = -1; },
  };
}

/** Uhr des Gastgebers schätzen: kleinster Abstand (Empfang minus Absendung) der letzten Sekunden. */
export function createClock(delay = INTERP_MS) {
  let samples = [];
  return {
    sample(at, now) {
      samples.push([now, now - at]);
      while (samples.length > 1 && (now - samples[0][0] > 3000 || samples.length > 90)) samples.shift();
    },
    /** Zeitpunkt (Gastgeber-Uhr), der jetzt gezeigt werden soll, oder null. */
    play(now) {
      if (!samples.length) return null;
      let min = Infinity;
      for (const s of samples) if (s[1] < min) min = s[1];
      return now - min - delay;
    },
    reset() { samples = []; },
  };
}

/* ---------- Ereignisse ---------- */
const EVENTS = {
  missionstart: { index: 'index' }, play: {}, missionclear: { index: 'index' }, over: {}, finale: {},
  fire: { x: 'x', y: 'y', angle: 'ang', owner: 'owner' },
  bounce: { x: 'x', y: 'y', n: 'id' }, shellpop: { x: 'x', y: 'y' }, shield: { x: 'x', y: 'y' },
  minedrop: { x: 'x', y: 'y', owner: 'owner' }, explode: { x: 'x', y: 'y', r: 'radius' },
  cratebreak: { c: 'col', r: 'row' },
  kill: { kind: 'kind', id: 'id', enemyType: 'etype', x: 'x', y: 'y', by: 'owner' },
  lifelost: { player: 'seat', left: 'lives' }, lifegain: { player: 'seat', left: 'lives' },
  playerout: { player: 'seat' }, respawn: { player: 'seat', x: 'x', y: 'y' },
  alert: { id: 'id', x: 'x', y: 'y' }, smoke: { x: 'x', y: 'y', r: 'radius' },
  bosshit: { id: 'id', hp: 'id', maxHp: 'id', x: 'x', y: 'y' }, bossphase: { id: 'id', phase: 'id' },
};
const FIELD = {
  x: posX, y: posY, ang, radius: (v) => r2(num(v, 0, 10)), id: (v) => int(v, 0, ID), index: (v) => int(v, 0, LAST_MISSION),
  col: (v) => int(v, 0, W - 1), row: (v) => int(v, 0, H - 1), seat: (v) => int(v, 0, 3),
  kind: (v) => (v === 'p' ? 'p' : 'e'), etype: (v) => (ENEMY_TYPES.includes(v) ? v : null),
  owner: (v) => ({ kind: v?.kind === 'p' ? 'p' : 'e', id: int(v?.id, 0, ID) }),
};
function cleanEvent(e, lives) {
  if (!isObj(e) || !Object.hasOwn(EVENTS, e.type)) return null;
  const out = { type: e.type };
  for (const [k, kind] of Object.entries(EVENTS[e.type])) out[k] = kind === 'lives' ? lives(e[k]) : FIELD[kind](e[k]);
  return out;
}
const cleanCleared = (c) => (!isObj(c) ? null : {
  kills: arr(c.kills, 4).filter(Array.isArray).map(([i, n]) => [int(i, 0, 3), int(n, 0, 9999)]),
  spare: c.spare === true,
});

export function encodeEvents(events, { gen = 0, at = 0, cleared = null } = {}) {
  return {
    t: 'ev', g: gen, at: Math.round(at), l: events.slice(0, MAX.events).map((e) => cleanEvent(e, packLives)).filter(Boolean),
    ...(cleared ? { c: cleanCleared(cleared) } : {}),
  };
}
export function decodeEvents(msg) {
  if (!isObj(msg) || msg.t !== 'ev' || !isNum(msg.g) || !isNum(msg.at) || !Array.isArray(msg.l)) return null;
  return {
    g: msg.g, at: msg.at, events: arr(msg.l, MAX.events).map((e) => cleanEvent(e, unpackLives)).filter(Boolean),
    cleared: cleanCleared(msg.c),
  };
}

/* ---------- Aufstellung ---------- */
const device = (d) => (typeof d === 'string' && Object.hasOwn(DEVICES, d) ? d : null);
const viewKind = (v) => (v === 'phone' || v === 'pc' ? v : null);
function cleanLobby(o) {
  return {
    screen: SCREENS.includes(o.screen) ? o.screen : 'lobby',
    seat: isNum(o.seat) ? int(o.seat, 0, 3) : null,
    seats: [0, 1, 2, 3].map((i) => {
      const s = o.seats?.[i];
      const d = device(s?.device);
      return d ? { device: d, view: viewKind(s.view) } : null;
    }),
    ff: o.ff === true, mission: int(o.mission, 0, LAST_MISSION), reached: int(o.reached, 0, LAST_MISSION),
    paused: o.paused === true, gen: int(o.gen, 0, ID),
  };
}
export function encodeLobby(o) {
  return { t: 'lobby', ...cleanLobby(o), lives: packLives(o.lives) };
}
export function decodeLobby(msg) {
  if (!isObj(msg) || msg.t !== 'lobby' || !Array.isArray(msg.seats)) return null;
  const lives = unpackLives(msg.lives);
  return { ...cleanLobby(msg), lives: lives || 3 };
}

/** Bitten eines Mitspielers: { t:'pause', on } oder { t:'bye' }. Eingaben prüft validatePadMessage. */
export function validateClientCommand(msg) {
  if (!isObj(msg)) return null;
  if (msg.t === 'bye') return { t: 'bye' };
  if (msg.t === 'pause' && typeof msg.on === 'boolean') return { t: 'pause', on: msg.on };
  return null;
}
