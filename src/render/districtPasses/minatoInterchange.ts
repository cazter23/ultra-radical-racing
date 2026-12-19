// M0–M2 District Pass for Course 3 ("Minato Freight & Interchange"):
// - S0 Minato Customs Inspection Bays & Start/Finish Freight Portal
// - 3-Tier Central Concrete Interchange (0 / +9 / +18 m) sculpted box girders, straddle portals & flared T-piers
// - Clean >= 7.8 m headroom framing over S0 (zero vertices intruding into any road envelope)
// Visual only, Node-safe, baked into shared Minato Harbour mesh + CityBatches.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfRoadEnvelope,
  MINATO_HUB_Z,
  MINATO_PALETTE as P,
  minatoWaterClearance,
} from './minatoCommon';

/** Emits S0 Customs Inspection Bays (West of S0) & Start/Finish Freight Portal ahead of startS = 10. */
function addCustomsStraightAndPortal(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s0 = route.edgeById('s0CustomsStraight');
  if (!s0) return;

  // 1. Sunlit Steel Freight Portal spanning S0 at z = -54 (44 m ahead of startS = 10, framing the 3-tier interchange ahead)
  const portalZ = -54;
  const halfSpan = 10.4; // outside ±8.4 m barriers with generous margin
  const clearY = 8.4; // >= 7.8 m headroom
  h.at(0, portalZ, 0); // local +Z points South (+Z), directly facing approaching northbound cars on S0!
  for (const side of [-1, 1]) {
    const px = side * halfSpan;
    h.box(px, 0.7, 0, 2.2, 1.8, 2.6, P.concreteMid);
    h.box(px, clearY * 0.5 + 0.7, 0, 1.3, clearY + 1.4, 1.5, P.steelDark);
    h.box(px, clearY + 1.3, 0, 1.7, 0.6, 1.8, P.craneRed);
    // Eye-level yellow/black harbour clearance stripe facing approaching cars
    h.panel(px, 2.4, 0.8, 1.25, 1.6, 'HAZARD_BAND', 0xffffff, 0);
  }
  // Overhead steel space-frame girder + painted MINATO_START banner
  h.box(0, clearY + 1.0, 0, halfSpan * 2 + 1.6, 1.35, 1.35, P.steelDark);
  h.box(0, clearY + 1.78, 0, halfSpan * 2 + 2.0, 0.28, 1.6, P.craneRed);
  h.box(0, clearY + 0.95, 0.72, 11.4, 2.25, 0.24, P.steelMid);
  h.panel(0, clearY + 0.95, 0.88, 11.0, 2.05, 'MINATO_START', 0xffffff, 0);
  // Subtle functional gantry clearance beacons (restrained for daylight clarity, helpful at night)
  const nightMix = Math.min(1, RENDER.nightGlow);
  if (nightMix > 0.15) {
    for (const sx of [-5.2, 0, 5.2]) {
      batches.glow.push({
        x: sx, y: clearY + 0.12, z: portalZ + 0.5, yaw: 0,
        sx: 0.7, sy: 0.14, sz: 0.25, color: glow(P.warmLit, 1.05 * nightMix),
      });
    }
  }

  // 2. Minato Customs Inspection Bays lining West flank of S0 (x = -30, z = -54..-8, clear of S2b overhead!)
  const bayCx = -30;
  const bayCz = -32;
  if (isClearOfRoadEnvelope(route, bayCx, bayCz, 0, 13, 12.0)) {
    h.at(bayCx, bayCz, 0);
    // Concrete inspection apron slab
    h.box(5.0, 0.06, 0, 24.0, 0.42, 48.0, P.apronGrey);
    // Main customs warehouse & elevated port-authority inspection mezzanine
    h.box(-3.0, 4.4, 0, 13.0, 9.0, 44.0, P.concreteLight);
    h.box(-3.0, 9.15, 0, 14.2, 0.6, 45.2, P.steelDark);
    h.box(-3.0, 8.3, 0, 13.4, 0.7, 44.4, P.cargoCobalt);
    // Cantilevered daylight rain canopy over truck inspection bays facing S0 (+localX)
    h.box(6.8, 5.6, 0, 7.2, 0.45, 42.0, P.galvanized);
    h.box(10.3, 5.6, 0, 0.35, 0.75, 42.4, P.safetyYellow);
    for (let bz = -16; bz <= 16; bz += 16) {
      h.box(9.6, 2.8, bz, 0.55, 5.6, 0.55, P.steelDark);
      h.box(9.6, 0.6, bz, 0.9, 1.2, 0.9, P.safetyYellow);
    }
    for (const z of [-20, 20]) {
      h.box(-3, 5.74, z * 1.105, 10.82, 2.08, 0.25, P.vtsGlass);
      for (let x = -8; x <= 2; x += 2) h.box(x, 5.74, z * 1.113, 0.18, 2.38, 0.23, P.steelDark);
      h.beam([3.68, 7, z], [10.24, 5.71, z], 0.2, P.steelMid);
    }
    for (let z = 8; z <= 18; z += 2) h.box(3.72, 11.2, z, 0.18, 2.12, 0.15, P.steelDark);
    for (const z of [-12, 0]) {
      h.box(12, 0.3, z, 9, 0.06, 0.22, P.safetyYellow);
      h.box(6, 1.68, z, 2.3, 2.94, 2.44, P.concreteLight);
      h.box(6, 2.35, z, 2.4, 1.36, 2.56, P.vtsGlass);
      h.box(6, 3.22, z, 2.83, 0.24, 2.94, P.cargoCobalt);
    }
    // Corrugated loading bay shutters & crisp CUSTOMS_BAY header signage facing East (+X toward S0)
    const bayStep = low ? 18 : 12;
    for (let bz = -15; bz <= 15; bz += bayStep) {
      h.panel(3.56, 2.55, bz, 6.2, 4.7, 'SHUTTER_PORT', 0xffffff, Math.PI * 0.5);
      h.box(3.7, 5.1, bz, 0.5, 0.25, 6.6, P.steelDark);
    }
    h.box(3.7, 7.2, 0, 0.35, 2.35, 14.4, P.steelDark);
    h.panel(3.92, 7.2, 0, 13.8, 2.15, 'CUSTOMS_BAY', 0xffffff, Math.PI * 0.5);
    // Glazed 2nd-floor customs control room at South end of warehouse
    h.box(-1.5, 11.2, 13, 10.0, 3.6, 14.0, P.concreteBright);
    h.box(3.58, 11.2, 13, 0.16, 1.9, 11.5, P.vtsGlass);
    h.box(-1.5, 13.2, 13, 11.2, 0.4, 15.2, P.steelMid);
  }
}

