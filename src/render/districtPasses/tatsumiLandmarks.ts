// Bespoke golden-hour Tokyo Bay landmarks, structures, water surface & apex rubber
// for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Visual only, Node-safe, zero colliders, zero `broadcastSpire` proxies.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { createWaterMaterial } from '../waterShader';
import {
  headingOf,
  TATSUMI_PALETTE as P,
  tatsumiPaDeckAnchor,
  tatsumiRefineryAnchor,
  tatsumiTollCanopyAnchor,
} from './tatsumiCommon';

/**
 * T0: Tatsumi Bay Start/Finish Portal (z = -105) + East Bay Embankment Seawall along S0/S6.
 */
function emitStartPortalAndSeawall(h: Harbour, batches: CityBatches): void {
  // Monumental teal-and-gold Wangan Start/Finish steel truss portal at z = -105 (y >= 9.0 m clear span)
  h.at(0, -105, Math.PI);
  for (const side of [-1, 1]) {
    const px = side * 10.6;
    h.box(px, 0.8, 0, 1.8, 1.8, 2.2, P.concreteMid);
    h.box(px, 6.2, 0, 1.15, 11.4, 1.35, P.steelSlate);
    h.box(px, 11.6, 0, 1.45, 0.65, 1.65, P.amberGold);
    h.beam([px, 9.2, 0], [side * 7.6, 11.4, 0], 0.42, P.steelSilver, 0.48);
  }
  // Upper open box-truss cross-beam placed cleanly BEHIND the sign box so `TATSUMI WANGAN` reads unobstructed
  h.box(0, 11.4, 0.55, 22.8, 0.48, 0.52, P.steelSilver);
  h.box(0, 10.2, 0.55, 22.4, 0.42, 0.50, P.steelDeep);
  h.box(0, 10.8, 0.02, 15.2, 2.25, 0.52, P.steelDark);
  h.box(0, 12.02, 0.02, 15.8, 0.24, 0.64, P.amberGold);
  // Facing approaching northbound drivers (local -Z in yaw=PI -> panel at z = -0.32, yaw = PI)
  h.panel(0, 10.8, -0.32, 14.4, 1.98, 'TATSUMI_START', 0xffffff, Math.PI);
  batches.glow.push(
    { x: 0, y: 12.15, z: -105, yaw: 0, sx: 16.0, sy: 0.16, sz: 0.22, color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.2, 0, -105) },
    { x: 0, y: 9.55, z: -105, yaw: 0, sx: 14.6, sy: 0.14, sz: 0.20, color: cityAccent(P.tealCyan, RENDER.neonBrightness * 1.15, 0, -105) },
  );

  // Continuous concrete seawall coping & wave-break apron separating S0/S6 from East Tokyo Bay (x = +19.5 m)
  h.at(0, 0, 0);
  h.box(19.5, -0.05, -45, 3.8, 0.9, 560, P.seawallStone);
  h.box(18.0, 0.42, -45, 0.8, 0.48, 560, P.concreteLight);
  h.box(21.6, -0.10, -45, 2.2, 0.45, 560, P.concreteDark);
}

/**
 * T1: Twin-Pylon Cable-Stayed Bay Gate straddling the elevated S1/S2 viaduct span (+13.1 m)
 * flanking the S0 crossing at (0, -215). Clear >= 13 m above the viaduct deck and >= 35 m clear of S0.
 */
