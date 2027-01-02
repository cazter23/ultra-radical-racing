import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarMods, LiveryPattern, PaintFinish, PaintSpec, RimStyle } from '../customization';
import { CREWS } from '../crews';
import { crewAtlas, applyGraphics } from './crewDecals';
import {
  applyTunerBrow,
  applyTunerLivery,
  isTunerPattern,
  tunerAtlas,
  tunerFlags,
  type BrowUniforms,
  type TunerUniforms,
} from './tunerLiveries';
import {
  createBrakeMaterial,
  createTyreMaterial,
  decorateRimMaterial,
  farWheelGeometry,
  rearBrakeGeometry,
  wheelGeometry,
  type RimUniforms,
} from './wheels';
import type { CarVisual } from '../carMesh';
import { RENDER } from '../../render/renderConfig';
import { glow } from '../../render/glow';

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
  rim: RimStyle;
  caliper: number;
  neon: boolean;
  boostHex: number;
}
export interface CarSurfaceUniforms {
  uMotionPhase: { value: number };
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

const finishes: Record<PaintFinish, {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence?: number;
  iridescenceIOR?: number;
}> = {
  gloss: { metalness: 0.22, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04 },
  metallic: { metalness: 0.58, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06 },
  satin: { metalness: 0.28, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.32 },
  matte: { metalness: 0.10, roughness: 0.72, clearcoat: 0.06, clearcoatRoughness: 0.65 },
  pearl: { metalness: 0.38, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.05, iridescence: 0.72, iridescenceIOR: 1.38 },
  chameleon: { metalness: 0.52, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.04, iridescence: 0.95, iridescenceIOR: 1.45 },
  chrome: { metalness: 0.96, roughness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.03 },
};
const materials = new Set<{ paints: { material: THREE.MeshPhysicalMaterial; base: THREE.Color }[];
  shadow: THREE.MeshBasicMaterial; under: THREE.MeshBasicMaterial; strip: THREE.MeshBasicMaterial; stripHex: number }>();
const raceSharedMats = new Map<string, THREE.Material>();
function sharedRaceMaterial<T extends THREE.Material>(key: string, create: () => T): T {
  const cached = raceSharedMats.get(key);
  if (cached) return cached as T;
  const mat = create();
  raceSharedMats.set(key, mat);
  mat.addEventListener('dispose', () => {
    if (raceSharedMats.get(key) === mat) raceSharedMats.delete(key);
  });
  return mat;
}
const nightCarRim = { value: RENDER.nightGlow };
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
    uTunnelLevel: { value: 0 },
    uTunnelWave: { value: 0 },
    uTunnelPortal: { value: 0 },
    uTunnelColor: { value: new THREE.Color(0x20d8ff) },
    uBoostRear: { value: 0 },
    uBoostColor: { value: new THREE.Color(0xff6a1a) },
  };
}

interface PaintUniforms {
  uFlopColor: { value: THREE.Color };
  uFlopStrength: { value: number };
}

