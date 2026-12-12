import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PaintSpec } from '../customization';
import type { CarVisual } from '../carMesh';
import { RENDER } from '../../render/renderConfig';
import { glow } from '../../track/trackMesh';

export type Part = 'paint' | 'accent' | 'dark' | 'glass' | 'head' | 'tail' | 'strip';
export type Parts = Record<Part, THREE.BufferGeometry[]>;
export interface Anchor { name: string; x: number; y: number; z: number }
export interface ModelGeometry { parts: Record<Part, THREE.BufferGeometry>; anchors: Anchor[] }
export const newParts = (): Parts => ({ paint: [], accent: [], dark: [], glass: [], head: [], tail: [], strip: [] });
export function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}
/** Extrude a side silhouette in +Z travel coordinates. */
export function profile(points: [number, number][], width: number, x = 0, bevel = 0.03) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 })
    .translate(0, 0, -width / 2).rotateY(-Math.PI / 2).translate(x, 0, 0);
}
export function merge(parts: THREE.BufferGeometry[]) {
  const normalized = parts.map(g => g.index ? g.toNonIndexed() : g);
  const result = mergeGeometries(normalized, false)!;
  for (const g of new Set([...parts, ...normalized])) g.dispose();
  result.clearGroups();
  result.userData.appLifetime = true;
  return result;
}

const finishes = {
  gloss: { metalness: 0.18, roughness: 0.23, clearcoat: 0.9, clearcoatRoughness: 0.12 },
  metallic: { metalness: 0.75, roughness: 0.29, clearcoat: 0.65, clearcoatRoughness: 0.18 },
  matte: { metalness: 0.08, roughness: 0.85, clearcoat: 0, clearcoatRoughness: 0.8 },
  pearl: { metalness: 0.3, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 0.45, iridescenceIOR: 1.35 },
};
const materials = new Set<{ paints: { material: THREE.MeshPhysicalMaterial; base: THREE.Color }[];
  shadow: THREE.MeshBasicMaterial; under: THREE.MeshBasicMaterial }>();
export function paintMaterial(spec: PaintSpec) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(spec.base).multiplyScalar(0.72 * RENDER.carPaintBoost), ...finishes[spec.finish] });
}
export function refreshCarMaterials() {
  for (const entry of materials) {
    for (const p of entry.paints) p.material.color.copy(p.base).multiplyScalar(0.72 * RENDER.carPaintBoost);
    entry.shadow.opacity = RENDER.carShadowOpacity;
    entry.under.opacity = RENDER.carUnderglowOpacity;
  }
}
export function clearCarMaterials() { materials.clear(); }

// Data textures also allow model construction in Node. Only these two textures live for the app.
let textures: THREE.DataTexture[] | undefined;
function pools() {
  if (textures) return textures;
  textures = [false, true].map(ring => {
    const data = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const r = Math.hypot((x - 31.5) / 32, (y - 31.5) / 32);
      const i = (y * 64 + x) * 4;
      const a = ring ? Math.exp(-(((r - 0.63) / 0.19) ** 2)) : Math.max(0, 1 - r ** 3);
      data[i] = ring ? 255 : 8; data[i + 1] = ring ? 255 : 12; data[i + 2] = ring ? 255 : 24;
      data[i + 3] = Math.round(Math.max(0, 1 - r) * a * 255);
    }
    const t = new THREE.DataTexture(data, 64, 64);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true; t.userData.appLifetime = true;
    return t;
  });
  return textures;
}

