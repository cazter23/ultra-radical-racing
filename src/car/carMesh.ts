import * as THREE from 'three';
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
function radialTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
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
    color: color.clone().multiplyScalar(0.22),
    metalness: 0.85,
    roughness: 0.28,
    emissive: color.clone().multiplyScalar(0.05),
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x07070f, metalness: 1, roughness: 0.08 });
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(hex, 3) });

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
  strip(1.8, 0.09, 0.05, 0, 0.66, -2.27); // tail bar
  const head = new THREE.MeshBasicMaterial({ color: glow(0xffffff, 3) });
  strip(0.45, 0.06, 0.05, 0.6, 0.4, 2.32, head);
  strip(0.45, 0.06, 0.05, -0.6, 0.4, 2.32, head);

  // Spoiler
  strip(0.08, 0.3, 0.08, 0.7, 0.95, -1.95, paint);
  strip(0.08, 0.3, 0.08, -0.7, 0.95, -1.95, paint);
  strip(2.0, 0.06, 0.45, 0, 1.12, -2.0, paint);
  strip(2.0, 0.04, 0.04, 0, 1.12, -2.23);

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
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x050508, roughness: 0.9 });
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

  // Underglow pool on the road
  const underglowMat = new THREE.MeshBasicMaterial({
    map: radialTexture(),
    color: glow(hex, 1.2),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.2), underglowMat);
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.05;
  root.add(under);

  // Exhaust flames (nitro)
  const flameGeo = new THREE.ConeGeometry(0.2, 1.6, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.8);
  const flameMat = new THREE.MeshBasicMaterial({
    color: glow(hex, 1.6).lerp(glow(0xffffff, 1.6), 0.35),
    transparent: true,
    opacity: 0.75,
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

  root.rotation.order = 'YXZ';
  body.rotation.order = 'YXZ';
  return { root, body, frontPivots, spinners, shellMat, underglowMat, stripMat, flames, color };
}
