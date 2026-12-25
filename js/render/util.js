// Gemeinsame Helfer: Konstanten, Zufall, Canvas-Texturen, Geometrie zusammenfügen.
import * as THREE from 'three';

export const W = 26, H = 15, HW = 13, HH = 7.5;
export const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
export const PLAYER_COLORS = ['#ffcf33', '#ff4d7d', '#63d2ff', '#b795ff'];
export const BAND_COLORS = {
  bunker: '#ff6a00', spaeher: '#6dff2a', kreuzer: '#00f5c4', ramme: '#ff1c14', querschlaeger: '#2f5cff',
  schild: '#ffffff', salve: '#ff14d8', nebler: '#d99a4e', koloss: '#8a2bff',
};
// Gefahr: Feindgeschosse und Feindkreise, keine Spielerfarbe liegt in der Nähe
export const DANGER = '#ff2a12';
// Depots: oben 0/1, unten 2/3; Stellplatz 0 liegt innen, das Tor außen
export const DEPOT_Z = 9.25, DEPOT_OUT = 13.55;
export const bayX = (i, k) => CORNERS[i][0] * (1.85 + k * 1.1);
export const depotZ = i => CORNERS[i][1] * DEPOT_Z;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const toX = x => x - HW;
export const toZ = y => y - HH;

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function canvasTex(c, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

// kachelbares Werterauschen 0..1
export function noiseField(seed) {
  const r = rng(seed), N = 256, v = new Float32Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const a = v[(yi & 255) * N + (xi & 255)], b = v[(yi & 255) * N + ((xi + 1) & 255)];
    const c = v[((yi + 1) & 255) * N + (xi & 255)], d = v[((yi + 1) & 255) * N + ((xi + 1) & 255)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
  };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function matrix(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// Teile mit Vertexfarben zu einer Geometrie verschmelzen
export function merge(parts) {
  let n = 0;
  const list = parts.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); if (p.m) g.applyMatrix4(p.m); n += g.attributes.position.count; return { g, c: p.color }; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0; const c = new THREE.Color();
  for (const { g, c: color } of list) {
    const k = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    c.set(color ?? '#ffffff');
    for (let i = 0; i < k; i++) col.set([c.r, c.g, c.b], (o + i) * 3);
    o += k; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// Sammelt Teile je Material-Schlüssel und baut daraus wenige Meshes.
export class Builder {
  constructor() { this.b = new Map(); }
  add(key, geo, color, ...t) {
    if (!this.b.has(key)) this.b.set(key, []);
    this.b.get(key).push({ geo, color, m: matrix(...t).clone() });
    return this;
  }
  build(materials, { cast = true, receive = true } = {}) {
    const g = new THREE.Group();
    for (const [key, parts] of this.b) {
      const mesh = new THREE.Mesh(merge(parts), materials[key]);
      mesh.castShadow = cast && !materials[key].userData.noShadow;
      mesh.receiveShadow = receive && !materials[key].userData.noShadow;
      mesh.name = key;
      g.add(mesh);
    }
    return g;
  }
}

// Quader mit runden Kanten
const rcache = new Map();
export function rbox(w, h, d, r = 0.06, seg = 2) {
  const key = [w, h, d, r, seg].join();
  if (rcache.has(key)) return rcache.get(key);
  r = Math.min(r, w / 2, h / 2, d / 2);
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), inner = new THREE.Vector3();
  const half = [w / 2, h / 2, d / 2];
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const a = [v.x, v.y, v.z].map((t, k) => {
      const idx = Math.round((t + 0.5) * n);             // Raster auf Rundung abbilden
      const hk = half[k];
      if (idx <= seg) return -hk + r - r * Math.cos(idx / seg * Math.PI / 2);
      return hk - r + r * Math.sin((idx - seg - 1) / seg * Math.PI / 2);
    });
    inner.set(...a.map((t, k) => clamp(t, -half[k] + r, half[k] - r)));
    v.set(...a).sub(inner);
    if (v.lengthSq() > 1e-10) { v.normalize(); N.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(inner); }
    else v.set(...a);
    P.setXYZ(i, v.x, v.y, v.z);
  }
  rcache.set(key, g);
  return g;
}
const ccache = new Map();
export function cyl(rt, rb, h, seg = 20, open = false) {
  const key = [rt, rb, h, seg, open].join();
  if (!ccache.has(key)) ccache.set(key, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  return ccache.get(key);
}
export const sphere = (r, a = 16, b = 10) => new THREE.SphereGeometry(r, a, b);
export const torus = (r, t, a = 8, b = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, a, b, arc);

// weicher Lichtfleck
let _glow;
export function glowTex() {
  if (_glow) return _glow;
  const c = canvas(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return (_glow = canvasTex(c));
}

export function disposeTree(o, keep) {
  o.traverse(n => {
    if (n.geometry && !n.geometry.userData.shared) n.geometry.dispose();
    for (const m of [].concat(n.material || [])) if (!keep?.has(m) && !m.userData.shared) { m.map?.dispose(); m.dispose(); }
  });
  o.removeFromParent();
}
