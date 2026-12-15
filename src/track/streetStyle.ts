// Shared daytime street-road textures, materials, Start/Finish gantry, and live slider hooks.
// Browser-only (uses DOM canvas textures and Three.js). Consumed by trackMesh.ts and networkMesh.ts.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { Section } from './route';

// Three uses scene.environmentIntensity for inherited maps. Bind the current sky
// explicitly so street fill stays independent, including after live sky changes.
export function bindStreetSky(this: THREE.MeshStandardMaterial, _renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  this.envMap = scene.environment;
  this.envMapIntensity = RENDER.streetEnvIntensity;
}

export const CYAN = 0x00e8ff;
export const MAGENTA = 0xff36c6;
export const EDGE_YELLOW = 0xf5c038;
export const MARKING_WHITE = 0xf2f6fb;
export const REFLECTOR_AMBER = 0xffbe38;
export const REFLECTOR_WHITE = 0xf2f7ff;
export const CONCRETE_SLAB = 0xc8ced8;

export interface TrackMaterialRefs {
  road: THREE.MeshStandardMaterial;
  yellowMark: THREE.MeshBasicMaterial;
  whiteMark: THREE.MeshBasicMaterial;
  checker: THREE.MeshBasicMaterial;
  wallInner?: THREE.MeshStandardMaterial;
  wallBody: THREE.MeshStandardMaterial;
  kerb: THREE.MeshStandardMaterial;
  wallAccent: THREE.MeshBasicMaterial;
  reflectors: THREE.MeshBasicMaterial;
  gantrySign: THREE.MeshBasicMaterial;
  gantryRail: THREE.MeshBasicMaterial;
  viaductConcrete?: THREE.MeshStandardMaterial;
}

let trackRefs: TrackMaterialRefs | null = null;

/** Shared live uniforms for the rain-slicked wet asphalt shader extension on roadMat. */
const roadWetUniforms = {
  uRoadWetness: { value: RENDER.roadWetness },
  uWetNeon: { value: RENDER.wetNeonReflection },
  uWetSky: { value: new THREE.Color(RENDER.skyHorizon) },
};

/** Registers (or clears) the active track's live-tunable materials. */
export function setTrackMaterialRefs(refs: TrackMaterialRefs | null) {
  trackRefs = refs;
}

// The shared texture stays neutral so live time-of-day changes only need a tint.
function asphaltColor() {
  const b = RENDER.roadBrightness;
  return RENDER.lookPreset === 'daylight'
    ? new THREE.Color(b, b, b * 0.92)
    : new THREE.Color(b, b, b);
}

/** Pushes live daylight road, barrier, marking & accent tuning from RENDER without rebuilding track geometry. */
export function refreshTrackMaterials() {
  roadWetUniforms.uRoadWetness.value = RENDER.roadWetness;
  roadWetUniforms.uWetNeon.value = RENDER.wetNeonReflection;
  roadWetUniforms.uWetSky.value.set(RENDER.skyHorizon);
  if (!trackRefs) return;
  trackRefs.road.color.copy(asphaltColor());
  trackRefs.road.metalness = RENDER.lookPreset === 'daylight' ? 0 : 0.12 + 0.14 * RENDER.roadWetness;
  trackRefs.road.roughness = RENDER.roadRoughness;

  const mb = RENDER.markingBrightness;
  trackRefs.yellowMark.color.copy(glow(EDGE_YELLOW, mb));
  trackRefs.whiteMark.color.copy(glow(MARKING_WHITE, mb));
  trackRefs.checker.color.setRGB(mb, mb, mb);

  const bb = RENDER.barrierBrightness;
  trackRefs.wallInner?.color.setRGB(bb, bb, bb);
  if (trackRefs.wallInner) {
    trackRefs.wallBody.color.setRGB(bb * 0.98, bb * 0.98, bb);
  } else {
    trackRefs.wallBody.color.setRGB(bb, bb, bb);
  }
  trackRefs.kerb.color.setRGB(bb, bb, bb);
  trackRefs.viaductConcrete?.color.set(CONCRETE_SLAB).multiplyScalar(bb);

  const wg = RENDER.wallNeonGlow;
  trackRefs.wallAccent.color.setRGB(wg, wg, wg);
  trackRefs.wallAccent.visible = wg > 0.01;
  trackRefs.gantryRail.color.setRGB(wg, wg, wg);
  trackRefs.gantryRail.visible = wg > 0.01;

  const rfb = RENDER.reflectorBrightness;
  trackRefs.reflectors.color.setRGB(rfb, rfb, rfb);
  trackRefs.reflectors.visible = rfb > 0.01;

  const gsb = RENDER.gantrySignBrightness;
  trackRefs.gantrySign.color.setRGB(gsb, gsb, gsb);
}

