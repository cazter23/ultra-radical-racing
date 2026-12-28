// Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`) golden-hour metro & transit-trench art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 2 custom meshes (`yotsuba-structures` + `yotsuba-drift-rubber`, under the <= 4 guardrail),
// both with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import * as THREE from 'three';
import { emitYotsubaBlocks } from './districtPasses/yotsubaHorizon';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { harbourBlankTileColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from './surfaceShader';
import { acquireYotsubaAtlas, yotsubaAtlasRows } from './districtPasses/yotsubaArt';
import {
  headingOf,
  registerYotsubaSurfaces,
  YOTSUBA_CLOCK_TOWER_POS,
  YOTSUBA_PALETTE as P,
  YOTSUBA_SKYBRIDGE_U,
} from './districtPasses/yotsubaCommon';
import { emitYotsubaConcourseAndPlaza } from './districtPasses/yotsubaConcourse';
import { emitYotsubaAutumnFoliage } from './districtPasses/yotsubaFoliage';
import { emitYotsubaGroundContinuity, emitYotsubaScenes } from './districtPasses/yotsubaScenes';
import { addYotsubaDriftRubberMesh, emitYotsubaTransitAndLandmarks } from './districtPasses/yotsubaTransit';

function edgeCurveSign(e: CompiledEdge, u: number): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - 2.5), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + 2.5), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < 0.008) return 0;
  return cross > 0 ? 1 : -1;
}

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
 * Reserves Yotsuba Metro concourse pier aisles, S2 sunken dual-track rail trench & J1 portal,
 * S3 Central Station bay, S4 Golden Skybridge footings, and S4 -> 62 m Clock Tower sightline cone.
 */
