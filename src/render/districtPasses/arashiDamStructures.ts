// A0, A1, A3, A5 & A6 Hero Structures for Arashi Dam & Canyon (`c4-arashi-dam`):
// - A0: Powerhouse Turbine Hall (west of S0), Tailrace Discharge Deck (east), & Arashi Dam Start Gateway
// - A1: Gorge Suspension Footbridge spanning overhead across S1 + Dusk Aerial Cableway towers & haul cables
// - A3: Monumental Curved Arashi Concrete Arch Dam (+24 m) with 4 illuminated spillway bays & crest intake towers
// - A5/A6: Spillway Canyon Viaduct Piers & bespoke 68 m Canyon Hydro Relay Mast + Substation behind S6a
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import { CREWS } from '../../car/crews';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { RENDER } from '../renderConfig';
import { emitRoadsideStrip, isClearOfRouteEnvelope } from '../roadsideKit';
import {
  ARASHI_CABLEWAY_PATH,
  ARASHI_FOOTBRIDGE_U,
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_INTAKE_TOWER_US,
  ARASHI_PALETTE as P,
  ARASHI_RELAY_MAST_POS,
  ARASHI_SPILLWAY_US,
  headingOf,
  isClearOfAllEdges,
  polyClearance,
} from './arashiCommon';

/**
 * A0: Powerhouse Turbine Hall flanking West of S0, Tailrace Discharge Walkway East of S0,
 * and open steel-truss Arashi Dam Circuit Start Gateway framing the +24 m Arch Dam ahead.
 */
function addPowerhouseAndGateway(h: Harbour, batches: CityBatches, low: boolean): void {
  const duskMix = Math.min(1, RENDER.nightGlow);

  // 1. Monumental Powerhouse Turbine Hall west of S0 (x = -54..-15, z = -205..-55)
  h.at(-34.0, -130.0, 0);
  // Grounded concrete powerhouse apron & stepped tailrace foundation
  h.box(2.0, -0.5, 0, 38.0, 1.4, 152.0, P.damConcreteDark);
  // Main brutalist concrete turbine hall body (x_world = -51..-23, height 16.5 m)
  h.box(-3.0, 8.2, 0, 26.0, 16.4, 134.0, P.turbineWall);
  // Upper stepped roof parapet & steel bridge-crane penthouse
  h.box(-3.5, 17.2, 0, 22.0, 1.8, 128.0, P.damConcreteDark);
  h.box(-4.0, 19.2, 0, 14.0, 2.4, 96.0, P.steelDark);
  // Heavy vertical concrete buttress pilasters & 4 arched turbine intake bays along east road-facing facade (+X)
  for (let i = 0; i < 4; i++) {
    const bz = -48 + i * 32;
    // Recessed dark turbine arch bay + glazed sodium clerestory gallery above
    h.box(10.1, 4.6, bz, 0.8, 8.2, 22.0, P.steelDark);
    h.box(10.4, 11.4, bz, 0.5, 3.6, 22.0, duskMix > 0.15 ? P.warmWindow : P.smokedGlass);
    // Horizontal steel sun-louvers & turbine gantry rail across facade
    for (let j = -10; j <= 10; j += 2) {
      h.box(10.74, 11.4, bz + j, 0.24, 4.26, 0.18, P.turbineTrim);
      if (!low) h.box(10.62, 4.65, bz + j, 0.32, 8.18, 0.17, P.steelMid);
    }
    h.box(10.84, 11.38, bz, 0.16, 0.16, 22, P.turbineTrim);
    h.box(10.6, 9.2, bz, 1.1, 0.45, 24.0, P.steelMid);
    h.box(10.6, 13.5, bz, 1.1, 0.45, 24.0, P.steelMid);
    // Warm sodium clerestory glow & ground wash on dusk/night
    if (duskMix > 0.12) {
      batches.glow.push({
        x: -23.3, y: 11.4, z: -130 + bz, yaw: 0, sx: 0.14, sy: 2.6, sz: 19.6,
        color: glow(P.sodiumWarm, 0.92 * (0.35 + 0.65 * duskMix)),
      });
      batches.glow.push({
        x: -22.2, y: 8.75, z: -130 + bz, yaw: 0, sx: 0.24, sy: 0.18, sz: 18.0,
        color: glow(P.sodium, 1.15 * duskMix),
      });
    }
    // Giant sloped steel penstock conduits descending into the rear west wall of the Powerhouse
    h.beam([-15.5, 6.0, bz], [-29.0, 21.0, bz], 2.8, P.spillwaySteel);
    h.box(-22.0, 11.2, bz, 3.8, 3.4, 3.8, P.damConcreteMid);
  }
  // Structural vertical concrete pilasters between turbine bays
  for (let i = 0; i <= 4; i++) {
    const pz = -64 + i * 32;
    h.box(10.3, 8.6, pz, 2.2, 17.2, 3.6, P.damConcrete);
    h.cylinder(11.65, 8.2, pz, 0.6, 16.4, P.cableSteel);
    for (const y of [3, 7, 11, 15]) h.box(11.58, y, pz, 0.96, 0.18, 1.1, P.steelDark);
    h.box(11.6, 1.2, pz, 2.2, 2.4, 4.2, P.damConcreteDark);
    // Vertical dusk floodlight accent on each pilaster
    batches.glow.push({
      x: -22.4, y: 15.8, z: -130 + pz, yaw: 0, sx: 0.3, sy: 0.22, sz: 1.6,
      color: cityAccent(P.sodium, RENDER.neonBrightness * 1.1, -22.4, -130 + pz),
    });
  }
  // Crisp POWERHOUSE fascia signboard mounted proudly facing the starting grid (+X)
  h.box(11.2, 15.6, 0, 0.36, 3.2, 24.0, P.steelDark);
  h.panel(11.45, 15.6, 0, 23.2, 2.9, 'POWERHOUSE', 0xffffff, Math.PI * 0.5);

  // Outdoor transformer switchyard bay just north of the turbine bays (x = -20..-15, z = -195..-168)
  if (!low) {
    for (let k = 0; k < 3; k++) {
      const tz = -58 + k * 9.5;
      h.box(15.2, 2.2, tz, 3.4, 4.0, 4.2, P.steelMid);
      h.cylinder(15.2, 4.8, tz - 1.0, 0.55, 1.8, P.damConcrete);
      h.cylinder(15.2, 4.8, tz + 1.0, 0.55, 1.8, P.damConcrete);
    }
    h.box(15.2, 6.2, -48.5, 0.45, 0.45, 24.0, P.mastSteel);
  }

  // 2. East Tailrace Discharge Deck & Race Control Overlook Booth (x = +12.6..+24, z = -200..-60)
  h.at(18.0, -130.0, 0);
  h.box(0, -0.35, 0, 11.2, 1.2, 142.0, P.damConcreteMid);
  h.box(-5.2, 0.65, 0, 0.9, 1.1, 142.0, P.damConcrete);
  // Concrete race-control hydro booth at the start line (z = -110)
  for (const y of [1.65, 2.14]) h.box(-5.2, y, 0, 0.14, 0.12, 142, P.mastSteel);
  for (let z = -70; z <= 70; z += 5) h.box(-5.2, 1.54, z, 0.12, 1.36, 0.12, P.steelMid);
  for (let z = -62; z < 0; z += 14) {
    h.box(1.4, 0.52, z, 7.8, 0.64, 7, P.damConcreteDark);
    for (const dz of [-2.5, 0, 2.5]) {
      h.cylinder(1, 2.61, z + dz, 1.68, 3.64, P.spillwaySteel);
      h.cylinder(1, 4.46, z + dz, 1.91, 0.33, P.hazardYellow);
      h.beam([1, 3.64, z + dz], [5.8, 0.4, z + dz], 0.94, P.steelMid);
    }
  }
  h.box(1.5, 3.4, 20.0, 6.4, 6.2, 18.0, P.turbineWall);
  h.box(-1.8, 4.4, 20.0, 0.24, 2.1, 14.0, duskMix > 0.15 ? P.warmWindow : P.smokedGlass);
  h.box(1.5, 6.8, 20.0, 7.6, 0.6, 19.6, P.steelDark);
  for (let z = -196; z <= -64; z += low ? 32 : 22) {
    batches.glow.push({
      x: 12.8, y: 1.35, z, yaw: 0, sx: 0.18, sy: 0.24, sz: 1.4,
      color: cityAccent(P.sodium, RENDER.neonBrightness * 0.95, 12.8, z),
    });
  }

  // 3. Open Steel-Truss Arashi Dam Circuit Gateway Arch at z = -248 (high 10.6 m clearance!)
  //    Frames the towering +24 m Concrete Arch Dam & all 4 spillway bays cleanly through the start gantry.
  h.at(0, -248, 0);
  for (const side of [-1, 1]) {
    h.box(side * 12.8, 6.4, 0, 1.7, 13.2, 2.5, P.steelMid);
    h.box(side * 12.4, 0.85, 0, 2.5, 1.7, 3.4, P.damConcreteMid);
    h.beam([side * 12.4, 8.2, 0], [side * 9.8, 11.2, 0], 0.72, P.steelDark);
    if (!low) {
      h.beam([side * 12.8, 2.4, -1.0], [side * 12.8, 10.6, 1.0], 0.16, P.mastSteel);
      h.beam([side * 12.8, 2.4, 1.0], [side * 12.8, 10.6, -1.0], 0.16, P.mastSteel);
    }
  }
  // Overhead steel cross-beam (bottom at y = 10.6 m) + ARASHI DAM fascia board facing oncoming cars (+Z)
  h.box(0, 11.4, 0, 27.6, 1.5, 2.4, P.steelDark);
  h.box(0, 12.3, 0, 25.8, 0.38, 1.8, P.damConcrete);
  h.box(0, 11.65, 1.32, 12.8, 2.3, 0.28, P.steelDark);
  h.panel(0, 11.65, 1.5, 12.4, 2.1, 'ARASHI DAM', 0xffffff, 0);
  batches.glow.push({
    x: 0, y: 10.58, z: -246.6, yaw: 0, sx: 24.4, sy: 0.18, sz: 0.18,
    color: cityAccent(P.sodium, RENDER.neonBrightness * 1.25, 0, -248),
  });
  batches.glow.push({
    x: 0, y: 12.85, z: -246.6, yaw: 0, sx: 12.8, sy: 0.14, sz: 0.18,
    color: cityAccent(P.cyanHazard, RENDER.neonBrightness * 1.05, 0, -248),
  });
}