function emitTwinSuspensionPylons(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1RainbowViaduct');
  const s2 = route.edgeById('s2BayHop');
  if (!s1 || !s2) return;

  // Place East pylon on S1 viaduct ramp (u = s1.length - 56, ~56 m East of S0) & West pylon on S2 (u = 28, clear of S0)
  // Wait: S2 u = 28 is right before lip; place West pylon on S2 at u = 18 (clear of S0 crossing by ~18 m West!)
  const pylonAnchors: readonly { edge: CompiledEdge; u: number; deckY: number }[] = [
    { edge: s1, u: s1.length - 64, deckY: 10.6 },
    { edge: s1, u: s1.length - 26, deckY: 12.8 },
  ];

  for (const anchor of pylonAnchors) {
    const f = edgeFrame(anchor.edge, anchor.u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 3.4;
    const pylonTop = 58.0;
    const crossLower = anchor.deckY + 13.5;
    const crossUpper = 50.0;

    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      // Caisson marine footing down into bay water (-2.5 m)
      h.box(px, -0.5, 0, 5.2, 4.4, 6.2, P.concreteDark);
      // Tapered twin-leg white-steel cable-stayed H-pylon mast
      h.box(px, pylonTop * 0.5, 0, 2.5, pylonTop, 3.2, P.steelWhite);
      h.box(px, pylonTop * 0.5, 0, 2.75, 1.4, 3.45, P.amberGold);
      h.box(px, pylonTop + 1.2, 0, 1.8, 2.6, 2.0, P.steelSlate);
      // Aviation warning cap light at pylon crown
      batches.glow.push({
        x: f.x - f.rx * px,
        y: pylonTop + 2.7,
        z: f.z - f.rz * px,
        yaw,
        sx: 1.4,
        sy: 0.7,
        sz: 1.4,
        color: cityAccent(P.beaconRed, RENDER.neonBrightness * 1.4, f.x, f.z),
      });

      // Fan of stay cables anchoring to deck outer parapet (well outside the driving ribbon)
      const cableOffsets = low ? [-28, -14, 14, 28] : [-34, -22, -11, 11, 22, 34];
      for (let ci = 0; ci < cableOffsets.length; ci++) {
        const dz = cableOffsets[ci];
        const anchorH = crossUpper - Math.abs(dz) * 0.36;
        const deckTargetY = Math.max(4.0, anchor.deckY + 0.6 - dz * 0.04);
        h.beam([px, anchorH, 0], [side * (halfSpan - 1.2), deckTargetY, dz], 0.16, P.steelSilver, 0.16);
      }
    }
    // Upper & mid cross-struts framing the high-speed viaduct window
    h.box(0, crossLower, 0, halfSpan * 2 + 2.0, 2.4, 2.4, P.steelWhite);
    h.box(0, crossUpper, 0, halfSpan * 2 + 1.2, 2.8, 2.6, P.steelWhite);
    batches.glow.push({
      x: f.x,
      y: crossLower - 1.35,
      z: f.z,
      yaw,
      sx: halfSpan * 1.8,
      sy: 0.22,
      sz: 0.28,
      color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.25, f.x, f.z),
    });
  }
}

/**
 * T2: Bay LNG Terminal Spheres & Twin Refinery Truss Gate anchored down the S2 jump landing axis
 * (bespoke structural landmark — zero `broadcastSpire` proxies).
 */
function emitBayRefineryAndLngSpheres(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const ref = tatsumiRefineryAnchor(route);
  h.at(ref.x, ref.z, ref.yaw);

  // Twin Refinery Pipe-Bridge Gantry Towers flanking the sightline axis (x = +-22 m, height 46 m)
  for (const side of [-1, 1]) {
    const tx = side * 22;
    h.box(tx, 23, 0, 5.2, 46, 5.2, P.steelSlate);
    h.box(tx, 14, 0, 6.0, 1.4, 6.0, P.amberGold);
    h.box(tx, 30, 0, 6.0, 1.4, 6.0, P.amberGold);
    h.box(tx, 46.5, 0, 3.8, 2.2, 3.8, P.steelWhite);
    // Tall industrial flare/process stack behind each gantry tower
    h.cylinder(tx + side * 6, 28, 12, 3.2, 56, P.steelSilver);
    h.cylinder(tx + side * 6, 48, 12, 3.5, 4.5, P.lngStripe);
    batches.glow.push({
      x: ref.x + Math.cos(ref.yaw) * (tx + side * 6) + Math.sin(ref.yaw) * 12,
      y: 57.0,
      z: ref.z - Math.sin(ref.yaw) * (tx + side * 6) + Math.cos(ref.yaw) * 12,
      yaw: ref.yaw,
      sx: 2.2,
      sy: 1.4,
      sz: 2.2,
      color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.6, ref.x, ref.z),
    });
  }
  // Overhead refinery truss bridge + illuminated `REFINERY_GATE` header facing jumping cars
  h.box(0, 34, 0, 48, 4.2, 4.8, P.steelDeep);
  h.box(0, 36.4, 0, 49, 0.6, 5.2, P.amberGold);
  h.panel(0, 34, -2.55, 28, 3.6, 'REFINERY_GATE', 0xffffff, Math.PI);
  batches.glow.push({
    x: ref.x,
    y: 31.6,
    z: ref.z,
    yaw: ref.yaw,
    sx: 38,
    sy: 0.35,
    sz: 0.35,
    color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.2, ref.x, ref.z),
  });

  // Three monumental Bay LNG Storage Spheres (faceted geodesic silhouettes on leg rings, clearly readable at 300 m)
  const sphereSpots: readonly [number, number, number][] = low
    ? [[-12, 24, 12.5], [14, 28, 11.5]]
    : [[-18, 24, 12.5], [2, 34, 13.5], [22, 24, 11.5]];
  for (const [sx, sz, rad] of sphereSpots) {
    const cy = rad + 4.5;
    // Equatorial cylinder + stepped polar domes form a crisp low-tri industrial pressure sphere
    h.cylinder(sx, cy, sz, rad * 2.0, rad * 0.72, P.lngWhite);
    h.cylinder(sx, cy, sz, rad * 2.04, rad * 0.16, P.lngStripe);
    h.cylinder(sx, cy + rad * 0.56, sz, rad * 1.56, rad * 0.44, P.lngWhite);
    h.cylinder(sx, cy - rad * 0.56, sz, rad * 1.56, rad * 0.44, P.lngWhite);
    h.cylinder(sx, cy + rad * 0.86, sz, rad * 0.96, rad * 0.24, P.steelWhite);
    h.cylinder(sx, cy - rad * 0.86, sz, rad * 0.96, rad * 0.24, P.steelWhite);
    // Support column ring down to ground
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      h.cylinder(sx + Math.cos(a) * rad * 0.82, cy * 0.5, sz + Math.sin(a) * rad * 0.82, 0.95, cy, P.steelSlate);
    }
  }
}

