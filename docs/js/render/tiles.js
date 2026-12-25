// Arena: Randmauer, Mauern, Kisten/Fässer, Gräben – je Schauplatz eigener Stil.
import * as THREE from 'three';
import { W, H, Builder, rbox, cyl, rng, canvas, canvasTex, disposeTree } from './util.js';

const shared = m => (m.userData.shared = true, m);
const pick = (r, a) => a[(r() * a.length) | 0];

// unregelmäßiger Brocken
const lumps = [0, 1, 2].map(k => {
  const g = new THREE.IcosahedronGeometry(0.5, 1), r = rng(k + 4), P = g.attributes.position, seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const key = [P.getX(i), P.getY(i), P.getZ(i)].map(v => v.toFixed(3)).join();
    if (!seen.has(key)) seen.set(key, 0.75 + r() * 0.5);
    const s = seen.get(key); P.setXYZ(i, P.getX(i) * s, P.getY(i) * s, P.getZ(i) * s);
  }
  g.computeVertexNormals(); return g;
});
export { lumps };
const ball = new THREE.SphereGeometry(0.5, 14, 9), ballLow = new THREE.SphereGeometry(0.5, 9, 6), dome = new THREE.SphereGeometry(0.5, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
export { ball, ballLow };

function runs(cells) {
  const free = new Set(cells.map(([c, r]) => c + ',' + r)), out = [];
  const take = (dc, dr, min) => {
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (!free.has(c + ',' + r)) continue;
      let n = 1; while (free.has((c + dc * n) + ',' + (r + dr * n))) n++;
      if (n < min) continue;
      for (let k = 0; k < n; k++) free.delete((c + dc * k) + ',' + (r + dr * k));
      out.push({ c, r, n, vert: dr === 1 });
    }
  };
  take(1, 0, 2); take(0, 1, 2); take(1, 0, 1);
  return out;
}

// Mauerstück entlang u (Länge len) mit Mittelpunkt (cx,cz); h = Höhe, d = Dicke
function wallPiece(b, act, r, cx, cz, len, vert, h, d, border) {
  const ry = vert ? Math.PI / 2 : 0;
  const at = (u, y, v = 0) => [cx + (vert ? v : u), y, cz + (vert ? -u : v)];
  const box = (key, col, u, y, v, sx, sy, sz, rad = 0.035, jit = 0, seg = 1) => b.add(key, rbox(+sx.toFixed(2), +sy.toFixed(2), +sz.toFixed(2), rad, seg), col, ...at(u, y, v), 0, ry + (r() - 0.5) * jit, 0);
  const blocks = (cols, bh, rows, unit, cap) => {
    for (let row = 0; row < rows; row++) {
      const n = Math.max(1, Math.round(len / unit)), w = len / n;
      const off = row % 2 && n > 1 ? w / 2 : 0;
      for (let k = 0; k < n + (off ? 1 : 0); k++) {
        let a = -len / 2 + k * w - off, z = a + w;
        a = Math.max(a, -len / 2); z = Math.min(z, len / 2);
        if (z - a < 0.1) continue;
        box('stone', pick(r, cols), (a + z) / 2, bh * row + bh / 2, (r() - 0.5) * 0.02, z - a - 0.025, bh - 0.015, d - row * 0.06 - r() * 0.03, 0.05, 0.015);
      }
    }
    if (cap) cap(rows * bh);
  };
  // eine Reihe dicker runder Blöcke mit hellerer Kappe
  const chunky = (cols, cap, unit = 1, rad = 0.15) => {
    const n = Math.max(1, Math.round(len / unit)), w = len / n, ch = h * 0.3;
    for (let k = 0; k < n; k++) {
      const u = -len / 2 + (k + 0.5) * w;
      box('stone', cols[k % cols.length], u, (h - ch * 0.5) / 2, 0, w - 0.03, h - ch * 0.5, d - 0.03, rad);
      box('stone', cap, u, h - ch * 0.35, 0, w + 0.01, ch, d + 0.03, rad * 0.8, 0, border ? 1 : 2);
    }
  };
  if (act === 0) chunky(['#f39a45', '#ee8d38'], '#ffc37a');
  else if (act === 1) {
    if (len > 1.4 && !border) {                                        // Container, rundlich
      const col = pick(r, ['#22b7a4', '#ff9f38', '#4f83ff', '#ffcf3a']);
      box('paint', col, 0, h / 2, 0, len - 0.04, h - 0.02, d - 0.06, 0.12);
      for (let u = -len / 2 + 0.3; u < len / 2 - 0.2; u += 0.34) { box('paint', col, u, h - 0.01, 0, 0.17, 0.05, d - 0.3, 0.025); for (const s of [-1, 1]) box('paint', col, u, h / 2, s * (d / 2 - 0.03), 0.17, h - 0.26, 0.05, 0.025); }
      for (const s of [-1, 1]) box('paint', '#fffaf0', s * (len / 2 - 0.1), h / 2, 0, 0.12, h + 0.03, d - 0.02, 0.05);
    } else chunky(border ? ['#4f83ff', '#fffaf0'] : ['#7fa8d8', '#8cb4e2'], border ? '#fffaf0' : '#c9def7');
  } else if (act === 2) {
    chunky(['#5fa9ea', '#549fe2'], '#8cc8f7');
    const n = Math.max(1, Math.round(len / 0.8)), w = len / n;
    for (let k = 0; k < n; k++) b.add('snow', dome, '#ffffff', ...at(-len / 2 + (k + 0.5) * w, h + 0.02), 0, ry, 0, w * 1.12, 0.26 + r() * 0.08, d * 1.04);
  } else chunky(['#e0b48a', '#d8aa7e'], '#fff0d8');
}