/**
 * A1: Gorge Suspension Footbridge spanning overhead across `s1EastClimb` (`u = 152 m`, `11.5 m` clearance)
 * plus the twin lattice Aerial Cableway Towers and twin catenary haul cables spanning high above S0/S1.
 */
function addFootbridgeAndCableway(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Gorge Suspension Footbridge spanning s1EastClimb at u = ARASHI_FOOTBRIDGE_U (y = 0, deck y = 11.8 m)
  const s1 = route.edgeById('s1EastClimb');
  if (s1) {
    const f = edgeFrame(s1, ARASHI_FOOTBRIDGE_U, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 5.8; // ~15.8 m outside barriers
    const deckY = f.y + 11.8;
    const towerTopY = f.y + 25.5;
    h.at(f.x, f.z, yaw);

    // Twin weathered steel suspension towers seated outside S1 barriers
    for (const side of [-1, 1]) {
      const tx = side * halfSpan;
      h.box(tx, 1.2, 0, 3.6, 4.4, 4.4, P.damConcreteMid);
      for (const dz of [-1.4, 1.4]) {
        h.box(tx, towerTopY * 0.5, dz, 0.9, towerTopY, 0.9, P.steelMid);
      }
      // Portal crossbeams & crown saddle
      h.box(tx, deckY - 0.8, 0, 1.2, 1.0, 3.8, P.steelDark);
      h.box(tx, towerTopY - 1.2, 0, 1.2, 1.0, 3.8, P.steelDark);
      h.box(tx, towerTopY + 0.4, 0, 1.6, 0.9, 4.2, P.steelDark);
      if (!low) {
        h.beam([tx, deckY + 0.5, -1.3], [tx, towerTopY - 2.0, 1.3], 0.22, P.mastSteel);
        h.beam([tx, deckY + 0.5, 1.3], [tx, towerTopY - 2.0, -1.3], 0.22, P.mastSteel);
      }
      // Backstay anchor cables descending away from road
      for (const dz of [-1.35, 1.35]) {
        h.beam([tx, towerTopY - 0.2, dz], [tx + side * 14.0, 1.2, dz], 0.18, P.cableSteel);
      }
      h.box(tx + side * 14.5, 0.8, 0, 3.0, 3.0, 4.2, P.damConcreteDark);
      // Crown aviation/hazard beacon on each tower
      const wx = f.x - f.rx * tx;
      const wz = f.z - f.rz * tx;
      batches.glow.push({
        x: wx, y: towerTopY + 1.15, z: wz, yaw, sx: 0.45, sy: 0.36, sz: 0.45,
        color: glow(P.sodium, RENDER.neonBrightness * 1.35),
      });
    }

    // Open steel truss walkway deck spanning cleanly over S1 (bottom y = 11.2 m!)
    h.box(0, deckY, 0, halfSpan * 2 + 12.0, 0.72, 3.2, P.steelDark);
    for (const dz of [-1.45, 1.45]) {
      h.box(0, deckY + 1.1, dz, halfSpan * 2 + 10.0, 0.16, 0.16, P.mastSteel);
    }
    // Parabolic main suspension cables + vertical hanger rods
    const segs = low ? 6 : 10;
    for (const dz of [-1.35, 1.35]) {
      for (let k = 0; k < segs; k++) {
        const t0 = -1 + (2 * k) / segs;
        const t1 = -1 + (2 * (k + 1)) / segs;
        const x0 = t0 * halfSpan;
        const x1 = t1 * halfSpan;
        const y0 = deckY + 1.8 + t0 * t0 * (towerTopY - deckY - 2.0);
        const y1 = deckY + 1.8 + t1 * t1 * (towerTopY - deckY - 2.0);
        h.beam([x0, y0, dz], [x1, y1, dz], 0.18, P.cableSteel);
        if (k > 0 && k < segs) {
          h.box(x0, (y0 + deckY + 0.3) * 0.5, dz, 0.1, y0 - deckY - 0.3, 0.1, P.cableSteel);
        }
      }
    }
    // Warm dusk sodium deck lamps along the footbridge walkway
    for (const lx of [-9, -3, 3, 9]) {
      batches.glow.push({
        x: f.x - f.rx * lx, y: deckY + 1.65, z: f.z - f.rz * lx, yaw, sx: 1.6, sy: 0.14, sz: 0.22,
        color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.15, f.x, f.z),
      });
    }
  }

  // 2. Dusk Aerial Cable-Car Ropeway Towers & Twin Catenary Haul Cables above S0/S1 gorge
  const ends = [ARASHI_CABLEWAY_PATH[0], ARASHI_CABLEWAY_PATH[ARASHI_CABLEWAY_PATH.length - 1]] as const;
  const cableYaw = headingOf(ends[1][0] - ends[0][0], ends[1][2] - ends[0][2]);
  for (const [tx, ty, tz] of ends) {
    if (!isClearOfAllEdges(route, tx, tz, 6.0)) continue;
    h.at(tx, tz, cableYaw);
    // Grounded concrete plinth + tapered 4-leg steel lattice ropeway pylon rising to ty + 3.2 m
    h.box(0, 1.0, 0, 6.8, 5.2, 6.8, P.damConcreteMid);
    const topY = ty + 2.8;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        h.beam([sx * 2.5, 2.0, sz * 2.5], [sx * 0.9, topY, sz * 0.9], 0.42, P.steelMid);
      }
    }
    for (const cy of [12, 22, 31, topY - 0.6]) {
      const f = (cy - 2) / (topY - 2);
      const w = 5.0 * (1 - f) + 1.8 * f;
      h.box(0, cy, 0, w, 0.38, w, P.steelDark);
    }
    for (const s of [-1, 1]) {
      h.cylinder(s * 1.4, ty + 0.98, 0, 1.38, 0.42, P.hazardYellow);
      if (!low) for (let y = 3; y + 6 < topY; y += 6) {
        const a = 2.5 - 1.6 * (y - 2) / (topY - 2);
        const b = 2.5 - 1.6 * (y + 4) / (topY - 2);
        h.beam([-a, y, s * a], [b, y + 6, s * b], 0.18, P.cableSteel);
      }
    }
    // Cross-arm sheave bar carrying twin haul cables
    h.box(0, ty + 0.6, 0, 5.4, 0.65, 1.2, P.steelDark);
    batches.glow.push({
      x: tx, y: topY + 0.8, z: tz, yaw: cableYaw, sx: 0.55, sy: 0.45, sz: 0.55,
      color: glow(P.beaconRed, RENDER.neonBrightness * 1.5),
    });
  }
  // Twin continuous overhead steel haul cables along ARASHI_CABLEWAY_PATH (well above y = 34 m)
  h.at(0, 0, 0);
  const dx = ends[1][0] - ends[0][0];
  const dz = ends[1][2] - ends[0][2];
  const clen = Math.hypot(dx, dz) || 1;
  const px = -dz / clen;
  const pz = dx / clen;
  for (let i = 0; i + 1 < ARASHI_CABLEWAY_PATH.length; i++) {
    const [x0, y0, z0] = ARASHI_CABLEWAY_PATH[i];
    const [x1, y1, z1] = ARASHI_CABLEWAY_PATH[i + 1];
    for (const off of [-1.4, 1.4]) {
      h.beam([x0 + px * off, y0 + 0.6, z0 + pz * off], [x1 + px * off, y1 + 0.6, z1 + pz * off], 0.16, P.cableSteel);
    }
  }
}

