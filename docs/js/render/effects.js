// Granaten, Minen, Rauch, Partikel, Druckwellen, Bruchstücke, Wracks, Wetter.
import * as THREE from 'three';
import { Builder, rbox, cyl, canvas, canvasTex, glowTex, noiseField, rng, toX, toZ, PLAYER_COLORS, DANGER, BAND_COLORS, clamp, merge } from './util.js';

const PI = Math.PI;
export const SHELL_Y = 0.6;

class Points {                       // gepoolte Punktpartikel
  constructor(scene, n, additive) {
    this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 3);
    this.d = new Float32Array(n * 2);                     // Größe, Deckkraft
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.meta = new Float32Array(n * 4); // size0,size1,grav,drag
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('data', new THREE.BufferAttribute(this.d, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 900 } },
      vertexShader: `uniform float uScale; attribute vec2 data; attribute vec3 color; varying vec3 vC; varying float vA;
        void main(){ vC=color; vA=data.y; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=data.x*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,${additive ? '0.' : '0.05'},d)*vA*${additive ? '1.' : '.72'}; if(a<.01) discard; gl_FragColor=vec4(vC,a); }`,
    });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 6; scene.add(this.obj);
  }
  emit(x, y, z, vx, vy, vz, color, life, s0, s1 = s0, grav = 0, drag = 0) {
    const i = this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([color.r, color.g, color.b], i * 3);
    this.life[i] = this.max[i] = life; this.meta.set([s0, s1, grav, drag], i * 4);
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.d[i * 2 + 1] = 0; this.d[i * 2] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3, m = i * 4, drag = Math.max(0, 1 - this.meta[m + 3] * dt);
      this.v[k] *= drag; this.v[k + 1] = this.v[k + 1] * drag - this.meta[m + 2] * dt; this.v[k + 2] *= drag;
      this.p[k] += this.v[k] * dt; this.p[k + 1] = Math.max(0.02, this.p[k + 1] + this.v[k + 1] * dt); this.p[k + 2] += this.v[k + 2] * dt;
      const t = 1 - Math.max(0, this.life[i]) / this.max[i];
      this.d[i * 2] = this.meta[m] + (this.meta[m + 1] - this.meta[m]) * t;
      this.d[i * 2 + 1] = Math.min(1, (1 - t) * 1.8, t * 7 + 0.2);
    }
    const a = this.obj.geometry.attributes; a.position.needsUpdate = a.color.needsUpdate = a.data.needsUpdate = true;
  }
  clear() { this.life.fill(0); }
}

function puffTexture(seed) {
  const N = 128, c = canvas(N, N), x = c.getContext('2d'), d = x.createImageData(N, N), n = noiseField(seed);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const r = Math.hypot(i - 64, j - 64) / 64, v = n(i / 14, j / 14) * 0.6 + n(i / 6, j / 6) * 0.4, o = (j * N + i) * 4;
    d.data[o] = d.data[o + 1] = d.data[o + 2] = 200 + v * 55;
    d.data[o + 3] = clamp((1 - r) * 1.6 - (1 - v) * 0.8, 0, 1) * 255;
  }
  x.putImageData(d, 0, 0);
  return canvasTex(c);
}

