// M0–M2 District Pass for Course 3 ("Minato Freight & Interchange"):
// - S0 Minato Customs Inspection Bays & Start/Finish Freight Portal
// - 3-Tier Central Concrete Interchange (0 / +9 / +18 m) sculpted box girders, straddle portals & flared T-piers
// - Clean >= 7.8 m headroom framing over S0 (zero vertices intruding into any road envelope)
// Visual only, Node-safe, baked into shared Minato Harbour mesh + CityBatches.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { CREWS } from '../../car/crews';
import { glow } from '../glow';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { RENDER } from '../renderConfig';
import { emitRoadsideStrip, isClearOfRouteEnvelope } from '../roadsideKit';
import {
  CARGO_COLORS,
  headingOf,
  isClearOfAllEdges,
  isClearOfRoadEnvelope,
  MINATO_HUB_Z,
  MINATO_PALETTE as P,
  minatoHash,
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
 * Dresses the bare concrete apron inside and around the 3-tier helical interchange with
 * working port infrastructure: striped staging pads, storage tank farms, RTG container blocks,
 * low port-operations sheds, and high-mast yard floodlights. Every element is clearance-checked
 * against all 3 tiers of road envelopes and harbour water.
 */
function addInterchangeInfield(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const clearPad = (x: number, z: number, halfW: number, halfD: number, height: number): boolean => {
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = x + sx * halfW;
        const pz = z + sz * halfD;
        if (minatoWaterClearance(route, px, pz) < 4.5) return false;
        if (!isClearOfRoadEnvelope(route, px, pz, -0.4, height, 3.0, 7.8)) return false;
      }
    }
    return true;
  };

  // 1. Port storage tank farms & bund walls in clear North/West interchange pockets
  const tankFarms: readonly [number, number, number][] = [
    [-98, -262, 0],
    [92, -268, 0],
    [-128, -96, Math.PI * 0.5],
    [-124, 48, 0],
  ];
  for (const [fx, fz, fyaw] of tankFarms) {
    if (!clearPad(fx, fz, 19, 14, 11.5)) continue;
    h.at(fx, fz, fyaw);
    // Concrete containment bund wall & pad
    h.box(0, 0.04, 0, 34, 0.36, 24, P.apronGrey);
    for (const s of [-1, 1]) {
      h.box(0, 0.65, s * 11.6, 34.4, 1.0, 0.65, P.concreteMid);
      h.box(s * 16.8, 0.65, 0, 0.65, 1.0, 23.6, P.concreteMid);
    }
    // 2x2 marine fuel/chemical storage tanks with colored hazard bands & roof catwalks
    const tankPositions: readonly [number, number][] = [[-8.2, -5.2], [8.2, -5.2], [-8.2, 5.2], [8.2, 5.2]];
    for (let i = 0; i < tankPositions.length; i++) {
      const [tx, tz] = tankPositions[i];
      const th = 7.4 + (i % 2) * 1.4;
      h.cylinder(tx, th * 0.5 + 0.2, tz, 4.2, th, P.shipWhite);
      h.cylinder(tx, th - 0.8, tz, 4.28, 0.72, i % 2 === 0 ? P.cargoCobalt : P.craneOrange);
      h.cylinder(tx, th + 0.35, tz, 3.85, 0.32, P.steelLight);
      if (!low) {
        h.box(tx, th + 0.9, tz, 0.24, 0.9, 6.2, P.steelMid);
      }
    }
    // Overhead steel pipe bridge connecting the twin tank rows
    h.box(0, 5.4, 0, 20.5, 0.55, 1.1, P.steelMid);
    h.box(-8.2, 2.7, 0, 0.55, 5.4, 0.55, P.steelDark);
    h.box(8.2, 2.7, 0, 0.55, 5.4, 0.55, P.steelDark);
  }

  // 2. Low-profile container staging bays + RTG yard gantry frames tucked inside & around the helical loop
  const rtgYards: readonly [number, number, number][] = [
    [-58, -148, 0],
    [52, -162, 0],
    [-68, -22, 0],
    [48, -112, 0],
    [-52, 54, Math.PI * 0.5],
    [-112, -24, 0],
  ];
  for (let yi = 0; yi < rtgYards.length; yi++) {
    const [yx, yz, yyaw] = rtgYards[yi];
    if (!clearPad(yx, yz, 13, 18, 12.2)) continue;
    h.at(yx, yz, yyaw);
    // Asphalt yard pad & safety-yellow bay stripes
    h.box(0, -0.02, 0, 22.0, 0.28, 32.0, P.concreteDark);
    for (const sx of [-9.6, 9.6]) h.box(sx, 0.14, 0, 0.32, 0.06, 30.0, P.safetyYellow);
    for (const sz of [-14.2, 0, 14.2]) h.box(0, 0.14, sz, 19.2, 0.06, 0.28, P.safetyYellow);
    // Two rows of 1–2 tier ISO containers (kept low <= 5.6 m so they stay well under elevated decks)
    for (let r = -1; r <= 1; r++) {
      for (const cz of [-7.2, 7.2]) {
        const tiers = 1 + (minatoHash(yx + r * 9, yz + cz, yi) > 0.42 ? 1 : 0);
        for (let t = 0; t < tiers; t++) {
          const col = CARGO_COLORS[(yi * 3 + (r + 1) * 2 + t + (cz > 0 ? 1 : 0)) % CARGO_COLORS.length];
          h.box(r * 3.2, 1.44 + t * 2.62, cz, 2.48, 2.58, 12.0, col);
        }
      }
    }
    // Iconic rubber-tyred gantry (RTG) straddle crane spanning the container stacks
    if (!low || yi % 2 === 0) {
      const gz = yi % 2 === 0 ? -4.5 : 4.5;
      const rtgH = 10.6;
      for (const side of [-1, 1]) {
        h.box(side * 7.8, 0.75, gz, 1.1, 1.4, 5.4, P.steelDark);
        h.box(side * 7.6, rtgH * 0.5 + 0.5, gz - 1.8, 0.65, rtgH, 0.65, P.craneOrange);
        h.box(side * 7.6, rtgH * 0.5 + 0.5, gz + 1.8, 0.65, rtgH, 0.65, P.craneOrange);
        h.box(side * 7.6, rtgH + 0.5, gz, 0.78, 0.85, 4.6, P.craneOrange);
      }
      h.box(0, rtgH + 0.5, gz - 1.5, 16.4, 0.95, 0.68, P.craneOrange);
      h.box(0, rtgH + 0.5, gz + 1.5, 16.4, 0.95, 0.68, P.craneOrange);
      // Trolley cab + yellow spreader bar
      h.box(1.6, rtgH - 0.5, gz, 2.4, 1.6, 2.8, P.shipWhite);
      h.box(1.6, rtgH - 2.3, gz, 2.6, 0.42, 6.2, P.safetyYellow);
    }
  }

  // 3. Port Authority office / maintenance pavilions & surface staging lane slabs across open infields
  const surfaceLots: readonly [number, number, number, number, number][] = [
    [-82, -198, 28, 38, 0],
    [66, -214, 24, 34, 0],
    [-46, -104, 22, 26, 0],
    [52, -32, 24, 30, 0],
    [-112, 114, 26, 36, 0],
    [-46, 178, 28, 24, Math.PI * 0.5],
    [18, 252, 30, 22, 0],
    [176, 256, 28, 22, 0],
  ];
  for (let li = 0; li < surfaceLots.length; li++) {
    const [lx, lz, lw, ld, lyaw] = surfaceLots[li];
    if (!clearPad(lx, lz, lw * 0.52, ld * 0.52, 5.2)) continue;
    h.at(lx, lz, lyaw);
    // Dark asphalt marshaling yard + concrete curb + painted stall stripes
    h.box(0, -0.02, 0, lw, 0.24, ld, P.concreteWet);
    h.box(0, 0.12, -ld * 0.48, lw, 0.16, 0.55, P.concreteLight);
    h.box(0, 0.12, ld * 0.48, lw, 0.16, 0.55, P.concreteLight);
    const stallCount = Math.max(2, Math.floor((lw - 4) / 4.2));
    for (let s = 0; s < stallCount; s++) {
      const sx = -lw * 0.5 + 3 + s * ((lw - 6) / Math.max(1, stallCount - 1));
      h.box(sx, 0.12, -ld * 0.24, 0.18, 0.05, ld * 0.34, P.safetyYellow);
    }
    // Compact single-story port utility booth & parked chassis trailers on half the lots
    if (!low) {
      h.box(-lw * 0.28, 1.8, ld * 0.24, 6.2, 3.4, 5.4, P.concreteLight);
      h.box(-lw * 0.28, 3.65, ld * 0.24, 6.8, 0.35, 6.0, P.cargoCobalt);
      h.box(-lw * 0.28, 2.2, ld * 0.24 - 2.75, 4.6, 1.2, 0.16, P.vtsGlass);
    }
    // 2 parked freight trailers in the stalls
    for (const ti of [0, 1]) {
      const tx = lw * 0.08 + ti * 4.4;
      if (tx + 1.5 > lw * 0.46) continue;
      h.box(tx, 2.35, -ld * 0.2, 2.55, 2.75, 11.2, ti === 0 ? P.shipWhite : P.cargoCream);
      h.box(tx, 0.9, -ld * 0.2, 2.35, 0.32, 11.4, P.steelDark);
      h.box(tx, 1.5, -ld * 0.2, 2.6, 0.4, 11.25, (li + ti) % 2 === 0 ? P.craneRed : P.cargoTeal);
    }
  }

  // 4. High-mast port floodlight towers in open yard corners (strictly clear of all elevated roads)
  const mastSpots: readonly [number, number][] = [
    [-78, -228],
    [76, -186],
    [-88, -68],
    [-120, 12],
    [68, 148],
    [-136, 224],
    [194, 290],
  ];
  const nightMix = Math.min(1, RENDER.nightGlow);
  for (const [mx, mz] of mastSpots) {
    if (!isClearOfAllEdges(route, mx, mz, 9.0) || minatoWaterClearance(route, mx, mz) < 6.0) continue;
    const mh = 23.0;
    h.at(mx, mz, 0);
    h.box(0, 0.65, 0, 2.2, 1.4, 2.2, P.concreteDark);
    h.cylinder(0, mh * 0.5 + 0.5, 0, 0.42, mh, P.steelLight);
    h.box(0, mh + 0.5, 0, 4.4, 0.55, 1.2, P.steelDark);
    h.box(0, mh + 1.1, 0, 3.8, 0.72, 0.42, P.shipWhite);
    if (nightMix > 0.12) {
      batches.glow.push({
        x: mx, y: mh + 1.1, z: mz, yaw: 0,
        sx: 3.6, sy: 0.62, sz: 0.62,
        color: glow(P.warmLit, 1.15 * nightMix),
      });
    }
  }
}

