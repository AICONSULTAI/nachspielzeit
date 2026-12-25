// Verbindungen über PeerJS (Vermittlung über die öffentliche PeerJS-Cloud, nur wenn benutzt).
// Gastgeber: createRemote. Handys als Controller (pad.html) und Mitspieler mit eigenem Bild teilen sich vier Plätze.
// Mitspieler: createLink. Gastgeber-Peer-ID: kettenreaktion-<CODE>. Alles Empfangene wird geprüft.

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0, O, 1, I
export const CODE_LENGTH = 5;
export const SLOTS = 4;
export const PAD_SILENCE_MS = 4000;     // danach gilt ein Handy als getrennt
const SLOT_RESERVE_MS = 60000;          // Platz bleibt so lange für dasselbe Handy frei
const STATE_EVERY_MS = 500;             // Rückmeldung an die Handys (Herzschlag)
const OPEN_TIMEOUT_MS = 12000;
const PEER_PREFIX = 'kettenreaktion-';
export const UNLIMITED = 99;
const PEER_TRIES = 8;
const MAX_IN_BYTES = 2048;              // größer schickt kein Mitspieler
const MAX_HOST_BYTES = 20000;
const MAX_MSGS_PER_SEC = 150;           // Eingaben kommen 30 Mal pro Sekunde und bei jedem Tastendruck sofort
const SNAP_CHANNEL = 101;               // feste Kanalnummer, beide Seiten legen ihn selbst an
const SNAP_BACKLOG = 32 * 1024;         // staut sich mehr, fallen Stände weg (Ereignisse nie)
const LINK_SILENCE_MS = 5000;
const LINK_GIVE_UP_MS = 20000;
const LINK_AWAY_MS = 180000;            // Gastgeber hat sein Handy kurz weggelegt: länger warten
const VIEW_PREFIX = 'ketten-view-';

export const MSG = {
  noRtc: 'Handy-Steuerung ist hier nicht verfügbar, weil WebRTC blockiert ist. Öffne das Spiel in einem eigenen Browserfenster.',
  noBroker: 'Der Vermittlungsserver ist nicht erreichbar. Prüfe die Internetverbindung und versuche es noch einmal.',
  noLib: 'Die Verbindungsbibliothek konnte nicht geladen werden.',
  timeout: 'Der Vermittlungsserver antwortet nicht. Versuche es noch einmal.',
  noRoom: 'Unter diesem Code ist kein Spiel offen. Prüfe den Code beim Gastgeber.',
  noPath: 'Das Spiel ist gefunden, aber die beiden Geräte erreichen sich nicht. Geht zusammen ins selbe WLAN und versucht es noch einmal.',
  full: 'Der Raum ist voll. Mehr als vier Geräte können nicht mitspielen.',
  gone: 'Der Gastgeber hat das Spiel geschlossen.',
  lost: 'Die Verbindung zum Gastgeber ist abgerissen.',
  noJoinRtc: 'Mitspielen ist hier nicht möglich, weil WebRTC blockiert ist. Öffne das Spiel in einem eigenen Browserfenster.',
};

/** Zufälliger Code aus CODE_ALPHABET. rand liefert Zahlen in [0, 1). */
export function generateCode(rand = defaultRand) {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return s;
}
function defaultRand() {
  try {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
  } catch (_) {
    return Math.random();
  }
}

