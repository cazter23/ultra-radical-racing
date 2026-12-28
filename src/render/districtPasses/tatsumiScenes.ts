// Phase 3 hero scenes, ground continuity & GPU-instanced coastal craft for Course 6
// ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Node-safe, deterministic local hashes, zero colliders, zero per-frame allocations,
// graceful `gfx=low` scaling, and full GPU disposal (`userData.disposeMaterial = true`).
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  collectRouteExclusions,
  groundHash,
  GroundMeshBuilder,
  pointInPolygon2D,
} from '../groundContinuityPlan';
import type { Harbour } from '../harbourArt';
import {
  buildInstancedFoliageMesh,
  createCoastalCedarGeometry,
  createPampasScrubGeometry,
  createTetrapodGeometry,
  type FoliageInstance,
} from '../instancedFoliage';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfTatsumiRoads,
  TATSUMI_PALETTE as P,
  tatsumiPaDeckAnchor,
  tatsumiRefineryAnchor,
  tatsumiTollCanopyAnchor,
} from './tatsumiCommon';

/** Open East Tokyo Bay water exclusion polygon (east of seawall at x = +21 m). */
export const TATSUMI_EAST_BAY_POLY: readonly XZ[] = [
  [21, -2200],
  [2620, -2200],
  [2620, 1800],
  [21, 1800],
];

/** Open South Tokyo Bay channel separating the reclaimed island (z <= 352) from the Offshore Airport Island. */
export const TATSUMI_SOUTH_BAY_POLY: readonly XZ[] = [
  [-1100, 352],
  [2620, 352],
  [2620, 2200],
  [-1100, 2200],
];

interface KeepoutBox {
  readonly cx: number;
  readonly cz: number;
  readonly ax: number;
  readonly az: number;
  readonly hu: number;
  readonly hv: number;
}

function buildKeepouts(route: NetworkRoute, plan?: NetworkCityPlan): KeepoutBox[] {
  const out: KeepoutBox[] = [];
  if (plan) {
    for (const b of plan.buildings) {
      const f = b.footprint;
      out.push({ cx: f.cx, cz: f.cz, ax: f.ax, az: f.az, hu: f.hu + 2.2, hv: f.hv + 2.2 });
    }
  }
  const pa = tatsumiPaDeckAnchor(route);
  out.push({ cx: pa.x, cz: pa.z, ax: pa.tx, az: pa.tz, hu: 30, hv: 11 });
  const ref = tatsumiRefineryAnchor(route);
  out.push({ cx: ref.x, cz: ref.z, ax: ref.tx, az: ref.tz, hu: 36, hv: 28 });
  return out;
}

function insideKeepout(keepouts: readonly KeepoutBox[], x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < keepouts.length; i++) {
    const k = keepouts[i];
    const dx = x - k.cx;
    const dz = z - k.cz;
    const u = Math.abs(dx * k.ax + dz * k.az);
    const v = Math.abs(-dx * k.az + dz * k.ax);
    if (u <= k.hu + pad && v <= k.hv + pad) return true;
  }
  return false;
}

// ============================================================================
// Scene 1: Sunset Bridge — large ship low below viaduct, parallel bay ramp,
//          spaced translucent coastal wind screens on S1 (cleared on S2).
// ============================================================================

/**
 * Large 118 m Tokyo Bay Ro-Ro Ship (`MV TATSUMI MARU`) gliding low below the elevated S1
 * Rainbow Viaduct deck (`x = 76, z = -196`) to establish unmistakable 13 m bridge height,
 * plus a distant parallel elevated bay feeder viaduct for golden-hour parallax.
 */
function emitSunsetBridgeShipAndRamp(h: Harbour, batches: CityBatches, low: boolean): void {
  // 1. Large Ro-Ro Cargo Vessel low below S1 elevated viaduct span (deck overhead y ~ 9.5..11.5 m)
  // Positioned cleanly between marina (x <= 57) and hydrofoil lane (x = 115); bow reaches z = -254
  // underneath the elevated span at y <= 4.6 m (well below roadY - 0.25) while superstructure sits aft at z = -156.
  const shipX = 76;
  const shipZ = -196;
  const shipYaw = 0.08;
  h.at(shipX, shipZ, shipYaw);
  // Dark-red boot-top waterline & deep navy flared hull (116 m long x 17.6 m beam)
  h.box(0, 0.45, 0, 17.6, 1.4, 110, P.refineryRust);
  h.box(0, 2.25, 0, 17.4, 2.4, 108, P.hullNavy);
  h.box(0, 3.65, 0, 17.8, 0.42, 109, P.hullWhite);
  // Sculpted raked bow prow pointing North (-Z) beneath the viaduct
  h.box(0, 1.8, -58, 12.6, 3.2, 10, P.hullNavy);
  h.box(0, 2.4, -64, 6.8, 3.6, 6.5, P.hullNavy);
  h.box(0, 3.8, -58, 13.0, 0.35, 10.5, P.hullWhite);
  // Low upper car-deck coaming & stacked coastal container rows midship (y <= 5.8 m, clear of bridge)
  h.box(0, 4.35, -18, 15.2, 1.1, 62, P.steelSlate);
  const deckColors = [P.hullOrange, P.tealCyan, P.lngStripe, P.hullWhite, P.steelSilver] as const;
  for (let zi = 0; zi < 4; zi++) {
    const cz = -36 + zi * 13.5;
    for (const sx of [-4.4, 0, 4.4]) {
      const col = deckColors[(zi * 3 + (sx > 0 ? 2 : sx < 0 ? 0 : 1)) % deckColors.length];
      h.box(sx, 5.2, cz, 3.2, 1.5, 11.2, col);
    }
  }
  // Aft 5-deck white navigation bridge superstructure (local z = +38 -> world z = -158, completely open sky)
  h.box(0, 7.6, 37, 15.6, 7.8, 16.5, P.hullWhite);
  h.box(0, 12.4, 35, 14.2, 2.6, 11.5, P.hullWhite);
  h.box(0, 12.8, 30.2, 16.8, 1.4, 3.2, P.hullWhite); // bridge wings
  h.box(0, 13.0, 28.5, 16.2, 0.9, 0.35, P.glassBlue); // panoramic bridge window
  h.box(0, 10.2, 28.6, 13.2, 0.85, 0.35, P.glassBlue);
  // Twin maritime orange/navy exhaust funnels + radar mast
  h.cylinder(0, 15.2, 42, 3.2, 5.4, P.hullOrange);
  h.cylinder(0, 17.6, 42, 3.35, 1.1, P.steelDark);
  if (!low) {
    h.cylinder(0, 16.4, 33, 0.45, 5.8, P.steelSilver);
    h.box(0, 18.2, 33, 5.2, 0.32, 0.32, P.steelSilver);
  }
  batches.glow.push(
    {
      x: shipX + Math.sin(shipYaw) * 33,
      y: 19.6,
      z: shipZ + Math.cos(shipYaw) * 33,
      yaw: shipYaw,
      sx: 0.9,
      sy: 0.9,
      sz: 0.9,
      color: cityAccent(P.amberGold, RENDER.neonBrightness * 1.4, shipX, shipZ),
    },
    {
      x: shipX - Math.cos(shipYaw) * 8.2 + Math.sin(shipYaw) * 30,
      y: 13.4,
      z: shipZ + Math.sin(shipYaw) * 8.2 + Math.cos(shipYaw) * 30,
      yaw: shipYaw,
      sx: 0.55,
      sy: 0.55,
      sz: 0.55,
      color: cityAccent(P.beaconRed, RENDER.neonBrightness * 1.5, shipX, shipZ),
    },
  );

  // 2. Parallel distant Tokyo Bay elevated expressway feeder ramp inside the East bay loop
  // (x = 98..210, z = -340..-368, y = 11.2 m, strictly clear of S1 and hydrofoil/barge lanes)
  const rampPts: readonly [number, number][] = [
    [136, -342],
    [164, -350],
    [192, -356],
    [220, -354],
  ];
  for (let i = 0; i < rampPts.length - 1; i++) {
    const [x0, z0] = rampPts[i];
    const [x1, z1] = rampPts[i + 1];
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = headingOf(x1 - x0, z1 - z0);
    h.at(mx, mz, yaw);
    h.box(0, 10.6, 0, 11.4, 1.2, len + 0.8, P.concreteMid);
    h.box(0, 11.6, 0, 11.8, 0.75, len + 0.8, P.concreteLight);
    // Marine concrete pier columns descending into Tokyo Bay water
    h.box(0, 4.8, 0, 2.6, 11.2, 2.4, P.concreteDark);
    h.box(0, -0.3, 0, 5.4, 1.8, 5.2, P.seawallStone);
    if (!low) {
      // Highway light poles along the parallel feeder viaduct
      h.box(-5.2, 15.2, 0, 0.24, 7.2, 0.24, P.steelSlate);
      h.box(-4.2, 18.6, 0, 2.0, 0.22, 0.32, P.steelSilver);
      batches.glow.push({
        x: mx - Math.cos(yaw) * 3.8,
        y: 18.4,
        z: mz + Math.sin(yaw) * 3.8,
        yaw,
        sx: 1.1,
        sy: 0.16,
        sz: 0.32,
        color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.1, mx, mz),
      });
    }
  }
}

