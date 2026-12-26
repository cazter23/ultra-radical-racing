// Shared Node-safe visual palette, PBR finishes, sculpted landform helpers, and road/water safety
// helpers for Kurogane Ridge district passes.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { polygonSignedDistance } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

export const KUROGANE_PALETTE = {
  // Multi-value volcanic basalt & coastal rock ramp (legible planes at Night & Daylight)
  basaltShadow: 0x202a36,
  basaltDark: 0x2c3846,
  basaltMid: 0x3f4e60,
  basaltFace: 0x546476,
  basaltCap: 0x677788,
  mossRock: 0x3b5244,
  cedarDeep: 0x183224,
  cedarMid: 0x244733,
  cedarShadow: 0x102319,
  cedarBark: 0x382820,
  rockMeshSteel: 0x5d6772,
  mirrorOrange: 0xe66a22,
  cloudSilver: 0x9cb4c8,
  cloudMist: 0xbcd0df,
  fishingHull: 0x26384a,
  fishingDeck: 0xd6d2c8,
  forestSoil: 0x3b352c,
  leafLitter: 0x4e4234,
  fernGreen: 0x2d5434,
  fernBright: 0x456e3e,
  gravelGrey: 0x6c737c,
  shingleSand: 0x8f8878,
  culvertWater: 0x2b4e5a,
  // Engineered concrete & structural steel
  concrete: 0xbac4d0,
  concreteMid: 0x8f9ba8,
  concreteDark: 0x677382,
  steelDark: 0x263342,
  steelMid: 0x4b5c6e,
  cableSteel: 0x9ab2c8,
  spireDark: 0x162230,
  spireSilver: 0xd6e1ec,
  // Coastal village & promenade architectural materials
  cedar: 0x9a6b44,
  cedarDark: 0x69472c,
  cedarLight: 0xb88659,
  slateRoof: 0x2e3b4a,
  tileRoof: 0x424e5d,
  terracotta: 0xa6503a,
  terracottaDark: 0x7c392a,
  coastalTeal: 0x2b6e7b,
  coastalNavy: 0x1d344a,
  brass: 0xc89d58,
  bronze: 0x866542,
  awningCream: 0xeae4d6,
  plasterLight: 0xdadfd8,
  plasterWarm: 0xcab89e,
  plasterSand: 0xbba488,
  plasterSage: 0x99a99d,
  plasterCream: 0xe4ddd0,
  shutterMetal: 0x667483,
  smokedGlass: 0x1e384b,
  curtainGlass: 0x26546e,
  balconyGlass: 0x6d9eb2,
  windowFrame: 0x232d38,
  warmLobby: 0xf4c77e,
  warmWindow: 0xecc17a,
  coolWindow: 0xc5ddec,
  foliageLight: 0x4f7852,
  // Controlled infrastructure & hospitality accents
  cyan: 0x00e8ff,
  amber: 0xff9a28,
  magenta: 0xff36c6,
  crimson: 0xf52339,
  lime: 0xbaff19,
} as const;

/**
 * Registers distinct PBR roughness/metalness values on `Harbour` so basalt rock, concrete,
 * plaster, cedar, steel, and smoked glazing render with authentic material response.
 */
export function registerKuroganeSurfaces(h: Harbour): void {
  const P = KUROGANE_PALETTE;
  h.surface(P.basaltShadow, 0.94, 0.02);
  h.surface(P.basaltDark, 0.92, 0.02);
  h.surface(P.basaltMid, 0.90, 0.03);
  h.surface(P.basaltFace, 0.88, 0.03);
  h.surface(P.basaltCap, 0.87, 0.04);
  h.surface(P.mossRock, 0.92, 0.01);
  h.surface(P.cedarDeep, 0.90, 0.02);
  h.surface(P.cedarMid, 0.88, 0.02);
  h.surface(P.cedarShadow, 0.92, 0.02);
  h.surface(P.cedarBark, 0.92, 0.02);
  h.surface(P.rockMeshSteel, 0.48, 0.65);
  h.surface(P.mirrorOrange, 0.42, 0.12);
  h.surface(P.cloudSilver, 0.96, 0.0);
  h.surface(P.cloudMist, 0.96, 0.0);
  h.surface(P.fishingHull, 0.72, 0.14);
  h.surface(P.fishingDeck, 0.82, 0.06);
  h.surface(P.forestSoil, 0.96, 0.01);
  h.surface(P.leafLitter, 0.95, 0.01);
  h.surface(P.fernGreen, 0.88, 0.01);
  h.surface(P.fernBright, 0.86, 0.01);
  h.surface(P.gravelGrey, 0.92, 0.03);
  h.surface(P.shingleSand, 0.93, 0.02);
  h.surface(P.culvertWater, 0.22, 0.15);
  h.surface(P.foliageLight, 0.86, 0.01);
  h.surface(P.concrete, 0.84, 0.04);
  h.surface(P.concreteMid, 0.86, 0.04);
  h.surface(P.concreteDark, 0.88, 0.04);
  h.surface(P.plasterLight, 0.88, 0.02);
  h.surface(P.plasterWarm, 0.88, 0.02);
  h.surface(P.plasterSand, 0.89, 0.02);
  h.surface(P.plasterSage, 0.88, 0.02);
  h.surface(P.plasterCream, 0.87, 0.02);
  h.surface(P.awningCream, 0.85, 0.01);
  h.surface(P.terracotta, 0.75, 0.05);
  h.surface(P.terracottaDark, 0.76, 0.05);
  h.surface(P.coastalTeal, 0.70, 0.08);
  h.surface(P.coastalNavy, 0.68, 0.12);
  h.surface(P.cedar, 0.80, 0.02);
  h.surface(P.cedarDark, 0.81, 0.02);
  h.surface(P.cedarLight, 0.79, 0.02);
  h.surface(P.slateRoof, 0.72, 0.08);
  h.surface(P.tileRoof, 0.74, 0.06);
  h.surface(P.shutterMetal, 0.56, 0.44);
  h.surface(P.steelDark, 0.44, 0.60);
  h.surface(P.steelMid, 0.46, 0.56);
  h.surface(P.cableSteel, 0.36, 0.72);
  h.surface(P.spireSilver, 0.34, 0.68);
  h.surface(P.brass, 0.30, 0.78);
  h.surface(P.bronze, 0.38, 0.68);
  h.surface(P.windowFrame, 0.48, 0.45);
  h.surface(P.smokedGlass, 0.14, 0.46);
  h.surface(P.curtainGlass, 0.15, 0.52);
  h.surface(P.balconyGlass, 0.18, 0.38);
  h.surface(P.warmLobby, 0.24, 0.15);
  h.surface(P.warmWindow, 0.24, 0.15);
  h.surface(P.coolWindow, 0.20, 0.25);
}

/** Deterministic local hash in [0, 1) — never touches shared city RNG streams. */
export function kuroganeHash(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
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

/** Signed distance outside Kurogane bay water polygon (> 0 = on land, < 0 = in water). */
export function kuroganeWaterClearance(route: NetworkRoute, x: number, z: number): number {
  const water = route.definition.waterfront?.water;
  if (!water) return 999;
  const xs = new Float64Array(water.map(p => p[0]));
  const zs = new Float64Array(water.map(p => p[1]));
  return polygonSignedDistance(xs, zs, x, z);
}
