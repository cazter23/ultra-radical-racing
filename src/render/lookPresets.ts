// Node-safe time-of-day look presets and swappable city biome themes.
// Aligned with docs/EXTENSIBILITY.md §2.1 so future TrackDef.look entries can reference these directly.
import type { CityDecorator } from '../track/route';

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

export interface TrackSkyAccent {
  readonly nightHorizonA: readonly [number, number, number];
  readonly nightHorizonB: readonly [number, number, number];
  readonly envNeonPalette: readonly (readonly [number, number, number])[];
}

const DEFAULT_SKY_ACCENT: TrackSkyAccent = {
  nightHorizonA: [0.04, 0.24, 0.30],
  nightHorizonB: [0.22, 0.06, 0.18],
  envNeonPalette: [
    [0, 225, 255],
    [255, 36, 136],
    [255, 165, 64],
    [48, 124, 255],
  ],
};

const TRACK_SKY_ACCENTS: Partial<Readonly<Record<CityDecorator, TrackSkyAccent>>> = {
  'sakuragi-canal': {
    nightHorizonA: [0.16, 0.14, 0.10],
    nightHorizonB: [0.08, 0.16, 0.16],
    envNeonPalette: [
      [255, 186, 98],
      [238, 108, 86],
      [64, 198, 184],
      [255, 214, 152],
    ],
  },
  'kazan-steelworks': {
    nightHorizonA: [0.36, 0.10, 0.04],
    nightHorizonB: [0.20, 0.07, 0.05],
    envNeonPalette: [
      [255, 112, 34],
      [255, 168, 64],
      [212, 68, 28],
      [160, 118, 84],
    ],
  },
  'kurogane-ridge': {
    nightHorizonA: [0.14, 0.28, 0.42],
    nightHorizonB: [0.20, 0.34, 0.46],
    envNeonPalette: [
      [130, 184, 220],
      [255, 174, 82],
      [96, 154, 196],
      [182, 210, 232],
    ],
  },
  'arashi-dam': {
    nightHorizonA: [0.22, 0.18, 0.12],
    nightHorizonB: [0.10, 0.20, 0.28],
    envNeonPalette: [
      [255, 184, 96],
      [136, 194, 228],
      [216, 174, 118],
      [92, 168, 176],
    ],
  },
  'yotsuba-metro': {
    nightHorizonA: [0.26, 0.18, 0.08],
    nightHorizonB: [0.10, 0.20, 0.24],
    envNeonPalette: [
      [255, 184, 78],
      [232, 128, 76],
      [48, 206, 196],
      [255, 214, 138],
    ],
  },
  'minato-interchange': {
    nightHorizonA: [0.10, 0.22, 0.34],
    nightHorizonB: [0.24, 0.14, 0.08],
    envNeonPalette: [
      [48, 166, 224],
      [255, 178, 66],
      [224, 78, 52],
      [62, 204, 216],
    ],
  },
  'tatsumi-wangan': {
    nightHorizonA: [0.26, 0.16, 0.22],
    nightHorizonB: [0.10, 0.22, 0.36],
    envNeonPalette: [
      [255, 186, 118],
      [156, 142, 232],
      [50, 224, 240],
      [255, 206, 108],
    ],
  },
  'shinkai-bay': {
    nightHorizonA: [0.05, 0.24, 0.36],
    nightHorizonB: [0.26, 0.06, 0.22],
    envNeonPalette: [
      [0, 232, 255],
      [255, 42, 146],
      [255, 188, 76],
      [64, 138, 255],
    ],
  },
};

/** Returns track-local skyglow & reflection-band tints without mutating shared defaults. */
export function resolveTrackSkyAccent(decorator?: CityDecorator): TrackSkyAccent {
  return (decorator && TRACK_SKY_ACCENTS[decorator]) || DEFAULT_SKY_ACCENT;
}

const TRACK_LOOK_ADJUSTMENTS: Partial<
  Readonly<Record<CityDecorator, Partial<Readonly<Record<LookPresetId, Partial<LookPreset>>>>>>
