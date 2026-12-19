// Arashi Dam & Canyon (`c4-arashi-dam`) bespoke dusk hydroelectric dam & volcanic gorge art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 4 custom meshes (`arashi-structures`, `arashi-terrain`, `arashi-water`, `arashi-drift-rubber`),
// all with `userData.disposeMaterial = true` and zero per-frame allocations. Node-safe.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityBatches } from './cityKit';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { acquireArashiAtlas, arashiAtlasRows } from './districtPasses/arashiArt';
import {
  ARASHI_CABLEWAY_PATH,
  ARASHI_FOOTBRIDGE_U,
  ARASHI_PALETTE as P,
  ARASHI_RELAY_MAST_POS,
  headingOf,
  registerArashiSurfaces,
} from './districtPasses/arashiCommon';
import { emitArashiDamStructures } from './districtPasses/arashiDamStructures';
import { emitArashiTerrain, emitArashiWater } from './districtPasses/arashiTerrain';
import { bakeBoreCoordinates, addArashiDriftRubberMesh, emitArashiTunnelsAndWalls } from './districtPasses/arashiTunnels';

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
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const extra = f.y > 0.3 ? 0.32 : 1.15;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    emitBrakingBoard(
      batches,
      f.x + f.rx * lat,
      f.y > 0.3 ? f.y + 1.15 : 0,
      f.z + f.rz * lat,
      headingOf(f.tx, f.tz),
      distance,
    );
  };

  // Braking boards ahead of S2a Intake Switchback (R = 28 m right hairpin) on S1 straight/exit
  const s1 = route.edgeById('s1EastClimb');
  if (s1) {
    emitBoard(s1, s1.length - 122, -1, 150);
    emitBoard(s1, s1.length - 48, -1, 75);
  }

  // Braking boards ahead of S3b West Abutment / J1_TUNNEL_SPLIT on S3 Dam Crest
  const s3 = route.edgeById('s3DamCrest');
  if (s3) {
    emitBoard(s3, s3.length - 148, 1, 150);
    emitBoard(s3, s3.length - 74, 1, 75);
  }

  // Braking boards ahead of S6a Lower Gorge Hairpin (R = 26 m left hairpin) on S5 landing runout
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    emitBoard(s5, s5.length - 128, 1, 150);
    emitBoard(s5, s5.length - 54, 1, 75);
  }

  // Backed directional corner chevrons along every sharp canyon turn & opposing drift hairpin
  const step = low ? 22 : 14;
  const cornerEdges = ['s1EastClimb', 's2aIntakeHairpin', 's3bDamExit', 's4bTunnelExit', 's6aGorgeHairpin', 's6bGorgeReturn'] as const;
  for (const id of cornerEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    const isHairpin = id === 's2aIntakeHairpin' || id === 's6aGorgeHairpin';
    for (let u = 14; u < e.length - 10; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      // Avoid duplicating ground-level chevrons already emitted by cityPlan on y <= 0.3 m
      if (f.y <= 0.3 && !isHairpin) continue;
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const lat = outside * (outside < 0 ? f.leftOuter : f.rightOuter);
      const emit = isHairpin ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        f.y > 0.3 ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? P.sodium : P.cyanHazard,
      );
    }
  }
}

/**
 * Emits all static Course Four ("Arashi Dam & Canyon") structures, district passes (A0–A6),
 * terrain massifs, two-level reservoir/gorge water, drift rubber, and braking/chevron signage
 * into shared `CityBatches` + exactly 4 disposable custom meshes.
 */
export function emitArashiKit(batches: CityBatches, route: NetworkRoute, low: boolean, _plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerArashiSurfaces(h);
  emitArashiDamStructures(h, batches, route, low);
  const bays = emitArashiTunnelsAndWalls(h, batches, route, low);

  // Tone down additive ground lamp pools so dusk road reflections stay crisp without washout.
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.45);

  const data = h.finish({ constantBlankUV: true });
  bakeBoreCoordinates(data.geometry, bays);
  const atlas = acquireArashiAtlas(data.tiles);
  const atlasRows = arashiAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const arashiUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  structMat.customProgramCacheKey = () => `arashi-struct-${atlasRows}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = arashiUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec3 bore;\nvarying vec3 vBore;\nattribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vArashiUv;\nvarying vec3 vArashiWorldPos;\nvarying vec3 vArashiWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBore = bore;
        vPbr = pbr;
        vArashiUv = uv;
        vArashiWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vArashiWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'varying vec3 vBore;\nuniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vArashiUv;\nvarying vec3 vArashiWorldPos;\nvarying vec3 vArashiWorldNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            bool isBlankTile = vArashiUv.x < 0.25 && vArashiUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (isBlankTile) {
              vec3 wn = normalize(vArashiWorldNorm);
              float horiz = vArashiWorldPos.x * 0.72 + vArashiWorldPos.z * 0.69;
              if (vPbr.x < 0.25) {
                // Powerhouse glazing: subtle louver sheen
                float louver = 0.90 + 0.10 * sin(vArashiWorldPos.y * 22.0);
                diffuseColor.rgb *= louver;
              } else if (vPbr.x >= 0.84) {
                // Weathered hydroelectric concrete formwork lifts, vertical monolith joints & water-stain streaks
                float liftH = 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.055, abs(fract(vArashiWorldPos.y * 0.28) - 0.5)));
                float jointV = 1.0 - 0.08 * (1.0 - smoothstep(0.0, 0.035, abs(fract(horiz * 0.16) - 0.5)));
                float wallMask = (1.0 - abs(wn.y)) * (1.0 - smoothstep(0.85, 0.93, vPbr.x));
                float formJoint = mix(1.0, liftH * jointV, wallMask);
                float strata = sin(vArashiWorldPos.y * 0.44 + vArashiWorldPos.x * 0.06 + vArashiWorldPos.z * 0.06);
                float stain = pow(max(0.0, sin(horiz * 1.45 + vArashiWorldPos.x * 0.35)), 10.0) * 0.10 * (1.0 - abs(wn.y));
                diffuseColor.rgb *= formJoint * (0.96 + strata * 0.05 - stain);
              }
            }
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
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
              vec3 wn = normalize(vArashiWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              float duskKey = pow(max(0.0, dot(wn, normalize(vec3(-0.35, 0.52, 0.78)))), 1.3);
              vec3 twilightFill = mix(vec3(0.065, 0.075, 0.125), vec3(0.18, 0.21, 0.32), skyUp);
              float lowBand = exp(-max(0.0, vArashiWorldPos.y - 24.0) * 0.055);
              vec3 sodiumBounce = vec3(0.13, 0.088, 0.048) * lowBand * (1.0 - abs(wn.y) * 0.5);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (twilightFill * (0.34 + 0.88 * duskKey) + sodiumBounce) * ng;
            }
          }`,
        );
  };

  // Custom Mesh #1: Batched Harbour hydro structures
  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'arashi-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    arashiUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  // Custom Mesh #2: Sculpted volcanic canyon terrain & mountain massifs
  emitArashiTerrain(batches, route, low);
  // Custom Mesh #3: Two-level dusk water (Upper Reservoir + Gorge Tailrace River)
  emitArashiWater(batches);
  // Custom Mesh #4: S2a & S6a opposing hairpin drift rubber decals
  addArashiDriftRubberMesh(batches, route);

  addBrakingBoardsAndChevrons(batches, route, low);
}