/**
 * Emits spaced translucent wind-screen frames along `s1RainbowViaduct` (leaving wide open bay windows
 * and clearing them completely on `s2BayHop`) plus returns glass quad positions for `tatsumi-windscreens`.
 */
function emitViaductWindScreenFrames(
  h: Harbour,
  route: NetworkRoute,
  low: boolean,
  glassQuads: number[],
): void {
  const s1 = route.edgeById('s1RainbowViaduct');
  if (!s1) return;
  const step = low ? 12 : 8;
  // Spaced bays: 24 m screen followed by 24 m open ocean view along the elevated viaduct climb & curve
  for (let u = 180; u <= s1.length - 86; u += step) {
    const cycle = (u - 180) % 48;
    if (cycle >= 24) continue;
    const f = edgeFrame(s1, u + step * 0.5, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const side = -1; // outer north/west edge toward the bay loop
    const lat = side * (f.leftOuter + 0.92);
    const wx = f.x + f.rx * lat;
    const wz = f.z + f.rz * lat;
    if (!isClearOfTatsumiRoads(route, wx, f.y + 1.5, wz, 0.55)) continue;

    h.at(wx, wz, yaw, f.y);
    // Crisp brushed-steel wind-screen posts & top rail (no opaque blue slab!)
    h.box(0, 0.45, 0, 0.34, 0.9, step + 0.1, P.concreteLight);
    h.box(0, 1.9, -step * 0.5, 0.24, 3.0, 0.24, P.steelSilver);
    h.box(0, 1.9, step * 0.5, 0.24, 3.0, 0.24, P.steelSilver);
    h.box(0, 3.38, 0, 0.22, 0.16, step + 0.12, P.steelWhite);

    // Emit translucent wind-screen glass quad (double-sided triangles)
    const half = step * 0.48;
    const x0 = wx - f.tx * half;
    const z0 = wz - f.tz * half;
    const x1 = wx + f.tx * half;
    const z1 = wz + f.tz * half;
    const yBot = f.y + 0.92;
    const yTop = f.y + 3.30;
    glassQuads.push(
      x0, yBot, z0, x1, yBot, z1, x1, yTop, z1,
      x0, yBot, z0, x1, yTop, z1, x0, yTop, z0,
    );
  }
}

// ============================================================================
// Scene 2: Immersed Bay Tube — structural hoops, blue service lighting,
//          condensation streaks, recessed emergency galleries & 3 deep
//          underwater observation bays with marine silhouettes.
// ============================================================================

function emitImmersedTubeUpgrade(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  glassQuads: number[],
): void {
  const s3 = route.edgeById('s3ImmersedTube');
  if (!s3) return;
  const tunnel = s3.definition.tunnels?.[0];
  if (!tunnel) return;

  // 1. Structural steel box-rib hoops, cool blue service lighting, condensation streaks & recessed emergency galleries
  const hoopStep = low ? 24 : 14;
  for (let u = tunnel.startU + 8; u < tunnel.endU - 8; u += hoopStep) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lOff = f.leftOuter + 0.62;
    const rOff = f.rightOuter + 0.62;
    const span = lOff + rOff;
    const midX = (lOff - rOff) * 0.5;
    h.at(f.x, f.z, yaw, f.y);

    // Heavy arched steel tube hoop (columns outside barriers + overhead beam at +7.75 m >= 7.0 m headroom!)
    h.box(lOff, 3.85, 0, 0.52, 7.6, 0.68, P.steelSlate);
    h.box(-rOff, 3.85, 0, 0.52, 7.6, 0.68, P.steelSlate);
    h.box(midX, 7.82, 0, span + 0.6, 0.52, 0.72, P.steelDeep);
    // Twin overhead jet-fan ventilation pods strictly at +7.56 m (height 0.64 -> bottom +7.24 m >= 7.0 m headroom!)
    if (!low && Math.floor((u - tunnel.startU) / hoopStep) % 3 === 1) {
      for (const fx of [-2.8, 2.8]) {
        h.box(fx, 7.56, 0, 0.72, 0.64, 2.4, P.steelSilver);
        h.box(fx, 7.56, 0, 0.76, 0.16, 2.46, P.tealCyan);
      }
    }
    // Cool underwater blue-cyan longitudinal service strip & subtle vertical condensation streak
    for (const side of [-1, 1] as const) {
      const px = side > 0 ? lOff + 0.14 : -(rOff + 0.14);
      h.box(px, 4.9, 0, 0.16, 0.24, hoopStep + 0.5, P.tealCyan);
      if (!low) {
        // Subtle damp vertical mineral/condensation streak down the tiled lining
        h.box(px + side * 0.04, 3.2, 3.6, 0.08, 3.8, 0.65, P.steelSlate);
      }
    }
    // Recessed emergency gallery alcove cleanly flush OUTSIDE the left wall (`lOff + 0.45`)
    if (Math.floor((u - tunnel.startU) / hoopStep) % 4 === 2) {
      h.box(lOff + 0.52, 2.35, 2.5, 0.42, 2.6, 1.9, P.steelDark);
      h.box(lOff + 0.34, 2.25, 2.5, 0.16, 2.2, 1.35, P.lngStripe);
      batches.glow.push({
        x: f.x - f.rx * (lOff + 0.22) + f.tx * 2.5,
        y: f.y + 3.68,
        z: f.z - f.rz * (lOff + 0.22) + f.tz * 2.5,
        yaw,
        sx: 0.26,
        sy: 0.24,
        sz: 1.55,
        color: cityAccent(P.etcGreen, RENDER.neonBrightness * 1.45, f.x, f.z),
      });
    }
  }

  // 2. Three deep underwater observation bays recessed into the OUTER right wall (`side = +1`)
  // along the sweeping -95° L immersed curve so oncoming drivers look straight into the blue-green depths!
  const bayUs = low ? [220, 330] : [188, 272, 356];
  for (let bi = 0; bi < bayUs.length; bi++) {
    const bu = bayUs[bi];
    const f = edgeFrame(s3, bu, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const rWall = -(f.rightOuter + 0.72); // local -X = road right (+rx, +rz)
    const bayLen = 22.0;
    const bayDepth = 5.4;
    h.at(f.x, f.z, yaw, f.y);

    // Deep blue-green aquarium chamber box recessed outside the right tube wall (100% clear of road)
    h.box(rWall - bayDepth, 3.7, 0, 0.45, 5.4, bayLen + 0.4, 0x0b3a4a); // back ocean depth wall
    h.box(rWall - bayDepth * 0.5, 6.45, 0, bayDepth + 0.6, 0.45, bayLen + 0.4, 0x104c5e); // glowing ceiling
    h.box(rWall - bayDepth * 0.5, 0.95, 0, bayDepth + 0.6, 0.45, bayLen + 0.4, 0x0c3442); // seabed shelf
    for (const endZ of [-bayLen * 0.5, bayLen * 0.5]) {
      h.box(rWall - bayDepth * 0.5, 3.7, endZ, bayDepth + 0.5, 5.4, 0.55, 0x123e4f);
    }
    // Heavy steel pressure-glass window surround & vertical viewing mullions
    h.box(rWall - 0.1, 1.15, 0, 0.65, 0.55, bayLen + 0.6, P.steelDark);
    h.box(rWall - 0.1, 6.25, 0, 0.65, 0.55, bayLen + 0.6, P.steelDark);
    for (let mz = -bayLen * 0.5; mz <= bayLen * 0.5 + 0.1; mz += bayLen / 4) {
      h.box(rWall - 0.1, 3.7, mz, 0.55, 5.4, 0.42, P.steelSlate);
    }
    // Submerged structural seabed pilings, mooring chains & dark suspended marine silhouettes (manta / schooling fish)
    h.cylinder(rWall - 3.6, 3.7, -5.5, 0.72, 5.2, 0x0d2834);
    h.cylinder(rWall - 4.1, 3.7, 6.2, 0.68, 5.2, 0x0d2834);
    // Suspended manta ray / large pelagic silhouette hovering mid-water behind glass
    h.box(rWall - 2.6, 3.9, bi % 2 === 0 ? -1.5 : 2.0, 1.4, 0.24, 4.2, 0x09222d, 0.18);
    h.box(rWall - 2.7, 3.85, bi % 2 === 0 ? -1.5 : 2.0, 2.2, 0.16, 1.5, 0x09222d, 0.12);
    if (!low) {
      for (let fi = 0; fi < 5; fi++) {
        const fz = -7.2 + fi * 3.4;
        const fy = 2.4 + ((fi + bi) % 3) * 1.05;
        h.box(rWall - 1.9 - (fi % 2) * 0.9, fy, fz, 0.22, 0.34, 1.15, 0x11495c);
      }
    }
    // Luminous overhead blue-green caustic glow strips inside the recessed tank
    for (const gz of [-6.0, 0, 6.0]) {
      const gx = f.x + f.rx * (f.rightOuter + 2.8) + f.tx * gz;
      const gzW = f.z + f.rz * (f.rightOuter + 2.8) + f.tz * gz;
      batches.glow.push({
        x: gx,
        y: f.y + 6.05,
        z: gzW,
        yaw,
        sx: 1.6,
        sy: 0.16,
        sz: 4.8,
        color: cityAccent(0x28e4d8, RENDER.neonBrightness * 1.45, gx, gzW),
      });
    }
    // Translucent cyan observation glass plane spanning the bay opening
    const wx = f.x + f.rx * (f.rightOuter + 0.78);
    const wz = f.z + f.rz * (f.rightOuter + 0.78);
    const half = bayLen * 0.49;
    const x0 = wx - f.tx * half;
    const z0 = wz - f.tz * half;
    const x1 = wx + f.tx * half;
    const z1 = wz + f.tz * half;
    glassQuads.push(
      x0, f.y + 1.35, z0, x1, f.y + 1.35, z1, x1, f.y + 6.0, z1,
      x0, f.y + 1.35, z0, x1, f.y + 6.0, z1, x0, f.y + 6.0, z0,
    );
  }

  // 3. Heavy marine concrete wing-walls anchoring BOTH S3 portal vent towers cleanly into the ground cutting
  for (const [pu, dir] of [[tunnel.startU, -1], [tunnel.endU, 1]] as const) {
    const f = edgeFrame(s3, pu, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 5.2;
    h.at(f.x, f.z, yaw);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      // Stepped portal concrete abutment plinth & outer retaining wing-wall sealing the ground cutout seam
      h.box(px + side * 4.5, 0.9, dir * 5.0, 9.2, 3.8, 12.0, P.concreteMid);
      h.box(px + side * 4.5, 2.9, dir * 5.0, 9.6, 0.42, 12.4, P.concreteLight);
      h.box(px + side * 9.8, 0.25, dir * 9.5, 5.2, 2.2, 14.0, P.seawallStone);
    }
  }

  // 4. Warm marina sailboat masts rising past the West exit lip of S3 (`x ~ -815, z ~ 165`)
  const mastSpots: readonly [number, number, number][] = [
    [-818, 148, 16.5],
    [-824, 164, 19.0],
    [-815, 180, 15.0],
    [-826, 196, 18.0],
  ];
  for (const [mx, mz, mh] of mastSpots) {
    if (!isClearOfTatsumiRoads(route, mx, 1.0, mz, 6.0)) continue;
    h.at(mx, mz, 0.25);
    h.box(0, 0.65, 0, 4.0, 1.5, 11.5, P.hullWhite);
    h.box(0, 1.5, 0, 4.1, 0.35, 11.6, P.hullNavy);
    h.cylinder(0, mh * 0.5 + 1.0, 0, 0.22, mh, P.steelSilver);
    h.beam([0, mh + 0.5, 0], [0, 1.8, 5.2], 0.08, P.steelSilver);
    h.beam([0, mh + 0.5, 0], [0, 1.8, -5.2], 0.08, P.steelSilver);
  }
}

// ============================================================================
// Scene 3: Offshore Bay Airport Island, Toll Express Rhythm & PA Marina Terrace
// ============================================================================

/**
 * Offshore Tokyo Bay Airport Island clearly separated across open South-East bay water,
 * aligned along the exact `(0.86, 0.51)` glideslope of the animated approach airliner:
 * armoured seawall apron, 760 m Runway 05/23, over-water Approach Lighting System (ALS) trestle piers,
 * 56 m curved Airport Control Tower, gull-wing passenger terminal & parked scale airliners.
 */
function emitOffshoreAirportIsland(h: Harbour, batches: CityBatches, low: boolean): void {
  // Island centered at (375, 587) with runway axis along local +Z = (0.86, 0.51) -> yaw = atan2(0.86, 0.51)
  // Touchdown threshold sits at local z = -190 -> world (212, 490), ALS piers run z = -220..-350 -> world (186..74, 475..408)
  // strictly over open South-East Tokyo Bay water, visible right ahead from S4, Toll Express & S6!
  const islandCx = 375;
  const islandCz = 587;
  const fx = 0.86014;
  const fz = 0.51006;
  const yaw = headingOf(fx, fz);
  const toWorld = (lx: number, lz: number): [number, number] => [
    islandCx + lx * fz + lz * fx,
    islandCz - lx * fx + lz * fz,
  ];
  h.at(islandCx, islandCz, yaw);

  // 1. Reclaimed offshore airport island caisson & armoured seawall apron (140 m wide x 720 m long)
  h.box(0, 0.35, 0, 142, 1.6, 720, 0x6c7379);
  h.box(-71.5, 1.25, 0, 3.2, 0.7, 724, P.seawallStone);
  h.box(71.5, 1.25, 0, 3.2, 0.7, 724, P.seawallStone);
  h.box(0, 1.25, -360.5, 144, 0.7, 3.2, P.seawallStone);

  // 2. Runway 05/23 dark asphalt strip (34 m wide x 680 m long at local x = +26 facing the bay)
  const rwX = 26;
  h.box(rwX, 1.22, 0, 34, 0.16, 680, 0x262c34);
  h.box(rwX - 15.6, 1.32, 0, 0.9, 0.08, 674, P.hullWhite);
  h.box(rwX + 15.6, 1.32, 0, 0.9, 0.08, 674, P.hullWhite);
  for (const endZ of [-322, 322]) {
    for (let k = -11; k <= 11; k += 4.4) {
      h.box(rwX + k, 1.33, endZ, 1.6, 0.08, 18, P.hullWhite);
    }
  }
  for (let rz = -270; rz <= 270; rz += 46) {
    h.box(rwX, 1.33, rz, 1.1, 0.08, 24, P.hullWhite);
  }
  for (let rz = -320; rz <= 320; rz += low ? 92 : 54) {
    const isEnd = Math.abs(rz) >= 300;
    const hex = isEnd ? (rz < 0 ? P.etcGreen : P.beaconRed) : P.sodiumWarm;
    for (const dx of [-16.8, 16.8]) {
      const [wx, wz] = toWorld(rwX + dx, rz);
      batches.glow.push({
        x: wx,
        y: 1.75,
        z: wz,
        yaw,
        sx: 1.4,
        sy: 0.65,
        sz: 1.4,
        color: cityAccent(hex, RENDER.neonBrightness * 1.45, wx, wz),
      });
    }
  }

  // 3. Over-water Approach Lighting System (ALS) trestle piers extending WNW into open bay water
  for (let i = 0; i < 5; i++) {
    const pz = -384 - i * 30;
    const barW = 22 - i * 1.6;
    h.box(rwX, 1.6, pz, barW, 4.4, 2.2, P.concreteMid);
    h.box(rwX, 3.85, pz, barW + 2, 0.5, 1.6, P.steelSilver);
    for (const lx of [-7.5, 0, 7.5]) {
      const [wx, wz] = toWorld(rwX + lx, pz);
      batches.glow.push({
        x: wx,
        y: 4.45,
        z: wz,
        yaw,
        sx: 1.5,
        sy: 0.75,
        sz: 1.5,
        color: cityAccent(i < 2 ? P.beaconRed : 0xfff4d6, RENDER.neonBrightness * 1.65, wx, wz),
      });
    }
  }

  // 4. Iconic 58 m Curved Airport Control Tower on the bay-facing apron side (`local x = -34, z = -140`)
  const twX = -34;
  const twZ = -140;
  h.cylinder(twX, 24, twZ, 9.2, 46, P.concreteLight);
  h.cylinder(twX, 46, twZ, 11.8, 4.2, P.steelWhite);
  h.cylinder(twX, 50.2, twZ, 16.4, 5.2, P.glassBlue);
  h.cylinder(twX, 53.4, twZ, 18.2, 1.5, P.steelWhite);
  h.cylinder(twX, 56.8, twZ, 5.6, 5.2, P.lngWhite);
  h.cylinder(twX, 60.2, twZ, 3.4, 1.8, P.lngWhite);
  const [twWx, twWz] = toWorld(twX, twZ);
  batches.glow.push(
    {
      x: twWx,
      y: 50.4,
      z: twWz,
      yaw,
      sx: 15.2,
      sy: 0.65,
      sz: 15.2,
      color: cityAccent(P.tealCyan, RENDER.neonBrightness * 1.25, twWx, twWz),
    },
    {
      x: twWx,
      y: 62.0,
      z: twWz,
      yaw,
      sx: 1.6,
      sy: 1.2,
      sz: 1.6,
      color: cityAccent(P.beaconRed, RENDER.neonBrightness * 1.75, twWx, twWz),
    },
  );

  // 5. Long Sweeping Gull-Wing Passenger Terminal along the south flank of the island (`local x = -38`)
  h.box(-38, 8.2, 30, 34, 14.5, 280, P.concreteLight);
  h.box(-20.8, 9.0, 30, 0.8, 8.8, 266, P.glassBlue);
  h.box(-34, 16.8, 30, 46, 2.2, 298, P.steelWhite);
  h.box(-40, 18.4, 30, 22, 1.6, 250, P.steelSilver);
  for (let gz = -75; gz <= 135; gz += 46) {
    h.box(-12, 6.2, gz, 18, 4.2, 4.4, P.steelWhite);
    h.box(-6, 3.2, gz, 1.8, 5.2, 1.8, P.steelSlate);
  }
  const [termWx, termWz] = toWorld(-15, 30);
  batches.glow.push({
    x: termWx,
    y: 15.2,
    z: termWz,
    yaw,
    sx: 0.5,
    sy: 0.45,
    sz: 264,
    color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.15, termWx, termWz),
  });

  // 6. Two parked widebody airliners at the terminal gates (for unmistakable airport scale!)
  const gateZs = low ? [-28] : [-28, 96];
  for (const gz of gateZs) {
    h.box(-2, 4.4, gz, 36, 4.8, 4.6, P.hullWhite);
    h.box(-2, 4.0, gz, 6.8, 0.75, 34, P.steelWhite);
    h.box(-16, 9.2, gz, 5.2, 8.2, 0.75, P.hullNavy);
    h.box(-17, 4.4, gz, 3.2, 0.45, 12.5, P.steelWhite);
    for (const ez of [-7.5, 7.5]) h.cylinder(2, 3.0, gz + ez, 2.0, 4.6, P.steelSilver);
  }
}

