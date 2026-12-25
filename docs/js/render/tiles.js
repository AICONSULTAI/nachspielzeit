// Klötze: gestapelte Lagen aus Holz oder Kork, je Art und Lagenhöhe ein InstancedMesh.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, grain, rbox } from './util.js';

// Fugen oben und unten an der Seite, damit man die Lagen zählen kann
function joints(x) {
  x.fillStyle = 'rgba(40,22,6,.55)'; x.fillRect(256, 0, 256, 9); x.fillRect(256, 247, 256, 9);
  x.fillStyle = 'rgba(255,232,180,.22)'; x.fillRect(256, 9, 256, 7);
}

// Atlas: links Hirnholz als Deckfläche, rechts die deutlich dunklere Seite
function woodAtlas(seed) {
  const c = canvas(512, 256), x = c.getContext('2d'), r = rng(seed);
  x.save(); x.beginPath(); x.rect(0, 0, 256, 256); x.clip();
  x.fillStyle = '#e7bd72'; x.fillRect(0, 0, 256, 256);
  const cx = 70 + r() * 110, cy = 70 + r() * 110;
  for (let d = 10; d < 270; d += 13 + r() * 15) {
    x.strokeStyle = `rgba(160,110,38,${0.22 + r() * 0.26})`; x.lineWidth = 2 + r() * 3.5;
    x.beginPath();
    for (let a = 0; a <= 6.3; a += 0.15) {
      const k = d * (1 + Math.sin(a * 3 + d * 0.05) * 0.035 + Math.sin(a * 2 + seed) * 0.04);
      const X = cx + Math.cos(a) * k, Y = cy + Math.sin(a) * k * 0.9;
      a ? x.lineTo(X, Y) : x.moveTo(X, Y);
    }
    x.stroke();
  }
  x.strokeStyle = 'rgba(255,240,190,.75)'; x.lineWidth = 14; x.strokeRect(5, 5, 246, 246);
  x.restore();
  x.fillStyle = '#a56c38'; x.fillRect(256, 0, 256, 256);
  grain(x, r, 256, 0, 256, 256, { dark: '60,30,8', light: '214,160,98', lines: 40, knot: 0.6 });
  joints(x);
  return canvasTex(c);
}

function corkAtlas() {
  const c = canvas(512, 256), x = c.getContext('2d'), r = rng(97);
  x.fillStyle = '#ddc6a2'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#9c8062'; x.fillRect(256, 0, 256, 256);
  const tones = ['rgba(108,76,46,.85)', 'rgba(146,108,70,.7)', 'rgba(248,232,204,.9)', 'rgba(178,140,96,.75)', 'rgba(74,52,32,.75)'];
  for (let i = 0; i < 2100; i++) {
    const big = i < 120;
    x.fillStyle = tones[(r() * tones.length) | 0];
    x.beginPath();
    x.ellipse(r() * 512, r() * 256, (big ? 5 : 1.6) + r() * (big ? 7 : 3.4), (big ? 3.5 : 1.3) + r() * (big ? 4 : 2.4), r() * 3.14, 0, 7);
    x.fill();
  }
  x.strokeStyle = 'rgba(255,238,212,.65)'; x.lineWidth = 10; x.strokeRect(4, 4, 248, 248);
  joints(x);
  return canvasTex(c);
}

// Würfel mit UV aus der Lage: Deckel/Boden links im Atlas, Seiten rechts
function blockGeometry(h, radius, seg) {
  const g = rbox(0.99, h, 0.99, radius, seg);
  const P = g.attributes.position, uv = g.attributes.uv;
  const perFace = P.count / 6;
  for (let i = 0; i < P.count; i++) {
    const face = Math.floor(i / perFace), x = P.getX(i), y = P.getY(i) / h, z = P.getZ(i);
    let u, v;
    if (face === 2 || face === 3) { u = x + 0.5; v = z + 0.5; u *= 0.5; }
    else { u = 0.5 + ((face < 2 ? z : x) + 0.5) * 0.5; v = y + 0.5; }
    uv.setXY(i, u, v);
  }
  g.clearGroups();
  g.translate(0, h / 2, 0);
  return g;
}

export function createTiles(scene) {
  const max = W * H * 5;
  const make = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.castShadow = m.receiveShadow = true; m.count = 0; m.frustumCulled = false;
    m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return m;
  };
  const material = (map, rough) => new THREE.MeshStandardMaterial({ map, roughness: rough, envMapIntensity: 0.45 });
  const woodMat = material(woodAtlas(3), 0.55), corkMat = material(corkAtlas(), 0.92);
  // [ganze Lage, halbe Lage] je Art
  const wood = [make(blockGeometry(1, 0.06, 1), woodMat, max), make(blockGeometry(0.5, 0.05, 1), woodMat, W * H)];
  const cork = [make(blockGeometry(1, 0.11, 1), corkMat, max), make(blockGeometry(0.5, 0.09, 1), corkMat, W * H)];
  const all = [...wood, ...cork];

  const tmp = new THREE.Object3D(), col = new THREE.Color();
  let map = new Uint8Array(W * H), high = null, seed = 1;

  function add(mesh, k, y, turn, tone) {
    const i = mesh.count++;
    tmp.position.set(k % W - W / 2 + 0.5, y, Math.floor(k / W) - H / 2 + 0.5); tmp.rotation.set(0, turn, 0); tmp.updateMatrix();
    mesh.setMatrixAt(i, tmp.matrix); mesh.setColorAt(i, col.setRGB(tone, tone, tone));
  }

  // Höhe der Kachel in halben Klötzen; ohne Angabe anderthalb Klötze
  const halves = (tiles, hs, k) => {
    const t = tiles[k];
    if (t !== 1 && t !== 2 && t !== 4) return 0;
    return Math.min(9, hs?.[k] || (t === 4 ? 4 : 3));
  };

  function fill() {
    for (const m of all) m.count = 0;
    for (let k = 0; k < W * H; k++) {
      const n = halves(map, high, k);
      if (!n) continue;
      const set = map[k] === 2 ? cork : wood, r = rng(seed * 131 + k * 17 + 5);     // gleiche Kachel, gleiches Aussehen
      for (let l = 0; l < n >> 1; l++) add(set[0], k, l, ((r() * 4) | 0) * Math.PI / 2, 0.92 + r() * 0.14);
      if (n & 1) add(set[1], k, n >> 1, ((r() * 4) | 0) * Math.PI / 2, 0.94 + r() * 0.12);
    }
    for (const m of all) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  return {
    halves,
    load(tiles, s = 1, hs = null) { map = Uint8Array.from(tiles); high = hs ? Uint8Array.from(hs) : null; seed = s; fill(); },
    // nur diese eine Korkkachel abbauen; alle anderen behalten Drehung und Ton
    breakCork(c, row) {
      const k = row * W + c;
      if (map[k] !== 2) return false;
      map[k] = 0; fill();
      return true;
    },
  };
}
