// Zustandsautomat intro → lobby → game → end, feste Schrittweite, Eingaben und Ereignisse.
import { createGame, startMission, step, drainEvents } from './sim.js';
import { botInput } from './ai.js';
import { MISSIONS } from './levels.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRemote } from './remote.js';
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
let seats = [null, null, null, null];   // null | { device }
let choosing = null;
let missionPick = prefs.reached;
let renderer = null, audio = null, input = null, remote = null, ui = null;
let acc = 0, last = 0, introShown = 0;
let endT = 0, snapshot = null, loaded = -1;
let remoteInfo = null;         // { url, code, error } solange der Dialog offen ist
let lastSig = '';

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
  const l = id === 'bot' ? BOT_LABELS : input.labels(id);
  return l.mine === 'Topf-Knopf' ? { ...l, mine: 'Minen-Knopf' } : l;
};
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
  if (seats[i] || taken(device)) return;
  seats[i] = { device };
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
  if (state !== 'lobby' || remoteInfo || fromUi || taken(device)) return;
  const free = seats.findIndex((s) => !s);
  if (free >= 0) take(free, device);
}

/* ---------- Aufstellung ---------- */
function lobbyModel() {
  return {
    seats, choosing, lives: prefs.lives, ff: prefs.ff, sound: prefs.sfx || prefs.music,
    mission: MISSIONS[missionPick], missionIndex: missionPick, reached: prefs.reached,
    options: choosing == null ? [] : deviceOptions(), labels: labelsFor, touchOnly: coarse.matches,
  };
}
function renderLobby() { ui.lobby(lobbyModel()); }
function lobbyChanged() {
  renderer.setLobby({ seats: seats.map((s) => s && { bot: s.device === 'bot' }), lives: prefs.lives });
  renderLobby();
}

function setState(s) {
  state = s;
  document.body.dataset.state = s;
  const touching = s === 'game' && seats.some((x) => x?.device === 'touch');
  touchLayer.hidden = !touching;
  input.setTouchEnabled(touching);
  input.setActive(s === 'game');
  input.setLobby(s === 'intro' || s === 'lobby');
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
  scrollTo(0, 0);
  document.activeElement?.blur();
  renderer.setMode('lobby');
  lobbyChanged();
  if (fromGame && unlocked) audio.lobby();
}

/* ---------- Spiel ---------- */
function start({ seats: s, lives = prefs.lives, friendlyFire = prefs.ff, startMission: index = missionPick, seed } = {}) {
  if (s) seats = [0, 1, 2, 3].map((i) => (s[i] ? { device: s[i].device || (s[i].bot ? 'bot' : 'arrows') } : null));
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
  if (!game || !snapshot) return;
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
    return s.device === 'bot' ? botInput(game, i, dt) : input.read(s.device, i);
  });
}

function simStep() {
  step(game, inputsFor(DT), DT);
}

function dispatch() {
  const events = drainEvents(game);
  if (!events.length) return;
  for (const e of events) {
    if (e.type === 'missionstart') {
      if (loaded !== e.index) missionBegins();
    } else if (e.type === 'missionclear') {
      ui.cleared({
        label: missionName(e.index),
        kills: game.players.map((p, i) => p && [i, p.kills - (snapshot.players[i]?.kills || 0)]).filter(Boolean),
        spare: [4, 9, 14].includes(e.index) && Number.isFinite(game.settings.lives),
      });
      loaded = -1;
    } else if (e.type === 'over' || e.type === 'finale') {
      endT = 1.4;
    }
  }
  renderer.handleEvents(events, game);
  if (unlocked) audio.handleEvents(events); // spielt auch die Jingles
}

function showEnd() {
  const kind = game.phase;
  setState('end');
  ui.cleared(null);
  ui.end({
    kind, label: missionName(game.missionIndex), name: MISSIONS[game.missionIndex].name,
    rows: game.players.map((p, i) => p && { i, kills: p.kills, deaths: p.deaths }).filter(Boolean),
  });
  // Fokus erst setzen, wenn niemand mehr die Feuertaste hält
  const buttons = [...document.querySelectorAll('#end button')];
  buttons.forEach((b) => { b.disabled = true; });
  setTimeout(() => { buttons.forEach((b) => { b.disabled = false; }); if (state === 'end') buttons[0].focus(); }, 900);
}

