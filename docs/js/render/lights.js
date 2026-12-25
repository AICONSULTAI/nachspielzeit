// Eine warme Lampe von links oben mit festem Schattenfeld, dazu helle Umgebung.
import * as THREE from 'three';
import { W, H } from './util.js';

// kleine Stube als Spiegelumgebung für den Lack
function environment(renderer) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const p = dome.geometry.attributes.position, c = [], k = new THREE.Color(), mid = new THREE.Color('#f4e8d2');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 30;
    k.set(y > 0 ? '#fdf8ee' : '#a9824f'); k.lerp(mid, Math.max(0, 1 - Math.abs(y) / 0.4));
    c.push(k.r, k.g, k.b);
  }
  dome.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  s.add(dome);
  const window_ = new THREE.Mesh(new THREE.PlaneGeometry(16, 11), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.7, 3.2), side: THREE.DoubleSide }));
  window_.position.set(-16, 18, -8); window_.lookAt(0, 0, 0); s.add(window_);
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(s, 0.03).texture;
  pm.dispose(); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

export function createLights(scene, renderer) {
  scene.environment = environment(renderer);
  scene.environmentIntensity = 0.45;
  const key = new THREE.DirectionalLight('#ffe9c4', 2.15);
  key.position.set(-13, 22, -7);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 4;
  const hemi = new THREE.HemisphereLight('#fff8ec', '#b88c5a', 0.78);
  const fill = new THREE.DirectionalLight('#e8eeff', 0.35);        // hellt die Vorderseiten auf
  fill.position.set(5, 8, 14);
  scene.add(key, key.target, hemi, fill);

  // Schattenkamera genau um das Feld samt Rahmen legen
  const cam = key.shadow.camera;
  const view = new THREE.Matrix4().lookAt(key.position, key.target.position, new THREE.Vector3(0, 1, 0)).invert();
  const v = new THREE.Vector3(), box = new THREE.Box3();
  for (const x of [-1, 1]) for (const y of [0, 1.9]) for (const z of [-1, 1]) box.expandByPoint(v.set(x * (W / 2 + 0.8), y, z * (H / 2 + 0.8)).applyMatrix4(view));
  const dist = key.position.length();
  Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(1, dist + box.min.z - 2), far: dist + box.max.z + 3 });
  cam.updateProjectionMatrix();

  return {
    setShadow(size) {
      if (key.shadow.mapSize.x === size) return;
      key.shadow.mapSize.set(size, size); key.shadow.map?.dispose(); key.shadow.map = null;
    },
    dispose() { key.shadow.map?.dispose(); scene.environment?.dispose(); },
  };
}
