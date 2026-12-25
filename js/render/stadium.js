// Stadion rundherum: Ränge mit leeren Sitzen, Dach, Tunnel, Tore, Himmel, Stadt.
import * as THREE from 'three';
import { Builder, rbox, cyl, rng, canvas, canvasTex, glowTex } from './util.js';

const PI = Math.PI;
const IX = 17.3, IZ = 11.7, CR = 4.2, STEP = 0.82, RISE = 0.43, ROWS = 8;

// abgerundetes Rechteck mit Versatz o; liefert Punkte mit Außennormale
function ringPoints(o, spacing) {
  const hx = IX - CR, hz = IZ - CR, R = CR + o, out = [];
  const lineP = (x1, z1, x2, z2, nx, nz) => { const l = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(l / spacing)); for (let i = 0; i < n; i++) out.push({ x: x1 + (x2 - x1) * i / n, z: z1 + (z2 - z1) * i / n, nx, nz }); };
  const arcP = (cx, cz, a0) => { const n = Math.max(3, Math.round(R * PI / 2 / spacing)); for (let i = 0; i < n; i++) { const a = a0 + i / n * PI / 2; out.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, nx: Math.cos(a), nz: Math.sin(a) }); } };
  lineP(-hx, -hz - R, hx, -hz - R, 0, -1); arcP(hx, -hz, -PI / 2);
  lineP(hx + R, -hz, hx + R, hz, 1, 0); arcP(hx, hz, 0);
  lineP(hx, hz + R, -hx, hz + R, 0, 1); arcP(-hx, hz, PI / 2);
  lineP(-hx - R, hz, -hx - R, -hz, -1, 0); arcP(-hx, -hz, PI);
  return out;
}
const isSouth = p => p.nz > 0.55;
const maxRows = p => isSouth(p) ? 4 : ROWS;

