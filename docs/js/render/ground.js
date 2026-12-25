// Boden je Schauplatz: glatte, satte Flächen mit weichem Schachmuster, Depotstreifen, Spuren, Titel.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, noiseField, clamp, lerp, CORNERS, DEPOT_Z, PLAYER_COLORS, bayX } from './util.js';

const GW = 32, GH = 23;            // bemalte Fläche um die Feldmitte
const TW = 2048, TH = Math.round(2048 * GH / GW), S = TW / GW;
const px = X => (X + GW / 2) * S, pz = Z => (Z + GH / 2) * S;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const INK = '#2b2a55';
// a Grundton, b Schatten, c Licht, k zweites Feld im Schachmuster
export const TERRAIN = [
  { a: '#ffdc8a', b: '#fcd078', c: '#ffe7a8', k: '#8fdc62' },
  { a: '#b4dccf', b: '#a4d1c4', c: '#c6e8dd', k: '#c2e5d9' },
  { a: '#eaf5ff', b: '#d9ebff', c: '#ffffff', k: '#fafdff' },
  { a: '#5b5480', b: '#514a74', c: '#675f8e', k: '#665e8d' },
];

// ruhige Fläche: große weiche Farbwolken, kein Korn
function fill(c, w, h, T, scale, seed) {
  const img = c.createImageData(w, h), n1 = noiseField(seed);
  const A = rgb(T.a), B = rgb(T.b), C = rgb(T.c);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const big = n1(x * scale, y * scale) * 0.7 + n1(x * scale * 2.7 + 17, y * scale * 2.7) * 0.3;
    const t = smooth(0.52, 0.7, big), u = smooth(0.48, 0.3, big), i = (y * w + x) * 4;
    for (let j = 0; j < 3; j++) img.data[i + j] = lerp(lerp(A[j], B[j], t * 0.8), C[j], u * 0.8);
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

function pill(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }

function paintDetails(c, act, r) {
  if (act === 0) {                                          // Oase: Wiese im Sand
    c.fillStyle = '#f3c266'; pill(c, px(-13.75), pz(-8.15), 27.5 * S, 16.3 * S, 1.1 * S);
    c.fillStyle = '#7fd257'; pill(c, px(-13.6), pz(-8.05), 27.2 * S, 16.1 * S, 1 * S);
  }
  // Schachmuster aus 2x2-Feldern: Orientierung ohne Unruhe
  c.fillStyle = TERRAIN[act].k;
  for (let i = 0; i < 13; i++) for (let j = 0; j < 8; j++) {
    if ((i + j) % 2) continue;
    const h = Math.min(2, 15 - j * 2);
    pill(c, px(i * 2 - 13) + 3, pz(j * 2 - 7.5) + 3, 2 * S - 6, h * S - 6, 0.34 * S);
  }
  const spot = f => { for (let i = 0; i < 34; i++) f(px((r() - 0.5) * 25), pz((r() - 0.5) * 14), r); };
  if (act === 0) {
    spot((x, y) => { c.strokeStyle = 'rgba(58,164,66,.45)'; c.lineWidth = 6; c.lineCap = 'round'; for (const o of [-12, 0, 12]) { c.beginPath(); c.moveTo(x + o, y); c.lineTo(x + o * 1.5, y - 15 + Math.abs(o) * 0.4); c.stroke(); } });
  } else if (act === 1) {
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 0.12 * S; c.setLineDash([S * 0.9, S * 0.7]); c.lineCap = 'round';
    for (const z of [-3.75, 3.75]) { c.beginPath(); c.moveTo(px(-12.4), pz(z)); c.lineTo(px(12.6), pz(z)); c.stroke(); }
    c.setLineDash([]);
  } else if (act === 2) {
    spot((x, y) => { c.fillStyle = 'rgba(150,190,235,.30)'; for (const [dx, dy, q] of [[0, 0, 7], [16, 6, 5], [-13, 9, 4]]) { c.beginPath(); c.arc(x + dx, y + dy, q, 0, 7); c.fill(); } });
  } else {
    c.strokeStyle = 'rgba(150,160,230,.30)'; c.lineWidth = 0.14 * S; c.beginPath(); c.arc(px(0), pz(0), 3.3 * S, 0, 7); c.stroke();
    spot((x, y) => { c.fillStyle = 'rgba(40,40,90,.20)'; pill(c, x, y, 34, 9, 5); });
  }
}

function paintDepots(c, act) {
  const slab = ['#f7b955', '#8fc3d6', '#bcd6f2', '#48426a'][act];
  for (let i = 0; i < 4; i++) {
    const [sx, sz] = CORNERS[i];
    const x0 = px(sx < 0 ? -13.6 : 0.2), y0 = pz(sz * DEPOT_Z - 1.05), w = 13.4 * S, h = 2.1 * S;
    c.fillStyle = 'rgba(43,42,85,.16)'; pill(c, x0, y0 + 7, w, h, 0.42 * S);
    c.fillStyle = slab; pill(c, x0, y0, w, h, 0.42 * S);
    c.save(); c.beginPath(); c.roundRect(x0, y0, w, h, 0.42 * S); c.clip();
    c.fillStyle = PLAYER_COLORS[i]; c.fillRect(x0, sz > 0 ? y0 + h - 0.24 * S : y0, w, 0.24 * S);
    // Torstreifen außen
    c.beginPath(); c.rect(px(sx < 0 ? -13.6 : 12.65), y0, 0.95 * S, h); c.clip();
    c.fillStyle = '#fffaf0'; c.fillRect(0, y0, TW, h); c.strokeStyle = PLAYER_COLORS[i]; c.lineWidth = 0.2 * S;
    for (let k = -4; k < 8; k++) { c.beginPath(); c.moveTo(px(sx * 13.1) - S + k * 0.5 * S, y0 + h); c.lineTo(px(sx * 13.1) - S + k * 0.5 * S + h, y0); c.stroke(); }
    c.restore();
    // Nummer am inneren Ende
    c.save(); c.translate(px(sx * 0.84), pz(sz * DEPOT_Z)); c.font = `${1.5 * S}px "Lilita One", "Arial Black", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = 0.2 * S; c.strokeStyle = INK; c.strokeText(String(i + 1), 0, 0.06 * S); c.fillStyle = PLAYER_COLORS[i]; c.fillText(String(i + 1), 0, 0.06 * S);
    c.restore();
  }
}

function paint(act) {
  const col = canvas(TW, TH), c = col.getContext('2d', { willReadFrequently: false });
  fill(c, TW, TH, TERRAIN[act], 0.0042, 20 + act * 7);
  paintDetails(c, act, rng(100 + act));
  paintDepots(c, act);
  return col;
}

export function createGround(scene) {
  const turfMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const decalCv = canvas(1024, Math.round(1024 * GH / GW)), dc = decalCv.getContext('2d');
  const decalTex = canvasTex(decalCv);
  const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  const farCv = canvas(512, 512), farTex = canvasTex(farCv);
  farTex.wrapS = farTex.wrapT = THREE.MirroredRepeatWrapping;       // ohne Nähte
  farTex.repeat.set(1 / 22, 1 / 22);
  const farMat = new THREE.MeshStandardMaterial({ map: farTex, roughness: 0.96 });

  let turf, decal;
  function setCells(water) {            // Menge "c,r" mit Gräben: dort bleibt der Boden offen
    const pos = [], uv = [], nor = [];
    const xs = [-GW / 2], zs = [-GH / 2];
    for (let c = 0; c <= W; c++) xs.push(c - 13);
    for (let r = 0; r <= H; r++) zs.push(r - 7.5);
    xs.push(GW / 2); zs.push(GH / 2);
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      if (i > 0 && j > 0 && water.has((i - 1) + ',' + (j - 1))) continue;
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const X = xs[i + a], Z = zs[j + b];
        pos.push(X, 0, Z); nor.push(0, 1, 0); uv.push((X + GW / 2) / GW, 1 - (Z + GH / 2) / GH);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (!turf) {
      turf = new THREE.Mesh(g, turfMat); turf.receiveShadow = true;
      decal = new THREE.Mesh(g, decalMat); decal.position.y = 0.004; decal.receiveShadow = true; decal.renderOrder = 1;
      scene.add(turf, decal);
    } else { turf.geometry.dispose(); turf.geometry = decal.geometry = g; }
  }

  // weite Umgebung: Ring um die bemalte Fläche, außen hügelig
  const hills = noiseField(55);
  const farGeo = (() => {
    const xs = [], zs = [];
    const axis = (out, half) => { for (let v = -170; v < -half; v += Math.max(2, (-half - v) / 8)) out.push(v); out.push(-half, -half / 2, 0, half / 2, half); for (let v = half; v < 170;) { v += Math.max(2, (v - half) / 4); out.push(Math.min(v, 170)); } };
    axis(xs, GW / 2); axis(zs, GH / 2);
    const g = new THREE.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1), P = g.attributes.position, U = g.attributes.uv;
    const idx = [];
    for (let j = 0; j < zs.length; j++) for (let i = 0; i < xs.length; i++) { const k = j * xs.length + i; P.setXYZ(k, xs[i], 0, zs[j]); U.setXY(k, xs[i], -zs[j]); }
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const inX = xs[i] >= -GW / 2 && xs[i + 1] <= GW / 2, inZ = zs[j] >= -GH / 2 && zs[j + 1] <= GH / 2;
      if (inX && inZ) continue;
      const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    g.setIndex(idx);
    return g;
  })();
  const far = new THREE.Mesh(farGeo, farMat); far.receiveShadow = true; scene.add(far);
  const heightAt = (x, z, amp) => {
    const d = Math.max(Math.abs(x) - 24, Math.abs(z) - 17, 0);
    const corridor = x < -16 ? smooth(4, 14, Math.abs(z - 2)) : 1;
    return amp * smooth(0, 26, d) * corridor * (hills(x * 0.045 + 30, z * 0.07 + 30) * 1.6 + hills(x * 0.13, z * 0.13) * 0.4 - 0.55);
  };

  let act = -1;
  function setTerrain(a, force) {
    if (a === act && !force) return;
    act = a;
    turfMat.map?.dispose(); turfMat.map = canvasTex(paint(a));
    turfMat.roughness = [0.95, 0.8, 0.8, 0.75][a];
    turfMat.needsUpdate = true;
    const fc = farCv.getContext('2d'); fill(fc, 512, 512, TERRAIN[a], 0.0117, 40 + a); farTex.needsUpdate = true;
    const P = farGeo.attributes.position, amp = [0, 0, 5, 2.5][a];
    for (let i = 0; i < P.count; i++) P.setY(i, heightAt(P.getX(i), P.getZ(i), amp) - 0.004);
    P.needsUpdate = true; farGeo.computeVertexNormals(); farGeo.computeBoundingSphere();
  }

  // Spuren und weiche Knallflecken
  let dirty = false;
  let wait = 0;
  const DS = 1024 / GW, dX = X => (X + GW / 2) * DS, dZ = Z => (Z + GH / 2) * DS;
  const mark = () => ['rgba(70,140,52,', 'rgba(70,140,140,', 'rgba(110,155,215,', 'rgba(40,40,96,'][act];
  function clearDecals() { dc.clearRect(0, 0, decalCv.width, decalCv.height); dirty = true; }
  function stampTrack(X, Z, a, wide = 1) {
    dc.save(); dc.translate(dX(X), dZ(Z)); dc.rotate(a); dc.fillStyle = mark() + '.20)';
    for (const s of [-1, 1]) pill(dc, -0.05 * DS, s * 0.31 * wide * DS - 0.09 * wide * DS, 0.09 * DS, 0.18 * wide * DS, 0.045 * DS);
    dc.restore(); dirty = true;
  }
  function scorch(X, Z, rad) {
    const x = dX(X), y = dZ(Z), R = rad * DS * 0.8;
    dc.fillStyle = mark() + '.30)';
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + X; dc.beginPath(); dc.arc(x + Math.cos(a) * R * 0.55, y + Math.sin(a) * R * 0.55, R * 0.42, 0, 7); dc.fill(); }
    dirty = true;
  }

  // Titel: hüpfende Buchstaben mit dicker Tintenkante
  const titleCv = canvas(2048, 400), titleTex = canvasTex(titleCv);
  const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  const title = new THREE.Mesh(new THREE.PlaneGeometry(23, 23 * 400 / 2048).rotateX(-Math.PI / 2), titleMat);
  title.position.set(0, 0.014, -2.9); title.renderOrder = 3; title.visible = false; scene.add(title);
  const drawTitle = () => {
    const c = titleCv.getContext('2d'), T = 'KETTENREAKTION';
    c.clearRect(0, 0, 2048, 400); c.textBaseline = 'middle'; c.textAlign = 'center'; c.lineJoin = 'round';
    const font = s => `${s}px "Lilita One", "Arial Black", sans-serif`;
    c.font = font(260);
    const gap = 6, size = Math.min(290, 260 * (1900 - gap * 13) / [...T].reduce((n, l) => n + c.measureText(l).width, 0)); c.font = font(size);
    const w = [...T].map(l => c.measureText(l).width), sum = w.reduce((a, b) => a + b, 0) + gap * 13;
    const each = f => { let x = 1024 - sum / 2; [...T].forEach((l, i) => { c.save(); c.translate(x + w[i] / 2, 200 + (i % 2 ? 13 : -13)); c.rotate((i % 2 ? 1 : -1) * 0.045); f(l, i); c.restore(); x += w[i] + gap; }); };
    each(l => { c.strokeStyle = c.fillStyle = INK; c.lineWidth = 46; c.strokeText(l, 0, 16); c.strokeText(l, 0, 0); });
    each((l, i) => { c.fillStyle = PLAYER_COLORS[i % 4]; c.fillText(l, 0, 0); });
    titleTex.needsUpdate = true;
  };
  drawTitle();

  setCells(new Set()); setTerrain(0);

  return {
    setCells, setTerrain, heightAt, stampTrack, scorch, clearDecals, drawTitle, title,
    repaint() { setTerrain(act, true); },
    update(dt) {
      wait -= dt;
      if (dirty && wait <= 0) { decalTex.needsUpdate = true; dirty = false; wait = 0.1; }
    },
  };
}
