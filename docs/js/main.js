// Zustandsautomat intro → lobby → game → end, feste Schrittweite, Eingaben und Ereignisse.
import { createGame, startMission, step, drainEvents } from './sim.js';
import { botInput } from './ai.js';
import { MISSIONS } from './levels.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createInput, viewLabels } from './input.js';
import { createRemote, createLink, normalizeCode } from './remote.js';
import {
  parseJoinHash, encodeSnapshot, encodeMission, encodeEvents, encodeLobby, decodeSnapshot, decodeMission, decodeEvents,
  decodeLobby, validateClientCommand, createReplica, applyTiles, createSnapshotBuffer, createClock,
  SNAP_MS, SNAP_PAUSED_MS, INPUT_MS,
} from './net.js';
import { createUI, ENEMY_NOTES, COLORS, missionName } from './ui.js';

const DT = 1 / 60;
const STORE = 'kettenreaktion';
const canvas = document.getElementById('scene');
const touchLayer = document.getElementById('touch');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)');

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const saved = { ...load(), ...(window.claude?.hot?.data || {}) };
const prefs = {
  lives: saved.lives === 'inf' ? Infinity : Number.isInteger(saved.lives) && saved.lives >= 1 && saved.lives <= 10 ? saved.lives : 3,
  ff: !!saved.ff,
  sfx: saved.sfx !== false,
  music: saved.music !== false,
  reached: Math.max(0, Math.min(MISSIONS.length - 1, saved.reached | 0)),
  seenIntro: !!saved.seenIntro,
};
const serialized = () => ({ ...prefs, lives: prefs.lives === Infinity ? 'inf' : prefs.lives });
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(serialized())); } catch { /* sandbox */ } };
window.claude?.hot?.snapshot?.(serialized);

let state = 'boot';            // intro | lobby | game | end
let game = null;
let paused = false;
let seats = [null, null, null, null];   // null | { device, view? }
let choosing = null;
let missionPick = prefs.reached;
let renderer = null, audio = null, input = null, remote = null, ui = null;
let acc = 0, last = 0, introShown = 0;
let endT = 0, snapshot = null, loaded = -1;
let remoteInfo = null;         // { url, padUrl, code, error } solange der Dialog offen ist
let lastSig = '';
let client = null;             // Mitspieler: Verbindung zum Gastgeber, sonst null
let joinModel = null;          // Dialog zum Beitreten, solange er offen ist
let gen = 0, seq = 0, pausedByClient = false;
const sent = [null, null, null, null];  // was jeder Mitspieler schon bekommen hat
const autoSeated = new Set();  // wer schon einmal von selbst Platz genommen hat

/* ---------- Audio erst nach einer Geste ---------- */
let unlocked = false;
function unlock() {
  if (unlocked || !audio) return;
  unlocked = true;
  audio.unlock();
  applySound();
  if (state !== 'game') audio.lobby();
}
function applySound() { audio?.setSfx(prefs.sfx); audio?.setMusic(prefs.music); }

/* ---------- merken, worauf zuletzt gedrückt wurde (damit UI-Klicks niemanden beitreten lassen) ---------- */
let uiPress = { at: -1e9, kind: '' };
const isControl = (t) => !!t?.closest?.('button, a, input, select, .dialog-screen');
addEventListener('pointerdown', unlock, true);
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
  if (state === 'intro') {
    if (device !== 'mouse' && device !== 'touch' && !fromUi) enterLobby();
    return;
  }
  if (client || joinModel || state !== 'lobby' || remoteInfo || fromUi || taken(device)) return;
  const free = seats.findIndex((s) => !s);
  if (free >= 0) take(free, device);
}

