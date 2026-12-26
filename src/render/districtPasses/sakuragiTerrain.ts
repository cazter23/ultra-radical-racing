// Sculpted 3D terrain, wooded temple massif, canal-side park slopes, cutting lip embankments,
// bridge abutment wing-walls, depot yard transitions, district stone/gravel/garden surfaces,
// watertight building keepouts, and build-time elevation sampler for Course 7 ("Sakuragi Old Town & Canal").
// Pure Node-safe BufferGeometry batched into one `sakuragi-terrain` mesh (`disposeMaterial = true`).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { XZ } from '../../track/route';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  collectRouteExclusions,
  GroundMeshBuilder,
  groundHash,
  type Pt3,
} from '../groundContinuityPlan';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import {
  isClearOfSakuragiRoads,
  SAKURAGI_DEPOT_POS,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PAGODA_POS,
  SAKURAGI_PALETTE as P,
} from './sakuragiCommon';

/** Sampled terrain surface result at world `(x, z)`. */
export interface SakuragiTerrainSample {
  /** Finished elevation Y in metres (`-0.15` when on base old-town stone/earth floor). */
  y: number;
  /** Upward normal component `ny in [0, 1]` (`1` = flat). */
  ny: number;
  /** True when `(x, z)` hit an authored 3D terrain triangle rather than base floor. */
  onTerrain: boolean;
}

/** Build-time spatial triangle query for planting instanced trees/shrubs flush on 3D terrain. */
export interface SakuragiTerrainSurface {
  sample(x: number, z: number): SakuragiTerrainSample;
}

/** Oriented 2D rectangle (OBB) representing a ground-level building footprint to keep clear of raised terrain. */
export interface SakuragiBuildingKeepout {
  cx: number;
  cz: number;
  ax: number;
  az: number;
  hu: number;
  hv: number;
}

/** Expanded polygon helper for canal water basins & sunken cuttings so no triangle crosses water/cuttings. */
function rectPoly(x0: number, z0: number, x1: number, z1: number): XZ[] {
  return [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
}

function expandPolygon(poly: readonly XZ[], pad: number): XZ[] {
  let cx = 0, cz = 0;
  for (const [x, z] of poly) { cx += x; cz += z; }
  cx /= poly.length;
  cz /= poly.length;
  return poly.map(([x, z]) => {
    const dx = x - cx, dz = z - cz;
    const d = Math.hypot(dx, dz) || 1;
    return [x + (dx / d) * pad, z + (dz / d) * pad] as XZ;
  });
}

function irregularPoly(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  segs: number,
  seed: number,
  yaw = 0,
): XZ[] {
  const out: XZ[] = [];
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r = 0.84 + groundHash(seed + i * 11, cx * 0.1, cz * 0.1) * 0.30;
    const lx = Math.cos(a) * rx * r;
    const lz = Math.sin(a) * rz * r;
    out.push([cx + lx * ca + lz * sa, cz - lx * sa + lz * ca]);
  }
  return out;
}

/** Collects all ground-level `plan.buildings` and authored Sakuragi landmark footprints to keep clear of terrain mounds. */
export function buildSakuragiBuildingKeepouts(
  route: NetworkRoute,
  plan?: NetworkCityPlan,
): SakuragiBuildingKeepout[] {
  const out: SakuragiBuildingKeepout[] = [];
  const pushObb = (cx: number, cz: number, ax: number, az: number, hu: number, hv: number, pad = 2.6) => {
    out.push({ cx, cz, ax, az, hu: hu + pad, hv: hv + pad });
  };
  const pushAabb = (x0: number, z0: number, x1: number, z1: number, pad = 2.6) => {
    pushObb((x0 + x1) * 0.5, (z0 + z1) * 0.5, 1, 0, Math.abs(x1 - x0) * 0.5, Math.abs(z1 - z0) * 0.5, pad);
  };

  if (plan) {
    for (const b of plan.buildings) {
      if (b.y0 > 1.0) continue;
      const f = b.footprint;
      pushObb(f.cx, f.cz, f.ax, f.az, f.hu, f.hv, 2.8);
    }
  }

  // Authored Sakuragi landmarks & street-front rows
  // 1. S0 East shopfront row (`x = 12..22, z = -185..-22`)
  pushAabb(12.2, -186, 21.8, -24, 2.2);
  // 2. Red-Brick Tram Depot & Clock Archway (`SAKURAGI_DEPOT_POS = [-206, 0, 271]`) + Depot sidings (`x = -249..-229`)
  pushAabb(SAKURAGI_DEPOT_POS[0] - 18, SAKURAGI_DEPOT_POS[2] - 14, SAKURAGI_DEPOT_POS[0] + 18, SAKURAGI_DEPOT_POS[2] + 14, 2.5);
  pushAabb(-250, 248, -228, 290, 2.2);
  // 3. Depot Hairpin switchman's watch-hut (`-142, 256` local) and open tram maintenance shed
  pushAabb(-156, 244, -142, 260, 1.5);
  const s6h = route.edgeById('s6DepotHairpin');
  if (s6h) {
    const f = edgeFrame(s6h, 48, 0.56, 0.56);
    const lat = f.rightOuter + 8.5;
    pushObb(f.x + f.rx * lat, f.z + f.rz * lat, f.tx, f.tz, 9.0, 5.2, 2.2);
  }
  // 4. S3 Brick Warehouses & Kura storehouse flanking strips
  const s3 = route.edgeById('s3WarehouseLink');
  if (s3) {
    for (let u = 18; u <= s3.length - 64; u += 22) {
      const f = edgeFrame(s3, u, 0.56, 0.56);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = outer + 7.4;
        pushObb(f.x + f.rx * side * lat, f.z + f.rz * side * lat, f.tx, f.tz, 10.5, 5.0, 1.8);
      }
    }
  }
  // 5. S1 Old-Town East shopfront flanks
  const s1 = route.edgeById('s1OldTownEast');
  if (s1) {
    for (let u = 18; u <= 74; u += 14) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = outer + 5.4;
        pushObb(f.x + f.rx * side * lat, f.z + f.rz * side * lat, f.tx, f.tz, 7.0, 3.6, 1.8);
      }
    }
  }
  return out;
}

