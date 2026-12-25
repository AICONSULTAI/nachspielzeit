// Klötze: Holzwürfel, hohe Doppelklötze und Kork – je Art ein InstancedMesh.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, grain, rbox } from './util.js';

// Atlas: links Hirnholz bzw. Deckfläche, rechts Seite
function woodAtlas(seed) {
  const c = canvas(512, 256), x = c.getContext('2d'), r = rng(seed);
  x.fillStyle = '#b9814a'; x.fillRect(0, 0, 512, 256);
  x.save(); x.beginPath(); x.rect(0, 0, 256, 256); x.clip();
  x.fillStyle = '#cc955a'; x.fillRect(0, 0, 256, 256);
  const cx = 70 + r() * 110, cy = 70 + r() * 110;
  for (let d = 8; d < 270; d += 10 + r() * 14) {
    x.strokeStyle = `rgba(128,74,28,${0.28 + r() * 0.3})`; x.lineWidth = 2 + r() * 4;
    x.beginPath();
    for (let a = 0; a <= 6.3; a += 0.15) {
      const k = d * (1 + Math.sin(a * 3 + d * 0.05) * 0.035 + Math.sin(a * 2 + seed) * 0.04);
      const X = cx + Math.cos(a) * k, Y = cy + Math.sin(a) * k * 0.9;
      a ? x.lineTo(X, Y) : x.moveTo(X, Y);
    }
    x.stroke();
  }
  // helle Fase rund um die Deckfläche
  x.strokeStyle = 'rgba(255,226,176,.6)'; x.lineWidth = 14; x.strokeRect(5, 5, 246, 246);
  x.restore();
  grain(x, r, 256, 0, 256, 256, { dark: '112,62,20', light: '246,200,138', lines: 46, knot: 0.7 });
  return canvasTex(c);
}

function corkAtlas() {
  const c = canvas(512, 256), x = c.getContext('2d'), r = rng(97);
  x.fillStyle = '#e6c08a'; x.fillRect(0, 0, 512, 256);
  const tones = ['rgba(116,70,32,.85)', 'rgba(150,96,48,.7)', 'rgba(247,219,170,.9)', 'rgba(190,134,76,.75)', 'rgba(84,50,24,.8)'];
  for (let i = 0; i < 2100; i++) {
    const big = i < 120;
    x.fillStyle = tones[(r() * tones.length) | 0];
    x.beginPath();
    x.ellipse(r() * 512, r() * 256, (big ? 5 : 1.6) + r() * (big ? 7 : 3.4), (big ? 3.5 : 1.3) + r() * (big ? 4 : 2.4), r() * 3.14, 0, 7);
    x.fill();
  }
  x.strokeStyle = 'rgba(255,230,188,.55)'; x.lineWidth = 10; x.strokeRect(4, 4, 248, 248);
  return canvasTex(c);
}

// Würfel mit UV aus der Lage: Deckel/Boden links im Atlas, Seiten rechts
function blockGeometry(h, radius, seg) {
  const g = rbox(0.985, h, 0.985, radius, seg);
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
  const max = W * H;
  const make = (geo, map, rough) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map, roughness: rough, envMapIntensity: 0.45 }), max);
    m.castShadow = m.receiveShadow = true; m.count = 0; m.frustumCulled = false;
    m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return m;
  };
  const cube = blockGeometry(0.9, 0.07, 1);
  const woodA = make(cube, woodAtlas(3), 0.55), woodB = make(cube, woodAtlas(8), 0.55);
  const tallLow = make(blockGeometry(0.86, 0.065, 1), woodAtlas(5), 0.55);
  const tallTop = make(blockGeometry(0.84, 0.07, 1), woodAtlas(14), 0.55);
  const cork = make(blockGeometry(0.9, 0.13, 2), corkAtlas(), 0.92);

  const tmp = new THREE.Object3D(), col = new THREE.Color();
  let corkAt = new Map();                                   // Kachel -> Instanz

  function add(mesh, c, row, y, turn, tone) {
    const i = mesh.count++;
    tmp.position.set(c - W / 2 + 0.5, y, row - H / 2 + 0.5); tmp.rotation.set(0, turn, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
    mesh.setMatrixAt(i, tmp.matrix); mesh.setColorAt(i, col.setRGB(tone, tone * (0.985 + (tone - 1) * 0.2), tone * 0.97));
    return i;
  }
  const flush = m => { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; };

  return {
    load(tiles, seed = 1) {
      const all = [woodA, woodB, tallLow, tallTop, cork];
      for (const m of all) m.count = 0;
      corkAt = new Map();
      const r = rng(seed * 131 + 5);
      for (let row = 0; row < H; row++) for (let c = 0; c < W; c++) {
        const t = tiles[row * W + c], turn = ((r() * 4) | 0) * Math.PI / 2, tone = 0.9 + r() * 0.18;
        if (t === 1) add(r() < 0.5 ? woodA : woodB, c, row, 0, turn, tone);
        if (t === 2) corkAt.set(row * W + c, add(cork, c, row, 0, turn, 0.96 + r() * 0.09));
        if (t === 4) { add(tallLow, c, row, 0, turn, tone * 0.93); add(tallTop, c, row, 0.865, turn + (r() - 0.5) * 0.07, 1.12 + r() * 0.06); }
      }
      all.forEach(flush);
    },
    // nur diese eine Korkkachel abbauen: die letzte Instanz rückt nach
    breakCork(c, row) {
      const key = row * W + c, i = corkAt.get(key);
      if (i === undefined) return false;
      corkAt.delete(key);
      const last = --cork.count;
      if (i !== last) {
        cork.getMatrixAt(last, tmp.matrix); cork.setMatrixAt(i, tmp.matrix);
        cork.getColorAt(last, col); cork.setColorAt(i, col);
        for (const [k, v] of corkAt) if (v === last) { corkAt.set(k, i); break; }
      }
      flush(cork);
      return true;
    },
  };
}
