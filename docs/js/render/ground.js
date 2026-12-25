// Boden je Schauplatz (Sand, Asphalt, Schnee, Basalt), Depotstreifen, Spuren, Pfützen, Titel.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, noiseField, clamp, lerp, CORNERS, DEPOT_Z, PLAYER_COLORS, bayX } from './util.js';

const GW = 32, GH = 23;            // bemalte Fläche um die Feldmitte
const TW = 2048, TH = Math.round(2048 * GH / GW), S = TW / GW;
const px = X => (X + GW / 2) * S, pz = Z => (Z + GH / 2) * S;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const TERRAIN = [
  { a: '#d8a55e', b: '#b5813f', c: '#ecc583', far: '#c99753' },
  { a: '#3c4653', b: '#252c36', c: '#525d6a', far: '#232a33' },
  { a: '#dfe8f4', b: '#b3c5de', c: '#f1f5fb', far: '#cbd9ec' },
  { a: '#4a3f44', b: '#282227', c: '#5d5056', far: '#241d20' },
];

// kachelbare Fläche: Grundfarbe mit zwei Rauschlagen und Korn
function fill(c, w, h, T, scale, seed, height) {
  const img = c.createImageData(w, h), n1 = noiseField(seed), n2 = noiseField(seed + 9), r = rng(seed + 3);
  const A = rgb(T.a), B = rgb(T.b), C = rgb(T.c);
  const hi = height ? new Float32Array(w * h) : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const big = n1(x * scale, y * scale) * 0.65 + n1(x * scale * 3.1 + 17, y * scale * 3.1) * 0.35;
    const mid = n2(x * scale * 11, y * scale * 11), fine = r();
    const t = smooth(0.42, 0.72, big), u = smooth(0.55, 0.85, mid);
    const i = (y * w + x) * 4, k = 1 + (fine - 0.5) * 0.14 + (mid - 0.5) * 0.08;
    for (let j = 0; j < 3; j++) img.data[i + j] = lerp(lerp(A[j], B[j], t), C[j], u * 0.4) * k;
    img.data[i + 3] = 255;
    if (hi) hi[y * w + x] = mid * 0.6 + fine * 0.4;
  }
  c.putImageData(img, 0, 0);
  return hi;
}

