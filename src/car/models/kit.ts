import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarMods, LiveryPattern, PaintSpec } from '../customization';
import { CREWS } from '../crews';
import { crewAtlas, applyGraphics } from './crewDecals';
import type { CarVisual } from '../carMesh';
import { RENDER } from '../../render/renderConfig';
import { glow } from '../../track/trackMesh';

export type Part = 'blade' | 'paint' | 'accent' | 'dark' | 'glass' | 'head' | 'tail' | 'strip' | 'chrome' | 'lens' | 'marker';
export type Parts = Record<Part, THREE.BufferGeometry[]>;
export interface Anchor { name: string; x: number; y: number; z: number }
export interface AxleStyle { radius: number; width: number; track: number }
export interface ModelStyle {
  headSegments: number;
  lampSegments: number;
  front: AxleStyle; rear: AxleStyle;
  ride: { front: number; rear: number };
  camber?: { front: number; rear: number };
  rim: 'five-spoke' | 'deep-dish' | 'turbine';
  caliper: number;
  neon: boolean;
  boostHex: number;
}
export interface CarSurfaceUniforms {
  uMotionPhase: { value: number };
  uSpeedHighlight: { value: number };
  uTunnelLevel: { value: number };
  uTunnelWave: { value: number };
  uTunnelPortal: { value: number };
  uTunnelColor: { value: THREE.Color };
  uBoostRear: { value: number };
  uBoostColor: { value: THREE.Color };
}
export interface RotorHeatUniform { value: number }
export interface ModelGeometry { quarter:number; parts: Partial<Record<Part, THREE.BufferGeometry>>; anchors: Anchor[] }
export const newParts = (): Parts => ({ blade: [], paint: [], accent: [], dark: [], glass: [], head: [], tail: [], strip: [], chrome: [], lens: [], marker: [] });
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
export type SurfaceKind = 'paint' | 'glass' | 'carbon' | 'chrome' | 'rim';

function createSurfaceUniforms(): CarSurfaceUniforms {
  return {
    uMotionPhase: { value: 0 },
    uSpeedHighlight: { value: 0 },
    uTunnelLevel: { value: 0 },
    uTunnelWave: { value: 0 },
    uTunnelPortal: { value: 0 },
    uTunnelColor: { value: new THREE.Color(0x20d8ff) },
    uBoostRear: { value: 0 },
    uBoostColor: { value: new THREE.Color(0xff6a1a) },
  };
}

