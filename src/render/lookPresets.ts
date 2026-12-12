// Node-safe time-of-day look presets and swappable city biome themes.
// Aligned with docs/EXTENSIBILITY.md §2.1 so future TrackDef.look entries can reference these directly.

export type LookPresetId = 'daylight' | 'goldenHour' | 'dusk' | 'night';
export type BiomeThemeId = 'neoTokyo' | 'coastal' | 'harbour';

export const LOOK_PRESET_IDS: readonly LookPresetId[] = ['daylight', 'goldenHour', 'dusk', 'night'] as const;
export const BIOME_THEME_IDS: readonly BiomeThemeId[] = ['neoTokyo', 'coastal', 'harbour'] as const;

export interface LookPreset {
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  exposure: number;
  saturation: number;
  contrast: number;
  shadowCool: number;
  highlightWarm: number;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  cloudAmount: number;
  fogColor: string;
  fogDensity: number;
  sunAzimuth: number;
  sunElevation: number;
  sunColor: string;
  sunIntensity: number;
  sunGlow: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  envIntensity: number;
  windowBrightness: number;
  facadeBrightness: number;
  facadeShade: number;
  nightGlow: number;
  neonBrightness: number;
  signBrightness: number;
  gantrySignBrightness: number;
  lampBrightness: number;
  lampPoolStrength: number;
  streetEnvIntensity: number;
  roadBrightness: number;
  roadRoughness: number;
  markingBrightness: number;
  barrierBrightness: number;
  wallNeonGlow: number;
  reflectorBrightness: number;
  carUnderglowOpacity: number;
}