/**
 * Phase 3 C3 Overhaul: eliminates the 47–94% bare interchange/flyover/rail-yard stretches,
 * replaces the sterile concrete desert with elevated expressway acoustic barriers, port-authority
 * overhead gantries, multi-storey port logistics halls/offices, coastal windbreak pine planters,
 * and painted truck-marshalling aprons.
 */
function addMinatoInterchangeOverhaul(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const placePortBuilding = (
    edgeId: string,
    u: number,
    side: -1 | 1,
    latExtra: number,
    w: number,
    d: number,
    topAboveDeck: number,
    wallTile: string,
    signTile: string,
    stripeHex: number,
  ) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 4, Math.max(4, u)), 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + latExtra + w * 0.5);
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    if (minatoWaterClearance(route, cx, cz) < Math.hypot(w, d) * 0.5 + 2.0) return;
    const totalH = Math.max(8.5, f.y + topAboveDeck);
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = cx + f.rx * (sx * (w * 0.5 + 0.9)) + f.tx * (sz * (d * 0.5 + 0.9));
        const pz = cz + f.rz * (sx * (w * 0.5 + 0.9)) + f.tz * (sz * (d * 0.5 + 0.9));
        if (!isClearOfRouteEnvelope(route, px, 1.5, pz, 1.3, 6.8)) return;
        if (!isClearOfRouteEnvelope(route, px, f.y + 1.5, pz, 1.3, 6.8)) return;
      }
    }
    h.at(cx, cz, yaw, 0);
    // Painted asphalt marshalling apron & concrete curb around building base
    h.box(0, 0.08, 0, w + 3.2, 0.34, d + 3.2, P.apronGrey);
    h.box(0, totalH * 0.5, 0, w, totalH, d, wallTile === 'PORT_HQ_OFFICE' ? P.concreteLight : P.galvanized);
    h.box(0, totalH + 0.32, 0, w + 0.8, 0.58, d + 0.8, P.steelDark);
    h.box(0, totalH - 1.0, 0, w + 0.3, 0.72, d + 0.3, stripeHex);
    // Rooftop mechanical penthouse / comms mast
    h.box(-w * 0.15, totalH + 1.45, 0, w * 0.48, 2.2, d * 0.45, P.steelMid);
    const faceX = side < 0 ? w * 0.5 + 0.08 : -(w * 0.5 + 0.08);
    const faceYaw = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const panelH = Math.min(totalH - 1.2, 11.5);
    h.panel(faceX, totalH - panelH * 0.5 - 0.5, 0, d - 1.2, panelH, wallTile, 0xffffff, faceYaw);
    h.panel(faceX + (side < 0 ? 0.08 : -0.08), totalH - 1.6, 0, Math.min(d - 1.4, 10.4), 2.1, signTile, 0xffffff, faceYaw);
    // Concrete utility transformer & safety bollard bay tucked beside ground-level buildings
    if (!low && f.y < 2.0) {
      const bx = faceX + (side < 0 ? 1.1 : -1.1);
      h.box(bx, 0.22, d * 0.36, 1.8, 0.44, 3.0, P.concreteDark);
      h.box(bx, 1.05, d * 0.36, 1.35, 1.25, 2.2, P.steelMid);
      h.box(bx, 1.72, d * 0.36, 1.45, 0.16, 2.35, P.safetyYellow);
    }
  };

  // 1. Port Flyover (318 m, previously 94% bare!) & S2c Upper Collector (57% bare):
  //    acoustic walls, expressway gantries & tall multi-storey port logistics halls reaching deck height
  const pf = route.edgeById('portFlyover');
  if (pf) {
    // Keep harbour-facing East side (-1) open without solid acoustic walls so container yards & East Berth ship shine!
    emitRoadsideStrip(h, batches, {
      route, edge: pf, fromU: 12, toU: pf.length - 12, side: -1,
      theme: 'expressway', low, acousticWall: false, overheadGantries: true, spacing: low ? 34 : 24, seed: 31,
    });
    emitRoadsideStrip(h, batches, {
      route, edge: pf, fromU: 12, toU: pf.length - 12, side: 1,
      theme: 'expressway', low, acousticWall: true, spacing: low ? 34 : 24, seed: 32,
    });
    placePortBuilding('portFlyover', 68, -1, 3.0, 14.0, 22.0, 9.5, 'PORT_HQ_OFFICE', 'INTERCHANGE_L3', P.cargoCobalt);
    placePortBuilding('portFlyover', 156, 1, 3.0, 14.0, 24.0, 10.5, 'FREIGHT_DEPOT_WALL', 'COLD_CHAIN_02', P.cargoTeal);
    placePortBuilding('portFlyover', 242, -1, 3.0, 13.0, 20.0, 9.5, 'PORT_HQ_OFFICE', 'CRANE_OPS_CTRL', P.craneRed);
  }
  const s2c = route.edgeById('s2cUpperCollector');
  if (s2c) {
    emitRoadsideStrip(h, batches, {
      route, edge: s2c, fromU: 10, toU: s2c.length - 10, side: -1,
      theme: 'expressway', low, acousticWall: true, spacing: 24, seed: 33,
    });
    emitRoadsideStrip(h, batches, {
      route, edge: s2c, fromU: 10, toU: s2c.length - 10, side: 1,
      theme: 'expressway', low, acousticWall: true, spacing: 24, seed: 34,
    });
    placePortBuilding('s2cUpperCollector', 68, -1, 3.0, 13.0, 20.0, 8.5, 'PORT_HQ_OFFICE', 'INTERCHANGE_L2', P.cargoCobalt);
    placePortBuilding('s2cUpperCollector', 72, 1, 3.0, 13.0, 20.0, 8.5, 'FREIGHT_DEPOT_WALL', 'STEVEDORE_HALL', P.craneOrange);
  }

  // 2. Port Rail Yard (328 m, 56% bare) & J1 Split approaches (100% bare):
  //    dense intermodal rail corridor, overhead pipe/signal bridges & freight terminals
  const pr = route.edgeById('portRailYard');
  if (pr) {
    emitRoadsideStrip(h, batches, {
      route, edge: pr, fromU: 12, toU: pr.length - 12, side: -1,
      theme: 'industrial', low, overheadPipes: true, spacing: low ? 28 : 20, seed: 35,
    });
    emitRoadsideStrip(h, batches, {
      route, edge: pr, fromU: 12, toU: pr.length - 12, side: 1,
      theme: 'industrial', low, spacing: low ? 28 : 20, seed: 36,
    });
    placePortBuilding('portRailYard', 72, -1, 2.8, 12.0, 22.0, 10.0, 'FREIGHT_DEPOT_WALL', 'RAIL_TRANSFER_03', P.craneRed);
    placePortBuilding('portRailYard', 168, 1, 2.8, 12.0, 20.0, 9.2, 'FREIGHT_DEPOT_WALL', 'MARITIME_SUPPLY', P.cargoCobalt);
    placePortBuilding('portRailYard', 256, -1, 2.8, 12.0, 20.0, 9.5, 'PORT_HQ_OFFICE', 'BERTH_DISPATCH', P.cargoTeal);
  }
  for (const [edgeId, signA, signB] of [
    ['jSplitFlyover', 'TRUCK_MARSHALLING', 'STEVEDORE_HALL'],
    ['jSplitRailYard', 'RAIL_TRANSFER_03', 'BERTH_DISPATCH'],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 6, toU: e.length - 6, side: -1, theme: 'industrial', low, spacing: 18, seed: 37 });
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 6, toU: e.length - 6, side: 1, theme: 'expressway', low, acousticWall: true, spacing: 18, seed: 38 });
    placePortBuilding(edgeId, e.length * 0.5, -1, 2.8, 10.5, 14.0, 8.5, 'FREIGHT_DEPOT_WALL', signA, P.craneOrange);
    placePortBuilding(edgeId, e.length * 0.5, 1, 2.8, 10.5, 14.0, 8.5, 'PORT_HQ_OFFICE', signB, P.cargoCobalt);
  }

  // 3. S2b Helical Climb (382 m, 47% bare / 360 m R gap): expressway acoustic wall + commercial port buildings
  const s2b = route.edgeById('s2bHelicalClimb');
  if (s2b) {
    emitRoadsideStrip(h, batches, {
      route, edge: s2b, fromU: 16, toU: s2b.length - 16, side: 1,
      theme: 'expressway', low, acousticWall: true, overheadGantries: true, spacing: low ? 34 : 24, seed: 39,
    });
    emitRoadsideStrip(h, batches, {
      route, edge: s2b, fromU: 16, toU: s2b.length - 16, side: -1,
      theme: 'expressway', low, acousticWall: true, spacing: low ? 34 : 24, seed: 40,
    });
    placePortBuilding('s2bHelicalClimb', 75, 1, 3.2, 13.0, 20.0, 9.0, 'PORT_HQ_OFFICE', 'PORT_CANTEEN', P.craneOrange);
    placePortBuilding('s2bHelicalClimb', 175, -1, 3.2, 13.0, 22.0, 9.5, 'FREIGHT_DEPOT_WALL', 'HARBOR_DIESEL', P.safetyYellow);
    placePortBuilding('s2bHelicalClimb', 275, 1, 3.2, 13.0, 20.0, 9.0, 'PORT_HQ_OFFICE', 'QUAYSIDE_COFFEE', P.cargoTeal);
  }

  // 4. Working-port kerbside hardware (safety bollards, transformer cabinets & chassis bumpers — no cone trees!)
  const portKerbStrips: readonly [string, number, number, -1 | 1][] = [
    ['s0CustomsStraight', 24, 176, 1],
    ['s1EastBerthRamp', 20, 140, -1],
    ['s6bCausewaySprint', 32, 440, -1],
    ['s6bCausewaySprint', 48, 380, 1],
  ];
  const kerbStep = low ? 38 : 24;
  for (const [edgeId, u0, u1, side] of portKerbStrips) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    let idx = 0;
    for (let u = u0; u <= Math.min(e.length - 10, u1); u += kerbStep) {
      idx++;
      const f = edgeFrame(e, u, 0.56, 0.56);
      if (f.y > 1.2) continue;
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.2);
      const px = f.x + f.rx * lat;
      const pz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, px, 1.5, pz, 2.0, 6.0)) continue;
      if (minatoWaterClearance(route, px, pz) < 4.5) continue;
      h.at(px, pz, headingOf(f.tx, f.tz), 0);
      if (idx % 2 === 0) {
        // Concrete kerb island + twin yellow steel port bollards + electrical control box
        h.box(0, 0.24, 0, 2.4, 0.48, 4.2, P.concreteMid);
        h.box(0, 1.05, 0, 1.4, 1.25, 2.1, P.steelMid);
        h.box(0, 1.72, 0, 1.5, 0.16, 2.25, P.safetyYellow);
        h.cylinder(0, 0.88, -1.6, 0.24, 0.9, P.safetyYellow);
        h.cylinder(0, 0.88, 1.6, 0.24, 0.9, P.safetyYellow);
      } else {
        // Steel port equipment frame & safety-striped wheel-stop bay
        h.box(0, 0.22, 0, 2.6, 0.44, 5.2, P.concreteDark);
        h.box(0, 0.65, -2.0, 2.2, 0.42, 0.35, P.safetyYellow);
        h.box(0, 0.65, 2.0, 2.2, 0.42, 0.35, P.safetyYellow);
        h.box(0, 1.35, 0, 1.8, 1.75, 2.8, P.galvanized);
        h.box(0, 2.28, 0, 1.9, 0.18, 2.95, P.steelDark);
      }
    }
  }
}

