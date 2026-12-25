// Tests für die reinen Teile von input.js, remote.js und audio.js (ohne DOM).
// Start: node --test tests/input.test.mjs
import { test, describe, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  radialDeadzone, angleBetween, vectorFromKeys, risingEdge, gamepadState, createInput, DEVICES, DEADZONE,
} from '../docs/js/input.js';
import {
  generateCode, isValidCode, normalizeCode, validatePadMessage, normalizeState, createRemote, CODE_ALPHABET,
  CODE_LENGTH, PAD_SILENCE_MS, MSG,
} from '../docs/js/remote.js';
import { createAudio, midiOf } from '../docs/js/audio.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

describe('Totzone und Winkel', () => {
  test('Totzone ist 0.18 und Werte darunter werden null', () => {
    assert.equal(DEADZONE, 0.18);
    assert.deepEqual(radialDeadzone(0.1, 0.1), { x: 0, y: 0 });
    assert.deepEqual(radialDeadzone(0, 0.17), { x: 0, y: 0 });
  });
  test('Werte darüber werden linear neu skaliert, Richtung bleibt', () => {
    const r = radialDeadzone(0.59, 0);
    near(r.x, 0.5);
    near(r.y, 0);
    const d = radialDeadzone(0.3, 0.4);            // Betrag 0.5
    near(d.x / d.y, 0.75);
    near(Math.hypot(d.x, d.y), (0.5 - 0.18) / 0.82);
  });
  test('volle Auslenkung bleibt 1 und Überschuss wird begrenzt', () => {
    const r = radialDeadzone(1, 0);
    near(r.x, 1);
    const big = radialDeadzone(3, 4);
    near(Math.hypot(big.x, big.y), 1);
  });
  test('NaN und unendlich werden null', () => {
    assert.deepEqual(radialDeadzone(NaN, 0.5), { x: 0, y: 0 });
    assert.deepEqual(radialDeadzone(Infinity, 0), { x: 0, y: 0 });
  });
  test('Winkel: rechts 0, unten π/2 (Bildschirm-y nach unten)', () => {
    near(angleBetween(0, 0, 1, 0), 0);
    near(angleBetween(0, 0, 0, 1), Math.PI / 2);
    near(angleBetween(5, 5, 4, 5), Math.PI);
  });
});

describe('Tasten und Flanken', () => {
  test('diagonal wird auf Länge 1 normiert', () => {
    const v = vectorFromKeys({ left: true, up: true });
    near(Math.hypot(v.mx, v.my), 1);
    near(v.mx, -Math.SQRT1_2);
    near(v.my, -Math.SQRT1_2);
  });
  test('ohne Taste steht alles still, gegenläufige Tasten heben sich auf', () => {
    assert.deepEqual(vectorFromKeys({}), { mx: 0, my: 0 });
    assert.deepEqual(vectorFromKeys({ left: true, right: true }), { mx: 0, my: 0 });
  });
  test('Flanke nur beim Übergang von aus auf an', () => {
    assert.equal(risingEdge(false, true), true);
    assert.equal(risingEdge(true, true), false);
    assert.equal(risingEdge(true, false), false);
    assert.equal(risingEdge(undefined, false), false);
  });
});

describe('Gamepad (Standard-Mapping)', () => {
  const pad = (axes = [0, 0, 0, 0], pressed = []) => ({
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  });
  test('linker Stick fährt mit Totzone', () => {
    const s = gamepadState(pad([0.1, 0, 0, 0]));
    assert.equal(s.mx, 0);
    const t = gamepadState(pad([0, 1, 0, 0]));
    near(t.my, 1);
    assert.equal(t.mx, 0);
  });
  test('rechter Stick zielt, losgelassen heißt autoAim', () => {
    const idle = gamepadState(pad());
    assert.equal(idle.aim, null);
    assert.equal(idle.autoAim, true);
    const aimed = gamepadState(pad([0, 0, 1, 0]));
    near(aimed.aim, 0);
    assert.equal(aimed.autoAim, false);
    near(gamepadState(pad([0, 0, 0, 1])).aim, Math.PI / 2);
  });
  test('RT oder A schießt, LT oder B legt Mine, Start pausiert', () => {
    assert.equal(gamepadState(pad([], [7])).fire, true);
    assert.equal(gamepadState(pad([], [0])).fire, true);
    assert.equal(gamepadState(pad([], [6])).mine, true);
    assert.equal(gamepadState(pad([], [1])).mine, true);
    assert.equal(gamepadState(pad([], [9])).pause, true);
    assert.equal(gamepadState(pad()).fire, false);
  });
  test('Steuerkreuz ersetzt den linken Stick, wenn der Stick ruht', () => {
    const s = gamepadState(pad([0, 0, 0, 0], [15]));
    near(s.mx, 1);
    assert.equal(s.my, 0);
  });
});