export function createStadium(scene) {
  const M = {
    concrete: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6 }),
    roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide, emissive: '#05080f' }),
  };
  const root = new THREE.Group(); scene.add(root);
  const r = rng(15);

  // Stufen als Bänder
  const strip = (inner, outer, yi, yo, color, key, filter, cast = false) => {
    const a = ringPoints(inner, 1.0), b = ringPoints(outer, 1.0), n = Math.min(a.length, b.length), pos = [], col = [];
    const c = new THREE.Color(color);
    const at = (o, s) => {                                  // gleicher Parameter auf beiden Ringen
      const i = Math.floor(s * o.length) % o.length; return o[i];
    };
    const N = 220;
    for (let i = 0; i < N; i++) {
      const p = at(a, i / N), q = at(a, (i + 1) / N);
      if (filter && !filter(p)) continue;
      const P = [p.x, yi, p.z], Q = [q.x, yi, q.z];
      const o = outer - inner;
      const P2 = [p.x + p.nx * o, yo, p.z + p.nz * o], Q2 = [q.x + q.nx * o, yo, q.z + q.nz * o];
      for (const v of [P, Q2, Q, P, P2, Q2]) { pos.push(...v); col.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, M[key]); m.receiveShadow = true; m.castShadow = cast; root.add(m); void b; void n;
    return m;
  };
  M.concrete.side = M.steel.side = THREE.DoubleSide;
  // Vorderwand mit Kreidekante
  strip(0, 0.001, 0, 0.62, '#2a3448', 'concrete');
  strip(0, 0.16, 0.63, 0.63, '#d9dccf', 'concrete');
  strip(0, 0.001, 0.3, 0.42, '#b4472f', 'concrete');
  for (let k = 0; k < ROWS; k++) {
    const f = p => k < maxRows(p), y = 0.62 + k * RISE;
    strip(k * STEP, (k + 1) * STEP, y, y, k % 2 ? '#6a7385' : '#737c8e', 'concrete', f);
    strip((k + 1) * STEP, (k + 1) * STEP + 0.001, y, y + RISE, '#475063', 'concrete', f);
  }
  // Außenwand
  for (const [south, rows] of [[false, ROWS], [true, 4]]) {
    const f = p => isSouth(p) === south, o = rows * STEP, y = 0.62 + rows * RISE;
    strip(o, o + 0.6, y, y, '#8a93a5', 'concrete', f);
    strip(o + 0.6, o + 0.601, y, 0, '#343d52', 'concrete', f, false);
  }

  // Sitze
  const back = new THREE.BoxGeometry(0.36, 0.3, 0.07).translate(0, 0.29, 0.13), pan = new THREE.BoxGeometry(0.36, 0.06, 0.28).translate(0, 0.14, 0);
  const seatGeo = (() => {
    const a = back.toNonIndexed(), b = pan.toNonIndexed(), g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], 3));
    return g;
  })();
  const seats = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }), 2600);
  const palette = ['#b4513c', '#3d6693', '#c2a15a', '#8d9aa8', '#47806a'];
  const d = new THREE.Object3D(), c = new THREE.Color();
  let n = 0;
  for (let k = 0; k < ROWS; k++) {
    const pts = ringPoints((k + 0.5) * STEP, 0.47);
    pts.forEach((p, j) => {
      if (k >= maxRows(p) || n >= 2600) return;
      const along = Math.abs(p.nz) > 0.7 ? p.x : p.z;
      if (Math.abs(((along + 100) % 6.4) - 3.2) < 0.42) return;          // Treppen
      if (p.x > IX - 4 && p.z < -IZ + 4 && k < 4 && p.nx > 0.35 && p.nz < -0.35) return; // Tunnel
      d.position.set(p.x, 0.62 + k * RISE, p.z); d.rotation.set(0, Math.atan2(p.nx, p.nz), 0); d.updateMatrix();
      seats.setMatrixAt(n, d.matrix);
      const block = Math.floor((Math.atan2(p.z, p.x) + PI) / (PI * 2) * 17);
      c.set(palette[[0, 1, 0, 2, 1, 3, 0, 4, 1, 0, 2, 0, 3, 1, 0, 4, 2][block % 17]]).multiplyScalar(0.82 + r() * 0.32);
      if (r() < 0.02) c.set('#e8e6dc');
      seats.setColorAt(n, c); n++;
    });
  }
  seats.count = n; seats.receiveShadow = true; root.add(seats);
  // Treppenkanten
  const stair = new Builder();
  for (let k = 0; k < ROWS; k++) for (const p of ringPoints((k + 0.5) * STEP, 0.47)) {
    if (k >= maxRows(p)) continue;
    const along = Math.abs(p.nz) > 0.7 ? p.x : p.z;
    if (Math.abs(((along + 100) % 6.4) - 3.2) < 0.22) stair.add('concrete', rbox(0.5, 0.06, 0.07, 0.01), '#d8cf9a', p.x - p.nx * 0.36, 0.64 + k * RISE, p.z - p.nz * 0.36, 0, Math.atan2(p.nx, p.nz), 0);
  }
  root.add(stair.build(M, { cast: false }));

  // Dach auf Stützen (Süden bleibt offen)
  const roofY = 0.62 + ROWS * RISE + 2.1, out = ROWS * STEP;
  const noS = p => p.nz < 0.3;
  strip(out - 2.6, out + 1.0, roofY - 0.25, roofY + 0.55, '#566176', 'roof', noS);
  strip(out - 2.75, out - 2.6, roofY - 0.3, roofY - 0.2, '#e4e8de', 'roof', noS);
  strip(out - 1.2, out - 1.08, roofY + 0.14, roofY + 0.17, '#c4573f', 'roof', noS);
  const posts = new Builder();
  const lightPos = [];
  ringPoints(out + 0.3, 3.2).forEach(p => { if (noS(p)) posts.add('steel', cyl(0.07, 0.09, roofY + 0.4, 8), '#8d99ad', p.x, (roofY + 0.4) / 2, p.z); });
  ringPoints(out - 2.5, 1.6).forEach(p => { if (noS(p)) lightPos.push(p.x, roofY - 0.36, p.z); });
  root.add(posts.build(M, { cast: false }));
  const roofLights = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lightPos, 3)),
    new THREE.PointsMaterial({ color: '#ffd9a0', size: 0.55, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  root.add(roofLights);

  // Fassadenfenster
  const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.5), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 700);
  let wn = 0;
  for (const h of [0.9, 2.0, 3.1]) for (const p of ringPoints(out + 0.64, 1.1)) {
    if ((isSouth(p) && h > 1.5) || wn >= 700) continue;
    const off = isSouth(p) ? (4 - ROWS) * STEP : 0;
    d.position.set(p.x + p.nx * off, h, p.z + p.nz * off); d.rotation.set(0, Math.atan2(p.nx, p.nz), 0); d.updateMatrix(); win.setMatrixAt(wn, d.matrix);
    win.setColorAt(wn, r() < 0.38 ? c.setRGB(1.0, 0.68, 0.32).multiplyScalar(0.5 + r() * 0.5) : c.setRGB(0.02, 0.035, 0.07)); wn++;
  }
  win.count = wn; root.add(win);

  // Spielertunnel Ecke oben rechts
  const tunnel = new THREE.Group(); const tx = IX - CR + (CR + 0.9) * Math.SQRT1_2, tz = -(IZ - CR + (CR + 0.9) * Math.SQRT1_2);
  const tb = new Builder();
  for (const s of [-1, 1]) tb.add('concrete', rbox(0.4, 2.0, 2.6, 0.08), '#aab2c0', s * 1.15, 1.0, 0);
  tb.add('concrete', rbox(2.7, 0.45, 2.6, 0.1), '#aab2c0', 0, 2.15, 0).add('concrete', rbox(2.72, 0.14, 0.1, 0.03), '#b4472f', 0, 2.15, 1.3);
  tunnel.add(tb.build(M));
  const inside = canvas(64, 64), ix = inside.getContext('2d'), gr = ix.createLinearGradient(0, 64, 0, 0);
  gr.addColorStop(0, '#ffd595'); gr.addColorStop(0.5, '#7a4a28'); gr.addColorStop(1, '#0b0a0e'); ix.fillStyle = gr; ix.fillRect(0, 0, 64, 64);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.95), new THREE.MeshBasicMaterial({ map: canvasTex(inside) })); door.position.set(0, 0.97, 0.5); tunnel.add(door);
  tunnel.position.set(tx, 0, tz); tunnel.rotation.y = -PI / 4; root.add(tunnel);

  // Tore, Trainerbänke, Kleinkram
  const g = new Builder();
  const netPos = [];
  const seg = (a, b) => netPos.push(...a, ...b);
  for (const s of [-1, 1]) {
    const x0 = s * 13.2, x1 = s * 13.95, h = 1.15, w = 2.2;
    for (const z of [-w, w]) g.add('steel', cyl(0.065, 0.065, h, 10), '#f3f6ee', x0, h / 2, z).add('steel', cyl(0.025, 0.025, 0.75, 6), '#aeb8c6', (x0 + x1) / 2, h - 0.04, z, 0, 0, PI / 2).add('steel', cyl(0.025, 0.025, h, 6), '#aeb8c6', x1, h / 2, z);
    g.add('steel', cyl(0.065, 0.065, w * 2 + 0.12, 10), '#f3f6ee', x0, h, 0, PI / 2, 0, 0).add('steel', cyl(0.025, 0.025, w * 2, 6), '#aeb8c6', x1, h - 0.04, 0, PI / 2, 0, 0);
    for (let z = -w; z <= w + 0.01; z += 0.22) { seg([x0, h, z], [x1, h - 0.04, z]); seg([x1, h - 0.04, z], [x1, 0, z]); }
    for (let y = 0.19; y < h; y += 0.19) seg([x1, y, -w], [x1, y, w]);
    for (const f of [0.33, 0.66]) seg([x0 + (x1 - x0) * f, h - 0.01, -w], [x0 + (x1 - x0) * f, h - 0.01, w]);
  }
  // Randstein ums Feld
  for (let x = -13; x < 13; x += 1) for (const z of [-7.6, 7.6]) g.add('concrete', rbox(0.98, 0.14, 0.2, 0.05), (x & 1) ? '#e8eade' : '#222b3b', x + 0.5, 0.05, z);
  for (let z = -7.5; z < 7.4; z += 1) for (const x of [-13.1, 13.1]) g.add('concrete', rbox(0.2, 0.14, 0.98, 0.05), (Math.floor(z) & 1) ? '#e8eade' : '#222b3b', x, 0.05, z + 0.5);
  // Trainerbänke oben auf der Bahn
  for (const x of [-5, 5]) {
    g.add('steel', rbox(3.4, 0.08, 0.8, 0.03), '#c7d2e0', x, 1.02, -10.55, 0.18, 0, 0).add('concrete', rbox(3.4, 0.9, 0.08, 0.02), '#26344f', x, 0.5, -10.95);
    for (const s of [-1.68, 1.68]) g.add('concrete', rbox(0.08, 0.95, 0.75, 0.02), '#26344f', x + s, 0.48, -10.6);
    for (let k = 0; k < 6; k++) g.add('concrete', rbox(0.4, 0.3, 0.35, 0.08), '#b4472f', x - 1.35 + k * 0.54, 0.26, -10.7);
  }
  root.add(g.build(M));
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(netPos, 3)), new THREE.LineBasicMaterial({ color: '#dfe6ee', transparent: true, opacity: 0.45 })));

  // Himmel
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color('#050c18') }, uHor: { value: new THREE.Color('#1b3457') }, uSun: { value: 0 }, uStars: { value: 1 } },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uTop,uHor; uniform float uSun,uStars; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float t=pow(clamp(vD.y,0.,1.),.55); vec3 c=mix(uHor,uTop,t);
        vec3 q=floor(vD*260.); float s=step(.9975,h(q))*uStars*smoothstep(.05,.3,vD.y); c+=vec3(s*(.3+.7*h(q+1.)));
        float a=max(0.,dot(normalize(vec3(vD.x,0.,vD.z)),normalize(vec3(1.,0.,-.6)))); c+=vec3(1.,.45,.18)*uSun*pow(a,3.)*exp(-abs(vD.y)*7.);
        gl_FragColor=vec4(c,1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat); sky.renderOrder = -10; scene.add(sky);

  // Stadt
  const tex = (() => {
    const cv = canvas(64, 128), x = cv.getContext('2d');
    x.fillStyle = '#0b1220'; x.fillRect(0, 0, 64, 128);
    for (let y = 6; y < 124; y += 9) for (let i = 5; i < 60; i += 9) if (r() < 0.22) { x.fillStyle = r() < 0.75 ? '#e9b56a' : '#a8c8ea'; x.fillRect(i, y, 4, 4); }
    return canvasTex(cv);
  })();
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: tex }), 420);
  const lp = [], lc = [];
  for (let i = 0; i < 420; i++) {
    const a = r() * PI * 2, R = 44 + r() * r() * 90;
    d.position.set(Math.cos(a) * R * 1.15, -0.1, Math.sin(a) * R); d.rotation.set(0, r() * 7, 0); d.scale.set(1.5 + r() * 3.5, 1 + r() * r() * 9, 1.5 + r() * 3.5); d.updateMatrix(); city.setMatrixAt(i, d.matrix);
  }
  d.scale.setScalar(1);
  for (let i = 0; i < 2600; i++) {
    const street = i % 2;
    let x, z;
    if (street) { const k = (r() * 16 | 0) - 8; const t = r() * 240 - 120; if (i % 4 === 1) { x = k * 14; z = t; } else { x = t; z = k * 14; } }
    else { const a = r() * PI * 2, R = 32 + r() * 130; x = Math.cos(a) * R; z = Math.sin(a) * R; }
    if (Math.abs(x) < 30 && Math.abs(z) < 24) continue;
    lp.push(x, 0.4 + r() * 1.2, z); c.set(r() < 0.7 ? '#ffb95c' : r() < 0.6 ? '#cfe4ff' : '#ff6a4a'); lc.push(c.r, c.g, c.b);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  const cityLights = new THREE.Points(lg, new THREE.PointsMaterial({ size: 1.1, vertexColors: true, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#070d17' })); ground.position.y = -0.7;
  scene.add(city, cityLights);
  const far = new THREE.Group(); far.add(ground); scene.add(far);

  return {
    sky: skyMat.uniforms, city, cityLights, roofLights,
    setCity(v) { city.visible = cityLights.visible = v; },
    setDay(k) {                       // 0 Nacht, 1 Morgen
      roofLights.material.opacity = 1 - k * 0.8;
      city.material.color.setScalar(1 + k * 0.4); cityLights.material.opacity = 1 - k * 0.7;
    },
  };
}
