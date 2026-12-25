// Zustandsautomat lobby → game → end, feste Schrittweite, Eingaben und Ereignisse.
import { createGame, restartMission, step, drainEvents } from './sim.js';
import { botInput, aimEnd, assistAim } from './ai.js';
import { MISSIONS, FIRST_RUN, enemyTypes } from './levels.js';
import { ENEMY, ROCKETS, ROCKET_KINDS } from './types.js';
import { createRenderer } from './render.js';
import { ELEVATION } from './render/camera.js';
import { createBuzz, signFor } from './buzz.js';
import { createAudio } from './audio.js';
import { createInput, viewLabels } from './input.js';
import { createRemote, createLink, normalizeCode } from './remote.js';
import {
  parseJoinHash, encodeSnapshot, encodeMission, encodeEvents, encodeLobby, decodeSnapshot, decodeMission, decodeEvents,
  decodeLobby, validateClientCommand, createReplica, applyTiles, createSnapshotBuffer, createClock,
  SNAP_MS, SNAP_PAUSED_MS, INPUT_MS,
} from './net.js';
import { createPredictor } from './predict.js';
import { createUI, COLORS, missionName } from './ui.js';

const DT = 1 / 60;
const STORE = 'kettenreaktion3';
const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const touchLayer = document.getElementById('touch');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)');

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const saved = { ...load(), ...(window.claude?.hot?.data || {}) };
const prefs = {
  lives: saved.lives === 'inf' ? Infinity : Number.isInteger(saved.lives) && saved.lives >= 1 && saved.lives <= 10 ? saved.lives : 3,
  ff: saved.ff !== false,       // Treffer untereinander zählen, wie es sich gehört
  sfx: saved.sfx !== false,
  vibe: saved.vibe !== false,
  music: saved.music !== false,
  reached: Math.max(0, Math.min(MISSIONS.length - 1, saved.reached | 0)),
  open: !!saved.open,           // Einsatz 21 bis 100 freigespielt
  arms: Math.max(0, Math.min(ROCKET_KINDS.length, saved.arms | 0)),    // so viele Raketenarten sind freigeschaltet
  known: Math.max(0, Math.min(ROCKET_KINDS.length, saved.known | 0)),  // und so viele schon erklärt
};
// wer früher schon so weit war, hat sie auch
prefs.arms = Math.max(prefs.arms, ROCKET_KINDS.filter((k) => prefs.reached >= ROCKETS[k].after).length);
const serialized = () => ({ ...prefs, lives: prefs.lives === Infinity ? 'inf' : prefs.lives });
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(serialized())); } catch { /* sandbox */ } };
window.claude?.hot?.snapshot?.(serialized);

let state = 'boot';            // home | lobby | game | end (home: Startseite, nur am Handy)
let game = null;
let paused = false;
let seats = [null, null, null, null];   // null | { device, view? }
let choosing = null;
let missionPick = prefs.reached;
let renderer = null, audio = null, input = null, remote = null, ui = null;
let acc = 0, last = 0, endT = 0;
let killsBefore = [0, 0, 0, 0]; // Abschüsse zu Beginn des Einsatzes
let remoteInfo = null;         // { url, padUrl, code, error } solange der Dialog offen ist
let room = {};                 // Raum dieses Gastgebers: { opening } | { code, url } | { error }, dazu shared: Text am Teilen-Knopf
let away = false;              // dieses Handy ist Gastgeber und liegt gerade im Hintergrund
const readyPads = [false, false, false, false];
let lastSig = '';
let client = null;             // Mitspieler: Verbindung zum Gastgeber, sonst null
let joinModel = null;          // Dialog zum Beitreten, solange er offen ist
let gen = 0, seq = 0, pausedByClient = false;
const sent = [null, null, null, null];  // was jeder Mitspieler schon bekommen hat
const autoSeated = new Set();  // wer schon einmal von selbst Platz genommen hat

/* ---------- Audio erst nach einer Geste ---------- */
// Am Handy gilt erst das Loslassen als Geste. Deshalb bei jeder Berührung wieder, bis der Ton wirklich läuft,
// auch nach einem Anruf oder einem Wechsel der App.
let unlocked = false;
function unlock() {
  if (!audio || audio.running) return;
  audio.unlock();
  if (unlocked) return;
  unlocked = true;
  applySound();
  if (state !== 'game') audio.lobby();
}
function applySound() { audio?.setSfx(prefs.sfx); audio?.setMusic(prefs.music); }

/* ---------- merken, worauf zuletzt gedrückt wurde (damit UI-Klicks niemanden beitreten lassen) ---------- */
let uiPress = { at: -1e9, kind: '' };
const isControl = (t) => !!t?.closest?.('button, a, input, select, .dialog-screen');
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(type, unlock, { capture: true, passive: true });
addEventListener('keydown', (e) => {
  unlock();
  if ((e.key === 'Enter' || e.key === ' ') && isControl(document.activeElement)) uiPress = { at: performance.now(), kind: 'key' };
}, true);
// Mausklick lässt keinen Fokus zurück, sonst löst Enter später den Knopf statt das Gerät aus
addEventListener('click', (e) => { if (e.detail > 0) e.target.closest?.('button')?.blur(); });

/* ---------- Geräte ---------- */
const BOT_LABELS = { name: 'KI', move: '', aim: '', fire: '', mine: '' };
const labelsFor = (id) => {
  if (id === 'bot') return BOT_LABELS;
  if (client) { // Plätze kommen vom Gastgeber, der eigene heißt nach den eigenen Tasten
    const i = client.lobby?.seats.findIndex((s) => s?.device === id) ?? -1;
    if (i >= 0 && i === client.lobby.seat) return { ...input.labels('own'), name: viewLabels(client.kind, +id.slice(-1) || 0).name };
    const view = client.lobby?.seats[i]?.view;
    if (view) return viewLabels(view, +id.slice(-1) || 0);
    if (!view && i >= 0) return { ...input.labels(id), name: 'Gastgeber' };
  }
  return input.labels(id);
};
const phoneSlot = (device) => (/^phone[0-3]$/.test(device) ? +device[5] : -1);
const viewSlots = () => (remote?.pads || []).map((p, i) => (p?.view && p.connected ? i : -1)).filter((i) => i >= 0);
const taken = (id) => id !== 'bot' && seats.some((s) => s?.device === id);
const phonePads = () => (remote?.pads || []).map((p, i) => (p?.connected ? i : -1)).filter((i) => i >= 0);
// wie input.js: padN ist das N-te angeschlossene Gamepad
function gamepads() { try { return [...(navigator.getGamepads?.() || [])].filter(Boolean).slice(0, 4); } catch { return []; } }

