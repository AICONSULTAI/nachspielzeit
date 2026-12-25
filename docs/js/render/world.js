// Alles außerhalb der Arena (je Schauplatz), Himmel, Feindkolonne im Vorspann und die Depots.
import * as THREE from 'three';
import { Builder, rbox, cyl, torus, rng, glowTex, canvas, canvasTex, disposeTree, CORNERS, DEPOT_Z, PLAYER_COLORS, bayX, depotZ, merge, matrix } from './util.js';
import { ball, ballLow, lavaTexture } from './tiles.js';

const PI = Math.PI;

export function createWorld(scene, ground, kit) {
  const shared = m => (m.userData.shared = true, m);
  const std = o => shared(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const M = {
    stone: std({ roughness: 0.75 }), paint: std({ roughness: 0.5 }), metal: std({ roughness: 0.4, metalness: 0.3 }),
    leaf: std({ roughness: 0.7 }), snow: std({ roughness: 0.75, emissive: '#7fa9e0', emissiveIntensity: 0.16 }),
    glow: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.25, 0.7) })),
    ember: shared(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.75, 0.2) })),
  };
  M.far = std({ roughness: 0.75 });                          // Kulisse in der Ferne: wirft keinen Schatten
  M.glow.userData.noShadow = M.ember.userData.noShadow = M.far.userData.noShadow = true;

  // ---------- Himmel ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uStars: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uTop,uHor,uSunCol,uSun; uniform float uStars; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ vec3 d=normalize(vD); vec3 c=mix(uHor,uTop,pow(clamp(d.y,0.,1.),.5));
        vec3 q=floor(d*260.); c+=vec3(step(.9975,h(q))*uStars*smoothstep(.05,.3,d.y)*(.3+.7*h(q+1.)));
        float s=max(0.,dot(d,normalize(uSun))); c+=uSunCol*(pow(s,900.)*3.+pow(s,12.)*.35);
        gl_FragColor=vec4(c,1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // ---------- Bausteine: wenige, große, runde Formen ----------
  const blob = (b, key, col, x, y, z, sx, sy = sx, sz = sx, ry = 0) => b.add(key, ball, col, x, y, z, 0, ry, 0, sx, sy, sz);
  const cone = (r, h) => cyl(r * 0.16, r, h, 18);
  function palm(b, r, x, z, s) {
    const dir = r() * 7, lean = 0.5 + r() * 0.5;
    let px = x, pz = z, y = 0;
    for (let i = 0; i < 6; i++) {
      const t = i / 6; b.add('stone', cyl(0.2 * s, 0.25 * s, 0.56 * s, 12), i % 2 ? '#e0a062' : '#c98848', px, y + 0.24 * s, pz);
      y += 0.46 * s; px += Math.cos(dir) * lean * t * 0.36 * s; pz += Math.sin(dir) * lean * t * 0.36 * s;
    }
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * PI * 2 + 0.3, col = k % 2 ? '#3fbf5a' : '#58d06a';
      blob(b, 'leaf', col, px + Math.cos(a) * 0.62 * s, y + 0.14 * s, pz + Math.sin(a) * 0.62 * s, 1.25 * s, 0.2 * s, 0.56 * s, -a);
      blob(b, 'leaf', col, px + Math.cos(a) * 1.22 * s, y - 0.12 * s, pz + Math.sin(a) * 1.22 * s, 0.72 * s, 0.18 * s, 0.42 * s, -a);
    }
    for (let k = 0; k < 3; k++) blob(b, 'paint', '#a8642c', px + Math.cos(k * 2.1) * 0.24 * s, y - 0.08 * s, pz + Math.sin(k * 2.1) * 0.24 * s, 0.32 * s);
  }
  function tree(b, r, x, z, s) {                             // Kugelbaum
    b.add('stone', cyl(0.16 * s, 0.22 * s, 0.9 * s, 12), '#c07f45', x, 0.45 * s, z);
    blob(b, 'leaf', '#4cc45c', x, 1.35 * s, z, 1.6 * s); blob(b, 'leaf', '#63d470', x - 0.3 * s, 1.75 * s, z + 0.15 * s, 1.0 * s); blob(b, 'leaf', '#40b552', x + 0.45 * s, 1.15 * s, z + 0.3 * s, 0.95 * s);
  }
  function pine(b, r, x, z, s) {
    b.add('stone', cyl(0.16 * s, 0.2 * s, 0.5 * s, 10), '#a96f42', x, 0.25 * s, z);
    for (let k = 0; k < 3; k++) {
      const R = (0.98 - k * 0.24) * s, y = (0.85 + k * 0.62) * s;
      b.add('leaf', cone(+R.toFixed(2), +(0.95 * s).toFixed(2)), k % 2 ? '#2fa982' : '#279a78', x, y, z);
    }
    blob(b, 'snow', '#ffffff', x, 2.62 * s, z, 0.52 * s, 0.42 * s, 0.52 * s);
  }
  function farPine(b, x, z, s) {
    for (let k = 0; k < 3; k++) b.add('far', cyl(0.16, 0.98 - k * 0.24, 0.95, 9), k % 2 ? '#2fa982' : '#279a78', x, (0.85 + k * 0.62) * s, z, 0, 0, 0, s);
    b.add('far', ballLow, '#ffffff', x, 2.62 * s, z, 0, 0, 0, 0.52 * s);
  }
  function snowman(b, x, z, s, scarf) {
    blob(b, 'snow', '#ffffff', x, 0.42 * s, z, 1.05 * s); blob(b, 'snow', '#ffffff', x, 1.1 * s, z, 0.76 * s); blob(b, 'snow', '#ffffff', x, 1.6 * s, z, 0.56 * s);
    b.add('paint', torus(0.26, 0.07, 8, 18), scarf, x, 1.36 * s, z, PI / 2, 0, 0, s);
    for (const k of [-1, 1]) blob(b, 'paint', '#2b2a55', x + k * 0.1 * s, 1.68 * s, z + 0.25 * s, 0.09 * s);
    b.add('paint', cone(0.06, 0.3), '#ff9f38', x, 1.58 * s, z + 0.38 * s, PI / 2, 0, 0, s);
    b.add('paint', cyl(0.3, 0.3, 0.06, 16), '#2b2a55', x, 1.86 * s, z, 0, 0, 0, s).add('paint', cyl(0.2, 0.22, 0.34, 16), '#2b2a55', x, 2.02 * s, z, 0, 0, 0, s);
  }
  function umbrella(b, x, z, a, c) {
    b.add('paint', cyl(0.05, 0.05, 1.9, 10), '#fffaf0', x, 0.95, z);
    for (let k = 0; k < 8; k++) { const q = k / 8 * PI * 2; b.add('paint', rbox(0.62, 0.1, 0.72, 0.05), k % 2 ? c : '#fffaf0', x + Math.cos(q) * 0.52, 1.82, z + Math.sin(q) * 0.52, 0, -q, -0.32); }
    blob(b, 'paint', c, x, 1.98, z, 0.34, 0.2, 0.34);
    b.add('paint', rbox(1.5, 0.08, 0.66, 0.04), a, x + 0.3, 0.06, z + 1.2, 0, 0.3, 0);
  }
  function container(b, x, y, z, ry, col, len = 4.4) {
    b.add('paint', rbox(len, 1.5, 1.7, 0.16), col, x, y + 0.76, z, 0, ry, 0);
    for (let u = -len / 2 + 0.45; u < len / 2 - 0.3; u += 0.5) b.add('paint', rbox(0.24, 1.2, 1.78, 0.04, 1), col, x + u * Math.cos(ry), y + 0.76, z - u * Math.sin(ry), 0, ry, 0);
    for (const u of [-len / 2 + 0.1, len / 2 - 0.1]) b.add('paint', rbox(0.16, 1.54, 1.76, 0.06), '#fffaf0', x + u * Math.cos(ry), y + 0.77, z - u * Math.sin(ry), 0, ry, 0);
  }
  function castleTower(b, x, z, h, roof) {
    b.add('stone', cyl(0.95, 1.1, h, 20), '#e0b48a', x, h / 2, z).add('stone', cyl(1.2, 1.05, 0.36, 20), '#fff0d8', x, h + 0.1, z);
    for (let k = 0; k < 8; k++) b.add('stone', rbox(0.42, 0.4, 0.34, 0.1), '#fff0d8', x + Math.cos(k / 8 * PI * 2) * 1.0, h + 0.42, z + Math.sin(k / 8 * PI * 2) * 1.0, 0, -k / 8 * PI * 2, 0);
    b.add('paint', cone(0.95, 1.5), roof, x, h + 1.0, z); blob(b, 'glow', null, x, h + 1.85, z, 0.3);
    b.add('glow', rbox(0.34, 0.56, 0.1, 0.05), null, x, h * 0.62, z + 1.02);
  }

  const clear = (x, z) => Math.abs(x) > 15.6 || Math.abs(z) > 11.8;       // außerhalb von Arena und Depots
  const column = (x, z) => x < -17 && z > -5 && z < 9;                    // Fahrweg der Kolonne
  const cloud = (b, x, y, z, s) => { for (const [dx, dy, q] of [[0, 0, 2.6], [1.5, -0.2, 1.9], [-1.5, -0.25, 1.8], [0.6, 0.6, 1.8], [-0.7, 0.5, 1.5]]) blob(b, 'far', '#ffffff', x + dx * s, y + dy * s, z, q * s, q * s * 0.72, q * s * 0.8); };

  const builders = [
    b => { // Sonneninsel
      const r = rng(10);
      for (const [x, z, s] of [[-17.2, -7.5, 1.05], [-19, -5.6, 0.85], [-16.9, 9.8, 0.9], [17.5, -8, 1.05], [19.4, -6, 0.85], [17.2, 7.4, 1], [-9, -13.8, 0.95], [10, -14, 1.05], [13.4, -13, 0.8], [23, 9, 1.2], [-22, -11.5, 1.2], [2, -16.4, 1.2], [-2.4, -17.6, 1.05], [24, -9.6, 1.2]]) palm(b, r, x, z, s);
      umbrella(b, -17.2, -1.6, '#22b7a4', '#ff9f38'); umbrella(b, 17.4, 1.4, '#ffc91f', '#22b7a4'); umbrella(b, -5, -12.9, '#ff9f38', '#4f83ff');
      for (const [x, z, s, c] of [[16.6, -2.2, 0.8, '#ff9f38'], [-16.4, 5.4, 0.7, '#4f83ff']]) { blob(b, 'paint', '#fffaf0', x, s / 2, z, s); b.add('paint', torus(0.36, 0.09, 8, 24), c, x, s / 2, z, 0.5, 0.3, 0, s / 0.8); }
      for (const [x, z, q] of [[16.4, 4.6, 1.1], [-17.8, -10.6, 1.3], [6, -12.8, 0.9], [22, -2, 1.7], [-23, -9.5, 1.6]]) { blob(b, 'stone', '#f0b566', x, q * 0.2, z, q * 1.3, q * 0.9, q); blob(b, 'stone', '#ffd08a', x + q * 0.6, q * 0.12, z + q * 0.3, q * 0.7, q * 0.5, q * 0.6); }
      for (const [x, z, s] of [[-14, -31, 1.2], [15, -33, 1.4], [33, -30, 1]]) cloud(b, x, 8.5, z, s);
    },
    b => { // Hafen am hellen Tag
      const r = rng(20), cols = ['#22b7a4', '#ff9f38', '#4f83ff', '#ffcf3a'];
      let q = 0; const c = () => cols[(q++) % 4];
      for (let z = -8.6; z <= 9; z += 3) { container(b, -17.6, 0, z, PI / 2, c(), 2.7); if (q % 3 === 0) container(b, -17.6, 1.54, z, PI / 2, c(), 2.7); }
      for (let x = -18; x <= 18; x += 5) { container(b, x, 0, -14.6, 0, c()); if (q % 2) container(b, x + 0.3, 1.54, -14.7, 0, c()); }
      for (const x of [-11, 9]) {                              // Kräne
        for (const dx of [-2, 2]) b.add('paint', rbox(0.55, 6, 0.55, 0.2), '#ffcf3a', x + dx, 3, -19);
        b.add('paint', rbox(5.2, 0.8, 0.9, 0.3), '#ffcf3a', x, 6.2, -19).add('paint', rbox(0.8, 0.7, 7, 0.3), '#ff9f38', x, 6.9, -17).add('paint', cyl(0.05, 0.05, 2.2, 8), '#2b2a55', x, 5.6, -14.4);
        blob(b, 'paint', '#fffaf0', x, 4.4, -14.4, 0.6);
      }
      for (const [x, z, s, col] of [[21.5, -3.5, 1, '#ff9f38'], [23, 5.5, 1.2, '#22b7a4']]) {       // Boote
        b.add('paint', rbox(1.7 * s, 0.8 * s, 3.8 * s, 0.38), col, x, 0.35, z).add('paint', rbox(1.4 * s, 0.22, 3.4 * s, 0.1), '#fffaf0', x, 0.35 + 0.42 * s, z).add('paint', rbox(1.0 * s, 0.8 * s, 1.1 * s, 0.2), '#fffaf0', x, 0.9 * s + 0.2, z + 0.4).add('paint', cyl(0.2, 0.22, 0.7, 14), col, x, 1.6 * s + 0.2, z + 0.4);
      }
      for (let z = -9; z <= 9; z += 3) { b.add('paint', cyl(0.24, 0.28, 0.5, 14), '#4f83ff', 16.4, 0.25, z); blob(b, 'paint', '#fffaf0', 16.4, 0.54, z, 0.56, 0.24, 0.56); }
      for (const [x, z, s] of [[-14, 12.6, 0.9], [14, 12.6, 0.9]]) tree(b, r, x, z, s);
      // Leuchtturm
      for (let k = 0; k < 5; k++) b.add('paint', cyl(0.95 - k * 0.1, 1.05 - k * 0.1, 1.1, 22), k % 2 ? '#fffaf0' : '#4f83ff', 21.6, 0.55 + k * 1.08, -11.4);
      b.add('glow', cyl(0.4, 0.4, 0.6, 16), null, 21.6, 5.7, -11.4).add('paint', cone(0.75, 0.8), '#4f83ff', 21.6, 6.4, -11.4);
      for (const [x, z, s] of [[-20, -32, 1.2], [5, -34, 1.4], [30, -30, 1.1]]) cloud(b, x, 9, z, s);
    },
    b => { // Schneeland
      const r = rng(30);
      for (const [x, z, s] of [[-17.2, -8.6, 1.05], [-19.4, -6.6, 0.9], [-17, 8.8, 0.95], [17.2, -8.2, 1.1], [19.4, -5.4, 0.9], [17.4, 3.4, 0.9], [18.8, 7.6, 1.15]]) pine(b, r, x, z, s);
      for (let x = -15; x <= 15; x += 3.4) pine(b, r, x + r(), -13.8 - r() * 2, 0.85 + r() * 0.4);
      for (let i = 0; i < 70; i++) { const x = (r() - 0.5) * 120, z = -19 - r() * 34; farPine(b, x, z, 1 + r() * 0.6); }
      for (let i = 0; i < 30; i++) { const s = i % 2 ? 1 : -1, x = s * (22 + r() * 24), z = -14 + r() * 26; if (!column(x, z)) farPine(b, x, z, 0.9 + r() * 0.6); }
      snowman(b, 16.7, -1.2, 1, '#22b7a4'); snowman(b, -17.2, -2.6, 1.05, '#ff9f38');
      for (const [x, z, q] of [[-16.6, 3, 1.2], [16.6, 10.2, 1.3], [-6, -12.6, 1], [8.6, -12.5, 1.1]]) blob(b, 'snow', '#ffffff', x, 0.1, z, q * 1.6, q * 0.9, q * 1.2);
      // Iglu
      blob(b, 'snow', '#f4faff', -17.6, 0, -11.4, 3.2, 2.9, 3.2); blob(b, 'snow', '#dcecff', -16.6, 0, -10.2, 1.3, 1.5, 1.3); blob(b, 'paint', '#2b2a55', -16.45, 0.1, -9.8, 0.8, 1.0, 0.8);
    },
    b => { // Lavaburg
      const r = rng(40);
      for (const [x, z] of [[-17, -11], [17, -11], [-17, 11.2], [17, 11.2]]) castleTower(b, x, z, z < 0 ? 3.4 : 1.9, z < 0 ? '#ffb23a' : '#22b7a4');
      for (let i = 0; i < 90; i++) {
        const side = i % 3, x = side === 2 ? (r() - 0.5) * 44 : (side ? 1 : -1) * (20 + r() * r() * 14), z = side === 2 ? -15.6 - r() * r() * 14 : (r() - 0.5) * 34, q = 1.3 + r() * 1.7;
        b.add(Math.abs(x) > 23 || z < -19 ? 'far' : 'stone', ballLow, ['#6a63b4', '#7770c4', '#5c569f'][(r() * 3) | 0], x, 0, z, 0, 0, 0, q * 1.2, q * (1 + r() * (Math.abs(x) > 24 || z < -20 ? 2.4 : 0.6)), q * 1.1);
      }
      for (const [x, z] of [[-8, -11.9], [0, -11.9], [8, -11.9]]) { b.add('stone', cyl(0.16, 0.22, 1.0, 14), '#fff0d8', x, 0.5, z).add('stone', cyl(0.34, 0.2, 0.24, 16), '#fff0d8', x, 1.06, z); blob(b, 'ember', null, x, 1.34, z, 0.4, 0.56, 0.4); }
    },
  ];

  // ---------- Schauplatzwechsel ----------
  let act = -1, scenery = null, lava = null;
  const lavaTex = lavaTexture();
  const lavaMat = shared(new THREE.MeshBasicMaterial({ map: lavaTex, color: new THREE.Color(1.05, 1.0, 1.0) }));
  const waterMat = shared(new THREE.MeshStandardMaterial({ color: '#25c3ea', roughness: 0.25, emissive: '#0a86b8', emissiveIntensity: 0.35 }));
  const foamMat = shared(new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.9 }));
  const shallowMat = shared(new THREE.MeshStandardMaterial({ color: '#7fe6ee', roughness: 0.3, emissive: '#1fa6c0', emissiveIntensity: 0.25 }));
  // Meer rund um die Insel, links führt eine Landzunge hinaus (Weg der Kolonne)
  const seaGeo = grow => {
    const pts = [];
    for (let k = 0; k <= 16; k++) { const a = -PI / 2 + k / 16 * PI, w = 1 + Math.sin(k * 1.9) * 0.025; pts.push([Math.cos(a) * 30 * w + 1, Math.sin(a) * (a < 0 ? 20.5 : 19) * w]); }
    pts.push([-12, 18.6], [-25, 17], [-36, 13.5], [-120, 13], [-240, 13], [-240, -8.5], [-120, -8.5], [-37, -9.5], [-28, -15], [-16, -19.4]);
    const c = pts.map(([x, z]) => { const l = Math.hypot(x, z); return new THREE.Vector2(x * (1 + grow / l), -(z * (1 + grow / l))); });
    const curve = new THREE.SplineCurve([...c, c[0]]).getPoints(180); curve.pop();
    const shape = new THREE.Shape(); shape.moveTo(-300, -300); shape.lineTo(300, -300); shape.lineTo(300, 300); shape.lineTo(-300, 300);
    shape.holes.push(new THREE.Path(curve));
    return new THREE.ShapeGeometry(shape).rotateX(-PI / 2);
  };
  [foamMat, shallowMat, waterMat].forEach((m, i) => { m.polygonOffset = true; m.polygonOffsetFactor = -1 - i; m.polygonOffsetUnits = -8 * (i + 1); });
  function setAct(a) {
    if (a === act) return;
    act = a;
    if (scenery) disposeTree(scenery);
    const b = new Builder(); builders[a](b);
    scenery = b.build(M); scene.add(scenery);
    lava = null;
    if (a === 0) for (const [grow, y, m] of [[0, 0.03, foamMat], [0.7, 0.05, shallowMat], [3.2, 0.07, waterMat]]) { const w = new THREE.Mesh(seaGeo(grow), m); w.position.y = y; w.renderOrder = y * 100; w.receiveShadow = true; scenery.add(w); }
    if (a === 1) for (const [x, col, y] of [[48.1, '#fffaf0', 0.01], [48.6, null, 0.014]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(62, 90).rotateX(-PI / 2), col ? foamMat : waterMat); w.position.set(x, y, -10); w.receiveShadow = true; scenery.add(w); }
    if (a === 3) {
      const g = new THREE.PlaneGeometry(1.5, 30).rotateX(-PI / 2);
      g.attributes.uv.array.forEach((v, i, arr) => { arr[i] = i % 2 ? v * 10 : v * 0.6; });
      for (const x of [-17.6, 17.6]) { const m = new THREE.Mesh(g, lavaMat); m.position.set(x, 0.015, 0); scenery.add(m); }
      const n = new THREE.Mesh(g, lavaMat); n.rotation.y = PI / 2; n.scale.z = 1.25; n.position.set(0, 0.015, -12.7); scenery.add(n);
      lava = true;
    }
  }

  // ---------- Feindkolonne (nur Vorspann) ----------
  const columnGroup = new THREE.Group(); columnGroup.visible = false; scene.add(columnGroup);
  const convoy = [];
  {
    const types = ['schild', 'spaeher', 'salve', 'kreuzer', 'spaeher', 'querschlaeger', 'ramme', 'spaeher', 'nebler', 'schild', 'salve', 'spaeher', 'querschlaeger', 'kreuzer', 'spaeher', 'ramme'];
    const r = rng(9);
    types.forEach((t, i) => {
      const v = kit.enemy(t); v.root.scale.multiplyScalar(1.5); columnGroup.add(v.root);
      convoy.push({ v, x: -22 - i * 2.9 - r(), z: (i % 2 ? 0.2 : 4.0) + r() * 0.8, s: { dir: 0, aim: (r() - 0.5) * 0.7, up: 1, shieldAngle: 0 } });
    });
    const k = kit.enemy('koloss'); k.root.scale.setScalar(1.6); columnGroup.add(k.root);
    convoy.push({ v: k, x: -44, z: 2.2, s: { dir: 0, aim: 0, panels: [0.4, 2.5, 4.6] } });
  }

  // ---------- Depots mit Reservepanzern ----------
  const MINI = 0.84;
  const mini = kit.miniGeometry();
  const gateB = new Builder();
  for (const [sx, sz] of CORNERS) {
    const x = sx * 13.62, z = sz * DEPOT_Z;
    const c = PLAYER_COLORS[CORNERS.findIndex(k => k[0] === sx && k[1] === sz)];
    for (const dz of [-1.0, 1.0]) { gateB.add('paint', cyl(0.17, 0.2, 1.1, 16), '#fffaf0', x, 0.55, z + dz); blob(gateB, 'paint', c, x, 1.2, z + dz, 0.42); }
    gateB.add('paint', rbox(0.16, 0.2, 1.9, 0.08), c, x, 1.02, z);
  }
  scene.add(gateB.build(M));
  const bayGeo = (() => {
    const s = new THREE.Shape(); s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, 0.5); s.lineTo(-0.5, 0.5);
    const h = new THREE.Path(); h.moveTo(-0.42, -0.45); h.lineTo(-0.42, 0.45); h.lineTo(0.42, 0.45); h.lineTo(0.42, -0.45); s.holes.push(h);
    return new THREE.ShapeGeometry(s).rotateX(-PI / 2).scale(0.96, 1, 1.5);
  })();
  const infTex = (() => { const c = canvas(128, 128), x = c.getContext('2d'); x.fillStyle = '#2b2a55'; x.font = '900 120px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('∞', 64, 66); return canvasTex(c); })();
  const d = new THREE.Object3D(), col = new THREE.Color();
  const depots = CORNERS.map(([sx, sz], i) => {
    const paintMat = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.2, vertexColors: true, emissive: '#000' });
    const tanks = new THREE.InstancedMesh(mini.paint, paintMat, 10), dark = new THREE.InstancedMesh(mini.dark, kit.materials.metal, 10);
    const marks = new THREE.InstancedMesh(bayGeo, new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: 0.8, depthWrite: false }), 10);
    for (const m of [tanks, dark]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    marks.frustumCulled = false;
    const inf = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: infTex, transparent: true, depthWrite: false }));
    inf.position.set(sx * 12.45, 0.03, sz * DEPOT_Z); inf.visible = false;
    for (let k = 0; k < 10; k++) { d.position.set(bayX(i, k), 0.02, depotZ(i)); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); marks.setMatrixAt(k, d.matrix); }
    scene.add(tanks, dark, marks, inf);
    return { i, sx, sz, tanks, dark, marks, inf, paintMat, count: 0, max: 0, active: null, anim: Array.from({ length: 10 }, () => ({ t: 1, on: false })), dirty: true, dim: null };
  });
  const EXIT = 1.5;
  function setDepot(i, lives, max, active, instant) {
    const D = depots[i];
    const inf = max === Infinity;
    const n = inf ? 10 : Math.max(0, Math.min(10, max | 0));
    const c = lives === Infinity ? 10 : Math.max(0, Math.min(n, lives | 0));
    if (D.max !== n || D.inf.visible !== inf) { D.max = n; D.marks.count = n; D.inf.visible = inf; D.dirty = true; }
    if (D.dim !== !active) {
      D.dim = !active;
      D.paintMat.color.set(PLAYER_COLORS[i]); D.paintMat.emissive.set(PLAYER_COLORS[i]).multiplyScalar(active ? 0.12 : 0.02);
      if (!active) D.paintMat.color.lerp(col.set('#aeb6cf'), 0.78);
      D.marks.material.opacity = active ? 0.7 : 0.3;
    }
    for (let k = 0; k < 10; k++) {
      const a = D.anim[k], on = k < c;
      if (a.on !== on || instant) { a.on = on; a.t = instant ? 1 : 0; D.dirty = true; }
    }
    D.count = c;
  }
  const puffAt = new THREE.Vector3();
  function updateDepots(dt, effects) {
    for (const D of depots) {
      let moving = D.dirty;
      for (const a of D.anim) if (a.t < 1) { a.t = Math.min(1, a.t + dt / EXIT); moving = true; }
      if (!moving) continue;
      D.dirty = false;
      let n = 0;
      for (let k = 0; k < 10; k++) {
        const a = D.anim[k];
        if (!a.on && a.t >= 1) continue;
        const q = a.on ? 1 - a.t : a.t;              // 0 = im Stellplatz, 1 = durchs Tor
        const turn = Math.min(1, q / 0.2), drive = Math.max(0, (q - 0.2) / 0.8);
        const park = D.sz < 0 ? -PI / 2 : PI / 2, out = D.sx < 0 ? PI : 0;
        let delta = out - park; delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        const ang = park + delta * turn * (a.on && a.t > 0.75 ? 1 : 1);
        const x = bayX(D.i, k) + (D.sx * 14.6 - bayX(D.i, k)) * drive * drive;
        d.position.set(x, 0.01, depotZ(D.i)); d.rotation.set(0, ang, 0); d.scale.setScalar(MINI * (q > 0.93 ? Math.max(0, (1 - q) / 0.07) : 1)); d.updateMatrix();
        D.tanks.setMatrixAt(n, d.matrix); D.dark.setMatrixAt(n, d.matrix); n++;
        if (q > 0.05 && q < 0.9 && effects && Math.random() < dt * 14) effects.puff(puffAt.set(x, 0, 0).x, depotZ(D.i), 1, '#fffaf0', 0.35, 0.4);
      }
      D.tanks.count = D.dark.count = n;
      D.tanks.instanceMatrix.needsUpdate = D.dark.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    sky: skyMat.uniforms, setAct, setDepot, updateDepots, column: columnGroup,
    update(dt, time, effects, eye) {
      sky.position.copy(eye);
      if (lava) { lavaTex.offset.set(time * 0.01, time * 0.14); }
      if (columnGroup.visible) for (let i = 0; i < convoy.length; i++) {
        const c = convoy[i], x = c.x + (time * 0.55) % 5.8;
        c.v.root.position.set(x, 0, c.z);
        c.v.update(c.s, dt, 0.02);
        if (effects && Math.random() < dt * 7) effects.dustCloud(x - 1.2, c.z);
      }
    },
  };
}
