// Shared Node-safe procedural GLSL surface-detail injectors for Harbour structures,
// volcanic/quarry terrains, and lit highway tunnel vaults (+0 extra draw calls).
import type * as THREE from 'three';

export type HarbourSurfaceTheme =
  | 'harbour'
  | 'kurogane'
  | 'minato'
  | 'arashi'
  | 'yotsuba'
  | 'tatsumi'
  | 'sakuragi'
  | 'kazan';

export type TerrainSurfaceTheme = 'arashi' | 'kurogane' | 'kazan' | 'sakuragi';

/** Common 3D value noise & screen-space derivative normal perturbation (Mikkelsen bump, zero texture reads). */
export const URR_SURFACE_GLSL_COMMON = /* glsl */ `
float urrHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float urrNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = urrHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = urrHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = urrHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = urrHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = urrHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = urrHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = urrHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = urrHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float urrFbm2(vec3 p) {
  return urrNoise3(p) * 0.65 + urrNoise3(p * 2.13 + vec3(17.3, 9.1, 23.7)) * 0.35;
}

vec3 urrPerturbNormal(vec3 surfPos, vec3 surfNorm, float h, float strength) {
  vec3 vSigmaX = dFdx(surfPos);
  vec3 vSigmaY = dFdy(surfPos);
  vec3 R1 = cross(vSigmaY, surfNorm);
  vec3 R2 = cross(surfNorm, vSigmaX);
  float fDet = dot(vSigmaX, R1);
  if (abs(fDet) < 1e-8) return surfNorm;
  float dBs = dFdx(h);
  float dBt = dFdy(h);
  vec3 vSurfGrad = sign(fDet) * (dBs * R1 + dBt * R2);
  return normalize(abs(fDet) * surfNorm - strength * vSurfGrad);
}
`;

/**
 * Generates the GLSL block injected into `#include <color_fragment>` for blank-tile Harbour
 * geometry (`vPbr` = `(roughness, metalness)`). Populates `urrSurfH`, `urrRoughDelta`, and
 * `urrBumpStrength` for `#include <roughnessmap_fragment>` and `#include <normal_fragment_maps>`.
 */
