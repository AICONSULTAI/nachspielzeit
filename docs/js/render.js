// Kettenreaktion – 3D-Darstellung (Three.js r170). Öffentliche API siehe docs/SPEC.md.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { ShaderPass } from '../vendor/three/postprocessing/ShaderPass.js';
import { createGround } from './render/ground.js';
import { createWorld } from './render/world.js';
import { createTiles } from './render/tiles.js';
import { createVehicleKit } from './render/vehicles.js';
import { createEffects } from './render/effects.js';
import { createLights } from './render/lights.js';
import { fit, introCamera, gamePoints, lobbyPoints } from './render/camera.js';
import { W, H, toX, toZ, CORNERS, DEPOT_Z, DEPOT_OUT, PLAYER_COLORS, clamp, lerp, smooth } from './render/util.js';

const PI = Math.PI, DEG = PI / 180;
const LOBBY_SPOTS = [[-10.8, -5.4, 0.35], [10.8, -5.4, PI - 0.35], [-9.6, 3.4, -0.3], [9.6, 3.4, PI + 0.3]];

// Tilt-Shift-Unschärfe außerhalb des Feldes, Vignette, leichtes Korn
const TiltShader = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1280, 720) }, uLo: { value: 0.05 }, uHi: { value: 0.95 }, uBlur: { value: 1 }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uLo,uHi,uBlur,uTime; varying vec2 vUv;
    void main(){
      float a=max(1.-smoothstep(uLo-.14,uLo,vUv.y), smoothstep(uHi,uHi+.14,vUv.y));
      a=max(a, smoothstep(.47,.6,abs(vUv.x-.5))*.7);
      float rad=a*uBlur*uRes.y/150.;
      vec3 c=texture2D(tDiffuse,vUv).rgb;
      if(rad>.4){ for(int i=1;i<17;i++){ float f=float(i); float an=f*2.39996; c+=texture2D(tDiffuse,vUv+vec2(cos(an),sin(an))*sqrt(f/16.)*rad/uRes).rgb; } c/=17.; }
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.34;
      float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.12);
      c=mix(c,c*c*(3.-2.*c),.18);
      c+=(fract(sin(dot(vUv*uRes+uTime,vec2(12.9898,78.233)))*43758.5453)-.5)/170.;
      gl_FragColor=vec4(c,1.);
    }`,
};

// kleine Umgebung für Lackreflexe
function makeEnvironment(renderer) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const p = dome.geometry.attributes.position, c = [], k = new THREE.Color(), mid = new THREE.Color('#e8b080');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 30; k.set(y > 0 ? '#3a5a90' : '#4a3428'); if (Math.abs(y) < 0.3) k.lerp(mid, 1 - Math.abs(y) / 0.3); c.push(k.r, k.g, k.b); }
  dome.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(dome);
  for (const [x, z] of CORNERS) { const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5.4), side: THREE.DoubleSide })); m.position.set(x * 17, 14, z * 13); m.lookAt(0, 0, 0); s.add(m); }
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(s, 0.03).texture;
  pm.dispose(); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#e2ae74', 0.004);
  scene.environment = makeEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(22, 16 / 9, 0.5, 700), lobbyCam = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 700);

  const ground = createGround(scene);
  const tiles = createTiles(scene, ground);
  const kit = createVehicleKit();
  const effects = createEffects(scene, ground);
  const world = createWorld(scene, ground, kit);
  const lights = createLights(scene, renderer, world.sky);

  let mode = 'lobby', introP = 0, lobby = { seats: [null, null, null, null], lives: 3 };
  let time = 0, width = 1280, height = 720, reduced = false, quality = 'auto', level = 0, disposed = false;
  let composer = null, bloom = null, tilt = null, frameAcc = 0, frameN = 0, shake = 0, lastGame = null, act = 0;
  const loaded = { mission: -1, ref: null, version: undefined, snapshot: null };
  const players = [null, null, null, null], enemies = new Map();
  const arrive = [0, 0, 0, 0];

  // ---------- Qualität ----------
  const LEVELS = [{ pr: 2, sh: 2048, ms: 4, tilt: true }, { pr: 1.25, sh: 1024, ms: 2, tilt: true }, { pr: 1, sh: 1024, ms: 2, tilt: false }, { pr: 0.8, sh: 512, ms: 0, tilt: false }];
  function applyQuality() {
    const Q = quality === 'high' ? LEVELS[0] : quality === 'low' ? { pr: 1, sh: 512, ms: 0, tilt: false } : LEVELS[level];
    const pr = Math.min(globalThis.devicePixelRatio || 1, quality === 'auto' && level === 0 ? 1.5 : Q.pr);
    renderer.setPixelRatio(pr); renderer.setSize(width, height, false);
    const key = lights.key.shadow;
    if (key.mapSize.x !== Q.sh) { key.mapSize.set(Q.sh, Q.sh); key.map?.dispose(); key.map = null; }
    composer?.renderTarget1.dispose(); composer?.renderTarget2.dispose(); bloom?.dispose(); tilt?.dispose();
    const rt = new THREE.WebGLRenderTarget(width * pr, height * pr, { type: THREE.HalfFloatType, samples: Q.ms });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0.42, 1.45);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    tilt = new ShaderPass(TiltShader); tilt.enabled = Q.tilt; composer.addPass(tilt);
    composer.setPixelRatio(pr); composer.setSize(width, height);
    tilt.uniforms.uRes.value.set(width * pr, height * pr);
  }

  function resize() {
    width = Math.max(2, canvas.clientWidth || canvas.width); height = Math.max(2, canvas.clientHeight || canvas.height);
    applyQuality(); placeCamera();
  }

  // ---------- Kamera ----------
  function placeCamera() {
    const aspect = width / height;
    if (mode === 'game') fit(camera, 58 * DEG, 0, 22, aspect, gamePoints, { x: 0.99, top: 0.98, bottom: -0.98 });
    else {
      const drift = reduced ? 0 : Math.sin(time * 0.09) * 3.5 * DEG;
      fit(lobbyCam, 31 * DEG, drift, 34, aspect, lobbyPoints, aspect < 1 ? { x: 0.98, top: 0.7, bottom: -0.55 } : { x: 0.97, top: 0.6, bottom: -0.86 });
      if (mode === 'lobby') { camera.position.copy(lobbyCam.position); camera.quaternion.copy(lobbyCam.quaternion); camera.fov = lobbyCam.fov; camera.aspect = aspect; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
      else introCamera(camera, introP, lobbyCam);
    }
    effects.setScale(height * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * DEG / 2)));
  }
  const pv = new THREE.Vector3();
  const screenY = (X, Y, Z) => (pv.set(X, Y, Z).project(camera).y + 1) / 2;

  function setTerrain(a, mi) {
    act = a;
    ground.setTerrain(a); world.setAct(a); effects.setWeather(a); lights.set(a, mi);
  }

  // ---------- Fahrzeuge ----------
  function dropEnemy(id) { const e = enemies.get(id); if (e) { scene.remove(e.v.root); e.v.dispose(); enemies.delete(id); } }
  function playerVehicle(i) {
    if (!players[i]) { const v = kit.player(i); v.root.visible = false; scene.add(v.root); players[i] = { v, x: null, y: 0, trail: 0 }; }
    return players[i];
  }
  function moveVehicle(o, s) {
    const X = toX(s.x), Z = toZ(s.y);
    let moved = o.x === null ? 0 : Math.hypot(s.x - o.x, s.y - o.y);
    if (moved > 1.5) moved = 0;
    o.x = s.x; o.y = s.y;
    o.v.root.position.set(X, 0, Z);
    o.trail += moved;
    if (o.trail > 0.16) { o.trail = 0; if (!(s.up < 1)) ground.stampTrack(X, Z, s.dir ?? 0, s.r > 1 ? 2.6 : 1); if (act !== 1 && Math.random() < 0.18) effects.puff(X - Math.cos(s.dir) * 0.55, Z - Math.sin(s.dir) * 0.55, 1, act === 2 ? '#eef4fc' : act === 3 ? '#6a5c58' : '#d9b27c', 0.45, 0.4); }
    return moved;
  }
  const pstate = { dir: 0, aim: 0, protectT: 0 };

  function syncGame(game, dt) {
    for (let i = 0; i < 4; i++) {
      const p = game.players[i];
      world.setDepot(i, p ? p.lives : 0, p ? p.maxLives : game.settings.lives, !!p);
      if (!p) { if (players[i]) players[i].v.root.visible = false; continue; }
      const o = playerVehicle(i);
      const vis = p.alive && !p.out;
      o.v.root.visible = vis;
      if (vis) o.v.update(p, dt, moveVehicle(o, p)); else o.x = null;
    }
    for (const e of game.enemies) {
      let o = enemies.get(e.id);
      if (o && o.v.type !== e.type) { dropEnemy(e.id); o = null; }
      if (!o) { if (!e.alive) continue; o = { v: kit.enemy(e.type), x: null, y: 0, trail: 0 }; scene.add(o.v.root); enemies.set(e.id, o); }
      o.seen = true;
      o.v.root.visible = e.alive;
      if (e.alive) o.v.update(e, dt, moveVehicle(o, e));
    }
    for (const [id, o] of enemies) if (!o.seen) dropEnemy(id); else o.seen = false;
    effects.syncShells(game.shells, time, dt);
    effects.syncMines(game.mines, dt);
    effects.syncSmokes(game.smokes, time);
  }

  // Kisten weg? Dann nur diese abbauen, sonst alles neu.
  function refreshTiles(game) {
    loaded.version = game.tilesVersion;
    for (let k = 0; k < game.tiles.length; k++) {
      const was = loaded.snapshot[k], is = game.tiles[k];
      if (was === is) continue;
      if (was !== 2 || is !== 0) { loadMission(game); return; }
      tiles.breakCrate(k % W, Math.floor(k / W));
      loaded.snapshot[k] = 0;
    }
  }

  function syncIdle(dt) {
    const intro = mode === 'intro';
    for (const id of enemies.keys()) dropEnemy(id);
    effects.syncShells([], time, dt); effects.syncMines([], dt); effects.syncSmokes([], time);
    for (let i = 0; i < 4; i++) {
      const seat = lobby.seats[i];
      world.setDepot(i, lobby.lives, lobby.lives, intro || !!seat);
      const o = playerVehicle(i);
      if (intro || !seat) { o.v.root.visible = false; arrive[i] = 0; o.x = null; continue; }
      arrive[i] = Math.min(1, arrive[i] + dt / 1.3);
      const [x, z, a] = LOBBY_SPOTS[i], k = 1 - Math.pow(1 - arrive[i], 3), sx = Math.sign(x);
      o.v.root.visible = true;
      const X = x + sx * (1 - k) * 2.4, prev = o.x ?? X;
      o.x = X;
      o.v.root.position.set(X, 0, z);
      o.v.root.scale.setScalar(1.45 * Math.min(1, arrive[i] * 4));
      const h = sx < 0 ? 0 : PI;
      pstate.dir = lerp(h, a, smooth(0.7, 1, arrive[i]));
      pstate.aim = pstate.dir + Math.sin(time * 0.6 + i * 2) * 0.35 * k;
      o.v.update(pstate, dt, Math.abs(X - prev));
      if (arrive[i] < 0.9 && Math.random() < dt * 20) effects.puff(X + sx * 0.8, z, 2, '#d9b27c', 0.6, 0.8);
    }
  }

  // ---------- Ereignisse ----------
  const vehicleOf = o => !o ? null : o.kind === 'p' ? players[o.id]?.v : enemies.get(o.id)?.v;
  function handleEvents(events, game) {
    for (const ev of events) {
      const X = ev.x !== undefined ? toX(ev.x) : 0, Z = ev.y !== undefined ? toZ(ev.y) : 0;
      switch (ev.type) {
        case 'fire': {
          const v = vehicleOf(ev.owner); v?.kick();
          const centered = v && Math.hypot(v.root.position.x - X, v.root.position.z - Z) < 0.3;
          const fwd = centered ? 0.35 : -0.4;
          effects.muzzle(X + Math.cos(ev.angle) * fwd, Z + Math.sin(ev.angle) * fwd, ev.angle);
          break;
        }
        case 'bounce': effects.spark(X, Z, 12, '#ffc870', 4.5); effects.puff(X, Z, 3, '#d9d2c4', 0.3, 1); break;
        case 'shellpop': effects.spark(X, Z, 16, '#ffd090'); effects.fireball(X, Z, 0.7, '#ffb060'); effects.puff(X, Z, 8, '#b9b4ac', 0.45); break;
        case 'shield': effects.spark(X, Z, 20, '#cfe4ff', 5); effects.ring(X, Z, 0.6, 0.2, '#cfeaff', 0.6); break;
        case 'minedrop': effects.puff(X, Z, 6, '#c9b99a', 0.3, 0.8); break;
        case 'explode': effects.explode(X, Z, ev.r ?? 2.1); shake = Math.min(1, shake + 0.8); break;
        case 'cratebreak': {
          tiles.breakCrate(ev.c, ev.r);
          if (loaded.snapshot) loaded.snapshot[ev.r * W + ev.c] = 0;
          const cx = ev.c - 12.5, cz = ev.r - 7;
          for (let i = 0; i < 12; i++) effects.chunk(cx + (Math.random() - .5) * .8, 0.2 + Math.random() * .7, cz + (Math.random() - .5) * .8, ['#8d9446', '#a99d4c', '#c8452e', '#5a4a30'][i % 4], 0.12 + Math.random() * 0.22, 0.06, 0.1, 3.5, 1.4);
          effects.puff(cx, cz, 6, '#b9a98a', 0.6); effects.fireball(cx, cz, 1.2, '#ffa050');
          break;
        }
        case 'kill': {
          const o = ev.kind === 'p' ? players[ev.id] : enemies.get(ev.id);
          const big = ev.enemyType === 'koloss';
          const color = ev.kind === 'p' ? PLAYER_COLORS[ev.id] : (o?.v.color || '#ff8844');
          if (o) { o.v.root.position.set(X, 0, Z); effects.wreck(o.v); o.v.root.visible = false; }
          effects.shatter(X, Z, color, big); effects.fireball(X, Z, big ? 6 : 2, '#ff9a40'); effects.flash(X, Z, big ? 60 : 22);
          effects.ring(X, Z, big ? 4 : 1.2, 0.3, '#ffffff'); effects.spark(X, Z, big ? 90 : 30, '#ffb040', big ? 9 : 6); effects.puff(X, Z, big ? 60 : 6, '#57504a', big ? 1.2 : 0.6, big ? 5 : 2.5);
          ground.scorch(X, Z, big ? 2.8 : 1);
          shake = Math.min(1, shake + (big ? 1 : 0.35));
          break;
        }
        case 'lifelost': shake = Math.min(1, shake + 0.2); break;
        case 'lifegain': effects.ring(CORNERS[ev.player][0] * 7, CORNERS[ev.player][1] * DEPOT_Z, 2.2, 0.8, PLAYER_COLORS[ev.player]); break;
        case 'respawn': effects.ring(X, Z, 1.4, 0.6, PLAYER_COLORS[ev.player]); effects.puff(X, Z, 18, '#e8dcc4', 0.55, 2); break;
        case 'alert': enemies.get(ev.id)?.v.alert(); break;
        case 'smoke': effects.puff(X, Z, 30, '#a8b3c2', 1.2, 4); break;
        case 'bosshit': enemies.get(ev.id)?.v.hurt(); effects.spark(X, Z, 34, '#ffc070', 7); effects.puff(X, Z, 8, '#57504a', 0.7); effects.fireball(X, Z, 1.6, '#ffa050'); shake = Math.min(1, shake + 0.2); break;
        case 'bossphase': { const o = enemies.get(ev.id); if (o) { const p = o.v.root.position; effects.ring(p.x, p.z, 6, 0.8, '#b070ff', 0.2); effects.spark(p.x, p.z, 60, '#b070ff', 9); } shake = 1; break; }
        case 'missionclear': for (const p of game.players) if (p && p.alive) { effects.ring(toX(p.x), toZ(p.y), 1.8, 0.9, PLAYER_COLORS[p.id]); effects.spark(toX(p.x), toZ(p.y), 24, PLAYER_COLORS[p.id], 5); } break;
        case 'finale': for (let i = 0; i < 16; i++) effects.puff((Math.random() - .5) * 24, (Math.random() - .5) * 13, 20, PLAYER_COLORS[i % 4], 0.5, 3); break;
      }
    }
  }

  // ---------- Bild ----------
  function render(game, dt) {
    if (disposed) return;
    const raw = dt || 1 / 60;
    dt = Math.min(0.05, Math.max(0, raw)); time += dt;
    if (mode === 'game') {
      if (game) {
        lastGame = game;
        if (game.missionIndex !== loaded.mission || game.tiles !== loaded.ref) loadMission(game);
        else if (game.tilesVersion !== loaded.version) refreshTiles(game);
        syncGame(game, dt);
      }
    } else syncIdle(dt);

    const intro = mode === 'intro';
    ground.title.visible = mode === 'lobby' || (intro && introP > 0.55);
    world.column.visible = intro && introP < 0.93;
    if (intro) lights.intro(1 - smooth(0.45, 0.95, introP));
    world.updateDepots(dt, effects);
    tiles.update(time);
    ground.update(dt, time);
    effects.update(dt, time);
    placeCamera();
    world.update(dt, time, effects, camera.position);
    scene.fog.density = lights.now.fd * Math.min(1, 62 / camera.position.length()) ** 2;   // Hochkant: weit weg, sonst milchig
    if (ground.wet) for (const u of [ground.reflMat, tiles.waterRefl]) for (let i = 0; i < 4; i++) {
      const [sx, sz] = CORNERS[i];
      u.uniforms.uLamp.value[i].set(sx * 8, 4, sz * 4);
      u.uniforms.uCol.value[i].copy(lights.now.pool).multiplyScalar(0.34);
    }
    if (tilt) {
      tilt.uniforms.uTime.value = time % 10;
      if (mode === 'game') { tilt.uniforms.uHi.value = screenY(0, 0.6, -DEPOT_Z - 1.1) + 0.01; tilt.uniforms.uLo.value = screenY(0, 0, DEPOT_Z + 1.1) - 0.01; tilt.uniforms.uBlur.value = 1; }
      else { tilt.uniforms.uHi.value = intro ? lerp(0.72, 0.8, introP) : 0.8; tilt.uniforms.uLo.value = 0.16; tilt.uniforms.uBlur.value = 0.85; }
    }
    shake *= Math.exp(-dt * 7);
    const amp = reduced ? 0 : shake * 0.16;
    let ox = 0, oy = 0, oz = 0;
    if (amp > 0.002) { ox = Math.sin(time * 83) * amp; oy = Math.sin(time * 97 + 1) * amp * 0.6; oz = Math.cos(time * 71) * amp; camera.position.x += ox; camera.position.y += oy; camera.position.z += oz; camera.updateMatrixWorld(); }
    composer.render();
    if (amp > 0.002) { camera.position.x -= ox; camera.position.y -= oy; camera.position.z -= oz; camera.updateMatrixWorld(); }

    // automatische Qualität: Bildzeit mitteln
    if (quality === 'auto' && raw < 0.25) {
      frameAcc += raw; if (++frameN >= 90) {
        const avg = frameAcc / frameN; frameAcc = frameN = 0;
        if (avg > 0.0215 && level < 3) { level++; applyQuality(); }
      }
    }
  }

  function loadMission(game) {
    loaded.mission = game.missionIndex; loaded.ref = game.tiles; loaded.version = game.tilesVersion; loaded.snapshot = Uint8Array.from(game.tiles);
    lastGame = game;
    effects.clear();
    for (const id of [...enemies.keys()]) dropEnemy(id);
    for (const o of players) if (o) { o.x = null; o.v.root.scale.setScalar(1.26); }
    const mi = game.missionIndex;
    const a = game.act ?? game.missions?.[mi]?.act ?? Math.min(3, Math.floor(mi / 5));
    setTerrain(a, mi);
    tiles.load(game.tiles, mi + 1, a);
    for (let i = 0; i < 4; i++) { const p = game.players[i]; world.setDepot(i, p ? p.lives : 0, p ? p.maxLives : game.settings.lives, !!p, true); }
  }

  function showLobbyArena() {
    loaded.mission = -1; loaded.ref = null; lastGame = null;
    effects.clear(); setTerrain(0, 0); tiles.load(new Uint8Array(W * H), 1, 0);
    for (let i = 0; i < 4; i++) world.setDepot(i, lobby.lives, lobby.lives, !!lobby.seats[i], true);
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

  const fontURL = f => new URL('../vendor/fonts/' + f, import.meta.url).href;
  (async () => {
    try {
      const face = new FontFace('Saira Stencil One', `url(${fontURL('saira-stencil-one-latin-400-normal.woff2')})`);
      document.fonts.add(await face.load());
      await document.fonts.load('200px "Saira Stencil One"');
    } catch { /* Ersatzschrift */ }
    if (disposed) return;
    ground.drawTitle();
    if (act === 1) ground.repaint();          // Kai-Beschriftung mit richtiger Schrift
  })();

  showLobbyArena();
  resize();

  return {
    resize,
    setMode(m) {
      if (m === mode) return;
      const was = mode; mode = m;
      if (m !== 'game' && was === 'game') showLobbyArena();
      if (m === 'game') loaded.mission = -1;
      if (m !== 'intro' && was === 'intro') lights.set(0, 0);
      arrive.fill(0); shake = 0; placeCamera();
    },
    setIntro(p) { introP = clamp(p, 0, 1); if (mode === 'intro') placeCamera(); },
    setLobby(o) { lobby = { seats: o.seats ?? lobby.seats, lives: o.lives ?? lobby.lives }; },
    loadMission, handleEvents, render,
    screenToField(cx, cy) {
      const r = canvas.getBoundingClientRect();
      ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, hit)) return { x: W / 2, y: H / 2 };
      return { x: hit.x + W / 2, y: hit.z + H / 2 };
    },
    cornerScreen(i) {
      const r = canvas.getBoundingClientRect();
      pv.set(CORNERS[i][0] * DEPOT_OUT, 0, CORNERS[i][1] * DEPOT_Z).project(camera);
      return { x: r.left + (pv.x + 1) / 2 * r.width, y: r.top + (1 - pv.y) / 2 * r.height };
    },
    setReducedMotion(b) { reduced = !!b; },
    setQuality(q) { quality = q; level = 0; frameAcc = frameN = 0; applyQuality(); placeCamera(); },
    dispose() {
      disposed = true;
      effects.clear();
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
      lights.key.shadow.map?.dispose();
      scene.environment?.dispose();
      composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); bloom.dispose(); renderer.dispose();
    },
  };
}
