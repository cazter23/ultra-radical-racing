// Unified Node-safe animated water shader system for all circuits:
// - Dual-scrolling rotated wave normal octaves + macro domain-warped swell (zero repeating tile grid)
// - Live RENDER sky/sun/nightGlow sync with Schlick Fresnel sky reflections & backlit crest scatter
// - Distance-stabilized dual-lobe sun/moon specular glint path + dusk/night neon/foundry shimmer
// - Biome presets: 'bay' (C1/C2/C3/C6), 'canal' (C7), 'alpine' (C4 reservoir + tailrace), 'slag' (C8)
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { URR_SURFACE_GLSL_COMMON } from './surfaceShader';

const DEG = Math.PI / 180;
function sunDirFromConfig(out = new THREE.Vector3()): THREE.Vector3 {
  const az = RENDER.sunAzimuth * DEG;
  const el = RENDER.sunElevation * DEG;
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).normalize();
}

export type WaterPreset = 'bay' | 'canal' | 'alpine' | 'slag';

export interface WaterMaterialOptions {
  /** Optional constant flow vector in world XZ (m/s visual drift). */
  flow?: readonly [number, number];
  /** Polygon offset for near-coplanar water planes (e.g. Tatsumi bay at y = -0.13 m). */
  polygonOffset?: { factor: number; units: number };
  /** Lower detail path on gfx=low (skips extra caustic/shimmer octaves). */
  low?: boolean;
  /** Override world-Y split threshold for dual-basin presets ('alpine', 'slag'). */
  splitY?: number;
}

/**
 * Tileable multi-directional ripple normal map (Node-safe DataTexture, 256×256 RGBA).
 * Hardware mipmaps keep distant horizon water silky smooth with zero aliasing.
 */
