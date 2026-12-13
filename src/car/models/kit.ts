import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarMods, LiveryPattern, PaintSpec } from '../customization';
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
  camber?: { front: number; rear: number };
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
  gloss: { metalness: 0.24, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.08 },
  metallic: { metalness: 0.82, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.1 },
  matte: { metalness: 0.12, roughness: 0.72, clearcoat: 0.08, clearcoatRoughness: 0.65 },
  pearl: { metalness: 0.36, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.08, iridescence: 0.65, iridescenceIOR: 1.38 },
};
const materials = new Set<{ paints: { material: THREE.MeshPhysicalMaterial; base: THREE.Color }[];
  shadow: THREE.MeshBasicMaterial; under: THREE.MeshBasicMaterial }>();
function paintColor(base: THREE.Color, out: THREE.Color) {
  out.copy(base).multiplyScalar(0.72 * RENDER.carPaintBoost);
  const peak = Math.max(out.r, out.g, out.b);
  if (peak > 0.8) out.multiplyScalar(0.8 / peak);
  return out;
}
/** Sun specular can exceed HDR white even with capped albedo. Keep crisp glints just under bloom threshold (1.3). */
function boundedReflections<T extends THREE.MeshStandardMaterial>(mat: T): T {
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      outgoingLight *= min(1.0, 1.18 / max(carPeak, 0.0001));
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey = () => 'car-bounded-reflections-v2';
  return mat;
}

let carbonBump: THREE.DataTexture | undefined;
/** Node-safe 2x2 twill carbon-fiber weave bump map for splitters, diffusers, and aero trim. */
function carbonTexture() {
  if (carbonBump) return carbonBump;
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const phase = (x + y) % 4;
    const band = ((x >> 1) + (y >> 1)) & 1;
    const v = phase < 2 ? (band ? 225 : 155) : (band ? 75 : 115);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 16);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.userData.appLifetime = true;
  carbonBump = t;
  return t;
}

const liveries = new Map<LiveryPattern, THREE.DataTexture | null>();
/** Node-safe procedural livery map aligned to planar body UVs (u=0.5 centreline, v=0 rear..1 front). */
function liveryTexture(pattern: LiveryPattern): THREE.DataTexture | null {
  if (pattern === 'clean') return null;
  if (liveries.has(pattern)) return liveries.get(pattern)!;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1);
    const v = y / (size - 1);
    const du = Math.abs(u - 0.5);
    let r = 255, g = 255, b = 255;
    if (pattern === 'stripes') {
      if ((du >= 0.025 && du <= 0.088) || (du >= 0.105 && du <= 0.125)) {
        r = 34; g = 38; b = 48;
      }
    } else if (pattern === 'kanjo') {
      const diag = v + du * 1.15;
      if (du >= 0.21 && ((diag >= 0.68 && diag <= 0.90) || (diag >= 0.96 && diag <= 1.03))) {
        r = 32; g = 36; b = 46;
      }
      if (du >= 0.28 && du <= 0.42 && v >= 0.46 && v <= 0.58) {
        r = 26; g = 30; b = 40;
      }
    } else if (pattern === 'carbon-hood') {
      if (v >= 0.63 && du <= 0.235) {
        const phase = (x + y) % 4;
        const shade = phase < 2 ? 68 : 34;
        r = shade; g = shade + 2; b = shade + 6;
      }
    }
    const i = (y * size + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.userData.appLifetime = true;
  liveries.set(pattern, t);
  return t;
}

