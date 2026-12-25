// Audio: alles per WebAudio synthetisiert, keine Dateien.
// Effekte: Leder, Holz, Dosen, Glas, Motoren, Horn, Pfeife. Musik: eigene Komposition in a-Moll, 104 bpm,
// mit Lookahead-Scheduler (ein Timer, der die nächsten 16tel plant).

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

// Eigene Themen. Jeder Takt hat 4 Schläge; Einträge: [Ton, Schläge].
// Thema A (acht Takte, ruhig, wehmütig) – Melodica-Stimme.
const THEME_A = [
  [['A4', 1], ['C5', 1], ['E5', 2]],
  [['D5', 1.5], ['C5', 0.5], ['B4', 1], ['A4', 1]],
  [['G4', 1], ['A4', 1], ['C5', 2]],
  [['B4', 2], ['A4', 1], ['G#4', 1]],
  [['E5', 2], ['F5', 1], ['E5', 1]],
  [['D5', 1], ['C5', 1], ['B4', 1], ['C5', 1]],
  [['A4', 2], ['E4', 1], ['A4', 1]],
  [['G4', 1], ['F4', 1], ['E4', 2]],
];
const CHORDS_A = [['A', 'm'], ['A', 'm'], ['F', 'M'], ['E', 'M'], ['A', 'm'], ['D', 'm'], ['F', 'M'], ['E', 'M']];

// Thema B (angespannt, Chromatik und kurze Stöße) – für Missionen mit hoher Intensität.
const THEME_B = [
  [['A4', .5], ['Bb4', .5], ['A4', .5], ['E4', .5], ['A4', 2]],
  [['C5', 1], ['B4', .5], ['A4', .5], ['G4', 1], ['F4', 1]],
  [['D4', .5], ['E4', .5], ['F4', .5], ['E4', .5], ['D4', 2]],
  [['E4', 1], ['G#4', 1], ['B4', 2]],
  [['A4', .5], ['B4', .5], ['C5', 1], ['B4', .5], ['A4', .5], ['G4', 1]],
  [['F4', 1], ['E4', 1], ['D4', 2]],
  [['C5', .5], ['D5', .5], ['E5', 1], ['C5', 1], ['A4', 1]],
  [['E4', 1], ['G#4', 1], ['E5', 2]],
];
const CHORDS_B = [['A', 'm'], ['A', 'm'], ['D', 'm'], ['E', 'M'], ['A', 'm'], ['D', 'm'], ['F', 'M'], ['E', 'M']];

/** Themen in 128 Positionen (16tel) je Phrase umwandeln: pos -> { midi, len } am Anfang eines Tons. */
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
 * createAudio() → { unlock, setMusic, setSfx, setAct, setIntensity, handleEvents, lobby, stop, jingle }
 * Der AudioContext entsteht erst in unlock() (Nutzergeste nötig). Vor unlock() tut alles nichts.
 */
