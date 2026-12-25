// Missionsaufbau: LED-Banden, Getränkekisten, Wassergräben.
import * as THREE from 'three';
import { W, H, Builder, rbox, cyl, rng, canvas, canvasTex, disposeTree } from './util.js';
import { reflectionMaterial } from './turf.js';

const LONG = ['BRATWURST BIS 23 UHR', 'REIFEN KOWALSKI', 'WER HAT DEN SCHLÜSSEL', 'FUNDBÜRO: 1 SCHUH', 'GERDA, DAS LICHT!', 'PFAND GEHÖRT DEM PLATZWART', 'AUTOHAUS LINDENBRUCH', 'HOSEN NÄHT FRAU PIEPER', 'MORGEN AB 6 FRISCHE BRÖTCHEN', 'DACHDECKEREI SIEBERT'];
const MID = ['BRATWURST', 'SENF GRATIS', 'KIOSK ERNA', 'PFAND 8 CENT', 'NUR RASEN!', 'FEIERABEND?'];
const SHORT = ['TOR!', '90+', 'AUS', '1:0', 'ECKE', 'ULF'];
const STYLES = [['#0b1a3a', '#ffe9b0'], ['#3a0d14', '#ffd9d0'], ['#08261d', '#bfffd9'], ['#141418', '#ffb347'], ['#1b1140', '#d9ccff'], ['#e7e2d2', '#10233b']];