// Kiste aus dicken Brettern oder drei Fässer
function addStack(b, r, act) {
  const kind = r();
  if (kind < 0.62) {
    const W2 = 0.86, H2 = 0.66;
    b.add('paint', rbox(W2 - 0.08, H2 - 0.06, W2 - 0.08, 0.06), '#e2a55c', 0, H2 / 2, 0);
    for (const s of [-1, 1]) for (const q of [-1, 1]) {
      b.add('paint', rbox(0.16, H2, 0.16, 0.06), '#b87333', s * (W2 / 2 - 0.08), H2 / 2, q * (W2 / 2 - 0.08));
      b.add('paint', rbox(W2, 0.13, 0.15, 0.055), '#b87333', 0, q < 0 ? 0.075 : H2 - 0.03, s * (W2 / 2 - 0.07));
      b.add('paint', rbox(0.15, 0.13, W2, 0.055), '#b87333', s * (W2 / 2 - 0.07), q < 0 ? 0.075 : H2 - 0.03, 0);
    }
    for (const s of [-1, 1]) b.add('paint', rbox(0.9, 0.08, 0.13, 0.035), '#c98342', 0, H2 - 0.015, 0, 0, s * Math.PI / 4, 0);
  } else {
    const c = ['#22b7a4', '#4f83ff', '#ff9f38'];
    for (const [x, z, k] of [[-0.22, -0.2, 0], [0.23, -0.14, 1], [-0.02, 0.23, 2]]) {
      b.add('paint', rbox(0.42, 0.62, 0.42, 0.2, 3), c[(k + ((r() * 3) | 0)) % 3], x, 0.31, z);
      b.add('paint', cyl(0.215, 0.215, 0.09, 20), '#fffaf0', x, 0.32, z);
    }
  }
  if (act === 2) b.add('snow', ball, '#ffffff', 0, kind < 0.62 ? 0.68 : 0.62, 0, 0, 0, 0, 0.62, 0.2, 0.56);
}

function waterNormal() {
  const N = 256, c = canvas(N, N), x = c.getContext('2d'), d = x.createImageData(N, N), k = Math.PI * 2 / N;
  const h = (i, j) => Math.sin(k * (i * 3 + j * 2)) * 0.5 + Math.sin(k * (j * 5 - i * 2) + 1.7) * 0.35 + Math.sin(k * (i * 7 + j * 8) + 4) * 0.18 + Math.sin(k * (i * 13 - j * 11)) * 0.09;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * 4, dy = (h(i, j + 1) - h(i, j - 1)) * 4, l = Math.hypot(dx, dy, 1), o = (j * N + i) * 4;
    d.data[o] = 128 - dx / l * 127; d.data[o + 1] = 128 + dy / l * 127; d.data[o + 2] = 128 + 127 / l; d.data[o + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return canvasTex(c, { srgb: false, repeat: true });
}
export function lavaTexture() {
  const N = 256, c = canvas(N, N), x = c.getContext('2d'), r = rng(31);
  x.fillStyle = '#ff8a1f'; x.fillRect(0, 0, N, N);
  const blob = (bx, by, s, col) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const g = x.createRadialGradient(bx + ox, by + oy, 0, bx + ox, by + oy, s); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(bx + ox - s, by + oy - s, s * 2, s * 2); } };
  for (let i = 0; i < 40; i++) blob(r() * N, r() * N, 14 + r() * 30, 'rgba(255,214,70,.95)');
  for (let i = 0; i < 70; i++) blob(r() * N, r() * N, 8 + r() * 22, 'rgba(238,96,22,.8)');
  return canvasTex(c, { repeat: true });
}