/** Sun specular can exceed HDR white even with capped albedo. Keep crisp glints just under bloom threshold (1.3). */
function boundedReflections<T extends THREE.MeshStandardMaterial>(
  mat: T,
  surface?: CarSurfaceUniforms,
  kind: SurfaceKind = 'rim',
  sheenScale = 1,
): T {
  const tunnelWeight = kind === 'glass' ? 1.35 : kind === 'chrome' ? 1.2 : kind === 'carbon' ? 0.36 : 0.85 * sheenScale;
  const boostWeight = kind === 'glass' ? 0.25 : kind === 'carbon' ? 0.42 : kind === 'paint' ? 0.38 : 0.3;
  mat.onBeforeCompile = shader => {
    if (surface) {
      shader.uniforms.uMotionPhase = surface.uMotionPhase;
      shader.uniforms.uSpeedHighlight = surface.uSpeedHighlight;
      shader.uniforms.uTunnelLevel = surface.uTunnelLevel;
      shader.uniforms.uTunnelWave = surface.uTunnelWave;
      shader.uniforms.uTunnelPortal = surface.uTunnelPortal;
      shader.uniforms.uTunnelColor = surface.uTunnelColor;
      shader.uniforms.uBoostRear = surface.uBoostRear;
      shader.uniforms.uBoostColor = surface.uBoostColor;
      shader.uniforms.uSheenScale = { value: sheenScale };
      shader.vertexShader = 'varying vec3 vCarLocalPos, vCarLocalNorm;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vCarLocalPos = position;
          vCarLocalNorm = normal;
        `);
      const speedChunk = kind === 'glass'
        ? `vec3(0.82, 0.94, 1.0) * (sweepA * 0.26 + sweepB * 0.14) * (0.35 + 0.65 * carFresnel)`
        : kind === 'carbon'
          ? `vec3(0.65, 0.72, 0.82) * sweepA * 0.06 * (0.2 + 0.8 * carFresnel)`
          : kind === 'chrome'
            ? `vec3(1.0, 0.98, 0.94) * (sweepA * 0.22 + sweepB * 0.12) * (0.3 + 0.7 * carFresnel)`
            : `vec3(0.95, 0.98, 1.0) * (sweepA * 0.14 + sweepB * 0.08) * angleMask * uSheenScale`;
      shader.fragmentShader = `
        uniform float uMotionPhase, uSpeedHighlight, uTunnelLevel, uTunnelWave, uTunnelPortal, uBoostRear, uSheenScale;
        uniform vec3 uTunnelColor, uBoostColor;
        varying vec3 vCarLocalPos, vCarLocalNorm;
      ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
        float carNdotV = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
        float carFresnel = pow(1.0 - carNdotV, 3.0);
        if (uTunnelLevel > 0.001) {
          outgoingLight *= mix(1.0, 0.74 + 0.14 * uTunnelPortal, uTunnelLevel);
          float topMask = smoothstep(0.15, 0.75, vCarLocalNorm.y);
          float sideMask = smoothstep(0.25, 0.8, abs(vCarLocalNorm.x));
          float ribBand = 0.45 + 0.55 * (0.5 + 0.5 * sin(vCarLocalPos.z * 2.2 - uMotionPhase * 1.4));
          float overSweep = topMask * (0.28 + 0.72 * carFresnel) * mix(uTunnelWave, 1.0, 0.35 * uTunnelPortal);
          float flankSweep = sideMask * (0.22 + 0.78 * carFresnel) * uTunnelWave;
          outgoingLight += (uTunnelColor * overSweep * 0.24 + vec3(0.08, 0.82, 1.0) * flankSweep * 0.22) * uTunnelLevel * ${tunnelWeight.toFixed(3)};
          outgoingLight += vec3(1.0, 0.92, 0.76) * uTunnelPortal * uTunnelLevel * (topMask * 0.16 + carFresnel * 0.18) * ribBand * ${tunnelWeight.toFixed(3)};
        }
        if (uSpeedHighlight > 0.001) {
          float sweepA = pow(0.5 + 0.5 * sin(vCarLocalPos.z * 1.85 + uMotionPhase), 6.0);
          float sweepB = pow(0.5 + 0.5 * sin(vCarLocalPos.z * 3.1 + uMotionPhase * 1.35 + 1.2), 8.0);
          float angleMask = smoothstep(-0.1, 0.75, vCarLocalNorm.y) * 0.6 + carFresnel * 0.75;
          outgoingLight += (${speedChunk}) * uSpeedHighlight;
        }
        if (uBoostRear > 0.001) {
          float rearZone = smoothstep(-1.2, -2.3, vCarLocalPos.z) * smoothstep(1.15, 0.15, vCarLocalPos.y);
          float rearFacing = smoothstep(0.2, -0.85, vCarLocalNorm.z) * 0.65 + carFresnel * 0.45;
          outgoingLight += uBoostColor * rearZone * rearFacing * uBoostRear * ${boostWeight.toFixed(3)};
        }
        float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.18 / max(carPeak, 0.0001));
        #include <opaque_fragment>
      `);
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.18 / max(carPeak, 0.0001));
        #include <opaque_fragment>
      `);
    }
  };
  mat.customProgramCacheKey = () => surface ? `car-surface-${kind}-v3` : 'car-bounded-reflections-v2';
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
  const crew = CREWS.find(c => c.id === pattern);
  if (crew) return crewAtlas(crew);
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