export function paintMaterial(spec: PaintSpec, livery: LiveryPattern = 'clean') {
  const mat = new THREE.MeshPhysicalMaterial({ ...finishes[spec.finish] });
  const map = liveryTexture(livery);
  if (map) mat.map = map;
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
    const boost = (entry.under.userData.boost as number | undefined) ?? 1;
    entry.under.opacity = Math.min(0.85, RENDER.carUnderglowOpacity * boost);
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
  const { radius: r, width } = axle;
  const rimR = r * 0.74;
  // Open-ended tread cylinder so concave spokes, lug nuts, rotors, and calipers stay cleanly visible.
  const tyre: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(r, r, width * 0.78, 40, 1, true).rotateZ(Math.PI / 2)];
  const rim: THREE.BufferGeometry[] = [], brake: THREE.BufferGeometry[] = [], caliper: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const face = side * width * 0.51;
    const dish = style.rim === 'deep-dish' ? 0.07 : style.rim === 'turbine' ? 0.025 : 0.032;
    const concave = style.rim === 'turbine' ? 0.022 : 0.042;
    const outerX = face - side * dish;
    const hubX = outerX - side * concave;
    // Hollow sidewall ring + rounded performance tyre shoulder + stretched bead protector.
    tyre.push(new THREE.RingGeometry(rimR * 0.98, r * 0.91, 40).rotateY(side * Math.PI / 2).translate(side * width * 0.42, 0, 0));
    tyre.push(new THREE.TorusGeometry(r * 0.91, r * 0.09, 9, 40).rotateY(Math.PI / 2).translate(side * width * 0.39, 0, 0));
    tyre.push(new THREE.TorusGeometry(r * 0.81, 0.011, 6, 40).rotateY(Math.PI / 2).translate(face * 0.96, 0, 0));
    // Stepped barrel lip + inner rim barrel + recessed hub & centre bore.
    rim.push(new THREE.TorusGeometry(rimR, 0.016, 8, 40).rotateY(Math.PI / 2).translate(face, 0, 0));
    rim.push(new THREE.CylinderGeometry(rimR, rimR * 0.96, dish + 0.015, 40, 1, true)
      .rotateZ(Math.PI / 2).translate(face - side * (dish + 0.015) / 2, 0, 0));
    rim.push(new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, width * 0.42, 32, 1, true)
      .rotateZ(Math.PI / 2).translate(outerX - side * width * 0.21, 0, 0));
    rim.push(new THREE.CylinderGeometry(0.068, 0.074, 0.024, 20).rotateZ(Math.PI / 2).translate(hubX, 0, 0));

    // Lug nuts (or centre-lock hex nut on turbine).
    if (style.rim === 'turbine') {
      rim.push(new THREE.TorusGeometry(rimR * 0.92, 0.013, 6, 40).rotateY(Math.PI / 2).translate(outerX - side * 0.005, 0, 0));
      rim.push(new THREE.CylinderGeometry(0.048, 0.054, 0.028, 6).rotateZ(Math.PI / 2).translate(hubX + side * 0.014, 0, 0));
    } else {
      const lugs = style.rim === 'five-spoke' ? 6 : 5;
      for (let i = 0; i < lugs; i++) {
        const la = i * Math.PI * 2 / lugs;
        rim.push(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 6).rotateZ(Math.PI / 2)
          .translate(hubX + side * 0.012, Math.cos(la) * 0.044, Math.sin(la) * 0.044));
      }
    }

    const spokeCount = style.rim === 'turbine' ? 10 : style.rim === 'five-spoke' ? 6 : 5;
    const innerR = 0.058;
    const outerR = rimR * 0.95;
    const midR = (innerR + outerR) / 2;
    const spokeLen = outerR - innerR;
    const tilt = Math.atan2(concave, spokeLen);
    const xMid = (hubX + outerX) / 2;
    for (let i = 0; i < spokeCount; i++) {
      const a = i * Math.PI * 2 / spokeCount;
      const wZ = style.rim === 'deep-dish' ? 0.048 : style.rim === 'five-spoke' ? 0.038 : 0.026;
      const spoke = new THREE.BoxGeometry(0.022, spokeLen, wZ);
      if (style.rim === 'turbine') spoke.rotateX(0.36);
      // Tilt spoke radially inward toward the hub so the wheel reads genuinely concave.
      spoke.rotateZ(-side * tilt);
      rim.push(spoke.translate(xMid, midR, 0).rotateX(a));
    }

    const rotorX = hubX - side * 0.018;
    brake.push(new THREE.CylinderGeometry(rimR * 0.84, rimR * 0.84, 0.014, 32).rotateZ(Math.PI / 2).translate(rotorX, 0, 0));
    // Sculpted multi-piston caliper tucked safely behind the spoke cone.
    caliper.push(box(0.044, 0.145, 0.072, rotorX + side * 0.01, 0.035, -rimR * 0.63));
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

