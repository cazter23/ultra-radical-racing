import type { CityDecorator } from '../track/route';

export type GroundContinuityDecorator = CityDecorator;
export type GroundBiomeTheme =
  | 'sakuragi'
  | 'kurogane'
  | 'kazan'
  | 'arashi'
  | 'yotsuba'
  | 'minato'
  | 'tatsumi'
  | 'shinkai';

/** Flagstone pavement pattern: staggered rows of tinted stone blocks and optional horizontal joints. */
export interface GroundFlagstonePattern {
  readonly kind: 'flagstone';
  readonly rows: number;
  readonly colsEven: number;
  readonly colsOdd: number;
  readonly stagger: number;
  readonly tintRange: number;
  readonly accentChance: number;
  readonly rgbScale?: readonly [number, number, number];
  readonly jointAlpha?: number;
  readonly jointWidth?: number;
}

/** Concrete/slab pavement pattern: weathered patches plus a cross-grid of expansion joints. */
export interface GroundSlabPattern {
  readonly kind: 'slab';
  readonly patches: number;
  readonly darkPatch: string;
  readonly accentAlpha: number;
  readonly jointLines: readonly number[];
  readonly jointAlpha: number;
  readonly jointWidth: number;
  /** Patch rect size ranges `[widthBase, widthSpan, heightBase, heightSpan]` in canvas pixels. */
  readonly patchSize?: readonly [number, number, number, number];
}

export type GroundPavementPattern = GroundFlagstonePattern | GroundSlabPattern;

export function isGroundContinuityCircuit(
  decorator?: CityDecorator,
): decorator is GroundContinuityDecorator {
  return decorator !== undefined && Object.hasOwn(GROUND_BIOME_SPECS, decorator);
}

export interface GroundBiomeSpec {
  readonly theme: GroundBiomeTheme;
  readonly tileMeters: number;
  readonly baseHex: number;
  readonly patchAHex: number;
  readonly patchBHex: number;
  readonly accentHex: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly pavementBaseHex: number;
  readonly pavementAccentHex: number;
  readonly pavementJointHex: number;
  readonly pavementRoughness: number;
  readonly groundSeed: number;
  readonly grainCount: number;
  readonly grainColors: readonly [string, string, string];
  readonly grainCutoffs?: readonly [number, number];
  /** Grain rect size ranges `[widthBase, widthSpan, heightBase, heightSpan]` in canvas pixels. */
  readonly grainSize?: readonly [number, number, number, number];
  readonly groundStreak?: 'kazan' | 'sakuragi';
  readonly pavementSeed: number;
  readonly pavementPattern: GroundPavementPattern;
  readonly pavementGrainDark?: boolean;
  readonly pavementMetalness?: number;
  readonly bumpStrength?: number;
  readonly nightFillRgb: readonly [number, number, number];
}