function deviceOptions() {
  const ids = [];
  const hasTouch = navigator.maxTouchPoints > 0 || coarse.matches;
  if (hasTouch) ids.push('touch');
  if (!coarse.matches) ids.push('mouse', 'arrows', 'ijkl');
  gamepads().forEach((p, k) => ids.push(`pad${k}`));
  phonePads().forEach((i) => ids.push(`phone${i}`));
  return ids.filter((id) => !taken(id)).map((id) => ({ id, name: labelsFor(id).name }));
}

function take(i, device) {
  if (client || seats[i] || taken(device)) return;
  const slot = phoneSlot(device);
  seats[i] = remote?.pads[slot]?.view ? { device, view: true } : { device };
  choosing = null;
  lobbyChanged();
}
function onJoin(device) {
  unlock();
  // Enter auf einem fokussierten Knopf drückt den Knopf und lässt niemanden beitreten
  const fromUi = device === 'arrows' && uiPress.kind === 'key' && performance.now() - uiPress.at < 150;
  if (client || joinModel || state !== 'lobby' || remoteInfo || fromUi || taken(device)) return;
  const free = seats.findIndex((s) => !s);
  if (free >= 0) take(free, device);
}

/* ---------- Aufstellung ---------- */
function lobbyModel() {
  if (client) {
    const l = client.lobby;
    return {
      client: true, phone: coarse.matches, ready: client.ready, away: l.away, seat: l.seat, seats: l.seats.map((s) => s && { ...s }), choosing: null, lives: l.lives, ff: l.ff,
      sound: prefs.sfx || prefs.music, missionIndex: Math.min(l.mission, MISSIONS.length - 1),
      reached: l.reached, options: [], labels: labelsFor, touchOnly: coarse.matches,
    };
  }
  return {
    phone: coarse.matches, room, canShare: coarse.matches && !!navigator.share,
    seats: seats.map((s) => s && { ...s, ...(s.view && readyPads[phoneSlot(s.device)] ? { ready: true } : {}) }),
    choosing, lives: prefs.lives, ff: prefs.ff, sound: prefs.sfx || prefs.music,
    missionIndex: missionPick, reached: prefs.reached,
    options: choosing == null ? [] : deviceOptions(), labels: labelsFor, touchOnly: coarse.matches,
  };
}
function renderLobby() { ui.lobby(lobbyModel()); placeRow(); }
// Panzerreihe in den freien Streifen zwischen Titel und erster Karte stellen
function placeRow() {
  const at = (sel) => document.querySelector(sel)?.getBoundingClientRect();
  const home = state === 'home', title = at(home ? '#home .title' : '#lobby .title');
  const card = at(home ? '.home-card' : client ? '.seats' : '.invite');
  if (!title?.height || !card?.height) return;
  const free = card.top - title.bottom;
  renderer.setLobby({ row: free < 60 ? null : title.bottom + free * 0.56 });
}
function lobbyChanged() {
  const m = lobbyModel();
  renderer.setLobby({ seats: m.seats.map((s) => s && { bot: s.device === 'bot' }) });
  ui.lobby(m);
  placeRow();
  netSync();
}

// Mitspieler setzen sich beim Verbinden selbst; getrennte geben in der Aufstellung ihren Platz frei
function autoSeat() {
  if (client || state !== 'lobby') return false;
  let changed = false;
  seats.forEach((s, i) => {
    if (!s?.view) return;
    const p = remote?.pads[phoneSlot(s.device)];
    if (p?.connected) return;
    if (p) autoSeated.delete(p.id);
    seats[i] = null;
    changed = true;
  });
  for (const k of viewSlots()) {
    const id = remote.pads[k].id, device = `phone${k}`;
    if (autoSeated.has(id) || taken(device)) continue;
    let i = seats.findIndex((s) => !s);
    if (i < 0) i = seats.findLastIndex((s) => s.device === 'bot'); // eine KI macht Platz
    if (i < 0) continue;
    seats[i] = { device, view: true };
    autoSeated.add(id);
    changed = true;
  }
  return changed;
}

/* ---------- Bühne: am hochkant gehaltenen Handy dreht sich das Spiel, damit das Feld die ganze Länge hat ---------- */
let turned = false;
function turnStage() {
  const want = coarse.matches && (state === 'game' || state === 'end') && innerHeight > innerWidth && innerWidth < 600;
  stage.style.width = want ? `${innerHeight}px` : '';
  stage.style.height = want ? `${innerWidth}px` : '';
  if (want !== turned) { turned = want; stage.classList.toggle('turned', want); }
}
const toStage = (x, y) => (turned ? { x: y, y: innerWidth - x } : { x, y });
const safe = (side) => parseFloat(getComputedStyle(stage).getPropertyValue(`--s${side}`)) || 0;

// Am Handy: Vollbild (braucht einen Fingertipp) und, wo der Browser es kann, quer festhalten
function goWide() {
  if (!coarse.matches || document.fullscreenElement) { holdWide(); return; }
  try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(holdWide, () => {}); } catch { /* geht hier nicht */ }
}
function holdWide() {
  if (!document.fullscreenElement) return;
  try {
    if (state === 'game') screen.orientation?.lock?.('landscape')?.catch(() => {});
    else screen.orientation?.unlock?.();
  } catch { /* geht hier nicht */ }
}
// Bildschirm anlassen, solange gespielt wird oder ein Raum offen ist
let wake = null, waking = false;
async function keepAwake() {
  const need = state === 'game' || !!client || !!room.code;
  if (!need) { wake?.release?.().catch(() => {}); wake = null; return; }
  if (wake || waking || document.hidden || !navigator.wakeLock) return;
  waking = true;
  try {
    const w = await navigator.wakeLock.request('screen');
    w.addEventListener('release', () => { if (wake === w) wake = null; });
    wake = w;
  } catch { /* Akku schwach oder nicht erlaubt */ }
  waking = false;
}
// Fährt den Platz jemand, der dieses Gerät in der Hand hält?
const mine = (i) => (client ? i === client.lobby.seat : seats[i]?.device === 'touch');
const buzzer = createBuzz();
const canBuzz = () => coarse.matches && buzzer.able;
function buzz(events) {
  if (!prefs.vibe || !canBuzz()) return;
  const sign = signFor(events, mine, game?.players.find((p, i) => p && mine(i)));
  if (sign) buzzer.give(sign);
}

