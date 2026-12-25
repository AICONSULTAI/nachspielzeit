// Ein Hauptlicht mit Schatten, Aufhellung und vier Scheinwerferinseln je Schauplatz.
import * as THREE from 'three';
import { CORNERS, clamp, lerp } from './util.js';

const DEG = Math.PI / 180;
const c = h => new THREE.Color(h);

// az: 0 = von rechts, 90 = von unten/Kamera, 180 = von links
export const MOODS = [
  { key: '#ffd09a', kI: 3.0, az: 152, el: 34, fill: '#8fb4ff', fI: 0.45, sky: '#a9c4ee', gnd: '#b07a46', hI: 0.85, top: '#4f86c4', hor: '#ffd9a6', sun: '#ffcf8a', exp: 1.0, fog: '#e2ae74', fd: 0.0042, pool: '#ffd9a0', pI: 0, env: 0.5, stars: 0 },
  { key: '#b9d2ff', kI: 1.5, az: 120, el: 52, fill: '#ff9b52', fI: 0.35, sky: '#6b8fd0', gnd: '#242a36', hI: 1.0, top: '#030916', hor: '#1d3a63', sun: '#90b0e0', exp: 1.18, fog: '#14243c', fd: 0.006, pool: '#ffd7a0', pI: 2.6, env: 0.75, stars: 0.6 },
  { key: '#ffe4c4', kI: 2.3, az: 205, el: 30, fill: '#7fa8ff', fI: 0.55, sky: '#9cc0ff', gnd: '#8292b4', hI: 0.85, top: '#2f5c9c', hor: '#c9def6', sun: '#ffe0b0', exp: 0.93, fog: '#b4cbea', fd: 0.0055, pool: '#bcd8ff', pI: 0, env: 0.5, stars: 0 },
  { key: '#ffd2a8', kI: 2.5, az: 190, el: 34, fill: '#7f8fe0', fI: 0.8, sky: '#8f9ad0', gnd: '#34303f', hI: 1.0, top: '#190c22', hor: '#c2442a', sun: '#ff7a3a', exp: 1.12, fog: '#1d1a28', fd: 0.006, pool: '#ffc48a', pI: 0.9, env: 0.65, stars: 0.25 },
];
// Vorspann: Dämmerung über den Dünen
export const DUSK = { ...MOODS[0], key: '#ff9a55', kI: 3.2, az: 196, el: 14, fill: '#6a78d0', fI: 0.6, sky: '#7b78b8', gnd: '#8a4a30', hI: 0.8, top: '#1b2452', hor: '#ff8a4a', sun: '#ffb060', exp: 1.02, fog: '#a85a48', fd: 0.0062, env: 0.35, stars: 0.35 };
const FINAL = { ...MOODS[3], key: '#ffb48c', kI: 2.2, el: 28, fill: '#5f7cf0', fI: 0.9, sky: '#7a84c4', gnd: '#322a3a', hI: 0.95, top: '#06040c', hor: '#6a1a18', fog: '#171420', pI: 1.2, exp: 1.12, stars: 0.7 };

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
