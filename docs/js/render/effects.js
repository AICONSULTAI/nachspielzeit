// Geschosse, Minen, Rauch und Explosionen, Splitter, X-Marken und die Ziellinie.
import * as THREE from 'three';
import { toX, toZ, PLAYER_COLORS, part, merge, rbox, canvas, canvasTex, blobTexture } from './util.js';

const PI = Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
const C = h => new THREE.Color(h);

// Ein Zug für alle Teilchen: vormultipliziertes Alpha, Leuchten (alpha 0) und Rauch gemischt
function createParticles(scene, max) {
  const base = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const attr = n => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
  const aPos = attr(3), aCol = attr(3), aDat = attr(4);
  g.setAttribute('iPos', aPos); g.setAttribute('iCol', aCol); g.setAttribute('iDat', aDat);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec3 iPos, iCol; attribute vec4 iDat; varying vec2 vUv; varying vec3 vC; varying vec4 vD;
      void main(){ vUv=uv*2.-1.; vC=iCol; vD=iDat; vec4 mv=viewMatrix*vec4(iPos,1.); float c=cos(iDat.w), s=sin(iDat.w);
        mv.xy+=mat2(c,s,-s,c)*position.xy*iDat.x; mv.z+=min(iDat.x*.35,.7); gl_Position=projectionMatrix*mv; }`,
    // Art 0: Rauchwölkchen, 1: Feuerball, 2: Lichtschein
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying vec4 vD;
      void main(){
        float an=atan(vUv.y,vUv.x), d=length(vUv);
        vec3 c=vC; float a, cover=1.;
        if(vD.z<1.5){
          float wob=vD.z<.5 ? 1. : .45;
          d*=1.+wob*(.09*sin(an*5.+vD.w*7.)+.06*sin(an*9.-vD.w*3.));
          a=smoothstep(1., vD.z<.5 ? .35 : .5, d)*vD.y;
          float lit=clamp(dot(vUv,vec2(-.5,.7))*.5+.5,0.,1.);
          if(vD.z<.5) c*=.86+.22*lit; else c=mix(c, vec3(1.,.84,.34), smoothstep(.95,.0,d)*.8);
        } else { a=pow(max(0.,1.-d),2.)*vD.y; cover=0.; }
        if(a<.004) discard;
        gl_FragColor=linearToOutputTexel(vec4(c,1.));
        gl_FragColor=vec4(gl_FragColor.rgb*a, a*cover);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 8; scene.add(mesh);
  const list = [];
  return {
    // o: {x,y,z,vx,vy,vz,color,life,s0,s1,type,alpha,drag,rise,delay}
    emit(o) {
      if (list.length >= max) list.shift();
      list.push({ vx: 0, vy: 0, vz: 0, s1: o.s0, type: 0, alpha: 1, drag: 0, rise: 0, delay: 0, age: 0, rot: rand(0, 6.28), ...o });
    },
    update(dt) {
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.age += dt;
        if (p.age >= p.life) { list.splice(i--, 1); continue; }
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.rise * dt;
        p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
        const t = p.age / p.life, grow = 1 - (1 - t) ** 3;
        aPos.setXYZ(n, p.x, p.y, p.z); aCol.setXYZ(n, p.color.r, p.color.g, p.color.b);
        aDat.setXYZW(n, p.s0 + (p.s1 - p.s0) * grow, p.alpha * Math.min(1, (1 - t) * (p.type === 1 ? 2.2 : 1.6)), p.type, p.rot);
        n++;
      }
      g.instanceCount = n;
      for (const a of [aPos, aCol, aDat]) a.needsUpdate = true;
    },
    clear() { list.length = 0; g.instanceCount = 0; },
  };
}

export function createEffects(scene) {
  const fx = createParticles(scene, 900);
  const tmp = new THREE.Object3D(), col = new THREE.Color();
  const inst = (geo, mat, max, order = 0) => {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.count = 0; m.frustumCulled = false; m.renderOrder = order; m.setColorAt(0, col.set('#fff')); scene.add(m); return m;
  };
  const done = m => { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; };
  const put = (m, x, y, z, ry = 0, s = 1, color, sy = s, sz = s) => {
    const i = m.count++;
    tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.scale.set(s, sy, sz); tmp.updateMatrix();
    m.setMatrixAt(i, tmp.matrix); if (color) m.setColorAt(i, col.set(color));
  };

  const ash = C('#8d827a'), smokeC = C('#b3a89c'), pale = C('#fffdf6'), white = C('#ffffff');
  const orange = C('#ff7a14'), yellow = C('#ffc52a'), red = C('#e8430f'), amber = C('#ffa01c'), cork = C('#caa170');

  // ---------- Geschosse ----------
  const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.06 });
  const cyl = (a, b, h, s = 14) => new THREE.CylinderGeometry(a, b, h, s).rotateZ(-PI / 2);
  const dome = (r, sx) => new THREE.SphereGeometry(r, 14, 8, 0, PI * 2, 0, PI / 2).rotateZ(-PI / 2).scale(sx, 1, 1);
  const shellGeo = merge([part(cyl(0.11, 0.11, 0.17), '#f7f4ea', 0.01), part(dome(0.11, 1.25), '#f7f4ea', 0.095), part(cyl(0.118, 0.118, 0.07), '#6f6b68', -0.11)]);
  const fin = new THREE.BoxGeometry(0.13, 0.018, 0.27);
  const rocketGeo = merge([part(cyl(0.075, 0.075, 0.3), '#f4f1e8'), part(dome(0.075, 2), '#e0481f', 0.15), part(cyl(0.085, 0.085, 0.05), '#e0481f', 0.05),
    part(fin, '#55504c', -0.13), part(fin, '#55504c', -0.13, 0, 0, PI / 2), part(cyl(0.055, 0.065, 0.06), '#3c3835', -0.18)]);
  const shells = inst(shellGeo, vmat, 64), rockets = inst(rocketGeo, vmat, 40);
  shells.castShadow = rockets.castShadow = true;
  // Geschosse bleiben auch hinter hohen Klötzen sichtbar
  const ghostMat = new THREE.MeshBasicMaterial({ color: '#fffaf0', opacity: 0.6, depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const ghosts = [shells, rockets].map(m => {
    const g = new THREE.InstancedMesh(m.geometry, ghostMat, m.instanceMatrix.count);
    g.instanceMatrix = m.instanceMatrix; g.count = 0; g.frustumCulled = false; g.renderOrder = 1; scene.add(g);
    return [g, m];
  });
  const blob = blobTexture();
  const shade = inst(new THREE.PlaneGeometry(0.42, 0.42).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#3a2008', alphaMap: blob, transparent: true, opacity: 0.55, depthWrite: false }), 80, 3);
  const trailOf = new Map();                       // id -> letzter Rauchpunkt
  const SHELL_Y = 0.54;

  function syncShells(list, dt, loaded = []) {
    shells.count = rockets.count = shade.count = 0;
    const seen = new Set();
    for (const b of list) {
      const X = toX(b.x), Z = toZ(b.y), a = Math.atan2(b.vy, b.vx), sp = Math.hypot(b.vx, b.vy) || 1, dx = b.vx / sp, dz = b.vy / sp;
      const m = b.rocket ? rockets : shells;
      if (m.count >= m.instanceMatrix.count || shade.count >= 80) continue;
      seen.add(b.id);
      put(m, X, SHELL_Y, Z, -a, 1.35);
      put(shade, X + 0.1, 0.012, Z + 0.12, 0, b.rocket ? 1.15 : 1);
      let t = trailOf.get(b.id);
      if (!t) trailOf.set(b.id, t = { x: X, z: Z });
      const step = b.rocket ? 0.13 : 0.22, dist = Math.hypot(X - t.x, Z - t.z);
      if (dist > 2) { t.x = X; t.z = Z; }
      else if (dist >= step) {
        for (let k = 1; k * step <= dist; k++) {
          const px = t.x + (X - t.x) * k * step / dist - dx * 0.22, pz = t.z + (Z - t.z) * k * step / dist - dz * 0.22;
          fx.emit({ x: px, y: SHELL_Y, z: pz, color: pale, life: b.rocket ? 0.6 : 0.4, s0: b.rocket ? 0.2 : 0.13, s1: b.rocket ? 0.46 : 0.26, alpha: b.rocket ? 0.9 : 0.65, rise: 0.1 });
          if (b.rocket) fx.emit({ x: px, y: SHELL_Y - 0.04, z: pz, color: smokeC, life: 0.75, s0: 0.1, s1: 0.4, alpha: 0.4, delay: 0.07 });
        }
        t.x = X; t.z = Z;
      }
      if (b.rocket) {                                // Flamme am Heck, jedes Bild neu
        const f = rand(0.85, 1.15);
        fx.emit({ x: X - dx * 0.34, y: SHELL_Y, z: Z - dz * 0.34, color: orange, life: Math.max(0.02, dt * 1.5), s0: 0.42 * f, type: 1 });
        fx.emit({ x: X - dx * 0.29, y: SHELL_Y, z: Z - dz * 0.29, color: yellow, life: Math.max(0.02, dt * 1.5), s0: 0.27 * f, type: 1 });
        fx.emit({ x: X - dx * 0.34, y: SHELL_Y, z: Z - dz * 0.34, color: orange, life: Math.max(0.02, dt * 1.5), s0: 1.3 * f, type: 2, alpha: 0.7 });
      }
    }
    // geladene Rakete schaut vorn aus dem Rohr
    for (const p of loaded) if (p?.alive && p.rounds > 0) put(rockets, toX(p.x) + Math.cos(p.aim) * 0.86, SHELL_Y, toZ(p.y) + Math.sin(p.aim) * 0.86, -p.aim, 1.35);
    for (const id of trailOf.keys()) if (!seen.has(id)) trailOf.delete(id);
    done(shells); done(rockets); done(shade);
    for (const [g, m] of ghosts) g.count = m.count;
  }

  // ---------- Minen ----------
  const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 24);
  const mineRim = merge([part(lathe([[0, 0], [0.40, 0], [0.40, 0.07], [0.35, 0.12], [0.285, 0.12], [0.27, 0.07]]), '#3d3022')]);
  const mineCap = lathe([[0.28, 0.06], [0.27, 0.15], [0.22, 0.19], [0.13, 0.205], [0.1, 0.195], [0.08, 0.235], [0, 0.245]]);
  const rims = inst(mineRim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 24);
  const caps = inst(mineCap, new THREE.MeshStandardMaterial({ roughness: 0.35 }), 24);
  rims.castShadow = caps.castShadow = true; rims.receiveShadow = caps.receiveShadow = true;
  const glows = new Map();                        // id -> Blinkphase

  function syncMines(list, dt) {
    rims.count = caps.count = 0;
    const seen = new Set();
    for (const m of list) {
      if (caps.count >= 24) break;
      seen.add(m.id);
      let color = '#f2c318', s = 1;
      if (m.fuse < 3) {
        const phase = (glows.get(m.id) ?? 0) + dt * (2.2 + (3 - Math.max(0, m.fuse)) * 2.6);
        glows.set(m.id, phase);
        if (phase % 1 < 0.5) {
          color = '#ff2a12'; s = 1.07;
          fx.emit({ x: toX(m.x), y: 0.2, z: toZ(m.y), color: red, life: Math.max(0.02, dt * 1.2), s0: 1.15, type: 2, alpha: 0.75 });
        }
      }
      put(rims, toX(m.x), 0, toZ(m.y), 0, s); put(caps, toX(m.x), 0, toZ(m.y), 0, s, color);
    }
    for (const id of glows.keys()) if (!seen.has(id)) glows.delete(id);
    done(rims); done(caps);
  }

  // ---------- Raketenkiste ----------
  const BOX_COLORS = { rakete: '#e0381f', prall: '#2f9a3a' };
  const boxes = {};
  for (const [kind, color] of Object.entries(BOX_COLORS)) {
    const crate = new THREE.Mesh(merge([part(rbox(0.86, 0.4, 0.86, 0.07), color, 0, 0.2), part(rbox(0.9, 0.13, 0.9, 0.05), '#fffaf0', 0, 0.2), part(rbox(0.66, 0.06, 0.66, 0.03, 1), '#4a3826', 0, 0.39)]), vmat);
    const model = new THREE.Mesh(merge([part(cyl(0.075, 0.075, 0.3), '#fffaf0'), part(dome(0.075, 2), color, 0.15), part(cyl(0.085, 0.085, 0.05), color, 0.05),
      part(fin, color, -0.13), part(fin, color, -0.13, 0, 0, PI / 2), part(cyl(0.055, 0.065, 0.06), '#3c3835', -0.18)]), vmat);
    model.scale.setScalar(2.3); model.rotation.z = 0.42; model.position.y = 0.72;
    crate.castShadow = model.castShadow = crate.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 40).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, depthWrite: false }));
    ring.position.y = 0.02;
    const root = new THREE.Group();
    root.add(crate, model, ring); root.visible = false; scene.add(root);
    boxes[kind] = { root, crate, model, ring };
  }
  let still = false;                               // weniger Bewegung gewünscht
  let landed = 0;                                  // Nummer der Kiste, die schon aufgesetzt hat
  function syncBox(box) {
    for (const [kind, o] of Object.entries(boxes)) {
      o.root.visible = box?.kind === kind;
      if (!o.root.visible) continue;
      const X = toX(box.x), Z = toZ(box.y), fall = Math.max(0, 1 - box.age / 0.4), t = box.age;
      o.root.position.set(X, 0, Z);
      o.crate.position.y = fall ** 2 * 5; o.model.position.y = 0.72 + fall ** 2 * 5 + Math.sin(t * 3) * 0.04;
      o.model.rotation.y = still ? 0.6 : 0.6 + t * 1.1;
      const beat = still ? 0.3 : (t * 0.8) % 1;
      o.ring.scale.setScalar(1 + beat * 0.45); o.ring.material.opacity = fall ? 0 : (1 - beat) * 0.9;
      if (!fall && landed !== box.id) { landed = box.id; if (t < 1) dust(X, Z); }
    }
  }
  const dust = (x, z) => { for (let i = 0; i < 10; i++) { const a = i * 0.63; fx.emit({ x, y: 0.12, z, vx: Math.cos(a) * 2.2, vz: Math.sin(a) * 2.2, drag: 4, color: i % 2 ? smokeC : pale, life: rand(0.35, 0.6), s0: 0.2, s1: 0.5, alpha: 0.8, rise: 0.3 }); } };

  // ---------- Splitter ----------
  const chips = inst(rbox(1, 0.6, 0.75, 0.12, 1), new THREE.MeshStandardMaterial({ roughness: 0.75 }), 220);
  chips.castShadow = true;
  const debris = [];
  function scatter(x, z, color, n, { speed = 3, up = 4, size = 0.14, y = 0.45, spread = 0.3 } = {}) {
    for (let i = 0; i < n; i++) {
      if (debris.length >= 220) debris.shift();
      const a = rand(0, 6.28), v = rand(0.3, 1) * speed;
      debris.push({ x: x + rand(-spread, spread), y: y + rand(-0.2, 0.3), z: z + rand(-spread, spread), vx: Math.cos(a) * v, vy: rand(0.4, 1) * up, vz: Math.sin(a) * v,
        rx: rand(0, 6), ry: rand(0, 6), wx: rand(-12, 12), wy: rand(-12, 12), s: size * rand(0.5, 1.4), color: C(color).multiplyScalar(rand(0.82, 1.15)), age: 0, life: rand(1.1, 1.8) });
    }
  }
  function updateDebris(dt) {
    chips.count = 0;
    for (let i = 0; i < debris.length; i++) {
      const p = debris[i];
      p.age += dt;
      if (p.age > p.life) { debris.splice(i--, 1); continue; }
      p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt;
      const floor = p.s * 0.3;
      if (p.y < floor) { p.y = floor; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; p.wx *= 0.4; p.wy *= 0.4; if (p.vy < 0.6) { p.vy = 0; p.wx = p.wy = 0; p.rx = 0; } }
      tmp.position.set(p.x, p.y, p.z); tmp.rotation.set(p.rx, p.ry, 0);
      tmp.scale.setScalar(p.s * Math.min(1, (p.life - p.age) * 3)); tmp.updateMatrix();
      chips.setMatrixAt(chips.count, tmp.matrix); chips.setColorAt(chips.count++, p.color);
    }
    done(chips);
  }

  // ---------- Druckring und Brandfleck ----------
  const waveGeo = new THREE.RingGeometry(0.86, 1, 56).rotateX(-PI / 2);
  const waves = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    m.visible = false; m.renderOrder = 4; scene.add(m); waves.push({ m, t: 1, life: 1, r: 1 });
  }
  let wi = 0;
  function wave(x, z, r, color, life) {
    const w = waves[wi = (wi + 1) % waves.length];
    w.t = 0; w.life = life; w.r = r; w.m.position.set(x, 0.03, z); w.m.material.color.set(color); w.m.visible = true;
  }
  // Rußfleck: ausgefranst, mit Spritzern, keine runde Scheibe
  const soot = (() => {
    const c = canvas(128, 128), x = c.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.28, d = Math.random() ** 1.3 * 56, rr = 2 + Math.random() * (d < 30 ? 16 : 4);
      const g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rr);
      g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    }
    return canvasTex(c, { srgb: false });
  })();
  const scorch = inst(new THREE.PlaneGeometry(1.2, 1.2).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#2c1a0c', alphaMap: soot, transparent: true, opacity: 0.42, depthWrite: false }), 60, 1);
  let si = 0;
  function burn(x, z, s) {
    const i = si++ % 60;
    tmp.position.set(x, 0.006 + i * 1e-5, z); tmp.rotation.set(0, rand(0, 6), 0); tmp.scale.set(s, 1, s); tmp.updateMatrix();
    scorch.setMatrixAt(i, tmp.matrix); scorch.count = Math.min(60, si); scorch.instanceMatrix.needsUpdate = true;
  }

  // ---------- Explosionen ----------
  // r = Wirkradius in Kacheln: Feuer und Ring füllen ihn genau aus
  function explode(x, z, r = 1) {
    const k = Math.max(0.8, r);
    fx.emit({ x, y: 0.6, z, color: white, life: 0.16, s0: k * 1.2, s1: k * 2.1, type: 1 });
    fx.emit({ x, y: 0.6, z, color: yellow, life: 0.3, s0: k * 2.2, s1: k * 3.4, type: 2, alpha: 0.9 });
    const n = Math.round(9 + k * 7);
    for (let i = 0; i < n; i++) {
      const a = i * 2.399, d = Math.sqrt((i + 0.5) / n) * k * 0.66;
      fx.emit({ x: x + Math.cos(a) * d * 0.5, y: rand(0.3, 0.8), z: z + Math.sin(a) * d * 0.5, vx: Math.cos(a) * d * 3.2, vz: Math.sin(a) * d * 3.2, drag: 6,
        color: [orange, yellow, amber, yellow][i % 4], life: rand(0.32, 0.52), s0: 0.3, s1: rand(0.55, 0.85) * Math.min(1.7, k), type: 1, delay: rand(0, 0.06), rise: 0.6 });
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + 1, d = Math.sqrt((i + 0.5) / n) * k * 0.7;
      fx.emit({ x: x + Math.cos(a) * d, y: rand(0.3, 0.7), z: z + Math.sin(a) * d, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, drag: 2,
        color: i % 3 ? smokeC : ash, life: rand(0.55, 0.95), s0: 0.35, s1: rand(0.7, 1.1) * Math.min(1.6, k), alpha: 0.75, rise: 0.9, delay: rand(0.12, 0.26) });
    }
    wave(x, z, r, '#fff6dc', 0.45);
    for (let i = 0; i < 10; i++) { const a = rand(0, 6.28), v = rand(4, 8); fx.emit({ x, y: 0.5, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rand(1, 4), rise: -12, drag: 2, color: yellow, life: rand(0.2, 0.42), s0: 0.16, s1: 0.04, type: 1 }); }
    burn(x, z, k * 1.05);
  }

  // ---------- X-Marken ----------
  const bars = (w, l, y) => merge([part(rbox(l, 0.03, w, 0.012, 1), '#ffffff', 0, y, 0, 0, PI / 4, 0), part(rbox(l, 0.03, w, 0.012, 1), '#ffffff', 0, y + 0.002, 0, 0, -PI / 4, 0)]);
  const flatMat = () => new THREE.MeshBasicMaterial({ toneMapped: false });
  const marks = inst(bars(0.17, 0.92, 0.024), flatMat(), 80, 2), edges = inst(bars(0.29, 1.04, 0.008), flatMat(), 80, 2);
  function mark(x, z, color, player) {
    if (marks.count >= 80) return;
    put(edges, x, 0, z, 0, 1, player ? '#fffaf0' : color === '#f3f1ea' ? '#6d5a48' : color === '#8a5a34' ? '#f4e2bc' : '#4a2c14');
    put(marks, x, 0, z, 0, 1, color);
    done(marks); done(edges);
  }

  // ---------- Ziellinie ----------
  const disc = r => new THREE.CircleGeometry(r, 16).rotateX(-PI / 2);
  const over = o => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthTest: false, depthWrite: false, ...o });
  const dots = inst(disc(0.085), over(), 200, 7), dotsEdge = inst(disc(0.125), over({ opacity: 0.8 }), 200, 6);
  const cross = grow => merge([0, 1, 2, 3].map(i => part(new THREE.PlaneGeometry(0.34 + grow * 2, 0.11 + grow * 2).rotateX(-PI / 2).translate(0.34, 0, 0), '#ffffff', 0, 0, 0, 0, i * PI / 2, 0)));
  const flat = geo => { geo.deleteAttribute('color'); return geo; };
  const aimC = inst(flat(cross(0)), over(), 4, 7), aimE = inst(flat(cross(0.04)), over({ opacity: 0.85 }), 4, 6);
  let march = 0;
  // list: [{seat, x, z, tx, tz}] in Weltkoordinaten
  function syncAim(list, dt) {
    march = (march + dt * 0.9) % 0.42;
    dots.count = dotsEdge.count = aimC.count = aimE.count = 0;
    for (const a of list) {
      const color = PLAYER_COLORS[a.seat], k = a.strong ? 1.5 : 1, edge = a.seat === 3 || a.seat === 2 ? '#3a2a1c' : '#fffaf0';
      const dx = a.tx - a.x, dz = a.tz - a.z, len = Math.hypot(dx, dz);
      if (len > 0.9) for (let d = 0.95 + march; d < len - 0.55 && dots.count < 200; d += 0.42) {
        const X = a.x + dx / len * d, Z = a.z + dz / len * d;
        put(dots, X, 0.05, Z, 0, k, color); put(dotsEdge, X, 0.045, Z, 0, k, edge);
      }
      put(aimC, a.tx, 0.06, a.tz, 0, k, color); put(aimE, a.tx, 0.055, a.tz, 0, k, edge);
    }
    for (const m of [dots, dotsEdge, aimC, aimE]) done(m);
  }

  return {
    syncShells, syncMines, syncBox, syncAim, explode, mark,
    setStill(v) { still = v; },
    update(dt) {
      for (const w of waves) {
        if (!w.m.visible) continue;
        w.t += dt / w.life;
        if (w.t >= 1) { w.m.visible = false; continue; }
        const s = w.r * (1 - (1 - w.t) ** 3);
        w.m.scale.set(s, 1, s); w.m.material.opacity = (1 - w.t) * 0.95;
      }
      updateDebris(dt);
      fx.update(dt);
    },
    muzzle(x, z, a) {
      const dx = Math.cos(a), dz = Math.sin(a), y = 0.54;
      fx.emit({ x, y, z, color: yellow, life: 0.09, s0: 0.55, s1: 0.75, type: 1 });
      fx.emit({ x, y, z, color: orange, life: 0.14, s0: 1.4, type: 2, alpha: 0.7 });
      for (let i = 0; i < 6; i++) fx.emit({ x, y, z, vx: dx * rand(0.5, 3) + rand(-0.6, 0.6), vz: dz * rand(0.5, 3) + rand(-0.6, 0.6), drag: 4, color: i % 2 ? smokeC : pale, life: rand(0.35, 0.7), s0: 0.18, s1: rand(0.35, 0.55), alpha: 0.75, rise: 0.8 });
    },
    bounce(x, z) {
      fx.emit({ x, y: 0.54, z, color: yellow, life: 0.12, s0: 0.45, s1: 0.65, type: 1 });
      for (let i = 0; i < 7; i++) { const a = rand(0, 6.28), v = rand(2, 4.5); fx.emit({ x, y: 0.54, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, drag: 6, color: i % 2 ? yellow : orange, life: rand(0.14, 0.28), s0: 0.14, s1: 0.04, type: 1 }); }
      fx.emit({ x, y: 0.54, z, color: pale, life: 0.35, s0: 0.2, s1: 0.55, alpha: 0.7, delay: 0.04 });
    },
    pop(x, z) {
      fx.emit({ x, y: 0.55, z, color: white, life: 0.12, s0: 0.5, s1: 0.9, type: 1 });
      for (let i = 0; i < 8; i++) { const a = i * 0.8; fx.emit({ x, y: 0.55, z, vx: Math.cos(a) * 2, vz: Math.sin(a) * 2, drag: 5, color: i % 2 ? smokeC : yellow, life: rand(0.25, 0.5), s0: 0.2, s1: 0.45, alpha: 0.8, type: i % 2 ? 0 : 1 }); }
    },
    puff(x, z, n = 6, size = 0.45) {
      for (let i = 0; i < n; i++) { const a = rand(0, 6.28); fx.emit({ x, y: rand(0.15, 0.5), z, vx: Math.cos(a) * 1.4, vz: Math.sin(a) * 1.4, drag: 3.5, color: i % 2 ? smokeC : pale, life: rand(0.35, 0.7), s0: size * 0.4, s1: size, alpha: 0.8, rise: 0.5 }); }
    },
    corkBreak(x, z) {
      scatter(x, z, '#e3bb83', 16, { size: 0.2, speed: 2.8, up: 4.5 });
      scatter(x, z, '#a8733e', 10, { size: 0.11, speed: 3.6, up: 5 });
      for (let i = 0; i < 7; i++) fx.emit({ x: x + rand(-0.4, 0.4), y: rand(0.2, 0.8), z: z + rand(-0.4, 0.4), color: cork, life: rand(0.45, 0.8), s0: 0.4, s1: rand(0.8, 1.2), alpha: 0.65, rise: 0.5 });
    },
    destroy(x, z, color) {
      explode(x, z, 1.15);
      scatter(x, z, color, 14, { size: 0.19, speed: 3.6, up: 5.5 });
      scatter(x, z, '#514a47', 8, { size: 0.12, speed: 4, up: 4 });
    },
    cheer(x, z, color) { wave(x, z, 1.6, color, 0.8); },
    take(x, z, kind) { wave(x, z, 1.3, BOX_COLORS[kind], 0.5); scatter(x, z, '#fffaf0', 6, { size: 0.12, speed: 2.4, up: 4 }); scatter(x, z, BOX_COLORS[kind], 6, { size: 0.12, speed: 2.4, up: 4 }); },
    dispose() { blob.dispose(); soot.dispose(); },
    clear(keepMarks) {
      fx.clear(); debris.length = 0; chips.count = 0; trailOf.clear(); glows.clear();
      for (const w of waves) w.m.visible = false;
      si = 0; scorch.count = 0; syncBox(null);
      if (!keepMarks) { marks.count = 0; edges.count = 0; }
      for (const [g] of ghosts) g.count = 0;
      for (const m of [shells, rockets, shade, rims, caps, dots, dotsEdge, aimC, aimE]) m.count = 0;
    },
  };
}