export function createEffects(scene, ground) {
  const sparks = new Points(scene, 900, true), dust = new Points(scene, 1400, false);
  const col = new THREE.Color(), tint = new THREE.Color(), white = new THREE.Color('#fff'), tmp = new THREE.Object3D(), Y = new THREE.Vector3(0, 1, 0);
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- Granaten ----------
  const MAXB = 80;
  const shellGeo = merge([
    { geo: new THREE.CylinderGeometry(0.085, 0.085, 0.2, 12).rotateZ(-PI / 2), color: '#ffffff' },
    { geo: new THREE.ConeGeometry(0.085, 0.16, 12).rotateZ(-PI / 2).translate(0.18, 0, 0), color: '#ffffff' },
    { geo: new THREE.CylinderGeometry(0.098, 0.098, 0.05, 12).rotateZ(-PI / 2).translate(-0.11, 0, 0), color: '#d8a860' },
  ]);
  const shells = new THREE.InstancedMesh(shellGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), MAXB);
  shells.castShadow = true; shells.frustumCulled = false; shells.count = 0;
  const trailTex = (() => {
    const c = canvas(128, 32), x = c.getContext('2d');
    for (let i = 0; i < 128; i++) { const t = i / 127, h = 2 + t * 13; const g = x.createLinearGradient(0, 16 - h, 0, 16 + h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${t * t})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(i, 16 - h, 1, h * 2); }
    return canvasTex(c);
  })();
  const trailGeo = new THREE.PlaneGeometry(1, 0.26).rotateX(-PI / 2).translate(-0.56, 0, 0);
  const trails = new THREE.InstancedMesh(trailGeo, new THREE.MeshBasicMaterial({ map: trailTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAXB);
  trails.frustumCulled = false; trails.count = 0; trails.renderOrder = 5;
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.0, 1.0).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending }), MAXB);
  halos.frustumCulled = false; halos.count = 0;
  // dunkler Teller unter jeder Granate: hebt sie auf Sand, Schnee und Beton gleich gut ab
  const plates = new THREE.InstancedMesh(new THREE.CircleGeometry(0.24, 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#0d0b10', transparent: true, opacity: 0.62, depthWrite: false }), MAXB);
  plates.frustumCulled = false; plates.count = 0; plates.renderOrder = 3; scene.add(plates);
  for (let i = 0; i < MAXB; i++) { trails.setColorAt(i, col.set('#fff')); halos.setColorAt(i, col); shells.setColorAt(i, col); }
  scene.add(shells, trails, halos);
  const born = new Map();

  function syncShells(list, time, dt) {
    let n = 0;
    for (const b of list) {
      if (n >= MAXB) break;
      const X = toX(b.x), Z = toZ(b.y), a = Math.atan2(b.vy, b.vx), sp = Math.hypot(b.vx, b.vy);
      const foe = b.owner?.kind !== 'p';
      const age = (born.get(b.id) ?? 0) + dt; born.set(b.id, age);
      tmp.position.set(X, SHELL_Y, Z); tmp.rotation.set(time * 14, -a, 0, 'YXZ'); tmp.scale.setScalar(foe ? 1.5 : 1.15); tmp.updateMatrix(); shells.setMatrixAt(n, tmp.matrix);
      tmp.rotation.set(0, -a, 0); tmp.scale.set(Math.min(1.5, age * sp * 0.8) + 0.05, 1, 1); tmp.updateMatrix(); trails.setMatrixAt(n, tmp.matrix);
      col.set(foe ? DANGER : PLAYER_COLORS[b.owner.id] || '#fff');
      shells.setColorAt(n, tint.copy(col).lerp(white, foe ? 0 : 0.35).multiplyScalar(foe ? 1.25 : 1.2));
      trails.setColorAt(n, col.multiplyScalar(b.hot ? 2.4 : 1.6)); halos.setColorAt(n, col);
      tmp.position.set(X, 0.035, Z); tmp.scale.setScalar(foe ? 1.25 : 0.8); tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); halos.setMatrixAt(n, tmp.matrix);
      tmp.position.set(X, SHELL_Y - 0.16, Z); tmp.updateMatrix(); plates.setMatrixAt(n, tmp.matrix);
      if (b.hot && Math.random() < dt * 12) dust.emit(X - b.vx / sp * 0.35, SHELL_Y, Z - b.vy / sp * 0.35, 0, 0.15, 0, col.set('#b9bcc2'), 0.5, 0.1, 0.3, 0, 1);
      n++;
    }
    for (const m of [shells, trails, halos, plates]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (born.size > 200) born.clear();
  }

  // ---------- Minen ----------
  const mineMats = { steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75 }) };
  const mb = new Builder().add('steel', cyl(0.27, 0.31, 0.09, 24), '#9aa4b0', 0, 0.045, 0).add('steel', cyl(0.17, 0.21, 0.06, 24), '#69727e', 0, 0.115, 0);
  for (let k = 0; k < 6; k++) mb.add('steel', cyl(0.028, 0.028, 0.05, 8), '#2c313a', Math.cos(k * PI / 3) * 0.235, 0.11, Math.sin(k * PI / 3) * 0.235);
  const mineProto = mb.build(mineMats);
  const mines = new Map();
  function syncMines(list, dt) {
    for (const p of list) {
      let o = mines.get(p.id);
      if (!o) {
        const root = mineProto.clone(true);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), new THREE.MeshBasicMaterial()); lamp.position.y = 0.17; root.add(lamp);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ff3b20', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.y = 0.2; root.add(halo);
        const own = p.owner?.kind === 'p' ? PLAYER_COLORS[p.owner.id] : DANGER;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.41, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: own, transparent: true, opacity: 0.85, depthWrite: false })); ring.position.y = 0.025; root.add(ring);
        scene.add(root); o = { root, lamp, halo, ring, t: 0 }; mines.set(p.id, o);
      }
      o.seen = true; o.root.position.set(toX(p.x), 0, toZ(p.y));
      o.t += dt * (p.fuse < 2 ? 4 + (2 - p.fuse) * 4 : p.armed ? 1.4 : 0.5);
      const on = o.t % 1 < 0.45;
      o.lamp.material.color.setRGB(on ? 4 : 0.3, on ? 0.6 : 0.03, on ? 0.2 : 0.02);
      o.halo.scale.setScalar(on ? 1.1 : 0.25);
    }
    for (const [id, o] of mines) if (!o.seen) { disposeMine(o); mines.delete(id); } else o.seen = false;
  }
  const disposeMine = o => { scene.remove(o.root); o.lamp.material.dispose(); o.lamp.geometry.dispose(); o.halo.material.dispose(); o.ring.material.dispose(); o.ring.geometry.dispose(); };

  // ---------- Rauch ----------
  const puffs = [puffTexture(12), puffTexture(34)];
  const smokes = new Map();
  function syncSmokes(list, time) {
    for (const s of list) {
      let o = smokes.get(s.id);
      if (!o) {
        const g = new THREE.Group(), r = rng(s.id * 13 + 5 || 5);
        for (let i = 0; i < 26; i++) {
          const a = r() * PI * 2, d = Math.sqrt(r()) * 0.78;
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffs[i % 2], color: i % 3 ? '#8d9aab' : '#b9c2ce', transparent: true, depthWrite: false, rotation: r() * 7 }));
          sp.userData = { a, d, y: 0.25 + r() * 0.9, s: 0.55 + r() * 0.45, w: (r() - 0.5) * 0.5, rot: sp.material.rotation };
          sp.renderOrder = 7; g.add(sp);
        }
        scene.add(g); o = { g }; smokes.set(s.id, o);
      }
      o.seen = true; o.g.position.set(toX(s.x), 0, toZ(s.y));
      const life = s.life || 6, age = s.t ?? 0, fade = Math.min(1, age * 1.6, Math.max(0, life - age) * 0.8), grow = Math.min(1, 0.45 + age);
      for (const sp of o.g.children) {
        const u = sp.userData, a = u.a + time * u.w * 0.5;
        sp.position.set(Math.cos(a) * u.d * s.r * grow, u.y + Math.sin(time + u.a) * 0.08, Math.sin(a) * u.d * s.r * grow);
        sp.scale.setScalar(s.r * u.s * grow);
        sp.material.rotation = u.rot + time * u.w * 0.4; sp.material.opacity = fade * 0.5;
      }
    }
    for (const [id, o] of smokes) if (!o.seen) { disposeSmoke(o); smokes.delete(id); } else o.seen = false;
  }
  const disposeSmoke = o => { scene.remove(o.g); for (const s of o.g.children) s.material.dispose(); };

  // ---------- Druckwellen und Blitze ----------
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64).rotateX(-PI / 2);
  const rings = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; m.renderOrder = 4; scene.add(m); return { m, t: 0, d: 1, r: 1 }; });
  let ri = 0;
  function ring(X, Z, radius, dur, color, y = 0.06) { const o = rings[ri = (ri + 1) % rings.length]; o.m.position.set(X, y, Z); o.m.material.color.set(color); o.m.visible = true; o.t = 0; o.d = dur; o.r = radius; }
  const flashes = Array.from({ length: 2 }, () => { const l = new THREE.PointLight('#ffb868', 0, 11, 1.4); scene.add(l); return l; });
  let fi = 0;
  const flash = (X, Z, i, color = '#ffb868') => { const l = flashes[fi ^= 1]; l.position.set(X, 1.2, Z); l.intensity = i; l.color.set(color); };
  const fireballs = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.visible = false; s.renderOrder = 8; scene.add(s); return { s, t: 0, r: 1 }; });
  let bi = 0;
  const fireball = (X, Z, r, color) => { const o = fireballs[bi = (bi + 1) % 6]; o.s.position.set(X, 0.7, Z); o.s.material.color.set(color).multiplyScalar(2.6); o.s.visible = true; o.t = 0; o.r = r; };

  // ---------- Bruchstücke ----------
  const MAXD = 260;
  const debris = new THREE.InstancedMesh(rbox(1, 1, 1, 0.18, 1), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.3 }), MAXD);
  debris.castShadow = true; debris.receiveShadow = true; debris.frustumCulled = false; scene.add(debris);
  const D = Array.from({ length: MAXD }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(), t: 0 }));
  let di = 0, dLive = 0;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAXD; i++) { debris.setMatrixAt(i, zero); debris.setColorAt(i, col.set('#888')); }
  function chunk(X, Y0, Z, color, sx, sy, sz, speed, life = 5) {
    const i = di = (di + 1) % MAXD, d = D[i], a = Math.random() * 7;
    d.p.set(X, Y0, Z); d.v.set(Math.cos(a) * speed * rand(.3, 1), rand(2, 5.5), Math.sin(a) * speed * rand(.3, 1));
    d.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); d.s.set(sx, sy, sz); d.t = life; dLive = 6;
    debris.setColorAt(i, col.set(color)); debris.instanceColor.needsUpdate = true;
  }
  function shatter(X, Z, color, big) {
    const n = big ? 34 : 5;
    for (let i = 0; i < n; i++) chunk(X + rand(-.2, .2), 0.45, Z + rand(-.2, .2), i % 3 === 0 ? color : i % 3 === 1 ? '#2b3038' : '#4a525e', rand(.1, .3) * (big ? 1.8 : 1), rand(.06, .14), rand(.1, .24) * (big ? 1.6 : 1), big ? 4 : 1.5);
    chunk(X, 0.3, Z, '#15171b', 0.5, 0.12, 0.16, 2, 1.5);          // Kettenstück
  }

  // ---------- Wracks: Wanne brennt, Turm fliegt ----------
  const charred = new THREE.MeshStandardMaterial({ color: '#14110f', roughness: 0.75, metalness: 0.3 });
  const wrecks = [];
  function wreck(vehicle) {
    if (wrecks.length >= 8) removeWreck(wrecks.shift());
    const root = vehicle.root.clone(true), drop = [];
    root.visible = true;
    root.traverse(o => {
      if (o.name === 'fx' || o.isSprite || o.material?.transparent || o.material?.blending === THREE.AdditiveBlending) drop.push(o);
      else if (o.isMesh) o.material = charred;
    });
    for (const o of drop) o.removeFromParent();
    scene.add(root);
    const t = root.getObjectByName('turret') || root.getObjectByName('spinner');
    const w = { root, t: 0, turret: t, v: new THREE.Vector3(rand(-1.6, 1.6), rand(4.5, 6), rand(-1.6, 1.6)), spin: new THREE.Vector3(rand(-6, 6), rand(-5, 5), rand(-6, 6)), x: root.position.x, z: root.position.z, big: vehicle.type === 'koloss' };
    if (t) scene.attach(t);
    wrecks.push(w);
  }
  function removeWreck(w) { scene.remove(w.root); if (w.turret) scene.remove(w.turret); }
  function updateWrecks(dt) {
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const w = wrecks[i]; w.t += dt;
      if (w.turret) {
        if (w.turret.position.y > -0.3 || w.v.y > 0) {
          w.v.y -= 12 * dt; w.turret.position.addScaledVector(w.v, dt);
          w.turret.rotation.x += w.spin.x * dt; w.turret.rotation.y += w.spin.y * dt; w.turret.rotation.z += w.spin.z * dt;
          if (w.turret.position.y < -0.25 && w.v.y < 0) { w.turret.position.y = -0.28; w.v.set(0, 0, 0); w.spin.set(0, 0, 0); w.turret.rotation.x = 0.5; w.turret.rotation.z = 0.25; }
        }
      }
      if (w.t < (w.big ? 4 : 1.2) && Math.random() < dt * (w.big ? 60 : 20)) {
        const s = w.big ? 1.1 : 0.3;
        sparks.emit(w.x + rand(-s, s), 0.35, w.z + rand(-s, s), rand(-.15, .15), rand(.7, 1.6), rand(-.15, .15), col.setRGB(3.2, rand(.8, 1.7), .2), rand(.25, .55), w.big ? 0.8 : 0.42, 0.06);
        if (Math.random() < 0.25) dust.emit(w.x + rand(-s, s), 0.7, w.z + rand(-s, s), rand(-.2, .3), rand(.8, 1.4), rand(-.2, .2), col.set('#24211f'), rand(.6, 1), 0.3, w.big ? 1.8 : 0.8, 0, .3);
      }
      const stay = w.big ? 4 : 1.4;       // danach versinkt das Wrack, übrig bleibt nur der Brandfleck
      if (w.t > stay) { w.root.position.y -= dt * 1.1; if (w.turret) w.turret.position.y -= dt * 1.1; }
      if (w.t > stay + 1) { removeWreck(w); wrecks.splice(i, 1); }
    }
  }

  // ---------- Wetter ----------
  const RN = 1600, rp = new Float32Array(RN * 6), re = new Float32Array(RN * 2), rr = rng(6);
  for (let i = 0; i < RN; i++) { const x = rr() * 46 - 23, y = rr() * 12, z = rr() * 30 - 15; rp.set([x, y, z, x, y, z], i * 6); re[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('end', new THREE.BufferAttribute(re, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
    vertexShader: `uniform float uTime; attribute float end; varying float vA;
      void main(){ vec3 p=position; p.y=mod(p.y-uTime*13.,12.); p.x+=p.y*.14; p+=vec3(.08,.55,0.)*end; vA=(1.-end)*.5+.03; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(.6,.75,1.,vA*.2); }`,
  }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  // Schnee, Glutfunken: schwebende Punkte
  const FN = 900, fp = new Float32Array(FN * 3);
  for (let i = 0; i < FN; i++) fp.set([rr() * 46 - 23, rr() * 10, rr() * 30 - 15], i * 3);
  const flakeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 900 }, uDir: { value: -0.8 }, uColor: { value: new THREE.Color() }, uSize: { value: 0.1 } },
    vertexShader: `uniform float uTime,uScale,uDir,uSize;
      void main(){ vec3 p=position; float k=fract(sin(p.x*12.3+p.z*4.1)*999.);
        p.y=mod(p.y+uTime*uDir*(.6+k*.8),10.); p.x+=sin(uTime*(.6+k)+k*30.)*.6; p.z+=cos(uTime*.5+k*20.)*.4;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=uSize*(.5+k)*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.2,d)*.85; if(a<.02) discard; gl_FragColor=vec4(uColor,a); }`,
  });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const flakes = new THREE.Points(fg, flakeMat); flakes.frustumCulled = false; flakes.visible = false; scene.add(flakes);
  function setWeather(act) {
    rain.visible = act === 1;
    flakes.visible = act === 2 || act === 3;
    const U = flakeMat.uniforms;
    if (act === 2) { U.uColor.value.set('#ffffff'); U.uSize.value = 0.11; U.uDir.value = -0.9; flakeMat.blending = THREE.NormalBlending; flakes.geometry.setDrawRange(0, 320); }
    if (act === 3) { U.uColor.value.setRGB(3, 0.9, 0.15); U.uSize.value = 0.07; U.uDir.value = 0.7; flakeMat.blending = THREE.AdditiveBlending; flakes.geometry.setDrawRange(0, 90); }
  }
  const dustCloud = (x, z) => dust.emit(x + rand(-.4, .4), 0.35, z + rand(-.6, .6), rand(-.8, -.1), rand(.3, .9), rand(-.2, .2), col.set('#c9985f'), rand(1.6, 3), 0.8, rand(2.2, 3.6), 0, .4);

  // ---------- Ereignisse ----------
  const chalk = () => col.set('#eef1e8');
  function muzzle(X, Z, a) {
    const cx = Math.cos(a), cz = Math.sin(a), x = X + cx * 0.72, z = Z + cz * 0.72;
    for (let i = 0; i < 4; i++) { const s = rand(.5, 2.6), da = a + rand(-.45, .45); dust.emit(x, SHELL_Y, z, Math.cos(da) * s, rand(0, .5), Math.sin(da) * s, chalk(), rand(.18, .35), 0.1, 0.28, 0, 4); }
    for (let i = 0; i < 5; i++) sparks.emit(x, SHELL_Y, z, cx * rand(1, 4) + rand(-1, 1), rand(-.3, .8), cz * rand(1, 4) + rand(-1, 1), col.setRGB(3, 1.8, .6), rand(.08, .18), 0.16, 0.02);
    fireball(x, z, 0.45, '#ffcf8a');
  }
  function spark(X, Z, n, color, speed = 4) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 7, s = rand(1, speed); sparks.emit(X, SHELL_Y, Z, Math.cos(a) * s, rand(.5, 3), Math.sin(a) * s, col.set(color).multiplyScalar(3), rand(.15, .45), 0.11, 0.02, 9, 1); }
  }
  function puff(X, Z, n, color, size = 0.5, speed = 2) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 7, s = rand(.2, speed); dust.emit(X, rand(.1, .5), Z, Math.cos(a) * s, rand(.2, 1.1), Math.sin(a) * s, col.set(color), rand(.3, .7), size * .35, size * rand(.8, 1.3), 0, 2.5); }
  }
  function explode(X, Z, r) {
    fireball(X, Z, r * 1.6, '#ffa040'); flash(X, Z, 40);
    ring(X, Z, r, 0.45, '#ffffff', 0.12); ring(X, Z, r * 0.75, 0.6, '#ffc080', 0.3);
    for (let i = 0; i < 34; i++) { const a = Math.random() * 7, s = rand(1, r * 3.6); dust.emit(X, rand(.1, .6), Z, Math.cos(a) * s, rand(0, 2), Math.sin(a) * s, chalk(), rand(.35, .8), 0.3, rand(.6, 1), 0.4, 3.4); }
    for (let i = 0; i < 8; i++) dust.emit(X + rand(-.5, .5), rand(.2, .8), Z + rand(-.5, .5), rand(-.4, .4), rand(.6, 1.6), rand(-.4, .4), col.set('#3c404a'), rand(.5, 1), 0.4, 1, 0, 1);
    spark(X, Z, 46, '#ffb040', 8);
    for (let i = 0; i < 12; i++) chunk(X + rand(-.6, .6), 0.1, Z + rand(-.6, .6), i % 4 ? '#8a6a48' : '#4a3a2c', rand(.08, .2), 0.04, rand(.08, .18), 3.5, 1.4);
    ground.scorch(X, Z, r * 0.8);
  }

  function update(dt, time) {
    sparks.update(dt); dust.update(dt); updateWrecks(dt); flakeMat.uniforms.uTime.value = time;
    for (const o of rings) if (o.m.visible) { o.t += dt; const k = o.t / o.d; if (k >= 1) { o.m.visible = false; continue; } const s = o.r * (0.15 + 0.85 * (1 - (1 - k) * (1 - k))); o.m.scale.set(s, 1, s); o.m.material.opacity = (1 - k) * 0.85; }
    for (const o of fireballs) if (o.s.visible) { o.t += dt; const k = o.t / (o.r > 1 ? 0.4 : 0.1); if (k >= 1) { o.s.visible = false; continue; } o.s.scale.setScalar(o.r * (0.6 + k)); o.s.material.opacity = 1 - k; }
    for (const l of flashes) l.intensity *= Math.exp(-dt * 9);
    if (dLive > 0) {
      dLive -= dt;
      for (let i = 0; i < MAXD; i++) {
        const d = D[i]; if (d.t <= 0) continue;
        d.t -= dt;
        d.v.y -= 14 * dt; d.p.addScaledVector(d.v, dt);
        const floor = d.s.y / 2 + 0.01;
        if (d.p.y < floor) { d.p.y = floor; d.v.y = -d.v.y * 0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.55); if (Math.abs(d.v.y) < 0.6) { d.v.y = 0; d.r.x = 0; d.r.z = 0; d.w.set(0, 0, 0); } }
        d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
        tmp.position.copy(d.p); tmp.rotation.copy(d.r); tmp.scale.copy(d.s).multiplyScalar(Math.max(0, Math.min(1, d.t))); tmp.updateMatrix();
        debris.setMatrixAt(i, tmp.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
    if (rain.visible) {
      rain.material.uniforms.uTime.value = time;
      if (Math.random() < 0.5) dust.emit(rand(-13, 13), 0.04, rand(-7.5, 7.5), 0, 0.5, 0, col.set('#a9c4dd'), 0.22, 0.06, 0.16, 3);
    }
  }

  function clear() {
    sparks.clear(); dust.clear(); born.clear();
    for (const o of mines.values()) disposeMine(o); mines.clear();
    for (const w of wrecks) removeWreck(w); wrecks.length = 0;
    for (const o of smokes.values()) disposeSmoke(o); smokes.clear();
    for (const d of D) d.t = 0; for (let i = 0; i < MAXD; i++) debris.setMatrixAt(i, zero); debris.instanceMatrix.needsUpdate = true;
    for (const o of rings) o.m.visible = false; shells.count = trails.count = halos.count = plates.count = 0;
  }

  return {
    setWeather, wreck, dustCloud, syncShells, syncMines, syncSmokes, muzzle, spark, puff, explode, ring, flash, fireball, shatter, chunk, update, clear, sparks, dust,
    setScale(s) { sparks.mat.uniforms.uScale.value = dust.mat.uniforms.uScale.value = flakeMat.uniforms.uScale.value = s; },
  };
}
