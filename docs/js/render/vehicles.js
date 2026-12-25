// Panzer: vier Spieler, neun Feindtypen, Reserve-Miniaturen. Vorwärts = +X.
import * as THREE from 'three';
import { Builder, rbox, cyl, sphere, torus, canvas, canvasTex, glowTex, matrix, merge, PLAYER_COLORS, BAND_COLORS, DANGER, rng } from './util.js';

const PI = Math.PI, H2 = PI / 2;
const G = '#4a525f', GD = '#2c313b', GL = '#6e7888', STEEL = '#8e99a8', RUBBER = '#121317';
const shared = m => (m.userData.shared = true, m);

function treadTexture() {
  const c = canvas(64, 64), x = c.getContext('2d');
  x.fillStyle = '#15161a'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#6a6f78'; x.fillRect(8, 0, 26, 64);
  x.fillStyle = '#2a2c31'; x.fillRect(18, 10, 8, 44);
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
    const p = pts[i], q = pts[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), u0 = s * 8, u1 = (s + l) * 8; s += l;
    for (const [pt, side, u, v] of [[p, -1, u0, 0], [p, 1, u0, 1], [q, 1, u1, 1], [p, -1, u0, 0], [q, 1, u1, 1], [q, -1, u1, 0]]) { pos.push(pt[0], pt[1], side * width / 2); nor.push(pt[2], pt[3], 0); uv.push(u, v); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.userData.shared = true;
  return g;
}

// Seitenprofil (x,y) über die Breite ausgezogen, mit Fase
const ecache = new Map();
function extrude(pts, width, bevel = 0.025) {
  const key = JSON.stringify([pts, width, bevel]);
  if (!ecache.has(key)) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    ecache.set(key, g);
  }
  return ecache.get(key);
}
// Draufsicht (x,z) nach oben ausgezogen (Türme)
function slab(pts, h, bevel = 0.035) {
  return extrude(pts.map(p => [p[0], -p[1]]), h, bevel);   // wird beim Einfügen um -90° gekippt
}

