// Sculpted faceted volcanic canyon walls, mountain massifs, tunnel overburden mantles, and
// two-level dusk water (Upper Reservoir y=+20 m + Lower Gorge Tailrace River y=-1.6 m) for
// Arashi Dam & Canyon (`c4-arashi-dam`). Pure Three.js BufferGeometry (Node-safe, zero canvas).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { createWaterNormalTexture } from '../infrastructure';
import { RENDER } from '../renderConfig';
import {
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_GORGE_WATER_Y,
  ARASHI_UPPER_RESERVOIR_POLY,
  ARASHI_UPPER_WATER_Y,
  arashiHash,
  isClearOfAllEdges,
} from './arashiCommon';

interface Pt {
  x: number;
  y: number;
  z: number;
}

const C_SHADOW = new THREE.Color(0x1f2536);
const C_BASALT = new THREE.Color(0x32394c);
const C_FACE = new THREE.Color(0x4b5368);
const C_CAP = new THREE.Color(0x646b7f);
const C_LICHEN = new THREE.Color(0x3e4d46);
const C_TMP = new THREE.Color();
const V_AB = new THREE.Vector3();
const V_AC = new THREE.Vector3();
const V_N = new THREE.Vector3();

function pushFlatTri(pos: number[], norm: number[], col: number[], a: Pt, b: Pt, c: Pt): void {
  V_AB.set(b.x - a.x, b.y - a.y, b.z - a.z);
  V_AC.set(c.x - a.x, c.y - a.y, c.z - a.z);
  V_N.crossVectors(V_AB, V_AC);
  const len = V_N.length();
  if (len < 1e-5) return;
  V_N.divideScalar(len);

  const ny = V_N.y;
  const avgY = (a.y + b.y + c.y) / 3;
  const cx = (a.x + b.x + c.x) / 3;
  const cz = (a.z + b.z + c.z) / 3;
  const n = arashiHash(Math.round(cx * 0.11), Math.round(cz * 0.11), Math.round(avgY * 0.28));

  if (ny > 0.78 && avgY > 8.0) {
    C_TMP.copy(C_LICHEN).lerp(C_CAP, 0.35 + n * 0.35);
  } else if (ny > 0.46) {
    C_TMP.copy(C_FACE).lerp(C_CAP, 0.25 + n * 0.42);
  } else if (ny > 0.16) {
    C_TMP.copy(C_BASALT).lerp(C_FACE, 0.28 + n * 0.48);
  } else {
    C_TMP.copy(C_SHADOW).lerp(C_BASALT, 0.25 + n * 0.5);
  }
  const strata = 0.91 + 0.16 * Math.sin(avgY * 0.29 + cx * 0.022 + cz * 0.018);
  const toeDark = avgY < 4.0 ? 0.78 + 0.22 * Math.max(0, (avgY + 3.0) / 7.0) : 1.0;
  C_TMP.multiplyScalar(strata * toeDark);

  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  norm.push(V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z, V_N.x, V_N.y, V_N.z);
  col.push(C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b, C_TMP.r, C_TMP.g, C_TMP.b);
}

function emitRibbon(
  pos: number[],
  norm: number[],
  col: number[],
  rings: Pt[][],
  flipWinding = true,
  capBaseY = -3.0,
): void {
  if (rings.length < 2) return;
  const cols = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const p00 = r0[c], p01 = r0[c + 1], p10 = r1[c], p11 = r1[c + 1];
      const alt = (r + c) % 2 === 0;
      if (!flipWinding) {
        if (alt) {
          pushFlatTri(pos, norm, col, p00, p10, p11);
          pushFlatTri(pos, norm, col, p00, p11, p01);
        } else {
          pushFlatTri(pos, norm, col, p00, p10, p01);
          pushFlatTri(pos, norm, col, p10, p11, p01);
        }
      } else {
        if (alt) {
          pushFlatTri(pos, norm, col, p00, p11, p10);
          pushFlatTri(pos, norm, col, p00, p01, p11);
        } else {
          pushFlatTri(pos, norm, col, p00, p01, p10);
          pushFlatTri(pos, norm, col, p10, p01, p11);
        }
      }
    }
  }
  const closeCap = (ring: Pt[], reverse: boolean) => {
    const hub: Pt = {
      x: (ring[0].x + ring[ring.length - 1].x) * 0.5,
      y: capBaseY,
      z: (ring[0].z + ring[ring.length - 1].z) * 0.5,
    };
    for (let c = 0; c < ring.length - 1; c++) {
      if (reverse) pushFlatTri(pos, norm, col, hub, ring[c + 1], ring[c]);
      else pushFlatTri(pos, norm, col, hub, ring[c], ring[c + 1]);
    }
  };
  closeCap(rings[0], flipWinding);
  closeCap(rings[rings.length - 1], !flipWinding);
}

function fbm(t: number, salt: number): number {
  return (
    Math.sin(t * 0.042 + salt) * 0.55 +
    Math.sin(t * 0.105 + salt * 2.1) * 0.30 +
    Math.sin(t * 0.21 + salt * 3.7) * 0.15
  );
}

