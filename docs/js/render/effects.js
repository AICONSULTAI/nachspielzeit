// Granaten, Minen, Rauch, Wölkchen, Druckwellen, Konfetti, Abschüsse, Wetter.
import * as THREE from 'three';
import { Builder, rbox, cyl, torus, canvas, canvasTex, glowTex, rng, toX, toZ, PLAYER_COLORS, DANGER } from './util.js';

const PI = Math.PI;
export const SHELL_Y = 0.6;

class Points {                       // gepoolte Punktpartikel
  // shape: 'ball' (runde Wölkchen), 'soft' (zarter Staub), 'glow' (additive Funken), 'star4', 'star5'
  constructor(scene, n, shape, order = 6) {
    this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 3);
    this.d = new Float32Array(n * 2);                     // Größe, Deckkraft
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.meta = new Float32Array(n * 4); // size0,size1,grav,drag
    this.pop = shape !== 'glow';
    this.gain = shape === 'ball' ? 1.3 : shape === 'soft' ? 1.5 : 1;                 // Wölkchen bleiben auch auf Schnee hell
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('data', new THREE.BufferAttribute(this.d, 2).setUsage(THREE.DynamicDrawUsage));
    const frag = {
      // Kugel: klarer Rand, oben hell, unten leicht schattiert
      ball: `vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float a=smoothstep(1.,.84,d)*vA;
        vec3 c=vC*(1.-smoothstep(-.1,.45,q.y+q.x*.3)*vec3(.13,.16,.09)); c+=smoothstep(.3,.1,length(q-vec2(-.14,-.17)))*.12;`,
      // Staub: helle, halb durchsichtige Creme mit weichem Rand, nie grau
      soft: `float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.45,d)*vA*.68; vec3 c=vC;`,
      glow: `float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.1,d)*vA; vec3 c=vC;`,
      star4: `vec2 q=abs(gl_PointCoord-.5)*2.; float d=pow(sqrt(q.x)+sqrt(q.y),2.); float a=smoothstep(1.02,.9,d)*vA;
        vec3 c=mix(vC,vC*vec3(.9,.5,.2),smoothstep(.55,.75,d));`,
      star5: `vec2 q=(gl_PointCoord-.5)*2.; float an=atan(q.x,-q.y); float k=abs(fract(an/1.2566371+.5)-.5)*2.;
        float d=length(q)/mix(1.,.5,k); float a=smoothstep(1.,.9,d)*vA; vec3 c=mix(vC,vec3(.85,.42,.01),smoothstep(.66,.76,d));`,
    }[shape];
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: shape === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 900 } },
      vertexShader: `uniform float uScale; attribute vec2 data; attribute vec3 color; varying vec3 vC; varying float vA;
        void main(){ vC=color; vA=data.y; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=data.x*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ ${frag} if(a<.01) discard; gl_FragColor=vec4(c,a); }`,
    });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = order; scene.add(this.obj);
  }
  emit(x, y, z, vx, vy, vz, color, life, s0, s1 = s0, grav = 0, drag = 0) {
    const i = this.i = (this.i + 1) % this.n;
    const g = this.gain;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([color.r * g, color.g * g, color.b * g], i * 3);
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
      const grow = this.pop ? 1 - (1 - Math.min(1, t * 2.5)) ** 2 : t;          // schnell aufgehen
      const shrink = this.pop && t > 0.55 ? 1 - ((t - 0.55) / 0.45) ** 2 * 0.85 : 1;   // dann zusammenschnurren
      this.d[i * 2] = (this.meta[m] + (this.meta[m + 1] - this.meta[m]) * grow) * shrink;
      this.d[i * 2 + 1] = Math.min(1, (1 - t) * (this.pop ? 4 : 1.8), t * 12 + 0.4);
    }
    const a = this.obj.geometry.attributes; a.position.needsUpdate = a.color.needsUpdate = a.data.needsUpdate = true;
  }
  clear() { this.life.fill(0); }
}

// runde, weich schattierte Wolkenkugel
function ballTexture() {
  const c = canvas(128, 128), x = c.getContext('2d');
  const g = x.createRadialGradient(50, 44, 6, 64, 64, 64);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f1eefb'); g.addColorStop(1, '#c4bee0');
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
  return canvasTex(c);
}