describe('Handy-Eingabe prüfen', () => {
  const ok = { t: 'in', mx: 0.2, my: -0.4, aim: 1, autoAim: false, fire: true, mine: false };
  test('gültige Nachricht kommt sauber heraus', () => {
    const v = validatePadMessage(ok);
    assert.deepEqual(v, { mx: 0.2, my: -0.4, aim: 1, autoAim: false, fire: true, mine: false });
  });
  test('Zahlen werden begrenzt, Winkel umgebrochen', () => {
    const v = validatePadMessage({ ...ok, mx: 9, my: -9, aim: 4 * Math.PI + 0.5 });
    near(Math.hypot(v.mx, v.my), 1);
    near(v.aim, 0.5, 1e-9);
  });
  test('kein Zielwinkel ist erlaubt', () => {
    assert.equal(validatePadMessage({ ...ok, aim: null, autoAim: true }).aim, null);
  });
  test('ungültige Nachrichten werden verworfen', () => {
    assert.equal(validatePadMessage(null), null);
    assert.equal(validatePadMessage('in'), null);
    assert.equal(validatePadMessage({ ...ok, t: 'hi' }), null);
    assert.equal(validatePadMessage({ ...ok, mx: NaN }), null);
    assert.equal(validatePadMessage({ ...ok, my: '0.5' }), null);
    assert.equal(validatePadMessage({ ...ok, aim: Infinity }), null);
    assert.equal(validatePadMessage({ ...ok, aim: 'links' }), null);
    assert.equal(validatePadMessage({ ...ok, fire: 1 }), null);
    assert.equal(validatePadMessage({ ...ok, mine: 'ja' }), null);
    assert.equal(validatePadMessage({ ...ok, autoAim: undefined }), null);
  });
  test('Zustand für das Handy wird neutral begrenzt', () => {
    assert.deepEqual(normalizeState({ seat: 9, color: 'rot', lives: 150, alive: 'ja' }),
      { seat: null, color: null, lives: 99, alive: false, hits: 0 });
    assert.equal(normalizeState({ lives: Infinity }).lives, 99);
    assert.equal(normalizeState({ lives: 12 }).lives, 12);
    assert.deepEqual(normalizeState({ seat: 2, color: '#63d2ff', lives: 3.4, alive: true, hits: 7 }),
      { seat: 2, color: '#63d2ff', lives: 3, alive: true, hits: 7 });
  });
});

describe('Code erzeugen', () => {
  test('Alphabet ohne 0, O, 1, I', () => {
    for (const c of '01OI') assert.ok(!CODE_ALPHABET.includes(c), c);
    assert.equal(CODE_ALPHABET.length, 32);
  });
  test('Code hat fünf Zeichen aus dem Alphabet', () => {
    let n = 0;
    const code = generateCode(() => (n++ * 0.37) % 1);
    assert.equal(code.length, CODE_LENGTH);
    assert.ok(isValidCode(code));
  });
  test('Grenzwerte des Zufalls bleiben im Alphabet', () => {
    assert.equal(generateCode(() => 0), 'AAAAA');
    assert.ok(isValidCode(generateCode(() => 0.999999999)));
  });
  test('Eingabe wird normalisiert', () => {
    assert.equal(normalizeCode(' ab c2 d'), 'ABC2D');
    assert.equal(normalizeCode('ABC0D'), null);   // 0 ist kein Code-Zeichen
    assert.equal(normalizeCode('ABCD'), null);
    assert.equal(isValidCode('abcd2'), false);    // Kleinbuchstaben: erst normalisieren
  });
});