export function pointInsideKeepouts(
  keepouts: readonly SakuragiBuildingKeepout[],
  x: number,
  z: number,
  extraPad = 0,
): boolean {
  for (let i = 0; i < keepouts.length; i++) {
    const k = keepouts[i];
    const dx = x - k.cx;
    const dz = z - k.cz;
    const u = Math.abs(dx * k.ax + dz * k.az);
    if (u > k.hu + extraPad) continue;
    const v = Math.abs(-dx * k.az + dz * k.ax);
    if (v <= k.hv + extraPad) return true;
  }
  return false;
}

/** Collects all Sakuragi canal water & sunken road cutting exclusion polygons. */
export function sakuragiGroundExclusions(route: NetworkRoute): XZ[][] {
  const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
  const extra: XZ[][] = [
    // Main Sakuragi Canal water basin (expanded 1.2 m)
    rectPoly(SAKURAGI_MAIN_CANAL_X - 15.0, cz0 - 1.5, SAKURAGI_MAIN_CANAL_X + 15.0, cz1 + 1.5),
    // North Canal Embankment water basin (expanded 1.2 m)
    rectPoly(112.0, -506.0, 140.0, -358.0),
  ];
  const base = collectRouteExclusions(route, extra);
  return base.map(p => expandPolygon(p, 1.4));
}

/**
 * Watertight mound-ray clearance check (C2 Lesson #1): tests the target point AND midpoint
 * back toward the mound center against roads, canals, and all `BuildingKeepout` OBBs so skirts
 * pull back smoothly and never straddle a building corner.
 */
function makeSafeMoundChecker(
  route: NetworkRoute,
  keepouts: readonly SakuragiBuildingKeepout[],
  cx: number,
  cz: number,
  extraCheck?: (x: number, z: number) => boolean,
): (x: number, z: number) => boolean {
  const test = (x: number, z: number) =>
    isClearOfSakuragiRoads(route, x, 1.5, z, 3.0, 7.5) &&
    !pointInsideKeepouts(keepouts, x, z, 0.5) &&
    (!extraCheck || extraCheck(x, z));
  return (x: number, z: number) => {
    if (!test(x, z)) return false;
    // Check intermediate ray points so triangles never bridge across a nearby building corner
    if (!test((cx + x) * 0.5, (cz + z) * 0.5)) return false;
    if (!test(cx + (x - cx) * 0.75, cz + (z - cz) * 0.75)) return false;
    return true;
  };
}

/**
 * 1. Sculpted 3D Wooded Temple Precinct Massif (`SAKURAGI_PAGODA_POS = [58, 0, -378]`):
 * Higher-resolution stepped spring hillside rising from y = -0.26 m up to the y = 13.55 m
 * pagoda summit terrace, with flanking wooded ridges & stone-terraced temple forecourt.
 */