/**
 * T3: S3 Immersed Bay Tube concrete cutting walls & twin coastal Ventilation Towers at both portals.
 */
function emitImmersedTubeVentTowers(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s3 = route.edgeById('s3ImmersedTube');
  if (!s3) return;
  const tunnel = s3.definition.tunnels?.[0];
  if (!tunnel) return;

  // Concrete cutting retaining walls framing the -6.6% plunge & +6.6% climb groundCutouts ramps
  const rampStep = low ? 22 : 14;
  const emitCuttingBand = (uStart: number, uEnd: number) => {
    for (let u = uStart; u < uEnd; u += rampStep) {
      const mid = Math.min(uEnd, u + rampStep * 0.5);
      const segLen = Math.min(rampStep + 1.2, uEnd - u + 1.2);
      const f = edgeFrame(s3, mid, 0.56, 0.56);
      if (f.y > -0.35) continue;
      const wallH = Math.max(1.2, -f.y + 0.9);
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      for (const side of [-1, 1]) {
        const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 1.85);
        // local +X = left, so x = -lat
        h.box(-lat, f.y + wallH * 0.5, 0, 2.2, wallH, segLen, P.trenchConcrete);
        h.box(-lat, 0.55, 0, 2.5, 0.45, segLen, P.concreteLight);
        const face=-lat+side*1.14;
        h.box(face,f.y+wallH/2,0,0.28,wallH,0.66,P.steelSlate);
        h.box(face,f.y+1.1,0,0.18,0.24,segLen,P.tealCyan);
        if (wallH>4) {
          h.box(face,f.y+1.6,2,0.26,3.2,1.76,P.steelDeep);
          h.box(face+side*0.17,f.y+2.7,2,0.16,0.32,1.54,P.amberGold);
        }
      }
    }
  };
  emitCuttingBand(14, tunnel.startU - 2);
  emitCuttingBand(tunnel.endU + 2, s3.length - 14);

  // Interior structural hoops, recessed emergency galleries & underwater observation bays
  // are emitted by `emitTatsumiHeroScenes` cleanly outside the road barriers.

  // Twin monumental Immersed Tube Ventilation Towers straddling entry & exit portals (safely outside walls!)
  const portalUs: readonly [number, boolean][] = [
    [tunnel.startU, true],
    [tunnel.endU, false],
  ];
  for (const [pu, isEntry] of portalUs) {
    const f = edgeFrame(s3, pu, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 4.8;
    const deckY = f.y;
    const beamY = Math.max(deckY + 8.8, 3.6);
    const towerTop = 28.0;

    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      h.box(px, (towerTop + deckY) * 0.5, 0, 5.4, towerTop - deckY, 7.2, P.concreteMid);
      h.box(px, towerTop - 3.0, 0, 5.8, 4.2, 7.6, P.steelSlate); // louver intake chamber
      h.box(px, towerTop + 0.4, 0, 6.0, 0.8, 7.8, P.tealCyan);
      batches.glow.push({
        x: f.x - f.rx * px,
        y: towerTop + 1.2,
        z: f.z - f.rz * px,
        yaw,
        sx: 2.8,
        sy: 0.45,
        sz: 2.8,
        color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.3, f.x, f.z),
      });
    }
    // Overhead portal fascia beam (`>= 8.8 m` above road!)
    h.box(0, beamY + 1.4, 0, halfSpan * 2 + 4.8, 2.6, 2.8, P.steelDeep);
    h.box(0, beamY + 2.8, 0, halfSpan * 2 + 5.2, 0.35, 3.0, P.tealCyan);
    if (isEntry) {
      h.panel(0, beamY + 1.4, -1.52, 15.2, 2.1, 'BAY_TUBE', 0xffffff, Math.PI);
    }
    batches.glow.push({
      x: f.x,
      y: beamY + 0.05,
      z: f.z,
      yaw,
      sx: halfSpan * 1.5,
      sy: 0.18,
      sz: 0.25,
      color: cityAccent(P.tealCyan, RENDER.neonBrightness * 1.2, f.x, f.z),
    });
  }
}

