// Das Spielbrett: Ahornparkett mit Bohrlöchern auf einem Holztisch, Rahmen aus Bauklötzen, Kettenspuren.
import * as THREE from 'three';
import { W, H, rng, canvas, canvasTex, grain, rbox } from './util.js';

const PX = 96;                       // Bildpunkte je Kachel im Boden
const TPX = 48;                      // … in der Spurenebene

// Parkett im Würfelmuster: je Feld vier Stäbe, abwechselnd längs und quer
function parquet(w, h, cell, tones, seed, line) {
  const c = canvas(w, h), x = c.getContext('2d'), r = rng(seed);
  for (let row = 0; row * cell < h; row++) for (let col = 0; col * cell < w; col++) {
    const turn = (row + col) % 2, b = cell / 4;
    x.save(); x.translate(col * cell + cell / 2, row * cell + cell / 2); x.rotate(turn * Math.PI / 2); x.translate(-cell / 2, -cell / 2);
    for (let k = 0; k < 4; k++) {
      x.fillStyle = tones[(r() * tones.length) | 0]; x.fillRect(0, k * b, cell, b + 0.5);
      grain(x, r, 0, k * b, cell, b, { dark: '164,120,66', light: '255,246,218', lines: 6, knot: 0.03 });
      x.fillStyle = line; x.fillRect(0, k * b, cell, 1.5);
    }
    x.fillStyle = line; x.fillRect(0, 0, 1.5, cell);
    x.restore();
  }
  return c;
}

function drillHole(x, cx, cy, rad) {
  // heller, leicht gefaster Rand
  x.fillStyle = 'rgba(122,80,36,.35)'; x.beginPath(); x.arc(cx, cy, rad + 8, 0, 7); x.fill();
  x.fillStyle = '#f7e6c0'; x.beginPath(); x.arc(cx, cy, rad + 6, 0, 7); x.fill();
  x.save(); x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.clip();
  x.fillStyle = '#1d1109'; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  // hintere Lochwand: man schaut schräg hinein
  const g = x.createLinearGradient(0, cy - rad, 0, cy + rad * 0.2);
  g.addColorStop(0, '#b98a52'); g.addColorStop(0.45, '#6f4826'); g.addColorStop(1, '#1d1109');
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.ellipse(cx, cy + rad * 0.42, rad * 0.98, rad * 0.86, 0, 0, 7, true); x.fill('evenodd');
  const s = x.createRadialGradient(cx, cy + rad * 0.35, rad * 0.2, cx, cy + rad * 0.2, rad * 1.1);
  s.addColorStop(0, 'rgba(0,0,0,.65)'); s.addColorStop(0.7, 'rgba(0,0,0,0)');
  x.fillStyle = s; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  x.restore();
  x.strokeStyle = 'rgba(90,54,22,.7)'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.stroke();
}

// ruhige Maserung in fast Weiß, die Holzart kommt aus der Instanzfarbe
function paleGrain() {
  const c = canvas(256, 256), x = c.getContext('2d'), r = rng(23);
  x.fillStyle = '#f2ece2'; x.fillRect(0, 0, 256, 256);
  grain(x, r, 0, 0, 256, 256, { dark: '110,80,50', light: '255,255,255', lines: 30, knot: 0.6 });
  return canvasTex(c);
}

// Dreiecks- und Halbrundklotz, Grundfläche 1 x 1, Höhe 1, stehen auf y = 0
function prism(shape) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.94, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelOffset: -0.03, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -0.47); g.clearGroups();
  return g;
}
function shapes() {
  const tri = new THREE.Shape(); tri.moveTo(-0.5, 0); tri.lineTo(0.5, 0); tri.lineTo(0, 1); tri.closePath();
  const arc = new THREE.Shape(); arc.moveTo(-0.5, 0); arc.lineTo(0.5, 0); arc.absarc(0, 0, 0.5, 0, Math.PI, false); arc.closePath();
  const box = rbox(1, 1, 1, 0.05, 1); box.clearGroups(); box.translate(0, 0.5, 0);
  return { box, tri: prism(tri), arc: prism(arc) };
}