export function paintMaterial(spec: PaintSpec, livery: LiveryPattern = 'clean', surface?: CarSurfaceUniforms) {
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
  const sheenScale = spec.finish === 'matte' ? 0.2 : 1 - 0.55 * light;
  boundedReflections(mat, surface, 'paint', sheenScale);
  return mat;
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

    const spokeCount = style.rim === 'turbine' ? 10 : 5;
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
      if(style.rim==='five-spoke'){
        const fork=box(0.019,spokeLen*0.58,0.018,0,0,0);
        rim.push(fork.rotateX(0.39).rotateZ(-side*tilt)
          .translate(xMid+side*0.01,midR+0.034,0.031).rotateX(a));
      }
      rim.push(spoke.translate(xMid, midR, 0).rotateX(a));
    }

    const rotorX = hubX - side * 0.018;
    brake.push(new THREE.CylinderGeometry(rimR * 0.84, rimR * 0.84, 0.014, 32).rotateZ(Math.PI / 2).translate(rotorX, 0, 0));
    // Exposed friction band, slotted rotor and radial caliper bridge.
    brake.push(new THREE.RingGeometry(rimR*.69,rimR*.88,32)
      .rotateY(side*Math.PI/2).translate(rotorX+side*.008,0,0));
    for(let k=0;k<12;k++) tyre.push(box(.003,.034,.007,0,0,0)
      .rotateX(.38).translate(rotorX+side*.01,rimR*.75,0).rotateX(k*Math.PI/6));
    caliper.push(box(.04,.085,.092,rotorX+side*.01,.043,-rimR*.63));
    // Sculpted multi-piston caliper tucked safely behind the spoke cone.
    caliper.push(box(0.044, 0.145, 0.072, rotorX + side * 0.01, 0.035, -rimR * 0.63));
  }
  const built = { tyre: merge(tyre), rim: merge(rim), brake: merge(brake), caliper: merge(caliper) };
  // Rotor heat reads wheel-local coordinates, so merged rear brakes keep their glow ring.
  built.brake.setAttribute('rotorLocal', built.brake.attributes.position.clone());
  wheels.set(key, built); return built;
}

const lodMatrix = new THREE.Matrix4(), lodQuat = new THREE.Quaternion(), lodEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const lodPos = new THREE.Vector3(), lodScale = new THREE.Vector3(1, 1, 1);
function wheelMatrix(x: number, y: number, z: number, camberZ: number) {
  lodEuler.set(0, 0, camberZ);
  return lodMatrix.compose(lodPos.set(x, y, z), lodQuat.setFromEuler(lodEuler), lodScale).clone();
}
/** Bake copies of shared geometry into one app-lifetime geometry (one draw per material). */
function bake(entries: { geometry: THREE.BufferGeometry; matrix?: THREE.Matrix4; part?: number; hex?: number }[], keep: string[]) {
  const color = new THREE.Color();
  const pieces = entries.map(({ geometry, matrix, part, hex }) => {
    const g = new THREE.BufferGeometry();
    for (const name of keep) if (geometry.attributes[name]) g.setAttribute(name, geometry.attributes[name].clone());
    if (matrix) g.applyMatrix4(matrix);
    if (part != null) {
      const count = g.attributes.position.count;
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(count).fill(part), 1));
      color.set(part > 0 ? 0xffffff : hex ?? 0xffffff);
      const c = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    return g;
  });
  const result = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  result.userData.appLifetime = true;
  return result;
}

const rearBrakes = new Map<string, { brake: THREE.BufferGeometry; caliper: THREE.BufferGeometry }>();
/** Rear brakes never steer, so both corners share one brake and one caliper draw. */
function rearBrakeGeometry(axle: AxleStyle, style: ModelStyle, camberZ: number) {
  const key = `${style.rim}:${axle.radius}:${axle.width}:${axle.track}:${camberZ}`;
  const cached = rearBrakes.get(key); if (cached) return cached;
  const wheel = wheelGeometry(axle, style);
  const corners = [1, -1].map(side => wheelMatrix(side * axle.track, axle.radius, -1.45, side * camberZ));
  const built = {
    brake: bake(corners.map(matrix => ({ geometry: wheel.brake, matrix })), ['position', 'normal', 'rotorLocal']),
    caliper: bake(corners.map(matrix => ({ geometry: wheel.caliper, matrix })), ['position', 'normal']),
  };
  rearBrakes.set(key, built); return built;
}