export function harbourBlankTileColorChunk(opts: {
  uvVar: string;
  posVar: string;
  normVar: string;
  blankVMin: number;
  theme: HarbourSurfaceTheme;
  low: boolean;
}): string {
  const { uvVar, posVar, normVar, blankVMin, theme, low } = opts;
  const masonryBias = theme === 'sakuragi' || theme === 'yotsuba' ? '1.0' : '0.0';
  const industrialBias = theme === 'kazan' || theme === 'minato' || theme === 'tatsumi' ? '1.0' : '0.0';
  const warmSheen = theme === 'yotsuba' || theme === 'tatsumi'
    ? 'vec3(0.16, 0.11, 0.05)'
    : theme === 'sakuragi'
      ? 'vec3(0.10, 0.14, 0.16)'
      : 'vec3(0.06, 0.10, 0.14)';

  return /* glsl */ `
  float urrSurfH = 0.0;
  float urrRoughDelta = 0.0;
  float urrBumpStrength = 0.0;
  {
    bool isBlankTile = ${uvVar}.x < 0.25 && ${uvVar}.y > ${blankVMin.toFixed(6)};
    if (isBlankTile) {
      vec3 wp = ${posVar};
      vec3 wn = normalize(${normVar});
      float wallMask = 1.0 - abs(wn.y);
      // Triplanar wall coordinate avoids diagonal stretching on axis-aligned boxes & cylinders
      float horiz = abs(wn.x) > abs(wn.z) ? wp.z : wp.x;
      float macroN = urrNoise3(wp * 0.11);
      float microN = ${low ? 'urrNoise3(wp * 0.85)' : 'urrFbm2(wp * 0.85)'};

      if (vPbr.x < 0.26) {
        // Architectural glazing: mullions, blinds & warm/cool room depth variation
        float blind = 0.90 + 0.10 * sin(wp.y * 24.0);
        float bayX = smoothstep(0.0, 0.05, abs(fract(horiz * 0.42) - 0.5));
        float bayY = smoothstep(0.0, 0.04, abs(fract(wp.y * 0.31) - 0.5));
        float roomId = urrHash31(floor(vec3(horiz * 0.42, wp.y * 0.31, wp.x * 0.15 + wp.z * 0.15)));
        float sheen = smoothstep(-0.2, 0.85, fract(wp.y * 0.33)) * 0.14;
        diffuseColor.rgb = diffuseColor.rgb * blind * (0.82 + 0.30 * roomId) * mix(0.65, 1.0, bayX * bayY) + ${warmSheen} * sheen;
        urrSurfH = bayX * bayY * 0.35;
        urrBumpStrength = ${low ? '0.0' : '0.08'};
      } else if (vPbr.y >= 0.44) {
        // Industrial / structural steel: vertical corrugation, bolted plate seams & subtle grime
        float ribFreq = mix(6.5, 13.0, step(0.50, vPbr.x));
        float rib = sin(horiz * ribFreq);
        float plateH = 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.055, abs(fract(wp.y * 0.34) - 0.5)));
        float plateV = 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.035, abs(fract(horiz * 0.22) - 0.5)));
        float baseGrime = exp(-max(0.0, wp.y) * 0.35) * 0.12 * ${industrialBias};
        float steelShade = mix(1.0, (0.91 + 0.09 * rib) * plateH * plateV, wallMask);
        diffuseColor.rgb *= steelShade * (0.92 + 0.14 * macroN - baseGrime);
        urrRoughDelta = (microN - 0.5) * 0.18 + baseGrime * 0.8;
        urrSurfH = (rib * 0.32 + plateH * 0.45 + microN * 0.25) * wallMask;
        urrBumpStrength = ${low ? '0.0' : '0.18'};
      } else if (vPbr.x > 0.70 && vPbr.x < 0.77 && vPbr.y < 0.12) {
        // Sloped kawara / standing-seam roof tile courses
        float rowY = wp.y * 4.0 + horiz * 0.14;
        float course = smoothstep(0.0, 0.18, fract(rowY));
        float tileCol = smoothstep(0.0, 0.12, fract(horiz * 2.1 + floor(rowY) * 0.5));
        diffuseColor.rgb *= (0.80 + 0.15 * course + 0.08 * tileCol) * (0.93 + 0.12 * macroN);
        urrRoughDelta = (microN - 0.5) * 0.12;
        urrSurfH = course * 0.6 + tileCol * 0.3;
        urrBumpStrength = ${low ? '0.0' : '0.16'};
      } else if (vPbr.x > 0.77 && vPbr.x < 0.82 && vPbr.y < 0.06) {
        // Timber clapboard planks & warm vertical wood grain
        float plank = smoothstep(0.0, 0.16, fract(wp.y * 5.0));
        float grain = sin(horiz * 8.0 + floor(wp.y * 5.0) * 3.1) * 0.06;
        diffuseColor.rgb *= (0.84 + 0.17 * plank + grain) * (0.94 + 0.10 * microN);
        urrRoughDelta = (microN - 0.5) * 0.14;
        urrSurfH = plank * 0.65 + microN * 0.2;
        urrBumpStrength = ${low ? '0.0' : '0.15'};
      } else if (vPbr.x >= 0.82) {
        // Masonry brick / weathered concrete formwork / plaster stucco
        float isReddish = smoothstep(0.06, 0.22, diffuseColor.r - diffuseColor.g);
        float isPalePlaster = smoothstep(0.48, 0.68, diffuseColor.g) * smoothstep(0.38, 0.58, diffuseColor.b);
        float brickWeight = clamp(${masonryBias} * 0.65 + isReddish * 0.85, 0.0, 1.0) * wallMask;
        ${theme === 'sakuragi' ? 'brickWeight *= (1.0 - isPalePlaster * 0.96);' : ''}
        // Running-bond masonry courses
        float bRow = wp.y * 2.4;
        float bCol = horiz * 1.2 + mod(floor(bRow), 2.0) * 0.5;
        float mortarH = smoothstep(0.0, 0.11, fract(bRow)) * smoothstep(0.0, 0.11, 1.0 - fract(bRow));
        float mortarV = smoothstep(0.0, 0.08, fract(bCol)) * smoothstep(0.0, 0.08, 1.0 - fract(bCol));
        float brickVar = 0.86 + 0.24 * urrHash31(vec3(floor(bCol), floor(bRow), floor(wp.x * 0.2 + wp.z * 0.2)));
        float brickMod = mix(0.72, brickVar, mortarH * mortarV);

        // Cast concrete formwork lifts, tie-rod dimples & rain-stain streaks
        float liftH = smoothstep(0.0, 0.055, abs(fract(wp.y * 0.32) - 0.5));
        float jointV = smoothstep(0.0, 0.035, abs(fract(horiz * 0.19) - 0.5));
        float concJoint = mix(1.0, (0.84 + 0.16 * liftH) * (0.90 + 0.10 * jointV), wallMask);
        float streak = pow(max(0.0, sin(horiz * 1.45 + macroN * 4.0)), 8.0) * 0.14 * wallMask;
        float concMod = concJoint * (0.88 + 0.18 * microN + (macroN - 0.5) * 0.12 - streak);

        diffuseColor.rgb *= mix(concMod, brickMod * (0.94 + 0.10 * microN), brickWeight);
        urrRoughDelta = (microN - 0.5) * 0.16 + streak * 0.5;
        float hConc = liftH * 0.45 * wallMask + microN * 0.55;
        float hBrick = (mortarH * mortarV) * 0.72 + microN * 0.28;
        urrSurfH = mix(hConc, hBrick, brickWeight);
        urrBumpStrength = ${low ? '0.0' : '0.22'};
      } else {
        // Painted / coated surfaces (containers, cranes, roofs, trims): fine paint grain & edge variation
        float ribMask = wallMask * step(0.30, vPbr.y);
        float rib = sin(horiz * 12.0) * 0.09;
        diffuseColor.rgb *= (0.93 + 0.12 * microN + (macroN - 0.5) * 0.08) * (1.0 + rib * ribMask);
        urrRoughDelta = (microN - 0.5) * 0.14;
        urrSurfH = microN * 0.35 + rib * 0.45 * ribMask;
        urrBumpStrength = ${low ? '0.0' : '0.11'};
      }
    }
  }
  `;
}

