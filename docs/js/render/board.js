// Das Spielbrett: Ahorndielen mit Bohrlöchern, Nussbaumrahmen mit Messingschrauben, Kettenspuren.
import * as THREE from 'three';
import { W, H, toX, toZ, rng, canvas, canvasTex, grain, part, merge } from './util.js';

const PX = 96;                       // Bildpunkte je Kachel im Boden
const TPX = 48;                      // … in der Spurenebene
export const RIM = 0.62, RIM_H = 0.34;

function planks() {
  const c = canvas(W * PX, H * PX), x = c.getContext('2d'), r = rng(11);
  const tones = ['#ebd2a4', '#e6cb9b', '#eed7ab', '#e4c795', '#e9cfa0'];
  const ph = c.height / 14;
  for (let row = 0; row < 14; row++) {
    let px = -r() * PX * 5;
    while (px < c.width) {
      const len = PX * (4.5 + r() * 5), y = row * ph;
      x.fillStyle = tones[(r() * tones.length) | 0]; x.fillRect(px, y, len, ph + 1);
      grain(x, r, px, y, len, ph, { dark: '150,98,44', light: '255,244,214', lines: 26, knot: 0.14 });
      // Stoßfuge: dunkle Linie und helle Kante
      x.fillStyle = 'rgba(120,76,32,.42)'; x.fillRect(px, y, 2.5, ph);
      x.fillStyle = 'rgba(255,246,220,.55)'; x.fillRect(px + 2.5, y, 1.5, ph);
      px += len;
    }
    x.fillStyle = 'rgba(120,76,32,.38)'; x.fillRect(0, row * ph, c.width, 2.5);
    x.fillStyle = 'rgba(255,246,220,.55)'; x.fillRect(0, row * ph + 2.5, c.width, 1.5);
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

function walnut() {
  const c = canvas(1024, 256), x = c.getContext('2d'), r = rng(23);
  x.fillStyle = '#8a5a34'; x.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 4; i++) grain(x, r, 0, i * 64, 1024, 64, { dark: '54,28,10', light: '196,140,86', lines: 18, knot: 0.3 });
  return canvasTex(c, { repeat: true });
}

// Rahmenleiste mit Gehrung: Trapez in der Ebene, nach oben extrudiert
function moulding(len, width) {
  const s = new THREE.Shape();
  s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2 + width, width); s.lineTo(-len / 2 - width, width); s.closePath();
  const b = 0.05;
  const g = new THREE.ExtrudeGeometry(s, { depth: RIM_H + 0.5 - b * 2, bevelEnabled: true, bevelSize: b * 0.8, bevelThickness: b, bevelOffset: -b * 0.8, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2).translate(0, -0.5 + b, 0);             // Trapez zeigt nach -Z (nach außen)
  const P = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / 9, (P.getZ(i) + P.getY(i) * 0.6) / 2.2);
  g.clearGroups();
  return g;
}

export function createBoard(scene) {
  const group = new THREE.Group(); scene.add(group);

  // ---------- Boden ----------
  const base = planks(), floorCanvas = canvas(base.width, base.height), fx = floorCanvas.getContext('2d');
  const floorTex = canvasTex(floorCanvas);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62, envMapIntensity: 0.35 }));
  floor.receiveShadow = true; group.add(floor);

  // Löcher und weicher Schatten rund um die Klötze werden in die Dielen gemalt
  function paint(tiles) {
    fx.drawImage(base, 0, 0);
    fx.save();
    fx.shadowColor = 'rgba(92,52,16,.55)'; fx.shadowBlur = PX * 0.3; fx.shadowOffsetX = floorCanvas.width * 2 + PX * 0.05; fx.shadowOffsetY = PX * 0.06;
    fx.fillStyle = '#000';
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const t = tiles[r * W + c];
      if (t === 1 || t === 2 || t === 4) fx.fillRect(c * PX - floorCanvas.width * 2 + 3, r * PX + 3, PX - 6, PX - 6);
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

  // ---------- Rahmen ----------
  const wood = walnut();
  const rimMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42, envMapIntensity: 0.7 });
  for (const [len, x, z, a] of [[W, 0, -H / 2, 0], [W, 0, H / 2, Math.PI], [H, -W / 2, 0, Math.PI / 2], [H, W / 2, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(moulding(len, RIM), rimMat);
    m.position.set(x, 0, z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; group.add(m);
  }
  // Messingschrauben in den Ecken
  const screwParts = [];
  const head = new THREE.CylinderGeometry(0.14, 0.17, 0.07, 20), slot = new THREE.BoxGeometry(0.22, 0.012, 0.035);
  for (const [sx, sz, a] of [[-1, -1, 0.6], [1, -1, -0.3], [-1, 1, 1.2], [1, 1, 0.1]]) {
    const x = sx * (W / 2 + RIM / 2), z = sz * (H / 2 + RIM / 2);
    screwParts.push(part(head, '#d8ae52', x, RIM_H + 0.025, z), part(slot, '#6d5120', x, RIM_H + 0.064, z, 0, a, 0));
  }
  const screws = new THREE.Mesh(merge(screwParts), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.32 }));
  group.add(screws);

  // ---------- Tisch darunter: nur ein weicher Brettschatten ----------
  const sc = canvas(512, 440), s = sc.getContext('2d');
  const bw = 512 / (W + 2 * RIM + 9);
  s.shadowColor = 'rgba(120,80,36,.55)'; s.shadowBlur = 30; s.shadowOffsetX = 1000 + 6; s.shadowOffsetY = 10;
  s.fillStyle = '#000'; s.fillRect((512 - (W + 2 * RIM) * bw) / 2 - 1000, (440 - (H + 2 * RIM) * bw) / 2, (W + 2 * RIM) * bw, (H + 2 * RIM) * bw);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(512 / bw, 440 / bw).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: canvasTex(sc), transparent: true, depthWrite: false, toneMapped: false }));
  under.position.y = -0.5; group.add(under);

  paint(new Uint8Array(W * H));

  return {
    paint, stamp,
    clearTracks() { tx.clearRect(0, 0, trackCanvas.width, trackCanvas.height); trackTex.needsUpdate = true; dirty = false; },
    update(dt) { wait -= dt; if (dirty && wait <= 0) { trackTex.needsUpdate = true; dirty = false; wait = 0.08; } },
  };
}

// ruhiger Verlauf hinter dem Brett (bildschirmfest)
export function backdrop() {
  const c = canvas(512, 512), x = c.getContext('2d');
  const g = x.createRadialGradient(200, 120, 40, 256, 256, 430);
  g.addColorStop(0, '#f8eedb'); g.addColorStop(0.5, '#f4e8d2'); g.addColorStop(1, '#e0c79c');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  return canvasTex(c);
}
