import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PaintSpec } from '../customization';
import type { CarVisual } from '../carMesh';
import { RENDER } from '../../render/renderConfig';
import { glow } from '../../track/trackMesh';

export type Part = 'paint' | 'accent' | 'dark' | 'glass' | 'head' | 'tail' | 'strip' | 'chrome' | 'lens' | 'marker';
export type Parts = Record<Part, THREE.BufferGeometry[]>;
export interface Anchor { name: string; x: number; y: number; z: number }
export interface AxleStyle { radius: number; width: number; track: number }
export interface ModelStyle {
  front: AxleStyle; rear: AxleStyle;
  ride: { front: number; rear: number };
  rim: 'five-spoke' | 'deep-dish' | 'turbine';
  caliper: number;
  neon: boolean;
}
export interface ModelGeometry { parts: Partial<Record<Part, THREE.BufferGeometry>>; anchors: Anchor[] }
export const newParts = (): Parts => ({ paint: [], accent: [], dark: [], glass: [], head: [], tail: [], strip: [], chrome: [], lens: [], marker: [] });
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
function paintColor(base: THREE.Color, out: THREE.Color) {
  out.copy(base).multiplyScalar(0.72 * RENDER.carPaintBoost);
  const peak = Math.max(out.r, out.g, out.b);
  if (peak > 0.8) out.multiplyScalar(0.8 / peak);
  return out;
}
/** Sun specular can exceed HDR white even with capped albedo. Reserve HDR for actual lamps/FX. */
function boundedReflections<T extends THREE.MeshStandardMaterial>(mat: T): T {
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      outgoingLight *= min(1.0, 0.98 / max(carPeak, 0.0001));
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey = () => 'car-bounded-reflections-v1';
  return mat;
}
export function paintMaterial(spec: PaintSpec) {
  const mat = new THREE.MeshPhysicalMaterial({ ...finishes[spec.finish] });
  const base = new THREE.Color(spec.base);
  paintColor(base, mat.color);
  // A softer clearcoat keeps pale paint/accents from becoming broad white bloom patches in sun.
  const light = THREE.MathUtils.smoothstep(Math.max(base.r, base.g, base.b), 0.5, 0.9);
  mat.clearcoat *= 1 - 0.75 * light;
  mat.clearcoatRoughness = Math.max(mat.clearcoatRoughness, 0.22 + light * 0.16);
  mat.roughness = Math.max(mat.roughness, 0.26 + light * 0.13);
  return boundedReflections(mat);
}
export function refreshCarMaterials() {
  for (const entry of materials) {
    for (const p of entry.paints) paintColor(p.base, p.material.color);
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

interface WheelGeometry { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; brake: THREE.BufferGeometry; caliper: THREE.BufferGeometry }
const wheels = new Map<string, WheelGeometry>();
function wheelGeometry(axle: AxleStyle, style: ModelStyle) {
  const key = `${style.rim}:${axle.radius}:${axle.width}`;
  const cached = wheels.get(key); if (cached) return cached;
  const { radius: r, width } = axle, rimR = r * 0.69;
  // Rounded shoulder and a separate sidewall bead, rather than a square black cylinder.
  const tyre: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(r, r, width * 0.8, 40).rotateZ(Math.PI / 2)];
  const rim: THREE.BufferGeometry[] = [], brake: THREE.BufferGeometry[] = [], caliper: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const face = side * width * 0.51, dish = style.rim === 'deep-dish' ? 0.055 : 0;
    tyre.push(new THREE.TorusGeometry(r * 0.9, r * 0.1, 8, 40).rotateY(Math.PI / 2).translate(side * width * 0.4, 0, 0));
    tyre.push(new THREE.TorusGeometry(r * 0.79, 0.009, 5, 40).rotateY(Math.PI / 2).translate(face, 0, 0));
    rim.push(new THREE.TorusGeometry(rimR, 0.019, 8, 40).rotateY(Math.PI / 2).translate(face, 0, 0));
    if (dish) rim.push(new THREE.CylinderGeometry(rimR, rimR, dish, 40, 1, true).rotateZ(Math.PI / 2).translate(face - side * dish / 2, 0, 0));
    rim.push(new THREE.CylinderGeometry(0.06, 0.06, 0.025, 16).rotateZ(Math.PI / 2).translate(face - side * dish, 0, 0));
    const count = style.rim === 'turbine' ? 12 : 5;
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      const spoke = new THREE.BoxGeometry(0.025, rimR * 0.8, style.rim === 'deep-dish' ? 0.065 : 0.032);
      if (style.rim === 'turbine') spoke.rotateX(0.32);
      rim.push(spoke.translate(0, rimR * 0.57, 0).rotateX(a).translate(face - side * dish, 0, 0));
    }
    brake.push(new THREE.CylinderGeometry(rimR * 0.83, rimR * 0.83, 0.015, 32).rotateZ(Math.PI / 2).translate(face - side * (dish + 0.025), 0, 0));
    caliper.push(box(0.045, 0.14, 0.07, face - side * (dish + 0.008), 0.025, -rimR * 0.65));
  }
  const built = { tyre: merge(tyre), rim: merge(rim), brake: merge(brake), caliper: merge(caliper) };
  wheels.set(key, built); return built;
}
let planes: THREE.PlaneGeometry[] | undefined;
function poolPlanes() {
  if (!planes) {
    planes = [new THREE.PlaneGeometry(2.8, 5.2), new THREE.PlaneGeometry(3.5, 6.2)];
    for (const g of planes) g.userData.appLifetime = true;
  }
  return planes;
}