/**
 * A3: Monumental Arashi Concrete Arch Dam supporting `s3DamCrest` (+24.0 m) — curved stepped
 * weathered concrete arch face staring directly down S0, 4 illuminated spillway bays with steel
 * radial Tainter gates & ski-jump chutes, 4 upstream crest intake gate towers, and dusk sodium lamps.
 */
function addArashiArchDam(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s3 = route.edgeById('s3DamCrest');
  if (!s3) return;

  const segStep = low ? 18 : 12;
  // 1. Continuous curved battered concrete arch dam body (u = 10 .. 290 m, y = -3.0 .. +23.0 m)
  //    Remember: on s3DamCrest (heading West), local +X = -right = SOUTH (downstream facing S0),
  //    local -X = +right = NORTH (upstream reservoir).
  for (let u = 10; u < s3.length - 10; u += segStep) {
    const len = Math.min(segStep + 1.4, s3.length - 10 - u + 1.0);
    const f = edgeFrame(s3, u + len * 0.5, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw);

    // Upper crest cantilever deck girder & concrete corbel directly under road soffit (y = 20.5..23.0 m)
    h.box(0.0, 21.8, 0, 14.6, 2.4, len, P.damConcrete);
    // Downstream battered concrete arch face stepped in 3 monumental lifts down to gorge floor (y = -3.0 m)
    //   Lift 1 (upper wall, y = 13..21 m)
    h.box(1.4, 17.0, 0, 16.4, 8.2, len, P.damConcrete);
    //   Lift 2 (mid battered arch, y = 4..13.5 m)
    h.box(2.8, 8.8, 0, 19.6, 9.6, len, P.damConcreteMid);
    //   Lift 3 (massive base toe grounded below water at y = -3.0..4.5 m)
    h.box(4.6, 0.8, 0, 23.6, 7.6, len, P.damConcreteDark);
    // Downstream concrete parapet coping & upstream crest rail strictly outside barriers (±6.7 m)
    h.box(7.35, 24.45, 0, 0.9, 0.9, len, P.damConcrete);
    h.box(-7.35, 24.45, 0, 0.9, 0.9, len, P.damConcrete);
    h.box(13.42, 12.86, 0, 2.17, 0.48, len, P.damStain);
    h.box(14.36, 14.14, 0, 0.15, 0.15, len, P.mastSteel);
    for (const z of [-0.3, 0.3]) h.box(14.36, 13.61, len * z, 0.17, 1.19, 0.17, P.steelDark);
    h.box(-7.34, 25.78, 0, 0.12, 0.16, len, P.mastSteel);
    for (const z of [-0.34, 0, 0.34]) h.box(-7.34, 25.34, len * z, 0.12, 1, 0.12, P.steelDark);
    // Vertical arch monolith joint buttresses on downstream face (reads as monumental hydro dam from S0!)
    if (!low) {
      h.box(9.8, 11.2, -len * 0.45, 1.8, 23.6, 1.2, P.damConcreteMid);
    }
  }

  // 2. Four Illuminated Spillway Bays staring directly down S0 Powerhouse straight (u = 92, 128, 164, 200)
  ARASHI_SPILLWAY_US.forEach((u, idx) => {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw);

    // Flanking monumental spillway divide piers projecting downstream (+X = South toward S0)
    for (const dz of [-10.5, 10.5]) {
      h.box(11.8, 11.0, dz, 10.4, 26.8, 3.6, P.damConcrete);
      h.box(16.6, 4.0, dz, 4.6, 13.5, 4.2, P.damConcreteDark);
      // Warm sodium spillway pier floodlight wash illuminating the concrete dam face from S0!
      const lx = f.x - f.rx * 16.2 + f.tx * dz;
      const lz = f.z - f.rz * 16.2 + f.tz * dz;
      batches.glow.push({
        x: lx, y: 21.8, z: lz, yaw, sx: 0.7, sy: 0.45, sz: 1.8,
        color: glow(P.sodium, RENDER.neonBrightness * 1.45),
      });
    }

    for (const s of [-1, 1]) {
      h.box(13.45, 26.4, s * 10.5, 3.92, 4.2, 3.28, P.steelMid);
      h.box(15.48, 26.6, s * 10.5, 0.26, 1.52, 2.68, P.warmWindow);
      h.box(13.45, 28.56, s * 10.5, 4.31, 0.25, 3.82, P.damConcrete);
      h.box(13.45, 23.27, s * 7.86, 0.24, 8.34, 0.3, P.cableSteel);
      h.beam([11.48, 16.9, s * 7.86], [13.45, 19.25, s * 7.86], 0.54, P.steelMid);
    }
    h.box(13.45, 27.51, 0, 1.9, 0.85, 20.7, P.hazardYellow);
    for (let j = -8; j <= 8; j += 2) h.box(11.62, 17.61, j, 0.38, 5.88, 0.22, P.cableSteel);
    // Recessed weathered steel radial Tainter spillway gate + concrete lip & ski-jump chute
    h.box(9.6, 17.6, 0, 3.2, 6.2, 17.6, P.spillwaySteel);
    h.box(11.3, 18.8, 0, 0.45, 0.45, 17.2, P.steelDark);
    h.box(11.3, 16.4, 0, 0.45, 0.45, 17.2, P.steelDark);
    // Sloped concrete spillway apron chute descending from y = 15 m down to plunge pool (y = -1.6 m)
    h.beam([10.0, 14.5, 0], [18.8, -1.2, 0], 1.8, P.damStain, 17.4);
    if (idx === 1 || idx === 2) {
      h.beam([11.26, 14.62, 0], [20.12, -0.32, 0], 0.32, 0x548ea1, 15.4);
      for (let j = -6; j <= 6; j += low ? 3 : 1.5) {
        h.beam([11.48, 14.6, j], [20.31, -0.22, j], 0.11, 0x9ebfcb, 0.27);
        h.box(20.5 + Math.cos(j), -0.02, j, 3.2, 0.4, 1.44, 0xafccd3);
      }
    }
    // Flip-bucket ski-jump deflector lip at toe of chute
    h.box(19.2, -0.6, 0, 3.6, 2.4, 18.2, P.damConcreteDark);

    // Spillway bay numbered gate plaque + crisp dusk sodium bay bar + restrained cyan water-level beacon
    h.box(10.6, 22.4, 0, 0.5, 1.9, 6.8, P.steelDark);
    h.panel(10.9, 22.4, 0, 6.4, 1.7, `GATE 0${idx + 1}`, 0xffffff, Math.PI * 0.5);

    const bayX = f.x - f.rx * 11.6;
    const bayZ = f.z - f.rz * 11.6;
    batches.glow.push({
      x: bayX, y: 20.9, z: bayZ, yaw, sx: 0.45, sy: 0.32, sz: 16.2,
      color: glow(P.sodiumWarm, RENDER.neonBrightness * 1.35),
    });
    batches.glow.push({
      x: f.x - f.rx * 18.2, y: 2.2, z: f.z - f.rz * 18.2, yaw, sx: 0.35, sy: 0.25, sz: 14.0,
      color: cityAccent(P.cyanHazard, RENDER.neonBrightness * 1.1, bayX, bayZ),
    });
  });

  // 3. Four Upstream Crest Intake Gate Towers flanking the reservoir side (-X = +right, outside barrier!)
  ARASHI_INTAKE_TOWER_US.forEach((u, idx) => {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw);

    const tx = -(f.rightOuter + 4.4); // ~-11.1 m in local X (strictly clear of 6.7 m road barrier!)
    // Submerged reservoir concrete intake shaft rising from y = 14 m to y = 32.5 m (+8.5 m above crest!)
    h.cylinder(tx, 23.0, 0, 6.2, 18.0, P.damConcrete);
    h.box(tx, 32.6, 0, 6.8, 3.2, 6.8, P.turbineWall);
    h.box(tx, 34.5, 0, 7.4, 0.7, 7.4, P.steelDark);
    // Steel hoist bridge tying intake tower cleanly to the outer crest parapet (clear of road!)
    h.box(tx + 2.4, 24.1, 0, 2.2, 0.6, 3.2, P.steelMid);
    // Glazed control slot facing the road
    h.box(tx + 3.45, 32.5, 0, 0.16, 1.2, 4.4, P.warmWindow);
    for (const s of [-1, 1]) {
      h.box(tx + 3.56, 32.5, s * 1.13, 0.19, 1.36, 0.13, P.turbineTrim);
      h.box(tx, 32.5, s * 3.44, 4.64, 1.33, 0.17, P.smokedGlass);
    }
    h.cylinder(tx, 30.84, 0, 7.52, 0.46, P.damConcreteMid);
    if (!low) for (let i = 0; i < 11; i++) h.box(tx, 24.5 + i * 0.57, -3.19, 1.36, 0.1, 0.22, P.mastSteel);
    // Warm sodium winch-house uplight
    const wx = f.x - f.rx * tx;
    const wz = f.z - f.rz * tx;
    batches.glow.push({
      x: wx, y: 31.2, z: wz, yaw, sx: 0.28, sy: 0.35, sz: 4.6,
      color: glow(idx % 2 === 0 ? P.sodium : P.cyanHazard, RENDER.neonBrightness * 1.2),
    });
  });

  // 4. Rhythmic Dusk Sodium Streetlamps strobing along both flanks of S3's narrow 11.5 m dam crest
  const lampStep = low ? 34 : 22;
  for (let u = 18; u <= s3.length - 16; u += lampStep) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 0.75);
      const lx = f.x + f.rx * lat;
      const lz = f.z + f.rz * lat;
      batches.dark.push({ x: lx, y: f.y + 3.8, z: lz, yaw, sx: 0.2, sy: 7.6, sz: 0.2 });
      const armX = lx - f.rx * side * 0.9;
      const armZ = lz - f.rz * side * 0.9;
      batches.dark.push({ x: armX, y: f.y + 7.55, z: armZ, yaw, sx: 1.9, sy: 0.14, sz: 0.14 });
      const hx = lx - f.rx * side * 1.65;
      const hz = lz - f.rz * side * 1.65;
      batches.glow.push({
        x: hx, y: f.y + 7.36, z: hz, yaw, sx: 0.85, sy: 0.14, sz: 0.42,
        color: glow(P.sodiumWarm, RENDER.lampBrightness * 1.15),
      });
    }
  }
}

