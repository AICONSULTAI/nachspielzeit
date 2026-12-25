// Kettenreaktion – 3D-Darstellung (Three.js r170). Öffentliche API siehe notizen/SPEC.md.
import * as THREE from 'three';
import { createBoard } from './render/board.js';
import { createTiles } from './render/tiles.js';
import { createTankKit, TANK_SCALE } from './render/tanks.js';
import { createEffects } from './render/effects.js';
import { createLights } from './render/lights.js';
import { createGameCamera, frame, screenUp } from './render/camera.js';
import { W, H, toX, toZ, PLAYER_COLORS, TYPE_COLORS, clamp, lerp } from './render/util.js';
import { createGame } from './sim.js';

const PI = Math.PI, DEG = PI / 180;
const LOBBY_Z = 2.5, LOBBY_SCALE = 1.9;
// Stufen für das automatische Herunterschalten
const LEVELS = [{ pr: 2, sh: 2048 }, { pr: 1.5, sh: 2048 }, { pr: 1.25, sh: 1024 }, { pr: 1, sh: 1024 }, { pr: 0.75, sh: 512 }];

// Das Brett von Einsatz 1 ohne Panzer, für die Aufstellung
function lobbyTiles() {
  try {
    const g = createGame({ seats: [{ bot: false }, null, null, null], lives: 3, friendlyFire: true, startMission: 0, seed: 1 });
    if (g.tiles?.length === W * H) {
      // die Bahn der anrollenden Panzer bleibt frei, sonst verdecken Klötze die Plätze
      for (let r = 8; r < H - 1; r++) for (let c = 4; c < W - 4; c++) g.tiles[r * W + c] = 0;
      return g.tiles;
    }
  } catch { /* leeres Brett tut es auch */ }
  return new Uint8Array(W * H);
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bd8f5d');
  // Spiel orthografisch, Aufstellung mit etwas Perspektive
  const gameCam = createGameCamera(), lobbyCam = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 600);
  let camera = lobbyCam, peak = 0;

  const lights = createLights(scene, renderer);
  const board = createBoard(scene);
  const tiles = createTiles(scene);
  const kit = createTankKit(scene);
  const effects = createEffects(scene);

  const insets = { top: 8, bottom: 8, left: 0, right: 0 };                              // Pixel, die Leiste und Knöpfe brauchen
  let mode = 'lobby', lobby = { seats: [null, null, null, null] }, rowY = null;   // rowY: Pixelhöhe der Panzerreihe in der Aufstellung
  let time = 0, width = 1280, height = 720, reduced = false, quality = 'auto', level = 0, disposed = false;
  let frameAcc = 0, frameN = 0, shake = 0, lastGame = null, vanished = new Set();
  const loaded = { mission: -1, ref: null, version: undefined, snapshot: null };
  const players = [null, null, null, null], enemies = new Map(), arrive = [0, 0, 0, 0], pointers = [null, null, null, null];

  // ---------- Qualität und Kamera ----------
  function applyQuality() {
    const Q = quality === 'high' ? LEVELS[0] : quality === 'low' ? LEVELS[3] : LEVELS[level];
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, Q.pr));
    renderer.setSize(width, height, false);
    lights.setShadow(Q.sh);
  }
  function resize() {
    width = Math.max(2, canvas.clientWidth || canvas.width); height = Math.max(2, canvas.clientHeight || canvas.height);
    applyQuality(); placeCamera();
  }

  const v3 = new THREE.Vector3();
  function placeCamera() {
    if (mode === 'game') { camera = gameCam; frame(gameCam, width, height, insets, peak); return; }
    camera = lobbyCam;
    const aspect = width / height;
    camera.clearViewOffset();
    // Aufstellung: flacher, langsam schwenkend; die Panzerreihe liegt knapp über der Bildmitte
    const yaw = reduced ? 0 : Math.sin(time * 0.11) * 5 * DEG, pitch = 36 * DEG, fov = 30;
    const th = Math.tan(fov * DEG / 2);
    const need = aspect < 1 ? 12.6 : Math.max(31, 18.5 * aspect);        // sichtbare Breite bei der Reihe
    const dist = Math.max(need / (2 * th * aspect), 30);
    v3.set(0, 0.4, LOBBY_Z);
    camera.fov = fov; camera.aspect = aspect;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(v3);
    camera.lookAt(v3);
    camera.setViewOffset(width, height, 0, rowY === null ? height * (aspect < 1 ? 0.07 : 0.045) : height / 2 - rowY, width, height);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  // ---------- Panzer ----------
  function dropEnemy(id) { const e = enemies.get(id); if (e) { e.v.dispose(); enemies.delete(id); } }
  function playerVehicle(i) {
    if (!players[i]) { const v = kit.player(i); v.root.visible = false; scene.add(v.root); players[i] = { v, x: null, y: 0, trail: 0 }; }
    return players[i];
  }
  function drive(o, s, dt) {
    let dx = o.x === null ? 0 : s.x - o.x, dy = o.x === null ? 0 : s.y - o.y, moved = Math.hypot(dx, dy);
    if (moved > 1.5) moved = 0;
    o.x = s.x; o.y = s.y;
    o.v.root.position.set(toX(s.x), 0, toZ(s.y));
    o.trail += moved;
    if (o.trail > 0.19) { o.trail %= 0.19; board.stamp(s.x, s.y, s.dir ?? 0); }
    o.v.update(s, dt, moved, dx * Math.cos(s.dir) + dy * Math.sin(s.dir) < -1e-6 ? -1 : 1);
  }

  function hidden(game, e) {
    if (e.type !== 'weiss') return false;
    if (game.phase === 'briefing') return false;
    if (game.phase !== 'play') return false;
    return vanished.has(e.id) || game.phaseT > 0.5;
  }

  const aims = [];
  function syncGame(game, dt) {
    aims.length = 0;
    const aiming = game.phase === 'play' || game.phase === 'briefing';
    for (let i = 0; i < 4; i++) {
      const p = game.players[i];
      if (!p) { if (players[i]) players[i].v.root.visible = false; continue; }
      const o = playerVehicle(i);
      o.v.root.visible = !!p.alive;
      if (!p.alive) { o.x = null; continue; }
      o.v.root.scale.setScalar(TANK_SCALE);
      drive(o, p, dt);
      const t = pointers[i];
      if (t && aiming) aims.push({ seat: i, strong: t.strong, x: toX(p.x), z: toZ(p.y), tx: toX(t.x), tz: toZ(t.y) });
    }
    const seen = new Set();
    for (const e of game.enemies) {
      let o = enemies.get(e.id);
      if (o && o.type !== e.type) { dropEnemy(e.id); o = null; }
      if (!o) { if (!e.alive) continue; o = { v: kit.enemy(e.type), type: e.type, x: null, y: 0, trail: 0 }; scene.add(o.v.root); enemies.set(e.id, o); }
      seen.add(e.id);
      o.v.root.visible = !!e.alive;
      if (!e.alive) continue;
      drive(o, e, dt);                                  // auch unsichtbar: die Spur bleibt
      o.v.root.visible = !hidden(game, e);
    }
    for (const id of [...enemies.keys()]) if (!seen.has(id)) dropEnemy(id);
    effects.syncShells(game.shells, dt, game.players);
    effects.syncMines(game.mines, dt);
    effects.syncBox(game.box);
    effects.syncAim(aims, dt);
  }

  // Aufstellung: besetzte Plätze rollen von hinten auf ihren Platz
  function syncLobby(dt) {
    for (const id of [...enemies.keys()]) dropEnemy(id);
    effects.syncShells([], dt); effects.syncMines([], dt); effects.syncBox(null); effects.syncAim([], dt);
    const taken = [0, 1, 2, 3].filter(i => lobby.seats[i]);
    const gap = width < height ? 2.7 : 3.6;
    for (let i = 0; i < 4; i++) {
      if (!lobby.seats[i]) { if (players[i]) players[i].v.root.visible = false; arrive[i] = 0; continue; }
      const o = playerVehicle(i);
      const slot = (taken.indexOf(i) - (taken.length - 1) / 2) * gap;
      if (arrive[i] === 0) o.x = null;
      arrive[i] = reduced ? 1 : Math.min(1, arrive[i] + dt / 2.2);
      const k = 1 - (1 - arrive[i]) ** 3;
      const X = o.x === null ? slot : lerp(o.x, slot, Math.min(1, dt * 5));      // Nachbarn rücken sanft
      const Z = LOBBY_Z - (1 - k) * 2.6;
      const prevZ = o.z ?? Z, moved = o.x === null ? 0 : Math.hypot(X - o.x, Z - prevZ);
      o.x = X; o.z = Z;
      o.v.root.visible = true;
      o.v.root.position.set(X, 0, Z);
      o.v.root.scale.setScalar(LOBBY_SCALE * Math.min(1, 0.4 + arrive[i] * 3));
      const dir = PI / 2 - 0.42;                                       // schräg zum Betrachter
      const aim = PI / 2 - 0.15 + (reduced ? 0 : Math.sin(time * 0.6 + i * 2.1) * 0.4);
      o.v.update({ dir, aim }, dt, moved / LOBBY_SCALE);
    }
  }

  // ---------- Ereignisse ----------
  const vehicleOf = o => !o ? null : o.kind === 'p' ? players[o.id]?.v : enemies.get(o.id)?.v;
  function handleEvents(events, game) {
    for (const ev of events) {
      const X = ev.x !== undefined ? toX(ev.x) : 0, Z = ev.y !== undefined ? toZ(ev.y) : 0;
      switch (ev.type) {
        case 'fire': {
          vehicleOf(ev.owner)?.kick();
          // Feuer an der Mündung, auch wenn das Ereignis in der Panzermitte liegt
          const s = ev.owner && (ev.owner.kind === 'p' ? game?.players[ev.owner.id] : game?.enemies.find(e => e.id === ev.owner.id));
          const c = Math.cos(ev.angle), sn = Math.sin(ev.angle);
          const from = s ? Math.max(0, 0.72 - Math.hypot(ev.x - s.x, ev.y - s.y)) : 0;
          effects.muzzle(X + c * from, Z + sn * from, ev.angle);
          break;
        }
        case 'bounce': effects.bounce(X, Z); break;
        case 'shellpop': effects.pop(X, Z); break;
        case 'minedrop': effects.puff(X, Z, 6, 0.4); break;
        case 'boxtake': effects.take(X, Z, ev.rocket); break;
        case 'explode': effects.explode(X, Z, ev.r ?? 1.5); shake = Math.min(1, shake + 0.8); break;
        case 'corkbreak': {
          tiles.breakCork(ev.c, ev.r);
          if (loaded.snapshot) { loaded.snapshot[ev.r * W + ev.c] = 0; board.paint(loaded.snapshot); }
          effects.corkBreak(toX(ev.c + 0.5), toZ(ev.r + 0.5));
          break;
        }
        case 'kill': {
          const player = ev.kind === 'p';
          const color = player ? PLAYER_COLORS[ev.id] : TYPE_COLORS[ev.enemyType] || enemies.get(ev.id)?.v.color || TYPE_COLORS.braun;
          const o = player ? players[ev.id] : enemies.get(ev.id);
          if (o) o.v.root.visible = false;
          effects.destroy(X, Z, color);
          effects.mark(X, Z, color, player);
          shake = Math.min(1, shake + 0.35);
          break;
        }
        case 'vanish': vanished.add(ev.id); effects.puff(X, Z, 16, 0.9); break;
        case 'missionclear': for (const p of game.players) if (p && p.alive) effects.cheer(toX(p.x), toZ(p.y), PLAYER_COLORS[p.id]); break;
      }
    }
  }

  // ---------- Laden ----------
  function loadMission(game) {
    const keep = !!game.retry;
    loaded.mission = game.missionIndex; loaded.ref = game.tiles; loaded.version = game.tilesVersion; loaded.snapshot = Uint8Array.from(game.tiles);
    lastGame = game; vanished = new Set();
    effects.clear(keep);
    board.clearTracks();
    for (const id of [...enemies.keys()]) dropEnemy(id);
    for (const o of players) if (o) { o.x = null; o.trail = 0; }
    tiles.load(game.tiles, game.missionIndex + 1, game.high);
    board.paint(game.tiles);
    // hohe Stapel hinten dürfen nicht oben aus dem freien Bereich ragen
    peak = 0;
    for (let k = 0; k < W * H; k++) {
      const n = tiles.halves(game.tiles, game.high, k);
      if (n) peak = Math.max(peak, screenUp(Math.floor(k / W) - H / 2, n / 2));
    }
    if (mode === 'game') placeCamera();
  }

  // Kork weg? Dann nur diesen abbauen, sonst alles neu.
  function refreshTiles(game) {
    loaded.version = game.tilesVersion;
    let changed = false;
    for (let k = 0; k < game.tiles.length; k++) {
      const was = loaded.snapshot[k], is = game.tiles[k];
      if (was === is) continue;
      if (was !== 2 || is !== 0) { tiles.load(game.tiles, game.missionIndex + 1, game.high); loaded.snapshot.set(game.tiles); changed = true; break; }
      tiles.breakCork(k % W, Math.floor(k / W));
      loaded.snapshot[k] = 0; changed = true;
    }
    if (changed) board.paint(loaded.snapshot);
  }

  function showLobbyBoard() {
    loaded.mission = -1; loaded.ref = null; lastGame = null;
    const t = lobbyTiles();
    effects.clear(false); board.clearTracks(); tiles.load(t, 1, new Uint8Array(W * H).fill(2)); board.paint(t);
    for (const o of players) if (o) { o.x = null; o.z = undefined; }
  }

  // ---------- Bild ----------
  const list = [];
  function render(game, dt) {
    if (disposed) return;
    const raw = dt ?? 1 / 60;
    dt = clamp(raw, 0, 0.05); time += dt;
    if (mode === 'game') {
      if (game) {
        if (game.missionIndex !== loaded.mission || game.tiles !== loaded.ref) loadMission(game);
        else if (game.tilesVersion !== loaded.version) refreshTiles(game);
        lastGame = game;
        syncGame(game, dt);
      }
    } else { syncLobby(dt); placeCamera(); }

    list.length = 0;
    for (const o of players) if (o) list.push(o.v);
    for (const o of enemies.values()) list.push(o.v);
    kit.sync(list);
    board.update(dt);
    effects.update(dt);

    shake *= Math.exp(-dt * 7);
    const amp = reduced ? 0 : shake * 0.14;
    let ox = 0, oz = 0;
    if (amp > 0.002) { ox = Math.sin(time * 83) * amp; oz = Math.cos(time * 71) * amp; camera.position.x += ox; camera.position.z += oz; camera.updateMatrixWorld(); }
    renderer.render(scene, camera);
    if (amp > 0.002) { camera.position.x -= ox; camera.position.z -= oz; camera.updateMatrixWorld(); }

    // automatische Qualität: Bildzeit mitteln
    if (quality === 'auto' && raw > 0 && raw < 0.25) {
      frameAcc += raw;
      if (++frameN >= 90) {
        const avg = frameAcc / frameN; frameAcc = frameN = 0;
        if (avg > 0.0215 && level < LEVELS.length - 1) { level++; applyQuality(); }
      }
    }
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

  showLobbyBoard();
  resize();

  return {
    resize,
    setMode(m) {
      const next = m === 'game' ? 'game' : 'lobby';
      if (next === mode) return;
      mode = next;
      if (next === 'lobby') showLobbyBoard(); else { loaded.mission = -1; for (const o of players) if (o) { o.x = null; o.v.root.visible = false; } }
      arrive.fill(0); pointers.fill(null); shake = 0; placeCamera();
    },
    // row: Höhe in Pixeln, auf der die Panzer stehen sollen (freier Platz zwischen Titel und Karten)
    setLobby(o) { lobby = { seats: o.seats ?? lobby.seats }; if (o.row !== undefined) rowY = o.row; },
    loadMission, handleEvents, render,
    screenToField(cx, cy) {
      ndc.set(cx / width * 2 - 1, -(cy / height) * 2 + 1);   // Pixel des Bilds selbst, auch wenn die Bühne gedreht ist
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, hit)) return { x: W / 2, y: H / 2 };
      return { x: hit.x + W / 2, y: hit.z + H / 2 };
    },
    // freier Bereich in Pixeln, in den das Feld eingepasst wird
    setInsets(top, bottom, left = 0, right = 0) {
      if (insets.top === top && insets.bottom === bottom && insets.left === left && insets.right === right) return;
      Object.assign(insets, { top, bottom, left, right }); placeCamera();
    },
    // linke und rechte Kante des Spielfelds in Pixeln der Bühne
    fieldEdges() {
      const s = width / (gameCam.right - gameCam.left);
      return { left: (-W / 2 - gameCam.left) * s, right: (W / 2 - gameCam.left) * s };
    },
    setPointer(seat, p) { pointers[seat] = p ? { x: p.x, y: p.y, strong: !!p.strong } : null; },
    setReducedMotion(b) { reduced = !!b; effects.setStill(reduced); },
    setQuality(q) { quality = q; level = 0; frameAcc = frameN = 0; applyQuality(); placeCamera(); },
    // Messwerte zum Prüfen
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, level }),
    dispose() {
      disposed = true;
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.alphaMap?.dispose(); m.dispose(); } });
      effects.dispose(); lights.dispose(); renderer.dispose();
    },
  };
}