/** HDR colour (values > 1) so bloom picks it up. */
export function glow(hex: number, intensity: number) {
  return new THREE.Color(hex).multiplyScalar(intensity);
}

/** Deterministic PRNG (mulberry32) so procedural road/concrete textures are identical every run. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Merges multiple indexed/non-indexed BufferGeometries into one draw call and disposes inputs. */
export function mergeGeometries(geos: THREE.BufferGeometry[], withColor = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const c = withColor ? g.getAttribute('color') : undefined;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) norm.push(n.getX(i), n.getY(i), n.getZ(i));
      else norm.push(0, 1, 0);
      if (u) uv.push(u.getX(i), u.getY(i));
      else uv.push(0, 0);
      if (withColor) {
        if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
        else col.push(1, 1, 1);
      }
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    } else {
      for (let i = 0; i < p.count; i++) idx.push(base + i);
    }
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (withColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

/** Attaches uniform vertex colour to a geometry so multi-colour strips share one draw call. */
export function tintGeometry(g: THREE.BufferGeometry, color: THREE.Color) {
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = color.r;
    cols[i * 3 + 1] = color.g;
    cols[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/** Coloured box helper for merging multi-colour emissive elements into one draw call. */
function coloredBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.Color) {
  return tintGeometry(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), color);
}

/** Sunlit neutral charcoal-slate asphalt: fine mineral aggregate, tyre-wear lanes, tar cracks and 6 m seams. */
export function createRoadTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const rnd = seeded(20261206);
  // Uses only fillRect/beginPath/moveTo/lineTo/stroke for testTrack.test.ts canvas stub compatibility.
  g.fillStyle = '#4e5057';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const v = 66 + Math.floor(rnd() * 24);
    g.fillStyle = `rgb(${v},${v},${v + 4})`;
    g.fillRect(rnd() * 512, rnd() * 512, 1, 1 + Math.floor(rnd() * 4));
  }
  // Low-contrast resurfacing patches, with feathered borders and wrapped tile edges.
  for (let i = 0; i < 24; i++) {
    const x = rnd() * 512, y = rnd() * 512;
    const w = 24 + rnd() * 140, h = 16 + rnd() * 90;
    for (let border = 8; border >= 0; border -= 2) {
      g.fillStyle = i % 3 ? 'rgba(18,18,18,0.018)' : 'rgba(155,150,140,0.02)';
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
        g.fillRect(x + dx - border, y + dy - border, w + border * 2, h + border * 2);
      }
    }
  }
  // Subtle longitudinal tar-snake crack repairs and curb-edge grime.
  g.strokeStyle = 'rgba(22, 24, 30, 0.22)';
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    let cx = 40 + rnd() * 432;
    let cy = 0;
    g.beginPath();
    g.moveTo(cx, cy);
    for (let s = 1; s <= 8; s++) {
      cy = (s * 512) / 8;
      cx += (rnd() - 0.5) * 18;
      g.lineTo(cx, cy);
    }
    g.stroke();
  }
  for (const edgeX of [0, 494]) {
    g.fillStyle = 'rgba(28, 30, 36, 0.14)';
    g.fillRect(edgeX, 0, 18, 512);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Separate route-aligned wear: a 12 m cross-road repeat, two tyre pairs per tile.
 * AO modulates indirect light subtly without making painted black skid marks. */
function createRoadWearTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  for (const x of [30, 66, 158, 194]) {
    for (let width = 16; width >= 2; width -= 2) {
      g.fillStyle = 'rgba(0,0,0,0.042)';
      g.fillRect(x - width / 2, 0, width, 256);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.channel = 1;
  t.anisotropy = 8;
  return t;
}

/**
 * Daylight precast concrete Jersey-barrier texture (256×256, #c8ced8 light urban concrete per LOOK-SPEC).
 * U (x = 0..256) maps height from road base (0) to wall top (H).
 * V (y = 0..256) maps 8 m along the track (two 4 m precast barrier blocks per tile).
 */
export function createBarrierTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(9091);

  // Upper sunlit concrete wall face (0.43..1.10 m)
  g.fillStyle = '#c8ced8';
  g.fillRect(0, 0, size, size);
  // Bottom toe/kerb splash band (0..0.16 m)
  g.fillStyle = '#9aa2b0';
  g.fillRect(0, 0, 34, size);
  // Sloped lower Jersey-barrier bevel (0.16..0.43 m) catching overhead daylight
  g.fillStyle = '#dce2eb';
  g.fillRect(34, 0, 58, size);
  // Top coping lip (1.10..1.20 m) for a crisp edge against buildings & sky
  g.fillStyle = '#e0e6f0';
  g.fillRect(234, 0, 22, size);

  // Horizontal Jersey-barrier bevel creases & catch-lights
  g.fillStyle = '#6f7888';
  g.fillRect(33, 0, 3, size);
  g.fillRect(92, 0, 3, size);
  g.fillRect(232, 0, 2, size);
  g.fillStyle = 'rgba(244, 248, 255, 0.58)';
  g.fillRect(36, 0, 2, size);
  g.fillRect(95, 0, 2, size);
  g.fillRect(235, 0, 2, size);

  // Concrete aggregate speckle & subtle vertical weathering
  for (let i = 0; i < 3200; i++) {
    const v = 162 + Math.floor(rnd() * 54);
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.28)`;
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
  for (let i = 0; i < 42; i++) {
    g.fillStyle = 'rgba(82, 90, 106, 0.16)';
    g.fillRect(102 + rnd() * 124, rnd() * size, 16 + rnd() * 44, 2 + rnd() * 3);
  }
  // Low-bevel tyre-rub scuffs from close barrier scrapes.
  for (let i = 0; i < 24; i++) {
    g.fillStyle = 'rgba(28, 32, 40, 0.24)';
    g.fillRect(34 + rnd() * 64, rnd() * size, 4 + rnd() * 14, 14 + rnd() * 46);
  }

  // Vertical 4 m precast block expansion joints (y = 0, 128 on 8 m repeat) + base drainage scuppers
  for (const y of [0, size / 2]) {
    g.fillStyle = '#5c6474';
    g.fillRect(0, y, size, 3);
    g.fillStyle = 'rgba(242, 247, 255, 0.55)';
    g.fillRect(0, y + 3, size, 2);
    // Base drainage notch centred in each 4 m precast block
    g.fillStyle = '#535a68';
    g.fillRect(0, y + 54, 14, 20);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Light-concrete urban kerb & gutter apron texture (128×256).
 * U spans across the kerb width (0..1); V maps 8 m along the track (four 2 m kerb blocks per tile).
 */
export function createKerbTexture() {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rnd = seeded(4042);

  // Bright dry urban concrete (#d0d6e0) so road edge reads sharply at 250 km/h
  g.fillStyle = '#d0d6e0';
  g.fillRect(0, 0, w, h);

  // Subtle highlight crown down the centre of the sloped kerb & darker edge grooves
  g.fillStyle = '#dfe5ee';
  g.fillRect(28, 0, 72, h);
  g.fillStyle = '#7e8796';
  g.fillRect(0, 0, 6, h);
  g.fillRect(w - 6, 0, 6, h);

  // Fine dry concrete speckle
  for (let i = 0; i < 1400; i++) {
    const v = 178 + Math.floor(rnd() * 46);
    g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.32)`;
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }

  // Kerb block joints every 2 m (64 px on 8 m repeat)
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = '#6e7788';
    g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(246, 250, 255, 0.6)';
    g.fillRect(0, y + 3, w, 2);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createCheckerTexture() {
  // 32 px squares + anisotropic mips keep the grid crisp when seen at a shallow angle from the grid.
  const cell = 32;
  const c = document.createElement('canvas');
  c.width = 16 * cell;
  c.height = 4 * cell;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#1e232e' : '#f2f5fa';
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return t;
}

/** Painted decals sit millimetres above the asphalt: bias them toward the camera so they never z-fight. */
const DECAL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } as const;