/**
 * T5: Late-Lap Split Portals (J1/J2), Illuminated ETC Toll Plaza Canopy (`tollExpress`),
 * and Tatsumi Parking Area (PA) Car-Meet Deck (`paBypass`).
 */
function emitSplitPortalsAndPaDeck(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. J1 Wangan Split Portal spanning s4IslandSBends just ahead of J1_WANGAN_SPLIT
  const s4 = route.edgeById('s4IslandSBends');
  if (s4) {
    const f = edgeFrame(s4, s4.length - 16, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 2.6;
    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1]) {
      h.box(side * halfSpan, 5.8, 0, 1.2, 11.6, 1.4, P.steelSlate);
    }
    h.box(0, 10.6, 0.55, halfSpan * 2 + 1.4, 0.52, 0.55, P.steelSilver);
    h.box(0, 9.2, 0.55, halfSpan * 2 + 1.4, 0.44, 0.55, P.steelDeep);
    // Left board (`+X` in headingOf(tx,tz) = North = paBypass) & Right board (`-X` = South = tollExpress)
    h.box(4.6, 9.9, 0.04, 8.2, 2.35, 0.52, P.steelDark);
    h.panel(4.6, 9.9, -0.32, 7.8, 2.05, 'SPLIT_PA', 0xffffff, Math.PI);
    h.box(-4.6, 9.9, 0.04, 8.2, 2.35, 0.52, P.steelDark);
    h.panel(-4.6, 9.9, -0.32, 7.8, 2.05, 'SPLIT_TOLL', 0xffffff, Math.PI);
    batches.glow.push(
      { x: f.x - f.rx * 4.6, y: 11.2, z: f.z - f.rz * 4.6, yaw, sx: 8.2, sy: 0.16, sz: 0.22, color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.25, f.x, f.z) },
      { x: f.x + f.rx * 4.6, y: 11.2, z: f.z + f.rz * 4.6, yaw, sx: 8.2, sy: 0.16, sz: 0.22, color: cityAccent(P.tealCyan, RENDER.neonBrightness * 1.25, f.x, f.z) },
    );
  }

  // 2. Illuminated ETC Toll Plaza Canopy spanning `tollExpress` (11.5 m wide, canopy underside y = 8.4 m)
  const toll = tatsumiTollCanopyAnchor(route);
  if (toll) {
    const halfSpan = Math.max(toll.leftOuter, toll.rightOuter) + 2.4;
    h.at(toll.x, toll.z, toll.yaw);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      // Outer ETC toll-booth island safely outside road barriers
      h.box(px, 1.7, 0, 2.6, 3.4, 14.0, P.concreteLight);
      h.box(px, 2.5, 0, 2.75, 1.3, 6.0, P.glassBlue);
      h.box(px, 5.4, 0, 1.35, 6.2, 1.5, P.steelSlate);
      h.box(px, 3.6, -5.8, 1.4, 0.6, 1.4, P.etcPurple);
    }
    // Wide vaulted ETC toll canopy roof (underside at y = 8.4 m, well above 6 m clearance)
    h.box(0, 9.2, 0, halfSpan * 2 + 4.4, 1.6, 15.0, P.paCanopy);
    h.box(0, 10.1, 0, halfSpan * 2 + 4.8, 0.35, 15.4, P.etcPurple);
    h.box(0, 9.1, -7.6, 11.8, 2.1, 0.55, P.steelDark);
    h.panel(0, 9.1, -7.96, 11.2, 1.85, 'ETC_PLAZA', 0xffffff, Math.PI);
    batches.glow.push(
      { x: toll.x - toll.tx * 7.8, y: 10.25, z: toll.z - toll.tz * 7.8, yaw: toll.yaw, sx: halfSpan * 2 + 3.6, sy: 0.22, sz: 0.26, color: cityAccent(P.etcPurple, RENDER.neonBrightness * 1.35, toll.x, toll.z) },
      { x: toll.x, y: 8.32, z: toll.z, yaw: toll.yaw, sx: halfSpan * 1.4, sy: 0.14, sz: 0.35, color: cityAccent(P.etcGreen, RENDER.neonBrightness * 1.1, toll.x, toll.z) },
    );
  }

  // 3. Tatsumi Parking Area (PA) Car-Meet Deck flanking north outer side of `paBypass`
  const pa = tatsumiPaDeckAnchor(route);
  h.at(pa.x, pa.z, pa.yaw);
  // Concrete parking deck terrace & perimeter rail
  h.box(0, -0.35, 0, 17.5, 0.9, 54.0, P.paAsphalt);
  h.box(-8.6, 0.35, 0, 0.6, 0.85, 54.0, P.concreteLight); // curb facing `paBypass`
  // Main PA service pavilion & warm sodium overhang canopy on outer side (+X = away from road)
  h.box(4.8, 2.8, 0, 7.6, 5.6, 36.0, P.paFascia);
  h.box(4.8, 5.8, 0, 9.8, 0.55, 40.0, P.paCanopy);
  h.box(0.4, 5.9, 0, 0.45, 0.35, 40.0, P.amberGold);
  // Warm sunlit/neon shop windows facing the car-meet apron (-X faces road)
  h.box(0.95, 2.4, 0, 0.2, 2.4, 30.0, P.sodiumWarm);
  // Large illuminated `TATSUMI_PA` rooftop fascia sign facing drivers on `paBypass` (-X direction -> yaw = -PI/2)
  h.box(0.2, 7.4, 0, 0.65, 2.8, 16.4, P.steelDark);
  h.panel(-0.22, 7.4, 0, 15.6, 2.45, 'TATSUMI_PA', 0xffffff, -Math.PI * 0.5);
  // Rooftop floodlight beacon pedestal (animated rotating head lives in tatsumiMotion.ts!)
  h.cylinder(4.8, 8.2, 0, 1.8, 4.4, P.steelSlate);
  batches.glow.push(
    { x: pa.x + pa.rx * 0.5, y: 5.4, z: pa.z + pa.rz * 0.5, yaw: pa.yaw, sx: 0.3, sy: 0.18, sz: 34.0, color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.15, pa.x, pa.z) },
    { x: pa.x + pa.rx * 0.2, y: 8.95, z: pa.z + pa.rz * 0.2, yaw: pa.yaw, sx: 0.25, sy: 0.18, sz: 16.4, color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.25, pa.x, pa.z) },
  );

  // Low-tri parked tuner car-meet display silhouettes lined up on Tatsumi PA apron (zero extra draw calls!)
  const carColors = [P.carRed, P.carCyan, P.carGold, P.carPearl, P.carMidnight, P.carRed, P.carCyan] as const;
  const carZs = low ? [-14, -4, 6, 16] : [-18, -12, -6, 0, 6, 12, 18];
  for (let i = 0; i < carZs.length; i++) {
    const cz = carZs[i];
    const col = carColors[i % carColors.length];
    const ang = -Math.PI * 0.36; // angled meet-parking bay
    h.box(-3.8, 0.52, cz, 1.95, 0.62, 4.35, col, ang);
    h.box(-3.6, 0.98, cz - 0.1, 1.55, 0.44, 2.15, P.glassBlue, ang);
    h.box(-3.8, 0.22, cz, 2.02, 0.18, 4.1, P.steelDark, ang);
  }

  // 4. J2 Wangan Rejoin Arch spanning start of `s6WanganReturn`
  const s6 = route.edgeById('s6WanganReturn');
  if (s6) {
    const f = edgeFrame(s6, 18, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 2.4;
    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1]) {
      h.box(side * halfSpan, 5.5, 0, 1.1, 11.0, 1.2, P.steelSlate);
    }
    h.box(0, 10.2, 0.52, halfSpan * 2 + 1.2, 0.48, 0.52, P.steelSilver);
    h.box(0, 9.6, 0.04, 13.6, 2.0, 0.50, P.steelDark);
    h.panel(0, 9.6, -0.30, 13.0, 1.78, 'WANGAN_REJOIN', 0xffffff, Math.PI);
    batches.glow.push({
      x: f.x,
      y: 10.75,
      z: f.z,
      yaw,
      sx: 13.8,
      sy: 0.16,
      sz: 0.22,
      color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.15, f.x, f.z),
    });
  }
}

