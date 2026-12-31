// Arashi Dam & Canyon (`c4-arashi-dam`) bespoke dusk hydroelectric dam & volcanic gorge art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 4 custom meshes (`arashi-structures`, `arashi-terrain`, `arashi-water`, `arashi-drift-rubber`),
// all with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { emitElevatedBrakingBoardsAndChevrons, finishHarbourMesh } from './circuitKitHelpers';
import { acquireArashiAtlas, arashiAtlasRows } from './districtPasses/arashiArt';
import {
  ARASHI_CABLEWAY_PATH,
  ARASHI_FOOTBRIDGE_U,
  ARASHI_PALETTE as P,
  ARASHI_RELAY_MAST_POS,
  registerArashiSurfaces,
} from './districtPasses/arashiCommon';
import { emitArashiDamStructures } from './districtPasses/arashiDamStructures';
import { emitArashiForestAndCraft } from './districtPasses/arashiForest';
import { emitArashiScenes } from './districtPasses/arashiScenes';
import { emitArashiTerrain, emitArashiWater } from './districtPasses/arashiTerrain';
import { bakeBoreCoordinates, addArashiDriftRubberMesh, emitArashiTunnelsAndWalls } from './districtPasses/arashiTunnels';


function markStrip(grid: Occupancy, x0: number, z0: number, x1: number, z1: number, halfW: number): void {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  rectPoints(
    (x0 + x1) * 0.5, (z0 + z1) * 0.5, dx / len, dz / len, len * 0.5, halfW,
    (x, z) => grid.mark(x, z, TAKEN, true),
  );
}

/**
 * Reserves Powerhouse Turbine Hall, Start Gateway, Gorge Footbridge towers, Aerial Cableway towers,
 * Arch Dam flanks, Twin Split Tunnel portals, and 68 m Relay Mast substation before generic city planning.
 */
