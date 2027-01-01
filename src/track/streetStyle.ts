// Shared daytime street-road textures, materials, Start/Finish gantry, and live slider hooks.
// Browser-only (uses DOM canvas textures and Three.js). Consumed by trackMesh.ts and networkMesh.ts.
import * as THREE from 'three';
import { applyRoadWear } from './roadWear';
import { glow } from '../render/glow';
import { RENDER } from '../render/renderConfig';
import type { BarrierTheme, EdgeSurfaceOverlay, RoadSurfaceTheme, Section } from './route';
import {
  BARRIER_VISUAL_THEMES,
  getBarrierVisualTheme,
  getCircuitVisualTheme,
  type CircuitVisualTheme,
  type SoundwallThemeSpec,
} from './circuitVisualThemes';
import { createOverlayTexture, createRoadDetailTexture, OVERLAY_MATERIAL_PROPS } from './roadSurfaceThemes';
import { buildThemedStartGantry } from './startPortals';
import {
  createBarrierTexture,
  createCheckerTexture,
  createKerbTexture,
  createRoadTexture,
  createRoadWearTexture,
  createStripeFinish,
} from './roadTextures';

export { createBarrierTexture, createCheckerTexture, createKerbTexture, createRoadTexture, createStartSignTexture } from './roadTextures';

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