/**
 * Daylight start/finish gantry signboard matching cityProps.ts highway gantries:
 * emerald highway green (#18755b -> #125e49), crisp white highway border, checker band,
 * START / FINISH lettering and five dark start-light bezels.
 * Guarded so it remains safe under testTrack.test.ts's minimal 2D canvas stub.
 */
export function createStartSignTexture() {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;

  // Highway emerald green backing (banded with fillRect so it works without createLinearGradient in stubs)
  const bands = [
    [0, 32, '#19795e'],
    [32, 32, '#166f56'],
    [64, 32, '#14664f'],
    [96, 32, '#125e49'],
  ] as const;
  for (const [y, bh, col] of bands) {
    g.fillStyle = col;
    g.fillRect(0, y, w, bh);
  }

  // Crisp white highway sign outer border (drawn via fillRect)
  g.fillStyle = '#f2f7fb';
  g.fillRect(6, 6, w - 12, 4);
  g.fillRect(6, h - 10, w - 12, 4);
  g.fillRect(6, 6, 4, h - 12);
  g.fillRect(w - 10, 6, 4, h - 12);

  // Crisp top checker band inside the highway frame (sub-bloom #f2f5fa / #1e232e)
  const sq = 12;
  const cols = Math.floor((w - 28) / sq);
  const ox = Math.floor((w - cols * sq) / 2);
  for (let x = 0; x < cols; x++) {
    for (let row = 0; row < 2; row++) {
      g.fillStyle = (x + row) % 2 === 0 ? '#f2f5fa' : '#1e232e';
      g.fillRect(ox + x * sq, 14 + row * sq, sq, sq);
    }
  }

  // Subtle white divider beneath checker band
  g.fillStyle = 'rgba(242, 247, 251, 0.45)';
  g.fillRect(16, 42, w - 32, 2);

  // Clean highway lettering in upper-middle zone (guarded for headless test canvas stub)
  if (typeof g.fillText === 'function') {
    g.fillStyle = '#f6faff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('START  /  FINISH', w / 2, 64);
  }

  // Lower dark recessed start-light housing bar + 5 individual lamp bezels
  g.fillStyle = '#18202c';
  g.fillRect(w / 2 - 154, 84, 308, 28);
  g.fillStyle = '#384658';
  g.fillRect(w / 2 - 154, 84, 308, 2);
  for (let k = 0; k < 5; k++) {
    const lx = w / 2 - 120 + k * 60;
    g.fillStyle = '#0c1018';
    g.fillRect(lx - 18, 88, 36, 20);
    g.fillStyle = '#b42038';
    g.fillRect(lx - 11, 92, 22, 12);
  }

  // Small crisp lane-mark chevrons on far left and right flanks
  g.strokeStyle = '#f2f7fb';
  g.lineWidth = 3;
  for (const cx of [44, w - 44]) {
    for (const dy of [-10, 4]) {
      g.beginPath();
      g.moveTo(cx - 12, 66 + dy);
      g.lineTo(cx, 76 + dy);
      g.lineTo(cx + 12, 66 + dy);
      g.stroke();
    }
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Creates the standard set of street-road materials driven by RENDER (with wet-asphalt night shader). */
export function createStreetMaterials(separateWallInner = true, finish: 'standard' | 'coastal' = 'standard') {
  roadWetUniforms.uRoadWetness.value = RENDER.roadWetness;
  roadWetUniforms.uWetNeon.value = RENDER.wetNeonReflection;
  roadWetUniforms.uWetSky.value.set(RENDER.skyHorizon);

  const roadMat = new THREE.MeshStandardMaterial({
    map: createRoadTexture(),
    aoMap: createRoadWearTexture(),
    aoMapIntensity: 0.7,
    color: asphaltColor(),
    roughness: RENDER.roadRoughness,
    metalness: RENDER.lookPreset === 'daylight' ? 0 : 0.12 + 0.14 * RENDER.roadWetness,
  });
  roadMat.customProgramCacheKey = () => `urr-wet-road-${finish}`;
  roadMat.onBeforeCompile = shader => {
    shader.uniforms.uRoadWetness = roadWetUniforms.uRoadWetness;
    shader.uniforms.uWetNeon = roadWetUniforms.uWetNeon;
    shader.uniforms.uWetSky = roadWetUniforms.uWetSky;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetWorldPos;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRoadWetness;
        uniform float uWetNeon;
        uniform vec3 uWetSky;
        varying vec3 vWetWorldPos;
        float wetHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.2);
          return fract(p.x * p.y);
        }
        float wetNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = wetHash(i);
          float b = wetHash(i + vec2(1.0, 0.0));
          float c = wetHash(i + vec2(0.0, 1.0));
          float d = wetHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float wetFbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            s += a * wetNoise(p);
            p = m * p * 2.03 + vec2(13.7, 29.3);
            a *= 0.5;
          }
          return s;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wetDamp = 0.0;
        float wetPuddle = 0.0;
        float wetGrain = 0.0;
        if (uRoadWetness > 0.001) {
          float nLarge = wetFbm(vWetWorldPos.xz * 0.045);
          float nMed = wetFbm(vWetWorldPos.xz * 0.16 + vec2(11.3, -7.1));
          wetGrain = wetNoise(vWetWorldPos.xz * 1.4);
          float wetField = nLarge * 0.65 + nMed * 0.35;
          wetDamp = clamp((0.35 + 0.65 * wetField) * uRoadWetness, 0.0, 1.0);
          wetPuddle = smoothstep(0.47, 0.72, wetField) * uRoadWetness;
          diffuseColor.rgb *= mix(1.0, 0.54, wetDamp * 0.8 + wetPuddle * 0.2);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (uRoadWetness > 0.001) {
          float dampRough = mix(roughnessFactor, 0.24 + wetGrain * 0.06, wetDamp);
          roughnessFactor = mix(dampRough, ${finish === 'coastal' ? '0.20' : '0.06'}, wetPuddle);
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `if (uRoadWetness > 0.001 && uWetNeon > 0.001) {
          vec3 wView = normalize(cameraPosition - vWetWorldPos);
          float ndv = clamp(wView.y, 0.0, 1.0);
          float fres = pow(1.0 - ndv, 2.6);
          // Pure world-space colour pools (100% locked to the road; zero camera-rotation swimming)
          float bandA = smoothstep(0.48, 0.84, wetFbm(vWetWorldPos.xz * 0.055 + vec2(1.7, 3.1)));
          float bandB = smoothstep(0.50, 0.86, wetFbm(vWetWorldPos.xz * 0.062 + vec2(14.3, -9.4)));
          float bandC = smoothstep(0.52, 0.88, wetFbm(vWetWorldPos.xz * 0.048 + vec2(-11.2, 6.8)));
          float ripple = mix(0.84 + 0.16 * wetGrain, 1.0, wetPuddle);
          vec3 neonCol =
            vec3(0.02, 0.72, 0.95) * bandA * 0.42 +
            vec3(0.95, 0.14, 0.48) * bandB * 0.38 +
            vec3(0.98, 0.56, 0.16) * bandC * 0.32;
          float mask = (wetDamp * 0.30 + wetPuddle * 0.78) * (0.18 + 0.82 * fres) * ripple;
          gl_FragColor.rgb += (neonCol * uWetNeon * ${finish === 'coastal' ? '0.55' : '1.0'} + uWetSky * 0.14 * wetPuddle * fres) * mask;
        }
        #include <fog_fragment>`,
      );
  };

  const bb = RENDER.barrierBrightness;
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(),
    color: new THREE.Color(bb, bb, bb),
    roughness: 0.86,
    metalness: 0.04,
  });

  const mb = RENDER.markingBrightness;
  const yellowMarkMat = new THREE.MeshBasicMaterial({
    color: glow(EDGE_YELLOW, mb),
    side: THREE.DoubleSide,
    ...DECAL,
  });
  const whiteMarkMat = new THREE.MeshBasicMaterial({
    color: glow(MARKING_WHITE, mb),
    side: THREE.DoubleSide,
    ...DECAL,
  });

  const concreteTex = createBarrierTexture();
  const wallInnerMat = separateWallInner
    ? new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: new THREE.Color(bb, bb, bb),
        emissive: 0x0a0418,
        emissiveIntensity: 0,
        roughness: 0.86,
        metalness: 0.04,
        side: THREE.DoubleSide,
      })
    : undefined;
  const wallBodyMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: separateWallInner ? new THREE.Color(bb * 0.98, bb * 0.98, bb) : new THREE.Color(bb, bb, bb),
    roughness: separateWallInner ? 0.88 : 0.86,
    metalness: 0.04,
  });

  const wg = RENDER.wallNeonGlow;
  const wallAccentMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(wg, wg, wg),
    side: THREE.DoubleSide,
    visible: wg > 0.01,
  });

  const housingMat = new THREE.MeshStandardMaterial({ color: 0x3b4352, roughness: 0.48, metalness: 0.42 });
  const rfb = RENDER.reflectorBrightness;
  const reflectorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(rfb, rfb, rfb),
    visible: rfb > 0.01,
  });

  const checkerMat = new THREE.MeshBasicMaterial({
    map: createCheckerTexture(),
    color: new THREE.Color(mb, mb, mb),
    ...DECAL,
  });

  for (const mat of [roadMat, kerbMat, wallBodyMat, wallInnerMat]) {
    if (mat) mat.onBeforeRender = bindStreetSky;
  }
  if (finish === 'coastal') {
    // The coastal sky contains bright cyan bands. Keep their road reflection below
    // the markings and headlight pools without changing any other track's sky fill.
    roadMat.onBeforeRender = function (renderer, scene) {
      bindStreetSky.call(this, renderer, scene);
      this.envMapIntensity *= 0.70;
    };
  }

  return {
    roadMat,
    kerbMat,
    yellowMarkMat,
    whiteMarkMat,
    wallInnerMat,
    wallBodyMat,
    wallAccentMat,
    housingMat,
    reflectorMat,
    checkerMat,
  };
}

