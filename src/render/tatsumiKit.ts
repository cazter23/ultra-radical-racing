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
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { harbourBlankTileColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';
import { acquireTatsumiAtlas, tatsumiAtlasRows } from './districtPasses/tatsumiArt';
import {
  headingOf,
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

function edgeCurveSign(e: CompiledEdge, u: number): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - 3.0), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + 3.0), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < 0.01) return 0;
  return cross > 0 ? 1 : -1;
}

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
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const elevated = f.y > 0.35;
    const sunken = f.y < -0.35;
    const extra = elevated || sunken ? 0.35 : 1.15;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    emitBrakingBoard(
      batches,
      f.x + f.rx * lat,
      elevated || sunken ? f.y + 1.15 : 0,
      f.z + f.rz * lat,
      headingOf(f.tx, f.tz),
      distance,
    );
  };

  // Ahead of S1 `r1b = 57 m` right-hander (entry around u ~ 250 m along `L_east`)
  const s1 = route.edgeById('s1RainbowViaduct');
  if (s1) {
    emitBoard(s1, 100, -1, 150);
    emitBoard(s1, 175, -1, 75);
  }

  // Ahead of S4 Reclaimed-Island S-Bends entry (`R = 57 m L`, along S3 exit climb) & tightest corner (`R = 52 m L`)
  const s3 = route.edgeById('s3ImmersedTube');
  if (s3) {
    emitBoard(s3, s3.length - 135, 1, 150);
    emitBoard(s3, s3.length - 68, 1, 75);
  }
  const s4 = route.edgeById('s4IslandSBends');
  if (s4) {
    // 75 m board ahead of the tightest R = 52 m left bend (starts around u = 173 m)
    emitBoard(s4, 118, 1, 75);
  }

  // Backed single-sided directional chevrons on all R <= 85 m corners (S1 r1a/r1b & S4 esses)
  const step = low ? 22 : 14;
  const cornerEdges = ['s1RainbowViaduct', 's4IslandSBends'] as const;
  for (const id of cornerEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    const maxU = id === 's1RainbowViaduct' ? 350 : e.length - 20;
    for (let u = 8; u < maxU; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const onDeck = f.y > 0.35;
      const lat = outside * ((outside < 0 ? f.leftOuter : f.rightOuter) + (onDeck ? 0.05 : 0.35));
      const useDouble = id === 's4IslandSBends' && u >= 168 && u <= 275;
      const emit = useDouble ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        onDeck ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? P.amberGold : P.tealCyan,
      );
    }
  }
}

function finishTatsumiMesh(h: Harbour, name: string, low: boolean): THREE.Mesh {
  const data = h.finish();
  data.geometry.userData.tiles = data.tiles;
  const atlas = acquireTatsumiAtlas(data.tiles);
  const atlasRows = tatsumiAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const tatsumiUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  structMat.customProgramCacheKey = () => `tatsumi-struct-v2-${atlasRows}-${low ? 'l' : 'h'}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = tatsumiUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vTatUv;\nvarying vec3 vTatWorldPos;\nvarying vec3 vTatWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vTatUv = uv;
        vTatWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTatWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vTatUv;\nvarying vec3 vTatWorldPos;\nvarying vec3 vTatWorldNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            harbourBlankTileColorChunk({
              uvVar: 'vTatUv',
              posVar: 'vTatWorldPos',
              normVar: 'vTatWorldNorm',
              blankVMin: 1 - 1 / atlasRows,
              theme: 'tatsumi',
              low,
            }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vPbr.x + urrRoughDelta, 0.08, 0.96);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = clamp(vPbr.y, 0.0, 0.88);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isSignTile = !(vTatUv.x < 0.25 && vTatUv.y > ${(1 - 1 / atlasRows).toFixed(6)});
            if (isSignTile) {
              totalEmissiveRadiance += diffuseColor.rgb * mix(0.68, 1.38, uNightGlow);
            } else if (vPbr.x < 0.24 && diffuseColor.r > 0.8 && diffuseColor.g > 0.65) {
              totalEmissiveRadiance += diffuseColor.rgb * mix(0.45, 1.25, uNightGlow);
            }
          }`,
        );
  };

  const mesh = new THREE.Mesh(data.geometry, structMat);
  mesh.name = name;
  mesh.userData.disposeMaterial = true;
  mesh.userData.lookUniforms = tatsumiUniforms;
  mesh.castShadow = !low;
  mesh.receiveShadow = true;
  return mesh;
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