/* ---------- Aufstellung ---------- */
function lobbyModel() {
  if (client) {
    const l = client.lobby;
    return {
      client: true, seat: l.seat, seats: l.seats.map((s) => s && { device: s.device }), choosing: null, lives: l.lives, ff: l.ff,
      sound: prefs.sfx || prefs.music, mission: MISSIONS[l.mission] || MISSIONS[0], missionIndex: Math.min(l.mission, MISSIONS.length - 1),
      reached: l.reached, options: [], labels: labelsFor, touchOnly: coarse.matches,
    };
  }
  return {
    seats, choosing, lives: prefs.lives, ff: prefs.ff, sound: prefs.sfx || prefs.music,
    mission: MISSIONS[missionPick], missionIndex: missionPick, reached: prefs.reached,
    options: choosing == null ? [] : deviceOptions(), labels: labelsFor, touchOnly: coarse.matches,
  };
}
function renderLobby() { ui.lobby(lobbyModel()); }
function lobbyChanged() {
  const m = lobbyModel();
  renderer.setLobby({ seats: m.seats.map((s) => s && { bot: s.device === 'bot' }), lives: m.lives });
  ui.lobby(m);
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

function setState(s) {
  state = s;
  document.body.dataset.state = s;
  const touching = s === 'game' && (client ? coarse.matches : seats.some((x) => x?.device === 'touch'));
  touchLayer.hidden = !touching;
  input.setTouchEnabled(touching);
  input.setActive(s === 'game');
  input.setLobby(!client && !joinModel && (s === 'intro' || s === 'lobby'));
  ui.show('intro', s === 'intro');
  ui.show('lobby', s === 'lobby');
  ui.show('hud', s === 'game' || s === 'end');
}

function enterIntro() {
  setState('intro');
  renderer.setMode('intro');
  introShown = 0;
  scrollTo(0, 0);
}

function enterLobby() {
  const fromGame = state === 'game' || state === 'end';
  prefs.seenIntro = true;
  save();
  paused = false;
  game = null;
  ui.pause(null); ui.end(null); ui.cleared(null); ui.briefingFrame(-1);
  setState('lobby');
  autoSeat();
  scrollTo(0, 0);
  document.activeElement?.blur();
  renderer.setMode('lobby');
  lobbyChanged();
  if (fromGame && unlocked) audio.lobby();
}

/* ---------- Spiel ---------- */
function start({ seats: s, lives = prefs.lives, friendlyFire = prefs.ff, startMission: index = missionPick, seed } = {}) {
  if (client) return;
  if (s) seats = [0, 1, 2, 3].map((i) => (s[i] ? { device: s[i].device || (s[i].bot ? 'bot' : 'arrows'), ...(s[i].view ? { view: true } : {}) } : null));
  gen++;
  ui.pause(null); ui.end(null); ui.cleared(null);
  setState('game');
  scrollTo(0, 0);
  document.activeElement?.blur();
  paused = false;
  acc = 0;
  game = createGame({
    seats: seats.map((x) => x && { bot: x.device === 'bot' }),
    lives, friendlyFire, startMission: index, seed: seed ?? ((Math.random() * 1e9) | 0),
  });
  if (!game.tiles) startMission(game, index);
  renderer.setMode('game');
  missionBegins();
  dispatch();
}

function missionBegins() {
  const i = game.missionIndex;
  loaded = i;
  renderer.loadMission(game);
  if (unlocked) audio.setAct(MISSIONS[i].act);
  if (i > prefs.reached) { prefs.reached = i; save(); }
  snapshot = {
    index: i,
    players: game.players.map((p) => p && { lives: p.lives, out: p.out, kills: p.kills }),
  };
  ui.cleared(null);
  ui.briefing(i, MISSIONS[i], newEnemies(i, seats.filter(Boolean).length));
}

// Gegnertypen, die in dieser Mission zum ersten Mal auftauchen
function newEnemies(index, count) {
  const present = (m) => new Set([...m.map.join('')]
    .filter((c) => ENEMY_NOTES[c.toUpperCase()] && (c === c.toUpperCase() || count >= 3))
    .map((c) => c.toUpperCase()));
  const before = new Set();
  for (let i = 0; i < index; i++) present(MISSIONS[i]).forEach((t) => before.add(t));
  return [...present(MISSIONS[index])].filter((t) => !before.has(t));
}

function restart() {
  if (client || !game || !snapshot) return;
  gen++;
  snapshot.players.forEach((s, i) => {
    const p = game.players[i];
    if (p && s) { p.lives = s.lives; p.out = s.out; p.kills = s.kills; }
  });
  drainEvents(game);
  startMission(game, snapshot.index);
  setPaused(false);
  input.setActive(true);
  missionBegins();
  dispatch();
}

function inputsFor(dt) {
  return seats.map((s, i) => {
    if (!s || !game.players[i]) return null;
    // Mitspieler weg: die KI übernimmt, bis er wieder da ist
    const lost = s.view && !remote?.pads[phoneSlot(s.device)]?.connected;
    return s.device === 'bot' || lost ? botInput(game, i, dt) : input.read(s.device, i);
  });
}

function simStep() {
  step(game, inputsFor(DT), DT);
}

function dispatch() {
  const events = drainEvents(game);
  if (!events.length) return;
  let cleared = null;
  for (const e of events) {
    if (e.type === 'missionstart') {
      if (loaded !== e.index) missionBegins();
    } else if (e.type === 'missionclear') {
      cleared = {
        kills: game.players.map((p, i) => p && [i, p.kills - (snapshot.players[i]?.kills || 0)]).filter(Boolean),
        spare: [4, 9, 14].includes(e.index) && Number.isFinite(game.settings.lives),
      };
      ui.cleared({ label: missionName(e.index), ...cleared });
      loaded = -1;
    } else if (e.type === 'over' || e.type === 'finale') {
      endT = 1.4;
    }
  }
  renderer.handleEvents(events, game);
  if (unlocked) audio.handleEvents(events); // spielt auch die Jingles
  const views = viewSlots();
  if (views.length) {
    netSync(); // erst Aufstellung und Einsatz, dann die Ereignisse dazu
    const msg = encodeEvents(events, { gen, at: performance.now(), cleared });
    for (const k of views) remote.send(k, msg);
  }
}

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
  ui.cleared(null);
  ui.end({
    client: !!client,
    kind, label: missionName(game.missionIndex), name: MISSIONS[game.missionIndex].name,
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
    sfx: prefs.sfx, music: prefs.music, client: !!client,
    seats: (client ? client.lobby.seats : seats).map((s, i) => s && { i, bot: s.device === 'bot', label: labelsFor(s.device) }).filter(Boolean),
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
  updateTicker();
  netSync();
}
function onRemoteMessage(slot, raw) {
  const msg = validateClientCommand(raw);
  if (!msg) return;
  if (msg.t === 'bye') {
    autoSeated.delete(remote.pads[slot]?.id);
    remote.release(slot); // meldet sich über onChange
  } else if (state === 'game') {
    // Weiterspielen darf ein Mitspieler nur, wenn auch ein Mitspieler angehalten hat
    if (msg.on && !paused) { setPaused(true); pausedByClient = true; }
    else if (!msg.on && paused && pausedByClient) setPaused(false);
  }
}
async function openPhones() {
  if (client) return;
  remoteInfo = {};
  input.setLobby(false);
  remoteChanged();
  document.getElementById('remote-close')?.focus();
  try {
    if (!remote) {
      remote = createRemote({ onChange: remoteChanged, onMessage: onRemoteMessage });
      input.attachRemote(remote);
    }
    const info = await remote.open();
    if (remoteInfo) remoteInfo = { url: info.joinUrl.href, padUrl: info.url.href, code: info.code };
  } catch (err) {
    if (remoteInfo) remoteInfo = { error: err?.message || 'Die Handy-Verbindung ließ sich nicht öffnen.' };
  }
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
    mission: screen === 'lobby' ? missionPick : game.missionIndex, reached: prefs.reached, paused, gen,
    seats: seats.map((s) => s && { device: s.device, view: s.view ? remote.pads[phoneSlot(s.device)]?.kind || 'pc' : null }),
  };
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
    const key = `${gen}:${game.missionIndex}:${game.tilesVersion}`;
    if (key !== c.mission) {
      if (remote.send(k, encodeMission(game, { seq: ++seq, gen, at: now, paused }))) { c.mission = key; c.snapAt = now; }
    } else if (now - c.snapAt >= (paused || screen === 'end' ? SNAP_PAUSED_MS : SNAP_MS)) {
      snap ||= encodeSnapshot(game, { seq: ++seq, gen, at: now, paused });
      remote.sendSnap(k, snap);
      // Takt halten, auch wenn die Bilder nicht genau passen
      c.snapAt = now - c.snapAt > 3 * SNAP_MS ? now : c.snapAt + SNAP_MS;
    }
  }
}

