// Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`) golden-hour metro & transit-trench art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 2 custom meshes (`yotsuba-structures` + `yotsuba-drift-rubber`, under the <= 4 guardrail),
// both with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { acquireYotsubaAtlas, yotsubaAtlasRows } from './districtPasses/yotsubaArt';
import {
  headingOf,
  registerYotsubaSurfaces,
  YOTSUBA_CLOCK_TOWER_POS,
  YOTSUBA_PALETTE as P,
  YOTSUBA_SKYBRIDGE_U,
} from './districtPasses/yotsubaCommon';
import { emitYotsubaConcourseAndPlaza } from './districtPasses/yotsubaConcourse';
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

/**
 * Emits all static Course 5 ("Yotsuba Metro Circuit") golden-hour structures, Glass Concourse,
 * Arcade Grid storefronts, 3D-stacked trench/sky-deck split, Central Station hairpin, Golden Skybridge,
 * 62 m Clock Tower, drift rubber & signage into shared `CityBatches` + 2 disposable custom meshes (`<= 4`).
 */
export function emitYotsubaKit(batches: CityBatches, route: NetworkRoute, low: boolean, _plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerYotsubaSurfaces(h);

  emitYotsubaConcourseAndPlaza(h, batches, route, low);
  emitYotsubaTransitAndLandmarks(h, batches, route, low);

  // Restrain additive street lamp pools so damp late-afternoon gold tarmac stays rich without washout
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.42);

  const data = h.finish();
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

  // Procedural golden-hour PBR shader: limestone ashlar masonry joints, brushed transit steel grain,
  // concourse/sky-deck glazing sky-sheen, and look-responsive backlit signs + Clock Tower dials.
  structMat.customProgramCacheKey = () => `yotsuba-struct-${atlasRows}`;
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
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            bool isBlankTile = vYotUv.x < 0.25 && vYotUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (isBlankTile) {
              vec3 wn = normalize(vYotWorldNorm);
              float horiz = vYotWorldPos.x * 0.72 + vYotWorldPos.z * 0.69;
              if (vPbr.x < 0.25) {
                // Concourse & sky-deck glazing: warm golden-hour reflection ribs
                float sheen = smoothstep(-0.2, 0.8, fract(vYotWorldPos.y * 0.34)) * 0.14;
                diffuseColor.rgb = diffuseColor.rgb * (0.91 + 0.09 * sin(vYotWorldPos.y * 18.0)) + vec3(0.14, 0.10, 0.05) * sheen;
              } else if (vPbr.y > 0.55) {
                // Brushed transit steel: fine structural seam lines
                float seam = 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.04, abs(fract(horiz * 0.28) - 0.5)));
                diffuseColor.rgb *= seam;
              } else if (vPbr.x >= 0.83) {
                // Warm limestone ashlar & poured retaining-wall formwork joints
                float wallMask = 1.0 - abs(wn.y);
                float courseH = 1.0 - 0.075 * (1.0 - smoothstep(0.0, 0.045, abs(fract(vYotWorldPos.y * 0.42) - 0.5)));
                float jointV = 1.0 - 0.055 * (1.0 - smoothstep(0.0, 0.035, abs(fract(horiz * 0.20) - 0.5)));
                diffuseColor.rgb *= mix(1.0, courseH * jointV, wallMask);
              }
            }
          }`,
        )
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
          '#include <roughnessmap_fragment>\nroughnessFactor = vPbr.x;',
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

  // Custom Mesh #1: Batched Yotsuba Metro golden-hour infrastructure & Clock Tower
  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'yotsuba-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    yotsubaUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  // Custom Mesh #2: Drift-corner tyre rubber on S3 hairpin & S5 double-apex chicane
  addYotsubaDriftRubberMesh(batches, route);

  // Corner countdown braking boards + backed single-sided directional chevrons
  addBrakingBoardsAndChevrons(batches, route, low);
}
