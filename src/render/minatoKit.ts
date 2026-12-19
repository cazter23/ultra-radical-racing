// Course 3 ("Minato Freight & Interchange", `c3-minato-interchange`) daylight coastal harbour art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Emits <= 2 custom meshes (`minato-structures` + `minato-tower`, well under the <= 4 guardrail),
// both with `userData.disposeMaterial = true` and zero per-frame allocations.
// Node-safe: builds cleanly in Vitest without DOM canvas.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import { RENDER } from './renderConfig';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type NetworkCityPlan, type RoadLookup } from './cityPlanning';
import type { CityBatches } from './cityKit';
import { Harbour } from './harbourArt';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron } from './streetscape';
import { acquireMinatoAtlas, minatoAtlasRows } from './districtPasses/minatoArt';
import {
  headingOf,
  MINATO_CRANES,
  MINATO_HUB_Z,
  MINATO_RAIL_SIDING_PATH,
  MINATO_TOWER_X,
  MINATO_TOWER_Z,
  registerMinatoSurfaces,
} from './districtPasses/minatoCommon';
import { emitMinatoFreight } from './districtPasses/minatoFreight';
import { emitMinatoHarbour } from './districtPasses/minatoHarbour';
import { emitMinatoInterchange } from './districtPasses/minatoInterchange';

function edgeCurveSign(e: CompiledEdge, u: number): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - 2), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + 2), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < 0.009) return 0;
  return cross > 0 ? 1 : -1;
}

function markStrip(grid: Occupancy, x0: number, z0: number, x1: number, z1: number, halfW: number) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  rectPoints((x0 + x1) * 0.5, (z0 + z1) * 0.5, tx, tz, len * 0.5, halfW, (x, z) => grid.mark(x, z, TAKEN, true));
}

/**
 * Reserves authored Minato harbour corridors (S5 jump-to-tower sightline, S0 customs bays & 3-tier
 * straddle piers, S3 rail siding, quay cranes, S4 drydock basin, and S5 container canyon flanks)
 * before generic city buildings/props are planned.
 */