// Handy quer: neben dem Brett ist Platz, also Anzeigen und Knöpfe in die Ecken statt in eine Leiste
function placeBar() {
  const touching = !touchLayer.hidden, onTop = touching || coarse.matches;
  const bar = Math.max(50, 3 * parseFloat(getComputedStyle(document.documentElement).fontSize)) + 8;
  const w = stage.clientWidth, h = stage.clientHeight;
  const where = onTop && h <= 560 && w >= h * (touching ? 1.4 : 1.6) ? 'corners' : onTop ? 'top' : 'bottom';
  document.body.dataset.bar = where;
  if (where === 'corners') renderer.setInsets(5 + safe('t'), 5 + safe('b'), safe('l') + 66, touching ? Math.max(104, Math.min(130, w * 0.15), safe('r') + 84) : safe('r') + 74);
  else if (where === 'top') renderer.setInsets(bar + safe('t'), (touching ? 190 : 8) + safe('b'));
  else renderer.setInsets(8, bar);
  placeThumbs();
}
// Das Zielrad liegt neben dem Feld, damit der Daumen nichts verdeckt, und darüber (oder daneben) die Mine
function placeThumbs() {
  if (touchLayer.hidden) return;
  const { left, right } = renderer.fieldEdges(), w = stage.clientWidth, h = stage.clientHeight;
  const beside = document.body.dataset.bar === 'corners', strip = w - right;
  const d = beside ? Math.max(84, Math.min(156, strip - 8 - safe('r') * 0.3)) : 172, r = d / 2;
  const x = beside ? Math.max(r + 4, Math.min(strip - r - 4, r + 4 + safe('r') * 0.5)) : r + 16 + safe('r');
  const y = safe('b') + (beside ? Math.max(r + 6, Math.min(h * 0.26, h - 150 - r)) : r + 11);
  for (const [k, v] of [['--wd', d], ['--wx', x], ['--wy', y]]) touchLayer.style.setProperty(k, `${Math.round(v)}px`);
  const seat = client ? client.lobby.seat : seats.findIndex((s) => s?.device === 'touch');
  touchLayer.style.setProperty('--p', COLORS[seat] || COLORS[0]);
  if (beside) input.setField(left, right); else input.setField(-Infinity, Infinity);
}

function setState(s) {
  state = s;
  document.body.dataset.state = s;
  const touching = s === 'game' && (client ? coarse.matches : seats.some((x) => x?.device === 'touch'));
  touchLayer.hidden = !touching;
  input.setTouchEnabled(touching);
  turnStage();
  if (renderer) renderer.resize();
  if (s === 'game') placeBar();
  holdWide();
  keepAwake();
  input.setActive(s === 'game');
  input.setLobby(!client && !joinModel && s === 'lobby');
  ui.show('home', s === 'home');
  ui.show('lobby', s === 'lobby');
  ui.show('hud', s === 'game' || s === 'end');
}

function enterLobby() {
  const fromGame = state === 'game' || state === 'end';
  paused = false;
  game = null;
  ui.pause(null); ui.end(null); ui.cleared(null); ui.failed(null); ui.briefingFrame(-1);
  setState('lobby');
  autoSeat();
  document.getElementById('ui').scrollTo(0, 0);
  document.activeElement?.blur();
  renderer.setMode('lobby');
  lobbyChanged();
  if (fromGame && unlocked) audio.lobby();
}

// Startseite am Handy: Spiel eröffnen, mitspielen oder allein
function enterHome() {
  setState('home');
  if (unlocked) audio.lobby();
  renderer.setMode('lobby');
  renderer.setLobby({ seats: [0, 1, 2, 3].map(() => ({ bot: false })) });
  placeRow();
}
function homeOpen() {
  seats = [{ device: 'touch' }, null, null, null];
  enterLobby();
  openRoom();
}
function homeSolo() {
  seats = [{ device: 'touch' }, null, null, null];
  enterLobby();
}
function homeBack() {
  closeRoom();
  seats = [null, null, null, null];
  enterHome();
}

/* ---------- Spiel ---------- */
function start({ seats: s, lives = prefs.lives, friendlyFire = prefs.ff, startMission: index = missionPick, seed } = {}) {
  if (client) return;
  if (s) seats = [0, 1, 2, 3].map((i) => (s[i] ? { device: s[i].device || (s[i].bot ? 'bot' : 'arrows'), ...(s[i].view ? { view: true } : {}) } : null));
  gen++;
  ui.pause(null); ui.end(null); ui.cleared(null); ui.failed(null);
  setState('game');
  document.getElementById('ui').scrollTo(0, 0);
  document.activeElement?.blur();
  paused = false;
  acc = 0;
  game = createGame({
    seats: seats.map((x) => x && { bot: x.device === 'bot' }),
    lives, friendlyFire, startMission: index, seed: seed ?? ((Math.random() * 1e9) | 0),
    last: prefs.open || index >= FIRST_RUN ? MISSIONS.length - 1 : FIRST_RUN - 1, arsenal: prefs.arms,
  });
  renderer.setMode('game');
  dispatch();
}

let hints = 0;
// Die Tasten für die ersten zwei Ansagen: [Taste, was sie tut]
function controlHints() {
  if (!touchLayer.hidden) return [['Links ziehen', 'fahren'], ['Rad rechts drehen', 'zielen'], ['Loslassen', 'schießen'], ['Mine-Knopf', 'Mine legen']];
  const here = client ? ['own'] : seats.filter((s) => s && s.device !== 'bot' && !s.device.startsWith('phone')).map((s) => s.device);
  const L = here.map((id) => input.labels(id));
  if (L.length > 1) return L.map((l) => [l.mine, `Mine (${l.name})`]);
  return L.flatMap((l) => [[l.move, 'fahren'], ...(l.aim === 'Automatisch' ? [] : [[l.aim, 'zielen']]), [l.fire, 'schießen'], [l.mine, 'Mine legen']]);
}
// Ansage und Feld, auch bei einer Wiederholung nach „Alle getroffen"
function missionBegins() {
  const i = game.missionIndex;
  renderer.loadMission(game);
  placeThumbs(); // hohe Klötze ändern den Maßstab
  ui.cleared(null); ui.failed(null);
  // Neue Feinde haben Vorrang, sonst einmal sagen, was in der Kiste liegt
  const types = game.enemies.map((e) => e.type);
  const foe = game.retry ? null : types.find((t) => ENEMY[t].first === i + 1);
  const box = !foe && !game.retry && prefs.known < game.arsenal ? ROCKET_KINDS[prefs.known] : null;
  if (box) { prefs.known++; save(); }
  ui.briefing({ index: i, lives: game.lives, enemies: types, foe, box, keys: hints++ < 2 ? controlHints() : [] });
  if (client || game.retry) return;
  if (i > prefs.reached) { prefs.reached = i; save(); }
  killsBefore = game.players.map((p) => p?.kills || 0);
}

function restart() {
  if (client || !game) return;
  gen++;
  drainEvents(game);
  restartMission(game);
  setPaused(false);
  input.setActive(true);
  dispatch();
}

function inputsFor(dt) {
  return seats.map((s, i) => {
    if (!s || !game.players[i]) return null;
    // Mitspieler weg: die KI übernimmt, bis er wieder da ist
    const pad = s.view ? remote?.pads[phoneSlot(s.device)] : null;
    if (s.device === 'bot' || (s.view && !pad?.connected)) return botInput(game, i, dt);
    const inp = input.read(s.device, i), p = game.players[i];
    // Drücke, die zwischen zwei Paketen lagen oder deren Paket verloren ging
    if (pad?.taps.fire) { pad.taps.fire = false; inp.fire = true; if (game.phase === 'play') p.fireHeld = false; }
    if (pad?.taps.mine) { pad.taps.mine = false; inp.mine = true; if (game.phase === 'play') p.mineHeld = false; }
    return inp;
  });
}

