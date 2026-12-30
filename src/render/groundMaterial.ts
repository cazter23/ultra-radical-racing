// Browser-side procedural base ground & circuit pavement materials for all eight opted-in
// circuits (C1–C8). Leaves flat routes, fixtures, and showroom untouched.
import * as THREE from 'three';
import type { CityDecorator } from '../track/route';
import { bindStreetSky } from '../track/streetStyle';
import { seeded } from './buildingMaterials';
import { groundBiomeSpecFor, type GroundBiomeSpec } from './groundContinuityPlan';
import { RENDER } from './renderConfig';
import { URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';

function hexToCss(hex: number, alpha = 1): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function hexToVec3Glsl(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

/** Deterministic 512×512 procedural base ground tile texture per biome (no urban concrete grid!). */
function buildBiomeGroundTexture(spec: GroundBiomeSpec): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const rnd = seeded(spec.groundSeed);

  g.fillStyle = hexToCss(spec.baseHex);
  g.fillRect(0, 0, s, s);

  // Broad organic blotches wrapped across tile edges for seamless tiling
  const drawWrappedDisc = (x: number, y: number, r: number, col: string) => {
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue;
        const grad = g.createRadialGradient(x + ox, y + oy, r * 0.1, x + ox, y + oy, r);
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  };

  for (let i = 0; i < 42; i++) {
    const colHex = i % 3 === 0 ? spec.patchAHex : i % 3 === 1 ? spec.patchBHex : spec.accentHex;
    drawWrappedDisc(rnd() * s, rnd() * s, 28 + rnd() * 68, hexToCss(colHex, 0.24 + rnd() * 0.22));
  }

  // Fine car-scale micro texture: per-biome aggregate, earth, moss and gravel grain
  const [grainA, grainB, grainC] = spec.grainColors;
  const [cutA, cutB] = spec.grainCutoffs ?? [0.45, 0.78];
  const [grainWBase, grainWSpan, grainHBase, grainHSpan] = spec.grainSize ?? [1.6, 3.2, 1.6, 3.2];
  for (let i = 0; i < spec.grainCount; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const pick = rnd();
    g.fillStyle = pick < cutA ? grainA : pick < cutB ? grainB : grainC;
    g.fillRect(x, y, grainWBase + rnd() * grainWSpan, grainHBase + rnd() * grainHSpan);
  }

  // Subtle circuit-appropriate micro-streaks (no 90-degree urban expansion grid!)
  if (spec.groundStreak === 'kazan') {
    for (let i = 0; i < 18; i++) {
      const y = rnd() * s;
      g.strokeStyle = i % 2 === 0 ? 'rgba(30,32,36,0.14)' : 'rgba(120,76,56,0.12)';
      g.lineWidth = 3 + rnd() * 5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.33, y + (rnd() - 0.5) * 32, s * 0.66, y + (rnd() - 0.5) * 32, s, y);
      g.stroke();
    }
  } else if (spec.groundStreak === 'sakuragi') {
    // Subtle worn stone flag variation & sparse fallen spring cherry petals
    for (let i = 0; i < 24; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(188,176,154,0.10)' : 'rgba(104,95,82,0.10)';
      g.fillRect(rnd() * s, rnd() * s, 18 + rnd() * 36, 12 + rnd() * 26);
    }
    for (let i = 0; i < 120; i++) {
      g.fillStyle = i % 3 === 0 ? 'rgba(246,204,218,0.24)' : 'rgba(196,184,162,0.18)';
      g.fillRect(rnd() * s, rnd() * s, 2.5, 2.5);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(6000 / spec.tileMeters, 6000 / spec.tileMeters);
  return tex;
}

/** Procedural 256×256 per-circuit sidewalk/apron stone or industrial paving texture. */
function buildBiomePavementTexture(spec: GroundBiomeSpec): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const rnd = seeded(spec.pavementSeed);

  g.fillStyle = hexToCss(spec.pavementBaseHex);
  g.fillRect(0, 0, s, s);

  const pattern = spec.pavementPattern;
  if (pattern.kind === 'flagstone') {
    // Staggered dressed stone / flagstone rows
    const { rows, colsEven, colsOdd, stagger, tintRange, accentChance } = pattern;
    const [scaleR, scaleG, scaleB] = pattern.rgbScale ?? [1, 1, 1];
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = r % 2 === 0 ? colsEven : colsOdd;
      const cw = s / cols;
      const off = (r % 2) * (cw * stagger);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * tintRange;
        const base = new THREE.Color(rnd() < accentChance ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint * scaleR)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint * scaleG)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint * scaleB)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
    if (pattern.jointAlpha !== undefined && pattern.jointWidth !== undefined) {
      g.strokeStyle = hexToCss(spec.pavementJointHex, pattern.jointAlpha);
      g.lineWidth = pattern.jointWidth;
      for (let r = 0; r <= rows; r++) {
        g.beginPath();
        g.moveTo(0, r * rh);
        g.lineTo(s, r * rh);
        g.stroke();
      }
    }
  } else {
    // Weathered concrete / industrial slabs with expansion joints
    const { patches, darkPatch, accentAlpha, jointLines, jointAlpha, jointWidth } = pattern;
    const [patchWBase, patchWSpan, patchHBase, patchHSpan] = pattern.patchSize ?? [28, 72, 24, 68];
    for (let i = 0; i < patches; i++) {
      g.fillStyle = i % 2 === 0 ? hexToCss(spec.pavementAccentHex, accentAlpha) : darkPatch;
      g.fillRect(rnd() * s, rnd() * s, patchWBase + rnd() * patchWSpan, patchHBase + rnd() * patchHSpan);
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, jointAlpha);
    g.lineWidth = jointWidth;
    for (const p of jointLines) {
      g.beginPath();
      g.moveTo(0, p); g.lineTo(s, p);
      g.moveTo(p, 0); g.lineTo(p, s);
      g.stroke();
    }
  }

  // Fine mineral grain
  const shadeBase = spec.pavementGrainDark ? 50 : 118;
  const shadeSpan = spec.pavementGrainDark ? 48 : 54;
  for (let i = 0; i < 1400; i++) {
    const shade = shadeBase + Math.floor(rnd() * shadeSpan);
    g.fillStyle = `rgba(${shade},${shade},${shade},0.16)`;
    g.fillRect(rnd() * s, rnd() * s, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildWorldGroundColorChunk(spec: GroundBiomeSpec, low: boolean): string {
  const cA = hexToVec3Glsl(spec.patchAHex);
  const cB = hexToVec3Glsl(spec.patchBHex);
  const cAcc = hexToVec3Glsl(spec.accentHex);
  const bumpStrength = low ? '0.0' : (spec.bumpStrength ?? 0.20).toFixed(2);

  return /* glsl */ `
  float urrSurfH = 0.0;
  float urrBumpStrength = 0.0;
  float urrRoughDelta = 0.0;
  {
    vec3 wp = vGroundWorldPos;
    // Two-scale world-space biome variation: broad tens-of-metres patches + car-scale micro detail
    float warpX = urrNoise3(vec3(wp.x * 0.014, 0.7, wp.z * 0.014)) * 22.0;
    float warpZ = urrNoise3(vec3(wp.x * 0.014 + 19.3, 1.9, wp.z * 0.014 - 11.7)) * 22.0;
    vec3 macroP = vec3((wp.x + warpX) * 0.022, 0.0, (wp.z + warpZ) * 0.022);
    float macroA = urrNoise3(macroP);
    float macroB = urrNoise3(macroP * 2.17 + vec3(13.1, 4.7, 29.3));
    float micro = ${low ? 'urrNoise3(vec3(wp.x * 0.34, 0.5, wp.z * 0.34))' : 'urrFbm2(vec3(wp.x * 0.34, 0.5, wp.z * 0.34))'};

    vec3 col = diffuseColor.rgb;
    col = mix(col, ${cA}, smoothstep(0.36, 0.76, macroA) * 0.58);
    col = mix(col, ${cB}, smoothstep(0.42, 0.80, macroB) * 0.46);
    col = mix(col, ${cAcc}, smoothstep(0.64, 0.88, macroA * 0.5 + macroB * 0.5) * 0.34);
    col *= (0.86 + 0.28 * micro);
    diffuseColor.rgb = col;
    urrRoughDelta = (micro - 0.5) * 0.14;
    urrSurfH = macroB * 0.45 + micro * 0.55;
    urrBumpStrength = ${bumpStrength};
  }`;
}

/**
 * Creates a deterministic, world-space varied ground material for all eight opted-in circuits
 * (C1–C8). Returns `null` for flat routes/fixtures/showroom so their legacy ground plane stays untouched.
 */
export function createCircuitGroundMaterial(
  decorator: CityDecorator | undefined,
  low: boolean,
): { material: THREE.MeshStandardMaterial; syncUniforms: () => void } | null {
  const spec = groundBiomeSpecFor(decorator);
  if (!spec) return null;

  const map = buildBiomeGroundTexture(spec);
  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: spec.roughness,
    metalness: spec.metalness,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  mat.addEventListener('dispose', () => map.dispose());

  mat.customProgramCacheKey = () => `urr-ground-v1-${spec.theme}-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vGroundWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGroundWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vGroundWorldPos;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' + buildWorldGroundColorChunk(spec, low),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.74, 0.99);',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 fill = vec3(${spec.nightFillRgb.map(c => c.toFixed(2)).join(', ')});
              reflectedLight.indirectDiffuse += diffuseColor.rgb * fill * ng;
            }
          }`,
        );
  };

  return {
    material: mat,
    syncUniforms: () => {
      uniforms.uNightGlow.value = RENDER.nightGlow;
    },
  };
}

