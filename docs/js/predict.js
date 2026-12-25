// Der eigene Panzer am Gerät eines Mitspielers: fährt, zielt und schießt sofort, der Gastgeber berichtigt sanft.
// Ohne das läge zwischen Daumen und Panzer jedes Mal der ganze Weg zum Gastgeber und zurück.
// Reine Rechnung, kein DOM, kein Netz (siehe tests/predict.test.mjs).
import { W, H, PLAYER_R, SHELL_R, ammo, steerPlayer, muzzlePoint, resolveCircle, moveShell, angleDiff } from './sim.js';

const DT = 1 / 60;
const JUMP = 1.2;               // so weit daneben: nicht gleiten, sondern umsetzen
const KEEP_MS = 1500;           // so lange merkt sich das Gerät, wo es war
const EASE = 9;                 // Ausgleich je Sekunde
const NEAR = 1, FAR = 6;        // Geschosse: neben mir Gegenwart, ab hier so spät wie der Rest des Bilds
export const LEAD_MAX = 350;    // ms

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => angleDiff(a, 0);

export function createPredictor() {
  let p = null;                 // vorausberechneter eigener Panzer
  let key = '', frozen = false, last = 0, acc = 0, rtt = null, ids = -1, tap = false;
  let trail = [];               // { at, x, y, dir } eigene Stellungen, Uhr dieses Geräts
  let sent = [];                // [Nummer, Uhrzeit] abgeschickter Eingaben
  let ghosts = [];              // eigene Schüsse, die der Gastgeber noch nicht gemeldet hat
  let shown = [];               // Uhrzeiten von Schüssen, deren Knall schon zu hören war
  let names = new Map();        // Geschoss beim Gastgeber → Nummer des Vorgängers hier, damit die Rauchspur weiterläuft
  const off = { x: 0, y: 0, dir: 0 }; // sichtbarer Rest der letzten Berichtigung, klingt ab

  function place(s) {
    p = {
      id: s.id, x: s.x, y: s.y, dir: s.dir, aim: s.aim, vx: 0, vy: 0, rev: false, speed: 0, stun: 0,
      cooldown: 0, fireHeld: true, bumped: false,
    };
    trail = [];
    off.x = off.y = off.dir = 0;
  }
  function trailAt(t) {
    if (!trail.length || t < trail[0].at) return null;
    for (let i = trail.length - 1; i >= 0; i--) {
      const a = trail[i];
      if (a.at > t) continue;
      const b = trail[i + 1];
      if (!b) return a;
      const k = (t - a.at) / (b.at - a.at);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dir: a.dir + angleDiff(b.dir, a.dir) * k };
    }
    return null;
  }
  function flip() { // Wanne steht beim Gastgeber andersherum: vorwärts und rückwärts tauschen
    p.dir = wrap(p.dir + Math.PI); p.rev = !p.rev; p.speed = -p.speed;
    for (const h of trail) h.dir = wrap(h.dir + Math.PI);
    off.dir = wrap(off.dir + Math.PI);
  }

  // Trifft das Geschoss gerade einen Panzer? Dann wartet es dort, bis der Gastgeber den Treffer meldet.
  function touches(game, b) {
    const rad = (PLAYER_R + SHELL_R) ** 2;
    const at = (o, kind) => o?.alive && !(b.owner.kind === kind && b.owner.id === o.id && !b.hops) && (b.x - o.x) ** 2 + (b.y - o.y) ** 2 < rad;
    for (const e of game.enemies) if (at(e, 'e')) return true;
    for (const o of game.players) if (at(o, 'p') && (b.owner.kind === 'e' || b.owner.id === o.id || game.settings.friendlyFire)) return true;
    return false;
  }
  // Geschoss sec Sekunden weiterfliegen lassen. false: am Klotz zu Ende.
  function fly(game, b, sec) {
    for (let left = sec; left > 1e-6; left -= DT) {
      if (touches(game, b)) return true;
      const x = b.x, y = b.y;
      if (!moveShell(game.tiles, b, Math.min(left, DT))) continue;
      if (b.bounces <= 0) { b.x = x; b.y = y; return false; }
      b.bounces--; b.hops = 1;
    }
    return true;
  }

  return {
    reset() { p = null; key = ''; frozen = false; rtt = null; last = 0; acc = 0; trail = []; sent = []; ghosts = []; shown = []; names = new Map(); },
    /** Umlaufzeit in ms, geglättet, oder null. */
    get rtt() { return rtt; },
    get active() { return !!p; },

    /** Eingabe n geht gerade hinaus. */
    sent(n, now) {
      sent.push([n, now]);
      if (sent.length > 200) sent.splice(0, 100);
    },

    /** Neuer Stand vom Gastgeber: vergleichen, wo der eigene Panzer zur selben Eingabe hier stand. */
    correct(snap, seat, now) {
      const s = snap.players[seat], ack = snap.acks?.[seat], k = `${snap.g}:${snap.m}`;
      if (!s || !ack) { p = null; return; }
      if (!s.alive) { frozen = true; return; }
      if (!p || frozen || k !== key || snap.phase === 'briefing' || snap.phase === 'failed') {
        const aim = p?.aim;
        place(s);
        if (k === key && aim !== undefined) p.aim = aim;
        if (k !== key || frozen) { ghosts = []; shown = []; names = new Map(); }
        key = k; frozen = false;
      }
      const at = sent.find((e) => e[0] === ack.n)?.[1];
      if (at === undefined) return;
      const trip = clamp(now - at - ack.age, 0, 2000);
      rtt = rtt === null ? trip : rtt + (trip - rtt) * (trip < rtt ? 0.2 : 0.05);
      const was = trailAt(at + ack.age);
      if (!was) return;
      let turn = angleDiff(s.dir, was.dir);
      if (Math.abs(turn) > Math.PI / 2) { flip(); turn = wrap(turn + Math.PI); }
      const dx = s.x - was.x, dy = s.y - was.y;
      if (Math.hypot(dx, dy) > JUMP) { const { aim, cooldown, fireHeld } = p; place(s); Object.assign(p, { aim, cooldown, fireHeld }); return; }
      p.x += dx; p.y += dy; p.dir = wrap(p.dir + turn);
      off.x -= dx; off.y -= dy; off.dir = wrap(off.dir - turn);
      for (const h of trail) { h.x += dx; h.y += dy; h.dir = wrap(h.dir + turn); }
    },

    /** Bis jetzt weiterfahren. inp.tap: ein einzelner Schuss, inp.fire: gehalten. Gibt die Schüsse zurück, die dabei fielen (als Ereignisse zum Zeigen). */
    advance(game, inp, phase, now) {
      const out = [];
      const passed = clamp((now - last) / 1000, 0, 0.1);
      last = now;
      const fade = Math.exp(-EASE * passed);
      off.x *= fade; off.y *= fade; off.dir *= fade;
      ghosts = ghosts.filter((b) => now - b.born < LEAD_MAX + 400 && fly(game, b, passed));
      shown = shown.filter((t) => now - t < LEAD_MAX + 400);
      if (!p || frozen || phase !== 'play') tap = false;
      if (!p || frozen) return out;
      if (phase === 'briefing') {
        if (Number.isFinite(inp.aim)) p.aim = inp.aim;
        p.fireHeld = !!inp.fire;
        return out;
      }
      if (phase !== 'play' && phase !== 'cleared') return out;
      acc += passed;
      if (inp.tap) tap = true;                     // bleibt stehen, falls dieses Bild keinen Schritt bringt
      for (; acc >= DT; acc -= DT) {
        const owned = ghosts.length + game.shells.reduce((n, b) => n + (b.owner.kind === 'p' && b.owner.id === p.id ? 1 : 0), 0);
        const shot = steerPlayer(game, p, tap ? { ...inp, fire: true } : inp, DT, phase, owned);
        tap = false;
        for (const o of [...game.enemies, ...game.players]) { // andere Panzer sind im Weg
          if (!o?.alive || o.id === p.id && game.players[p.id] === o) continue;
          const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), gap = PLAYER_R * 2 - d;
          if (gap <= 0 || d < 1e-6) continue;
          p.x += dx / d * gap * 0.5; p.y += dy / d * gap * 0.5;
          resolveCircle(game.tiles, p, PLAYER_R);
        }
        trail.push({ at: now - (acc - DT) * 1000, x: p.x, y: p.y, dir: p.dir });
        if (!shot) continue;
        const m = muzzlePoint(game, p), owner = { kind: 'p', id: p.id }, own = game.players[p.id];
        // geladene Raketen laut Anzeige, abzüglich derer, die hier schon fliegen
        const a = ammo(own || p, (own?.rounds || 0) - ghosts.filter((b) => b.rocket).length);
        shown.push(now);
        out.push({ type: 'fire', x: m ? m.x : p.x, y: m ? m.y : p.y, angle: p.aim, owner, rocket: a.rocket });
        if (m) ghosts.push({ id: ids--, x: m.x, y: m.y, vx: Math.cos(p.aim) * a.speed, vy: Math.sin(p.aim) * a.speed, owner, rocket: a.rocket, bounces: a.bounces, hops: 0, born: now });
      }
      while (trail.length && now - trail[0].at > KEEP_MS) trail.shift();
      return out;
    },

    /** Kam dieser eigene Schuss hier schon? Dann nicht noch einmal knallen lassen. */
    already() { return shown.shift() !== undefined; },

    /** Ins Spielobjekt schreiben, nachdem der (spätere) Stand des Gastgebers darin steht. delay: Rückstand der Anzeige in ms. */
    show(game, seat, delay) {
      const own = game.players[seat];
      if (!p || !own?.alive) return;
      own.x = clamp(p.x + off.x, PLAYER_R, W - PLAYER_R); own.y = clamp(p.y + off.y, PLAYER_R, H - PLAYER_R);
      own.dir = wrap(p.dir + off.dir); own.aim = p.aim; own.vx = p.vx; own.vy = p.vy;
      const lead = clamp((rtt || 0) + delay, 0, LEAD_MAX) / 1000;
      const alive = new Set();
      for (const b of game.shells) {
        const id = b.id;
        alive.add(id);
        if (!names.has(id)) names.set(id, b.owner.kind === 'p' && b.owner.id === seat && ghosts.length ? ghosts.shift().id : id);
        b.id = names.get(id);
        // je näher am eigenen Panzer, desto näher an der Gegenwart: so stimmt das Ausweichen
        const d = Math.hypot(b.x - own.x, b.y - own.y);
        fly(game, b, lead * clamp((FAR - d) / (FAR - NEAR), 0, 1));
      }
      for (const id of names.keys()) if (!alive.has(id)) names.delete(id);
      for (const b of ghosts) game.shells.push({ ...b });
    },
  };
}
