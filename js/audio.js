// Audio: alles per WebAudio synthetisiert, keine Dateien.
// Effekte: Panzer-Schüsse, Abpraller, Minen, Explosionen, Motoren und Ketten, Funk.
// Musik: eigene Komposition in d-Moll, 104 bpm, mit Lookahead-Scheduler (ein Timer plant die nächsten 16tel).
// Jeder Schauplatz (act) hat eigene Instrumente: 0 Wüste, 1 Hafen bei Nacht, 2 Schnee, 3 Festung.

const BPM = 104;
const BEAT = 60 / BPM;
const SIX = BEAT / 4;            // 16tel
const BAR = BEAT * 4;
const FIELD_W = 26;
const MAX_VOICES = 14;           // gleichzeitige Effekte, darüber fallen leise weg

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Notenname (z. B. 'A4', 'G#4', 'Bb4') zu MIDI-Nummer. */
export function midiOf(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error('Notenname: ' + name);
  const pc = PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (Number(m[3]) + 1) * 12 + pc;
}
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Eigenes Hauptthema (acht Takte, d-Moll, marschartig). Einträge: [Ton, Schläge].
const THEME_A = [
  [['D4', 1], ['F4', 1], ['A4', 2]],
  [['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1]],
  [['D5', 2], ['C5', 1], ['Bb4', 1]],
  [['A4', 1], ['C#5', 1], ['E5', 2]],
  [['D5', 1.5], ['C5', 0.5], ['Bb4', 1], ['A4', 1]],
  [['G4', 1], ['Bb4', 1], ['D5', 1], ['F5', 1]],
  [['A4', 1], ['G4', 1], ['F4', 2]],
  [['E4', 1], ['A4', 1], ['C#5', 1], ['A4', 1]],
];
const CHORDS_A = [['D', 'm'], ['F', 'M'], ['Bb', 'M'], ['A', 'M'], ['D', 'm'], ['G', 'm'], ['Bb', 'M'], ['A', 'M']];

// Zweites Thema für angespannte Einsätze: Chromatik und kurze Stöße.
const THEME_B = [
  [['D4', .5], ['Eb4', .5], ['D4', .5], ['A3', .5], ['D4', 2]],
  [['F4', 1], ['E4', .5], ['D4', .5], ['C#4', 1], ['D4', 1]],
  [['F4', 1], ['G4', 1], ['A4', 2]],
  [['C#5', 1], ['B4', .5], ['A4', .5], ['E4', 2]],
  [['D5', .5], ['C5', .5], ['Bb4', .5], ['A4', .5], ['G4', 2]],
  [['G4', 1], ['Bb4', 1], ['Eb5', 2]],
  [['D5', 1], ['C5', 1], ['Bb4', 2]],
  [['C#5', .5], ['E5', .5], ['A4', 1], ['E4', 2]],
];
const CHORDS_B = [['D', 'm'], ['D', 'm'], ['Bb', 'M'], ['A', 'M'], ['D', 'm'], ['G', 'm'], ['Bb', 'M'], ['A', 'M']];

/** Thema in 128 Positionen (16tel) umwandeln: pos -> { midi, len } am Anfang eines Tons. */
function buildLead(theme) {
  const arr = new Array(128).fill(null);
  let pos = 0;
  for (const bar of theme) {
    for (const [name, beats] of bar) {
      arr[pos] = { midi: midiOf(name), len: Math.round(beats * 4) };
      pos += Math.round(beats * 4);
    }
  }
  if (pos !== 128) throw new Error('Thema hat nicht 32 Schläge: ' + pos / 4);
  return arr;
}
const LEAD_A = buildLead(THEME_A);
const LEAD_B = buildLead(THEME_B);

const panFor = (x) => (Number.isFinite(x) ? Math.max(-1, Math.min(1, (x / FIELD_W) * 2 - 1)) * 0.8 : 0);
const jit = (f) => f * (1 + (Math.random() - 0.5) * 0.05);  // kleine Tonhöhenstreuung

/**
 * createAudio() → { unlock, setMusic, setSfx, setAct, setIntensity, setEngines, handleEvents, lobby, stop, jingle }
 * Der AudioContext entsteht erst in unlock() (Nutzergeste nötig). Vor unlock() tut alles nichts.
 */
export function createAudio() {
  let ctx = null;
  let master = null, sfxBus = null, musicBus = null, engineBus = null, noiseBuf = null;
  let engG = null, trkG = null, eng1 = null, eng2 = null;
  let musicOn = true, sfxOn = true;
  let act = 0;
  let intensity = 0.5;
  let mode = 'off';                 // 'off' | 'game' | 'lobby'
  let timer = null, nextTime = 0, step = 0;
  let enginesN = 0;
  let lastJingle = { kind: null, at: -10 };
  const voiceEnds = [];

  function build() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try { ctx = new AC(); } catch (_) { return null; }
    master = ctx.createGain();
    master.gain.value = 0.62;   // Reserve, damit zwölf gleichzeitige Effekte nicht clippen
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.connect(master);
    // Rauschpuffer, einmal erzeugt
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    buildEngines();
    applyLevels(0);
    return ctx;
  }

  /** Dauer-Motor und Kettenrollen: laufen immer, Lautstärke folgt setEngines. Ohne Klicks (nur Zielwerte). */
  function buildEngines() {
    engineBus = ctx.createGain();
    engineBus.connect(sfxBus);
    engG = ctx.createGain();
    engG.gain.value = 0;
    engG.connect(engineBus);
    eng1 = ctx.createOscillator();
    eng1.type = 'sawtooth';
    eng1.frequency.value = 36;
    const l1 = biquad('lowpass', 260, 0.7);
    eng1.connect(l1);
    l1.connect(engG);
    eng2 = ctx.createOscillator();
    eng2.type = 'square';
    eng2.frequency.value = 72;
    const l2 = biquad('lowpass', 300, 0.7);
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    eng2.connect(l2);
    l2.connect(g2);
    g2.connect(engG);
    eng1.start();
    eng2.start();
    trkG = ctx.createGain();
    trkG.gain.value = 0;
    trkG.connect(engineBus);
    const trk = ctx.createBufferSource();
    trk.buffer = noiseBuf;
    trk.loop = true;
    const tb = biquad('bandpass', 150, 0.6);
    trk.connect(tb);
    tb.connect(trkG);
    trk.start(0, Math.random());
  }

  function applyLevels(tc = 0.05) {
    if (!ctx) return;
    const now = ctx.currentTime;
    sfxBus.gain.setTargetAtTime(sfxOn ? 1 : 0, now, tc);
    const level = !musicOn ? 0 : mode === 'lobby' ? 0.13 : 0.22;   // Musik deutlich leiser als Effekte
    musicBus.gain.setTargetAtTime(level, now, tc);
  }

  // ----- Bausteine -----
  function biquad(type, f, q = 1) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  /** Ein Effekt-Kanal mit Stereo-Position; null, wenn die Stimmen-Grenze erreicht ist. */
  function voice(x, dur, prio = 0) {
    if (!ctx || !sfxOn) return null;
    const now = ctx.currentTime;
    let n = 0;
    for (let i = voiceEnds.length - 1; i >= 0; i--) {
      if (voiceEnds[i] <= now) voiceEnds.splice(i, 1);
      else n++;
    }
    if (n >= MAX_VOICES && prio < 2) return null;
    voiceEnds.push(now + dur + 0.1);
    const out = ctx.createGain();
    out.gain.value = Math.max(0.4, 1 / Math.sqrt(1 + n * 0.12));
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = panFor(x);
      out.connect(pan);
      pan.connect(sfxBus);
    } else {
      out.connect(sfxBus);
    }
    return { out, t: now + 0.01 };
  }

  /** Ton mit Hüllkurve, optional mit Tiefpass und Tonhöhenfall. */
  function tone(out, t, o) {
    const { type = 'sine', f, f2 = null, a = 0.004, d = 0.2, peak = 0.5, lp = null, lpQ = 1, vib = 0, vibDepth = 0 } = o;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (f2 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    osc.connect(g);
    let last = g;
    if (lp) { const f1 = biquad('lowpass', lp, lpQ); last.connect(f1); last = f1; }
    last.connect(out);
    if (vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = vib;
      lg.gain.value = vibDepth;
      lfo.connect(lg);
      lg.connect(osc.detune);
      lfo.start(t);
      lfo.stop(t + a + d + 0.1);
    }
    osc.start(t);
    osc.stop(t + a + d + 0.08);
    return osc;
  }

  /** Rauschen mit Hüllkurve und Filter (bandpass, lowpass, highpass); f2 wandert den Filter. */
  function noise(out, t, o) {
    const { d = 0.1, a = 0.002, peak = 0.4, type = 'bandpass', f = 1500, f2 = null, q = 1 } = o;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = biquad(type, f, q);
    if (f2 != null) flt.frequency.exponentialRampToValueAtTime(f2, t + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    src.connect(flt);
    flt.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 1.5, d + a + 0.1);
    src.stop(t + a + d + 0.1);
  }

  // ----- Klangbausteine für Panzer und Musik -----

  /** Metallisches Klirren: unharmonische Teiltöne. */
  function clank(out, t, peak = 0.3, base = 830) {
    [[1, 1], [1.47, 0.6], [2.31, 0.4]].forEach(([r, p]) => {
      tone(out, t, { f: jit(base * r), d: 0.35, peak: peak * p, a: 0.002 });
    });
    noise(out, t, { type: 'highpass', f: 5000, d: 0.02, peak: peak * 0.5 });
  }
  /** Glockenton: unharmonische Obertöne, lange Ausklingzeit. */
  function bell(out, t, f, peak = 0.1, dur = 1.6) {
    [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.9, 0.1]].forEach(([r, p], i) => {
      tone(out, t, { f: f * r, d: dur / (1 + i * 0.7), peak: peak * p, a: 0.002 });
    });
  }
  /** Gedämpftes Blech (Wah-Hülle): Thema und tiefe Akkorde. */
  function mutedBrass(out, t, f, dur, peak = 0.12) {
    const flt = biquad('lowpass', 380, 3);
    flt.frequency.setValueAtTime(380, t);
    flt.frequency.exponentialRampToValueAtTime(900, t + 0.09);
    flt.frequency.exponentialRampToValueAtTime(420, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.03);
    g.gain.setValueAtTime(peak * 0.9, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
    for (const [type, det] of [['sawtooth', -5], ['square', 6]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(flt);
      o.start(t);
      o.stop(t + dur + 0.25);
    }
    flt.connect(g);
    g.connect(out);
  }
  /** Gezupfter Bass (Pizzicato). */
  function pluck(out, t, f, peak = 0.3) {
    tone(out, t, { type: 'triangle', f, d: 0.26, peak, a: 0.003, lp: 1100 });
    tone(out, t, { type: 'sine', f: f * 2, d: 0.08, peak: peak * 0.2, a: 0.002 });
  }
  /** Marschierende Trommel mit Besen: Schlag plus Wischer. */
  function snare(out, t, peak = 0.2) {
    noise(out, t, { f: 2200, q: 0.9, d: 0.12, peak, a: 0.004 });
    tone(out, t, { f: 190, f2: 150, d: 0.06, peak: peak * 0.5 });
    noise(out, t + 0.01, { f: 4000, q: 1.2, d: 0.03, peak: peak * 0.3 });
  }
  /** Handtrommel (Darbuka-artig): gespannte Membran plus Schlag. */
  function handDrum(out, t, peak = 0.25) {
    tone(out, t, { f: 210, f2: 115, d: 0.2, peak, a: 0.002 });
    noise(out, t, { type: 'highpass', f: 1500, d: 0.03, peak: peak * 0.4 });
  }
  /** Bassdrum für die Festung. */
  function kick(out, t, peak = 0.6) {
    tone(out, t, { f: 85, f2: 38, d: 0.3, peak, a: 0.002 });
    noise(out, t, { type: 'lowpass', f: 300, d: 0.05, peak: peak * 0.3 });
  }

  // ----- Effekte -----

  /** Schuss: trockener Knall, kurzer Bumm, mechanischer Rückstoßklick. Gegner etwas tiefer und ferner. */
  function shot(out, t, enemy) {
    const j = enemy ? 0.9 : 1.1;
    const g = enemy ? 0.7 : 1;
    noise(out, t, { type: 'highpass', f: 1800, d: 0.04, peak: 0.5 * g });            // trockener Knall
    tone(out, t, { f: jit(150 * j), f2: 60, d: 0.12, peak: 0.7 * g });               // tiefer Körper
    tone(out, t + 0.02, { f: jit(70), f2: 35, d: 0.5, peak: 0.5 * g, lp: enemy ? 1800 : 3000 }); // Bumm
    tone(out, t + 0.03, { type: 'square', f: 900, d: 0.01, peak: 0.18 * g });        // Verschluss
    noise(out, t + 0.05, { f: 3000, d: 0.012, peak: 0.18 * g });                     // Rückstoßklick
  }

  function playEvent(ev) {
    switch (ev.type) {
      case 'fire': {
        const v = voice(ev.x, 0.6);
        if (!v) return;
        shot(v.out, v.t, ev.owner && ev.owner.kind === 'e');
        break;
      }
      case 'bounce': {                        // Querschläger: heller Metallton mit fallendem Pfeifen
        const v = voice(ev.x, 0.4);
        if (!v) return;
        tone(v.out, v.t, { f: jit(2400), f2: 2000, d: 0.3, peak: 0.25 });
        tone(v.out, v.t, { f: jit(3600), d: 0.2, peak: 0.1 });
        tone(v.out, v.t, { type: 'sawtooth', f: 1800, f2: 400, d: 0.35, peak: 0.07, lp: 3000 });
        break;
      }
      case 'shellpop': {                      // kleiner Knall, wenn eine Granate verpufft
        const v = voice(ev.x, 0.15);
        if (!v) return;
        noise(v.out, v.t, { f: 1400, q: 2, d: 0.08, peak: 0.35 });
        tone(v.out, v.t, { type: 'triangle', f: jit(500), f2: 250, d: 0.05, peak: 0.2 });
        break;
      }
      case 'shield': {                        // Granate prallt am Schild
        const v = voice(ev.x, 0.4);
        if (!v) return;
        tone(v.out, v.t, { f: jit(2200), d: 0.35, peak: 0.25 });
        tone(v.out, v.t, { f: jit(6072), d: 0.18, peak: 0.1 });
        break;
      }
      case 'minedrop': {                      // schwere Stahlscheibe auf dem Boden plus Klick
        const v = voice(ev.x, 0.5);
        if (!v) return;
        tone(v.out, v.t, { f: jit(90), f2: 50, d: 0.25, peak: 0.8 });
        noise(v.out, v.t, { type: 'lowpass', f: 600, d: 0.2, peak: 0.4 });
        noise(v.out, v.t + 0.12, { type: 'highpass', f: 4000, d: 0.01, peak: 0.3 });
        tone(v.out, v.t + 0.12, { f: jit(700), d: 0.15, peak: 0.1 });
        break;
      }
      case 'explode': {                       // tiefe Explosion mit Trümmern
        const v = voice(ev.x, 1.0, 2);
        if (!v) return;
        tone(v.out, v.t, { f: 60, f2: 25, d: 1.0, peak: 1.0 });
        noise(v.out, v.t, { type: 'lowpass', f: 800, d: 0.8, peak: 0.6, q: 0.8 });
        for (let i = 0; i < 6; i++) {
          noise(v.out, v.t + Math.random() * 0.6, { type: 'highpass', f: 2000, d: 0.05, peak: 0.15 });
        }
        break;
      }
      case 'cratebreak': {                    // Kiste oder Mauerstück bricht
        const v = voice(panX(ev), 0.3);
        if (!v) return;
        noise(v.out, v.t, { f: 1100, q: 1.2, d: 0.25, peak: 0.6 });
        tone(v.out, v.t, { type: 'triangle', f: 180, f2: 90, d: 0.14, peak: 0.4 });
        break;
      }
      case 'kill': {                          // Gegner: Explosion plus reißendes Metall
        const v = voice(ev.x, 0.8, 1);
        if (!v) return;
        tone(v.out, v.t, { f: 70, f2: 30, d: 0.6, peak: 0.7 });
        noise(v.out, v.t, { type: 'lowpass', f: 900, d: 0.5, peak: 0.4 });
        noise(v.out, v.t + 0.05, { f: 4000, f2: 1200, d: 0.6, peak: 0.25, q: 3 });
        tone(v.out, v.t + 0.05, { type: 'sawtooth', f: 300, f2: 90, d: 0.5, peak: 0.1, lp: 1200 });
        break;
      }
      case 'lifelost': {                      // Treffer: tiefer Schlag, dann Motor an und Ketten rollen aus dem Depot
        const v = voice(panX(ev), 1.8, 1);
        if (!v) return;
        tone(v.out, v.t, { f: 110, f2: 35, d: 0.55, peak: 0.9 });
        noise(v.out, v.t, { type: 'lowpass', f: 1200, d: 0.3, peak: 0.5 });
        noise(v.out, v.t, { type: 'highpass', f: 2000, d: 0.05, peak: 0.4 });
        tone(v.out, v.t + 0.25, { type: 'sawtooth', f: 40, f2: 70, a: 0.3, d: 0.9, peak: 0.12, lp: 400 });
        noise(v.out, v.t + 0.25, { f: 220, q: 0.8, a: 0.3, d: 1.4, peak: 0.12 });
        break;
      }
      case 'playerout': {                     // letzter Panzer: größerer Schlag, Motor stirbt ab
        const v = voice(panX(ev), 1.6, 1);
        if (!v) return;
        tone(v.out, v.t, { f: 70, f2: 25, d: 1.2, peak: 0.9 });
        noise(v.out, v.t, { type: 'lowpass', f: 700, d: 1.0, peak: 0.5 });
        tone(v.out, v.t + 0.1, { type: 'sawtooth', f: 120, f2: 30, d: 1.6, peak: 0.15, lp: 600 });
        break;
      }
      case 'lifegain': {                      // Reservepanzer kommt: Motor kommt an, Ketten, dann Klappern
        const v = voice(panX(ev), 1.8);
        if (!v) return;
        tone(v.out, v.t, { type: 'sawtooth', f: 50, f2: 90, a: 0.6, d: 1.3, peak: 0.12, lp: 500 });
        noise(v.out, v.t, { f: 220, q: 0.8, a: 0.5, d: 1.4, peak: 0.1 });
        clank(v.out, v.t + 1.2, 0.8, 520);
        break;
      }
      case 'respawn': {                       // Luke klappert
        const v = voice(ev.x, 0.5);
        if (!v) return;
        clank(v.out, v.t, 0.9, 830);
        clank(v.out, v.t + 0.12, 0.5, 520);
        break;
      }
      case 'alert': {                         // Motor dreht hoch
        const v = voice(ev.x, 0.8, 1);
        if (!v) return;
        tone(v.out, v.t, { type: 'sawtooth', f: 60, f2: 240, d: 0.8, peak: 0.2, lp: 900 });
        tone(v.out, v.t, { type: 'square', f: 120, f2: 480, d: 0.8, peak: 0.08, lp: 1200 });
        break;
      }
      case 'smoke': {                         // Rauchgranate zischt
        const v = voice(ev.x, 1.3);
        if (!v) return;
        noise(v.out, v.t, { f: 3000, q: 0.8, d: 1.2, peak: 0.15 });
        tone(v.out, v.t, { type: 'triangle', f: 400, d: 0.05, peak: 0.1 });
        break;
      }
      case 'bosshit': {                       // Koloss-Platte getroffen: Klang und dumpfer Schlag
        const v = voice(ev.x, 0.6, 2);
        if (!v) return;
        clank(v.out, v.t, 0.8, 300);
        tone(v.out, v.t, { f: 90, d: 0.3, peak: 0.5 });
        break;
      }
      case 'bossphase': {                     // Koloss wechselt die Phase: Motorbrüllen und Warnton
        const v = voice(ev.x, 1.6, 2);
        if (!v) return;
        tone(v.out, v.t, { type: 'sawtooth', f: 55, f2: 40, d: 1.5, peak: 0.25, lp: 500 });
        tone(v.out, v.t, { f: 50, f2: 25, d: 1.0, peak: 0.8 });
        tone(v.out, v.t + 0.2, { type: 'square', f: 440, d: 0.4, peak: 0.1, lp: 1500 });
        tone(v.out, v.t + 0.7, { type: 'square', f: 440, d: 0.4, peak: 0.1, lp: 1500 });
        break;
      }
      case 'play': {                          // Funk: kurzer Piep
        const v = voice(0, 0.3);
        if (!v) return;
        tone(v.out, v.t, { f: 660, d: 0.18, peak: 0.25 });
        tone(v.out, v.t + 0.2, { f: 880, d: 0.18, peak: 0.25 });
        break;
      }
      case 'missionstart': {                  // Funkknistern und Zweitonsignal
        const v = voice(0, 1.2, 2);
        if (!v) return;
        for (let i = 0; i < 6; i++) noise(v.out, v.t + i * 0.04, { type: 'highpass', f: 2000, d: 0.012, peak: 0.25 });
        tone(v.out, v.t + 0.3, { f: 880, d: 0.2, peak: 0.25 });
        tone(v.out, v.t + 0.55, { f: 660, d: 0.3, peak: 0.25 });
        break;
      }
      case 'missionclear': jingle('clear'); break;
      case 'over': jingle('over'); break;
      case 'finale': jingle('finale'); break;
      default: break;
    }
  }

  function panX(ev) { return ev && Number.isFinite(ev.x) ? ev.x : 0; }

  /** Jingles: 'clear' = Blech-Fanfare mit Motor, 'over' = Motor stirbt ab, 'finale' = Salven und Fanfare. */
  function jingle(kind) {
    if (!ctx) return;
    // Doppelaufruf (Ereignis plus direkter Aufruf) spielt nur einmal
    const now = ctx.currentTime;
    if (lastJingle.kind === kind && now - lastJingle.at < 1.5) return;
    lastJingle = { kind, at: now };
    const v = voice(0, 4, 2);
    if (!v) return;
    const t = v.t;
    if (kind === 'clear') {
      let at = 0;
      for (const [f, d] of [[293.7, 0.12], [349.2, 0.12], [440, 0.12], [587.3, 0.6]]) {
        mutedBrass(v.out, t + at, f, d, 0.16);
        at += d + 0.04;
      }
      tone(v.out, t + 0.7, { type: 'sawtooth', f: 60, f2: 300, d: 0.9, peak: 0.1, lp: 900 });
    } else if (kind === 'over') {
      tone(v.out, t, { type: 'sawtooth', f: 80, f2: 25, d: 2.2, peak: 0.2, lp: 600 });
      mutedBrass(v.out, t + 0.2, 146.8, 0.8, 0.12);
      mutedBrass(v.out, t + 1.1, 110, 0.8, 0.12);
      mutedBrass(v.out, t + 2.0, 73.4, 1.6, 0.12);
    } else if (kind === 'finale') {
      for (let i = 0; i < 4; i++) shot(v.out, t + i * 0.28, false);
      [146.8, 220, 293.7].forEach((f, i) => mutedBrass(v.out, t + 1.2 + i * 0.09, f, 2.6, 0.13));
      kick(v.out, t + 1.2, 0.7);
      bell(v.out, t + 2.2, 587.3, 0.08, 2.2);
    }
  }

  // ----- Musik -----
  function startScheduler() {
    if (!ctx || timer) return;
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.06;
    tick();
  }
  function tick() {
    timer = null;
    if (!ctx || mode === 'off') return;
    const horizon = ctx.currentTime + 0.12;
    while (nextTime < horizon) {
      scheduleStep(step, nextTime);
      nextTime += SIX;
      step++;
    }
    timer = setTimeout(tick, 25);
  }

  /**
   * Ein 16tel. Grundlage überall: gezupfter Bass als Puls.
   * Schicht 1 (ab Intensität 0.3): Schauplatz-Schlagzeug.
   * Schicht 2 (ab 0.45) und Lobby: das Thema, gedämpftes Blech (im Schnee: Glocken).
   * Schicht 3 (ab 0.5): tiefe Blechakkorde auf jedem zweiten Takt.
   * Schicht 4 (ab 0.85): Stöße auf den Taktanfang.
   */
  function scheduleStep(s, t) {
    const pos = s & 15;
    const bar = (s >> 4) & 7;
    const game = mode === 'game';
    const lobby = mode === 'lobby';
    if (!game && !lobby) return;
    const terr = game ? act : 0;                     // Lobby klingt wie die Wüste, nur leiser und ohne Trommeln
    const useB = game && intensity >= 0.7;
    const theme = useB ? LEAD_B : LEAD_A;
    const chords = useB ? CHORDS_B : CHORDS_A;
    const [rootL, q] = chords[bar];
    const root2 = midiOf(rootL + '2');
    const third = q === 'M' ? 4 : 3;
    const out = musicBus;
    const quiet = lobby ? 0.6 : 1;

    // Gezupfter Bass: Grundton, Quinte, Oktave, Quinte. In der Festung eine Oktave tiefer.
    if (pos % 4 === 0) {
      const offs = [0, 7, 12, 7][pos / 4];
      const oct = terr === 3 ? -12 : 0;
      pluck(out, t, midiHz(root2 + offs + oct), 0.34 * quiet);
    }
    if (game && intensity >= 0.5 && pos === 10) pluck(out, t, midiHz(root2 + 19), 0.12);

    // Schauplatz-Schlagzeug
    if (game && intensity >= 0.3) {
      if (terr === 0) {                       // Wüste: trocken und sparsam, Handtrommel
        if (pos === 6 || pos === 14) handDrum(out, t, 0.22);
      } else if (terr === 1) {                // Hafen: tief, Metall klirrt
        if (pos === 0 || pos === 8) clank(out, t, 0.12, 830);
        if (pos === 4 || pos === 12) snare(out, t, 0.08);   // leiser Besen
      } else if (terr === 2) {                // Schnee: weiche Besen
        if (pos === 4 || pos === 12) noise(out, t, { f: 4000, q: 0.8, d: 0.05, peak: 0.05 });
      } else {                                // Festung: schwere Trommeln, Marschwirbel
        if (pos === 0 || pos === 8) kick(out, t, 0.6);
        if (pos === 4 || pos === 12) snare(out, t, 0.2);
        if (pos % 2 === 1) noise(out, t, { f: 5500, q: 0.7, d: 0.05, peak: 0.02 });
      }
    }

    // Akkord-Bett in tiefem Blech, jeden zweiten Takt (nicht im Schnee)
    if (game && intensity >= 0.5 && pos === 0 && bar % 2 === 0 && terr !== 2) {
      const r = root2 + 12;
      for (const m of [r, r + third, r + 7]) mutedBrass(out, t, midiHz(m), BAR * 0.9, 0.035);
    }

    // Schnee: kalte Glocken auf den Akkordtönen
    if (game && terr === 2 && (pos === 2 || pos === 10)) {
      const r = root2 + 24;
      const tones = [r, r + third, r + 7];
      bell(out, t, midiHz(tones[(bar + (pos >> 3)) % 3]), 0.05, 1.8);
    }

    // Angespannt: Stöße
    if (game && intensity >= 0.85 && pos === 0) mutedBrass(out, t, midiHz(root2 + 12), 0.3, 0.08);

    // Thema
    if (game ? intensity >= 0.45 : true) {
      const note = theme[((bar * 16) + pos) % 128];
      if (note) {
        const dur = note.len * SIX;
        if (terr === 2 && game) {
          bell(out, t, midiHz(note.midi + 12), 0.09, Math.min(1.8, dur * 2));
        } else {
          mutedBrass(out, t, midiHz(note.midi), dur * 0.92, lobby ? 0.06 : 0.11);
        }
      }
    }
  }

  /** Anzahl fahrender Spielerpanzer, 0..4: Motor und Ketten werden weich nachgeregelt. */
  function setEnginesN(n) {
    const k = Math.max(0, Math.min(4, Math.floor(Number(n) || 0)));
    if (k === enginesN) return;
    enginesN = k;
    if (!ctx) return;
    const now = ctx.currentTime;
    engG.gain.setTargetAtTime(k ? 0.025 + 0.02 * k : 0, now, 0.25);
    trkG.gain.setTargetAtTime(k ? 0.012 * k : 0, now, 0.4);
    eng1.frequency.setTargetAtTime(36 + 4 * k, now, 0.3);
    eng2.frequency.setTargetAtTime(72 + 8 * k, now, 0.3);
  }

  function setMode(m) {
    mode = m;
    applyLevels(0.4);
    if (m !== 'off') startScheduler();
  }

  return {
    /** Erzeugt den AudioContext (in einer Nutzergeste aufrufen). */
    unlock() {
      if (!ctx) build();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return !!ctx;
    },
    setMusic(on) { musicOn = !!on; applyLevels(0.1); },
    setSfx(on) { sfxOn = !!on; applyLevels(0.05); },
    /** Schauplatz: 0 Wüste, 1 Hafen bei Nacht, 2 Schnee, 3 Festung. */
    setAct(n) { act = Math.max(0, Math.min(3, Math.floor(Number(n) || 0))); },
    setIntensity(v) { intensity = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5)); },
    /**
     * Anzahl fahrender Spielerpanzer, 0..4. Motor und Ketten werden weich nachgeregelt.
     * Wiederholte gleiche Werte sind billig (keine Arbeit).
     */
    setEngines: setEnginesN,
    /** Ereignisse aus sim.drainEvents(game). */
    handleEvents(events) {
      if (!ctx || !Array.isArray(events)) return;
      for (const ev of events) {
        if (!ev || typeof ev.type !== 'string') continue;
        if (ev.type === 'missionstart') {
          step = 0;
          nextTime = 0;
          setMode('game');
        }
        if (ev.type === 'over' || ev.type === 'finale') {
          playEvent(ev);
          mode = 'off';
          applyLevels(0.5);
          continue;
        }
        playEvent(ev);
      }
    },
    /** Ruhigere Fassung für die Aufstellung. */
    lobby() { setMode('lobby'); },
    /** Musik aus, Effekte bleiben. Motor wird leise gestellt. */
    stop() {
      mode = 'off';
      if (timer) { clearTimeout(timer); timer = null; }
      applyLevels(0.3);
      setEnginesN(0);
    },
    /** 'clear' (oder 'missionclear'), 'over' oder 'finale'. */
    jingle(kind) {
      const k = kind === 'missionclear' ? 'clear' : kind;
      if (k === 'clear') playEvent({ type: 'missionclear' });
      else if (k === 'over') playEvent({ type: 'over' });
      else if (k === 'finale') playEvent({ type: 'finale' });
    },
  };
}