export function isValidCode(code) {
  return typeof code === 'string' && code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

/** Eingabe vom Nutzer: Leerzeichen weg, Großbuchstaben. Gibt den Code oder null zurück. */
export function normalizeCode(str) {
  const s = String(str == null ? '' : str).toUpperCase().replace(/\s+/g, '');
  return isValidCode(s) ? s : null;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Prüft eine Eingabe vom Handy: { t:'in', mx, my, aim, autoAim, fire, mine }.
 * Gibt eine saubere Input-Form zurück oder null, wenn die Nachricht nicht passt.
 */
export function validatePadMessage(msg) {
  if (!msg || typeof msg !== 'object' || msg.t !== 'in') return null;
  const { mx, my, aim, autoAim, fire, mine } = msg;
  if (!isNum(mx) || !isNum(my)) return null;
  if (aim !== null && aim !== undefined && !isNum(aim)) return null;
  if (typeof autoAim !== 'boolean' || typeof fire !== 'boolean' || typeof mine !== 'boolean') return null;
  let x = Math.max(-1, Math.min(1, mx));
  let y = Math.max(-1, Math.min(1, my));
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  const a = aim === null || aim === undefined ? null : wrapAngle(aim);
  return { mx: x, my: y, aim: a, autoAim, fire, mine };
}

/** Nummer der Eingabe und Zähler für Schuss- und Minendruck (überstehen verlorene Pakete). */
export function readInputMeta(msg) {
  const int = (v) => (Number.isInteger(v) && v >= 0 && v < 1e9 ? v : null);
  const n = int(msg?.n), fc = int(msg?.fc), mc = int(msg?.mc);
  return n === null || fc === null || mc === null ? null : { n, fc, mc };
}

/** Zustand für das Handy: { seat, color, lives, alive }; lives 0..10, 99 = unbegrenzt. */
export function normalizeState(s = {}) {
  const seat = Number.isInteger(s.seat) && s.seat >= 0 && s.seat < SLOTS ? s.seat : null;
  const color = typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : null;
  // 99 bedeutet unbegrenzte Leben (Infinity wird dazu)
  const lives = s.lives === Infinity ? UNLIMITED : isNum(s.lives) ? Math.max(0, Math.min(UNLIMITED, Math.round(s.lives))) : 0;
  // hits: eigene Abschüsse, damit der Controller beim Treffer vibriert
  return { seat, color, lives, alive: s.alive === true, hits: isNum(s.hits) ? Math.max(0, Math.min(9999, Math.round(s.hits))) : 0 };
}

let peerJsPromise = null;
function loadPeerJs() {
  if (typeof window === 'undefined') return Promise.reject(new Error(MSG.noLib));
  if (window.Peer) return Promise.resolve();
  if (peerJsPromise) return peerJsPromise;
  peerJsPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href;
    s.async = true;
    s.onload = () => (window.Peer ? resolve() : reject(new Error(MSG.noLib)));
    s.onerror = () => {
      peerJsPromise = null;
      reject(new Error(MSG.noLib));
    };
    document.head.appendChild(s);
  });
  return peerJsPromise;
}

/** Höchstens max Nachrichten je Sekunde, der Rest fällt weg. */
export function createRateLimiter(max = MAX_MSGS_PER_SEC, now = () => Date.now()) {
  let start = -Infinity;
  let count = 0;
  return () => {
    const t = now();
    if (t - start >= 1000) { start = t; count = 0; }
    return ++count <= max;
  };
}

// Zu große Pakete verwerfen, bevor PeerJS sie auspackt
function capSize(conn, max) {
  const dc = conn.dataChannel;
  const orig = dc?.onmessage;
  if (!orig) return;
  dc.onmessage = (e) => {
    if ((e.data?.byteLength ?? e.data?.length ?? 0) > max) return;
    orig.call(dc, e);
  };
}

// Zweiter Kanal ohne Reihenfolge und ohne Wiederholung für die Spielstände. Geht das nicht, bleibt der Hauptkanal.
function snapChannel(conn) {
  try {
    return conn.peerConnection.createDataChannel('snap', { negotiated: true, id: SNAP_CHANNEL, ordered: false, maxRetransmits: 0 });
  } catch (_) {
    return null;
  }
}

/**
 * createRemote({ onChange, onMessage }) → { open, close, sendState, send, sendSnap, release, pads, code }
 * pads: 4 Plätze, je null oder { id, connected, input, view, kind, session }. input ist die validierte Eingabe oder null.
 * ack: { n, at } letzte Eingabe und wann sie ankam; taps: { fire, mine } neue Drücke, die der Spieltakt noch abholen muss.
 * view: Mitspieler mit eigenem Bild (kind 'phone' | 'pc'). onMessage(slot, msg) bekommt deren übrige Bitten.
 * sendState(slot, { seat, color, lives, alive, hits }) meldet dem Handy den Zustand (kommt alle 0.5 s wieder).
 */