describe('Eingabe-Geräte ohne DOM', () => {
  const savedWindow = globalThis.window;
  const savedDocument = globalThis.document;
  let input;
  let joins;
  let pauses;

  function key(type, code, extra = {}) {
    const ev = new Event(type, { cancelable: true });
    ev.code = code;
    Object.assign(ev, extra);
    globalThis.window.dispatchEvent(ev);
    return ev;
  }

  before(() => {
    globalThis.window = new EventTarget();
    globalThis.document = Object.assign(new EventTarget(), { hidden: false });
    input = createInput({ screenToField: (x, y) => ({ x: x / 10, y: y / 10 }), getPlayer: (id) => (id === 0 ? { x: 1, y: 1 } : null) });
    joins = [];
    pauses = 0;
    input.onJoin((d) => joins.push(d));
    input.onPause(() => { pauses++; });
  });
  after(() => {
    input.dispose();
    globalThis.window = savedWindow;
    globalThis.document = savedDocument;
  });

  test('Gerätenamen und Beschriftungen', () => {
    assert.equal(DEVICES.phone2, 'phone2');
    const l = input.labels(DEVICES.arrows);
    assert.equal(l.fire, 'Enter');
    assert.equal(input.labels('phone0').name, 'Handy 1');
    assert.ok(input.labels('pad3').name.includes('4'));
  });

  test('Pfeiltasten fahren und zielen automatisch', () => {
    key('keydown', 'ArrowLeft');
    const i = input.read('arrows', 1);
    assert.equal(i.mx, -1);
    assert.equal(i.autoAim, true);
    assert.equal(i.aim, null);
    key('keyup', 'ArrowLeft');
    assert.equal(input.read('arrows', 1).mx, 0);
  });

  test('Tasten werden über KeyboardEvent.code erkannt, nicht über key', () => {
    key('keydown', 'KeyW', { key: 'z' });         // deutsche Tastatur: Taste "z" liefert code KeyW
    assert.equal(input.read('mouse', 0).my, -1);
    key('keyup', 'KeyW', { key: 'z' });
  });

  test('IJKL schießt mit O und legt Mine mit U', () => {
    key('keydown', 'KeyO');
    key('keydown', 'KeyU');
    const i = input.read('ijkl', 2);
    assert.equal(i.fire, true);
    assert.equal(i.mine, true);
    key('keyup', 'KeyO');
    key('keyup', 'KeyU');
  });

  test('ein Druck, der kürzer war als ein Bild, zählt genau einmal', () => {
    key('keydown', 'Space'); key('keyup', 'Space');
    assert.equal(input.read('mouse', 0).mine, false, 'außerhalb des Spiels nicht');
    input.setActive(true);
    for (const [dev, code, what] of [['mouse', 'Space', 'mine'], ['arrows', 'ShiftRight', 'mine'], ['arrows', 'Enter', 'fire'], ['ijkl', 'KeyU', 'mine'], ['ijkl', 'KeyO', 'fire']]) {
      input.read(dev, 0);
      key('keydown', code); key('keyup', code);
      assert.equal(input.read(dev, 0)[what], true, `${dev} ${what}`);
      assert.equal(input.read(dev, 0)[what], false, `${dev} ${what} danach`);
    }
    input.setActive(false);
  });

  test('Leertaste legt Mine bei der Maus', () => {
    key('keydown', 'Space');
    assert.equal(input.read('mouse', 0).mine, true);
    key('keyup', 'Space');
  });

  test('Blur lässt alle Tasten los', () => {
    key('keydown', 'ArrowUp');
    key('keydown', 'ShiftRight');
    assert.equal(input.read('arrows', 0).my, -1);
    globalThis.window.dispatchEvent(new Event('blur'));
    assert.equal(input.read('arrows', 0).my, 0);
    assert.equal(input.read('arrows', 0).mine, false);
  });

  test('preventDefault nur für Spieltasten und nur während des Spiels', () => {
    input.setActive(false);
    assert.equal(key('keydown', 'Space').defaultPrevented, false);
    key('keyup', 'Space');
    input.setActive(true);
    assert.equal(key('keydown', 'Space').defaultPrevented, true);
    assert.equal(key('keydown', 'KeyQ').defaultPrevented, false);
    key('keyup', 'Space');
    key('keyup', 'Space');
    input.setActive(false);
  });

  test('setActive(false) lässt gehaltene Tasten los', () => {
    input.setActive(true);
    key('keydown', 'KeyD');
    assert.equal(input.read('mouse', 0).mx, 1);
    input.setActive(false);
    assert.equal(input.read('mouse', 0).mx, 0);
    input.setActive(true);
    key('keyup', 'KeyD');
    input.setActive(false);
  });

  test('Beitritt nur in der Lobby und nur einmal pro Druck', () => {
    input.setLobby(false);
    key('keydown', 'Enter');
    key('keyup', 'Enter');
    assert.deepEqual(joins, []);
    input.setLobby(true);
    key('keydown', 'Enter');
    key('keydown', 'Enter', { repeat: true });    // Wiederholung zählt nicht
    key('keyup', 'Enter');
    key('keydown', 'KeyO');
    key('keyup', 'KeyO');
    assert.deepEqual(joins, ['arrows', 'ijkl']);
    input.setLobby(false);
  });

  test('Mausklick tritt nur auf dem Canvas oder einer data-join-surface-Fläche bei', () => {
    input.setLobby(true);
    const canvasTarget = { tagName: 'CANVAS', closest: () => null };
    const buttonTarget = { tagName: 'BUTTON', closest: () => null };
    const surfaceTarget = { tagName: 'DIV', closest: (sel) => (sel === '[data-join-surface]' ? {} : null) };
    const withProps = (ev, props) => {
      for (const [k, v] of Object.entries(props)) Object.defineProperty(ev, k, { value: v, configurable: true });
      return ev;
    };
    const click = (target, pointerType = 'mouse') => {
      globalThis.window.dispatchEvent(withProps(new Event('pointerdown', { cancelable: true }), { button: 0, pointerType, target }));
      globalThis.window.dispatchEvent(withProps(new Event('pointerup'), { button: 0, pointerType, target }));
    };
    const base = joins.length;
    click(buttonTarget);
    assert.equal(joins.length, base);
    click(canvasTarget);
    click(surfaceTarget);
    click(canvasTarget, 'touch');                 // Fingertipp zählt hier nicht als Maus
    assert.deepEqual(joins.slice(base), ['mouse', 'mouse']);
    input.setLobby(false);
  });

  test('Mausaim zeigt vom Spieler zur Maus im Feld', () => {
    const ev = new Event('pointermove');
    Object.assign(ev, { pointerType: 'mouse', clientX: 40, clientY: 10 });   // Feld (4, 1)
    globalThis.window.dispatchEvent(ev);
    const i = input.read('mouse', 0);                // Spieler bei (1, 1)
    near(i.aim, 0);
    assert.equal(i.autoAim, false);
    assert.equal(input.read('mouse', 3).aim, null); // kein Spieler
  });

  test('Pause über Start-Taste der Gamepads ist vorhanden', () => {
    assert.equal(typeof input.onPause, 'function');
    assert.equal(pauses, 0);
  });

  test('padsBlocked wird gesetzt, wenn getGamepads wirft', () => {
    const nav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { getGamepads() { throw new Error('blocked'); } },
    });
    try {
      input.poll();
      assert.equal(input.padsBlocked, true);
    } finally {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });
    }
    input.poll();
    assert.equal(input.padsBlocked, false);
  });

  test('Handy-Eingabe kommt aus dem angehängten Remote, Beitritt über die Feuertaste', () => {
    const remote = { pads: [null, null, null, null] };
    input.attachRemote(remote);
    input.setLobby(true);
    remote.pads[1] = { id: 'x', connected: true, input: { mx: 0.5, my: 0, aim: null, autoAim: true, fire: true, mine: false } };
    input.poll();
    assert.equal(joins.at(-1), 'phone1');
    input.poll();
    assert.equal(joins.filter((j) => j === 'phone1').length, 1);   // Halten zählt nicht als neuer Druck
    assert.equal(input.read('phone1', 1).mx, 0.5);
    remote.pads[1].connected = false;
    assert.equal(input.read('phone1', 1).mx, 0);
    input.attachRemote(null);
    input.setLobby(false);
  });
});

