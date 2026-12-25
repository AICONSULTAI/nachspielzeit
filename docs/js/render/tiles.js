// Arena: Randmauer, Mauern, Kisten/Fässer, Gräben – je Schauplatz eigener Stil.
import * as THREE from 'three';
import { W, H, Builder, rbox, cyl, torus, rng, canvas, canvasTex, disposeTree } from './util.js';
import { reflectionMaterial } from './ground.js';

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
  const box = (key, col, u, y, v, sx, sy, sz, rad = 0.035, jit = 0) => b.add(key, rbox(+sx.toFixed(2), +sy.toFixed(2), +sz.toFixed(2), rad), col, ...at(u, y, v), 0, ry + (r() - 0.5) * jit, 0);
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
  if (act === 0) {
    const concrete = !border && r() < 0.3;
    if (concrete) { box('stone', '#8d8270', 0, h * 0.2, 0, len, h * 0.4, d, 0.06); box('stone', '#b3a68c', 0, h * 0.66, 0, len - 0.04, h * 0.62, d * 0.66, 0.1); for (let u = -len / 2 + 0.5; u < len / 2; u += 1) box('metal', '#6b5a48', u, h * 0.99, 0, 0.18, 0.04, 0.06, 0.015); }
    else blocks(['#b4603a', '#a04f2f', '#c2704a', '#8f4329'], h / 2, 2, 0.72, top => { for (let u = -len / 2 + 0.25; u < len / 2; u += 0.5) if (r() < 0.75) box('stone', pick(r, ['#e29a68', '#cc7c50']), u, top + 0.03, 0, 0.42, 0.09, d * 0.82, 0.04, 0.08); });
  } else if (act === 1) {
    if (len > 1.4 && !border) {
      const col = pick(r, ['#2f8a86', '#a4502f', '#2f8a86', '#8c3b2c', '#345f86']);
      box('paint', col, 0, h / 2, 0, len - 0.04, h - 0.04, d - 0.1, 0.04);
      for (let u = -len / 2 + 0.16; u < len / 2 - 0.1; u += 0.2) for (const s of [-1, 1]) box('paint', col, u, h / 2, s * (d / 2 - 0.05), 0.09, h - 0.12, 0.045, 0.02);
      for (let u = -len / 2 + 0.16; u < len / 2 - 0.1; u += 0.2) box('paint', col, u, h - 0.02, 0, 0.09, 0.04, d - 0.2, 0.015);
      for (const s of [-1, 1]) for (const v of [-1, 1]) box('metal', '#c2c8cf', s * (len / 2 - 0.06), h / 2, v * (d / 2 - 0.05), 0.09, h, 0.09, 0.02);
    } else {
      for (let u = -len / 2; u < len / 2 - 0.3; u += 1) {
        const w = Math.min(1, len / 2 - u);
        box('stone', '#8d96a0', u + w / 2, 0.14, 0, w - 0.04, 0.28, d, 0.05);
        box('stone', '#a7b0b9', u + w / 2, h * 0.6, 0, w - 0.07, h * 0.72, d * 0.5, 0.1);
        for (let k = 0; k < 3; k++) box('paint', k % 2 ? '#20242a' : '#e5ad23', u + w / 2 + (k - 1) * w * 0.27, h * 0.97, 0, w * 0.26, 0.04, d * 0.4, 0.015);
      }
    }
  } else if (act === 2) {
    blocks(['#6f7d93', '#7d8ba1', '#66738a'], h / 2, 2, 0.95, top => {
      for (let u = -len / 2; u < len / 2 - 0.05; u += 0.5) {
        const w = Math.min(0.5, len / 2 - u);
        b.add('snow', lumps[(r() * 3) | 0], '#eef4fc', ...at(u + w / 2, top + 0.015), 0, r() * 6, 0, w * 1.25, 0.19 + r() * 0.08, d * 0.98);
      }
      box('snow', '#e7eef9', 0, top + 0.02, 0, len - 0.02, 0.09, d * 0.9, 0.04);
    });
  } else {
    blocks(['#4a434c', '#3c363f', '#564d55'], h / 2, 2, 0.8);
    box('metal', '#8b8f99', 0, h + 0.03, 0, len, 0.07, d * 0.86, 0.025);
    for (let u = -len / 2 + 0.15; u < len / 2; u += 0.35) for (const v of [-0.28, 0.28]) box('metal', '#c9ccd4', u, h + 0.075, v * d, 0.05, 0.03, 0.05, 0.012);
    for (const s of [-1, 1]) box('ember', null, 0, h / 2, s * (d / 2 - 0.005), len - 0.3, 0.035, 0.02, 0.008);
  }
}

