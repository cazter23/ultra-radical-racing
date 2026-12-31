// Single typed registry of per-circuit UI metadata (editions, title marks, wordmarks,
// screen-printed posters, atlas layout config, loading tips, and results headlines).
import type { LookPresetId } from '../render/lookPresets';
import { arashiPrint, minatoPrint, yotsubaPrint } from './coursePrints';
import { kazanPrint } from './kazanPrint';
import { kuroganePrint } from './kuroganePrint';
import { racePrint } from './racePrint';
import { sakuragiPrint } from './sakuragiPrint';
import { tatsumiPrint } from './tatsumiPrint';
import { bay, canal, dam, downtown, freight, metro, renderLandscape, ridge, steel } from './landscapes';

export interface CircuitLayoutData {
  readonly edges: ReadonlyMap<string, number>;
  readonly points: readonly string[][];
  readonly tunnels: number[][];
}

export interface CircuitEditionMeta {
  readonly name: readonly [string] | readonly [string, string];
  readonly kana: string;
  readonly ink: string;
  readonly spot: string;
  readonly line: string;
  readonly type: string;
}

export interface CircuitTitleMark {
  readonly width: number;
  readonly height: number;
  readonly art: string;
}

export interface CircuitWordmarkMeta {
  readonly code: string;
  readonly iconPath: string;
  readonly kana: string;
  readonly lines: readonly [string, string];
}

export interface CircuitAtlasMeta {
  readonly code: string;
  readonly aria: string;
  readonly ratings?: { readonly speed: number; readonly technicality: number; readonly elevation: number; readonly tightness: number };
  readonly stops: readonly (readonly [file: string, label: string, iconPath: string])[];
  readonly arrows: readonly number[];
  readonly cuts: (data: CircuitLayoutData) => number[];
  readonly pins: (data: CircuitLayoutData, cuts: number[]) => number[];
  readonly dashed: (data: CircuitLayoutData) => number[][];
}

export interface CircuitUiMeta {
  readonly edition: CircuitEditionMeta;
  readonly titleMark?: CircuitTitleMark;
  readonly wordmark: CircuitWordmarkMeta;
  readonly printSvg: (look: LookPresetId) => string;
  readonly landscapeSvg: (look: LookPresetId) => string;
  readonly atlas: CircuitAtlasMeta;
  readonly tips: readonly string[];
  readonly resultHeadlines: readonly [win: string, podium: string, finish: string];
}