describe('Remote ohne WebRTC', () => {
  test('open() meldet klar auf Deutsch, dass WebRTC fehlt', async () => {
    const r = createRemote();
    await assert.rejects(r.open(), (err) => err.message === MSG.noRtc && /WebRTC/.test(err.message));
  });
});

describe('Remote mit gefälschter Verbindung', () => {
  class FakeEmitter {
    constructor() { this.h = {}; }
    on(t, f) { (this.h[t] ||= []).push(f); return this; }
    emit(t, ...a) { for (const f of this.h[t] || []) f(...a); }
  }
  class FakeConn extends FakeEmitter {
    constructor(peer) { super(); this.peer = peer; this.open = true; this.sent = []; this.closed = false; }
    send(m) { this.sent.push(m); }
    close() { if (this.closed) return; this.closed = true; this.open = false; this.emit('close'); }
  }
  class FakePeer extends FakeEmitter {
    static created = [];
    static rejectFirst = 0;                      // so viele erste Codes sind "vergeben"
    constructor(id) {
      super();
      this.id = id;
      this.destroyed = false;
      FakePeer.created.push(this);
      setTimeout(() => {
        if (FakePeer.rejectFirst > 0) {
          FakePeer.rejectFirst--;
          this.emit('error', { type: 'unavailable-id' });
        } else {
          this.emit('open', id);
        }
      }, 0);
    }
    destroy() { this.destroyed = true; }
    reconnect() {}
  }

  const savedWindow = globalThis.window;
  const savedRtc = globalThis.RTCPeerConnection;
  const savedLocation = globalThis.location;
  const hostPeer = () => FakePeer.created.at(-1);
  const padInput = (over = {}) => ({ t: 'in', mx: 0, my: 0, aim: null, autoAim: true, fire: false, mine: false, ...over });
  let remote;
  let changes = 0;
  let connA;
  let connB;

  before(() => {
    globalThis.window = { Peer: FakePeer };
    globalThis.RTCPeerConnection = class {};
    globalThis.location = { href: 'https://spiel.example/index.html' };
  });
  after(() => {
    globalThis.window = savedWindow;
    globalThis.RTCPeerConnection = savedRtc;
    globalThis.location = savedLocation;
  });

  test('open() liefert Code und Link, Host-ID ist kettenreaktion-CODE', async () => {
    FakePeer.created.length = 0;
    remote = createRemote({ onChange: () => changes++ });
    const info = await remote.open();
    assert.ok(isValidCode(info.code));
    assert.equal(info.url.href, `https://spiel.example/pad.html#${info.code}`);
    assert.equal(hostPeer().id, 'kettenreaktion-' + info.code);
    assert.ok(remote.pads.every((p) => p === null));
    assert.equal((await remote.open()).code, info.code);   // zweiter Aufruf: derselbe Code
    remote.close();
  });

  test('vergebener Code wird durch einen neuen ersetzt', async () => {
    FakePeer.created.length = 0;
    FakePeer.rejectFirst = 2;
    remote = createRemote();
    const info = await remote.open();
    assert.equal(FakePeer.created.length, 3);
    assert.equal(hostPeer().id, 'kettenreaktion-' + info.code);
    remote.close();
  });

  test('gültige Eingaben kommen an, kaputte werden ignoriert', async () => {
    FakePeer.created.length = 0;
    FakePeer.rejectFirst = 0;
    remote = createRemote({ onChange: () => changes++ });
    await remote.open();
    connA = new FakeConn('pad-A');
    hostPeer().emit('connection', connA);
    assert.equal(remote.pads[0].id, 'pad-A');
    assert.equal(remote.pads[0].connected, true);
    connA.emit('data', padInput({ mx: 0.3, my: 0.4 }));
    assert.equal(remote.pads[0].input.mx, 0.3);
    connA.emit('data', padInput({ mx: 'x' }));
    connA.emit('data', { hallo: 1 });
    connA.emit('data', padInput({ fire: 1 }));
    assert.equal(remote.pads[0].input.mx, 0.3);
    connA.emit('data', padInput({ mx: 7, my: 7, aim: 2 * Math.PI + 1 }));
    assert.ok(Math.hypot(remote.pads[0].input.mx, remote.pads[0].input.my) <= 1 + 1e-9);
    assert.ok(Math.abs(remote.pads[0].input.aim - 1) < 1e-9);
  });

  test('Zustand geht ans Handy zurück, mit Begrenzung', () => {
    const before = connA.sent.length;
    remote.sendState(0, { seat: 1, color: '#ff4d7d', lives: 42, alive: true });
    assert.deepEqual(connA.sent.at(-1), { t: 'st', seat: 1, color: '#ff4d7d', lives: 42, alive: true, hits: 0 });
    assert.ok(connA.sent.length > before);
  });

  test('bis zu vier Handys, das fünfte wird abgewiesen', () => {
    connB = new FakeConn('pad-B');
    const connC = new FakeConn('pad-C');
    const connD = new FakeConn('pad-D');
    for (const c of [connB, connC, connD]) hostPeer().emit('connection', c);
    assert.equal(remote.pads.filter((p) => p && p.connected).length, 4);
    const extra = new FakeConn('pad-E');
    hostPeer().emit('connection', extra);
    assert.equal(extra.closed, true);
    assert.equal(remote.pads.some((p) => p && p.id === 'pad-E'), false);
  });

  test('Handy kommt mit gleicher ID in seinen Platz zurück', () => {
    connA.close();
    assert.equal(remote.pads[0].connected, false);
    assert.equal(remote.pads[0].input, null);
    assert.equal(remote.pads[0].id, 'pad-A');          // Platz bleibt reserviert
    connA = new FakeConn('pad-A');
    hostPeer().emit('connection', connA);
    assert.equal(remote.pads[0].id, 'pad-A');
    assert.equal(remote.pads[0].connected, true);
  });

  test('nach 4 s ohne Eingabe gilt ein Handy als getrennt', async () => {
    connA.emit('data', padInput({ mx: 0.5 }));
    assert.equal(remote.pads[0].connected, true);
    await new Promise((r) => setTimeout(r, PAD_SILENCE_MS + 800));
    assert.equal(remote.pads[0].connected, false);
    assert.equal(remote.pads[0].input, null);
    assert.ok(changes > 0);
    // Eingabe wieder da: sofort verbunden, gleicher Platz
    connA.emit('data', padInput({ mx: 0.1 }));
    assert.equal(remote.pads[0].connected, true);
  });

  test('close() trennt alles und räumt auf', () => {
    remote.close();
    assert.ok(remote.pads.every((p) => p === null));
    assert.equal(remote.code, null);
    assert.equal(hostPeer().destroyed, true);
  });
});