/* ---------- Pause ---------- */
function pauseModel() {
  return {
    sfx: prefs.sfx, music: prefs.music,
    seats: seats.map((s, i) => s && { i, bot: s.device === 'bot', label: labelsFor(s.device) }).filter(Boolean),
  };
}
function setPaused(v) {
  if (state !== 'game' || paused === v) { if (!v) { paused = false; ui.pause(null); } return; }
  paused = v;
  input.setActive(!v);
  if (v) { ui.pause(pauseModel()); document.getElementById('resume').focus(); }
  else { ui.pause(null); document.activeElement?.blur(); acc = 0; }
}

/* ---------- Handys ---------- */
function remoteChanged() {
  if (remoteInfo) ui.remote({ ...remoteInfo, pads: phonePads() });
  if (state === 'lobby') renderLobby();
}
async function openPhones() {
  remoteInfo = {};
  input.setLobby(false);
  remoteChanged();
  document.getElementById('remote-close').focus();
  try {
    if (!remote) {
      remote = createRemote({ onChange: remoteChanged });
      input.attachRemote(remote);
    }
    const info = await remote.open();
    if (remoteInfo) remoteInfo = { url: info.url, code: info.code };
  } catch (err) {
    if (remoteInfo) remoteInfo = { error: err?.message || 'Die Handy-Verbindung ließ sich nicht öffnen.' };
  }
  remoteChanged();
}
function closePhones() {
  remoteInfo = null;
  input.setLobby(true);
  ui.remote(null);
  document.getElementById('phones').focus();
}

// Jedem Handy sagen, welcher Platz ihm gehört (färbt die Controller-Seite)
let padStates = [];
function syncPhones() {
  if (!remote?.sendState) return;
  for (let k = 0; k < 4; k++) {
    if (!remote.pads[k]?.connected) { padStates[k] = ''; continue; }
    const seat = seats.findIndex((s) => s?.device === `phone${k}`);
    const p = game?.players[seat];
    const lives = p ? p.lives : prefs.lives;
    const msg = {
      seat: seat < 0 ? null : seat, color: seat < 0 ? '#f4f1e6' : COLORS[seat],
      lives: Number.isFinite(lives) ? lives : 10, alive: p ? p.alive : true,
    };
    const sig = JSON.stringify(msg);
    if (padStates[k] !== sig) { padStates[k] = sig; remote.sendState(k, msg); }
  }
}

/* ---------- Menüführung mit dem Gamepad ---------- */
const padPrev = [];
function focusables() {
  const layer = remoteInfo ? '#remote' : paused ? '#pause' : state === 'end' ? '#end' : state === 'lobby' ? '#lobby' : null;
  if (!layer) return [];
  return [...document.querySelectorAll(`${layer} button`)].filter((b) => !b.disabled && b.offsetParent !== null);
}
function moveFocus(dx, dy) {
  const list = focusables();
  if (!list.length) return;
  const cur = document.activeElement;
  if (!list.includes(cur)) { (document.getElementById('kickoff').disabled ? list[0] : list.find((b) => b.id === 'kickoff') || list[0]).focus(); return; }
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
  else if (paused) setPaused(false);
  else if (choosing != null) { choosing = null; renderLobby(); }
}