function simStep() {
  step(game, inputsFor(DT), DT);
}

function arm(kind) {
  const n = ROCKET_KINDS.indexOf(kind) + 1;
  if (n > prefs.arms) { prefs.arms = n; save(); }
}

function dispatch() {
  const events = drainEvents(game);
  if (!events.length) return;
  let cleared = null;
  for (const e of events) {
    if (e.type === 'missionstart') missionBegins();
    else if (e.type === 'missionclear') {
      cleared = {
        kills: game.players.map((p, i) => p && [i, p.kills - killsBefore[i]]).filter(Boolean),
        bonus: events.some((x) => x.type === 'lifegain'),
        news: events.filter((x) => x.type === 'unlock').map((x) => x.rocket),
      };
      ui.cleared({ label: missionName(e.index), ...cleared });
    } else if (e.type === 'unlock') arm(e.rocket);
    else if (e.type === 'missionfail') ui.failed({ left: e.left });
    else if (e.type === 'over' || e.type === 'finale') {
      endT = 1.6;
      if (e.type === 'finale' && !prefs.open) { prefs.open = true; prefs.reached = Math.max(prefs.reached, FIRST_RUN); save(); }
    }
  }
  renderer.handleEvents(events, game);
  buzz(events);
  if (unlocked) audio.handleEvents(events); // spielt auch die Jingles
  const views = viewSlots();
  if (views.length) {
    netSync(); // erst Aufstellung und Einsatz, dann die Ereignisse dazu
    const msg = encodeEvents(events, { gen, at: simTime(), cleared });
    for (const k of views) remote.send(k, msg);
  }
}

// Uhrzeit, zu der der jetzige Spielstand gehört (nicht erst die des Bilds)
const simTime = () => (paused ? performance.now() : performance.now() - acc * 1000);

// Mitspieler starten nichts neu; ihr Weg zur Aufstellung trennt die Verbindung
function clientButtons() {
  for (const id of ['again', 'restart']) { const b = document.getElementById(id); if (b) b.hidden = !!client; }
  for (const id of ['end-lobby', 'pause-lobby']) {
    const b = document.getElementById(id);
    if (!b) continue;
    b.dataset.label ||= b.textContent;
    b.textContent = client ? 'Verbindung trennen' : b.dataset.label;
  }
}
function showEnd() {
  const kind = game.phase === 'finale' ? 'finale' : 'over';
  setState('end');
  ui.cleared(null); ui.failed(null);
  ui.end({
    client: !!client, kind, label: missionName(game.missionIndex), unlocked: kind === 'finale' && game.missionIndex === FIRST_RUN - 1,
    tally: { ...game.tally }, total: Object.values(game.tally).reduce((a, b) => a + b, 0),
    rows: game.players.map((p, i) => p && { i, kills: p.kills, deaths: p.deaths }).filter(Boolean),
  });
  // Fokus erst setzen, wenn niemand mehr die Feuertaste hält
  clientButtons();
  const buttons = [...document.querySelectorAll('#end button')].filter((b) => !b.hidden);
  buttons.forEach((b) => { b.disabled = true; });
  setTimeout(() => { buttons.forEach((b) => { b.disabled = false; }); if (state === 'end') buttons[0]?.focus(); }, 900);
  netSync();
}

/* ---------- Pause ---------- */
function pauseModel() {
  return {
    sfx: prefs.sfx, music: prefs.music, vibe: canBuzz() ? prefs.vibe : null, client: !!client, away: !!client?.lobby.away,
    seats: (client ? client.lobby.seats : seats).map((s, i) => s && { i, bot: s.device === 'bot', label: mine(i) ? { ...labelsFor(s.device), name: 'Du' } : labelsFor(s.device) }).filter(Boolean),
  };
}
function showPause() {
  clientButtons();
  ui.pause(pauseModel());
}
function setPaused(v) {
  if (state !== 'game' || paused === v) { if (!v) { paused = false; ui.pause(null); } return; }
  paused = v;
  pausedByClient = false;
  input.setActive(!v);
  if (v && unlocked) audio.stop();
  if (v) { showPause(); document.getElementById('resume').focus(); }
  else { ui.pause(null); document.activeElement?.blur(); acc = 0; }
  netSync();
}
// Pause-Taste und -Knopf: der Mitspieler bittet nur darum
function togglePause(v) {
  if (state !== 'game') return;
  if (client) client.link.send({ t: 'pause', on: v ?? !paused });
  else setPaused(v ?? !paused);
}

/* ---------- Handys und Mitspieler (Gastgeber) ---------- */
function padList() {
  return phonePads().map((k) => {
    const seat = seats.findIndex((x) => x?.device === `phone${k}`);
    return { slot: k, name: input.labels(`phone${k}`).name, view: !!remote.pads[k].view, seat: seat < 0 ? null : seat };
  });
}
function remoteChanged() {
  const changed = autoSeat();
  if (remoteInfo) ui.remote({ ...remoteInfo, pads: padList() });
  if (!client && state === 'lobby') { if (changed) lobbyChanged(); else renderLobby(); }
  if (!client && document.hidden && state === 'game' && !viewSlots().length) setPaused(true);
  viewSlots().length || readyPads.fill(false);
  updateTicker();
  netSync();
}
function onRemoteMessage(slot, raw) {
  const msg = validateClientCommand(raw);
  if (!msg) return;
  if (msg.t === 'bye') {
    autoSeated.delete(remote.pads[slot]?.id);
    readyPads[slot] = false;
    remote.release(slot); // meldet sich über onChange
  } else if (msg.t === 'ready') {
    readyPads[slot] = msg.on;
    if (state === 'lobby') renderLobby();
    netSync();
  } else if (state === 'game') {
    // Weiterspielen darf ein Mitspieler nur, wenn auch ein Mitspieler angehalten hat
    if (msg.on && !paused) { setPaused(true); pausedByClient = true; }
    else if (!msg.on && paused && pausedByClient) setPaused(false);
  }
}
// Raum öffnen: ab dann kommt jeder mit dem Link dazu
async function openRoom() {
  if (client || room.code || room.opening) return room;
  room = { opening: true };
  if (!seats.some(Boolean)) seats[0] = { device: coarse.matches ? 'touch' : 'mouse' }; // wer einlädt, spielt auch mit
  if (state === 'lobby') lobbyChanged();
  try {
    if (!remote) {
      remote = createRemote({ onChange: remoteChanged, onMessage: onRemoteMessage });
      input.attachRemote(remote);
    }
    const info = await remote.open();
    room = { code: info.code, url: info.joinUrl.href, padUrl: info.url.href };
  } catch (err) {
    room = { error: err?.message || 'Die Verbindung ließ sich nicht öffnen.' };
  }
  keepAwake();
  if (state === 'lobby') renderLobby();
  return room;
}
function closeRoom() {
  remote?.close();
  room = {};
  readyPads.fill(false);
  autoSeated.clear();
  keepAwake();
}
async function share() {
  const data = { title: 'Kettenreaktion', text: 'Komm an den Tisch, wir fahren Panzer:', url: room.url };
  try {
    if (coarse.matches && navigator.share) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(room.url);
    room.shared = 'Link kopiert';
  } catch (err) {
    if (err?.name === 'AbortError') return;       // im Teilen-Menü abgebrochen
    room.shared = 'Bitte den Code sagen';
  }
  renderLobby();
  setTimeout(() => { if (room.shared) { room.shared = null; if (state === 'lobby' && !client) renderLobby(); } }, 2500);
}
async function openPhones() {
  if (client) return;
  remoteInfo = room.code ? { ...room } : {};
  input.setLobby(false);
  remoteChanged();
  document.getElementById('remote-close')?.focus();
  const r = await openRoom();
  if (remoteInfo) remoteInfo = { ...r };
  remoteChanged();
}
function closePhones() {
  remoteInfo = null;
  input.setLobby(true);
  ui.remote(null);
  document.getElementById('phones')?.focus();
}