// Verdeckter Tab: requestAnimationFrame steht, dann treibt ein Worker die Simulation weiter
let ticker = null;
function updateTicker() {
  const need = !client && document.hidden && viewSlots().length > 0;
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
const emptyLobby = () => ({ screen: 'lobby', seat: null, seats: [null, null, null, null], lives: 3, ff: false, mission: 0, reached: 0, paused: false, gen: 0 });

function showJoin(model) {
  joinModel = model;
  input.setLobby(!model && !client && (state === 'intro' || state === 'lobby'));
  ui.join?.(model);
}

function joinRoom(raw) {
  const code = normalizeCode(raw);
  if (!code) { showJoin({ state: 'enter', code: String(raw ?? '').slice(0, 12), error: 'Der Code hat fünf Zeichen. Er enthält keine 0, O, 1 oder I.' }); return; }
  if (client) dropClient();
  if (remoteInfo) closePhones();
  remote?.close();
  seats = [null, null, null, null];
  choosing = null;
  autoSeated.clear();
  try { history.replaceState(null, '', `#raum-${code}`); } catch { /* sandbox */ }
  const c = client = {
    code, kind: coarse.matches ? 'phone' : 'pc', lobby: emptyLobby(), link: null, live: false,
    buffer: createSnapshotBuffer(), clock: createClock(), queue: [], latch: {}, cleared: null, sender: null, lobbySig: '', wake: null,
  };
  enterLobby();
  showJoin({ state: 'connecting', code });
  c.link = createLink({
    code, kind: c.kind,
    onMessage: (msg) => { if (client === c) onHostMessage(msg); },
    onStatus: (status, text) => { if (client === c) onLinkStatus(status, text); },
  });
  c.sender = setInterval(sendInput, INPUT_MS);
}

function dropClient() {
  clearInterval(client.sender);
  client.wake?.release?.().catch(() => {});
  client.link.close();
  client = null;
}
// zurück zur eigenen Aufstellung; mit Meldung, wenn die Verbindung weg ist
function leaveRoom(error) {
  const code = client?.code;
  if (client) dropClient();
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* sandbox */ }
  joinModel = null;
  enterLobby();
  showJoin(error ? { state: 'error', code, error } : null);
}