/* ---------- Schleife ---------- */
function introTarget() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, last ? (t - last) / 1000 : DT);
  last = t;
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
  } else if (state === 'game' && !paused) {
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 5) { simStep(); acc -= DT; n++; }
    if (n === 5) acc = 0;
    dispatch();
    if (unlocked) {
      const foes = game.enemies.filter((e) => e.alive).length;
      audio.setIntensity(game.phase === 'play' ? Math.min(1, foes / 8 + game.shells.length / 16) : 0.1);
    }
    if (game.phase === 'over' || game.phase === 'finale') {
      endT -= dt;
      if (endT <= 0) showEnd();
    }
  } else if (state === 'lobby') {
    // Gamepads und Handys kommen und gehen
    const sig = `${gamepads().map((p) => (p ? p.index : '')).join()}|${phonePads().join()}`;
    if (sig !== lastSig) { lastSig = sig; remoteChanged(); }
  }
  syncPhones();
  renderer.render(state === 'game' || state === 'end' ? game : null, paused ? 0 : dt);
  if (state === 'game' || state === 'end') {
    ui.hud(game, MISSIONS[game.missionIndex], renderer);
    ui.briefingFrame(state === 'game' && game.phase === 'briefing' && !paused ? game.phaseT : -1, motion.matches);
    if (state === 'game' && game.phase !== 'cleared') ui.cleared(null);
  }
}

/* ---------- Start ---------- */
function boot() {
  ui = createUI({
    skip: () => { enterLobby(); },
    rewatch: () => enterIntro(),
    lives: (v) => { prefs.lives = v; save(); lobbyChanged(); },
    friendlyFire: () => { prefs.ff = !prefs.ff; save(); renderLobby(); },
    sound: () => { const v = !(prefs.sfx || prefs.music); prefs.sfx = prefs.music = v; save(); applySound(); renderLobby(); },
    sfx: () => { prefs.sfx = !prefs.sfx; save(); applySound(); ui.pause(pauseModel()); },
    music: () => { prefs.music = !prefs.music; save(); applySound(); ui.pause(pauseModel()); },
    mission: (d) => { missionPick = Math.max(0, Math.min(prefs.reached, missionPick + d)); renderLobby(); },
    choose: (i) => {
      const before = choosing;
      choosing = i;
      renderLobby();
      if (i != null) document.querySelector(`.seat[data-i="${i}"] .choices button`)?.focus({ preventScroll: true });
      else document.querySelector(`.seat[data-i="${before}"] [data-key="choose"]`)?.focus({ preventScroll: true });
    },
    take,
    leave: (i) => { seats[i] = null; lobbyChanged(); },
    kickoff: () => { if (seats.some((s) => s && s.device !== 'bot')) start(); },
    phones: openPhones,
    remoteClose: closePhones,
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    restart,
    toLobby: () => { missionPick = Math.min(prefs.reached, game?.missionIndex ?? missionPick); enterLobby(); },
    again: () => start({ startMission: game.phase === 'finale' ? 0 : game.missionIndex }),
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
  const mineButton = touchLayer.querySelector('.nsz-mine');
  if (mineButton) { mineButton.textContent = 'Mine'; mineButton.setAttribute('aria-label', 'Mine legen'); }
  input.onJoin(onJoin);
  input.onPause(() => { if (state === 'game') setPaused(!paused); });

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (state === 'intro' && e.key === 'Enter' && !isControl(document.activeElement)) enterLobby();
    else if (state === 'game' && (e.key === 'Escape' || e.code === 'KeyP')) setPaused(!paused);
    else if (e.key === 'Escape' && (remoteInfo || choosing != null)) back();
  });
  addEventListener('resize', () => { renderer.resize(); if (state === 'lobby') renderLobby(); });
  addEventListener('blur', () => { if (state === 'game') setPaused(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'game') setPaused(true); });
  const reduce = () => renderer.setReducedMotion(motion.matches);
  motion.addEventListener?.('change', reduce);
  reduce();
  renderer.resize();
  renderer.setLobby({ seats: [null, null, null, null], lives: prefs.lives });

  if (prefs.seenIntro) enterLobby();
  else enterIntro();
  requestAnimationFrame(frame);

  window.__nz = {
    get game() { return game; },
    get state() { return state; },
    renderer,
    start,
    step(n = 1) {
      for (let k = 0; k < n && game; k++) { simStep(); if (k % 5 === 4) dispatch(); }
      if (game) { dispatch(); if (state === 'game' && (game.phase === 'over' || game.phase === 'finale')) showEnd(); }
    },
  };
}
boot();
