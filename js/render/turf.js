// Boden: Rasen (mit Löchern für Gräben), Tartanbahn, Büschel, Spuren, Pfützen, Kreide-Titel.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, noiseField, clamp, lerp } from './util.js';

const GW = 28, GH = 17;           // Rasenfläche inklusive 1 Einheit Rand
const TW = 2048, TH = Math.round(2048 * GH / GW);
const px = X => (X + GW / 2) / GW * TW, pz = Z => (Z + GH / 2) / GH * TH, pu = d => d / GW * TW;

function paintTurf() {
  const col = canvas(TW, TH), c = col.getContext('2d');
  const bump = canvas(TW, TH), b = bump.getContext('2d');
  const rough = canvas(TW >> 1, TH >> 1), wet = canvas(TW >> 1, TH >> 1);
  const n1 = noiseField(3), n2 = noiseField(11), n3 = noiseField(29), r = rng(5);
  const img = c.createImageData(TW, TH), bi = b.createImageData(TW, TH);
  const A = [0x32, 0x99, 0x5c], B = [0x22, 0x72, 0x49], D = [0x8a, 0x84, 0x4e];
  const worn = [[-11.6, 0, 1.6, 2.4], [11.6, 0, 1.6, 2.4], [0, 0, 1.5, 1.2], [-9.2, 0, .7, .7], [9.2, 0, .7, .7]];
  for (let y = 0; y < TH; y++) {
    const Z = y / TH * GH - GH / 2;
    for (let x = 0; x < TW; x++) {
      const X = x / TW * GW - GW / 2;
      const stripe = Math.floor((X + 13) / 2.6 + 40) & 1;
      const base = stripe ? B : A;
      const fine = r();
      const blade = n1(x * 0.55, y * 0.2 + (stripe ? 0 : 90));
      const mid = n2(x * 0.045, y * 0.045), big = n3(x * 0.008, y * 0.008);
      let k = 0.80 + blade * 0.24 + (fine - 0.5) * 0.17 + (mid - 0.5) * 0.16 + (big - 0.5) * 0.2;
      // Mähbahn quer, kaum sichtbar
      k += (Math.floor((Z + 8.5) / 2.5) & 1) * 0.035;
      let wear = 0;
      for (const [wx, wz, rx, rz] of worn) {
        const d = Math.hypot((X - wx) / rx, (Z - wz) / rz) + (mid - 0.5) * 0.9;
        if (d < 1) wear = Math.max(wear, (1 - d) * 0.9);
      }
      if (big > 0.72 && mid > 0.55) wear = Math.max(wear, (big - 0.72) * 1.6);
      const i = (y * TW + x) * 4;
      for (let j = 0; j < 3; j++) img.data[i + j] = lerp(base[j], D[j], wear * (0.6 + fine * 0.4)) * k;
      img.data[i + 3] = 255;
      const h = 90 + blade * 100 + fine * 60 - wear * 50;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = h; bi.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0); b.putImageData(bi, 0, 0);

  // Linien
  const lc = canvas(TW, TH), l = lc.getContext('2d');
  l.strokeStyle = l.fillStyle = '#eef3e8'; l.lineWidth = pu(0.1); l.lineCap = 'butt';
  const line = (x1, z1, x2, z2) => { l.beginPath(); l.moveTo(px(x1), pz(z1)); l.lineTo(px(x2), pz(z2)); l.stroke(); };
  const rect = (x1, z1, x2, z2) => l.strokeRect(px(x1), pz(z1), px(x2) - px(x1), pz(z2) - pz(z1));
  const arc = (x, z, rad, a0, a1) => { l.beginPath(); l.arc(px(x), pz(z), pu(rad), a0, a1); l.stroke(); };
  const dot = (x, z, rad) => { l.beginPath(); l.arc(px(x), pz(z), pu(rad), 0, 7); l.fill(); };
  const ix = 12.6, iz = 7.1;
  rect(-ix, -iz, ix, iz); line(0, -iz, 0, iz); arc(0, 0, 2.4, 0, 7); dot(0, 0, 0.16);
  for (const s of [-1, 1]) {
    rect(s * ix, -4.1, s * (ix - 3.9), 4.1); rect(s * ix, -2.1, s * (ix - 1.5), 2.1);
    dot(s * (ix - 2.7), 0, 0.12);
    const a = Math.acos(1.2 / 1.9);
    arc(s * (ix - 2.7), 0, 1.9, s > 0 ? Math.PI - a : -a, s > 0 ? Math.PI + a : a);
    for (const t of [-1, 1]) {
      const a0 = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : (t < 0 ? Math.PI / 2 : Math.PI);
      arc(s * ix, t * iz, 0.6, a0, a0 + Math.PI / 2);
    }
  }
  // Kreide körnig machen
  l.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 60000; i++) { l.globalAlpha = r() * 0.9; l.fillRect(r() * TW, r() * TH, 1 + r() * 2.5, 1 + r() * 2.5); }
  c.globalAlpha = 0.93; c.drawImage(lc, 0, 0); c.globalAlpha = 1;
  b.globalAlpha = 0.35; b.drawImage(lc, 0, 0); b.globalAlpha = 1;

  // Rauheit trocken / nass (Grünkanal zählt)
  const rc = rough.getContext('2d'), wc = wet.getContext('2d');
  rc.fillStyle = 'rgb(225,225,225)'; rc.fillRect(0, 0, TW >> 1, TH >> 1);
  rc.globalAlpha = 0.18; rc.drawImage(bump, 0, 0, TW >> 1, TH >> 1);
  wc.fillStyle = 'rgb(120,120,120)'; wc.fillRect(0, 0, TW >> 1, TH >> 1);
  wc.globalAlpha = 0.3; wc.drawImage(bump, 0, 0, TW >> 1, TH >> 1); wc.globalAlpha = 1;
  const mask = canvas(TW >> 2, TH >> 2), m = mask.getContext('2d');
  m.fillStyle = '#000'; m.fillRect(0, 0, mask.width, mask.height);
  const md = m.getImageData(0, 0, mask.width, mask.height);
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    const v = n3(x * 0.028 + 40, y * 0.04 + 7) * 0.75 + n2(x * 0.09, y * 0.09) * 0.25;
    const k = clamp((v - 0.56) * 9, 0, 1) * 255, i = (y * mask.width + x) * 4;
    md.data[i] = md.data[i + 1] = md.data[i + 2] = k;
  }
  m.putImageData(md, 0, 0);
  wc.globalCompositeOperation = 'multiply';
  const inv = canvas(mask.width, mask.height), ic = inv.getContext('2d');
  ic.drawImage(mask, 0, 0); ic.globalCompositeOperation = 'difference'; ic.fillStyle = '#fff'; ic.fillRect(0, 0, inv.width, inv.height);
  ic.globalCompositeOperation = 'lighter'; ic.fillStyle = 'rgb(16,16,16)'; ic.fillRect(0, 0, inv.width, inv.height);
  wc.drawImage(inv, 0, 0, TW >> 1, TH >> 1);
  return { col, bump, rough, wet, mask };
}

