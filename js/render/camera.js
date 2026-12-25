// Kamera: exakte Einpassung aller Punkte und der Kameraflug des Vorspanns.
import * as THREE from 'three';
import { CORNERS, DEPOT_Z, DEPOT_OUT, clamp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const gamePoints = [];
for (const x of [-DEPOT_OUT - 0.25, DEPOT_OUT + 0.25]) for (const z of [-DEPOT_Z - 1.1, DEPOT_Z + 1.12]) gamePoints.push(V(x, 0, z), V(x, z < 0 ? 0.9 : 0.6, z));
for (const x of [-13.8, 13.8]) for (const z of [-7.9, 7.9]) gamePoints.push(V(x, 1.0, z));
export const lobbyPoints = [];
for (const [sx, sz] of CORNERS) lobbyPoints.push(V(sx * 13.9, 0, sz * (DEPOT_Z + 0.9)), V(sx * 13.9, 1.1, sz * DEPOT_Z));

const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), Y = V(0, 1, 0);

// pitch/yaw in rad; box = {x, top, bottom} in NDC
export function fit(camera, pitch, yaw, fov, aspect, pts, box) {
  f.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  r.crossVectors(f, Y).normalize(); u.crossVectors(r, f);
  const th = Math.tan(fov * Math.PI / 360), tx = th * aspect * box.x, ty1 = th * box.top, ty0 = th * -box.bottom;
  let a = Infinity, b = -Infinity, e = Infinity, g = -Infinity;
  for (const p of pts) {
    const x = p.dot(r), y = p.dot(u), z = p.dot(f);
    a = Math.min(a, x + tx * z); b = Math.max(b, x - tx * z);
    e = Math.min(e, y + ty0 * z); g = Math.max(g, y - ty1 * z);
  }
  const d = Math.min((a - b) / (2 * tx), (e - g) / (ty0 + ty1));
  const cx = ((b + tx * d) + (a - tx * d)) / 2;
  const cy = ((g + ty1 * d) + (e - ty0 * d)) / 2;
  c.set(0, 0, 0).addScaledVector(r, cx).addScaledVector(u, cy).addScaledVector(f, d);
  camera.position.copy(c); camera.fov = fov; camera.aspect = aspect;
  camera.lookAt(t.copy(c).add(f));
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return camera;
}

const KEYS = [0, 0.35, 0.7, 1];
const POS = [V(-92, 27, 40), V(-52, 4.6, 11.5), V(-21, 9.5, 14), V()];
const TGT = [V(-32, 0, -2), V(-34, 0.4, 0), V(-4, 0, -0.5), V()];
const FOV = [34, 40, 40, 34];
const pos = V(), tgt = V();

// Hermite-Spline, an den Enden mit Geschwindigkeit null
function hermite(P, i, s, out) {
  const h = KEYS[i + 1] - KEYS[i], s2 = s * s, s3 = s2 * s;
  for (const a of ['x', 'y', 'z']) {
    const tan = k => k <= 0 || k >= 3 ? 0 : (P[k + 1][a] - P[k - 1][a]) / (KEYS[k + 1] - KEYS[k - 1]) * 0.8;
    out[a] = (2 * s3 - 3 * s2 + 1) * P[i][a] + (s3 - 2 * s2 + s) * h * tan(i) + (-2 * s3 + 3 * s2) * P[i + 1][a] + (s3 - s2) * h * tan(i + 1);
  }
}

export function introCamera(camera, p, lobby) {
  p = clamp(p, 0, 1);
  lobby.getWorldDirection(f);
  POS[3].copy(lobby.position); TGT[3].copy(lobby.position).addScaledVector(f, -lobby.position.y / Math.min(-0.05, f.y)); FOV[3] = lobby.fov;
  const i = p < KEYS[1] ? 0 : p < KEYS[2] ? 1 : 2;
  const s = (p - KEYS[i]) / (KEYS[i + 1] - KEYS[i]);
  hermite(POS, i, s, pos); hermite(TGT, i, s, tgt);
  camera.position.copy(pos); camera.fov = FOV[i] + (FOV[i + 1] - FOV[i]) * s * s * (3 - 2 * s); camera.aspect = lobby.aspect;
  if (lobby.aspect < 1.2) camera.fov = Math.min(70, camera.fov * (1 + (1.2 - lobby.aspect) * 0.6 * (1 - p)));   // Hochkant weiter aufziehen
  camera.position.y = Math.max(camera.position.y, 2.2);
  camera.lookAt(tgt); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