/**
 * A5 & A6: Heavy canyon viaduct piers beneath `s5SpillwayJump`, launch-lip concrete spillway abutments,
 * and the bespoke 68 m Canyon Hydro Relay Mast & Substation framed directly down S5's landing axis.
 */
function addSpillwayViaductAndRelayMast(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. S5 Spillway Plunge canyon viaduct piers straddling the gorge river (grounded to y = -3.2 m)
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    const pierUs = low ? [36, 112, 154, 244] : [26, 76, 118, 154, 232, 272];
    for (const u of pierUs) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const topY = f.y - 1.05;
      if (topY <= 1.2) continue;
      const yaw = headingOf(f.tx, f.tz);
      const prof = s5.profileAt(u);
      const capW = prof.leftWidth + prof.rightWidth + 1.2;
      h.at(f.x, f.z, yaw);
      h.box(0, topY - 0.55, 0, capW, 1.1, 2.8, P.damConcrete);
      for (const sx of [-capW * 0.34, capW * 0.34]) {
        h.box(sx, (topY - 3.6) * 0.5, 0, 1.9, topY + 2.8, 2.4, P.damConcreteMid);
        h.box(sx, -1.2, 0, 3.0, 4.2, 3.4, P.damConcreteDark);
      }
      // Cross-strut midway up tall gorge piers
      if (topY > 9.0) {
        for (const s of [-1, 1]) {
          h.beam([s * capW * 0.34, topY * 0.45, 0], [0, topY - 0.8, 0], 0.48, P.spillwaySteel, 1.15);
        }
        h.box(0, topY * 0.45, 0, capW * 0.72, 0.9, 1.6, P.damConcreteDark);
      }
    }

    // Spillway jump launch-lip pylon warning beacons (u = 158 m, strictly outside barriers)
    const fl = edgeFrame(s5, 158, 0.56, 0.56);
    const lyaw = headingOf(fl.tx, fl.tz);
    h.at(fl.x, fl.z, lyaw);
    for (const side of [-1, 1]) {
      const lx = side * (fl.leftOuter + 1.45);
      h.box(lx, fl.y + 2.4, 0, 0.9, 4.8, 1.2, P.steelDark);
      h.box(lx, fl.y + 4.9, 0, 1.1, 0.35, 1.4, P.hazardYellow);
      batches.glow.push({
        x: fl.x - fl.rx * lx, y: fl.y + 5.35, z: fl.z - fl.rz * lx, yaw: lyaw, sx: 0.48, sy: 0.48, sz: 0.48,
        color: glow(P.sodium, RENDER.neonBrightness * 1.55),
      });
    }
    // High-visibility SPILLWAY sign board on outer right side approaching launch lip (u = 92 m)
    const fa = edgeFrame(s5, 92, 0.56, 0.56);
    h.at(fa.x, fa.z, headingOf(fa.tx, fa.tz));
    const sx = -(fa.rightOuter + 2.4);
    h.box(sx, fa.y + 2.4, 0, 0.35, 4.8, 0.35, P.steelDark);
    h.box(sx, fa.y + 3.8, 0, 4.4, 2.1, 0.24, P.steelDark);
    h.panel(sx, fa.y + 3.8, -0.16, 4.1, 1.85, 'SPILLWAY', 0xffffff, Math.PI);
  }

  // 2. Bespoke 68 m Canyon Hydro Relay Mast & Substation at ARASHI_RELAY_MAST_POS (-77.48, 4.0, 264.52)
  const [mx, my0, mz] = ARASHI_RELAY_MAST_POS;
  const mastYaw = 0.68; // angled cleanly to face approaching cars leaping off s5SpillwayJump
  h.at(mx, mz, mastYaw);

  // Grounded volcanic basalt cliff plinth + stepped concrete hydro substation terrace (y = -3.0..4.0 m)
  h.cylinder(0, 0.2, 0, 23.0, 7.6, P.basaltDark);
  h.box(0, my0 / 2 - 0.62, 0, 17.8, my0 + 0.84, 15.8, P.damConcreteDark);
  for (const side of [-1, 1]) {
    for (let z = -7; z <= 7; z += 2) h.box(side * 8.84, my0 + 1.21, z, 0.12, 2.16, 0.12, P.mastSteel);
    h.box(side * 8.84, my0 + 2.21, 0, 0.16, 0.14, 14, P.cableSteel);
  }
  h.box(0, my0 - 0.35, 0, 18.0, 1.2, 16.0, P.damConcreteMid);

  // Substation switchgear control building + transformer bank + RELAY 04 plaque
  h.box(-5.2, my0 + 2.6, 4.2, 6.8, 4.8, 5.4, P.turbineWall);
  h.box(-5.2, my0 + 5.2, 4.2, 7.4, 0.45, 6.0, P.steelDark);
  h.box(-5.2, my0 + 3.2, 1.4, 5.0, 2.0, 0.24, P.steelDark);
  h.panel(-5.2, my0 + 3.2, 1.24, 4.7, 1.8, 'RELAY 04', 0xffffff, Math.PI);
  for (let i = 0; i < 3; i++) {
    h.box(3.4 + i * 2.2, my0 + 1.8, 4.4, 1.5, 3.2, 2.2, P.steelMid);
    h.cylinder(3.4 + i * 2.2, my0 + 3.8, 4.4, 0.42, 1.4, P.damConcrete);
  }

  // Four-legged tapered industrial steel lattice tower climbing 68.0 m (y = 4.0 -> 72.0 m!)
  const topY = my0 + 68.0; // 72.0 m world Y
  const baseHalf = 5.4;
  const topHalf = 1.25;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      h.beam([sx * baseHalf, my0 + 0.2, sz * baseHalf], [sx * topHalf, topY - 8.0, sz * topHalf], 0.62, P.mastSteel);
    }
  }
  // Horizontal lattice tier frames & X-bracing bays climbing up the 68 m mast
  const tiers = low ? 6 : 10;
  for (let t = 0; t < tiers; t++) {
    const f0 = t / tiers;
    const f1 = (t + 1) / tiers;
    const y0 = my0 + 0.5 + f0 * 59.5;
    const y1 = my0 + 0.5 + f1 * 59.5;
    const w0 = baseHalf * (1 - f0) + topHalf * f0;
    const w1 = baseHalf * (1 - f1) + topHalf * f1;
    h.box(0, y1, 0, w1 * 2.08, 0.38, w1 * 2.08, P.steelDark);
    if (!low) {
      h.beam([-w0, y0, -w0], [w1, y1, -w1], 0.22, P.steelMid);
      h.beam([w0, y0, w0], [-w1, y1, w1], 0.22, P.steelMid);
      h.beam([-w0, y0, w0], [-w1, y1, -w1], 0.22, P.steelMid);
      h.beam([w0, y0, -w0], [w1, y1, w1], 0.22, P.steelMid);
    }
  }

  // Three cantilevered circular microwave-dish & telemetry platforms (y = 32, 48, 60 m) + upper needle spire
  for (const [py, dia] of [[my0 + 28, 12.2], [my0 + 44, 10.6], [my0 + 56, 8.8]] as const) {
    h.cylinder(0, py, 0, dia, 1.2, P.steelDark);
    h.cylinder(0, py + 0.85, 0, dia * 0.94, 0.45, P.mastSteel);
  }
  // Upper telemetry antenna spire reaching exact 68.0 m height (y = 72.0 m)
  h.cylinder(0, topY - 4.0, 0, 1.35, 8.2, P.mastSteel);

  // Unmistakable dusk horizon beacons on the Relay Mast (readable 380+ m out from S5 launch lip!)
  const amberGlow = glow(P.sodium, RENDER.neonBrightness * 1.55);
  const cyanGlow = cityAccent(P.cyanHazard, RENDER.neonBrightness * 1.45, mx, mz);
  const redStrobe = glow(P.beaconRed, RENDER.neonBrightness * 1.8);

  const ringPts = low ? 6 : 8;
  for (let i = 0; i < ringPts; i++) {
    const a = (i / ringPts) * Math.PI * 2;
    batches.glow.push({
      x: mx + Math.sin(a) * 6.2, y: my0 + 28.4, z: mz + Math.cos(a) * 6.2, yaw: a,
      sx: 2.8, sy: 0.34, sz: 0.34, color: amberGlow,
    });
    batches.glow.push({
      x: mx + Math.sin(a) * 5.4, y: my0 + 44.4, z: mz + Math.cos(a) * 5.4, yaw: a,
      sx: 2.5, sy: 0.34, sz: 0.34, color: cyanGlow,
    });
    batches.glow.push({
      x: mx + Math.sin(a) * 4.5, y: my0 + 56.4, z: mz + Math.cos(a) * 4.5, yaw: a,
      sx: 2.1, sy: 0.32, sz: 0.32, color: amberGlow,
    });
  }
  // Vertical corner mast light ribs + crimson aviation crown beacon at y = 72.4 m
  for (let i = 0; i < 4; i++) {
    const a = mastYaw + i * (Math.PI / 2) + Math.PI / 4;
    batches.glow.push({
      x: mx + Math.sin(a) * 3.1, y: my0 + 32.0, z: mz + Math.cos(a) * 3.1, yaw: a,
      sx: 0.24, sy: 44.0, sz: 0.24, color: i % 2 === 0 ? amberGlow : cyanGlow,
    });
  }
  batches.glow.push({ x: mx, y: topY + 0.6, z: mz, yaw: 0, sx: 1.1, sy: 1.8, sz: 1.1, color: redStrobe });
}

