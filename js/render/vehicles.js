// Platzwart-Raupen und die neun Automaten. Vorwärts = +X.
import * as THREE from 'three';
import { Builder, rbox, cyl, sphere, torus, canvas, canvasTex, glowTex, matrix, merge, PLAYER_COLORS, BAND_COLORS, rng } from './util.js';

const PI = Math.PI, H2 = PI / 2;
const G = '#333a45', GD = '#1c2027', GL = '#56606f', CHROME = '#aeb9c6', RUBBER = '#15171b', WHITE = '#eef1ea';
const shared = m => (m.userData.shared = true, m);

function treadTexture() {
  const c = canvas(64, 64), x = c.getContext('2d');
  x.fillStyle = '#17191e'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#525a66'; x.beginPath(); x.moveTo(8, 0); x.lineTo(30, 0); x.lineTo(40, 32); x.lineTo(30, 64); x.lineTo(8, 64); x.lineTo(18, 32); x.fill();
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
    const v = [[p, -1, u0, 0], [p, 1, u0, 1], [q, 1, u1, 1], [p, -1, u0, 0], [q, 1, u1, 1], [q, -1, u1, 0]];
    for (const [pt, side, u, vv] of v) { pos.push(pt[0], pt[1], side * width / 2); nor.push(pt[2], pt[3], 0); uv.push(u, vv); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function createVehicleKit() {
  const std = (o) => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    paint: PLAYER_COLORS.map(c => shared(new THREE.MeshPhysicalMaterial({ color: c, vertexColors: true, roughness: 0.38, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.16, emissive: c, emissiveIntensity: 0.07 }))),
    graphite: shared(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.2 })),
    metal: std({ roughness: 0.34, metalness: 0.75 }),
    rubber: std({ roughness: 0.85 }),
    matte: std({ roughness: 0.6 }),
    mirror: std({ roughness: 0.06, metalness: 1, side: THREE.DoubleSide }),
    head: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.3, 1.7) })),
    beacon: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, 0.15) })),
    hivis: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.9, 0.12) })),
    band: shared(new THREE.MeshBasicMaterial({ color: '#fff' })),
  };
  const tread = treadTexture();
  const loop = trackLoop(1.0, 0.28, 0.23);
  loop.userData.shared = true;
  const glowSprite = (color, size, opacity = 0.9) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size); return s;
  };
  const group = (name, ...children) => { const g = new THREE.Group(); g.name = name; if (children.length) g.add(...children); return g; };
  const build = b => { const g = b.build(M); g.traverse(o => { if (o.geometry) o.geometry.userData.shared = true; }); return g; };

  const ringGeo = new THREE.RingGeometry(0.62, 0.7, 40).rotateX(-H2); ringGeo.userData.shared = true;
  const chalkTex = (() => {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(8);
    x.strokeStyle = '#f3f6ee';
    for (let i = 0; i < 260; i++) { const a = r() * 7, rr = 104 + (r() - 0.5) * 14; x.globalAlpha = 0.25 + r() * 0.7; x.lineWidth = 1 + r() * 5; x.beginPath(); x.arc(128, 128, rr, a, a + 0.12 + r() * 0.5); x.stroke(); }
    return canvasTex(c);
  })();
  const chalkGeo = new THREE.PlaneGeometry(1.75, 1.75).rotateX(-H2); chalkGeo.userData.shared = true;
  const beamGeo = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0.45, 0, -0.22, 0.45, 0, 0.22, 2.1, 0, 0.75, 0.45, 0, -0.22, 2.1, 0, 0.75, 2.1, 0, -0.75], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([1, .9, .7, 1, .9, .7, 0, 0, 0, 1, .9, .7, 0, 0, 0, 0, 0, 0], 3));
    g.userData.shared = true; return g;
  })();
  const beamMat = shared(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));

  // ---------- Spieler ----------
  function player(i) {
    const root = group('player'), hull = group('hull'), turret = group('turret'), barrel = group('barrel');
    const col = PLAYER_COLORS[i];
    const b = new Builder();
    // Kettenrahmen und Räder
    for (const s of [-1, 1]) {
      b.add('rubber', rbox(0.74, 0.18, 0.18, 0.05), RUBBER, 0, 0.14, s * 0.31);
      for (const x of [-0.34, 0, 0.34]) {
        b.add('metal', cyl(0.095, 0.095, 0.04, 14), '#8d97a5', x, 0.14, s * 0.43, H2, 0, 0);
        b.add('paint', cyl(0.042, 0.042, 0.05, 8), WHITE, x, 0.14, s * 0.445, H2, 0, 0);
      }
      b.add('paint', rbox(0.7, 0.07, 0.25, 0.03), '#ffffff', -0.02, 0.33, s * 0.31);
    }
    // Rumpf mit Motorhaube
    b.add('paint', rbox(0.84, 0.2, 0.42, 0.07), '#ffffff', 0, 0.3, 0);
    b.add('paint', rbox(0.3, 0.12, 0.46, 0.05), '#ffffff', 0.31, 0.39, 0, 0, 0, -0.16);
    for (let k = 0; k < 4; k++) b.add('rubber', rbox(0.02, 0.012, 0.26, 0.005), RUBBER, 0.25 + k * 0.045, 0.455 - k * 0.007, 0, 0, 0, -0.16);
    b.add('metal', rbox(0.08, 0.09, 0.58, 0.03), '#6d7684', 0.49, 0.21, 0);
    // Dach hinten mit Pfosten
    for (const x of [-0.4, -0.2]) for (const z of [-0.14, 0.14]) b.add('metal', cyl(0.017, 0.017, 0.38, 6), '#9aa4b2', x, 0.55, z);
    b.add('paint', rbox(0.3, 0.055, 0.38, 0.025), '#ffffff', -0.3, 0.76, 0);
    b.add('matte', rbox(0.2, 0.008, 0.06, 0.003), WHITE, -0.3, 0.79, 0.09);
    b.add('matte', rbox(0.2, 0.008, 0.06, 0.003), WHITE, -0.3, 0.79, -0.09);
    b.add('rubber', rbox(0.16, 0.1, 0.2, 0.04), '#242830', -0.34, 0.45, 0);
    for (const z of [-0.13, 0.13]) b.add('head', rbox(0.04, 0.055, 0.09, 0.015), null, 0.47, 0.37, z);
    // Heckgeräte
    if (i === 0) {                                                // Mähwerk
      b.add('paint', rbox(0.28, 0.1, 0.86, 0.04), '#ffffff', -0.62, 0.22, 0);
      b.add('metal', cyl(0.075, 0.075, 0.76, 10), '#59626f', -0.77, 0.11, 0, H2, 0, 0);
      for (let k = 0; k < 6; k++) b.add('metal', rbox(0.018, 0.19, 0.76, 0.006), CHROME, -0.77, 0.11, 0, 0, 0, k * PI / 6);
      for (const s of [-1, 1]) b.add('rubber', cyl(0.09, 0.09, 0.06, 12), RUBBER, -0.62, 0.09, s * 0.45, H2, 0, 0);
    } else if (i === 1) {                                         // Walze
      b.add('metal', cyl(0.17, 0.17, 0.74, 24), '#9aa5b4', -0.73, 0.17, 0, H2, 0, 0);
      for (const s of [-1, 1]) { b.add('paint', rbox(0.34, 0.07, 0.06, 0.02), '#ffffff', -0.6, 0.24, s * 0.41); b.add('paint', cyl(0.075, 0.075, 0.04, 14), '#ffffff', -0.73, 0.17, s * 0.39, H2, 0, 0); }
      b.add('paint', rbox(0.06, 0.06, 0.82, 0.02), '#ffffff', -0.51, 0.32, 0);
    } else if (i === 2) {                                         // Kreidewagen
      b.add('paint', rbox(0.34, 0.16, 0.56, 0.04), '#ffffff', -0.68, 0.3, 0);
      b.add('matte', rbox(0.26, 0.05, 0.48, 0.02), '#f7f8f2', -0.68, 0.39, 0);
      b.add('matte', sphere(0.12, 10, 6), '#ffffff', -0.66, 0.39, 0.08, 0, 0, 0, 1, 0.55, 1.2);
      for (const s of [-1, 1]) b.add('rubber', cyl(0.13, 0.13, 0.07, 14), RUBBER, -0.68, 0.13, s * 0.34, H2, 0, 0);
      b.add('metal', cyl(0.02, 0.02, 0.2, 6), CHROME, -0.48, 0.25, 0, 0, 0, H2);
    } else {                                                      // Schlauchtrommel
      for (const s of [-1, 1]) b.add('paint', cyl(0.21, 0.21, 0.05, 20), '#ffffff', -0.66, 0.34, s * 0.25, H2, 0, 0);
      for (let k = -2; k <= 2; k++) b.add('rubber', torus(0.14, 0.045, 8, 22), k % 2 ? '#1f6b52' : '#2a8565', -0.66, 0.34, k * 0.085);
      for (const s of [-1, 1]) b.add('metal', rbox(0.06, 0.24, 0.04, 0.015), CHROME, -0.62, 0.22, s * 0.3, 0, 0, -0.5);
      b.add('metal', cyl(0.022, 0.028, 0.18, 8), '#d9b24a', -0.8, 0.2, 0.2, 0, 0, 1.0);
    }
    hull.add(build(b));
    // bewegliche Ketten
    const tmat = new THREE.MeshStandardMaterial({ map: tread.clone(), roughness: 0.7, metalness: 0.2 });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(loop, tmat); m.position.z = s * 0.31; m.castShadow = true; hull.add(m); }
    // Turm
    const t = new Builder();
    t.add('metal', cyl(0.25, 0.27, 0.07, 24), '#778191', 0, 0.44, 0);
    t.add('paint', cyl(0.19, 0.23, 0.17, 24), '#ffffff', 0, 0.55, 0);
    t.add('paint', sphere(0.19, 24, 12), '#ffffff', 0, 0.62, 0, 0, 0, 0, 1, 0.55, 1);
    t.add('matte', torus(0.12, 0.018, 6, 24), WHITE, -0.02, 0.71, 0, H2, 0, 0);
    t.add('rubber', sphere(0.075, 12, 8), '#20242b', -0.02, 0.72, 0);
    t.add('paint', rbox(0.13, 0.13, 0.2, 0.05), '#ffffff', 0.15, 0.56, 0);
    turret.add(build(t));
    const bb = new Builder();
    bb.add('metal', cyl(0.092, 0.105, 0.34, 18), '#47505e', 0.34, 0.56, 0, 0, 0, H2);
    bb.add('paint', cyl(0.128, 0.128, 0.09, 18), '#ffffff', 0.51, 0.56, 0, 0, 0, H2);
    bb.add('rubber', cyl(0.08, 0.08, 0.094, 16), '#050608', 0.513, 0.56, 0, 0, 0, H2);
    barrel.add(build(bb));
    turret.add(barrel);
    // Rundumleuchte
    const beacon = group('beacon');
    const bc = new Builder().add('beacon', sphere(0.055, 12, 8), null, 0, 0, 0).add('metal', cyl(0.07, 0.07, 0.025, 12), CHROME, 0, -0.03, 0);
    beacon.add(build(bc));
    const glow = glowSprite('#ff9a20', 0.75, 0.7); beacon.add(glow);
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.13), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#ff9a20', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    flash.rotation.x = -H2; beacon.add(flash);
    beacon.position.set(-0.3, 0.83, 0);
    hull.add(beacon);
    const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.y = 0.025; hull.add(beam);
    root.add(hull, turret);
    root.scale.setScalar(1.14);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false }));
    ring.position.y = 0.02; root.add(ring);
    const shield = new THREE.Mesh(chalkGeo, new THREE.MeshBasicMaterial({ map: chalkTex, transparent: true, depthWrite: false, color: new THREE.Color(1.1, 1.1, 1.05) }));
    shield.position.y = 0.05; shield.visible = false; root.add(shield);
    let dist = 0, recoil = 0, time = i;
    return {
      root, hull, turret, color: col,
      kick() { recoil = 1; },
      update(s, dt, moved) {
        time += dt;
        hull.rotation.y = -s.dir; turret.rotation.y = -s.aim;
        dist += moved; tmat.map.offset.x = -(dist * 7) % 1;
        recoil = Math.max(0, recoil - dt * 6); barrel.position.x = -recoil * recoil * 0.16;
        flash.rotation.z = time * 7; glow.material.opacity = 0.45 + 0.35 * Math.max(0, Math.sin(time * 7));
        hull.position.y = moved > 0 ? Math.sin(time * 31) * 0.006 : 0;
        const p = s.protectT > 0;
        shield.visible = p;
        if (p) { shield.material.opacity = Math.sin(time * 14) > -0.3 ? 1 : 0.3; shield.rotation.y = time * 0.8; }
      },
    };
  }

  // ---------- Automaten ----------
  const wheels = (b, xs, z, r = 0.11) => { for (const x of xs) for (const s of [-1, 1]) { b.add('rubber', cyl(r, r, 0.09, 16), RUBBER, x, r, s * z, H2, 0, 0); b.add('metal', cyl(r * 0.45, r * 0.45, 0.1, 10), CHROME, x, r, s * z, H2, 0, 0); } };
  const gun = (b, y, len = 0.3, r = 0.075, x0 = 0.12) => {
    b.add('metal', cyl(r, r * 1.1, len, 14), '#3d4450', x0 + len / 2, y, 0, 0, 0, H2);
    b.add('band', cyl(r * 1.22, r * 1.22, 0.05, 14), null, x0 + len, y, 0, 0, 0, H2);
    b.add('rubber', cyl(r * 0.7, r * 0.7, 0.056, 12), '#050608', x0 + len + 0.003, y, 0, 0, 0, H2);
  };

  const protos = {
    poller() {
      const base = new Builder().add('metal', cyl(0.46, 0.5, 0.05, 32), '#5b6472', 0, 0.025, 0).add('rubber', torus(0.3, 0.04, 6, 32), '#07080a', 0, 0.05, 0, H2, 0, 0);
      for (let k = 0; k < 12; k++) base.add('matte', rbox(0.09, 0.012, 0.045, 0.004), k % 2 ? '#e4b21e' : '#14161a', Math.cos(k / 12 * 2 * PI) * 0.4, 0.055, Math.sin(k / 12 * 2 * PI) * 0.4, 0, -k / 12 * 2 * PI + H2, 0);
      const col = new Builder().add('graphite', cyl(0.25, 0.27, 0.62, 28), G, 0, 0.35, 0).add('band', cyl(0.268, 0.268, 0.11, 28), null, 0, 0.55, 0)
        .add('graphite', sphere(0.25, 28, 12), G, 0, 0.66, 0, 0, 0, 0, 1, 0.4, 1).add('metal', cyl(0.285, 0.285, 0.035, 28), GL, 0, 0.66, 0);
      const t = new Builder().add('graphite', cyl(0.13, 0.15, 0.14, 16), GD, 0, 0.8, 0); gun(t, 0.81, 0.34, 0.07, 0.08);
      const column = group('column', build(col), group('turret', group('barrel', build(t))));
      return group('', build(base), column);
    },
    ordner() {
      const b = new Builder(); wheels(b, [-0.3, 0.3], 0.33, 0.13);
      b.add('graphite', rbox(0.9, 0.2, 0.56, 0.08), G, 0, 0.26, 0).add('graphite', rbox(0.26, 0.17, 0.52, 0.07), G, 0.32, 0.4, 0);
      b.add('band', rbox(0.6, 0.05, 0.58, 0.012), null, -0.02, 0.3, 0);
      for (let k = 0; k < 5; k++) b.add('hivis', rbox(0.045, 0.012, 0.5, 0.004), null, 0.24 + k * 0.001, 0.489, -0.2 + k * 0.1, 0, 0.6, 0);
      for (const z of [-0.23, 0.23]) b.add('metal', cyl(0.018, 0.018, 0.42, 6), GL, -0.36, 0.56, z).add('metal', cyl(0.018, 0.018, 0.42, 6), GL, 0.05, 0.56, z, 0, 0, 0.2);
      b.add('graphite', rbox(0.46, 0.05, 0.52, 0.02), GD, -0.18, 0.78, 0).add('hivis', rbox(0.05, 0.052, 0.53, 0.01), null, -0.3, 0.782, 0).add('hivis', rbox(0.05, 0.052, 0.53, 0.01), null, -0.08, 0.782, 0);
      b.add('head', rbox(0.03, 0.05, 0.1, 0.01), null, 0.455, 0.37, 0.16).add('head', rbox(0.03, 0.05, 0.1, 0.01), null, 0.455, 0.37, -0.16);
      const t = new Builder().add('graphite', sphere(0.14, 16, 10), GD, 0.08, 0.52, 0); gun(t, 0.54, 0.38, 0.065, 0.1);
      return group('', group('hull', build(b)), group('turret', group('barrel', build(t))));
    },
    drehkreuz() {
      const b = new Builder();
      for (let k = 0; k < 3; k++) { const a = k / 3 * 2 * PI + 0.5; b.add('rubber', sphere(0.11, 12, 8), RUBBER, Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3); }
      b.add('graphite', cyl(0.3, 0.36, 0.2, 6), G, 0, 0.24, 0).add('metal', cyl(0.13, 0.17, 0.3, 6), GL, 0, 0.46, 0).add('band', cyl(0.325, 0.325, 0.045, 6), null, 0, 0.31, 0);
      const h = new Builder().add('graphite', cyl(0.22, 0.22, 0.16, 8), G, 0, 0.66, 0).add('band', cyl(0.14, 0.16, 0.08, 16), null, 0, 0.77, 0).add('graphite', sphere(0.09, 12, 8), GD, 0, 0.81, 0);
      for (let k = 0; k < 4; k++) {
        const a = k * H2, c = Math.cos(a), s = -Math.sin(a);
        h.add('metal', cyl(0.035, 0.035, 0.45, 8), CHROME, c * 0.37, 0.66, s * 0.37, 0, a, H2);
        h.add('graphite', rbox(0.17, 0.13, 0.15, 0.04), GD, c * 0.6, 0.66, s * 0.6, 0, a, 0);
        h.add('band', cyl(0.05, 0.05, 0.035, 10), null, c * 0.7, 0.66, s * 0.7, 0, a, H2);
      }
      return group('', group('hull', build(b)), group('spinner', build(h)));
    },
    kehrer() {
      const b = new Builder(); wheels(b, [-0.28], 0.4, 0.13);
      b.add('graphite', rbox(0.56, 0.18, 0.9, 0.08), G, -0.06, 0.23, 0).add('graphite', rbox(0.4, 0.12, 0.66, 0.06), GD, -0.14, 0.36, 0);
      b.add('graphite', rbox(0.24, 0.07, 0.94, 0.03), GL, 0.2, 0.3, 0, 0, 0, -0.35);
      b.add('band', rbox(0.07, 0.05, 0.82, 0.02), null, 0.14, 0.37, 0, 0, 0, -0.35);
      b.add('metal', cyl(0.16, 0.16, 0.5, 16), '#414a57', -0.24, 0.47, 0, H2, 0, 0);
      for (const z of [-0.14, 0.14]) b.add('band', torus(0.163, 0.012, 6, 24), null, -0.24, 0.47, z);
      const g = group('', group('hull', build(b)));
      for (const s of [-1, 1]) {
        const br = new Builder().add('metal', cyl(0.14, 0.14, 0.07, 16), GL, 0, 0.13, 0).add('band', cyl(0.05, 0.05, 0.09, 10), null, 0, 0.14, 0);
        for (let k = 0; k < 26; k++) { const a = k / 26 * 2 * PI; br.add('matte', rbox(0.2, 0.025, 0.028, 0.008), k % 2 ? '#6b7482' : '#2a2f37', Math.cos(a) * 0.19, 0.07, Math.sin(a) * 0.19, 0, -a, -0.35); }
        const w = group('brush' + (s > 0 ? 1 : 0), build(br)); w.position.set(0.37, 0, s * 0.3);
        g.getObjectByName('hull').add(w);
      }
      return g;
    },
    bande() {
      const b = new Builder();
      for (const [x, z] of [[0.3, 0], [-0.22, 0.27], [-0.22, -0.27]]) { b.add('rubber', cyl(0.1, 0.1, 0.08, 14), RUBBER, x, 0.1, z, H2, 0, 0); b.add('metal', rbox(0.34, 0.06, 0.08, 0.02), GL, x / 2, 0.2, z / 2, 0, -Math.atan2(z, x), 0); }
      b.add('graphite', cyl(0.16, 0.22, 0.24, 20), G, 0, 0.3, 0).add('band', cyl(0.175, 0.19, 0.045, 20), null, 0, 0.35, 0);
      const t = new Builder().add('metal', cyl(0.07, 0.07, 0.2, 10), GL, -0.06, 0.5, 0);
      t.add('graphite', rbox(0.08, 0.14, 0.62, 0.03), GD, -0.14, 0.62, 0);
      const dish = new THREE.SphereGeometry(0.46, 32, 10, 0, PI * 2, 0, 0.8);
      t.add('mirror', dish, '#cfe0ff', 0.36, 0.68, 0, 0, 0, H2);
      t.add('band', torus(0.33, 0.028, 8, 36), null, 0.04, 0.68, 0, 0, H2, 0);
      t.add('metal', cyl(0.018, 0.018, 0.34, 6), CHROME, 0.14, 0.68, 0, 0, 0, H2).add('band', sphere(0.05, 10, 8), null, 0.31, 0.68, 0);
      return group('', group('hull', build(b)), group('turret', group('barrel', build(t))));
    },
    tafel() {
      const b = new Builder();
      for (const s of [-1, 1]) { b.add('rubber', rbox(0.72, 0.2, 0.18, 0.09), RUBBER, -0.04, 0.11, s * 0.28); }
      b.add('graphite', rbox(0.6, 0.18, 0.4, 0.06), G, -0.06, 0.27, 0).add('graphite', rbox(0.28, 0.14, 0.32, 0.05), GD, -0.2, 0.42, 0);
      const t = new Builder().add('graphite', cyl(0.12, 0.14, 0.12, 14), GD, -0.05, 0.53, 0); gun(t, 0.55, 0.3, 0.06, 0);
      // gewölbte Tafel, 120 Grad
      const c = canvas(256, 96), x = c.getContext('2d'), r = rng(3);
      x.fillStyle = '#06080c'; x.fillRect(0, 0, 256, 96);
      const digits = ['111 101 101 101 111', '010 110 010 010 111', '111 001 111 100 111', '000 010 000 010 000'].map(d => d.split(' '));
      for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 32; gx++) { x.fillStyle = r() < 0.05 ? '#8892a0' : '#1a1f28'; x.beginPath(); x.arc(gx * 8 + 4, gy * 8 + 4, 2.4, 0, 7); x.fill(); }
      x.fillStyle = '#ffffff';
      [[1, 6], [3, 13], [0, 19]].forEach(([d, ox]) => digits[d].forEach((row, j) => [...row].forEach((v, k) => { if (v === '1') { x.beginPath(); x.arc((ox + k * 1.6) * 8 + 4, (2 + j * 1.8) * 8 + 4, 4.6, 0, 7); x.fill(); } })));
      const tex = canvasTex(c);
      const arc = (rad, h, y, mat, name) => {
        const geo = new THREE.CylinderGeometry(rad, rad, h, 32, 1, true, H2 - PI / 3, PI * 2 / 3); geo.userData.shared = true;
        const m = new THREE.Mesh(geo, mat); m.position.y = y; m.name = name || ''; m.castShadow = true; return m;
      };
      const panelMat = shared(new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.05, 1.05, 1.05) }));
      const back = shared(new THREE.MeshStandardMaterial({ color: GD, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }));
      const shield = group('shield', arc(0.555, 0.5, 0.5, panelMat), arc(0.53, 0.54, 0.5, back), arc(0.566, 0.055, 0.78, M.band, 'band'), arc(0.566, 0.04, 0.23, M.band, 'band'));
      return group('', group('hull', build(b)), shield, group('turret', group('barrel', build(t))));
    },
    werfer() {
      const b = new Builder(); wheels(b, [-0.24, 0.22], 0.33, 0.14);
      b.add('graphite', rbox(0.66, 0.14, 0.5, 0.05), G, -0.02, 0.27, 0);
      const t = new Builder();
      t.add('graphite', cyl(0.2, 0.2, 0.44, 20), G, 0.08, 0.52, 0, 0, 0, H2).add('band', torus(0.205, 0.028, 8, 28), null, 0.3, 0.52, 0, 0, H2, 0);
      t.add('rubber', cyl(0.14, 0.14, 0.02, 20), '#030405', 0.305, 0.52, 0, 0, 0, H2);
      for (const s of [-1, 1]) t.add('rubber', cyl(0.14, 0.14, 0.08, 18), RUBBER, 0.2, 0.52, s * 0.25).add('band', cyl(0.05, 0.05, 0.09, 10), null, 0.2, 0.52, s * 0.25);
      t.add('graphite', cyl(0.29, 0.1, 0.24, 6, true), GL, -0.14, 0.82, 0).add('band', torus(0.29, 0.024, 6, 6), null, -0.14, 0.94, 0, H2, 0, 0);
      for (const [x, z, y] of [[-0.14, 0, 0.88], [-0.04, 0.1, 0.92], [-0.24, 0.08, 0.91], [-0.2, -0.11, 0.93], [-0.05, -0.08, 0.9]]) t.add('matte', sphere(0.085, 10, 8), '#b7c0cc', x, y, z);
      return group('', group('hull', build(b)), group('turret', group('barrel', build(t))));
    },
    nebler() {
      const b = new Builder(); wheels(b, [-0.28, 0.28], 0.3, 0.12);
      b.add('graphite', rbox(0.82, 0.1, 0.4, 0.04), GD, 0, 0.21, 0);
      b.add('graphite', new THREE.CapsuleGeometry(0.23, 0.36, 8, 24), '#444d5a', -0.08, 0.48, 0, 0, 0, H2);
      for (const x of [-0.22, 0.06]) b.add('band', torus(0.235, 0.028, 8, 28), null, x, 0.48, 0, 0, H2, 0);
      b.add('metal', cyl(0.055, 0.055, 0.08, 10), CHROME, -0.1, 0.73, 0).add('band', sphere(0.05, 8, 6), null, -0.1, 0.79, 0);
      const t = new Builder().add('metal', cyl(0.05, 0.05, 0.3, 10), GL, 0.32, 0.5, 0, 0, 0, H2 - 0.5)
        .add('metal', cyl(0.17, 0.06, 0.2, 18, true), CHROME, 0.5, 0.61, 0, 0, 0, -H2 + 0.5).add('band', torus(0.17, 0.022, 6, 24), null, 0.588, 0.66, 0, -0.5 * 0, H2, 0);
      return group('', group('hull', build(b)), group('turret', group('barrel', build(t))));
    },
    kurator() {
      const b = new Builder();
      b.add('rubber', cyl(1.12, 1.16, 0.18, 48), RUBBER, 0, 0.1, 0).add('graphite', cyl(1.0, 1.14, 0.34, 48), G, 0, 0.36, 0);
      b.add('band', torus(1.075, 0.035, 8, 72), null, 0, 0.36, 0, H2, 0, 0);
      b.add('graphite', cyl(0.62, 0.98, 0.2, 12), GD, 0, 0.62, 0).add('metal', cyl(0.56, 0.62, 0.1, 40), GL, 0, 0.76, 0);
      for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * PI; b.add('band', rbox(0.2, 0.03, 0.06, 0.012), null, Math.cos(a) * 0.84, 0.69, Math.sin(a) * 0.84, 0, -a, -0.5); b.add('metal', sphere(0.05, 8, 6), CHROME, Math.cos(a + 0.26) * 1.08, 0.5, Math.sin(a + 0.26) * 1.08); }
      const t = new Builder();
      t.add('graphite', sphere(0.52, 36, 18), '#3a4250', 0, 1.02, 0, 0, 0, 0, 1, 0.82, 1);
      t.add('metal', cyl(0.34, 0.38, 0.3, 32), CHROME, 0.34, 1.16, 0, 0, 0, -H2 + 0.6);
      t.add('rubber', cyl(0.28, 0.28, 0.06, 32), '#04040a', 0.47, 1.25, 0, 0, 0, -H2 + 0.6);
      t.add('band', torus(0.23, 0.04, 10, 40), null, 0.497, 1.272, 0, 0, H2, 0.6);
      t.add('band', sphere(0.09, 16, 10), null, 0.49, 1.267, 0);
      t.add('mirror', sphere(0.17, 20, 12), '#9fb4ff', 0.43, 1.222, 0, 0, 0, 0, 0.6, 0.6, 0.6);
      t.add('metal', cyl(0.015, 0.015, 0.5, 6), CHROME, -0.3, 1.55, 0.18).add('band', sphere(0.05, 8, 6), null, -0.3, 1.82, 0.18);
      const g = group('', group('hull', build(b)), group('turret', build(t)));
      const pm = shared(new THREE.MeshPhysicalMaterial({ color: '#3b4453', roughness: 0.3, metalness: 0.6, clearcoat: 1, side: THREE.DoubleSide }));
      const half = 40 * PI / 180;
      for (let k = 0; k < 3; k++) {
        const panel = group('panel' + k);
        const arc = (rad, h, y, mat, name) => {
          const geo = new THREE.CylinderGeometry(rad, rad, h, 28, 1, true, H2 - half, half * 2); geo.userData.shared = true;
          const m = new THREE.Mesh(geo, mat); m.position.y = y; m.name = name || ''; m.castShadow = true; panel.add(m);
        };
        arc(1.38, 0.62, 0.55, pm); arc(1.30, 0.62, 0.55, pm); arc(1.385, 0.09, 0.66, M.band, 'band'); arc(1.39, 0.05, 0.88, M.band, 'band');
        const top = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.39, 28, 1, -half, half * 2).rotateX(-H2), M.band); top.position.y = 0.861; top.name = 'band'; panel.add(top);
        g.add(panel);
      }
      return g;
    },
  };

  const cache = {};
  const markGeo = merge([{ geo: cyl(0.085, 0.04, 0.32, 10), m: matrix(0, 0.14, 0).clone() }, { geo: sphere(0.065, 10, 8), m: matrix(0, -0.12, 0).clone() }]);
  markGeo.userData.shared = true;
  const markMat = shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.25), depthTest: false }));

  function enemy(type) {
    cache[type] ??= protos[type]();
    const root = cache[type].clone(true);
    const color = new THREE.Color(BAND_COLORS[type]);
    const bandMat = new THREE.MeshBasicMaterial({ color: color.clone() });
    root.traverse(o => { if (o.isMesh && (o.material === M.band || o.name === 'band')) o.material = bandMat; });
    const q = n => root.getObjectByName(n);
    const hull = q('hull'), turret = q('turret'), barrel = q('barrel'), spinner = q('spinner'), column = q('column'), shield = q('shield');
    const brushes = [q('brush0'), q('brush1')], panels = [q('panel0'), q('panel1'), q('panel2')];
    const big = type === 'kurator';
    root.scale.setScalar(big ? 1 : 1.12);
    const mark = new THREE.Mesh(markGeo, markMat); mark.position.y = big ? 2.4 : 1.45; mark.visible = false; mark.renderOrder = 9; root.add(mark);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-H2), new THREE.MeshBasicMaterial({ map: glowTex(), color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    under.position.y = 0.03; under.scale.setScalar(big ? 3.8 : 1.6); root.add(under);
    const stars = new THREE.Group(); stars.visible = false;
    for (let k = 0; k < 3; k++) { const s = glowSprite('#fff', 0.28); s.position.set(Math.cos(k * 2.1) * 0.35, 0, Math.sin(k * 2.1) * 0.35); stars.add(s); }
    stars.position.y = 1.0; root.add(stars);
    let time = Math.random() * 9, alertT = 0, hurt = 0;
    return {
      root, color: BAND_COLORS[type], type,
      alert() { alertT = 0.7; },
      hurt() { hurt = 1; },
      kick() {},
      update(s, dt, moved) {
        time += dt; alertT -= dt; hurt = Math.max(0, hurt - dt * 5);
        const w = s.windup || 0, al = alertT > 0 || (s.charging && moved < 0.02);
        const k = 1.15 + Math.sin(time * 3) * 0.08 + w * 2.2 + (al ? 1.2 : 0) + hurt * 4;
        bandMat.color.copy(color).multiplyScalar(k);
        if (hurt > 0) bandMat.color.lerp(new THREE.Color(4, 4, 4), hurt * 0.6);
        under.material.opacity = 0.3 + w * 0.6;
        if (hull) hull.rotation.y = -(s.dir ?? 0);
        if (turret) turret.rotation.y = -(s.aim ?? 0);
        if (barrel) barrel.position.x = -w * 0.11;
        if (spinner) spinner.rotation.y = -(s.spin ?? s.dir ?? 0) - time * 2.2;
        if (column) { const up = s.up ?? 1; column.position.y = (up - 1) * 0.9; column.visible = up > 0.02; under.scale.setScalar(0.8 + up * 0.8); }
        if (shield) shield.rotation.y = -(s.shieldAngle ?? s.dir ?? 0);
        if (panels[0]) for (let j = 0; j < 3; j++) panels[j].rotation.y = -(s.panels?.[j] ?? time * 0.6 + j * 2.094);
        if (brushes[0]) { const sp = s.charging ? 26 : 5; brushes[0].rotation.y += dt * sp; brushes[1].rotation.y -= dt * sp; }
        mark.visible = al; if (al) mark.position.y = (big ? 2.4 : 1.45) + Math.abs(Math.sin(time * 9)) * 0.12;
        stars.visible = s.stunned > 0; if (stars.visible) stars.rotation.y += dt * 7;
      },
      dispose() { bandMat.dispose(); under.material.dispose(); under.geometry.dispose(); },
    };
  }

  return { player, enemy, materials: M };
}