// Was die Mitspieler brauchen: Aufstellung (bei Änderung und jede Sekunde), Einsatz, Spielstand
function netSync() {
  if (client || !remote || !input) return;
  const views = viewSlots();
  if (!views.length) return;
  const now = performance.now();
  const screen = state === 'game' || state === 'end' ? state : 'lobby';
  const base = {
    screen, lives: screen === 'lobby' ? prefs.lives : game.settings.lives, ff: screen === 'lobby' ? prefs.ff : game.settings.friendlyFire,
    mission: screen === 'lobby' ? missionPick : game.missionIndex, reached: prefs.reached, paused, away, gen,
    seats: seats.map((s) => s && {
      device: s.device, view: s.view ? remote.pads[phoneSlot(s.device)]?.kind || 'pc' : null, ready: !!s.view && readyPads[phoneSlot(s.device)],
    }),
  };
  const at = simTime();
  const acks = () => seats.map((s) => {
    const a = s?.view && remote.pads[phoneSlot(s.device)]?.ack;
    return a ? [a.n, Math.max(0, at - a.at)] : null;
  });
  let snap = null;
  for (const k of views) {
    const session = remote.pads[k].session;
    let c = sent[k];
    if (c?.session !== session) c = sent[k] = { session, lobby: '', lobbyAt: 0, mission: '', snapAt: 0 };
    const seat = seats.findIndex((s) => s?.device === `phone${k}`);
    const msg = encodeLobby({ ...base, seat: seat < 0 ? null : seat });
    const sig = JSON.stringify(msg);
    if (sig !== c.lobby || now - c.lobbyAt > 1000) {
      if (remote.send(k, msg)) { c.lobby = sig; c.lobbyAt = now; }
    }
    if (screen === 'lobby' || !game) { c.mission = ''; continue; }
    const key = `${gen}:${game.missionIndex}:${game.tilesVersion}`; // eine Wiederholung zählt tilesVersion hoch
    if (key !== c.mission) {
      if (remote.send(k, encodeMission(game, { seq: ++seq, gen, at, paused, acks: acks() }))) { c.mission = key; c.snapAt = now; }
    } else if (now - c.snapAt >= (paused || screen === 'end' ? SNAP_PAUSED_MS : SNAP_MS)) {
      snap ||= encodeSnapshot(game, { seq: ++seq, gen, at, paused, acks: acks() });
      remote.sendSnap(k, snap);
      // Takt halten, auch wenn die Bilder nicht genau passen
      c.snapAt = now - c.snapAt > 3 * SNAP_MS ? now : c.snapAt + SNAP_MS;
    }
  }
}

// Verdeckter Tab: requestAnimationFrame steht, dann treibt ein Worker die Simulation weiter
let ticker = null;
function updateTicker() {
  const need = !client && !coarse.matches && document.hidden && viewSlots().length > 0; // am Handy steht im Hintergrund alles
  if (need === !!ticker) return;
  if (!need) { ticker(); ticker = null; return; }
  const tick = () => {
    const now = performance.now();
    if (state === 'game' && !paused) hostAdvance(Math.min(1, Math.max(0, (now - last) / 1000)), 60);
    last = now;
    netSync();
  };
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = tick;
    ticker = () => worker.terminate();
  } catch {
    const id = setInterval(tick, 16);
    ticker = () => clearInterval(id);
  }
}

/* ---------- Mitspieler (dieses Gerät hat nur Bild, Ton und Eingabe) ---------- */
const emptyLobby = () => ({ screen: 'lobby', seat: null, seats: [null, null, null, null], lives: 3, ff: false, mission: 0, reached: 0, paused: false, away: false, gen: 0 });

function showJoin(model) {
  joinModel = model;
  input.setLobby(!model && !client && state === 'lobby');
  ui.join?.(model);
}

function joinRoom(raw) {
  const code = normalizeCode(raw);
  if (!code) { showJoin({ state: 'enter', code: String(raw ?? '').slice(0, 12), error: 'Der Code hat fünf Zeichen. Er enthält keine 0, O, 1 oder I.' }); return; }
  if (client) dropClient();
  if (remoteInfo) closePhones();
  closeRoom();
  seats = [null, null, null, null];
  choosing = null;
  try { history.replaceState(null, '', `#raum-${code}`); } catch { /* sandbox */ }
  const c = client = {
    code, kind: coarse.matches ? 'phone' : 'pc', lobby: emptyLobby(), link: null, live: false,
    buffer: createSnapshotBuffer(), clock: createClock(), queue: [], cleared: null, sender: null, lobbySig: '',
    own: createPredictor(), ready: false, n: 0, shots: 0, mines: 0, prev: {}, sentAt: 0,
  };
  enterLobby();
  showJoin({ state: 'connecting', code });
  c.link = createLink({
    code, kind: c.kind,
    onMessage: (msg) => { if (client === c) onHostMessage(msg); },
    onStatus: (status, text) => { if (client === c) onLinkStatus(status, text); },
  });
  c.sender = setInterval(heartbeat, 100);
}

function dropClient() {
  clearInterval(client.sender);
  client.link.close();
  client = null;
}
// zurück zur eigenen Aufstellung; mit Meldung, wenn die Verbindung weg ist
function leaveRoom(error) {
  const code = client?.code;
  if (client) dropClient();
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandbox */ }
  joinModel = null;
  if (coarse.matches) { game = null; paused = false; ui.pause(null); ui.end(null); ui.cleared(null); ui.failed(null); ui.briefingFrame(-1); enterHome(); } else enterLobby();
  showJoin(error ? { state: 'error', code, error } : null);
}