export function reserveArashi(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S0 Powerhouse Turbine Hall (west), East Tailrace Deck, & Start Gateway piers
  rectPoints(-34, -130, 0, -1, 78, 22, (x, z) => grid.mark(x, z, TAKEN, true));
  rectPoints(18, -130, 0, -1, 74, 8, (x, z) => grid.mark(x, z, TAKEN, true));
  for (const gx of [-12.8, 12.8]) {
    rectPoints(gx, -248, 0, -1, 4, 4, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 2. S1 Gorge Suspension Footbridge tower footings
  const s1 = route.edgeById('s1EastClimb');
  if (s1) {
    const f = edgeFrame(s1, ARASHI_FOOTBRIDGE_U, 0.56, 0.56);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 5.8;
    for (const side of [-1, 1]) {
      rectPoints(f.x + f.rx * side * halfSpan, f.z + f.rz * side * halfSpan, f.tx, f.tz, 5, 5, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
  }

  // 3. Aerial Cableway ropeway tower footings
  for (const idx of [0, ARASHI_CABLEWAY_PATH.length - 1]) {
    const [tx, , tz] = ARASHI_CABLEWAY_PATH[idx];
    rectPoints(tx, tz, 1, 0, 7, 7, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 4. S3 Arashi Concrete Arch Dam spillway & intake tower corridor
  const s3 = route.edgeById('s3DamCrest');
  if (s3) {
    for (let u = 0; u <= s3.length; u += 18) {
      const f = edgeFrame(s3, Math.min(s3.length, u), 0.56, 0.56);
      rectPoints(f.x, f.z, f.tx, f.tz, 12, 24, (x, z) => grid.mark(x, z, TAKEN, true));
    }
  }

  // 5. S5 Spillway Jump landing sightline cone toward the 68 m Relay Mast & Substation
  //    (stop 22 m short so authoredLandmarks claims the Relay Mast plot itself without warnings).
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = ARASHI_RELAY_MAST_POS[0] - fEnd.x;
    const dz = ARASHI_RELAY_MAST_POS[2] - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    const reach = Math.max(10, dist - 22);
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * reach, fEnd.z + (dz / dist) * reach, 16);
  }
}

/**
 * Emits 150 m / 75 m braking countdown boards ahead of every `R <= 45 m` corner and backed
 * directional corner chevrons (`>>>` / `<<<`, stacked double chevrons on both opposing hairpins).
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const cornerEdges = ['s1EastClimb', 's2aIntakeHairpin', 's3bDamExit', 's4bTunnelExit', 's6aGorgeHairpin', 's6bGorgeReturn'] as const;
  emitElevatedBrakingBoardsAndChevrons(batches, route, low, {
    clampBoardU: true,
    boards: [
      { edgeId: 's1EastClimb', u: e => e.length - 122, side: -1, distance: 150 },
      { edgeId: 's1EastClimb', u: e => e.length - 48, side: -1, distance: 75 },
      { edgeId: 's3DamCrest', u: e => e.length - 148, side: 1, distance: 150 },
      { edgeId: 's3DamCrest', u: e => e.length - 74, side: 1, distance: 75 },
      { edgeId: 's5SpillwayJump', u: e => e.length - 128, side: 1, distance: 150 },
      { edgeId: 's5SpillwayJump', u: e => e.length - 54, side: 1, distance: 75 },
    ],
    boardPlace: f => {
      const raised = f.y > 0.3;
      return { extra: raised ? 0.32 : 1.15, y: raised ? f.y + 1.15 : 0 };
    },
    chevrons: cornerEdges.map(edgeId => ({
      edgeId,
      startU: 14,
      endU: (e: CompiledEdge) => e.length - 10,
      skip: (edge: CompiledEdge, _u: number, f: ReturnType<typeof edgeFrame>) => {
        const isHairpin = edge.id === 's2aIntakeHairpin' || edge.id === 's6aGorgeHairpin';
        return f.y <= 0.3 && !isHairpin;
      },
      place: (f: ReturnType<typeof edgeFrame>) => ({ extra: 0, y: f.y > 0.3 ? f.y + 1.15 : 0 }),
      double: (id: string) => id === 's2aIntakeHairpin' || id === 's6aGorgeHairpin',
      color: (sign: 1 | -1) => (sign > 0 ? P.sodium : P.cyanHazard),
    })),
    step: low => (low ? 22 : 14),
  });
}

/**
 * Emits all static Course Four ("Arashi Dam & Canyon") structures, district passes (A0–A6),
 * terrain massifs, two-level reservoir/gorge water, drift rubber, and braking/chevron signage
 * into shared `CityBatches` + exactly 4 disposable custom meshes.
 */
export function emitArashiKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerArashiSurfaces(h);
  emitArashiDamStructures(h, batches, route, low);
  emitArashiScenes(h, batches, route, low);
  const bays = emitArashiTunnelsAndWalls(h, batches, route, low);

  // Tone down additive ground lamp pools so dusk road reflections stay crisp without washout.
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.45);

  const structMesh = finishHarbourMesh(h, {
    name: 'arashi-structures',
    low,
    finishOptions: { constantBlankUV: true },
    prepareGeometry: geometry => bakeBoreCoordinates(geometry, bays),
    acquireAtlas: acquireArashiAtlas,
    atlasRows: arashiAtlasRows,
    cacheKeyPrefix: 'arashi-struct-v2',
    theme: 'arashi',
    uvVar: 'vArashiUv',
    posVar: 'vArashiWorldPos',
    normVar: 'vArashiWorldNorm',
    extraVertexDecl: 'attribute vec3 bore;\nvarying vec3 vBore;\n',
    extraVertexAssign: 'vBore = bore;\n        ',
    extraFragmentDecl: 'varying vec3 vBore;\n',
    roughLine: 'roughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.06, 0.98);',
    metalLine: 'metalnessFactor = vPbr.y;',
    emissive: atlasRows => `#include <emissivemap_fragment>
          {
            bool isBlankTile = vArashiUv.x < 0.25 && vArashiUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            vec3 surface = diffuseColor.rgb;
            if (vBore.z > 0.5) {
              float dz = abs(mod(vBore.x + 5.0, 10.0) - 5.0);
              float dy = vBore.y - 6.5;
              float lamp = exp(-0.145 * dz * dz - 0.048 * dy * dy);
              float bounce = smoothstep(0.0, 3.0, vBore.y);
              vec3 wash = vec3(0.22,0.26,0.36) + vec3(1.65,0.84,0.28) * (0.12 + lamp);
              totalEmissiveRadiance += surface * wash * (0.68 + 0.32 * bounce);
            } else if (isBlankTile) {
              float sky = 0.65 + 0.35 * max(0.0, vArashiWorldNorm.y);
              totalEmissiveRadiance += surface * vec3(0.19,0.22,0.34) * sky * uNightGlow;
            }
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.56, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.20 + ng * 0.72) * mask;
            }
          }`,
    lights: () => `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vArashiWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              float duskKey = pow(max(0.0, dot(wn, normalize(vec3(-0.35, 0.52, 0.78)))), 1.3);
              vec3 twilightFill = mix(vec3(0.065, 0.075, 0.125), vec3(0.18, 0.21, 0.32), skyUp);
              float lowBand = exp(-max(0.0, vArashiWorldPos.y - 24.0) * 0.055);
              vec3 sodiumBounce = vec3(0.13, 0.088, 0.048) * lowBand * (1.0 - abs(wn.y) * 0.5);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (twilightFill * (0.34 + 0.88 * duskKey) + sodiumBounce) * ng;
            }
          }`,
  });
  batches.customMeshes.push(structMesh);

  // Custom Mesh #2: Sculpted alpine granite canyon terrain & mountain massifs (returns surface height sampler)
  const terrainSurface = emitArashiTerrain(batches, route, low, plan);
  // Custom Mesh #3: Two-level alpine water (Upper Reservoir + Gorge Tailrace River)
  emitArashiWater(batches);
  // Custom Mesh #4: S2a & S6a opposing hairpin drift rubber decals
  addArashiDriftRubberMesh(batches, route);
  // Custom Meshes #5–#8: GPU-instanced alpine spruces, windswept pines, fractured granite boulders & wet gorge ferns
  emitArashiForestAndCraft(batches, route, terrainSurface, low, plan);

  addBrakingBoardsAndChevrons(batches, route, low);
}