function boardTexture(text, len, style) {
  const w = Math.min(2048, Math.round(len * 118)), h = 104, c = canvas(w, h), x = c.getContext('2d');
  const [bg, fg] = STYLES[style];
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.fillStyle = fg; x.globalAlpha = 0.9; x.fillRect(0, 4, w, 4); x.fillRect(0, h - 8, w, 4); x.globalAlpha = 1;
  const font = s => `800 ${s}px "Sofia Sans Condensed", "Arial Narrow", sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 82; x.font = font(size);
  size = Math.min(size, size * (w - 24) / x.measureText(text).width);
  x.font = font(size); x.fillText(text, w / 2, h / 2 + 3);
  x.fillStyle = 'rgba(0,0,0,.3)';
  for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h);
  for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1);
  return canvasTex(c);
}

function prism(len) {
  const s = new THREE.Shape();
  [[-0.47, 0], [0.47, 0], [0.47, 0.09], [0.2, 0.86], [-0.2, 0.86], [-0.47, 0.09]].forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y));
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2); g.rotateY(Math.PI / 2);
  return g;
}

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

function crateGeometry(mats, color, levels, seed) {
  const b = new Builder(), r = rng(seed), dark = new THREE.Color(color).multiplyScalar(0.55);
  for (let l = 0; l < levels; l++) {
    const y = l * 0.37, ry = (r() - 0.5) * 0.16, ox = (r() - 0.5) * 0.05, oz = (r() - 0.5) * 0.05;
    const c = Math.cos(ry), s = Math.sin(ry);
    const put = (key, geo, col, x, yy, z) => b.add(key, geo, col, ox + x * c + z * s, y + yy, oz - x * s + z * c, 0, ry, 0);
    put('crate', rbox(0.86, 0.08, 0.86, 0.02), color, 0, 0.04, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) put('crate', rbox(0.11, 0.32, 0.11, 0.025), color, sx * 0.385, 0.18, sz * 0.385);
    for (const s2 of [-1, 1]) {
      put('crate', rbox(0.88, 0.09, 0.07, 0.02), color, 0, 0.31, s2 * 0.405); put('crate', rbox(0.07, 0.09, 0.88, 0.02), color, s2 * 0.405, 0.31, 0);
      put('crate', rbox(0.72, 0.2, 0.025, 0.008), dark, 0, 0.14, s2 * 0.395); put('crate', rbox(0.025, 0.2, 0.72, 0.008), dark, s2 * 0.395, 0.14, 0);
      put('crate', rbox(0.3, 0.07, 0.03, 0.01), '#eae6da', 0, 0.16, s2 * 0.41);
    }
    if (l === levels - 1) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = (i - 1) * 0.245, z = (j - 1) * 0.245;
      if (r() < 0.1) continue;
      put('glass', cyl(0.09, 0.095, 0.25, 10), '#2c5a3a', x, 0.2, z);
      put('glass', cyl(0.038, 0.075, 0.09, 10), '#2c5a3a', x, 0.37, z);
      put('cap', cyl(0.043, 0.043, 0.03, 10), '#c9ced4', x, 0.425, z);
    }
  }
  return b.build(mats);
}

function waterNormal() {
  const N = 256, c = canvas(N, N), x = c.getContext('2d'), d = x.createImageData(N, N);
  const k = Math.PI * 2 / N;
  const h = (i, j) => Math.sin(k * (i * 3 + j * 2)) * 0.5 + Math.sin(k * (j * 5 - i * 2) + 1.7) * 0.35 + Math.sin(k * (i * 7 + j * 8) + 4) * 0.18 + Math.sin(k * (i * 13 - j * 11)) * 0.09;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * 4, dy = (h(i, j + 1) - h(i, j - 1)) * 4, l = Math.hypot(dx, dy, 1), o = (j * N + i) * 4;
    d.data[o] = 128 - dx / l * 127; d.data[o + 1] = 128 + dy / l * 127; d.data[o + 2] = 128 + 127 / l; d.data[o + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return canvasTex(c, { srgb: false, repeat: true });
}

export function createTiles(scene, ground) {
  const shared = m => (m.userData.shared = true, m);
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    frame: std({ roughness: 0.55, metalness: 0.5 }), crate: std({ roughness: 0.5 }),
    glass: std({ roughness: 0.12, metalness: 0.4 }), cap: std({ roughness: 0.3, metalness: 0.8 }), stone: std({ roughness: 0.85 }),
  };
  const normal = waterNormal();
  const waterMat = shared(new THREE.MeshStandardMaterial({ color: '#12516a', roughness: 0.09, metalness: 0.35, normalMap: normal, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 1.6 }));
  const white = canvas(4, 4); white.getContext('2d').fillStyle = '#fff'; white.getContext('2d').fillRect(0, 0, 4, 4);
  const waterRefl = shared(reflectionMaterial(canvasTex(white, { srgb: false })));
  waterRefl.uniforms.uStrength.value = 0.45;

  let group = null, crates = new Map(), screens = [];

  function load(tiles, seed) {
    if (group) disposeTree(group);
    group = new THREE.Group(); scene.add(group); crates = new Map(); screens = [];
    const boards = [], water = new Set(), solid = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const t = tiles[r * W + c];
      if (t === 1) boards.push([c, r]);
      if (t === 3) water.add(c + ',' + r);
      if (t) solid.push({ c, r, water: t === 3 });
    }
    ground.setCells(water); ground.setTufts(solid); ground.clearDecals();
    const r = rng(seed * 31 + 7);

    // Banden
    const frame = new Builder();
    let si = seed * 3, st = seed;
    for (const run of runs(boards)) {
      const cx = run.c - 13 + (run.vert ? 0.5 : run.n / 2), cz = run.r - 7.5 + (run.vert ? run.n / 2 : 0.5);
      const len = run.n - 0.05, ry = run.vert ? Math.PI / 2 : 0;
      frame.add('frame', prism(len), '#232a36', cx, 0, cz, 0, ry, 0);
      frame.add('frame', rbox(len + 0.02, 0.06, 0.42, 0.025), '#8d99aa', cx, 0.88, cz, 0, ry, 0);
      for (let k = 0; k <= run.n; k += Math.max(1, Math.min(3, run.n))) {
        const o = Math.min(len / 2, Math.max(-len / 2, k - run.n / 2));
        frame.add('frame', rbox(0.07, 0.09, 0.98, 0.02), '#4b5566', cx + (run.vert ? 0 : o), 0.045, cz - (run.vert ? o : 0), 0, ry, 0);
      }
      const words = run.n >= 4 ? LONG : run.n >= 2 ? MID : SHORT;
      const text = words[si++ % words.length], style = (st++ + (r() * 3 | 0)) % STYLES.length;
      const tex = boardTexture(text, len, style);
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.62, 0.62, 0.64) });
      screens.push(mat);
      const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry;
      const geo = new THREE.PlaneGeometry(len - 0.08, 0.76);
      for (const s of [1, -1]) {
        const face = new THREE.Mesh(geo, mat);
        const tilt = Math.atan2(0.27, 0.77);
        face.rotation.order = 'YXZ'; face.rotation.set(-tilt, s > 0 ? 0 : Math.PI, 0);
        face.position.set(0, 0.475, s * (0.335 + 0.008));
        g.add(face);
      }
      group.add(g);
    }
    if (boards.length) group.add(frame.build(M));

    // Kisten
    const colors = ['#b0483c', '#3d6c9e', '#c49a3c'];
    for (let row = 0; row < H; row++) for (let c = 0; c < W; c++) {
      if (tiles[row * W + c] !== 2) continue;
      const g = crateGeometry(M, colors[(c * 7 + row * 3 + seed) % 3], r() < 0.35 ? 3 : 2, c * 100 + row + 1);
      g.position.set(c - 12.5, 0, row - 7); g.rotation.y = (r() - 0.5) * 0.14;
      group.add(g); crates.set(c + ',' + row, g);
    }

    // Gräben
    if (water.size) {
      const stone = new Builder(), pos = [], uv = [], nor = [];
      const wet = (c, row) => water.has(c + ',' + row);
      for (const key of water) {
        const [c, row] = key.split(',').map(Number), x = c - 12.5, z = row - 7;
        for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { pos.push(c - 13 + dx, -0.26, row - 7.5 + dz); nor.push(0, 1, 0); uv.push((c + dx) / 3.2, -(row + dz) / 3.2); }
        stone.add('stone', rbox(1, 0.05, 1, 0.01), '#0a1519', x, -0.55, z);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (wet(c + dc, row + dr)) continue;
          const ry = dc ? Math.PI / 2 : 0;
          stone.add('stone', rbox(1, 0.52, 0.06, 0.01), '#566170', x + dc * 0.47, -0.27, z + dr * 0.47, 0, ry, 0);
          for (let k = 0; k < 3; k++) {
            const o = (k - 1) * 0.335, tone = ['#b9bdb4', '#a3a89f', '#c9cbc0'][(r() * 3) | 0];
            stone.add('stone', rbox(0.315, 0.1, 0.17, 0.035), tone, x + dc * 0.5 + (dc ? 0 : o), 0.01, z + dr * 0.5 + (dr ? 0 : o), 0, ry, 0);
          }
        }
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const wm = new THREE.Mesh(wg, waterMat); wm.receiveShadow = true;
      const wr = new THREE.Mesh(wg, waterRefl); wr.position.y = 0.012; wr.renderOrder = 2;
      group.add(wm, wr, stone.build(M));
    }
  }

  return {
    load, waterRefl,
    breakCrate(c, r) { const g = crates.get(c + ',' + r); if (!g) return false; crates.delete(c + ',' + r); disposeTree(g); return true; },
    sync(tiles) { if (crates.size) for (const k of crates.keys()) { const [c, r] = k.split(',').map(Number); if (tiles[r * W + c] !== 2) this.breakCrate(c, r); } },
    update(time, dim) {
      normal.offset.set(time * 0.035, time * 0.022);
      waterRefl.uniforms.uTime.value = time;
      for (const m of screens) m.color.setScalar(0.62 * dim);
    },
  };
}