export function createRemote({ onChange = () => {}, onMessage = () => {} } = {}) {
  const pads = [null, null, null, null];           // öffentlich: null | { id, connected, input, view, kind, session }
  const conns = [null, null, null, null];
  const snaps = [null, null, null, null];          // Spielstand-Kanäle der Mitspieler
  let sessions = 0;
  const asks = [null, null, null, null];
  const lastSeen = [0, 0, 0, 0];
  const reservedAt = [0, 0, 0, 0];
  const states = [0, 1, 2, 3].map(() => normalizeState({}));
  let peer = null;
  let hostCode = null;
  let opening = null;
  let timers = [];
  let closed = false;
  const notify = () => { try { onChange(); } catch (_) { /* Anzeige darf nicht stören */ } };

  function sendTo(i) {
    const c = conns[i];
    if (!c || !c.open) return;
    try { c.send({ t: 'st', ...states[i] }); } catch (_) { /* Verbindung ist gerade weg */ }
  }

  function slotOf(peerId) {
    return pads.findIndex((p) => p && p.id === peerId);
  }
  function freeSlot() {
    const now = Date.now();
    for (let i = 0; i < SLOTS; i++) {
      if (!pads[i]) return i;
      if (!pads[i].connected && !conns[i] && now - reservedAt[i] > SLOT_RESERVE_MS) {
        pads[i] = null;
        return i;
      }
    }
    return -1;
  }

  const joinUrl = (code) => new URL('index.html#raum-' + code, location.href);
  const info = (code) => ({ code, url: new URL('pad.html#' + code, location.href), joinUrl: joinUrl(code) });

  function onConnection(conn) {
    if (closed) { safeClose(conn); return; }
    if (conn.open) attach(conn);
    else conn.on('open', () => attach(conn));
  }

  function attach(conn) {
    if (closed) { safeClose(conn); return; }
    let i = slotOf(conn.peer);
    if (i < 0) {
      i = freeSlot();
      if (i < 0) {                                  // mehr als vier Geräte: abweisen
        if (conn.metadata?.view === true) {
          try { conn.send({ t: 'full' }); } catch (_) { /* egal */ }
          setTimeout(() => safeClose(conn), 500);
        } else safeClose(conn);
        return;
      }
      pads[i] = { id: conn.peer, connected: false, input: null };
    }
    if (conns[i] && conns[i] !== conn) safeClose(conns[i]);
    conns[i] = conn;
    const view = conn.metadata?.view === true;
    pads[i].view = view;
    pads[i].kind = view ? (conn.metadata.kind === 'phone' ? 'phone' : 'pc') : null;
    pads[i].session = ++sessions;
    pads[i].ack = null;
    pads[i].counts = null;
    pads[i].taps = { fire: false, mine: false };
    const ch = snaps[i] = view ? snapChannel(conn) : null;
    capSize(conn, MAX_IN_BYTES);
    const allowed = createRateLimiter();
    asks[i] = createRateLimiter(20);               // Bitten (Pause, bereit) sind selten
    if (ch) {
      ch.onmessage = (e) => {
        if (conns[i] !== conn || typeof e.data !== 'string' || e.data.length > MAX_IN_BYTES || !allowed()) return;
        let d;
        try { d = JSON.parse(e.data); } catch (_) { return; }
        if (d?.t === 'in') onData(i, conn, d);
      };
    }
    reservedAt[i] = Date.now();
    lastSeen[i] = Date.now();
    if (pads[i].connected) notify(); else setConnected(i, true);
    conn.on('data', (d) => { if (allowed()) onData(i, conn, d); });
    const gone = () => {
      if (conns[i] !== conn) return;
      conns[i] = null;
      snaps[i] = null;
      reservedAt[i] = Date.now();
      setConnected(i, false);
    };
    conn.on('close', gone);
    conn.on('error', gone);
    sendTo(i);
  }

  function onData(i, conn, d) {
    if (closed || conns[i] !== conn || !pads[i]) return;
    const inp = validatePadMessage(d);
    if (!inp) {                                    // unbekannte oder kaputte Nachricht: ignorieren
      if (pads[i].view && d && typeof d === 'object' && typeof d.t === 'string' && asks[i]()) onMessage(i, d);
      return;
    }
    lastSeen[i] = Date.now();
    const p = pads[i], meta = p.view ? readInputMeta(d) : null;
    if (meta) {
      if (p.ack && meta.n <= p.ack.n) return;      // überholt
      p.ack = { n: meta.n, at: performance.now() };
      if (p.counts) {
        if (meta.fc > p.counts.fc) p.taps.fire = true;
        if (meta.mc > p.counts.mc) p.taps.mine = true;
      }
      p.counts = meta;
    }
    p.input = inp;
    if (!pads[i].connected) setConnected(i, true);
  }

  function setConnected(i, on) {
    if (!pads[i]) return;
    if (pads[i].connected === on) return;
    pads[i].connected = on;
    if (!on) pads[i].input = null;
    notify();
  }

  function checkSilence() {
    const now = Date.now();
    for (let i = 0; i < SLOTS; i++) {
      if (pads[i] && pads[i].connected && now - lastSeen[i] > PAD_SILENCE_MS) {
        setConnected(i, false);
      }
    }
  }
  function heartbeat() {
    for (let i = 0; i < SLOTS; i++) sendTo(i);
  }

  function safeClose(c) {
    try { c && c.close(); } catch (_) { /* schon zu */ }
  }

  function createHostPeer(code) {
    return new Promise((resolve, reject) => {
      let p;
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        try { p && p.destroy(); } catch (_) { /* ignore */ }
        reject(new Error(MSG.timeout));
      }, OPEN_TIMEOUT_MS);
      try {
        p = new window.Peer(PEER_PREFIX + code);
      } catch (_) {
        clearTimeout(timer);
        reject(new Error(MSG.noBroker));
        return;
      }
      p.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(p);
      });
      p.on('error', (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { p.destroy(); } catch (_) { /* ignore */ }
        const type = err && err.type;
        if (type === 'unavailable-id') reject(Object.assign(new Error('taken'), { taken: true }));
        else if (type === 'browser-incompatible') reject(new Error(MSG.noRtc));
        else reject(new Error(MSG.noBroker));
      });
    });
  }

  async function doOpen() {
    if (typeof RTCPeerConnection !== 'function') throw new Error(MSG.noRtc);
    await loadPeerJs();
    let lastErr = null;
    for (let attempt = 0; attempt < PEER_TRIES; attempt++) {
      const code = generateCode();
      try {
        const p = await createHostPeer(code);
        if (closed) { try { p.destroy(); } catch (_) { /* ignore */ } throw new Error(MSG.noBroker); }
        peer = p;
        hostCode = code;
        p.on('connection', onConnection);
        p.on('disconnected', () => {
          if (!closed && peer === p) {
            timers.push(setTimeout(() => { try { if (!closed) p.reconnect(); } catch (_) { /* ignore */ } }, 2000));
          }
        });
        timers.push(setInterval(checkSilence, 500));
        timers.push(setInterval(heartbeat, STATE_EVERY_MS));
        return info(code);
      } catch (err) {
        lastErr = err;
        if (!err || !err.taken) throw err;
      }
    }
    throw lastErr || new Error(MSG.noBroker);
  }

  return {
    /** Öffnet die Host-Verbindung. Resolve mit { code, url (Controller), joinUrl (eigenes Bild) }. */
    open() {
      if (peer && hostCode) return Promise.resolve(info(hostCode));
      if (!opening) {
        closed = false;
        opening = doOpen().finally(() => { opening = null; });
      }
      return opening;
    },
    /** Schließt alle Handys und den Host. */
    close() {
      closed = true;
      for (const t of timers) { clearTimeout(t); clearInterval(t); }
      timers = [];
      for (let i = 0; i < SLOTS; i++) {
        if (pads[i]?.view) this.send(i, { t: 'gone' });
        safeClose(conns[i]);
        conns[i] = null;
        snaps[i] = null;
        pads[i] = null;
      }
      if (peer) { try { peer.destroy(); } catch (_) { /* ignore */ } }
      peer = null;
      hostCode = null;
      notify();
    },
    /** Zustand eines Handys setzen: seat (0..3 oder null), color ('#rrggbb'), lives, alive. */
    sendState(slot, state) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= SLOTS) return;
      states[slot] = normalizeState(state);
      sendTo(slot);
    },
    /** Nachricht an einen Mitspieler, zuverlässig und in Reihenfolge. */
    send(slot, msg) {
      const c = conns[slot];
      if (!c || !c.open || !pads[slot]?.view) return false;
      try { c.send(msg); return true; } catch (_) { return false; }
    },
    /** Spielstand: unzuverlässig, bei Stau einfach auslassen. */
    sendSnap(slot, msg) {
      if (!conns[slot]?.open || !pads[slot]?.view) return false;
      const ch = snaps[slot];
      try {
        if (ch && ch.readyState === 'open') {
          if (ch.bufferedAmount > SNAP_BACKLOG) return false;
          ch.send(JSON.stringify(msg));
          return true;
        }
        if ((conns[slot].dataChannel?.bufferedAmount || 0) > SNAP_BACKLOG) return false;
        conns[slot].send(msg);
        return true;
      } catch (_) { return false; }
    },
    /** Zurück im Vordergrund: Vermittlung wieder aufnehmen, falls sie weg ist. */
    wake() { try { if (peer?.disconnected && !peer.destroyed) peer.reconnect(); } catch (_) { /* ignore */ } },
    /** Mitspieler geht: Platz sofort freigeben. */
    release(slot) {
      const c = conns[slot];
      conns[slot] = null;
      snaps[slot] = null;
      pads[slot] = null;
      safeClose(c);
      notify();
    },
    get pads() { return pads; },
    get code() { return hostCode; },
  };
}

