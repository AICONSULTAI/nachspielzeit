// Alles außerhalb der Arena (je Schauplatz), Himmel, Feindkolonne im Vorspann und die Depots.
import * as THREE from 'three';
import { Builder, rbox, cyl, torus, rng, glowTex, canvas, canvasTex, disposeTree, CORNERS, DEPOT_Z, PLAYER_COLORS, bayX, depotZ, merge, matrix } from './util.js';
import { lumps, lavaTexture } from './tiles.js';

const PI = Math.PI;

export function createWorld(scene, ground, kit) {
  const shared = m => (m.userData.shared = true, m);
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    stone: std({ roughness: 0.92, flatShading: true }), paint: std({ roughness: 0.55, metalness: 0.2 }), metal: std({ roughness: 0.4, metalness: 0.7 }),
    leaf: std({ roughness: 0.65, side: THREE.DoubleSide }), snow: std({ roughness: 0.75, emissive: '#40557c', emissiveIntensity: 0.2 }),
    glow: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.1, 1.4) })),
    ember: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.55, 0.08) })),
  };
  M.glow.userData.noShadow = M.ember.userData.noShadow = true;

  // ---------- Himmel ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uStars: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uTop,uHor,uSunCol,uSun; uniform float uStars; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ vec3 d=normalize(vD); vec3 c=mix(uHor,uTop,pow(clamp(d.y,0.,1.),.5));
        vec3 q=floor(d*260.); c+=vec3(step(.9975,h(q))*uStars*smoothstep(.05,.3,d.y)*(.3+.7*h(q+1.)));
        float s=max(0.,dot(d,normalize(uSun))); c+=uSunCol*(pow(s,900.)*3.+pow(s,12.)*.35);
        gl_FragColor=vec4(c,1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // ---------- Bausteine ----------
  function palm(b, r, x, z, s) {
    const lean = (r() - 0.5) * 0.5, dir = r() * 7;
    let px = x, pz = z, y = 0;
    for (let i = 0; i < 9; i++) {
      const t = i / 9; b.add('stone', cyl(0.13 * s * (1 - t * 0.4), 0.17 * s * (1 - t * 0.4), 0.42 * s, 8), i % 2 ? '#8a5e34' : '#74492a', px, y + 0.2 * s, pz);
      y += 0.38 * s; px += Math.cos(dir) * lean * t * 0.3; pz += Math.sin(dir) * lean * t * 0.3;
    }
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * PI * 2 + r() * 0.4;
      let d = 0.1, h = y;
      for (let i = 0; i < 6; i++) {
        const slope = 0.6 - i * 0.28, len = 0.42 * s;
        const nd = d + Math.cos(slope) * len, nh = h + Math.sin(slope) * len, m = (d + nd) / 2, w = (0.5 - i * 0.07) * s;
        b.add('leaf', rbox(+len.toFixed(2), 0.02, +Math.max(0.06, w).toFixed(2), 0.008, 1), i % 2 ? '#2f7d3c' : '#47943a', px + Math.cos(a) * m, (h + nh) / 2, pz + Math.sin(a) * m, 0, -a, slope);
        d = nd; h = nh;
      }
    }
    for (let k = 0; k < 4; k++) b.add('stone', lumps[0], '#6a4020', px + Math.cos(k * 2) * 0.16 * s, y - 0.05, pz + Math.sin(k * 2) * 0.16 * s, 0, 0, 0, 0.22 * s);
  }
  const rock = (b, r, x, z, s, col, y = 0) => b.add('stone', lumps[(r() * 3) | 0], col, x, y + s * 0.22, z, r() * 0.4, r() * 7, r() * 0.4, s * (0.9 + r() * 0.6), s * (0.55 + r() * 0.5), s);
  const barrel = (b, x, z, col, lay) => {
    b.add('paint', cyl(0.32, 0.32, 0.9, 14), col, x, lay ? 0.32 : 0.45, z, lay ? PI / 2 : 0, lay ? 0.7 : 0, 0);
    if (!lay) for (const y of [0.2, 0.7, 0.9]) b.add('metal', torus(0.32, 0.025, 5, 16), '#70767e', x, y, z, PI / 2, 0, 0);
  };
  function pine(b, r, x, z, s) {
    b.add('stone', cyl(0.12 * s, 0.17 * s, 0.6 * s, 7), '#4a3326', x, 0.3 * s, z);
    for (let k = 0; k < 4; k++) {
      const rad = (1.05 - k * 0.22) * s, y = (0.75 + k * 0.55) * s, a = r() * 7;
      b.add('leaf', cyl(0.02, rad, 0.8 * s, 9, true), k % 2 ? '#1c4a3c' : '#163d35', x, y, z, 0, a, 0);
      b.add('snow', cyl(0.01, rad * 0.62, 0.42 * s, 9, true), '#e9f1fb', x, y + 0.22 * s, z, 0, a, 0);
    }
  }
  function container(b, r, x, y, z, ry, col, len = 4.4) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    b.add('paint', rbox(len, 1.5, 1.7, 0.05), col, x, y + 0.75, z, 0, ry, 0);
    for (let u = -len / 2 + 0.3; u < len / 2 - 0.2; u += 0.36) {
      for (const v of [-0.87, 0.87]) { const [X, Z] = at(u, v); b.add('paint', rbox(0.17, 1.34, 0.06, 0.02, 1), col, X, y + 0.75, Z, 0, ry, 0); }
      const [X, Z] = at(u, 0); b.add('paint', rbox(0.17, 0.05, 1.56, 0.02, 1), col, X, y + 1.52, Z, 0, ry, 0);
    }
    for (const u of [-len / 2, len / 2]) for (const v of [-0.85, 0.85]) { const [X, Z] = at(u, v); b.add('metal', rbox(0.12, 1.54, 0.12, 0.02, 1), '#59616c', X, y + 0.76, Z, 0, ry, 0); }
  }

  const clear = (x, z) => Math.abs(x) > 15.2 || Math.abs(z) > 11.4;       // außerhalb von Arena und Depots
  const column = (x, z) => x < -17 && z > -5 && z < 9;                    // Fahrweg der Kolonne

  const builders = [
    b => { // Wüste
      const r = rng(10);
      for (const [x, z, s] of [[-17, -7.5, 1.1], [-18.6, -5.4, 0.85], [-16.4, 9.8, 0.9], [17.3, -8, 1.05], [19, -6.2, 0.8], [16.6, 6.8, 1], [-9, -13.4, 0.95], [11, -13.8, 1.1], [13, -12.6, 0.75], [22, 9, 1.2], [-25, -12, 1.3], [3, -18, 1.2], [-20, 15, 1]]) palm(b, r, x, z, s);
      for (const [x, z] of [[-15.8, -2.4], [-15.9, -1.55], [-16.5, -1.9], [16, 2.2], [16.6, 3], [15.9, 3.6], [-6, -11.6], [-5.2, -11.8]]) barrel(b, x, z, ['#b4472f', '#2f6d6a', '#c98b2c'][(r() * 3) | 0]);
      barrel(b, 17.1, 1.2, '#2f6d6a', true);
      for (let i = 0; i < 260; i++) { const x = (r() - 0.5) * 110, z = (r() - 0.5) * 80; if (clear(x, z) && !column(x, z)) rock(b, r, x, z, 0.15 + r() * r() * (Math.abs(x) > 24 ? 2.2 : 0.8), ['#b98a55', '#a5754a', '#c79c68'][(r() * 3) | 0], ground.heightAt(x, z, 6.5)); }
      // Ruinenmauern und Zelt
      for (let i = 0; i < 9; i++) b.add('stone', rbox(0.9, 0.5 + r() * 0.9, 0.6, 0.08), '#c99656', 16.2 + i * 0.03, 0.4, -3.6 + i * 0.66, 0, r() * 0.1, 0);
      b.add('paint', cyl(0.05, 1.5, 1.3, 4), '#6f7048', -17.2, 0.65, 3.4 + 7.4, 0, PI / 4, 0);
    },
    b => { // Hafen
      const r = rng(20), cols = ['#2f8a86', '#a4502f', '#8c3b2c', '#345f86', '#b97f2b'];
      const c = () => cols[(r() * cols.length) | 0];
      for (let z = -9; z <= 9; z += 2.6) { container(b, r, -17.2 - r() * 0.3, 0, z, PI / 2, c(), 2.4); if (r() < 0.6) container(b, r, -17.3, 1.54, z, PI / 2, c(), 2.4); }
      for (let z = -8; z <= 8; z += 5.2) { container(b, r, 18.4, 0, z, PI / 2, c()); if (r() < 0.7) container(b, r, 18.5, 1.54, z + 0.3, PI / 2, c()); }
      for (let x = -20; x <= 20; x += 5) { container(b, r, x, 0, -14.6, 0, c()); if (r() < 0.55) container(b, r, x + 0.4, 1.54, -14.7, 0, c()); }
      for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 100, z = -20 - r() * 35; for (let h = 0; h < 1 + r() * 3; h++) container(b, r, x, h * 1.54, z, r() < 0.5 ? 0 : PI / 2, c()); }
      for (const x of [-26, 24]) {                             // Containerbrücken
        for (const dx of [-3, 3]) for (const dz of [-2, 2]) b.add('paint', rbox(0.5, 11, 0.5, 0.06), '#c96a2c', x + dx, 5.5, -22 + dz);
        b.add('paint', rbox(7, 0.8, 4.8, 0.1), '#c96a2c', x, 11.2, -22).add('paint', rbox(1, 0.9, 16, 0.1), '#d27a34', x, 12, -17).add('glow', rbox(0.4, 0.2, 0.4, 0.05), null, x, 12.6, -9.2);
        b.add('metal', cyl(0.04, 0.04, 6, 5), '#222', x, 8.5, -11);
      }
      for (const [x, z] of [[-15.3, -10.6], [15.3, -10.6], [-15.3, 10.9], [15.3, 10.9]]) {
        b.add('metal', cyl(0.09, 0.14, 4.6, 8), '#5a6472', x, 2.3, z).add('metal', rbox(0.9, 0.3, 0.4, 0.08), '#39414d', x, 4.7, z, 0, Math.atan2(z, -x), 0).add('glow', rbox(0.7, 0.14, 0.3, 0.04), null, x * 0.99, 4.56, z * 0.99, 0, Math.atan2(z, -x), 0);
      }
      for (let z = -10; z <= 10; z += 2.5) b.add('metal', cyl(0.2, 0.27, 0.45, 10), '#20242b', 15.3, 0.22, z).add('paint', cyl(0.24, 0.24, 0.1, 10), '#e5ad23', 15.3, 0.46, z);
    },
    b => { // Schnee
      const r = rng(30);
      for (let i = 0; i < 330; i++) {
        const near = i < 90;
        const x = near ? (r() < 0.5 ? -1 : 1) * (15.8 + r() * 6) : (r() - 0.5) * 130, z = near ? (r() - 0.5) * 30 : (r() - 0.5) * 100;
        if (!clear(x, z) || column(x, z) || (z > 10 && Math.abs(x) < 22 && !near)) continue;
        pine(b, r, x, ground.heightAt(x, z, 5) > 0.1 ? z : z, 0.8 + r() * 0.8);
      }
      for (let x = -15; x <= 15; x += 2.4) pine(b, r, x + r(), -13.4 - r() * 2, 0.8 + r() * 0.5);
      for (let i = 0; i < 120; i++) { const x = (r() - 0.5) * 80, z = (r() - 0.5) * 60; if (clear(x, z)) { const s = 0.3 + r(); rock(b, r, x, z, s, '#5d6a80'); b.add('snow', lumps[0], '#eaf2fc', x, s * 0.5, z, 0, r() * 6, 0, s * 0.95, s * 0.35, s * 0.85); } }
      for (let z = -10; z <= 10; z += 1.4) for (const x of [-14.7, 14.7]) if (r() < 0.8) b.add('stone', cyl(0.07, 0.08, 0.8, 6), '#4a3628', x, 0.4, z, (r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2).add('snow', lumps[2], '#fff', x, 0.82, z, 0, 0, 0, 0.2, 0.1, 0.2);
    },
    b => { // Festung
      const r = rng(40);
      const hex = (x, z, rad, h) => { b.add('stone', cyl(rad, rad * 1.08, h, 6), ['#3a3339', '#453c43', '#2f292f'][(r() * 3) | 0], x, h / 2, z, 0, r() * 0.3, 0); };
      for (let i = 0; i < 420; i++) {
        const side = i % 3, x = side === 2 ? (r() - 0.5) * 44 : (side ? 1 : -1) * (18.6 + r() * r() * 14), z = side === 2 ? -14.2 - r() * r() * 14 : (r() - 0.5) * 36;
        hex(x, z, 0.5 + r() * 0.55, 0.3 + r() * r() * (Math.abs(x) > 20 ? 5 : 2.4));
      }
      for (const [x, z] of [[-16.4, -10.6], [16.4, -10.6], [-16.4, 10.8], [16.4, 10.8]]) {      // Wachtürme
        const h = z < 0 ? 3.6 : 2.2;
        b.add('stone', cyl(0.85, 1.15, h, 8), '#4b424b', x, h / 2, z).add('metal', cyl(1.2, 1.0, 0.3, 8), '#777b86', x, h + 0.1, z);
        for (let k = 0; k < 8; k++) b.add('stone', rbox(0.35, 0.35, 0.3, 0.05), '#3d363d', x + Math.cos(k / 8 * PI * 2) * 1.02, h + 0.4, z + Math.sin(k / 8 * PI * 2) * 1.02, 0, -k / 8 * PI * 2, 0);
        b.add('metal', cyl(0.3, 0.36, 0.4, 12), '#2b2f37', x, h + 0.55, z).add('glow', cyl(0.24, 0.24, 0.06, 12), null, x - Math.sign(x) * 0.3, h + 0.6, z, 0, 0, PI / 2);
        for (let k = 0; k < 3; k++) b.add('ember', rbox(0.14, 0.34, 0.06, 0.02), null, x + (k - 1) * 0.4, h * 0.55, z + 1.02);
      }
      for (let k = -1; k <= 1; k++) b.add('metal', rbox(0.3, 0.3, 24, 0.05), '#5a5e68', 15.3 + k * 0.01, 0.5 + k * 0.5, 0).add('metal', rbox(0.5, 1.5, 0.5, 0.05), '#474b55', 15.3, 0.6, k * 7);
    },
  ];

  // ---------- Schauplatzwechsel ----------
  let act = -1, scenery = null, lava = null;
  const lavaTex = lavaTexture();
  const lavaMat = shared(new THREE.MeshBasicMaterial({ map: lavaTex, color: new THREE.Color(1.5, 1.3, 1.2) }));
  const waterMat = shared(new THREE.MeshStandardMaterial({ color: '#0b3344', roughness: 0.12, metalness: 0.5, envMapIntensity: 1.5 }));
  function setAct(a) {
    if (a === act) return;
    act = a;
    if (scenery) disposeTree(scenery);
    const b = new Builder(); builders[a](b);
    scenery = b.build(M); scene.add(scenery);
    lava = null;
    if (a === 1) { const w = new THREE.Mesh(new THREE.PlaneGeometry(60, 34).rotateX(-PI / 2), waterMat); w.position.set(50, 0.012, 0); w.receiveShadow = true; scenery.add(w); }
    if (a === 3) {
      const g = new THREE.PlaneGeometry(1.5, 30).rotateX(-PI / 2);
      g.attributes.uv.array.forEach((v, i, arr) => { arr[i] = i % 2 ? v * 10 : v * 0.6; });
      for (const x of [-17.6, 17.6]) { const m = new THREE.Mesh(g, lavaMat); m.position.set(x, 0.015, 0); scenery.add(m); }
      const n = new THREE.Mesh(g, lavaMat); n.rotation.y = PI / 2; n.scale.z = 1.25; n.position.set(0, 0.015, -12.7); scenery.add(n);
      lava = true;
    }
  }

  // ---------- Feindkolonne (nur Vorspann) ----------
  const columnGroup = new THREE.Group(); columnGroup.visible = false; scene.add(columnGroup);
  const convoy = [];
  {
    const types = ['schild', 'spaeher', 'salve', 'kreuzer', 'spaeher', 'querschlaeger', 'ramme', 'spaeher', 'nebler', 'schild', 'salve', 'spaeher', 'querschlaeger', 'kreuzer', 'spaeher', 'ramme'];
    const r = rng(9);
    types.forEach((t, i) => {
      const v = kit.enemy(t); v.root.scale.multiplyScalar(1.5); columnGroup.add(v.root);
      convoy.push({ v, x: -22 - i * 2.9 - r(), z: (i % 2 ? 0.2 : 4.0) + r() * 0.8, s: { dir: 0, aim: (r() - 0.5) * 0.7, up: 1, shieldAngle: 0 } });
    });
    const k = kit.enemy('koloss'); k.root.scale.setScalar(1.6); columnGroup.add(k.root);
    convoy.push({ v: k, x: -44, z: 2.2, s: { dir: 0, aim: 0, panels: [0.4, 2.5, 4.6] } });
  }

  // ---------- Depots mit Reservepanzern ----------
  const MINI = 0.84;
  const mini = kit.miniGeometry();
  const gateB = new Builder();
  for (const [sx, sz] of CORNERS) {
    const x = sx * 13.62, z = sz * DEPOT_Z;
    for (const dz of [-1.05, 1.05]) gateB.add('paint', rbox(0.24, 1.0, 0.24, 0.05), '#e5ad23', x, 0.5, z + dz).add('metal', rbox(0.3, 0.14, 0.3, 0.04), '#2b3038', x, 1.04, z + dz).add('glow', rbox(0.11, 0.08, 0.11, 0.02), null, x, 1.14, z + dz);
    gateB.add('metal', rbox(0.1, 0.1, 1.9, 0.03), '#aab3bf', x + sx * 0.04, 0.96, z);
  }
  scene.add(gateB.build(M));
  const bayGeo = (() => {
    const s = new THREE.Shape(); s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, 0.5); s.lineTo(-0.5, 0.5);
    const h = new THREE.Path(); h.moveTo(-0.42, -0.45); h.lineTo(-0.42, 0.45); h.lineTo(0.42, 0.45); h.lineTo(0.42, -0.45); s.holes.push(h);
    return new THREE.ShapeGeometry(s).rotateX(-PI / 2).scale(0.96, 1, 1.5);
  })();
  const infTex = (() => { const c = canvas(128, 128), x = c.getContext('2d'); x.fillStyle = '#f4f1e6'; x.font = '900 120px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('∞', 64, 66); return canvasTex(c); })();
  const d = new THREE.Object3D(), col = new THREE.Color();
  const depots = CORNERS.map(([sx, sz], i) => {
    const paintMat = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.2, vertexColors: true, emissive: '#000' });
    const tanks = new THREE.InstancedMesh(mini.paint, paintMat, 10), dark = new THREE.InstancedMesh(mini.dark, kit.materials.metal, 10);
    const marks = new THREE.InstancedMesh(bayGeo, new THREE.MeshBasicMaterial({ color: PLAYER_COLORS[i], transparent: true, opacity: 0.8, depthWrite: false }), 10);
    for (const m of [tanks, dark]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    marks.frustumCulled = false;
    const inf = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: infTex, transparent: true, depthWrite: false }));
    inf.position.set(sx * 12.45, 0.03, sz * DEPOT_Z); inf.visible = false;
    for (let k = 0; k < 10; k++) { d.position.set(bayX(i, k), 0.02, depotZ(i)); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); marks.setMatrixAt(k, d.matrix); }
    scene.add(tanks, dark, marks, inf);
    return { i, sx, sz, tanks, dark, marks, inf, paintMat, count: 0, max: 0, active: null, anim: Array.from({ length: 10 }, () => ({ t: 1, on: false })), dirty: true, dim: null };
  });
  const EXIT = 1.5;
  function setDepot(i, lives, max, active, instant) {
    const D = depots[i];
    const inf = max === Infinity;
    const n = inf ? 10 : Math.max(0, Math.min(10, max | 0));
    const c = lives === Infinity ? 10 : Math.max(0, Math.min(n, lives | 0));
    if (D.max !== n || D.inf.visible !== inf) { D.max = n; D.marks.count = n; D.inf.visible = inf; D.dirty = true; }
    if (D.dim !== !active) {
      D.dim = !active;
      D.paintMat.color.set(PLAYER_COLORS[i]); D.paintMat.emissive.set(PLAYER_COLORS[i]).multiplyScalar(active ? 0.12 : 0.02);
      if (!active) D.paintMat.color.lerp(col.set('#6a707a'), 0.72);
      D.marks.material.opacity = active ? 0.85 : 0.35;
    }
    for (let k = 0; k < 10; k++) {
      const a = D.anim[k], on = k < c;
      if (a.on !== on || instant) { a.on = on; a.t = instant ? 1 : 0; D.dirty = true; }
    }
    D.count = c;
  }
  const puffAt = new THREE.Vector3();
  function updateDepots(dt, effects) {
    for (const D of depots) {
      let moving = D.dirty;
      for (const a of D.anim) if (a.t < 1) { a.t = Math.min(1, a.t + dt / EXIT); moving = true; }
      if (!moving) continue;
      D.dirty = false;
      let n = 0;
      for (let k = 0; k < 10; k++) {
        const a = D.anim[k];
        if (!a.on && a.t >= 1) continue;
        const q = a.on ? 1 - a.t : a.t;              // 0 = im Stellplatz, 1 = durchs Tor
        const turn = Math.min(1, q / 0.2), drive = Math.max(0, (q - 0.2) / 0.8);
        const park = D.sz < 0 ? -PI / 2 : PI / 2, out = D.sx < 0 ? PI : 0;
        let delta = out - park; delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        const ang = park + delta * turn * (a.on && a.t > 0.75 ? 1 : 1);
        const x = bayX(D.i, k) + (D.sx * 14.6 - bayX(D.i, k)) * drive * drive;
        d.position.set(x, 0.01, depotZ(D.i)); d.rotation.set(0, ang, 0); d.scale.setScalar(MINI * (q > 0.93 ? Math.max(0, (1 - q) / 0.07) : 1)); d.updateMatrix();
        D.tanks.setMatrixAt(n, d.matrix); D.dark.setMatrixAt(n, d.matrix); n++;
        if (q > 0.05 && q < 0.9 && effects && Math.random() < dt * 14) effects.puff(puffAt.set(x, 0, 0).x, depotZ(D.i), 1, '#cbb894', 0.35, 0.4);
      }
      D.tanks.count = D.dark.count = n;
      D.tanks.instanceMatrix.needsUpdate = D.dark.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    sky: skyMat.uniforms, setAct, setDepot, updateDepots, column: columnGroup,
    update(dt, time, effects, eye) {
      sky.position.copy(eye);
      if (lava) { lavaTex.offset.set(time * 0.01, time * 0.14); }
      if (columnGroup.visible) for (let i = 0; i < convoy.length; i++) {
        const c = convoy[i], x = c.x + (time * 0.55) % 5.8;
        c.v.root.position.set(x, 0, c.z);
        c.v.update(c.s, dt, 0.02);
        if (effects && Math.random() < dt * 7) effects.dustCloud(x - 1.2, c.z);
      }
    },
  };
}
