import { emitKazanDistrict } from './districtPasses/kazanDistrict';
// Kazan Steelworks & Quarry (`c8-kazan-steelworks`) bespoke dusk steelworks & quarry art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 4 custom meshes (`kazan-structures`, `kazan-terrain`, `kazan-slag-water`, `kazan-drift-rubber`),
// all with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { emitElevatedBrakingBoardsAndChevrons, finishHarbourMesh } from './circuitKitHelpers';
import { acquireKazanAtlas, kazanAtlasRows } from './districtPasses/kazanArt';
import {
  KAZAN_CRUSHER_POS,
  KAZAN_FURNACE_TOWERS,
  KAZAN_PALETTE as P,
  KAZAN_SUMP_POS,
  registerKazanSurfaces,
} from './districtPasses/kazanCommon';
import { addKazanDriftRubberMesh, emitKazanStructures } from './districtPasses/kazanStructures';
import { emitKazanSlagAndWater, emitKazanTerrain } from './districtPasses/kazanTerrain';


/**
 * Reserves Twin Blast Furnace Towers, Start Gateway piers, Ore Crusher House, Quarry Sump Pump
 * Station, and East Harbour Ore Pier plots before generic city planning runs.
 */
export function reserveKazan(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S0 Rolling Mill Furnace Hall & Overhead Conveyor piers
  rectPoints(0, -165, 0, -1, 46, 24, (x, z) => grid.mark(x, z, TAKEN, true));
  for (const gz of [-105, -114, -54]) {
    for (const gx of [-13.5, 13.5]) {
      rectPoints(gx, gz, 0, -1, 5, 5, (x, z) => grid.mark(x, z, TAKEN, true));
    }
  }

  // 2. Monumental Twin Blast Furnace Towers #1 & #2 + Cooling Stack #3
  for (const bf of KAZAN_FURNACE_TOWERS) {
    rectPoints(bf.x, bf.z, 0, 1, 20, 22, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 3. S2a Ore Crusher House & Surge Silos
  rectPoints(KAZAN_CRUSHER_POS[0], KAZAN_CRUSHER_POS[2], 1, 0, 28, 20, (x, z) => grid.mark(x, z, TAKEN, true));

  // 4. S5 Quarry Sump Pump Station & Floodlight Tower
  rectPoints(KAZAN_SUMP_POS[0], KAZAN_SUMP_POS[2], 1, 0, 14, 14, (x, z) => grid.mark(x, z, TAKEN, true));

  // 5. S3 Furnace Split portals & Slag Canal corridor
  const jump = route.edgeById('conveyorJump');
  if (jump) {
    for (let u = 20; u <= jump.length - 20; u += 24) {
      const f = edgeFrame(jump, u, 0.56, 0.56);
      rectPoints(f.x, f.z, f.tx, f.tz, 14, 18, (x, z) => grid.mark(x, z, TAKEN, true));
    }
  }

  // 6. East Harbour Ore Pier & Unloader Cranes
  rectPoints(296, 160, 0, 1, 180, 26, (x, z) => grid.mark(x, z, TAKEN, true));
}

/**
 * Emits 150 m / 75 m braking countdown boards ahead of every heavy braking corner (`R <= 45 m`
 * plus the high-speed J1 split approach) and backed single-sided directional chevrons (`>>>` / `<<<`,
 * stacked double chevrons on both opposing `R = 28 m` drift hairpins).
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const cornerEdges = [
    's1QuarryClimb',
    's2aCrusherHairpin',
    's4QuarryPlunge',
    's5PitHairpin',
    's6PitExitReturn',
  ] as const;
  emitElevatedBrakingBoardsAndChevrons(batches, route, low, {
    clampBoardU: true,
    boards: [
      { edgeId: 's1QuarryClimb', u: e => e.length - 124, side: -1, distance: 150 },
      { edgeId: 's1QuarryClimb', u: e => e.length - 50, side: -1, distance: 75 },
      { edgeId: 's2bViaductClimb', u: e => e.length - 150, side: 1, distance: 150 },
      { edgeId: 's2bViaductClimb', u: e => e.length - 75, side: 1, distance: 75 },
      { edgeId: 's4QuarryPlunge', u: e => e.length - 126, side: 1, distance: 150 },
      { edgeId: 's4QuarryPlunge', u: e => e.length - 52, side: 1, distance: 75 },
    ],
    boardPlace: f => {
      const raised = Math.abs(f.y) > 0.3;
      return { extra: raised ? 0.35 : 1.15, y: raised ? f.y + 1.15 : 0 };
    },
    chevrons: cornerEdges.map(edgeId => ({
      edgeId,
      startU: 12,
      endU: (e: CompiledEdge) => e.length - 10,
      place: (f: ReturnType<typeof edgeFrame>) => ({
        extra: 0,
        y: Math.abs(f.y) > 0.3 ? f.y + 1.15 : 0,
      }),
      double: (id: string) => id === 's2aCrusherHairpin' || id === 's5PitHairpin',
      color: (sign: 1 | -1) => (sign > 0 ? P.sodiumAmber : P.cyanTelemetry),
    })),
    step: low => (low ? 22 : 14),
  });
}

/**
 * Emits all static Course Eight ("Kazan Steelworks & Quarry") hero structures, terraced quarry
 * amphitheatre, glowing Slag Canal + East Harbour water, drift rubber, and braking/chevron signage
 * into shared `CityBatches` + exactly 4 disposable custom meshes.
 */
export function emitKazanKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerKazanSurfaces(h);
  emitKazanStructures(h, batches, route, low);
  const terrain = emitKazanTerrain(batches, route, low);
  emitKazanDistrict(h, batches, route, low, plan, terrain);

  // Restrain additive ground lamp pools so dusk wet-asphalt reflections stay crisp without washout.
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.48);

  // Custom Mesh #2: Batched Harbour steelworks & quarry hero structures
  const structMesh = finishHarbourMesh(h, {
    name: 'kazan-structures',
    low,
    acquireAtlas: acquireKazanAtlas,
    atlasRows: kazanAtlasRows,
    cacheKeyPrefix: 'kazan-struct-v2',
    theme: 'kazan',
    uvVar: 'vKazanUv',
    posVar: 'vKazanWorldPos',
    normVar: 'vKazanWorldNorm',
    roughLine: 'roughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.06, 0.98);',
    metalLine: 'metalnessFactor = vPbr.y;',
    emissive: atlasRows => `#include <emissivemap_fragment>
          {
            bool isBlankTile = vKazanUv.x < 0.25 && vKazanUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.55, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.22 + ng * 0.74) * mask;
            }
          }`,
    lights: () => `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            vec3 wn = normalize(vKazanWorldNorm);
            // Localized directional orange bounce from real heat sources (works in daylight & dusk, falls off with distance!)
            vec3 toLadle = vec3(-13.8, 3.6, -166.0) - vKazanWorldPos;
            float dLadle = length(toLadle);
            float fLadle = exp(-dLadle * 0.055) * (0.35 + 0.65 * max(0.0, dot(wn, toLadle / max(dLadle, 0.01))) + 0.45 * max(0.0, -wn.y));
            vec3 toHearth = vec3(14.2, 3.2, -150.0) - vKazanWorldPos;
            float dHearth = length(toHearth);
            float fHearth = exp(-dHearth * 0.058) * (0.35 + 0.65 * max(0.0, dot(wn, toHearth / max(dHearth, 0.01))) + 0.45 * max(0.0, -wn.y));
            vec3 toSlag = vec3(-168.0, 0.8, -42.0) - vKazanWorldPos;
            float dSlag = length(toSlag);
            float fSlag = exp(-dSlag * 0.022) * (0.25 + 0.75 * max(0.0, -wn.y));
            vec3 localBounce = vec3(1.15, 0.42, 0.09) * (fLadle + fHearth + fSlag * 0.82) * (0.55 + 0.65 * ng);
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor * 0.45) * localBounce;
            if (ng > 0.001) {
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              float duskKey = pow(max(0.0, dot(wn, normalize(vec3(-0.34, 0.48, 0.80)))), 1.3);
              // Smoke-darkened red-ash twilight fill (replaces pink/purple alpine tint)
              vec3 twilightFill = mix(vec3(0.09, 0.08, 0.09), vec3(0.24, 0.15, 0.14), skyUp);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor * 0.65) * twilightFill * (0.45 + 0.82 * duskKey) * (0.28 + 0.72 * ng);
            }
          }`,
  });
  batches.customMeshes.push(structMesh);

  // Custom Mesh #3: Molten Slag Canal & East Harbour Basin water
  emitKazanSlagAndWater(batches);
  // Custom Mesh #4: Opposing S2a & S5 hairpin drift rubber decals
  addKazanDriftRubberMesh(batches, route);

  addBrakingBoardsAndChevrons(batches, route, low);
}