/** Sun specular can exceed HDR white even with capped albedo. Keep crisp glints just under bloom threshold (1.2). */
function boundedReflections<T extends THREE.MeshStandardMaterial>(
  mat: T,
  surface?: CarSurfaceUniforms,
  kind: SurfaceKind = 'rim',
  sheenScale = 1,
  paintFlop?: { color: number; strength: number },
): T {
  const tunnelWeight = kind === 'glass' ? 1.35 : kind === 'chrome' ? 1.2 : kind === 'carbon' ? 0.36 : 0.85 * sheenScale;
  const boostWeight = kind === 'glass' ? 0.25 : kind === 'carbon' ? 0.42 : kind === 'paint' ? 0.38 : 0.3;
  const paintUniforms: PaintUniforms = {
    uFlopColor: { value: new THREE.Color(paintFlop?.color ?? 0) },
    uFlopStrength: { value: kind === 'paint' && paintFlop ? paintFlop.strength : 0 },
  };
  if (kind === 'paint') mat.userData.paintUniforms = paintUniforms;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightCarRim = nightCarRim;
    if (kind === 'paint') {
      shader.uniforms.uFlopColor = paintUniforms.uFlopColor;
      shader.uniforms.uFlopStrength = paintUniforms.uFlopStrength;
    }
    if (surface || kind === 'chrome' || kind === 'paint') {
      shader.vertexShader = `${kind === 'paint' ? 'varying vec3 vPaintViewNorm;\n' : ''}${surface || kind === 'chrome' ? 'varying vec3 vCarLocalPos, vCarLocalNorm;\n' : ''}` +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          ${surface || kind === 'chrome' ? 'vCarLocalPos = position;\nvCarLocalNorm = normal;' : ''}
          ${kind === 'paint' ? 'vPaintViewNorm = normalize(normalMatrix * objectNormal);' : ''}
        `);
    }
    if (kind === 'paint') {
      shader.fragmentShader = 'uniform vec3 uFlopColor; uniform float uFlopStrength; varying vec3 vPaintViewNorm;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          if (uFlopStrength > 0.001) {
            float pNdotV = clamp(abs(dot(normalize(vPaintViewNorm), normalize(vViewPosition))), 0.0, 1.0);
            float pFlop = pow(1.0 - pNdotV, 2.05) * uFlopStrength;
            diffuseColor.rgb = mix(diffuseColor.rgb, uFlopColor, pFlop);
          }
        `);
    }
    if (kind === 'chrome') {
      shader.fragmentShader = (!surface ? 'varying vec3 vCarLocalPos, vCarLocalNorm;\n' : '') +
        shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          if (vCarLocalPos.z < -2.305 && vCarLocalPos.y < 0.49) {
            float heatT = clamp((-2.305 - vCarLocalPos.z) / 0.06, 0.0, 1.0);
            vec3 tiStraw = vec3(0.76, 0.54, 0.26);
            vec3 tiViolet = vec3(0.46, 0.22, 0.78);
            vec3 tiBlue = vec3(0.12, 0.48, 0.96);
            vec3 tiTint = heatT < 0.42
              ? mix(diffuseColor.rgb, tiStraw, smoothstep(0.0, 0.42, heatT))
              : heatT < 0.72
                ? mix(tiStraw, tiViolet, smoothstep(0.42, 0.72, heatT))
                : mix(tiViolet, tiBlue, smoothstep(0.72, 1.0, heatT));
            diffuseColor.rgb = tiTint;
          }
        `);
    }
    if (surface) {
      shader.uniforms.uMotionPhase = surface.uMotionPhase;
      shader.uniforms.uTunnelLevel = surface.uTunnelLevel;
      shader.uniforms.uTunnelWave = surface.uTunnelWave;
      shader.uniforms.uTunnelPortal = surface.uTunnelPortal;
      shader.uniforms.uTunnelColor = surface.uTunnelColor;
      shader.uniforms.uBoostRear = surface.uBoostRear;
      shader.uniforms.uBoostColor = surface.uBoostColor;
      shader.fragmentShader = `
        uniform float uMotionPhase, uTunnelLevel, uTunnelWave, uTunnelPortal, uBoostRear, uNightCarRim;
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
        if (uBoostRear > 0.001) {
          float rearZone = smoothstep(-1.2, -2.3, vCarLocalPos.z) * smoothstep(1.15, 0.15, vCarLocalPos.y);
          float rearFacing = smoothstep(0.2, -0.85, vCarLocalNorm.z) * 0.65 + carFresnel * 0.45;
          outgoingLight += uBoostColor * rearZone * rearFacing * uBoostRear * ${boostWeight.toFixed(3)};
        }
        if (uNightCarRim > 0.001) {
          float rimArc = smoothstep(0.05, 0.72, vCarLocalNorm.y) * 0.55 + smoothstep(0.35, 0.9, abs(vCarLocalNorm.x)) * 0.45;
          vec3 rimCol = mix(vec3(0.16, 0.72, 0.88), vec3(0.72, 0.86, 0.96), smoothstep(0.25, 0.85, vCarLocalNorm.y));
          outgoingLight += rimCol * carFresnel * rimArc * uNightCarRim * ${kind === 'glass' ? '0.22' : kind === 'carbon' ? '0.08' : '0.20'};
        }
        float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.15 / max(carPeak, 0.0001));
        #include <opaque_fragment>
      `);
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float carPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.15 / max(carPeak, 0.0001));
        #include <opaque_fragment>
      `);
    }
  };
  mat.customProgramCacheKey = () => surface ? `car-surface-${kind}-v7` : `car-bounded-${kind}-v4`;
  return mat;
}