function onLinkStatus(status, text) {
  if (status === 'error') { leaveRoom(text); return; }
  if (status === 'lost') { showJoin({ state: 'connecting', code: client.code, again: true, away: client.lobby.away }); return; }
  // (neu) verbunden: alles Alte verwerfen, der Gastgeber schickt den Stand frisch
  client.buffer.reset();
  client.clock.reset();
  client.queue.length = 0;
  client.lobbySig = '';
  client.own.reset();
  if (client.ready) client.link.send({ t: 'ready', on: true });
  if (game) game.gen = -1;
}

function onHostMessage(msg) {
  const now = performance.now();
  if (msg.t === 's') {
    const s = decodeSnapshot(msg);
    if (s && client.buffer.push(s)) { client.clock.sample(s.at, now); compare(s, now); }
  } else if (msg.t === 'mission') {
    const m = decodeMission(msg);
    if (!m) return;
    client.buffer.push(m.snap);
    client.clock.sample(m.snap.at, now);
    compare(m.snap, now);
    client.queue.push({ at: m.snap.at, mission: m });
  } else if (msg.t === 'ev') {
    const e = decodeEvents(msg);
    if (e) client.queue.push({ at: e.at, ...e });
  } else if (msg.t === 'lobby') {
    const l = decodeLobby(msg);
    if (l) applyHostLobby(l);
  }
  if (client && client.queue.length > 400) client.queue.splice(0, 200);
}

// Eigenen Panzer mit dem Stand des Gastgebers vergleichen
function compare(snap, now) {
  if (client.lobby.seat !== null) client.own.correct(snap, client.lobby.seat, now);
}

// Dem Bildschirm des Gastgebers folgen
function applyHostLobby(l) {
  if (l.seat !== client.lobby.seat) client.own.reset();
  client.lobby = l;
  client.link.away = l.away;
  client.live = true;
  const sig = JSON.stringify(l);
  if (sig === client.lobbySig) return;
  client.lobbySig = sig;
  if (l.screen === 'lobby') {
    client.queue.length = 0;
    if (state !== 'lobby') enterLobby();
    else lobbyChanged();
    // ohne Platz bleibt der Dialog offen (alle vier besetzt)
    showJoin(l.seat === null ? { state: 'waiting', code: client.code, seat: null, hostSeats: l.seats } : null);
    return;
  }
  showJoin(null);
  if (l.screen === 'game') {
    if (state === 'game') { clientPause(l.paused); if (paused) showPause(); }
    else if (game) { ui.end(null); clientGame(); }
  } else if (l.screen === 'end' && state !== 'end' && game) clientEnd();
}
function clientEnd() {
  paused = false;
  ui.pause(null);
  const latest = client.buffer.latest;
  if (latest) client.buffer.sample(latest.at, game);
  renderer.setMode('game');
  showEnd();
}
function clientGame() {
  setState('game');
  renderer.setMode('game');
  document.getElementById('ui').scrollTo(0, 0);
  document.activeElement?.blur();
  paused = false;
  clientPause(client.lobby.paused);
}
function clientPause(v) {
  if (v === paused) return;
  paused = v;
  input.setActive(!v);
  if (v && unlocked) audio.stop();
  if (v) showPause();
  else { ui.pause(null); document.activeElement?.blur(); }
}

function clientMission(m) {
  const s = m.snap;
  // derselbe Durchgang: nur gesprengter Kork
  if (game && game.gen === s.g && game.missionIndex === s.m && s.phase !== 'briefing') { applyTiles(game, m); return; }
  if (s.m >= MISSIONS.length) return;
  game = createReplica(m, MISSIONS);
  client.cleared = null;
  if (client.lobby.screen === 'game' && state !== 'game') clientGame();
  missionBegins();
  if (client.lobby.screen === 'end' && state !== 'end') clientEnd();
}

// Ereignisse und Einsätze erst dann anwenden, wenn die Anzeige dort angekommen ist
function clientTimeline(t) {
  while (client.lobby.screen !== 'lobby' && client.queue.length && (!game || client.queue[0].at <= t)) {
    const item = client.queue.shift();
    if (item.mission) { clientMission(item.mission); continue; }
    if (!game || item.g !== game.gen) continue;
    for (const e of item.events) {
      // erst zeigen, wenn auch der Stand in der Phase 'cleared' ist (siehe clientFrame)
      if (e.type === 'missionclear' && item.cleared) client.cleared = { label: missionName(e.index), ...item.cleared };
    }
    if (t - item.at > 1500) continue; // Tab war verdeckt: kein Geknatter nachholen
    // eigene Schüsse hat dieses Gerät schon beim Drücken gezeigt
    const own = client.lobby.seat;
    const events = item.events.filter((e) => !(e.type === 'fire' && e.owner.kind === 'p' && e.owner.id === own && client.own.already()));
    renderer.handleEvents(events, game);
    buzz(events);
    if (unlocked) audio.handleEvents(events);
    for (const e of item.events) {
      if (e.type === 'missionfail') ui.failed({ left: e.left });
      else if (e.type === 'unlock') arm(e.rocket);
    }
  }
}

const REST = { mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false };
const r3 = (v) => Math.round(v * 1000) / 1000;
function sendInput(inp, now = performance.now()) {
  if (!client?.live) return;
  client.sentAt = now;
  client.own.sent(++client.n, now);
  client.link.sendFast({
    t: 'in', n: client.n, mx: r3(inp.mx), my: r3(inp.my), aim: inp.aim === null ? null : r3(inp.aim), autoAim: !!inp.autoAim,
    fire: !!inp.fire && !inp.tap, mine: !!inp.mine, fc: client.shots, mc: client.mines,
  });
}
// Lebenszeichen, wenn gerade keine Bilder laufen (Aufstellung, Pause, verdeckt)
function heartbeat() {
  if (client?.live && performance.now() - client.sentAt > 300) sendInput(REST);
}

// Eingabe einmal je Bild lesen; was sich plötzlich ändert, geht sofort hinaus
function clientInput(now) {
  const seat = client.lobby.seat;
  const inp = seat !== null && !paused && !document.hidden && state === 'game' ? input.read('own', seat) : REST;
  const was = client.prev;
  const shot = !!inp.tap || (inp.fire && !was.fire), mine = inp.mine && !was.mine;
  if (shot) client.shots++;
  if (mine) client.mines++;
  const sudden = shot || mine || inp.fire !== !!was.fire || inp.mine !== !!was.mine
    || Math.hypot(inp.mx - (was.mx || 0), inp.my - (was.my || 0)) > 0.35;
  client.prev = inp;
  if (state === 'game' && !paused && (sudden || now - client.sentAt >= INPUT_MS - 3)) sendInput(inp, now);
  return inp;
}