export function createTiles(scene, ground) {
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    stone: std({ roughness: 0.72 }), paint: std({ roughness: 0.45 }), metal: std({ roughness: 0.4, metalness: 0.3 }),
    snow: std({ roughness: 0.75, emissive: '#7fa9e0', emissiveIntensity: 0.16 }),
    ember: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.7, 0.2) })),
  };
  M.ember.userData.noShadow = true;
  const normal = waterNormal(), lava = lavaTexture();
  const water = shared(new THREE.MeshStandardMaterial({ color: '#25c3ea', roughness: 0.18, normalMap: normal, normalScale: new THREE.Vector2(0.5, 0.5), emissive: '#0a86b8', emissiveIntensity: 0.35, envMapIntensity: 1.2 }));
  const liquid = [water, water, water, shared(new THREE.MeshBasicMaterial({ map: lava }))];

  let group = null, border = null, borderAct = -1, crates = new Map(), lavaCells = [];

  function buildBorder(act) {
    if (act === borderAct) return;
    borderAct = act;
    if (border) disposeTree(border);
    const b = new Builder(), r = rng(act + 77);
    // oben/unten zwischen Feld und Depot niedrig, seitlich etwas höher
    for (const z of [-7.82, 7.82]) for (let x = -13.5; x < 13.4; x += 3) wallPiece(b, act, r, x + 1.5, z, 2.94, false, 0.38, 0.5, true);
    for (const x of [-13.42, 13.42]) for (let z = -7.5; z < 7.4; z += 3) wallPiece(b, act, r, x, z + 1.5, 2.94, true, 0.56, 0.66, true);
    for (const x of [-13.42, 13.42]) for (const z of [-7.82, 7.82]) {
      b.add('stone', rbox(0.98, 0.84, 0.98, 0.24, 3), ['#ee8d38', '#4f83ff', '#7db8ec', '#d8aa7e'][act], x, 0.42, z);
      b.add('paint', ball, ['#ffe08c', '#ffcf3a', '#ffffff', '#ffb23a'][act], x, 0.98, z, 0, 0, 0, 0.56);
    }
    border = b.build(M); scene.add(border);
  }

  function load(tiles, seed, act) {
    buildBorder(act);
    if (group) disposeTree(group);
    group = new THREE.Group(); scene.add(group); crates = new Map(); lavaCells = [];
    const walls = [], water = new Set();
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const t = tiles[r * W + c];
      if (t === 1) walls.push([c, r]);
      if (t === 3) water.add(c + ',' + r);
    }
    ground.setCells(water); ground.clearDecals();
    const r = rng(seed * 31 + 7);

    const b = new Builder();
    for (const run of runs(walls)) {
      const cx = run.c - 13 + (run.vert ? 0.5 : run.n / 2), cz = run.r - 7.5 + (run.vert ? run.n / 2 : 0.5);
      wallPiece(b, act, r, cx, cz, run.n - 0.03, run.vert, act === 1 ? 0.78 : 0.68, 0.94, false);
    }
    if (walls.length) group.add(b.build(M));

    for (let row = 0; row < H; row++) for (let c = 0; c < W; c++) {
      if (tiles[row * W + c] !== 2) continue;
      const s = new Builder(); addStack(s, rng(c * 100 + row + seed), act);
      const g = s.build(M); g.position.set(c - 12.5, 0, row - 7); g.rotation.y = (r() - 0.5) * 0.12;
      group.add(g); crates.set(c + ',' + row, g);
    }

    if (water.size) {
      const stone = new Builder(), pos = [], uv = [], nor = [];
      const wet = (c, row) => water.has(c + ',' + row);
      const depth = [0.46, 0.34, 0.3, 0.2][act];
      const face = ['#e2a448', '#86b9c4', '#a4cdf4', '#3d3f78'][act];
      for (const key of water) {
        const [c, row] = key.split(',').map(Number), x = c - 12.5, z = row - 7;
        for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { pos.push(c - 13 + dx, -depth, row - 7.5 + dz); nor.push(0, 1, 0); uv.push((c + dx) / 3.2, -(row + dz) / 3.2); }
        if (act === 3) lavaCells.push([x, z]);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (wet(c + dc, row + dr)) continue;
          const ry = dc ? Math.PI / 2 : 0;
          stone.add('stone', rbox(1, depth + 0.1, 0.1, 0.01), face, x + dc * 0.46, -(depth + 0.1) / 2 - 0.005, z + dr * 0.46, 0, ry, 0);
          for (let k = 0; k < 2; k++) {                       // runde Randsteine
            const o = (k - 0.5) * 0.5, X = x + dc * 0.5 + (dc ? 0 : o), Z = z + dr * 0.5 + (dr ? 0 : o);
            stone.add(act === 2 ? 'snow' : 'stone', rbox(0.49, 0.16, 0.24, 0.075), ['#ffe6a8', '#fffaf0', '#ffffff', '#ffe6c4'][act], X, 0.0, Z, 0, ry, 0);
          }
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const wm = new THREE.Mesh(wg, liquid[act]); wm.receiveShadow = act !== 3;
      group.add(wm, stone.build(M));
    }
  }

  return {
    load, materials: M, get lavaCells() { return lavaCells; },
    breakCrate(c, r) { const g = crates.get(c + ',' + r); if (!g) return false; crates.delete(c + ',' + r); disposeTree(g); return true; },
    update(time) {
      normal.offset.set(time * 0.035, time * 0.022);
      lava.offset.set(time * 0.06, time * 0.025);
    },
  };
}