let carbonBump: THREE.DataTexture | undefined;
let flakeBump: THREE.DataTexture | undefined;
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

/** Node-safe deterministic metallic-flake micro-bump texture for metallic, pearl, and chameleon finishes. */
function flakeTexture() {
  if (flakeBump) return flakeBump;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  let seed = 0x51f23a9b;
  for (let i = 0; i < size * size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = 96 + ((seed >>> 24) & 127);
    const idx = i * 4;
    data[idx] = data[idx + 1] = data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(28, 28);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.userData.appLifetime = true;
  flakeBump = t;
  return t;
}

function resolvePaintFlop(spec: PaintSpec) {
  const flopStrength = spec.finish === 'chameleon' ? 0.78
    : spec.finish === 'pearl' && spec.flop !== undefined ? 0.36
    : spec.finish === 'metallic' && spec.flop !== undefined ? 0.22
    : 0;
  return {
    color: spec.flop ?? spec.accent ?? 0x00e5ff,
    strength: flopStrength,
  };
}

function applyPaintProps(mat: THREE.MeshPhysicalMaterial, spec: PaintSpec, baseOut?: THREE.Color, liveEditable = true) {
  const preset = finishes[spec.finish] ?? finishes.gloss;
  const base = new THREE.Color(spec.base);
  baseOut?.copy(base);
  paintColor(base, mat.color);
  const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
  const light = THREE.MathUtils.smoothstep(lum, 0.52, 0.84);
  mat.metalness = preset.metalness;
  mat.clearcoat = preset.clearcoat * (1 - 0.72 * light);
  mat.clearcoatRoughness = Math.max(preset.clearcoatRoughness, 0.05 + light * 0.22);
  mat.roughness = Math.max(preset.roughness, 0.14 + light * 0.18);
  // Keep 0.0001 in live-editable showroom/garage cars so finish switches never stall shader compilation;
  // during races a car's finish never changes, so non-pearl/chameleon cars skip USE_IRIDESCENCE entirely.
  mat.iridescence = liveEditable ? Math.max(0.0001, preset.iridescence ?? 0) : (preset.iridescence ?? 0);
  mat.iridescenceIOR = preset.iridescenceIOR ?? 1.38;
  mat.bumpMap = flakeTexture();
  mat.bumpScale = spec.finish === 'chameleon' ? 0.0022
    : spec.finish === 'metallic' || spec.finish === 'pearl' ? 0.0018 : 0;
  const sheenScale = spec.finish === 'matte' ? 0.2 : spec.finish === 'satin' ? 0.45 : 1 - 0.5 * light;
  const flop = resolvePaintFlop(spec);
  const pu = mat.userData.paintUniforms as PaintUniforms | undefined;
  if (pu) {
    pu.uFlopColor.value.setHex(flop.color);
    pu.uFlopStrength.value = flop.strength;
  }
  return { sheenScale, flop };
}

export function paintMaterial(
  spec: PaintSpec,
  livery: LiveryPattern = 'clean',
  surface?: CarSurfaceUniforms,
  liveryAccent?: number,
  liveEditable = true,
) {
  const mat = new THREE.MeshPhysicalMaterial();
  const crew = CREWS.find(c => c.id === livery);
  if (crew) mat.map = crewAtlas(crew);
  const { sheenScale, flop } = applyPaintProps(mat, spec, undefined, liveEditable);
  boundedReflections(mat, surface, 'paint', sheenScale, flop);
  if (isTunerPattern(livery)) applyTunerLivery(mat, livery, liveryAccent ?? spec.accent ?? 0x00e5ff);
  return mat;
}
export function refreshCarMaterials() {
  nightCarRim.value = RENDER.nightGlow;
  const stripGain = 0.55 + 1.25 * RENDER.nightGlow;
  for (const entry of materials) {
    for (const p of entry.paints) paintColor(p.base, p.material.color);
    entry.shadow.opacity = RENDER.carShadowOpacity;
    const boost = (entry.under.userData.boost as number | undefined) ?? 1;
    entry.under.opacity = Math.min(0.92, RENDER.carUnderglowOpacity * boost);
    entry.strip.color.setHex(entry.stripHex).multiplyScalar(stripGain);
  }
}
export function clearCarMaterials() {
  materials.clear();
  raceSharedMats.clear();
}

// Data textures also allow model construction in Node. Only these two textures live for the app.
let textures: THREE.DataTexture[] | undefined;
function pools() {
  if (textures) return textures;
  textures = [false, true].map(neon => {
    const data = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const nx = (x - 31.5) / 31.5;
      const ny = (y - 31.5) / 31.5;
      const i = (y * 64 + x) * 4;
      let a = 0;
      if (neon) {
        const dx = Math.max(0, Math.abs(nx) - 0.44);
        const dy = Math.max(0, Math.abs(ny) - 0.56);
        const dOut = Math.hypot(dx, dy);
        const tube = Math.exp(-((dOut / 0.14) ** 2));
        const inside = Math.max(0, 1 - dOut / 0.3) * 0.45;
        const halo = Math.exp(-((dOut / 0.36) ** 2)) * 0.58;
        const edgeFade = Math.max(0, 1 - Math.max(Math.abs(nx), Math.abs(ny)) ** 4);
        a = Math.min(1, (tube + inside + halo) * edgeFade);
      } else {
        const r = Math.hypot(nx, ny);
        a = Math.max(0, 1 - r) * Math.max(0, 1 - r ** 3);
      }
      data[i] = neon ? 255 : 8; data[i + 1] = neon ? 255 : 12; data[i + 2] = neon ? 255 : 24;
      data[i + 3] = Math.round(a * 255);
    }
    const t = new THREE.DataTexture(data, 64, 64);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true; t.userData.appLifetime = true;
    return t;
  });
  return textures;
}

