// Mehrspieler über mehrere Geräte: Protokoll, Prüfung und Interpolation.
// Nur reine Funktionen, kein DOM, kein PeerJS (siehe tests/net.test.mjs). Die Verbindung steckt in remote.js.
// Der Gastgeber rechnet, Mitspieler zeichnen nur. Alles, was ankommt, gilt als ungeprüft.
import { normalizeCode } from './remote.js';
import { DEVICES } from './input.js';
import { W, H } from './sim.js';
import { MISSIONS, heightsOf } from './levels.js';
import { ENEMY_TYPES, ROCKET_KINDS } from './types.js';

export const SNAP_MS = 33;          // etwa 30 Stände pro Sekunde, jedes zweite Bild
export const SNAP_PAUSED_MS = 200;
export const INPUT_MS = 33;
export const INTERP_MS = 90;        // so weit läuft die Anzeige anfangs hinter dem Gastgeber, danach nach Güte der Leitung
export const INTERP_MIN = 55, INTERP_MAX = 240;
export const EXTRAPOLATE_MS = 100;  // höchstens so weit wird vorausgerechnet
export const PHASES = ['briefing', 'play', 'cleared', 'failed', 'over', 'finale'];
export const SCREENS = ['lobby', 'game', 'end'];
const MAX = { enemies: 64, shells: 96, mines: 48, events: 200 };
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
const ID = 1e9;
const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

/** "#raum-ABCDE" → Code oder null. */
export function parseJoinHash(hash) {
  const m = /^#raum-([A-Za-z0-9]{1,12})$/.exec(String(hash || ''));
  return m ? normalizeCode(m[1]) : null;
}

/* ---------- Spielstand ---------- */
const packPlayer = (p) => p && [
  posX(p.x), posY(p.y), ang(p.dir), ang(p.aim), vel(p.vx), vel(p.vy), p.alive ? 1 : 0,
  int(p.minesLeft, 0, 9), int(p.kills, 0, 9999), int(p.deaths, 0, 9999),
  ...(p.rounds > 0 ? [ROCKET_KINDS.indexOf(p.load), int(p.rounds, 0, 9)] : []),
];
function packEnemy(e) {
  const type = Math.max(0, ENEMY_TYPES.indexOf(e.type));
  return e.alive ? [e.id, type, posX(e.x), posY(e.y), ang(e.dir), ang(e.aim)] : [e.id, type];
}
const packTally = (t) => ENEMY_TYPES.map((k) => int(t?.[k], 0, 9999));

/** Laufendes Spiel → kompakte Nachricht. at = Uhr des Gastgebers in ms. */
// acks: je Platz [Nummer der letzten Eingabe, wie lange sie schon gilt in ms] oder null
export function encodeSnapshot(game, { seq = 0, gen = 0, at = 0, paused = false, acks = null } = {}) {
  return {
    t: 's', n: seq, g: gen, at: Math.round(at), m: game.missionIndex, ph: Math.max(0, PHASES.indexOf(game.phase)),
    pt: r2(game.phaseT), tm: r2(game.time), pa: paused ? 1 : 0, l: packLives(game.lives), k: packTally(game.tally),
    p: game.players.map((p) => p && packPlayer(p)),
    e: game.enemies.map(packEnemy),
    b: game.shells.slice(0, MAX.shells).map((b) => [b.id, posX(b.x), posY(b.y), vel(b.vx), vel(b.vy), b.owner.kind === 'p' ? 0 : 1, b.owner.id, b.rocket ? 1 : 0, int(b.bounces, 0, 9), b.hops ? 1 : 0]),
    mn: game.mines.slice(0, MAX.mines).map((o) => [o.id, posX(o.x), posY(o.y), o.owner.kind === 'p' ? 0 : 1, o.owner.id, r2(num(o.fuse, 0, 10))]),
    ...(game.box ? { x: [game.box.id, posX(game.box.x), posY(game.box.y), ROCKET_KINDS.indexOf(game.box.kind), r2(num(game.box.age, 0, 99))] } : {}),
    ...(acks?.some(Boolean) ? { a: acks.map((a) => a && [int(a[0], 0, ID), int(a[1], 0, 9999)]) } : {}),
  };
}

const ownerOf = (kind, id) => ({ kind: kind === 0 ? 'p' : 'e', id: int(id, 0, ID) });

