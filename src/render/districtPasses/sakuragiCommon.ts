// Shared Node-safe visual palette, PBR finishes, landmark anchors, and 3D clearance helpers
// for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Crisp daylight Old Town masonry, red brick, turquoise canal, and painted truss steel palette. */
export const SAKURAGI_PALETTE = {
  // Sunlit cream/ivory plaster, warm limestone, ochre & granite seawall stone
  creamPlaster: 0xf1e6d2,
  ivoryPlaster: 0xf7efe0,
  limestoneWarm: 0xdcc5a0,
  graniteLight: 0xd2cbbd,
  graniteMid: 0xa9a295,
  graniteDark: 0x67635c,
  dampMasonry: 0x4b5458,
  ballastGrey: 0x706c64,
  gardenSoil: 0x6e5b46,
  gardenGravel: 0xc4b8a1,
  springGrass: 0x5d7e46,
  springGrassLight: 0x789855,
  springMoss: 0x45633a,
  cobbleWarm: 0xb6a992,
  cobbleDark: 0x847a6a,
  // Historic Sakuragi red brick, vermilion lacquer & terracotta roof tiles
  redBrick: 0xa84534,
  redBrickDark: 0x823226,
  vermilion: 0xc93b2b,
  terracotta: 0xc96242,
  // Dark timber, black/slate roof tiles & charcoal ironwork
  blackTile: 0x222932,
  slateRoof: 0x364350,
  slateDeep: 0x232d38,
  ironDark: 0x262d36,
  darkTimber: 0x3b271e,
  timberWarm: 0x744d34,
  cherryBark: 0x452f28,
  woodBoat: 0x6e472d,
  // Painted canal truss bridge steel & verdigris copper
  trussTeal: 0x2d8780,
  trussTealLight: 0x45aba2,
  verdigris: 0x5ca194,
  steelLight: 0xa8b4be,
  railSteel: 0xc0c8d0,
  // Canal water, foliage, cherry blossoms & awnings
  canalWater: 0x1b8f82,
  canalShallow: 0x38b4a4,
  foliageGreen: 0x4e8246,
  cedarHill: 0x34553a,
  willowLeaf: 0x638f4d,
  willowTip: 0x84ad64,
  blossomPale: 0xf7cdd8,
  blossomMid: 0xeba7ba,
  blossomUnder: 0xa66477,
  awningCream: 0xf7ebd2,
  awningCoral: 0xd95f4a,
  awningTeal: 0x2d948d,
  awningIndigo: 0x2c4260,
  lanternPaper: 0xfff1d6,
  lanternRed: 0xe24432,
  // Vintage streetcar & waterbus livery
  tramCream: 0xf5ecd6,
  tramSage: 0x468569,
  tramRoof: 0x67727c,
  brassTrim: 0xd9a03b,
  // Signage, glass & lighting accents
  glassSky: 0x78afc7,
  warmWindow: 0xffdb94,
  coralSign: 0xff785a,
  tealSign: 0x22c9b8,
  amberLamp: 0xffbe55,
  crossingRed: 0xff3b3b,
  signalGreen: 0x34d87a,
} as const;

/** Registers per-colour PBR roughness & metalness finishes on `Harbour`. */
export function registerSakuragiSurfaces(h: Harbour): void {
  const P = SAKURAGI_PALETTE;
  h.surface(P.glassSky, 0.14, 0.42);
  h.surface(P.warmWindow, 0.22, 0.18);
  h.surface(P.trussTeal, 0.36, 0.68);
  h.surface(P.trussTealLight, 0.34, 0.68);
  h.surface(P.verdigris, 0.46, 0.48);
  h.surface(P.steelLight, 0.35, 0.72);
  h.surface(P.railSteel, 0.28, 0.82);
  h.surface(P.ironDark, 0.44, 0.64);
  h.surface(P.brassTrim, 0.28, 0.78);
  h.surface(P.creamPlaster, 0.86, 0.03);
  h.surface(P.ivoryPlaster, 0.85, 0.02);
  h.surface(P.limestoneWarm, 0.85, 0.03);
  h.surface(P.graniteLight, 0.84, 0.04);
  h.surface(P.graniteMid, 0.87, 0.04);
  h.surface(P.graniteDark, 0.90, 0.04);
  h.surface(P.dampMasonry, 0.64, 0.06);
  h.surface(P.ballastGrey, 0.94, 0.03);
  h.surface(P.gardenSoil, 0.95, 0.01);
  h.surface(P.gardenGravel, 0.92, 0.02);
  h.surface(P.springGrass, 0.93, 0.01);
  h.surface(P.springGrassLight, 0.92, 0.01);
  h.surface(P.springMoss, 0.94, 0.01);
  h.surface(P.cobbleWarm, 0.88, 0.03);
  h.surface(P.cobbleDark, 0.90, 0.04);
  h.surface(P.redBrick, 0.86, 0.03);
  h.surface(P.redBrickDark, 0.88, 0.04);
  h.surface(P.vermilion, 0.56, 0.08);
  h.surface(P.terracotta, 0.82, 0.04);
  h.surface(P.blackTile, 0.68, 0.12);
  h.surface(P.slateRoof, 0.80, 0.08);
  h.surface(P.slateDeep, 0.82, 0.08);
  h.surface(P.darkTimber, 0.79, 0.03);
  h.surface(P.timberWarm, 0.80, 0.03);
  h.surface(P.cherryBark, 0.92, 0.02);
  h.surface(P.woodBoat, 0.74, 0.04);
  h.surface(P.foliageGreen, 0.88, 0.02);
  h.surface(P.cedarHill, 0.90, 0.02);
  h.surface(P.willowLeaf, 0.86, 0.02);
  h.surface(P.willowTip, 0.84, 0.02);
  h.surface(P.blossomPale, 0.82, 0.01);
  h.surface(P.blossomMid, 0.84, 0.01);
  h.surface(P.blossomUnder, 0.90, 0.01);
  h.surface(P.awningCream, 0.90, 0.02);
  h.surface(P.awningCoral, 0.88, 0.02);
  h.surface(P.awningTeal, 0.88, 0.02);
  h.surface(P.awningIndigo, 0.88, 0.02);
  h.surface(P.lanternPaper, 0.72, 0.02);
  h.surface(P.lanternRed, 0.68, 0.04);
}