const FAR = { tyre: 0x15181e, dark: 0x141922, glass: 0x0b1622, chrome: 0xc2cbd4, marker: 0xd9481c };
const farBodies = new WeakMap<ModelGeometry, THREE.BufferGeometry>();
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
/** Live-tunable distant-car swap (metres from the camera). Chase cameras sit well inside it. */
export const CAR_LOD = { distance: 80, hysteresis: 0.08 };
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
    planes = [new THREE.PlaneGeometry(2.8, 5.2), new THREE.PlaneGeometry(4.8, 7.6)];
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

const SHADOWLESS = new Set<Part>(['head', 'tail', 'strip', 'lens', 'marker', 'chrome']);
/** Body parts drawn at every distance: lamps and neon still read as light far down the road. */
const LOD_KEEP = new Set<Part>(['head', 'tail', 'strip']);

export interface BuildVisualOptions {
  /** True in Garage/Showroom where `updateCarVisual` mutates finishes/calipers/headlights live. False in races. */
  liveEditable?: boolean;
}

interface VisualHandles {
  paint: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshPhysicalMaterial;
  dark: THREE.MeshStandardMaterial;
  head: THREE.MeshBasicMaterial;
  stripMesh?: THREE.Object3D;
  rimMat: THREE.MeshStandardMaterial;
  caliperMat: THREE.MeshStandardMaterial;
  farRim: THREE.Color;
  allPivots: { pivot: THREE.Object3D; side: number; front: boolean }[];
  entry: {
    paints: { material: THREE.MeshPhysicalMaterial; base: THREE.Color }[];
    shadow: THREE.MeshBasicMaterial;
    under: THREE.MeshBasicMaterial;
    strip: THREE.MeshBasicMaterial;
    stripHex: number;
  };
}
const visualHandles = new WeakMap<CarVisual, VisualHandles>();