/**
 * A7: High-voltage steel lattice transmission pylons carrying power from the S0 Powerhouse
 * switchyard across the lower canyon shelves toward the S6 Relay Substation, plus a canyon
 * lookout platform & sodium gorge floodlight masts illuminating the valley below S5 jump.
 */
function addHydroTransmissionLineAndOverlooks(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 4 tapered steel lattice transmission pylons stepping down the dry west/central gorge shelf
  // (placed well clear of all road ribbons and tailrace water, cables suspended at y = 26..33 m!)
  const pylonAnchors: readonly [number, number, number][] = [
    [-54, -206, 0.25],
    [-72, -32, 0.12],
    [-56, 122, -0.18],
    [-68, 224, -0.22],
  ];
  const validPylons: { x: number; z: number; yaw: number; topY: number; armY1: number; armY2: number }[] = [];

  for (const [px, pz, pyaw] of pylonAnchors) {
    if (!isClearOfAllEdges(route, px, pz, 8.5)) continue;
    if (polyClearance(ARASHI_GORGE_RIVER_POLY, px, pz) < 3.5) continue;
    const height = 34.0;
    const armY1 = 23.0;
    const armY2 = 29.5;
    validPylons.push({ x: px, z: pz, yaw: pyaw, topY: height, armY1, armY2 });

    h.at(px, pz, pyaw);
    // Grounded concrete pad footings
    for (const sx of [-2.4, 2.4]) {
      for (const sz of [-2.4, 2.4]) {
        h.box(sx, 0.4, sz, 1.35, 1.8, 1.35, P.damConcreteDark);
      }
    }
    // Four tapered corner lattice legs meeting at upper neck
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        h.beam([sx * 2.4, 0.8, sz * 2.4], [sx * 0.72, height - 2.0, sz * 0.72], 0.34, P.mastSteel);
      }
    }
    // Horizontal bracing frames & cross-diagonals
    const levels = low ? 4 : 6;
    for (let i = 0; i < levels; i++) {
      const f0 = i / levels;
      const f1 = (i + 1) / levels;
      const y0 = 1.0 + f0 * (height - 4.0);
      const y1 = 1.0 + f1 * (height - 4.0);
      const w0 = 2.4 * (1 - f0) + 0.72 * f0;
      const w1 = 2.4 * (1 - f1) + 0.72 * f1;
      h.box(0, y1, 0, w1 * 2.05, 0.24, w1 * 2.05, P.steelMid);
      if (!low) {
        h.beam([-w0, y0, -w0], [w1, y1, -w1], 0.14, P.steelMid);
        h.beam([w0, y0, w0], [-w1, y1, w1], 0.14, P.steelMid);
      }
    }
    // Two cantilevered cross-arms with vertical ceramic insulator pendants
    for (const [ay, armSpan] of [[armY1, 11.4], [armY2, 9.2]] as const) {
      h.box(0, ay, 0, armSpan, 0.46, 0.52, P.mastSteel);
      for (const side of [-1, 1]) {
        h.beam([side * 1.1, ay + 2.2, 0], [side * (armSpan * 0.48), ay, 0], 0.22, P.steelMid);
        h.cylinder(side * (armSpan * 0.46), ay - 1.1, 0, 0.28, 1.8, P.damConcrete);
      }
    }
    // Spire peak & crimson aviation marker light
    h.beam([0, height - 2.2, 0], [0, height + 2.6, 0], 0.22, P.mastSteel);
    batches.glow.push({
      x: px, y: height + 2.7, z: pz, yaw: 0,
      sx: 0.55, sy: 0.55, sz: 0.55,
      color: glow(P.beaconRed, RENDER.neonBrightness * 1.55),
    });
  }

  // Sagging high-voltage transmission conductors connecting consecutive pylons (y >= 20 m, well above every road!)
  if (validPylons.length >= 2) {
    h.at(0, 0, 0);
    const segs = low ? 4 : 6;
    for (let i = 0; i + 1 < validPylons.length; i++) {
      const a = validPylons[i];
      const b = validPylons[i + 1];
      const axR = Math.cos(a.yaw), azR = -Math.sin(a.yaw);
      const bxR = Math.cos(b.yaw), bzR = -Math.sin(b.yaw);
      for (const [armY, off] of [[a.armY1 - 1.8, 5.2], [a.armY2 - 1.8, 4.2]] as const) {
        for (const side of [-1, 1]) {
          const x0 = a.x + axR * side * off;
          const z0 = a.z + azR * side * off;
          const x1 = b.x + bxR * side * off;
          const z1 = b.z + bzR * side * off;
          for (let k = 0; k < segs; k++) {
            const t0 = k / segs;
            const t1 = (k + 1) / segs;
            const sag0 = -4.2 * Math.sin(t0 * Math.PI);
            const sag1 = -4.2 * Math.sin(t1 * Math.PI);
            h.beam(
              [x0 + (x1 - x0) * t0, armY + sag0, z0 + (z1 - z0) * t0],
              [x0 + (x1 - x0) * t1, armY + sag1, z0 + (z1 - z0) * t1],
              0.08,
              P.cableSteel,
            );
          }
        }
      }
    }
  }

  // Canyon maintenance floodlight masts & warm dusk beacons illuminating the spillway gorge & dam flanks
  const gorgeMasts: readonly [number, number][] = [
    [-112, 168],
    [-198, 198],
    [-40, 178],
    [48, -148],
    [102, -258],
    [-156, -245],
  ];
  for (const [mx, mz] of gorgeMasts) {
    if (!isClearOfAllEdges(route, mx, mz, 7.5)) continue;
    if (polyClearance(ARASHI_GORGE_RIVER_POLY, mx, mz) < 3.5) continue;
    h.at(mx, mz, 0);
    h.box(0, 0.5, 0, 2.0, 1.4, 2.0, P.damConcreteDark);
    h.cylinder(0, 9.5, 0, 0.34, 18.0, P.steelMid);
    h.box(0, 18.4, 0, 3.2, 0.48, 0.85, P.steelDark);
    batches.glow.push({
      x: mx, y: 18.4, z: mz, yaw: 0,
      sx: 2.8, sy: 0.44, sz: 0.65,
      color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.35, mx, mz),
    });
  }
}