describe('Audio ohne Browser', () => {
  test('Noten werden richtig umgerechnet', () => {
    assert.equal(midiOf('A4'), 69);
    assert.equal(midiOf('C5'), 72);
    assert.equal(midiOf('G#4'), 68);
    assert.equal(midiOf('Bb4'), 70);
    assert.throws(() => midiOf('H4'));
  });
  test('ohne AudioContext tut alles nichts und wirft nicht', () => {
    const a = createAudio();
    assert.equal(a.unlock(), false);
    a.setEnemies(['braun', 'schwarz']);
    a.handleEvents([{ type: 'fire', x: 3, y: 4, angle: 0, owner: { kind: 'p', id: 0 } }, { type: 'missionstart', index: 0 }]);
    a.lobby();
    a.jingle('clear');
    a.stop();
  });
});

describe('Mitspieler am eigenen Gerät', () => {
  const saved = [globalThis.window, globalThis.document];
  let input;
  const key = (type, code) => { const ev = new Event(type, { cancelable: true }); ev.code = code; globalThis.window.dispatchEvent(ev); };
  const pointer = (type, extra) => { globalThis.window.dispatchEvent(Object.assign(new Event(type), { pointerType: 'mouse' }, extra)); };

  before(() => {
    globalThis.window = new EventTarget();
    globalThis.document = Object.assign(new EventTarget(), { hidden: false });
    input = createInput({ screenToField: (x, y) => ({ x, y }), getPlayer: () => ({ x: 0, y: 0 }) });
    input.setActive(true);
  });
  after(() => { input.dispose(); [globalThis.window, globalThis.document] = saved; });

  test("'own' folgt dem, was zuletzt benutzt wurde", () => {
    pointer('pointermove', { clientX: 0, clientY: 0 });
    pointer('pointermove', { clientX: 0, clientY: 10 });
    key('keydown', 'KeyD');
    let i = input.read('own', 0);
    assert.equal(i.mx, 1);
    near(i.aim, Math.PI / 2);
    assert.equal(i.autoAim, false);
    key('keyup', 'KeyD');
    key('keydown', 'ArrowLeft');
    i = input.read('own', 0);
    assert.equal(i.mx, -1);
    assert.equal(i.aim, null);
    assert.equal(i.autoAim, true);
    key('keyup', 'ArrowLeft');
    pointer('pointerdown', { button: 0 });
    i = input.read('own', 0);
    assert.equal(i.fire, true);
    near(i.aim, Math.PI / 2);
  });

  test('Mitspieler heißen nach ihrem Gerät', () => {
    input.attachRemote({ pads: [{ view: true, kind: 'pc' }, { view: true, kind: 'phone' }, { view: false }, null] });
    assert.equal(input.labels('phone0').name, 'PC 1');
    assert.equal(input.labels('phone1').name, 'Handy 2');
    assert.equal(input.labels('phone2').name, 'Handy 3');
    input.attachRemote(null);
  });
});