function buildPagodaTemplePrecinctHill(
  b: GroundMeshBuilder,
  route: NetworkRoute,
  keepouts: readonly SakuragiBuildingKeepout[],
  low: boolean,
): void {
  const [px, , pz] = SAKURAGI_PAGODA_POS;
  const segs = low ? 14 : 24;
  const clearOfCanal = (x: number, z: number) => !(x > 109 && x < 143 && z > -509 && z < -355);
  const isHillClear = makeSafeMoundChecker(route, keepouts, px, pz, clearOfCanal);

  // Main multi-tier temple hill with sculpted terraced shoulders & flat summit plateau (`y = 13.55 m`)
  const rings: Pt3[][] = [];
  const profile: readonly [number, number, number][] = [
    [60, 54, -0.28],
    [47, 42, 2.6],
    [35, 31, 6.4],
    [25, 23, 9.8],
    [18, 17, 12.1],
    [12, 12, 13.52],
  ];
  for (let i = 0; i <= segs; i++) {
    const idx = i % segs;
    const a = (idx / segs) * Math.PI * 2;
    const jit = 0.85 + groundHash(idx * 17, px, pz) * 0.30;
    const ux = Math.cos(a), uz = Math.sin(a);
    let maxSc = 1.0;
    for (let k = 0; k < 5; k++) {
      const tx = px + ux * 60 * jit * maxSc;
      const tz = pz + uz * 54 * jit * maxSc;
      if (isHillClear(tx, tz)) break;
      maxSc *= 0.78;
    }
    const ring: Pt3[] = [];
    for (let r = 0; r < profile.length; r++) {
      const [rx, rz, y] = profile[r];
      const radJit = r === profile.length - 1 ? 1.0 : jit * maxSc;
      const waveY = r === 0 || r === profile.length - 1 ? 0 : (groundHash(idx * 7, r * 13, 91) - 0.5) * 1.15;
      ring.push({
        x: px + ux * rx * radJit,
        y: y + waveY,
        z: pz + uz * rz * radJit,
      });
    }
    rings.push(ring);
  }
  b.addSculptedBankRibbon(rings, {
    baseColor: P.springMoss,
    slopeColor: P.cedarHill,
    capColor: P.springGrass,
    flipWinding: false,
    capEnds: false,
  });

  // Summit cap disc sealing the temple terrace top
  const hub: Pt3 = { x: px, y: 13.56, z: pz };
  for (let i = 0; i < segs; i++) {
    b.addTriangle(rings[i][profile.length - 1], rings[i + 1][profile.length - 1], hub, P.gardenGravel, 0.04, true, true);
  }

  // Sculpted wooded temple foothills & surrounding green sanctuary ridges framing the Pagoda
  const foothills: readonly { cx: number; cz: number; rx: number; rz: number; h: number; yaw: number; seed: number }[] = [
    { cx: 18, cz: -322, rx: 26, rz: 20, h: 5.2, yaw: 0.35, seed: 11 },
    { cx: 92, cz: -332, rx: 20, rz: 22, h: 5.8, yaw: -0.25, seed: 23 },
    { cx: 4, cz: -392, rx: 32, rz: 28, h: 8.6, yaw: 0.15, seed: 37 },
    { cx: 56, cz: -444, rx: 36, rz: 24, h: 9.4, yaw: -0.1, seed: 51 },
    { cx: -28, cz: -348, rx: 28, rz: 24, h: 6.4, yaw: 0.45, seed: 59 },
    { cx: 16, cz: -454, rx: 32, rz: 26, h: 10.2, yaw: 0.22, seed: 63 },
    // Gentle spring garden rise behind `s1MarketApproach` west side (`x = 100, z = -298`)
    { cx: 98, cz: -298, rx: 18, rz: 15, h: 3.2, yaw: 0.4, seed: 67 },
  ];
  for (const fh of foothills) {
    if (pointInsideKeepouts(keepouts, fh.cx, fh.cz, 5.0)) continue;
    b.addLandformMound({
      cx: fh.cx,
      cz: fh.cz,
      rx: fh.rx,
      rz: fh.rz,
      height: fh.h,
      baseY: -0.26,
      yaw: fh.yaw,
      segs: low ? 8 : 12,
      baseColor: P.springMoss,
      midColor: P.cedarHill,
      topColor: P.springGrass,
      seed: fh.seed,
      isClear: makeSafeMoundChecker(route, keepouts, fh.cx, fh.cz, clearOfCanal),
    });
  }

  // Raked gravel temple forecourt & stone approach path at foot of Pagoda stairs (`x = 58, z = -336..-286`)
  b.addSurfacePolygon(
    irregularPoly(58, -318, 20, 18, 12, 77, 0.18),
    -0.05,
    P.gardenGravel,
    { featherWidth: 2.4, skirtY: -0.22, skirtColorHex: P.cobbleWarm },
  );
  // Intentional mossy temple lawn collar flanking the forecourt toward J1/S1 (replaces bare flat ground!)
  b.addSurfacePolygon(
    irregularPoly(24, -296, 20, 15, 10, 89, -0.22),
    -0.06,
    P.springMoss,
    { featherWidth: 2.6, skirtY: -0.22, skirtColorHex: P.gardenSoil },
  );
}

/**
 * 2. Blossom Avenue (`s0TramAve`, `s1OldTownEast`) & Rear Garden/Alley Network:
 * Crushed ballast under the tramway, cobbled stone lanes behind shops, and warm raked gravel pockets.
 */
