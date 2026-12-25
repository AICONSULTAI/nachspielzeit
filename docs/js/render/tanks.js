// Die Holzpanzer: gedrechselter Turm mit Messingknopf, Dübelrohr, sichtbare Holzräder und laufende Ketten.
import * as THREE from 'three';
import { PLAYER_COLORS, TYPE_COLORS, part, merge, rbox, blobTexture } from './util.js';

const PI = Math.PI;
export const BARREL_Y = 0.52, TANK_SCALE = 1.14;
const TRACK_Z = 0.32, HALF = 0.34, R = 0.135, LOOP = 4 * HALF + 2 * PI * R, LINKS = 15, MAXT = 24;

function hullGeometry() {
  // Seitenprofil mit schräger Nase, leicht gefast
  const s = new THREE.Shape();
  s.moveTo(-0.43, 0.13); s.lineTo(0.38, 0.13); s.lineTo(0.49, 0.25); s.lineTo(0.27, 0.385); s.lineTo(-0.40, 0.385); s.lineTo(-0.47, 0.30); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.40, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelOffset: -0.015, bevelSegments: 2 });
  g.translate(0, 0, -0.20);
  return g;
}
const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);

function makeParts() {
  return {
    hull: hullGeometry(),
    pod: rbox(2 * HALF + 2 * R - 0.05, 0.2, 0.15, 0.09, 2),
    wheel: new THREE.CylinderGeometry(0.092, 0.092, 0.05, 18).rotateX(PI / 2),
    hub: new THREE.CylinderGeometry(0.034, 0.034, 0.07, 10).rotateX(PI / 2),
    turret: lathe([[0, 0], [0.25, 0], [0.27, 0.025], [0.265, 0.12], [0.235, 0.165], [0.18, 0.18], [0.17, 0.205], [0.10, 0.228], [0, 0.232]]),
    seam: new THREE.TorusGeometry(0.262, 0.012, 6, 28).rotateX(PI / 2),
    knob: new THREE.SphereGeometry(0.055, 14, 10),
    barrel: new THREE.CylinderGeometry(0.075, 0.085, 0.46, 16).rotateZ(-PI / 2),
    muzzle: lathe([[0.05, -0.05], [0.105, -0.05], [0.115, -0.03], [0.115, 0.04], [0.095, 0.055], [0.05, 0.055]], 18).rotateZ(-PI / 2),
    bore: new THREE.CircleGeometry(0.055, 14).rotateY(PI / 2),
    stripe: rbox(0.64, 0.02, 0.13, 0.006, 1),
    slope: rbox(0.25, 0.02, 0.13, 0.006, 1),
  };
}

