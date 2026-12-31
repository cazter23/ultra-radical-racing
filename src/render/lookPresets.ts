// Node-safe time-of-day look presets and swappable city biome themes.
// Aligned with docs/EXTENSIBILITY.md §2.1 so future TrackDef.look entries can reference these directly.
import type { CityDecorator } from '../track/route';
import { getTrackLookOverride } from './trackLookOverrides';

export { resolveTrackSkyAccent } from './trackLookOverrides';
export type { TrackSkyAccent } from './trackLookOverrides';

export type LookPresetId = 'daylight' | 'goldenHour' | 'dusk' | 'night';
export type BiomeThemeId = 'neoTokyo' | 'coastal' | 'harbour';
export type HorizonProfile = 'harbour' | 'oldTown' | 'mountainCanyon' | 'coastalRidge' | 'industrialBasin' | 'metro';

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
  shadowTint: string;
  vignetteStrength: number;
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
  roadWetness: number;
  wetNeonReflection: number;
  markingBrightness: number;
  barrierBrightness: number;
  wallNeonGlow: number;
  reflectorBrightness: number;
  carUnderglowOpacity: number;
}

export const LOOK_PRESETS: Readonly<Record<LookPresetId, LookPreset>> = {
  // Palm City Day: grounded coastal late-afternoon sun, hazy horizon, crisp shadows, dry asphalt.
  daylight: {
    bloomStrength: 0.26,
    bloomRadius: 0.26,
    bloomThreshold: 1.3,
    exposure: 0.96,
    saturation: 1.06,
    contrast: 1.1,
    shadowCool: 0.1,
    highlightWarm: 0.16,
    shadowTint: '#1c3c52',
    vignetteStrength: 0.12,
    skyTop: '#246696',
    skyMid: '#5ea0be',
    skyHorizon: '#dfd9c8',
    cloudAmount: 0.44,
    fogColor: '#bccfd8',
    fogDensity: 0.00042,
    sunAzimuth: 38,
    sunElevation: 24,
    sunColor: '#ffe0b2',
    sunIntensity: 3.4,
    sunGlow: 0.62,
    hemiSkyColor: '#cde4f2',
    hemiGroundColor: '#5c5852',
    hemiIntensity: 0.52,
    envIntensity: 0.72,
    windowBrightness: 1.06,
    facadeBrightness: 1.04,
    facadeShade: 0.48,
    nightGlow: 0.0,
    neonBrightness: 0.92,
    signBrightness: 0.96,
    gantrySignBrightness: 0.94,
    lampBrightness: 0.68,
    lampPoolStrength: 0.0,
    streetEnvIntensity: 0.74,
    roadBrightness: 0.98,
    roadRoughness: 0.78,
    roadWetness: 0.0,
    wetNeonReflection: 0.0,
    markingBrightness: 0.96,
    barrierBrightness: 1.08,
    wallNeonGlow: 0,
    reflectorBrightness: 1.0,
    carUnderglowOpacity: 0.05,
  },

  // Warm late-afternoon sun, amber haze, teal-slate shadows, damp sheen & early neon.
  goldenHour: {
    bloomStrength: 0.3,
    bloomRadius: 0.28,
    bloomThreshold: 1.22,
    exposure: 0.99,
    saturation: 1.18,
    contrast: 1.12,
    shadowCool: 0.16,
    highlightWarm: 0.18,
    shadowTint: '#163452',
    vignetteStrength: 0.16,
    skyTop: '#1c4678',
    skyMid: '#587ea6',
    skyHorizon: '#f4b17c',
    cloudAmount: 0.56,
    fogColor: '#d8aa8e',
    fogDensity: 0.00085,
    sunAzimuth: 248,
    sunElevation: 14,
    sunColor: '#ffb66b',
    sunIntensity: 2.45,
    sunGlow: 0.85,
    hemiSkyColor: '#7e9cc8',
    hemiGroundColor: '#3e3848',
    hemiIntensity: 0.75,
    envIntensity: 0.82,
    windowBrightness: 0.88,
    facadeBrightness: 0.84,
    facadeShade: 0.36,
    nightGlow: 0.32,
    neonBrightness: 1.32,
    signBrightness: 1.25,
    gantrySignBrightness: 0.9,
    lampBrightness: 1.25,
    lampPoolStrength: 0.1,
    streetEnvIntensity: 0.86,
    roadBrightness: 0.84,
    roadRoughness: 0.44,
    roadWetness: 0.15,
    wetNeonReflection: 0.25,
    markingBrightness: 0.88,
    barrierBrightness: 0.82,
    wallNeonGlow: 1.15,
    reflectorBrightness: 1.1,
    carUnderglowOpacity: 0.16,
  },

  // Twilight magenta-teal horizon with glowing interiors and damp reflective streets.
  dusk: {
    bloomStrength: 0.34,
    bloomRadius: 0.28,
    bloomThreshold: 1.2,
    exposure: 0.98,
    saturation: 1.24,
    contrast: 1.16,
    shadowCool: 0.2,
    highlightWarm: 0.1,
    shadowTint: '#0d3850',
    vignetteStrength: 0.24,
    skyTop: '#0a1a32',
    skyMid: '#1c395c',
    skyHorizon: '#a84a7c',
    cloudAmount: 0.42,
    fogColor: '#232d48',
    fogDensity: 0.00105,
    sunAzimuth: 260,
    sunElevation: 6,
    sunColor: '#ff7a70',
    sunIntensity: 1.05,
    sunGlow: 0.68,
    hemiSkyColor: '#3d5c84',
    hemiGroundColor: '#1d1e30',
    hemiIntensity: 0.55,
    envIntensity: 0.75,
    windowBrightness: 0.74,
    facadeBrightness: 0.66,
    facadeShade: 0.26,
    nightGlow: 0.8,
    neonBrightness: 1.42,
    signBrightness: 1.32,
    gantrySignBrightness: 0.88,
    lampBrightness: 1.45,
    lampPoolStrength: 0.26,
    streetEnvIntensity: 0.92,
    roadBrightness: 0.6,
    roadRoughness: 0.34,
    roadWetness: 0.55,
    wetNeonReflection: 0.75,
    markingBrightness: 0.82,
    barrierBrightness: 0.62,
    wallNeonGlow: 1.3,
    reflectorBrightness: 1.15,
    carUnderglowOpacity: 0.34,
  },

  // Flagship NFS Heat x 2F2F x 2045: deep teal coastal midnight, rain-slicked wet asphalt & vivid neon.
  night: {
    bloomStrength: 0.36,
    bloomRadius: 0.28,
    bloomThreshold: 1.2,
    exposure: 1.0,
    saturation: 1.24,
    contrast: 1.18,
    shadowCool: 0.22,
    highlightWarm: 0.08,
    shadowTint: '#064454',
    vignetteStrength: 0.32,
    skyTop: '#03121a',
    skyMid: '#072a36',
    skyHorizon: '#144c5c',
    cloudAmount: 0.32,
    fogColor: '#092430',
    fogDensity: 0.00095,
    sunAzimuth: 215,
    sunElevation: 26,
    sunColor: '#6ad8ff',
    sunIntensity: 0.55,
    sunGlow: 0.08,
    hemiSkyColor: '#1f5a6e',
    hemiGroundColor: '#0e1620',
    hemiIntensity: 0.44,
    envIntensity: 0.72,
    windowBrightness: 0.68,
    facadeBrightness: 0.52,
    facadeShade: 0.22,
    nightGlow: 1.0,
    neonBrightness: 1.48,
    signBrightness: 1.35,
    gantrySignBrightness: 0.88,
    lampBrightness: 1.55,
    lampPoolStrength: 0.36,
    streetEnvIntensity: 0.95,
    roadBrightness: 0.56,
    roadRoughness: 0.32,
    roadWetness: 0.95,
    wetNeonReflection: 0.85,
    markingBrightness: 0.86,
    barrierBrightness: 0.48,
    wallNeonGlow: 1.4,
    reflectorBrightness: 1.18,
    carUnderglowOpacity: 0.48,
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
    pavementBase: '#7d8694',
    foliageBase: 0x2f7d4c,
    foliageHi: 0x4ca868,
    palmShare: 0.65,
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
/**
 * Resolves a fresh `LookPreset` combining the selected base time-of-day preset with any
 * track-local atmosphere adjustments for `decorator`. Never mutates `LOOK_PRESETS`.
 */
export function resolveTrackLookPreset(presetId: LookPresetId, decorator?: CityDecorator): LookPreset {
  const base = LOOK_PRESETS[presetId];
  const adj = getTrackLookOverride(presetId, decorator);
  return adj ? { ...base, ...adj } : { ...base };
}