function buildBlossomAndGardenLanes(b: GroundMeshBuilder, route: NetworkRoute, low: boolean): void {
  const safePt = (x: number, y: number, z: number) => isClearOfSakuragiRoads(route, x, y, z, 1.4, 6.0);

  // Crushed stone ballast shoulder along the West tramway (`x = -13.6, z = -194..-14`)
  b.addSurfacePolygon(
    rectPoly(-16.8, -196, -10.2, -14),
    -0.06,
    P.ballastGrey,
    { featherWidth: 1.4, skirtY: -0.22, skirtColorHex: P.cobbleDark },
  );

  // Connected narrow cobbled rear lanes & warm courtyard aprons behind East & West `s0TramAve`
  for (let z = -182; z <= -26; z += low ? 34 : 24) {
    if (safePt(28, 0.1, z)) {
      b.addSurfacePolygon(
        rectPoly(21.5, z - 9, 25.6, z + 9),
        -0.05,
        P.cobbleWarm,
        { curbWidth: 0.35, curbHeight: 0.08, curbColorHex: P.graniteMid, skirtY: -0.22 },
      );
      b.addSurfacePolygon(
        irregularPoly(36, z, 11.5, 9.5, 8, 200 + Math.abs(z)),
        -0.04,
        P.gardenGravel,
        { featherWidth: 1.8, skirtY: -0.22, skirtColorHex: P.cobbleDark },
      );
    }
    if (safePt(-30, 0.1, z)) {
      b.addSurfacePolygon(
        irregularPoly(-30, z, 11.0, 10.0, 8, 300 + Math.abs(z)),
        -0.04,
        Math.abs(z) % 48 < 24 ? P.gardenGravel : P.cobbleWarm,
        { featherWidth: 2.0, skirtY: -0.22, skirtColorHex: P.cobbleDark },
      );
    }
  }

  // Stone courtyard aprons flanking `s1OldTownEast` (`x = 42..120, z = -222..-275`)
  for (const cx of [54, 82, 110]) {
    if (safePt(cx, 0.1, -225)) {
      b.addSurfacePolygon(
        irregularPoly(cx, -225, 13, 10, 8, 400 + cx),
        -0.04,
        P.cobbleWarm,
        { featherWidth: 1.8, skirtY: -0.22, skirtColorHex: P.cobbleDark },
      );
    }
    if (safePt(cx, 0.1, -278)) {
      b.addSurfacePolygon(
        irregularPoly(cx, -278, 12, 9, 8, 450 + cx),
        -0.04,
        cx === 82 ? P.springMoss : P.gardenGravel,
        { featherWidth: 2.0, skirtY: -0.22, skirtColorHex: P.gardenSoil },
      );
    }
  }
}

/**
 * 3. North Canal-Side Spring Park & Market Back-Alley / Stone Aprons:
 * - Sculpted green park lawn berms & step-down gravel paths along West North Canal (`x = 72..111, z = -496..-366`)
 * - Warm stone stall aprons, drain verges & cobbled delivery alleys around `marketArcade` & `canalEmbankment`
 */
function buildCanalParkAndMarketGround(
  b: GroundMeshBuilder,
  route: NetworkRoute,
  keepouts: readonly SakuragiBuildingKeepout[],
  low: boolean,
): void {
  const clearOfCanal = (x: number, z: number) => !(x > 110 && x < 142 && z > -508 && z < -356);

  // West bank of North Canal: deliberate sculpted spring-park lawn berms stepping down to the willow waterline
  const parkBerms: readonly [number, number, number, number, number][] = [
    [94, -478, 17, 22, 2.2],
    [92, -432, 18, 24, 2.6],
    [94, -386, 17, 21, 2.0],
  ];
  parkBerms.forEach(([cx, cz, rx, rz, h], i) => {
    if (pointInsideKeepouts(keepouts, cx, cz, 5.0)) return;
    b.addLandformMound({
      cx, cz, rx, rz, height: h, baseY: -0.22, yaw: (i - 1) * 0.15,
      segs: low ? 8 : 11,
      baseColor: P.springMoss, midColor: P.springGrass, topColor: P.springGrassLight,
      seed: 510 + i * 19,
      isClear: makeSafeMoundChecker(route, keepouts, cx, cz, clearOfCanal),
    });
  });

  // Step-down park gravel walkway winding along the West bank of North Canal (`x = 107.5, z = -490..-372`)
  b.addSurfacePolygon(
    rectPoly(105.5, -490, 110.2, -372),
    -0.02,
    P.gardenGravel,
    { curbWidth: 0.35, curbHeight: 0.08, curbColorHex: P.graniteMid, skirtY: -0.22 },
  );

  // Sunny embankment stone terrace apron along East bank of North Canal (`canalEmbankment` left & right)
  const emb = route.edgeById('canalEmbankment');
  if (emb) {
    b.addVergeRibbon(emb, {
      fromU: 10, toU: emb.length - 10, side: -1,
      innerPad: 0.4, width: 7.5, step: low ? 14 : 9,
      yOffset: -0.04, outerDrop: 0.12,
      innerColor: P.cobbleWarm, outerColor: P.springGrass,
      isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.3, 6.0),
    });
    b.addVergeRibbon(emb, {
      fromU: 20, toU: emb.length - 18, side: 1,
      innerPad: 0.4, width: 8.5, step: low ? 14 : 9,
      yOffset: -0.04, outerDrop: 0.10,
      innerColor: P.cobbleWarm, outerColor: P.gardenGravel,
      isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.3, 6.0),
    });
  }

  // Festival Market stone stall apron + rear delivery alley (`marketArcade`)
  const arcade = route.edgeById('marketArcade');
  if (arcade) {
    b.addVergeRibbon(arcade, {
      fromU: 10, toU: arcade.length - 10, side: 1,
      innerPad: 0.35, width: 11.5, step: low ? 14 : 9,
      yOffset: -0.04, outerDrop: 0.06,
      innerColor: P.cobbleWarm, outerColor: P.cobbleDark,
      isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.3, 6.0),
    });
    b.addVergeRibbon(arcade, {
      fromU: 10, toU: arcade.length - 10, side: -1,
      innerPad: 0.35, width: 7.0, step: low ? 14 : 9,
      yOffset: -0.04, outerDrop: 0.08,
      innerColor: P.cobbleWarm, outerColor: P.gardenGravel,
      isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.3, 6.0),
    });
  }

  // Park garden wedge between J4 rejoin & North Canal (`x = 190, z = -536`)
  if (!pointInsideKeepouts(keepouts, 190, -536, 5.0)) {
    b.addLandformMound({
      cx: 190, cz: -536, rx: 18, rz: 14, height: 1.8, baseY: -0.22, yaw: 0.4,
      segs: 8, baseColor: P.springMoss, midColor: P.springGrass, topColor: P.springGrassLight,
      seed: 590,
      isClear: makeSafeMoundChecker(route, keepouts, 190, -536, clearOfCanal),
    });
  }
}