/** Parallel tramway centre X along the West promenade of S0 Tram Avenue (`s0TramAve` barrier is at -8.4 m). */
export const SAKURAGI_TRAM_X = -13.6;

/** S0 parallel tramway Z range (kept clear of J1-W blockedArm at z = -251 and S6 return at z = 0). */
export const SAKURAGI_TRAM_Z_RANGE = [-192, -16] as const;

/** Main Sakuragi Canal centre X passing beneath the flat +4.55 m S5 Drawbridge deck (`u ~ 158 m`). */
export const SAKURAGI_MAIN_CANAL_X = 38;

/** Main Sakuragi Canal Z extent (clear of S0 at x = 0, S6 at x = 0, and S4 rejoin at x = 159). */
export const SAKURAGI_MAIN_CANAL_Z_RANGE = [-22, 148] as const;

/** S5 Drawbridge tower anchor u positions flanking the canal channel (`u = 158 m` crosses x = 38). */
export const SAKURAGI_DRAWBRIDGE_TOWER_US = [142, 174] as const;

/** Bespoke Red-Brick Tram Depot & Clock Archway landmark anchor dead ahead of S5 jump landing. */
export const SAKURAGI_DEPOT_POS = [-206, 0, 271] as const;

/** Distant 5-tier vermilion Pagoda on a wooded rise visible from J1/S1 Blossom Avenue & S6 Canal Return. */
export const SAKURAGI_PAGODA_POS = [58, 0, -378] as const;

/** Curved timber-and-vermilion pedestrian footbridge Z along Main Sakuragi Canal (south of S5 Drawbridge). */
export const SAKURAGI_FOOTBRIDGE_Z = 122;

export interface SakuragiTreeAnchor {
  x: number;
  z: number;
  yaw: number;
  kind: 'sakuraArch' | 'sakura' | 'willow' | 'maple' | 'shrub';
  scale?: number;
  seed: number;
  priority?: boolean;
}

/** Three.js Y-rotation heading aligned with unit forward `(tx, tz)`. */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/**
 * Checks 3D clearance of world point `(x, y, z)` against every compiled road ribbon on Course 7.
 * Vertical band filtering respects the S4 3D braid (`canalUnderpass` -4.5 m / `canalOverpass` +9.0 m)
 * and S5/S6 crossing (`s5DrawbridgeJump` +4.55 m / `s6CanalReturn` -4.0 m).
 */
export function isClearOfSakuragiRoads(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  padHoriz = 2.0,
  minVertClear = 6.2,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      const roadY = e.py[i];
      if (y < roadY - 0.35 || y > roadY + minVertClear) continue;
      const half = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      const d = Math.hypot(e.px[i] - x, e.pz[i] - z);
      if (d < half + padHoriz) return false;
    }
  }
  return true;
}

/** Samples overhead banner anchor poses along `marketArcade` (`y = 6.1 m` above road, clear of cars). */
export function sampleMarketBannerPoses(
  route: NetworkRoute,
  low: boolean,
): { x: number; y: number; z: number; yaw: number }[] {
  const arcade = route.edgeById('marketArcade');
  if (!arcade) return [];
  const step = low ? 28 : 16;
  const out: { x: number; y: number; z: number; yaw: number }[] = [];
  for (let u = 22; u <= arcade.length - 20; u += step) {
    const f = edgeFrame(arcade, u, 0, 0);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1]) {
      const lat = side * 3.8;
      out.push({ x: f.x + f.rx * lat, y: 6.25, z: f.z + f.rz * lat, yaw });
    }
  }
  return out;
}