let wheels: { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry } | undefined;
function wheelGeometry() {
  if (wheels) return wheels;
  const tyre: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.38, 0.38, 0.3, 32).rotateZ(Math.PI / 2)];
  const rim: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    tyre.push(new THREE.TorusGeometry(0.32, 0.028, 6, 32).rotateY(Math.PI / 2).translate(side * 0.15, 0, 0));
    rim.push(new THREE.TorusGeometry(0.255, 0.025, 6, 32).rotateY(Math.PI / 2).translate(side * 0.157, 0, 0));
    rim.push(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 12).rotateZ(Math.PI / 2).translate(side * 0.165, 0, 0));
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      rim.push(new THREE.BoxGeometry(0.025, 0.23, 0.042).translate(0, 0.14, 0).rotateX(a).translate(side * 0.16, 0, 0));
    }
  }
  wheels = { tyre: merge(tyre), rim: merge(rim) };
  return wheels;
}
let planes: THREE.PlaneGeometry[] | undefined;
function poolPlanes() {
  if (!planes) {
    planes = [new THREE.PlaneGeometry(2.8, 5.2), new THREE.PlaneGeometry(3.5, 6.2)];
    for (const g of planes) g.userData.appLifetime = true;
  }
  return planes;
}

export function buildVisual(geometry: ModelGeometry, spec: PaintSpec): CarVisual {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); root.rotation.order = body.rotation.order = 'YXZ';
  const color = new THREE.Color(spec.base);
  const paint = paintMaterial(spec), accent = paintMaterial({ ...spec, base: spec.accent ?? spec.base });
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(spec.base, 2.2) });
  const mats: Record<Part, THREE.Material> = {
    paint, accent, strip: stripMat,
    dark: new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.55, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x183247, roughness: 0.13, metalness: 0.85 }),
    head: new THREE.MeshBasicMaterial({ color: glow(0xfff3dc, 1.5) }),
    tail: new THREE.MeshBasicMaterial({ color: glow(0xff1835, 1.95) }),
  };
  for (const key of Object.keys(geometry.parts) as Part[]) {
    const mesh = new THREE.Mesh(geometry.parts[key], mats[key]);
    mesh.castShadow = mesh.receiveShadow = true; body.add(mesh);
  }
  const frontPivots: THREE.Object3D[] = [], spinners: THREE.Object3D[] = [];
  const wheel = wheelGeometry();
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb5c0cd, roughness: 0.28, metalness: 0.8 });
  for (const z of [1.45, -1.45]) for (const x of [0.98, -0.98]) {
    const pivot = new THREE.Object3D(), spinner = new THREE.Object3D();
    pivot.position.set(x, 0.38, z); pivot.add(spinner); root.add(pivot);
    spinner.add(new THREE.Mesh(wheel.tyre, tyreMat), new THREE.Mesh(wheel.rim, rimMat));
    spinners.push(spinner); if (z > 0) frontPivots.push(pivot);
    const empty = new THREE.Object3D(); empty.name = `fx_wheel_${z > 0 ? 'F' : 'R'}${x > 0 ? 'L' : 'R'}`;
    empty.position.set(x, 0, z); root.add(empty);
  }
  for (const a of geometry.anchors) {
    const node = new THREE.Object3D(); node.name = a.name; node.position.set(a.x, a.y, a.z);
    if (a.name.startsWith('fx_exhaust')) node.rotation.y = Math.PI;
    body.add(node);
  }
  const [shadowMap, glowMap] = pools();
  const shadow = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: RENDER.carShadowOpacity });
  const underglowMat = new THREE.MeshBasicMaterial({ map: glowMap, color: glow(spec.base, 0.85), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, opacity: RENDER.carUnderglowOpacity });
  for (const [i, mat] of [shadow, underglowMat].entries()) {
    const m = new THREE.Mesh(poolPlanes()[i], mat); m.rotation.x = -Math.PI / 2;
    m.position.y = 0.036 + i * 0.009; m.renderOrder = i + 1; root.add(m);
  }
  const entry = { paints: [{ material: paint, base: color.clone() },
    { material: accent, base: new THREE.Color(spec.accent ?? spec.base) }], shadow, under: underglowMat };
  materials.add(entry);
  paint.addEventListener('dispose', () => materials.delete(entry));
  return { root, body, frontPivots, spinners, underglowMat, stripMat, color };
}

