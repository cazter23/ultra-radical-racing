import { emitSakuragiDistrict } from './districtPasses/sakuragiDistrict';
// Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`) daylight old-town & canal art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 3 custom meshes (`sakuragi-structures`, `sakuragi-canal-water`, `sakuragi-drift-rubber`,
// well under the <= 4 guardrail), all with `userData.disposeMaterial = true` and zero per-frame allocations.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { emitElevatedBrakingBoardsAndChevrons, finishHarbourMesh } from './circuitKitHelpers';
import { acquireSakuragiAtlas, sakuragiAtlasRows } from './districtPasses/sakuragiArt';
import {
  addSakuragiCanalWaterMesh,
  addSakuragiDriftRubberMesh,
  emitSakuragiCanalAndLandmarks,
} from './districtPasses/sakuragiCanal';
import {
  registerSakuragiSurfaces,
  SAKURAGI_DEPOT_POS,
  SAKURAGI_DRAWBRIDGE_TOWER_US,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PAGODA_POS,
  SAKURAGI_PALETTE as P,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
  type SakuragiTreeAnchor,
} from './districtPasses/sakuragiCommon';
import { emitSakuragiForest } from './districtPasses/sakuragiForest';
import { emitSakuragiStreets } from './districtPasses/sakuragiStreets';
import { emitSakuragiTerrain } from './districtPasses/sakuragiTerrain';


function markStrip(grid: Occupancy, x0: number, z0: number, x1: number, z1: number, halfW: number): void {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  rectPoints(
    (x0 + x1) * 0.5,
    (z0 + z1) * 0.5,
    dx / len,
    dz / len,
    len * 0.5,
    halfW,
    (x, z) => grid.mark(x, z, TAKEN, true),
  );
}

/**
 * Reserves Sakuragi's West parallel tramway, S2 Market Arcade & North Canal Embankment,
 * S4 canal split portals & cutting, S5 Main Canal Basin & Drawbridge towers, and the
 * S5 -> S6 Red-Brick Tram Depot sightline cone.
 */
export function reserveSakuragi(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S0 parallel West tramway & East shopfront strip
  const [tz0, tz1] = SAKURAGI_TRAM_Z_RANGE;
  rectPoints(SAKURAGI_TRAM_X, (tz0 + tz1) * 0.5, 0, 1, (tz1 - tz0) * 0.5 + 4, 3.6, (x, z) =>
    grid.mark(x, z, TAKEN, true),
  );
  rectPoints(16.5, -105, 0, 1, 78, 5.2, (x, z) => grid.mark(x, z, TAKEN, true));

  // 1b. Wooded Pagoda rise & sightline gap north of J1/S1 (`SAKURAGI_PAGODA_POS`)
  rectPoints(SAKURAGI_PAGODA_POS[0], SAKURAGI_PAGODA_POS[2], 0, 1, 32, 32, (x, z) =>
    grid.mark(x, z, TAKEN, true),
  );
  markStrip(grid, 22, -256, SAKURAGI_PAGODA_POS[0], SAKURAGI_PAGODA_POS[2] + 24, 18);

  // 2. S2 North Canal Embankment basin along West side of `canalEmbankment`
  rectPoints(126, -432, 0, 1, 76, 15.5, (x, z) => grid.mark(x, z, TAKEN, true));

  // 3. Main Sakuragi Canal Basin passing beneath S5 Drawbridge (`x = 38`, `z = -22..148`)
  const [cz0, cz1] = SAKURAGI_MAIN_CANAL_Z_RANGE;
  rectPoints(SAKURAGI_MAIN_CANAL_X, (cz0 + cz1) * 0.5, 0, 1, (cz1 - cz0) * 0.5 + 4, 16.5, (x, z) =>
    grid.mark(x, z, TAKEN, true),
  );

  // 4. S5 Drawbridge towers & S5 -> Red-Brick Tram Depot sightline cone
  const s5 = route.edgeById('s5DrawbridgeJump');
  if (s5) {
    for (const tu of SAKURAGI_DRAWBRIDGE_TOWER_US) {
      const f = edgeFrame(s5, tu, 0.56, 0.56);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 2.6;
      for (const side of [-1, 1]) {
        rectPoints(f.x + f.rx * side * halfSpan, f.z + f.rz * side * halfSpan, f.tx, f.tz, 3.2, 3.2, (x, z) =>
          grid.mark(x, z, TAKEN, true),
        );
      }
    }
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = SAKURAGI_DEPOT_POS[0] - fEnd.x;
    const dz = SAKURAGI_DEPOT_POS[2] - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    const reach = Math.max(10, dist - 14);
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * reach, fEnd.z + (dz / dist) * reach, 16);
    rectPoints(SAKURAGI_DEPOT_POS[0], SAKURAGI_DEPOT_POS[2], dx / dist, dz / dist, 12, 18, (x, z) =>
      grid.mark(x, z, TAKEN, true),
    );
  }
}

