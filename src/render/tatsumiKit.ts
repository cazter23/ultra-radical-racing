import { emitTatsumiRoadside } from './districtPasses/tatsumiRoadside';
import { emitTatsumiDistrict } from './districtPasses/tatsumiDistrict';
import {
  addTatsumiCoastalInstancedMeshes,
  addTatsumiGroundsMesh,
  emitTatsumiHeroScenes,
} from './districtPasses/tatsumiScenes';
// Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`) golden-hour bay expressway art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits 3 disposable custom meshes (`tatsumi-structures`, `tatsumi-bay-water`, `tatsumi-drift-rubber`,
// well under the <= 4 guardrail) with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { emitElevatedBrakingBoardsAndChevrons, finishHarbourMesh } from './circuitKitHelpers';
import { acquireTatsumiAtlas, tatsumiAtlasRows } from './districtPasses/tatsumiArt';
import {
  registerTatsumiSurfaces,
  TATSUMI_PALETTE as P,
  tatsumiPaDeckAnchor,
  tatsumiRefineryAnchor,
  tatsumiTollCanopyAnchor,
} from './districtPasses/tatsumiCommon';
import {
  addTatsumiBayWaterMesh,
  addTatsumiDriftRubberMesh,
  emitTatsumiLandmarks,
} from './districtPasses/tatsumiLandmarks';


/**
 * Reserves footprints for Tatsumi Wangan hero structures:
 * S0 Start Portal & East seawall, S1/S2 twin pylon footings, Bay LNG & Refinery Gate,
 * S3 ventilation towers, J1/J2 portals, ETC Toll Plaza, and Tatsumi PA car-meet deck.
 */