export const LOOK_PRESETS: Readonly<Record<LookPresetId, LookPreset>> = {
  // Shinkai Summer: low coastal sunlight, cool shade and painted signage.
  daylight: {
    bloomStrength: 0.34,
    bloomRadius: 0.32,
    bloomThreshold: 1.3,
    exposure: 0.98,
    saturation: 1.13,
    contrast: 1.06,
    shadowCool: 0.08,
    highlightWarm: 0.14,
    skyTop: '#0648bd',
    skyMid: '#198df9',
    skyHorizon: '#afe3ff',
    cloudAmount: 0.52,
    fogColor: '#abd9fa',
    fogDensity: 0.00028,
    sunAzimuth: 24,
    sunElevation: 30,
    sunColor: '#ffebc8',
    sunIntensity: 4,
    sunGlow: 0.46,
    hemiSkyColor: '#fff4e6',
    hemiGroundColor: '#847768',
    hemiIntensity: 0.48,
    envIntensity: 0.62,
    windowBrightness: 1.14,
    facadeBrightness: 1.12,
    facadeShade: 0.55,
    nightGlow: 0.0,
    neonBrightness: 0.85,
    signBrightness: 0.94,
    gantrySignBrightness: 0.96,
    lampBrightness: 0.68,
    lampPoolStrength: 0.0,
    streetEnvIntensity: 0.68,
    roadBrightness: 1.2,
    roadRoughness: 0.82,
    markingBrightness: 1,
    barrierBrightness: 1.3,
    wallNeonGlow: 0,
    reflectorBrightness: 1.05,
    carUnderglowOpacity: 0.035,
  },

  // Warm late-afternoon sun, golden clouds, cobalt-violet shadows, neon accents starting to pop.
  goldenHour: {
    bloomStrength: 0.42,
    bloomRadius: 0.36,
    bloomThreshold: 1.06,
    exposure: 1.0,
    saturation: 1.22,
    contrast: 1.12,
    shadowCool: 0.16,
    highlightWarm: 0.18,
    skyTop: '#1b4fa8',
    skyMid: '#5a8ad4',
    skyHorizon: '#ffbe8a',
    cloudAmount: 0.62,
    fogColor: '#e4b7a2',
    fogDensity: 0.00105,
    sunAzimuth: 248,
    sunElevation: 15,
    sunColor: '#ffb870',
    sunIntensity: 2.35,
    sunGlow: 0.88,
    hemiSkyColor: '#88a4e0',
    hemiGroundColor: '#484058',
    hemiIntensity: 0.85,
    envIntensity: 0.78,
    windowBrightness: 0.88,
    facadeBrightness: 0.84,
    facadeShade: 0.36,
    nightGlow: 0.32,
    neonBrightness: 1.68,
    signBrightness: 1.92,
    gantrySignBrightness: 0.92,
    lampBrightness: 1.25,
    lampPoolStrength: 0.05,
    streetEnvIntensity: 0.78,
    roadBrightness: 0.88,
    roadRoughness: 0.4,
    markingBrightness: 0.9,
    barrierBrightness: 0.88,
    wallNeonGlow: 1.4,
    reflectorBrightness: 1.22,
    carUnderglowOpacity: 0.16,
  },

  // Twilight magenta-cobalt horizon with warm/cyan 3D office interiors glowing across the skyline.
  dusk: {
    bloomStrength: 0.52,
    bloomRadius: 0.42,
    bloomThreshold: 0.96,
    exposure: 0.96,
    saturation: 1.24,
    contrast: 1.14,
    shadowCool: 0.18,
    highlightWarm: 0.1,
    skyTop: '#121d4f',
    skyMid: '#37357a',
    skyHorizon: '#c45e8e',
    cloudAmount: 0.44,
    fogColor: '#463768',
    fogDensity: 0.00115,
    sunAzimuth: 262,
    sunElevation: 5,
    sunColor: '#ff8a68',
    sunIntensity: 1.15,
    sunGlow: 0.75,
    hemiSkyColor: '#5862a8',
    hemiGroundColor: '#2a2640',
    hemiIntensity: 0.62,
    envIntensity: 0.55,
    windowBrightness: 0.75,
    facadeBrightness: 0.68,
    facadeShade: 0.28,
    nightGlow: 0.78,
    neonBrightness: 1.95,
    signBrightness: 2.05,
    gantrySignBrightness: 0.84,
    lampBrightness: 1.75,
    lampPoolStrength: 0.18,
    streetEnvIntensity: 0.55,
    roadBrightness: 0.72,
    roadRoughness: 0.34,
    markingBrightness: 0.82,
    barrierBrightness: 0.72,
    wallNeonGlow: 1.65,
    reflectorBrightness: 1.45,
    carUnderglowOpacity: 0.16,
  },

  // Deep Neo-Tokyo midnight: illuminated 3D interior rooms, vivid HDR neon, active street-lamp pools.
  night: {
    bloomStrength: 0.62,
    bloomRadius: 0.46,
    bloomThreshold: 0.88,
    exposure: 0.94,
    saturation: 1.22,
    contrast: 1.16,
    shadowCool: 0.14,
    highlightWarm: 0.04,
    skyTop: '#06091a',
    skyMid: '#0e1738',
    skyHorizon: '#232856',
    cloudAmount: 0.28,
    fogColor: '#131733',
    fogDensity: 0.00125,
    sunAzimuth: 210,
    sunElevation: 24,
    sunColor: '#7ea8ff',
    sunIntensity: 0.45,
    sunGlow: 0.12,
    hemiSkyColor: '#364886',
    hemiGroundColor: '#161a2c',
    hemiIntensity: 0.42,
    envIntensity: 0.35,
    windowBrightness: 0.62,
    facadeBrightness: 0.5,
    facadeShade: 0.22,
    nightGlow: 1.0,
    neonBrightness: 2.2,
    signBrightness: 2.15,
    gantrySignBrightness: 0.76,
    lampBrightness: 2.1,
    lampPoolStrength: 0.3,
    streetEnvIntensity: 0.35,
    roadBrightness: 0.56,
    roadRoughness: 0.3,
    markingBrightness: 0.74,
    barrierBrightness: 0.58,
    wallNeonGlow: 1.85,
    reflectorBrightness: 1.6,
    carUnderglowOpacity: 0.16,
  },
};

export interface BiomePalette {
  /** Tint multiplier applied across facade cladding tones. */
  claddingShift: string;
  /** Tint multiplier applied across reflective glass tones. */
  glassShift: string;
  /** Structural titanium / dark steel tint. */
  metalColor: number;
  /** Sidewalk / pavement base colour. */
  pavementBase: string;
  /** Foliage canopy primary / highlight hues. */
  foliageBase: number;
  foliageHi: number;
  /** Preferred default district mix when cityDistricts is enabled. */
  palmShare: number;
}

export const BIOME_PALETTES: Readonly<Record<BiomeThemeId, BiomePalette>> = {
  neoTokyo: {
    claddingShift: '#ffffff',
    glassShift: '#ffffff',
    metalColor: 0xb6c4d8,
    pavementBase: '#a4adb9',
    foliageBase: 0x3b8e5a,
    foliageHi: 0x5ab874,
    palmShare: 0.45,
  },
  coastal: {
    claddingShift: '#fff8ef',
    glassShift: '#9ef0ff',
    metalColor: 0xc8d8e6,
    pavementBase: '#c6c2b8',
    foliageBase: 0x429e58,
    foliageHi: 0x6ecc78,
    palmShare: 0.85,
  },
  harbour: {
    claddingShift: '#d4dce4',
    glassShift: '#9cc2d8',
    metalColor: 0x9aa6b6,
    pavementBase: '#8f96a2',
    foliageBase: 0x387856,
    foliageHi: 0x4f986e,
    palmShare: 0.15,
  },
};
