import * as THREE from 'three';
import type { LiveryPattern } from '../customization';

export type TunerPattern =
  | 'stripes'
  | 'kanjo'
  | 'carbon-hood'
  | 'skyline-twin'
  | 'heat-split'
  | 'cyber-circuit'
  | 'midnight-sweep';

const TUNER_PATTERNS = new Set<string>([
  'stripes',
  'kanjo',
  'carbon-hood',
  'skyline-twin',
  'heat-split',
  'cyber-circuit',
  'midnight-sweep',
]);

export function isTunerPattern(pattern: LiveryPattern): pattern is TunerPattern {
  return TUNER_PATTERNS.has(pattern);
}

const SIZE = 256;
const HALF = SIZE / 2;
const CHARCOAL = 0x1c212c;
const CARBON_HI = 0x3b4250;
const CARBON_LO = 0x1b202a;
const WHITE_PIN = 0xf2f6fb;
const CRIMSON = 0xe81e42;
/** Sentinel RGB resolved to the car's `uLiveryAccent` colour in the fragment shader. */
const ACCENT = 0x00ffff;

const atlasCache = new Map<TunerPattern, THREE.DataTexture>();

/**
 * Generates a Node-safe 256x256 RGBA dual-zone livery atlas:
 * - Bottom half of texture (rows 0..127, texV 0..0.5): top-down hood/roof/trunk wrap.
 * - Top half of texture (rows 128..255, texV 0.5..1.0): dedicated side-flank vinyl artwork.
 */
