// Course 3 ("Minato Freight & Interchange", `c3-minato-interchange`) daylight coastal harbour art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 2 custom meshes (`minato-structures` + `minato-tower`, well under the <= 4 guardrail),
// both with `userData.disposeMaterial = true` and zero per-frame allocations.
// Node-safe: builds cleanly in Vitest without DOM canvas.
import { emitMinatoTerminals } from './districtPasses/minatoTerminals';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import type { CityBatches } from './cityKit';
import { Harbour } from './harbourArt';
import { emitElevatedBrakingBoardsAndChevrons, finishHarbourMesh } from './circuitKitHelpers';
import { acquireMinatoAtlas, minatoAtlasRows } from './districtPasses/minatoArt';
import {
  MINATO_CRANES,
  MINATO_HUB_Z,
  MINATO_RAIL_SIDING_PATH,
  MINATO_TOWER_X,
  MINATO_TOWER_Z,
  registerMinatoSurfaces,
} from './districtPasses/minatoCommon';
import { emitMinatoFreight } from './districtPasses/minatoFreight';
import { emitMinatoHarbour } from './districtPasses/minatoHarbour';
import { emitMinatoInterchange } from './districtPasses/minatoInterchange';
import { emitMinatoScenes } from './districtPasses/minatoScenes';
import { emitDrydockAccess, emitMinatoLoadingCourts, reserveMinatoLoadingCourts } from './districtPasses/minatoRoadside';


function markStrip(grid: Occupancy, x0: number, z0: number, x1: number, z1: number, halfW: number) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  rectPoints((x0 + x1) * 0.5, (z0 + z1) * 0.5, tx, tz, len * 0.5, halfW, (x, z) => grid.mark(x, z, TAKEN, true));
}

/**
 * Reserves authored Minato harbour corridors (S5 jump-to-tower sightline, S0 customs bays & 3-tier
 * straddle piers, S3 rail siding, quay cranes, S4 drydock basin, and S5 container canyon flanks)
 * before generic city buildings/props are planned.
 */