/**
 * Creates a circuit-specific raised sidewalk/apron material for all eight opted-in circuits so
 * road shoulders match each biome's stone or industrial paving instead of generic urban slabs.
 * Returns `null` for unaffected circuits.
 */
export function createCircuitPavementMaterial(
  decorator: CityDecorator | undefined,
  low: boolean,
): THREE.MeshStandardMaterial | null {
  const spec = groundBiomeSpecFor(decorator);
  if (!spec) return null;

  const map = buildBiomePavementTexture(spec);
  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: spec.pavementRoughness,
    metalness: spec.pavementMetalness ?? 0.03,
  });
  mat.addEventListener('dispose', () => map.dispose());
  mat.onBeforeRender = bindStreetSky;

  // World-space variation & subtle weathering so sidewalk strips never look like repetitive tiles
  mat.customProgramCacheKey = () => `urr-pavement-v1-${spec.theme}-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 vPaveWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPaveWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      'varying vec3 vPaveWorldPos;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            float macro = urrNoise3(vec3(vPaveWorldPos.x * 0.055, 0.3, vPaveWorldPos.z * 0.055));
            float wear = urrNoise3(vec3(vPaveWorldPos.x * 0.28, 1.1, vPaveWorldPos.z * 0.28));
            diffuseColor.rgb *= (0.88 + 0.20 * macro + (wear - 0.5) * 0.10);
          }`,
        );
  };
  return mat;
}