/** Adds hydro conduit pipes, rockfall catch-fence stanchions & cable trays along barren canyon climbs. */
function addCanyonRoadsideDressing(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const edges = ['s1EastClimb', 's4bTunnelExit'] as const;
  const step = low ? 32 : 20;
  for (const id of edges) {
    const e = route.edgeById(id);
    if (!e) continue;
    for (let u = 18; u < e.length - 16; u += step) {
      // Leave the Hero Waterfall Gallery window span clear of roadside pipe stanchions
      if (id === 's1EastClimb' && u >= 186 && u <= 284) continue;
      const f = edgeFrame(e, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 2.6;
        const wx = f.x + f.rx * side * lat;
        const wz = f.z + f.rz * side * lat;
        if (!isClearOfAllEdges(route, wx, wz, 2.2)) continue;
        if (polyClearance(ARASHI_GORGE_RIVER_POLY, wx, wz) < 3.0) continue;
        h.at(wx, wz, yaw);
        h.box(0, f.y + 0.35, 0, 0.85, 0.9, 1.2, P.damConcreteDark);
        h.box(0, f.y + 2.2, 0, 0.24, 3.6, 0.24, P.steelMid);
        h.box(0, f.y + 3.1, 0, 0.18, 0.18, step * 0.45, P.cableSteel);
        if (!low && Math.floor(u / step) % 2 === 0) {
          h.box(0, f.y + 1.05, 0, 0.58, 0.58, step * 0.82, P.steelDark);
          batches.glow.push({
            x: wx, y: f.y + 1.65, z: wz, yaw,
            sx: 0.22, sy: 0.32, sz: 0.14,
            color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.1, wx, wz),
          });
        }
      }
    }
  }
}