/**
 * Generates `#include <normal_fragment_maps>` bump injection matching `harbourBlankTileColorChunk`
 * or `terrainSurfaceColorChunk`.
 */
export const URR_NORMAL_BUMP_CHUNK = /* glsl */ `
#include <normal_fragment_maps>
if (urrBumpStrength > 0.001) {
  normal = urrPerturbNormal(-vViewPosition, normal, urrSurfH, urrBumpStrength);
}
`;

/**
 * Generates `#include <color_fragment>` procedural rock strata, slope foliage/scree blending,
 * and surface relief height for canyon/ridge/quarry terrain meshes.
 */
export function terrainSurfaceColorChunk(opts: {
  posVar: string;
  normVar: string;
  theme: TerrainSurfaceTheme;
  low: boolean;
}): string {
  const { posVar, normVar, theme, low } = opts;
  const shelfColor =
    theme === 'arashi'
      ? 'vec3(0.14, 0.22, 0.15)' // alpine moss & pine duff on mountain shelves
      : theme === 'kurogane'
        ? 'vec3(0.13, 0.21, 0.14)' // coastal mossy soil & volcanic scrub grass
        : theme === 'sakuragi'
          ? 'vec3(0.32, 0.42, 0.22)' // warm sunlit spring meadow & garden moss
          : 'vec3(0.24, 0.17, 0.13)'; // iron-ore scree & quarry dust
  const strataTint =
    theme === 'kazan'
      ? 'vec3(0.28, 0.18, 0.14)'
      : theme === 'arashi'
        ? 'vec3(0.24, 0.26, 0.34)'
        : theme === 'sakuragi'
          ? 'vec3(0.42, 0.37, 0.30)'
          : 'vec3(0.16, 0.21, 0.28)';

  return /* glsl */ `
  float urrSurfH = 0.0;
  float urrRoughDelta = 0.0;
  float urrBumpStrength = 0.0;
  {
    vec3 wp = ${posVar};
    vec3 wn = normalize(${normVar});
    // Preserve green conifer foliage vertices baked into Arashi terrain (high G relative to R/B)
    float isFoliage = smoothstep(0.06, 0.18, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
    float warp = urrNoise3(wp * 0.045) * 3.8;
    float strataCoord = wp.y * 0.34 + warp;
    float strataBand = smoothstep(0.0, 0.18, abs(fract(strataCoord) - 0.5));
    float crack = ${low ? 'urrNoise3(wp * 0.28)' : 'urrFbm2(wp * 0.26)'};
    float fine = ${low ? 'crack' : 'urrNoise3(wp * 1.15)'};
    // Slope-aware blending: steep cliffs show striated fractured rock; flatter shelves gather scrub/scree
    float cliffMask = smoothstep(0.76, 0.42, wn.y);
    float shelfMask = smoothstep(0.62, 0.88, wn.y) * (1.0 - isFoliage);
    ${theme === 'sakuragi' ? 'float isWarmStone = smoothstep(0.45, 0.62, diffuseColor.r) * (1.0 - smoothstep(0.02, 0.09, diffuseColor.g - diffuseColor.r)); shelfMask *= (1.0 - isWarmStone * 0.88);' : ''}
    vec3 rockCol = mix(diffuseColor.rgb * 0.72, diffuseColor.rgb * 1.14, strataBand);
    rockCol = mix(rockCol, ${strataTint}, (1.0 - strataBand) * 0.28 * cliffMask);
    rockCol *= 0.80 + 0.32 * crack + (fine - 0.5) * 0.14;
    vec3 blended = mix(rockCol, mix(diffuseColor.rgb, ${shelfColor}, 0.52) * (0.85 + 0.26 * fine), shelfMask * 0.65);
    // Foliage gets dappled leaf cluster variation instead of rock strata
    vec3 leafCol = diffuseColor.rgb * (0.78 + 0.38 * fine);
    diffuseColor.rgb = mix(blended, leafCol, isFoliage);
    urrRoughDelta = mix((fine - 0.5) * 0.14, 0.0, isFoliage);
    urrSurfH = mix(strataBand * 0.42 * cliffMask + crack * 0.48 + fine * 0.25, fine * 0.45, isFoliage);
    urrBumpStrength = ${low ? '0.0' : 'mix(0.38, 0.18, isFoliage)'};
  }
  `;
}

