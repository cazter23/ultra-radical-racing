// Shared daytime street-road textures, materials, Start/Finish gantry, and live slider hooks.
// Browser-only (uses DOM canvas textures and Three.js). Consumed by trackMesh.ts and networkMesh.ts.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { BarrierTheme, EdgeSurfaceOverlay, RoadSurfaceTheme, Section } from './route';
import {
  createOverlayTexture,
  createThemedKerbTexture,
  createThemedRoadTexture,
  MARKING_THEME_SPECS,
  OVERLAY_MATERIAL_PROPS,
  WET_SURFACE_SPECS,
} from './roadSurfaceThemes';
import { buildThemedStartGantry, createThemedStartSignTexture } from './startPortals';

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
  accentMark?: THREE.MeshBasicMaterial;
  checker: THREE.MeshBasicMaterial;
  wallInner?: THREE.MeshStandardMaterial;
  wallBody: THREE.MeshStandardMaterial;
  extraWallBodies?: THREE.MeshStandardMaterial[];
  kerb: THREE.MeshStandardMaterial;
  wallAccent: THREE.MeshBasicMaterial;
  reflectors: THREE.MeshBasicMaterial;
  catEyes?: THREE.MeshBasicMaterial;
  gantrySign: THREE.MeshBasicMaterial;
  gantryRail: THREE.MeshBasicMaterial;
  viaductConcrete?: THREE.MeshStandardMaterial;
  overlays?: THREE.MeshStandardMaterial[];
  markingPalette?: { leftHex: number; rightHex: number; scale: number };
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
  if (trackRefs.overlays) {
    const ovCol = asphaltColor();
    for (const mat of trackRefs.overlays) mat.color.copy(ovCol);
  }

  const mb = RENDER.markingBrightness;
  const pal = trackRefs.markingPalette;
  const mbScaled = mb * (pal?.scale ?? 1);
  trackRefs.yellowMark.color.copy(glow(pal?.leftHex ?? EDGE_YELLOW, mbScaled));
  trackRefs.whiteMark.color.copy(glow(pal?.rightHex ?? MARKING_WHITE, mbScaled));
  trackRefs.accentMark?.color.setRGB(mbScaled, mbScaled, mbScaled);
  trackRefs.checker.color.setRGB(mb, mb, mb);

  const bb = RENDER.barrierBrightness;
  trackRefs.wallInner?.color.setRGB(bb, bb, bb);
  if (trackRefs.wallInner) {
    trackRefs.wallBody.color.setRGB(bb * 0.98, bb * 0.98, bb);
  } else {
    trackRefs.wallBody.color.setRGB(bb, bb, bb);
  }
  if (trackRefs.extraWallBodies) {
    for (const mat of trackRefs.extraWallBodies) mat.color.setRGB(bb, bb, bb);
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
  if (trackRefs.catEyes) {
    trackRefs.catEyes.color.setRGB(rfb, rfb, rfb);
    trackRefs.catEyes.visible = rfb > 0.01;
  }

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

/** Procedural tileable road asphalt/concrete texture for the given circuit surface theme. */
export function createRoadTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedRoadTexture(theme);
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
export function createBarrierTexture(theme: BarrierTheme = 'cyber') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const rnd = seeded(9091);

  if (theme === 'touge') {
    // Galvanized W-beam steel mountain guardrail: metallic ribbed profile + bolt splice plates every 4 m
    g.fillStyle = '#aeb7c4';
    g.fillRect(0, 0, size, size);
    // Lower mountain concrete toe curb (0..0.28 H)
    g.fillStyle = '#8b929c';
    g.fillRect(0, 0, 58, size);
    g.fillStyle = '#626872';
    g.fillRect(56, 0, 4, size);
    // Double corrugated W-beam bright ridges & dark recessed valley
    g.fillStyle = '#d8e0ea';
    g.fillRect(88, 0, 32, size);
    g.fillRect(156, 0, 34, size);
    g.fillStyle = '#6e7886';
    g.fillRect(120, 0, 36, size);
    g.fillStyle = '#eef4fc';
    g.fillRect(92, 0, 8, size);
    g.fillRect(160, 0, 8, size);
    // Subtle red-and-white reflective touge edge dashes near top lip
    for (let y = 0; y < size; y += 32) {
      g.fillStyle = (y / 32) % 2 === 0 ? '#d83838' : '#f2f6fa';
      g.fillRect(202, y, 22, 32);
    }
    // Galvanized grain & splice bolt plates every 4 m
    for (let i = 0; i < 1600; i++) {
      const v = 148 + Math.floor(rnd() * 58);
      g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 3);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#4e5662';
      g.fillRect(72, y, 130, 5);
      g.fillStyle = '#2d333d';
      for (const bx of [98, 138, 174]) g.fillRect(bx, y + 8, 6, 6);
    }
  } else if (theme === 'heritage') {
    // Dressed ashlar granite & warm sandstone parapet wall for Sakuragi Old Town
    g.fillStyle = '#b9b2a4';
    g.fillRect(0, 0, size, size);
    // Damp moss/patina base plinth
    g.fillStyle = '#7e7d72';
    g.fillRect(0, 0, 38, size);
    // Light dressed-granite cornice coping along top
    g.fillStyle = '#d9d3c7';
    g.fillRect(216, 0, 40, size);
    g.fillStyle = '#8b8477';
    g.fillRect(213, 0, 4, size);
    // Staggered ashlar stone courses with warm/cool natural granite variation
    const courseXs = [38, 96, 156, 213];
    const tones = ['#c5beb0', '#b2aba0', '#ccc5b8', '#a69f92', '#beb8aa'];
    for (let ci = 0; ci < courseXs.length - 1; ci++) {
      const x0 = courseXs[ci], xw = courseXs[ci + 1] - x0;
      const offset = (ci % 2) * 32;
      for (let y = -32; y < size + 32; y += 64) {
        g.fillStyle = tones[Math.abs(ci * 7 + Math.floor((y + 32) / 64) * 3) % tones.length];
        g.fillRect(x0 + 2, y + offset + 2, xw - 4, 60);
        g.fillStyle = '#6c665c';
        g.fillRect(x0, y + offset, xw, 3);
      }
      g.fillStyle = '#6e685e';
      g.fillRect(x0, 0, 3, size);
    }
    for (let i = 0; i < 2400; i++) {
      const v = 135 + Math.floor(rnd() * 68);
      g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
  } else if (theme === 'industrial') {
    // Weathered rust-steel & yellow/black hazard-striped foundry crash beam for Kazan Steelworks
    g.fillStyle = '#4c535e';
    g.fillRect(0, 0, size, size);
    // Dark concrete footing curb
    g.fillStyle = '#636872';
    g.fillRect(0, 0, 62, size);
    // Corrugated dark-steel lower beam + oxidized rust-plate shadow bands
    g.fillStyle = '#7b4a36';
    g.fillRect(62, 0, 34, size);
    g.fillStyle = '#363d48';
    g.fillRect(96, 0, 74, size);
    // Bold yellow-and-black industrial hazard chevron band near upper edge
    for (let y = 0; y < size; y += 32) {
      g.fillStyle = (y / 32) % 2 === 0 ? '#e5a824' : '#20242b';
      g.fillRect(172, y, 52, 32);
    }
    // Steel top flange lip
    g.fillStyle = '#69727f';
    g.fillRect(224, 0, 32, size);
    for (let i = 0; i < 2200; i++) {
      const rustPick = rnd() < 0.45;
      g.fillStyle = rustPick ? 'rgba(138,72,42,0.28)' : 'rgba(28,32,38,0.28)';
      g.fillRect(rnd() * size, rnd() * size, 3, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#1e232a';
      g.fillRect(0, y, size, 4);
    }
  } else if (theme === 'metro') {
    // Dark charcoal-slate architectural metro transit parapet + horizontal aluminium louver recesses + golden channel
    g.fillStyle = '#48505c';
    g.fillRect(0, 0, size, size);
    // Darker footing kerb plinth
    g.fillStyle = '#333942';
    g.fillRect(0, 0, 44, size);
    // Horizontal brushed-aluminium louver slots
    for (let x = 58; x < 176; x += 22) {
      g.fillStyle = '#6c7686';
      g.fillRect(x, 0, 10, size);
      g.fillStyle = '#2d333c';
      g.fillRect(x + 10, 0, 4, size);
    }
    // Warm golden-amber metro transit stripe recessed near top
    g.fillStyle = '#eab308';
    g.fillRect(184, 0, 26, size);
    g.fillStyle = '#282d36';
    g.fillRect(181, 0, 3, size);
    g.fillRect(210, 0, 3, size);
    // Sleek light-slate top coping
    g.fillStyle = '#9aa4b4';
    g.fillRect(216, 0, 40, size);
    for (let i = 0; i < 1800; i++) {
      const v = 64 + Math.floor(rnd() * 44);
      g.fillStyle = `rgba(${v},${v + 4},${v + 8},0.22)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#20252e';
      g.fillRect(0, y, size, 4);
      g.fillStyle = 'rgba(220,230,242,0.35)';
      g.fillRect(0, y + 4, size, 2);
    }
  } else if (theme === 'harbour') {
    // Heavy marine precast port bumper wall + horizontal yellow/black dock rub-rail fenders & splice plates
    g.fillStyle = '#9da5b0';
    g.fillRect(0, 0, size, size);
    // Damp sea-spray concrete base plinth
    g.fillStyle = '#707884';
    g.fillRect(0, 0, 46, size);
    // Heavy black vulcanized rubber dock rub-rail blocks with yellow hazard end-caps
    for (let y = 0; y < size; y += 64) {
      g.fillStyle = '#22262e';
      g.fillRect(92, y + 6, 56, 38);
      g.fillStyle = '#e4a622';
      g.fillRect(92, y + 44, 56, 16);
      g.fillStyle = '#5c6470';
      g.fillRect(92, y + 2, 56, 4);
    }
    // Galvanized marine top cap band
    g.fillStyle = '#c4ccd6';
    g.fillRect(210, 0, 46, size);
    g.fillStyle = '#4e5662';
    g.fillRect(206, 0, 4, size);
    for (let i = 0; i < 2400; i++) {
      const v = 126 + Math.floor(rnd() * 52);
      g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.26)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#464e5a';
      g.fillRect(0, y, size, 5);
    }
  } else if (theme === 'shuto' || theme === 'dam') {
    // Shuto Expressway ribbed precast parapet or Arashi heavy weathered hydro-dam concrete
    const isDam = theme === 'dam';
    g.fillStyle = isDam ? '#9ea5af' : '#bcc4d0';
    g.fillRect(0, 0, size, size);
    g.fillStyle = isDam ? '#747c87' : '#8d96a4';
    g.fillRect(0, 0, 44, size);
    // Formwork lift recesses & vertical architectural flutes
    for (let y = 0; y < size; y += 16) {
      g.fillStyle = isDam ? 'rgba(58,64,74,0.22)' : 'rgba(92,102,118,0.18)';
      g.fillRect(68, y, 148, 3);
    }
    g.fillStyle = isDam ? '#626a76' : '#dfe6f0';
    g.fillRect(224, 0, 32, size);
    if (!isDam) {
      // Shuto crisp white/slate upper highway band
      g.fillStyle = '#e8eef6';
      g.fillRect(194, 0, 26, size);
    } else {
      // Hydro-dam dark tie-rod pockets & rust water-streak stains
      for (const y of [32, 96, 160, 224]) {
        g.fillStyle = '#484f59';
        g.fillRect(142, y, 10, 10);
        g.fillStyle = 'rgba(122,74,46,0.26)';
        g.fillRect(74, y + 2, 68, 6);
      }
    }
    for (let i = 0; i < 2800; i++) {
      const v = isDam ? 118 + Math.floor(rnd() * 54) : 154 + Math.floor(rnd() * 52);
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.26)`;
      g.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    for (const y of [0, size / 2]) {
      g.fillStyle = '#4d5563';
      g.fillRect(0, y, size, 4);
      g.fillStyle = 'rgba(235,242,250,0.45)';
      g.fillRect(0, y + 4, size, 2);
    }
  } else {
    // 'cyber': Upper sunlit concrete wall face (0.43..1.10 m)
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
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Kerb & gutter apron texture (128×256) tailored per circuit surface theme.
 * U spans across the kerb width (0..1); V maps 8 m along the track.
 */
export function createKerbTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedKerbTexture(theme);
}

/** Creates a polygonOffset road-surface overlay material (cobbles, tram rails, dam deck, steel grate, expansion joints). */
export function createSurfaceOverlayMaterial(kind: EdgeSurfaceOverlay): THREE.MeshStandardMaterial {
  const props = OVERLAY_MATERIAL_PROPS[kind];
  const mat = new THREE.MeshStandardMaterial({
    map: createOverlayTexture(kind),
    color: asphaltColor(),
    roughness: props.roughness,
    metalness: props.metalness,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mat.onBeforeRender = bindStreetSky;
  return mat;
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
 * Themed Start/Finish gantry signboard (512×128, stub-safe under testTrack.test.ts's minimal 2D canvas stub).
 */
export function createStartSignTexture(theme: RoadSurfaceTheme = 'cyber') {
  return createThemedStartSignTexture(theme);
}

const BARRIER_TRIM_SPEC: Readonly<Record<BarrierTheme, { color: number; metalness: number; roughness: number }>> = {
  cyber: { color: 0x455060, metalness: 0.62, roughness: 0.34 },
  touge: { color: 0x9aa4b2, metalness: 0.68, roughness: 0.32 },
  harbour: { color: 0x8d9aa8, metalness: 0.60, roughness: 0.38 },
  shuto: { color: 0xb6c0cc, metalness: 0.66, roughness: 0.30 },
  metro: { color: 0x3b434f, metalness: 0.58, roughness: 0.36 },
  dam: { color: 0x3b4450, metalness: 0.54, roughness: 0.44 },
  heritage: { color: 0xffffff, metalness: 0.25, roughness: 0.56 },
  industrial: { color: 0x5c3e32, metalness: 0.52, roughness: 0.50 },
};

export const SOUNDWALL_THEME_SPECS: Readonly<Record<BarrierTheme, { glassHex: number; glassOpacity: number; postHex: number }>> = {
  cyber: { glassHex: 0x7ec4ea, glassOpacity: 0.34, postHex: 0x9aa8bc },
  touge: { glassHex: 0x8aa8bc, glassOpacity: 0.30, postHex: 0x9ca6b4 },
  harbour: { glassHex: 0x627484, glassOpacity: 0.40, postHex: 0x7c8896 },
  dam: { glassHex: 0x7c8e9e, glassOpacity: 0.34, postHex: 0x606b78 },
  metro: { glassHex: 0xb89668, glassOpacity: 0.34, postHex: 0x3e4652 },
  shuto: { glassHex: 0x6b92ad, glassOpacity: 0.34, postHex: 0xb4c0ce },
  heritage: { glassHex: 0x94a8b0, glassOpacity: 0.28, postHex: 0x4e4842 },
  industrial: { glassHex: 0x5c6874, glassOpacity: 0.42, postHex: 0x685046 },
};

/** Creates a themed barrier wall + 3D trim material pair for per-edge barrierTheme overrides. */
export function createBarrierThemeMaterials(theme: BarrierTheme) {
  const bb = RENDER.barrierBrightness;
  const tex = createBarrierTexture(theme);
  const metal = theme === 'touge' ? 0.56 : theme === 'industrial' ? 0.44 : theme === 'metro' ? 0.32 : theme === 'harbour' ? 0.14 : 0.04;
  const rough = theme === 'touge' ? 0.36 : theme === 'industrial' ? 0.54 : theme === 'heritage' ? 0.90 : theme === 'metro' ? 0.62 : 0.86;
  const wallBodyMat = new THREE.MeshStandardMaterial({
    map: tex,
    color: new THREE.Color(bb, bb, bb),
    roughness: rough,
    metalness: metal,
  });
  wallBodyMat.onBeforeRender = bindStreetSky;
  const ts = BARRIER_TRIM_SPEC[theme];
  const barrierTrimMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: ts.color,
    metalness: ts.metalness,
    roughness: ts.roughness,
  });
  return { wallBodyMat, barrierTrimMat };
}
/** Creates the standard set of street-road materials driven by RENDER (with wet-asphalt night shader). */
export function createStreetMaterials(
  separateWallInner = true,
  finish: 'standard' | 'coastal' = 'standard',
  barrierTheme: BarrierTheme = 'cyber',
  surfaceTheme: RoadSurfaceTheme = 'cyber',
) {
  roadWetUniforms.uRoadWetness.value = RENDER.roadWetness;
  roadWetUniforms.uWetNeon.value = RENDER.wetNeonReflection;
  roadWetUniforms.uWetSky.value.set(RENDER.skyHorizon);

  const wetSpec = WET_SURFACE_SPECS[surfaceTheme];
  const [aR, aG, aB] = wetSpec.colA;
  const [bR, bG, bB] = wetSpec.colB;
  const [cR, cG, cB] = wetSpec.colC;
  const puddleRough = finish === 'coastal' ? Math.max(0.20, wetSpec.puddleRough) : wetSpec.puddleRough;
  const neonMult = (finish === 'coastal' ? 0.55 : 1.0) * wetSpec.neonScale;

  const roadMat = new THREE.MeshStandardMaterial({
    map: createRoadTexture(surfaceTheme),
    aoMap: createRoadWearTexture(),
    aoMapIntensity: 0.7,
    color: asphaltColor(),
    roughness: RENDER.roadRoughness,
    metalness: RENDER.lookPreset === 'daylight' ? 0 : 0.12 + 0.14 * RENDER.roadWetness,
  });
  roadMat.customProgramCacheKey = () => `urr-wet-road-${finish}-${surfaceTheme}`;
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
          diffuseColor.rgb *= mix(1.0, ${wetSpec.dampDarken.toFixed(2)}, wetDamp * 0.8 + wetPuddle * 0.2);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (uRoadWetness > 0.001) {
          float dampRough = mix(roughnessFactor, 0.24 + wetGrain * 0.06, wetDamp);
          roughnessFactor = mix(dampRough, ${puddleRough.toFixed(2)}, wetPuddle);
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
            vec3(${aR.toFixed(2)}, ${aG.toFixed(2)}, ${aB.toFixed(2)}) * bandA * 0.42 +
            vec3(${bR.toFixed(2)}, ${bG.toFixed(2)}, ${bB.toFixed(2)}) * bandB * 0.38 +
            vec3(${cR.toFixed(2)}, ${cG.toFixed(2)}, ${cB.toFixed(2)}) * bandC * 0.32;
          float mask = (wetDamp * 0.30 + wetPuddle * 0.78) * (0.18 + 0.82 * fres) * ripple;
          gl_FragColor.rgb += (neonCol * uWetNeon * ${neonMult.toFixed(2)} + uWetSky * 0.14 * wetPuddle * fres) * mask;
        }
        #include <fog_fragment>`,
      );
  };

  const bb = RENDER.barrierBrightness;
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(surfaceTheme),
    color: new THREE.Color(bb, bb, bb),
    roughness: surfaceTheme === 'industrial' ? 0.56 : 0.86,
    metalness: surfaceTheme === 'industrial' ? 0.36 : 0.04,
  });

  const mb = RENDER.markingBrightness;
  const markSpec = MARKING_THEME_SPECS[surfaceTheme];
  const mbScaled = mb * markSpec.brightnessScale;
  const yellowMarkMat = new THREE.MeshBasicMaterial({
    color: glow(markSpec.leftEdgeHex, mbScaled),
    side: THREE.DoubleSide,
    ...DECAL,
  });
  const whiteMarkMat = new THREE.MeshBasicMaterial({
    color: glow(markSpec.rightEdgeHex, mbScaled),
    side: THREE.DoubleSide,
    ...DECAL,
  });
  const accentMarkMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(mbScaled, mbScaled, mbScaled),
    side: THREE.DoubleSide,
    ...DECAL,
  });

  const concreteTex = createBarrierTexture(barrierTheme);
  const wallMetal = barrierTheme === 'touge' ? 0.56 : barrierTheme === 'industrial' ? 0.44 : barrierTheme === 'metro' ? 0.32 : barrierTheme === 'harbour' ? 0.14 : 0.04;
  const wallRough = barrierTheme === 'touge' ? 0.36 : barrierTheme === 'industrial' ? 0.54 : barrierTheme === 'heritage' ? 0.90 : barrierTheme === 'metro' ? 0.62 : 0.86;
  const wallInnerMat = separateWallInner
    ? new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: new THREE.Color(bb, bb, bb),
        emissive: 0x0a0418,
        emissiveIntensity: 0,
        roughness: wallRough,
        metalness: wallMetal,
        side: THREE.DoubleSide,
      })
    : undefined;
  const wallBodyMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: separateWallInner ? new THREE.Color(bb * 0.98, bb * 0.98, bb) : new THREE.Color(bb, bb, bb),
    roughness: separateWallInner ? Math.min(0.92, wallRough + 0.02) : wallRough,
    metalness: wallMetal,
  });

  const ts = BARRIER_TRIM_SPEC[barrierTheme];
  const barrierTrimMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: ts.color,
    metalness: ts.metalness,
    roughness: ts.roughness,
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
  const catEyeMat = new THREE.MeshBasicMaterial({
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
    accentMarkMat,
    wallInnerMat,
    wallBodyMat,
    barrierTrimMat,
    wallAccentMat,
    housingMat,
    reflectorMat,
    catEyeMat,
    checkerMat,
    markingPalette: { leftHex: markSpec.leftEdgeHex, rightHex: markSpec.rightEdgeHex, scale: markSpec.brightnessScale },
  };
}

/**
 * Single bespoke Start/Finish portal placed at a sampled start `Section` (flat or 3D),
 * themed per circuit (`cyber` | `touge` | `harbour` | `dam` | `metro` | `wangan` | `heritage` | `industrial`).
 */
export function buildStartGantry(p: Section, theme: RoadSurfaceTheme = 'cyber') {
  return buildThemedStartGantry(p, theme);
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