export function reserveMinato(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. S5 Quay Jump -> 75 m Port Control Tower landing sightline cone
  const s5 = route.edgeById('s5QuayJump');
  if (s5) {
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = MINATO_TOWER_X - fEnd.x;
    const dz = MINATO_TOWER_Z - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * Math.max(10, dist - 20), fEnd.z + (dz / dist) * Math.max(10, dist - 20), 18);
    // Reserve S5 Container Quay canyon flanks & recessed barge slip approach
    const f0 = edgeFrame(s5, 0, 0, 0);
    markStrip(grid, f0.x, f0.z, fEnd.x, fEnd.z, 26);
  }

  // 2. S0 Customs Inspection Bays (West of S0) & 3-Tier Interchange straddle portal piers
  rectPoints(-32, -68, 0, 1, 46, 22, (x, z) => grid.mark(x, z, TAKEN, true));
  for (const side of [-1, 1]) {
    rectPoints(side * 14.2, MINATO_HUB_Z, 0, 1, 22, 4.5, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 3. Parallel S3 Freight Rail Siding corridor & Quay Gantry Crane pads
  for (let i = 0; i + 1 < MINATO_RAIL_SIDING_PATH.length; i++) {
    const [x0, , z0] = MINATO_RAIL_SIDING_PATH[i];
    const [x1, , z1] = MINATO_RAIL_SIDING_PATH[i + 1];
    markStrip(grid, x0, z0, x1, z1, 9.0);
  }
  for (const cr of MINATO_CRANES) {
    rectPoints(cr.x, cr.z, Math.sin(cr.yaw), Math.cos(cr.yaw), 16, 12, (x, z) => grid.mark(x, z, TAKEN, true));
  }

  // 4. S4 Drydock graving basin, shipyard shed & jib crane
  rectPoints(-140, 348, 1, 0, 42, 20, (x, z) => grid.mark(x, z, TAKEN, true));
  rectPoints(-142, 264, 1, 0, 32, 14, (x, z) => grid.mark(x, z, TAKEN, true));
  rectPoints(-260, 352, 1, 0, 12, 12, (x, z) => grid.mark(x, z, TAKEN, true));
  // (authoredLandmarks claims the Control Tower plot itself, and minatoArea.suppressRects keeps the headland open.)
}

/**
 * Emits 150 m / 75 m braking countdown boards ahead of every `R <= 45 m` corner (elevated and
 * ground-level) plus backed single-sided directional chevrons along outer corner parapets.
 */
function addBrakingBoardsAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const cu = Math.max(2, Math.min(edge.length - 2, u));
    const f = edgeFrame(edge, cu, 0, 0);
    const elevated = f.y > 0.35;
    const extra = elevated ? 0.32 : 1.1;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    emitBrakingBoard(batches, f.x + f.rx * lat, elevated ? f.y + 1.15 : 0, f.z + f.rz * lat, headingOf(f.tx, f.tz), distance);
  };

  // 1. S1 Turn 2 (R = 42 m, right turn at s1 u = 153 m) -> boards on outer left (-1)
  const s1 = route.edgeById('s1EastBerthRamp');
  if (s1) {
    emitBoard(s1, 6, -1, 150);
    emitBoard(s1, 78, -1, 75);
  }

  // 2. S2b Helical Climb (R = 42 m, left turn at s2b u = 109 m) -> boards on outer right (+1)
  const s2a = route.edgeById('s2aInterchangeMid');
  const s2b = route.edgeById('s2bHelicalClimb');
  if (s2a) emitBoard(s2a, 88, 1, 150);
  if (s2b) {
    emitBoard(s2b, 34, 1, 75);
    // 3. S2c Upper Collector (R = 40 m, right turn at s2c u = 8 m) -> boards on outer left (-1) along s2b exit straight
    emitBoard(s2b, 276, -1, 150);
    emitBoard(s2b, 315, -1, 75);
  }

  // 4. S4a Drydock Descent Turn 1 (R = 38 m, right turn right out of J2_PORT_REJOIN) -> boards on BOTH split legs!
  const pf = route.edgeById('portFlyover');
  if (pf) {
    emitBoard(pf, 220, -1, 150);
    emitBoard(pf, 294, -1, 75);
  }
  const pr = route.edgeById('portRailYard');
  if (pr) {
    emitBoard(pr, 228, -1, 150);
    emitBoard(pr, 302, -1, 75);
  }

  // 5. S4b Drydock S-Chicane (R = 36 m, left turn at s4b u = 0) -> boards on outer right (+1) along s4a straight descent
  const s4a = route.edgeById('s4aDrydockDescent');
  if (s4a) {
    emitBoard(s4a, 54, 1, 150);
    emitBoard(s4a, 103, 1, 75);
  }

  // 6. S6a Terminal Hairpin (R = 34 m, left turn after S5 jump landing) -> crisp boards on left shoulder (-1)
  // complementing networkDecor's right-shoulder countdown boards so landing sightlines pop cleanly!
  const s5 = route.edgeById('s5QuayJump');
  if (s5) {
    emitBoard(s5, 294, -1, 150);
    emitBoard(s5, 369, -1, 75);
  }

  // Backed single-sided directional chevrons around every R <= 45 m corner (elevated and ground-level)
  const chevronSpecs: readonly { id: string; startU: number; endPad: number; double: boolean }[] = [
    { id: 's1EastBerthRamp', startU: 155, endPad: 10, double: false },
    { id: 's2bHelicalClimb', startU: 112, endPad: 106, double: true },
    { id: 's2cUpperCollector', startU: 14, endPad: 12, double: true },
    { id: 's4aDrydockDescent', startU: 8, endPad: 125, double: false },
    { id: 's4bDrydockChicane', startU: 8, endPad: 28, double: true },
    { id: 's6aTerminalHairpin', startU: 18, endPad: 14, double: true },
  ];
  const step = low ? 22 : 14;
  for (const spec of chevronSpecs) {
    const e = route.edgeById(spec.id);
    if (!e) continue;
    const endU = Math.max(spec.startU, e.length - spec.endPad);
    for (let u = spec.startU; u <= endU; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.28, 0.28);
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const elevated = f.y > 0.35;
      const lat = outside * ((outside < 0 ? f.leftOuter : f.rightOuter) + (elevated ? 0.05 : 0.35));
      const emit = spec.double ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        elevated ? f.y + 1.15 : 0,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? 0xffa428 : 0x18e0ff,
      );
    }
  }
}

