// Shared Node-safe visual palette, PBR surface finishes, coordinates, and clearance helpers
// for Course 3 ("Minato Freight & Interchange", c3-minato-interchange) district passes & motion rig.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { polygonSignedDistance } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Exact world coordinates of the 75 m Minato Port Control Tower behind S6a Terminal Hairpin. */
export const MINATO_TOWER_X = 341.6234514316332;
export const MINATO_TOWER_Z = 345.01645531769606;
/** Height of the rotating port radar dish pedestal atop the 75 m Control Tower. */
export const MINATO_RADAR_Y = 71.2;

/** Exact Z of the 3-tier Central Concrete Interchange Hub (0 / +9 / +18 m) over S0 (x = 0). */
export const MINATO_HUB_Z = -156.68;

/**
 * Parallel S3 freight rail siding centerline (East of `portRailYard`, well clear of all road ribbons
 * and West of the East Cargo Berth seawall at x = 156). Used by both static trackbed/arches and
 * `minatoMotion.ts` freight locomotive (passing S3 rail yard window at t ~ 20-24 s).
 */
export const MINATO_RAIL_SIDING_PATH: readonly (readonly [number, number, number])[] = [
  [104, 0.3, -152],
  [104, 0.3, -60],
  [104, 0.3, 60],
  [104, 0.3, 175],
  [132, 0.3, 212],
] as const;

/**
 * Recessed barge slip tugboat transit path crossing directly below the elevated S5 Container Quay
 * jump crest (`x = 54`, `z = 373`, deck `y = 5.4 m`, water `y = -1.8 m`) at t ~ 34-39 s.
 */
export const MINATO_TUG_PATH: readonly (readonly [number, number, number])[] = [
  [51.5, -1.8, 326],
  [51.5, -1.8, 468],
] as const;

export interface MinatoCraneAnchor {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly boomLen: number;
  readonly boomY: number;
}

/**
 * Shared quay gantry crane anchors along the East Cargo Berth (overlooking the moored 210 m
 * Container Cargo Ship) and South Quay (framing S5 Container Quay Drag). Static legs/booms are
 * emitted in `minatoHarbour.ts` and sliding crane trolleys are animated in `minatoMotion.ts`.
 */
export const MINATO_CRANES: readonly MinatoCraneAnchor[] = [
  // East Cargo Berth quay cranes facing East (+X -> yaw = +PI/2) over the 210 m moored container ship
  { x: 145, z: -96, yaw: Math.PI * 0.5, boomLen: 42, boomY: 28 },
  { x: 145, z: -28, yaw: Math.PI * 0.5, boomLen: 42, boomY: 28 },
  { x: 145, z: 42, yaw: Math.PI * 0.5, boomLen: 42, boomY: 28 },
  // South Container Quay gantry crane facing South (+Z -> yaw = 0) along S5 approach
  { x: -72, z: 412, yaw: 0, boomLen: 36, boomY: 26 },
  { x: -16, z: 408, yaw: 0, boomLen: 36, boomY: 26 },
] as const;

export const MINATO_PALETTE = {
  // Sunlit weathered coastal concrete ramp (daylight-crisp without blown-out white)
  concreteBright: 0xdbe0e4,
  concreteLight: 0xc5ccd2,
  concreteMid: 0xa2abb4,
  concreteDark: 0x76808a,
  concreteWet: 0x56606a,
  apronGrey: 0x8d959e,
  // Structural harbour steel, cranes & industrial metalwork
  steelDark: 0x2a3542,
  steelMid: 0x4b5a69,
  steelLight: 0x8d9ba8,
  galvanized: 0xb8c3cc,
  craneRed: 0xc8412b,
  craneOrange: 0xd95f2b,
  safetyYellow: 0xe8b42c,
  // ISO shipping containers (sunlit saturated coastal maritime tones)
  cargoRust: 0xb84330,
  cargoCobalt: 0x24568c,
  cargoOchre: 0xd69628,
  cargoTeal: 0x1b7a7e,
  cargoCream: 0xded9cc,
  cargoGreen: 0x2d6b4d,
  // Vessel hull & drydock shipbuilding steel
  hullNavy: 0x1c2b3c,
  hullBootRed: 0x8e2d24,
  shipWhite: 0xe6ebef,
  drydockRust: 0x6f4335,
  drydockSteel: 0x3b4856,
  // Control tower glazing, rail ballast & fenders
  vtsGlass: 0x26657c,
  glassDark: 0x1a3f52,
  windowFrame: 0x25303c,
  railBallast: 0x6c6862,
  timberDark: 0x4d3a2c,
  // Subtle functional accents (minimal neon — daylight harbour priority)
  beaconAmber: 0xffa02e,
  beaconRed: 0xf0343e,
  beaconCyan: 0x18d8ec,
  warmLit: 0xf4cf84,
} as const;