export function createTankKit(scene) {
  const G = makeParts();
  const lacquer = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, envMapIntensity: 0.8 });
  const ringMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const geoCache = new Map();

  // Kettenglieder und Kontaktschatten aller Panzer in je einem Zug
  const links = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.032, 0.17), new THREE.MeshStandardMaterial({ color: '#4b4744', roughness: 0.75 }), MAXT * LINKS * 2);
  links.receiveShadow = true; links.frustumCulled = false; links.count = 0; scene.add(links);
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 1.02).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#4a2a0c', alphaMap: blobTexture(), transparent: true, opacity: 0.24, depthWrite: false }), MAXT);
  blobs.renderOrder = 2; blobs.frustumCulled = false; blobs.count = 0; scene.add(blobs);

  function geometries(color, player) {
    const key = color + (player ?? '');
    if (geoCache.has(key)) return geoCache.get(key);
    const c = new THREE.Color(color), light = new THREE.Color(color);
    const hsl = c.getHSL({}, THREE.SRGBColorSpace);
    if (hsl.l < 0.25) light.set('#4a4a55'); else light.lerp(new THREE.Color('#fff6e4'), 0.17);
    const pod = color === TYPE_COLORS.schwarz ? '#55514f' : color === TYPE_COLORS.grau ? '#45434a' : '#514a47';
    const white = color === TYPE_COLORS.weiss;
    const wheel = white ? '#b9a98f' : '#a39a92';

    const body = [part(G.hull, c)];
    for (const s of [-1, 1]) {
      body.push(part(G.pod, pod, 0, 0.145, s * TRACK_Z));
      for (const x of [-0.29, 0, 0.29]) body.push(part(G.wheel, wheel, x, 0.135, s * (TRACK_Z + 0.075)), part(G.hub, '#5d534c', x, 0.135, s * (TRACK_Z + 0.08)));
      // schmale Kettenschürze in Wannenfarbe
      body.push(part(rbox(0.78, 0.045, 0.2, 0.018, 1), c, -0.03, 0.305, s * 0.315));
    }
    if (player !== undefined) body.push(part(G.stripe, '#fffaf0', -0.095, 0.424, 0), part(G.slope, '#fffaf0', 0.385, 0.345, 0, 0, 0, -0.55));

    const turret = merge([part(G.turret, light), part(G.seam, c, 0, 0.075, 0), part(G.knob, '#e2b555', -0.06, 0.25, 0)]);
    const barrel = merge([part(G.barrel, c, 0.22, 0, 0), part(G.muzzle, light, 0.47, 0, 0), part(G.bore, '#1c1612', 0.527, 0, 0)]);
    let ring = null;
    if (player !== undefined) {
      const flat = (a, b) => new THREE.RingGeometry(a, b, 48).rotateX(-PI / 2);
      ring = merge([part(flat(0.60, 0.69), color), part(flat(0.69, 0.735), '#fffaf0'), part(flat(0.565, 0.60), '#fffaf0')]);
    }
    const g = { body: merge(body), turret, barrel, ring };
    geoCache.set(key, g);
    return g;
  }

  function build(color, player) {
    const g = geometries(color, player);
    const root = new THREE.Group();
    const hull = new THREE.Group(), turret = new THREE.Group();
    const mk = geo => { const m = new THREE.Mesh(geo, lacquer); m.castShadow = m.receiveShadow = true; m.renderOrder = 2; return m; };
    const body = mk(g.body), dome = mk(g.turret), barrel = mk(g.barrel);
    hull.add(body);
    turret.position.y = 0.385; barrel.position.set(0.17, BARREL_Y - 0.385, 0);
    turret.add(dome, barrel);
    root.add(hull, turret);
    // Umriss hinter Klötzen: so geht kein Panzer unter
    const ghost = new THREE.MeshBasicMaterial({ color, depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, opacity: 0.55 });
    const xray = new THREE.Mesh(g.turret, ghost);
    xray.renderOrder = 1; xray.position.y = 0.385; root.add(xray);
    if (g.ring) { const ring = new THREE.Mesh(g.ring, ringMat); ring.position.y = 0.012; ring.renderOrder = 2; root.add(ring); }
    root.scale.setScalar(TANK_SCALE);

    let phase = [0, 0], recoil = 0, lastDir = null, hop = 0;
    return {
      root, color, hull, turret,
      kick() { recoil = 1; },
      // s: {dir, aim}; moved: gefahrene Strecke seit dem letzten Bild
      update(s, dt, moved = 0, forward = 1) {
        const dir = s.dir ?? 0, aim = s.aim ?? dir;
        hull.rotation.y = -dir; turret.rotation.y = -aim; xray.rotation.y = -aim;
        let turn = lastDir === null ? 0 : Math.atan2(Math.sin(dir - lastDir), Math.cos(dir - lastDir));
        lastDir = dir;
        if (Math.abs(turn) > 1) turn = 0;
        const d = moved * forward / TANK_SCALE;
        phase[0] += d + turn * TRACK_Z; phase[1] += d - turn * TRACK_Z;      // beim Drehen laufen die Ketten gegeneinander
        recoil = Math.max(0, recoil - dt * 5.5);
        const k = recoil * recoil;
        barrel.position.x = 0.17 - k * 0.14;
        turret.position.x = -Math.cos(aim) * k * 0.025; turret.position.z = -Math.sin(aim) * k * 0.025;
        hop = moved > 0.001 ? hop + moved * 16 : 0;
        hull.position.y = hop ? Math.abs(Math.sin(hop)) * 0.008 : 0;
      },
      phase: () => phase,
      dispose() { ghost.dispose(); root.removeFromParent(); },
    };
  }

  const tmp = new THREE.Object3D(), m = new THREE.Matrix4();
  // Punkt auf der Kettenschleife (Stadion): d = Weg, liefert x, y und Neigung
  function loopPoint(d) {
    d = ((d % LOOP) + LOOP) % LOOP;
    const y0 = 0.145;
    if (d < 2 * HALF) return [-HALF + d, y0 + R, 0];
    d -= 2 * HALF;
    if (d < PI * R) { const a = d / R; return [HALF + Math.sin(a) * R, y0 + Math.cos(a) * R, -a]; }
    d -= PI * R;
    if (d < 2 * HALF) return [HALF - d, y0 - R, PI];
    d -= 2 * HALF;
    const a = d / R; return [-HALF - Math.sin(a) * R, y0 - Math.cos(a) * R, PI - a];
  }

  return {
    player: i => build(PLAYER_COLORS[i], i),
    enemy: type => build(TYPE_COLORS[type] || TYPE_COLORS.braun),
    // nach allen update(): Ketten und Schatten der sichtbaren Panzer setzen
    sync(vehicles) {
      let n = 0, b = 0;
      for (const v of vehicles) {
        if (!v.root.visible || b >= MAXT) continue;
        const s = v.root.scale.x;
        v.root.updateMatrix();
        tmp.position.set(v.root.position.x + 0.07, 0.008, v.root.position.z + 0.08); tmp.rotation.set(0, v.hull.rotation.y, 0); tmp.scale.setScalar(s); tmp.updateMatrix();
        blobs.setMatrixAt(b++, tmp.matrix);
        const phase = v.phase();
        for (let side = 0; side < 2; side++) for (let i = 0; i < LINKS; i++) {
          const [x, y, a] = loopPoint(i * LOOP / LINKS + phase[side]);
          tmp.position.set(x, y, side ? -TRACK_Z : TRACK_Z); tmp.rotation.set(0, 0, a); tmp.scale.setScalar(1); tmp.updateMatrix();
          m.makeRotationY(v.hull.rotation.y).multiply(tmp.matrix).premultiply(v.root.matrix);
          links.setMatrixAt(n++, m);
        }
      }
      links.count = n; blobs.count = b;
      links.instanceMatrix.needsUpdate = blobs.instanceMatrix.needsUpdate = true;
    },
  };
}
