// Panzer: vier Spieler, neun Feindtypen, Reserve-Miniaturen. Vorwärts = +X.
import * as THREE from 'three';
import { Builder, rbox, cyl, sphere, torus, canvas, canvasTex, glowTex, matrix, merge, PLAYER_COLORS, BAND_COLORS, DANGER } from './util.js';

const PI = Math.PI, H2 = PI / 2;
// Spielzeug-Palette: Tinte, Creme, Ketten, Räder, Feindblech
const INK = '#2b2a55', CREAM = '#fffaf0', TRACK = '#55588a', WHEEL = '#e8ebf8', HUB = '#8289b4';
const G = '#6a759b', GD = '#5d6788', GL = '#7a86ab';
const shared = m => (m.userData.shared = true, m);

function treadTexture() {
  const c = canvas(64, 64), x = c.getContext('2d');
  x.fillStyle = '#3b3d62'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#6c70a0'; x.beginPath(); x.roundRect(8, 5, 30, 54, 14); x.fill();
  return canvasTex(c, { repeat: true });
}

// Kettenschlaufe als Band um eine Kapselform, u = Bogenlänge
function trackLoop(len, h, width) {
  const r = h / 2, a = len / 2 - r, pts = [];
  for (let i = 0; i <= 10; i++) { const t = -H2 + i / 10 * PI; pts.push([a + Math.cos(t) * r, r + Math.sin(t) * r, Math.cos(t), Math.sin(t)]); }
  for (let i = 0; i <= 10; i++) { const t = H2 + i / 10 * PI; pts.push([-a + Math.cos(t) * r, r + Math.sin(t) * r, Math.cos(t), Math.sin(t)]); }
  pts.push(pts[0]);
  const pos = [], nor = [], uv = [];
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), u0 = s * 7, u1 = (s + l) * 7; s += l;
    for (const [pt, side, u, v] of [[p, -1, u0, 0], [p, 1, u0, 1], [q, 1, u1, 1], [p, -1, u0, 0], [q, 1, u1, 1], [q, -1, u1, 0]]) { pos.push(pt[0], pt[1], side * width / 2); nor.push(pt[2], pt[3], 0); uv.push(u, v); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.userData.shared = true;
  return g;
}

const HEMI = new THREE.SphereGeometry(1, 28, 12, 0, PI * 2, 0, H2);
const BALL = new THREE.SphereGeometry(1, 18, 12);
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 14);
const ell = (b, key, col, x, y, z, rx, ry = rx, rz = rx, tilt = 0) => b.add(key, BALL, col, x, y, z, 0, 0, tilt, rx, ry, rz);

// Federnde Bewegung: Stauchen beim Schuss, Wippen beim Fahren, Nicken beim Anfahren und Bremsen
function motion(phase) {
  let time = phase, drive = 0, moving = false, pitch = 0, pv = 0, squash = 0, recoil = 0;
  const out = { sx: 1, sy: 1, y: 0, pitch: 0, recoil: 0 };
  return {
    kick() { squash = 1; recoil = 1; },
    step(dt, moved) {
      time += dt;
      drive += ((moved > 0 ? 1 : 0) - drive) * Math.min(1, dt * 12);
      if (!moving && drive > 0.6) { moving = true; pv += 1.1; }
      else if (moving && drive < 0.25) { moving = false; pv -= 1.3; }
      pv += (-170 * pitch - 11 * pv) * dt; pitch += pv * dt;
      squash = Math.max(0, squash - dt * 5.5); recoil = Math.max(0, recoil - dt * 5);
      const q = Math.sin(squash * PI * 0.75) * squash, hop = drive * Math.sin(time * 15);
      out.sy = 1 - q * 0.22 + hop * 0.035; out.sx = 1 + q * 0.12 - hop * 0.015;
      out.y = Math.abs(hop) * 0.022; out.pitch = pitch; out.recoil = recoil * recoil;
      return out;
    },
  };
}