/**
 * Emits the signature 3-Tier Central Concrete Interchange (0 / +9 / +18 m at `(0, MINATO_HUB_Z)`):
 * massive double-level straddle portal piers standing cleanly outside S0 (`x = ±13.6 m`),
 * haunched concrete box-girder collars tucked strictly inside the deck soffit band (`>= 7.85 m`
 * headroom over S0 and `>= 16.85 m` under the top deck), and flared concrete T-piers along all
 * elevated viaduct approaches.
 */
function addThreeTierInterchange(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Monumental 3-Tier Central Straddle Portal Frames spanning S0 at z = MINATO_HUB_Z (-156.68)
  // S0 spans x in [-8.4, +8.4]; straddle columns stand at x = ±14.2 m (fully clear of S0 barriers!)
  // and crossheads stay strictly inside [7.88..8.05] (under +9 m S2a) and [16.88..17.05] (under +18 m S2b/S2c).
  const hubFramesZ = [MINATO_HUB_Z - 14.5, MINATO_HUB_Z + 14.5] as const;
  for (const fz of hubFramesZ) {
    for (const side of [-1, 1]) {
      const px = side * 14.2;
      // Check against all elevated roads so we never intrude on S2a/S2b/S2c decks
      const midClear = isClearOfRoadEnvelope(route, px, fz, 0, 8.2, 1.6, 7.8);
      if (midClear) {
        h.at(px, fz, 0);
        // Heavy chamfered concrete pedestal footing + fluted column up to mid-deck soffit
        h.box(0, 0.9, 0, 3.6, 2.2, 4.2, P.concreteDark);
        h.box(0, 4.5, 0, 2.5, 6.8, 2.9, P.concreteLight);
        h.box(0, 4.5, 0, 2.75, 6.4, 1.1, P.concreteBright);
        h.box(0, 7.55, 0, 3.4, 0.9, 3.6, P.concreteMid);
        // Eye-level yellow/black clearance hazard stripe facing approaching S0 drivers (+Z)
        h.panel(0, 2.4, 1.5, 2.2, 1.35, 'HAZARD_BAND', 0xffffff, 0);
      }
      // Upper-tier portal leg rising from ground/mid-collar up to +18 m soffit if clear of S2a
      const topClear = isClearOfRoadEnvelope(route, px, fz, 0, 17.0, 1.8, 7.8);
      if (topClear) {
        h.at(px, fz, 0);
        h.box(0, 12.6, 0, 2.2, 8.8, 2.5, P.concreteLight);
        h.box(0, 16.55, 0, 3.2, 0.9, 3.4, P.concreteMid);
      }
    }
  }

  // Sculpted concrete crosshead haunches directly beneath S2a (+9 m) and S2b (+18 m) decks at the hub
  const s2a = route.edgeById('s2aInterchangeMid');
  const s2b = route.edgeById('s2bHelicalClimb');
  if (s2a) {
    const f = edgeFrame(s2a, s2a.length - 2, 0, 0);
    const yaw = headingOf(f.tx, f.tz);
    h.at(0, MINATO_HUB_Z, yaw);
    // Clean soffit collar at y = 7.90..8.12 m (>= 7.85 m headroom above S0 y = 0!)
    for (const x of [-6.4, -3.2, 0, 3.2, 6.4]) {
      h.box(x, 7.87, 0, 0.38, 0.14, 25.9, P.steelMid);
      h.box(x, 7.82, 0, 0.76, 0.06, 25.9, P.steelDark);
    }
    h.box(0, 7.98, 0, 14.8, 0.22, 26.0, P.concreteMid);
    h.box(0, 8.18, 0, 13.6, 0.25, 24.0, P.concreteDark);
  }
  if (s2b) {
    const f = edgeFrame(s2b, s2b.length - 2, 0, 0);
    const yaw = headingOf(f.tx, f.tz);
    h.at(0, MINATO_HUB_Z, yaw);
    // Clean upper soffit collar at y = 16.92..17.15 m (>= 7.85 m headroom above S2a y = 9 m!)
    h.box(0, 17.0, 0, 14.8, 0.22, 26.0, P.concreteMid);
    h.box(0, 17.2, 0, 13.6, 0.25, 24.0, P.concreteDark);
  }

  // 2. Sculpted Flared Concrete T-Piers & Box-Girder Ribs along all elevated viaducts
  const elevatedEdges = [
    's1EastBerthRamp',
    's2aInterchangeMid',
    's2bHelicalClimb',
    's2cUpperCollector',
    'portFlyover',
    'portRailYard',
    's4aDrydockDescent',
  ] as const;

  const pierSpacing = low ? 42 : 30;
  for (const id of elevatedEdges) {
    const e: CompiledEdge | undefined = route.edgeById(id);
    if (!e) continue;
    for (let u = 20; u < e.length - 16; u += pierSpacing) {
      const f = edgeFrame(e, u, 0, 0);
      if (f.y < 4.2) continue;
      const topY = f.y - 1.05; // strictly beneath 1.0 m deck slab
      if (topY < 3.0) continue;
      // Verify the central pier stem clears every lower crossing road (e.g., S0, S6b, S2a) and water
      if (!isClearOfRoadEnvelope(route, f.x, f.z, -0.5, topY - 0.1, 2.8, 7.8)) continue;
      if (minatoWaterClearance(route, f.x, f.z) < 2.0) continue;

      const prof = e.profileAt(u);
      const capW = Math.min(13.0, prof.leftWidth + prof.rightWidth - 1.2);
      const yaw = headingOf(f.tx, f.tz);
      h.at(f.x, f.z, yaw);

      // Grounded concrete plinth base
      h.box(0, 0.45, 0, 4.4, 1.3, 3.4, P.concreteDark);
      // Chamfered main concrete pier stem
      const stemH = Math.max(1.5, topY - 1.4);
      h.box(0, 0.9 + stemH * 0.5, 0, 2.5, stemH, 2.3, P.concreteLight);
      h.box(0, 0.9 + stemH * 0.5, 0, 2.7, stemH - 0.4, 0.9, P.concreteBright);
      // Flared T-pier haunched arms & concrete crosshead cap supporting the box girder
      h.box(0, topY - 0.42, 0, capW, 0.85, 2.2, P.concreteMid);
      if (!low) {
        h.cylinder(1.16, topY / 2, 1.25, 0.24, topY, P.steelMid);
        for (let y = 2.4; y < topY - 1.2; y += 2.8) {
          h.box(0, y, 0, 2.57, 0.09, 2.36, P.concreteMid);
          h.box(1.16, y, 1.22, 0.36, 0.14, 0.38, P.steelDark);
        }
      }
      if (topY > 6.5) {
        h.beam([-1.1, topY - 2.6, 0], [-capW * 0.44, topY - 0.45, 0], 0.95, P.concreteLight, 1.8);
        h.beam([1.1, topY - 2.6, 0], [capW * 0.44, topY - 0.45, 0], 0.95, P.concreteLight, 1.8);
      }
      // Subtle steel bridge-bearing pads between cap and deck soffit
      for (const sx of [-capW * 0.32, capW * 0.32]) {
        h.box(sx, topY + 0.04, 0, 0.9, 0.14, 1.1, P.steelDark);
      }
    }
  }

  // 3. Restrained warm sodium under-deck safety lights on the 3-tier hub (night/dusk legibility)
  const nightMix = Math.min(1, RENDER.nightGlow);
  if (nightMix > 0.15) {
    for (const dx of [-5.5, 5.5]) {
      batches.glow.push({
        x: dx, y: 7.86, z: MINATO_HUB_Z, yaw: 0,
        sx: 0.9, sy: 0.1, sz: 0.9, color: glow(P.warmLit, 0.95 * nightMix),
      });
    }
  }
}

/**
 * Emits M0–M2 static interchange structures, Customs bays, Start/Finish Freight Portal,
 * and 3-tier Central Concrete Interchange T-piers & haunches.
 */
export function emitMinatoInterchange(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addCustomsStraightAndPortal(h, batches, route, low);
  addThreeTierInterchange(h, batches, route, low);
}