/**
 * T1b: Shuto Expressway Viaduct Highway Lamp Masts & Overhead Directional Sign Gantries
 * framing `s1RainbowViaduct` and `s2BayHop` so the elevated bay highway reads with authentic
 * Tokyo Wangan rhythm and scale (all spans >= f.y + 9.0 m, strictly clear of jump crest & pylons).
 */
function emitViaductExpresswayDressing(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1RainbowViaduct');
  const s2 = route.edgeById('s2BayHop');

  // 1. Overhead Shuto Expressway Steel Truss Sign Gantries across open viaduct straights
  const gantries: readonly { edge: CompiledEdge | undefined; u: number; sign: string; accent: number }[] = [
    { edge: s1, u: 112, sign: 'WANGAN_EAST', accent: P.tealCyan },
    { edge: s1, u: s1 ? s1.length - 148 : 340, sign: 'RAINBOW_LOOP', accent: P.amberGold },
    { edge: s2, u: 255, sign: 'BAY_EXPRESS', accent: P.tealCyan },
  ];
  for (const g of gantries) {
    if (!g.edge || g.u <= 12 || g.u >= g.edge.length - 12) continue;
    const f = edgeFrame(g.edge, g.u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const leftX = f.leftOuter + 1.35;
    const rightX = f.rightOuter + 1.35;
    const midX = (leftX - rightX) * 0.5;
    const span = leftX + rightX + 1.8;
    const baseY = Math.max(-1.0, f.y - 0.6);
    const clearY = f.y + 9.2;
    const colH = clearY + 2.2 - baseY;

    h.at(f.x, f.z, yaw);
    for (const px of [leftX, -rightX]) {
      h.box(px, baseY + colH * 0.5, 0, 0.95, colH, 1.1, P.steelSlate);
      h.box(px, f.y + 0.9, 0, 1.3, 1.8, 1.45, P.concreteMid);
      h.box(px, clearY + 2.0, 0, 1.25, 0.45, 1.35, g.accent);
    }
    // Open twin-chord highway box truss behind the green/navy Shuto directional board
    h.box(midX, clearY + 1.75, 0.52, span, 0.44, 0.48, P.steelSilver);
    h.box(midX, clearY + 0.55, 0.52, span, 0.38, 0.46, P.steelDeep);
    h.box(midX, clearY + 1.15, 0.04, Math.min(13.8, span - 3.6), 2.15, 0.46, P.steelDark);
    h.panel(midX, clearY + 1.15, -0.26, Math.min(13.2, span - 4.2), 1.9, g.sign, 0xffffff, Math.PI);
    batches.glow.push({
      x: f.x - f.rx * midX,
      y: clearY - 0.05,
      z: f.z - f.rz * midX,
      yaw,
      sx: Math.min(13.2, span - 4.4),
      sy: 0.16,
      sz: 0.22,
      color: cityAccent(g.accent, RENDER.neonBrightness * 1.2, f.x, f.z),
    });
  }

  // 2. Swept Shuto Expressway Light Masts along `s1RainbowViaduct` & `s2BayHop` shoulders
  const emitMastRow = (edge: CompiledEdge | undefined, uStart: number, uEnd: number, skipUs: readonly number[]) => {
    if (!edge) return;
    const step = low ? 64 : 38;
    for (let u = uStart; u <= uEnd; u += step) {
      if (skipUs.some(su => Math.abs(u - su) < 22)) continue;
      const f = edgeFrame(edge, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const mastH = 8.8;
      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const px = -side * (outer + 0.82); // local +X = road left (side = -1)
        const dirIn = side; // points inward toward road centre
        h.box(px, f.y + 0.65, 0, 0.55, 1.3, 0.65, P.concreteMid);
        h.box(px, f.y + mastH * 0.5, 0, 0.28, mastH, 0.28, P.steelSlate);
        // Swept overhead luminaire arm staying >= f.y + 8.6 m (well above 6–8 m headroom)
        h.beam([px, f.y + mastH - 0.4, 0], [px + dirIn * 2.2, f.y + mastH + 0.45, 0], 0.16, P.steelSilver, 0.16);
        h.box(px + dirIn * 2.1, f.y + mastH + 0.35, 0, 1.15, 0.2, 0.44, P.steelDark);
        batches.glow.push({
          x: f.x - f.rx * (px + dirIn * 2.1),
          y: f.y + mastH + 0.22,
          z: f.z - f.rz * (px + dirIn * 2.1),
          yaw,
          sx: 0.95,
          sy: 0.12,
          sz: 0.34,
          color: cityAccent(side < 0 ? P.tealCyan : P.sodiumWarm, RENDER.neonBrightness * 1.15, f.x, f.z),
        });
      }
    }
  };

  if (s1) {
    emitMastRow(s1, 32, s1.length - 20, [112, s1.length - 148, s1.length - 64, s1.length - 26]);

    // 3. Signature Tokyo Bay Twin-Arch Steel Through-Truss Bridge framing S1 (`u = 88..178`, clear >= f.y + 9.4 m!)
    // Visually grounds the causeway over Tokyo Bay so the crossing reads unmistakably as a harbour bridge.
    const u0 = 88;
    const u1 = 178;
    const archLen = u1 - u0;
    const segs = low ? 6 : 10;
    const fMid = edgeFrame(s1, (u0 + u1) * 0.5, 0.56, 0.56);
    const halfSpan = Math.max(fMid.leftOuter, fMid.rightOuter) + 1.55;
    const fStart = edgeFrame(s1, u0, 0.56, 0.56);
    const bridgeYaw = headingOf(fStart.tx, fStart.tz);
    h.at(fMid.x, fMid.z, bridgeYaw);

    // Concrete marine bridge abutment caissons at both ends of the 90 m arch span
    for (const endZ of [-archLen * 0.5, archLen * 0.5]) {
      for (const side of [-1, 1]) {
        const px = side * (halfSpan + 0.5);
        h.box(px, 0.8, endZ, 3.2, 4.4, 5.2, P.concreteMid);
        h.box(px, 3.3, endZ, 3.6, 0.7, 5.6, P.concreteLight);
      }
    }
    // Sweeping parabolic twin steel arches + vertical hangers + overhead wind bracing
    const archPeak = 21.5;
    const deckBaseY = fMid.y + 1.0;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const z0 = (t0 - 0.5) * archLen;
      const z1 = (t1 - 0.5) * archLen;
      const y0 = deckBaseY + 2.2 + Math.sin(t0 * Math.PI) * archPeak;
      const y1 = deckBaseY + 2.2 + Math.sin(t1 * Math.PI) * archPeak;
      for (const side of [-1, 1]) {
        const px = side * halfSpan;
        // Twin-chord arched steel rib (white outer chord + teal inner web)
        h.beam([px, y0, z0], [px, y1, z1], 0.92, P.steelWhite, 0.92);
        h.beam([px, y0 - 1.1, z0], [px, y1 - 1.1, z1], 0.42, P.tealCyan, 0.52);
        // Vertical suspender hanger down to bridge deck parapet
        if (i > 0) {
          h.box(px, (deckBaseY + y0) * 0.5, z0, 0.28, y0 - deckBaseY, 0.28, P.steelSilver);
        }
      }
      // Overhead K-bracing cross struts strictly where arch clears >= fMid.y + 11.0 m
      if (i >= 2 && i <= segs - 2 && y0 >= fMid.y + 11.2) {
        h.box(0, y0 - 0.45, z0, halfSpan * 2 + 0.6, 0.65, 0.65, P.steelWhite);
        if (i < segs - 2 && y1 >= fMid.y + 11.2) {
          h.beam([-halfSpan, y0 - 0.45, z0], [halfSpan, y1 - 0.45, z1], 0.34, P.steelSilver, 0.34);
          h.beam([halfSpan, y0 - 0.45, z0], [-halfSpan, y1 - 0.45, z1], 0.34, P.steelSilver, 0.34);
        }
      }
    }
    // Crown accent glow bar along the arch apex
    batches.glow.push({
      x: fMid.x,
      y: deckBaseY + 2.2 + archPeak + 0.55,
      z: fMid.z,
      yaw: bridgeYaw,
      sx: halfSpan * 2.0,
      sy: 0.24,
      sz: 0.32,
      color: cityAccent(P.tealCyan, RENDER.neonBrightness * 1.25, fMid.x, fMid.z),
    });
  }
  if (s2) {
    emitMastRow(s2, 130, s2.length - 22, [255]);
  }
}

