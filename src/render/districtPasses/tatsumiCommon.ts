// Shared Node-safe visual palette, PBR finishes, landmark anchors, and 3D clearance helpers
// for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';

/** Golden-hour Tokyo Bay expressway, concrete soundwall, LNG white-steel & early-neon PA palette. */
export const TATSUMI_PALETTE = {
  // Architectural expressway concrete, seawall coping & tube vent towers
  concreteLight: 0xd8cfc2,
  concreteMid: 0xb2a99c,
  concreteDark: 0x6f6a64,
  seawallStone: 0x8e877c,
  trenchConcrete: 0x7e7a73,
  // Bridge steel, refinery truss & Wangan highway gantry framing
  steelWhite: 0xaeb6be,
  steelSilver: 0x9aa5b0,
  steelSlate: 0x3b4859,
  steelDeep: 0x222c38,
  steelDark: 0x1a222c,
  // LNG terminal spheres & industrial pipes
  lngWhite: 0xece9e1,
  lngStripe: 0xe88b2e,
  refineryRust: 0x9c4c34,
  // Tatsumi PA deck, warm sodium canopies & early-neon accents
  paAsphalt: 0x343a44,
  paCanopy: 0x283444,
  paFascia: 0x182534,
  amberGold: 0xffbe46,
  sodiumWarm: 0xffcf74,
  tealCyan: 0x32e8f4,
  etcPurple: 0x7858ff,
  etcGreen: 0x2ee89a,
  beaconRed: 0xff4656,
  // Bay vessels & coastal details
  hullNavy: 0x20324a,
  hullWhite: 0xe8ecee,
  hullOrange: 0xe86434,
  glassBlue: 0x6098b4,
  // Display car-meet paints at Tatsumi PA
  carRed: 0xd93842,
  carCyan: 0x28c8dc,
  carGold: 0xe8a832,
  carPearl: 0xe8e4da,
  carMidnight: 0x223052,
} as const;

/** Registers per-colour PBR roughness & metalness finishes on `Harbour`. */
export function registerTatsumiSurfaces(h: Harbour): void {
  const P = TATSUMI_PALETTE;
  h.surface(P.glassBlue, 0.12, 0.48);
  h.surface(P.steelWhite, 0.56, 0.38);
  h.surface(P.steelSilver, 0.36, 0.72);
  h.surface(P.steelSlate, 0.42, 0.65);
  h.surface(P.steelDeep, 0.46, 0.58);
  h.surface(P.steelDark, 0.50, 0.52);
  h.surface(P.lngWhite, 0.32, 0.35);
  h.surface(P.lngStripe, 0.38, 0.25);
  h.surface(P.refineryRust, 0.72, 0.35);
  h.surface(P.concreteLight, 0.86, 0.03);
  h.surface(P.concreteMid, 0.88, 0.03);
  h.surface(P.concreteDark, 0.90, 0.04);
  h.surface(P.seawallStone, 0.88, 0.03);
  h.surface(P.trenchConcrete, 0.90, 0.04);
  h.surface(P.paAsphalt, 0.82, 0.05);
  h.surface(P.paCanopy, 0.42, 0.58);
  h.surface(P.amberGold, 0.22, 0.30);
  h.surface(P.sodiumWarm, 0.20, 0.25);
  h.surface(P.tealCyan, 0.20, 0.35);
  h.surface(P.etcPurple, 0.25, 0.35);
  h.surface(P.etcGreen, 0.22, 0.35);
  h.surface(P.carRed, 0.24, 0.58);
  h.surface(P.carCyan, 0.24, 0.58);
  h.surface(P.carGold, 0.26, 0.55);
  h.surface(P.carPearl, 0.22, 0.52);
  h.surface(P.carMidnight, 0.22, 0.62);
}

/** Three.js Y-rotation heading aligned with unit forward `(tx, tz)`. */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Computes the anchor pose for the Bay LNG Spheres & Twin Refinery Gate down the S2 jump landing sightline. */
export function tatsumiRefineryAnchor(route: NetworkRoute): { x: number; z: number; tx: number; tz: number; yaw: number } {
  const s2 = route.edgeById('s2BayHop');
  if (!s2) return { x: -410, z: -20, tx: -0.92, tz: 0.38, yaw: headingOf(-0.92, 0.38) };
  // Project straight down the S2 hop landing axis (`u = 280` on the straight ramp before the R=95 right sweeper)
  // and offset 42 m to the outer left (-rx, -rz = South) so the compound frames the jump vista cleanly clear of S3.
  const f = edgeFrame(s2, 280, 0, 0);
  const reach = 122;
  const outerLeft = -42;
  return {
    x: f.x + f.tx * reach + f.rx * outerLeft,
    z: f.z + f.tz * reach + f.rz * outerLeft,
    tx: f.tx,
    tz: f.tz,
    yaw: headingOf(f.tx, f.tz),
  };
}

/** Computes the anchor pose for the Tatsumi PA car-meet deck along the outer north side of `paBypass`. */
export function tatsumiPaDeckAnchor(route: NetworkRoute): { x: number; z: number; tx: number; tz: number; rx: number; rz: number; yaw: number } {
  const pa = route.edgeById('paBypass');
  if (!pa) return { x: -320, z: 196, tx: 1, tz: 0, rx: 0, rz: 1, yaw: Math.PI * 0.5 };
  const f = edgeFrame(pa, pa.length * 0.5, 0.56, 0.56);
  // Left side (`-rx, -rz`) faces NORTH/outward away from `tollExpress`
  const lat = -(f.leftOuter + 14.5);
  return {
    x: f.x + f.rx * lat,
    z: f.z + f.rz * lat,
    tx: f.tx,
    tz: f.tz,
    rx: f.rx,
    rz: f.rz,
    yaw: headingOf(f.tx, f.tz),
  };
}

/** Computes the anchor pose for the ETC Toll Plaza Canopy spanning `tollExpress`. */
export function tatsumiTollCanopyAnchor(route: NetworkRoute) {
  const toll = route.edgeById('tollExpress');
  if (!toll) return null;
  const f = edgeFrame(toll, toll.length * 0.5, 0.56, 0.56);
  return {
    x: f.x,
    y: f.y,
    z: f.z,
    tx: f.tx,
    tz: f.tz,
    rx: f.rx,
    rz: f.rz,
    leftOuter: f.leftOuter,
    rightOuter: f.rightOuter,
    yaw: headingOf(f.tx, f.tz),
  };
}

/**
 * Checks 3D clearance of world point `(x, y, z)` against every compiled road ribbon on Tatsumi Wangan Loop.
 */
export function isClearOfTatsumiRoads(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  margin = 2.0,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]) + margin;
      const ro = Math.abs(e.rightRibbonOffsets[i]) + margin;
      if (lat > -lo && lat < ro) {
        const roadY = 0.5 * (e.py[i] + e.py[i + 1]);
        if (y >= roadY - 1.5 && y <= roadY + 7.5) return false;
      }
    }
  }
  return true;
}