/** Live-tunable distant-car swap (metres from the camera). Chase cameras sit well inside it. */
export const CAR_LOD = { distance: 80, hysteresis: 0.08 };
const FAR = { tyre: 0x15181e, dark: 0x141922, glass: 0x0b1622, chrome: 0xc2cbd4, marker: 0xd9481c };
const farBodies = new WeakMap<ModelGeometry, THREE.BufferGeometry>();
/** One vertex-coloured shell for paint, accent, wing, carbon, glass and brightwork. Lamps stay separate. */
function farBodyGeometry(geometry: ModelGeometry) {
  const cached = farBodies.get(geometry); if (cached) return cached;
  const entries: Parameters<typeof bake>[0] = [];
  const codes: [Part, number, number?][] = [
    ['paint', 1], ['accent', 2], ['blade', 2], ['dark', 0, FAR.dark], ['glass', 0, FAR.glass],
    ['chrome', 0, FAR.chrome], ['marker', 0, FAR.marker],
  ];
  for (const [key, part, hex] of codes) {
    const g = geometry.parts[key];
    if (g) entries.push({ geometry: g, part, hex });
  }
  const built = bake(entries, ['position', 'normal']);
  farBodies.set(geometry, built); return built;
}
const farWheelSets = new Map<string, THREE.BufferGeometry>();
function farWheelGeometry(style: ModelStyle, wheelStyle: ModelStyle, camberF: number, camberR: number) {
  const key = [wheelStyle.rim, style.front.radius, style.front.width, style.front.track,
    style.rear.radius, style.rear.width, style.rear.track, camberF, camberR].join(':');
  const cached = farWheelSets.get(key); if (cached) return cached;
  const entries: Parameters<typeof bake>[0] = [];
  for (const z of [1.45, -1.45]) for (const side of [1, -1]) {
    const axle = z > 0 ? style.front : style.rear;
    const wheel = wheelGeometry(axle, wheelStyle);
    const matrix = wheelMatrix(side * axle.track, axle.radius, z, side * (z > 0 ? camberF : camberR));
    entries.push({ geometry: wheel.tyre, matrix, part: 0, hex: FAR.tyre }, { geometry: wheel.rim, matrix, part: 3 });
  }
  const built = bake(entries, ['position', 'normal']);
  farWheelSets.set(key, built); return built;
}
function farMaterial(paint: THREE.Color, accent: THREE.Color, rim: THREE.Color) {
  const mat = boundedReflections(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.3 }));
  const bound = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    bound.call(mat, shader, renderer);
    // Live Color references: refreshCarMaterials() edits paint/accent in place and the far shell follows.
    shader.uniforms.uFarPaint = { value: paint };
    shader.uniforms.uFarAccent = { value: accent };
    shader.uniforms.uFarRim = { value: rim };
    shader.vertexShader = 'attribute float aPart; varying float vFarPart;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarPart = aPart;');
    shader.fragmentShader = 'uniform vec3 uFarPaint, uFarAccent, uFarRim; varying float vFarPart;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (vFarPart > 0.5) diffuseColor.rgb = vFarPart < 1.5 ? uFarPaint : vFarPart < 2.5 ? uFarAccent : uFarRim;`);
  };
  mat.customProgramCacheKey = () => 'car-far-lod-v1';
  return mat;
}
const lodA = new THREE.Vector3(), lodB = new THREE.Vector3();
/** Renderer-driven switch (WebGLRenderer calls update() on every LOD it projects). */
class CarDetailLod extends THREE.LOD {
  far = false;
  near: THREE.Object3D[] = [];
  distant: THREE.Object3D[] = [];
  override update(camera: THREE.Camera) {
    lodA.setFromMatrixPosition(camera.matrixWorld);
    lodB.setFromMatrixPosition(this.matrixWorld);
    const zoom = (camera as THREE.PerspectiveCamera).zoom ?? 1;
    const edge = CAR_LOD.distance * (this.far ? 1 - CAR_LOD.hysteresis : 1);
    const far = lodA.distanceTo(lodB) / zoom >= edge;
    if (far === this.far) return;
    this.far = far;
    for (const o of this.near) o.visible = !far;
    for (const o of this.distant) o.visible = far;
  }
}
let planes: THREE.PlaneGeometry[] | undefined;
function poolPlanes() {
  if (!planes) {
    planes = [new THREE.PlaneGeometry(2.8, 5.2), new THREE.PlaneGeometry(3.5, 6.2)];
    for (const g of planes) g.userData.appLifetime = true;
  }
  return planes;
}

function lamp(hex:number,intensity:number,segments:number) {
  const mat=new THREE.MeshBasicMaterial({color:glow(hex,intensity)});
  if(!segments) return mat;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uLampSegments={value:segments};
    shader.vertexShader='varying float lampX;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nlampX = position.x;');
    shader.fragmentShader='uniform float uLampSegments; varying float lampX;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      `float phase=abs(lampX)*uLampSegments;
       float gap=abs(fract(phase)-.5);
       float mask=mix(.1,1.,smoothstep(.045,.125,gap));
       outgoingLight *= mix(mask,.86,smoothstep(.15,.5,fwidth(phase)));
       #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=>'segmented-lamp-v2';
  return mat;
}