/** Emits all static Tatsumi Wangan Loop hero structures into `Harbour` + shared `CityBatches`. */
export function emitTatsumiLandmarks(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  emitStartPortalAndSeawall(h, batches);
  emitTwinSuspensionPylons(h, batches, route, low);
  emitViaductExpresswayDressing(h, batches, route, low);
  emitBayRefineryAndLngSpheres(h, batches, route, low);
  emitImmersedTubeVentTowers(h, batches, route, low);
  emitSplitPortalsAndPaDeck(h, batches, route, low);
}

/**
 * Adds one shimmering animated Tokyo Bay water surface mesh (`tatsumi-bay-water`) covering BOTH:
 * - East Tokyo Bay out to the horizon (`x in [21, 2621], z in [-1910, +1690]`)
 * - South Tokyo Bay separating the reclaimed island (`z <= 352`) from the Offshore Airport Island
 *   (`x in [-1100, 21], z in [352, 2200]`)
 * Strictly clear of S0/S6, S4/S5 and the sunken S3 immersed tube.
 */
export function addTatsumiBayWaterMesh(batches: CityBatches): void {
  const y = -0.13;
  // Two non-overlapping quads merged into one BufferGeometry (+0 extra draw calls)
  const pos = new Float32Array([
    // Quad 1: East Tokyo Bay (x: 21..2621, z: -1910..1690)
    21, y, -1910,  21, y, 1690,  2621, y, 1690,
    21, y, -1910,  2621, y, 1690,  2621, y, -1910,
    // Quad 2: South Tokyo Bay channel (x: -1100..21, z: 352..2200)
    -1100, y, 352,  -1100, y, 2200,  21, y, 2200,
    -1100, y, 352,  21, y, 2200,  21, y, 352,
  ]);
  const norm = new Float32Array([
    0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,
  ]);
  const uv = new Float32Array([
    0, 0,  0, 1,  1, 1,
    0, 0,  1, 1,  1, 0,
    0, 0,  0, 1,  1, 1,
    0, 0,  1, 1,  1, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const { material: mat, syncUniforms } = createWaterMaterial('bay', {
    polygonOffset: { factor: 0.5, units: 0.5 },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tatsumi-bay-water';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = syncUniforms;
  batches.customMeshes.push(mesh);
}

/**
 * Adds subtle tyre rubber marks through S4's tightest corner (`R = 52 m`, `-95° L`).
 */
export function addTatsumiDriftRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const s4 = route.edgeById('s4IslandSBends');
  if (!s4) return;
  const pos: number[] = [];
  const idx: number[] = [];
  const uStart = 180;
  const uEnd = 278;
  const step = 4;

  for (const laneLat of [-3.4, -2.0]) {
    const baseVert = pos.length / 3;
    let count = 0;
    for (let u = uStart; u <= uEnd; u += step) {
      const f = edgeFrame(s4, Math.min(s4.length - 1, u), 0, 0);
      const halfW = 0.22;
      for (const side of [-1, 1]) {
        const lat = laneLat + side * halfW;
        pos.push(f.x + f.rx * lat, f.y + 0.035, f.z + f.rz * lat);
      }
      count++;
    }
    for (let i = 0; i < count - 1; i++) {
      const a = baseVert + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x101318,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tatsumi-drift-rubber';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  batches.customMeshes.push(mesh);
}