/**
 * Emits all static Course 3 ("Minato Freight & Interchange") daylight harbour structures,
 * 3-tier interchange piers/girders, container yards, S4 drydock, 210 m moored cargo ship,
 * quay gantry cranes, 75 m Control Tower, and braking/chevron signage into shared `CityBatches`
 * + 2 disposable custom meshes (`<= 4` guardrail).
 */
export function emitMinatoKit(batches: CityBatches, route: NetworkRoute, low: boolean, _plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerMinatoSurfaces(h);

  emitMinatoInterchange(h, batches, route, low);
  emitMinatoFreight(h, batches, route, low);
  emitMinatoHarbour(h, batches, route, low);

  // Restrain additive lamp pools so sunlit concrete never washes out and night tarmac stays crisp
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.32);

  const data = h.finish({ constantBlankUV: true });
  const atlas = acquireMinatoAtlas(data.tiles);
  const atlasRows = minatoAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }

  const minatoUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);

  // Procedural harbour PBR surface shading: concrete formwork joints, corrugated steel shipping
  // containers & shutters, VTS sky-sheen glazing, and look-responsive signage/night harbour fill.
  structMat.customProgramCacheKey = () => `minato-struct-${atlasRows}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = minatoUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vMinUv;\nvarying vec3 vMinWorldPos;\nvarying vec3 vMinWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vMinUv = uv;
        vMinWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMinWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vMinUv;\nvarying vec3 vMinWorldPos;\nvarying vec3 vMinWorldNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            bool isBlankTile = vMinUv.x < 0.25 && vMinUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (isBlankTile) {
              vec3 wn = normalize(vMinWorldNorm);
              float horiz = vMinWorldPos.x * 0.71 + vMinWorldPos.z * 0.70;
              if (vPbr.x < 0.24) {
                // Harbour VTS glazing: crisp sky reflection sheen + recessed deck bands
                float sheen = smoothstep(-0.15, 0.85, fract(vMinWorldPos.y * 0.35)) * 0.14;
                diffuseColor.rgb = diffuseColor.rgb * (0.90 + 0.10 * sin(vMinWorldPos.y * 20.0)) + vec3(0.06, 0.11, 0.14) * sheen;
              } else if (vPbr.x > 0.53 && vPbr.x < 0.60 && vPbr.y > 0.32 && vPbr.y < 0.45) {
                // Corrugated ISO shipping containers: crisp vertical steel panel ribs
                float wallMask = 1.0 - abs(wn.y);
                float rib = sin(horiz * 14.0);
                diffuseColor.rgb *= mix(1.0, 0.88 + 0.13 * rib, wallMask);
              } else if (vPbr.x >= 0.83) {
                // Sunlit weathered coastal concrete formwork tie-joints & aggregate grit
                float jointH = 1.0 - 0.085 * (1.0 - smoothstep(0.0, 0.045, abs(fract(vMinWorldPos.y * 0.36) - 0.5)));
                float jointV = 1.0 - 0.055 * (1.0 - smoothstep(0.0, 0.03, abs(fract(horiz * 0.22) - 0.5)));
                float wallMask = 1.0 - abs(wn.y);
                float archJoint = mix(1.0, jointH * jointV, wallMask);
                vec3 cell = floor(vMinWorldPos * 14.0);
                float grit = fract(sin(dot(cell, vec3(12.9898, 78.233, 39.425))) * 43758.5453);
                float weather = sin(vMinWorldPos.x * 0.18 + vMinWorldPos.z * 0.15) * 0.035;
                diffuseColor.rgb *= archJoint * (0.95 + grit * 0.07 + weather);
              }
            }
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isBlankTile = vMinUv.x < 0.25 && vMinUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.16, 0.62, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.08 + ng * 0.68) * mask;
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
              vec3 wn = normalize(vMinWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              vec3 nightSky = mix(vec3(0.05, 0.08, 0.12), vec3(0.16, 0.25, 0.34), skyUp);
              float lowBand = exp(-max(0.0, vMinWorldPos.y - 18.0) * 0.05);
              vec3 sodiumBounce = vec3(0.10, 0.075, 0.048) * lowBand * (1.0 - abs(wn.y) * 0.5);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * (nightSky * 0.55 + sodiumBounce) * ng;
            }
          }`,
        );
  };

  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'minato-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    minatoUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  addBrakingBoardsAndChevrons(batches, route, low);
}