export function createVehicleKit() {
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    paint: PLAYER_COLORS.map(c => shared(new THREE.MeshPhysicalMaterial({ color: c, vertexColors: true, roughness: 0.42, metalness: 0.12, clearcoat: 0.8, clearcoatRoughness: 0.22, emissive: c, emissiveIntensity: 0.1 }))),
    gun: shared(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.25 })),
    metal: std({ roughness: 0.36, metalness: 0.7 }),
    rubber: std({ roughness: 0.85 }),
    matte: std({ roughness: 0.7 }),
    concrete: std({ roughness: 0.9 }),
    head: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.1, 1.5) })),
    band: shared(new THREE.MeshBasicMaterial({ color: '#fff' })),
  };
  M.head.userData.noShadow = true;
  const tread = treadTexture();
  const loops = new Map();
  const loopGeo = (len, h, w) => { const k = [len, h, w].join(); if (!loops.has(k)) loops.set(k, trackLoop(len, h, w)); return loops.get(k); };
  const group = (name, ...children) => { const g = new THREE.Group(); g.name = name; if (children.length) g.add(...children); return g; };
  const build = (b, mats = M) => { const g = b.build(mats); g.traverse(o => { if (o.geometry) o.geometry.userData.shared = true; }); return g; };
  const flat = (b, key, pts, h, col, x, y, z, bevel) => b.add(key, slab(pts, h, bevel), col, x, y, z, -H2, 0, 0);

  // Ketten mit Laufrädern, Unterwagen
  function running(b, hull, tmat, { len = 1.02, h = 0.27, w = 0.2, z = 0.31, wheels = 4 } = {}) {
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(loopGeo(len, h, w), tmat); m.position.z = s * z; m.castShadow = m.receiveShadow = true; hull.add(m);
      b.add('rubber', rbox(len - h * 0.8, h * 0.6, w * 0.8, 0.04), RUBBER, 0, h * 0.5, s * z);
      const rad = h * 0.36, out = z + w / 2 - 0.01;
      for (let k = 0; k < wheels; k++) {
        const x = -len / 2 + h / 2 + k * (len - h) / (wheels - 1);
        b.add('metal', cyl(rad, rad, 0.035, 14), '#66707d', x, h * 0.45, s * out, H2, 0, 0);
        b.add('metal', cyl(rad * 0.4, rad * 0.4, 0.06, 8), '#b7c0cc', x, h * 0.45, s * out, H2, 0, 0);
      }
    }
  }
  const treadMat = () => new THREE.MeshStandardMaterial({ map: tread.clone(), roughness: 0.6, metalness: 0.35 });

  const digitGeo = new THREE.PlaneGeometry(0.26, 0.26).rotateX(-H2).rotateY(-H2); digitGeo.userData.shared = true;
  const digits = [1, 2, 3, 4].map(n => {
    const c = canvas(128, 128), x = c.getContext('2d');
    x.font = '900 118px "Saira Stencil One", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 14; x.strokeStyle = 'rgba(20,16,30,.85)'; x.strokeText(String(n), 64, 70); x.fillStyle = '#fff'; x.fillText(String(n), 64, 70);
    return shared(new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.6, emissive: '#444', depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  });
  const ringGeo = new THREE.RingGeometry(0.63, 0.72, 44).rotateX(-H2); ringGeo.userData.shared = true;
  const foeGeo = new THREE.RingGeometry(0.55, 0.61, 40).rotateX(-H2); foeGeo.userData.shared = true;
  const foeMat = shared(new THREE.MeshBasicMaterial({ color: DANGER, transparent: true, opacity: 0.8, depthWrite: false }));
  const shieldTex = (() => {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(8);
    x.strokeStyle = '#fff';
    for (let i = 0; i < 220; i++) { const a = r() * 7, rr = 104 + (r() - 0.5) * 14; x.globalAlpha = 0.25 + r() * 0.7; x.lineWidth = 1 + r() * 5; x.beginPath(); x.arc(128, 128, rr, a, a + 0.12 + r() * 0.5); x.stroke(); }
    return canvasTex(c);
  })();
  const shieldGeo = new THREE.PlaneGeometry(1.8, 1.8).rotateX(-H2); shieldGeo.userData.shared = true;
  const beamGeo = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0.5, 0, -0.2, 0.5, 0, 0.2, 2.2, 0, 0.75, 0.5, 0, -0.2, 2.2, 0, 0.75, 2.2, 0, -0.75], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([1, .85, .6, 1, .85, .6, 0, 0, 0, 1, .85, .6, 0, 0, 0, 0, 0, 0], 3));
    g.userData.shared = true; return g;
  })();
  const beamMat = shared(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const flagGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.07, 0, 0, -0.07, 0, -0.3, 0, 0], 3)); g.computeVertexNormals(); g.userData.shared = true; return g; })();

  // ---------- Spieler ----------
  const HULL = [[-0.5, 0.2], [0.38, 0.17], [0.54, 0.28], [0.3, 0.43], [-0.45, 0.43], [-0.53, 0.33]];
  const TURRET = [[0.22, -0.12], [0.22, 0.12], [0.08, 0.22], [-0.18, 0.21], [-0.3, 0.12], [-0.3, -0.12], [-0.18, -0.21], [0.08, -0.22]];

  function player(i) {
    const root = group('player'), hull = group('hull'), turret = group('turret'), barrel = group('barrel');
    const col = PLAYER_COLORS[i], own = { ...M, paint: M.paint[i] };
    const tmat = treadMat();
    const b = new Builder();
    running(b, hull, tmat);
    b.add('paint', extrude(HULL, 0.44), '#ffffff');
    for (const s of [-1, 1]) {                                     // Schürzen in Segmenten
      b.add('paint', rbox(0.96, 0.035, 0.22, 0.012), '#ffffff', -0.02, 0.3, s * 0.32);
      for (let k = 0; k < 4; k++) b.add('paint', rbox(0.222, 0.1, 0.03, 0.012), k % 2 ? '#d8d8d8' : '#ffffff', -0.36 + k * 0.232, 0.245, s * 0.43);
      b.add('head', rbox(0.035, 0.045, 0.075, 0.012), null, 0.485, 0.34, s * 0.14);
      b.add('metal', rbox(0.05, 0.06, 0.09, 0.015), '#4a525e', 0.46, 0.34, s * 0.14);
    }
    for (let k = 0; k < 4; k++) b.add('rubber', rbox(0.025, 0.012, 0.28, 0.005), RUBBER, -0.44 + k * 0.05, 0.434, 0);
    b.add('metal', cyl(0.035, 0.035, 0.1, 8), '#555', -0.52, 0.35, 0.14, 0, 0, H2);
    // Ausrüstung am Heck
    if (i === 0) for (const z of [-0.16, -0.03, 0.1]) { b.add('matte', rbox(0.09, 0.19, 0.11, 0.03), '#6e7a3c', -0.56, 0.36, z); b.add('metal', rbox(0.04, 0.03, 0.05, 0.01), '#cfd5da', -0.56, 0.47, z); }
    else if (i === 1) { b.add('matte', cyl(0.085, 0.085, 0.5, 14), '#8a7a55', -0.55, 0.42, 0, H2, 0, 0); for (const z of [-0.15, 0.15]) b.add('rubber', torus(0.088, 0.014, 6, 16), '#3a2a1a', -0.55, 0.42, z); }
    else if (i === 2) { b.add('matte', rbox(0.16, 0.13, 0.34, 0.03), '#b4472f', -0.55, 0.4, 0); b.add('metal', rbox(0.04, 0.035, 0.14, 0.012), '#cfd5da', -0.55, 0.48, 0); }
    else for (const z of [-0.12, 0.12]) { b.add('rubber', torus(0.085, 0.035, 8, 18), RUBBER, -0.55, 0.38, z, 0, H2, 0); b.add('metal', cyl(0.045, 0.045, 0.05, 10), STEEL, -0.55, 0.38, z, 0, 0, H2); }
    hull.add(build(b, own));
    // Turm
    const t = new Builder();
    t.add('metal', cyl(0.22, 0.24, 0.05, 24), '#4a525e', -0.02, 0.45, 0);
    flat(t, 'paint', TURRET, 0.19, '#ffffff', -0.02, 0.555, 0, 0.055);
    t.add('paint', rbox(0.11, 0.13, 0.19, 0.04), '#cfcfcf', 0.23, 0.55, 0);
    t.add('paint', cyl(0.085, 0.095, 0.045, 16), '#dddddd', -0.2, 0.67, 0.1);
    t.add('metal', cyl(0.06, 0.06, 0.02, 14), '#59616d', -0.2, 0.695, 0.1);
    t.add('metal', rbox(0.06, 0.05, 0.05, 0.015), '#3a414b', 0.08, 0.67, -0.15);
    for (const z of [-0.2, 0.2]) t.add('metal', cyl(0.018, 0.018, 0.09, 6), '#59616d', 0.1, 0.62, z, 0, 0, H2 - 0.3);
    turret.add(build(t, own));
    const num = new THREE.Mesh(digitGeo, digits[i]); num.position.set(-0.02, 0.652, -0.02); num.renderOrder = 2; turret.add(num);
    const gb = new Builder();
    gb.add('metal', cyl(0.05, 0.058, 0.54, 14), '#5a6472', 0.52, 0.55, 0, 0, 0, H2);
    gb.add('paint', cyl(0.07, 0.07, 0.13, 14), '#ffffff', 0.42, 0.55, 0, 0, 0, H2);
    gb.add('metal', rbox(0.11, 0.1, 0.15, 0.025), '#3f4753', 0.82, 0.55, 0);
    gb.add('rubber', cyl(0.035, 0.035, 0.02, 10), '#000', 0.877, 0.55, 0, 0, 0, H2);
    barrel.add(build(gb, own)); turret.add(barrel);
    // Antenne mit Wimpel
    const ant = group('antenna'); ant.position.set(-0.25, 0.64, -0.13);
    const ab = new Builder().add('metal', cyl(0.008, 0.012, 0.66, 5), '#c4ccd6', 0, 0.33, 0); ant.add(build(ab, own));
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); flag.position.y = 0.6; ant.add(flag);
    turret.add(ant);
    const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.y = 0.025; hull.add(beam);
    root.add(hull, turret);
    root.scale.setScalar(1.26);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.position.y = 0.022; root.add(ring);
    const shield = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ map: shieldTex, transparent: true, depthWrite: false, color: new THREE.Color(col).lerp(new THREE.Color('#fff'), 0.6).multiplyScalar(1.3) }));
    shield.position.y = 0.06; shield.visible = false; root.add(shield);
    let dist = 0, recoil = 0, time = i;
    return {
      root, hull, turret, color: col,
      kick() { recoil = 1; },
      update(s, dt, moved) {
        time += dt;
        hull.rotation.y = -s.dir; turret.rotation.y = -s.aim;
        dist += moved; tmat.map.offset.x = -(dist * 8) % 1;
        recoil = Math.max(0, recoil - dt * 5); barrel.position.x = -recoil * recoil * 0.17;
        flag.rotation.y = s.aim - (moved > 0 ? s.dir : 0.5) + Math.sin(time * 9) * 0.25;
        ant.rotation.z = Math.sin(time * 13) * (moved > 0 ? 0.05 : 0.012);
        hull.position.y = moved > 0 ? Math.sin(time * 34) * 0.005 : 0;
        const p = s.protectT > 0;
        shield.visible = p;
        if (p) { shield.material.opacity = Math.sin(time * 14) > -0.3 ? 1 : 0.3; shield.rotation.y = time * 0.9; }
      },
    };
  }

  // ---------- Reserve-Miniaturen: eine Lack- und eine Metallgeometrie ----------
  function miniGeometry() {
    const p = [], d = [];
    const add = (list, geo, color, ...t) => list.push({ geo, color, m: matrix(...t).clone() });
    add(p, extrude(HULL, 0.48), '#ffffff', 0, 0.03, 0);
    for (const s of [-1, 1]) add(p, rbox(0.98, 0.07, 0.24, 0.02), '#ffffff', 0, 0.3, s * 0.32);
    add(p, slab(TURRET, 0.2, 0.06), '#ffffff', -0.04, 0.55, 0, -H2, 0, 0);
    add(p, cyl(0.085, 0.085, 0.12, 12), '#ffffff', 0.34, 0.56, 0, 0, 0, H2);
    for (const s of [-1, 1]) {
      add(d, rbox(1.02, 0.27, 0.2, 0.13), '#20232a', 0, 0.135, s * 0.33);
      for (const x of [-0.33, -0.11, 0.11, 0.33]) add(d, cyl(0.09, 0.09, 0.03, 10), '#8b95a3', x, 0.13, s * 0.44, H2, 0, 0);
    }
    add(d, cyl(0.055, 0.062, 0.6, 10), '#59626f', 0.52, 0.56, 0, 0, 0, H2);
    add(d, rbox(0.11, 0.11, 0.15, 0.02), '#3f4753', 0.82, 0.56, 0);
    add(d, cyl(0.08, 0.08, 0.04, 10), '#59626f', -0.18, 0.67, 0.08);
    const paint = merge(p), dark = merge(d); paint.userData.shared = dark.userData.shared = true;
    return { paint, dark };
  }

  // ---------- Feinde ----------
  const gunBarrel = (b, x0, len, y, z = 0, r = 0.05, brake = true) => {
    b.add('metal', cyl(r, r * 1.12, len, 12), '#4b5360', x0 + len / 2, y, z, 0, 0, H2);
    b.add('band', cyl(r * 1.3, r * 1.3, 0.04, 12), null, x0 + len * 0.72, y, z, 0, 0, H2);
    if (brake) b.add('metal', rbox(0.1, +(r * 2.1).toFixed(3), +(r * 3).toFixed(3), 0.02), '#2c323c', x0 + len, y, z);
  };
  const bandStrips = (b, x, len, y, z, s = 1) => { for (const k of [-1, 1]) b.add('band', rbox(len, 0.035, 0.03, 0.01), null, x, y, k * z); };
  const pair = (b, tb, extra) => group('', group('hull', build(b)), group('turret', group('barrel', build(tb))), ...(extra || []));

  const protos = {
    bunker(run) {
      const base = new Builder().add('concrete', cyl(0.5, 0.54, 0.07, 8), '#8b8f8c', 0, 0.035, 0).add('rubber', torus(0.34, 0.035, 6, 28), '#08090b', 0, 0.075, 0, H2, 0, 0);
      for (let k = 0; k < 8; k++) base.add('matte', rbox(0.11, 0.02, 0.05, 0.006), k % 2 ? '#e4b21e' : '#14161a', Math.cos(k / 8 * 2 * PI) * 0.43, 0.075, Math.sin(k / 8 * 2 * PI) * 0.43, 0, -k / 8 * 2 * PI + H2, 0);
      const col = new Builder().add('concrete', cyl(0.3, 0.38, 0.42, 8), '#7c8084', 0, 0.25, 0).add('band', cyl(0.345, 0.352, 0.06, 8), null, 0, 0.3, 0).add('concrete', cyl(0.27, 0.31, 0.08, 8), '#62666b', 0, 0.49, 0);
      const t = new Builder().add('gun', sphere(0.23, 20, 10), G, 0, 0.55, 0, 0, 0, 0, 1, 0.65, 1).add('gun', rbox(0.16, 0.13, 0.2, 0.04), GD, 0.18, 0.57, 0).add('gun', cyl(0.07, 0.08, 0.04, 12), GL, -0.08, 0.7, 0);
      gunBarrel(t, 0.2, 0.42, 0.57, 0, 0.055);
      const column = group('column', build(col), group('turret', group('barrel', build(t))));
      return group('', build(base), column);
    },
    spaeher(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.86, h: 0.21, w: 0.15, z: 0.25, wheels: 3 });
      b.add('gun', extrude([[-0.42, 0.14], [0.26, 0.13], [0.48, 0.21], [0.16, 0.32], [-0.4, 0.32]], 0.36), G);
      bandStrips(b, -0.08, 0.62, 0.235, 0.34);
      for (const s of [-1, 1]) b.add('gun', rbox(0.8, 0.03, 0.17, 0.01), GL, -0.02, 0.23, s * 0.26).add('head', rbox(0.03, 0.035, 0.06, 0.01), null, 0.42, 0.24, s * 0.11);
      hull.add(build(b));
      const t = new Builder(); flat(t, 'gun', [[0.17, -0.07], [0.17, 0.07], [-0.06, 0.15], [-0.2, 0.1], [-0.2, -0.1], [-0.06, -0.15]], 0.14, GL, -0.05, 0.4, 0, 0.035);
      t.add('band', rbox(0.1, 0.012, 0.14, 0.004), null, -0.12, 0.474, 0).add('metal', cyl(0.006, 0.009, 0.6, 5), STEEL, -0.22, 0.75, -0.08, 0, 0, 0.3).add('band', sphere(0.03, 8, 6), null, -0.31, 1.04, -0.08);
      gunBarrel(t, 0.08, 0.38, 0.4, 0, 0.036);
      return group('', hull, group('turret', group('barrel', build(t))));
    },
    kreuzer(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.9, h: 0.26, w: 0.19, z: 0.34 });
      b.add('gun', rbox(0.8, 0.22, 0.52, 0.05), G, 0, 0.29, 0);
      for (const x of [-0.41, 0.41]) b.add('band', rbox(0.025, 0.045, 0.4, 0.008), null, x, 0.31, 0);
      bandStrips(b, 0, 0.7, 0.37, 0.265);
      hull.add(build(b));
      const t = new Builder().add('gun', rbox(0.42, 0.2, 0.42, 0.06), GL, 0, 0.5, 0).add('gun', cyl(0.11, 0.13, 0.07, 4), GD, 0, 0.63, 0, 0, PI / 4, 0).add('band', cyl(0.055, 0.055, 0.03, 10), null, 0, 0.67, 0);
      for (let k = 0; k < 4; k++) {
        const a = k * H2, c = Math.cos(a), s = -Math.sin(a);
        t.add('metal', cyl(0.05, 0.058, 0.36, 10), '#4b5360', c * 0.39, 0.5, s * 0.39, 0, a, H2);
        t.add('metal', rbox(0.09, 0.1, 0.13, 0.02), '#2c323c', c * 0.58, 0.5, s * 0.58, 0, a, 0);
        t.add('band', cyl(0.066, 0.066, 0.035, 10), null, c * 0.45, 0.5, s * 0.45, 0, a, H2);
      }
      return group('', hull, group('spinner', build(t)));
    },
    ramme(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.92, h: 0.28, w: 0.2, z: 0.3 });
      b.add('gun', extrude([[-0.48, 0.2], [0.3, 0.2], [0.34, 0.36], [0.02, 0.5], [-0.4, 0.5], [-0.5, 0.38]], 0.42), G);
      b.add('gun', extrude([[0.46, 0.04], [0.72, 0.05], [0.62, 0.16], [0.58, 0.34], [0.64, 0.46], [0.47, 0.42]], 1.02, 0.02), GL);
      b.add('band', rbox(0.04, 0.045, 0.94, 0.012), null, 0.615, 0.395, 0, 0, 0, 0.5);
      for (let k = -3; k <= 3; k++) b.add('metal', cyl(0.001, 0.045, 0.17, 6), '#d3dae2', 0.76, 0.08, k * 0.15, 0, 0, -H2);
      for (const s of [-1, 1]) {
        b.add('metal', rbox(0.4, 0.08, 0.08, 0.02), STEEL, 0.32, 0.3, s * 0.38);
        b.add('metal', cyl(0.055, 0.065, 0.3, 10), '#20242b', -0.34, 0.6, s * 0.13).add('band', torus(0.06, 0.012, 5, 14), null, -0.34, 0.745, s * 0.13, H2, 0, 0);
      }
      b.add('gun', rbox(0.3, 0.1, 0.3, 0.04), GD, -0.02, 0.53, 0).add('band', rbox(0.04, 0.035, 0.22, 0.01), null, 0.14, 0.55, 0);
      hull.add(build(b));
      return group('', hull);
    },
    querschlaeger(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 1.04, h: 0.22, w: 0.14, z: 0.24, wheels: 5 });
      b.add('gun', extrude([[-0.52, 0.16], [0.34, 0.14], [0.56, 0.22], [0.2, 0.34], [-0.5, 0.34]], 0.34), G);
      bandStrips(b, -0.14, 0.7, 0.25, 0.325);
      hull.add(build(b));
      const t = new Builder(); flat(t, 'gun', [[0.2, -0.08], [0.2, 0.08], [-0.22, 0.15], [-0.34, 0.08], [-0.34, -0.08], [-0.22, -0.15]], 0.14, GL, -0.06, 0.43, 0, 0.035);
      gunBarrel(t, 0.1, 0.92, 0.43, 0, 0.032);
      t.add('metal', cyl(0.025, 0.025, 0.2, 8), STEEL, -0.18, 0.59, 0);
      t.add('metal', new THREE.SphereGeometry(0.19, 20, 8, 0, PI * 2, 0, 0.9), '#c9d4e4', -0.02, 0.72, 0, 0, 0, H2);
      t.add('band', torus(0.15, 0.018, 6, 28), null, -0.09, 0.72, 0, 0, H2, 0).add('band', sphere(0.035, 8, 6), null, -0.08, 0.72, 0);
      return group('', hull, group('turret', group('barrel', build(t))));
    },
    schild(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.94, h: 0.28, w: 0.2, z: 0.3 });
      b.add('gun', extrude([[-0.46, 0.2], [0.32, 0.2], [0.42, 0.32], [0.2, 0.46], [-0.42, 0.46]], 0.46), G);
      hull.add(build(b));
      const t = new Builder().add('gun', rbox(0.42, 0.22, 0.38, 0.09), GD, -0.08, 0.58, 0).add('band', rbox(0.2, 0.012, 0.06, 0.004), null, -0.1, 0.695, 0);
      gunBarrel(t, 0.1, 0.56, 0.6, 0, 0.05);
      const panelMat = shared(new THREE.MeshPhysicalMaterial({ color: '#566172', roughness: 0.32, metalness: 0.65, clearcoat: 0.8, side: THREE.DoubleSide }));
      const shield = group('shield');
      const arc = (rad, h, y, mat, name) => {
        const geo = new THREE.CylinderGeometry(rad, rad * 1.04, h, 32, 1, true, H2 - PI / 3, PI * 2 / 3); geo.userData.shared = true;
        const m = new THREE.Mesh(geo, mat); m.position.y = y; m.name = name || ''; m.castShadow = true; shield.add(m);
      };
      arc(0.66, 0.4, 0.27, panelMat); arc(0.6, 0.4, 0.27, panelMat); arc(0.665, 0.065, 0.4, M.band, 'band');
      const top = new THREE.Mesh(new THREE.RingGeometry(0.595, 0.665, 32, 1, -PI / 3, PI * 2 / 3).rotateX(-H2), M.band); top.position.y = 0.472; top.name = 'band'; shield.add(top);
      top.geometry.userData.shared = true;
      return group('', hull, shield, group('turret', group('barrel', build(t))));
    },
    salve(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.98, h: 0.26, w: 0.19, z: 0.31 });
      b.add('gun', extrude([[-0.5, 0.18], [0.34, 0.18], [0.52, 0.28], [0.3, 0.4], [-0.5, 0.4]], 0.44), G);
      bandStrips(b, -0.05, 0.8, 0.32, 0.425);
      for (const s of [-1, 1]) b.add('gun', rbox(0.94, 0.04, 0.22, 0.012), GL, -0.03, 0.29, s * 0.32);
      hull.add(build(b));
      const t = new Builder().add('metal', cyl(0.17, 0.2, 0.1, 16), '#4b5360', -0.05, 0.45, 0).add('gun', rbox(0.34, 0.22, 0.64, 0.05), GL, -0.06, 0.6, 0, 0, 0, 0.12);
      for (let k = -2; k <= 2; k++) {
        const z = k * 0.118;
        t.add('metal', cyl(0.052, 0.052, 0.42, 10), '#2c323c', 0.12, 0.625 + 0.02, z, 0, 0, H2 + 0.12);
        t.add('band', torus(0.043, 0.013, 6, 14), null, 0.333, 0.672, z, 0, H2, 0.12);
      }
      t.add('band', rbox(0.05, 0.015, 0.6, 0.005), null, -0.18, 0.705, 0);
      return group('', hull, group('turret', group('barrel', build(t))));
    },
    nebler(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 0.96, h: 0.25, w: 0.18, z: 0.3 });
      b.add('gun', extrude([[-0.48, 0.18], [0.36, 0.18], [0.5, 0.27], [0.3, 0.38], [-0.48, 0.38]], 0.42), G);
      for (const s of [-1, 1]) {
        b.add('gun', new THREE.CapsuleGeometry(0.115, 0.32, 6, 16), '#5d6470', -0.22, 0.49, s * 0.19, 0, 0, H2);
        for (const x of [-0.32, -0.12]) b.add('band', torus(0.118, 0.018, 6, 20), null, x, 0.49, s * 0.19, 0, H2, 0);
        for (let k = 0; k < 3; k++) b.add('metal', cyl(0.035, 0.035, 0.18, 8), '#20242b', -0.52, 0.42, s * (0.08 + k * 0.08), 0, 0, H2 - 0.7).add('band', cyl(0.038, 0.038, 0.02, 8), null, -0.585, 0.475, s * (0.08 + k * 0.08), 0, 0, H2 - 0.7);
      }
      hull.add(build(b));
      const t = new Builder().add('gun', cyl(0.15, 0.19, 0.16, 12), GL, 0.12, 0.47, 0).add('band', cyl(0.06, 0.06, 0.02, 10), null, 0.12, 0.56, 0);
      gunBarrel(t, 0.2, 0.32, 0.47, 0, 0.042);
      return group('', hull, group('turret', group('barrel', build(t))));
    },
    koloss(run) {
      const b = new Builder(), hull = group('hull');
      running(b, hull, run, { len: 2.3, h: 0.46, w: 0.34, z: 0.78, wheels: 6 });
      running(b, hull, run, { len: 1.9, h: 0.4, w: 0.2, z: 0.47, wheels: 5 });
      b.add('gun', extrude([[-1.12, 0.34], [0.82, 0.32], [1.22, 0.52], [0.72, 0.82], [-1.0, 0.82], [-1.18, 0.62]], 1.3, 0.06), G);
      for (const s of [-1, 1]) {
        b.add('gun', rbox(2.2, 0.08, 0.42, 0.03), GL, -0.02, 0.52, s * 0.78);
        for (let k = 0; k < 6; k++) b.add('gun', rbox(0.34, 0.2, 0.05, 0.02), k % 2 ? GD : G, -0.93 + k * 0.37, 0.4, s * 0.99);
        b.add('band', rbox(1.9, 0.05, 0.05, 0.015), null, -0.05, 0.575, s * 0.99);
        b.add('head', rbox(0.06, 0.08, 0.14, 0.02), null, 1.1, 0.6, s * 0.42);
        b.add('metal', cyl(0.09, 0.11, 0.42, 10), '#20242b', -0.98, 1.02, s * 0.42).add('band', torus(0.1, 0.02, 6, 16), null, -0.98, 1.22, s * 0.42, H2, 0, 0);
      }
      hull.add(build(b));
      const t = new Builder().add('metal', cyl(0.62, 0.68, 0.12, 32), '#4b5360', -0.1, 0.87, 0);
      flat(t, 'gun', [[0.52, -0.3], [0.52, 0.3], [0.2, 0.56], [-0.42, 0.52], [-0.66, 0.28], [-0.66, -0.28], [-0.42, -0.52], [0.2, -0.56]], 0.44, GL, -0.1, 1.14, 0, 0.11);
      t.add('gun', rbox(0.34, 0.28, 0.74, 0.08), GD, 0.44, 1.12, 0);
      for (const s of [-1, 1]) gunBarrel(t, 0.5, 1.25, 1.12, s * 0.22, 0.1);
      t.add('gun', cyl(0.2, 0.22, 0.1, 20), GD, -0.34, 1.4, 0.24).add('band', torus(0.19, 0.025, 6, 24), null, -0.34, 1.46, 0.24, H2, 0, 0);
      t.add('band', sphere(0.11, 16, 10), null, 0.14, 1.38, -0.18).add('band', torus(0.17, 0.02, 6, 24), null, 0.14, 1.37, -0.18, H2, 0, 0);
      t.add('metal', cyl(0.012, 0.018, 0.8, 6), STEEL, -0.6, 1.75, -0.3).add('band', sphere(0.05, 8, 6), null, -0.6, 2.16, -0.3);
      const g = group('', hull, group('turret', group('barrel', build(t))));
      const pm = shared(new THREE.MeshPhysicalMaterial({ color: '#465163', roughness: 0.3, metalness: 0.65, clearcoat: 1, side: THREE.DoubleSide }));
      const half = 40 * PI / 180;
      for (let k = 0; k < 3; k++) {
        const panel = group('panel' + k);
        const arc = (rad, h, y, mat, name) => {
          const geo = new THREE.CylinderGeometry(rad, rad, h, 28, 1, true, H2 - half, half * 2); geo.userData.shared = true;
          const m = new THREE.Mesh(geo, mat); m.position.y = y; m.name = name || ''; m.castShadow = true; panel.add(m);
        };
        arc(1.52, 0.56, 0.62, pm); arc(1.42, 0.56, 0.62, pm); arc(1.525, 0.1, 0.72, M.band, 'band');
        const top = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.52, 28, 1, -half, half * 2).rotateX(-H2), M.band); top.position.y = 0.9; top.name = 'band'; top.geometry.userData.shared = true; panel.add(top);
        g.add(panel);
      }
      return g;
    },
  };

  const markGeo = merge([{ geo: cyl(0.085, 0.04, 0.32, 10), m: matrix(0, 0.14, 0).clone() }, { geo: sphere(0.065, 10, 8), m: matrix(0, -0.12, 0).clone() }]);
  markGeo.userData.shared = true;
  const markMat = shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.25), depthTest: false }));
  const white = new THREE.Color(4, 4, 4);

  const cache = {};
  function enemy(type) {
    if (!protos[type]) type = 'spaeher';
    if (!cache[type]) { const tm = shared(treadMat()); cache[type] = { proto: protos[type](tm), tm }; }
    const root = cache[type].proto.clone(true);
    const color = new THREE.Color(BAND_COLORS[type]);
    const bandMat = new THREE.MeshBasicMaterial({ color: color.clone() });
    const tmat = treadMat();
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o.material === M.band || o.name === 'band') o.material = bandMat;
      else if (o.material === cache[type].tm) o.material = tmat;
    });
    const q = n => root.getObjectByName(n);
    const hull = q('hull'), turret = q('turret'), barrel = q('barrel'), spinner = q('spinner'), column = q('column'), shield = q('shield');
    const panels = [q('panel0'), q('panel1'), q('panel2')];
    const big = type === 'koloss';
    root.scale.setScalar(big ? 1 : 1.24);
    const mark = new THREE.Mesh(markGeo, markMat); mark.position.y = big ? 2.6 : 1.45; mark.visible = false; mark.renderOrder = 9; root.add(mark);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-H2), new THREE.MeshBasicMaterial({ map: glowTex(), color, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    // roter Kreis heißt Feind, Kreis in Spielerfarbe heißt Freund
    const foe = new THREE.Mesh(foeGeo, foeMat); foe.position.y = 0.022; foe.scale.setScalar(big ? 2.9 : 1); foe.name = 'foe'; root.add(foe);
    under.position.y = 0.03; under.scale.setScalar(big ? 4.4 : 1.7); root.add(under);
    const stars = new THREE.Group(); stars.visible = false; stars.name = 'fx';
    for (let k = 0; k < 3; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(0.28); s.position.set(Math.cos(k * 2.1) * 0.35, 0, Math.sin(k * 2.1) * 0.35); stars.add(s); }
    stars.position.y = 0.95; root.add(stars);
    mark.name = under.name = 'fx';
    let time = Math.random() * 9, alertT = 0, hurt = 0, dist = 0;
    return {
      root, color: BAND_COLORS[type], type,
      alert() { alertT = 0.7; },
      hurt() { hurt = 1; },
      kick() {},
      update(s, dt, moved) {
        time += dt; alertT -= dt; hurt = Math.max(0, hurt - dt * 5); dist += moved;
        tmat.map.offset.x = -(dist * 8) % 1;
        const w = s.windup || 0, al = alertT > 0 || (s.type === 'ramme' && w > 0);
        const k = 1.2 + Math.sin(time * 3) * 0.1 + w * 2.0 + (al ? 1 : 0) + hurt * 3;
        bandMat.color.copy(color).multiplyScalar(k);
        if (hurt > 0) bandMat.color.lerp(white, hurt * 0.5);
        under.material.opacity = 0.28 + w * 0.6;
        if (hull) hull.rotation.y = -(s.dir ?? 0);
        if (turret) turret.rotation.y = -(s.aim ?? 0);
        if (barrel) barrel.position.x = -w * 0.11;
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