export function tunerAtlas(pattern: TunerPattern): THREE.DataTexture {
  const cached = atlasCache.get(pattern);
  if (cached) return cached;

  const data = new Uint8Array(SIZE * SIZE * 4);
  const put = (x: number, y: number, hex: number, alpha = 255) => {
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
    const i = (y * SIZE + x) * 4;
    data[i] = (hex >> 16) & 255;
    data[i + 1] = (hex >> 8) & 255;
    data[i + 2] = hex & 255;
    data[i + 3] = alpha;
  };

  // Top-down wrap: x in [0, 255] -> u in [0, 1] (0.5 centreline); y in [0, 127] -> v in [0, 1] (rear..nose).
  for (let y = 0; y < HALF; y++) {
    const v = y / (HALF - 1);
    for (let x = 0; x < SIZE; x++) {
      const u = x / (SIZE - 1);
      const du = Math.abs(u - 0.5);
      if (pattern === 'stripes') {
        if (du >= 0.024 && du <= 0.088) put(x, y, CHARCOAL);
        else if (du >= 0.104 && du <= 0.122) put(x, y, ACCENT);
      } else if (pattern === 'kanjo') {
        const diag = v + du * 1.15;
        if (du >= 0.2 && ((diag >= 0.68 && diag <= 0.89) || (diag >= 0.95 && diag <= 1.02))) {
          put(x, y, CHARCOAL);
        }
        if (diag >= 0.9 && diag <= 0.94 && du >= 0.2) put(x, y, ACCENT);
      } else if (pattern === 'carbon-hood') {
        if (v >= 0.62 && du <= 0.238) {
          const weave = ((x >> 1) + (y >> 1)) & 1;
          put(x, y, weave ? CARBON_HI : CARBON_LO);
        }
      } else if (pattern === 'skyline-twin') {
        // 2F2F-inspired twin centre stripes + outer thin pinstripes along hood, roof & trunk.
        if (du >= 0.022 && du <= 0.095) put(x, y, ACCENT);
        else if (du >= 0.112 && du <= 0.128) put(x, y, WHITE_PIN);
      } else if (pattern === 'heat-split') {
        // Diagonal two-tone rear charcoal wrap across roof/trunk with crisp accent + crimson split line.
        const split = 0.42 + (u - 0.5) * 0.48;
        if (v < split - 0.022) {
          const weave = ((x >> 1) + (y >> 1)) & 1;
          put(x, y, weave ? CARBON_LO : 0x161a24);
        } else if (v < split) {
          put(x, y, ACCENT);
        } else if (v < split + 0.012) {
          put(x, y, CRIMSON);
        }
      } else if (pattern === 'cyber-circuit') {
        // Offset asymmetrical tech stripe + stepped circuit ticks on hood & roof.
        const off = u - 0.36;
        if (off >= 0 && off <= 0.075) put(x, y, CHARCOAL);
        if (off >= 0.085 && off <= 0.105) put(x, y, ACCENT);
        if (u >= 0.56 && u <= 0.68 && ((Math.floor(y / 8) % 3 === 0 && v > 0.55) || (Math.floor(x / 6) % 4 === 0 && v < 0.35))) {
          put(x, y, ACCENT);
        }
      } else if (pattern === 'midnight-sweep') {
        // Tapered hood spear converging toward the nose grille.
        if (v >= 0.52) {
          const halfW = 0.14 * (1 - (v - 0.52) * 1.15);
          if (du <= Math.max(0.02, halfW)) put(x, y, CHARCOAL);
          else if (du <= Math.max(0.02, halfW) + 0.016) put(x, y, ACCENT);
        }
      }
    }
  }

  // Side-flank vinyl artwork: x in [0, 255] -> s in [0, 1] (rear..front), y in [128, 255] -> h in [0, 1] (sill..shoulder).
  for (let row = 0; row < HALF; row++) {
    const h = row / (HALF - 1);
    const y = HALF + row;
    for (let x = 0; x < SIZE; x++) {
      const s = x / (SIZE - 1);
      if (pattern === 'stripes') {
        if (h >= 0.06 && h <= 0.17) put(x, y, CHARCOAL);
        else if (h >= 0.19 && h <= 0.24) put(x, y, ACCENT);
      } else if (pattern === 'kanjo') {
        const d = (1 - s) * 0.8 + h * 0.7;
        if ((d >= 0.64 && d <= 0.8) || (d >= 0.86 && d <= 0.94)) put(x, y, CHARCOAL);
        if (s >= 0.34 && s <= 0.56 && h >= 0.24 && h <= 0.72) put(x, y, WHITE_PIN);
        if (s >= 0.36 && s <= 0.54 && h >= 0.28 && h <= 0.68) put(x, y, CHARCOAL);
      } else if (pattern === 'carbon-hood') {
        if (h <= 0.14) {
          const weave = ((x >> 1) + (row >> 1)) & 1;
          put(x, y, weave ? CARBON_HI : CARBON_LO);
        }
      } else if (pattern === 'skyline-twin') {
        // 2F2F sweeping sill stripe + bold diagonal rear-quarter triple-slash bars.
        const sill = h >= 0.05 && h <= 0.24 && s >= 0.12 && s <= 0.9;
        const diag = h - (0.95 - s) * 0.95;
        const bar1 = s >= 0.12 && s <= 0.58 && diag >= 0.02 && diag <= 0.16;
        const bar2 = s >= 0.06 && s <= 0.44 && diag >= -0.18 && diag <= -0.05;
        const pin = s >= 0.14 && s <= 0.62 && diag >= 0.18 && diag <= 0.22;
        if (sill || bar1 || bar2) put(x, y, ACCENT);
        else if (pin) put(x, y, WHITE_PIN);
      } else if (pattern === 'heat-split') {
        // NFS Heat diagonal dark-carbon rear flank split with crimson/accent border slashes.
        const line = 0.2 + (1 - s) * 0.88;
        if (h > 1 - line + 0.15) {
          // Front stays clean base paint; rear & lower flank take the split.
        }
        const cut = s - h * 0.55;
        if (cut < 0.36) {
          const weave = ((x >> 1) + (row >> 1)) & 1;
          put(x, y, weave ? CARBON_LO : 0x141822);
        } else if (cut < 0.41) {
          put(x, y, ACCENT);
        } else if (cut >= 0.43 && cut < 0.47) {
          put(x, y, CRIMSON);
        } else if (cut >= 0.49 && cut < 0.52) {
          put(x, y, WHITE_PIN);
        }
      } else if (pattern === 'cyber-circuit') {
        // 2045 Futurism: horizontal speed-data bar + angled chevron ticks along the door & rear quarter.
        if (h >= 0.2 && h <= 0.31 && s >= 0.16 && s <= 0.86) put(x, y, CHARCOAL);
        if (h >= 0.23 && h <= 0.28 && s >= 0.18 && s <= 0.84) put(x, y, ACCENT);
        const chev = ((s * 6 - h * 1.4) % 1 + 1) % 1;
        if (s >= 0.18 && s <= 0.62 && h >= 0.36 && h <= 0.68 && chev < 0.26) {
          put(x, y, chev < 0.1 ? WHITE_PIN : ACCENT);
        }
      } else if (pattern === 'midnight-sweep') {
        // Sweeping tapered 2000s street spear curving upward from front arch across door to rear quarter.
        const curveY = 0.14 + 0.58 * Math.pow(1 - s, 1.35);
        const halfThick = 0.06 + 0.11 * (1 - s);
        const dist = Math.abs(h - curveY);
        if (s >= 0.08 && s <= 0.9) {
          if (dist <= halfThick) put(x, y, CHARCOAL);
          else if (dist <= halfThick + 0.036) put(x, y, ACCENT);
          else if (dist <= halfThick + 0.056) put(x, y, WHITE_PIN);
        }
      }
    }
  }

  const tex = new THREE.DataTexture(data, SIZE, SIZE);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.appLifetime = true;
  atlasCache.set(pattern, tex);
  return tex;
}

