// Kamera: alle Punkte exakt in einen Bildausschnitt einpassen.
import * as THREE from 'three';
import { W, H } from './util.js';
import { RIM } from './board.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const EX = W / 2 + RIM, EZ = H / 2 + RIM;
export const gamePoints = [];
for (const x of [-EX, EX]) for (const z of [-EZ, EZ]) gamePoints.push(V(x, 0.35, z), V(x, -0.5, z));
for (const x of [-W / 2, W / 2]) gamePoints.push(V(x, 1.7, -H / 2));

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
