// Browser-side procedural base ground & circuit pavement materials for opted-in circuits
// (C7 Sakuragi, C2 Kurogane, C8 Kazan). Leaves unaffected tracks, fixtures, and showroom untouched.
import * as THREE from 'three';
import type { CityDecorator } from '../track/route';
import { bindStreetSky } from '../track/streetStyle';
import { seeded } from './buildingMaterials';
import {
  groundBiomeSpecFor,
  type GroundBiomeSpec,
  type GroundBiomeTheme,
} from './groundContinuityPlan';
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
  const seedNum =
    spec.theme === 'sakuragi' ? 707
    : spec.theme === 'kurogane' ? 202
    : spec.theme === 'arashi' ? 404
    : spec.theme === 'yotsuba' ? 505
    : spec.theme === 'minato' ? 303
    : spec.theme === 'tatsumi' ? 606
    : spec.theme === 'shinkai' ? 101
    : 808;
  const rnd = seeded(seedNum);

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

  // Fine car-scale micro texture: grass tufts & earth loam (C7), moss & needles/gravel (C2), crushed basalt & rust fines (C8)
  const grainCount = spec.theme === 'sakuragi' ? 4800 : spec.theme === 'kurogane' ? 5200 : 5400;
  for (let i = 0; i < grainCount; i++) {
    const x = rnd() * s;
    const y = rnd() * s;
    const pick = rnd();
    if (spec.theme === 'sakuragi') {
      // Warm old-town stone aggregate, weathered ochre earth & subtle cobble grit
      g.fillStyle = pick < 0.44 ? 'rgba(176,162,138,0.24)' : pick < 0.78 ? 'rgba(124,112,94,0.24)' : 'rgba(98,88,74,0.22)';
      g.fillRect(x, y, 2.2 + rnd() * 4.2, 1.8 + rnd() * 3.0);
    } else if (spec.theme === 'kurogane') {
      g.fillStyle = pick < 0.4 ? 'rgba(72,92,64,0.28)' : pick < 0.75 ? 'rgba(92,80,64,0.26)' : 'rgba(116,124,132,0.24)';
      g.fillRect(x, y, 1.8 + rnd() * 3.5, 1.8 + rnd() * 3.0);
    } else if (spec.theme === 'arashi') {
      // Alpine granite scree chips, damp gorge moss & pine duff flecks
      g.fillStyle = pick < 0.44 ? 'rgba(118,126,138,0.28)' : pick < 0.76 ? 'rgba(62,82,66,0.26)' : 'rgba(58,54,48,0.26)';
      g.fillRect(x, y, 1.8 + rnd() * 3.8, 1.6 + rnd() * 3.2);
    } else if (spec.theme === 'yotsuba') {
      // Warm urban limestone grit, crushed rail ballast & dark service asphalt aggregate
      g.fillStyle = pick < 0.42 ? 'rgba(164,150,130,0.24)' : pick < 0.76 ? 'rgba(92,86,78,0.26)' : 'rgba(68,64,60,0.26)';
      g.fillRect(x, y, 2.0 + rnd() * 3.8, 1.6 + rnd() * 3.0);
    } else if (spec.theme === 'minato') {
      // Sun-bleached marine concrete aggregate, tyre rubber wear & salt-bleached gravel
      g.fillStyle = pick < 0.44 ? 'rgba(176,184,192,0.26)' : pick < 0.78 ? 'rgba(98,106,116,0.26)' : 'rgba(72,78,86,0.26)';
      g.fillRect(x, y, 1.8 + rnd() * 3.6, 1.6 + rnd() * 3.2);
    } else if (spec.theme === 'tatsumi') {
      // Reclaimed Tokyo Bay coastal gravel, shell-stone grit & sparse scrub earth flecks
      g.fillStyle = pick < 0.44 ? 'rgba(166,164,152,0.26)' : pick < 0.76 ? 'rgba(96,102,100,0.26)' : 'rgba(76,92,72,0.24)';
      g.fillRect(x, y, 1.9 + rnd() * 3.8, 1.6 + rnd() * 3.2);
    } else if (spec.theme === 'shinkai') {
      // Wet metropolitan asphalt aggregate, damp granite grit & subtle dark drain wear
      g.fillStyle = pick < 0.42 ? 'rgba(104,114,128,0.24)' : pick < 0.76 ? 'rgba(54,62,74,0.28)' : 'rgba(34,40,52,0.28)';
      g.fillRect(x, y, 1.8 + rnd() * 3.6, 1.6 + rnd() * 3.2);
    } else {
      g.fillStyle = pick < 0.45 ? 'rgba(42,44,50,0.34)' : pick < 0.78 ? 'rgba(116,78,60,0.26)' : 'rgba(96,102,112,0.26)';
      g.fillRect(x, y, 1.6 + rnd() * 3.2, 1.6 + rnd() * 3.2);
    }
  }

  // Subtle circuit-appropriate micro-streaks (no 90-degree urban expansion grid!)
  if (spec.theme === 'kazan') {
    for (let i = 0; i < 18; i++) {
      const y = rnd() * s;
      g.strokeStyle = i % 2 === 0 ? 'rgba(30,32,36,0.14)' : 'rgba(120,76,56,0.12)';
      g.lineWidth = 3 + rnd() * 5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.33, y + (rnd() - 0.5) * 32, s * 0.66, y + (rnd() - 0.5) * 32, s, y);
      g.stroke();
    }
  } else if (spec.theme === 'sakuragi') {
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
  const rnd = seeded(
    spec.theme === 'sakuragi' ? 771
    : spec.theme === 'kurogane' ? 221
    : spec.theme === 'arashi' ? 441
    : spec.theme === 'yotsuba' ? 551
    : spec.theme === 'minato' ? 331
    : spec.theme === 'tatsumi' ? 661
    : spec.theme === 'shinkai' ? 111
    : 881,
  );

  g.fillStyle = hexToCss(spec.pavementBaseHex);
  g.fillRect(0, 0, s, s);

  if (spec.theme === 'sakuragi') {
    // Warm staggered dressed stone & narrow old-town cobble pavers
    const rows = 8;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = r % 2 === 0 ? 4 : 5;
      const cw = s / cols;
      const off = (r % 2) * (cw * 0.45);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * 26;
        const base = new THREE.Color(rnd() < 0.35 ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint * 0.95)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint * 0.85)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
    // Subtle mossy warm earth inside joints
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.52);
    g.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(0, r * rh);
      g.lineTo(s, r * rh);
      g.stroke();
    }
  } else if (spec.theme === 'kurogane') {
    // Weathered coastal granite promenade blocks with subtle salt/moss variation
    const rows = 4;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4;
      const cw = s / cols;
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * 22;
        const base = new THREE.Color(rnd() < 0.4 ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
  } else if (spec.theme === 'arashi') {
    // Weathered hydro-engineering concrete pads with damp mineral wash & heavy expansion joints
    for (let i = 0; i < 14; i++) {
      g.fillStyle = i % 2 === 0 ? hexToCss(spec.pavementAccentHex, 0.30) : 'rgba(66,76,84,0.22)';
      g.fillRect(rnd() * s, rnd() * s, 26 + rnd() * 72, 24 + rnd() * 68);
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.50);
    g.lineWidth = 2.2;
    for (const p of [64, 128, 192]) {
      g.beginPath();
      g.moveTo(0, p); g.lineTo(s, p);
      g.moveTo(p, 0); g.lineTo(p, s);
      g.stroke();
    }
  } else if (spec.theme === 'yotsuba') {
    // Warm dressed limestone civic flagstones with subtle autumn tonal shift
    const rows = 6;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4;
      const cw = s / cols;
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * 20;
        const base = new THREE.Color(rnd() < 0.38 ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint * 0.94)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint * 0.86)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.45);
    g.lineWidth = 1.8;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(0, r * rh);
      g.lineTo(s, r * rh);
      g.stroke();
    }
  } else if (spec.theme === 'minato') {
    // Weathered marine terminal concrete pads with subtle oil stain patches & crisp expansion joints
    for (let i = 0; i < 14; i++) {
      g.fillStyle = i % 2 === 0 ? hexToCss(spec.pavementAccentHex, 0.28) : 'rgba(92,102,112,0.20)';
      g.fillRect(rnd() * s, rnd() * s, 28 + rnd() * 76, 24 + rnd() * 64);
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.46);
    g.lineWidth = 2.0;
    for (const p of [64, 128, 192]) {
      g.beginPath();
      g.moveTo(0, p); g.lineTo(s, p);
      g.moveTo(p, 0); g.lineTo(p, s);
      g.stroke();
    }
  } else if (spec.theme === 'tatsumi') {
    // Warm salt-weathered bayfront limestone/expressway promenade blocks with crisp joints
    const rows = 4;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4;
      const cw = s / cols;
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * 20;
        const base = new THREE.Color(rnd() < 0.36 ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.44);
    g.lineWidth = 1.8;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(0, r * rh);
      g.lineTo(s, r * rh);
      g.stroke();
    }
  } else if (spec.theme === 'shinkai') {
    // Dressed metropolitan Tokyo granite sidewalk flagstones with subtle damp slate sheen
    const rows = 8;
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4;
      const cw = s / cols;
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + off;
        const y = r * rh;
        const tint = (rnd() - 0.5) * 18;
        const base = new THREE.Color(rnd() < 0.38 ? spec.pavementAccentHex : spec.pavementBaseHex);
        const rr = Math.min(255, Math.max(0, Math.round(base.r * 255 + tint)));
        const gg = Math.min(255, Math.max(0, Math.round(base.g * 255 + tint)));
        const bb = Math.min(255, Math.max(0, Math.round(base.b * 255 + tint * 1.08)));
        g.fillStyle = `rgb(${rr},${gg},${bb})`;
        g.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
      }
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.52);
    g.lineWidth = 1.8;
    for (let r = 0; r <= rows; r++) {
      g.beginPath();
      g.moveTo(0, r * rh);
      g.lineTo(s, r * rh);
      g.stroke();
    }
  } else {
    // Kazan: dark oil-stained heavy industrial concrete slabs with rust dust & aggregate
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 === 0 ? hexToCss(spec.pavementAccentHex, 0.34) : 'rgba(34,36,42,0.28)';
      g.fillRect(rnd() * s, rnd() * s, 28 + rnd() * 80, 22 + rnd() * 64);
    }
    g.strokeStyle = hexToCss(spec.pavementJointHex, 0.55);
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(0, 128); g.lineTo(s, 128);
    g.moveTo(128, 0); g.lineTo(128, s);
    g.stroke();
  }

  // Fine mineral grain
  for (let i = 0; i < 1400; i++) {
    const shade = spec.theme === 'kazan' ? 50 + Math.floor(rnd() * 48) : 118 + Math.floor(rnd() * 54);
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
  const bumpStrength = low ? '0.0' : spec.theme === 'kazan' || spec.theme === 'arashi' ? '0.24' : '0.20';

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
 * Creates a deterministic, world-space varied ground material for opted-in circuits
 * (`sakuragi-canal`, `kurogane-ridge`, `kazan-steelworks`). Returns `null` for all other
 * circuits/fixtures/showroom so their legacy ground plane stays untouched.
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
              vec3 fill = ${
                spec.theme === 'kurogane'
                  ? 'vec3(0.08, 0.13, 0.18)'
                  : spec.theme === 'kazan'
                    ? 'vec3(0.14, 0.10, 0.10)'
                    : spec.theme === 'arashi'
                      ? 'vec3(0.10, 0.13, 0.18)'
                      : 'vec3(0.09, 0.11, 0.14)'
              };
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
 * Creates a circuit-specific raised sidewalk/apron material for opted-in circuits so road shoulders
 * match old-town warm stone (C7), coastal granite (C2), or stained foundry concrete (C8) instead of
 * bright urban concrete slabs. Returns `null` for unaffected circuits.
 */
export function createCircuitPavementMaterial(
  decorator: CityDecorator | undefined,
  low: boolean,
): THREE.MeshStandardMaterial | null {
  const spec = groundBiomeSpecFor(decorator);
  if (!spec) return null;

  const map = buildBiomePavementTexture(spec);
  const theme: GroundBiomeTheme = spec.theme;
  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: spec.pavementRoughness,
    metalness: theme === 'kazan' ? 0.06 : 0.03,
  });
  mat.addEventListener('dispose', () => map.dispose());
  mat.onBeforeRender = bindStreetSky;

  // World-space variation & subtle weathering so sidewalk strips never look like repetitive tiles
  mat.customProgramCacheKey = () => `urr-pavement-v1-${theme}-${low ? 'l' : 'h'}`;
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