/**
 * 4. Warehouse Courtyards, Cutting Lips, Bridge Abutments & Overpass Overhead Town Panorama:
 * Cobbled stone alleys, raked gravel yards, and landscaped stone/moss canal banks beneath `canalOverpass` & `s5DrawbridgeJump`.
 */
function buildWarehouseCuttingsAndOverpassTown(
  b: GroundMeshBuilder,
  route: NetworkRoute,
  keepouts: readonly SakuragiBuildingKeepout[],
  low: boolean,
): void {
  const safePt = (x: number, y: number, z: number) => isClearOfSakuragiRoads(route, x, y, z, 1.4, 6.0);

  // S3 Warehouse cobbled yard aprons & outer wooded embankments outside the north warehouse hairpin
  const s3 = route.edgeById('s3WarehouseLink');
  if (s3) {
    for (const side of [-1, 1] as const) {
      b.addVergeRibbon(s3, {
        fromU: 10, toU: s3.length - 12, side,
        innerPad: 0.4, width: 12.0, step: low ? 18 : 11,
        yOffset: -0.04, outerDrop: 0.12,
        innerColor: P.cobbleWarm, outerColor: P.gardenGravel,
        isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.35, 6.0),
      });
    }
    const outerBerms: readonly [number, number, number, number, number][] = [
      [348, -674, 26, 16, 3.4],
      [452, -650, 26, 18, 4.0],
      [458, -552, 22, 26, 3.2],
      [456, -462, 20, 28, 2.8],
      [252, -622, 20, 16, 2.4],
    ];
    outerBerms.forEach(([cx, cz, rx, rz, h], i) => {
      if (pointInsideKeepouts(keepouts, cx, cz, 5.0)) return;
      b.addLandformMound({
        cx, cz, rx, rz, height: h, baseY: -0.24, yaw: i * 0.4,
        segs: low ? 7 : 10,
        baseColor: P.springMoss, midColor: P.cedarHill, topColor: P.springGrass,
        seed: 700 + i * 17,
        isClear: makeSafeMoundChecker(route, keepouts, cx, cz),
      });
    });
  }

  // S4 `canalUnderpass` cutting lip embankments (stone & mossy collars strictly OUTSIDE cutout & buildings!)
  const under = route.edgeById('canalUnderpass');
  if (under) {
    const lipStep = low ? 18 : 11;
    for (const side of [-1, 1] as const) {
      const rings: Pt3[][] = [];
      for (let u = 18; u <= under.length - 18; u += lipStep) {
        const f = edgeFrame(under, u, 0.56, 0.56);
        if (f.y > -0.35) {
          if (rings.length >= 2) {
            b.addSculptedBankRibbon(rings, {
              baseColor: P.graniteMid, slopeColor: P.springMoss, capColor: P.springGrass,
              flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
            });
          }
          rings.length = 0;
          continue;
        }
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const pt = (extra: number, y: number): Pt3 => ({
          x: f.x + f.rx * side * (outer + extra),
          y,
          z: f.z + f.rz * side * (outer + extra),
        });
        const pMid = pt(6.5, 0.4);
        const pToe = pt(12.0, -0.2);
        if (pointInsideKeepouts(keepouts, pMid.x, pMid.z, 0.8) || pointInsideKeepouts(keepouts, pToe.x, pToe.z, 0.8)) {
          if (rings.length >= 2) {
            b.addSculptedBankRibbon(rings, {
              baseColor: P.graniteMid, slopeColor: P.springMoss, capColor: P.springGrass,
              flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
            });
          }
          rings.length = 0;
          continue;
        }
        const crownH = 0.50 + Math.min(0.60, Math.abs(f.y) * 0.13);
        rings.push([
          pt(2.6, 0.46),
          pt(4.8, crownH),
          pt(8.8, 0.22),
          pt(12.5, -0.24),
        ]);
      }
      if (rings.length >= 2) {
        b.addSculptedBankRibbon(rings, {
          baseColor: P.graniteMid, slopeColor: P.springMoss, capColor: P.springGrass,
          flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
        });
      }
    }
  }

  // S4 `canalOverpass` & S5 `s5DrawbridgeJump` sloped granite & moss bridge abutment wing-walls
  const emitAbutmentBanks = (edgeId: string, ranges: readonly [number, number][]) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const step = low ? 16 : 10;
    for (const [u0, u1] of ranges) {
      for (const side of [-1, 1] as const) {
        const rings: Pt3[][] = [];
        for (let u = u0; u <= u1; u += step) {
          const cu = Math.min(u1, u);
          const f = edgeFrame(e, cu, 0.56, 0.56);
          if (f.y < 0.25 || f.y > 4.2) continue;
          const outer = side < 0 ? f.leftOuter : f.rightOuter;
          const pt = (extra: number, y: number): Pt3 => ({
            x: f.x + f.rx * side * (outer + extra),
            y,
            z: f.z + f.rz * side * (outer + extra),
          });
          const mid = pt(5.0, 0.4);
          const toe = pt(9.5, 0.2);
          if (
            !isClearOfSakuragiRoads(route, toe.x, 0.4, toe.z, 2.0, 5.0) ||
            pointInsideKeepouts(keepouts, mid.x, mid.z, 0.8) ||
            pointInsideKeepouts(keepouts, toe.x, toe.z, 0.8)
          ) {
            if (rings.length >= 2) {
              b.addSculptedBankRibbon(rings, {
                baseColor: P.graniteMid, slopeColor: P.cobbleDark, capColor: P.springMoss,
                flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
              });
            }
            rings.length = 0;
            continue;
          }
          rings.push([
            pt(0.7, Math.max(0.1, f.y - 0.55)),
            pt(3.0, Math.max(0.0, f.y * 0.62)),
            pt(6.8, Math.max(-0.08, f.y * 0.20)),
            pt(10.5, -0.25),
          ]);
        }
        if (rings.length >= 2) {
          b.addSculptedBankRibbon(rings, {
            baseColor: P.graniteMid, slopeColor: P.cobbleDark, capColor: P.springMoss,
            flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
          });
        }
      }
    }
  };
  emitAbutmentBanks('canalOverpass', [[8, 62], [222, 278]]);
  emitAbutmentBanks('s5DrawbridgeJump', [[32, 108], [242, 305]]);

  // Overhead panorama cobbled alleys & raked stone courtyards beneath `canalOverpass` & behind Main Canal
  const courtyardQuads: readonly [number, number, number, number, number, boolean][] = [
    [322, -198, 18, 14, 0.2, true],
    [282, -138, 22, 16, -0.35, true],
    [244, -92, 18, 15, 0.25, false],
    [310, -74, 20, 14, -0.15, true],
    [220, -28, 18, 14, 0.1, true],
    [135, 18, 22, 18, -0.2, true],
    [94, 48, 24, 22, 0.12, true],
    [88, 104, 22, 22, -0.18, false],
    [82, -16, 18, 16, 0.3, true],
    [-24, 72, 18, 22, 0.05, true],
    [-34, 134, 18, 20, -0.12, true],
    [-92, 142, 22, 18, 0.18, true],
    [-124, 198, 20, 18, -0.22, false],
  ];
  courtyardQuads.forEach(([cx, cz, rx, rz, yaw, isCobble], i) => {
    if (!safePt(cx, 0.1, cz)) return;
    b.addSurfacePolygon(
      irregularPoly(cx, cz, rx, rz, 8, 820 + i * 23, yaw),
      -0.05,
      isCobble ? P.cobbleWarm : P.gardenGravel,
      isCobble
        ? { curbWidth: 0.4, curbHeight: 0.08, curbColorHex: P.graniteMid, skirtY: -0.22, isPointClear: safePt }
        : { featherWidth: 2.2, skirtY: -0.22, skirtColorHex: P.cobbleDark, isPointClear: safePt },
    );
  });

  // Main Canal east & west cobbled promenades transitioning to intentional willow lawn verges
  b.addSurfacePolygon(rectPoly(53.5, -20, 66.0, 146), -0.04, P.cobbleWarm, {
    featherWidth: 2.2, skirtY: -0.22, skirtColorHex: P.springMoss,
  });
  b.addSurfacePolygon(rectPoly(12.0, -18, 22.5, 144), -0.04, P.cobbleWarm, {
    featherWidth: 2.2, skirtY: -0.22, skirtColorHex: P.springMoss,
  });
}