function unpackPlayer(a, i) {
  if (!Array.isArray(a)) return null;
  return {
    id: i, bot: false, x: num(a[0], 0, W), y: num(a[1], 0, H), dir: num(a[2], -4, 4), aim: num(a[3], -4, 4),
    vx: num(a[4], -20, 20), vy: num(a[5], -20, 20), alive: a[6] === 1,
    minesLeft: int(a[7], 0, 9), kills: int(a[8], 0, 9999), deaths: int(a[9], 0, 9999),
    load: ROCKET_KINDS[a[10]] || null, rounds: ROCKET_KINDS[a[10]] ? int(a[11], 0, 9) : 0,
  };
}
function unpackBox(a) {
  if (!Array.isArray(a) || !isNum(a[0]) || !ROCKET_KINDS[a[3]]) return null;
  return { id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), kind: ROCKET_KINDS[a[3]], age: num(a[4], 0, 99) };
}
function unpackEnemy(a) {
  if (!Array.isArray(a)) return null;
  const type = ENEMY_TYPES[a[1]];
  if (!type || !isNum(a[0])) return null;
  return {
    id: int(a[0], 0, ID), type, alive: a.length > 2, x: num(a[2], 0, W), y: num(a[3], 0, H), dir: num(a[4], -4, 4), aim: num(a[5], -4, 4),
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
    pt: num(msg.pt, 0, 1e6), tm: num(msg.tm, 0, 1e9), paused: msg.pa === 1, lives: unpackLives(msg.l),
    tally: Object.fromEntries(ENEMY_TYPES.map((k, i) => [k, int(arr(msg.k, 9)[i], 0, 9999)]).filter(([, n]) => n)),
    players: msg.p.map(unpackPlayer),
    enemies: arr(msg.e, MAX.enemies).map(unpackEnemy).filter(Boolean),
    shells: list(msg.b, MAX.shells, (a) => ({
      id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), vx: num(a[3], -20, 20), vy: num(a[4], -20, 20),
      owner: ownerOf(a[5], a[6]), rocket: a[7] === 1, bounces: int(a[8], 0, 9), hops: a[9] === 1 ? 1 : 0,
    })),
    mines: list(msg.mn, MAX.mines, (a) => ({
      id: int(a[0], 0, ID), x: num(a[1], 0, W), y: num(a[2], 0, H), owner: ownerOf(a[3], a[4]), fuse: num(a[5], 0, 10),
    })),
    box: unpackBox(msg.x),
    acks: [0, 1, 2, 3].map((i) => { const a = arr(msg.a, 4)[i]; return Array.isArray(a) && isNum(a[0]) ? { n: int(a[0], 0, ID), age: num(a[1], 0, 9999) } : null; }),
  };
}

/* ---------- Einsatz (Kacheln, nur beim Laden und wenn sie sich ändern) ---------- */
export function encodeMission(game, meta = {}) {
  return {
    t: 'mission', tv: game.tilesVersion, tiles: Array.from(game.tiles).join(''),
    lives: packLives(game.settings.lives), ff: !!game.settings.friendlyFire, re: !!game.retry, ar: int(game.arsenal, 0, ROCKET_KINDS.length), s: encodeSnapshot(game, meta),
  };
}
export function decodeMission(msg) {
  if (!isObj(msg) || msg.t !== 'mission' || typeof msg.tiles !== 'string') return null;
  if (msg.tiles.length !== W * H || !/^[0-3]+$/.test(msg.tiles) || !isNum(msg.tv)) return null;
  const snap = decodeSnapshot(msg.s);
  if (!snap) return null;
  return { snap, tilesVersion: msg.tv, tiles: Uint8Array.from(msg.tiles, Number), lives: unpackLives(msg.lives), ff: msg.ff === true, retry: msg.re === true, arsenal: int(msg.ar, 0, ROCKET_KINDS.length) };
}

/** Leeres Spielobjekt in der Form, die renderer, HUD und Ton erwarten. */
export function createReplica(mission, missions) {
  const game = {
    gen: mission.snap.g, time: 0, missionIndex: mission.snap.m, retry: mission.retry, phase: 'briefing', phaseT: 0, lives: mission.lives, tally: {},
    settings: { lives: mission.lives, friendlyFire: mission.ff },
    tiles: Uint8Array.from(mission.tiles), high: heightsOf(missions?.[mission.snap.m]), tilesVersion: mission.tilesVersion,
    players: [null, null, null, null], enemies: [], shells: [], mines: [], box: null, arsenal: mission.arsenal || 0, missions,
  };
  applySnapshot(game, mission.snap);
  return game;
}
/** Kacheln an Ort und Stelle nachführen, damit der Renderer nur den gesprengten Kork abbaut. */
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
      for (const key of ['dir', 'aim']) if (key in a && key in b) o[key] = lerpAngle(a[key], b[key], k);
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
  const ext = b || a.paused || a.phase === 'over' || a.phase === 'finale' || a.phase === 'failed' ? 0 : clamp(t - a.at, 0, EXTRAPOLATE_MS) / 1000;
  game.phase = a.phase;
  game.phaseT = b && b.phase === a.phase ? lerp(a.pt, b.pt, k) : a.pt + ext;
  game.time = b ? lerp(a.tm, b.tm, k) : a.tm + ext;
  game.lives = a.lives; game.tally = a.tally;
  game.players = a.players.map((p, i) => p && blend(p, b?.players[i], k, p.alive ? ext : 0));
  game.enemies = blendList(a.enemies, b?.enemies, k, ext);
  game.shells = blendList(a.shells, b?.shells, k, ext);
  game.mines = a.mines.map((o) => ({ ...o }));
  game.box = a.box && { ...a.box, age: a.box.age + ext };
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

