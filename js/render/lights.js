// Flutlichtmasten mit einzelnen Lampen, vier Scheinwerfer, Himmelslicht, Morgensonne.
import * as THREE from 'three';
import { Builder, rbox, cyl, sphere, torus, canvas, canvasTex, glowTex, CORNERS, MAST_X, MAST_Z, MAST_H, PLAYER_COLORS, clamp, lerp, smooth } from './util.js';

const PI = Math.PI;
const COOL = new THREE.Color('#dff1ff'), WARM = new THREE.Color('#ffc58a');
export const LAMP_SPACE = 0.56;

export function createLights(scene, effects) {
  const hemi = new THREE.HemisphereLight('#7f9ccc', '#1f3a2c', 0.9);
  const sun = new THREE.DirectionalLight('#ffb070', 0);
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 18, bottom: -18, near: 1, far: 90 });
  const scan = new THREE.SpotLight('#9fd8ff', 0, 0, 0.13, 0.5, 0);
  scan.position.set(0, 14, -10);
  scene.add(hemi, sun, sun.target, scan, scan.target);

  const mats = {
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.7, emissive: '#1b2533' }),
    plate: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 }),
    concrete: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  };
  const coneMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color() }, uI: { value: 0.1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uI; varying vec2 vUv; varying vec3 vN, vV;
      void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),2.2); float a=pow(vUv.y,1.7)*f*uI; gl_FragColor=vec4(uColor*a,1.); }`,
  });
  const lampGeo = new THREE.CircleGeometry(0.205, 24);
  const infTex = (() => {
    const c = canvas(128, 64), x = c.getContext('2d');
    x.fillStyle = '#10151e'; x.fillRect(0, 0, 128, 64); x.strokeStyle = '#f3f6ee'; x.lineWidth = 4; x.strokeRect(4, 4, 120, 56);
    x.fillStyle = '#f3f6ee'; x.font = '800 66px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('∞', 64, 33);
    return canvasTex(c);
  })();

  const masts = CORNERS.map(([sx, sz], i) => {
    const x = sx * MAST_X, z = MAST_Z[i], h = MAST_H[i];
    const root = new THREE.Group(); root.position.set(x, 0, z); scene.add(root);
    // Fuß in Spielerfarbe
    const base = new Builder();
    base.add('concrete', rbox(1.25, 0.34, 1.25, 0.08), '#596273', 0, 0.17, 0);
    base.add('plate', rbox(1.0, 0.3, 1.0, 0.07), PLAYER_COLORS[i], 0, 0.46, 0);
    base.add('plate', rbox(0.62, 0.1, 0.62, 0.03), '#1a2130', 0, 0.66, 0);
    root.add(base.build(mats));
    const flat = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.98, 4, 1, PI / 4).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: PLAYER_COLORS[i] }));
    flat.position.y = 0.04; root.add(flat);
    // Gittermast, leicht nach innen geneigt
    const lean = new THREE.Group(); lean.rotation.set(-sz * 0.035, 0, sx * 0.05); root.add(lean);
    const b = new Builder(), top = h - 0.35, y0 = 0.62;
    const strut = (a, c, r = 0.035, color = '#b9c4d3') => {
      const d = c.clone().sub(a), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q, 'YXZ'), m = a.clone().add(c).multiplyScalar(0.5);
      b.add('steel', cyl(r, r, l, 6), color, m.x, m.y, m.z, e.x, e.y, e.z);
    };
    const leg = (k, t) => { const w = lerp(0.3, 0.16, t); return new THREE.Vector3((k % 3 ? 1 : -1) * w, lerp(y0, top, t), (k < 2 ? -1 : 1) * w); };
    const seg = Math.round((top - y0) / 0.55);
    for (let k = 0; k < 4; k++) {
      strut(leg(k, 0), leg(k, 1), 0.045);
      for (let s = 0; s < seg; s++) { strut(leg(k, s / seg), leg((k + 1) % 4, (s + 1) / seg), 0.022); strut(leg(k, (s + 1) / seg), leg((k + 1) % 4, (s + 1) / seg), 0.022); }
    }
    b.add('plate', rbox(0.46, 0.16, 0.46, 0.04), PLAYER_COLORS[i], 0, top, 0);
    lean.add(b.build(mats));
    // Lampenrahmen, zur Kamera gedreht
    const head = new THREE.Group(); head.position.set(0, h + 0.12, 0); head.rotation.set(-0.82, -sx * 0.16, 0, 'YXZ'); lean.add(head);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 3.0, 1, 40, 1, true), coneMat());
    cone.renderOrder = 5; scene.add(cone);
    return { i, x, z, h, sx, sz, root, lean, head, cone, frame: null, lamps: [], n: 0, lit: 0, level: 0.75, state: [], power: 1, glowK: 1 };
  });

  function buildHead(m, count) {
    const inf = count === Infinity, n = inf ? 10 : clamp(count | 0, 1, 10);
    const key = inf ? 'inf' : n;
    if (m.key === key) return;
    m.key = key; m.n = n;
    if (m.frame) {
      m.frame.traverse(o => { if (o.geometry && o.geometry !== lampGeo && !o.isSprite) o.geometry.dispose(); if (o.material && o.material !== mats.steel && o.material !== mats.plate) o.material.dispose(); });
      m.head.remove(m.frame);
    }
    const g = m.frame = new THREE.Group(); m.head.add(g);
    const cols = n <= 5 ? n : Math.ceil(n / 2), rows = n <= 5 ? 1 : 2, S = LAMP_SPACE;
    const w = Math.max(cols * S + 0.22, 1.0), hh = rows * S + 0.22;
    const b = new Builder();
    b.add('plate', rbox(w, hh, 0.16, 0.07), '#131a26', 0, 0, -0.06);
    for (const s of [-1, 1]) { b.add('plate', rbox(w + 0.12, 0.085, 0.24, 0.035), PLAYER_COLORS[m.i], 0, s * (hh / 2 + 0.01), 0); b.add('plate', rbox(0.085, hh + 0.1, 0.24, 0.035), PLAYER_COLORS[m.i], s * (w / 2 + 0.01), 0, 0); }
    m.lamps = [];
    for (let k = 0; k < n; k++) {
      const row = rows === 1 ? 0 : (k < cols ? 0 : 1), inRow = row === 0 ? cols : n - cols;
      const x = ((k - row * cols) - (inRow - 1) / 2) * S, y = rows === 1 ? 0 : (row ? -S / 2 : S / 2);
      b.add('steel', torus(0.225, 0.04, 8, 28), '#8f9bad', x, y, 0.06);
      const disc = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial()); disc.position.set(x, y, 0.055);
      const lens = new THREE.Mesh(lampGeo, new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.35, depthWrite: false })); lens.position.set(x, y, 0.062);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.set(x, y, 0.2); glow.scale.setScalar(0.85);
      g.add(disc, lens, glow);
      m.lamps.push({ disc, lens, glow, x, y });
    }
    g.add(b.build(mats));
    if (inf) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshBasicMaterial({ map: infTex }));
      p.position.set(0, -hh / 2 - 0.3, 0.06); g.add(p);
    }
    m.state = Array.from({ length: n }, () => ({ t: 9, on: true }));
    m.lit = n;
  }

  const lamps4 = [0, 1, 2, 3].map(() => {
    const l = new THREE.SpotLight(COOL, 1, 0, 0.98, 0.45, 0);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.025;
    l.shadow.camera.near = 3; l.shadow.camera.far = 48;
    scene.add(l, l.target); return l;
  });
  lamps4.forEach((l, i) => { l.position.set(masts[i].sx * 15.5, 11.5, masts[i].sz * 10.5); l.target.position.set(masts[i].sx * -0.5, 0, masts[i].sz * -0.3); });

  masts.forEach(m => buildHead(m, 3));

  function setCount(i, count, lit) {
    const m = masts[i];
    buildHead(m, count);
    lit = clamp(count === Infinity ? 10 : lit ?? m.n, 0, m.n);
    if (lit !== m.lit) {
      for (let k = 0; k < m.n; k++) { const on = k < lit; if (m.state[k].on !== on) m.state[k] = { t: 0, on }; }
      m.lit = lit;
    }
  }
  function settle(i) { for (const s of masts[i].state) s.t = 9; }

  const wp = new THREE.Vector3(), dir = new THREE.Vector3(), tgt = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const env = { spot: 1.3, hemi: 0.9, warm: 0, cone: 0.1, sun: 0 };

  return {
    masts, hemi, sun, spots: lamps4, scan, env, setCount, settle,
    lampWorld(i, k, out) { const m = masts[i], l = m.lamps[Math.min(k, m.lamps.length - 1)]; m.head.updateWorldMatrix(true, false); return out.set(l.x, l.y, 0.1).applyMatrix4(m.head.matrixWorld); },
    // power[i]: 0..1 Hochfahren, level[i]: Lichtstärke, glow[i]: Helligkeit der Lampen
    update(dt, time, ctl) {
      const tint = COOL.clone().lerp(WARM, env.warm);
      for (const m of masts) {
        const i = m.i, power = ctl.power[i];
        m.level = lerp(m.level, ctl.level[i], 1 - Math.exp(-dt * 6));
        let flick = 0;
        for (let k = 0; k < m.n; k++) {
          const s = m.state[k], L = m.lamps[k];
          s.t += dt;
          let v;
          if (s.on) v = s.t < 0.6 ? lerp(8, 3, s.t / 0.6) * smooth(0, 0.08, s.t) : 3;
          else if (s.t < 0.55) { v = (Math.sin(s.t * 70) + Math.sin(s.t * 113) > 0.2) ? 3.5 * (1 - s.t) : 0.05; flick = 1; if (Math.random() < dt * 30) { this.lampWorld(i, k, wp); effects.sparks.emit(wp.x, wp.y, wp.z, (Math.random() - .5) * 3, Math.random() * 2, Math.random() * 2, new THREE.Color(4, 2.4, .8), 0.5, 0.1, 0.02, 9); } }
          else v = 0;
          v *= ctl.glow[i] * (ctl.emergency ? (k < 1 ? 1 : 0.02 + power) : power);
          const c = L.disc.material.color;
          c.copy(tint).multiplyScalar(v);
          if (v < 0.3) c.setRGB(0.012 + c.r, 0.017 + c.g, 0.028 + c.b);
          L.lens.visible = v < 0.3;
          L.glow.material.color.copy(tint).multiplyScalar(Math.min(v, 6) * 0.17);
          L.glow.visible = v > 0.05;
        }
        const I = m.level * power * (flick ? 0.8 + Math.random() * 0.3 : 1);
        lamps4[i].intensity = env.spot * I + (ctl.emergency ? 0.07 : 0);
        lamps4[i].color.copy(tint);
        // Lichtkegel
        this.lampWorld(i, 0, wp); m.head.getWorldPosition(wp); wp.y -= 0.15;
        tgt.set(m.sx * 6.5, 0, m.sz * 2.6);
        dir.copy(wp).sub(tgt); const len = dir.length();
        m.cone.position.copy(wp).add(tgt).multiplyScalar(0.5); m.cone.scale.set(1, len, 1); m.cone.quaternion.setFromUnitVectors(up, dir.normalize());
        m.cone.material.uniforms.uColor.value.copy(tint);
        m.cone.material.uniforms.uI.value = env.cone * I * ctl.cone;
      }
      hemi.intensity = env.hemi;
    },
  };
}