/** Scale the existing lamps briefly when a driver readies up in the meet. */
export function setMeetHeadlights(visual: CarVisual, gain: number) {
  visualHandles.get(visual)?.head.color.setHex(visual.headlightHex ?? 0xf2f8ff).multiplyScalar(1.65 * gain);
}

/**
 * Updates paint, finish, livery/accent, rim finish, caliper, stance, headlights, and underglow on an
 * existing `CarVisual` in-place when structural geometry and shader family are unchanged.
 */
export function updateCarVisual(visual: CarVisual, spec: PaintSpec, style: ModelStyle, mods: CarMods): boolean {
  const h = visualHandles.get(visual);
  if (!h) return false;
  visual.color.setHex(spec.base);
  applyPaintProps(h.paint, spec, h.entry.paints[0].base);

  const crew = CREWS.find(c => c.id === mods.livery);
  const accentHex = crew?.accent ?? mods.liveryAccent ?? spec.accent ?? spec.base;
  applyPaintProps(h.accent, { ...spec, base: accentHex }, h.entry.paints[1].base);

  if (isTunerPattern(mods.livery)) {
    const tex = tunerAtlas(mods.livery);
    const flags = tunerFlags(mods.livery);
    const tu = h.paint.userData.tunerUniforms as TunerUniforms | undefined;
    if (tu) {
      tu.uTunerMap.value = tex;
      tu.uLiveryAccent.value.setHex(accentHex);
      tu.uHasStack.value = flags.hasStack;
      tu.uLiveryGlow.value = flags.glowTrace;
      h.paint.map = tex;
    }
    const bu = h.dark.userData.browUniforms as BrowUniforms | undefined;
    if (bu) {
      bu.uBrowAccent.value.setHex(accentHex);
      bu.uBrowActive.value = flags.browActive;
    }
  }

  const wheelStyle = mods.rim ? { ...style, rim: mods.rim } : style;
  const rimHex = mods.rimColor ?? (wheelStyle.rim === 'turbine' || wheelStyle.rim === 'cyber-disc'
    ? 0x596370 : wheelStyle.rim === 'deep-dish' || wheelStyle.rim === 'mesh' ? 0xcad2da : 0x8c96a2);
  const rimRoughness = mods.rimRoughness ?? 0.22;
  h.rimMat.color.setHex(rimHex);
  h.rimMat.roughness = rimRoughness;
  h.rimMat.metalness = rimRoughness > 0.5 ? 0.35 : 0.88;
  const ru = h.rimMat.userData.rimUniforms as RimUniforms | undefined;
  if (ru) {
    ru.uHasLip.value = mods.rimLipColor !== undefined ? 1 : 0;
    ru.uRimLipColor.value.setHex(mods.rimLipColor ?? rimHex);
    ru.uRimLipRoughness.value = mods.rimLipRoughness ?? 0.1;
  }
  h.farRim.copy(h.rimMat.color);

  h.caliperMat.color.setHex(mods.caliperColor ?? style.caliper);
  const headlightHex = mods.headlightColor ?? 0xf2f8ff;
  visual.headlightHex = headlightHex;
  h.head.color.copy(glow(headlightHex, 1.65));

  const glowHex = mods.underglowColor ?? spec.base;
  const glowBoost = mods.underglowBoost ?? 1;
  h.entry.stripHex = glowHex;
  visual.stripMat.color.copy(glow(glowHex, 0.55 + 1.25 * RENDER.nightGlow));
  if (h.stripMesh) h.stripMesh.visible = glowBoost > 0;
  visual.underglowMat.color.copy(glow(glowHex, 0.92));
  visual.underglowMat.userData.customColor = mods.underglowColor ?? null;
  visual.underglowMat.userData.boost = glowBoost;
  visual.underglowMat.opacity = Math.min(0.92, RENDER.carUnderglowOpacity * glowBoost);

  const rideOffset = mods.stanceDrop ?? 0;
  visual.body.userData.rideOffset = rideOffset;
  visual.body.position.y = rideOffset;
  const camber = style.camber ?? { front: 0.02, rear: 0.038 };
  const camberAdd = mods.camberAdd ?? 0;
  for (const p of h.allPivots) {
    p.pivot.rotation.z = p.side * ((p.front ? camber.front : camber.rear) + camberAdd);
  }
  return true;
}

