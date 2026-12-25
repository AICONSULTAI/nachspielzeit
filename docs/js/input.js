// Eingabe: Tastatur, Maus, Gamepads, Touch und Handys (über remote.js).
// Reine Hilfsfunktionen stehen oben und laufen ohne DOM (siehe tests/input.test.mjs).

export const DEVICES = {
  mouse: 'mouse',
  arrows: 'arrows',
  ijkl: 'ijkl',
  pad0: 'pad0', pad1: 'pad1', pad2: 'pad2', pad3: 'pad3',
  touch: 'touch',
  phone0: 'phone0', phone1: 'phone1', phone2: 'phone2', phone3: 'phone3',
  bot: 'bot',
  own: 'own',       // Mitspieler am eigenen Gerät: was zuletzt benutzt wurde (Maus/WASD, Pfeile, Touch, Gamepad)
};

export const DEADZONE = 0.18;
export const STICK_RADIUS = 56; // Touch: Weg in CSS-Pixeln für volle Auslenkung
export const TAP_MS = 230, TAP_PX = 12; // kürzer und ruhiger als das ist ein Tipp, auch links
const STICK_SIDE = 0.45;         // so breit ist links die Zone für den Fahrdaumen
const CANCEL = 0.9;              // Finger zurück auf den eigenen Panzer gezogen: kein Schuss

// Tasten, die das Spiel benutzt. Nur für diese wird preventDefault gerufen, und nur wenn aktiv.
const KEYMAP = {
  mouse:  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', mine: 'Space' },
  arrows: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: ['Enter', 'NumpadEnter'], mine: ['ShiftRight'] },
  ijkl:   { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', fire: ['KeyO'], mine: ['KeyU'] },
};
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter', 'ShiftRight',
  'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyO', 'KeyU',
]);
// Tasten, die in der Lobby einem Gerät beitreten (Feuertaste des Geräts)
const FIRE_KEY_DEVICE = { Enter: 'arrows', NumpadEnter: 'arrows', KeyO: 'ijkl' };

const NEUTRAL = Object.freeze({ mx: 0, my: 0, aim: null, autoAim: false, fire: false, mine: false });
const neutral = () => ({ ...NEUTRAL });

// ---------- reine Hilfsfunktionen ----------

const clamp1 = (v) => Math.max(-1, Math.min(1, v));

/** Radiale Totzone: Betrag unter dz wird 0, darüber linear auf 0..1 umgerechnet, Richtung bleibt. */
export function radialDeadzone(x, y, dz = DEADZONE) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  const m = Math.hypot(x, y);
  if (m <= dz) return { x: 0, y: 0 };
  const k = ((Math.min(m, 1) - dz) / (1 - dz)) / m;
  return { x: x * k, y: y * k };
}

/** Winkel von (fx, fy) nach (tx, ty), y nach unten, 0 = rechts, im Uhrzeigersinn. */
export function angleBetween(fx, fy, tx, ty) {
  return Math.atan2(ty - fy, tx - fx);
}

/** Bewegungsvektor aus vier Tasten, diagonal auf Länge 1 normiert. */
export function vectorFromKeys({ left, right, up, down }) {
  let mx = (right ? 1 : 0) - (left ? 1 : 0);
  let my = (down ? 1 : 0) - (up ? 1 : 0);
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  return { mx, my };
}

/** Kanten erkennen: true genau einmal, wenn held von false auf true geht. */
export function risingEdge(prev, now) {
  return !prev && !!now;
}

/** Gamepad-Zustand (Standard-Mapping) aus einem Gamepad-Objekt. */
export function gamepadState(gp) {
  const ax = gp && gp.axes ? gp.axes : [];
  const bt = gp && gp.buttons ? gp.buttons : [];
  const pressed = (i) => {
    const b = bt[i];
    if (!b) return false;
    return !!b.pressed || (typeof b.value === 'number' && b.value > 0.5);
  };
  let L = radialDeadzone(ax[0], ax[1]);
  if (L.x === 0 && L.y === 0) {
    // Steuerkreuz als Ersatz für den linken Stick
    L = { x: (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0), y: (pressed(13) ? 1 : 0) - (pressed(12) ? 1 : 0) };
    const len = Math.hypot(L.x, L.y);
    if (len > 1) { L.x /= len; L.y /= len; }
  }
  const R = radialDeadzone(ax[2], ax[3]);
  const aiming = R.x !== 0 || R.y !== 0;
  return {
    mx: clamp1(L.x),
    my: clamp1(L.y),
    aim: aiming ? Math.atan2(R.y, R.x) : null,
    autoAim: !aiming,
    fire: pressed(7) || pressed(0),   // RT oder A
    mine: pressed(6) || pressed(1),    // LT oder B
    pause: pressed(9),                // Start
  };
}