function paintDetails(c, b, act, r) {
  const dots = (n, style, s0, s1) => { c.fillStyle = style; for (let i = 0; i < n; i++) { const s = s0 + r() * s1; c.beginPath(); c.arc(r() * TW, r() * TH, s, 0, 7); c.fill(); } };
  if (act === 0) {
    // Windrippeln
    const n = noiseField(71);
    for (let y = -20; y < TH; y += 17) for (let x = 0; x < TW; x += 46) {
      if (n(x * 0.006, y * 0.008) < 0.46) continue;
      const yy = y + Math.sin(x * 0.011 + y * 0.03) * 9 + n(x * 0.01, y * 0.02) * 26, a = (n(x * 0.006, y * 0.008) - 0.46) * 2.4;
      for (const [o, col, hcol] of [[0, `rgba(255,229,174,${a * 0.32})`, '#b0b0b0'], [6, `rgba(128,80,34,${a * 0.3})`, '#606060']]) {
        c.strokeStyle = col; b.strokeStyle = hcol; c.lineWidth = b.lineWidth = 4.5;
        for (const g of [c, b]) { g.beginPath(); g.moveTo(x, yy + o); g.quadraticCurveTo(x + 24, yy + o - 6, x + 50, yy + o + Math.sin((x + 46) * 0.05) * 3); g.stroke(); }
      }
    }
    dots(1400, 'rgba(112,76,44,.55)', 0.8, 2.4); dots(900, 'rgba(255,230,190,.5)', 0.8, 1.8);
  } else if (act === 1) {
    c.strokeStyle = 'rgba(8,10,14,.75)'; b.strokeStyle = '#333';
    for (let i = 0; i < 46; i++) {
      let x = r() * TW, y = r() * TH, a = r() * 7; c.lineWidth = b.lineWidth = 1 + r() * 2;
      c.beginPath(); b.beginPath(); c.moveTo(x, y); b.moveTo(x, y);
      for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 1.4; x += Math.cos(a) * 18; y += Math.sin(a) * 18; c.lineTo(x, y); b.lineTo(x, y); }
      c.stroke(); b.stroke();
    }
    c.strokeStyle = 'rgba(214,170,60,.28)'; c.lineWidth = 0.13 * S;
    for (const z of [-3.75, 3.75]) { c.setLineDash([S * 0.9, S * 0.6]); c.beginPath(); c.moveTo(px(-13), pz(z)); c.lineTo(px(13), pz(z)); c.stroke(); }
    c.setLineDash([]);
    c.strokeStyle = 'rgba(225,230,236,.13)';
    c.strokeRect(px(-3), pz(-2.2), 6 * S, 4.4 * S);
    c.save(); c.beginPath(); c.rect(px(-3), pz(-2.2), 6 * S, 4.4 * S); c.clip(); c.lineWidth = 0.09 * S;
    for (let k = -12; k < 14; k++) { c.beginPath(); c.moveTo(px(k * 0.8 - 3), pz(2.2)); c.lineTo(px(k * 0.8 + 1.4), pz(-2.2)); c.stroke(); }
    c.restore();
    c.font = `800 ${1.3 * S}px "Saira Stencil One", sans-serif`; c.textAlign = 'center'; c.fillStyle = 'rgba(225,230,236,.12)';
    for (const [t, x, z] of [['KAI 7', -8, 0.4], ['KAI 8', 8, 0.4]]) c.fillText(t, px(x), pz(z));
    dots(2600, 'rgba(160,172,186,.3)', 0.6, 1.4);
  } else if (act === 2) {
    for (let i = 0; i < 520; i++) {
      const x = r() * TW, y = r() * TH, rad = 16 + r() * 70, g = c.createRadialGradient(x, y, 0, x, y, rad), dark = r() < 0.5;
      g.addColorStop(0, dark ? 'rgba(120,150,196,.2)' : 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(160,180,215,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    dots(2200, 'rgba(255,255,255,.95)', 0.5, 1.1); dots(250, 'rgba(96,110,130,.35)', 1, 2.5);
  } else {
    // Basaltplatten in versetzten Reihen mit Glutritzen
    const step = 1.6 * S;
    for (let row = 0, y = -10; y < TH; row++, y += step) for (let x = -(row % 2) * step * 0.8; x < TW; x += step * 1.55) {
      const k = r(); c.fillStyle = k < 0.5 ? `rgba(0,0,0,${k * 0.34})` : `rgba(150,130,140,${(k - 0.5) * 0.22})`; c.fillRect(x, y, step * 1.55, step);
      c.lineWidth = b.lineWidth = 6; c.strokeStyle = 'rgba(8,4,6,.9)'; b.strokeStyle = '#111';
      c.strokeRect(x, y, step * 1.55, step); b.strokeRect(x, y, step * 1.55, step);
      c.lineWidth = 2; c.strokeStyle = 'rgba(190,170,180,.22)'; c.strokeRect(x + 5, y + 5, step * 1.55 - 10, step - 10);
      if (r() < 0.02) { c.fillStyle = 'rgba(255,150,60,.6)'; c.shadowColor = '#ff5010'; c.shadowBlur = 16; c.fillRect(x + 4, y - 2, step * (0.3 + r() * 0.8), 3.5); c.shadowBlur = 0; }
    }
    c.strokeStyle = 'rgba(210,205,225,.14)'; c.lineWidth = 0.16 * S; c.beginPath(); c.arc(px(0), pz(0), 3.4 * S, 0, 7); c.stroke();
    c.lineWidth = 0.05 * S; c.beginPath(); c.arc(px(0), pz(0), 2.9 * S, 0, 7); c.stroke();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; c.beginPath(); c.moveTo(px(Math.cos(a) * 2.9), pz(Math.sin(a) * 2.9)); c.lineTo(px(Math.cos(a) * 4.2), pz(Math.sin(a) * 4.2)); c.stroke(); }
    dots(1400, 'rgba(0,0,0,.45)', 0.8, 2.5);
  }
  // Fahrrillen: zwei parallele geschwungene Bänder
  const ruts = [3, 1, 4, 0][act];
  const col = act === 2 ? 'rgba(112,140,186,.3)' : 'rgba(96,58,24,.2)';
  for (let i = 0; i < ruts * 2; i++) {
    const x0 = r() * TW, x1 = r() * TW, y0 = i % 2 ? -50 : TH + 50, y1 = i % 2 ? TH + 50 : -50, cx = r() * TW, cy = r() * TH;
    for (const o of [-0.28, 0.28]) {
      c.strokeStyle = col; c.lineWidth = 0.19 * S; c.setLineDash([9, 4]); c.beginPath(); c.moveTo(x0 + o * S, y0); c.quadraticCurveTo(cx + o * S, cy, x1 + o * S, y1); c.stroke(); c.setLineDash([]);
    }
  }
}

function paintDepots(c, b, act, r) {
  const slab = ['#a08a6c', '#39424f', '#8d9bb0', '#453a3d'][act];
  for (let i = 0; i < 4; i++) {
    const [sx, sz] = CORNERS[i];
    const x0 = px(sx < 0 ? -13.6 : 0.2), y0 = pz(sz * DEPOT_Z - 1.05), w = 13.4 * S, h = 2.1 * S;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x0 - 5, y0 - 5, w + 10, h + 10);
    c.fillStyle = slab; c.fillRect(x0, y0, w, h);
    for (let k = 0; k < 2600; k++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.1)'; c.fillRect(x0 + r() * w, y0 + r() * h, 2 + r() * 3, 2 + r() * 3); }
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3;
    for (let x = x0; x < x0 + w; x += 2.2 * S) { c.strokeRect(x, y0, 2.2 * S, h); b.strokeStyle = '#222'; b.lineWidth = 3; b.strokeRect(x, y0, 2.2 * S, h); }
    c.fillStyle = PLAYER_COLORS[i]; c.fillRect(x0, pz(sz * DEPOT_Z + sz * 0.87), w, 0.17 * S);
    // Nummer am inneren Ende, Torschraffur außen
    c.save(); c.translate(px(sx * 0.82), pz(sz * DEPOT_Z)); c.font = `800 ${1.5 * S}px "Saira Stencil One", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = PLAYER_COLORS[i]; c.fillText(String(i + 1), 0, 0); c.restore();
    c.save(); c.beginPath(); c.rect(px(sx < 0 ? -13.6 : 12.65), y0, 0.95 * S, h); c.clip(); c.fillStyle = '#1a1c20'; c.fillRect(0, y0, TW, h);
    c.strokeStyle = '#e8b62c'; c.lineWidth = 0.17 * S;
    for (let k = -4; k < 8; k++) { c.beginPath(); c.moveTo(px(sx * 13.1) - S + k * 0.42 * S, y0 + h); c.lineTo(px(sx * 13.1) - S + k * 0.42 * S + h, y0); c.stroke(); }
    c.restore();
  }
}

function paint(act) {
  const col = canvas(TW, TH), c = col.getContext('2d', { willReadFrequently: false });
  const bump = canvas(TW >> 1, TH >> 1), b = bump.getContext('2d');
  const r = rng(100 + act);
  const hi = fill(c, TW, TH, TERRAIN[act], 0.0042, 20 + act * 7, true);
  const tmp = canvas(TW, TH), t = tmp.getContext('2d'), img = t.createImageData(TW, TH);
  for (let i = 0; i < hi.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 80 + hi[i] * 96; img.data[i * 4 + 3] = 255; }
  t.putImageData(img, 0, 0); b.drawImage(tmp, 0, 0, bump.width, bump.height);
  b.save(); b.scale(0.5, 0.5);
  paintDetails(c, b, act, r);
  paintDepots(c, b, act, r);
  b.restore();
  return { col, bump };
}

// Pfützen (Hafen) als Maske und Rauheit
function puddles() {
  const mask = canvas(TW >> 2, TH >> 2), m = mask.getContext('2d'), rough = canvas(TW >> 2, TH >> 2), rc = rough.getContext('2d');
  const n = noiseField(8), n2 = noiseField(19);
  const md = m.createImageData(mask.width, mask.height), rd = rc.createImageData(mask.width, mask.height);
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    const v = n(x * 0.022, y * 0.03) * 0.75 + n2(x * 0.08, y * 0.08) * 0.25, k = clamp((v - 0.56) * 10, 0, 1), i = (y * mask.width + x) * 4;
    md.data[i] = md.data[i + 1] = md.data[i + 2] = k * 255; md.data[i + 3] = 255;
    rd.data[i] = rd.data[i + 1] = rd.data[i + 2] = lerp(130 + n2(x * 0.3, y * 0.3) * 40, 46, k); rd.data[i + 3] = 255;
  }
  m.putImageData(md, 0, 0); rc.putImageData(rd, 0, 0);
  return { mask: canvasTex(mask, { srgb: false }), rough: canvasTex(rough, { srgb: false }) };
}

// Spiegelung der Scheinwerfer auf Wasser und Pfützen (additiv)
export function reflectionMaterial(mask) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uMask: { value: mask }, uTime: { value: 0 }, uStrength: { value: 1 },
      uLamp: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
      uCol: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
    },
    vertexShader: `varying vec3 vW; varying vec2 vUv;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vUv=uv; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D uMask; uniform float uTime,uStrength; uniform vec3 uLamp[4],uCol[4]; varying vec3 vW; varying vec2 vUv;
      void main(){
        float m=texture2D(uMask,vUv).r; if(m<.02) discard;
        vec2 p=vW.xz; float wob=sin(p.x*7.+uTime*2.3)*sin(p.y*9.-uTime*1.9);
        for(int k=0;k<3;k++){ vec2 c=floor(p*1.3)+float(k)*17.; float h=fract(sin(dot(c,vec2(12.9,78.2)))*43758.5);
          vec2 q=(fract(p*1.3)-vec2(h,fract(h*7.3))*.6-.2)/1.3; float t=fract(uTime*.9+h*5.); wob+=2.*(1.-t)*smoothstep(.035,0.,abs(length(q)-t*.3)); }
        vec3 col=vec3(.012,.026,.05);
        for(int i=0;i<4;i++){ vec2 d=p-uLamp[i].xz; d.x+=wob*.14; col+=uCol[i]*(exp(-(d.x*d.x*.9+d.y*d.y*.07))*.7+exp(-dot(d,d)*.03)*.16); }
        gl_FragColor=vec4(col*m*uStrength*(1.+wob*.2),1.);
      }`,
  });
}

export function createGround(scene) {
  const turfMat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, bumpScale: 2 });
  const decalCv = canvas(1024, Math.round(1024 * GH / GW)), dc = decalCv.getContext('2d');
  const decalTex = canvasTex(decalCv);
  const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  const wet = puddles(), reflMat = reflectionMaterial(wet.mask);
  const farCv = canvas(512, 512), farTex = canvasTex(farCv);
  farTex.wrapS = farTex.wrapT = THREE.MirroredRepeatWrapping;       // ohne Nähte
  farTex.repeat.set(1 / 22, 1 / 22);
  const farMat = new THREE.MeshStandardMaterial({ map: farTex, roughness: 0.96 });

  let turf, decal, refl;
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
      refl = new THREE.Mesh(g, reflMat); refl.position.y = 0.008; refl.renderOrder = 2; refl.visible = false;
      scene.add(turf, decal, refl);
    } else { turf.geometry.dispose(); turf.geometry = decal.geometry = refl.geometry = g; }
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

  let act = -1, wetRefl = false;
  function setTerrain(a, force) {
    if (a === act && !force) return;
    act = a;
    const T = paint(a);
    turfMat.map?.dispose(); turfMat.bumpMap?.dispose();
    turfMat.map = canvasTex(T.col); turfMat.bumpMap = canvasTex(T.bump, { srgb: false });
    turfMat.bumpScale = [2.2, 1.2, 0.8, 2.5][a];
    turfMat.roughnessMap = a === 1 ? wet.rough : null;
    turfMat.roughness = [0.95, 0.9, 0.82, 0.72][a];
    turfMat.metalness = a === 1 ? 0.05 : a === 3 ? 0.18 : 0;
    turfMat.needsUpdate = true;
    const fc = farCv.getContext('2d'); fill(fc, 512, 512, TERRAIN[a], 0.0117, 40 + a, false); farTex.needsUpdate = true;
    const P = farGeo.attributes.position, amp = [6.5, 0, 5, 2.5][a];
    for (let i = 0; i < P.count; i++) P.setY(i, heightAt(P.getX(i), P.getZ(i), amp) - 0.004);
    P.needsUpdate = true; farGeo.computeVertexNormals(); farGeo.computeBoundingSphere();
    farMat.roughness = a === 1 ? 0.55 : 0.96;
    wetRefl = a === 1; if (refl) refl.visible = wetRefl;
  }

  // Spuren & Brandflecken
  let dirty = false, wait = 0;
  const DS = 1024 / GW, dX = X => (X + GW / 2) * DS, dZ = Z => (Z + GH / 2) * DS;
  function clearDecals() { dc.clearRect(0, 0, decalCv.width, decalCv.height); dirty = true; }
  function stampTrack(X, Z, a, wide = 1) {
    dc.save(); dc.translate(dX(X), dZ(Z)); dc.rotate(a);
    const snow = act === 2;
    for (const s of [-1, 1]) {
      const y = s * 0.3 * wide * DS - 0.1 * wide * DS;
      dc.fillStyle = snow ? 'rgba(86,112,158,.45)' : act === 1 ? 'rgba(4,6,10,.22)' : 'rgba(72,42,18,.26)';
      dc.fillRect(-0.1 * DS, y, 0.19 * DS, 0.2 * wide * DS);
      dc.fillStyle = snow ? 'rgba(255,255,255,.5)' : act === 1 ? 'rgba(160,180,200,.09)' : 'rgba(255,224,170,.2)';
      dc.fillRect(0.09 * DS, y, 0.05 * DS, 0.2 * wide * DS);
    }
    dc.restore(); dirty = true;
  }
  function scorch(X, Z, rad) {
    const x = dX(X), y = dZ(Z), R = rad * DS;
    const g = dc.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(10,8,6,.88)'); g.addColorStop(0.45, 'rgba(24,18,12,.6)'); g.addColorStop(1, 'rgba(24,18,12,0)');
    dc.fillStyle = g; dc.beginPath(); dc.arc(x, y, R, 0, 7); dc.fill();
    dc.strokeStyle = 'rgba(16,12,8,.55)'; dc.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * 7, r0 = R * (0.3 + Math.random() * 0.4), r1 = r0 + R * Math.random() * 0.55;
      dc.lineWidth = 0.6 + Math.random() * 2.6; dc.beginPath(); dc.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); dc.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); dc.stroke();
    }
    dirty = true;
  }

  // Titel in abgenutzter Schablonenfarbe
  const titleCv = canvas(2048, 340), titleTex = canvasTex(titleCv);
  const titleMat = new THREE.MeshStandardMaterial({ map: titleTex, transparent: true, depthWrite: false, roughness: 0.8, emissive: '#ffffff', emissiveMap: titleTex, emissiveIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -4 });
  const title = new THREE.Mesh(new THREE.PlaneGeometry(22, 22 * 340 / 2048).rotateX(-Math.PI / 2), titleMat);
  title.position.set(0, 0.014, -2.7); title.renderOrder = 3; title.visible = false; title.receiveShadow = true; scene.add(title);
  const drawTitle = () => {
    const c = titleCv.getContext('2d'), r = rng(41);
    c.clearRect(0, 0, 2048, 340);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const font = s => `${s}px "Saira Stencil One", "Arial Black", sans-serif`;
    c.font = font(300); const size = Math.min(300, 300 * 1970 / c.measureText('KETTENREAKTION').width); c.font = font(size);
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(28,16,10,.75)'; c.lineWidth = 16; c.strokeText('KETTENREAKTION', 1024, 178);
    c.fillStyle = '#f4f1e6'; c.fillText('KETTENREAKTION', 1024, 178);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9000; i++) { c.globalAlpha = r() * 0.85; const s = r() * r() * 7 + 1; c.fillRect(r() * 2048, r() * 340, s, s); }
    c.lineWidth = 2; c.strokeStyle = '#000';
    for (let i = 0; i < 260; i++) { c.globalAlpha = 0.6 * r(); const x = r() * 2048, y = r() * 340; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 20 + r() * 70, y + (r() - 0.5) * 18); c.stroke(); }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    titleTex.needsUpdate = true;
  };
  drawTitle();

  setCells(new Set()); setTerrain(0);

  return {
    setCells, setTerrain, heightAt, stampTrack, scorch, clearDecals, drawTitle, title, reflMat,
    repaint() { setTerrain(act, true); },
    get wet() { return wetRefl; },
    update(dt, time) {
      reflMat.uniforms.uTime.value = time;
      wait -= dt;
      if (dirty && wait <= 0) { decalTex.needsUpdate = true; dirty = false; wait = 0.1; }
    },
  };
}