export function reserveYotsuba(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S0 Glass Concourse lateral platform & pier belts
  for (const side of [-1, 1]) {
    rectPoints(side * 15.2, -96, 0, 1, 78, 3.6, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 2. S2 Trench dual commuter rail bench (+right side of `trenchLower`) & J1 portal piers
  const trench = route.edgeById('trenchLower');
  if (trench) {
    for (let u = 18; u <= trench.length - 18; u += 12) {
      const f = edgeFrame(trench, u, 0.56, 0.56);
      rectPoints(f.x + f.rx * 12.6, f.z + f.rz * 12.6, f.tx, f.tz, 8, 7.2, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
      rectPoints(f.x - f.rx * 8.6, f.z - f.rz * 8.6, f.tx, f.tz, 8, 2.2, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
  }
  const s1 = route.edgeById('s1ArcadeEsses');
  if (s1) {
    const fPortal = edgeFrame(s1, 446, 0.56, 0.56);
    for (const side of [-1, 1]) {
      const lat = side * ((side < 0 ? fPortal.leftOuter : fPortal.rightOuter) + 1.05);
      rectPoints(fPortal.x + fPortal.rx * lat, fPortal.z + fPortal.rz * lat, fPortal.tx, fPortal.tz, 3, 2, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
  }

  // 3. S3 Central Station wrapping outer edge of R = 26 m left hairpin
  const s3 = route.edgeById('s3StationHairpin');
  if (s3) {
    const fMid = edgeFrame(s3, s3.length * 0.5, 0.56, 0.56);
    rectPoints(fMid.x + fMid.rx * (fMid.rightOuter + 10.5), fMid.z + fMid.rz * (fMid.rightOuter + 10.5), fMid.tx, fMid.tz, 19, 8, (x, z) =>
      grid.mark(x, z, TAKEN, true),
    );
  }

  // 4. S4 Golden Skybridge footings & S4 -> 62 m Clock Tower sightline cone (stop 20 m short of landmark!)
  const s4 = route.edgeById('s4OverpassJump');
  if (s4) {
    const fBr = edgeFrame(s4, YOTSUBA_SKYBRIDGE_U, 0.56, 0.56);
    const halfSpan = Math.max(fBr.leftOuter, fBr.rightOuter) + 2.4;
    for (const side of [-1, 1]) {
      rectPoints(fBr.x + fBr.rx * side * halfSpan, fBr.z + fBr.rz * side * halfSpan, fBr.tx, fBr.tz, 3, 2.5, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
    const fEnd = edgeFrame(s4, s4.length, 0, 0);
    const dx = YOTSUBA_CLOCK_TOWER_POS[0] - fEnd.x;
    const dz = YOTSUBA_CLOCK_TOWER_POS[2] - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    const reach = Math.max(10, dist - 22);
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * reach, fEnd.z + (dz / dist) * reach, 15);
  }
}

/**
 * Emits `150 m / 75 m` braking boards ahead of sharp `R <= 45 m` corners (elevated + split legs +
 * hairpin runouts) and backed single-sided directional chevrons across every `R <= 45 m` turn.
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const elevated = f.y > 0.35;
    const sunken = f.y < -0.35;
    const extra = elevated ? 0.32 : sunken ? 0.32 : 1.1;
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

  // Ahead of `arcadeUpper` curves (+4.5 m elevated sky-deck, where ground-only networkDecor skips boards)
  const au = route.edgeById('arcadeUpper');
  if (au) {
    emitBoard(au, 28, -1, 75);
    // Ahead of S3 Central Station Hairpin (R = 26 m left) from upper split leg
    emitBoard(au, au.length - 44, 1, 150);
    emitBoard(au, au.length - 12, 1, 75);
  }

  // Ahead of S5 Plaza Double-Apex Chicane (R = 32 R) along S4 Overpass landing runout
  const s4 = route.edgeById('s4OverpassJump');
  if (s4) {
    emitBoard(s4, s4.length - 122, -1, 150);
    emitBoard(s4, s4.length - 52, -1, 75);
  }

  // Backed single-sided directional chevrons around every R <= 45 m corner (S1, S2 upper, S3, S5, S6)
  const step = low ? 20 : 12;
  const cornerEdges = [
    's1ArcadeEsses',
    'arcadeUpper',
    's3StationHairpin',
    's5PlazaChicane',
    's6TwilightReturn',
  ] as const;

  for (const id of cornerEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    const doubleCorner = id === 's3StationHairpin';
    for (let u = 8; u < e.length - 6; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const onDeck = f.y > 0.35;
      const lat = outside * ((outside < 0 ? f.leftOuter : f.rightOuter) + (onDeck ? 0.05 : 0.35));
      const useDouble = doubleCorner || (id === 's5PlazaChicane' && u >= 120 && u <= 220);
      const emit = useDouble ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        onDeck ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? P.amberGlow : P.tealAccent,
      );
    }
  }
}

function finishYotsubaMesh(h: Harbour, name: string, low: boolean): THREE.Mesh {
  const data = h.finish();
  data.geometry.userData.tiles = data.tiles;
  const atlas = acquireYotsubaAtlas(data.tiles);
  const atlasRows = yotsubaAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const yotsubaUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  structMat.customProgramCacheKey = () => `yotsuba-struct-v2-${atlasRows}-${low ? 'l' : 'h'}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = yotsubaUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vYotUv;\nvarying vec3 vYotWorldPos;\nvarying vec3 vYotWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vYotUv = uv;
        vYotWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vYotWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vYotUv;\nvarying vec3 vYotWorldPos;\nvarying vec3 vYotWorldNorm;\n' +
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            harbourBlankTileColorChunk({
              uvVar: 'vYotUv',
              posVar: 'vYotWorldPos',
              normVar: 'vYotWorldNorm',
              blankVMin: 1 - 1 / atlasRows,
              theme: 'yotsuba',
              low,
            }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isBlankTile = vYotUv.x < 0.25 && vYotUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.56, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.24 + ng * 0.78) * mask;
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
            if (ng > 0.001) {
              vec3 wn = normalize(vYotWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 eveningFill = mix(vec3(0.07, 0.09, 0.14), vec3(0.16, 0.20, 0.30), skyUp);
              vec3 goldBounce = vec3(0.14, 0.095, 0.045) * (1.0 - abs(wn.y) * 0.45);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (eveningFill * 0.45 + goldBounce) * ng;
            }
          }`,
        );
  };

  const mesh = new THREE.Mesh(data.geometry, structMat);
  mesh.name = name;
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = !low;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    yotsubaUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  return mesh;
}

/**
 * Emits all static Course 5 ("Yotsuba Metro Circuit") golden-hour structures, Glass Concourse,
 * Arcade Grid storefronts, 3D-stacked trench/sky-deck split, Central Station hairpin, Golden Skybridge,
 * 62 m Clock Tower, split urban blocks (`yotsuba-blocks` keeping both atlases <= 4096 px), drift rubber
 * & signage into shared `CityBatches` + 3 disposable custom meshes (`<= 4`).
 */
export function emitYotsubaKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  const hBlocks = new Harbour();
  registerYotsubaSurfaces(h);
  registerYotsubaSurfaces(hBlocks);

  emitYotsubaConcourseAndPlaza(h, batches, route, low);
  emitYotsubaTransitAndLandmarks(h, batches, route, low);
  emitYotsubaScenes(h, batches, route, low);
  emitYotsubaBlocks(hBlocks, batches, route, low, plan);

  // Restrain additive street lamp pools so damp late-afternoon gold tarmac stays rich without washout
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.42);

  // Custom Meshes #1 & #2: Split Yotsuba landmarks/market shops & urban blocks (each atlas <= 4096 px)
  batches.customMeshes.push(finishYotsubaMesh(h, 'yotsuba-structures', low));
  batches.customMeshes.push(finishYotsubaMesh(hBlocks, 'yotsuba-blocks', low));

  // Custom Mesh #3: Drift-corner tyre rubber on S3 hairpin & S5 double-apex chicane
  addYotsubaDriftRubberMesh(batches, route);
  // Custom Mesh #4: Ground continuity plaza flagstones, rail ballast sidings & curbed verges
  emitYotsubaGroundContinuity(batches, route, low);
  // Custom Meshes #5–#6: GPU-instanced golden autumn ginkgo/zelkova trees & clipped plaza shrubs
  emitYotsubaAutumnFoliage(batches, route, low);

  // Corner countdown braking boards + backed single-sided directional chevrons
  addBrakingBoardsAndChevrons(batches, route, low);
}