/** Creates a polygonOffset road-surface overlay material (cobbles, tram rails, dam deck, steel grate, expansion joints). */
export function createSurfaceOverlayMaterial(kind: EdgeSurfaceOverlay, theme?: RoadSurfaceTheme): THREE.MeshStandardMaterial {
  const props = OVERLAY_MATERIAL_PROPS[kind];
  const mat = new THREE.MeshStandardMaterial({
    map: createOverlayTexture(kind, theme),
    color: asphaltColor(),
    roughness: props.roughness,
    metalness: props.metalness,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  if (kind !== 'expansionJoints') {
    mat.onBeforeCompile = shader => applyRoadWear(shader, true);
  }
  mat.onBeforeRender = bindStreetSky;
  return mat;
}

/** Painted decals sit millimetres above the asphalt: bias them toward the camera so they never z-fight. */
const DECAL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } as const;

export const SOUNDWALL_THEME_SPECS: Readonly<Record<BarrierTheme, SoundwallThemeSpec>> = {
  cyber: BARRIER_VISUAL_THEMES.cyber.soundwall,
  touge: BARRIER_VISUAL_THEMES.touge.soundwall,
  harbour: BARRIER_VISUAL_THEMES.harbour.soundwall,
  dam: BARRIER_VISUAL_THEMES.dam.soundwall,
  metro: BARRIER_VISUAL_THEMES.metro.soundwall,
  shuto: BARRIER_VISUAL_THEMES.shuto.soundwall,
  heritage: BARRIER_VISUAL_THEMES.heritage.soundwall,
  industrial: BARRIER_VISUAL_THEMES.industrial.soundwall,
};

/** Creates a themed barrier wall + 3D trim material pair for per-edge barrierTheme overrides. */
export function createBarrierThemeMaterials(theme: BarrierTheme) {
  const bb = RENDER.barrierBrightness;
  const bv = getBarrierVisualTheme(theme);
  const tex = createBarrierTexture(theme);
  const wallBodyMat = new THREE.MeshStandardMaterial({
    map: tex,
    color: new THREE.Color(bb, bb, bb),
    roughness: bv.wallRoughness,
    metalness: bv.wallMetalness,
  });
  wallBodyMat.onBeforeRender = bindStreetSky;
  const ts = bv.trimMaterial;
  const barrierTrimMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: ts.color,
    metalness: ts.metalness,
    roughness: ts.roughness,
  });
  return { wallBodyMat, barrierTrimMat };
}
/** One world-locked lookup for the dry finish, surface gradient and wet reflection breakup. */
function applyRoadDetail(
  shader: Parameters<THREE.Material['onBeforeCompile']>[0],
  detail: NonNullable<CircuitVisualTheme['roadDetail']>,
) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform sampler2D uRoadDetail;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 grain = texture2D(uRoadDetail, vWetWorldPos.xz / ${detail.tileMetres.toFixed(3)}).rgb;
      vec3 roadView = normalize(vViewPosition);
      float reliefFade = smoothstep(0.06, 0.38, abs(dot(normalize(vNormal), roadView)));
      float grit = (grain.b * 2.0 - 1.0) * reliefFade;
      diffuseColor.rgb *= 1.0 + grit * 0.18 * (1.0 - wetPuddle);
      roughnessFactor = clamp(roughnessFactor + grit * ${detail.roughness.toFixed(3)}, 0.04, 1.0);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      // Project world XZ slopes onto the road tangent plane in view space, including banks.
      vec2 slopes = (grain.rg * 255.0 - 128.0) / 127.0;
      vec3 gradient = mat3(viewMatrix) * vec3(slopes.x, 0.0, slopes.y);
      gradient -= normal * dot(normal, gradient);
      normal = normalize(normal + gradient * (${detail.relief.toFixed(3)} * reliefFade * (1.0 - wetPuddle)));`)
    .replace('float mask =', `ripple *= 1.0 + grit * 0.55 * (1.0 - wetPuddle);
          float mask =`);

  if (detail.wheelPolish) {
    // Align polished wheel paths to 2-, 3-, and 4-lane centres (11.5–12 m, 13.5–14 m, 16–17.5 m)
    // and blend smoothly across width tapers so polish never straddles dashed lane dividers.
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float roadW = vSection.x + vSection.y;
      float absLat = abs(vLateral);
      float p2 = 1.0 - smoothstep(0.04, 0.44, abs(abs(absLat - roadW * 0.25) - 0.84));
      float p3 = 1.0 - smoothstep(0.04, 0.44, abs(min(absLat, abs(absLat - roadW * 0.315)) - 0.84));
      float p4 = 1.0 - smoothstep(0.04, 0.44, abs(min(abs(absLat - 2.0), abs(absLat - 6.0)) - 0.84));
      float polish = mix(mix(p2, p3, smoothstep(12.2, 13.2, roadW)), p4, smoothstep(14.6, 15.6, roadW));
      roughnessFactor -= polish * vWear.w * ${detail.wheelPolish.toFixed(3)};`);
  }
  if (detail.nightFill) {
    // Cool light bounced from the city reveals the aggregate between street lamps.
    // Apply before ambient occlusion so tyre wear still darkens the surface.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float cityFill = smoothstep(0.55, 0.95, uRoadWetness) * uWetNeon * ${detail.nightFill.toFixed(3)};
      float aggregate = 1.0 + grit * 0.42 * (1.0 - wetPuddle);
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.64, 0.78, 0.94) * cityFill * aggregate;`);
  }
}

/** Creates the standard set of street-road materials driven by RENDER (with wet-asphalt night shader). */
export function createStreetMaterials(
  separateWallInner = true,
  finish: 'standard' | 'coastal' = 'standard',
  barrierTheme: BarrierTheme = 'cyber',
  surfaceTheme: RoadSurfaceTheme = 'cyber',
  detail?: CircuitVisualTheme['roadDetail'],
) {
  roadWetUniforms.uRoadWetness.value = RENDER.roadWetness;
  roadWetUniforms.uWetNeon.value = RENDER.wetNeonReflection;
  roadWetUniforms.uWetSky.value.set(RENDER.skyHorizon);

  const vt = getCircuitVisualTheme(surfaceTheme);
  const bv = getBarrierVisualTheme(barrierTheme);
  const wetSpec = vt.wet;
  const [aR, aG, aB] = wetSpec.colA;
  const [bR, bG, bB] = wetSpec.colB;
  const [cR, cG, cB] = wetSpec.colC;
  const puddleRough = finish === 'coastal' ? Math.max(0.20, wetSpec.puddleRough) : wetSpec.puddleRough;
  const neonMult = (finish === 'coastal' ? 0.55 : 1.0) * wetSpec.neonScale;

  const roadMat = new THREE.MeshStandardMaterial({
    map: createRoadTexture(surfaceTheme),
    aoMap: createRoadWearTexture(surfaceTheme, !!detail),
    aoMapIntensity: 0.7,
    color: asphaltColor(),
    roughness: RENDER.roadRoughness,
    metalness: RENDER.lookPreset === 'daylight' ? 0 : 0.12 + 0.14 * RENDER.roadWetness,
  });
  let detailed = !!detail && RENDER.gfxPreset === 'high';
  let grain: THREE.DataTexture | undefined;
  if (detail) roadMat.addEventListener('dispose', () => {
    grain?.dispose();
    grain = undefined;
  });
  roadMat.customProgramCacheKey = () => `urr-wet-road-${finish}-${surfaceTheme}-${detail ? 'wear' : 'plain'}-${detailed ? 'grain' : 'base'}`;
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
        ${detail ? '' : 'float localWetness = uRoadWetness;'}
        float wetDamp = 0.0;
        float wetPuddle = 0.0;
        float wetGrain = 0.0;
        if (localWetness > 0.001) {
          float nLarge = wetFbm(vWetWorldPos.xz * 0.045);
          float nMed = wetFbm(vWetWorldPos.xz * 0.16 + vec2(11.3, -7.1));
          wetGrain = wetNoise(vWetWorldPos.xz * 1.4);
          float wetField = nLarge * 0.65 + nMed * 0.35;
          wetDamp = clamp((0.35 + 0.65 * wetField) * localWetness, 0.0, 1.0);
          wetPuddle = smoothstep(0.47, 0.72, wetField) * localWetness;
          diffuseColor.rgb *= mix(1.0, ${wetSpec.dampDarken.toFixed(2)}, wetDamp * 0.8 + wetPuddle * 0.2);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (localWetness > 0.001) {
          float dampRough = mix(roughnessFactor, 0.24 + wetGrain * 0.06, wetDamp);
          roughnessFactor = mix(dampRough, ${puddleRough.toFixed(2)}, wetPuddle);
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `if (localWetness > 0.001 && uWetNeon > 0.001) {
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
    if (detail) {
      applyRoadWear(shader);
      if (detailed) {
        grain ??= createRoadDetailTexture(vt.roadTexSeed, detail.brush);
        applyRoadDetail(shader, detail);
      }
      // Three can reuse a cached high program with the last compiled variant's uniforms.
      // Keep its binding on both variants. Low has no GLSL sampler or texture lookup.
      shader.uniforms.uRoadDetail = { value: grain };
    }
  };

  const bb = RENDER.barrierBrightness;
  const kerbMat = new THREE.MeshStandardMaterial({
    map: createKerbTexture(surfaceTheme),
    color: new THREE.Color(bb, bb, bb),
    roughness: vt.kerbRoughness,
    metalness: vt.kerbMetalness,
  });

  const mb = RENDER.markingBrightness;
  const markSpec = vt.marking;
  const mbScaled = mb * markSpec.brightnessScale;
  const yellowMarkMat = new THREE.MeshBasicMaterial({
    color: glow(markSpec.leftEdgeHex, mbScaled),
    side: THREE.DoubleSide,
    ...DECAL,
  });
  const whiteMarkMat = new THREE.MeshBasicMaterial({
    map: surfaceTheme === 'metro' || surfaceTheme === 'wangan' ? createStripeFinish(surfaceTheme) : null,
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
  const wallMetal = bv.wallMetalness;
  const wallRough = bv.wallRoughness;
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

  const ts = bv.trimMaterial;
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
  if (detail || finish === 'coastal') {
    // The coastal sky contains bright cyan bands. Keep their road reflection below
    // the markings and headlight pools without changing any other track's sky fill.
    roadMat.onBeforeRender = function (renderer, scene) {
      bindStreetSky.call(this, renderer, scene);
      if (finish === 'coastal') this.envMapIntensity *= 0.70;
      const enabled = !!detail && RENDER.gfxPreset === 'high';
      if (detailed !== enabled) {
        detailed = enabled;
        this.needsUpdate = true;
      }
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