/* ---------- Mitspieler: Verbindung zum Gastgeber ---------- */
function viewId() {
  const make = () => VIEW_PREFIX + Array.from({ length: 12 }, () => CODE_ALPHABET[Math.floor(defaultRand() * CODE_ALPHABET.length)]).join('');
  try {
    let id = sessionStorage.getItem('kettenreaktion-view-id');
    if (!id) sessionStorage.setItem('kettenreaktion-view-id', id = make());
    return id;                                     // gleiche Nummer nach Neuladen: gleicher Platz
  } catch (_) {
    return make();
  }
}
function forgetViewId() {
  try { sessionStorage.removeItem('kettenreaktion-view-id'); } catch (_) { /* ohne Speicher */ }
}

/**
 * createLink({ code, kind, onMessage, onStatus }) → { send(msg), sendFast(msg), close(), suspend(), wake(), away }
 * close(): bewusst verlassen (Platz wird frei). suspend(): Seite geht zu, der Platz wartet auf die Rückkehr.
 * onStatus('open') | ('lost') | ('error', deutsche Meldung). Nach 'error' ist die Verbindung zu.
 * Spielstände und alle anderen Nachrichten landen ungeprüft bei onMessage.
 */
export function createLink({ code, kind, onMessage = () => {}, onStatus = () => {} }) {
  let peer = null, conn = null, timer = null, retry = null;
  let fast = null, away = false, reached = false;
  let closed = false, everOpen = false, lastHost = 0, lostSince = Date.now(), misses = 0, taken = 0;

  function fail(text) {
    if (closed) return;
    stop();
    onStatus('error', text);
  }
  function stop() {
    closed = true;
    clearInterval(timer);
    clearTimeout(retry);
    try { peer?.destroy(); } catch (_) { /* ignore */ }
    conn = null;
  }
  function drop(c) {
    if (closed || conn !== c) return;
    conn = fast = null;
    try { c.close(); } catch (_) { /* schon zu */ }
    if (lostSince === null) { lostSince = Date.now(); onStatus('lost'); }
    later(1000);
  }
  function later(ms) {
    clearTimeout(retry);
    if (!closed) retry = setTimeout(connect, ms);
  }
  function receive(d) {
    if (closed || !d || typeof d !== 'object') return;
    lastHost = Date.now();
    if (d.t === 'gone') fail(MSG.gone);
    else if (d.t === 'full') fail(MSG.full);
    else onMessage(d);
  }
  function connect() {
    if (closed || !peer || peer.destroyed) return;
    if (peer.disconnected) { try { peer.reconnect(); } catch (_) { /* ignore */ } later(1500); return; }
    let c;
    try {
      c = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json', metadata: { view: true, kind } });
    } catch (_) { later(2000); return; }
    conn = c;
    lastHost = Date.now() + 3000;                  // Aufbau darf etwas dauern
    c.on('open', () => {
      if (closed || conn !== c) return;
      everOpen = true;
      lostSince = null;
      lastHost = Date.now();
      capSize(c, MAX_HOST_BYTES);
      const ch = fast = snapChannel(c);
      if (ch) {
        ch.onmessage = (e) => {
          if (conn !== c || typeof e.data !== 'string' || e.data.length > MAX_HOST_BYTES) return;
          let d;
          try { d = JSON.parse(e.data); } catch (_) { return; }
          receive(d);
        };
      }
      onStatus('open');
    });
    c.on('data', (d) => { if (conn === c) receive(d); });
    c.on('close', () => drop(c));
    c.on('error', () => drop(c));
  }
  function startPeer(id) {
    try { peer = new window.Peer(id); } catch (_) { fail(MSG.noJoinRtc); return; }
    peer.on('open', () => { reached = true; if (!conn) connect(); });
    peer.on('error', (err) => {
      const type = err && err.type;
      if (closed) return;
      if (type === 'unavailable-id') {
        // Nach dem Neuladen hängt die alte Sitzung kurz nach: erst noch einmal dieselbe Nummer versuchen
        try { peer.destroy(); } catch (_) { /* ignore */ }
        if (++taken > 2) forgetViewId();
        retry = setTimeout(() => startPeer(viewId()), 1500);
      } else if (type === 'browser-incompatible') fail(MSG.noJoinRtc);
      else if (type === 'peer-unavailable') {
        conn = null;
        if (!everOpen && ++misses >= 2) fail(MSG.noRoom);
        else later(1500);
      } else { conn = null; later(2500); }
    });
  }

  (async () => {
    if (typeof RTCPeerConnection !== 'function') { fail(MSG.noJoinRtc); return; }
    try { await loadPeerJs(); } catch (err) { fail(err.message); return; }
    if (closed) return;
    startPeer(viewId());
    timer = setInterval(() => {
      if (conn && lostSince === null && Date.now() - lastHost > LINK_SILENCE_MS) drop(conn);
      // Aufbau hängt: neu versuchen
      else if (conn && lostSince !== null && Date.now() - lastHost > LINK_SILENCE_MS) { const c = conn; conn = null; try { c.close(); } catch (_) { /* ignore */ } later(500); }
      if (lostSince !== null && Date.now() - lostSince > (away ? LINK_AWAY_MS : LINK_GIVE_UP_MS)) fail(everOpen ? MSG.lost : misses ? MSG.noRoom : reached ? MSG.noPath : MSG.noBroker);
    }, 500);
  })();

  return {
    send(msg) {
      if (closed || !conn?.open) return false;
      try { conn.send(msg); return true; } catch (_) { return false; }
    },
    /** Eingaben: ohne Wiederholung, damit ein verlorenes Paket die nächsten nicht aufhält. */
    sendFast(msg) {
      if (!closed && conn?.open && fast?.readyState === 'open') {
        if (fast.bufferedAmount > 4096) return false;
        try { fast.send(JSON.stringify(msg)); return true; } catch (_) { /* dann über den Hauptkanal */ }
      }
      return this.send(msg);
    },
    /** Der Gastgeber hat sich abgemeldet, kommt aber wieder. */
    set away(v) { away = !!v; },
    /** Zurück im Vordergrund: nicht erst auf die Zeitüberschreitung warten. */
    wake() {
      if (closed) return;
      if (conn && lostSince === null && Date.now() - lastHost > 1500) drop(conn);
      else if (!conn) later(100);
    },
    close() {
      if (closed) return;
      this.send({ t: 'bye' });
      forgetViewId();
      closed = true;
      clearInterval(timer);
      clearTimeout(retry);
      const p = peer;
      setTimeout(() => { try { p?.destroy(); } catch (_) { /* ignore */ } }, 300);
    },
    suspend() { if (!closed) stop(); },
  };
}
