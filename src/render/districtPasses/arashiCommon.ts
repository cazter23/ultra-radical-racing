// Shared Node-safe visual palette, PBR finishes, water polygons, landmark anchors, and road/water
// clearance helpers for Arashi Dam & Canyon (`c4-arashi-dam`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame, polygonSignedDistance, type PlanFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Dusk twilight volcanic-gorge, weathered concrete arch dam, warm sodium & restrained cyan palette. */
export const ARASHI_PALETTE = {
  // Volcanic canyon basalt & cliff rock ramp (legible faceted planes in Dusk, Daylight, Golden Hour & Night)
  basaltShadow: 0x1e2433,
  basaltDark: 0x2b3244,
  basaltMid: 0x3f475b,
  basaltFace: 0x565e72,
  basaltCap: 0x6c7385,
  lichenRock: 0x45534a,
  // Weathered hydroelectric concrete & water-stained dam masonry
  damConcrete: 0xaab0b8,
  damConcreteMid: 0x868d96,
  damConcreteDark: 0x5d646e,
  damStain: 0x464d57,
  // Industrial spillway steel, suspension cables & relay mast lattice
  steelDark: 0x232c38,
  steelMid: 0x425060,
  spillwaySteel: 0x354656,
  cableSteel: 0x9aa8b8,
  mastSteel: 0xc2ccd6,
  hazardYellow: 0xd99b2a,
  // Powerhouse & substation architecture
  turbineWall: 0x737b86,
  turbineTrim: 0x323b48,
  smokedGlass: 0x1d3347,
  warmWindow: 0xf4c472,
  // Dusk lighting accents (warm amber sodium primary + restrained cyan hazard beacons)
  sodium: 0xffa63a,
  sodiumWarm: 0xffc66e,
  cyanHazard: 0x2ae8ff,
  beaconRed: 0xff2c3d,
} as const;

/**
 * Registers per-colour PBR roughness/metalness values on `Harbour` so volcanic rock, weathered
 * hydro concrete, painted steel gates, galvanized lattice, and glazing render accurately.
 */
export function registerArashiSurfaces(h: Harbour): void {
  const P = ARASHI_PALETTE;
  h.surface(P.basaltShadow, 0.95, 0.02);
  h.surface(P.basaltDark, 0.93, 0.02);
  h.surface(P.basaltMid, 0.91, 0.03);
  h.surface(P.basaltFace, 0.89, 0.03);
  h.surface(P.basaltCap, 0.88, 0.04);
  h.surface(P.lichenRock, 0.92, 0.01);
  h.surface(P.damConcrete, 0.85, 0.04);
  h.surface(P.damConcreteMid, 0.87, 0.04);
  h.surface(P.damConcreteDark, 0.89, 0.04);
  h.surface(P.damStain, 0.90, 0.03);
  h.surface(P.turbineWall, 0.86, 0.05);
  h.surface(P.turbineTrim, 0.54, 0.42);
  h.surface(P.steelDark, 0.44, 0.62);
  h.surface(P.steelMid, 0.46, 0.56);
  h.surface(P.spillwaySteel, 0.40, 0.66);
  h.surface(P.cableSteel, 0.35, 0.72);
  h.surface(P.mastSteel, 0.38, 0.64);
  h.surface(P.hazardYellow, 0.62, 0.14);
  h.surface(P.smokedGlass, 0.14, 0.48);
  h.surface(P.warmWindow, 0.22, 0.14);
}

/** Four illuminated spillway bays along `s3DamCrest` staring straight down S0 Powerhouse straight. */
export const ARASHI_SPILLWAY_US = [92, 128, 164, 200] as const;

/** Four crest intake gate towers along the upstream (reservoir) flank of `s3DamCrest`. */
export const ARASHI_INTAKE_TOWER_US = [66, 128, 188, 246] as const;

/** Five recessed ceiling jet-fan stations inside `damTunnelWest` (`u = 14..223 m`). */
export const ARASHI_TUNNEL_FAN_US = [34, 76, 118, 160, 202] as const;