function onLinkStatus(status, text) {
  if (status === 'error') { leaveRoom(text); return; }
  if (status === 'lost') { showJoin({ state: 'connecting', code: client.code }); return; }
  // (neu) verbunden: alles Alte verwerfen, der Gastgeber schickt den Stand frisch
  client.buffer.reset();
  client.clock.reset();
  client.queue.length = 0;
  client.lobbySig = '';
  if (game) game.gen = -1;
}

function onHostMessage(msg) {
  const now = performance.now();
  if (msg.t === 's') {
    const s = decodeSnapshot(msg);
    if (s && client.buffer.push(s)) client.clock.sample(s.at, now);
  } else if (msg.t === 'mission') {
    const m = decodeMission(msg);
    if (!m) return;
    client.buffer.push(m.snap);
    client.clock.sample(m.snap.at, now);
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

// Dem Bildschirm des Gastgebers folgen
function applyHostLobby(l) {
  client.lobby = l;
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
    if (state === 'game') clientPause(l.paused);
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
  scrollTo(0, 0);
  document.activeElement?.blur();
  paused = false;
  clientPause(client.lobby.paused);
  navigator.wakeLock?.request('screen').then((w) => { if (client) client.wake = w; }).catch(() => {});
}
function clientPause(v) {
  if (v === paused) return;
  paused = v;
  input.setActive(!v);
  if (v) showPause();
  else { ui.pause(null); document.activeElement?.blur(); }
}

function clientMission(m) {
  if (game && game.gen === m.snap.g && game.missionIndex === m.snap.m) { applyTiles(game, m); return; }
  const i = m.snap.m;
  if (i >= MISSIONS.length) return;
  game = createReplica(m, MISSIONS);
  client.cleared = null;
  if (client.lobby.screen === 'game' && state !== 'game') clientGame();
  renderer.loadMission(game);
  if (unlocked) audio.setAct(MISSIONS[i].act);
  ui.cleared(null);
  ui.briefing(i, MISSIONS[i], newEnemies(i, game.players.filter(Boolean).length));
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
    renderer.handleEvents(item.events, game);
    if (unlocked) audio.handleEvents(item.events);
  }
}

function sendInput() {
  if (!client?.live) return;
  const seat = client.lobby.seat;
  let inp = { mx: 0, my: 0, aim: null, autoAim: true, fire: false, mine: false };
  if (seat !== null && !paused && !document.hidden && state === 'game') {
    inp = input.read('own', seat);
    inp.fire ||= !!client.latch.fire;
    inp.mine ||= !!client.latch.mine;
  }
  client.latch = {};
  client.link.send({ t: 'in', ...inp });
}

function clientFrame() {
  const t = client.clock.play(performance.now());
  if (t === null) return;
  clientTimeline(t);
  if (!game || state !== 'game') return;
  client.buffer.sample(t, game);
  if (client.cleared && game.phase === 'cleared') { ui.cleared(client.cleared); client.cleared = null; }
  const seat = client.lobby.seat;
  const own = seat === null ? null : game.players[seat];
  if (own && !paused) {
    // kurze Tipper nicht verschlucken, eigener Turm folgt sofort
    const now = input.read('own', seat);
    if (now.fire) client.latch.fire = true;
    if (now.mine) client.latch.mine = true;
    if (now.aim !== null && own.alive) own.aim = now.aim;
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
    const lives = p ? p.lives : prefs.lives;
    const msg = {
      seat: seat < 0 ? null : seat, color: seat < 0 ? '#f4f1e6' : COLORS[seat],
      lives: Number.isFinite(lives) ? lives : 99, alive: p ? p.alive : true,
    };
    const sig = JSON.stringify(msg);
    if (padStates[k] !== sig) { padStates[k] = sig; remote.sendState(k, msg); }
  }
}

/* ---------- Menüführung mit dem Gamepad ---------- */
const padPrev = [];
function focusables() {
  const layer = joinModel ? '#join' : remoteInfo ? '#remote' : paused ? '#pause' : state === 'end' ? '#end' : state === 'lobby' ? '#lobby' : null;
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
    if (state === 'intro') { if (hit('a')) enterLobby(); return; }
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
  const foes = game.enemies.filter((e) => e.alive).length;
  audio.setIntensity(game.phase === 'play' ? Math.min(1, foes / 8 + game.shells.length / 16) : 0.1);
  audio.setEngines(game.players.filter((p) => p && p.alive && Math.hypot(p.vx, p.vy) > 0.4).length);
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
function introTarget() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, last ? (t - last) / 1000 : DT));
  last = Math.max(last, t);
  const before = seats.map((x) => x?.device);
  input.poll();
  padMenus(before);
  if (state === 'intro') {
    const target = introTarget();
    introShown = motion.matches ? target : introShown + (target - introShown) * Math.min(1, dt * 9);
    if (Math.abs(target - introShown) < 0.001) introShown = target;
    renderer.setIntro(introShown);
    ui.intro(introShown, motion.matches);
    if (introShown >= 0.999) enterLobby();
  } else if (client) {
    clientFrame();
    if (state === 'game' && !paused && unlocked) sound();
  } else if (state === 'game' && !paused) {
    hostAdvance(dt, 5);
  } else if (state === 'lobby') {
    // Gamepads und Handys kommen und gehen
    const sig = `${gamepads().map((p) => (p ? p.index : '')).join()}|${phonePads().join()}`;
    if (sig !== lastSig) { lastSig = sig; remoteChanged(); }
  }
  syncPhones();
  netSync();
  renderer.render(state === 'game' || state === 'end' ? game : null, paused ? 0 : dt);
  if (game && (state === 'game' || state === 'end')) {
    ui.hud(game, MISSIONS[game.missionIndex], renderer);
    ui.briefingFrame(state === 'game' && game.phase === 'briefing' && !paused ? game.phaseT : -1, motion.matches);
    if (state === 'game' && game.phase !== 'cleared') ui.cleared(null);
  }
}

