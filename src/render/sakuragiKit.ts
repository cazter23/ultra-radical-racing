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
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { acquireSakuragiAtlas, sakuragiAtlasRows } from './districtPasses/sakuragiArt';
import {
  addSakuragiCanalWaterMesh,
  addSakuragiDriftRubberMesh,
  emitSakuragiCanalAndLandmarks,
} from './districtPasses/sakuragiCanal';
import {
  headingOf,
  registerSakuragiSurfaces,
  SAKURAGI_DEPOT_POS,
  SAKURAGI_DRAWBRIDGE_TOWER_US,
  SAKURAGI_MAIN_CANAL_X,
  SAKURAGI_MAIN_CANAL_Z_RANGE,
  SAKURAGI_PALETTE as P,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
} from './districtPasses/sakuragiCommon';
import { emitSakuragiStreets } from './districtPasses/sakuragiStreets';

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
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const elevated = f.y > 0.35;
    const sunken = f.y < -0.35;
    const extra = elevated || sunken ? 0.35 : 1.05;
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

  // Ahead of J1 (R = 36 m R) on S0 Tram Avenue
  const s0 = route.edgeById('s0TramAve');
  if (s0) {
    emitBoard(s0, s0.length - 145, 1, 150);
    emitBoard(s0, s0.length - 75, 1, 75);
  }
  // Ahead of J2 (R = 34 m L) on S1 Old-Town East
  const s1 = route.edgeById('s1OldTownEast');
  if (s1) {
    emitBoard(s1, s1.length - 70, -1, 75);
  }
  // Ahead of S3 Brick Warehouse 172° R hairpin along s3WarehouseIn / j5Thru approach
  const s3 = route.edgeById('s3WarehouseLink');
  if (s3) {
    emitBoard(s3, 8, -1, 75);
  }
  // Ahead of S6 Tram Depot Hairpin (R = 30 m L) along S5 Drawbridge landing runout
  const s5 = route.edgeById('s5DrawbridgeJump');
  if (s5) {
    emitBoard(s5, s5.length - 135, 1, 150);
    emitBoard(s5, s5.length - 65, 1, 75);
  }

  // Backed single-sided directional chevrons around every R <= 45 m corner
  const step = low ? 20 : 12;
  const cornerEdges = [
    'marketArcade',
    's3WarehouseLink',
    'canalUnderpass',
    'canalOverpass',
    's6DepotHairpin',
    's6CanalReturn',
  ] as const;

  for (const id of cornerEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    const doubleCorner = id === 's6DepotHairpin' || id === 's3WarehouseLink';
    for (let u = 8; u < e.length - 6; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      // Keep chevrons outside the covered tunnel interval on canalUnderpass
      if (id === 'canalUnderpass' && u >= 100 && u <= 198) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const onDeck = f.y > 0.35 || f.y < -0.35;
      const lat = outside * ((outside < 0 ? f.leftOuter : f.rightOuter) + (onDeck ? 0.08 : 0.35));
      const useDouble = doubleCorner && (id === 's6DepotHairpin' || (u >= 50 && u <= 195));
      const emit = useDouble ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        onDeck ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? P.coralSign : P.tealSign,
      );
    }
  }
}

/**
 * Emits all static Course 7 ("Sakuragi Old Town & Canal") daylight structures, Tram Avenue,
 * Market Arcade sun-canopy, Canal Embankment seawall, Red-Brick Warehouses, 3D Canal Underpass
 * & Warren-Truss Overpass, Twin Drawbridge Towers, Red-Brick Tram Depot & Clock Archway,
 * turquoise canal water, drift rubber & signage into shared `CityBatches` + 3 disposable custom meshes (`<= 4`).
 */
export function emitSakuragiKit(batches: CityBatches, route: NetworkRoute, low: boolean, _plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerSakuragiSurfaces(h);

  emitSakuragiStreets(h, batches, route, low);
  emitSakuragiCanalAndLandmarks(h, batches, route, low);

  // Restrain additive street lamp pools so crisp sunlit daylight tarmac reads clean without over-brightening
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.35);

  const data = h.finish();
  const atlas = acquireSakuragiAtlas(data.tiles);
  const atlasRows = sakuragiAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const sakuragiUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  // Procedural daylight masonry/red-brick/painted-truss PBR shader + 4-look responsive sign glow.
  structMat.customProgramCacheKey = () => `sakuragi-struct-${atlasRows}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = sakuragiUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vSakUv;\nvarying vec3 vSakWorldPos;\nvarying vec3 vSakWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vSakUv = uv;
        vSakWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSakWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vSakUv;\nvarying vec3 vSakWorldPos;\nvarying vec3 vSakWorldNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            bool isBlankTile = vSakUv.x < 0.25 && vSakUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (isBlankTile) {
              vec3 wn = normalize(vSakWorldNorm);
              float horiz = vSakWorldPos.x * 0.71 + vSakWorldPos.z * 0.70;
              if (vPbr.x < 0.25) {
                float sheen = smoothstep(-0.2, 0.8, fract(vSakWorldPos.y * 0.38)) * 0.14;
                diffuseColor.rgb = diffuseColor.rgb * (0.92 + 0.08 * sin(vSakWorldPos.y * 16.0)) + vec3(0.10, 0.14, 0.16) * sheen;
              } else if (vPbr.y > 0.55) {
                float seam = 1.0 - 0.055 * (1.0 - smoothstep(0.0, 0.04, abs(fract(horiz * 0.30) - 0.5)));
                diffuseColor.rgb *= seam;
              } else if (vPbr.x >= 0.83) {
                // Sunlit red-brick & cut-granite masonry courses
                float wallMask = 1.0 - abs(wn.y);
                float courseH = 1.0 - 0.085 * (1.0 - smoothstep(0.0, 0.045, abs(fract(vSakWorldPos.y * 0.65) - 0.5)));
                float jointV = 1.0 - 0.055 * (1.0 - smoothstep(0.0, 0.035, abs(fract(horiz * 0.35 + floor(vSakWorldPos.y * 0.65) * 0.5) - 0.5)));
                diffuseColor.rgb *= mix(1.0, courseH * jointV, wallMask);
              }
            }
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isBlankTile = vSakUv.x < 0.25 && vSakUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.56, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.18 + ng * 0.82) * mask;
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
              vec3 wn = normalize(vSakWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 nightFill = mix(vec3(0.06, 0.09, 0.14), vec3(0.14, 0.20, 0.28), skyUp);
              vec3 warmBounce = vec3(0.13, 0.08, 0.05) * (1.0 - abs(wn.y) * 0.45);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (nightFill * 0.45 + warmBounce) * ng;
            }
          }`,
        );
  };

  // Custom Mesh #1: Batched Sakuragi Old Town & Canal architecture & landmarks
  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'sakuragi-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = false;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    sakuragiUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  // Custom Mesh #2: Turquoise sunlit canal water sheets
  addSakuragiCanalWaterMesh(batches);

  // Custom Mesh #3: Dark drift rubber across S3 & S6 hairpins
  addSakuragiDriftRubberMesh(batches, route);

  // Braking boards (150 m / 75 m) & backed directional chevrons
  addBrakingBoardsAndChevrons(batches, route, low);
}