/**
 * Attaches the dual-zone tuner vinyl shader (top-down wrap + side-flank projection) to `mat`.
 * Chains cleanly with `boundedReflections()` via `mat.onBeforeCompile`.
 */
export function applyTunerLivery(mat: THREE.MeshPhysicalMaterial, pattern: TunerPattern, accentHex: number) {
  const tex = tunerAtlas(pattern);
  mat.map = tex;
  const bound = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    bound.call(mat, shader, renderer);
    shader.uniforms.uTunerMap = { value: tex };
    shader.uniforms.uLiveryAccent = { value: new THREE.Color(accentHex) };
    shader.vertexShader = 'varying vec3 vTunerPos, vTunerNorm;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vTunerPos = position;
      vTunerNorm = normal;`,
    );
    shader.fragmentShader = `
      uniform sampler2D uTunerMap;
      uniform vec3 uLiveryAccent;
      varying vec3 vTunerPos, vTunerNorm;
      vec3 resolveTunerTint(vec3 raw) {
        float isAccent = step(raw.r, 0.08) * step(0.92, raw.g) * step(0.92, raw.b);
        return mix(raw, uLiveryAccent, isAccent);
      }
    ` + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 topInk = texture2D(uTunerMap, vec2(vMapUv.x, vMapUv.y * 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, resolveTunerTint(topInk.rgb), topInk.a);
        float flankMask = smoothstep(0.42, 0.62, abs(vTunerNorm.x)) * step(0.60, abs(vTunerPos.x));
        if (flankMask > 0.01 && vTunerPos.y >= 0.25 && vTunerPos.y <= 0.85) {
          float sideU = clamp((vTunerPos.z + 2.25) / 4.5, 0.0, 1.0);
          float sideV = clamp((vTunerPos.y - 0.26) / 0.56, 0.0, 1.0);
          vec4 sideInk = texture2D(uTunerMap, vec2(sideU, 0.5 + sideV * 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, resolveTunerTint(sideInk.rgb), sideInk.a * flankMask);
        }
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}:tuner-livery-v1`;
}