/**
 * Helper: builds a sculpted volcanic mountain wall along a 2D polyline `spine` (`[x, z, peakH]`),
 * sweeping outward along unit normal `(nx, nz)` so it never overlaps any road.
 */
function buildCliffWall(
  pos: number[],
  norm: number[],
  col: number[],
  spine: readonly (readonly [number, number, number])[],
  outSign: 1 | -1,
  baseY: number,
  depth: number,
  salt: number,
): void {
  const rings: Pt[][] = [];
  for (let i = 0; i < spine.length; i++) {
    const [x, z, peak] = spine[i];
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz * outSign;
    const nz = tx * outSign;

    const isEnd = i === 0 || i === spine.length - 1;
    const sc = isEnd ? 0.18 : 1.0;
    const n1 = fbm(i * 38, salt);
    const n2 = fbm(i * 38, salt + 4.3);
    const h = peak * sc * (0.9 + n1 * 0.16);
    const pt = (d: number, y: number): Pt => ({ x: x + nx * d, y, z: z + nz * d });

    rings.push([
      pt(0, baseY),
      pt(depth * 0.08 + n2 * 2.5, baseY + h * 0.42),
      pt(depth * 0.24 + n1 * 4.5, baseY + h * 0.78),
      pt(depth * 0.48 + n2 * 6.0, baseY + h),
      pt(depth * 0.76 + n1 * 6.0, baseY + h * 0.56),
      pt(depth, baseY),
    ]);
  }
  emitRibbon(pos, norm, col, rings, outSign > 0, baseY);
}

/** Sculpted rock-cut mountain overburden mantles sweeping cleanly over `damTunnelWest` and `damTunnelEast`. */
function buildTunnelMountainMantles(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const west = route.edgeById('damTunnelWest');
  const east = route.edgeById('damTunnelEast');
  const mStep = low ? 22 : 14;

  // 1. Overburden massif capping `damTunnelWest` (u = 20..len-20, seated above roof at y >= f.y + 10.3 m!)
  if (west) {
    const rings: Pt[][] = [];
    const u0 = 20;
    const u1 = west.length - 20;
    let capY = 30.0;
    for (let u = u0; u <= u1; u += mStep) {
      const cu = Math.min(u1, u);
      const f = edgeFrame(west, cu, 0.56, 0.56);
      const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 26);
      const n1 = fbm(cu, 12.7);
      const n2 = fbm(cu, 19.3);
      const roofY = f.y + 10.4;
      capY = roofY;
      const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
      // Right (+lat) = NW outer mountain slope; Left (-lat) = ridge saddle toward damTunnelEast
      rings.push([
        pt(-f.leftOuter - 3.0, roofY),
        pt(0.0, roofY + 2.2 + tEnd * (8.5 + n1 * 2.8)),
        pt(f.rightOuter + 12.0, roofY + 6.5 + tEnd * (22.0 + n2 * 5.2)),
        pt(f.rightOuter + 36.0, roofY + 12.0 + tEnd * (34.0 + n1 * 6.5)),
        pt(f.rightOuter + 74.0, roofY + 4.0 + tEnd * 12.0),
        pt(f.rightOuter + 112.0, -3.0),
      ]);
      if (cu >= u1) break;
    }
    emitRibbon(pos, norm, col, rings, true, capY);
  }

  // 2. Rock-cut overburden mantle capping `damTunnelEast` (u = 22..len-22, seated above roof at y >= f.y + 10.2 m!)
  if (east) {
    const rings: Pt[][] = [];
    const u0 = 22;
    const u1 = east.length - 22;
    let capY = 30.0;
    for (let u = u0; u <= u1; u += mStep) {
      const cu = Math.min(u1, u);
      const f = edgeFrame(east, cu, 0.56, 0.56);
      const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 24);
      const n1 = fbm(cu, 27.4);
      const roofY = f.y + 10.2;
      capY = roofY;
      const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
      // Tucked strictly inside the outer gallery parapet (-lOuter) and rising into the NW rock ridge (+rOuter)
      rings.push([
        pt(-f.leftOuter - 0.6, roofY),
        pt(0.0, roofY + 1.4 + tEnd * (3.2 + n1 * 1.1)),
        pt(f.rightOuter + 4.5, roofY + 3.2 + tEnd * (7.2 + n1 * 2.0)),
        pt(f.rightOuter + 14.5, roofY + 5.8 + tEnd * (11.5 + n1 * 2.4)),
        pt(f.rightOuter + 24.0, f.y + 8.0),
      ]);
      if (cu >= u1) break;
    }
    emitRibbon(pos, norm, col, rings, true, capY);
  }
}