/**
 * Differentiates `tollExpress` with a precise rhythm of overhead ETC lane-light arches
 * and upgrades `paBypass` with a warm cedar-timber lookout terrace & bay marina quay.
 */
function emitSplitDifferentiation(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. `tollExpress`: 4 precision overhead ETC lane-guidance light arches flanking the main canopy
  const toll = route.edgeById('tollExpress');
  if (toll) {
    const archUs = low ? [58, 206] : [42, 86, 178, 222];
    for (const u of archUs) {
      const f = edgeFrame(toll, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.85;
      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1]) {
        const px = side * halfSpan;
        h.box(px, 0.75, 0, 1.3, 1.5, 1.4, P.concreteMid);
        h.box(px, 4.6, 0, 0.65, 7.8, 0.75, P.steelSlate);
      }
      // Slender expressway lane-light gantry chord (underside at y = 8.15 m >= 7.0 m clearance!)
      h.box(0, 8.5, 0, halfSpan * 2 + 1.4, 0.68, 0.82, P.paCanopy);
      h.box(0, 8.92, 0, halfSpan * 2 + 1.6, 0.18, 0.88, P.etcPurple);
      // Individual overhead lane-open green/purple indicator housings over each lane (`-2.8`, `+2.8`)
      for (const lx of [-2.8, 2.8]) {
        h.box(lx, 7.95, 0, 1.75, 0.58, 0.42, P.steelDark);
        batches.glow.push({
          x: f.x - f.rx * lx,
          y: 7.92,
          z: f.z - f.rz * lx,
          yaw,
          sx: 1.45,
          sy: 0.34,
          sz: 0.48,
          color: cityAccent(P.etcGreen, RENDER.neonBrightness * 1.45, f.x, f.z),
        });
      }
      batches.glow.push({
        x: f.x,
        y: 8.96,
        z: f.z,
        yaw,
        sx: halfSpan * 1.85,
        sy: 0.14,
        sz: 0.24,
        color: cityAccent(P.etcPurple, RENDER.neonBrightness * 1.3, f.x, f.z),
      });
    }
  }

  // 2. `paBypass`: Warm timber lookout deck, café pergola & bayside balustrade flanking Tatsumi PA
  const pa = tatsumiPaDeckAnchor(route);
  h.at(pa.x, pa.z, pa.yaw);
  // Warm cedar-timber elevated lookout deck along the south-east / north terrace edge (`x = +9.5..+14.5`)
  h.box(11.4, 0.45, 0, 5.4, 1.1, 46.0, 0x8b6240);
  h.box(14.0, 1.45, 0, 0.25, 1.05, 46.0, P.steelSlate); // lookout balustrade
  h.box(14.0, 1.98, 0, 0.34, 0.14, 46.0, 0xb88656); // timber handrail
  // Warm slatted timber pergola & terrace cafe lantern string along the PA promenade
  for (let lz = -16; lz <= 16; lz += 8) {
    h.box(10.2, 2.6, lz, 0.28, 3.8, 0.28, P.steelSlate);
    h.box(13.6, 2.6, lz, 0.28, 3.8, 0.28, P.steelSlate);
    h.box(11.9, 4.45, lz, 3.8, 0.24, 0.34, 0x7d5636);
  }
  h.box(11.9, 4.68, 0, 4.1, 0.18, 34.0, 0x6f4a2d);
  // Stone-curbed coastal pine planter boxes framing both ends of the PA car-meet apron
  for (const pz of [-26.2, 26.2]) {
    h.box(-1.0, 0.42, pz, 14.5, 0.85, 3.4, P.seawallStone);
    h.box(-1.0, 0.88, pz, 14.8, 0.14, 3.6, P.concreteLight);
  }
  batches.glow.push({
    x: pa.x - pa.rx * 11.9,
    y: 4.25,
    z: pa.z - pa.rz * 11.9,
    yaw: pa.yaw,
    sx: 0.35,
    sy: 0.18,
    sz: 32.0,
    color: cityAccent(P.sodiumWarm, RENDER.neonBrightness * 1.25, pa.x, pa.z),
  });
}