/**
 * Injects a richly lit, themed architectural interior liner shader into `emitNeonTunnel`'s
 * vault `MeshStandardMaterial`:
 * - 'cyber' (default, C1): dark acoustic concrete panels, ceramic dado & cyan/magenta bounce pools
 * - 'immersed' (C6 Tatsumi): Tokyo Port Tunnel cream glazed ceramic wall tiles, dark acoustic flat ceiling & twin linear white/warm troffer bounce
 * - 'masonry' (C7 Sakuragi): historic running-bond red-brick barrel vault, dressed granite ashlar lower piers & warm amber lantern glow
 */
export function applyTunnelVaultShader(
  mat: THREE.MeshStandardMaterial,
  opts: {
    ringSpacingM: number;
    accentHex: number;
    altHex: number;
    low: boolean;
    tunnelTheme?: 'cyber' | 'immersed' | 'masonry';
  },
): void {
  const theme = opts.tunnelTheme ?? 'cyber';
  const themeId = theme === 'immersed' ? 1 : theme === 'masonry' ? 2 : 0;
  const acc = [
    ((opts.accentHex >> 16) & 255) / 255,
    ((opts.accentHex >> 8) & 255) / 255,
    (opts.accentHex & 255) / 255,
  ];
  const alt = [
    ((opts.altHex >> 16) & 255) / 255,
    ((opts.altHex >> 8) & 255) / 255,
    (opts.altHex & 255) / 255,
  ];
  const spacing = Math.max(8, opts.ringSpacingM).toFixed(2);
  mat.customProgramCacheKey = () =>
    `urr-tunnel-vault-v2-${theme}-${Math.round(opts.ringSpacingM)}-${opts.accentHex.toString(16)}-${opts.low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec2 vTunnelUv;\nvarying vec3 vTunnelWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTunnelUv = uv;
        vTunnelWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      'varying vec2 vTunnelUv;\nvarying vec3 vTunnelWorldPos;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float urrSurfH = 0.0;
          float urrBumpStrength = 0.0;
          {
            const int TUNNEL_THEME = ${themeId};
            float sM = vTunnelUv.x;
            float archT = vTunnelUv.y;
            float wallDist = min(archT, 1.0 - archT); // 0 at road kerb, 0.5 at crown
            float grain = urrNoise3(vTunnelWorldPos * 0.65);

            if (TUNNEL_THEME == 1) {
              // 'immersed': rectangular Tokyo Bay box tunnel — bright glazed cream ceramic tile walls + dark ribbed flat acoustic ceiling
              float isSideWall = 1.0 - smoothstep(0.24, 0.30, wallDist);
              float isKerb = 1.0 - smoothstep(0.035, 0.06, wallDist);
              float tileS = smoothstep(0.0, 0.06, abs(fract(sM * 1.15) - 0.5));
              float tileH = smoothstep(0.0, 0.08, abs(fract(wallDist * 18.0) - 0.5));
              float tileMask = tileS * tileH;
              float ceilSlats = 0.5 + 0.5 * sin(sM * 3.14159 * 0.5);
              float bayJoint = 1.0 - smoothstep(0.02, 0.06, abs(fract(sM / 12.0) - 0.5));
              vec3 tileCol = mix(vec3(0.56, 0.58, 0.56), vec3(0.84, 0.85, 0.82), tileMask);
              vec3 ceilCol = mix(vec3(0.18, 0.21, 0.26), vec3(0.26, 0.29, 0.35), ceilSlats) * (0.86 + 0.22 * grain);
              vec3 col = mix(ceilCol, tileCol, isSideWall);
              col = mix(col, col * 0.72, bayJoint * 0.5);
              // Signature Tokyo Port Tunnel emerald-green & amber guide stripes along tiled wall
              float greenBand = 1.0 - smoothstep(0.0, 0.015, abs(wallDist - 0.16));
              float amberBand = 1.0 - smoothstep(0.0, 0.008, abs(wallDist - 0.095));
              col = mix(col, vec3(0.14, 0.56, 0.42), greenBand * 0.78);
              col = mix(col, vec3(0.92, 0.68, 0.22), amberBand * 0.65);
              col = mix(col, vec3(0.32, 0.35, 0.39), isKerb);
              diffuseColor.rgb = col;
              urrSurfH = mix(ceilSlats * 0.45 + bayJoint * 0.4, tileMask * 0.55, isSideWall);
              urrBumpStrength = ${opts.low ? '0.0' : '0.26'};
            } else if (TUNNEL_THEME == 2) {
              // 'masonry': historic Sakuragi red-brick barrel vault over dressed granite ashlar lower walls
              float isGranite = 1.0 - smoothstep(0.19, 0.23, wallDist);
              float isKerb = 1.0 - smoothstep(0.025, 0.045, wallDist);
              // Running-bond brick grid on upper barrel vault
              float bRow = floor(wallDist * 26.0);
              float bOff = mod(bRow, 2.0) * 0.5;
              float bX = smoothstep(0.0, 0.08, abs(fract(sM * 1.45 + bOff) - 0.5));
              float bY = smoothstep(0.0, 0.10, abs(fract(wallDist * 26.0) - 0.5));
              float brickMask = bX * bY;
              float brickVar = urrNoise3(vec3(floor(sM * 1.45 + bOff), bRow, 1.3));
              vec3 brickCol = mix(vec3(0.46, 0.22, 0.17), vec3(0.64, 0.31, 0.22), brickVar);
              vec3 mortarCol = vec3(0.56, 0.53, 0.48);
              vec3 vaultCol = mix(mortarCol, brickCol, brickMask) * mix(0.76, 1.02, smoothstep(0.48, 0.22, wallDist));
              // Dressed granite ashlar stone blocks on lower wall
              float gRow = floor(wallDist * 9.0);
              float gX = smoothstep(0.0, 0.06, abs(fract(sM * 0.65 + mod(gRow, 2.0) * 0.5) - 0.5));
              float gY = smoothstep(0.0, 0.08, abs(fract(wallDist * 9.0) - 0.5));
              float stoneMask = gX * gY;
              vec3 graniteCol = mix(vec3(0.44, 0.42, 0.39), vec3(0.68, 0.65, 0.60), stoneMask) * (0.88 + 0.22 * grain);
              // Moulded granite stringcourse separating stone pier from brick arch
              float cornice = 1.0 - smoothstep(0.0, 0.016, abs(wallDist - 0.21));
              vec3 col = mix(vaultCol, graniteCol, isGranite);
              col = mix(col, vec3(0.78, 0.74, 0.66), cornice * 0.85);
              col = mix(col, vec3(0.28, 0.27, 0.25), isKerb);
              diffuseColor.rgb = col;
              urrSurfH = mix(brickMask * 0.55 + grain * 0.25, stoneMask * 0.65, isGranite);
              urrBumpStrength = ${opts.low ? '0.0' : '0.32'};
            } else {
              // 'cyber': Neo-Tokyo architectural concrete vault + ceramic dado + precast ribs
              float isDado = 1.0 - smoothstep(0.18, 0.23, wallDist);
              float isKerb = 1.0 - smoothstep(0.03, 0.055, wallDist);
              float ribPhase = abs(fract(sM / 8.0) - 0.5);
              float rib = 1.0 - smoothstep(0.04, 0.10, ribPhase);
              float tileS = smoothstep(0.0, 0.06, abs(fract(sM * 0.9) - 0.5));
              float tileH = smoothstep(0.0, 0.08, abs(fract(wallDist * 14.0) - 0.5));
              float tileMask = tileS * tileH;
              vec3 dadoCol = mix(vec3(0.46, 0.50, 0.56), vec3(0.66, 0.70, 0.74), tileMask);
              vec3 vaultCol = mix(vec3(0.28, 0.32, 0.39), vec3(0.19, 0.22, 0.28), rib) * (0.86 + 0.24 * grain);
              vec3 col = mix(vaultCol, dadoCol, isDado);
              float stripe = (1.0 - smoothstep(0.0, 0.014, abs(wallDist - 0.19))) * (0.45 + 0.55 * step(0.35, fract(sM * 0.35)));
              col = mix(col, vec3(0.86, 0.74, 0.32), stripe * 0.72);
              col = mix(col, vec3(0.16, 0.18, 0.22), isKerb);
              diffuseColor.rgb = col;
              urrSurfH = mix(rib * 0.65 + grain * 0.35, tileMask * 0.45, isDado);
              urrBumpStrength = ${opts.low ? '0.0' : '0.24'};
            }
          }`,
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            const int TUNNEL_THEME = ${themeId};
            float sM = vTunnelUv.x;
            float archT = vTunnelUv.y;
            float wallDist = min(archT, 1.0 - archT);
            float spacing = ${spacing};
            float ringIdx = floor(sM / spacing + 0.5);
            float ds = sM - ringIdx * spacing;
            float altMix = mod(abs(ringIdx), 2.0);
            vec3 lampCol = mix(vec3(${acc[0].toFixed(3)}, ${acc[1].toFixed(3)}, ${acc[2].toFixed(3)}),
                               vec3(${alt[0].toFixed(3)}, ${alt[1].toFixed(3)}, ${alt[2].toFixed(3)}), altMix);

            if (TUNNEL_THEME == 1) {
              // Bright continuous linear fluorescent + warm sodium tunnel lighting along rectangular box corners
              float cornerStrip = exp(-0.14 * pow((wallDist - 0.32) * 10.0, 2.0));
              float bayPulse = 0.78 + 0.22 * cos(sM * 0.52);
              vec3 linearGlow = vec3(0.62, 0.64, 0.66) * cornerStrip * bayPulse + vec3(0.34, 0.32, 0.28);
              totalEmissiveRadiance += diffuseColor.rgb * linearGlow;
            } else if (TUNNEL_THEME == 2) {
              // Warm antique amber wall-sconce pools along the granite springline (no cold cyber glow)
              float sconce = exp(-0.08 * ds * ds) * exp(-0.18 * pow((wallDist - 0.20) * 10.0, 2.0));
              vec3 warmAmbient = vec3(0.30, 0.25, 0.20) + vec3(0.95, 0.68, 0.34) * sconce * 1.15;
              totalEmissiveRadiance += diffuseColor.rgb * warmAmbient;
            } else {
              // Warm sodium/LED interior tunnel base wash + glowing pools synchronized with overhead rings
              float ringPool = exp(-0.042 * ds * ds) * (0.45 + 0.55 * smoothstep(0.04, 0.45, wallDist));
              float continuousFixture = exp(-0.08 * pow((wallDist - 0.22) * 8.0, 2.0)) * 0.28;
              vec3 ambientWash = vec3(0.28, 0.33, 0.42) + vec3(0.42, 0.34, 0.24) * continuousFixture;
              vec3 coloredBounce = mix(vec3(0.88, 0.92, 0.98), lampCol, 0.52) * ringPool * 0.92;
              totalEmissiveRadiance += diffuseColor.rgb * (ambientWash + coloredBounce);
            }
          }`,
        );
  };
}
