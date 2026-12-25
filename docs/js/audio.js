// Audio: alles per WebAudio synthetisiert, keine Dateien.
// Stil: kleiner Spielzeug-Militärmarsch, trocken und knapp, leicht verschmitzt. Eigene Komposition in d-Moll.
// Trommel, Bass und das Marschthema laufen immer (32 Takte: Thema, Antwort, heller Mittelteil in F-Dur, Thema).
// Jeder lebende Feindtyp schaltet am Taktanfang seine eigene Stimme dazu.

const BPM = 115;                 // Marschtempo
const BPM_SCHWARZ = 120;         // Schwarz zieht leicht an
const BPM_LOBBY = 112;
const FIELD_W = 22;              // Spalten des Spielfelds (für die Stereoposition)
const MAX_VOICES = 14;           // gleichzeitige Effekte
const SFX_LEVEL = 2.1;           // Geräusche klar vor der Musik
const MUSIC_LEVEL = 0.7;
const LOBBY_LEVEL = 0.75;
const TYPES = ['braun', 'grau', 'tuerkis', 'gelb', 'rosa', 'gruen', 'violett', 'weiss', 'schwarz'];

/** Notenname (z. B. "C#4", "Bb3") → MIDI-Nummer. C4 = 60, A4 = 69. */
export function midiOf(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(String(name));
  if (!m) throw new Error('Ungültige Note: ' + name);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + acc;
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const panFor = (x) => (Number.isFinite(x) ? Math.max(-1, Math.min(1, (x / FIELD_W) * 2 - 1)) * 0.75 : 0);
const jit = (f) => f * (1 + (Math.random() - 0.5) * 0.05);

/** Stimme als Text: Takte, getrennt durch "|". "A4:2" = Note für 2 Sechzehntel, "r:n" = Pause. */
function phrase(text) {
  return text.split('|').map((bar, b) => {
    const arr = new Array(16).fill(null);
    let pos = 0;
    for (const tok of bar.trim().split(/\s+/)) {
      const [name, len] = tok.split(':');
      if (name !== 'r') arr[pos] = { m: midiOf(name), len: Number(len) };
      pos += Number(len);
    }
    if (pos !== 16) throw new Error('Takt ' + (b + 1) + ' hat ' + pos + ' Sechzehntel');
    return arr;
  });
}
// Pegel der Stimmen gegeneinander
const LEVEL = { braun: 0.9, grau: 1.8, tuerkis: 1.5, gelb: 1.7, rosa: 1.7, gruen: 1.1, violett: 1.1, weiss: 1.5, schwarz: 1 };
const notes = (s) => s.split(' ').map(midiOf);

// ----- Harmonie: Bass, Quinte, drei Mittelstimmen, tiefer Grundton -----
const chord = (bass, fifth, mid, low) => ({ bass: midiOf(bass), fifth: midiOf(fifth), mid: notes(mid), low: midiOf(low) });
const CHORDS = {
  Dm: chord('D2', 'A1', 'D4 F4 A4', 'D3'), Gm: chord('G2', 'D2', 'D4 G4 Bb4', 'G2'), A7: chord('A1', 'E2', 'C#4 G4 A4', 'A2'),
  Bb: chord('Bb1', 'F2', 'D4 F4 Bb4', 'Bb2'), Eh: chord('E2', 'Bb1', 'D4 E4 Bb4', 'E3'), F: chord('F2', 'C2', 'C4 F4 A4', 'F2'),
  C7: chord('C2', 'G2', 'C4 E4 Bb4', 'C3'), D7: chord('D2', 'A1', 'C4 F#4 A4', 'D3'),
};
const BARS = 32;
const SONG = `Dm Dm Gm A7 Dm Bb Eh A7  Dm Dm Gm A7 Dm Gm C7 C7
  F C7 F D7 Gm Bb Eh A7  Dm Dm Gm A7 Dm Bb Eh A7`.split(/\s+/).map((n) => CHORDS[n]);
// Basslauf am Ende jeder vierten Zeile, führt in den nächsten Takt
const WALK = { 3: 'G2 E2', 7: 'B1 C#2', 11: 'G2 E2', 15: 'D2 E2', 19: 'E2 F#2', 23: 'B1 C#2', 27: 'G2 E2', 31: 'B1 C#2' };
for (const k of Object.keys(WALK)) WALK[k] = notes(WALK[k]);

// ----- Das Marschthema -----
const THEME_A = `D4:3 r:1 D4:1 r:1 F4:2 A4:3 r:1 F4:2 r:2 | G4:2 F4:2 E4:2 D4:2 A4:4 r:4 |
  Bb4:3 r:1 A4:1 r:1 G4:2 D4:3 r:1 G4:2 r:2 | F4:2 E4:2 D4:2 C#4:2 E4:4 r:4 |
  D4:3 r:1 D4:1 r:1 F4:2 A4:3 r:1 D5:2 r:2 | C5:2 Bb4:2 A4:2 G4:2 F4:4 r:2 D4:2 |
  E4:2 r:1 E4:1 G4:2 r:2 Bb4:2 r:1 Bb4:1 A4:2 G4:2 | G4:2 F4:2 E4:2 C#4:2 A4:3 r:5`;
const THEME = phrase(`${THEME_A} |
  D4:3 r:1 D4:1 r:1 F4:2 A4:3 r:1 F4:2 r:2 | G4:2 F4:2 E4:2 D4:2 A4:2 r:1 A4:1 D5:2 r:2 |
  D5:3 r:1 C5:1 r:1 Bb4:2 G4:3 r:1 Bb4:2 r:2 | A4:2 G4:2 F4:2 E4:2 C#4:4 r:4 |
  D4:2 E4:2 F4:2 G4:2 A4:3 r:1 A4:1 r:1 D5:2 | Bb4:3 r:1 A4:1 r:1 G4:2 D5:4 r:4 |
  C5:2 Bb4:2 A4:2 G4:2 E4:3 r:1 G4:2 r:2 | C5:3 r:1 C5:1 r:1 C5:1 r:1 C5:2 D5:2 E5:2 r:2 |
  F5:6 r:2 C5:2 A4:2 C5:2 F5:2 | E5:6 r:2 C5:2 G4:2 C5:2 E5:2 |
  F5:4 G5:2 A5:2 G5:2 F5:2 C5:4 | A4:3 r:1 D5:1 r:1 F#5:2 A5:4 r:4 |
  Bb5:4 A5:2 G5:2 D5:6 r:2 | F5:4 D5:2 F5:2 Bb5:4 r:4 |
  G5:2 r:2 E5:2 r:2 Bb4:2 r:2 D5:2 r:2 | C#5:2 E5:2 G5:2 E5:2 A5:3 r:5 | ${THEME_A}`);
// Gestopfte Trompete (Türkis): Rufe in den Lücken des Themas, im Mittelteil eine Gegenstimme
const CALLS = `r:16 | r:12 A4:1 r:1 D5:2 | r:16 | r:12 A4:1 r:1 C#5:2 | r:16 | r:8 r:4 F4:2 r:2 | r:16 | r:11 A4:1 A4:1 r:1 A4:2`;
const TRUMPET = phrase(`${CALLS} | r:16 | r:16 | r:16 | r:12 E4:1 r:1 A4:2 | r:16 | r:12 G4:1 r:1 Bb4:2 | r:14 C5:2 | r:16 |
  A4:12 r:4 | Bb4:12 r:4 | A4:8 C5:6 r:2 | r:12 A4:1 r:1 D5:2 | D5:6 r:2 Bb4:6 r:2 | D5:8 F5:6 r:2 |
  r:2 Bb4:2 r:2 G4:2 r:2 E4:2 r:4 | r:12 E4:1 r:1 G4:2 | ${CALLS}`);
// Piccolo (Rosa): freche Antworten eine Oktave darüber
const CHIRPS = `r:16 | r:6 A5:1 Bb5:1 A5:2 r:2 F5:2 r:2 | r:16 | r:8 G5:1 F5:1 E5:2 r:2 A5:2 |
  r:12 D5:1 E5:1 F5:2 | r:4 D6:2 r:2 Bb5:1 C6:1 D6:2 r:4 | r:16 | r:6 E5:1 F5:1 G5:1 G#5:1 A5:2 r:4`;
const PICCOLO = phrase(`${CHIRPS} | r:16 | r:16 | r:16 | r:8 G5:1 F5:1 E5:2 r:2 A5:2 | r:16 | r:12 D6:1 Bb5:1 G5:2 | r:16 | r:16 |
  r:8 C6:1 r:1 A5:1 r:1 C6:2 r:2 | r:8 Bb5:1 r:1 G5:1 r:1 C6:2 r:2 | r:16 | r:12 D6:1 C6:1 A5:1 F#5:1 |
  r:8 G5:1 A5:1 Bb5:1 C6:1 D6:2 r:2 | r:12 D6:1 r:1 F6:1 r:1 | r:16 | r:8 A5:1 B5:1 C#6:1 D6:1 E6:2 r:2 | ${CHIRPS}`);
// Lobby: ruhiges Xylofon, dann gestopfte Trompete
const LOBBY_XYLO = phrase(`D5:4 r:2 A4:2 F5:4 r:4 | E5:2 D5:2 r:4 A4:4 r:4 |
  D5:4 r:2 Bb4:2 G5:4 r:4 | E5:2 C#5:2 r:12 |
  r:16 | r:12 F5:2 D5:2 | r:16 | r:12 E5:2 C#5:2`);
const LOBBY_TRUMPET = phrase(`r:16 | r:16 | r:16 | r:16 |
  A4:6 r:2 F4:4 r:4 | Bb4:6 r:2 D4:4 r:4 | G4:4 r:4 Bb4:4 r:4 | A4:8 r:8`);

/**
 * createAudio() → { unlock, setMusic, setSfx, lobby, handleEvents, setEnemies, setEngines, jingle, stop }
 * Der AudioContext entsteht erst in unlock() (Nutzergeste nötig). Ohne ihn tut alles nichts.
 */
export function createAudio() {
  let ctx = null;
  let sfxBus = null, jingleBus = null, musicBus = null, noiseBuf = null;
  let engGain = null, engOsc = null, engLfo = null;
  let musicOn = true, sfxOn = true;
  let run = null;                  // laufende Musik: { mode, gain, sum, layers, step, next, bpm }
  let timer = null;
  let enginesN = 0;
  let counts = {};                 // lebende Feinde je Typ
  let total = 0;
  const jingleAt = {};
  const lastSfx = {};
  let voices = [];

  function build() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try {
      ctx = new AC();
      // Summe → Kompressor → weiche Begrenzung (nie über 0,85 = -1,4 dBFS)
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 8;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.16;
      const clip = ctx.createWaveShaper();
      const curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) {
        const x = i / 1024 - 1, a = Math.abs(x);
        curve[i] = a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.15 * Math.tanh((a - 0.7) / 0.15));
      }
      clip.curve = curve;
      const master = gainNode(0.6, comp);
      comp.connect(clip);
      clip.connect(ctx.destination);
      sfxBus = gainNode(sfxOn ? SFX_LEVEL : 0, master);
      jingleBus = gainNode(sfxOn ? 1 : 0, master);
      musicBus = gainNode(musicOn ? 1 : 0, master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      buildEngines();
    } catch (_) { ctx = null; }
    return ctx;
  }

  /** Läuft die Uhr? Offline-Kontexte (Prüfung) gelten immer als laufend. */
  const running = () => !!ctx && (ctx.state === 'running' || typeof ctx.startRendering === 'function');

  // ----- Bausteine -----
  function gainNode(v, to) {
    const g = ctx.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  }
  function biquad(type, f, q = 0.7) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  /** Perkussive Hüllkurve: von 0 auf peak, ausklingen, sauber auf 0 (keine Klicks). */
  function env(t, peak, a, d, to) {
    const g = gainNode(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(peak * 0.02, t + a + d);
    g.gain.linearRampToValueAtTime(0, t + a + d + 0.012);
    return g;
  }
  /** Gehaltener Ton (Bläser): Einschwingen, Halten auf sus, kurzes Loslassen. */
  function held(t, peak, a, dur, sus, rel, to) {
    const g = gainNode(0, to);
    const end = t + Math.max(a + 0.02, dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.linearRampToValueAtTime(peak * sus, end);
    g.gain.linearRampToValueAtTime(0, end + rel);
    return g;
  }
  function tone(to, t, end, type, f, f2 = null, glide = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2 != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + glide);
    o.connect(to);
    o.start(t);
    o.stop(end + 0.03);
    return o;
  }
  /** Kurzer Ton mit perkussiver Hüllkurve. */
  function ping(out, t, f, peak, d, { type = 'sine', f2 = null, a = 0.002, glide = d } = {}) {
    tone(env(t, peak, a, d, out), t, t + a + d, type, f, f2, glide);
  }
  /** Gefiltertes Rauschen. */
  function noise(out, t, peak, d, { type = 'bandpass', f = 1500, f2 = null, q = 0.8, a = 0.002 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const b = biquad(type, f, q);
    if (f2 != null) {
      b.frequency.setValueAtTime(f, t);
      b.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    }
    src.connect(b);
    b.connect(env(t, peak, a, d, out));
    src.start(t, Math.random() * 1.5);
    src.stop(t + a + d + 0.04);
  }

  // ----- Instrumente -----
  function snare(out, t, v = 1) {
    noise(out, t, 0.2 * v, 0.075, { type: 'highpass', f: 1700, a: 0.001 });
    noise(out, t, 0.14 * v, 0.05, { f: 3800, q: 1 });
    ping(out, t, 210, 0.11 * v, 0.05, { type: 'triangle', f2: 160 });
  }
  /** Wirbel: dichte Schläge mit An- oder Abschwellen. */
  function roll(out, t, dur, v0, v1) {
    const n = Math.max(2, Math.round(dur / 0.036));
    for (let i = 0; i < n; i++) snare(out, t + (i * dur) / n, v0 + ((v1 - v0) * i) / (n - 1));
  }
  function bassDrum(out, t, v = 1) {
    ping(out, t, 105, 0.5 * v, 0.17, { f2: 48, glide: 0.12, a: 0.004 });
    noise(out, t, 0.08 * v, 0.03, { type: 'lowpass', f: 500 });
  }
  function tuba(out, t, m, dur, v = 1) {
    const g = held(t, 0.22 * v, 0.025, dur, 0.65, 0.05, out);
    const lp = biquad('lowpass', 650, 0.9);
    lp.frequency.setValueAtTime(750, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + Math.max(0.1, dur));
    lp.connect(g);
    const end = t + dur + 0.08;
    tone(lp, t, end, 'sawtooth', hz(m) * 0.94, hz(m), 0.04);
    tone(g, t, end, 'sine', hz(m));
  }
  /** Gestopfte Trompete: enger Bandpass, kurzes "Wah", etwas Vibrato bei langen Tönen. */
  function trumpet(out, t, m, dur, v = 1, bend = 0) {
    const g = held(t, 0.34 * v, 0.022, dur, 0.75, 0.04, out);
    const bp = biquad('bandpass', 1400, 2.2);
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.linearRampToValueAtTime(1750, t + 0.06);
    bp.frequency.linearRampToValueAtTime(1300, t + Math.max(0.09, dur));
    const hp = biquad('highpass', 500);
    bp.connect(hp);
    hp.connect(g);
    const end = t + dur + 0.06;
    const o = tone(bp, t, end, 'sawtooth', hz(m));
    if (bend) o.frequency.setTargetAtTime(hz(m + bend), t + dur * 0.4, dur * 0.3);
    if (dur > 0.3) tone(gainNode(hz(m) * 0.008, o.frequency), t + 0.15, end, 'sine', 5.6);
  }
  /** Offenes Blech: zwei verstimmte Sägezähne mit aufgehendem Filter. */
  function brass(out, t, m, dur, v = 1, bright = 1600) {
    const g = held(t, 0.13 * v, 0.03, dur, 0.7, 0.07, out);
    const lp = biquad('lowpass', 500, 1.1);
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.linearRampToValueAtTime(bright, t + 0.05);
    lp.frequency.linearRampToValueAtTime(bright * 0.55, t + Math.max(0.08, dur));
    lp.connect(g);
    for (const k of [0.996, 1.004]) tone(lp, t, t + dur + 0.09, 'sawtooth', hz(m) * k);
  }
  /** Klarinette: hohl und rund, trägt das Thema auch auf kleinen Lautsprechern. */
  function clarinet(out, t, m, dur, v = 1) {
    const g = held(t, 0.1 * v, 0.02, dur, 0.8, 0.04, out);
    const lp = biquad('lowpass', 2400, 0.8);
    lp.connect(g);
    const o = tone(lp, t, t + dur + 0.06, 'square', hz(m));
    if (dur > 0.3) tone(gainNode(hz(m) * 0.006, o.frequency), t + 0.18, t + dur + 0.06, 'sine', 5.2);
  }
  function piccolo(out, t, m, dur, v = 1) {
    const g = held(t, 0.085 * v, 0.018, dur, 0.8, 0.035, out);
    const end = t + dur + 0.05;
    const o = tone(g, t, end, 'sine', hz(m) * 0.975, hz(m), 0.035);
    tone(gainNode(0.12, g), t, end, 'triangle', hz(m) * 2);
    if (dur > 0.2) tone(gainNode(hz(m) * 0.012, o.frequency), t + 0.06, end, 'sine', 6.4);
    noise(out, t, 0.02 * v, 0.025, { f: hz(m) * 2, q: 2 });
  }
  function pizz(out, t, m, v = 1) {
    const lp = biquad('lowpass', 2200, 1);
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(400, t + 0.1);
    lp.connect(env(t, 0.19 * v, 0.003, 0.13, out));
    tone(lp, t, t + 0.14, 'sawtooth', hz(m));
    ping(out, t, hz(m), 0.09 * v, 0.11, { type: 'triangle' });
  }
  function xylo(out, t, m, v = 1) {
    ping(out, t, hz(m), 0.17 * v, 0.17);
    ping(out, t, hz(m) * 3.01, 0.055 * v, 0.05);
    noise(out, t, 0.03 * v, 0.008, { f: 3500, q: 1.5, a: 0.001 });
  }
  function timpani(out, t, m, v = 1, d = 0.5) {
    ping(out, t, hz(m) * 1.06, 0.3 * v, d, { f2: hz(m), glide: 0.08, a: 0.004 });
    ping(out, t, hz(m) * 1.5, 0.09 * v, d * 0.5);
    noise(out, t, 0.07 * v, 0.04, { type: 'lowpass', f: 800 });
  }
  function wood(out, t, f, v = 1) {
    ping(out, t, f, 0.2 * v, 0.035, { a: 0.001 });
    ping(out, t, f * 2.43, 0.07 * v, 0.018, { a: 0.001 });
  }
  /** Weiß: geisterhaftes, zitterndes Flüstern. */
  function ghost(out, t, m, dur) {
    const g = held(t, 0.042, dur * 0.35, dur * 0.8, 0.8, dur * 0.18, out);
    const trem = gainNode(0.6, g);
    tone(gainNode(0.4, trem.gain), t, t + dur, 'sine', 9.5);
    tone(trem, t, t + dur, 'sine', hz(m));
    tone(trem, t, t + dur, 'sine', hz(m + 1) * 0.997);   // Reibung in der kleinen Sekunde
  }

  // ----- Stimmen je Feindtyp: (Ausgang, Zeit, Sechzehntel im Takt, Takt 0..7, Sechzehnteldauer) -----
  const PARTS = {
    braun(out, t, p, bar, six) {                       // Tuba-Marschbass
      if (p === 0) tuba(out, t, SONG[bar].bass, six * 2.4);
      if (p === 8) tuba(out, t, SONG[bar].fifth, six * 2.4);
      if (WALK[bar] && p === 12) tuba(out, t, WALK[bar][0], six * 1.6, 0.8);
      if (WALK[bar] && p === 14) tuba(out, t, WALK[bar][1], six * 1.6, 0.8);
    },
    grau(out, t, p, bar) {                             // Pizzicato-Nachschlag
      if (p % 8 === 4) { pizz(out, t, SONG[bar].mid[0], 0.7); pizz(out, t, SONG[bar].mid[1], 0.7); }
    },
    tuerkis(out, t, p, bar, six) {                     // gestopfte Trompete
      const n = TRUMPET[bar][p];
      if (n) trumpet(out, t, n.m, n.len * six * 0.85);
    },
    gelb(out, t, p, bar) {                             // huschendes Xylofon
      const fig = bar % 2 ? { 2: 2, 4: 1, 6: 0, 11: 1, 12: 2, 14: 3 } : { 0: 0, 3: 1, 6: 2, 8: 3, 10: 2, 11: 1 };
      const i = fig[p];
      if (i !== undefined) xylo(out, t, (i === 3 ? SONG[bar].mid[0] + 12 : SONG[bar].mid[i]) + 12, 0.75);
    },
    rosa(out, t, p, bar, six) {                        // Piccolo
      const n = PICCOLO[bar][p];
      if (n) piccolo(out, t, n.m, n.len * six * 0.85);
    },
    gruen(out, t, p, bar, six) {                       // Pauke
      const { low } = SONG[bar];
      if (p === 0) timpani(out, t, low, 0.9);
      if (bar % 4 === 1 && (p === 11 || p === 14)) timpani(out, t, low, 0.5, 0.25);
      if (bar % 4 === 3 && p >= 10) {
        const v = 0.25 + (p - 10) * 0.09;
        timpani(out, t, low, v, 0.18);
        timpani(out, t + six / 2, low, v, 0.18);
      }
    },
    violett(out, t, p, bar, six) {                     // drängendes tiefes Ostinato, Posaunenschweller
      const fig = [0, null, 0, 1, 0, null, 0, null, 7, null, 6, 0, 0, null, 1, null];
      if (fig[p] !== null) pizz(out, t, SONG[bar].low + fig[p], p % 4 === 0 ? 0.85 : 0.55);
      if (bar % 2 === 1 && p === 8) {
        brass(out, t, SONG[bar].mid[0] - 12, six * 7, 0.55, 1100);
        brass(out, t, SONG[bar].mid[1] - 12, six * 7, 0.55, 1100);
      }
    },
    weiss(out, t, p, bar, six) {                       // Flüstern und einzelne Klopfer
      if (p === 0) ghost(out, t, SONG[bar].mid[2] + 12, six * 16);
      if (p === 7 || (bar % 2 && p === 9)) wood(out, t, 1500, 0.35);
    },
    schwarz(out, t, p, bar, six) {                     // schwere Blechstöße, doppelte Trommel
      if (p === 0 || p === 6 || p === 10) {
        const d = p === 0 ? six * 3.5 : six * 1.8;
        brass(out, t, SONG[bar].low, d, 0.95);
        brass(out, t, SONG[bar].low + 7, d, 0.6);
      }
      if (bar % 4 === 3 && p >= 12 && p % 2 === 0) brass(out, t, SONG[bar].low + (p - 12) / 2 + 1, six * 1.6, 0.8);
      if (p === 4 || p === 12) bassDrum(out, t, 0.55);
      if (p % 4 === 3) snare(out, t, 0.22);
    },
  };

  /** Das Thema: Posaune und Klarinette, im Mittelteil Klarinette mit Xylofon. quiet: nur eine ferne Klarinette. */
  function theme(out, t, p, bar, six, quiet) {
    const n = THEME[bar][p];
    if (!n) return;
    const dur = n.len * six * 0.86;
    if (quiet) { clarinet(out, t, n.m, dur, 0.9); return; }
    const mid = bar >= 16 && bar < 24;
    clarinet(out, t, n.m, dur, mid ? 1.5 : 1.25);
    if (mid) xylo(out, t, n.m, 1);
    else brass(out, t, n.m, dur, 1.5, 2300);
    if (bar >= 8 && !mid) clarinet(out, t, n.m + 12, dur, bar < 16 ? 0.35 : 0.5);
  }

  /** Grundschicht: Marschtrommel (Figuren und Wirbel), große Trommel, Bass und Nachschlag, solange Braun und Grau fehlen. */
  function drums(out, t, p, at, six) {
    const bar = at % 8;
    if (p === 0 || p === 8) bassDrum(out, t, p === 0 ? 0.9 : 0.65);
    if (!has('braun') && p % 8 === 0) tuba(out, t, p ? SONG[at].fifth : SONG[at].bass, six * 2, 0.6);
    if (!has('grau') && p % 8 === 4) for (const m of SONG[at].mid.slice(0, 2)) pizz(out, t, m, 0.55);
    // X = betont, x = normal, o = leise
    const figs = ['X...X.ooX...X.x.', 'X...X.ooX.xxX...', 'X..oX.x.X...xxx.'];
    const fig = bar === 3 ? 'X...X.ooX.x.' : bar === 7 ? 'X.ooX.x.' : figs[bar % 3];
    const c = fig[p];
    if (c === 'X') snare(out, t, 0.85);
    else if (c === 'x') snare(out, t, 0.55);
    else if (c === 'o') snare(out, t, 0.28);
    if (bar === 3 && p === 12) roll(out, t, six * 4, 0.18, 0.65);
    if (bar === 7 && p === 8) roll(out, t, six * 7, 0.15, 0.75);
    if (bar === 7 && p === 15) snare(out, t, 0.9);
  }

  /** Letzter Feind: dünn und gespannt – Herzschlag, leises Ticken, anschwellender Wirbel. */
  function tension(out, t, p, bar, six) {
    if (p === 0) bassDrum(out, t, 0.75);
    if (p === 3) bassDrum(out, t, 0.4);
    if (p === 4 || p === 12) wood(out, t, 950, 0.4);
    if (p === 8 || p === 11 || p === 14) snare(out, t, 0.22);
    if (bar % 2 === 1 && p === 8) roll(out, t + six * 0.5, six * 7, 0.06, 0.45);
    if (!has('braun') && p === 0) tuba(out, t, SONG[bar].bass, six * 6, 0.45);
  }

  function lobbyStep(out, t, p, bar, six) {
    if (p === 0) bassDrum(out, t, 0.45);
    if (p === 4 || p === 12) snare(out, t, 0.3);
    if (p === 14 || (bar % 4 === 3 && p === 15)) snare(out, t, 0.15);
    if (p === 0) tuba(out, t, SONG[bar].bass, six * 3, 0.6);
    if (p === 8) tuba(out, t, SONG[bar].fifth, six * 3, 0.5);
    if (p % 8 === 4) pizz(out, t, SONG[bar].mid[1], 0.45);
    const x = LOBBY_XYLO[bar][p];
    if (x) { xylo(out, t, x.m, 0.9); clarinet(out, t, x.m, x.len * six * 0.8, 0.45); }
    const n = LOBBY_TRUMPET[bar][p];
    if (n) { trumpet(out, t, n.m, n.len * six * 0.85, 0.8); clarinet(out, t, n.m, n.len * six * 0.85, 0.4); }
  }

  // ----- Ablauf der Musik -----
  const has = (type) => (counts[type] || 0) > 0;

  /** Am Taktanfang: Tempo setzen, Stimmen ein-/ausblenden. */
  function newBar(r, t) {
    r.bpm = r.mode === 'lobby' ? BPM_LOBBY : has('schwarz') ? BPM_SCHWARZ : BPM;
    if (r.mode !== 'game') return;
    const first = !r.started;
    r.started = true;
    r.most = Math.max(r.most, total);
    r.thin = total === 1 && r.most > 1;               // war es von Anfang an nur einer, spielt die ganze Kapelle
    let n = 0;
    for (const type of TYPES) {
      const l = r.layers[type];
      const on = has(type);
      if (on) n++;
      if (on === l.on) continue;
      l.on = on;
      l.gain.gain.setValueAtTime(on ? 0 : LEVEL[type], t);
      l.gain.gain.linearRampToValueAtTime(on ? LEVEL[type] : 0, t + (first ? 0.02 : 0.45));
      if (!on) l.until = t + 0.45;
    }
    // Viele Stimmen: Summe etwas zurücknehmen
    r.sum.gain.setTargetAtTime(1 / Math.sqrt(1 + 0.11 * n), t, 0.15);
  }

  function scheduleStep(r, t, six) {
    const p = r.step % 16;
    const bar = (r.step >> 4) % BARS;
    if (r.mode === 'lobby') { lobbyStep(r.sum, t, p, bar % 8, six); return; }
    if (r.thin) tension(r.sum, t, p, bar, six);
    else drums(r.sum, t, p, bar, six);
    theme(r.sum, t, p, bar, six, r.thin);
    for (const type of TYPES) {
      const l = r.layers[type];
      if (l.on || t < l.until) PARTS[type](l.gain, t, p, bar, six);
    }
  }

  /** Plant ein Stück im Voraus über die Audio-Uhr. */
  function tick() {
    timer = null;
    const r = run;
    if (!ctx || !r) return;
    if (running()) {
      const now = ctx.currentTime;
      const hidden = typeof document !== 'undefined' && document.hidden;
      const horizon = now + (hidden ? 1.4 : 0.2);      // verdeckter Tab: Zeitgeber laufen nur sekündlich
      // Nach Aussetzern nicht nachholen, sondern weiterzählen
      while (r.next < now - 0.02) { r.next += 15 / r.bpm; r.step++; }
      while (r.next < horizon) {
        if (r.step % 16 === 0) newBar(r, r.next);
        const six = 15 / r.bpm;
        if (musicOn) scheduleStep(r, Math.max(r.next, now), six);
        r.next += six;
        r.step++;
      }
    }
    timer = setTimeout(tick, 25);
  }

  function endMusic(fade = 0.12) {
    if (timer) { clearTimeout(timer); timer = null; }
    const r = run;
    run = null;
    if (!r) return;
    const g = r.gain.gain;
    const now = ctx.currentTime;
    const v = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(v, now);
    g.linearRampToValueAtTime(0, now + fade);
    setTimeout(() => r.gain.disconnect(), (fade + 1.6) * 1000);
  }

  function startMusic(mode, delay) {
    if (!ctx) return;
    endMusic();
    const now = ctx.currentTime;
    const gain = gainNode(0, musicBus);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(mode === 'lobby' ? LOBBY_LEVEL : MUSIC_LEVEL, now + delay);
    const sum = gainNode(1, gain);
    const layers = {};
    if (mode === 'game') for (const type of TYPES) layers[type] = { gain: gainNode(0, sum), on: false, until: 0 };
    run = { mode, gain, sum, layers, thin: false, most: 0, started: false, step: 0, next: now + delay, bpm: BPM };
    tick();
  }

  // ----- Signale -----
  function jingle(kind, offset = 0) {
    if (!ctx || !sfxOn || !running()) return;
    const k = kind === 'clear' ? 'missionclear' : kind === 'fail' ? 'missionfail' : kind;
    const now = ctx.currentTime;
    if (jingleAt[k] !== undefined && now - jingleAt[k] < 1.5) return;
    jingleAt[k] = now;
    const out = jingleBus;
    const t = now + 0.03 + offset;
    const m = midiOf;
    switch (k) {
      case 'missionstart':                       // Wirbel und Bläserruf, passt in die 2,3 s der Banderole
        roll(out, t, 0.55, 0.12, 0.9);
        bassDrum(out, t + 0.56);
        [['D4', 0.56, 0.16], ['E4', 0.82, 0.1], ['F4', 0.95, 0.22], ['A4', 1.34, 0.12], ['G#4', 1.47, 0.1], ['A4', 1.6, 0.5]]
          .forEach(([n, at, d]) => { trumpet(out, t + at, m(n), d, 0.9); brass(out, t + at, m(n) - 12, d, 0.5); });
        roll(out, t + 1.34, 0.24, 0.2, 0.7);
        bassDrum(out, t + 1.6);
        snare(out, t + 1.6);
        break;
      case 'play':                               // Startzeichen
        snare(out, t, 0.5);
        snare(out, t + 0.035, 1);
        piccolo(out, t + 0.04, m('A5'), 0.08, 1.3);
        piccolo(out, t + 0.17, m('D6'), 0.18, 1.3);
        bassDrum(out, t + 0.17, 0.8);
        break;
      case 'missionclear':                       // fröhlicher Tusch in D-Dur
        [['A4', 0, 0.1], ['A4', 0.15, 0.1], ['F#4', 0.3, 0.12], ['B4', 0.48, 0.2], ['A4', 0.74, 0.1], ['D5', 0.9, 0.75]]
          .forEach(([n, at, d]) => trumpet(out, t + at, m(n), d, 0.95));
        [['D2', 0, 0.2], ['A1', 0.3, 0.2], ['G2', 0.48, 0.3], ['D2', 0.9, 0.7]]
          .forEach(([n, at, d]) => tuba(out, t + at, m(n), d));
        ['F#3', 'A3', 'D4'].forEach((n) => brass(out, t + 0.9, m(n), 0.8, 0.7));
        ['D5', 'F#5', 'A5', 'D6'].forEach((n, i) => xylo(out, t + 0.98 + i * 0.075, m(n)));
        for (const at of [0, 0.15, 0.3, 0.48]) snare(out, t + at, 0.7);
        roll(out, t + 0.62, 0.27, 0.2, 0.8);
        bassDrum(out, t + 0.9);
        timpani(out, t + 0.9, m('D3'), 0.8, 0.8);
        break;
      case 'missionfail':                        // abfallend, die Trompete sackt weg
        [['F4', 0, 0.22], ['D4', 0.32, 0.22], ['Eb4', 0.66, 0.16]]
          .forEach(([n, at, d]) => trumpet(out, t + at, m(n), d, 0.9));
        trumpet(out, t + 0.92, m('Bb3'), 0.9, 1, -2);
        tuba(out, t, m('D2'), 0.25);
        tuba(out, t + 0.32, m('Bb1'), 0.25);
        tuba(out, t + 0.92, m('A1'), 0.8);
        snare(out, t, 0.6);
        snare(out, t + 0.32, 0.45);
        timpani(out, t + 0.92, m('A2'), 0.8, 0.9);
        break;
      case 'over':                               // langsamer Abgesang mit gedämpften Schlägen
        [['A4', 0, 0.3], ['F4', 0.45, 0.3], ['E4', 0.9, 0.3]].forEach(([n, at, d]) => trumpet(out, t + at, m(n), d, 0.8));
        trumpet(out, t + 1.4, m('D4'), 1.1, 0.9, -1);
        ['D2', 'D2', 'A1'].forEach((n, i) => { tuba(out, t + i * 0.45, m(n), 0.3); bassDrum(out, t + i * 0.45, 0.6); });
        tuba(out, t + 1.4, m('D2'), 1.1);
        timpani(out, t + 1.4, m('D3'), 0.7, 1.2);
        roll(out, t + 1.45, 0.7, 0.35, 0.05);
        break;
      case 'finale': {                           // großer Tusch, etwa 4 s
        roll(out, t, 0.5, 0.1, 0.85);
        const call = [['D4', 0.5, 0.14], ['F#4', 0.7, 0.14], ['A4', 0.9, 0.14], ['F#4', 1.1, 0.1], ['B4', 1.3, 0.34],
          ['C#5', 1.72, 0.18], ['D5', 2.1, 1.4]];
        call.forEach(([n, at, d]) => {
          trumpet(out, t + at, m(n), d, 0.95);
          piccolo(out, t + at, m(n) + 12, d, 0.8);
          bassDrum(out, t + at, 0.6);
          snare(out, t + at, 0.6);
        });
        [['D2', 0.5, 0.5], ['D2', 1.1, 0.15], ['G1', 1.3, 0.35], ['A1', 1.72, 0.3], ['D2', 2.1, 1.4]]
          .forEach(([n, at, d]) => tuba(out, t + at, m(n), d));
        ['F#3', 'A3', 'D4', 'F#4'].forEach((n) => brass(out, t + 2.1, m(n), 1.4, 0.65));
        ['A4', 'D5', 'F#5', 'A5', 'D6', 'F#6'].forEach((n, i) => xylo(out, t + 2.2 + i * 0.08, m(n)));
        roll(out, t + 2.15, 1.2, 0.5, 0.2);
        timpani(out, t + 2.1, m('D3'), 0.8, 1.2);
        timpani(out, t + 3.55, m('D3'), 1, 0.6);
        bassDrum(out, t + 3.55);
        snare(out, t + 3.55);
        break;
      }
      case 'lifegain':
        ['D5', 'F#5', 'A5', 'D6'].forEach((n, i) => xylo(out, t + i * 0.085, m(n)));
        piccolo(out, t + 0.34, m('D6'), 0.3);
        break;
      default: break;
    }
  }

  // ----- Geräusche -----
  /** Effektkanal mit Stereoposition; null, wenn zu viele oder gleichartige direkt nacheinander. */
  function voice(kind, x, dur, prio = 0) {
    if (!ctx || !sfxOn || !running()) return null;
    const now = ctx.currentTime;
    if (prio < 2 && lastSfx[kind] !== undefined && now - lastSfx[kind] < 0.018) return null;
    voices = voices.filter((end) => end > now);
    if (voices.length >= MAX_VOICES + prio * 4) return null;
    lastSfx[kind] = now;
    voices.push(now + dur);
    const out = gainNode(Math.max(0.45, 1 / Math.sqrt(1 + voices.length * 0.15)));
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = panFor(x);
      out.connect(pan);
      pan.connect(sfxBus);
    } else {
      out.connect(sfxBus);
    }
    return { out, t: now + 0.01 };
  }

  const SFX = {
    fire(ev) {
      const foe = ev.owner?.kind === 'e';
      if (ev.rocket) {                                   // Zischen
        const v = voice('rocket', ev.x, 0.45);
        if (!v) return;
        noise(v.out, v.t, 0.3, 0.38, { f: 900, f2: 4200, q: 1.1, a: 0.025 });
        ping(v.out, v.t, 160, 0.14, 0.2, { type: 'triangle', f2: 420 });
        ping(v.out, v.t, jit(240), 0.3, 0.07, { f2: 90 });
        return;
      }
      const v = voice(foe ? 'fireE' : 'fireP', ev.x, 0.15);   // "Plopp" der Spielzeugkanone
      if (!v) return;
      ping(v.out, v.t, jit(foe ? 340 : 450), 0.5, 0.085, { f2: foe ? 85 : 115, glide: 0.06 });
      noise(v.out, v.t, 0.16, 0.022, { f: foe ? 700 : 1100, q: 1.2 });
    },
    bounce(ev) {                                         // Holzklick, mit jedem Abprall höher
      const v = voice('bounce', ev.x, 0.08);
      if (!v) return;
      const n = Math.max(0, Math.min(6, Math.floor(Number(ev.n) || 0)));
      wood(v.out, v.t, jit(720 * Math.pow(1.19, n)), 2.2);
    },
    shellpop(ev) {
      const v = voice('pop', ev.x, 0.08);
      if (!v) return;
      ping(v.out, v.t, jit(620), 0.3, 0.045, { f2: 300 });
      noise(v.out, v.t, 0.09, 0.025, { type: 'highpass', f: 2500 });
    },
    minedrop(ev) {                                       // Klick-Klack
      const v = voice('mine', ev.x, 0.15);
      if (!v) return;
      wood(v.out, v.t, jit(1750), 1);
      wood(v.out, v.t + 0.065, jit(1150), 1.2);
    },
    explode(ev) {                                        // satt und weich
      const v = voice('explode', ev.x, 0.8, 1);
      if (!v) return;
      noise(v.out, v.t, 0.6, 0.6, { type: 'lowpass', f: 1600, f2: 180, a: 0.006 });
      ping(v.out, v.t, jit(105), 0.65, 0.5, { f2: 34, a: 0.006, glide: 0.35 });
    },
    corkbreak(ev) {                                      // Holzsplittern
      const v = voice('cork', ev.c, 0.3);
      if (!v) return;
      for (let i = 0; i < 6; i++) {
        noise(v.out, v.t + i * 0.022 + Math.random() * 0.015, 0.65 * (1 - i * 0.1), 0.022,
          { f: 900 + Math.random() * 2200, q: 3, a: 0.001 });
      }
      wood(v.out, v.t, jit(380), 2.2);
    },
    kill(ev) {                                           // Panzer zerspringt
      const player = ev.kind === 'p';
      const v = voice(player ? 'killP' : 'killE', ev.x, 0.9, player ? 2 : 1);
      if (!v) return;
      noise(v.out, v.t, 0.45, 0.3, { type: 'lowpass', f: 2200, f2: 300, a: 0.004 });
      ping(v.out, v.t, player ? 95 : 140, 0.5, 0.28, { f2: 40 });
      for (let i = 0; i < 7; i++) {
        wood(v.out, v.t + 0.05 + i * 0.045 + Math.random() * 0.02, jit((player ? 800 : 1300) - i * 60), 0.8 - i * 0.08);
      }
      if (player) {                                      // eigener Verlust: zwei sinkende Töne
        trumpet(v.out, v.t + 0.22, midiOf('D4'), 0.14, 0.8);
        trumpet(v.out, v.t + 0.42, midiOf('G#3'), 0.3, 0.8, -1);
      } else {                                           // Feind: helles "Pling"
        xylo(v.out, v.t + 0.2, midiOf('A5'), 0.9);
        xylo(v.out, v.t + 0.28, midiOf('D6'), 0.9);
      }
    },
    boxdrop(ev) {                                        // Kiste landet: Holz und zwei helle Töne
      const v = voice('boxdrop', ev.x, 0.6, 1);
      if (!v) return;
      wood(v.out, v.t + 0.32, 620, 2);
      wood(v.out, v.t + 0.44, 760, 1.1);
      xylo(v.out, v.t + 0.34, midiOf('A5'), 0.9);
      xylo(v.out, v.t + 0.44, midiOf('E6'), 0.9);
    },
    boxtake(ev) {                                        // eingesammelt: schnell hinauf
      const v = voice('boxtake', ev.x, 0.6, 2);
      if (!v) return;
      ['D5', 'A5', 'D6', 'F#6'].forEach((n, i) => xylo(v.out, v.t + i * 0.055, midiOf(n), 1));
      noise(v.out, v.t + 0.2, 0.12, 0.25, { f: 1200, f2: 4500, q: 1.2, a: 0.03 });
    },
    vanish(ev) {                                         // leises Wegblenden
      const v = voice('vanish', ev.x, 0.8);
      if (!v) return;
      noise(v.out, v.t, 0.07, 0.5, { f: 2500, f2: 7000, q: 1.5, a: 0.18 });
      ping(v.out, v.t, 700, 0.08, 0.55, { f2: 1500, a: 0.12 });
    },
  };

  function handle(ev, cleared) {
    switch (ev.type) {
      case 'missionstart': endMusic(); jingle('missionstart'); break;
      case 'play':
        jingle('play');
        startMusic('game', 0.45);
        break;
      case 'missionclear':
      case 'missionfail':
      case 'over':
      case 'finale': {
        endMusic();
        // "over" folgt dicht auf das Scheitern: erst danach anstimmen
        const wait = ev.type === 'over' && jingleAt.missionfail !== undefined && ctx.currentTime - jingleAt.missionfail < 2;
        jingle(ev.type, wait ? 1.9 : 0);
        break;
      }
      case 'lifegain':
      case 'unlock': jingle('lifegain', cleared ? 1.9 : 0); break;
      default: if (Object.hasOwn(SFX, ev.type)) SFX[ev.type](ev);
    }
  }

  // ----- Motoren: leises Surren eines Spielzeugwerks -----
  function buildEngines() {
    engGain = gainNode(0, sfxBus);
    const pulse = gainNode(0.6, engGain);
    const lp = biquad('lowpass', 320);
    lp.connect(pulse);
    engOsc = ctx.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 58;
    engOsc.connect(lp);
    engOsc.start();
    engLfo = ctx.createOscillator();
    engLfo.frequency.value = 11;
    engLfo.connect(gainNode(0.4, pulse.gain));
    engLfo.start();
  }
  function applyEngines() {
    if (!ctx) return;
    const now = ctx.currentTime;
    engGain.gain.setTargetAtTime(enginesN ? 0.01 + 0.004 * enginesN : 0, now, 0.12);
    engOsc.frequency.setTargetAtTime(54 + 4 * enginesN, now, 0.2);
    engLfo.frequency.setTargetAtTime(9 + 1.5 * enginesN, now, 0.2);
  }

  return {
    /** Erzeugt den AudioContext (in einer Nutzergeste aufrufen). */
    unlock() {
      if (!ctx) {
        // iPhone: Ton auch bei stummgeschaltetem Klingelschalter, dafür gibt es die Tonknöpfe im Spiel
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) { /* egal */ }
        if (!build()) return false;
      }
      if (!running()) ctx.resume()?.catch(() => {});
      return running();
    },
    /** Handy: im Hintergrund still sein, danach weiterspielen. */
    sleep(on) {
      if (!ctx || typeof ctx.suspend !== 'function') return;
      (on ? ctx.suspend() : ctx.resume())?.catch(() => {});
    },
    get running() { return running(); },
    setMusic(on) {
      musicOn = !!on;
      if (ctx) musicBus.gain.setTargetAtTime(musicOn ? 1 : 0, ctx.currentTime, 0.05);
    },
    setSfx(on) {
      sfxOn = !!on;
      if (!ctx) return;
      sfxBus.gain.setTargetAtTime(sfxOn ? SFX_LEVEL : 0, ctx.currentTime, 0.03);
      jingleBus.gain.setTargetAtTime(sfxOn ? 1 : 0, ctx.currentTime, 0.03);
    },
    /** Ruhige Schleife für die Aufstellung. */
    lobby() { if (ctx && run?.mode !== 'lobby') startMusic('lobby', 0.3); },
    /** Ereignisse aus sim.drainEvents(game). */
    handleEvents(events) {
      if (!ctx || !Array.isArray(events)) return;
      const cleared = events.some((e) => e?.type === 'missionclear');
      for (const ev of events) if (ev && typeof ev.type === 'string') handle(ev, cleared);
    },
    /** Wer mitten im Einsatz dazukommt oder aus der Pause kommt, hört die Musik trotzdem. */
    follow(phase) {
      if (!ctx) return;
      if (phase === 'play') { if (run?.mode !== 'game') startMusic('game', 0.1); } else if (run?.mode === 'game') endMusic();
    },
    /** Typen der lebenden Feinde, mit Wiederholungen. Wirkt ab dem nächsten Takt; billig genug für jedes Bild. */
    setEnemies(types) {
      const c = {};
      let n = 0;
      if (Array.isArray(types)) {
        for (const type of types) if (TYPES.includes(type)) { c[type] = (c[type] || 0) + 1; n++; }
      }
      counts = c;
      total = n;
    },
    /** Anzahl fahrender Panzer; wiederholte gleiche Werte sind billig. */
    setEngines(n) {
      const k = Math.max(0, Math.min(4, Math.floor(Number(n) || 0)));
      if (k === enginesN) return;
      enginesN = k;
      applyEngines();
    },
    jingle(kind) { jingle(kind); },
    /** Musik aus und Motoren still; Effekte bleiben möglich. */
    stop() {
      if (ctx) endMusic(0.25);
      enginesN = 0;
      applyEngines();
    },
  };
}