describe('Zielrad am Handy', () => {
  const saved = [globalThis.window, globalThis.document];
  const R = { nszwheel: { offsetLeft: 738, offsetTop: 238, offsetWidth: 102 } };
  const node = () => ({ style: {}, classList: { toggle() {} }, setAttribute() {}, contains: () => false, remove() {}, appendChild: (n) => n,
    set className(c) { Object.assign(this, R[c.replace('-', '')]); } });
  const X = 738 + 51, Y = 238 + 51, tilt = 0.5;
  let input, box, player;
  const touch = (type, x, y, id = 1) => box.dispatchEvent(Object.assign(new Event('pointer' + type, { cancelable: true }), { pointerType: 'touch', pointerId: id, clientX: x, clientY: y }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  beforeEach(() => {
    globalThis.window = new EventTarget();
    globalThis.document = Object.assign(new EventTarget(), { hidden: false, getElementById: () => ({}), createElement: node });
    box = Object.assign(new EventTarget(), { clientWidth: 844, appendChild() {} });
    player = { x: 100, y: 100, aim: 1 };
    input = createInput({ screenToField: (x, y) => ({ x, y }), getPlayer: () => player, touchContainer: box, touchEnabled: true, tilt });
    input.setActive(true);
    input.setField(92, 734);
  });
  afterEach(() => { input.dispose(); [globalThis.window, globalThis.document] = saved; });

  test('Drehen zielt ohne Schuss, Loslassen schießt genau einmal', () => {
    touch('down', X, Y);
    assert.equal(input.read('touch', 0).aim, null, 'aufgelegt dreht noch nichts');
    assert.equal(input.pointerFor('touch', 0), null);
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8;
      touch('move', X + Math.cos(a) * 40, Y + Math.sin(a) * 40);
      const i = input.read('touch', 0);
      near(Math.cos(i.aim), Math.cos(Math.atan2(Math.sin(a) / tilt, Math.cos(a))));
      near(Math.sin(i.aim), Math.sin(Math.atan2(Math.sin(a) / tilt, Math.cos(a))));
      assert.equal(i.fire, false);
    }
    assert.deepEqual(input.pointerFor('touch', 0), { ray: true });
    touch('up', X, Y);
    assert.equal(input.read('touch', 0).fire, true);
    assert.equal(input.read('touch', 0).fire, false);
  });
  test('zurück zur Mitte und bloßes Auflegen schießen nicht', async () => {
    touch('down', X, Y); touch('move', X + 40, Y); touch('move', X + 3, Y); touch('up', X + 3, Y);
    assert.equal(input.read('touch', 0).fire, false);
    touch('down', X, Y); touch('move', X + 40, Y); touch('cancel', X + 40, Y);
    assert.equal(input.read('touch', 0).fire, false);
    touch('down', X, Y); await wait(450); touch('up', X, Y);
    assert.equal(input.read('touch', 0).fire, false);
  });
  test('Tippen schießt: überall geradeaus, auch am Rand und mit wackligem Daumen', () => {
    touch('down', X + 5, Y - 5); touch('up', X + 5, Y - 5);
    let i = input.read('touch', 0);
    assert.deepEqual([i.fire, i.aim, i.autoAim], [true, null, false]);
    for (let k = 0; k < 20; k++) input.read('touch', 0);
    touch('down', X, Y - 45); touch('move', X + 9, Y - 38); touch('up', X + 9, Y - 38);
    i = input.read('touch', 0);
    assert.equal(i.fire, true);
    assert.equal(i.aim, null);
  });
  test('neben dem Feld zählt der Weg des Daumens, nicht die Stelle', () => {
    touch('down', 800, 60);
    touch('move', 780, 60);
    near(Math.abs(input.read('touch', 0).aim), Math.PI);
    touch('up', 780, 60);
    assert.equal(input.read('touch', 0).fire, true);
  });
  test('Wegrollen beim Abheben ändert die Richtung nicht', async () => {
    touch('down', X, Y); touch('move', X + 40, Y); await wait(90);
    touch('move', X + 40, Y + 2); touch('up', X + 40, Y + 2);
    const i = input.read('touch', 0);
    assert.equal(i.fire, true);
    near(i.aim, 0);
  });
  test('links fahren und rechts zielen geht zugleich, ein Tipp aufs Feld schießt dorthin', () => {
    touch('down', 60, 300, 1); touch('move', 60, 200, 1);
    touch('down', X, Y, 2); touch('move', X + 40, Y, 2);
    let i = input.read('touch', 0);
    near(i.my, -1); near(i.aim, 0);
    touch('up', X + 40, Y, 2); touch('up', 60, 200, 1);
    input.read('touch', 0);
    for (let k = 0; k < 20; k++) input.read('touch', 0);
    touch('down', 500, 100, 3); touch('up', 500, 100, 3);
    i = input.read('touch', 0);
    assert.equal(i.fire, true); near(i.aim, 0);
    touch('down', 40, 300, 4); touch('up', 40, 300, 4);
    assert.equal(input.read('touch', 0).fire, false, 'links neben dem Feld wird nicht geschossen');
  });
});

describe('Mitspieler beim Gastgeber', () => {
  class FakeEmitter {
    constructor() { this.h = {}; }
    on(t, f) { (this.h[t] ||= []).push(f); return this; }
    emit(t, ...a) { for (const f of this.h[t] || []) f(...a); }
  }
  class FakeConn extends FakeEmitter {
    constructor(peer, metadata) { super(); this.peer = peer; this.metadata = metadata; this.open = true; this.sent = []; }
    send(m) { this.sent.push(m); }
    close() { if (!this.open) return; this.open = false; this.emit('close'); }
  }
  let host;
  class FakePeer extends FakeEmitter {
    constructor() { super(); host = this; setTimeout(() => this.emit('open'), 0); }
    destroy() {}
  }
  const saved = [globalThis.window, globalThis.RTCPeerConnection, globalThis.location];
  before(() => {
    globalThis.window = { Peer: FakePeer };
    globalThis.RTCPeerConnection = class {};
    globalThis.location = { href: 'https://spiel.example/unterordner/' };
  });
  after(() => { [globalThis.window, globalThis.RTCPeerConnection, globalThis.location] = saved; });

  test('eigener Link, eigene Kennzeichnung, Bitten und Platzfreigabe', async () => {
    const got = [];
    const remote = createRemote({ onMessage: (i, m) => got.push([i, m.t]) });
    const info = await remote.open();
    assert.equal(info.joinUrl.href, `https://spiel.example/unterordner/index.html#raum-${info.code}`);
    const view = new FakeConn('v1', { view: true, kind: 'phone' });
    const pad = new FakeConn('p1');
    host.emit('connection', view);
    host.emit('connection', pad);
    assert.deepEqual([remote.pads[0].view, remote.pads[0].kind, remote.pads[1].view], [true, 'phone', false]);
    view.emit('data', { t: 'pause', on: true });
    pad.emit('data', { t: 'pause', on: true });          // Controller dürfen nicht bitten
    assert.deepEqual(got, [[0, 'pause']]);
    assert.equal(remote.send(1, { t: 'lobby' }), false);  // Controller bekommen keinen Spielstand
    assert.equal(remote.sendSnap(0, { t: 's' }), true);
    for (let i = 0; i < 500; i++) view.emit('data', { t: 'pause', on: true });
    assert.ok(got.length <= 90, 'Flut wird gedrosselt');
    remote.release(0);
    assert.equal(remote.pads[0], null);
    remote.close();
  });

  test('Eingaben mit Nummer: Überholtes fällt weg, ein Druck übersteht verlorene Pakete', async () => {
    const remote = createRemote();
    await remote.open();
    try {
      const view = new FakeConn('v2', { view: true, kind: 'phone' });
      host.emit('connection', view);
      const send = (n, fc, more = {}) => view.emit('data', { t: 'in', n, mx: 0, my: 0, aim: 0, autoAim: false, fire: false, mine: false, fc, mc: 0, ...more });
      const pad = remote.pads[0];
      send(1, 4);
      assert.deepEqual(pad.taps, { fire: false, mine: false }, 'der erste Zählerstand ist nur der Anfang');
      send(3, 5, { mx: 1 });
      send(2, 4, { mx: -1 });                              // kommt zu spät
      assert.equal(pad.input.mx, 1);
      assert.equal(pad.ack.n, 3);
      assert.equal(pad.taps.fire, true);
      pad.taps.fire = false;
      send(6, 5);
      assert.equal(pad.taps.fire, false, 'derselbe Druck zählt nur einmal');
      send(9, 6, { mc: 1 });                               // 7 und 8 sind verloren gegangen
      assert.deepEqual(pad.taps, { fire: true, mine: true });
      const again = new FakeConn('v2', { view: true, kind: 'phone' });
      host.emit('connection', again);                      // nach dem Neuladen zählt das Gerät von vorn
      again.emit('data', { t: 'in', n: 1, mx: 0.5, my: 0, aim: 0, autoAim: false, fire: false, mine: false, fc: 0, mc: 0 });
      assert.equal(remote.pads[0].input.mx, 0.5);
      assert.deepEqual(remote.pads[0].taps, { fire: false, mine: false });
    } finally { remote.close(); }
  });
});
