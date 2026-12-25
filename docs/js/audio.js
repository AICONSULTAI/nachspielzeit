// Audio: alles per WebAudio synthetisiert, keine Dateien.
// Stil: rund, fröhlich, Spielzeug-Konsole. Effekte sind Plops, Pops, Boings und Pings, nichts Metallisches.
// Musik: eigene Melodie in C-Dur, 126 bpm, leichter Swing, zwei Teile (A und B) à 8 Takte.
// Vier Schauplätze spielen dieselbe Melodie in anderer Farbe; Schauplatz 3 wechselt in die Molltonart der Parallele.

const BPM = 126;
const SIX = 60 / BPM / 4;            // ein Sechzehntel in Sekunden
const PART = 128;                    // 8 Takte à 16 Sechzehntel
const LOOP = PART * 2;               // Teil A, dann Teil B
const SWING = 0.12 * SIX;            // ungerade Sechzehntel etwas später
const FIELD_W = 26;                  // Breite des Spielfelds (für die Stereoposition)
const MAX_VOICES = 14;

/** Notenname (z. B. "C#4", "Bb3") → MIDI-Nummer. C4 = 60, A4 = 69. */
export function midiOf(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(String(name));
  if (!m) throw new Error('Ungültige Note: ' + name);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + acc;
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const panFor = (x) => (Number.isFinite(x) ? Math.max(-1, Math.min(1, (x / FIELD_W) * 2 - 1)) * 0.8 : 0);
const jit = (f) => f * (1 + (Math.random() - 0.5) * 0.05);   // kleine Tonhöhenstreuung

/** Melodie als Text: "E5:4" = Note E5 für 4 Sechzehntel, "r:n" = Pause. "|" trennt Takte. */
function buildLead(text) {
  const arr = new Array(PART).fill(null);
  let pos = 0;
  for (const tok of text.split(/\s+/)) {
    if (!tok) continue;
    if (tok === '|') {
      if (pos % 16 !== 0) throw new Error('Takt stimmt nicht bei Sechzehntel ' + pos);
      continue;
    }
    const [name, len] = tok.split(':');
    const n = Number(len);
    if (!(n > 0)) throw new Error('Länge fehlt: ' + tok);
    if (name !== 'r') arr[pos] = { m: midiOf(name), len: n };
    pos += n;
  }
  if (pos !== PART) throw new Error('Thema hat ' + pos + ' Sechzehntel, nicht ' + PART);
  return arr;
}

const LEAD_A = buildLead(`
  E5:4 G5:4 C6:4 G5:4 |
  A5:4 G5:4 F5:4 D5:4 |
  E5:2 F5:2 G5:4 E5:4 C5:4 |
  D5:8 C5:8 |
  C5:4 E5:4 G5:4 A5:4 |
  G5:8 E5:4 D5:4 |
  E5:4 G5:4 B5:4 C6:4 |
  G5:8 C6:4 C5:4 |`);
const LEAD_B = buildLead(`
  G5:4 A5:4 G5:4 E5:4 |
  C6:8 B5:4 A5:4 |
  F5:4 A5:4 C6:4 A5:4 |
  G5:8 F5:4 E5:4 |
  D5:4 F5:4 A5:4 D6:4 |
  C6:4 B5:4 A5:4 G5:4 |
  E5:4 G5:4 C6:8 |
  G5:8 E5:4 C5:4 |`);

const CH_A = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G'];
const CH_B = ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'C'];
const CHORDS = {
  C: { top: [60, 64, 67], root: 36, fifth: 43 },
  Am: { top: [57, 60, 64], root: 33, fifth: 40 },
  F: { top: [53, 57, 60], root: 41, fifth: 48 },
  G: { top: [55, 59, 62], root: 43, fifth: 50 },
};

/** Schauplatz 3: Molltonart der Parallele. Nur Terzen und Sexten werden gesenkt. */
const toMinor = (m) => {
  const pc = ((m % 12) + 12) % 12;
  return pc === 4 || pc === 9 || pc === 11 ? m - 1 : m;
};

/**
 * createAudio() → { unlock, setMusic, setSfx, setAct, setIntensity, setEngines, handleEvents, lobby, stop, jingle }
 * Der AudioContext entsteht erst in unlock() (Nutzergeste nötig). Vor unlock() tut alles nichts.
 */
