// Shared Node-safe visual palette, PBR finishes, landmark anchors, and road clearance helpers
// for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame, type PlanFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Dusk heavy-industrial steelworks, dark volcanic basalt quarry, molten amber & cyan telemetry palette. */
export const KAZAN_PALETTE = {
  // Terraced dark basalt open-pit quarry rock ramp (crisp faceted planes across all 4 looks)
  basaltShadow: 0x282f40,
  basaltDark: 0x374054,
  basaltMid: 0x4b556b,
  basaltFace: 0x646e84,
  basaltCap: 0x7c869c,
  oreOchre: 0x765446,
  // Weathered heavy foundry concrete & refractory brick
  concreteLight: 0xaab2bc,
  concreteMid: 0x868f9a,
  concreteDark: 0x626b78,
  refractoryDark: 0x3a2e30,
  // Heavy mill steel, blast-furnace shells, riveted trusses & oxidized iron
  steelDark: 0x2e3848,
  steelMid: 0x4d5b6e,
  steelLight: 0x768596,
  rustSteel: 0x8a503d,
  rustDark: 0x60382d,
  galvSteel: 0xaab6c4,
  hazardYellow: 0xe6a32e,
  craneOrange: 0xd95f30,
  // Foundry control glazing
  smokedGlass: 0x1a2d40,
  warmWindow: 0xf4bf68,
  // Dusk lighting accents (molten furnace yellow-white -> orange primary + restrained cyan jump/telemetry)
  moltenWhite: 0xfff0b8,
  moltenOrange: 0xff6a1a,
  furnaceBounce: 0x9e4b22,
  ashBasalt: 0x454952,
  compactedEarth: 0x35373d,
  ballastDark: 0x484b54,
  stainedConcrete: 0x5c5e63,
  haulDust: 0x6f6356,
  tyreRut: 0x2d2e33,
  cooledCrust: 0x2a272a,
  spoilHeap: 0x4e4642,
  sodiumAmber: 0xffa63a,
  sodiumWarm: 0xffc86e,
  cyanTelemetry: 0x38e4ff,
  beaconRed: 0xff2b38,
} as const;

/** Registers per-colour PBR roughness/metalness on `Harbour` for basalt, concrete, mill steel & glazing. */
export function registerKazanSurfaces(h: Harbour): void {
  const P = KAZAN_PALETTE;
  h.surface(P.basaltShadow, 0.95, 0.03);
  h.surface(P.basaltDark, 0.93, 0.03);
  h.surface(P.basaltMid, 0.91, 0.04);
  h.surface(P.basaltFace, 0.89, 0.04);
  h.surface(P.basaltCap, 0.88, 0.05);
  h.surface(P.oreOchre, 0.90, 0.08);
  h.surface(P.concreteLight, 0.85, 0.05);
  h.surface(P.concreteMid, 0.87, 0.05);
  h.surface(P.concreteDark, 0.89, 0.06);
  h.surface(P.refractoryDark, 0.92, 0.06);
  h.surface(P.steelDark, 0.44, 0.68);
  h.surface(P.steelMid, 0.46, 0.62);
  h.surface(P.steelLight, 0.40, 0.68);
  h.surface(P.rustSteel, 0.72, 0.34);
  h.surface(P.rustDark, 0.76, 0.30);
  h.surface(P.galvSteel, 0.36, 0.72);
  h.surface(P.hazardYellow, 0.60, 0.16);
  h.surface(P.craneOrange, 0.52, 0.38);
  h.surface(P.furnaceBounce, 0.62, 0.42);
  h.surface(P.ashBasalt, 0.94, 0.03);
  h.surface(P.compactedEarth, 0.95, 0.03);
  h.surface(P.ballastDark, 0.94, 0.04);
  h.surface(P.stainedConcrete, 0.88, 0.06);
  h.surface(P.haulDust, 0.95, 0.02);
  h.surface(P.tyreRut, 0.92, 0.04);
  h.surface(P.cooledCrust, 0.93, 0.08);
  h.surface(P.spoilHeap, 0.94, 0.04);
  h.surface(P.smokedGlass, 0.14, 0.48);
  h.surface(P.warmWindow, 0.22, 0.14);
}

/** Rolling Mill Furnace Hall Z span along `s0FoundryStraight` (strictly ahead of z=-105 start portal & clear of s2b at z=-225). */
export const KAZAN_FURNACE_HALL_Z = [-206, -124] as const;