export function buildVisual(
  geometry: ModelGeometry,
  spec: PaintSpec,
  style: ModelStyle,
  mods?: CarMods,
  options?: BuildVisualOptions,
): CarVisual {
  const liveEditable = options?.liveEditable ?? true;
  const root = new THREE.Group(), body = new THREE.Group();
  // The switch is projected before the meshes it toggles, so a swap never lags a frame.
  const lod = new CarDetailLod(); lod.name = 'car_lod';
  root.add(lod, body); root.rotation.order = body.rotation.order = 'YXZ';
  const color = new THREE.Color(spec.base);
  const glowHex = mods?.underglowColor ?? spec.base;
  const glowBoost = mods?.underglowBoost ?? 1;
  const surfaceUniforms = createSurfaceUniforms();
  surfaceUniforms.uBoostColor.value.setHex(style.boostHex);
  const paint = paintMaterial(spec, mods?.livery ?? 'clean', surfaceUniforms, mods?.liveryAccent, liveEditable);
  const crew = CREWS.find(c=>c.id===mods?.livery);
  const accentHex = crew?.accent ?? mods?.liveryAccent ?? spec.accent ?? spec.base;
  const accent = paintMaterial({ ...spec, base: accentHex }, 'clean', surfaceUniforms, undefined, liveEditable);
  const stripMat = new THREE.MeshBasicMaterial({ color: glow(glowHex, 0.55 + 1.25 * RENDER.nightGlow) });
  const tailMat = lamp(0xff1430, 2.2, style.lampSegments);
  const headlightHex = mods?.headlightColor ?? 0xf2f8ff;
  const headMat = liveEditable
    ? lamp(headlightHex, 1.65, style.headSegments)
    : sharedRaceMaterial(`head:${headlightHex}:${style.headSegments}`, () => lamp(headlightHex, 1.65, style.headSegments));
  const lensMat = liveEditable
    ? boundedReflections(new THREE.MeshPhysicalMaterial({
        color: 0xc8d8e0, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 0.6,
      }))
    : sharedRaceMaterial('lens', () => boundedReflections(new THREE.MeshPhysicalMaterial({
        color: 0xc8d8e0, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 0.6,
      })));
  const markerMat = liveEditable
    ? new THREE.MeshStandardMaterial({ color: 0xd9481c, roughness: 0.3 })
    : sharedRaceMaterial('marker', () => new THREE.MeshStandardMaterial({ color: 0xd9481c, roughness: 0.3 }));
  let wingPivot: THREE.Object3D | undefined;
  let stripMesh: THREE.Object3D | undefined;
  const mats: Record<Part, THREE.Material> = {
    paint, accent, blade:accent, strip: stripMat,
    dark: boundedReflections(new THREE.MeshStandardMaterial({
      color: 0x141922, roughness: 0.36, metalness: 0.32, envMapIntensity: 0.72,
      bumpMap: carbonTexture(), bumpScale: 0.011,
    }), surfaceUniforms, 'carbon'),
    glass: boundedReflections(new THREE.MeshPhysicalMaterial({
      color: 0x0a1622, roughness: 0.05, metalness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.45,
      transparent: true, opacity: 0.74, depthWrite: true,
    }), surfaceUniforms, 'glass'),
    head: headMat,
    tail: tailMat,
    chrome: boundedReflections(new THREE.MeshStandardMaterial({
      color: 0xc2cbd4, roughness: 0.18, metalness: 0.94,
    }), surfaceUniforms, 'chrome'),
    lens: lensMat,
    marker: markerMat,
  };
  if (crew) {
    const alt=crew.numbers.length>1 && mods?.crewNumber===crew.numbers[1];
    const atlas=crewAtlas(crew);
    applyGraphics(paint,atlas,alt,geometry.quarter,false);
    applyGraphics(mats.dark as THREE.MeshStandardMaterial,atlas,alt,geometry.quarter,true);
  } else if (mods?.livery && isTunerPattern(mods.livery)) {
    applyTunerBrow(mats.dark as THREE.MeshStandardMaterial, mods.livery, accentHex);
  }
  for (const key of Object.keys(geometry.parts) as Part[]) {
    const mesh = new THREE.Mesh(geometry.parts[key], mats[key]);
    mesh.name = `body_${key}`;
    if (key === 'strip') {
      mesh.visible = glowBoost > 0;
      stripMesh = mesh;
    }
    // Lamps, lens covers, markers and thin chrome tips are sub-texel in the shadow map: keep out of shadow pass.
    if (SHADOWLESS.has(key)) {
      mesh.castShadow = false;
      mesh.userData.noShadowCast = true;
    } else {
      mesh.castShadow = true;
    }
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
  const allPivots: { pivot: THREE.Object3D; side: number; front: boolean }[] = [];
  const wheelStyle = mods?.rim ? { ...style, rim: mods.rim } : style;
  const tyreWall = mods?.tyreWall ?? 'stock';
  const tyreMat = liveEditable
    ? createTyreMaterial(tyreWall)
    : sharedRaceMaterial(`tyre:${tyreWall}`, () => createTyreMaterial(tyreWall));
  const rimHex = mods?.rimColor ?? (wheelStyle.rim === 'turbine' || wheelStyle.rim === 'cyber-disc' ? 0x596370 : wheelStyle.rim === 'deep-dish' || wheelStyle.rim === 'mesh' ? 0xcad2da : 0x8c96a2);
  const rimRoughness = mods?.rimRoughness ?? 0.22;
  const rimMat = decorateRimMaterial(
    boundedReflections(new THREE.MeshStandardMaterial({
      color: rimHex,
      roughness: rimRoughness,
      metalness: rimRoughness > 0.5 ? 0.35 : 0.88,
    })),
    mods?.rimLipColor,
    mods?.rimLipRoughness,
  );
  const rotorHeatUniform: RotorHeatUniform = { value: 0 };
  const brakeMat = createBrakeMaterial(rotorHeatUniform);
  const caliperHex = mods?.caliperColor ?? style.caliper;
  const caliperMat = liveEditable
    ? new THREE.MeshStandardMaterial({ color: caliperHex, roughness: 0.34, metalness: 0.42 })
    : sharedRaceMaterial(`caliper:${caliperHex}`, () => new THREE.MeshStandardMaterial({ color: caliperHex, roughness: 0.34, metalness: 0.42 }));
  const camber = style.camber ?? { front: 0.02, rear: 0.038 };
  const camberAdd = mods?.camberAdd ?? 0;
  const noShadow = (mesh: THREE.Mesh) => {
    mesh.castShadow = false;
    mesh.userData.noShadowCast = true;
    return mesh;
  };
  for (const z of [1.45, -1.45]) for (const side of [1, -1] as const) {
    const axle = z > 0 ? style.front : style.rear, x = side * axle.track;
    const wheel = wheelGeometry(axle, wheelStyle, side);
    const pivot = new THREE.Object3D(), spinner = new THREE.Object3D();
    pivot.rotation.order = 'YXZ';
    pivot.rotation.z = side * ((z > 0 ? camber.front : camber.rear) + camberAdd);
    pivot.position.set(x, axle.radius, z); pivot.add(spinner); root.add(pivot);
    spinner.userData.wheelRadius = axle.radius;
    // Tyres cast the wheel silhouette; interior rims, rotors and calipers are enclosed & sub-texel in the shadow map.
    spinner.add(new THREE.Mesh(wheel.tyre, tyreMat), noShadow(new THREE.Mesh(wheel.rim, rimMat)));
    // Front brakes steer with the upright but never spin with the rim.
    if (z > 0) pivot.add(noShadow(new THREE.Mesh(wheel.brake, brakeMat)), noShadow(new THREE.Mesh(wheel.caliper, caliperMat)));
    spinners.push(spinner);
    allPivots.push({ pivot, side, front: z > 0 });
    if (z > 0) frontPivots.push(pivot);
    lod.near.push(pivot);
    const empty = new THREE.Object3D(); empty.name = `fx_wheel_${z > 0 ? 'F' : 'R'}${x > 0 ? 'L' : 'R'}`;
    empty.position.set(x, 0, z); root.add(empty);
  }
  // Both rear corners share one brake draw and one caliper draw.
  const rearCamber = camber.rear + camberAdd;
  const rear = rearBrakeGeometry(style.rear, wheelStyle, rearCamber);
  const rearBrake = noShadow(new THREE.Mesh(rear.brake, brakeMat));
  const rearCaliper = noShadow(new THREE.Mesh(rear.caliper, caliperMat));
  root.add(rearBrake, rearCaliper); lod.near.push(rearBrake, rearCaliper);
  farRim.copy(rimMat.color);
  const farWheels = new THREE.Mesh(farWheelGeometry(style, wheelStyle, camber.front + camberAdd, rearCamber, FAR.tyre), farMat);
  farWheels.name = 'wheels_far'; farWheels.visible = false; root.add(farWheels); lod.distant.push(farWheels);
  for (const a of geometry.anchors) {
    const node = new THREE.Object3D(); node.name = a.name; node.position.set(a.x, a.y, a.z);
    if (a.name.startsWith('fx_exhaust')) node.rotation.y = Math.PI;
    body.add(node);
  }
  const [shadowMap, glowMap] = pools();
  const shadow = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: RENDER.carShadowOpacity });
  const underglowMat = new THREE.MeshBasicMaterial({
    map: glowMap, color: glow(glowHex, 0.92), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
    opacity: Math.min(0.92, RENDER.carUnderglowOpacity * glowBoost),
  });
  underglowMat.userData.customColor = mods?.underglowColor ?? null;
  underglowMat.userData.boost = glowBoost;
  for (const [i, mat] of [shadow, underglowMat].entries()) {
    const m = new THREE.Mesh(poolPlanes()[i], mat); m.rotation.x = -Math.PI / 2;
    m.position.y = 0.036 + i * 0.009; m.renderOrder = i + 1; root.add(m);
  }
  // A missing optional group must not leave an undisposed per-car material behind (skip shared race materials).
  for (const key of Object.keys(mats) as Part[]) {
    if (!geometry.parts[key] && key !== 'blade' && !(key==='accent' && geometry.parts.blade)) {
      if (liveEditable || (key !== 'head' && key !== 'lens' && key !== 'marker')) mats[key].dispose();
    }
  }
  const entry = { paints: [{ material: paint, base: color.clone() },
    { material: accent, base: new THREE.Color(accentHex) }], shadow, under: underglowMat, strip: stripMat, stripHex: glowHex };
  materials.add(entry);
  paint.addEventListener('dispose', () => materials.delete(entry));
  const built: CarVisual = {
    root, body, wingPivot, paintMat: paint, brakeMat, tailMat, frontPivots, spinners, underglowMat, stripMat,
    surfaceUniforms, rotorHeatUniform, boostHex: style.boostHex, headlightHex, color,
  };
  visualHandles.set(built, {
    paint, accent, dark: mats.dark as THREE.MeshStandardMaterial, head: headMat, stripMesh,
    rimMat, caliperMat, farRim, allPivots, entry,
  });
  return built;
}