function clientFrame() {
  const now = performance.now();
  const inp = clientInput(now);
  const t = client.clock.play(now);
  if (t === null) return;
  clientTimeline(t);
  if (!game || state !== 'game') return;
  client.buffer.sample(t, game);
  if (client.cleared && game.phase === 'cleared') { ui.cleared(client.cleared); client.cleared = null; }
  const seat = client.lobby.seat;
  if (seat === null || !game.players[seat]) return;
  // der eigene Panzer wartet nicht auf den Gastgeber
  const latest = client.buffer.latest;
  const shots = client.own.advance(game, inp, paused || latest?.g !== game.gen || latest?.m !== game.missionIndex ? 'halt' : latest.phase, now);
  client.own.show(game, seat, client.clock.delay);
  if (!client.own.active && inp.aim !== null && !paused) game.players[seat].aim = inp.aim;
  if (shots.length) {
    renderer.handleEvents(shots, game);
    buzz(shots);
    if (unlocked) audio.handleEvents(shots);
  }
}

// Jedem Handy sagen, welcher Platz ihm gehört (färbt die Controller-Seite)
let padStates = [];
function syncPhones() {
  if (client || !remote?.sendState) return;
  for (let k = 0; k < 4; k++) {
    if (!remote.pads[k]?.connected) { padStates[k] = ''; continue; }
    const seat = seats.findIndex((s) => s?.device === `phone${k}`);
    const p = game?.players[seat];
    const lives = game ? game.lives : prefs.lives;
    const msg = {
      seat: seat < 0 ? null : seat, color: seat < 0 ? '#f4f1e6' : COLORS[seat],
      lives: Number.isFinite(lives) ? lives : 99, alive: p ? p.alive : true, hits: p ? p.kills : 0,
    };
    const sig = JSON.stringify(msg);
    if (padStates[k] !== sig) { padStates[k] = sig; remote.sendState(k, msg); }
  }
}

/* ---------- Menüführung mit dem Gamepad ---------- */
const padPrev = [];
function focusables() {
  const layer = joinModel ? '#join' : remoteInfo ? '#remote' : state === 'home' ? '#home' : paused ? '#pause' : state === 'end' ? '#end' : state === 'lobby' ? '#lobby' : null;
  if (!layer) return [];
  return [...document.querySelectorAll(`${layer} button`)].filter((b) => !b.disabled && b.offsetParent !== null);
}
function moveFocus(dx, dy) {
  const list = focusables();
  if (!list.length) return;
  const cur = document.activeElement;
  if (!list.includes(cur)) { (client || document.getElementById('kickoff').disabled ? list[0] : list.find((b) => b.id === 'kickoff') || list[0]).focus(); return; }
  const c = (n) => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [x, y] = c(cur);
  let best = null, score = Infinity;
  for (const n of list) {
    if (n === cur) continue;
    const [nx, ny] = c(n);
    const along = (nx - x) * dx + (ny - y) * dy;
    const across = Math.abs((nx - x) * dy) + Math.abs((ny - y) * dx);
    if (along < 4) continue;
    const s = along + across * 2.5;
    if (s < score) { score = s; best = n; }
  }
  best?.focus();
  best?.scrollIntoView({ block: 'nearest' });
}
// before: Geräte, die vor input.poll() schon einen Platz hatten (A heißt sonst "beitreten")
function padMenus(before) {
  gamepads().forEach((p, k) => {
    const b = (i) => !!p.buttons[i]?.pressed;
    const now = {
      up: b(12) || p.axes[1] < -0.6, down: b(13) || p.axes[1] > 0.6,
      left: b(14) || p.axes[0] < -0.6, right: b(15) || p.axes[0] > 0.6,
      a: b(0), back: b(1), start: b(9),
    };
    const prev = padPrev[k] || {};
    const hit = (n) => now[n] && !prev[n];
    padPrev[k] = now;
    if (Object.values(now).some(Boolean)) unlock();
    if (state === 'game' && !paused) return;
    if (state === 'lobby' && !remoteInfo && hit('start')) document.getElementById('kickoff').click();
    if (hit('up')) moveFocus(0, -1);
    if (hit('down')) moveFocus(0, 1);
    if (hit('left')) moveFocus(-1, 0);
    if (hit('right')) moveFocus(1, 0);
    // In der Aufstellung heißt A für ein noch freies Gamepad "beitreten" (das macht input.onJoin)
    if (hit('a') && !(state === 'lobby' && !remoteInfo && !before.includes(`pad${k}`))) {
      const list = focusables();
      if (list.includes(document.activeElement)) document.activeElement.click();
    }
    if (hit('back')) back();
  });
}
function back() {
  if (remoteInfo) closePhones();
  else if (joinModel && !client) showJoin(null);
  else if (paused) togglePause(false);
  else if (choosing != null) { choosing = null; renderLobby(); }
}

/* ---------- Schleife ---------- */
function sound() {
  audio.follow(game.phase);
  audio.setEnemies(game.enemies.filter((e) => e.alive).map((e) => e.type));
  audio.setEngines([...game.players, ...game.enemies].filter((p) => p?.alive && Math.hypot(p.vx, p.vy) > 0.4).length);
}
// Sitzt da ein Mensch, der auf dieses Bild schaut? Nur für sie gibt es Ziellinie, Minen- und Raketenanzeige.
const atThisScreen = (i) => (client ? i === client.lobby.seat : !!seats[i] && seats[i].device !== 'bot' && !seats[i].view);
function pointers() {
  for (let i = 0; i < 4; i++) {
    const p = game?.players[i];
    if (state !== 'game' || paused || !p?.alive || !atThisScreen(i)) { renderer.setPointer(i, null); continue; }
    const at = input.pointerFor?.(client ? 'own' : seats[i].device, i);
    // Zielrad: Linie bis zur Wand, damit man die Richtung genau sieht, ohne dass der Finger im Weg ist
    if (at?.ray) {
      const end = aimEnd(game, p, p.aim), d = Math.max(1.7, Math.hypot(end.x - p.x, end.y - p.y)); // direkt vor der Wand: Kreuz nicht auf den eigenen Panzer
      renderer.setPointer(i, { x: p.x + Math.cos(p.aim) * d, y: p.y + Math.sin(p.aim) * d, strong: true });
      continue;
    }
    renderer.setPointer(i, at || { x: p.x + Math.cos(p.aim) * 3.6, y: p.y + Math.sin(p.aim) * 3.6 });
  }
}
function hostAdvance(dt, maxSteps) {
  acc += dt;
  let n = 0;
  while (acc >= DT && n < maxSteps) { simStep(); acc -= DT; n++; }
  if (n === maxSteps) acc = 0;
  dispatch();
  if (unlocked) sound();
  if (game.phase === 'over' || game.phase === 'finale') {
    endT -= dt;
    if (endT <= 0) showEnd();
  }
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, last ? (t - last) / 1000 : DT));
  last = Math.max(last, t);
  const before = seats.map((x) => x?.device);
  input.poll();
  padMenus(before);
  if (client) {
    clientFrame();
    if (state === 'game' && !paused && unlocked) sound();
  } else if (state === 'game' && !paused) {
    hostAdvance(dt, 5);
  } else if (state === 'lobby' || state === 'home') {
    // Gamepads und Handys kommen und gehen
    const sig = `${gamepads().map((p) => (p ? p.index : '')).join()}|${phonePads().join()}`;
    if (sig !== lastSig) { lastSig = sig; remoteChanged(); }
  }
  syncPhones();
  netSync();
  pointers();
  renderer.render(state === 'game' || state === 'end' ? game : null, paused ? 0 : dt);
  if (game && (state === 'game' || state === 'end')) {
    ui.hud(game, atThisScreen);
    ui.briefingFrame(state === 'game' && game.phase === 'briefing' && !paused ? game.phaseT : -1, motion.matches);
    if (state === 'game' && game.phase !== 'cleared') ui.cleared(null);
    if (state === 'game' && game.phase !== 'failed') ui.failed(null);
  }
}