> = {
  // C7 Sakuragi Old Town & Canal: warm spring morning daylight, soft blossom air & clear jade canal.
  'sakuragi-canal': {
    daylight: {
      skyTop: '#2b73a6',
      skyMid: '#7ab8cf',
      skyHorizon: '#f0e4d1',
      cloudAmount: 0.38,
      fogColor: '#d0dce0',
      fogDensity: 0.00036,
      sunAzimuth: 52,
      sunElevation: 26,
      sunColor: '#ffe7be',
      sunIntensity: 3.35,
      sunGlow: 0.68,
      hemiSkyColor: '#dcecf5',
      hemiGroundColor: '#6c6256',
      hemiIntensity: 0.56,
      highlightWarm: 0.2,
      shadowTint: '#254252',
      saturation: 1.05,
    },
    goldenHour: {
      skyHorizon: '#f4bc88',
      fogColor: '#dbb89e',
      fogDensity: 0.00072,
    },
    dusk: {
      skyHorizon: '#b66e64',
      fogColor: '#2d2c3e',
      fogDensity: 0.00088,
    },
    night: {
      skyTop: '#06121e',
      skyMid: '#0e2434',
      skyHorizon: '#203c4a',
      fogColor: '#10212c',
      fogDensity: 0.00082,
      wetNeonReflection: 0.48,
      roadWetness: 0.55,
    },
  },

  // C8 Kazan Steelworks & Quarry: smoke-darkened red twilight on dusk; crisp daylight stays daylight.
  'kazan-steelworks': {
    daylight: {
      skyTop: '#336285',
      skyMid: '#6f8ea4',
      skyHorizon: '#dbd2c4',
      cloudAmount: 0.52,
      fogColor: '#bdbbb6',
      fogDensity: 0.00048,
      sunColor: '#ffdcb0',
      sunIntensity: 3.15,
      hemiGroundColor: '#56504b',
      saturation: 1.0,
    },
    goldenHour: {
      skyTop: '#1d3654',
      skyMid: '#596378',
      skyHorizon: '#e59460',
      fogColor: '#bf8b6d',
      fogDensity: 0.00092,
      cloudAmount: 0.62,
      saturation: 1.12,
    },
    dusk: {
      skyTop: '#0e0c13',
      skyMid: '#2b1d22',
      skyHorizon: '#8c3620',
      cloudAmount: 0.58,
      fogColor: '#271a18',
      fogDensity: 0.00112,
      sunAzimuth: 256,
      sunElevation: 7,
      sunColor: '#ff6e36',
      sunIntensity: 1.12,
      sunGlow: 0.62,
      hemiSkyColor: '#5a3b34',
      hemiGroundColor: '#1c1514',
      hemiIntensity: 0.52,
      shadowTint: '#1f161a',
      highlightWarm: 0.16,
      saturation: 1.14,
      contrast: 1.18,
      roadWetness: 0.42,
      wetNeonReflection: 0.45,
      bloomStrength: 0.32,
      bloomThreshold: 1.24,
    },
    night: {
      skyTop: '#08070d',
      skyMid: '#18141c',
      skyHorizon: '#3c1e1a',
      fogColor: '#181214',
      fogDensity: 0.00102,
      sunColor: '#d49a80',
      hemiSkyColor: '#3a2b2c',
      shadowTint: '#1a1216',
      wetNeonReflection: 0.48,
      roadWetness: 0.58,
    },
  },

  // C2 Kurogane Ridge: coastal mountain before dawn on night — pale blue horizon under dark upper sky,
  // silver sea mist, restrained saturation so racing cues & cars pop.
  'kurogane-ridge': {
    daylight: {
      skyTop: '#246394',
      skyMid: '#649fbe',
      skyHorizon: '#dde5ea',
      fogColor: '#c2d3de',
      fogDensity: 0.00044,
      saturation: 1.02,
    },
    goldenHour: {
      skyHorizon: '#ebba94',
      fogColor: '#c9b2a4',
      fogDensity: 0.00078,
      saturation: 1.1,
    },
    dusk: {
      skyTop: '#09162a',
      skyMid: '#1b3556',
      skyHorizon: '#647996',
      fogColor: '#1f2e44',
      fogDensity: 0.00095,
      saturation: 1.1,
      wetNeonReflection: 0.36,
    },
    night: {
      skyTop: '#060d1b',
      skyMid: '#132642',
      skyHorizon: '#4c7596',
      cloudAmount: 0.36,
      fogColor: '#1c2f44',
      fogDensity: 0.00084,
      sunAzimuth: 118,
      sunElevation: 11,
      sunColor: '#a6d2ff',
      sunIntensity: 0.68,
      sunGlow: 0.18,
      hemiSkyColor: '#3a5d7e',
      hemiGroundColor: '#0e1620',
      hemiIntensity: 0.5,
      envIntensity: 0.74,
      shadowTint: '#102840',
      highlightWarm: 0.1,
      saturation: 1.08,
      contrast: 1.15,
      roadRoughness: 0.38,
      roadWetness: 0.52,
      wetNeonReflection: 0.24,
      bloomStrength: 0.3,
      bloomThreshold: 1.24,
      wallNeonGlow: 1.05,
    },
  },

  // C4 Arashi Dam & Canyon: clearing alpine storm on dusk — cool slate cloud lid breaking into
  // pale gold, crisp granite, emerald water and white spray; daylight remains bright alpine sun.
  'arashi-dam': {
    daylight: {
      skyTop: '#235f92',
      skyMid: '#68a2c4',
      skyHorizon: '#dfe6ea',
      cloudAmount: 0.48,
      fogColor: '#c0d2dc',
      fogDensity: 0.00040,
      sunColor: '#ffe4bc',
      sunIntensity: 3.35,
      hemiSkyColor: '#d0e6f4',
      hemiGroundColor: '#565c62',
      saturation: 1.03,
    },
    goldenHour: {
      skyTop: '#1a3c64',
      skyMid: '#517392',
      skyHorizon: '#ecc18a',
      cloudAmount: 0.56,
      fogColor: '#c7b5a6',
      fogDensity: 0.00072,
      saturation: 1.12,
    },
    dusk: {
      skyTop: '#0f1c2e',
      skyMid: '#28415a',
      skyHorizon: '#d4a26e',
      cloudAmount: 0.54,
      fogColor: '#253548',
      fogDensity: 0.00084,
      sunAzimuth: 252,
      sunElevation: 9,
      sunColor: '#ffbe78',
      sunIntensity: 1.35,
      sunGlow: 0.72,
      hemiSkyColor: '#527396',
      hemiGroundColor: '#202630',
      hemiIntensity: 0.58,
      envIntensity: 0.78,
      shadowTint: '#142d44',
      highlightWarm: 0.16,
      saturation: 1.12,
      contrast: 1.16,
      roadRoughness: 0.36,
      roadWetness: 0.46,
      wetNeonReflection: 0.38,
      bloomStrength: 0.31,
      bloomThreshold: 1.24,
    },
    night: {
      skyTop: '#07111e',
      skyMid: '#12263c',
      skyHorizon: '#2a4a62',
      fogColor: '#122232',
      fogDensity: 0.00086,
      wetNeonReflection: 0.42,
      roadWetness: 0.62,
    },
  },

  // C5 Yotsuba Metro: warm autumn late-afternoon light striped by steelwork, cream tile, aged brass
  // and terracotta on goldenHour; crisp urban daylight & warm amber evening on alternate looks.
  'yotsuba-metro': {
    daylight: {
      skyTop: '#26689a',
      skyMid: '#6ba4c6',
      skyHorizon: '#ebe0cc',
      cloudAmount: 0.40,
      fogColor: '#cdd8dc',
      fogDensity: 0.00038,
      sunColor: '#ffe5bd',
      sunIntensity: 3.35,
      hemiGroundColor: '#665d52',
      saturation: 1.05,
    },
    goldenHour: {
      skyTop: '#1c426e',
      skyMid: '#5a7ea0',
      skyHorizon: '#f5b878',
      cloudAmount: 0.48,
      fogColor: '#d9b28e',
      fogDensity: 0.00072,
      sunAzimuth: 244,
      sunElevation: 15,
      sunColor: '#ffba68',
      sunIntensity: 2.65,
      sunGlow: 0.86,
      hemiSkyColor: '#8aa4c8',
      hemiGroundColor: '#483c34',
      hemiIntensity: 0.78,
      envIntensity: 0.84,
      highlightWarm: 0.22,
      shadowTint: '#1b3550',
      saturation: 1.15,
      roadWetness: 0.14,
      wetNeonReflection: 0.22,
      bloomStrength: 0.29,
      bloomThreshold: 1.24,
    },
    dusk: {
      skyHorizon: '#b8725a',
      fogColor: '#2c2c40',
      fogDensity: 0.00090,
    },
    night: {
      skyTop: '#061120',
      skyMid: '#10243a',
      skyHorizon: '#223e4e',
      fogColor: '#10202e',
      fogDensity: 0.00086,
      wetNeonReflection: 0.52,
    },
  },

  // C3 Minato Freight & Interchange: hard summer coastal sun, crisp chalky concrete, vivid cobalt,
  // safety yellow, red cranes & turquoise harbour water; clean visibility to the ocean horizon.
  'minato-interchange': {
    daylight: {
      skyTop: '#1c639c',
      skyMid: '#58a2cc',
      skyHorizon: '#e2e9ee',
      cloudAmount: 0.32,
      fogColor: '#c2d8e4',
      fogDensity: 0.00032,
      sunAzimuth: 42,
      sunElevation: 30,
      sunColor: '#fff0d4',
      sunIntensity: 3.55,
      sunGlow: 0.58,
      hemiSkyColor: '#d4eaf8',
      hemiGroundColor: '#666c72',
      hemiIntensity: 0.56,
      saturation: 1.09,
      contrast: 1.12,
      highlightWarm: 0.14,
      shadowTint: '#1a3f5a',
    },
    goldenHour: {
      skyHorizon: '#f2b886',
      fogColor: '#d4b8a2',
      fogDensity: 0.00068,
    },
    dusk: {
      skyHorizon: '#9c5a74',
      fogColor: '#243248',
      fogDensity: 0.00088,
    },
    night: {
      skyTop: '#04121e',
      skyMid: '#0a2638',
      skyHorizon: '#184458',
      fogColor: '#0c2230',
      fogDensity: 0.00084,
      wetNeonReflection: 0.56,
    },
  },

  // C6 Tatsumi Wangan Loop: peach, lavender, silver & ocean blue on goldenHour with the longest
  // uninterrupted bay sightlines; sun low behind the Rainbow Viaduct pylons without blinding braking cues.
  'tatsumi-wangan': {
    daylight: {
      skyTop: '#1b629c',
      skyMid: '#64a8d4',
      skyHorizon: '#e4ecee',
      cloudAmount: 0.42,
      fogColor: '#c6dce6',
      fogDensity: 0.00028,
      sunAzimuth: 54,
      sunElevation: 28,
      sunColor: '#ffeed0',
      sunIntensity: 3.45,
      hemiSkyColor: '#d8eefc',
      hemiGroundColor: '#60666c',
      saturation: 1.06,
    },
    goldenHour: {
      skyTop: '#1e3e74',
      skyMid: '#6b7eb2',
      skyHorizon: '#f8ba8e',
      cloudAmount: 0.60,
      fogColor: '#d4b4a8',
      fogDensity: 0.00050,
      sunAzimuth: 148,
      sunElevation: 11,
      sunColor: '#ffbe82',
      sunIntensity: 2.55,
      sunGlow: 0.78,
      hemiSkyColor: '#98a6d0',
      hemiGroundColor: '#403c4e',
      hemiIntensity: 0.78,
      envIntensity: 0.86,
      shadowTint: '#263a64',
      highlightWarm: 0.20,
      saturation: 1.14,
      contrast: 1.11,
      roadWetness: 0.12,
      wetNeonReflection: 0.24,
      bloomStrength: 0.27,
      bloomThreshold: 1.25,
    },
    dusk: {
      skyTop: '#0d1a38',
      skyMid: '#2a3d6c',
      skyHorizon: '#c27488',
      cloudAmount: 0.52,
      fogColor: '#2a3250',
      fogDensity: 0.00072,
    },
    night: {
      skyTop: '#041020',
      skyMid: '#0b223c',
      skyHorizon: '#1c4462',
      fogColor: '#0e2236',
      fogDensity: 0.00072,
      wetNeonReflection: 0.54,
    },
  },

  // C1 Shinkai Bay: wet midnight entertainment district — deep sapphire-blue night sky, vivid
  // cyan/magenta/warm reflections without washing materials in bloom; crisp metropolitan daylight.
  'shinkai-bay': {
    daylight: {
      skyTop: '#226498',
      skyMid: '#5ea2c6',
      skyHorizon: '#dfe5e8',
      cloudAmount: 0.40,
      fogColor: '#bccfd8',
      fogDensity: 0.00038,
      saturation: 1.07,
    },
    goldenHour: {
      skyHorizon: '#f2b082',
      fogColor: '#cfa898',
      fogDensity: 0.00076,
    },
    dusk: {
      skyTop: '#091630',
      skyMid: '#1a345c',
      skyHorizon: '#ad4880',
      fogColor: '#1f2b48',
      fogDensity: 0.00094,
    },
    night: {
      skyTop: '#03101e',
      skyMid: '#07243c',
      skyHorizon: '#154464',
      cloudAmount: 0.34,
      fogColor: '#082034',
      fogDensity: 0.00086,
      bloomStrength: 0.34,
      bloomThreshold: 1.22,
      roadWetness: 0.96,
      wetNeonReflection: 0.90,
      neonBrightness: 1.48,
      signBrightness: 1.38,
    },
  },
};

/**
 * Resolves a fresh `LookPreset` combining the selected base time-of-day preset with any
 * track-local atmosphere adjustments for `decorator`. Never mutates `LOOK_PRESETS`.
 */
export function resolveTrackLookPreset(presetId: LookPresetId, decorator?: CityDecorator): LookPreset {
  const base = LOOK_PRESETS[presetId];
  const adj = decorator ? TRACK_LOOK_ADJUSTMENTS[decorator]?.[presetId] : undefined;
  return adj ? { ...base, ...adj } : { ...base };
}