// ============================================================================
// Ground Continuity Mesh (`tatsumi-grounds`) & Translucent Glass (`tatsumi-windscreens`)
// ============================================================================

function buildWindscreensMesh(glassQuads: readonly number[]): THREE.Mesh | null {
  if (glassQuads.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(glassQuads, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x62c6dc,
    emissive: 0x164e5e,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.22,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tatsumi-windscreens';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  return mesh;
}

/**
 * Builds the `tatsumi-grounds` continuity mesh:
 * - Armoured seawall riprap toes & South seawall coping meeting East & South Tokyo Bay water
 * - Reclaimed-island coastal gravel shoulders & LNG containment aprons (eliminating S2/S3 bare grey slab)
 * - Sloped coastal gravel retaining berms sealing both `s3ImmersedTube` cutout portals
 * - S4 reclaimed-island gravel verges, scrub berms & curbed yard aprons
 * - S5 `tollExpress` curbed concrete toll plaza & `paBypass` car-meet apron
 */
export function addTatsumiGroundsMesh(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route, [TATSUMI_EAST_BAY_POLY, TATSUMI_SOUTH_BAY_POLY]);
  const b = new GroundMeshBuilder(exclusions);
  const keepouts = buildKeepouts(route, plan);

  const isGroundPointClear = (x: number, y: number, z: number): boolean =>
    isClearOfTatsumiRoads(route, x, Math.max(0.2, y), z, 1.35) && !insideKeepout(keepouts, x, z, 0.6);

  // 1. Road-hugging coastal gravel & weathered expressway verges along ground-level edges
  const vergeEdges: readonly { id: string; side: -1 | 1; fromU: number; toU: number; w: number; inner: number; outer: number }[] = [
    { id: 's0BayStraight', side: -1, fromU: 6, toU: 288, w: 12, inner: 0x8a877d, outer: 0x6c726d },
    { id: 's2BayHop', side: -1, fromU: 230, toU: 396, w: 18, inner: 0x7b807d, outer: 0x616864 },
    { id: 's2BayHop', side: 1, fromU: 230, toU: 396, w: 18, inner: 0x7b807d, outer: 0x616864 },
    { id: 's4IslandSBends', side: -1, fromU: 6, toU: 356, w: 16, inner: 0x82847c, outer: 0x60685f },
    { id: 's4IslandSBends', side: 1, fromU: 6, toU: 356, w: 16, inner: 0x82847c, outer: 0x60685f },
    { id: 's6WanganReturn', side: -1, fromU: 8, toU: 394, w: 14, inner: 0x86847b, outer: 0x666c67 },
    { id: 's6WanganReturn', side: 1, fromU: 8, toU: 165, w: 16, inner: 0x888479, outer: 0x686e68 },
  ];
  for (const v of vergeEdges) {
    const e = route.edgeById(v.id);
    if (!e) continue;
    b.addVergeRibbon(e, {
      fromU: v.fromU,
      toU: Math.min(e.length - 4, v.toU),
      side: v.side,
      innerPad: 0.45,
      width: v.w,
      step: low ? 14 : 9,
      yOffset: -0.05,
      outerDrop: 0.14,
      innerColor: v.inner,
      outerColor: v.outer,
      maxRoadY: 0.85,
      minRoadY: -0.35,
      isPointClear: isGroundPointClear,
    });
  }

  // 2. Sloped coastal gravel retaining berms sealing BOTH `s3ImmersedTube` cutting lips & vent tower flanks
  const s3 = route.edgeById('s3ImmersedTube');
  if (s3) {
    const bermBands: readonly [number, number][] = [[14, 146], [424, s3.length - 14]];
    for (const [u0, u1] of bermBands) {
      for (const side of [-1, 1] as const) {
        const rings: { x: number; y: number; z: number }[][] = [];
        const step = low ? 16 : 11;
        for (let u = u0; u <= u1 + 0.1; u += step) {
          const cu = Math.min(u1, u);
          const f = edgeFrame(s3, cu, 0.56, 0.56);
          const outer = side < 0 ? f.leftOuter : f.rightOuter;
          const depthFrac = Math.min(1, Math.max(0, -f.y / 7.0));
          const crestH = 0.65 + depthFrac * 2.4;
          const lat0 = side * (outer + 3.4);
          const lat1 = side * (outer + 9.2);
          const lat2 = side * (outer + 21.0);
          const p0 = { x: f.x + f.rx * lat0, y: 0.45, z: f.z + f.rz * lat0 };
          const p1 = { x: f.x + f.rx * lat1, y: crestH, z: f.z + f.rz * lat1 };
          const p2 = { x: f.x + f.rx * lat2, y: -0.22, z: f.z + f.rz * lat2 };
          if (
            !isClearOfTatsumiRoads(route, p0.x, 1.0, p0.z, 1.8)
            || !isClearOfTatsumiRoads(route, p1.x, 1.0, p1.z, 1.8)
            || !isClearOfTatsumiRoads(route, p2.x, 1.0, p2.z, 1.8)
            || insideKeepout(keepouts, p1.x, p1.z, 1.0)
          ) {
            if (rings.length >= 2) {
              b.addSculptedBankRibbon(rings, {
                baseColor: 0x626865,
                slopeColor: 0x737971,
                capColor: 0x566452,
                flipWinding: side > 0,
                capEnds: true,
                capBaseY: -0.24,
              });
            }
            rings.length = 0;
            continue;
          }
          rings.push([p0, p1, p2]);
        }
        if (rings.length >= 2) {
          b.addSculptedBankRibbon(rings, {
            baseColor: 0x626865,
            slopeColor: 0x737971,
            capColor: 0x566452,
            flipWinding: side > 0,
            capEnds: true,
            capBaseY: -0.24,
          });
        }
      }
    }
  }

  // 3. Compacted gravel containment apron around Bay LNG Spheres & Refinery Gate (S2/S3 corridor)
  const ref = tatsumiRefineryAnchor(route);
  const rc = Math.cos(ref.yaw);
  const rs = Math.sin(ref.yaw);
  const refPoly: XZ[] = [
    [-46, -24], [46, -24], [52, 48], [-52, 48],
  ].map(([lx, lz]) => [ref.x + lx * rc + lz * rs, ref.z - lx * rs + lz * rc]);
  b.addSurfacePolygon(refPoly, -0.06, 0x787d80, {
    curbWidth: 0.85,
    curbHeight: 0.22,
    curbColorHex: 0x9ca2a6,
    isPointClear: (x, y, z) => isClearOfTatsumiRoads(route, x, Math.max(0.2, y), z, 2.2),
  });

  // 4. S5 ETC Toll Plaza curbed concrete apron & Tatsumi PA car-meet paved terrace
  const toll = tatsumiTollCanopyAnchor(route);
  if (toll) {
    const tc = Math.cos(toll.yaw);
    const ts = Math.sin(toll.yaw);
    for (const side of [-1, 1] as const) {
      const inner = (side < 0 ? toll.leftOuter : toll.rightOuter) + 1.0;
      const apronPoly: XZ[] = [
        [side * inner, -36],
        [side * (inner + 14), -32],
        [side * (inner + 14), 32],
        [side * inner, 36],
      ].map(([lx, lz]) => [toll.x + (-lx) * tc + lz * ts, toll.z - (-lx) * ts + lz * tc]);
      b.addSurfacePolygon(apronPoly, -0.05, 0x9c9e9b, {
        curbWidth: 0.6,
        curbHeight: 0.14,
        curbColorHex: 0xc2c0b8,
        isPointClear: isGroundPointClear,
      });
    }
  }

  // Split island between `tollExpress` and `paBypass` — gravel & coastal scrub berm instead of bare slab
  const splitIslandPoly: XZ[] = [
    [-442, 260],
    [-335, 240],
    [-218, 286],
    [-330, 300],
  ];
  b.addSurfacePolygon(splitIslandPoly, -0.04, 0x6c7468, {
    curbWidth: 0.75,
    curbHeight: 0.16,
    curbColorHex: 0xa2a096,
    isPointClear: isGroundPointClear,
  });

  // 5. South Tokyo Bay seawall coping belt along `z = 342..351` (separating reclaimed island from South bay water)
  const southSeawallPoly: XZ[] = [
    [-820, 340],
    [19, 340],
    [19, 351.2],
    [-820, 351.2],
  ];
  b.addSurfacePolygon(southSeawallPoly, 0.12, 0x8d887d, {
    curbWidth: 0.9,
    curbHeight: 0.24,
    curbColorHex: 0xb6b2a8,
    isPointClear: isGroundPointClear,
  });

  // 6. Sculpted low reclaimed-island coastal gravel & salt-scrub berms breaking up S3/S4/S5 open pockets
  const mounds: readonly [number, number, number, number, number][] = [
    // S2/S3 refinery-side coastal berms
    [-355, -24, 24, 18, 3.2],
    [-440, -52, 26, 16, 3.6],
    [-555, -225, 34, 22, 4.4],
    [-685, -195, 30, 20, 4.0],
    // S4 reclaimed-island interior & south coastal scrub berms
    [-680, 175, 24, 18, 3.0],
    [-620, 196, 22, 16, 2.8],
    [-560, 188, 24, 16, 2.6],
    [-655, 316, 28, 16, 2.8],
    [-555, 318, 26, 15, 2.6],
    [-332, 272, 24, 12, 2.2], // inside S5 split gore
    // S6 south coastal embankment
    [-115, 330, 26, 10, 2.0],
    [-45, 326, 22, 10, 1.9],
  ];
  mounds.forEach(([cx, cz, rx, rz, hgt], idx) => {
    b.addLandformMound({
      cx,
      cz,
      rx,
      rz,
      height: hgt,
      baseY: -0.22,
      yaw: groundHash(cx, cz, idx) * Math.PI,
      segs: low ? 8 : 11,
      baseColor: 0x6a6f6b,
      midColor: 0x5c6858,
      topColor: 0x4f6149,
      seed: 6100 + idx * 17,
      isClear: (x, z) =>
        isClearOfTatsumiRoads(route, x, 0.8, z, 3.2)
        && !insideKeepout(keepouts, x, z, 2.4)
        && !pointInPolygon2D(TATSUMI_EAST_BAY_POLY, x, z)
        && !pointInPolygon2D(TATSUMI_SOUTH_BAY_POLY, x, z),
    });
  });

  const geo = b.finish();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.03,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tatsumi-grounds';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);
}

/**
 * Emits 3 GPU-instanced coastal craft meshes (`tatsumi-tetrapods`, `tatsumi-coastal-pines`,
 * `tatsumi-coastal-scrub`) reusing `src/render/instancedFoliage.ts`.
 */
export function addTatsumiCoastalInstancedMeshes(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  low: boolean,
): void {
  const keepouts = buildKeepouts(route, plan);
  const exclusions = collectRouteExclusions(route, [TATSUMI_EAST_BAY_POLY, TATSUMI_SOUTH_BAY_POLY]);
  const inWaterOrCutout = (x: number, z: number) =>
    exclusions.some(poly => pointInPolygon2D(poly, x, z));

  const tetrapods: FoliageInstance[] = [];
  const pines: FoliageInstance[] = [];
  const scrub: FoliageInstance[] = [];

  // 1. Concrete seawall tetrapods armoring East Bay seawall (x ~ 22.8), South seawall (z ~ 352.5),
  //    and Offshore Airport Island front breakwater (z ~ 443).
  for (let z = -265; z <= 345; z += 6.2) {
    // Skip marina finger-pier gangway mouths
    if ([-161, -114, -67, -22, 34, 82, 131, 184].some(mz => Math.abs(z - mz) < 4.5)) continue;
    const h0 = groundHash(22.8, z, 11);
    tetrapods.push({
      x: 22.6 + (h0 - 0.5) * 1.1,
      y: -0.35 + h0 * 0.2,
      z,
      yaw: h0 * Math.PI * 2,
      sx: 0.85 + h0 * 0.35,
      sy: 0.85 + h0 * 0.35,
      sz: 0.85 + h0 * 0.35,
      color: h0 < 0.5 ? 0xd2d6da : 0xbcc3ca,
      priority: Math.round(z) % 18 === 0,
    });
  }
  for (let x = -760; x <= 14; x += 8.5) {
    const h0 = groundHash(x, 352.5, 23);
    tetrapods.push({
      x,
      y: -0.35 + h0 * 0.18,
      z: 352.4 + (h0 - 0.5) * 1.3,
      yaw: h0 * Math.PI * 2,
      sx: 0.9 + h0 * 0.38,
      sy: 0.9 + h0 * 0.38,
      sz: 0.9 + h0 * 0.38,
      color: h0 < 0.5 ? 0xcfd4d8 : 0xb8c0c8,
      priority: Math.abs(Math.round(x)) % 25 === 0,
    });
  }
  for (let x = -345; x <= 460; x += 14.0) {
    const h0 = groundHash(x, 443, 37);
    tetrapods.push({
      x,
      y: -0.25,
      z: 442.8 + (h0 - 0.5) * 1.4,
      yaw: h0 * Math.PI * 2,
      sx: 1.15 + h0 * 0.35,
      sy: 1.15 + h0 * 0.35,
      sz: 1.15 + h0 * 0.35,
      color: 0xc8ced4,
    });
  }

  // 2. Wind-sculpted coastal black pines (*kuromatsu*) in Tatsumi PA planters, S0/S6 west pockets,
  //    S3 portal berms & S4 reclaimed-island coastal pockets (strictly clear of roads, water & buildings!).
  const tryPine = (x: number, y: number, z: number, scale: number, priority = false) => {
    if (inWaterOrCutout(x, z)) return;
    // Check full vertical envelope (trunk + crown up to y + 18 m) so no ground tree pokes through elevated S2/S1 decks!
    if (
      !isClearOfTatsumiRoads(route, x, y + 1.0, z, 5.2)
      || !isClearOfTatsumiRoads(route, x, y + 8.0, z, 5.6)
      || !isClearOfTatsumiRoads(route, x, y + 15.0, z, 5.6)
    ) return;
    if (insideKeepout(keepouts, x, z, 2.2)) return;
    const h0 = groundHash(x, z, 51);
    const palette = [0xd4e2d0, 0xbed2be, 0xdfe8cf, 0xb4cab8] as const;
    pines.push({
      x,
      y,
      z,
      yaw: h0 * Math.PI * 2,
      sx: scale * (0.88 + h0 * 0.24),
      sy: scale * (0.85 + h0 * 0.32),
      sz: scale * (0.88 + h0 * 0.24),
      color: palette[Math.floor(h0 * palette.length) % palette.length],
      priority,
    });
  };

  // Tatsumi PA stone planters (priority hero pines!)
  const pa = tatsumiPaDeckAnchor(route);
  const cs = Math.cos(pa.yaw);
  const sn = Math.sin(pa.yaw);
  for (const pz of [-26.2, 26.2]) {
    for (const px of [-5.2, 0.2, 5.0]) {
      const wx = pa.x + px * cs + pz * sn;
      const wz = pa.z - px * sn + pz * cs;
      if (isClearOfTatsumiRoads(route, wx, 1.2, wz, 3.8)) {
        pines.push({
          x: wx,
          y: 0.78,
          z: wz,
          yaw: groundHash(wx, wz, 61) * Math.PI * 2,
          sx: 0.72,
          sy: 0.68,
          sz: 0.72,
          color: 0xd0e2ca,
          priority: true,
        });
      }
    }
  }

  // Coastal windbreak pine clusters along S3 portal berms, S4 island shoulders, S5 split gore & S0/S6
  const pineZones: readonly { id: string; side: -1 | 1; fromU: number; toU: number; step: number; offMin: number; offMax: number }[] = [
    { id: 's0BayStraight', side: -1, fromU: 20, toU: 270, step: 24, offMin: 6.5, offMax: 15.0 },
    { id: 's2BayHop', side: -1, fromU: 245, toU: 390, step: 22, offMin: 8.0, offMax: 18.0 },
    { id: 's2BayHop', side: 1, fromU: 245, toU: 390, step: 22, offMin: 8.0, offMax: 18.0 },
    { id: 's4IslandSBends', side: -1, fromU: 16, toU: 344, step: 18, offMin: 7.5, offMax: 22.0 },
    { id: 's4IslandSBends', side: 1, fromU: 16, toU: 344, step: 18, offMin: 7.5, offMax: 22.0 },
    { id: 'tollExpress', side: -1, fromU: 22, toU: 240, step: 22, offMin: 7.5, offMax: 18.0 },
    { id: 'paBypass', side: 1, fromU: 24, toU: 248, step: 22, offMin: 7.5, offMax: 18.0 },
    { id: 's6WanganReturn', side: -1, fromU: 24, toU: 375, step: 24, offMin: 7.0, offMax: 16.0 },
    { id: 's6WanganReturn', side: 1, fromU: 20, toU: 150, step: 20, offMin: 7.5, offMax: 18.0 },
  ];
  for (const z of pineZones) {
    const e = route.edgeById(z.id);
    if (!e) continue;
    for (let u = z.fromU; u <= Math.min(e.length - 8, z.toU); u += z.step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      if (f.y > 0.8 || f.y < -0.5) continue;
      const h0 = groundHash(f.x, f.z, u);
      const outer = z.side < 0 ? f.leftOuter : f.rightOuter;
      const lat = z.side * (outer + z.offMin + h0 * (z.offMax - z.offMin));
      tryPine(f.x + f.rx * lat, -0.08, f.z + f.rz * lat, 0.85 + h0 * 0.45, h0 > 0.65);
    }
  }
  // Extra windbreak pines along South seawall promenade (`z ~ 342`) & S3 portal embankments
  for (let x = -740; x <= -40; x += 26) {
    const h0 = groundHash(x, 342, 71);
    tryPine(x + (h0 - 0.5) * 6, 0.02, 342 - h0 * 5, 0.8 + h0 * 0.35, false);
  }

  // 3. Golden coastal pampas grass (*susuki*) & salt-scrub tufts breaking up gravel verges & S3/S4 berms
  const scrubEdges: readonly CompiledEdge[] = [
    route.edgeById('s2BayHop'),
    route.edgeById('s4IslandSBends'),
    route.edgeById('tollExpress'),
    route.edgeById('paBypass'),
    route.edgeById('s6WanganReturn'),
  ].filter((e): e is CompiledEdge => !!e);
  for (const e of scrubEdges) {
    const step = low ? 18 : 10;
    for (let u = 12; u < e.length - 12; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      if (f.y > 0.7 || f.y < -0.4) continue;
      for (const side of [-1, 1] as const) {
        const h0 = groundHash(f.x, f.z, u * 3 + side);
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = side * (outer + 3.2 + h0 * 11.5);
        const wx = f.x + f.rx * lat;
        const wz = f.z + f.rz * lat;
        if (inWaterOrCutout(wx, wz)) continue;
        if (!isClearOfTatsumiRoads(route, wx, 0.4, wz, 2.4)) continue;
        if (insideKeepout(keepouts, wx, wz, 1.2)) continue;
        scrub.push({
          x: wx,
          y: -0.08,
          z: wz,
          yaw: h0 * Math.PI * 2,
          sx: 1.05 + h0 * 0.55,
          sy: 0.95 + h0 * 0.55,
          sz: 1.05 + h0 * 0.55,
          color: h0 < 0.5 ? 0xe8d9b4 : 0xc4cfb4,
          priority: h0 > 0.75,
        });
      }
    }
  }

  // Basalt riprap boulders scattered along South seawall & S3 portal berms (merged into scrub or own mesh? Keep lean: 3 instanced meshes total!)
  const tetrapodMesh = buildInstancedFoliageMesh({
    name: 'tatsumi-tetrapods',
    geometry: createTetrapodGeometry(),
    instances: tetrapods,
    low,
    lowKeepRatio: 0.45,
    materialOptions: {
      roughness: 0.90,
      metalness: 0.04,
      dapple: 0.12,
      nightFillRgb: [0.12, 0.16, 0.22],
      cacheTag: 'tatsumi-tetrapod',
    },
  });
  if (tetrapodMesh) batches.customMeshes.push(tetrapodMesh);

  const pineMesh = buildInstancedFoliageMesh({
    name: 'tatsumi-coastal-pines',
    geometry: createCoastalCedarGeometry(),
    instances: pines,
    low,
    lowKeepRatio: 0.50,
    materialOptions: {
      roughness: 0.86,
      metalness: 0.02,
      dapple: 0.16,
      nightFillRgb: [0.10, 0.16, 0.20],
      cacheTag: 'tatsumi-pine',
    },
  });
  if (pineMesh) batches.customMeshes.push(pineMesh);

  const scrubMesh = buildInstancedFoliageMesh({
    name: 'tatsumi-coastal-scrub',
    geometry: createPampasScrubGeometry(),
    instances: scrub,
    low,
    lowKeepRatio: 0.40,
    materialOptions: {
      roughness: 0.88,
      metalness: 0.01,
      doubleSide: true,
      dapple: 0.15,
      nightFillRgb: [0.14, 0.15, 0.18],
      cacheTag: 'tatsumi-scrub',
    },
  });
  if (scrubMesh) batches.customMeshes.push(scrubMesh);
}

/**
 * Emits all Phase 3 C6 hero scenes (`Sunset Bridge` ship + parallel ramp + spaced wind screens,
 * `Immersed Tube` hoops + recessed galleries + 3 underwater observation bays,
 * `Airport Approach` offshore runway + control tower + terminal, and `Toll vs PA` differentiation).
 */
export function emitTatsumiHeroScenes(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const glassQuads: number[] = [];
  emitSunsetBridgeShipAndRamp(h, batches, low);
  emitViaductWindScreenFrames(h, route, low, glassQuads);
  emitImmersedTubeUpgrade(h, batches, route, low, glassQuads);
  emitOffshoreAirportIsland(h, batches, low);
  emitSplitDifferentiation(h, batches, route, low);

  const glassMesh = buildWindscreensMesh(glassQuads);
  if (glassMesh) batches.customMeshes.push(glassMesh);
}