// ---------- Touch-Oberfläche ----------

const TOUCH_CSS = `
.nsz-touch{position:absolute;inset:0;pointer-events:none;z-index:20;overflow:hidden;display:none}
.nsz-touch.on{display:block}
.nsz-touch .nsz-stick{position:absolute;left:0;top:0;width:132px;height:132px;margin:-66px 0 0 -66px;border-radius:50%;
  border:2px solid rgba(243,246,238,.6);background:rgba(16,35,59,.38);display:none;pointer-events:none}
.nsz-touch .nsz-stick.on{display:block}
.nsz-touch .nsz-stick.rest{display:block;opacity:.45}
.nsz-touch .nsz-knob{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;
  background:rgba(243,246,238,.75)}
.nsz-touch .nsz-mine{position:absolute;right:18px;bottom:18px;width:76px;height:76px;min-width:64px;min-height:64px;border-radius:50%;
  border:2px solid rgba(243,246,238,.7);background:rgba(16,35,59,.55);color:#f3f6ee;font:700 15px/1 system-ui,sans-serif;
  pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none}
.nsz-touch .nsz-mine.down{background:rgba(255,207,51,.85);color:#10233b}
`;

function isCoarsePointer() {
  try {
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return true;
  } catch (_) { /* ignore */ }
  try {
    return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  } catch (_) {
    return false;
  }
}

const TOUCH_LABELS = { move: 'Linker Daumen', aim: 'Finger aufs Feld', fire: 'Tippen oder loslassen', mine: 'Mine-Knopf' };
const STICK_LABELS = { move: 'Linker Daumen', aim: 'Rechter Daumen', fire: 'Rechts halten', mine: 'Mine-Knopf' };

/** Beschriftung für einen Mitspieler mit eigenem Bild: kind 'phone' | 'pc', Platz 0..3. */
export function viewLabels(kind, i) {
  return kind === 'phone'
    ? { name: `Handy ${i + 1}`, ...TOUCH_LABELS }
    : { name: `PC ${i + 1}`, move: 'WASD', aim: 'Maus', fire: 'Linke Taste', mine: 'Leertaste / rechte Taste' };
}

// ---------- Fabrik ----------

/**
 * createInput({ screenToField, getPlayer, touchContainer?, touchEnabled? })
 * screenToField(clientX, clientY) -> {x, y} in Feldkoordinaten.
 * getPlayer(playerId) -> {x, y} | null.
 * touchContainer: Element, in dem Stick und Mine-Knopf entstehen (nur bei Touch).
 * toStage(clientX, clientY) -> {x, y}: Bildschirmpunkt in Pixeln der Bühne (sie kann am hochkant gehaltenen Handy gedreht sein).
 * Touch gibt es in zwei Arten: 'tap' (auf das Feld tippen schießt dorthin, halten und ziehen zielt, loslassen schießt)
 * und 'sticks' (rechter Stick zielt, halten schießt).
 */