const SHADOWLESS = new Set<Part>(['head', 'tail', 'strip', 'lens', 'marker']);
/** Body parts drawn at every distance: lamps and neon still read as light far down the road. */
const LOD_KEEP = new Set<Part>(['head', 'tail', 'strip']);

export function buildVisual(geometry: ModelGeometry, spec: PaintSpec, style: ModelStyle, mods?: CarMods): CarVisual {
  const root = new THREE.Group(), body = new THREE.Group();
  // The switch is projected before the meshes it toggles, so a swap never lags a frame.
  const lod = new CarDetailLod(); lod.name = 'car_lod';
  root.add(lod, body); root.rotation.order = body.rotation.order = 'YXZ';
  const color = new THREE.Color(spec.base);
  const glowHex = mods?.underglowColor ?? spec.base;
  const glowBoost = mods?.underglowBoost ?? 1;
  const surfaceUniforms = createSurfaceUniforms();
  surfaceUniforms.uBoostColor.value.setHex(style.boostHex);
  const paint = paintMaterial(spec, mods?.livery ?? 'clean', surfaceUniforms);
  const crew = CREWS.find(c=>c.id===mods?.livery);
  const accentHex = crew?.accent ?? spec.accent ?? spec.base;
  const accent = paintMaterial({ ...spec, base: accentHex }, 'clean', surfaceUniforms);
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(glowHex, 2.2) });
  const customStrip = mods?.underglowColor != null && glowBoost > 1;
  const tailMat = lamp(0xff1430,2.2,style.lampSegments);
  let wingPivot: THREE.Object3D | undefined;
  const mats: Record<Part, THREE.Material> = {
    paint, accent, blade:accent, strip: stripMat,
    dark: boundedReflections(new THREE.MeshStandardMaterial({
      color: 0x141922, roughness: 0.36, metalness: 0.32, envMapIntensity: 0.72,
      bumpMap: carbonTexture(), bumpScale: 0.011,
    }), surfaceUniforms, 'carbon'),
    glass: boundedReflections(new THREE.MeshPhysicalMaterial({
      color: 0x0b1622, roughness: 0.06, metalness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.35,
    }), surfaceUniforms, 'glass'),
    head: lamp(mods?.headlightColor ?? 0xf2f8ff,1.45,style.headSegments),
    tail: tailMat,
    chrome: boundedReflections(new THREE.MeshStandardMaterial({
      color: 0xc2cbd4, roughness: 0.18, metalness: 0.94,
    }), surfaceUniforms, 'chrome'),
    lens: boundedReflections(new THREE.MeshPhysicalMaterial({
      color: 0xc8d8e0, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 0.6,
    })),
    marker: new THREE.MeshStandardMaterial({ color: 0xd9481c, roughness: 0.3 }),
  };
  if (crew) {
    const alt=crew.numbers.length>1 && mods?.crewNumber===crew.numbers[1];
    const atlas=crewAtlas(crew);
    applyGraphics(paint,atlas,alt,geometry.quarter,false);
    applyGraphics(mats.dark as THREE.MeshStandardMaterial,atlas,alt,geometry.quarter,true);
  }
  for (const key of Object.keys(geometry.parts) as Part[]) {
    const mesh = new THREE.Mesh(geometry.parts[key], mats[key]);
    mesh.name = `body_${key}`;
    if (key === 'strip') mesh.visible = (style.neon || customStrip) && glowBoost > 0;
    // Lamps, lens covers and markers are too small to read in the shadow map: skip their shadow draws.
    mesh.castShadow = !SHADOWLESS.has(key);
    mesh.receiveShadow = true;
    if (key === 'blade' && mods?.wing === 'gt') {
      wingPivot = new THREE.Group();
      mesh.geometry.computeBoundingBox();
      mesh.geometry.boundingBox!.getCenter(wingPivot.position);
      mesh.position.copy(wingPivot.position).negate();
      wingPivot.add(mesh);
      body.add(wingPivot);
    } else body.add(mesh);
    if (!LOD_KEEP.has(key)) lod.near.push(mesh.parent === body ? mesh : wingPivot!);
  }
  const farRim = new THREE.Color();
  const farMat = farMaterial(paint.color, accent.color, farRim);
  // Grouped so body keeps its direct mesh budget; the mesh itself carries visibility for bakers.
  const farGroup = new THREE.Group(); farGroup.name = 'lod_far';
  const farBody = new THREE.Mesh(farBodyGeometry(geometry), farMat);
  farBody.name = 'body_far'; farBody.visible = false; farBody.castShadow = farBody.receiveShadow = true;
  farGroup.add(farBody); body.add(farGroup); lod.distant.push(farBody);
  const rideOffset = mods?.stanceDrop ?? 0;
  body.userData.rideOffset = rideOffset;
  body.position.y = rideOffset;

  const frontPivots: THREE.Object3D[] = [], spinners: THREE.Object3D[] = [];
  const wheelStyle = mods?.rim ? { ...style, rim: mods.rim } : style;
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.9 });
  const rimHex = mods?.rimColor ?? (wheelStyle.rim === 'turbine' ? 0x596370 : wheelStyle.rim === 'deep-dish' ? 0xcad2da : 0x8c96a2);
  const rimRoughness = mods?.rimRoughness ?? 0.22;
  const rimMat = boundedReflections(new THREE.MeshStandardMaterial({ color: rimHex, roughness: rimRoughness, metalness: rimRoughness > 0.5 ? 0.35 : 0.88 }));
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xa4acb4, roughness: 0.36, metalness: 0.72 });
  const rotorHeatUniform: RotorHeatUniform = { value: 0 };
  brakeMat.onBeforeCompile = shader => {
    shader.uniforms.uRotorHeat = rotorHeatUniform;
    shader.vertexShader = 'attribute vec3 rotorLocal; varying vec3 vRotorPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vRotorPos = rotorLocal;
    `);
    shader.fragmentShader = 'uniform float uRotorHeat; varying vec3 vRotorPos;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float rDist = length(vRotorPos.yz);
        float ring = smoothstep(0.125, 0.195, rDist) * (1.0 - 0.22 * smoothstep(0.24, 0.29, rDist));
        float radialHeat = 0.04 + 0.96 * ring;
        float arcHeat = 0.8 + 0.35 * smoothstep(0.08, -0.22, vRotorPos.z);
        float localHeat = clamp(uRotorHeat * radialHeat * arcHeat, 0.0, 1.0);
        totalEmissiveRadiance *= (0.04 + 1.35 * radialHeat * arcHeat);
        vec3 hotHue = mix(vec3(1.0, 0.22, 0.04), vec3(1.45, 0.62, 0.14), localHeat);
        totalEmissiveRadiance += hotHue * (uRotorHeat * uRotorHeat) * radialHeat * arcHeat * 0.55;
      `);
  };
  brakeMat.customProgramCacheKey = () => 'brake-rotor-heat-v2';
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
    // Front brakes steer with the upright but never spin with the rim.
    if (z > 0) pivot.add(new THREE.Mesh(wheel.brake, brakeMat), new THREE.Mesh(wheel.caliper, caliperMat));
    spinners.push(spinner); if (z > 0) frontPivots.push(pivot);
    lod.near.push(pivot);
    const empty = new THREE.Object3D(); empty.name = `fx_wheel_${z > 0 ? 'F' : 'R'}${x > 0 ? 'L' : 'R'}`;
    empty.position.set(x, 0, z); root.add(empty);
  }
  // Both rear corners share one brake draw and one caliper draw.
  const rearCamber = camber.rear + camberAdd;
  const rear = rearBrakeGeometry(style.rear, wheelStyle, rearCamber);
  const rearBrake = new THREE.Mesh(rear.brake, brakeMat), rearCaliper = new THREE.Mesh(rear.caliper, caliperMat);
  root.add(rearBrake, rearCaliper); lod.near.push(rearBrake, rearCaliper);
  farRim.copy(rimMat.color);
  const farWheels = new THREE.Mesh(farWheelGeometry(style, wheelStyle, camber.front + camberAdd, rearCamber), farMat);
  farWheels.name = 'wheels_far'; farWheels.visible = false; root.add(farWheels); lod.distant.push(farWheels);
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
  for (const key of Object.keys(mats) as Part[]) if (!geometry.parts[key] && key !== 'blade' && !(key==='accent' && geometry.parts.blade)) mats[key].dispose();
  const entry = { paints: [{ material: paint, base: color.clone() },
    { material: accent, base: new THREE.Color(accentHex) }], shadow, under: underglowMat };
  materials.add(entry);
  paint.addEventListener('dispose', () => materials.delete(entry));
  return {
    root, body, wingPivot, paintMat: paint, brakeMat, tailMat, frontPivots, spinners, underglowMat, stripMat,
    surfaceUniforms, rotorHeatUniform, boostHex: style.boostHex, color,
  };
}