export const CIRCUIT_UI_META: Readonly<Record<string, CircuitUiMeta>> = {
  'c1-shinkai-bay': {
    edition: {
      name: ['SHINKAI', 'BAY'],
      kana: '新海湾　高速環状線',
      ink: '#48ffdc',
      spot: '#ff396b',
      line: 'Six lanes. Three districts. One city after midnight.',
      type: 'Expressway',
    },
    wordmark: {
      code: 'C1',
      iconPath: 'M8 23H49M17 31V5Q29 31 41 5V31M12 16L17 6M46 15L41 6',
      kana: '新海湾　高速環状線',
      lines: ['Shinkai', 'Bay'],
    },
    printSvg: racePrint,
    landscapeSvg: look => renderLandscape(downtown, look),
    atlas: {
      code: 'C1',
      aria: 'Shinkai Bay driving direction and districts',
      stops: [
        ['downtown', 'Downtown', 'M-5 4V-3H-1V4M1 4V-6H5V4'],
        ['skyway', 'Shuto Skyway', 'M-6 1H6M-4 5V-5Q0 2 4-5V5'],
        ['docks', 'Kuroshio Docks', 'M-5 5L-2-5L1 5M-6-1H6L-2-5M5-1V3'],
      ],
      arrows: [36, 107, 173, 235, 306, 378, 451],
      cuts: data => [0, data.edges.get('shutoRamp')!, data.edges.get('harbourJump')!, data.points.length],
      pins: (data, cuts) => [18, data.edges.get('skywaySweeper')!, cuts[2] + 22],
      dashed: data => data.tunnels,
    },
    tips: [
      'Straighten up before the harbour jump. Save the turn for the landing.',
      'Brake early for Pier 7. A clean exit sets up the run along the waterfront.',
      'Use the tunnel lights to judge your closing speed on the Skyway.',
    ],
    resultHeadlines: ['Bay champion', 'Bay podium', 'Bay after dark'],
  },

  'c2-kurogane-ridge': {
    edition: {
      name: ['KUROGANE', 'RIDGE'],
      kana: '黒鉄峠　湾岸高架線',
      ink: '#ff6937',
      spot: '#ffcf65',
      line: 'Above the clouds. Below the limit.',
      type: 'Switchbacks',
    },
    wordmark: {
      code: 'C2',
      iconPath: 'M8 25H48M15 25L24 7L33 25M24 7V25M17 17L24 7L31 17M34 25L41 11L47 25',
      kana: '黒鉄峠　湾岸高架線',
      lines: ['Kurogane', 'Ridge'],
    },
    printSvg: kuroganePrint,
    landscapeSvg: look => renderLandscape(ridge, look),
    atlas: {
      code: 'C2',
      aria: 'Kurogane Ridge driving direction and sectors',
      stops: [
        ['kurogane-gallery', 'Cliffside', 'M-5 3H5M-4 3V-3Q0-6 4-3V3M-1 3V-1H1V3'],
        ['kurogane-ridge-split', 'Summit Pass', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['kurogane-span', 'Kurogane Span', 'M-5 4H5M-3 4L-1-5L1 4M3 4L1-5'],
      ],
      arrows: [30, 95, 165, 235, 305, 375, 440],
      cuts: data => [0, data.edges.get('s3aRidgeClimb')!, data.edges.get('s5BridgeJump')!, data.points.length],
      pins: data => [
        Math.min(data.points.length - 1, (data.edges.get('s2CliffGallery') ?? 96) + 8),
        Math.min(data.points.length - 1, (data.edges.get('s3aRidgeClimb') ?? 160) + 28),
        Math.min(data.points.length - 1, (data.edges.get('s5BridgeJump') ?? 320) + 18),
      ],
      dashed: data => {
        const s2 = data.edges.get('s2CliffGallery') ?? 96;
        return [[s2, Math.min(data.points.length - 1, s2 + 19)]];
      },
    },
    tips: [
      'Take the upper left ridge split for the tight apex, or dive right for two-wide braking.',
      'Tap Shift into the S4 switchbacks — rotating the rear beats pure grip on exit.',
      'Boost the Kurogane Span crest carefully: the coastal turn arrives fast below the Spire.',
    ],
    resultHeadlines: ['Ridge king', 'Ridge podium', 'Over the ridge'],
  },

  'c3-minato-interchange': {
    edition: {
      name: ['MINATO', 'FREIGHT & INTERCHANGE'],
      kana: '港貨物　立体交差',
      ink: '#ffda48',
      spot: '#25ddef',
      line: 'Take the flyover or run the rails.',
      type: 'Freight port',
    },
    titleMark: {
      width: 90,
      height: 46,
      // Loaded container ship, with a notched bow and wake.
      art: '<path d="M0 24H64L89 17L76 36H13Z M7 21V10H4V5H21V10H18V21Z M22 21V13H39V21Z M42 21V13H59V21Z M62 21V13H78V17L64 21Z M32 10V2H49V10Z M52 10V2H69V10Z M2 40H81L59 45H20Z"/>',
    },
    wordmark: {
      code: 'C3',
      iconPath: 'M8 26H48M8 18H48M8 10H48M17 28V8M39 28V8',
      kana: '港貨物　立体交差',
      lines: ['Minato', 'Freight & Interchange'],
    },
    printSvg: minatoPrint,
    landscapeSvg: look => renderLandscape(freight, look),
    atlas: {
      code: 'C3',
      aria: 'Minato Freight & Interchange driving direction and sectors',
      ratings: { speed: 5, technicality: 4, elevation: 5, tightness: 3 },
      stops: [
        ['minato-freight', 'Port Spiral', 'M-6 4H6M-6 0H6M-6-4H6M-3 5V-5M3 5V-5'],
        ['minato-split', 'Rail Yards', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['minato-quay-jump', 'Minato Quay', 'M-6 4L0-1L6 4M3 4V-5H5V4'],
      ],
      arrows: [24, 96, 168, 232, 304, 376, 438],
      cuts: data => [0, data.edges.get('jSplitFlyover')!, data.edges.get('s5QuayJump')!, data.points.length],
      pins: data => [
        Math.min(data.points.length - 1, data.edges.get('s2bHelicalClimb') ?? 98),
        Math.min(data.points.length - 1, (data.edges.get('jSplitFlyover') ?? 182) + 8),
        Math.min(data.points.length - 1, (data.edges.get('s5QuayJump') ?? 308) + 34),
      ],
      dashed: () => [],
    },
    tips: [
      'Take the narrow right-hand Port Flyover for the shorter line, or plunge left into the wide Rail Yard.',
      'Line up straight down the S5 container canyon before the quay jump — the Control Tower marks the hairpin.',
      'Brake hard on touchdown after Quay 05 and tap Shift to rotate around the Terminal Hairpin.',
    ],
    resultHeadlines: ['Port champion', 'Port podium', 'Last freight'],
  },

  'c4-arashi-dam': {
    edition: {
      name: ['ARASHI', 'DAM & CANYON'],
      kana: '嵐ダム　渓谷道路',
      ink: '#b69aff',
      spot: '#cfff49',
      line: 'Cross the crest. Drop into the spillway.',
      type: 'Canyon',
    },
    titleMark: {
      width: 114,
      height: 62,
      // Spillway gates between the canyon walls.
      art: '<path d="M0 0L26 11H88L114 0L96 32L88 27V18H26V27L18 32Z M30 22H43L35 48L4 56L21 43Z M50 22H64L69 52L57 61L45 52Z M71 22H84L93 43L110 56L79 48Z"/>',
    },
    wordmark: {
      code: 'C4',
      iconPath: 'M8 10H48M10 26H46M14 10V26M24 10V26M34 10V26M44 10V26',
      kana: '嵐ダム　渓谷道路',
      lines: ['Arashi', 'Dam & Canyon'],
    },
    printSvg: arashiPrint,
    landscapeSvg: look => renderLandscape(dam, look),
    atlas: {
      code: 'C4',
      aria: 'Arashi Dam & Canyon driving direction and sectors',
      ratings: { speed: 4, technicality: 5, elevation: 5, tightness: 5 },
      stops: [
        ['arashi-dam-crest', 'Arashi Dam', 'M-6 4H6M-5-2H5M-4 4V-2M0 4V-2M4 4V-2'],
        ['arashi-split-tunnels', 'Twin Tunnels', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['arashi-spillway-jump', 'Spillway', 'M-6 4L0-1L6 4M3 4V-5H5V4'],
      ],
      arrows: [24, 96, 162, 224, 290, 356, 430],
      cuts: data => [0, data.edges.get('s3DamCrest')!, data.edges.get('s5SpillwayJump')!, data.points.length],
      pins: data => [
        Math.min(data.points.length - 1, (data.edges.get('s3DamCrest') ?? 175) + 24),
        Math.min(data.points.length - 1, (data.edges.get('jSplitMain') ?? 244) + 18),
        Math.min(data.points.length - 1, (data.edges.get('s5SpillwayJump') ?? 332) + 28),
      ],
      dashed: data => data.tunnels,
    },
    tips: [
      'Stay narrow across the 11.5 m dam crest, then choose the tight West Bore or wide East Cliff Gallery.',
      'Tap Shift to rotate through both opposing canyon hairpins — right at S2 Intake, left at S6 Gorge.',
      'Line up straight toward the 68 m Relay Mast over the Spillway Plunge and brake hard on touchdown.',
    ],
    resultHeadlines: ['Canyon crown', 'Canyon podium', 'Through the canyon'],
  },

  'c5-yotsuba-metro': {
    edition: {
      name: ['YOTSUBA', 'METRO CIRCUIT'],
      kana: '四葉メトロ　立体環状',
      ink: '#ffca45',
      spot: '#2ee2d8',
      line: 'Drop into the rail trench or hold the upper glass deck.',
      type: 'Metro circuit',
    },
    titleMark: {
      width: 111,
      height: 60,
      // Express train with a swept windscreen and twin rails.
      art: '<path d="M0 4H72Q87 4 106 32L110 41H8L2 32H77L95 29L79 14H67V26H56V14H49V26H38V14H31V26H20V14H7Z M1 46H109L96 51H18Z M22 55H91L78 60H37Z"/>',
    },
    wordmark: {
      code: 'C5',
      iconPath: 'M8 26Q22 7 36 26M14 13H44M14 23H44M39 7V28',
      kana: '四葉メトロ　立体環状',
      lines: ['Yotsuba', 'Metro Circuit'],
    },
    printSvg: yotsubaPrint,
    landscapeSvg: look => renderLandscape(metro, look),
    atlas: {
      code: 'C5',
      aria: 'Yotsuba Metro Circuit driving direction and sectors',
      ratings: { speed: 3, technicality: 5, elevation: 4, tightness: 5 },
      stops: [
        ['yotsuba-concourse', 'Metro Central', 'M-6 4V-1Q0-6 6-1V4M-3 4V0M3 4V0'],
        ['yotsuba-trench-split', 'The Cut', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['yotsuba-plaza', 'Clock Plaza', 'M-6 4L0-1L6 4M-2 4V-6H2V4'],
      ],
      arrows: [24, 92, 165, 224, 290, 355, 428],
      cuts: data => [0, data.edges.get('jSplitMain')!, data.edges.get('s4OverpassJump')!, data.points.length],
      pins: data => [
        6,
        Math.min(data.points.length - 1, (data.edges.get('trenchLower') ?? 140) + 22),
        Math.min(data.points.length - 1, (data.edges.get('s4OverpassJump') ?? 228) + 64),
      ],
      dashed: data => {
        const tr = data.edges.get('trenchLower') ?? 140;
        const jr = data.edges.get('jRejoinMain') ?? 190;
        return [[tr, Math.min(data.points.length - 1, jr)]];
      },
    },
    tips: [
      'Drop into the sunken rail trench for the shorter inside line, or hold the upper glass deck for clean carry speed.',
      'Tap Shift early into Central Station Hairpin — tight exit rotation beats late braking on the narrow streets.',
      'Line up straight for the Golden Overpass hop; the 62 m Clock Tower marks the braking zone beyond the crest.',
    ],
    resultHeadlines: ['Metro champion', 'Metro podium', 'After the last train'],
  },

  'c6-tatsumi-wangan': {
    edition: {
      name: ['TATSUMI', 'WANGAN LOOP'],
      kana: '辰巳湾岸　高速環状線',
      ink: '#ffbe46',
      spot: '#32e8f4',
      line: 'Flat out over Tokyo Bay. Choose ETC Express or Tatsumi PA at the finish.',
      type: 'Bay expressway',
    },
    titleMark: {
      width: 124,
      height: 62,
      // Twin cable-stayed pylons on the bay crossing.
      art: '<path d="M0 43H124L113 50H11Z M25 60V3H34V60Z M90 60V3H99V60Z M1 39L22 10V21L10 39Z M37 10L60 39H51L37 21Z M64 39L87 10V21L73 39Z M102 10L123 39H114L102 21Z M17 39L22 29V39Z M37 29L43 39H37Z M81 39L87 29V39Z M102 29L107 39H102Z"/>',
    },
    wordmark: {
      code: 'C6',
      iconPath: 'M10 24H48M19 28V8M39 28V8M10 21L19 10Q29 27 39 10L48 21',
      kana: '辰巳湾岸　環状線',
      lines: ['Tatsumi', 'Wangan Loop'],
    },
    printSvg: tatsumiPrint,
    landscapeSvg: look => renderLandscape(bay, look),
    atlas: {
      code: 'C6',
      aria: 'Tatsumi Wangan Loop driving direction and sectors',
      ratings: { speed: 5, technicality: 3, elevation: 4, tightness: 3 },
      stops: [
        ['tatsumi-viaduct', 'Rainbow Bridge', 'M-6 4H6M-4 4L-2-5L0 4M4 4L2-5'],
        ['tatsumi-tube', 'Bay Tunnel', 'M-6 4V0Q0-5 6 0V4M-3 4V1H3V4'],
        ['tatsumi-pa-split', 'Toll Plaza', 'M0 5V0M0 0L-4-5M0 0L4-5'],
      ],
      arrows: [24, 96, 166, 232, 300, 368, 436],
      cuts: data => [0, data.edges.get('s3ImmersedTube')!, data.edges.get('jSplitMain')!, data.points.length],
      pins: data => [
        Math.min(data.points.length - 1, (data.edges.get('s2BayHop') ?? 140) + 12),
        Math.min(data.points.length - 1, (data.edges.get('s3ImmersedTube') ?? 210) + 40),
        Math.min(data.points.length - 1, (data.edges.get('jSplitMain') ?? 360) + 18),
      ],
      dashed: data => data.tunnels,
    },
    tips: [
      'Carry full speed across the Rainbow Viaduct and pitch straight into the fast right-hander beneath the Refinery Gate.',
      'Use the pulsing blue-gold light rings inside the 300 m Immersed Bay Tube to hold your arc at 270+ km/h.',
      'At the late-lap fork, thread the narrow ETC Toll Express for solo speed or sweep wide past Tatsumi PA to slipstream.',
    ],
    resultHeadlines: ['Wangan champion', 'Wangan podium', 'Sunset over Tatsumi'],
  },

  'c7-sakuragi-canal': {
    edition: {
      name: ['SAKURAGI', 'OLD TOWN & CANAL'],
      kana: '桜木旧市街　運河通り',
      ink: '#ff785a',
      spot: '#22c9b8',
      line: 'Two splits, barricaded crossroads, and a sunlit leap across the canal.',
      type: 'Street & canal',
    },
    titleMark: {
      width: 90,
      height: 52,
      // Five notched cherry petals and canal reflections.
      art: Array.from({ length: 5 }, (_, i) =>
        `<path transform="rotate(${72 * i} 44 22)" d="M44 19Q31 10 38 0L44 5L50 0Q57 10 44 19Z"/>`,
      ).join('') + '<path d="M0 34H20L27 40H12Z M63 38L68 32H90L78 38Z M13 45H77L57 51H30Z"/>',
    },
    wordmark: {
      code: 'C7',
      iconPath: 'M8 25H48M14 25V12A10 10 0 0 1 34 12V25M12 10H36M38 25L43 9L48 25',
      kana: '桜木旧市街　運河通り',
      lines: ['Sakuragi', 'Old Town & Canal'],
    },
    printSvg: sakuragiPrint,
    landscapeSvg: look => renderLandscape(canal, look),
    atlas: {
      code: 'C7',
      aria: 'Sakuragi Old Town & Canal driving direction and sectors',
      ratings: { speed: 3, technicality: 5, elevation: 3, tightness: 4 },
      stops: [
        ['sakuragi-market', 'Old Market', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['sakuragi-canal-split', 'Canal Locks', 'M-6 3H6M-4 3L0-4L4 3M-5-4H5'],
        ['sakuragi-drawbridge', 'Drawbridge', 'M-6 4L0-1L6 4M-3 4V-5H3V4'],
      ],
      arrows: [24, 96, 168, 240, 312, 384, 444],
      cuts: data => [0, data.edges.get('j6SplitMain')!, data.edges.get('s5DrawbridgeJump')!, data.points.length],
      pins: data => [
        Math.min(data.points.length - 1, (data.edges.get('marketArcade') ?? 80) + 16),
        Math.min(data.points.length - 1, (data.edges.get('canalUnderpass') ?? 240) + 24),
        Math.min(data.points.length - 1, (data.edges.get('s5DrawbridgeJump') ?? 320) + 38),
      ],
      dashed: data => data.tunnels,
    },
    tips: [
      'Two splits in one lap: thread the narrow Market Arcade or sweep the wide Canal Bank, then pick Underpass or Truss Overpass.',
      'Watch the barricaded old-town crossroads at J1 and J2 — brake early by the 75 m boards to keep exit speed clean.',
      'Aim straight at the Red-Brick Tram Depot Clock Archway over Sakuragi Drawbridge, then tap Shift to rotate the Depot Hairpin.',
    ],
    resultHeadlines: ['Canal champion', 'Canal podium', 'Across the drawbridge'],
  },

  'c8-kazan-steelworks': {
    edition: {
      name: ['KAZAN', 'STEELWORKS & QUARRY'],
      kana: '火山製鉄所　採石場環状',
      ink: '#ff8a3d',
      spot: '#58e0ff',
      line: 'Leap the molten slag canal or carve the curved furnace bore.',
      type: 'Steelworks & quarry',
    },
    titleMark: {
      width: 77,
      height: 46,
      // Furnace flame rising from a steel ladle.
      art: '<path d="M0 19H14L23 33H54L63 19H77L60 45H17Z M27 29L19 16L31 21L40 0L44 14L58 6L50 29H42L40 21L35 29Z"/>',
    },
    wordmark: {
      code: 'C8',
      iconPath: 'M10 27V12L15 7H22L27 12V27M31 27V14L35 9H41L45 14V27M8 18H47',
      kana: '火山製鉄所　採石場環状',
      lines: ['Kazan', 'Steelworks & Quarry'],
    },
    printSvg: kazanPrint,
    landscapeSvg: look => renderLandscape(steel, look),
    atlas: {
      code: 'C8',
      aria: 'Kazan Steelworks & Quarry driving direction and sectors',
      ratings: { speed: 4, technicality: 5, elevation: 5, tightness: 4 },
      stops: [
        ['kazan-foundry', 'The Foundry', 'M-5 5V-2L-2-5H2L5-2V5M-2 5V1H2V5'],
        ['kazan-furnace-split', 'Furnace Row', 'M0 5V0M0 0L-4-5M0 0L4-5'],
        ['kazan-quarry', 'Kazan Quarry', 'M-6 4H6M-5 1H5M-4-2H4M-3-5H3'],
      ],
      arrows: [24, 92, 162, 228, 294, 362, 430],
      cuts: data => [0, data.edges.get('jSplitMain')!, data.edges.get('s4QuarryPlunge')!, data.points.length],
      pins: data => [
        8,
        Math.min(data.points.length - 1, (data.edges.get('conveyorJump') ?? 205) + 28),
        Math.min(data.points.length - 1, (data.edges.get('s5PitHairpin') ?? 348) + 8),
      ],
      dashed: () => [],
    },
    tips: [
      'Choose left at the Furnace Split to launch across the molten Slag Canal, or dive right into the wide Slag Tunnel.',
      'Tap Shift through both opposing R=28 m hairpins — right at the Ore Crusher (+12 m), left on the -8 m quarry floor.',
      'Carry clean exit drive out of the open-pit floor up the 28 m climb into the Twin Blast-Furnace finish straight.',
    ],
    resultHeadlines: ['Foundry champion', 'Foundry podium', 'Out of the quarry'],
  },
};

export function getCircuitUiMeta(trackId: string): CircuitUiMeta | undefined {
  return Object.hasOwn(CIRCUIT_UI_META, trackId) ? CIRCUIT_UI_META[trackId] : undefined;
}

export function landscape(id: string, look: LookPresetId) {
  return getCircuitUiMeta(id)?.landscapeSvg(look) ?? '';
}