function crateTexture() {
  const c = canvas(128, 128), x = c.getContext('2d'), r = rng(2);
  x.fillStyle = '#d8d4c8'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) { x.fillStyle = `rgba(60,44,24,${0.08 + r() * 0.14})`; x.fillRect(0, i * 32, 128, 32); x.fillStyle = 'rgba(30,20,10,.5)'; x.fillRect(0, i * 32, 128, 3); }
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(50,30,14,${r() * 0.3})`; x.fillRect(r() * 128, r() * 128, 1 + r() * 14, 1); }
  return canvasTex(c);
}

function addStack(b, r, act) {
  const crate = (x, y, z, w, h, d, ry) => {
    const col = pick(r, ['#8d9446', '#a99d4c', '#7d8a52', '#b98d45']);
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const put = (key, sx, sy, sz, col2, ox, oy, oz) => b.add(key, rbox(sx, sy, sz, 0.02, 1), col2, x + ox * cs + oz * sn, y + oy, z - ox * sn + oz * cs, 0, ry, 0);
    put('wood', w, h, d, col, 0, h / 2, 0);
    for (const s of [-1, 1]) put('metal', 0.07, h + 0.02, d + 0.025, '#3f454c', s * w * 0.32, h / 2, 0);
    put('paint', w * 0.34, 0.012, d * 0.2, '#ffd23a', 0, h + 0.004, 0);
    for (const s of [-1, 1]) put('metal', 0.09, 0.05, 0.03, '#cfd5da', s * w * 0.32, h * 0.72, d / 2 + 0.012);
  };
  const barrel = (x, z, col) => {
    b.add('paint', cyl(0.2, 0.2, 0.62, 18), col, x, 0.31, z);
    for (const y of [0.03, 0.22, 0.42, 0.61]) b.add('metal', torus(0.2, 0.016, 6, 20), '#7a828c', x, y, z, Math.PI / 2, 0, 0);
    b.add('paint', cyl(0.203, 0.203, 0.09, 18), '#f2c42c', x, 0.32, z);
    b.add('metal', cyl(0.05, 0.05, 0.03, 8), '#cfd5da', x + 0.08, 0.63, z + 0.05);
  };
  const kind = r();
  if (kind < 0.62) {
    crate((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.04, 0.86, 0.4, 0.84, (r() - 0.5) * 0.14);
    crate((r() - 0.5) * 0.14, 0.4, (r() - 0.5) * 0.14, 0.62, 0.32, 0.58, (r() - 0.5) * 0.8);
  } else {
    const c = ['#c8452e', '#c8452e', '#3b7a74', '#d07a28'];
    barrel(-0.22, -0.2, pick(r, c)); barrel(0.23, -0.14, pick(r, c)); barrel(-0.04, 0.23, pick(r, c));
  }
  if (act === 2) b.add('snow', lumps[1], '#eef4fc', (r() - 0.5) * 0.2, kind < 0.62 ? 0.73 : 0.64, (r() - 0.5) * 0.2, 0, r() * 6, 0, 0.4, 0.1, 0.36);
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
  x.fillStyle = '#e8560f'; x.fillRect(0, 0, N, N);
  const blob = (bx, by, s, col) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const g = x.createRadialGradient(bx + ox, by + oy, 0, bx + ox, by + oy, s); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(bx + ox - s, by + oy - s, s * 2, s * 2); } };
  for (let i = 0; i < 40; i++) blob(r() * N, r() * N, 14 + r() * 30, 'rgba(255,208,80,.9)');
  for (let i = 0; i < 70; i++) blob(r() * N, r() * N, 8 + r() * 22, 'rgba(60,8,2,.95)');
  return canvasTex(c, { repeat: true });
}

export function createTiles(scene, ground) {
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const wood = crateTexture();
  const M = {
    stone: std({ roughness: 0.88 }), paint: std({ roughness: 0.5, metalness: 0.15 }), metal: std({ roughness: 0.34, metalness: 0.75 }),
    wood: std({ roughness: 0.75, map: wood }), snow: std({ roughness: 0.7, emissive: '#5a6f94', emissiveIntensity: 0.18 }),
    ember: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.42, 0.08) })),
  };
  M.ember.userData.noShadow = true;
  const normal = waterNormal(), lava = lavaTexture();
  const liquid = {
    1: shared(new THREE.MeshStandardMaterial({ color: '#0f4c5e', roughness: 0.08, metalness: 0.4, normalMap: normal, envMapIntensity: 2 })),
    2: shared(new THREE.MeshStandardMaterial({ color: '#123a5c', roughness: 0.06, metalness: 0.45, normalMap: normal, envMapIntensity: 1.6 })),
    3: shared(new THREE.MeshBasicMaterial({ map: lava, color: new THREE.Color(1.45, 1.3, 1.2) })),
    0: shared(new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 1 })),
  };
  const white = canvas(4, 4); white.getContext('2d').fillStyle = '#fff'; white.getContext('2d').fillRect(0, 0, 4, 4);
  const waterRefl = shared(reflectionMaterial(canvasTex(white, { srgb: false })));
  waterRefl.uniforms.uStrength.value = 0.55;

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
      b.add('stone', rbox(0.9, 0.8, 0.9, 0.09), ['#a4532f', '#8d96a0', '#7d8ba1', '#4a434c'][act], x, 0.4, z);
      b.add('metal', rbox(0.5, 0.12, 0.5, 0.04), '#3a414b', x, 0.84, z);
      b.add(act === 3 ? 'ember' : 'paint', rbox(0.2, 0.06, 0.2, 0.02), act === 3 ? null : '#f2c42c', x, 0.92, z);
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
      const face = ['#9a6c38', '#4c5560', '#8fb4d8', '#241c1e'][act];
      for (const key of water) {
        const [c, row] = key.split(',').map(Number), x = c - 12.5, z = row - 7;
        for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { pos.push(c - 13 + dx, -depth, row - 7.5 + dz); nor.push(0, 1, 0); uv.push((c + dx) / 3.2, -(row + dz) / 3.2); }
        if (act === 3) lavaCells.push([x, z]);
        if (act === 0 && r() < 0.6) stone.add('stone', lumps[(r() * 3) | 0], '#7b5530', x + (r() - 0.5) * 0.6, -depth, z + (r() - 0.5) * 0.6, 0, r() * 6, 0, 0.3, 0.18, 0.25);
        if (act === 2 && r() < 0.6) stone.add('snow', lumps[(r() * 3) | 0], '#cfe4f8', x + (r() - 0.5) * 0.5, -depth, z + (r() - 0.5) * 0.5, 0, r() * 6, 0, 0.36, 0.08, 0.3);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (wet(c + dc, row + dr)) continue;
          const ry = dc ? Math.PI / 2 : 0;
          stone.add('stone', rbox(1, depth + 0.1, 0.1, 0.01), face, x + dc * 0.46, -(depth + 0.1) / 2 - 0.005, z + dr * 0.46, 0, ry, 0);
          for (let k = 0; k < 3; k++) {
            const o = (k - 1) * 0.335, X = x + dc * 0.5 + (dc ? 0 : o), Z = z + dr * 0.5 + (dr ? 0 : o);
            if (act === 0) stone.add('stone', lumps[(r() * 3) | 0], pick(r, ['#d9a864', '#c48e4d', '#e6bd7c']), X, 0.0, Z, 0, r() * 6, 0, 0.36 + r() * 0.1, 0.14, 0.3);
            else if (act === 2) stone.add('snow', lumps[(r() * 3) | 0], '#eef4fc', X, 0.0, Z, 0, r() * 6, 0, 0.4 + r() * 0.1, 0.14 + r() * 0.08, 0.3);
            else stone.add(act === 1 ? 'stone' : 'metal', rbox(0.315, 0.1, 0.19, 0.035), pick(r, act === 1 ? ['#b7bfc6', '#9aa3ab', '#e0a924'] : ['#6b6e78', '#565962']), X, 0.01, Z, 0, ry, 0);
          }
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const wm = new THREE.Mesh(wg, liquid[act]); wm.receiveShadow = act !== 3;
      group.add(wm, stone.build(M));
      if (act === 1) { const wr = new THREE.Mesh(wg, waterRefl); wr.position.y = 0.012; wr.renderOrder = 2; group.add(wr); }
    }
  }

  return {
    load, waterRefl, materials: M, get lavaCells() { return lavaCells; },
    breakCrate(c, r) { const g = crates.get(c + ',' + r); if (!g) return false; crates.delete(c + ',' + r); disposeTree(g); return true; },
    update(time) {
      normal.offset.set(time * 0.035, time * 0.022);
      lava.offset.set(time * 0.06, time * 0.025);
      waterRefl.uniforms.uTime.value = time;
      M.ember.color.setRGB(1.5, 0.42, 0.08).multiplyScalar(0.85 + Math.sin(time * 2.3) * 0.15);
    },
  };
}