export function reserveMinato(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S5 Quay Jump -> 75 m Port Control Tower landing sightline cone
  const s5 = route.edgeById('s5QuayJump');
  if (s5) {
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = MINATO_TOWER_X - fEnd.x;
    const dz = MINATO_TOWER_Z - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * Math.max(10, dist - 20), fEnd.z + (dz / dist) * Math.max(10, dist - 20), 18);
    // Reserve S5 Container Quay canyon flanks & recessed barge slip approach
    const f0 = edgeFrame(s5, 0, 0, 0);
    markStrip(grid, f0.x, f0.z, fEnd.x, fEnd.z, 26);
  }

  // 2. S0 Customs Inspection Bays (West of S0) & 3-Tier Interchange straddle portal piers
  rectPoints(-32, -68, 0, 1, 46, 22, (x, z) => grid.mark(x, z, TAKEN, true));
  for (const side of [-1, 1]) {
    rectPoints(side * 14.2, MINATO_HUB_Z, 0, 1, 22, 4.5, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 3. Parallel S3 Freight Rail Siding corridor & Quay Gantry Crane pads
  for (let i = 0; i + 1 < MINATO_RAIL_SIDING_PATH.length; i++) {
    const [x0, , z0] = MINATO_RAIL_SIDING_PATH[i];
    const [x1, , z1] = MINATO_RAIL_SIDING_PATH[i + 1];
    markStrip(grid, x0, z0, x1, z1, 9.0);
  }
  for (const cr of MINATO_CRANES) {
    rectPoints(cr.x, cr.z, Math.sin(cr.yaw), Math.cos(cr.yaw), 16, 12, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 4. S4 Drydock graving basin, shipyard shed & jib crane
  rectPoints(-140, 348, 1, 0, 42, 20, (x, z) => grid.mark(x, z, TAKEN, true));
  rectPoints(-142, 264, 1, 0, 32, 14, (x, z) => grid.mark(x, z, TAKEN, true));
  rectPoints(-260, 352, 1, 0, 12, 12, (x, z) => grid.mark(x, z, TAKEN, true));
  reserveMinatoLoadingCourts(route, grid);
  // (authoredLandmarks claims the Control Tower plot itself, and minatoArea.suppressRects keeps the headland open.)
}

/**
 * Emits 150 m / 75 m braking countdown boards ahead of every `R <= 45 m` corner (elevated and
 * ground-level) plus backed single-sided directional chevrons along outer corner parapets.
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const chevronSpecs: readonly { id: string; startU: number; endPad: number; double: boolean }[] = [
    { id: 's1EastBerthRamp', startU: 10, endPad: 10, double: false },
    { id: 's2bHelicalClimb', startU: 112, endPad: 106, double: true },
    { id: 's2cUpperCollector', startU: 14, endPad: 12, double: true },
    { id: 's4aDrydockDescent', startU: 8, endPad: 125, double: false },
    { id: 's4bDrydockChicane', startU: 8, endPad: 28, double: true },
    { id: 's6aTerminalHairpin', startU: 18, endPad: 14, double: true },
    { id: 's6bCausewaySprint', startU: 10, endPad: 10, double: false },
  ];
  emitElevatedBrakingBoardsAndChevrons(batches, route, low, {
    clampBoardU: true,
    boards: [
      { edgeId: 's1EastBerthRamp', u: 6, side: -1, distance: 150 },
      { edgeId: 's1EastBerthRamp', u: 78, side: -1, distance: 75 },
      { edgeId: 's2aInterchangeMid', u: 88, side: 1, distance: 150 },
      { edgeId: 's2bHelicalClimb', u: 34, side: 1, distance: 75 },
      { edgeId: 's2bHelicalClimb', u: 276, side: -1, distance: 150 },
      { edgeId: 's2bHelicalClimb', u: 315, side: -1, distance: 75 },
      { edgeId: 'portFlyover', u: 220, side: -1, distance: 150 },
      { edgeId: 'portFlyover', u: 294, side: -1, distance: 75 },
      { edgeId: 'portRailYard', u: 228, side: -1, distance: 150 },
      { edgeId: 'portRailYard', u: 302, side: -1, distance: 75 },
      { edgeId: 's4aDrydockDescent', u: 54, side: 1, distance: 150 },
      { edgeId: 's4aDrydockDescent', u: 103, side: 1, distance: 75 },
      { edgeId: 's5QuayJump', u: 294, side: -1, distance: 150 },
      { edgeId: 's5QuayJump', u: 369, side: -1, distance: 75 },
    ],
    boardPlace: f => {
      const elevated = f.y > 0.35;
      return { extra: elevated ? 0.32 : 1.1, y: elevated ? f.y + 1.15 : 0 };
    },
    chevrons: chevronSpecs.map(spec => ({
      edgeId: spec.id,
      startU: spec.startU,
      endU: (e: CompiledEdge) => Math.max(spec.startU, e.length - spec.endPad),
      includeEnd: true,
      framePad: 0.28,
      place: (f: ReturnType<typeof edgeFrame>) => {
        const elevated = f.y > 0.35;
        return { extra: elevated ? 0.05 : 0.35, y: elevated ? f.y + 1.15 : 0 };
      },
      double: () => spec.double,
      color: (sign: 1 | -1) => (sign > 0 ? 0xffa428 : 0x18e0ff),
    })),
    step: low => (low ? 22 : 14),
    edgeHalfSpan: 2,
    edgeCrossThreshold: 0.009,
  });
}

/**
 * Emits all static Course 3 ("Minato Freight & Interchange") daylight harbour structures,
 * 3-tier interchange piers/girders, container yards, S4 drydock, 210 m moored cargo ship,
 * quay gantry cranes, 75 m Control Tower, and braking/chevron signage into shared `CityBatches`
 * + 2 disposable custom meshes (`<= 4` guardrail).
 */
export function emitMinatoKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerMinatoSurfaces(h);

  emitMinatoInterchange(h, batches, route, low);
  emitMinatoFreight(h, batches, route, low);
  emitMinatoHarbour(h, batches, route, low);
  emitMinatoTerminals(h, route, low, plan);
  emitMinatoScenes(h, batches, route, low);
  emitMinatoLoadingCourts(h, batches, route, low);
  emitDrydockAccess(h, route);

  // Restrain additive lamp pools so sunlit concrete never washes out and night tarmac stays crisp
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.32);

  const structMesh = finishHarbourMesh(h, {
    name: 'minato-structures',
    low,
    finishOptions: { constantBlankUV: true },
    acquireAtlas: acquireMinatoAtlas,
    atlasRows: minatoAtlasRows,
    cacheKeyPrefix: 'minato-struct-v2',
    theme: 'minato',
    uvVar: 'vMinUv',
    posVar: 'vMinWorldPos',
    normVar: 'vMinWorldNorm',
    roughLine: 'roughnessFactor = vPbr.x;',
    metalLine: 'metalnessFactor = vPbr.y;',
    emissive: atlasRows => `#include <emissivemap_fragment>
          {
            bool isBlankTile = vMinUv.x < 0.25 && vMinUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.16, 0.62, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.08 + ng * 0.68) * mask;
            }
          }`,
    lights: () => `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vMinWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 nightSky = mix(vec3(0.05, 0.08, 0.12), vec3(0.16, 0.25, 0.34), skyUp);
              float lowBand = exp(-max(0.0, vMinWorldPos.y - 18.0) * 0.05);
              vec3 sodiumBounce = vec3(0.10, 0.075, 0.048) * lowBand * (1.0 - abs(wn.y) * 0.5);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (nightSky * 0.55 + sodiumBounce) * ng;
            }
          }`,
  });
  batches.customMeshes.push(structMesh);

  addBrakingBoardsAndChevrons(batches, route, low);
}