/** Suspended molten ladle pour coordinates inside the Furnace Hall West side bay. */
export const KAZAN_LADLE_POS = [-13.8, 5.8, -166] as const;

/** Open-hearth furnace tap mouth coordinates inside the Furnace Hall East side bay. */
export const KAZAN_HEARTH_POS = [14.2, 3.2, -150] as const;

/** Five recessed ceiling exhaust fan stations inside `slagTunnel` (`tunnels[0]: u = 107..297 m`). */
export const KAZAN_TUNNEL_FAN_US = [128, 165, 202, 239, 276] as const;

/** Bespoke Twin Blast Furnace Towers #1 & #2 flanking S0 Foundry Yard + Cooling Stack #3 near S6. */
export const KAZAN_FURNACE_TOWERS: readonly {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly y0: number;
  readonly height: number;
  readonly yaw: number;
}[] = [
  { id: 'BF-01', x: -38, z: -124, y0: 0, height: 64, yaw: Math.PI * 0.5 },
  { id: 'BF-02', x: 42, z: -136, y0: 0, height: 62, yaw: -Math.PI * 0.5 },
  { id: 'STACK-03', x: 46, z: 24, y0: 0, height: 54, yaw: -Math.PI * 0.5 },
] as const;

/** Ore Crusher House & Screening Tower anchored outside S2a Crusher Switchback (y = +12.0 m). */
export const KAZAN_CRUSHER_POS = [368, 12.0, -530] as const;

/** Quarry Sump Pump Station & Floodlight Tower inside S5 Pit-Floor Hairpin (y = -8.0 m). */
export const KAZAN_SUMP_POS = [-284, -8.0, 412] as const;

/** Overhead Ore-Conveyor Hopper Path spanning between Blast Furnaces #1 & #2 ahead of the start portal (`z = -114, y = 14.4 m`). */
export const KAZAN_OVERHEAD_CONVEYOR_PATH: readonly (readonly [number, number, number])[] = [
  [-36, 14.4, -114],
  [-14, 14.4, -114],
  [14, 14.4, -114],
  [38, 14.4, -114],
] as const;

/** Secondary elevated Ore-Conveyor path running parallel to `conveyorJump` (strictly SE of 18 m landing apron). */
export const KAZAN_SLAG_CONVEYOR_PATH: readonly (readonly [number, number, number])[] = [
  [-48, 22.8, -124],
  [-154, 18.6, -30],
  [-264, 12.2, 62],
] as const;

/** Glowing molten Slag Canal polygon (`y = +0.4 m`) spanning ~60 m directly beneath `conveyorJump` jump arc. */
export const KAZAN_SLAG_CANAL_POLY: readonly (readonly [number, number])[] = [
  [-110, -24],
  [-160, -82],
  [-184, -92],
  [-226, -54],
  [-176, 4],
  [-146, 16],
] as const;

/** Distant East Harbour Basin water polygon (`y = -1.6 m`) framing the Ore Pier & Unloader Cranes. */
export const KAZAN_HARBOUR_WATER_POLY: readonly (readonly [number, number])[] = [
  [305, -240],
  [680, -240],
  [680, 460],
  [260, 460],
  [260, 120],
  [305, -40],
] as const;

export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Deterministic integer hash in [0, 1) for faceted volcanic quarry rock variation. */
export function kazanHash(a: number, b: number, c = 0): number {
  let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Checks that world XZ point `(x, z)` stays >= `margin` outside every compiled road edge ribbon. */
export function isClearOfAllEdges(route: NetworkRoute, x: number, z: number, margin: number): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i += 2) {
      const half = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i])) + margin;
      if (Math.hypot(e.px[i] - x, e.pz[i] - z) < half) return false;
    }
  }
  return true;
}

/** Dense 3D frames along `slagTunnel` authored tunnel interval (`u = 107..297 m`) for lighting verification. */
export function kazanSlagTunnelFrames(route: NetworkRoute): PlanFrame[] {
  const tun = route.edgeById('slagTunnel');
  if (!tun) return [];
  const tDef = tun.definition.tunnels?.[0];
  const uStart = tDef ? Math.max(0, tDef.startU) : 107;
  const uEnd = tDef ? Math.min(tun.length, tDef.endU) : 297;
  const frames: PlanFrame[] = [];
  for (let u = uStart; u <= uEnd; u += 4) {
    frames.push(edgeFrame(tun, Math.min(uEnd, u), 0.56, 0.56));
  }
  return frames;
}