/**
 * Phase 2 C4 Overhaul: dresses every bare canyon stretch (`s2bRimClimb`, `s3bDamExit`,
 * `jSplit*`/`jRejoin*`, `s5SpillwayJump`, `s6bGorgeReturn`) with an avalanche half-gallery,
 * hydro gatehouse/switchyard, spillway monitoring station & penstock gantry, tailrace maintenance
 * depot, canyon roadside strips, and expanded hydro/alpine signage plaques.
 */
function addArashiCanyonOverhaul(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const placeFacility = (
    edgeId: string,
    u: number,
    side: -1 | 1,
    latExtra: number,
    w: number,
    d: number,
    height: number,
    signLabel: string,
    wallTile: string,
    accentHex: number,
  ) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 4, Math.max(4, u)), 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + latExtra + w * 0.5);
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    // Check center + 4 corners against every compiled edge so no vertex intrudes into any road
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = cx + f.rx * (sx * (w * 0.5 + 0.8)) + f.tx * (sz * (d * 0.5 + 0.8));
        const pz = cz + f.rz * (sx * (w * 0.5 + 0.8)) + f.tz * (sz * (d * 0.5 + 0.8));
        if (!isClearOfRouteEnvelope(route, px, f.y + 1.5, pz, 1.2, 6.8)) return;
      }
    }
    h.at(cx, cz, yaw, f.y);
    // Grounded foundation skirt down into canyon slope so nothing ever floats
    h.box(0, -3.5, 0, w + 1.8, 7.6, d + 1.8, P.damConcreteDark);
    h.box(0, height * 0.5, 0, w, height, d, P.turbineWall);
    h.box(0, height + 0.35, 0, w + 0.8, 0.65, d + 0.8, P.steelDark);
    h.box(0, height + 1.25, 0, w * 0.52, 1.3, d * 0.48, P.steelMid);
    // Road-facing wall panel + illuminated header plaque
    const faceX = side < 0 ? w * 0.5 + 0.08 : -(w * 0.5 + 0.08);
    const faceYaw = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    h.panel(faceX, height * 0.48, 0, d - 1.2, Math.max(3.2, height - 1.6), wallTile, 0xffffff, faceYaw);
    h.panel(faceX + (side < 0 ? 0.08 : -0.08), height - 1.15, 0, Math.min(d - 1.4, 9.6), 1.95, signLabel, 0xffffff, faceYaw);
    // Warm dusk clerestory glow bar facing the road
    batches.glow.push({
      x: cx + f.rx * (-side * (w * 0.5 + 0.2)),
      y: f.y + height - 2.35,
      z: cz + f.rz * (-side * (w * 0.5 + 0.2)),
      yaw: yaw + faceYaw,
      sx: Math.min(d - 2.0, 11.0),
      sy: 0.22,
      sz: 0.22,
      color: glow(accentHex, Math.max(1.0, RENDER.lampBrightness * 1.1)),
    });
  };

  // 1. S2b Rim Climb & S2a Intake Hairpin: concrete avalanche half-gallery (stop cleanly before S1 overpass at u~105!)
  const s2b = route.edgeById('s2bRimClimb');
  if (s2b) {
    emitRoadsideStrip(h, batches, {
      route,
      edge: s2b,
      fromU: 16,
      toU: 92,
      side: 1,
      theme: 'canyon',
      low,
      avalancheGallery: true,
      skipTrees: true,
      seed: 41,
    });
    emitRoadsideStrip(h, batches, {
      route,
      edge: s2b,
      fromU: 12,
      toU: 92,
      side: -1,
      theme: 'canyon',
      low,
      spacing: low ? 28 : 18,
      skipTrees: true,
      seed: 42,
    });
    placeFacility('s2bRimClimb', 34, -1, 2.4, 9.0, 14.0, 7.2, 'AVALANCHE_ZONE', 'HYDRO_WALL_CONCRETE', P.sodium);
  }
  const s2a = route.edgeById('s2aIntakeHairpin');
  if (s2a) {
    emitRoadsideStrip(h, batches, { route, edge: s2a, fromU: 10, toU: s2a.length - 10, side: 1, theme: 'canyon', low, spacing: 20, skipTrees: true, seed: 43 });
    placeFacility('s2aIntakeHairpin', 58, 1, 2.8, 10.0, 14.0, 7.4, 'OVERLOOK_PA', 'HYDRO_WALL_CONCRETE', P.cyanHazard);
  }

  // 2. S3b Dam Exit + J1 Split / J2 Rejoin: Gatehouse, 220kV Switchyard & Tunnel Rescue
  const s3b = route.edgeById('s3bDamExit');
  if (s3b) {
    emitRoadsideStrip(h, batches, { route, edge: s3b, fromU: 8, toU: s3b.length - 8, side: -1, theme: 'canyon', low, spacing: 18, skipTrees: true, seed: 44 });
    emitRoadsideStrip(h, batches, { route, edge: s3b, fromU: 8, toU: s3b.length - 8, side: 1, theme: 'industrial', low, spacing: 22, skipTrees: true, seed: 45 });
    placeFacility('s3bDamExit', 46, -1, 2.6, 10.5, 16.0, 8.2, 'HYDRO_SECTOR_02', 'HYDRO_WALL_CONCRETE', P.sodium);
    placeFacility('s3bDamExit', 52, 1, 2.6, 9.5, 14.0, 7.4, 'SWITCHYARD_220KV', 'HYDRO_WALL_CONCRETE', P.sodiumWarm);
  }
  for (const [edgeId, label] of [
    ['jSplitMain', 'PENSTOCK_HIGH'],
    ['jSplitBranch', 'DAM_DISPATCH'],
    ['jRejoinMain', 'TUNNEL_RESCUE'],
    ['jRejoinBranch', 'TURBINE_BAY_HALL'],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 6, toU: e.length - 6, side: -1, theme: 'industrial', low, spacing: 18, skipTrees: true, seed: 46 });
    emitRoadsideStrip(h, batches, { route, edge: e, fromU: 6, toU: e.length - 6, side: 1, theme: 'canyon', low, spacing: 18, skipTrees: true, seed: 47 });
    placeFacility(edgeId, e.length * 0.5, 1, 2.6, 8.5, 12.0, 7.2, label, 'HYDRO_WALL_CONCRETE', P.sodium);
    placeFacility(edgeId, e.length * 0.5, -1, 2.6, 8.5, 12.0, 7.2, label, 'HYDRO_WALL_CONCRETE', P.cyanHazard);
  }

  // 3. S5 Spillway Jump (409 m): monitoring station, pipe gantries & canyon dressing (GPU-instanced pines handle trees)
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    emitRoadsideStrip(h, batches, {
      route,
      edge: s5,
      fromU: 14,
      toU: s5.length - 14,
      side: -1,
      theme: 'canyon',
      low,
      spacing: low ? 26 : 16,
      skipTrees: true,
      seed: 48,
    });
    emitRoadsideStrip(h, batches, {
      route,
      edge: s5,
      fromU: 14,
      toU: s5.length - 14,
      side: 1,
      theme: 'industrial',
      low,
      spacing: low ? 28 : 18,
      overheadPipes: true,
      skipTrees: true,
      seed: 49,
    });
    // Keep the S5 jump drop-off & canyon vista open: compact hydro monitoring & gauge cabins on setbacks
    placeFacility('s5SpillwayJump', 68, 1, 4.2, 8.5, 13.0, 6.2, 'SPILLWAY_MONITOR', 'HYDRO_WALL_CONCRETE', P.sodium);
    placeFacility('s5SpillwayJump', 248, 1, 4.2, 8.5, 13.0, 6.2, 'FLOW_GAUGE', 'HYDRO_WALL_CONCRETE', P.cyanHazard);
    placeFacility('s5SpillwayJump', 328, -1, 4.0, 9.0, 14.0, 6.6, 'DAM_DISPATCH', 'HYDRO_WALL_CONCRETE', P.cyanHazard);
  }

  // 4. S6b Gorge Return (223 m) & S0 Tailrace approach: Tailrace Maintenance Depot & canyon dressing
  const s6b = route.edgeById('s6bGorgeReturn');
  if (s6b) {
    emitRoadsideStrip(h, batches, { route, edge: s6b, fromU: 12, toU: s6b.length - 12, side: -1, theme: 'industrial', low, spacing: 20, overheadPipes: true, skipTrees: true, seed: 50 });
    emitRoadsideStrip(h, batches, { route, edge: s6b, fromU: 12, toU: s6b.length - 12, side: 1, theme: 'canyon', low, spacing: 18, skipTrees: true, seed: 51 });
    placeFacility('s6bGorgeReturn', 66, -1, 3.8, 10.5, 18.0, 7.6, 'TAILRACE_DEPOT', 'HYDRO_WALL_CONCRETE', P.sodium);
    placeFacility('s6bGorgeReturn', 152, 1, 3.8, 9.5, 14.0, 6.8, 'TURBINE_BAY_HALL', 'HYDRO_WALL_CONCRETE', P.cyanHazard);
  }
}