export function reserveTatsumi(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S0 Start Portal piers & East Tokyo Bay seawall belt
  for (const side of [-1, 1]) {
    rectPoints(side * 11, -105, 0, 1, 4, 3, (x, z) => grid.mark(x, z, TAKEN, true));
  }
  rectPoints(20, -45, 0, 1, 285, 6, (x, z) => grid.mark(x, z, TAKEN, true));

  // 2. Bay LNG Spheres & Twin Refinery Gate compound
  const ref = tatsumiRefineryAnchor(route);
  rectPoints(ref.x, ref.z, ref.tx, ref.tz, 48, 38, (x, z) => grid.mark(x, z, TAKEN, true));

  // 3. S3 Immersed Tube ventilation towers & cutting walls
  const s3 = route.edgeById('s3ImmersedTube');
  if (s3) {
    for (let u = 12; u <= s3.length - 12; u += 14) {
      const f = edgeFrame(s3, u, 0.56, 0.56);
      rectPoints(f.x, f.z, f.tx, f.tz, 9, Math.max(f.leftOuter, f.rightOuter) + 7.5, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
  }

  // 4. Tatsumi PA car-meet deck & ETC Toll Plaza islands
  const pa = tatsumiPaDeckAnchor(route);
  rectPoints(pa.x, pa.z, pa.tx, pa.tz, 32, 13, (x, z) => grid.mark(x, z, TAKEN, true));

  const toll = tatsumiTollCanopyAnchor(route);
  if (toll) {
    rectPoints(toll.x, toll.z, toll.tx, toll.tz, 14, Math.max(toll.leftOuter, toll.rightOuter) + 6, (x, z) =>
      grid.mark(x, z, TAKEN, true),
    );
  }
}

/**
 * Emits `150 m / 75 m` braking boards ahead of every `R <= 60 m` heavy braking corner on C6
 * (`s1RainbowViaduct` R = 57 m bend & `s4IslandSBends` R = 57 / 56 / 52 / 56 m esses)
 * and backed single-sided directional chevrons across every `R <= 85 m` bend.
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  emitElevatedBrakingBoardsAndChevrons(batches, route, low, {
    clampBoardU: true,
    boards: [
      { edgeId: 's1RainbowViaduct', u: 100, side: -1, distance: 150 },
      { edgeId: 's1RainbowViaduct', u: 175, side: -1, distance: 75 },
      { edgeId: 's3ImmersedTube', u: e => e.length - 135, side: 1, distance: 150 },
      { edgeId: 's3ImmersedTube', u: e => e.length - 68, side: 1, distance: 75 },
      { edgeId: 's4IslandSBends', u: 118, side: 1, distance: 75 },
    ],
    boardPlace: f => {
      const elevated = f.y > 0.35;
      const sunken = f.y < -0.35;
      const raised = elevated || sunken;
      return { extra: raised ? 0.35 : 1.15, y: raised ? f.y + 1.15 : 0 };
    },
    chevrons: (['s1RainbowViaduct', 's4IslandSBends'] as const).map(edgeId => ({
      edgeId,
      startU: 8,
      endU: (e: CompiledEdge) => (edgeId === 's1RainbowViaduct' ? 350 : e.length - 20),
      place: (f: ReturnType<typeof edgeFrame>) => {
        const onDeck = f.y > 0.35;
        return { extra: onDeck ? 0.05 : 0.35, y: onDeck ? f.y + 1.15 : 0 };
      },
      double: (id: string, u: number) => id === 's4IslandSBends' && u >= 168 && u <= 275,
      color: (sign: 1 | -1) => (sign > 0 ? P.amberGold : P.tealCyan),
    })),
    step: low => (low ? 22 : 14),
    edgeHalfSpan: 3.0,
    edgeCrossThreshold: 0.01,
  });
}

function finishTatsumiMesh(h: Harbour, name: string, low: boolean): THREE.Mesh {
  return finishHarbourMesh(h, {
    name,
    low,
    acquireAtlas: acquireTatsumiAtlas,
    atlasRows: tatsumiAtlasRows,
    cacheKeyPrefix: 'tatsumi-struct-v2',
    theme: 'tatsumi',
    uvVar: 'vTatUv',
    posVar: 'vTatWorldPos',
    normVar: 'vTatWorldNorm',
    roughLine: 'roughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.08, 0.96);',
    metalLine: 'metalnessFactor = clamp(vPbr.y, 0.0, 0.88);',
    exposeLookUniforms: true,
    syncOnBeforeRender: false,
    emissive: atlasRows => `#include <emissivemap_fragment>
          {
            bool isSignTile = !(vTatUv.x < 0.25 && vTatUv.y > ${(1 - 1 / atlasRows).toFixed(6)});
            if (isSignTile) {
              totalEmissiveRadiance += diffuseColor.rgb * mix(0.68, 1.38, uNightGlow);
            } else if (vPbr.x < 0.145 && vPbr.y < 0.14) {
              totalEmissiveRadiance += diffuseColor.rgb * mix(0.64, 1.71, uNightGlow);
            } else if (vPbr.x < 0.24 && diffuseColor.r > 0.8 && diffuseColor.g > 0.65) {
              totalEmissiveRadiance += diffuseColor.rgb * mix(0.45, 1.25, uNightGlow);
            }
          }`,
  });
}

/**
 * Emits all static Course 6 ("Tatsumi Wangan Loop") golden-hour structures, bay water,
 * portals, twin pylons, LNG spheres & Refinery Gate, immersed-tube vent towers, ETC Toll Plaza,
 * Tatsumi PA car-meet deck, drift rubber & signage into shared `CityBatches` + 4 disposable meshes (`<= 4`).
 * Multi-tenant coastal districts sit in a second `<= 4096 px` atlas sheet (`tatsumi-districts`).
 */
export function emitTatsumiKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  const hDistrict = new Harbour();
  registerTatsumiSurfaces(h);
  registerTatsumiSurfaces(hDistrict);

  emitTatsumiLandmarks(h, batches, route, low);
  emitTatsumiHeroScenes(h, batches, route, low);
  emitTatsumiRoadside(h, route, low);
  emitTatsumiDistrict(h, batches, route, low, plan, hDistrict);

  // Restrain additive street lamp pools so golden-hour tarmac stays crisp across all 4 looks
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.42);

  batches.customMeshes.push(finishTatsumiMesh(h, 'tatsumi-structures', low));
  batches.customMeshes.push(finishTatsumiMesh(hDistrict, 'tatsumi-districts', low));

  addTatsumiBayWaterMesh(batches);
  addTatsumiDriftRubberMesh(batches, route);
  addTatsumiGroundsMesh(batches, route, plan, low);
  addTatsumiCoastalInstancedMeshes(batches, route, plan, low);
  addBrakingBoardsAndChevrons(batches, route, low);
}