/**
 * Uhr des Gastgebers schätzen: kleinster Abstand (Empfang minus Absendung) der letzten Sekunden.
 * Der Rückstand der Anzeige passt sich an: ruhige Leitung kurz, wacklige länger. Beides gleitet, nichts springt.
 */
export function createClock() {
  let samples = [], base = null, delay = INTERP_MS, last = 0, want = INTERP_MS, min = 0;
  function measure() {
    min = Infinity;
    for (const s of samples) if (s[1] < min) min = s[1];
    if (samples.length < 20) return;
    const late = samples.map((s) => s[1] - min).sort((a, b) => a - b);
    want = clamp(SNAP_MS + 10 + late[Math.floor(late.length * 0.92)] * 1.15, INTERP_MIN, INTERP_MAX);
  }
  return {
    sample(at, now) {
      samples.push([now, now - at]);
      while (samples.length > 1 && (now - samples[0][0] > 3000 || samples.length > 100)) samples.shift();
      measure();
    },
    /** Zeitpunkt (Gastgeber-Uhr), der jetzt gezeigt werden soll, oder null. */
    play(now) {
      if (!samples.length) return null;
      const dt = clamp(now - last, 0, 100);
      last = now;
      base = base === null || Math.abs(min - base) > 150 ? min : base + clamp(min - base, -dt * 0.06, dt * 0.06);
      delay += clamp(want - delay, -dt * 0.03, dt * 0.12);
      return now - base - delay;
    },
    get delay() { return delay; },
    reset() { samples = []; base = null; delay = want = INTERP_MS; },
  };
}

/* ---------- Ereignisse ---------- */
const EVENTS = {
  missionstart: { index: 'index', retry: 'bool' }, play: {}, missionclear: { index: 'index' }, missionfail: { index: 'index', left: 'lives' },
  lifegain: { left: 'lives' }, over: {}, finale: {},
  fire: { x: 'x', y: 'y', angle: 'ang', owner: 'owner', rocket: 'bool' },
  bounce: { x: 'x', y: 'y', n: 'id' }, shellpop: { x: 'x', y: 'y' },
  minedrop: { x: 'x', y: 'y', owner: 'owner' }, explode: { x: 'x', y: 'y', r: 'radius' }, corkbreak: { c: 'col', r: 'row' },
  kill: { kind: 'kind', id: 'id', enemyType: 'etype', x: 'x', y: 'y', by: 'owner' }, vanish: { id: 'id', x: 'x', y: 'y' },
  boxdrop: { x: 'x', y: 'y', rocket: 'rkind' }, boxtake: { x: 'x', y: 'y', id: 'id', rocket: 'rkind' }, unlock: { rocket: 'rkind' },
};
const FIELD = {
  x: posX, y: posY, ang, radius: (v) => r2(num(v, 0, 10)), id: (v) => int(v, 0, ID), index: (v) => int(v, 0, LAST_MISSION),
  col: (v) => int(v, 0, W - 1), row: (v) => int(v, 0, H - 1), bool: (v) => v === true,
  kind: (v) => (v === 'p' ? 'p' : 'e'), etype: (v) => (ENEMY_TYPES.includes(v) ? v : null), rkind: (v) => (ROCKET_KINDS.includes(v) ? v : ROCKET_KINDS[0]),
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
  bonus: c.bonus === true, news: arr(c.news, 4).filter((k) => ROCKET_KINDS.includes(k)),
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
      return d ? { device: d, view: viewKind(s.view), ...(s.ready === true ? { ready: true } : {}) } : null;
    }),
    ff: o.ff === true, mission: int(o.mission, 0, LAST_MISSION), reached: int(o.reached, 0, LAST_MISSION),
    paused: o.paused === true, away: o.away === true, gen: int(o.gen, 0, ID),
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

/** Bitten eines Mitspielers: { t:'pause', on }, { t:'ready', on } oder { t:'bye' }. Eingaben prüft validatePadMessage. */
export function validateClientCommand(msg) {
  if (!isObj(msg)) return null;
  if (msg.t === 'bye') return { t: 'bye' };
  if ((msg.t === 'pause' || msg.t === 'ready') && typeof msg.on === 'boolean') return { t: msg.t, on: msg.on };
  return null;
}