/** Emits all A0, A1, A3, A5, A6 & A7 hero hydro-dam structures into the shared `Harbour` mesh + batches. */
export function emitArashiDamStructures(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addPowerhouseAndGateway(h, batches, low);
  addFootbridgeAndCableway(h, batches, route, low);
  addArashiArchDam(h, batches, route, low);
  addSpillwayViaductAndRelayMast(h, batches, route, low);
  addHydroTransmissionLineAndOverlooks(h, batches, route, low);
  addCanyonRoadsideDressing(h, batches, route, low);
  addArashiCanyonOverhaul(h, batches, route, low);
}

/** Crew, marshal & touge cars parked across Arashi Powerhouse apron, Gorge Substation & S6 return. */
export function arashiYardCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const crews = [apex, redshift, pixel] as const;
  const models = ['arcade-coupe', 'bay-muscle', 'kanjo-hatch', 'sirocco-gt', 'helios-lt', 'solstice-gt'] as const;
  const spots: DisplayCar[] = [
    // S0 Powerhouse apron (5 cars)
    { x: -17.5, y: 0.12, z: -160, yaw: 0.96, crew: apex, modelId: 'arcade-coupe', wing: 'gt', groupKey: 'arashi-yard' },
    { x: -17.8, y: 0.12, z: -144, yaw: 1.04, crew: redshift, modelId: 'bay-muscle', wing: 'ducktail', groupKey: 'arashi-yard' },
    { x: -17.5, y: 0.12, z: -128, yaw: 0.92, crew: pixel, modelId: 'kanjo-hatch', wing: 'gt', groupKey: 'arashi-yard' },
    { x: -17.8, y: 0.12, z: -112, yaw: 1.02, crew: apex, modelId: 'sirocco-gt', wing: 'gt', groupKey: 'arashi-yard' },
    { x: -17.5, y: 0.12, z: -96, yaw: 0.98, crew: redshift, modelId: 'helios-lt', wing: 'ducktail', groupKey: 'arashi-yard' },
    // S0 East Tailrace deck & S6b return service apron (7 more candidates along clear road flanks)
  ];
  const extraAnchors: readonly [string, number, -1 | 1][] = [
    ['s0Tailrace', 64, 1],
    ['s0Tailrace', 82, 1],
    ['s0Tailrace', 100, 1],
    ['s6bGorgeReturn', 50, -1],
    ['s6bGorgeReturn', 68, -1],
    ['s6bGorgeReturn', 86, -1],
    ['s6bGorgeReturn', 142, 1],
    ['s6bGorgeReturn', 160, 1],
    ['s1EastClimb', 92, 1],
    ['s1EastClimb', 110, 1],
  ];
  extraAnchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 6, u), 0.56, 0.56);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.4);
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, x, f.y + 0.5, z, 2.0, 5.0)) return;
    spots.push({
      x,
      y: f.y + 0.12,
      z,
      yaw: headingOf(f.tx, f.tz) + (side > 0 ? -0.42 : 0.42),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: `arashi-outpost-${i % 3}`,
    });
  });
  return spots.filter(c => isClearOfRouteEnvelope(route, c.x, c.y + 0.4, c.z, 1.8, 5.0));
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

/** Spectators & hydro marshals across Powerhouse apron, Gorge Return, Dam Overlooks & S1 Climb (empty on gfx=low). */
export function arashiSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const cars = arashiYardCars(route);
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];
  // S0 Powerhouse apron (stand along front kerb line strictly clear of parked cars at x = -17.5..-17.8)
  for (let i = 0; i < 20; i++) {
    const x = -14.2 - (i % 2) * 0.65;
    const z = -170 + i * 4.1;
    if (!isClearOfAllEdges(route, x, z, 2.2)) continue;
    if (!isClearOfParkedCars(x, z, cars)) continue;
    list.push({
      x,
      y: 0.16,
      z,
      yaw: Math.PI * 0.5 + ((i % 3) - 1) * 0.18,
      pose: poses[i % poses.length],
    });
  }
  // Additional roadside overlook & hairpin spectator clusters (placed strictly clear of parked cars!)
  const clusters: readonly [string, readonly number[], -1 | 1][] = [
    // East Tailrace Deck: cars sit at u = 64, 82, 100 -> spectators gather cleanly in the open viewing bays between them
    ['s0Tailrace', [48, 52, 56, 71, 75, 89, 93, 108, 112], 1],
    ['s2aIntakeHairpin', [34, 42, 50, 58, 66, 74, 82, 90], 1],
    ['s6aGorgeHairpin', [22, 30, 38, 46, 54, 62, 70, 78], 1],
    // S6b Gorge Return: cars sit at u = 50, 68, 86 -> spectators stand cleanly in open gaps
    ['s6bGorgeReturn', [38, 42, 57, 61, 75, 79, 94, 98, 106, 112], -1],
  ];
  let idx = 0;
  for (const [edgeId, us, side] of clusters) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let k = 0; k < us.length; k++) {
      const f = edgeFrame(e, Math.min(e.length - 4, us[k]), 0.56, 0.56);
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.15 + (k % 2) * 0.6);
      const x = f.x + f.rx * lat;
      const z = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, x, f.y + 0.5, z, 1.4, 4.0)) continue;
      if (!isClearOfParkedCars(x, z, cars)) continue;
      list.push({
        x,
        y: f.y + 0.14,
        z,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
        pose: poses[idx++ % poses.length],
      });
    }
  }
  return list;
}