export function createVehicleKit() {
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    paint: PLAYER_COLORS.map(c => shared(new THREE.MeshPhysicalMaterial({ color: c, vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18, emissive: c, emissiveIntensity: 0.22 }))),
    cream: std({ roughness: 0.3, metalness: 0, emissive: '#57524a' }),
    gun: shared(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.22, emissive: '#262d4a' })),
    metal: std({ roughness: 0.38, metalness: 0.15 }),
    rubber: std({ roughness: 0.6, emissive: '#0c0d1a' }),
    eye: shared(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.3, 1.3, 1.3) })),
    band: shared(new THREE.MeshBasicMaterial({ color: '#fff' })),       // Platzhalter, je Feind ersetzt
  };
  const tread = treadTexture();
  const loops = new Map();
  const loopGeo = (len, h, w) => { const k = [len, h, w].join(); if (!loops.has(k)) loops.set(k, trackLoop(len, h, w)); return loops.get(k); };
  const group = (name, ...children) => { const g = new THREE.Group(); g.name = name; if (children.length) g.add(...children); return g; };
  const build = (b, mats = M) => { const g = b.build(mats); g.traverse(o => { if (o.geometry) o.geometry.userData.shared = true; }); return g; };

  // dicke runde Ketten mit großen hellen Rädern
  function running(b, hull, tmat, { len = 1.04, h = 0.3, w = 0.21, z = 0.315, wheels = 3 } = {}) {
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(loopGeo(len, h, w), tmat); m.position.z = s * z; m.castShadow = m.receiveShadow = true; hull.add(m);
      b.add('rubber', rbox(len - 0.04, h - 0.04, w - 0.035, h * 0.45, 3), TRACK, 0, h * 0.5, s * z);
      const rad = Math.min(h * 0.39, (len - h * 0.3) / wheels / 2), out = z + w / 2;
      for (let k = 0; k < wheels; k++) {
        const x = -len / 2 + h / 2 + k * (len - h) / (wheels - 1);
        b.add('metal', cyl(rad, rad, 0.04, 18), WHEEL, x, h * 0.48, s * (out - 0.005), H2, 0, 0);
        ell(b, 'metal', HUB, x, h * 0.48, s * (out + 0.015), rad * 0.42, rad * 0.42, 0.025);
      }
    }
  }
  const treadMat = () => new THREE.MeshStandardMaterial({ map: tread.clone(), roughness: 0.6, metalness: 0.05 });

  // kurzes dickes Rohr mit runder, geweiteter Mündung
  function fatBarrel(b, key, col, x0, x1, y, z, r) {
    const fl = r * 1.1;                                     // Länge der Mündung
    b.add(key, cyl(r, r * 1.06, x1 - fl - x0, 18), col, (x0 + x1 - fl) / 2, y, z, 0, 0, H2);
    b.add(key, cyl(r * 1.06, r * 1.34, fl, 18), col, x1 - fl / 2, y, z, 0, 0, H2);
    b.add(key, torus(r * 1.04, r * 0.3, 8, 20), col, x1, y, z, 0, H2, 0);
    b.add('rubber', cyl(r * 0.82, r * 0.82, 0.02, 16), INK, x1 + r * 0.06, y, z, 0, 0, H2);
  }

  // Zwei Kulleraugen auf der vorderen Schräge einer Kuppel (Mitte cx,cy, Radien R)
  const eyeCache = new Map();
  function eyes(cx, cy, R, { mad = false, phi = 0.92, span = 1.32 } = {}) {
    const key = [cx, cy, R, mad, phi, span].join();
    if (!eyeCache.has(key)) {
      const w = R[2] * span * 0.243, h = w * 1.2, t = w * 0.62, dz = R[2] * span / 2 - w, b = new Builder();
      for (const s of [-1, 1]) {
        ell(b, 'eye', '#ffffff', 0, 0, s * dz, h, t, w);
        ell(b, 'eye', INK, h * 0.2, t * 0.66, s * dz * 0.9, h * 0.58, t * 0.55, w * 0.62);
        ell(b, 'eye', '#ffffff', h * 0.0, t * 1.2, s * dz * 0.9 - w * 0.2, w * 0.2, w * 0.14, w * 0.2);
        if (mad) b.add('rubber', capsule(w * 0.24, w * 1.7), INK, -h * 0.74, t * 1.05, s * dz, H2, -s * 0.46, 0);
      }
      const g = build(b); eyeCache.set(key, g);
    }
    const g = eyeCache.get(key).clone(true); g.name = 'eyes';
    const c = Math.cos(phi), sn = Math.sin(phi), n = Math.atan2(sn / R[1], c / R[0]);
    g.position.set(cx + R[0] * c, cy + R[1] * sn, 0);
    g.rotation.z = n - H2;
    return g;
  }
  // runde Kuppel mit Wulst am Fuß
  function dome(b, key, col, cx, cy, R, rimKey = 'gun', rim = GD) {
    b.add(key, HEMI, col, cx, cy, 0, 0, 0, 0, ...R);
    b.add(rimKey, torus(1, 0.14, 8, 32), rim, cx, cy, 0, H2, 0, 0, R[0], R[2], 0.34);
  }

  // Nummern auf cremefarbener Scheibe
  const digitGeo = new THREE.PlaneGeometry(0.27, 0.27).rotateX(-H2).rotateY(-H2); digitGeo.userData.shared = true;
  const digits = [1, 2, 3, 4].map(n => {
    const c = canvas(128, 128), x = c.getContext('2d');
    const draw = () => {
      x.clearRect(0, 0, 128, 128);
      x.font = '108px "Lilita One", "M PLUS Rounded 1c", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = INK; x.fillText(String(n), 64, 71);
    };
    draw();
    const map = canvasTex(c);
    globalThis.document?.fonts?.load('108px "Lilita One"').then(() => { draw(); map.needsUpdate = true; }, () => {});
    return shared(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  });
  const ringGeo = new THREE.RingGeometry(0.62, 0.73, 44).rotateX(-H2); ringGeo.userData.shared = true;
  const foeGeo = new THREE.RingGeometry(0.55, 0.625, 40).rotateX(-H2); foeGeo.userData.shared = true;
  const foeMat = shared(new THREE.MeshBasicMaterial({ color: DANGER, transparent: true, opacity: 0.85, depthWrite: false }));
  // Schutzblase: zwei saubere Ringe und runde Perlen
  const shieldTex = (() => {
    const c = canvas(256, 256), x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 70, 128, 128, 118);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.35)');
    x.fillStyle = g; x.beginPath(); x.arc(128, 128, 116, 0, 7); x.fill();
    x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(128, 128, 116, 0, 7); x.stroke();
    x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(128 + Math.cos(i * PI / 3) * 116, 128 + Math.sin(i * PI / 3) * 116, 10, 0, 7); x.fill(); }
    return canvasTex(c);
  })();
  const shieldGeo = new THREE.PlaneGeometry(1.8, 1.8).rotateX(-H2); shieldGeo.userData.shared = true;
  const flagGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.08, 0, 0, -0.08, 0, -0.24, 0, 0], 3)); g.computeVertexNormals(); g.userData.shared = true; return g; })();

  // ---------- Spieler ----------
  const DOME = [0.34, 0.29, 0.33], DY = 0.45;

  function player(i) {
    const root = group('player'), hull = group('hull'), turret = group('turret'), barrel = group('barrel');
    const col = PLAYER_COLORS[i], own = { ...M, paint: M.paint[i] };
    const tmat = treadMat();
    const b = new Builder();
    running(b, hull, tmat);
    b.add('paint', rbox(0.92, 0.25, 0.5, 0.12, 4), '#ffffff', 0.01, 0.3, 0);
    for (const s of [-1, 1]) {
      b.add('paint', rbox(1.0, 0.1, 0.23, 0.05, 3), '#ffffff', 0, 0.32, s * 0.305);
      ell(b, 'cream', CREAM, 0.47, 0.32, s * 0.15, 0.04, 0.052, 0.062);
    }
    // Ausrüstung am Heck: Kanister, Rolle, Kiste, Ersatzräder
    if (i === 0) for (const z of [-0.15, 0, 0.15]) { b.add('cream', capsule(0.064, 0.09), CREAM, -0.5, 0.39, z); ell(b, 'metal', INK, -0.5, 0.5, z, 0.028); }
    else if (i === 1) { b.add('cream', capsule(0.085, 0.34), CREAM, -0.5, 0.42, 0, H2, 0, 0); for (const z of [-0.12, 0.12]) b.add('paint', torus(0.087, 0.022, 8, 18), '#ffffff', -0.5, 0.42, z); }
    else if (i === 2) { b.add('cream', rbox(0.17, 0.15, 0.38, 0.065, 3), CREAM, -0.49, 0.4, 0); b.add('metal', rbox(0.06, 0.04, 0.16, 0.02), INK, -0.49, 0.485, 0); }
    else for (const z of [-0.13, 0.13]) { b.add('cream', torus(0.08, 0.045, 10, 20), CREAM, -0.5, 0.42, z, H2, 0, 0); ell(b, 'metal', INK, -0.5, 0.42, z, 0.045, 0.035, 0.045); }
    hull.add(build(b, own));
    // Kuppelturm
    const t = new Builder();
    dome(t, 'paint', '#ffffff', 0, DY, DOME, 'cream', CREAM);
    const na = 2.27, nn = Math.atan2(Math.sin(na) / DOME[1], Math.cos(na) / DOME[0]);
    const nx = DOME[0] * Math.cos(na), ny = DY + DOME[1] * Math.sin(na);
    t.add('cream', cyl(0.145, 0.15, 0.05, 28), CREAM, nx + Math.cos(nn) * 0.006, ny + Math.sin(nn) * 0.006, 0, 0, 0, nn - H2);
    turret.add(build(t, own));
    const num = new THREE.Mesh(digitGeo, digits[i]); num.name = 'num';
    num.position.set(nx + Math.cos(nn) * 0.036, ny + Math.sin(nn) * 0.036, 0); num.rotation.z = nn - H2; num.renderOrder = 2; turret.add(num);
    const look = eyes(0, DY, DOME); turret.add(look);
    const gb = new Builder();
    gb.add('paint', torus(0.098, 0.045, 10, 22), '#ffffff', 0.33, 0.52, 0, 0, H2, 0);
    fatBarrel(gb, 'cream', CREAM, 0.2, 0.83, 0.52, 0, 0.095);
    barrel.add(build(gb, own)); turret.add(barrel);
    // kurze Antenne mit Wimpel
    const ant = group('antenna'); ant.position.set(-0.13, 0.66, -0.23);
    const ab = new Builder().add('cream', cyl(0.012, 0.016, 0.36, 8), CREAM, 0, 0.18, 0); ell(ab, 'cream', CREAM, 0, 0.37, 0, 0.033);
    ant.add(build(ab, own));
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); flag.position.y = 0.28; ant.add(flag);
    turret.add(ant);
    root.add(hull, turret);
    root.scale.setScalar(1.26);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, depthWrite: false }));
    ring.position.y = 0.022; ring.renderOrder = 2; ring.name = 'fx'; root.add(ring);
    const shield = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ map: shieldTex, transparent: true, depthWrite: false, color: new THREE.Color(col).lerp(new THREE.Color('#fff'), 0.55).multiplyScalar(1.3) }));
    shield.position.y = 0.06; shield.visible = false; shield.name = 'fx'; root.add(shield);
    const mo = motion(i * 1.7);
    let dist = 0, time = i, blink = 2 + Math.random() * 3;
    return {
      root, hull, turret, color: col,
      kick() { mo.kick(); },
      update(s, dt, moved) {
        time += dt;
        hull.rotation.y = -s.dir; turret.rotation.y = -s.aim;
        dist += moved; tmat.map.offset.x = -(dist * 7) % 1;
        const m = mo.step(dt, moved);
        hull.scale.set(m.sx, m.sy, m.sx); hull.position.y = m.y; hull.rotation.z = m.pitch;
        turret.scale.set(m.sx, m.sy, m.sx); turret.position.y = m.y * 1.6 + (m.sy - 1) * 0.12;
        barrel.position.x = -m.recoil * 0.17;
        blink -= dt; if (blink < -0.12) blink = 2 + Math.random() * 3;
        look.scale.x = blink < 0 ? 0.14 : 1;
        flag.rotation.y = s.aim - (moved > 0 ? s.dir : 0.5) + Math.sin(time * 9) * 0.25;
        ant.rotation.z = Math.sin(time * 13) * (moved > 0 ? 0.11 : 0.015) - m.pitch * 2;
        const p = s.protectT > 0;
        shield.visible = p;
        if (p) { shield.material.opacity = Math.sin(time * 14) > -0.3 ? 1 : 0.45; shield.rotation.y = time * 0.9; }
      },
    };
  }

  // ---------- Reserve-Miniaturen: eine Lack- und eine Metallgeometrie ----------
  function miniGeometry() {
    const p = [], d = [];
    const add = (list, geo, color, ...t) => list.push({ geo, color, m: matrix(...t).clone() });
    const small = new THREE.SphereGeometry(1, 10, 8);
    add(p, rbox(0.92, 0.25, 0.5, 0.12, 2), '#ffffff', 0, 0.31, 0);
    for (const s of [-1, 1]) add(p, rbox(1.0, 0.1, 0.23, 0.05, 1), '#ffffff', 0, 0.33, s * 0.305);
    add(p, new THREE.SphereGeometry(1, 16, 7, 0, PI * 2, 0, H2), '#ffffff', 0, 0.45, 0, 0, 0, 0, ...DOME);
    for (const s of [-1, 1]) {
      add(d, rbox(1.02, 0.29, 0.19, 0.14, 2), TRACK, 0, 0.15, s * 0.315);
      for (const x of [-0.36, 0, 0.36]) add(d, cyl(0.11, 0.11, 0.04, 12), WHEEL, x, 0.14, s * 0.42, H2, 0, 0);
      add(d, small, '#ffffff', 0.21, 0.68, s * 0.11, 0, 0, -0.55, 0.11, 0.06, 0.1);
      add(d, small, INK, 0.255, 0.72, s * 0.1, 0, 0, -0.55, 0.062, 0.04, 0.062);
    }
    add(d, cyl(0.095, 0.1, 0.52, 12), CREAM, 0.51, 0.52, 0, 0, 0, H2);
    add(d, cyl(0.1, 0.13, 0.1, 12), CREAM, 0.79, 0.52, 0, 0, 0, H2);
    add(d, cyl(0.078, 0.078, 0.02, 10), INK, 0.845, 0.52, 0, 0, 0, H2);
    const paint = merge(p), dark = merge(d); paint.userData.shared = dark.userData.shared = true;
    return { paint, dark };
  }

  // ---------- Feinde ----------
  // Turm = Wanne, Kuppel in Typfarbe, Rohr und Augen
  const turretGroup = (name, t, g, look) => group(name, build(t), ...(g ? [group('barrel', build(g))] : []), ...(look ? [look] : []));
  const body = (b, len, h, w, y, col = G, x = 0) => b.add('gun', rbox(len, h, w, h * 0.48, 4), col, x, y, 0);
  const fenders = (b, len, y, z, w = 0.22) => { for (const s of [-1, 1]) b.add('gun', rbox(len, 0.09, w, 0.045, 3), GL, 0, y, s * z); };
  const lamps = (b, x, y, z) => { for (const s of [-1, 1]) ell(b, 'cream', CREAM, x, y, s * z, 0.035, 0.045, 0.055); };
  const antenna = (t, x, y, z, len, r = 0.05) => { t.add('cream', cyl(0.012, 0.018, len, 8), CREAM, x, y + len / 2, z); ell(t, 'band', null, x, y + len, z, r); };

  // gebogenes Schild mit runden Kanten
  const postGeo = new Map();
  function arcPlate(target, rad, th, h, y, half, mat) {
    const add = (geo, m, name, x = 0, yy = y, z = 0) => { geo.userData.shared = true; const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); o.name = name || ''; o.castShadow = true; target.add(o); return o; };
    add(new THREE.CylinderGeometry(rad, rad, h, 36, 1, true, H2 - half, half * 2), mat);
    add(new THREE.CylinderGeometry(rad - th, rad - th, h, 36, 1, true, H2 - half, half * 2), mat);
    add(new THREE.RingGeometry(rad - th, rad, 36, 1, -half, half * 2).rotateX(-H2), mat, '', 0, y + h / 2);
    add(new THREE.TorusGeometry(rad - th / 2, th * 0.62, 8, 36, half * 2).rotateZ(-half).rotateX(-H2), M.band, 'band', 0, y + h / 2);
    const k = [th, h].join(); if (!postGeo.has(k)) postGeo.set(k, capsule(th * 0.68, h));
    for (const s of [-1, 1]) add(postGeo.get(k), M.band, 'band', Math.cos(s * half) * (rad - th / 2), y, -Math.sin(s * half) * (rad - th / 2));
  }
  const panelMat = shared(new THREE.MeshPhysicalMaterial({ color: '#8d99c6', roughness: 0.3, metalness: 0.2, clearcoat: 1, side: THREE.DoubleSide, emissive: '#1a2040' }));

  const protos = {
    bunker() {
      const base = new Builder().add('gun', cyl(0.5, 0.55, 0.09, 32), GD, 0, 0.045, 0).add('gun', torus(0.49, 0.045, 8, 36), GL, 0, 0.09, 0, H2, 0, 0);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * PI; ell(base, k % 2 ? 'cream' : 'band', k % 2 ? CREAM : null, Math.cos(a) * 0.42, 0.11, Math.sin(a) * 0.42, 0.055, 0.04, 0.055); }
      const R = [0.34, 0.29, 0.34];
      const col = new Builder().add('gun', cyl(0.29, 0.34, 0.44, 24), G, 0, 0.27, 0).add('cream', torus(0.32, 0.035, 8, 32), CREAM, 0, 0.26, 0, H2, 0, 0);
      const t = new Builder(); dome(t, 'band', null, 0, 0.48, R);
      const g = new Builder(); fatBarrel(g, 'gun', GL, 0.22, 0.8, 0.55, 0, 0.085);
      return group('', build(base), group('column', build(col), turretGroup('turret', t, g, eyes(0, 0.48, R, { mad: true }))));
    },
    spaeher(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.86, h: 0.23, w: 0.16, z: 0.25 });
      body(b, 0.68, 0.19, 0.38, 0.25, G, -0.04);
      ell(b, 'gun', G, 0.27, 0.25, 0, 0.23, 0.09, 0.17);
      fenders(b, 0.8, 0.245, 0.245, 0.17);
      lamps(b, 0.45, 0.27, 0.09);
      hull.add(build(b));
      const R = [0.25, 0.22, 0.25];
      const t = new Builder(); dome(t, 'band', null, -0.04, 0.34, R);
      antenna(t, -0.22, 0.44, -0.1, 0.56, 0.065);
      const g = new Builder(); fatBarrel(g, 'gun', GL, 0.14, 0.55, 0.39, 0, 0.055);
      return group('', hull, turretGroup('turret', t, g, eyes(-0.04, 0.34, R, { mad: true, span: 1.4 })));
    },
    kreuzer(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.9, h: 0.28, w: 0.19, z: 0.34 });
      body(b, 0.8, 0.24, 0.54, 0.3);
      fenders(b, 0.86, 0.3, 0.33, 0.2);
      hull.add(build(b));
      const R = [0.28, 0.25, 0.28];
      const t = new Builder(); dome(t, 'band', null, 0, 0.46, R);
      t.add('gun', cyl(0.27, 0.3, 0.1, 24), GD, 0, 0.44, 0);
      for (let k = 0; k < 4; k++) {
        const a = k * H2, c = Math.cos(a), s = -Math.sin(a);
        t.add('gun', cyl(0.07, 0.07, 0.34, 14), GL, c * 0.37, 0.47, s * 0.37, 0, a, H2);
        t.add('gun', cyl(0.078, 0.102, 0.09, 14), GL, c * 0.55, 0.47, s * 0.55, 0, a, -H2);
        t.add('band', torus(0.08, 0.026, 8, 18), null, c * 0.6, 0.47, s * 0.6, 0, a + H2, 0);
        t.add('rubber', cyl(0.062, 0.062, 0.02, 12), INK, c * 0.605, 0.47, s * 0.605, 0, a, H2);
      }
      return group('', hull, turretGroup('spinner', t, null, eyes(0, 0.46, R, { mad: true })));
    },
    ramme(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.92, h: 0.3, w: 0.21, z: 0.3 });
      body(b, 0.86, 0.3, 0.46, 0.34, G, -0.05);
      // dicker Rammbalken mit runden Noppen
      b.add('cream', capsule(0.13, 0.82), CREAM, 0.54, 0.22, 0, H2, 0, 0);
      for (let k = -2; k <= 2; k++) { b.add('band', cyl(0.035, 0.08, 0.15, 14), null, 0.69, 0.22, k * 0.21, 0, 0, -H2); ell(b, 'band', null, 0.765, 0.22, k * 0.21, 0.042); }
      for (const s of [-1, 1]) {
        b.add('gun', capsule(0.07, 0.4), GL, 0.3, 0.3, s * 0.37, 0, 0, H2);
        b.add('gun', capsule(0.075, 0.18), GD, -0.36, 0.55, s * 0.17, 0, 0, 0.3);
        b.add('band', torus(0.06, 0.026, 8, 16), null, -0.406, 0.69, s * 0.17, H2, 0.0, 0.3);
      }
      const R = [0.31, 0.27, 0.3];
      dome(b, 'band', null, 0, 0.47, R);
      hull.add(build(b), eyes(0, 0.47, R, { mad: true }));
      return group('', hull);
    },
    querschlaeger(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 1.04, h: 0.24, w: 0.16, z: 0.24 });
      body(b, 1.0, 0.18, 0.36, 0.26);
      ell(b, 'gun', G, 0.38, 0.27, 0, 0.2, 0.09, 0.17);
      fenders(b, 0.94, 0.255, 0.235, 0.17);
      lamps(b, 0.55, 0.28, 0.08);
      hull.add(build(b));
      const R = [0.26, 0.22, 0.25];
      const t = new Builder(); dome(t, 'band', null, -0.02, 0.36, R);
      // Schüssel auf Stiel
      t.add('cream', cyl(0.028, 0.035, 0.34, 10), CREAM, -0.26, 0.6, 0);
      t.add('cream', new THREE.SphereGeometry(0.24, 24, 8, 0, PI * 2, 0, 0.95), CREAM, -0.1, 0.83, 0, 0, 0, H2 - 0.35);
      t.add('band', torus(0.195, 0.032, 8, 28), null, -0.232, 0.878, 0, 0, H2, -0.35);
      ell(t, 'band', null, -0.2, 0.866, 0, 0.055);
      const g = new Builder(); fatBarrel(g, 'gun', GL, 0.16, 1.02, 0.42, 0, 0.055);
      g.add('band', torus(0.06, 0.028, 8, 18), null, 0.68, 0.42, 0, 0, H2, 0);
      return group('', hull, turretGroup('turret', t, g, eyes(-0.02, 0.36, R, { mad: true, span: 1.4 })));
    },
    schild(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.94, h: 0.3, w: 0.2, z: 0.3 });
      body(b, 0.86, 0.28, 0.48, 0.34);
      fenders(b, 0.9, 0.31, 0.3);
      lamps(b, 0.44, 0.36, 0.13);
      hull.add(build(b));
      const R = [0.28, 0.25, 0.28];
      const t = new Builder(); dome(t, 'band', null, -0.05, 0.47, R);
      const g = new Builder(); fatBarrel(g, 'gun', GL, 0.18, 0.7, 0.55, 0, 0.08);
      const shield = group('shield');
      arcPlate(shield, 0.69, 0.08, 0.34, 0.26, PI / 3, panelMat);
      return group('', hull, shield, turretGroup('turret', t, g, eyes(-0.05, 0.47, R, { mad: true })));
    },
    salve(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.98, h: 0.28, w: 0.19, z: 0.31 });
      body(b, 0.94, 0.22, 0.46, 0.29);
      fenders(b, 0.94, 0.29, 0.31);
      lamps(b, 0.46, 0.31, 0.12);
      hull.add(build(b));
      const t = new Builder().add('gun', cyl(0.19, 0.22, 0.1, 20), GD, -0.05, 0.43, 0).add('gun', rbox(0.38, 0.22, 0.68, 0.1, 3), GL, -0.06, 0.55, 0);
      t.add('band', rbox(0.32, 0.07, 0.62, 0.035, 2), null, -0.07, 0.66, 0);
      const R = [0.21, 0.19, 0.22], g = new Builder();
      dome(t, 'band', null, -0.09, 0.68, R);
      for (let k = -2; k <= 2; k++) {
        const z = k * 0.126;
        g.add('gun', cyl(0.06, 0.06, 0.24, 14), GD, 0.2, 0.55, z, 0, 0, H2);
        g.add('cream', torus(0.048, 0.018, 8, 16), CREAM, 0.325, 0.55, z, 0, H2, 0);
        g.add('rubber', cyl(0.042, 0.042, 0.02, 12), INK, 0.318, 0.55, z, 0, 0, H2);
      }
      return group('', hull, turretGroup('turret', t, g, eyes(-0.09, 0.68, R, { mad: true, span: 1.45 })));
    },
    nebler(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.96, h: 0.27, w: 0.18, z: 0.3 });
      body(b, 0.9, 0.2, 0.44, 0.28);
      fenders(b, 0.92, 0.28, 0.3, 0.2);
      for (const s of [-1, 1]) {                                     // zwei dicke Nebeltanks
        b.add('cream', capsule(0.155, 0.26), '#d9d3f2', -0.24, 0.52, s * 0.24, 0, 0, H2);
        for (const x of [-0.34, -0.14]) b.add('band', torus(0.155, 0.028, 8, 24), null, x, 0.52, s * 0.24, 0, H2, 0);
        ell(b, 'metal', INK, -0.24, 0.68, s * 0.24, 0.055, 0.035, 0.055);
      }
      hull.add(build(b));
      const R = [0.24, 0.21, 0.24];
      const t = new Builder(); dome(t, 'band', null, 0.12, 0.39, R);
      const g = new Builder().add('gun', cyl(0.065, 0.065, 0.16, 14), GL, 0.4, 0.43, 0, 0, 0, H2).add('gun', cyl(0.135, 0.07, 0.16, 20), GL, 0.54, 0.43, 0, 0, 0, -H2);
      g.add('cream', torus(0.125, 0.028, 8, 24), CREAM, 0.62, 0.43, 0, 0, H2, 0).add('rubber', cyl(0.11, 0.11, 0.02, 16), INK, 0.615, 0.43, 0, 0, 0, H2);
      return group('', hull, turretGroup('turret', t, g, eyes(0.12, 0.39, R, { mad: true, span: 1.4 })));
    },
    koloss(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 2.3, h: 0.54, w: 0.36, z: 0.79, wheels: 3 });
      running(b, hull, run, { len: 1.9, h: 0.44, w: 0.2, z: 0.47 });
      body(b, 2.24, 0.5, 1.34, 0.6);
      for (const s of [-1, 1]) {
        b.add('gun', rbox(2.24, 0.16, 0.44, 0.08, 3), GL, 0, 0.56, s * 0.79);
        for (let k = 0; k < 4; k++) ell(b, 'band', null, -0.75 + k * 0.5, 0.64, s * 0.86, 0.09, 0.05, 0.09);
        ell(b, 'cream', CREAM, 1.1, 0.66, s * 0.42, 0.07, 0.09, 0.11);
        b.add('gun', capsule(0.13, 0.3), GD, -0.95, 0.98, s * 0.42);
        b.add('cream', torus(0.11, 0.04, 8, 20), CREAM, -0.95, 1.24, s * 0.42, H2, 0, 0);
      }
      hull.add(build(b));
      const R = [0.7, 0.6, 0.68];
      const t = new Builder(); dome(t, 'band', null, -0.08, 0.86, R);
      for (const [x, z] of [[-0.44, 0.3], [-0.55, 0], [-0.44, -0.3]]) ell(t, 'cream', CREAM, x, 1.34, z, 0.1);
      antenna(t, -0.6, 1.2, -0.38, 0.75, 0.09);
      const g = new Builder();
      for (const s of [-1, 1]) fatBarrel(g, 'gun', GD, 0.4, 1.7, 1.0, s * 0.25, 0.14);
      const all = group('', hull, turretGroup('turret', t, g, eyes(-0.08, 0.86, R, { mad: true, span: 1.36, phi: 0.95 })));
      for (let k = 0; k < 3; k++) {
        const panel = group('panel' + k);
        arcPlate(panel, 1.52, 0.11, 0.5, 0.6, 40 * PI / 180, panelMat);
        all.add(panel);
      }
      return all;
    },
  };

  const markGeo = merge([{ geo: capsule(0.075, 0.2), m: matrix(0, 0.13, 0).clone() }, { geo: sphere(0.08, 12, 10), m: matrix(0, -0.13, 0).clone() }]);
  markGeo.userData.shared = true;
  const markMat = shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.25), depthTest: false }));
  const white = new THREE.Color('#ffffff');
  // gelbe Kringelsterne für betäubte Feinde
  const starTex = (() => {
    const c = canvas(64, 64), x = c.getContext('2d');
    x.beginPath(); for (let i = 0; i < 10; i++) { const a = i * PI / 5 - H2, r = i % 2 ? 13 : 28; x.lineTo(32 + Math.cos(a) * r, 33 + Math.sin(a) * r); } x.closePath();
    x.lineJoin = 'round'; x.lineWidth = 7; x.strokeStyle = '#d98200'; x.stroke(); x.fillStyle = '#ffd92e'; x.fill();
    return canvasTex(c);
  })();

  const cache = {};
  function enemy(type) {
    if (!protos[type]) type = 'spaeher';
    if (!cache[type]) { const tm = shared(treadMat()); cache[type] = { proto: protos[type](tm), tm }; }
    const root = group(''), shape = cache[type].proto.clone(true);
    shape.name = 'body'; root.add(shape);
    const color = new THREE.Color(BAND_COLORS[type]);
    const bandMat = new THREE.MeshStandardMaterial({ vertexColors: false, color: color.clone(), emissive: color.clone(), emissiveIntensity: 0.32, roughness: 0.34, metalness: 0, side: THREE.DoubleSide });
    const tmat = treadMat();
    shape.traverse(o => {
      if (!o.isMesh) return;
      if (o.material === M.band || o.name === 'band') o.material = bandMat;
      else if (o.material === cache[type].tm) o.material = tmat;
    });
    const q = n => shape.getObjectByName(n);
    const hull = q('hull'), turret = q('turret'), barrel = q('barrel'), spinner = q('spinner'), column = q('column'), shield = q('shield'), look = q('eyes');
    const panels = [q('panel0'), q('panel1'), q('panel2')];
    const big = type === 'koloss';
    root.scale.setScalar(big ? 1 : 1.24);
    const mark = new THREE.Mesh(markGeo, markMat); mark.position.y = big ? 2.6 : 1.45; mark.visible = false; mark.renderOrder = 9; root.add(mark);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-H2), new THREE.MeshBasicMaterial({ map: glowTex(), color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
    // roter Kreis heißt Feind, Kreis in Spielerfarbe heißt Freund
    const foe = new THREE.Mesh(foeGeo, foeMat); foe.position.y = 0.022; foe.scale.setScalar(big ? 2.9 : 1); foe.renderOrder = 2; foe.name = 'fx'; root.add(foe);
    under.position.y = 0.03; under.scale.setScalar(big ? 4.4 : 1.7); root.add(under);
    const stars = new THREE.Group(); stars.visible = false; stars.name = 'fx';
    for (let k = 0; k < 3; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false })); s.scale.setScalar(big ? 0.6 : 0.32); s.position.set(Math.cos(k * 2.1) * 0.35, 0, Math.sin(k * 2.1) * 0.35); stars.add(s); }
    stars.position.y = big ? 2 : 1.05; root.add(stars);
    mark.name = under.name = 'fx';
    const mo = motion(Math.random() * 9);
    let time = Math.random() * 9, alertT = 0, hurt = 0, dist = 0, puff = 0;
    return {
      root, color: BAND_COLORS[type], type,
      alert() { alertT = 0.7; },
      hurt() { hurt = 1; },
      kick() { mo.kick(); },
      update(s, dt, moved) {
        time += dt; alertT -= dt; hurt = Math.max(0, hurt - dt * 5); dist += moved;
        tmat.map.offset.x = -(dist * 7) % 1;
        const w = Math.min(1, s.windup || 0), al = alertT > 0 || (s.type === 'ramme' && w > 0);
        bandMat.emissiveIntensity = 0.32 + w * 0.7 + (al ? 0.35 : 0) + hurt * 0.9;
        bandMat.emissive.copy(color).lerp(white, hurt * 0.7);
        under.material.opacity = 0.18 + w * 0.55;
        // aufplustern: beim Zielen dick werden, danach weich zurückfedern
        puff += (w - puff) * Math.min(1, dt * 14);
        const m = mo.step(dt, moved), k = 1 + puff * 0.12;
        shape.scale.set(k * (m.sx + hurt * 0.08), k * (m.sy - hurt * 0.12), k * (m.sx + hurt * 0.08));
        shape.position.y = m.y;
        if (hull) { hull.rotation.y = -(s.dir ?? 0); hull.rotation.z = m.pitch; }
        if (turret) turret.rotation.y = -(s.aim ?? 0);
        if (barrel) barrel.position.x = -w * 0.08 - m.recoil * (big ? 0.3 : 0.15);
        if (look) look.scale.setScalar(1 + puff * 0.22);
        if (spinner) spinner.rotation.y = -(s.dir ?? 0);
        if (column) { const up = s.up ?? 1; column.position.y = (up - 1) * 0.82; column.visible = up > 0.02; under.scale.setScalar(0.8 + up * 0.9); }
        if (shield) shield.rotation.y = -(s.shieldAngle ?? s.dir ?? 0);
        if (panels[0]) for (let j = 0; j < 3; j++) panels[j].rotation.y = -(s.panels?.[j] ?? time * 0.6 + j * 2.094);
        mark.visible = al; if (al) mark.position.y = (big ? 2.6 : 1.45) + Math.abs(Math.sin(time * 9)) * 0.12;
        stars.visible = s.stunned > 0; if (stars.visible) stars.rotation.y += dt * 7;
      },
      dispose() { bandMat.dispose(); tmat.map.dispose(); tmat.dispose(); under.material.dispose(); under.geometry.dispose(); for (const s of stars.children) s.material.dispose(); },
    };
  }

  return { player, enemy, miniGeometry, materials: M };
}