export function createEffects(scene, ground) {
  const sparks = new Points(scene, 300, 'glow'), dust = new Points(scene, 700, 'ball');
  const mist = new Points(scene, 300, 'soft'), star4 = new Points(scene, 60, 'star4', 8), star5 = new Points(scene, 80, 'star5', 9);
  const pools = [sparks, dust, mist, star4, star5];
  const col = new THREE.Color(), tint = new THREE.Color(), tmp = new THREE.Object3D();
  const cream = new THREE.Color('#fff3d6'), sunny = new THREE.Color('#ffd23f'), starYellow = new THREE.Color('#ffdc2a');
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- Granaten ----------
  const MAXB = 80;
  const capsuleX = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 14).rotateZ(-PI / 2);
  const shells = new THREE.InstancedMesh(capsuleX(0.1, 0.14), new THREE.MeshBasicMaterial(), MAXB);
  const tips = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 14, 10).translate(0.1, 0, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffaf0').multiplyScalar(1.3) }), MAXB);
  // Umriss in Tinte: Rückseiten einer etwas größeren Kapsel
  const outlines = new THREE.InstancedMesh(capsuleX(0.135, 0.14), new THREE.MeshBasicMaterial({ color: '#2b2a55', side: THREE.BackSide }), MAXB);
  const trailTex = (() => {
    const c = canvas(128, 32), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.8)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 16); x.lineTo(114, 3); x.arc(114, 16, 13, -PI / 2, PI / 2); x.closePath(); x.fill();
    return canvasTex(c);
  })();
  const trailGeo = new THREE.PlaneGeometry(1, 0.2).rotateX(-PI / 2).translate(-0.56, 0, 0);
  const trails = new THREE.InstancedMesh(trailGeo, new THREE.MeshBasicMaterial({ map: trailTex, transparent: true, depthWrite: false }), MAXB);
  trails.renderOrder = 5;
  // dunkler Teller unter jeder Granate: hebt sie auf Sand, Schnee und Beton gleich gut ab
  const plates = new THREE.InstancedMesh(new THREE.CircleGeometry(0.23, 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#2b2a55', transparent: true, opacity: 0.55, depthWrite: false }), MAXB);
  plates.renderOrder = 3;
  for (let i = 0; i < MAXB; i++) { trails.setColorAt(i, col.set('#fff')); shells.setColorAt(i, col); }
  const shellMeshes = [shells, tips, outlines, trails, plates];
  for (const m of shellMeshes) { m.frustumCulled = false; m.count = 0; }
  scene.add(plates, outlines, shells, tips, trails);
  const born = new Map();

  function syncShells(list, time, dt) {
    let n = 0, nt = 0;
    for (const b of list) {
      if (n >= MAXB) break;
      const X = toX(b.x), Z = toZ(b.y), a = Math.atan2(b.vy, b.vx), sp = Math.hypot(b.vx, b.vy) || 1;
      const foe = b.owner?.kind !== 'p';
      const age = (born.get(b.id) ?? 0) + dt; born.set(b.id, age);
      const size = (foe ? 1.5 : 1.32) * (1 + Math.max(0, 0.12 - age) * 3);      // kurzer Plopp beim Abschuss
      tmp.position.set(X, SHELL_Y, Z); tmp.rotation.set(0, -a, 0); tmp.scale.setScalar(size); tmp.updateMatrix();
      shells.setMatrixAt(n, tmp.matrix); outlines.setMatrixAt(n, tmp.matrix);
      if (!foe) tips.setMatrixAt(nt++, tmp.matrix);
      tmp.scale.set(Math.min(0.85, age * sp * 0.6) + 0.05, 1, size); tmp.updateMatrix(); trails.setMatrixAt(n, tmp.matrix);
      col.set(foe ? DANGER : PLAYER_COLORS[b.owner.id] || '#fff');
      shells.setColorAt(n, tint.copy(col).multiplyScalar(foe ? 1.3 : 1.15));
      trails.setColorAt(n, col.multiplyScalar(b.hot ? 1.6 : 1.1));
      tmp.position.set(X, SHELL_Y - 0.18, Z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(foe ? 1.3 : 1); tmp.updateMatrix(); plates.setMatrixAt(n, tmp.matrix);
      if (b.hot && Math.random() < dt * 8) mist.emit(X - b.vx / sp * 0.35, SHELL_Y, Z - b.vy / sp * 0.35, 0, 0.15, 0, cream, 0.3, 0.06, 0.2, 0, 1);
      n++;
    }
    for (const m of shellMeshes) { m.count = m === tips ? nt : n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (born.size > 200) born.clear();
  }

  // ---------- Minen: runde Scheibe mit Blinklämpchen ----------
  const mineMats = { toy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.1, emissive: '#15172c' }) };
  const hemi = new THREE.SphereGeometry(1, 28, 10, 0, PI * 2, 0, PI / 2);
  const mb = new Builder()
    .add('toy', cyl(0.3, 0.3, 0.06, 28), '#4a4f7c', 0, 0.03, 0)
    .add('toy', torus(0.285, 0.035, 8, 32), '#fffaf0', 0, 0.065, 0, PI / 2, 0, 0)
    .add('toy', hemi, '#8d97c8', 0, 0.06, 0, 0, 0, 0, 0.25, 0.13, 0.25)
    .add('toy', cyl(0.09, 0.11, 0.05, 20), '#fffaf0', 0, 0.19, 0);
  const mineProto = mb.build(mineMats);
  const mines = new Map();
  function syncMines(list, dt) {
    for (const p of list) {
      let o = mines.get(p.id);
      if (!o) {
        const root = mineProto.clone(true);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), new THREE.MeshBasicMaterial()); lamp.position.y = 0.24; root.add(lamp);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ff3b20', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.y = 0.26; root.add(halo);
        const own = p.owner?.kind === 'p' ? PLAYER_COLORS[p.owner.id] : DANGER;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: own, transparent: true, opacity: 0.85, depthWrite: false })); ring.position.y = 0.025; ring.renderOrder = 2; root.add(ring);
        scene.add(root); o = { root, lamp, halo, ring, t: 0 }; mines.set(p.id, o);
      }
      o.seen = true; o.root.position.set(toX(p.x), 0, toZ(p.y));
      o.t += dt * (p.fuse < 2 ? 4 + (2 - p.fuse) * 4 : p.armed ? 1.4 : 0.5);
      const on = o.t % 1 < 0.45;
      if (p.armed || p.fuse < 2) o.lamp.material.color.setRGB(on ? 4 : 0.5, on ? 0.35 : 0.03, on ? 0.15 : 0.02);
      else o.lamp.material.color.setRGB(on ? 1.4 : 0.6, on ? 1.3 : 0.55, on ? 0.9 : 0.4);
      o.halo.scale.setScalar(on && (p.armed || p.fuse < 2) ? 0.9 : 0.01);
      o.root.scale.setScalar(p.fuse < 2 ? 1 + (on ? 0.14 : 0) : 1);
    }
    for (const [id, o] of mines) if (!o.seen) { disposeMine(o); mines.delete(id); } else o.seen = false;
  }
  const disposeMine = o => { scene.remove(o.root); o.lamp.material.dispose(); o.lamp.geometry.dispose(); o.halo.material.dispose(); o.ring.material.dispose(); o.ring.geometry.dispose(); };

  // ---------- Rauch: runde helle Fliederwolke ----------
  const ballTex = ballTexture();
  const smokes = new Map();
  function syncSmokes(list, time) {
    for (const s of list) {
      let o = smokes.get(s.id);
      if (!o) {
        const g = new THREE.Group(), r = rng(s.id * 13 + 5 || 5), N = 17;
        for (let i = 0; i < N; i++) {
          const a = i * 2.4 + r() * 0.5, d = i ? Math.sqrt(i / N) * 0.74 : 0;
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ballTex, color: ['#e2ddf5', '#cfc8ea', '#efecfb'][i % 3], transparent: true, depthWrite: false }));
          sp.userData = { a, d, y: 0.45 + (1 - d) * 0.55 + r() * 0.2, s: i ? 0.66 + r() * 0.3 : 1.3, w: 0.1 + r() * 0.1 };
          sp.renderOrder = 7; g.add(sp);
        }
        scene.add(g); o = { g }; smokes.set(s.id, o);
      }
      o.seen = true; o.g.position.set(toX(s.x), 0, toZ(s.y));
      const life = s.life || 6, age = s.t ?? 0, fade = Math.min(1, age * 3, Math.max(0, life - age) * 0.8), grow = Math.min(1, 0.45 + age * 1.4);
      for (const sp of o.g.children) {
        const u = sp.userData, a = u.a + time * u.w, breathe = 1 + Math.sin(time * 2 + u.a * 3) * 0.06;
        sp.position.set(Math.cos(a) * u.d * s.r * grow, u.y + Math.sin(time + u.a) * 0.07, Math.sin(a) * u.d * s.r * grow);
        sp.scale.setScalar(s.r * u.s * grow * breathe * (0.6 + 0.4 * fade));
        sp.material.opacity = fade * 0.97;
      }
    }
    for (const [id, o] of smokes) if (!o.seen) { disposeSmoke(o); smokes.delete(id); } else o.seen = false;
  }
  const disposeSmoke = o => { scene.remove(o.g); for (const s of o.g.children) s.material.dispose(); };

  // ---------- Druckwellen, Glanz und Blitze ----------
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64).rotateX(-PI / 2);
  const rings = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); m.visible = false; m.renderOrder = 4; scene.add(m); return { m, t: 0, d: 1, r: 1 }; });
  let ri = 0;
  function ring(X, Z, radius, dur, color, y = 0.06) { const o = rings[ri = (ri + 1) % rings.length]; o.m.position.set(X, y, Z); o.m.material.color.set(color); o.m.visible = true; o.m.scale.setScalar(0.01); o.t = 0; o.d = dur; o.r = radius; }
  const flashes = Array.from({ length: 2 }, () => { const l = new THREE.PointLight('#ffd9a0', 0, 11, 1.4); scene.add(l); return l; });
  let fi = 0;
  const flash = (X, Z, i, color = '#ffd9a0') => { const l = flashes[fi ^= 1]; l.position.set(X, 1.2, Z); l.intensity = i * 0.35; l.color.set(color); };
  const fireballs = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.visible = false; s.renderOrder = 5; scene.add(s); return { s, t: 0, r: 1 }; });
  let bi = 0;
  // nur ein kurzer warmer Schein, die Form machen die Wolken
  const fireball = (X, Z, r, color) => { const o = fireballs[bi = (bi + 1) % 6]; o.s.position.set(X, 0.7, Z); o.s.material.color.set(color).multiplyScalar(1.2); o.s.visible = true; o.s.scale.setScalar(0.01); o.t = 0; o.r = Math.min(r, 3); };

  // ---------- Konfetti und Klötzchen ----------
  const MAXD = 140;
  const debris = new THREE.InstancedMesh(rbox(1, 1, 1, 0.3, 1), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, emissive: '#1c1a22' }), MAXD);
  debris.frustumCulled = false; scene.add(debris);
  const D = Array.from({ length: MAXD }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(), t: 0, g: 14, drag: 0 }));
  let di = 0, dLive = 0, chunkN = 0;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAXD; i++) { debris.setMatrixAt(i, zero); debris.setColorAt(i, col.set('#888')); }
  function piece(X, Y0, Z, color, sx, sy, sz, vx, vy, vz, life, g, drag) {
    const i = di = (di + 1) % MAXD, d = D[i];
    d.p.set(X, Y0, Z); d.v.set(vx, vy, vz); d.g = g; d.drag = drag;
    d.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); d.w.set(rand(-11, 11), rand(-11, 11), rand(-11, 11)); d.s.set(sx, sy, sz); d.t = life; dLive = 4;
    debris.setColorAt(i, col.set(color)); debris.instanceColor.needsUpdate = true;
  }
  // Kistenreste: nur jedes zweite Stück, klein und kurz
  function chunk(X, Y0, Z, color, sx, sy, sz, speed, life = 1) {
    if (chunkN++ % 2) return;
    const a = Math.random() * 7, s = speed * rand(.3, 1);
    piece(X, Y0, Z, color, sx, sy, sz, Math.cos(a) * s, rand(2, 4.5), Math.sin(a) * s, Math.min(life, 0.9), 14, 0.5);
  }

  // ---------- Puff, Sternchen, Konfetti ----------
  function cloud(X, Y, Z, s, life) {
    dust.emit(X, Y + 0.15 * s, Z, 0, 0.5, 0, cream, life, 0.4 * s, 1.35 * s, 0, 2);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * PI * 2 + rand(-.2, .2), v = rand(1.5, 2.1) * s;
      dust.emit(X + Math.cos(a) * 0.2 * s, Y + rand(-.05, .2) * s, Z + Math.sin(a) * 0.2 * s, Math.cos(a) * v, rand(.2, .7), Math.sin(a) * v, cream, life * rand(.8, 1), 0.3 * s, rand(.7, .95) * s, 0, 3.5);
    }
  }
  function confetti(X, Y, Z, color, n, s, life) {
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2 + rand(-.3, .3), v = rand(2, 3.6) * s;
      piece(X, Y, Z, i % 4 === 3 ? '#fffaf0' : color, 0.2 * s, 0.035 * s, 0.13 * s, Math.cos(a) * v, rand(3, 5) * s, Math.sin(a) * v, life * rand(.8, 1), 9 * s, 1.6);
    }
  }
  function starburst(X, Y, Z, n, s, life) {
    for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2 + 0.6, v = 3 * s;
      star5.emit(X, Y, Z, Math.cos(a) * v, rand(2.4, 3.2) * s, Math.sin(a) * v, starYellow, life, 0.2 * s, 0.55 * s, 5 * s, 1.8);
    }
  }
  function pop(X, Y, Z, color, big) {
    const s = big ? 2.4 : 1, life = big ? 1.1 : 0.55;
    cloud(X, Y, Z, s, life);
    confetti(X, Y + 0.2, Z, color, big ? 14 : 8, big ? 1.5 : 1, big ? 1.2 : 0.6);
    starburst(X, Y + 0.3, Z, big ? 6 : 4, big ? 1.6 : 1, big ? 1.1 : 0.58);
    ring(X, Z, big ? 3.4 : 1.1, big ? 0.5 : 0.3, '#fffaf0');
  }

  // ---------- Abschuss: stauchen, hochhüpfen, einmal drehen, Puff ----------
  const flatTread = new THREE.MeshStandardMaterial({ color: '#43456b', roughness: 0.7 });
  const wrecks = [];
  let lastWreck = null;
  function wreck(vehicle) {
    if (wrecks.length >= 8) removeWreck(wrecks.shift());
    const src = vehicle.root, root = src.clone(true), drop = [], own = new Map();
    root.visible = true;
    root.traverse(o => {
      if (o.name === 'fx' || o.isSprite || o.material?.blending === THREE.AdditiveBlending) drop.push(o);
      else if (o.isMesh && !o.material.userData.shared) {          // eigene Kopie, das Original darf verschwinden
        if (!own.has(o.material)) own.set(o.material, o.material.map && !o.material.transparent ? flatTread : o.material.clone());
        o.material = own.get(o.material);
      }
    });
    for (const o of drop) o.removeFromParent();
    scene.add(root);
    const big = vehicle.type === 'koloss';
    lastWreck = { root, t: 0, own, big, base: src.scale.x, x: root.position.x, z: root.position.z, color: vehicle.color || '#fffaf0', popped: 0 };
    wrecks.push(lastWreck);
  }
  function removeWreck(w) { scene.remove(w.root); for (const m of w.own.values()) if (m !== flatTread) m.dispose(); }
  function updateWrecks(dt) {
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const w = wrecks[i]; w.t += dt;
      const squash = w.big ? 0.7 : 0.13, end = w.big ? 1.7 : 0.46;
      let sx = 1, sy = 1, y = 0, spin = 0;
      if (w.t < squash) {
        const k = Math.sin(Math.min(1, w.t / squash) * PI / 2);
        sx = 1 + 0.3 * k; sy = 1 - 0.45 * k;
        if (w.big) { sx += Math.sin(w.t * 34) * 0.05; sy += Math.sin(w.t * 27) * 0.06; }
      } else {
        const k = Math.min(1, (w.t - squash) / (end - squash)), up = 1 - (1 - k) * (1 - k);
        y = up * (w.big ? 2.4 : 1.3); spin = k * PI * 2;
        sy = 1 + 0.25 * (1 - k); sx = 1 - 0.12 * (1 - k);
        if (k > 0.7) { const g = (k - 0.7) / 0.3; sx += g * 0.18; sy += g * 0.18; }
      }
      w.root.position.y = y; w.root.rotation.y = spin; w.root.scale.set(w.base * sx, w.base * sy, w.base * sx);
      if (w.big && w.popped < 3 && w.t > 0.25 + w.popped * 0.42) {          // Vorpuffs rundherum
        const a = w.popped++ * 2.3 + 0.5;
        pop(w.x + Math.cos(a) * 1.1, 0.8 + y, w.z + Math.sin(a) * 0.9, w.color, false);
      }
      if (w.t >= end) { pop(w.x, y + 0.4, w.z, w.color, w.big); removeWreck(w); wrecks.splice(i, 1); }
    }
  }
  function shatter(X, Z, color, big) {
    const w = lastWreck;
    if (w && w.t === 0 && Math.hypot(w.x - X, w.z - Z) < 0.01) { w.color = color; w.big = w.big || big; }
    else pop(X, 0.5, Z, color, big);
    lastWreck = null;
  }

  // ---------- Wetter: Schnee und warme Glühpünktchen ----------
  const rr = rng(6);
  const FN = 200, fp = new Float32Array(FN * 3);
  for (let i = 0; i < FN; i++) fp.set([rr() * 46 - 23, rr() * 10, rr() * 30 - 15], i * 3);
  const flakeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 900 }, uDir: { value: -0.5 }, uColor: { value: new THREE.Color() }, uSize: { value: 0.1 } },
    vertexShader: `uniform float uTime,uScale,uDir,uSize;
      void main(){ vec3 p=position; float k=fract(sin(p.x*12.3+p.z*4.1)*999.);
        p.y=mod(p.y+uTime*uDir*(.6+k*.8),10.); p.x+=sin(uTime*(.4+k*.5)+k*30.)*.6; p.z+=cos(uTime*.35+k*20.)*.4;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=uSize*(.6+k*.8)*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.35,d)*.85; if(a<.02) discard; gl_FragColor=vec4(uColor,a); }`,
  });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const flakes = new THREE.Points(fg, flakeMat); flakes.frustumCulled = false; flakes.visible = false; scene.add(flakes);
  function setWeather(act) {
    flakes.visible = act === 2 || act === 3;
    const U = flakeMat.uniforms;
    if (act === 2) { U.uColor.value.set('#ffffff'); U.uSize.value = 0.17; U.uDir.value = -0.45; flakeMat.blending = THREE.NormalBlending; flakes.geometry.setDrawRange(0, FN); }
    if (act === 3) { U.uColor.value.setRGB(2.4, 1.1, 0.25); U.uSize.value = 0.09; U.uDir.value = 0.45; flakeMat.blending = THREE.AdditiveBlending; flakes.geometry.setDrawRange(0, 50); }
  }
  const dustCloud = (x, z) => { if (Math.random() < 0.6) mist.emit(x + rand(-.4, .4), 0.3, z + rand(-.5, .5), rand(-.7, -.1), rand(.3, .7), rand(-.2, .2), cream, rand(.7, 1.1), 0.25, rand(.6, .9), 0, .8); };

  // ---------- Ereignisse ----------
  function muzzle(X, Z, a) {
    const cx = Math.cos(a), cz = Math.sin(a), x = X + cx * 0.72, z = Z + cz * 0.72;
    ring(x, z, 0.42, 0.18, '#fffaf0', SHELL_Y);
    for (let i = 0; i < 3; i++) { const s = rand(1.2, 2.2), da = a + (i - 1) * 0.7; mist.emit(x, SHELL_Y, z, Math.cos(da) * s, rand(.1, .4), Math.sin(da) * s, cream, rand(.2, .28), 0.14, 0.34, 0, 5); }
  }
  // Aufprall: kleiner Vierzack-Stern und ein paar Funken
  function spark(X, Z, n, color, speed = 4) {
    star4.emit(X, SHELL_Y + 0.05, Z, 0, 0, 0, tint.set(color).lerp(cream, 0.4), 0.26, 0.2, Math.min(1.2, 0.55 + n * 0.012));
    for (let i = 0, m = Math.min(12, Math.ceil(n * 0.2)); i < m; i++) { const a = Math.random() * 7, s = rand(1.5, speed); sparks.emit(X, SHELL_Y, Z, Math.cos(a) * s, rand(.5, 2.5), Math.sin(a) * s, col.set(color).multiplyScalar(2), rand(.15, .35), 0.15, 0.03, 8, 1.5); }
  }
  // Staubwölkchen: immer fast Creme, die Ausgangsfarbe tönt nur leicht. Beim Fahren (n = 1) nur jedes dritte
  let trickle = 0;
  function puff(X, Z, n, color, size = 0.5, speed = 2) {
    if (n === 1 && trickle++ % 3) return;
    tint.set(color).lerp(cream, 0.85);
    for (let i = 0, m = Math.min(12, Math.ceil(n * 0.5)); i < m; i++) { const a = Math.random() * 7, s = rand(.2, speed); mist.emit(X, rand(.1, .5), Z, Math.cos(a) * s, rand(.2, .9), Math.sin(a) * s, tint, rand(.3, .55), size * .35, size * rand(.7, 1), 0, 3); }
  }
  function explode(X, Z, r) {
    fireball(X, Z, r * 1.2, '#ffa040'); flash(X, Z, 40);
    ring(X, Z, r, 0.7, '#ffa51f', 0.14);                   // zeigt den echten Radius
    dust.emit(X, 0.6, Z, 0, 0.5, 0, sunny, 0.55, 0.5, r * 0.9, 0, 2);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * PI * 2 + rand(-.2, .2), d = r * (i % 2 ? 0.58 : 0.3), s = d * 2.2;
      dust.emit(X + Math.cos(a) * d * 0.35, rand(.25, .7), Z + Math.sin(a) * d * 0.35, Math.cos(a) * s, rand(.2, 1), Math.sin(a) * s, i % 3 ? cream : sunny, rand(.45, .75), 0.3, r * rand(.36, .52), 0, 3.2);
    }
    starburst(X, 0.7, Z, 4, 1, 0.5);
    ground.scorch(X, Z, r * 0.8);
  }

  function update(dt, time) {
    updateWrecks(dt);
    for (const p of pools) p.update(dt);
    flakeMat.uniforms.uTime.value = time;
    for (const o of rings) if (o.m.visible) { o.t += dt; const k = o.t / o.d; if (k >= 1) { o.m.visible = false; continue; } const s = o.r * (0.2 + 0.8 * (1 - (1 - Math.min(1, k * 1.8)) ** 2)); o.m.scale.set(s, 1, s); o.m.material.opacity = Math.min(0.95, (1 - k) * 2.2); }
    for (const o of fireballs) if (o.s.visible) { o.t += dt; const k = o.t / 0.22; if (k >= 1) { o.s.visible = false; continue; } o.s.scale.setScalar(o.r * (0.6 + k)); o.s.material.opacity = (1 - k) * 0.55; }
    for (const l of flashes) l.intensity *= Math.exp(-dt * 9);
    if (dLive > 0) {
      dLive -= dt;
      for (let i = 0; i < MAXD; i++) {
        const d = D[i]; if (d.t <= 0) continue;
        d.t -= dt;
        d.v.y -= d.g * dt; d.v.multiplyScalar(Math.max(0, 1 - d.drag * dt)); d.p.addScaledVector(d.v, dt);
        const floor = d.s.y / 2 + 0.01;
        if (d.p.y < floor) { d.p.y = floor; d.v.set(d.v.x * 0.5, 0, d.v.z * 0.5); d.r.x = d.r.z = 0; d.w.set(0, 0, 0); }
        d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
        tmp.position.copy(d.p); tmp.rotation.copy(d.r); tmp.scale.copy(d.s).multiplyScalar(Math.max(0, Math.min(1, d.t * 5))); tmp.updateMatrix();
        debris.setMatrixAt(i, tmp.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
  }

  function clear() {
    for (const p of pools) p.clear(); born.clear();
    for (const o of mines.values()) disposeMine(o); mines.clear();
    for (const w of wrecks) removeWreck(w); wrecks.length = 0; lastWreck = null;
    for (const o of smokes.values()) disposeSmoke(o); smokes.clear();
    for (const d of D) d.t = 0; for (let i = 0; i < MAXD; i++) debris.setMatrixAt(i, zero); debris.instanceMatrix.needsUpdate = true;
    for (const o of rings) o.m.visible = false; for (const m of shellMeshes) m.count = 0;
    for (const o of fireballs) o.s.visible = false; for (const l of flashes) l.intensity = 0;
  }

  return {
    setWeather, wreck, dustCloud, syncShells, syncMines, syncSmokes, muzzle, spark, puff, explode, ring, flash, fireball, shatter, chunk, update, clear, sparks, dust,
    setScale(s) { for (const p of pools) p.mat.uniforms.uScale.value = s; flakeMat.uniforms.uScale.value = s; },
  };
}
