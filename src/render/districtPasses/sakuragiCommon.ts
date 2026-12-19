// Shared Node-safe visual palette, PBR finishes, landmark anchors, and 3D clearance helpers
// for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Crisp daylight Old Town masonry, red brick, turquoise canal, and painted truss steel palette. */
export const SAKURAGI_PALETTE = {
  // Sunlit cream plaster, warm limestone, ochre & granite seawall stone
  creamPlaster: 0xede2ce,
  limestoneWarm: 0xdcc5a0,
  graniteLight: 0xd2cbbd,
  graniteMid: 0xa9a295,
  graniteDark: 0x767067,
  // Historic Sakuragi red brick & terracotta roof tiles
  redBrick: 0xa84534,
  redBrickDark: 0x823226,
  terracotta: 0xc96242,
  // Dark timber, slate eaves & charcoal ironwork
  slateRoof: 0x3b4958,
  slateDeep: 0x25303d,
  ironDark: 0x262d36,
  timberWarm: 0x7a5136,
  // Painted canal truss bridge steel & verdigris copper
  trussTeal: 0x2d8780,
  trussTealLight: 0x45aba2,
  verdigris: 0x5ca194,
  steelLight: 0xa8b4be,
  railSteel: 0xc0c8d0,
  // Canal water, foliage & accents
  canalWater: 0x1b969c,
  canalShallow: 0x38b8b6,
  foliageGreen: 0x538c4c,
  awningCream: 0xf7ebd2,
  awningCoral: 0xd95f4a,
  awningTeal: 0x2d948d,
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
  h.surface(P.limestoneWarm, 0.85, 0.03);
  h.surface(P.graniteLight, 0.84, 0.04);
  h.surface(P.graniteMid, 0.87, 0.04);
  h.surface(P.graniteDark, 0.90, 0.04);
  h.surface(P.redBrick, 0.86, 0.03);
  h.surface(P.redBrickDark, 0.88, 0.04);
  h.surface(P.terracotta, 0.82, 0.04);
  h.surface(P.slateRoof, 0.80, 0.08);
  h.surface(P.slateDeep, 0.82, 0.08);
  h.surface(P.timberWarm, 0.82, 0.03);
  h.surface(P.foliageGreen, 0.88, 0.02);
  h.surface(P.awningCream, 0.90, 0.02);
  h.surface(P.awningCoral, 0.88, 0.02);
  h.surface(P.awningTeal, 0.88, 0.02);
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
