// Ein Hauptlicht mit Schatten, Aufhellung und vier Scheinwerferinseln je Schauplatz.
import * as THREE from 'three';
import { CORNERS, clamp, lerp } from './util.js';

const DEG = Math.PI / 180;
const c = h => new THREE.Color(h);

// az: 0 = von rechts, 90 = von unten/Kamera, 180 = von links
export const MOODS = [
  { key: '#fff0cc', kI: 2.9, az: 150, el: 48, fill: '#bfe4ff', fI: 0.5, sky: '#cfeaff', gnd: '#ffdc9a', hI: 1.35, top: '#2fa8ec', hor: '#c8f0ff', sun: '#fff2c0', exp: 1.0, fog: '#d8f1ff', fd: 0.0036, pool: '#fff', pI: 0, env: 0.5, stars: 0 },
  { key: '#fff4dc', kI: 2.9, az: 135, el: 50, fill: '#a8e4ff', fI: 0.5, sky: '#cdf0ff', gnd: '#a8dcd0', hI: 1.35, top: '#25a5ee', hor: '#d2f5ff', sun: '#fff6d0', exp: 1.0, fog: '#d4f4ff', fd: 0.0034, pool: '#fff', pI: 0, env: 0.5, stars: 0 },
  { key: '#fff2e0', kI: 2.8, az: 205, el: 44, fill: '#a9c8ff', fI: 0.5, sky: '#e4f0ff', gnd: '#cfdff8', hI: 1.55, top: '#5fb4f5', hor: '#e6f5ff', sun: '#fff0d0', exp: 0.96, fog: '#e2f1ff', fd: 0.0045, pool: '#fff', pI: 0, env: 0.45, stars: 0 },
  { key: '#ffe0b8', kI: 2.7, az: 170, el: 46, fill: '#a99cff', fI: 0.8, sky: '#b4b8ff', gnd: '#7a6ac0', hI: 1.3, top: '#3b2f8a', hor: '#ff9f6a', sun: '#ffd08a', exp: 1.02, fog: '#5a4fa0', fd: 0.004, pool: '#ffd9a0', pI: 0.4, env: 0.5, stars: 0.5 },
];
// Vorspann: früher Abend, warm und freundlich
export const DUSK = { ...MOODS[0], key: '#ffc98a', kI: 3.0, az: 196, el: 22, fill: '#a8a4ff', fI: 0.6, sky: '#c8c4ff', gnd: '#ffb878', hI: 1.1, top: '#5b7ff0', hor: '#ffd0a0', sun: '#ffe0a0', fog: '#ffd9b8', fd: 0.0045 };
const FINAL = { ...MOODS[3], key: '#ffd0a8', top: '#2a2270', hor: '#ff8658', fog: '#4c4292', stars: 0.8 };

const NUM = ['kI', 'az', 'el', 'fI', 'hI', 'exp', 'fd', 'pI', 'env', 'stars'], COL = ['key', 'fill', 'sky', 'gnd', 'top', 'hor', 'sun', 'fog', 'pool'];
const parse = m => ({ ...Object.fromEntries(NUM.map(k => [k, m[k]])), ...Object.fromEntries(COL.map(k => [k, c(m[k])])) });

export function createLights(scene, renderer, sky) {
  const key = new THREE.DirectionalLight('#fff', 3);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -21, right: 21, top: 16, bottom: -16, near: 10, far: 100 });
  const fill = new THREE.DirectionalLight('#fff', 0.5);
  const hemi = new THREE.HemisphereLight('#fff', '#333', 0.8);
  scene.add(key, key.target, fill, hemi);
  const pools = CORNERS.map(([sx, sz]) => {
    const l = new THREE.SpotLight('#fff', 0, 0, 0.55, 0.8, 0);
    l.position.set(sx * 12, 10, sz * 9); l.target.position.set(sx * 6, 0, sz * 3); scene.add(l, l.target); return l;
  });

  const moods = MOODS.map(parse), dusk = parse(DUSK), final = parse(FINAL), now = parse(MOODS[0]);
  const mix = (a, b, t) => { for (const k of NUM) now[k] = lerp(a[k], b[k], t); for (const k of COL) now[k].copy(a[k]).lerp(b[k], t); };

  function apply(hemiScale = 1) {
    const az = now.az * DEG, el = now.el * DEG;
    key.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(50);
    key.color.copy(now.key); key.intensity = now.kI;
    fill.position.set(-Math.cos(az), 0.9, -Math.sin(az)); fill.color.copy(now.fill); fill.intensity = now.fI;
    hemi.color.copy(now.sky); hemi.groundColor.copy(now.gnd); hemi.intensity = now.hI * hemiScale;
    for (const l of pools) { l.color.copy(now.pool); l.intensity = now.pI; }
    sky.uTop.value.copy(now.top); sky.uHor.value.copy(now.hor); sky.uSunCol.value.copy(now.sun); sky.uStars.value = now.stars;
    sky.uSun.value.set(Math.cos(el * 0.6) * Math.cos(az), Math.sin(el * 0.45), Math.cos(el * 0.6) * Math.sin(az));
    renderer.toneMappingExposure = now.exp;
    scene.fog.color.copy(now.fog); scene.fog.density = now.fd;
    scene.environmentIntensity = now.env;
  }

  return {
    key, pools, now,
    // act 0..3; missionIndex verdunkelt die Festung
    set(act, mi = 0) {
      if (act === 3) mix(moods[3], final, clamp((mi - 15) / 4, 0, 1)); else mix(moods[act], moods[act], 0);
      apply();
    },
    intro(k) { mix(moods[0], dusk, k); apply(); },        // k = 1: Dämmerung
  };
}