/**
 * Emits M0–M2 static interchange structures, Customs bays, Start/Finish Freight Portal,
 * 3-tier Central Concrete Interchange T-piers & haunches, and interchange infield yards.
 */
export function emitMinatoInterchange(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addCustomsStraightAndPortal(h, batches, route, low);
  addThreeTierInterchange(h, batches, route, low);
  addInterchangeInfield(h, batches, route, low);
  addMinatoInterchangeOverhaul(h, batches, route, low);
}

/** Angled crew display cars & port service vehicles across S0 Customs, S4 Drydock & S6 Control Tower plaza. */
export function minatoCustomsCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const crews = [apex, redshift, pixel] as const;
  const models = ['arcade-coupe', 'bay-muscle', 'kanjo-hatch', 'solstice-gt', 'sirocco-gt', 'helios-lt'] as const;
  const spots: DisplayCar[] = [
    { x: -19.2, y: 0.27, z: -52, yaw: 1.24, crew: apex, modelId: 'arcade-coupe', wing: 'gt', groupKey: 'm-customs' },
    { x: -19.4, y: 0.27, z: -40, yaw: 1.32, crew: redshift, modelId: 'bay-muscle', wing: 'ducktail', groupKey: 'm-customs' },
    { x: -19.2, y: 0.27, z: -28, yaw: 1.28, crew: pixel, modelId: 'kanjo-hatch', wing: 'gt', groupKey: 'm-customs' },
    { x: -19.4, y: 0.27, z: -16, yaw: 1.36, crew: apex, modelId: 'solstice-gt', wing: 'gt', groupKey: 'm-customs' },
    { x: -19.2, y: 0.27, z: -4, yaw: 1.22, crew: redshift, modelId: 'sirocco-gt', wing: 'ducktail', groupKey: 'm-customs' },
  ];
  const extraAnchors: readonly [string, number, -1 | 1][] = [
    ['s0CustomsStraight', 42, 1],
    ['s0CustomsStraight', 60, 1],
    ['s0CustomsStraight', 78, 1],
    ['s4bDrydockChicane', 42, -1],
    ['s4bDrydockChicane', 64, -1],
    ['s4bDrydockChicane', 86, -1],
    ['s6aTerminalHairpin', 38, 1],
    ['s6aTerminalHairpin', 58, 1],
    ['s6aTerminalHairpin', 78, 1],
    ['s6bCausewaySprint', 110, -1],
    ['s6bCausewaySprint', 128, -1],
    ['s6bCausewaySprint', 146, -1],
    ['s6bCausewaySprint', 320, -1],
    ['s6bCausewaySprint', 338, -1],
    ['s6bCausewaySprint', 356, -1],
  ];
  extraAnchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 6, u), 0.56, 0.56);
    if (f.y > 1.2) return;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.8);
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, x, 0.5, z, 2.0, 5.0)) return;
    if (minatoWaterClearance(route, x, z) < 4.5) return;
    spots.push({
      x,
      y: 0.14,
      z,
      yaw: headingOf(f.tx, f.tz) + (side > 0 ? -0.42 : 0.42),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: `m-port-${i % 3}`,
    });
  });
  return spots.filter(c => isClearOfRouteEnvelope(route, c.x, c.y + 0.4, c.z, 1.8, 5.0) && minatoWaterClearance(route, c.x, c.z) > 4.0);
}

