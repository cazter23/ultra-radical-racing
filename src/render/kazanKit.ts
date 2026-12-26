import { emitKazanDistrict } from './districtPasses/kazanDistrict';
// Kazan Steelworks & Quarry (`c8-kazan-steelworks`) bespoke dusk steelworks & quarry art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 4 custom meshes (`kazan-structures`, `kazan-terrain`, `kazan-slag-water`, `kazan-drift-rubber`),
// all with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';
import { harbourBlankTileColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { acquireKazanAtlas, kazanAtlasRows } from './districtPasses/kazanArt';
import {
  headingOf,
  KAZAN_CRUSHER_POS,
  KAZAN_FURNACE_TOWERS,
  KAZAN_PALETTE as P,
  KAZAN_SUMP_POS,
  registerKazanSurfaces,
} from './districtPasses/kazanCommon';
import { addKazanDriftRubberMesh, emitKazanStructures } from './districtPasses/kazanStructures';
import { emitKazanSlagAndWater, emitKazanTerrain } from './districtPasses/kazanTerrain';

function edgeCurveSign(e: CompiledEdge, u: number): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - 2.5), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + 2.5), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < 0.008) return 0;
  return cross > 0 ? 1 : -1;
}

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
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const extra = Math.abs(f.y) > 0.3 ? 0.35 : 1.15;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    emitBrakingBoard(
      batches,
      f.x + f.rx * lat,
      Math.abs(f.y) > 0.3 ? f.y + 1.15 : 0,
      f.z + f.rz * lat,
      headingOf(f.tx, f.tz),
      distance,
    );
  };

  // Braking boards ahead of S2a Ore Crusher Hairpin (R = 28 m right hairpin) on S1 exit
  const s1 = route.edgeById('s1QuarryClimb');
  if (s1) {
    emitBoard(s1, s1.length - 124, -1, 150);
    emitBoard(s1, s1.length - 50, -1, 75);
  }

  // Braking / split countdown boards ahead of J1_FURNACE_SPLIT on S2b Steel Viaduct
  const s2b = route.edgeById('s2bViaductClimb');
  if (s2b) {
    emitBoard(s2b, s2b.length - 150, 1, 150);
    emitBoard(s2b, s2b.length - 75, 1, 75);
  }

  // Braking boards ahead of S5 Pit-Floor Hairpin (R = 28 m left hairpin) on S4 plunge
  const s4 = route.edgeById('s4QuarryPlunge');
  if (s4) {
    emitBoard(s4, s4.length - 126, 1, 150);
    emitBoard(s4, s4.length - 52, 1, 75);
  }

  // Backed single-sided directional corner chevrons across every sharp corner & opposing hairpin
  const step = low ? 22 : 14;
  const cornerEdges = [
    's1QuarryClimb',
    's2aCrusherHairpin',
    's4QuarryPlunge',
    's5PitHairpin',
    's6PitExitReturn',
  ] as const;

  for (const id of cornerEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    const isHairpin = id === 's2aCrusherHairpin' || id === 's5PitHairpin';
    for (let u = 12; u < e.length - 10; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const lat = outside * (outside < 0 ? f.leftOuter : f.rightOuter);
      const emit = isHairpin ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        Math.abs(f.y) > 0.3 ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? P.sodiumAmber : P.cyanTelemetry,
      );
    }
  }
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

  const data = h.finish();
  data.geometry.userData.tiles = data.tiles;
  const atlas = acquireKazanAtlas(data.tiles);
  const atlasRows = kazanAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const kazanUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  structMat.customProgramCacheKey = () => `kazan-struct-v2-${atlasRows}-${low ? 'l' : 'h'}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = kazanUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vKazanUv;\nvarying vec3 vKazanWorldPos;\nvarying vec3 vKazanWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vKazanUv = uv;
        vKazanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vKazanWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vKazanUv;\nvarying vec3 vKazanWorldPos;\nvarying vec3 vKazanWorldNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            harbourBlankTileColorChunk({
              uvVar: 'vKazanUv',
              posVar: 'vKazanWorldPos',
              normVar: 'vKazanWorldNorm',
              blankVMin: 1 - 1 / atlasRows,
              theme: 'kazan',
              low,
            }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isBlankTile = vKazanUv.x < 0.25 && vKazanUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.55, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.22 + ng * 0.74) * mask;
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.06, 0.98);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = vPbr.y;',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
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
        );
  };

  // Custom Mesh #2: Batched Harbour steelworks & quarry hero structures
  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'kazan-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    kazanUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  // Custom Mesh #3: Molten Slag Canal & East Harbour Basin water
  emitKazanSlagAndWater(batches);
  // Custom Mesh #4: Opposing S2a & S5 hairpin drift rubber decals
  addKazanDriftRubberMesh(batches, route);

  addBrakingBoardsAndChevrons(batches, route, low);
}