/** Gorge Suspension Footbridge anchor along `s1EastClimb` (`y = 0`, clear `11.5 m` overhead). */
export const ARASHI_FOOTBRIDGE_U = 152;

/** Bespoke 68 m Canyon Hydro Relay Mast & Substation anchor behind `s6aGorgeHairpin`. */
export const ARASHI_RELAY_MAST_POS = [-77.48, 4.0, 264.52] as const;

/** Dusk Aerial Cable-Car Ropeway span crossing high above S0/S1 gorge (`y = 35–38 m`). */
export const ARASHI_CABLEWAY_PATH: readonly (readonly [number, number, number])[] = [
  [-195, 38.0, -308],
  [-80, 35.2, -292],
  [25, 34.4, -278],
  [136, 37.8, -264],
] as const;

/** Upper Arashi Reservoir water elevation (4.0 m below the +24.0 m dam crest deck). */
export const ARASHI_UPPER_WATER_Y = 20.0;

/** Lower Gorge Tailrace River & Spillway Plunge Pool elevation (1.6 m below S0 valley floor). */
export const ARASHI_GORGE_WATER_Y = -1.6;

/**
 * Upper Arashi Reservoir polygon (`y = +20.0 m`) north of `s3DamCrest`.
 * Keeps `>= 5.5 m` horizontal clearance from all road barriers while tucking cleanly behind the dam batter.
 */
export const ARASHI_UPPER_RESERVOIR_POLY: readonly (readonly [number, number])[] = [
  [148, -468],
  [90, -457],
  [25, -456],
  [-40, -464],
  [-128, -482],
  [-180, -530],
  [-240, -690],
  [-140, -830],
  [80, -850],
  [200, -765],
  [184, -565],
] as const;

/**
 * Lower Gorge Tailrace River & Spillway Plunge Pool polygon (`y = -1.6 m`).
 * Stays `>= 8 m` clear of all ground-level roads (`y < 6.5 m`) while passing cleanly beneath
 * `s5SpillwayJump` (`y >= 8.5 m`) so the climax jump flies over illuminated canyon water.
 */
export const ARASHI_GORGE_RIVER_POLY: readonly (readonly [number, number])[] = [
  [-135, -438],
  [-30, -424],
  [68, -418],
  [90, -396],
  [50, -372],
  [-24, -342],
  [-74, -260],
  [-92, -110],
  [-142, 22],
  [-254, 96],
  [-326, 154],
  [-392, 114],
  [-312, 12],
  [-222, -110],
  [-188, -265],
  [-176, -395],
] as const;

/** Deterministic local hash in [0, 1) — never touches shared city RNG streams. */
export function arashiHash(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Plan heading (THREE rotation.y convention: local +Z = (sin yaw, cos yaw)). */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Signed distance outside a closed XZ polygon (> 0 outside, < 0 inside). */
export function polyClearance(poly: readonly (readonly [number, number])[], x: number, z: number): number {
  const xs = new Float64Array(poly.length);
  const zs = new Float64Array(poly.length);
  for (let i = 0; i < poly.length; i++) {
    xs[i] = poly[i][0];
    zs[i] = poly[i][1];
  }
  return polygonSignedDistance(xs, zs, x, z);
}

/** Checks whether `(x, z)` maintains at least `margin` metres outside every compiled road ribbon/barrier. */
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

/** True 3D tunnel frames for `damTunnelWest` covered rock-bored section (`u = 14..len-14`). */
export function arashiTunnelWestFrames(route: NetworkRoute): PlanFrame[] {
  const edge = route.edgeById('damTunnelWest');
  if (!edge) return [];
  const t = edge.definition.tunnels?.[0];
  const u0 = t ? Math.max(0, t.startU) : 14;
  const u1 = t ? Math.min(edge.length, t.endU) : edge.length - 14;
  const count = Math.max(3, Math.ceil((u1 - u0) / 4) + 1);
  const frames: PlanFrame[] = [];
  for (let k = 0; k < count; k++) {
    const u = u0 + ((u1 - u0) * k) / (count - 1);
    frames.push(edgeFrame(edge, u, 0.56, 0.56));
  }
  return frames;
}