export function buildVisual(geometry: ModelGeometry, spec: PaintSpec, style: ModelStyle): CarVisual {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); root.rotation.order = body.rotation.order = 'YXZ';
  const color = new THREE.Color(spec.base);
  const paint = paintMaterial(spec), accent = paintMaterial({ ...spec, base: spec.accent ?? spec.base });
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(spec.base, 2.2) });
  const mats: Record<Part, THREE.Material> = {
    paint, accent, strip: stripMat,
    dark: new THREE.MeshStandardMaterial({ color: 0x0c1118, roughness: 0.62, metalness: 0.18 }),
    glass: boundedReflections(new THREE.MeshPhysicalMaterial({ color: 0x263c49, roughness: 0.2, metalness: 0.25, clearcoat: 0.35 })),
    head: new THREE.MeshBasicMaterial({ color: glow(0xfff3dc, 1.3) }),
    tail: new THREE.MeshBasicMaterial({ color: glow(0xff1835, 1.95) }),
    chrome: boundedReflections(new THREE.MeshStandardMaterial({ color: 0x9ba4ac, roughness: 0.24, metalness: 0.92 })),
    lens: boundedReflections(new THREE.MeshPhysicalMaterial({ color: 0xb3c5cc, roughness: 0.22, metalness: 0, transparent: true, opacity: 0.25, depthWrite: false, clearcoat: 0.25 })),
    marker: new THREE.MeshStandardMaterial({ color: 0xc46b16, roughness: 0.32 }),
  };
  for (const key of Object.keys(geometry.parts) as Part[]) {
    const mesh = new THREE.Mesh(geometry.parts[key], mats[key]);
    mesh.name = `body_${key}`;
    if (key === 'strip') mesh.visible = style.neon;
    mesh.castShadow = mesh.receiveShadow = true; body.add(mesh);
  }
  const frontPivots: THREE.Object3D[] = [], spinners: THREE.Object3D[] = [];
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x191c22, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: style.rim === 'turbine' ? 0x606b76 : 0xaeb6bd, roughness: 0.3, metalness: 0.85 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x666c70, roughness: 0.64, metalness: 0.8 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: style.caliper, roughness: 0.44, metalness: 0.35 });
  for (const z of [1.45, -1.45]) for (const side of [1, -1]) {
    const axle = z > 0 ? style.front : style.rear, x = side * axle.track;
    const wheel = wheelGeometry(axle, style);
    const pivot = new THREE.Object3D(), spinner = new THREE.Object3D();
    pivot.position.set(x, axle.radius, z); pivot.add(spinner); root.add(pivot);
    spinner.userData.wheelRadius = axle.radius;
    spinner.add(new THREE.Mesh(wheel.tyre, tyreMat), new THREE.Mesh(wheel.rim, rimMat));
    // Brakes steer with the upright but never spin with the rim.
    pivot.add(new THREE.Mesh(wheel.brake, brakeMat), new THREE.Mesh(wheel.caliper, caliperMat));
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
  // A missing optional group must not leave an undisposed per-car material behind.
  for (const key of Object.keys(mats) as Part[]) if (!geometry.parts[key]) mats[key].dispose();
  const entry = { paints: [{ material: paint, base: color.clone() },
    { material: accent, base: new THREE.Color(spec.accent ?? spec.base) }], shadow, under: underglowMat };
  materials.add(entry);
  paint.addEventListener('dispose', () => materials.delete(entry));
  return { root, body, frontPivots, spinners, underglowMat, stripMat, color };
}