/**
 * 5. S6 Depot Service Garden & Yard (`s6DepotHairpin` interior & flanks) + `s6CanalReturn` banks:
 * Keeps Depot yard & S6 roadside verges warm dressed stone & gravel (zero suburban green lawns!),
 * reserving intentional sculpted green exclusively for the Depot Service Garden berm & park pockets.
 */
function buildDepotYardAndReturnBanks(
  b: GroundMeshBuilder,
  route: NetworkRoute,
  keepouts: readonly SakuragiBuildingKeepout[],
  low: boolean,
): void {
  // S6 Depot Hairpin interior (`x ~ -156..-124, z ~ 244..268`): stone-curbed gravel service yard
  b.addSurfacePolygon(
    irregularPoly(-142, 256, 20, 14, 10, 910, 0.25),
    -0.04,
    P.gardenGravel,
    { curbWidth: 0.45, curbHeight: 0.10, curbColorHex: P.graniteMid, skirtY: -0.22 },
  );
  // Landscaped grassy edge berm tucked at the eastern tip of the hairpin garden (`-124, 256`)
  if (!pointInsideKeepouts(keepouts, -124, 256, 4.0)) {
    b.addLandformMound({
      cx: -124, cz: 256, rx: 11, rz: 9, height: 1.5, baseY: -0.22, yaw: 0.3,
      segs: 8, baseColor: P.springMoss, midColor: P.springGrass, topColor: P.springGrassLight,
      seed: 915,
      isClear: makeSafeMoundChecker(route, keepouts, -124, 256),
    });
  }

  // Outer Depot yard gravel & stone plaza connecting the Tram Depot (`-206, 271`) to the sidings
  const safeDepotPt = (x: number, y: number, z: number) => isClearOfSakuragiRoads(route, x, y, z, 1.2, 6.0);
  b.addSurfacePolygon(
    irregularPoly(-224, 276, 28, 24, 10, 922, -0.2),
    -0.05,
    P.cobbleWarm,
    { featherWidth: 2.6, skirtY: -0.22, skirtColorHex: P.ballastGrey, isPointClear: safeDepotPt },
  );

  // Continuous warm cobbled stone & gravel town verges along S6 (no green grass strips!)
  for (const edgeId of ['s6DepotHairpin', 's6PreJ8', 's6CanalReturn'] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (const side of [-1, 1] as const) {
      b.addVergeRibbon(e, {
        fromU: 6, toU: e.length - 6, side,
        innerPad: 0.35, width: 10.5, step: low ? 16 : 10,
        yOffset: -0.05, outerDrop: 0.14,
        minRoadY: -0.4, maxRoadY: 0.6,
        innerColor: P.cobbleWarm, outerColor: P.gardenGravel,
        isPointClear: (x, y, z) => isClearOfSakuragiRoads(route, x, y, z, 0.35, 6.0),
      });
    }
  }

  // Sculpted stone & moss cutting lip banks along the sunken `s6CanalReturn` quay (`y < -0.35 m`)
  const s6 = route.edgeById('s6CanalReturn');
  if (s6) {
    const step = low ? 18 : 11;
    for (const side of [-1, 1] as const) {
      const rings: Pt3[][] = [];
      for (let u = 114; u <= s6.length - 16; u += step) {
        const f = edgeFrame(s6, u, 0.56, 0.56);
        if (f.y > -0.35) continue;
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const pt = (extra: number, y: number): Pt3 => ({
          x: f.x + f.rx * side * (outer + extra),
          y,
          z: f.z + f.rz * side * (outer + extra),
        });
        const pMid = pt(7.0, 0.4);
        const pToe = pt(13.0, -0.2);
        if (pointInsideKeepouts(keepouts, pMid.x, pMid.z, 0.8) || pointInsideKeepouts(keepouts, pToe.x, pToe.z, 0.8)) {
          if (rings.length >= 2) {
            b.addSculptedBankRibbon(rings, {
              baseColor: P.graniteMid, slopeColor: P.springMoss, capColor: P.springGrass,
              flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
            });
          }
          rings.length = 0;
          continue;
        }
        rings.push([
          pt(2.6, 0.44),
          pt(5.2, 0.78),
          pt(10.0, 0.22),
          pt(14.5, -0.24),
        ]);
      }
      if (rings.length >= 2) {
        b.addSculptedBankRibbon(rings, {
          baseColor: P.graniteMid, slopeColor: P.springMoss, capColor: P.springGrass,
          flipWinding: side > 0, capEnds: true, capBaseY: -0.25,
        });
      }
    }
  }

  // Wooded outer park knolls well clear of S6 buildings & streets (framing the southern perimeter)
  const returnKnolls: readonly [number, number, number, number, number][] = [
    [-92, 336, 24, 16, 3.0],
    [42, 224, 20, 22, 2.8],
    [-198, 342, 26, 18, 3.6],
  ];
  returnKnolls.forEach(([cx, cz, rx, rz, h], i) => {
    if (pointInsideKeepouts(keepouts, cx, cz, 5.5)) return;
    b.addLandformMound({
      cx, cz, rx, rz, height: h, baseY: -0.24, yaw: i * 0.5,
      segs: low ? 7 : 10,
      baseColor: P.springMoss, midColor: P.cedarHill, topColor: P.springGrass,
      seed: 950 + i * 19,
      isClear: makeSafeMoundChecker(route, keepouts, cx, cz),
    });
  });
}