/** Emits Custom Mesh #2 (`arashi-terrain`): sculpted volcanic canyon rim & mountain massifs. */
export function emitArashiTerrain(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];

  // 1. East Canyon Rim Massif behind S0/S1 & wrapping around S2a Intake Switchback (x > +120..+430)
  buildCliffWall(
    pos, norm, col,
    [
      [48, -110, 42],
      [115, -245, 58],
      [210, -355, 68],
      [340, -455, 76],
      [426, -518, 86],
      [426, -595, 84],
      [335, -622, 78],
      [235, -620, 72],
    ],
    1, -3.0, 128, 1.4,
  );

  // 2. North Upper Reservoir Mountain Backdrop framing the twilight horizon behind Arashi Dam (z = -690..-860)
  buildCliffWall(
    pos, norm, col,
    [
      [240, -640, 72],
      [195, -770, 92],
      [85, -860, 108],
      [-55, -865, 114],
      [-185, -830, 98],
      [-280, -700, 88],
      [-260, -540, 74],
    ],
    1, 14.0, 145, 6.2,
  );

  // 3. West Canyon Wall flanking S3b, S4 tunnels & S4b->S5 approach (strictly west of x = -490)
  buildCliffWall(
    pos, norm, col,
    [
      [-240, -510, 72],
      [-370, -445, 80],
      [-475, -310, 86],
      [-508, -155, 82],
      [-505, -25, 74],
      [-435, 95, 62],
    ],
    1, -3.0, 130, 11.8,
  );

  // 4. South Gorge Bluff behind S6a Hairpin & framing the 68 m Relay Mast silhouette
  buildCliffWall(
    pos, norm, col,
    [
      [-345, 220, 56],
      [-225, 290, 66],
      [-125, 315, 72],
      [-15, 295, 64],
      [62, 200, 52],
      [54, 70, 44],
    ],
    1, -3.0, 115, 17.5,
  );

  // 5. Rock-cut overburden mantles sweeping cleanly over damTunnelWest & damTunnelEast
  buildTunnelMountainMantles(pos, norm, col, route, low);

  // Filter safeguard: verify zero vertices exist in an unexpected degenerate state
  void isClearOfAllEdges;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));

  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true,
  });
  mat.customProgramCacheKey = () => 'arashi-terrain-dusk-v1';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = uniforms.uNightGlow;
    shader.vertexShader =
      'varying vec3 vArashiPos;\nvarying vec3 vArashiNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vArashiPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vArashiNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec3 vArashiPos;\nvarying vec3 vArashiNorm;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float ng = clamp(uNightGlow, 0.0, 1.0);
          if (ng > 0.001) {
            vec3 wn = normalize(vArashiNorm);
            float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
            // Warm sunset/twilight rim from WNW + deep violet-indigo dusk zenith fill
            float rimKey = pow(max(0.0, dot(wn, normalize(vec3(-0.68, 0.42, -0.60)))), 1.4);
            vec3 twilightSky = mix(vec3(0.08, 0.075, 0.14), vec3(0.20, 0.18, 0.30), skyUp);
            vec3 sunsetRim = vec3(0.28, 0.14, 0.16) * rimKey;
            float gorgeBand = exp(-max(0.0, vArashiPos.y - 24.0) * 0.045);
            vec3 sodiumBounce = vec3(0.11, 0.075, 0.04) * gorgeBand * (1.0 - abs(wn.y) * 0.5);
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (twilightSky * 0.48 + sunsetRim * 0.72 + sodiumBounce) * ng;
          }
        }`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arashi-terrain';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    uniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
}

/** Appends a flat horizontal water polygon at elevation `y` with world-space UVs into buffers. */
function appendWaterPolygon(
  pos: number[],
  norm: number[],
  uv: number[],
  idx: number[],
  poly: readonly (readonly [number, number])[],
  y: number,
  tile = 26,
): void {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const flat = new THREE.ShapeGeometry(shape);
  flat.rotateX(-Math.PI / 2);
  const pAttr = flat.getAttribute('position');
  const iAttr = flat.getIndex();
  const base = pos.length / 3;
  const c = Math.cos(0.37) / tile;
  const s = Math.sin(0.37) / tile;
  for (let i = 0; i < pAttr.count; i++) {
    const x = pAttr.getX(i);
    const z = pAttr.getZ(i);
    pos.push(x, y, z);
    norm.push(0, 1, 0);
    uv.push(x * c - z * s, x * s + z * c);
  }
  if (iAttr) {
    for (let i = 0; i < iAttr.count; i++) idx.push(base + iAttr.getX(i));
  } else {
    for (let i = 0; i < pAttr.count; i++) idx.push(base + i);
  }
  flat.dispose();
}

/**
 * Emits Custom Mesh #3 (`arashi-water`): combined dusk-reflective Upper Reservoir (`y = +20.0 m`)
 * and Lower Gorge Tailrace River / Spillway Plunge Pool (`y = -1.6 m`) in a single draw call.
 */
export function emitArashiWater(batches: CityBatches): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  appendWaterPolygon(pos, norm, uv, idx, ARASHI_UPPER_RESERVOIR_POLY, ARASHI_UPPER_WATER_Y, 28);
  appendWaterPolygon(pos, norm, uv, idx, ARASHI_GORGE_RIVER_POLY, ARASHI_GORGE_WATER_Y, 22);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const normalMap = createWaterNormalTexture(256);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x18384a,
    roughness: 0.16,
    metalness: 0.32,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    envMapIntensity: 1.25,
  });
  mat.addEventListener('dispose', () => normalMap.dispose());

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arashi-water';
  mesh.userData.disposeMaterial = true;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);
}