export function createAnimatedWaterNormalMap(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const waves = [
    [2, 1, 1.0, 0.0],
    [-1, 3, 0.82, 1.1],
    [3, -2, 0.64, 2.3],
    [1, 5, 0.45, 0.7],
    [-5, -3, 0.36, 3.4],
    [-7, 4, 0.25, 4.1],
    [8, 3, 0.20, 5.2],
    [3, -9, 0.16, 1.8],
    [-11, -6, 0.11, 2.9],
  ] as const;

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(2 * Math.PI * (kx * u + ky * v) + ph) * a;
        dx += c * kx;
        dy += c * ky;
      }
      const nx = -dx * 0.048;
      const ny = -dy * 0.048;
      const len = Math.hypot(nx, ny, 1);
      const k = (j * size + i) * 4;
      data[k] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[k + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[k + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

interface PresetParams {
  trough: [number, number, number];
  mid: [number, number, number];
  crest: [number, number, number];
  scatter: [number, number, number];
  roughness: number;
  metalness: number;
  normalScale: number;
  tileA: number;
  tileB: number;
  speedA: [number, number];
  speedB: [number, number];
  glintStrength: number;
  fresnelBoost: number;
  foamThreshold: number;
  foamStrength: number;
}

const PRESET_PARAMS: Record<WaterPreset, PresetParams> = {
  bay: {
    trough: [0.015, 0.072, 0.145],
    mid: [0.028, 0.165, 0.275],
    crest: [0.055, 0.285, 0.395],
    scatter: [0.04, 0.38, 0.46],
    roughness: 0.12,
    metalness: 0.12,
    normalScale: 0.92,
    tileA: 26.0,
    tileB: 13.5,
    speedA: [0.032, 0.022],
    speedB: [-0.024, 0.038],
    glintStrength: 1.35,
    fresnelBoost: 0.92,
    foamThreshold: 0.72,
    foamStrength: 0.22,
  },
  canal: {
    trough: [0.028, 0.218, 0.205],
    mid: [0.062, 0.378, 0.335],
    crest: [0.132, 0.502, 0.448],
    scatter: [0.10, 0.54, 0.44],
    roughness: 0.10,
    metalness: 0.10,
    normalScale: 0.58,
    tileA: 14.0,
    tileB: 7.5,
    speedA: [0.014, 0.055],
    speedB: [-0.012, 0.042],
    glintStrength: 1.18,
    fresnelBoost: 0.86,
    foamThreshold: 0.86,
    foamStrength: 0.12,
  },
  alpine: {
    trough: [0.014, 0.112, 0.138],
    mid: [0.034, 0.212, 0.245],
    crest: [0.082, 0.324, 0.359],
    scatter: [0.06, 0.34, 0.38],
    roughness: 0.14,
    metalness: 0.14,
    normalScale: 0.84,
    tileA: 20.0,
    tileB: 10.5,
    speedA: [0.026, 0.048],
    speedB: [-0.022, 0.064],
    glintStrength: 1.25,
    fresnelBoost: 0.88,
    foamThreshold: 0.64,
    foamStrength: 0.34,
  },
  slag: {
    trough: [0.016, 0.042, 0.078],
    mid: [0.028, 0.078, 0.128],
    crest: [0.048, 0.125, 0.185],
    scatter: [0.22, 0.10, 0.04],
    roughness: 0.16,
    metalness: 0.22,
    normalScale: 0.78,
    tileA: 24.0,
    tileB: 12.0,
    speedA: [0.022, 0.018],
    speedB: [-0.018, 0.028],
    glintStrength: 1.1,
    fresnelBoost: 0.84,
    foamThreshold: 0.88,
    foamStrength: 0.10,
  },
};

export interface AnimatedWaterResult {
  material: THREE.MeshStandardMaterial;
  syncUniforms: () => void;
}

/**
 * Builds a unified animated water material with live RENDER lighting sync and automatic
 * DataTexture disposal when the material is disposed.
 */
export function createWaterMaterial(
  preset: WaterPreset,
  opts: WaterMaterialOptions = {},
): AnimatedWaterResult {
  const p = PRESET_PARAMS[preset];
  const normalTex = createAnimatedWaterNormalMap(256);
  const low = Boolean(opts.low);
  const flow = opts.flow ?? [0, 0];
  const splitY = opts.splitY ?? (preset === 'alpine' ? 8.0 : -0.2);

  const uniforms = {
    uTime: { value: 0 },
    uNightGlow: { value: RENDER.nightGlow },
    uWaterNorm: { value: normalTex },
    uSunDir: { value: sunDirFromConfig(new THREE.Vector3()) },
    uSunColor: { value: new THREE.Color(RENDER.sunColor) },
    uSkyHorizon: { value: new THREE.Color(RENDER.skyHorizon) },
    uSkyMid: { value: new THREE.Color(RENDER.skyMid) },
    uSkyTop: { value: new THREE.Color(RENDER.skyTop) },
    uFlow: { value: new THREE.Vector2(flow[0], flow[1]) },
    uSplitY: { value: splitY },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: p.roughness,
    metalness: p.metalness,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.08, 0.08),
    envMapIntensity: 0.9,
    polygonOffset: Boolean(opts.polygonOffset),
    polygonOffsetFactor: opts.polygonOffset?.factor ?? 0,
    polygonOffsetUnits: opts.polygonOffset?.units ?? 0,
  });

  // Always release the procedural DataTexture when the material is disposed.
  mat.addEventListener('dispose', () => normalTex.dispose());

  const presetId = preset === 'bay' ? 0 : preset === 'canal' ? 1 : preset === 'alpine' ? 2 : 3;
  mat.customProgramCacheKey = () => `urr-water-v1-${preset}-${low ? 'l' : 'h'}`;

  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      'varying vec3 vWaterWPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    const fmt3 = (v: [number, number, number]) => `vec3(${v[0].toFixed(4)}, ${v[1].toFixed(4)}, ${v[2].toFixed(4)})`;
    const fmt2 = (v: [number, number]) => `vec2(${v[0].toFixed(4)}, ${v[1].toFixed(4)})`;

    shader.fragmentShader =
      `uniform float uTime;
      uniform float uNightGlow;
      uniform sampler2D uWaterNorm;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyTop;
      uniform vec2 uFlow;
      uniform float uSplitY;
      varying vec3 vWaterWPos;

      const int WATER_PRESET = ${presetId};
      const vec3 W_TROUGH = ${fmt3(p.trough)};
      const vec3 W_MID = ${fmt3(p.mid)};
      const vec3 W_CREST = ${fmt3(p.crest)};
      const vec3 W_SCATTER = ${fmt3(p.scatter)};
      const float W_NORM_SCALE = ${p.normalScale.toFixed(3)};
      const float W_TILE_A = ${p.tileA.toFixed(2)};
      const float W_TILE_B = ${p.tileB.toFixed(2)};
      const vec2 W_SPEED_A = ${fmt2(p.speedA)};
      const vec2 W_SPEED_B = ${fmt2(p.speedB)};
      const float W_GLINT = ${p.glintStrength.toFixed(3)};
      const float W_FRES = ${p.fresnelBoost.toFixed(3)};
      const float W_FOAM_TH = ${p.foamThreshold.toFixed(3)};
      const float W_FOAM_STR = ${p.foamStrength.toFixed(3)};

      // Computes animated world-space water normal & macro swell height (0..1)
      vec4 sampleWaterWave(vec2 xz, float t, float flowBoost, float distFade) {
        vec2 flowOff = uFlow * (t * (0.04 + 0.06 * flowBoost));
        // Primary swell octave (world-aligned slightly rotated)
        mat2 rotA = mat2(0.933, -0.360, 0.360, 0.933);
        mat2 rotB = mat2(0.540, 0.841, -0.841, 0.540);
        vec2 uvA = (rotA * xz) / W_TILE_A + (W_SPEED_A * (1.0 + flowBoost * 1.4)) * t + flowOff;
        vec2 uvB = (rotB * xz) / W_TILE_B + (W_SPEED_B * (1.0 + flowBoost * 1.6)) * t + flowOff * 1.35;

        vec3 nA = texture2D(uWaterNorm, uvA).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(uWaterNorm, uvB).xyz * 2.0 - 1.0;

        // Subtle macro ocean/basin swell to eliminate any tile cadence across large bays
        float sw1 = sin(xz.x * 0.075 + xz.y * 0.052 + t * 0.58);
        float sw2 = cos(xz.x * -0.048 + xz.y * 0.088 - t * 0.44);
        float swellH = 0.5 + 0.28 * sw1 + 0.22 * sw2;

        vec2 grad = (nA.xy * 0.68 + nB.xy * 0.52) * W_NORM_SCALE * distFade;
        grad += vec2(cos(xz.x * 0.075 + xz.y * 0.052 + t * 0.58) * 0.045,
                     -sin(xz.x * -0.048 + xz.y * 0.088 - t * 0.44) * 0.045) * distFade;
        vec3 wNorm = normalize(vec3(grad.x, 1.0, grad.y));
        float chop = clamp(swellH + (nA.x + nB.y) * 0.28, 0.0, 1.0);
        return vec4(wNorm, chop);
      }
      ` +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wDist = length(vWaterWPos - cameraPosition);
          float wDistFade = 1.0 - smoothstep(135.0, 560.0, wDist) * 0.72;
          float wFlowBoost = 0.0;
          float wIsTailrace = 0.0;
          float wIsSlag = 0.0;
          if (WATER_PRESET == 2) {
            // Alpine: lower gorge tailrace (y <= uSplitY) flows much faster than the upper reservoir
            wIsTailrace = 1.0 - smoothstep(uSplitY - 2.0, uSplitY + 2.0, vWaterWPos.y);
            wFlowBoost = wIsTailrace * 1.45;
          } else if (WATER_PRESET == 3) {
            // Kazan: molten slag canal sits above uSplitY; harbour basin sits below
            wIsSlag = smoothstep(uSplitY - 0.35, uSplitY + 0.35, vWaterWPos.y);
          }

          vec4 wWave = sampleWaterWave(vWaterWPos.xz, uTime, wFlowBoost, wDistFade);
          vec3 wNorm = wWave.xyz;
          float wChop = wWave.w;

          float ng = clamp(uNightGlow, 0.0, 1.0);
          float dayLift = mix(1.08, 0.52, ng);

          vec3 bodyCol = mix(W_TROUGH, W_MID, smoothstep(0.18, 0.58, wChop));
          bodyCol = mix(bodyCol, W_CREST, smoothstep(0.58, 0.92, wChop));
          bodyCol *= dayLift;

          // Canal preset: subtle animated shallow-bed caustic web gleaming through clear turquoise water
          if (WATER_PRESET == 1) {
            ${
              low
                ? 'float caust = 0.0;'
                : `vec2 cUv = vWaterWPos.xz * 0.24 + vec2(0.0, uTime * 0.28);
            float c1 = sin(cUv.x * 2.1 + sin(cUv.y * 1.9 + uTime * 0.6)) * cos(cUv.y * 2.3 - cos(cUv.x * 1.7 - uTime * 0.5));
            float caust = pow(clamp(c1 * 0.5 + 0.5, 0.0, 1.0), 3.0) * wDistFade * (1.0 - ng * 0.65);`
            }
            bodyCol += vec3(0.12, 0.34, 0.32) * caust * 0.42;
          }

          // Alpine gorge tailrace: swirling aerated whitewater streaks below the spillway
          if (WATER_PRESET == 2 && wIsTailrace > 0.01) {
            float rush = urrFbm2(vec3(vWaterWPos.x * 0.14, 0.0, vWaterWPos.z * 0.07 - uTime * 0.55));
            float whitewater = smoothstep(0.54, 0.80, rush + wChop * 0.25) * wIsTailrace * wDistFade;
            bodyCol = mix(bodyCol, vec3(0.76, 0.85, 0.90) * mix(1.0, 0.55, ng), whitewater * 0.58);
          }

          // Subtle wave-crest whitecap wisps on open bays
          float crestFoam = smoothstep(W_FOAM_TH, 0.98, wChop) * W_FOAM_STR * wDistFade * (1.0 - wIsSlag);
          if (WATER_PRESET == 2) crestFoam *= mix(0.24, 1.0, wIsTailrace);
          bodyCol = mix(bodyCol, mix(vec3(0.84, 0.92, 0.96), vec3(0.32, 0.44, 0.52), ng), crestFoam);

          // Kazan slag canal: dark cooling basalt plates floating over molten magma
          if (WATER_PRESET == 3 && wIsSlag > 0.01) {
            bodyCol = mix(bodyCol, vec3(0.06, 0.03, 0.025), wIsSlag);
          }

          diffuseColor.rgb = bodyCol;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec3 viewWaterN = normalize((viewMatrix * vec4(wNorm, 0.0)).xyz);
            normal = normalize(mix(normal, viewWaterN, 0.82 * (1.0 - wIsSlag * 0.55)));
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 viewDirW = normalize(cameraPosition - vWaterWPos);
            vec3 sunDirW = normalize(uSunDir);
            float ndv = clamp(dot(wNorm, viewDirW), 0.0, 1.0);
            float fresnel = clamp(0.04 + 0.96 * pow(1.0 - ndv, 3.8), 0.04, 0.96);

            // Live sky dome reflection sampled along reflected ray elevation
            vec3 reflDir = reflect(-viewDirW, wNorm);
            float reflUp = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 skyRefl = mix(uSkyHorizon, mix(uSkyMid, uSkyTop, smoothstep(0.45, 0.92, reflUp)), smoothstep(0.18, 0.62, reflUp));

            // Backlit subsurface turquoise scatter across sunlit wave crests
            float backLit = pow(clamp(dot(viewDirW, -sunDirW + wNorm * 0.45), 0.0, 1.0), 3.0);
            vec3 scatterCol = W_SCATTER * backLit * (0.28 + 0.55 * wChop) * mix(0.65, 0.14, ng);

            // Distance-stabilized dual-lobe sun/moon specular glint trail (tight sparkle + broad sheen)
            vec3 halfV = normalize(sunDirW + viewDirW);
            float ndh = max(0.0, dot(wNorm, halfV));
            float tightExp = mix(28.0, 132.0, wDistFade);
            float tightGlint = pow(ndh, tightExp) * mix(0.32, 1.0, wDistFade);
            float broadSheen = pow(ndh, 18.0) * 0.22;
            vec3 glintCol = mix(uSunColor, vec3(0.42, 0.86, 1.0), ng * 0.55);
            vec3 specPath = glintCol * (tightGlint * 1.15 + broadSheen) * W_GLINT * mix(1.0, 0.48, ng);

            // Dusk / night shimmering skyline & harbour neon reflections across ripples
            vec3 nightShimmer = vec3(0.0);
            if (ng > 0.08 && wIsSlag < 0.95) {
              float band = sin(vWaterWPos.x * 0.032 + wNorm.x * 7.5 + uTime * 0.35);
              float band2 = cos(vWaterWPos.z * 0.028 + wNorm.z * 6.5 - uTime * 0.28);
              float streak = smoothstep(0.35, 0.96, abs(band * band2)) * fresnel * wDistFade;
              vec3 neonA = WATER_PRESET == 3 ? vec3(1.05, 0.42, 0.12) : vec3(0.18, 0.82, 0.96);
              vec3 neonB = WATER_PRESET == 3 ? vec3(0.92, 0.58, 0.20) : vec3(1.00, 0.62, 0.26);
              nightShimmer = mix(neonA, neonB, step(0.0, band)) * streak * ng * 0.36;
            }

            vec3 waterRadiance = skyRefl * fresnel * (0.48 * W_FRES) + scatterCol + specPath + nightShimmer;

            // Kazan molten slag canal: animated slowly advecting crust fissures & pulsing incandescent veins
            if (WATER_PRESET == 3 && wIsSlag > 0.01) {
              vec3 flowP = vec3(vWaterWPos.x * 0.095 - uTime * 0.08, 0.0, vWaterWPos.z * 0.095 + uTime * 0.05);
              float warp = urrFbm2(flowP * 0.8 + vec3(3.1, 0.0, 1.7));
              float crust = urrFbm2(flowP + vec3(warp * 1.15, 0.0, -warp * 0.95));
              float cracks = smoothstep(0.45, 0.75, crust);
              float pulse = 0.88 + 0.16 * sin(uTime * 1.85 + warp * 5.0);
              vec3 darkPlate = vec3(0.16, 0.05, 0.02);
              vec3 magma = mix(vec3(1.35, 0.34, 0.04), vec3(2.45, 1.05, 0.26), smoothstep(0.60, 0.86, crust)) * pulse;
              vec3 slagGlow = mix(darkPlate * 0.38, magma, cracks) * (0.72 + 0.58 * ng);
              waterRadiance = mix(waterRadiance, slagGlow, wIsSlag);
            }

            totalEmissiveRadiance += waterRadiance;
          }`,
        );
  };

  const syncUniforms = () => {
    uniforms.uTime.value = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;
    uniforms.uNightGlow.value = RENDER.nightGlow;
    sunDirFromConfig(uniforms.uSunDir.value);
    uniforms.uSunColor.value.set(RENDER.sunColor);
    uniforms.uSkyHorizon.value.set(RENDER.skyHorizon);
    uniforms.uSkyMid.value.set(RENDER.skyMid);
    uniforms.uSkyTop.value.set(RENDER.skyTop);
  };

  return { material: mat, syncUniforms };
}