export const CARGO_COLORS = [
  MINATO_PALETTE.cargoRust,
  MINATO_PALETTE.cargoCobalt,
  MINATO_PALETTE.cargoOchre,
  MINATO_PALETTE.cargoTeal,
  MINATO_PALETTE.cargoCream,
  MINATO_PALETTE.cargoGreen,
] as const;

/**
 * Registers distinct PBR roughness/metalness values on `Harbour` so concrete formwork, corrugated
 * containers, galvanized shutters, ship hulls, and VTS glazing respond naturally to daylight sun
 * as well as goldenHour, dusk, and night looks.
 */
export function registerMinatoSurfaces(h: Harbour): void {
  const P = MINATO_PALETTE;
  // Concrete & masonry (roughness >= 0.84 -> triggers crisp formwork joints in minatoKit shader)
  h.surface(P.concreteBright, 0.84, 0.03);
  h.surface(P.concreteLight, 0.86, 0.03);
  h.surface(P.concreteMid, 0.88, 0.04);
  h.surface(P.concreteDark, 0.90, 0.04);
  h.surface(P.concreteWet, 0.72, 0.06);
  h.surface(P.apronGrey, 0.91, 0.02);
  h.surface(P.railBallast, 0.95, 0.01);
  h.surface(P.timberDark, 0.82, 0.02);
  // Painted corrugated steel containers (roughness 0.54..0.60, metalness 0.36..0.42 -> rib shader)
  h.surface(P.cargoRust, 0.56, 0.38);
  h.surface(P.cargoCobalt, 0.55, 0.40);
  h.surface(P.cargoOchre, 0.57, 0.36);
  h.surface(P.cargoTeal, 0.55, 0.39);
  h.surface(P.cargoCream, 0.58, 0.34);
  h.surface(P.cargoGreen, 0.56, 0.38);
  // Heavy painted marine steel & cranes
  h.surface(P.steelDark, 0.44, 0.62);
  h.surface(P.steelMid, 0.46, 0.56);
  h.surface(P.steelLight, 0.42, 0.58);
  h.surface(P.galvanized, 0.54, 0.48);
  h.surface(P.craneRed, 0.48, 0.34);
  h.surface(P.craneOrange, 0.48, 0.32);
  h.surface(P.safetyYellow, 0.50, 0.25);
  h.surface(P.hullNavy, 0.52, 0.38);
  h.surface(P.hullBootRed, 0.64, 0.18);
  h.surface(P.shipWhite, 0.68, 0.12);
  h.surface(P.drydockRust, 0.76, 0.32);
  h.surface(P.drydockSteel, 0.48, 0.58);
  // Glazing & window mullions
  h.surface(P.windowFrame, 0.46, 0.48);
  h.surface(P.vtsGlass, 0.14, 0.54);
  h.surface(P.glassDark, 0.16, 0.48);
  h.surface(P.warmLit, 0.22, 0.14);
}

export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Deterministic local hash in [0, 1) — never touches shared city RNG streams. */
export function minatoHash(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Checks whether `(x, z)` maintains at least `margin` metres horizontally outside every compiled road ribbon. */
export function isClearOfAllEdges(route: NetworkRoute, x: number, z: number, margin = 2.0): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]);
      const ro = Math.abs(e.rightRibbonOffsets[i]);
      if (lat > -(lo + margin) && lat < ro + margin) return false;
    }
  }
  return true;
}

/**
 * Checks whether a vertical column / box centered at `(x, z)` spanning `[yMin, yMax]` stays clear
 * of every road's drivable clearance envelope (accounting for 3-tier stacked decks).
 */
export function isClearOfRoadEnvelope(
  route: NetworkRoute,
  x: number,
  z: number,
  yMin: number,
  yMax: number,
  margin = 1.6,
  headroom = 7.4,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]);
      const ro = Math.abs(e.rightRibbonOffsets[i]);
      if (lat > -(lo + margin) && lat < ro + margin) {
        const roadY = Math.max(e.py[i], e.py[i + 1]);
        const roadMinY = Math.min(e.py[i], e.py[i + 1]) - 0.35;
        if (yMax > roadMinY && yMin < roadY + headroom) return false;
      }
    }
  }
  return true;
}

/** Signed distance outside Minato harbour water polygon (> 0 = on land, < 0 = in water). */
export function minatoWaterClearance(route: NetworkRoute, x: number, z: number): number {
  const water = route.definition.waterfront?.water;
  if (!water) return 999;
  const xs = new Float64Array(water.map(p => p[0]));
  const zs = new Float64Array(water.map(p => p[1]));
  return polygonSignedDistance(xs, zs, x, z);
}