/** Builds a fast 2D spatial triangle sampler (`O(1)` per query) over emitted `sakuragi-terrain` geometry. */
function buildSakuragiTerrainSurface(geo: THREE.BufferGeometry): SakuragiTerrainSurface {
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const cellSize = 24;
  const invCell = 1 / cellSize;
  const buckets = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 16384) * 32768 + (cz + 16384);
  const triCount = Math.floor(pos.length / 9);

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    if (norm[o + 1] <= 0.05) continue;
    const ax = pos[o], az = pos[o + 2];
    const bx = pos[o + 3], bz = pos[o + 5];
    const cx = pos[o + 6], cz = pos[o + 8];
    const minCx = Math.floor(Math.min(ax, bx, cx) * invCell);
    const maxCx = Math.floor(Math.max(ax, bx, cx) * invCell);
    const minCz = Math.floor(Math.min(az, bz, cz) * invCell);
    const maxCz = Math.floor(Math.max(az, bz, cz) * invCell);
    for (let ix = minCx; ix <= maxCx; ix++) {
      for (let iz = minCz; iz <= maxCz; iz++) {
        const k = key(ix, iz);
        let list = buckets.get(k);
        if (!list) buckets.set(k, (list = []));
        list.push(t);
      }
    }
  }

  return {
    sample(x: number, z: number): SakuragiTerrainSample {
      const list = buckets.get(key(Math.floor(x * invCell), Math.floor(z * invCell)));
      if (!list) return { y: -0.15, ny: 1.0, onTerrain: false };
      let bestY = -Infinity;
      let bestNy = 1.0;
      for (let i = 0; i < list.length; i++) {
        const o = list[i] * 9;
        const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
        const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
        const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
        const v0x = cx - ax, v0z = cz - az;
        const v1x = bx - ax, v1z = bz - az;
        const v2x = x - ax, v2z = z - az;
        const det = v0x * v1z - v0z * v1x;
        if (Math.abs(det) < 1e-6) continue;
        const invDet = 1 / det;
        const u = (v2x * v1z - v2z * v1x) * invDet;
        const v = (v0x * v2z - v0z * v2x) * invDet;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
          const y = ay + u * (cy - ay) + v * (by - ay);
          if (y > bestY) {
            bestY = y;
            bestNy = norm[o + 1];
          }
        }
      }
      if (bestY === -Infinity) return { y: -0.15, ny: 1.0, onTerrain: false };
      return { y: bestY, ny: bestNy, onTerrain: true };
    },
  };
}