export function createInput({ screenToField = () => ({ x: 0, y: 0 }), getPlayer = () => null, touchContainer = null, touchEnabled, toStage = (x, y) => ({ x, y }) } = {}) {
  const down = new Set();                          // gehaltene KeyboardEvent.code
  const hits = new Set();                          // seit dem letzten Lesen gedrückt, auch wenn schon wieder losgelassen
  const mouse = { left: false, right: false, known: false, x: 0, y: 0, hit: false, hitRight: false };
  const joinCbs = [];
  const pauseCbs = [];
  const prevFire = {};                             // Flanken-Erkennung pro Gerät
  let padsBlocked = false;
  let active = false;
  let lobby = false;
  let remote = null;
  let padStates = [null, null, null, null];        // Gamepad-Zustand je padN (aus poll)
  let pauseHeld = false;
  let padsSeen = [];                               // Gamepad-Objekte in Reihenfolge
  let disposed = false;
  let lastUsed = null;                             // für 'own': mouse | arrows | touch | pad0

  // Touch
  let touchEnabledFlag = touchEnabled === undefined ? (!!touchContainer && isCoarsePointer()) : !!touchEnabled;
  const touchVisible = () => !!touchContainer && touchEnabledFlag;
  const sticks = {
    left: { id: null, ax: 0, ay: 0, x: 0, y: 0, el: null, knob: null, at: 0, far: 0 },
    right: { id: null, ax: 0, ay: 0, x: 0, y: 0, el: null, knob: null, lastAim: null },
  };
  const touch = { mode: 'tap', mineId: null, mineEl: null, root: null, mined: false, aimId: null, point: null, shot: false, seat: null, driven: false };

  function emitJoin(deviceId) {
    if (!lobby) return;
    for (const cb of joinCbs) cb(deviceId);
  }

  function releaseAll() {
    down.clear();
    hits.clear();
    mouse.left = false;
    mouse.right = mouse.hitRight = false;
    sticks.left.id = null;
    sticks.right.id = null;
    sticks.right.lastAim = null;
    mouse.hit = false;
    touch.mineId = touch.aimId = null;
    touch.shot = touch.mined = false;
    drawTouch();
  }

  // ----- Tastatur -----
  function onKeyDown(e) {
    if (disposed) return;
    if (active && GAME_KEYS.has(e.code)) e.preventDefault();
    down.add(e.code);
    if (active && !e.repeat) hits.add(e.code);
    if (/^(Arrow|Enter|NumpadEnter|ShiftRight)/.test(e.code)) lastUsed = 'arrows';
    else if (GAME_KEYS.has(e.code) && (e.code === 'Space' || /^Key[WASD]$/.test(e.code))) lastUsed = 'mouse';
    if (lobby && !e.repeat) {
      const dev = FIRE_KEY_DEVICE[e.code];
      if (dev) emitJoin(dev);
    }
  }
  function onKeyUp(e) {
    if (active && GAME_KEYS.has(e.code)) e.preventDefault();
    down.delete(e.code);
  }
  function keyHeld(dev, action) {
    const code = KEYMAP[dev][action];
    if (!code) return false;
    const list = Array.isArray(code) ? code : [code];
    return list.some((c) => down.has(c));
  }
  /** Wie keyHeld, zählt aber auch einen Druck, der kürzer war als ein Bild. */
  function pressed(dev, action) {
    let hit = keyHeld(dev, action);
    for (const c of [KEYMAP[dev][action]].flat()) hit = hits.delete(c) || hit;
    return hit;
  }

  // ----- Maus -----
  function onPointerDown(e) {
    if (disposed) return;
    if (e.pointerType === 'mouse') {
      lastUsed = 'mouse';
      if (e.button === 0) mouse.left = mouse.hit = true;
      if (e.button === 2) mouse.right = mouse.hitRight = true;
      if (e.button === 0 && lobby && isJoinSurface(e.target)) emitJoin('mouse');
    }
  }
  function onPointerUp(e) {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) mouse.left = false;
      if (e.button === 2) mouse.right = false;
    }
  }
  function onPointerMove(e) {
    if (e.pointerType === 'mouse') {
      // bloßes Zittern soll den Pfeiltasten nicht das Zielen wegnehmen
      if (mouse.known && Math.abs(e.clientX - mouse.x) + Math.abs(e.clientY - mouse.y) > 3) lastUsed = 'mouse';
      mouse.known = true;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }
  }
  function onContextMenu(e) {
    if (active) e.preventDefault();
  }
  function isJoinSurface(t) {
    if (!t || typeof t.closest !== 'function') return false;
    if (t.tagName === 'CANVAS') return true;
    return !!t.closest('[data-join-surface]');
  }
  function onBlur() { releaseAll(); }
  function onVisibility() {
    if (typeof document !== 'undefined' && document.hidden) releaseAll();
  }

  // ----- Touch-Sticks -----
  function ensureTouchDom() {
    if (!touchContainer || touch.root) return;
    if (typeof document === 'undefined') return;
    if (!document.getElementById('nsz-touch-style')) {
      const st = document.createElement('style');
      st.id = 'nsz-touch-style';
      st.textContent = TOUCH_CSS;
      document.head.appendChild(st);
    }
    try {
      if (getComputedStyle(touchContainer).position === 'static') touchContainer.style.position = 'relative';
    } catch (_) { /* ignore */ }
    const root = document.createElement('div');
    root.className = 'nsz-touch';
    root.setAttribute('aria-hidden', 'true');
    for (const side of ['left', 'right']) {
      const st = document.createElement('div');
      st.className = 'nsz-stick';
      const kn = document.createElement('div');
      kn.className = 'nsz-knob';
      st.appendChild(kn);
      root.appendChild(st);
      sticks[side].el = st;
      sticks[side].knob = kn;
    }
    const mine = document.createElement('button');
    mine.type = 'button';
    mine.className = 'nsz-mine';
    mine.textContent = 'Mine';
    mine.setAttribute('aria-label', 'Mine legen');
    root.appendChild(mine);
    touchContainer.appendChild(root);
    touch.root = root;
    touch.mineEl = mine;
    touchContainer.addEventListener('pointerdown', onTouchDown);
    touchContainer.addEventListener('pointermove', onTouchMove);
    touchContainer.addEventListener('pointerup', onTouchUp);
    touchContainer.addEventListener('pointercancel', onTouchUp);
    drawTouch();
  }

  function drawTouch() {
    if (!touch.root) return;
    touch.root.classList.toggle('on', touchVisible());
    touch.mineEl.classList.toggle('down', touch.mineId !== null);
    for (const side of ['left', 'right']) {
      const s = sticks[side];
      if (!s.el) continue;
      const on = s.id !== null;
      s.el.classList.toggle('on', on);
      // ruhender Stick zeigt, wo gefahren wird (Lage in der Style-Datei)
      s.el.classList.toggle('rest', !on && side === 'left' && !touch.driven);
      if (!on) { s.el.style.left = s.el.style.top = s.knob.style.transform = ''; continue; }
      s.el.style.left = s.ax + 'px';
      s.el.style.top = s.ay + 'px';
      // Knopf innerhalb des Kreises begrenzen
      const dx = s.x - s.ax, dy = s.y - s.ay;
      const m = Math.hypot(dx, dy);
      const k = m > STICK_RADIUS ? STICK_RADIUS / m : 1;
      s.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    }
  }

  // Uhrzeit der Berührung selbst, nicht der Verarbeitung: zählt auch an langsamen Handys richtig
  const stamp = (e) => e.timeStamp || 0;
  function aimAt(x, y) { touch.point = screenToField(x, y); }

  function onTouchDown(e) {
    if (disposed || e.pointerType !== 'touch' || !touchVisible()) return;
    lastUsed = 'touch';
    if (touch.mineEl && (e.target === touch.mineEl || touch.mineEl.contains(e.target))) {
      if (touch.mineId === null) { touch.mineId = e.pointerId; touch.mined = active; }
      drawTouch();
      e.preventDefault();
      return;
    }
    if (!active) return;
    const { x, y } = toStage(e.clientX, e.clientY);
    const width = touchContainer.clientWidth || touchContainer.getBoundingClientRect().width;
    const tapping = touch.mode === 'tap';
    let side = x < width * (tapping ? STICK_SIDE : 0.5) ? 'left' : 'right';
    // fährt der linke Daumen schon, zielt jeder weitere Finger, auch links
    if (tapping && side === 'left' && sticks.left.id !== null) side = 'right';
    if (tapping && side === 'right') {
      if (touch.aimId !== null) return;
      touch.aimId = e.pointerId;
      aimAt(x, y);
      e.preventDefault();
      return;
    }
    const s = sticks[side];
    if (s.id !== null) return;
    s.id = e.pointerId;
    s.ax = s.x = x;
    s.ay = s.y = y;
    s.at = stamp(e);
    s.far = 0;
    drawTouch();
    e.preventDefault();
  }
  function onTouchMove(e) {
    if (e.pointerType !== 'touch') return;
    const { x, y } = toStage(e.clientX, e.clientY);
    if (touch.aimId === e.pointerId) { aimAt(x, y); return; }
    for (const side of ['left', 'right']) {
      const s = sticks[side];
      if (s.id !== e.pointerId) continue;
      s.x = x;
      s.y = y;
      const d = Math.hypot(x - s.ax, y - s.ay);
      s.far = Math.max(s.far, d);
      if (side === 'left' && d > STICK_RADIUS / 2) touch.driven = true;
      // läuft der Daumen weiter, wandert der Stick mit: Umkehren greift sofort
      const over = d - STICK_RADIUS * 1.2;
      if (over > 0) { s.ax += (x - s.ax) / d * over; s.ay += (y - s.ay) / d * over; }
      drawTouch();
    }
  }
  function onTouchUp(e) {
    if (e.pointerType !== 'touch') return;
    const lifted = e.type !== 'pointercancel';
    if (touch.aimId === e.pointerId) {
      touch.aimId = null;
      const p = touch.point && touch.seat !== null ? getPlayer(touch.seat) : null;
      const back = p && Math.hypot(touch.point.x - p.x, touch.point.y - p.y) < CANCEL;
      if (lifted && !back) touch.shot = true;
    }
    for (const side of ['left', 'right']) {
      const s = sticks[side];
      if (s.id !== e.pointerId) continue;
      s.id = null;
      if (side === 'right') s.lastAim = null;
      else if (touch.mode === 'tap' && lifted && active && s.far < TAP_PX && stamp(e) - s.at < TAP_MS) { // kurz angetippt statt gefahren
        aimAt(s.x, s.y);
        touch.shot = true;
      }
    }
    if (touch.mineId === e.pointerId) touch.mineId = null;
    drawTouch();
  }

  function touchInput(playerId = null) {
    if (playerId !== null) touch.seat = playerId;
    const L = sticks.left;
    const R = sticks.right;
    let mx = 0, my = 0;
    if (L.id !== null) {
      const v = radialDeadzone((L.x - L.ax) / STICK_RADIUS, (L.y - L.ay) / STICK_RADIUS);
      mx = v.x; my = v.y;
    }
    const mine = touch.mineId !== null || touch.mined;
    if (touch.mode === 'tap') {
      const p = touch.point && playerId !== null ? getPlayer(playerId) : null;
      const tap = touch.shot;
      return { mx, my, aim: p ? angleBetween(p.x, p.y, touch.point.x, touch.point.y) : null, autoAim: false, fire: tap, tap, mine };
    }
    let aim = null;
    const fire = R.id !== null;               // Halten schießt, Loslassen nicht
    if (fire) {
      const v = radialDeadzone((R.x - R.ax) / STICK_RADIUS, (R.y - R.ay) / STICK_RADIUS);
      if (v.x !== 0 || v.y !== 0) R.lastAim = Math.atan2(v.y, v.x);
      aim = R.lastAim;
    }
    return { mx, my, aim, autoAim: aim === null, fire, mine };
  }

  // ----- Gamepads -----
  function readPads() {
    let raw;
    try {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        padsBlocked = false;
        return [];
      }
      raw = navigator.getGamepads();
    } catch (_) {
      padsBlocked = true;
      return [];
    }
    padsBlocked = false;
    return Array.from(raw || []).filter(Boolean);
  }

  // ----- Handys -----
  function remoteInput(i) {
    if (!remote || !remote.pads) return null;
    const slot = remote.pads[i];
    if (!slot || !slot.connected || !slot.input) return null;
    return slot.input;
  }

  /** Muss jedes Bild aufgerufen werden: aktualisiert Gamepads, Handys, Touch und löst onJoin/onPause aus. */
  function poll() {
    if (disposed) return;
    padsSeen = readPads();
    let anyStart = false;
    for (let i = 0; i < 4; i++) {
      const gp = padsSeen[i];
      if (!gp) { padStates[i] = null; continue; }
      const st = gamepadState(gp);
      if (i === 0 && (st.mx || st.my || st.aim !== null || st.fire || st.mine)) lastUsed = 'pad0';
      padStates[i] = { mx: st.mx, my: st.my, aim: st.aim, autoAim: st.autoAim, fire: st.fire, mine: st.mine };
      if (st.pause) anyStart = true;
      const dev = 'pad' + i;
      if (risingEdge(prevFire[dev], st.fire)) emitJoin(dev);
      prevFire[dev] = st.fire;
    }
    if (risingEdge(pauseHeld, anyStart)) for (const cb of pauseCbs) cb();
    pauseHeld = anyStart;

    for (let i = 0; i < 4; i++) {
      const inp = remoteInput(i);
      const dev = 'phone' + i;
      const fire = !!(inp && inp.fire);
      if (risingEdge(prevFire[dev], fire)) emitJoin(dev);
      prevFire[dev] = fire;
    }

    const t = touchVisible() ? touchInput() : null;
    const tf = !!(t && t.fire);
    if (risingEdge(prevFire.touch, tf)) emitJoin('touch');
    prevFire.touch = tf;
  }

  function read(deviceId, playerId) {
    switch (deviceId) {
      case 'own': {
        const use = lastUsed ?? (touchVisible() ? 'touch' : padStates[0] ? 'pad0' : 'mouse');
        if (use !== 'arrows') return read(use, playerId);
        // Pfeiltasten: WASD bleibt nutzbar, der Turm zielt selbst
        const a = read('arrows', playerId), w = read('mouse', playerId);
        const still = !a.mx && !a.my;
        return { ...a, mx: still ? w.mx : a.mx, my: still ? w.my : a.my };
      }
      case 'mouse': {
        const kb = {
          left: keyHeld('mouse', 'left'), right: keyHeld('mouse', 'right'),
          up: keyHeld('mouse', 'up'), down: keyHeld('mouse', 'down'),
        };
        const v = vectorFromKeys(kb);
        const { hit, hitRight } = mouse;             // auch ein Klick, der kürzer war als ein Bild
        mouse.hit = mouse.hitRight = false;
        let aim = null;
        if (mouse.known) {
          const p = getPlayer(playerId);
          if (p) {
            const at = toStage(mouse.x, mouse.y);
            const f = screenToField(at.x, at.y);
            aim = angleBetween(p.x, p.y, f.x, f.y);
          }
        }
        return {
          mx: v.mx, my: v.my, aim, autoAim: aim === null,
          fire: mouse.left || hit, ...(hit && !mouse.left ? { tap: true } : {}), mine: pressed('mouse', 'mine') || mouse.right || hitRight,
        };
      }
      case 'arrows':
      case 'ijkl': {
        const v = vectorFromKeys({
          left: keyHeld(deviceId, 'left'), right: keyHeld(deviceId, 'right'),
          up: keyHeld(deviceId, 'up'), down: keyHeld(deviceId, 'down'),
        });
        return { mx: v.mx, my: v.my, aim: null, autoAim: true, fire: pressed(deviceId, 'fire'), mine: pressed(deviceId, 'mine') };
      }
      case 'touch': {
        if (!touchVisible()) return neutral();
        const t = touchInput(playerId);
        touch.shot = touch.mined = false;            // ein Schuss oder eine Mine je Tipp
        return t;
      }
      case 'bot':
        return neutral(); // Bots: ai.js botInput
      default: {
        const m = /^(pad|phone)([0-3])$/.exec(deviceId || '');
        if (!m) return neutral();
        const i = Number(m[2]);
        if (m[1] === 'pad') {
          const s = padStates[i];
          return s ? { ...s } : neutral();
        }
        const inp = remoteInput(i);
        return inp ? { mx: inp.mx, my: inp.my, aim: inp.aim, autoAim: inp.autoAim, fire: inp.fire, mine: inp.mine } : neutral();
      }
    }
  }

  /** Punkt auf dem Feld, auf den dieses Gerät zeigt (Maus oder Finger), sonst null. strong: der Finger zielt gerade. */
  function pointerFor(deviceId) {
    if (deviceId === 'own') return pointerFor(lastUsed ?? (touchVisible() ? 'touch' : padStates[0] ? '' : 'mouse'));
    if (deviceId === 'touch') return touch.mode === 'tap' && touch.point ? { ...touch.point, strong: touch.aimId !== null } : null;
    if (deviceId !== 'mouse' || !mouse.known) return null;
    const { x, y } = toStage(mouse.x, mouse.y);
    return screenToField(x, y);
  }

  function labels(deviceId) {
    const touchLabels = touch.mode === 'tap' ? TOUCH_LABELS : STICK_LABELS;
    const L = {
      mouse: { name: 'Maus & WASD', move: 'WASD', aim: 'Maus', fire: 'Linke Taste', mine: 'Leertaste / rechte Taste' },
      arrows: { name: 'Pfeiltasten', move: 'Pfeiltasten', aim: 'Automatisch', fire: 'Enter', mine: 'Rechte Umschalt' },
      ijkl: { name: 'IJKL', move: 'I J K L', aim: 'Automatisch', fire: 'O', mine: 'U' },
      touch: { name: 'Touchscreen', ...touchLabels },
      bot: { name: 'Bot', move: 'KI', aim: 'KI', fire: 'KI', mine: 'KI' },
      own: touchVisible()
        ? { name: 'Dieses Gerät', ...touchLabels }
        : { name: 'Dieses Gerät', move: 'WASD / Pfeiltasten', aim: 'Maus', fire: 'Linke Taste / Enter', mine: 'Leertaste / rechte Taste' },
    };
    for (let i = 0; i < 4; i++) {
      L['pad' + i] = { name: `Controller ${i + 1}`, move: 'Linker Stick', aim: 'Rechter Stick', fire: 'RT oder A', mine: 'LT oder B' };
      L['phone' + i] = { name: `Handy ${i + 1}`, ...STICK_LABELS };
    }
    // Mitspieler mit eigenem Bild heißen nach ihrem Gerät
    const m = /^phone([0-3])$/.exec(deviceId || '');
    const slot = m && remote?.pads?.[Number(m[1])];
    if (slot?.view) return viewLabels(slot.kind, Number(m[1]));
    return { ...(L[deviceId] || { name: '', move: '', aim: '', fire: '', mine: '' }) };
  }

  // ----- Listener -----
  const win = typeof window !== 'undefined' ? window : null;
  const doc = typeof document !== 'undefined' ? document : null;
  const listeners = [];
  const on = (target, type, fn, opts) => {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  };
  on(win, 'keydown', onKeyDown);
  on(win, 'keyup', onKeyUp);
  on(win, 'pointerdown', onPointerDown);
  on(win, 'pointerup', onPointerUp);
  on(win, 'pointercancel', onPointerUp);
  on(win, 'pointermove', onPointerMove);
  on(win, 'contextmenu', onContextMenu);
  on(win, 'blur', onBlur);
  on(doc, 'visibilitychange', onVisibility);
  ensureTouchDom();

  return {
    poll,
    read,
    pointerFor,
    labels,
    onJoin(cb) { if (typeof cb === 'function') joinCbs.push(cb); },
    onPause(cb) { if (typeof cb === 'function') pauseCbs.push(cb); },
    attachRemote(r) { remote = r || null; },
    /** true, wenn navigator.getGamepads() blockiert ist (zum Beispiel in einem sandboxed iframe). */
    get padsBlocked() { return padsBlocked; },
    /** preventDefault und Tastenhaltung nur während des Spiels. Beim Ausschalten werden Tasten losgelassen. */
    setActive(on) {
      active = !!on;
      if (!active) releaseAll();
    },
    setLobby(on) { lobby = !!on; },
    /** Touch-Sticks ein/aus (Standard: nur bei Touch-Bedienung mit grobem Zeiger). */
    setTouchEnabled(on) {
      touchEnabledFlag = !!on;
      drawTouch();
    },
    /** 'tap' oder 'sticks', siehe oben. */
    setTouchMode(mode) {
      touch.mode = mode === 'sticks' ? 'sticks' : 'tap';
      touch.point = null;
      releaseAll();
    },
    /** Entfernt alle Listener und das Touch-DOM. */
    dispose() {
      disposed = true;
      for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
      listeners.length = 0;
      if (touch.root) touch.root.remove();
      touch.root = null;
    },
  };
}