/**
 * Emits `150 m / 75 m` braking boards ahead of every heavy braking corner (`R <= 45 m`)
 * and backed single-sided directional chevrons across every `R <= 45 m` bend.
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const cornerEdges = [
    'marketArcade',
    's3WarehouseLink',
    'canalUnderpass',
    'canalOverpass',
    's6DepotHairpin',
    's6CanalReturn',
  ] as const;
  emitElevatedBrakingBoardsAndChevrons(batches, route, low, {
    clampBoardU: true,
    boards: [
      { edgeId: 's0TramAve', u: e => e.length - 145, side: 1, distance: 150 },
      { edgeId: 's0TramAve', u: e => e.length - 75, side: 1, distance: 75 },
      { edgeId: 's1OldTownEast', u: e => e.length - 70, side: -1, distance: 75 },
      { edgeId: 's3WarehouseLink', u: 8, side: -1, distance: 75 },
      { edgeId: 's5DrawbridgeJump', u: e => e.length - 135, side: 1, distance: 150 },
      { edgeId: 's5DrawbridgeJump', u: e => e.length - 65, side: 1, distance: 75 },
    ],
    boardPlace: f => {
      const elevated = f.y > 0.35;
      const sunken = f.y < -0.35;
      const raised = elevated || sunken;
      return { extra: raised ? 0.35 : 1.05, y: raised ? f.y + 1.15 : 0 };
    },
    chevrons: cornerEdges.map(edgeId => ({
      edgeId,
      startU: 8,
      endU: (e: CompiledEdge) => e.length - 6,
      skip: (edge: CompiledEdge, u: number) => edge.id === 'canalUnderpass' && u >= 100 && u <= 198,
      place: (f: ReturnType<typeof edgeFrame>) => {
        const onDeck = f.y > 0.35 || f.y < -0.35;
        return { extra: onDeck ? 0.08 : 0.35, y: onDeck ? f.y + 1.15 : 0 };
      },
      double: (id: string, u: number) => id === 's6DepotHairpin' || (id === 's3WarehouseLink' && u >= 50 && u <= 195),
      color: (sign: 1 | -1) => (sign > 0 ? P.coralSign : P.tealSign),
    })),
    step: low => (low ? 20 : 12),
  });
}

function finishSakuragiMesh(h: Harbour, name: string, low: boolean): THREE.Mesh {
  return finishHarbourMesh(h, {
    name,
    low,
    acquireAtlas: acquireSakuragiAtlas,
    atlasRows: sakuragiAtlasRows,
    cacheKeyPrefix: 'sakuragi-struct-v2',
    theme: 'sakuragi',
    uvVar: 'vSakUv',
    posVar: 'vSakWorldPos',
    normVar: 'vSakWorldNorm',
    roughLine: 'roughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.06, 0.98);',
    metalLine: 'metalnessFactor = vPbr.y;',
    castShadow: false,
    emissive: atlasRows => `#include <emissivemap_fragment>
          {
            bool isBlankTile = vSakUv.x < 0.25 && vSakUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.56, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.18 + ng * 0.82) * mask;
            }
          }`,
    lights: () => `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vSakWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 nightFill = mix(vec3(0.06, 0.09, 0.14), vec3(0.14, 0.20, 0.28), skyUp);
              vec3 warmBounce = vec3(0.13, 0.08, 0.05) * (1.0 - abs(wn.y) * 0.45);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (nightFill * 0.45 + warmBounce) * ng;
            }
          }`,
  });
}

/**
 * Emits all static Course 7 ("Sakuragi Old Town & Canal") daylight structures, Tram Avenue,
 * vaulted Shotengai Market Arcade, Canal Embankment seawall, Red-Brick Warehouses, 3D Canal Underpass
 * & Warren-Truss Overpass, Twin Drawbridge Towers, Red-Brick Tram Depot & Clock Archway,
 * multi-tenant old-town blocks (`sakuragi-town`, keeping both atlases <= 4096 px), turquoise canal
 * water, drift rubber & signage into shared `CityBatches` + 4 disposable custom meshes (`<= 4`).
 */
export function emitSakuragiKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  const hTown = new Harbour();
  registerSakuragiSurfaces(h);
  registerSakuragiSurfaces(hTown);
  const treeAnchors: SakuragiTreeAnchor[] = [];

  emitSakuragiStreets(h, batches, route, low, treeAnchors);
  emitSakuragiCanalAndLandmarks(h, batches, route, low);
  emitSakuragiDistrict(h, batches, route, low, plan, hTown, treeAnchors);

  // Restrain additive street lamp pools so crisp sunlit daylight tarmac reads clean without over-brightening
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.35);

  // Custom Meshes #1 & #2: Split Sakuragi structures & multi-tenant old-town blocks (each atlas <= 4096 px)
  batches.customMeshes.push(finishSakuragiMesh(h, 'sakuragi-structures', low));
  batches.customMeshes.push(finishSakuragiMesh(hTown, 'sakuragi-town', low));

  // Custom Mesh #3: Sculpted 3D wooded temple massif, canal park, cutting/abutment banks & district ground layers
  const terrainSurface = emitSakuragiTerrain(batches, route, low, plan);

  // Custom Meshes #4–#10: GPU-instanced Japanese sakura, willows, temple cedars, maples, bamboo & garden shrubs
  emitSakuragiForest(batches, route, low, terrainSurface, plan, treeAnchors);

  // Custom Mesh #11: Turquoise sunlit canal water sheets
  addSakuragiCanalWaterMesh(batches);

  // Custom Mesh #12: Dark drift rubber & Blossom Avenue petal drifts
  addSakuragiDriftRubberMesh(batches, route);

  // Braking boards (150 m / 75 m) & backed directional chevrons
  addBrakingBoardsAndChevrons(batches, route, low);
}