/**
 * Single daylight urban Start/Finish gantry placed at a sampled start `Section` (flat or 3D):
 * brushed steel double-chord truss, emerald-green checker/START-FINISH signboard, five start-light pods,
 * and a thin under-truss accent rail (4 lightweight draw calls total).
 */
export function buildStartGantry(p: Section) {
  const g = new THREE.Group();
  g.position.set(p.x, p.position.y, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);

  // Local +X is LEFT of travel direction, local -X is RIGHT.
  const leftBarrier = p.leftBarrier ? Math.abs(p.leftBarrier.offset) : p.leftWidth + 0.4;
  const rightBarrier = p.rightBarrier ? Math.abs(p.rightBarrier.offset) : p.rightWidth + 0.4;
  const leftSpan = leftBarrier + 1.3;
  const rightSpan = rightBarrier + 1.3;
  const span = leftSpan + rightSpan;
  const centre = (leftSpan - rightSpan) / 2;
  const H = 9.8;

  // 1. Sunlit brushed-steel portal columns, concrete plinths, double-chord overhead truss & web struts (1 merged draw call)
  const steelGeos: THREE.BufferGeometry[] = [];
  for (const x of [-rightSpan, leftSpan]) {
    steelGeos.push(new THREE.BoxGeometry(0.82, H, 0.82).translate(x, H / 2, 0));
    steelGeos.push(new THREE.BoxGeometry(1.28, 0.6, 1.28).translate(x, 0.3, 0));
    steelGeos.push(new THREE.BoxGeometry(1.06, 0.42, 1.06).translate(x, H - 0.85, 0));
  }
  // Upper & lower horizontal truss chords
  const lowerChordY = H - 1.15;
  steelGeos.push(new THREE.BoxGeometry(span + 1.1, 0.36, 0.7).translate(centre, H, 0));
  steelGeos.push(new THREE.BoxGeometry(span + 0.9, 0.32, 0.7).translate(centre, lowerChordY, 0));
  // Vertical & diagonal truss web struts
  const bays = Math.max(6, Math.round(span / 3.0));
  const bayW = span / bays;
  const diagLen = Math.hypot(bayW * 0.88, 1.08);
  const diagAngle = Math.atan2(1.08, bayW * 0.88);
  for (let k = 1; k < bays; k++) {
    const sx = -rightSpan + bayW * k;
    steelGeos.push(new THREE.BoxGeometry(0.18, 1.15, 0.5).translate(sx, H - 0.575, 0));
  }
  for (let k = 0; k < bays; k++) {
    const mx = -rightSpan + bayW * (k + 0.5);
    const dir = k % 2 === 0 ? 1 : -1;
    steelGeos.push(
      new THREE.BoxGeometry(diagLen, 0.12, 0.15)
        .rotateZ(dir * diagAngle)
        .translate(mx, H - 0.575, 0.23),
    );
    steelGeos.push(
      new THREE.BoxGeometry(diagLen, 0.12, 0.15)
        .rotateZ(-dir * diagAngle)
        .translate(mx, H - 0.575, -0.23),
    );
  }
  // Signboard hangs cleanly below the lower truss chord (6.0 m road clearance, 100% unobstructed)
  const boardW = Math.min(13.2, span * 0.5);
  const boardH = 2.45;
  const boardY = lowerChordY - 0.22 - boardH / 2;
  steelGeos.push(new THREE.BoxGeometry(boardW + 0.44, boardH + 0.28, 0.28).translate(centre, boardY, 0));
  // Steel hanger brackets linking the signboard frame up to the lower truss chord
  for (const hx of [centre - boardW * 0.35, centre + boardW * 0.35]) {
    steelGeos.push(new THREE.BoxGeometry(0.24, 0.42, 0.44).translate(hx, lowerChordY - 0.2, 0));
  }

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa8bc, metalness: 0.52, roughness: 0.36 });
  g.add(new THREE.Mesh(mergeGeometries(steelGeos), steelMat));

  // 2. Emerald highway-green Start/Finish signboard matching cityProps.ts (1 draw call, sub-bloom)
  const gsb = RENDER.gantrySignBrightness;
  const signMat = new THREE.MeshBasicMaterial({
    map: createStartSignTexture(),
    color: new THREE.Color(gsb, gsb, gsb),
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(boardW, boardH, 0.36), signMat);
  sign.position.set(centre, boardY, 0);
  g.add(sign);

  // 3. Five crisp glowing racing-red start-light pods protruding on both faces of the board (1 merged draw call)
  const lightGeos: THREE.BufferGeometry[] = [];
  const redCol = glow(0xff2846, 1.55);
  const podY = boardY - boardH * 0.265;
  for (let k = 0; k < 5; k++) {
    const lx = centre + ((k - 2) * (boardW * 60)) / 512;
    lightGeos.push(coloredBox(lx, podY, 0, boardW * 0.048, 0.24, 0.44, redCol));
  }
  g.add(new THREE.Mesh(mergeGeometries(lightGeos, true), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // 4. Thin under-truss cyan accent rail on flanking wings + column edge trims (zero overlap with signboard; 1 draw call)
  const railGeos: THREE.BufferGeometry[] = [
    coloredBox(leftSpan - 0.44, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(CYAN)),
    coloredBox(-rightSpan + 0.44, H * 0.46, 0, 0.07, H * 0.72, 0.12, new THREE.Color(MAGENTA)),
  ];
  const wingGap = boardW / 2 + 0.3;
  const leftWingStart = centre + wingGap;
  const leftWingEnd = leftSpan - 0.45;
  if (leftWingEnd - leftWingStart > 0.4) {
    railGeos.push(
      coloredBox((leftWingStart + leftWingEnd) / 2, lowerChordY - 0.22, 0, leftWingEnd - leftWingStart, 0.1, 0.14, new THREE.Color(CYAN)),
    );
  }
  const rightWingStart = -rightSpan + 0.45;
  const rightWingEnd = centre - wingGap;
  if (rightWingEnd - rightWingStart > 0.4) {
    railGeos.push(
      coloredBox((rightWingStart + rightWingEnd) / 2, lowerChordY - 0.22, 0, rightWingEnd - rightWingStart, 0.1, 0.14, new THREE.Color(CYAN)),
    );
  }
  const wg = RENDER.wallNeonGlow;
  const railMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(wg, wg, wg),
    visible: wg > 0.01,
  });
  g.add(new THREE.Mesh(mergeGeometries(railGeos, true), railMat));

  return { group: g, signMat, railMat };
}

/** Start/finish checker strip on the asphalt at sampled start `Section` (sub-bloom). */
export function buildStartCheckerStrip(sp: Section, checkerMat: THREE.MeshBasicMaterial) {
  const startStrip = new THREE.Mesh(new THREE.PlaneGeometry(sp.leftWidth + sp.rightWidth, 3), checkerMat);
  startStrip.rotation.order = 'YXZ';
  startStrip.rotation.set(-Math.PI / 2, Math.atan2(sp.tx, sp.tz), 0);
  const centre = (sp.rightWidth - sp.leftWidth) / 2;
  startStrip.position.set(sp.x - sp.tz * centre, sp.position.y + 0.025, sp.z + sp.tx * centre);
  return startStrip;
}