/* ---------- Start ---------- */
function boot() {
  ui = createUI({
    skip: () => { enterLobby(); },
    rewatch: () => { if (!client) enterIntro(); },
    lives: (v) => { if (client) return; prefs.lives = v; save(); lobbyChanged(); },
    friendlyFire: () => { if (client) return; prefs.ff = !prefs.ff; save(); renderLobby(); },
    sound: () => { const v = !(prefs.sfx || prefs.music); prefs.sfx = prefs.music = v; save(); applySound(); renderLobby(); },
    sfx: () => { prefs.sfx = !prefs.sfx; save(); applySound(); showPause(); },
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
    kickoff: () => { if (!client && seats.some((s) => s && s.device !== 'bot')) start(); },
    phones: openPhones,
    remoteClose: closePhones,
    pause: () => togglePause(true),
    resume: () => togglePause(false),
    restart,
    toLobby: () => {
      if (client) { leaveRoom(); return; }
      missionPick = Math.min(prefs.reached, game?.missionIndex ?? missionPick);
      enterLobby();
    },
    again: () => { if (!client) start({ startMission: game.phase === 'finale' ? 0 : game.missionIndex }); },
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
  });
  input.onJoin(onJoin);
  input.onPause(() => togglePause());

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (state === 'intro' && e.key === 'Enter' && !isControl(document.activeElement)) enterLobby();
    else if (state === 'game' && (e.key === 'Escape' || e.code === 'KeyP')) togglePause();
    else if (e.key === 'Escape' && (remoteInfo || joinModel || choosing != null)) back();
  });
  addEventListener('resize', () => { renderer.resize(); if (state === 'lobby') renderLobby(); });
  // Mit Mitspielern am eigenen Bild läuft es weiter, auch wenn dieses Fenster nicht vorn ist
  const autoPause = () => { if (!client && state === 'game' && !viewSlots().length) setPaused(true); };
  addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => {
    if (client) { if (document.hidden) sendInput(); return; }
    if (document.hidden) autoPause();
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
  renderer.setLobby({ seats: [null, null, null, null], lives: prefs.lives });

  const joinCode = parseJoinHash(location.hash);
  if (joinCode) joinRoom(joinCode);
  else if (prefs.seenIntro) enterLobby();
  else enterIntro();
  requestAnimationFrame(frame);

  window.__nz = {
    get game() { return game; },
    get state() { return state; },
    get client() { return client && { code: client.code, seat: client.lobby.seat, lobby: client.lobby }; },
    get remote() { return remote; },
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
