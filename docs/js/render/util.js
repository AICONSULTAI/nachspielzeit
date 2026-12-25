// Gemeinsame Helfer: Feldmaße, Farben, Zufall, Canvas-Texturen, Geometrie.
import * as THREE from 'three';

import { W, H } from '../sim.js';
export { W, H };
export const toX = x => x - W / 2;
export const toZ = y => y - H / 2;
export const PLAYER_COLORS = ['#2f6fe4', '#e23a32', '#ff8a1f', '#35cdec'];
export const TYPE_COLORS = {
  braun: '#8a5a34', grau: '#74767d', tuerkis: '#1f8f86', gelb: '#e8bf1c', rosa: '#e0578f',
  gruen: '#3f9b3a', violett: '#7a45b8', weiss: '#f3f1ea', schwarz: '#29292f',
};
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }

export function canvasTex(c, { srgb = true, repeat = false, aniso = 16 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;                       // Three begrenzt selbst auf das Gerätemaximum
  return t;
}

// Teil für merge(): Geometrie mit Farbe und Lage
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1));
  return { geo, color, m };
}

// Teile mit Vertexfarben zu einer Geometrie verschmelzen (Eingabegeometrien bleiben erhalten)
export function merge(parts) {
  const list = parts.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); if (p.m) g.applyMatrix4(p.m); return { g, c: p.color }; });
  const n = list.reduce((a, l) => a + l.g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const c = new THREE.Color();
  let o = 0;
  for (const { g, c: color } of list) {
    const k = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    c.set(color ?? '#ffffff');
    for (let i = 0; i < k; i++) col.set([c.r, c.g, c.b], (o + i) * 3);
    o += k; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// Quader mit runden Kanten; die sechs Flächengruppen der BoxGeometry bleiben erhalten
export function rbox(w, h, d, r = 0.06, seg = 2) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), inner = new THREE.Vector3();
  const half = [w / 2, h / 2, d / 2];
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const a = [v.x, v.y, v.z].map((t, k) => {
      const idx = Math.round((t + 0.5) * n);
      if (idx <= seg) return -half[k] + r - r * Math.sin((seg - idx) / seg * Math.PI / 2);
      return half[k] - r + r * Math.sin((idx - seg - 1) / seg * Math.PI / 2);
    });
    inner.set(...a.map((t, k) => clamp(t, -half[k] + r, half[k] - r)));
    v.set(...a).sub(inner);
    if (v.lengthSq() > 1e-10) { v.normalize(); N.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(inner); }
    else v.set(...a);
    P.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

// weicher dunkler Fleck (Kontaktschatten)
export function blobTexture() {
  const c = canvas(128, 128), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return canvasTex(c, { srgb: false });
}

// Holzmaserung in ein Rechteck malen (Fasern längs x)
export function grain(x, r, px, py, w, h, { dark = '120,72,28', light = '255,238,200', lines = h / 3.2, knot = 0.25 } = {}) {
  x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip();
  const ph = r() * 9, amp = 1 + r() * h * 0.05, wl = w * (0.25 + r() * 0.4);
  const kx = px + r() * w, ky = py + h * (0.2 + r() * 0.6), hasKnot = r() < knot;
  for (let i = 0; i < lines; i++) {
    const y0 = py + (i + r()) / lines * h, pale = r() < 0.3;
    x.strokeStyle = `rgba(${pale ? light : dark},${(pale ? 0.18 : 0.07) + r() * 0.16})`;
    x.lineWidth = 0.7 + r() * (r() < 0.12 ? 4 : 1.6);
    x.beginPath();
    for (let s = 0; s <= 24; s++) {
      const X = px + w * s / 24;
      let Y = y0 + Math.sin(X / wl * 6.28 + ph + y0 * 0.02) * amp;
      if (hasKnot) { const dx = (X - kx) / (h * 0.9), dy = Y - ky; Y += Math.sign(dy) * Math.exp(-dx * dx) * h * 0.12 * Math.exp(-Math.abs(dy) / (h * 0.3)); }
      s ? x.lineTo(X, Y) : x.moveTo(X, Y);
    }
    x.stroke();
  }
  if (hasKnot) for (let i = 3; i > 0; i--) {
    x.strokeStyle = `rgba(${dark},${0.16 + 0.1 * (3 - i)})`; x.lineWidth = 1.5;
    x.beginPath(); x.ellipse(kx, ky, i * h * 0.05, i * h * 0.028, 0, 0, 7); x.stroke();
  }
  x.restore();
}