const TONES = ['#f0d296', '#d7a362', '#98663c', '#bd6c48'];          // hell, mittel, dunkel, rötlich

// Eigene Anordnung aus gewürfelten Längen; vorne flach und mit Abstand, damit Zeile 16 frei bleibt
function frameBlocks() {
  const r = rng(71), out = [];
  let last = -1;
  const tone = () => { let t; do t = (r() * 4) | 0; while (t === last); return last = t; };
  const put = (shape, x, z, sx, sy, sz, ry = 0) => out.push({ shape, x, z, sx, sy, sz, ry, tone: tone() });
  const run = (from, to, place) => {
    for (let a = from; a < to - 0.01;) {
      let len = 0.9 + r() * 2.1;
      if (to - a - len < 0.9) len = to - a;
      place(a + len / 2, len - 0.05);
      a += len;
    }
  };
  const big = (i, x, z, side) => {
    if (i % 5 === 2) put('tri', x, z, 1.7, 0.95, 0.85, side);
    else if (i % 5 === 4) put('arc', x, z, 1.7, 1.5, 0.85, side);
    else return false;
    return true;
  };
  let n = 0;
  run(-W / 2 - 1, W / 2 + 1, (x, len) => { const z = -H / 2 - 0.52; if (len < 1.5 || !big(n++, x, z, 0)) put('box', x, z, len, 0.55 + r() * 0.45, 0.9); });
  for (const s of [-1, 1]) run(-H / 2, H / 2, (z, len) => { const x = s * (W / 2 + 0.52); if (len < 1.5 || !big(n++, x, z, Math.PI / 2)) put('box', x, z, 0.9, 0.45 + r() * 0.45, len); });
  run(-W / 2 - 1, W / 2 + 1, (x, len) => put('box', x, H / 2 + 0.68, len, 0.16 + r() * 0.07, 0.78));
  // weiter draußen liegen lose Klötze auf dem Tisch, damit nirgends leere Fläche bleibt
  for (let gx = -30; gx <= 30; gx += 3.4) for (let gz = -30; gz <= 30; gz += 3.4) {
    const x = gx + (r() - 0.5) * 2, z = gz + (r() - 0.5) * 2;
    if ((Math.abs(x) < W / 2 + 2.6 && Math.abs(z) < H / 2 + 3) || r() < 0.55) continue;
    const k = r(), shape = k < 0.7 ? 'box' : k < 0.85 ? 'tri' : 'arc';
    put(shape, x, z, 1 + r() * 1.4, shape === 'box' ? 0.5 + r() * 0.6 : 0.9, 0.85, r() * 3.14);
  }
  return out;
}

function buildFrame(group) {
  const geos = shapes(), list = frameBlocks(), tmp = new THREE.Object3D(), col = new THREE.Color();
  const mat = new THREE.MeshStandardMaterial({ map: paleGrain(), roughness: 0.55, envMapIntensity: 0.4 });
  for (const key of Object.keys(geos)) {
    const mine = list.filter(b => b.shape === key);
    const m = new THREE.InstancedMesh(geos[key], mat, mine.length);
    mine.forEach((b, i) => {
      // Halbrund ist nur halb so hoch wie seine Skala
      tmp.position.set(b.x, 0, b.z); tmp.rotation.set(0, b.ry, 0);
      const turned = key !== 'box' && b.ry === Math.PI / 2;
      tmp.scale.set(b.sx, b.sy, turned ? 0.9 : b.sz); tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix); m.setColorAt(i, col.set(TONES[b.tone]));
    });
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);
  }
  // weicher Kontaktschatten unter jedem Klotz
  const soft = canvas(128, 128), x = soft.getContext('2d');
  x.shadowColor = '#fff'; x.shadowBlur = 18; x.shadowOffsetX = 200; x.fillStyle = '#fff'; x.fillRect(22 - 200, 22, 84, 84);
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#3f2408', alphaMap: canvasTex(soft, { srgb: false }), transparent: true, opacity: 0.45, depthWrite: false }), list.length);
  list.forEach((b, i) => {
    tmp.position.set(b.x + 0.08, -0.008, b.z + 0.05); tmp.rotation.set(0, b.ry, 0);
    tmp.scale.set(b.sx, 1, b.shape === 'box' ? b.sz : 0.9); tmp.updateMatrix(); shade.setMatrixAt(i, tmp.matrix);
  });
  shade.frustumCulled = false; group.add(shade);
}

