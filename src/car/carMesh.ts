import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import { glow } from '../track/trackMesh';

export interface CarVisual {
  root: THREE.Group; // positioned/yawed each frame
  body: THREE.Group; // rolls / pitches
  frontPivots: THREE.Object3D[];
  spinners: THREE.Object3D[];
  shellMat: THREE.MeshBasicMaterial;
  underglowMat: THREE.MeshBasicMaterial;
  stripMat: THREE.MeshBasicMaterial;
  flames: THREE.Mesh[];
  color: THREE.Color;
}

let glowTex: THREE.Texture | null = null;
let shadowTex: THREE.Texture | null = null;
const carMaterials: { paint: THREE.MeshStandardMaterial; base: THREE.Color; shadow: THREE.MeshBasicMaterial; underglow: THREE.MeshBasicMaterial }[] = [];

/** Pushes live daylight car paint & contact-shadow tuning from RENDER. */
export function refreshCarMaterials() {
  for (const m of carMaterials) {
    m.paint.color.copy(m.base).multiplyScalar(0.72 * RENDER.carPaintBoost);
    m.shadow.opacity = RENDER.carShadowOpacity;
    m.underglow.opacity = RENDER.carUnderglowOpacity;
  }
}

/** Releases references to disposed per-race car materials when a race ends. */
export function clearCarMaterials() {
  carMaterials.length = 0;
}

/** Ring-edge underglow texture: hollow dark center preserves the contact shadow directly under the car. */
function radialTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.84, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.userData.appLifetime = true;
  return glowTex;
}

/** Crisp dark-cool contact blob shadow hugging tyres & rear bumper (0 shadow maps). */
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 24, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8, 12, 24, 1)');
  grad.addColorStop(0.62, 'rgba(12, 18, 34, 0.94)');
  grad.addColorStop(0.84, 'rgba(16, 24, 44, 0.52)');
  grad.addColorStop(1, 'rgba(16, 24, 44, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  shadowTex.userData.appLifetime = true;
  return shadowTex;
}

/** Side profile (z forward, y up) extruded across the car's width. */
function profileGeometry(pts: [number, number][], width: number, bevel = 0.05) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
  });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2); // shape-x → world +Z (forward), extrusion → X
  return g;
}

export function buildCarMesh(hex: number): CarVisual {
  const color = new THREE.Color(hex);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paint = new THREE.MeshStandardMaterial({
    color: color.clone().multiplyScalar(0.72 * RENDER.carPaintBoost),
    metalness: 0.72,
    roughness: 0.16,
    emissive: color.clone().multiplyScalar(0.025),
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x101c30, metalness: 0.94, roughness: 0.06 });
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(hex, 2.2) });
  const tailMat = new THREE.MeshBasicMaterial({ color: glow(0xff1a3e, 1.95) });

  const hullGeo = profileGeometry(
    [
      [-2.2, 0.28],
      [2.25, 0.28],
      [2.3, 0.42],
      [1.0, 0.72],
      [-1.9, 0.82],
      [-2.2, 0.78],
    ],
    1.9,
  );
  body.add(new THREE.Mesh(hullGeo, paint));

  const cabin = profileGeometry(
    [
      [-1.55, 0.74],
      [0.75, 0.7],
      [-0.05, 1.18],
      [-1.25, 1.2],
    ],
    1.42,
    0.04,
  );
  body.add(new THREE.Mesh(cabin, glass));

  // Neon strips
  const strip = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = stripMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  strip(0.05, 0.07, 4.1, 1.0, 0.36, 0);
  strip(0.05, 0.07, 4.1, -1.0, 0.36, 0);
  strip(1.8, 0.09, 0.05, 0, 0.66, -2.27, tailMat); // crisp red LED tail bar
  const head = new THREE.MeshBasicMaterial({ color: glow(0xfff8ea, 1.5) });
  strip(0.45, 0.06, 0.05, 0.6, 0.4, 2.32, head);
  strip(0.45, 0.06, 0.05, -0.6, 0.4, 2.32, head);

  // Spoiler (dark carbon trailing edge keeps rear silhouette sharp in daylight)
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x222938, metalness: 0.45, roughness: 0.35 });
  strip(0.08, 0.3, 0.08, 0.7, 0.95, -1.95, carbonMat);
  strip(0.08, 0.3, 0.08, -0.7, 0.95, -1.95, carbonMat);
  strip(2.0, 0.06, 0.45, 0, 1.12, -2.0, paint);
  strip(2.0, 0.04, 0.04, 0, 1.12, -2.23, carbonMat);

  // Nitro halo shell (back faces, additive) — faint idle, bright while boosting
  const shellMat = new THREE.MeshBasicMaterial({
    color: glow(hex, 1.5),
    transparent: true,
    opacity: 0.1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const shell = new THREE.Mesh(hullGeo, shellMat);
  shell.scale.set(1.12, 1.18, 1.06);
  shell.position.y = -0.04;
  body.add(shell);

  // Wheels: pivot (steer) → spinner (roll) → tyre + glowing rim
  const tyreGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.32, 18).rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1e222a, roughness: 0.85, metalness: 0.05 });
  const rimGeo = new THREE.TorusGeometry(0.26, 0.035, 6, 20).rotateY(Math.PI / 2);
  const frontPivots: THREE.Object3D[] = [];
  const spinners: THREE.Object3D[] = [];
  for (const [x, z] of [
    [0.98, 1.45],
    [-0.98, 1.45],
    [0.98, -1.45],
    [-0.98, -1.45],
  ]) {
    const pivot = new THREE.Object3D();
    pivot.position.set(x, 0.38, z);
    const spinner = new THREE.Object3D();
    spinner.add(new THREE.Mesh(tyreGeo, tyreMat));
    const rim = new THREE.Mesh(rimGeo, stripMat);
    rim.position.x = Math.sign(x) * 0.17;
    spinner.add(rim);
    pivot.add(spinner);
    root.add(pivot);
    spinners.push(spinner);
    if (z > 0) frontPivots.push(pivot);
  }

  // Soft contact blob shadow directly beneath the chassis (grounds cars in bright daylight)
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture(),
    transparent: true,
    opacity: RENDER.carShadowOpacity,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 5.75), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.036;
  shadow.renderOrder = 1;
  root.add(shadow);

  // Underglow rim pool on the road (subtle in normal cruising so contact shadow stays crisp; flares on nitro)
  const underglowMat = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    color: glow(hex, 0.85),
    transparent: true,
    opacity: RENDER.carUnderglowOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 6.2), underglowMat);
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.045;
  under.renderOrder = 2;
  root.add(under);

  // Exhaust flames (nitro — vivid cyan-core / hot-magenta daylight plumes)
  const flameGeo = new THREE.ConeGeometry(0.2, 1.6, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.8);
  const flameMat = new THREE.MeshBasicMaterial({
    color: glow(0xff2ec8, 1.85).lerp(glow(0x40f4ff, 1.85), 0.36),
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flames: THREE.Mesh[] = [];
  for (const x of [-0.5, 0.5]) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(x, 0.5, -2.25);
    f.visible = false;
    body.add(f);
    flames.push(f);
  }

  carMaterials.push({ paint, base: color.clone(), shadow: shadowMat, underglow: underglowMat });
  body.traverse(o => {
    if (o instanceof THREE.Mesh && !Array.isArray(o.material) && !o.material.transparent) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  root.rotation.order = 'YXZ';
  body.rotation.order = 'YXZ';
  return { root, body, frontPivots, spinners, shellMat, underglowMat, stripMat, flames, color };
}