function trackTexture() {
  const WW = 33.6, HHh = 22.6, cw = 2048, ch = Math.round(2048 * HHh / WW);
  const cv = canvas(cw, ch), c = cv.getContext('2d'), r = rng(9), s = cw / WW;
  c.fillStyle = '#b8462c'; c.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 90000; i++) {
    const v = r();
    c.fillStyle = v < 0.5 ? 'rgba(60,12,6,.28)' : v < 0.93 ? 'rgba(236,128,96,.22)' : 'rgba(255,205,180,.3)';
    c.fillRect(r() * cw, r() * ch, 1.5 + r() * 2, 1.5 + r() * 2);
  }
  const rr = (off, lw, style) => {
    const x = (WW - 28) / 2 - off, y = (HHh - 17) / 2 - off;
    c.beginPath(); c.roundRect(x * s, y * s, (28 + off * 2) * s, (17 + off * 2) * s, (0.8 + off) * s);
    c.lineWidth = lw * s; c.strokeStyle = style; c.stroke();
  };
  rr(0.07, 0.14, '#e9e6da');
  for (const o of [0.72, 1.4, 2.08]) rr(o, 0.07, 'rgba(243,240,230,.9)');
  rr(2.74, 0.12, '#cfcabd');
  // Startmarken und Bahnnummern
  c.fillStyle = 'rgba(243,240,230,.9)';
  for (const sx of [-6, 7]) for (let k = 0; k < 4; k++) c.fillRect((WW / 2 + sx + k * 0.35) * s, (HHh / 2 + 8.5 + k * 0.68) * s, 0.09 * s, 0.68 * s);
  c.font = `700 ${0.55 * s}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let k = 0; k < 4; k++) c.fillText(String(k + 1), (WW / 2 - 8) * s, (HHh / 2 + 8.86 + k * 0.68) * s);
  return canvasTex(cv);
}

function roundedRectPath(path, w, h, r) {
  const x = -w / 2, y = -h / 2;
  path.moveTo(x + r, y); path.lineTo(x + w - r, y); path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  path.lineTo(x + w, y + h - r); path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  path.lineTo(x + r, y + h); path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  path.lineTo(x, y + r); path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
}

function tuftGeometry() {
  const pos = [], col = [], nor = [];
  const base = new THREE.Color('#1d5d3a'), tip = new THREE.Color('#57b86e');
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7, dx = Math.cos(a) * 0.05, dz = Math.sin(a) * 0.05, ox = Math.cos(a * 2.3) * 0.05, oz = Math.sin(a * 2.3) * 0.05;
    pos.push(ox - dz * 0.5, 0, oz + dx * 0.5, ox + dz * 0.5, 0, oz - dx * 0.5, ox + dx * 1.3, 0.13 + (i % 2) * 0.05, oz + dz * 1.3);
    for (const c of [base, base, tip]) col.push(c.r, c.g, c.b);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// Spiegelung der vier Lampenköpfe auf nassen Flächen (additiv)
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
        vec2 p=vW.xz;
        float wob=sin(p.x*7.+uTime*2.3)*sin(p.y*9.-uTime*1.9);
        for(int k=0;k<3;k++){ vec2 c=floor(p*1.3)+float(k)*17.; float h=fract(sin(dot(c,vec2(12.9,78.2)))*43758.5);
          vec2 q=(fract(p*1.3)-vec2(h,fract(h*7.3))*.6-.2)/1.3; float t=fract(uTime*.9+h*5.);
          wob+=2.*(1.-t)*smoothstep(.035,0.,abs(length(q)-t*.3)); }
        vec3 col=vec3(.03,.06,.1);
        for(int i=0;i<4;i++){
          vec2 foot=uLamp[i].xz*.82;
          vec2 d=p-foot; d.x+=wob*.12;
          float g=exp(-(d.x*d.x*1.6+d.y*d.y*.07));
          float halo=exp(-dot(d,d)*.04)*.22;
          col+=uCol[i]*(g*.75+halo);
        }
        gl_FragColor=vec4(col*m*uStrength*(1.+wob*.18),1.);
      }`,
  });
}