/**
 * Emits Sakuragi Old Town & Canal's sculpted 3D terrain & ground continuity mesh (`sakuragi-terrain`),
 * enforcing watertight building keepouts across all ground-level buildings and returning a build-time
 * `SakuragiTerrainSurface` sampler for planting instanced trees & garden craft flush on terrain.
 */
export function emitSakuragiTerrain(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
): SakuragiTerrainSurface {
  const exclusions = sakuragiGroundExclusions(route);
  const keepouts = buildSakuragiBuildingKeepouts(route, plan);
  const builder = new GroundMeshBuilder(exclusions);

  buildPagodaTemplePrecinctHill(builder, route, keepouts, low);
  buildBlossomAndGardenLanes(builder, route, low);
  buildCanalParkAndMarketGround(builder, route, keepouts, low);
  buildWarehouseCuttingsAndOverpassTown(builder, route, keepouts, low);
  buildDepotYardAndReturnBanks(builder, route, keepouts, low);

  const geo = builder.finish();
  const surface = buildSakuragiTerrainSurface(geo);

  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  mat.customProgramCacheKey = () => `sakuragi-terrain-v2-${low ? 'l' : 'h'}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vSakTPos;\nvarying vec3 vSakTNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSakTPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSakTNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vSakTPos;\nvarying vec3 vSakTNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            terrainSurfaceColorChunk({ posVar: 'vSakTPos', normVar: 'vSakTNorm', theme: 'sakuragi', low }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.72, 0.98);',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vSakTNorm);
              float up = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 fill = mix(vec3(0.06, 0.08, 0.12), vec3(0.14, 0.18, 0.24), up);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * fill * ng;
            }
          }`,
        );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sakuragi-terrain';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    uniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
  return surface;
}