export function createAudio() {
  let ctx = null;
  let master = null, sfxBus = null, musicBus = null, engineBus = null, noiseBuf = null;
  let engG = null, puttG = null, trkG = null, eng1 = null, eng2 = null;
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
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    buildEngines();
    applyLevels(0);
    return ctx;
  }

  /**
   * Motor: leises Putt-Putt. Ein langsamer Tremolo-Oszillator macht das Tuckern,
   * die Pegel bleiben klein. Ketten-Rumpeln wie bisher, nur ganz leise.
   */
  function buildEngines() {
    engineBus = ctx.createGain();
    engineBus.connect(sfxBus);
    engG = ctx.createGain();
    engG.gain.value = 0;
    puttG = ctx.createGain();
    puttG.gain.value = 0.6;
    engG.connect(puttG);
    puttG.connect(engineBus);
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 4.2;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.4;
    lfo.connect(lfoDepth);
    lfoDepth.connect(puttG.gain);
    lfo.start();
    eng1 = ctx.createOscillator();
    eng1.type = 'sawtooth';
    eng1.frequency.value = 40;
    const l1 = biquad('lowpass', 220, 0.7);
    eng1.connect(l1);
    l1.connect(engG);
    eng2 = ctx.createOscillator();
    eng2.type = 'square';
    eng2.frequency.value = 80;
    const l2 = biquad('lowpass', 260, 0.7);
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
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
    const level = !musicOn ? 0 : mode === 'lobby' ? 0.13 : 0.2;   // Musik deutlich leiser als Effekte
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

  /** Runder Ton mit weicher Hüllkurve; f2 = Tonhöhe am Ende (Pitch-Fall oder -Anstieg). */
  function osc(out, t, o) {
    const { type = 'sine', f, f2 = null, a = 0.004, d = 0.2, peak = 0.4, lp = null, q = 0.7 } = o;
    const src = ctx.createOscillator();
    src.type = type;
    src.frequency.setValueAtTime(f, t);
    if (f2 != null) src.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    if (lp) {
      const b = biquad('lowpass', lp, q);
      src.connect(b);
      b.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(out);
    src.start(t);
    src.stop(t + d + 0.05);
  }

  /** Kurzer Geräuschstoß (Plop, Poof, Klatschen, Shaker). */
  function noiseBurst(out, t, o) {
    const { type = 'bandpass', f = 1500, q = 1, d = 0.05, peak = 0.3 } = o;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const b = biquad(type, f, q);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(b);
    b.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + d + 0.05);
  }

  // ----- Musikinstrumente (alle über den Musik-Bus, außer die Effekte nutzen einen Kanal) -----
  const M = (t, o) => osc(musicBus, t, o);
  function marimba(out, t, m, peak = 0.22) {
    osc(out, t, { f: hz(m), d: 0.55, a: 0.002, peak });
    osc(out, t, { f: hz(m) * 4, d: 0.12, a: 0.002, peak: peak * 0.22 });
  }
  function toyPiano(t, m) {
    M(t, { type: 'square', f: hz(m), d: 0.4, a: 0.003, peak: 0.07, lp: 2400 });
    M(t, { f: hz(m), d: 0.35, a: 0.003, peak: 0.14 });
  }
  function glock(t, m) {
    M(t, { f: hz(m), d: 0.7, a: 0.002, peak: 0.18 });
    M(t, { f: hz(m) * 2.76, d: 0.25, a: 0.002, peak: 0.05 });
  }
  /** Ukulele-artiges Zupfen: Akkord, der schnell aufgestrichen wird. */
  function ukeStrum(t, notes) {
    notes.forEach((m, i) => M(t + i * 0.022, { type: 'triangle', f: hz(m), d: 0.35, a: 0.002, peak: 0.07, lp: 2600 }));
  }
  /** Ziehharmonika-artig: zwei leicht verstimmte Sägezähne, weich gefiltert. */
  function accordion(t, notes, d) {
    for (const m of notes) {
      M(t, { type: 'sawtooth', f: hz(m), d, a: 0.05, peak: 0.03, lp: 900 });
      M(t, { type: 'sawtooth', f: hz(m) * 1.004, d, a: 0.05, peak: 0.03, lp: 900 });
    }
  }
  function roundBass(t, m, d) { M(t, { f: hz(m), d, a: 0.01, peak: 0.34 }); }
  function pizz(t, m) { M(t, { type: 'triangle', f: hz(m), d: 0.18, a: 0.002, peak: 0.26, lp: 900 }); }
  function bongo(t, hi) {
    const f0 = hi ? 560 : 380;
    M(t, { f: f0, f2: f0 * 0.7, d: 0.12, a: 0.002, peak: 0.25 });
    noiseBurst(musicBus, t, { type: 'bandpass', f: 2500, q: 1, d: 0.015, peak: 0.06 });
  }
  function shaker(t) { noiseBurst(musicBus, t, { type: 'highpass', f: 7000, q: 0.7, d: 0.035, peak: 0.05 }); }
  function clap(t) {
    for (const k of [0, 0.011, 0.022]) noiseBurst(musicBus, t + k, { type: 'bandpass', f: 1500, q: 1.2, d: 0.03, peak: 0.22 });
    noiseBurst(musicBus, t + 0.02, { type: 'bandpass', f: 1200, q: 1, d: 0.14, peak: 0.08 });
  }
  function sleigh(t) {
    noiseBurst(musicBus, t, { type: 'highpass', f: 6500, q: 0.8, d: 0.05, peak: 0.05 });
    M(t, { f: 3500, d: 0.05, a: 0.002, peak: 0.02 });
  }
  function woodTick(t) { M(t, { f: 1800, d: 0.03, a: 0.002, peak: 0.1 }); }
  /** Pfeifen als Antwort: Tonhöhe rutscht von a nach b. */
  function whistle(t, a, b, d) { M(t, { f: hz(a), f2: hz(b), d, a: 0.03, peak: 0.09 }); }

  /** Melodie je Schauplatz: Marimba, helle Marimba, Glockenspiel (Schnee), Spielzeugklavier (Festung). */
  function playLead(t, m) {
    if (act === 0) marimba(musicBus, t, m);
    else if (act === 1) marimba(musicBus, t, m, 0.25);
    else if (act === 2) glock(t, m);
    else toyPiano(t, m);
  }

  // ----- Effekte (spielerisch, keine Panzer- oder Metallgeräusche) -----
  function playEvent(ev) {
    switch (ev.type) {
      case 'fire': {                          // runder Pop mit kurzem Tonfall nach unten
        const v = voice(ev.x, 0.3);
        if (!v) return;
        if (ev.owner && ev.owner.kind === 'e') {    // Gegner: tieferes "bup"
          osc(v.out, v.t, { f: jit(330), f2: 160, d: 0.16, peak: 0.4 });
          noiseBurst(v.out, v.t, { type: 'bandpass', f: 500, q: 1, d: 0.05, peak: 0.12 });
        } else {
          osc(v.out, v.t, { f: jit(520), f2: 260, d: 0.12, peak: 0.45 });
          noiseBurst(v.out, v.t, { type: 'bandpass', f: 1200, q: 1, d: 0.03, peak: 0.15 });
        }
        break;
      }
      case 'bounce': {                        // helles Boing-Ping, mit jedem Abprall höher
        const v = voice(ev.x, 0.5);
        if (!v) return;
        const n = Math.min(5, Math.max(0, Math.floor(Number(ev.bounces ?? ev.n ?? 0) || 0)));
        const base = 900 * Math.pow(1.12, n);
        osc(v.out, v.t, { f: jit(base), f2: base * 1.6, d: 0.22, peak: 0.32 });
        osc(v.out, v.t, { f: jit(base * 2.5), d: 0.15, peak: 0.08 });
        break;
      }
      case 'shellpop': {                      // kleines Plopp
        const v = voice(ev.x, 0.1);
        if (!v) return;
        osc(v.out, v.t, { f: jit(700), f2: 400, d: 0.07, peak: 0.25 });
        break;
      }
      case 'shield': {                        // Ping am Schild
        const v = voice(ev.x, 0.2);
        if (!v) return;
        osc(v.out, v.t, { f: jit(1900), d: 0.12, peak: 0.2 });
        osc(v.out, v.t, { f: jit(3800), d: 0.06, peak: 0.05 });
        break;
      }
      case 'minedrop': {                      // weiches Plopp mit Bläschen
        const v = voice(ev.x, 0.25);
        if (!v) return;
        osc(v.out, v.t, { f: jit(260), f2: 90, d: 0.2, peak: 0.55 });
        osc(v.out, v.t + 0.02, { f: jit(520), f2: 760, d: 0.09, peak: 0.18 });
        break;
      }
      case 'explode': {                       // sanftes Poof mit tiefem Bumm, ohne Scheppern
        const v = voice(ev.x, 0.7);
        if (!v) return;
        noiseBurst(v.out, v.t, { type: 'lowpass', f: 900, q: 0.7, d: 0.55, peak: 0.6 });
        osc(v.out, v.t, { f: jit(110), f2: 45, d: 0.4, peak: 0.55 });
        break;
      }
      case 'cratebreak': {                    // Kiste klappt weg wie ein Holzklotz
        const v = voice(ev.x, 0.25);
        if (!v) return;
        noiseBurst(v.out, v.t, { type: 'bandpass', f: 800, q: 1.5, d: 0.12, peak: 0.3 });
        osc(v.out, v.t, { type: 'triangle', f: jit(330), f2: 170, d: 0.12, peak: 0.25 });
        break;
      }
      case 'kill': {                          // Poof plus schneller Glitzer nach oben
        const v = voice(ev.x, 0.9, 1);
        if (!v) return;
        noiseBurst(v.out, v.t, { type: 'lowpass', f: 1100, q: 0.7, d: 0.45, peak: 0.4 });
        osc(v.out, v.t, { f: jit(150), f2: 55, d: 0.3, peak: 0.35 });
        [84, 88, 91].forEach((m, i) => osc(v.out, v.t + 0.12 + i * 0.06, { type: 'triangle', f: hz(m), d: 0.12, peak: 0.14 }));
        break;
      }
      case 'lifelost': {                      // lustiger Abwärts-Pfiff, dann das Putt-Putt des Ersatzpanzers
        const v = voice(ev.x, 1.3, 1);
        if (!v) return;
        osc(v.out, v.t, { type: 'triangle', f: 1000, f2: 250, d: 0.45, peak: 0.35 });
        for (let i = 0; i < 5; i++) osc(v.out, v.t + 0.5 + i * 0.11, { type: 'sawtooth', f: jit(88), f2: 70, d: 0.07, peak: 0.22, lp: 520 });
        break;
      }
      case 'playerout': {                     // trauriger Vier-Ton-Abstieg
        const v = voice(0, 1.1, 2);
        if (!v) return;
        [67, 65, 64, 60].forEach((m, i) => osc(v.out, v.t + i * 0.22, { type: 'triangle', f: hz(m), d: 0.3, peak: 0.3, lp: 2000 }));
        break;
      }
      case 'lifegain': {                      // fröhliches Arpeggio
        const v = voice(ev.x, 0.6, 1);
        if (!v) return;
        [72, 76, 79, 84].forEach((m, i) => osc(v.out, v.t + i * 0.065, { type: 'triangle', f: hz(m), d: 0.22, peak: 0.25 }));
        break;
      }
      case 'respawn': {                       // kleines Tock, wie eine Luke, die hochspringt
        const v = voice(ev.x, 0.15);
        if (!v) return;
        osc(v.out, v.t, { type: 'triangle', f: jit(700), f2: 500, d: 0.06, peak: 0.3 });
        osc(v.out, v.t + 0.05, { type: 'triangle', f: 1050, d: 0.05, peak: 0.18 });
        break;
      }
      case 'alert': {                         // überraschtes Quietschen
        const v = voice(ev.x, 0.3);
        if (!v) return;
        osc(v.out, v.t, { type: 'triangle', f: jit(500), f2: 1400, d: 0.2, peak: 0.25 });
        break;
      }
      case 'smoke': {                         // Psst
        const v = voice(ev.x, 0.4);
        if (!v) return;
        noiseBurst(v.out, v.t, { type: 'highpass', f: 3000, q: 0.7, d: 0.35, peak: 0.14 });
        break;
      }
      case 'bosshit': {                       // tiefes Boing mit Bonk
        const v = voice(ev.x, 0.4, 1);
        if (!v) return;
        osc(v.out, v.t, { f: jit(240), f2: 120, d: 0.3, peak: 0.5 });
        osc(v.out, v.t, { type: 'triangle', f: 330, d: 0.08, peak: 0.3 });
        break;
      }
      case 'bossphase': {                     // komische Warnung: Zwei-Ton-Wackeln
        const v = voice(ev.x, 0.5, 2);
        if (!v) return;
        osc(v.out, v.t, { type: 'triangle', f: 300, f2: 600, d: 0.18, peak: 0.3 });
        osc(v.out, v.t + 0.2, { type: 'triangle', f: 600, f2: 300, d: 0.18, peak: 0.3 });
        break;
      }
      case 'play': {                          // Pip-Pip
        const v = voice(0, 0.3);
        if (!v) return;
        osc(v.out, v.t, { f: 880, d: 0.08, peak: 0.25 });
        osc(v.out, v.t + 0.09, { f: 1320, d: 0.1, peak: 0.25 });
        break;
      }
      case 'missionstart': {                  // drei Zähl-Tuts, das letzte etwas länger
        const v = voice(0, 1.2, 2);
        if (!v) return;
        const toot = (t, m, d) => osc(v.out, t, { type: 'triangle', f: hz(m), d, a: 0.01, peak: 0.3, lp: 1800 });
        toot(v.t, 72, 0.12);
        toot(v.t + 0.3, 72, 0.12);
        toot(v.t + 0.6, 79, 0.35);
        break;
      }
      case 'missionclear': {                  // eigene Fanfare, etwa zwei Sekunden
        const v = voice(0, 2.4, 2);
        if (!v) return;
        [72, 76, 79, 84, 88, 91].forEach((m, i) => marimba(v.out, v.t + i * 0.2, m, 0.22));
        [72, 76, 79].forEach((m) => osc(v.out, v.t + 1.2, { type: 'triangle', f: hz(m), d: 0.9, a: 0.01, peak: 0.1 }));
        break;
      }
      case 'over': {                          // sanftes, komisches Ende: hüpfender Ball
        const v = voice(0, 1.6, 2);
        if (!v) return;
        [[79, 0], [76, 0.25], [72, 0.42], [67, 0.55]].forEach(([m, at]) => marimba(v.out, v.t + at, m, 0.22));
        osc(v.out, v.t + 0.6, { type: 'triangle', f: hz(60), f2: hz(55), d: 0.8, peak: 0.25 });
        break;
      }
      case 'finale': {                        // längere, fröhliche Fanfare
        const v = voice(0, 4, 2);
        if (!v) return;
        const seq = [[72, 0], [76, 0.18], [79, 0.36], [84, 0.54], [79, 0.72], [81, 0.9], [84, 1.08]];
        seq.forEach(([m, at]) => marimba(v.out, v.t + at, m, 0.22));
        [72, 76, 79, 84].forEach((m) => osc(v.out, v.t + 1.6, { type: 'triangle', f: hz(m), d: 2.2, a: 0.01, peak: 0.1 }));
        osc(v.out, v.t + 1.6, { f: hz(48), d: 2.2, a: 0.01, peak: 0.25 });
        break;
      }
      default: break;
    }
  }

  // ----- Lookahead-Scheduler: plant die Musik ein paar Millisekunden voraus -----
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
   * Ein Sechzehntel.
   * Immer: runder Bass (Lobby: nur Zählzeiten).
   * Schauplatz-Schlagzeug ab Intensität 0.3 (Lobby: keins).
   * Melodie ab 0.4 (Lobby: immer).
   * Akkorde ab 0.55 (Lobby: keine).
   * Pfiff-Antwort in Teil B ab 0.7, Glitzer am Teilende ab 0.85.
   */
  function scheduleStep(s, t0) {
    const idx = s % LOOP;
    const part = idx >= PART ? 1 : 0;
    const pos = idx % PART;
    const bar = pos >> 4;
    const b16 = pos & 15;
    const tt = t0 + (pos & 1 ? SWING : 0);
    const lobby = mode === 'lobby';
    const I = lobby ? 0 : intensity;
    const fix = (m) => (act === 3 ? toMinor(m) : m);
    const ch = CHORDS[(part ? CH_B : CH_A)[bar]];

    // Bass
    if (lobby) {
      if (b16 === 0 || b16 === 8) roundBass(tt, fix(ch.root), SIX * 3);
    } else if (act === 3) {
      if (b16 % 4 === 0) pizz(tt, fix(b16 === 0 || b16 === 8 ? ch.root : ch.fifth));
      if (b16 === 6 || b16 === 14) pizz(tt, fix(ch.root + 12));
    } else if (b16 % 4 === 0) {
      roundBass(tt, fix(b16 === 0 || b16 === 8 ? ch.root : ch.fifth), SIX * 3.5);
    }

    // Schlagzeug je Schauplatz
    if (I >= 0.3) {
      if (act === 0) {                       // Wüste: Bongos, Shaker
        if (b16 === 2 || b16 === 6 || b16 === 10 || b16 === 14) bongo(tt, b16 === 6 || b16 === 14);
        if (pos % 2 === 0) shaker(tt);
      } else if (act === 1) {                // Hafen: Klatschen auf 2 und 4, Shaker
        if (b16 === 4 || b16 === 12) clap(tt);
        if (pos % 2 === 1) shaker(tt);
      } else if (act === 2) {                // Schnee: Schellen auf jedem Achtel
        if (pos % 2 === 0) sleigh(tt);
      } else {                               // Festung: leises Holzklötzchen
        if (b16 === 2 || b16 === 10) woodTick(tt);
        if (pos % 2 === 0) shaker(tt);
      }
    }

    // Melodie
    const ev = (part ? LEAD_B : LEAD_A)[pos];
    if (ev && (lobby || I >= 0.4)) playLead(tt, fix(ev.m));

    // Akkorde: Ukulele, Harmonika im Hafen
    if (!lobby && I >= 0.55 && (b16 === 0 || b16 === 8)) {
      const notes = ch.top.map(fix);
      if (act === 1) accordion(tt, notes, SIX * 7);
      else ukeStrum(tt, notes);
    }

    // Pfiff-Antwort und Glitzer
    if (!lobby && part === 1 && I >= 0.7 && (pos === 60 || pos === 124)) whistle(tt, 91, 88, SIX * 6);
    if (!lobby && part === 1 && I >= 0.85 && pos === 124) {
      [84, 88, 91].forEach((m, i) => glock(tt + 0.09 + i * 0.05, fix(m)));
    }
  }

  function setMode(m) {
    mode = m;
    applyLevels(0.4);
    if (m !== 'off') startScheduler();
  }

  /** Motor: Pegel und Tonhöhe folgen der Anzahl fahrender Panzer (0..4), weich. */
  function setEnginesN(n) {
    const k = Math.max(0, Math.min(4, Math.floor(Number(n) || 0)));
    if (k === enginesN) return;
    enginesN = k;
    if (!ctx) return;
    const now = ctx.currentTime;
    engG.gain.setTargetAtTime(k ? 0.012 + 0.008 * k : 0, now, 0.25);
    trkG.gain.setTargetAtTime(k ? 0.006 * k : 0, now, 0.4);
    eng1.frequency.setTargetAtTime(40 + 3 * k, now, 0.3);
    eng2.frequency.setTargetAtTime(80 + 6 * k, now, 0.3);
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
    /** Schauplatz: 0 Wüste (Bongos), 1 Hafen (Harmonika), 2 Schnee (Glockenspiel), 3 Festung (Pizzicato, Moll). */
    setAct(n) { act = Math.max(0, Math.min(3, Math.floor(Number(n) || 0))); },
    setIntensity(v) { intensity = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5)); },
    /** Anzahl fahrender Spielerpanzer, 0..4. Wiederholte gleiche Werte sind billig. */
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
    /** Ruhigere Fassung für die Aufstellung: nur Bass und Melodie. */
    lobby() { setMode('lobby'); },
    /** Musik aus, Effekte bleiben. Motor wird leise gestellt. */
    stop() {
      mode = 'off';
      if (timer) { clearTimeout(timer); timer = null; }
      applyLevels(0.3);
      setEnginesN(0);
    },
    /** 'clear' (oder 'missionclear'), 'over' oder 'finale'. Doppelte Aufrufe innerhalb 1,5 s werden übergangen. */
    jingle(kind) {
      const k = kind === 'missionclear' ? 'clear' : kind;
      if (!ctx) return;
      const now = ctx.currentTime;
      if (lastJingle.kind === k && now - lastJingle.at < 1.5) return;
      lastJingle = { kind: k, at: now };
      if (k === 'clear') playEvent({ type: 'missionclear' });
      else if (k === 'over') playEvent({ type: 'over' });
      else if (k === 'finale') playEvent({ type: 'finale' });
    },
  };
}