export function createGround(scene) {
  const T = paintTurf();
  const map = canvasTex(T.col), bumpMap = canvasTex(T.bump, { srgb: false });
  const roughDry = canvasTex(T.rough, { srgb: false }), roughWet = canvasTex(T.wet, { srgb: false });
  const maskTex = canvasTex(T.mask, { srgb: false });
  const turfMat = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 2.2, roughnessMap: roughDry, roughness: 1, metalness: 0 });

  const decalCv = canvas(1024, Math.round(1024 * GH / GW)), dc = decalCv.getContext('2d');
  const decalTex = canvasTex(decalCv);
  const decalMat = new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  const reflMat = reflectionMaterial(maskTex);

  let turf, decal, refl;
  function setCells(water) {            // water: Set von "c,r"
    turf?.geometry.dispose();
    const pos = [], uv = [], nor = [];
    for (let r = -1; r <= H; r++) for (let c = -1; c <= W; c++) {
      if (water.has(c + ',' + r)) continue;
      const x0 = c - 13, z0 = r - 7.5;
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const X = x0 + dx, Z = z0 + dz;
        pos.push(X, 0, Z); nor.push(0, 1, 0); uv.push((X + 14) / GW, 1 - (Z + 8.5) / GH);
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
    } else turf.geometry = decal.geometry = refl.geometry = g;
  }

  // Bahn
  const shape = new THREE.Shape(); roundedRectPath(shape, 33.6, 22.6, 3.6);
  const hole = new THREE.Path(); roundedRectPath(hole, 28, 17, 0.8); shape.holes.push(hole);
  const tg = new THREE.ShapeGeometry(shape, 24);
  const tp = tg.attributes.position, tu = tg.attributes.uv;
  for (let i = 0; i < tp.count; i++) tu.setXY(i, tp.getX(i) / 33.6 + 0.5, tp.getY(i) / 22.6 + 0.5);
  tg.rotateX(-Math.PI / 2);
  const trackMat = new THREE.MeshStandardMaterial({ map: trackTexture(), roughness: 0.88, metalness: 0 });
  const track = new THREE.Mesh(tg, trackMat); track.receiveShadow = true; track.position.y = -0.002; scene.add(track);

  // Beton drumherum (Loch in der Mitte, damit die Gräben Tiefe haben)
  const as = new THREE.Shape(); roundedRectPath(as, 120, 100, 4);
  const ah = new THREE.Path(); roundedRectPath(ah, 33.4, 22.4, 3.5); as.holes.push(ah);
  const apron = new THREE.Mesh(new THREE.ShapeGeometry(as, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#29323f', roughness: 0.95 }));
  apron.position.y = -0.01; apron.receiveShadow = true; scene.add(apron);

  // Büschel
  const MAXT = 7000;
  const tufts = new THREE.InstancedMesh(tuftGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), MAXT);
  tufts.receiveShadow = true; tufts.frustumCulled = false; scene.add(tufts);
  const d = new THREE.Object3D(), tint = new THREE.Color();
  function setTufts(cells) {            // cells: [{c,r,water}]
    const r = rng(77); let n = 0;
    const put = (X, Z, s) => {
      if (n >= MAXT) return;
      d.position.set(X, 0, Z); d.rotation.set(0, r() * 7, 0); d.scale.setScalar(s); d.updateMatrix(); tufts.setMatrixAt(n, d.matrix);
      tufts.setColorAt(n, tint.setHSL(0.36 + r() * 0.05, 0.2, 0.7 + r() * 0.3)); n++;
    };
    for (let i = 0; i < 2600; i++) {                        // Rand
      const side = i % 4, t = r(), off = r() * r() * 0.8;
      if (side < 2) put(-14 + t * 28, (side ? 1 : -1) * (8.45 - off), 0.6 + r() * 0.8);
      else put((side === 2 ? 1 : -1) * (13.95 - off), -8.5 + t * 17, 0.6 + r() * 0.8);
    }
    for (const { c, r: row, water } of cells) for (let k = 0; k < (water ? 0 : 36); k++) {
      const side = k % 4, t = r(), o = 0.02 + r() * 0.14;
      const X = c - 13 + (side === 0 ? -o : side === 1 ? 1 + o : t), Z = row - 7.5 + (side === 2 ? -o : side === 3 ? 1 + o : t);
      put(X, Z, 0.55 + r() * 0.6);
    }
    for (let i = 0; i < 500; i++) put(-13 + r() * 26, -7.5 + r() * 15, 0.3 + r() * 0.35);
    tufts.count = n; tufts.instanceMatrix.needsUpdate = true; if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  }

  // Spuren & Brandflecken
  let dirty = false, wait = 0;
  const DS = 1024 / GW, dX = X => (X + 14) * DS, dZ = Z => (Z + 8.5) * DS;
  function clearDecals() { dc.clearRect(0, 0, decalCv.width, decalCv.height); dirty = true; }
  function stampTrack(X, Z, a) {
    dc.save(); dc.translate(dX(X), dZ(Z)); dc.rotate(a);
    dc.fillStyle = 'rgba(8,30,18,.2)';
    for (const s of [-1, 1]) { dc.fillRect(-0.09 * DS, s * 0.3 * DS - 0.09 * DS, 0.17 * DS, 0.18 * DS); }
    dc.fillStyle = 'rgba(180,230,190,.07)';
    for (const s of [-1, 1]) dc.fillRect(0.08 * DS, s * 0.3 * DS - 0.09 * DS, 0.05 * DS, 0.18 * DS);
    dc.restore(); dirty = true;
  }
  function scorch(X, Z, rad) {
    const x = dX(X), y = dZ(Z), R = rad * DS;
    let g = dc.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(12,10,8,.85)'); g.addColorStop(0.45, 'rgba(25,20,12,.55)'); g.addColorStop(1, 'rgba(25,20,12,0)');
    dc.fillStyle = g; dc.beginPath(); dc.arc(x, y, R, 0, 7); dc.fill();
    dc.strokeStyle = 'rgba(243,246,238,.5)'; dc.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 7, r0 = R * (0.45 + Math.random() * 0.45), r1 = r0 + R * Math.random() * 0.35;
      dc.lineWidth = 0.5 + Math.random() * 2; dc.beginPath(); dc.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); dc.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); dc.stroke();
    }
    dirty = true;
  }

  // Titel in Schablonenkreide
  const titleCv = canvas(2048, 340), titleTex = canvasTex(titleCv);
  const titleMat = new THREE.MeshStandardMaterial({ map: titleTex, transparent: true, depthWrite: false, roughness: 0.9, emissive: '#f3f6ee', emissiveMap: titleTex, emissiveIntensity: 0.1, polygonOffset: true, polygonOffsetFactor: -4 });
  const title = new THREE.Mesh(new THREE.PlaneGeometry(22, 22 * 340 / 2048).rotateX(-Math.PI / 2), titleMat);
  title.position.set(0, 0.012, -2.6); title.renderOrder = 3; title.visible = false; title.receiveShadow = true; scene.add(title);
  const drawTitle = () => {
    const c = titleCv.getContext('2d'), r = rng(41);
    c.clearRect(0, 0, 2048, 340);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = 300; const font = s => `${s}px "Saira Stencil One", "Saira", sans-serif`;
    c.font = font(size); size = Math.min(300, size * 1960 / c.measureText('NACHSPIELZEIT').width); c.font = font(size);
    c.fillStyle = '#f3f6ee'; c.globalAlpha = 1; c.fillText('NACHSPIELZEIT', 1024, 178);
    c.globalAlpha = 0.25;
    for (let i = 0; i < 14; i++) c.fillText('NACHSPIELZEIT', 1024 + (r() - 0.5) * 10, 178 + (r() - 0.5) * 10);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26000; i++) { c.globalAlpha = r(); const s = r() * r() * 7 + 1; c.fillRect(r() * 2048, r() * 340, s, s); }
    c.lineWidth = 1.5;
    for (let i = 0; i < 500; i++) { c.globalAlpha = 0.5 * r(); const x = r() * 2048, y = r() * 340; c.strokeStyle = '#000'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 20 + r() * 60, y + (r() - 0.5) * 16); c.stroke(); }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    titleTex.needsUpdate = true;
  };
  drawTitle();

  setCells(new Set()); setTufts([]);

  return {
    setCells, setTufts, stampTrack, scorch, clearDecals, drawTitle, title, reflMat, maskTex,
    setWet(w) {
      turfMat.roughnessMap = w ? roughWet : roughDry; turfMat.roughness = w ? 0.75 : 1;
      turfMat.color.set(w ? '#b4c4c4' : '#ffffff'); trackMat.roughness = w ? 0.32 : 0.88; trackMat.color.set(w ? '#c2b8bc' : '#ffffff');
      refl.visible = w;
    },
    update(dt, time) {
      reflMat.uniforms.uTime.value = time;
      wait -= dt;
      if (dirty && wait <= 0) { decalTex.needsUpdate = true; dirty = false; wait = 0.1; }
    },
  };
}
