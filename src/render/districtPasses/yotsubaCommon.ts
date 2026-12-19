// Shared Node-safe visual palette, PBR finishes, landmark anchors, and 3D clearance helpers
// for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Golden-hour late-afternoon urban, brushed transit steel, limestone & damp-gold palette. */
export const YOTSUBA_PALETTE = {
  // Warm sunlit stone, plaster, terracotta & limestone (S0 concourse, S1 storefronts, S5 plaza, Clock Tower)
  limestoneWarm: 0xd9c4a0,
  limestoneLight: 0xe8d9be,
  limestoneMid: 0xb9a382,
  terracotta: 0xba694a,
  creamPlaster: 0xe6d6bc,
  // Slate-blue shadows & evening urban masonry
  slateShadow: 0x3b495c,
  slateDeep: 0x263140,
  charcoalTrim: 0x202733,
  // Brushed transit steel, concrete trench walls & coping
  steelLight: 0x9aa6b2,
  steelBrushed: 0x7b8794,
  steelDark: 0x2a333f,
  trenchConcrete: 0x86837c,
  trenchDark: 0x5c5b58,
  copingStone: 0xc2b7a1,
  // Commuter rail ballast, timber ties & steel rails
  ballast: 0x4b4642,
  sleeperWood: 0x3c322b,
  railSteel: 0xbac3cc,
  // Glazed concourse & elevated sky-deck glass
  concourseGlass: 0x7ca2b8,
  skyDeckGlass: 0x5f92ad,
  // Clock brass, banner cloth & golden-hour foliage
  clockGold: 0xf0b844,
  brassTrim: 0xc9963b,
  bannerCream: 0xf4e4c1,
  foliageOlive: 0x869848,
  // Storefront & transit lighting accents
  amberGlow: 0xffb347,
  warmWindow: 0xffd27a,
  tealAccent: 0x2ed8d8,
  coralSign: 0xff5a5f,
  emeraldShop: 0x269468,
  // Commuter train livery
  trainSteel: 0xc6cfd6,
  trainStripe: 0xe5a233,
  trainRoof: 0x626b75,
} as const;

/** Registers per-colour PBR roughness & metalness finishes on `Harbour`. */
export function registerYotsubaSurfaces(h: Harbour): void {
  const P = YOTSUBA_PALETTE;
  h.surface(P.concourseGlass, 0.12, 0.45);
  h.surface(P.skyDeckGlass, 0.14, 0.42);
  h.surface(P.steelLight, 0.36, 0.72);
  h.surface(P.steelBrushed, 0.38, 0.70);
  h.surface(P.steelDark, 0.44, 0.62);
  h.surface(P.railSteel, 0.30, 0.80);
  h.surface(P.trainSteel, 0.32, 0.68);
  h.surface(P.brassTrim, 0.28, 0.78);
  h.surface(P.clockGold, 0.24, 0.65);
  h.surface(P.limestoneWarm, 0.85, 0.03);
  h.surface(P.limestoneLight, 0.84, 0.03);
  h.surface(P.limestoneMid, 0.87, 0.04);
  h.surface(P.terracotta, 0.84, 0.04);
  h.surface(P.creamPlaster, 0.86, 0.03);
  h.surface(P.slateShadow, 0.86, 0.05);
  h.surface(P.slateDeep, 0.88, 0.05);
  h.surface(P.trenchConcrete, 0.88, 0.04);
  h.surface(P.trenchDark, 0.90, 0.04);
  h.surface(P.copingStone, 0.84, 0.03);
  h.surface(P.ballast, 0.95, 0.01);
  h.surface(P.foliageOlive, 0.90, 0.02);
  h.surface(P.warmWindow, 0.22, 0.15);
}

/** 62 m Yotsuba Clock Tower world position (`broadcastSpire` proxy replaced by bespoke clock campanile). */
export const YOTSUBA_CLOCK_TOWER_POS = [191.56715092134664, 0, 136.30247981696442] as const;

/** Dual commuter rail lateral offsets (+right of `trenchLower`). */
export const YOTSUBA_TRENCH_TRACK_LATS = [9.6, 14.2] as const;

/** `trenchLower` u-interval carrying the sunken dual-track metro corridor. */
export const YOTSUBA_TRENCH_U_RANGE = [24, 208] as const;

/** `s0Concourse` Z span for the vaulted Glass Concourse shed. */
export const YOTSUBA_CONCOURSE_ZS = [-168, -148, -128, -108, -64, -44, -24] as const;

/** `s0Concourse` hanging concourse banner Z positions (pairs at x = +-10.4 m, well clear of +-8.4 m barriers). */
export const YOTSUBA_BANNER_ZS = [-152, -122, -62, -34] as const;

/** Anchored Golden Skybridge position on `s4OverpassJump` plateau (`y = +7.24 m`, before jump crest `u = 304`). */
export const YOTSUBA_SKYBRIDGE_U = 160;

/** Station departure ticker anchor points (all verified clear of car & camera paths). */
export const YOTSUBA_TICKER_SPOTS = [
  { x: 0, y: 8.65, z: -124, yaw: Math.PI, w: 7.4, h: 1.05 }, // Inside S0 Glass Concourse
  { x: 250.9, y: 6.3, z: -86.2, yaw: 0, w: 6.2, h: 0.95 }, // Overwritten dynamically with edgeFrame if needed
] as const;

/** Deterministic hash in `[0, 1)` local to Yotsuba visuals. */
export function yotsubaHash(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Three.js Y-rotation heading aligned with unit forward `(tx, tz)`. */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/**
 * Checks 3D clearance of world point `(x, y, z)` against every compiled road ribbon on Yotsuba Metro.
 * Vertical band filtering respects the S2 3D-stacked split and S4/S1 crossing so structures under
 * `arcadeUpper` (`+4.5 m`) or `s4OverpassJump` (`+7.3 m`) stay valid while never entering any deck.
 */
export function isClearOfYotsubaRoads(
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

/** Samples the sunken commuter rail bed polyline offset laterally from `trenchLower`. */
export function sampleTrenchRailPath(
  route: NetworkRoute,
  lateralOffset: number,
  reverse = false,
): [number, number, number][] {
  const trench = route.edgeById('trenchLower');
  if (!trench) return [];
  const [u0, u1] = YOTSUBA_TRENCH_U_RANGE;
  const pts: [number, number, number][] = [];
  const count = 32;
  for (let i = 0; i <= count; i++) {
    const frac = i / count;
    const u = reverse ? u1 - (u1 - u0) * frac : u0 + (u1 - u0) * frac;
    const f = edgeFrame(trench, u, 0.56, 0.56);
    pts.push([f.x + f.rx * lateralOffset, f.y + 0.16, f.z + f.rz * lateralOffset]);
  }
  return pts;
}