function isClearOfParkedCars(
  x: number,
  z: number,
  cars: readonly DisplayCar[],
  halfW = 1.65,
  halfL = 2.95,
): boolean {
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const dx = x - c.x;
    const dz = z - c.z;
    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const along = Math.abs(dx * fx + dz * fz);
    const across = Math.abs(-dx * fz + dz * fx);
    if (along < halfL && across < halfW) return false;
  }
  return true;
}

/** Port spectators & start marshals across S0 Customs, S4b Drydock, S6a Hairpin & Control Tower plaza (empty on gfx=low). */
export function minatoSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const cars = minatoCustomsCars(route);
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];
  const marshalX = -15.6;
  const marshalZ = -18;
  if (isClearOfAllEdges(route, marshalX, marshalZ, 2.5) && isClearOfParkedCars(marshalX, marshalZ, cars)) {
    list.push({ x: marshalX, y: 0.28, z: marshalZ, yaw: Math.PI * 0.5, pose: 'cheer', flagger: true });
  }
  for (let i = 0; i < 18; i++) {
    const x = -15.8 - (i % 2) * 0.7;
    const z = -54 + i * 2.5;
    if (!isClearOfAllEdges(route, x, z, 2.4)) continue;
    if (!isClearOfParkedCars(x, z, cars)) continue;
    list.push({
      x,
      y: 0.28,
      z,
      yaw: Math.PI * 0.5 + ((i % 3) - 1) * 0.16,
      pose: poses[i % poses.length],
    });
  }
  const clusters: readonly [string, number, number, -1 | 1, number][] = [
    ['s0CustomsStraight', 26, 98, 1, 14],
    ['s4bDrydockChicane', 26, 106, -1, 14],
    ['s6aTerminalHairpin', 22, 98, 1, 16],
    ['s6bCausewaySprint', 92, 184, -1, 16],
    ['s6bCausewaySprint', 302, 386, -1, 14],
  ];
  let idx = 0;
  for (const [edgeId, u0, u1, side, count] of clusters) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let k = 0; k < count; k++) {
      const u = u0 + ((u1 - u0) * k) / Math.max(1, count - 1);
      const f = edgeFrame(e, Math.min(e.length - 4, u), 0.56, 0.56);
      if (f.y > 1.2) continue;
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.15 + (k % 2) * 0.6);
      const x = f.x + f.rx * lat;
      const z = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, x, 0.5, z, 1.4, 4.0)) continue;
      if (minatoWaterClearance(route, x, z) < 3.5) continue;
      if (!isClearOfParkedCars(x, z, cars)) continue;
      list.push({
        x,
        y: 0.16,
        z,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
        pose: poses[idx++ % poses.length],
      });
    }
  }
  return list;
}
