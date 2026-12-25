// Spielkamera: orthografisch, Blick von vorn, 43 Grad über der Tischebene.
import * as THREE from 'three';
import { W, H } from './util.js';

export const ELEVATION = 43 * Math.PI / 180;
const SIN = Math.sin(ELEVATION), COS = Math.cos(ELEVATION);
const EDGE = 0.55;                                  // sichtbarer Streifen Rahmen rund ums Feld

export function createGameCamera() { return new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200); }

// peak: höchste Stelle des Felds auf dem Schirm (hohe Klötze in den hinteren Reihen)
export function frame(camera, width, height, insets, peak = 0) {
  const x = W / 2 + EDGE;
  const top = Math.max(SIN * (H / 2 + 0.45) + COS * 1, peak), bottom = -SIN * (H / 2 + EDGE);
  const freeW = Math.max(40, width - insets.left - insets.right), freeH = Math.max(40, height - insets.top - insets.bottom);
  const s = Math.min(freeW / (2 * x), freeH / (top - bottom));            // Pixel je Kachel
  const left = -(insets.left + freeW / 2) / s;
  const upper = (top + bottom) / 2 + (insets.top + freeH / 2) / s;
  camera.left = left; camera.right = left + width / s; camera.top = upper; camera.bottom = upper - height / s;
  camera.position.set(0, SIN * 80, COS * 80);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
// Schirmhöhe eines Punkts (z, y) in Kacheln
export const screenUp = (z, y) => -SIN * z + COS * y;