export function createBoard(scene) {
  const group = new THREE.Group(); scene.add(group);

  // ---------- Boden ----------
  const base = parquet(W * PX, H * PX, PX * 2, ['#eedab0', '#ebd5a9', '#f0ddb5', '#e9d2a5'], 11, 'rgba(140,92,42,.2)'), floorCanvas = canvas(base.width, base.height), fx = floorCanvas.getContext('2d');
  const floorTex = canvasTex(floorCanvas);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62, envMapIntensity: 0.35 }));
  floor.receiveShadow = true; group.add(floor);

  // Löcher und weicher Schatten rund um die Klötze werden in die Dielen gemalt
  function paint(tiles) {
    fx.drawImage(base, 0, 0);
    fx.save();
    fx.shadowColor = 'rgba(92,52,16,.7)'; fx.shadowBlur = PX * 0.34; fx.shadowOffsetX = floorCanvas.width * 2 + PX * 0.05; fx.shadowOffsetY = PX * 0.06;
    fx.fillStyle = '#000';
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const t = tiles[r * W + c];
      if (t === 1 || t === 2 || t === 4) fx.fillRect(c * PX - floorCanvas.width * 2 - 2, r * PX - 2, PX + 4, PX + 4);
    }
    fx.restore();
    // Fuge zwischen Boden und Rahmen
    fx.strokeStyle = 'rgba(92,52,16,.3)'; fx.lineWidth = 14; fx.strokeRect(0, 0, floorCanvas.width, floorCanvas.height);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (tiles[r * W + c] === 3) drillHole(fx, (c + 0.5) * PX, (r + 0.5) * PX, PX * 0.41);
    floorTex.needsUpdate = true;
  }

  // ---------- Kettenspuren ----------
  const trackCanvas = canvas(W * TPX, H * TPX), tx = trackCanvas.getContext('2d');
  const trackTex = canvasTex(trackCanvas);
  const tracks = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: trackTex, transparent: true, depthWrite: false, roughness: 0.8 }));
  tracks.position.y = 0.004; tracks.receiveShadow = true; tracks.renderOrder = 1; group.add(tracks);
  let dirty = false, wait = 0;
  // zwei kurze Stege je Stempel, quer zur Fahrtrichtung
  function stamp(x, y, dir) {
    tx.save(); tx.translate(x * TPX, y * TPX); tx.rotate(dir);
    tx.fillStyle = 'rgba(112,70,30,.2)';
    for (const s of [-1, 1]) {
      tx.fillRect(-0.08 * TPX, (s * 0.31 - 0.085) * TPX, 0.16 * TPX, 0.17 * TPX);
      tx.fillRect(-0.02 * TPX, (s * 0.31 - 0.095) * TPX, 0.06 * TPX, 0.19 * TPX);
    }
    tx.restore(); dirty = true;
  }

  // ---------- Holztisch und Rahmenklötze ----------
  const wood = canvasTex(parquet(1024, 1024, 256, ['#c49765', '#bd8f5d', '#caa06e'], 5, 'rgba(90,56,24,.3)'), { repeat: true });
  wood.repeat.set(15, 15);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.7, envMapIntensity: 0.3 }));
  table.position.y = -0.015; table.receiveShadow = true; group.add(table);
  buildFrame(group);

  paint(new Uint8Array(W * H));

  return {
    paint, stamp,
    clearTracks() { tx.clearRect(0, 0, trackCanvas.width, trackCanvas.height); trackTex.needsUpdate = true; dirty = false; },
    update(dt) { wait -= dt; if (dirty && wait <= 0) { trackTex.needsUpdate = true; dirty = false; wait = 0.08; } },
  };
}