/* ---------- Start ---------- */
function boot() {
  ui = createUI({
    lives: (v) => { if (client) return; prefs.lives = v; save(); lobbyChanged(); },
    friendlyFire: () => { if (client) return; prefs.ff = !prefs.ff; save(); renderLobby(); },
    sound: () => { const v = !(prefs.sfx || prefs.music); prefs.sfx = prefs.music = v; save(); applySound(); renderLobby(); },
    sfx: () => { prefs.sfx = !prefs.sfx; save(); applySound(); showPause(); },
    vibe: () => { prefs.vibe = !prefs.vibe; save(); if (prefs.vibe) buzzer.give('hit'); showPause(); }, // beim Einschalten gleich zeigen, wie es sich anfühlt
    music: () => { prefs.music = !prefs.music; save(); applySound(); showPause(); },
    mission: (d) => { if (client) return; missionPick = Math.max(0, Math.min(prefs.reached, missionPick + d)); renderLobby(); },
    choose: (i) => {
      if (client) return;
      const before = choosing;
      choosing = i;
      renderLobby();
      if (i != null) document.querySelector(`.seat[data-i="${i}"] .choices button`)?.focus({ preventScroll: true });
      else document.querySelector(`.seat[data-i="${before}"] [data-key="choose"]`)?.focus({ preventScroll: true });
    },
    take,
    leave: (i) => {
      if (client) { if (i === client.lobby.seat) leaveRoom(); return; }
      seats[i] = null;
      lobbyChanged();
    },
    kickoff: () => {
      goWide();
      if (client) { // beim Mitspieler heißt der Knopf "Bereit"
        client.ready = !client.ready;
        client.link.send({ t: 'ready', on: client.ready });
        renderLobby();
      } else if (seats.some((s) => s && s.device !== 'bot')) start();
    },
    phones: openPhones,
    share,
    homeOpen, homeSolo, homeBack,
    remoteClose: closePhones,
    pause: () => togglePause(true),
    resume: () => togglePause(false),
    restart,
    toLobby: () => {
      if (client) { leaveRoom(); return; }
      missionPick = Math.min(prefs.reached, game?.missionIndex ?? missionPick);
      enterLobby();
    },
    again: () => { if (!client) start({ startMission: game.phase !== 'finale' ? game.missionIndex : game.missionIndex === FIRST_RUN - 1 ? FIRST_RUN : 0 }); },
    joinOpen: () => showJoin({ state: 'enter', code: '' }),
    join: joinRoom,
    joinLeave: () => { if (client) leaveRoom(); else { showJoin(null); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandbox */ } } },
  });

  try {
    renderer = createRenderer(canvas);
  } catch (err) {
    console.error(err);
    ui.fatal('Das Spielfeld lässt sich nicht zeichnen: Dieser Browser stellt kein WebGL bereit. Aktiviere die Hardwarebeschleunigung in den Einstellungen oder nimm einen aktuellen Firefox, Chrome, Edge oder Safari.');
    return;
  }
  audio = createAudio();
  input = createInput({
    screenToField: (x, y) => renderer.screenToField(x, y),
    getPlayer: (id) => game?.players[id] ?? null,
    touchContainer: touchLayer,
    toStage,
    tilt: Math.sin(ELEVATION),
    assist: (id, aim) => (game?.players[id]?.alive ? assistAim(game, game.players[id], aim) : aim),
  });
  if (coarse.matches) document.body.dataset.phone = '';
  input.onJoin(onJoin);
  input.onPause(() => togglePause());

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (state === 'game' && (e.key === 'Escape' || e.code === 'KeyP')) togglePause();
    else if (e.key === 'Escape' && (remoteInfo || joinModel || choosing != null)) back();
  });
  addEventListener('resize', () => { turnStage(); renderer.resize(); if (state === 'lobby') renderLobby(); else if (state === 'home') placeRow(); else placeBar(); });
  document.addEventListener('fullscreenchange', holdWide);
  // Wischen vom Rand soll am Handy nicht zurückblättern
  touchLayer.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // Mit Mitspielern am eigenen Bild läuft es weiter, auch wenn dieses Fenster nicht vorn ist
  const autoPause = () => { if (!client && state === 'game' && !viewSlots().length) setPaused(true); };
  addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => {
    keepAwake();
    if (coarse.matches && unlocked) audio.sleep(document.hidden);
    if (client) { if (document.hidden) sendInput(REST); else client.link.wake(); return; }
    // Gastgeber am Handy: im Hintergrund steht alles still, also Pause für alle und Bescheid sagen
    away = document.hidden && coarse.matches && !!room.code;
    if (document.hidden) { if (away) setPaused(true); else autoPause(); } else remote?.wake();
    netSync();
    updateTicker();
  });
  // Neuladen oder Schließen: Mitspieler behalten ihren Platz, der Gastgeber sagt Bescheid
  addEventListener('pagehide', (e) => { if (!e.persisted) { client?.link.suspend(); remote?.close(); } });
  addEventListener('hashchange', () => {
    const code = parseJoinHash(location.hash);
    if (code && code !== client?.code) joinRoom(code);
  });
  const reduce = () => renderer.setReducedMotion(motion.matches);
  motion.addEventListener?.('change', reduce);
  reduce();
  renderer.resize();
  renderer.setLobby({ seats: [null, null, null, null] });

  const joinCode = parseJoinHash(location.hash);
  if (joinCode) joinRoom(joinCode);
  else if (coarse.matches) enterHome();
  else enterLobby();
  requestAnimationFrame(frame);

  window.__nz = {
    get game() { return game; },
    get state() { return state; },
    get client() { return client && { code: client.code, seat: client.lobby.seat, lobby: client.lobby }; },
    get remote() { return remote; },
    get room() { return room; },
    input,
    renderer,
    start,
    step(n = 1) {
      if (client) return;
      for (let k = 0; k < n && game; k++) { simStep(); if (k % 5 === 4) dispatch(); }
      if (game) { dispatch(); if (state === 'game' && (game.phase === 'over' || game.phase === 'finale')) showEnd(); }
    },
  };
}
boot();