export const GROUND_BIOME_SPECS: Partial<Record<CityDecorator, GroundBiomeSpec>> = {
  'sakuragi-canal': {
    theme: 'sakuragi',
    tileMeters: 32,
    baseHex: 0x9a8d77,       // warm old-town compacted stone & weathered ochre earth
    patchAHex: 0x837562,     // shaded cobbled lane earth & damp stone dust
    patchBHex: 0xb0a28a,     // sunlit limestone courtyard & raked gravel
    accentHex: 0x6d6458,     // narrow old-town stone joints & eaves shadow
    roughness: 0.93,
    metalness: 0.02,
    pavementBaseHex: 0xc2b69f,    // worn warm old-town stone paving
    pavementAccentHex: 0xa89b84,  // aged granite flagstone variation
    pavementJointHex: 0x6f685a,   // narrow cobbled stone joints
    pavementRoughness: 0.88,
    groundSeed: 707,
    grainCount: 4800,
    grainColors: ['rgba(176,162,138,0.24)', 'rgba(124,112,94,0.24)', 'rgba(98,88,74,0.22)'],
    grainCutoffs: [0.44, 0.78],
    grainSize: [2.2, 4.2, 1.8, 3.0],
    groundStreak: 'sakuragi',
    pavementSeed: 771,
    pavementPattern: {
      kind: 'flagstone', rows: 8, colsEven: 4, colsOdd: 5, stagger: 0.45,
      tintRange: 26, accentChance: 0.35, rgbScale: [1, 0.95, 0.85],
      jointAlpha: 0.52, jointWidth: 2,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'kurogane-ridge': {
    theme: 'kurogane',
    tileMeters: 32,
    baseHex: 0x3b4837,       // damp mossy coastal soil
    patchAHex: 0x4b4135,     // cedar needle duff & leaf litter
    patchBHex: 0x525b63,     // weathered coastal grey basalt gravel
    accentHex: 0x2d3b2d,     // deep cedar understory moss
    roughness: 0.95,
    metalness: 0.02,
    pavementBaseHex: 0x8f969e,    // coastal granite promenade stone
    pavementAccentHex: 0x767f88,  // sea-weathered basalt kerb tone
    pavementJointHex: 0x4f5862,   // stone masonry joints
    pavementRoughness: 0.85,
    groundSeed: 202,
    grainCount: 5200,
    grainColors: ['rgba(72,92,64,0.28)', 'rgba(92,80,64,0.26)', 'rgba(116,124,132,0.24)'],
    grainCutoffs: [0.4, 0.75],
    grainSize: [1.8, 3.5, 1.8, 3.0],
    pavementSeed: 221,
    pavementPattern: {
      kind: 'flagstone', rows: 4, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 22, accentChance: 0.4, rgbScale: [1, 1, 1],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.08, 0.13, 0.18],
  },
  'kazan-steelworks': {
    theme: 'kazan',
    tileMeters: 32,
    baseHex: 0x3a3c42,       // compacted charcoal industrial earth
    patchAHex: 0x5c4338,     // rusty iron-ore mineral dust & slag fines
    patchBHex: 0x4d515a,     // crushed basalt haul gravel
    accentHex: 0x2c2e33,     // coal-soot & heavy haul track stain
    roughness: 0.93,
    metalness: 0.04,
    pavementBaseHex: 0x5b5d62,    // stained industrial concrete working apron
    pavementAccentHex: 0x4d4642,  // rust/soot edge wear
    pavementJointHex: 0x34363b,   // worn heavy concrete control joints
    pavementRoughness: 0.88,
    groundSeed: 808,
    grainCount: 5400,
    grainColors: ['rgba(42,44,50,0.34)', 'rgba(116,78,60,0.26)', 'rgba(96,102,112,0.26)'],
    grainCutoffs: [0.45, 0.78],
    grainSize: [1.6, 3.2, 1.6, 3.2],
    groundStreak: 'kazan',
    pavementSeed: 881,
    pavementPattern: {
      kind: 'slab', patches: 16, darkPatch: 'rgba(34,36,42,0.28)', accentAlpha: 0.34,
      jointLines: [128], jointAlpha: 0.55, jointWidth: 2.5,
      patchSize: [28, 80, 22, 64],
    },
    pavementGrainDark: true,
    pavementMetalness: 0.06,
    bumpStrength: 0.24,
    nightFillRgb: [0.14, 0.10, 0.10],
  },
  'arashi-dam': {
    theme: 'arashi',
    tileMeters: 32,
    baseHex: 0x4b5159,       // alpine granite scree & crushed mountain slate
    patchAHex: 0x3b493c,     // damp mossy gorge loam & alpine understory
    patchBHex: 0x626872,     // weathered granite gravel & river talus
    accentHex: 0x3a3731,     // wet dark slate & pine needle duff
    roughness: 0.94,
    metalness: 0.03,
    pavementBaseHex: 0x7b828b,    // weathered hydroelectric concrete hardstanding
    pavementAccentHex: 0x626973,  // mineral-stained concrete apron
    pavementJointHex: 0x434952,   // heavy dam concrete expansion joints
    pavementRoughness: 0.87,
    groundSeed: 404,
    grainCount: 5400,
    grainColors: ['rgba(118,126,138,0.28)', 'rgba(62,82,66,0.26)', 'rgba(58,54,48,0.26)'],
    grainCutoffs: [0.44, 0.76],
    grainSize: [1.8, 3.8, 1.6, 3.2],
    pavementSeed: 441,
    pavementPattern: {
      kind: 'slab', patches: 14, darkPatch: 'rgba(66,76,84,0.22)', accentAlpha: 0.30,
      jointLines: [64, 128, 192], jointAlpha: 0.50, jointWidth: 2.2,
      patchSize: [26, 72, 24, 68],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.24,
    nightFillRgb: [0.10, 0.13, 0.18],
  },
  'yotsuba-metro': {
    theme: 'yotsuba',
    tileMeters: 32,
    baseHex: 0x766e64,       // warm compacted urban stone & rail-side service paving
    patchAHex: 0x56524d,     // crushed grey-brown railway ballast & asphalt service lanes
    patchBHex: 0x998d7c,     // sunlit warm civic limestone plaza flagstones
    accentHex: 0x47433e,     // dark weathered alley stone & sleeper shadow
    roughness: 0.90,
    metalness: 0.03,
    pavementBaseHex: 0xb9aa92,    // warm cream-limestone civic sidewalk slabs
    pavementAccentHex: 0x9c8e78,  // aged terracotta-flecked granite paver variation
    pavementJointHex: 0x5d564c,   // crisp urban flagstone joints
    pavementRoughness: 0.85,
    groundSeed: 505,
    grainCount: 5400,
    grainColors: ['rgba(164,150,130,0.24)', 'rgba(92,86,78,0.26)', 'rgba(68,64,60,0.26)'],
    grainCutoffs: [0.42, 0.76],
    grainSize: [2.0, 3.8, 1.6, 3.0],
    pavementSeed: 551,
    pavementPattern: {
      kind: 'flagstone', rows: 6, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 20, accentChance: 0.38, rgbScale: [1, 0.94, 0.86],
      jointAlpha: 0.45, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'minato-interchange': {
    theme: 'minato',
    tileMeters: 32,
    baseHex: 0x868d94,       // sun-bleached weathered marine terminal concrete & harbour fill
    patchAHex: 0x676f77,     // oil & container-tyre worn port hardstanding
    patchBHex: 0xa2a9b0,     // chalky salt-weathered quay concrete apron
    accentHex: 0x545b63,     // damp drainage channel & rail-ballast seam
    roughness: 0.90,
    metalness: 0.04,
    pavementBaseHex: 0xb7bec5,    // crisp sunlit marine concrete kerb & deck slab
    pavementAccentHex: 0x9ca4ac,  // salt-scoured harbour concrete variation
    pavementJointHex: 0x626a72,   // heavy terminal expansion joints
    pavementRoughness: 0.86,
    groundSeed: 303,
    grainCount: 5400,
    grainColors: ['rgba(176,184,192,0.26)', 'rgba(98,106,116,0.26)', 'rgba(72,78,86,0.26)'],
    grainCutoffs: [0.44, 0.78],
    grainSize: [1.8, 3.6, 1.6, 3.2],
    pavementSeed: 331,
    pavementPattern: {
      kind: 'slab', patches: 14, darkPatch: 'rgba(92,102,112,0.20)', accentAlpha: 0.28,
      jointLines: [64, 128, 192], jointAlpha: 0.46, jointWidth: 2.0,
      patchSize: [28, 76, 24, 64],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'tatsumi-wangan': {
    theme: 'tatsumi',
    tileMeters: 32,
    baseHex: 0x7b7f7c,       // reclaimed Tokyo Bay coastal gravel & salt-weathered stone fill
    patchAHex: 0x616766,     // compacted landfill earth & coastal basalt grit
    patchBHex: 0x9b998f,     // sun-bleached shell-gravel & weathered seawall sand
    accentHex: 0x4b5848,     // salt-tolerant coastal scrub loam & dry grass soil
    roughness: 0.92,
    metalness: 0.03,
    pavementBaseHex: 0xb4b1a7,    // warm weathered bayfront seawall limestone & PA deck slab
    pavementAccentHex: 0x96958c,  // salt-washed concrete apron variation
    pavementJointHex: 0x5b5f64,   // crisp expressway & seawall expansion joints
    pavementRoughness: 0.86,
    groundSeed: 606,
    grainCount: 5400,
    grainColors: ['rgba(166,164,152,0.26)', 'rgba(96,102,100,0.26)', 'rgba(76,92,72,0.24)'],
    grainCutoffs: [0.44, 0.76],
    grainSize: [1.9, 3.8, 1.6, 3.2],
    pavementSeed: 661,
    pavementPattern: {
      kind: 'flagstone', rows: 4, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 20, accentChance: 0.36, rgbScale: [1, 1, 1],
      jointAlpha: 0.44, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'shinkai-bay': {
    theme: 'shinkai',
    tileMeters: 32,
    baseHex: 0x434b57,       // damp dark metropolitan asphalt & slate service yards
    patchAHex: 0x313945,     // rain-darkened side-alley tarmac & shadow pockets
    patchBHex: 0x596270,     // dressed urban granite courtyard & pier deck stone
    accentHex: 0x262d38,     // recessed storm-drain, rail-ballast & wet tyre tracks
    roughness: 0.82,
    metalness: 0.05,
    pavementBaseHex: 0x868f9c,    // dressed metropolitan granite sidewalk flagstones
    pavementAccentHex: 0x6c7584,  // damp slate flagstone variation
    pavementJointHex: 0x424a58,   // crisp urban granite paver joints
    pavementRoughness: 0.78,
    groundSeed: 101,
    grainCount: 5400,
    grainColors: ['rgba(104,114,128,0.24)', 'rgba(54,62,74,0.28)', 'rgba(34,40,52,0.28)'],
    grainCutoffs: [0.42, 0.76],
    grainSize: [1.8, 3.6, 1.6, 3.2],
    pavementSeed: 111,
    pavementPattern: {
      kind: 'flagstone', rows: 8, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 18, accentChance: 0.38, rgbScale: [1, 1, 1.08],
      jointAlpha: 0.52, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
};

export function groundBiomeSpecFor(decorator?: CityDecorator): GroundBiomeSpec | null {
  if (!isGroundContinuityCircuit(decorator)) return null;
  return GROUND_BIOME_SPECS[decorator] ?? null;
}