export function buildVisual(geometry: ModelGeometry, spec: PaintSpec, style: ModelStyle, mods?: CarMods): CarVisual {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); root.rotation.order = body.rotation.order = 'YXZ';
  const color = new THREE.Color(spec.base);
  const glowHex = mods?.underglowColor ?? spec.base;
  const glowBoost = mods?.underglowBoost ?? 1;
  const paint = paintMaterial(spec, mods?.livery ?? 'clean');
  const accent = paintMaterial({ ...spec, base: spec.accent ?? spec.base });
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(glowHex, 2.2) });
  const customStrip = mods?.underglowColor != null && glowBoost > 1;
  const mats: Record<Part, THREE.Material> = {
    paint, accent, strip: stripMat,
    dark: boundedReflections(new THREE.MeshStandardMaterial({
      color: 0x11151d, roughness: 0.42, metalness: 0.25,
      bumpMap: carbonTexture(), bumpScale: 0.008,
    })),
    glass: boundedReflections(new THREE.MeshPhysicalMaterial({
      color: 0x0d1824, roughness: 0.08, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05,
    })),
    head: new THREE.MeshBasicMaterial({ color: glow(mods?.headlightColor ?? 0xf2f8ff, 1.45) }),
    tail: new THREE.MeshBasicMaterial({ color: glow(0xff1430, 2.2) }),
    chrome: boundedReflections(new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.18, metalness: 0.94 })),
    lens: boundedReflections(new THREE.MeshPhysicalMaterial({
      color: 0xc8d8e0, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 0.6,
    })),
    marker: new THREE.MeshStandardMaterial({ color: 0xd9481c, roughness: 0.3 }),
  };
  for (const key of Object.keys(geometry.parts) as Part[]) {
    const mesh = new THREE.Mesh(geometry.parts[key], mats[key]);
    mesh.name = `body_${key}`;
    if (key === 'strip') mesh.visible = (style.neon || customStrip) && glowBoost > 0;
    mesh.castShadow = mesh.receiveShadow = true; body.add(mesh);
  }
  const rideOffset = mods?.stanceDrop ?? 0;
  body.userData.rideOffset = rideOffset;
  body.position.y = rideOffset;

  const frontPivots: THREE.Object3D[] = [], spinners: THREE.Object3D[] = [];
  const wheelStyle = mods?.rim ? { ...style, rim: mods.rim } : style;
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9 });
  const rimHex = mods?.rimColor ?? (wheelStyle.rim === 'turbine' ? 0x596370 : wheelStyle.rim === 'deep-dish' ? 0xcad2da : 0x8c96a2);
  const rimRoughness = mods?.rimRoughness ?? 0.22;
  const rimMat = boundedReflections(new THREE.MeshStandardMaterial({ color: rimHex, roughness: rimRoughness, metalness: rimRoughness > 0.5 ? 0.35 : 0.88 }));
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x6f767c, roughness: 0.52, metalness: 0.84 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: mods?.caliperColor ?? style.caliper, roughness: 0.34, metalness: 0.42 });
  const camber = style.camber ?? { front: 0.02, rear: 0.038 };
  const camberAdd = mods?.camberAdd ?? 0;
  for (const z of [1.45, -1.45]) for (const side of [1, -1]) {
    const axle = z > 0 ? style.front : style.rear, x = side * axle.track;
    const wheel = wheelGeometry(axle, wheelStyle);
    const pivot = new THREE.Object3D(), spinner = new THREE.Object3D();
    pivot.rotation.order = 'YXZ';
    pivot.rotation.z = side * ((z > 0 ? camber.front : camber.rear) + camberAdd);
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
  const underglowMat = new THREE.MeshBasicMaterial({
    map: glowMap, color: glow(glowHex, 0.85), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
    opacity: Math.min(0.85, RENDER.carUnderglowOpacity * glowBoost),
  });
  underglowMat.userData.customColor = mods?.underglowColor ?? null;
  underglowMat.userData.boost = glowBoost;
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