export function createAudio() {
  let ctx = null;
  let master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let musicOn = true, sfxOn = true;
  let act = 0;
  let intensity = 0.5;
  let mode = 'off';                 // 'off' | 'game' | 'lobby'
  let timer = null, nextTime = 0, step = 0;
  const voiceEnds = [];

  function build() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try { ctx = new AC(); } catch (_) { return null; }
    master = ctx.createGain();
    master.gain.value = 0.85;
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
    applyLevels(0);
    return ctx;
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
    const { type = 'sine', f, f2 = null, a = 0.004, d = 0.2, peak = 0.5, lp = null, lpQ = 1, bp = null, vib = 0, vibDepth = 0 } = o;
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
    if (bp) { const f1 = biquad('bandpass', bp, lpQ); last.connect(f1); last = f1; }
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

  /** Rauschen mit Hüllkurve und Filter (bandpass, lowpass, highpass). */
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

  /** Halte-Ton für Musik und Pfeifen: Hüllkurve mit Sustain. */
  function sustain(out, t, o) {
    const { type = 'sawtooth', f, dur, peak = 0.1, a = 0.05, r = 0.1, lp = 1600, lpQ = 1, vib = 0, vibDepth = 0 } = o;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = f;
    if (vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = vib;
      lg.gain.value = vibDepth;
      lfo.connect(lg);
      lg.connect(osc.detune);
      lfo.start(t);
      lfo.stop(t + dur + r + 0.1);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + r);
    const flt = biquad('lowpass', lp, lpQ);
    osc.connect(flt);
    flt.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + r + 0.1);
  }

  // ----- Effekte -----
  function leder(v, power = 1) {               // Ballschuss: Lederdumpf plus Luft
    tone(v.out, v.t, { f: jit(120), f2: 46, d: 0.16, peak: 0.9 * power, a: 0.002 });
    noise(v.out, v.t, { f: 900, f2: 2400, d: 0.22, peak: 0.22 * power, q: 0.7 });
  }
  function stomp(out, t, peak = 0.35) {        // Stampfen einer kleinen Menge
    tone(out, t, { f: 115, f2: 48, d: 0.16, peak, a: 0.003 });
    noise(out, t, { type: 'lowpass', f: 500, d: 0.1, peak: peak * 0.35, q: 0.7 });
  }
  function clap(out, t, peak = 0.16) {          // Klatschen: drei kleine Schläge
    for (const dt of [0, 0.012, 0.027]) {
      noise(out, t + dt + Math.random() * 0.004, { f: 1400, d: 0.03, peak: peak * (0.8 + Math.random() * 0.4), q: 1.5 });
    }
  }
  function whistle(out, t, dur, f, peak = 0.5, f2 = null) {   // Pfeife mit Vibrato
    sustain(out, t, { type: 'sine', f, dur, peak, a: 0.02, r: 0.05, lp: 9000, vib: 26, vibDepth: 55 });
    if (f2) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f2, t + dur);
      const g = ctx.createGain();
      g.gain.value = peak * 0.25;
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    noise(out, t, { f: f, q: 22, d: dur, peak: peak * 0.12, a: 0.03 });   // Atem in der Pfeife
  }
  function brass(out, t, f, dur, peak = 0.18) {
    const flt = biquad('lowpass', 500, 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.04);
    g.gain.setValueAtTime(peak * 0.9, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    flt.frequency.setValueAtTime(500, t);
    flt.frequency.exponentialRampToValueAtTime(2200, t + 0.06);
    flt.frequency.exponentialRampToValueAtTime(900, t + dur);
    for (const [type, det] of [['sawtooth', -6], ['square', 5]]) {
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
  function horn(out, t, f, dur, peak = 0.22) {  // tiefes Stadionhorn
    const flt = biquad('lowpass', 350, 2);
    flt.frequency.setValueAtTime(320, t);
    flt.frequency.exponentialRampToValueAtTime(950, t + 0.12);
    flt.frequency.exponentialRampToValueAtTime(600, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.08);
    g.gain.setValueAtTime(peak * 0.9, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    for (const [type, det] of [['sawtooth', -9], ['sawtooth', 9]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 5;
      lg.gain.value = 12;
      lfo.connect(lg);
      lg.connect(o.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.4);
      o.connect(flt);
      o.start(t);
      o.stop(t + dur + 0.4);
    }
    flt.connect(g);
    g.connect(out);
  }

  function playEvent(ev) {
    switch (ev.type) {
      case 'fire': {
        const v = voice(ev.x, 0.4);
        if (!v) return;
        leder(v, ev.owner && ev.owner.kind === 'e' ? 0.7 : 1);
        break;
      }
      case 'bounce': {
        const v = voice(ev.x, 0.1);
        if (!v) return;
        noise(v.out, v.t, { f: 2600, q: 6, d: 0.035, peak: 0.5 });
        tone(v.out, v.t, { type: 'triangle', f: jit(1500), f2: 1100, d: 0.05, peak: 0.25 });
        break;
      }
      case 'ballpop': {
        const v = voice(ev.x, 0.15);
        if (!v) return;
        tone(v.out, v.t, { f: jit(900), f2: 260, d: 0.12, peak: 0.5 });
        noise(v.out, v.t, { type: 'highpass', f: 3000, d: 0.05, peak: 0.35 });
        break;
      }
      case 'shield': {
        const v = voice(ev.x, 0.4);
        if (!v) return;
        tone(v.out, v.t, { f: jit(2200), d: 0.35, peak: 0.25 });
        tone(v.out, v.t, { f: jit(6072), d: 0.18, peak: 0.1 });
        tone(v.out, v.t, { f: jit(3140), d: 0.25, peak: 0.12 });
        break;
      }
      case 'potdrop': {                       // Blechdose
        const v = voice(ev.x, 0.7);
        if (!v) return;
        for (const r of [1, 2.32, 4.25, 6.63]) {
          tone(v.out, v.t, { type: 'triangle', f: jit(380 * r), d: 0.6 / r, peak: 0.22 / r });
        }
        tone(v.out, v.t + 0.14, { type: 'triangle', f: jit(300), d: 0.4, peak: 0.2 });
        noise(v.out, v.t, { type: 'highpass', f: 4000, d: 0.05, peak: 0.25 });
        break;
      }
      case 'explode': {                       // tiefer, kreidiger Knall
        const v = voice(ev.x, 1.0, 2);
        if (!v) return;
        tone(v.out, v.t, { f: 70, f2: 28, d: 0.9, peak: 1.0, a: 0.004 });
        tone(v.out, v.t, { type: 'triangle', f: 110, f2: 45, d: 0.6, peak: 0.5 });
        noise(v.out, v.t, { type: 'lowpass', f: 900, d: 0.7, peak: 0.5, q: 0.8 });
        noise(v.out, v.t, { f: 3000, d: 0.12, peak: 0.25 });
        break;
      }
      case 'cratebreak': {
        const v = voice(panX(ev), 0.3);
        if (!v) return;
        noise(v.out, v.t, { f: 1100, q: 1.2, d: 0.25, peak: 0.6 });
        tone(v.out, v.t, { type: 'triangle', f: 180, f2: 90, d: 0.14, peak: 0.4 });
        noise(v.out, v.t, { type: 'highpass', f: 3500, d: 0.08, peak: 0.3 });
        break;
      }
      case 'kill': {                          // Metall-Geklapper mit fallender Tonhöhe
        const v = voice(ev.x, 0.6, 1);
        if (!v) return;
        const base = ev.kind === 'p' ? 900 : 1500;
        for (let i = 0; i < 5; i++) {
          const t = v.t + i * 0.07;
          tone(v.out, t, { type: 'square', f: jit(base * Math.pow(0.78, i)), d: 0.09, peak: 0.12, lp: 3000 });
          noise(v.out, t, { f: base * 1.5, d: 0.05, peak: 0.18 });
        }
        break;
      }
      case 'lampout': {                       // Lampe bricht, Summen erlischt
        const v = voice(panX(ev), 1.0, 1);
        if (!v) return;
        noise(v.out, v.t, { type: 'highpass', f: 5000, d: 0.25, peak: 0.6 });
        for (let i = 0; i < 5; i++) {
          tone(v.out, v.t + 0.01 * i, { f: jit(2600 + Math.random() * 2000), d: 0.12, peak: 0.12 });
        }
        tone(v.out, v.t, { type: 'square', f: 110, f2: 30, d: 0.9, peak: 0.12, lp: 700 });
        break;
      }
      case 'playerout': {
        const v = voice(panX(ev), 1.6, 1);
        if (!v) return;
        tone(v.out, v.t, { type: 'square', f: 120, f2: 25, d: 1.5, peak: 0.13, lp: 600 });
        tone(v.out, v.t, { f: 80, f2: 40, d: 0.4, peak: 0.8 });
        break;
      }
      case 'lampon': {                        // Relais klackt, Summen steigt
        const v = voice(panX(ev), 0.9);
        if (!v) return;
        tone(v.out, v.t, { type: 'square', f: 320, d: 0.02, peak: 0.3, lp: 1200 });
        noise(v.out, v.t, { f: 1800, d: 0.015, peak: 0.4 });
        tone(v.out, v.t + 0.03, { type: 'sawtooth', f: 50, f2: 100, a: 0.25, d: 0.7, peak: 0.12, lp: 500 });
        tone(v.out, v.t + 0.03, { f: 100, a: 0.3, d: 0.9, peak: 0.08 });
        break;
      }
      case 'respawn': {                       // aufsteigende Töne und ein Schwung
        const v = voice(ev.x, 0.6);
        if (!v) return;
        [392, 523, 659, 784].forEach((f, i) => tone(v.out, v.t + i * 0.07, { type: 'triangle', f: jit(f), d: 0.09, peak: 0.22 }));
        noise(v.out, v.t, { type: 'highpass', f: 2000, f2: 6000, d: 0.4, peak: 0.12 });
        break;
      }
      case 'alert': {                         // Kehrmaschine dreht hoch
        const v = voice(ev.x, 0.7, 1);
        if (!v) return;
        tone(v.out, v.t, { type: 'sawtooth', f: 80, f2: 240, d: 0.6, peak: 0.18, lp: 900 });
        tone(v.out, v.t, { type: 'square', f: 40, f2: 120, d: 0.6, peak: 0.08, lp: 500 });
        break;
      }
      case 'smoke': {
        const v = voice(ev.x, 1.1);
        if (!v) return;
        noise(v.out, v.t, { f: 1200, f2: 800, d: 1.0, peak: 0.18, q: 0.6 });
        break;
      }
      case 'bosshit': {                       // tiefes Horn plus Schlag
        const v = voice(ev.x, 0.7, 2);
        if (!v) return;
        horn(v.out, v.t, 110, 0.5, 0.2);
        noise(v.out, v.t, { f: 400, d: 0.15, peak: 0.3 });
        break;
      }
      case 'bossphase': {
        const v = voice(ev.x, 1.6, 2);
        if (!v) return;
        horn(v.out, v.t, 110, 1.2, 0.22);
        horn(v.out, v.t, 138.6, 1.2, 0.18);
        horn(v.out, v.t, 165, 1.2, 0.16);
        tone(v.out, v.t, { f: 70, f2: 35, d: 0.7, peak: 0.6 });
        break;
      }
      case 'play': {
        const v = voice(0, 0.3);
        if (!v) return;
        whistle(v.out, v.t, 0.2, 2800, 0.45);
        break;
      }
      case 'missionstart': {                  // Schiedsrichter-Doppelpfiff
        const v = voice(0, 1.0, 2);
        if (!v) return;
        whistle(v.out, v.t, 0.22, 2750, 0.5);
        whistle(v.out, v.t + 0.3, 0.38, 2750, 0.5);
        break;
      }
      case 'missionclear': jingle('clear'); break;
      case 'over': jingle('over'); break;
      case 'finale': jingle('finale'); break;
      default: break;
    }
  }

  function panX(ev) { return ev && Number.isFinite(ev.x) ? ev.x : 0; }

  /** Kurze Jingles; 'clear' = Stoß aus Blech, 'over' = drei lange Pfiffe, 'finale' = Fanfare mit Klatschen. */
  let lastJingle = { kind: null, at: -10 };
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
      const notes = [[220, 0.12], [277.2, 0.12], [329.6, 0.12], [440, 0.7]];
      let at = 0;
      for (const [f, d] of notes) { brass(v.out, t + at, f, d, 0.2); at += d + 0.04; }
      clap(v.out, t + 0.5, 0.12);
    } else if (kind === 'over') {
      whistle(v.out, t, 0.9, 2600, 0.5);
      whistle(v.out, t + 1.2, 0.9, 2600, 0.5);
      whistle(v.out, t + 2.4, 1.6, 2600, 0.5, 1900);
    } else if (kind === 'finale') {
      [220, 277.2, 329.6, 440].forEach((f, i) => brass(v.out, t + i * 0.09, f, 2.6, 0.17));
      for (let i = 0; i < 12; i++) clap(v.out, t + 0.6 + i * 0.12, 0.2);
      tone(v.out, t + 0.6, { f: 90, f2: 40, d: 0.4, peak: 0.6 });
      whistle(v.out, t + 0.1, 0.5, 2800, 0.4);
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

  function scheduleStep(s, t) {
    const pos = s & 15;
    const bar = (s >> 4) & 7;
    const game = mode === 'game';
    const lobby = mode === 'lobby';
    if (!game && !lobby) return;
    const useB = game && intensity >= 0.7;
    const theme = useB ? LEAD_B : LEAD_A;
    const chords = useB ? CHORDS_B : CHORDS_A;
    const [rootL, q0] = chords[bar];
    const turned = game && act === 3 && q0 === 'm';    // Akt 3: wird Dur
    const q = turned ? 'M' : q0;
    const rootPc = PC[rootL];
    const third = q === 'M' ? 4 : 3;
    const out = musicBus;
    const lobbyF = lobby ? 0.6 : 1;

    // Kontrabass-Puls: jeder Schlag
    if (pos % 4 === 0) {
      const offs = [0, 7, 12, 7][pos / 4];
      const f = midiHz(midiOf(rootL + '2') + offs);
      const dark = game && act === 1;
      tone(out, t, { type: 'triangle', f, d: 0.36, peak: (dark ? 0.34 : 0.28) * lobbyF, a: 0.006, lp: dark ? 300 : 420 });
      tone(out, t, { type: 'sine', f, d: 0.25, peak: 0.12 * lobbyF, a: 0.004 });
      noise(out, t, { type: 'lowpass', f: 320, d: 0.03, peak: 0.08 * lobbyF });
    }

    // Stampfen und Klatschen der leeren Tribüne
    if (pos === 0 || pos === 8) stomp(out, t, (game && intensity > 0.6 ? 0.3 : 0.22) * lobbyF);
    if (pos === 4 || pos === 12) clap(out, t, (game ? 0.13 : 0.08) * lobbyF);
    if (game && intensity >= 0.85 && pos % 4 === 2) stomp(out, t, 0.16);

    // Bürstenschlagzeug (Schicht 1)
    if (game && intensity >= 0.3) {
      if (pos % 2 === 0) noise(out, t, { f: 5500, q: 0.7, d: 0.06, peak: 0.025 });
      if (pos === 4 || pos === 12) noise(out, t, { f: 1900, q: 0.9, d: 0.16, peak: 0.12, a: 0.01 });
    }

    // Dunkler oder heller Pad-Akkord, einmal pro Takt
    if (pos === 0 && game && (act === 1 || act === 3)) {
      const r = midiOf(rootL + '3');
      const tones = [r, r + third, r + 7];
      for (const m of tones) {
        sustain(out, t, {
          type: act === 1 ? 'sawtooth' : 'triangle',
          f: midiHz(m), dur: BAR - 0.05, peak: (act === 1 ? 0.035 : 0.05),
          a: 0.25, r: 0.4, lp: act === 1 ? 520 : 1100,
        });
      }
    }

    // Regen (Akt 2): Arpeggio, Tropfen und Rauschen
    if (game && act === 2) {
      const r = midiOf(rootL + '4');
      const tones = [r, r + third, r + 7, r + 12];
      const idx = [0, 1, 2, 1][pos % 4];
      tone(out, t, { type: 'sine', f: midiHz(tones[idx]), d: 0.1, peak: 0.03 });
      if (pos === 2 || pos === 10) {
        if (Math.random() < 0.5) tone(out, t, { f: 1700 + Math.random() * 1400, d: 0.06, peak: 0.035 });
      }
      if (pos === 0) noise(out, t, { type: 'highpass', f: 4500, d: BAR, peak: 0.012, a: 0.4 });
    }

    // Spannungspuls (sehr hohe Intensität)
    if (game && intensity >= 0.85 && pos % 4 === 0) {
      tone(out, t, { f: 62, f2: 48, d: 0.2, peak: 0.14 });
    }

    // Melodica: das Thema (Schicht 2)
    if (game ? intensity >= 0.45 : true) {
      const note = theme[((bar * 16) + pos) % 128];
      if (note) {
        let m = note.midi;
        if (turned && (m % 12) === ((rootPc + 3) % 12)) m += 1; // Terz zu Dur
        const dur = note.len * SIX;
        sustain(out, t, {
          type: 'sawtooth', f: midiHz(m), dur: dur * 0.92, peak: (lobby ? 0.075 : 0.12),
          a: 0.05, r: 0.1, lp: lobby ? 1300 : 1700, vib: 5.2, vibDepth: 14,
        });
        noise(out, t, { f: midiHz(m) * 2, q: 8, d: dur, peak: 0.012, a: 0.05 });
      }
    }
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
    setAct(n) { act = Math.max(0, Math.min(3, Math.floor(Number(n) || 0))); },
    setIntensity(v) { intensity = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5)); },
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
    /** Musik aus, Effekte bleiben. */
    stop() {
      mode = 'off';
      if (timer) { clearTimeout(timer); timer = null; }
      applyLevels(0.3);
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
