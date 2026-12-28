// Sculpted faceted alpine granite canyon walls, gorge floor talus, hairpin bowls, waterfall cliff
// escarpment, tunnel overburden mantles, outer alpine horizon ridges, build-time spatial elevation
// sampler (`ArashiTerrainSurface`), and two-level water (Upper Reservoir y=+20 m + Gorge River y=-1.6 m)
// for Arashi Dam & Canyon (`c4-arashi-dam`). Pure Three.js BufferGeometry (Node-safe, zero canvas).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  GroundMeshBuilder,
  triangleIntersectsPolygon2D,
} from '../groundContinuityPlan';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import { createWaterMaterial } from '../waterShader';
import {
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_GORGE_WATER_Y,
  ARASHI_RELAY_MAST_POS,
  ARASHI_UPPER_RESERVOIR_POLY,
  ARASHI_UPPER_WATER_Y,
  arashiHash,
  isClearOfAllEdges,
  polyClearance,
} from './arashiCommon';

interface Pt {
  x: number;
  y: number;
  z: number;
}

/** Sampled terrain surface result at world `(x, z)`. */
export interface ArashiTerrainSample {
  /** Finished elevation Y in metres (`-0.15` when on base biome floor). */
  y: number;
  /** Upward normal component `ny in [0, 1]` (`1` = flat, `< 0.55` = steep cliff). */
  ny: number;
  /** True when `(x, z)` hit an authored 3D terrain triangle rather than falling back to the base floor. */
  onTerrain: boolean;
}

/** Build-time spatial triangle query for grounding instanced alpine forest & boulders cleanly. */
export interface ArashiTerrainSurface {
  sample(x: number, z: number): ArashiTerrainSample;
}

/** Rectangular footprint keepout so sculpted terrain skirts never intrude into buildings. */
export interface ArashiBuildingKeepout {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floorY: number;
}

/** Static authored facility footprints (Powerhouse, East Deck, Relay Substation) kept strictly clear of terrain mounds. */
export const ARASHI_AUTHORED_KEEPOUTS: readonly ArashiBuildingKeepout[] = [
  { minX: -58, maxX: -12, minZ: -210, maxZ: -50, floorY: 0 },     // S0 Powerhouse Turbine Hall & yard
  { minX: 11, maxX: 28, minZ: -206, maxZ: -56, floorY: 0 },       // S0 East Tailrace Deck & booth
  {
    minX: ARASHI_RELAY_MAST_POS[0] - 16,
    maxX: ARASHI_RELAY_MAST_POS[0] + 16,
    minZ: ARASHI_RELAY_MAST_POS[2] - 16,
    maxZ: ARASHI_RELAY_MAST_POS[2] + 16,
    floorY: 4.0,
  },
];

export function collectArashiBuildingKeepouts(plan?: NetworkCityPlan): ArashiBuildingKeepout[] {
  const out: ArashiBuildingKeepout[] = [...ARASHI_AUTHORED_KEEPOUTS];
  if (!plan) return out;
  for (const b of plan.buildings) {
    const f = b.footprint;
    const rx = -f.az;
    const rz = f.ax;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const px = f.cx + f.ax * su * f.hu + rx * sv * f.hv;
        const pz = f.cz + f.az * su * f.hu + rz * sv * f.hv;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
    }
    out.push({ minX: minX - 2.0, maxX: maxX + 2.0, minZ: minZ - 2.0, maxZ: maxZ + 2.0, floorY: b.y0 });
  }
  return out;
}

function insideAnyKeepout(keepouts: readonly ArashiBuildingKeepout[], x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < keepouts.length; i++) {
    const k = keepouts[i];
    if (x >= k.minX - pad && x <= k.maxX + pad && z >= k.minZ - pad && z <= k.maxZ + pad) return true;
  }
  return false;
}

/** Returns the lowest nearby road elevation if `(x, z)` lies within `margin` of a road ribbon, else `Infinity`. */
function lowestRoadYAt(route: NetworkRoute, x: number, z: number, margin = 2.4): number {
  let minY = Infinity;
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]);
      const ro = Math.abs(e.rightRibbonOffsets[i]);
      if (lat > -(lo + margin) && lat < ro + margin) {
        const y = Math.min(e.py[i], e.py[i + 1]);
        if (y < minY) minY = y;
      }
    }
  }
  return minY;
}

function clampUnderRoad(route: NetworkRoute, x: number, y: number, z: number, margin = 2.6): number {
  const ry = lowestRoadYAt(route, x, z, margin);
  if (ry === Infinity) return y;
  return ry < 1.5 ? Math.min(y, -0.45) : Math.min(y, ry - 2.0);
}

const C_SHADOW = new THREE.Color(0x313847);
const C_BASALT = new THREE.Color(0x4b5365);
const C_FACE = new THREE.Color(0x6b7382);
const C_CAP = new THREE.Color(0x8a9096);
const C_LICHEN = new THREE.Color(0x3f5445);
const C_DUFF = new THREE.Color(0x464137);
const C_TMP = new THREE.Color();
const V_AB = new THREE.Vector3();
const V_AC = new THREE.Vector3();
const V_N = new THREE.Vector3();

function pushFlatTri(
  pos: number[],
  norm: number[],
  col: number[],
  a: Pt,
  b: Pt,
  c: Pt,
  waterExclusions?: readonly (readonly (readonly [number, number])[])[],
  darken = 1.0,
): void {
  if (waterExclusions) {
    for (let i = 0; i < waterExclusions.length; i++) {
      if (triangleIntersectsPolygon2D(a.x, a.z, b.x, b.z, c.x, c.z, waterExclusions[i])) return;
    }
  }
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
  const n = arashiHash(Math.round(cx * 0.12), Math.round(cz * 0.12), Math.round(avgY * 0.3));
  const n2 = arashiHash(Math.round(cx * 0.05), Math.round(cz * 0.05), 17);

  if (ny > 0.75 && avgY > 5.0) {
    C_TMP.copy(C_LICHEN).lerp(n2 > 0.55 ? C_DUFF : C_CAP, 0.28 + n * 0.36);
  } else if (ny > 0.46) {
    C_TMP.copy(C_FACE).lerp(C_LICHEN, 0.18 + n2 * 0.24).lerp(C_CAP, n * 0.34);
  } else if (ny > 0.16) {
    C_TMP.copy(C_BASALT).lerp(C_FACE, 0.28 + n * 0.48);
  } else {
    C_TMP.copy(C_SHADOW).lerp(C_BASALT, 0.26 + n * 0.48);
  }
  const strata = 0.89 + 0.20 * Math.sin(avgY * 0.34 + cx * 0.025 + cz * 0.019);
  const toeDark = avgY < 3.5 ? 0.78 + 0.22 * Math.max(0, (avgY + 3.0) / 6.5) : 1.0;
  C_TMP.multiplyScalar(strata * toeDark * darken);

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
  capBaseY: number | 'ring0' = -3.0,
  waterExclusions?: readonly (readonly (readonly [number, number])[])[],
  darken = 1.0,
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
          pushFlatTri(pos, norm, col, p00, p10, p11, waterExclusions, darken);
          pushFlatTri(pos, norm, col, p00, p11, p01, waterExclusions, darken);
        } else {
          pushFlatTri(pos, norm, col, p00, p10, p01, waterExclusions, darken);
          pushFlatTri(pos, norm, col, p10, p11, p01, waterExclusions, darken);
        }
      } else {
        if (alt) {
          pushFlatTri(pos, norm, col, p00, p11, p10, waterExclusions, darken);
          pushFlatTri(pos, norm, col, p00, p01, p11, waterExclusions, darken);
        } else {
          pushFlatTri(pos, norm, col, p00, p01, p10, waterExclusions, darken);
          pushFlatTri(pos, norm, col, p10, p01, p11, waterExclusions, darken);
        }
      }
    }
  }
  const closeCap = (ring: Pt[], reverse: boolean) => {
    const hub: Pt = {
      x: (ring[0].x + ring[ring.length - 1].x) * 0.5,
      y: capBaseY === 'ring0' ? ring[0].y : capBaseY,
      z: (ring[0].z + ring[ring.length - 1].z) * 0.5,
    };
    for (let c = 0; c < ring.length - 1; c++) {
      if (reverse) pushFlatTri(pos, norm, col, hub, ring[c + 1], ring[c], waterExclusions, darken);
      else pushFlatTri(pos, norm, col, hub, ring[c], ring[c + 1], waterExclusions, darken);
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

/** Builds a sculpted alpine granite cliff wall along a 2D polyline `spine` (`[x, z, peakH]`). */
function buildCliffWall(
  pos: number[],
  norm: number[],
  col: number[],
  low: boolean,
  anchors: readonly (readonly [number, number, number])[],
  outSign: 1 | -1,
  baseY: number,
  depth: number,
  salt: number,
  keepouts?: readonly ArashiBuildingKeepout[],
  route?: NetworkRoute,
): void {
  const spine: [number, number, number][] = [];
  for (let j = 1; j < anchors.length; j++) {
    const [x, z, h] = anchors[j - 1];
    const [dx, dz, dh] = anchors[j];
    const count = Math.ceil(Math.hypot(dx - x, dz - z) / (low ? 18 : 9));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      spine.push([x + t * (dx - x), z + t * (dz - z), h + t * (dh - h)]);
    }
  }
  spine.push([...anchors[anchors.length - 1]]);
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

    const sc = 0.25 + 0.75 * Math.min(1, i / 3, (spine.length - 1 - i) / 3);
    const n1 = fbm(x + z * 0.67, salt);
    const n2 = fbm(z - x * 0.49, salt + 4.3);
    const notch = arashiHash(x, z, salt) - 0.5;
    const h = peak * sc * (0.94 + n1 * 0.19 + notch * 0.11);
    const pt = (d: number, y: number): Pt => {
      const wx = x + nx * d;
      const wz = z + nz * d;
      let wy = y;
      if (keepouts && insideAnyKeepout(keepouts, wx, wz, 2.0)) wy = Math.min(wy, -0.6);
      if (route) wy = clampUnderRoad(route, wx, wy, wz, 2.8);
      return { x: wx, y: wy, z: wz };
    };

    rings.push([
      pt(0, baseY),
      pt(depth * (0.055 + n2 * 0.038), baseY + h * (0.22 + n1 * 0.09)),
      pt(depth * (0.102 + n2 * 0.042), baseY + h * (0.25 + n1 * 0.09)),
      pt(depth * (0.115 + notch * 0.085), baseY + h * (0.54 + n2 * 0.08)),
      pt(depth * (0.19 + notch * 0.08), baseY + h * (0.58 + n2 * 0.08)),
      pt(depth * 0.24 + n1 * 4.5, baseY + h * 0.78),
      pt(depth * 0.48 + n2 * 6.0, baseY + h),
      pt(depth * 0.76 + n1 * 6.0, baseY + h * 0.56),
      pt(depth, baseY),
    ]);
  }
  emitRibbon(pos, norm, col, rings, outSign > 0, baseY);
}

/**
 * Sculpted rock-cut mountain overburden mantles sweeping cleanly over `damTunnelWest` and
 * `damTunnelEast`. Smoothly tapers down to the portal headwalls without inverted dark folds.
 */
function buildTunnelMountainMantles(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  const west = route.edgeById('damTunnelWest');
  const east = route.edgeById('damTunnelEast');
  const mStep = low ? 20 : 12;

  // 1. Overburden massif capping `damTunnelWest` (seated cleanly above roof at y >= f.y + 10.6 m)
  if (west) {
    const rings: Pt[][] = [];
    const u0 = 16;
    const u1 = west.length - 16;
    for (let u = u0; u <= u1; u += mStep) {
      const cu = Math.min(u1, u);
      const f = edgeFrame(west, cu, 0.56, 0.56);
      const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 36);
      const smooth = tEnd * tEnd * (3 - 2 * tEnd);
      const n1 = fbm(cu, 12.7);
      const n2 = fbm(cu, 19.3);
      const roofY = f.y + 10.8;
      const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
      // Gentle stepped granite shoulder wrapping cleanly from inner ridge across the bore into the west massif
      rings.push([
        pt(-f.leftOuter - 2.6, roofY - 0.2),
        pt(-2.5, roofY + 2.2 + smooth * (6.8 + n1 * 2.0)),
        pt(f.rightOuter + 10.0, roofY + 5.8 + smooth * (15.5 + n2 * 3.8)),
        pt(f.rightOuter + 32.0, roofY + 9.5 + smooth * (24.0 + n1 * 4.8)),
        pt(f.rightOuter + 66.0, roofY + 6.5 + smooth * (15.0 + n2 * 3.5)),
        pt(f.rightOuter + 104.0, Math.max(2.0, roofY - 10.0 + smooth * 4.0)),
        pt(f.rightOuter + 142.0, -3.5),
      ]);
      if (cu >= u1) break;
    }
    emitRibbon(pos, norm, col, rings, true, 'ring0');
  }

  // 2. Rock-cut overburden mantle capping `damTunnelEast` (seated cleanly above gallery roof y >= f.y + 10.4 m)
  if (east) {
    const rings: Pt[][] = [];
    const u0 = 18;
    const u1 = east.length - 18;
    for (let u = u0; u <= u1; u += mStep) {
      const cu = Math.min(u1, u);
      const f = edgeFrame(east, cu, 0.56, 0.56);
      const tEnd = Math.min(1, Math.min(cu - u0, u1 - cu) / 32);
      const smooth = tEnd * tEnd * (3 - 2 * tEnd);
      const n1 = fbm(cu, 27.4);
      const roofY = f.y + 10.4;
      const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
      rings.push([
        pt(-f.leftOuter - 0.5, roofY),
        pt(0.0, roofY + 1.4 + smooth * (3.4 + n1 * 1.1)),
        pt(f.rightOuter + 5.5, roofY + 3.4 + smooth * (7.6 + n1 * 2.0)),
        pt(f.rightOuter + 16.0, roofY + 5.6 + smooth * (12.0 + n1 * 2.4)),
        pt(f.rightOuter + 26.0, roofY),
      ]);
      if (cu >= u1) break;
    }
    emitRibbon(pos, norm, col, rings, true, 'ring0');
  }
}

/**
 * Hero Scene 1 geological anchor: wet fractured granite waterfall cliff rising immediately outside
 * the `s1EastClimb` Waterfall Gallery (`u = 186..286 m`, right/+lat side), with a carved upper
 * cascade lip at `y ~ 31 m` and dark wet splash rock shelves descending into the gorge below.
 */
function buildWaterfallCliffEscarpment(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  low: boolean,
): void {
  const s1 = route.edgeById('s1EastClimb');
  if (!s1) return;
  const u0 = 182;
  const u1 = 290;
  const step = low ? 14 : 8;
  const rings: Pt[][] = [];

  for (let u = u0; u <= u1 + 0.1; u += step) {
    const cu = Math.min(u1, u);
    const f = edgeFrame(s1, cu, 0.56, 0.56);
    const t = (cu - u0) / (u1 - u0);
    const env = Math.sin(t * Math.PI);
    const lipBump = Math.exp(-Math.pow((t - 0.5) * 2.4, 2));
    const n1 = fbm(cu * 1.6, 5.1);
    const n2 = fbm(cu * 2.3, 11.4);
    const r0 = f.rightOuter + 10.5;
    const pt = (lat: number, y: number): Pt => ({ x: f.x + f.rx * lat, y, z: f.z + f.rz * lat });
    const lipY = f.y + 22.0 + lipBump * 11.5 + env * 5.0 + n1 * 2.4;
    const peakY = lipY + 14.0 + env * 12.0 + n2 * 3.5;

    rings.push([
      pt(r0 + 0.8, -3.0),
      pt(r0 + 1.6 + n2 * 0.9, f.y + 2.5),
      pt(r0 + 2.4 + n1 * 1.1, f.y + 11.0 + env * 3.0),
      pt(r0 + 1.4 - lipBump * 1.6, lipY),
      pt(r0 + 5.8 + n1 * 1.6, lipY + 2.4),
      pt(r0 + 16.0 + n2 * 3.0, peakY),
      pt(r0 + 36.0, peakY * 0.65),
      pt(r0 + 56.0, -3.0),
    ]);
    if (cu >= u1) break;
  }
  // Wet darkened granite tones behind the falling water ribbons
  emitRibbon(pos, norm, col, rings, false, -3.0, [ARASHI_GORGE_RIVER_POLY, ARASHI_UPPER_RESERVOIR_POLY], 0.84);
}

/**
 * Adds continuous sculpted gorge floor talus, road-edge gravel verges, hairpin rocky bowls,
 * spillway plunge banks, and boulder shelves via `GroundMeshBuilder` (excluding water polygons
 * via full triangle-vs-polygon overlap and pulling back cleanly from all building keepouts).
 */
function addSculptedGorgeRelief(
  pos: number[],
  norm: number[],
  col: number[],
  route: NetworkRoute,
  keepouts: readonly ArashiBuildingKeepout[],
  low: boolean,
): void {
  const exclusions = [ARASHI_UPPER_RESERVOIR_POLY, ARASHI_GORGE_RIVER_POLY];
  const gb = new GroundMeshBuilder(exclusions);

  const isGroundPointClear = (x: number, y: number, z: number) => {
    if (insideAnyKeepout(keepouts, x, z, 1.0)) return false;
    const ry = lowestRoadYAt(route, x, z, 1.4);
    if (ry !== Infinity && ry < y + 1.2) return false;
    return true;
  };

  // 1. Road-hugging alpine gravel verges & rocky shoulders on ground-level stretches so road edges
  //    transition organically into mountain scree instead of an abrupt concrete seam.
  const vergeSpecs: readonly { id: string; side: -1 | 1; width: number; fromU?: number; toU?: number }[] = [
    { id: 's0Tailrace', side: 1, width: 12, fromU: 10, toU: 255 },
    { id: 's0Tailrace', side: -1, width: 14, fromU: 205, toU: 268 },
    { id: 's1EastClimb', side: -1, width: 16, fromU: 8, toU: 250 },
    { id: 's1EastClimb', side: 1, width: 14, fromU: 8, toU: 220 },
    { id: 's6bGorgeReturn', side: -1, width: 14, fromU: 8, toU: 215 },
    { id: 's6bGorgeReturn', side: 1, width: 16, fromU: 8, toU: 215 },
  ];
  for (const vs of vergeSpecs) {
    const e = route.edgeById(vs.id);
    if (!e) continue;
    gb.addVergeRibbon(e, {
      fromU: vs.fromU ?? 6,
      toU: vs.toU ?? e.length - 6,
      side: vs.side,
      innerPad: 0.4,
      width: vs.width,
      step: low ? 14 : 9,
      yOffset: -0.06,
      outerDrop: 0.24,
      innerColor: 0x5d646f,
      outerColor: 0x454e48,
      maxRoadY: 4.5,
      isPointClear: isGroundPointClear,
    });
  }

  // 2. Sculpted alpine granite talus mounds & mossy valley ridges filling EVERY bare valley expanse:
  //    - S0/S1 east & north gorge aprons (between S0, S1, and the Arch Dam base)
  //    - S2a Intake Hairpin rocky bowl & S2b elevated climb floor
  //    - S5 Spillway Gorge flanks (both sides of the elevated jump deck!)
  //    - S6a/S6b lower gorge shelves & return slopes back into S0
  const moundSafe = (x: number, z: number) =>
    isClearOfAllEdges(route, x, z, 6.5) &&
    !insideAnyKeepout(keepouts, x, z, 3.5) &&
    polyClearance(ARASHI_GORGE_RIVER_POLY, x, z) > 4.0 &&
    polyClearance(ARASHI_UPPER_RESERVOIR_POLY, x, z) > 5.0;

  const landformMounds: readonly [number, number, number, number, number, number][] = [
    // [cx, cz, rx, rz, height, yaw]
    // S0 East hillside stepping up from Tailrace Deck into the East Canyon Rim
    [54, -90, 34, 48, 8.5, 0.2],
    [72, -165, 38, 52, 12.0, -0.15],
    [98, -238, 42, 46, 14.5, 0.3],
    [152, -300, 44, 48, 16.0, 0.45],
    // S0 West/NW gorge toe between Powerhouse north end & dam base
    [-46, -268, 28, 34, 7.5, -0.25],
    [-124, -315, 36, 40, 14.0, 0.3],
    // S1 / S2a / S2b interior rocky canyon terraces (seen looking down from S2a & S2b!)
    [225, -405, 42, 38, 13.5, 0.4],
    [288, -455, 46, 42, 16.5, -0.2],
    [325, -518, 36, 34, 15.0, 0.15],
    [275, -545, 44, 38, 19.0, 0.35],
    // S5 Spillway Jump WEST & EAST gorge floor shelves (seen from S5 jump approach & airborne!)
    [-340, 62, 46, 50, 15.5, 0.3],
    [-305, 162, 44, 46, 13.0, -0.2],
    [-225, 222, 46, 42, 14.0, 0.25],
    [-162, 245, 38, 36, 11.5, -0.1],
    [-125, 155, 36, 40, 8.5, 0.4],
    [-82, 112, 34, 38, 7.8, -0.3],
    [-108, 22, 38, 42, 10.5, 0.2],
    [-52, 42, 32, 36, 7.2, -0.15],
    [-36, 148, 32, 38, 8.0, 0.12],
    // S6b Gorge Return EAST & SOUTH rocky forested hillsides
    [38, 196, 38, 44, 13.5, -0.2],
    [42, 118, 36, 46, 12.0, 0.15],
    [36, 38, 32, 42, 9.5, -0.1],
    [42, -26, 30, 36, 8.0, 0.22],
    [-42, 232, 30, 28, 7.5, 0.35],
    // Upper reservoir east/west headland shoulders
    [235, -515, 48, 44, 24.0, 0.1],
    [-215, -485, 46, 42, 22.0, -0.25],
  ];

  for (let i = 0; i < landformMounds.length; i++) {
    const [cx, cz, rx, rz, h, yaw] = landformMounds[i];
    gb.addLandformMound({
      cx,
      cz,
      rx,
      rz,
      height: h,
      baseY: -1.6,
      yaw,
      segs: low ? 8 : 11,
      baseColor: 0x3b444f,
      midColor: 0x525c68,
      topColor: i % 3 === 0 ? 0x455847 : 0x67707d,
      seed: 100 + i * 19,
      isClear: moundSafe,
      checkExclusions: true,
    });
  }

  // Copy GroundMeshBuilder triangles into the shared terrain buffers
  for (let i = 0; i < gb.pos.length; i++) {
    pos.push(gb.pos[i]);
    norm.push(gb.norm[i]);
    col.push(gb.col[i]);
  }
}

/** Rocky interlocking talus shore embankments at Upper Reservoir (y=+20 m) and Gorge River (y=-1.6 m). */
function addRockBanks(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  for (const [poly, water] of [[ARASHI_UPPER_RESERVOIR_POLY, ARASHI_UPPER_WATER_Y], [ARASHI_GORGE_RIVER_POLY, ARASHI_GORGE_WATER_Y]] as const) {
    const upper = water > 0;
    for (let i = 0; i < poly.length; i++) {
      const [x, z] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
      const len = Math.hypot(x1 - x, z1 - z);
      const count = Math.ceil(len / (low ? 12 : 6));
      const nx = (z - z1) / len, nz = (x1 - x) / len;
      const rings: Pt[][] = [];
      for (let j = 0; j <= count; j++) {
        const px = x + (x1 - x) * j / count, pz = z + (z1 - z) * j / count;
        const n = arashiHash(px, pz, 9);
        const crest = upper ? water + (i < 4 ? 1.0 : 4.5 + 10 * n) : 0.7 + 3.2 * n;
        const width = isClearOfAllEdges(route, px, pz, 13) ? 11.5 : 2.5;
        const pt = (d: number, y: number): Pt => {
          const wx = px + nx * d;
          const wz = pz + nz * d;
          return { x: wx, z: wz, y: clampUnderRoad(route, wx, y, wz, 2.2) };
        };
        rings.push([
          pt(-width, -4.0),
          pt(-width * 0.55, crest - 0.35),
          pt(-n, crest),
          pt(0.4 + n, water + 0.18),
          pt(1.9 + n, water - 1.3),
        ]);
      }
      emitRibbon(pos, norm, col, rings, true, -4.0);
    }
  }
}

/** Builds a fast uniform XZ grid spatial sampler over all emitted terrain triangles. */
function buildTerrainSurfaceSampler(pos: readonly number[], norm: readonly number[]): ArashiTerrainSurface {
  const cellSize = 18;
  const cells = new Map<number, number[]>();
  const keyOf = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

  const triCount = Math.floor(pos.length / 9);
  for (let t = 0; t < triCount; t++) {
    const k = t * 9;
    const ny = norm[k + 1];
    if (ny < 0.12) continue;
    const ax = pos[k], az = pos[k + 2];
    const bx = pos[k + 3], bz = pos[k + 5];
    const cx = pos[k + 6], cz = pos[k + 8];
    const minCx = Math.floor(Math.min(ax, bx, cx) / cellSize);
    const maxCx = Math.floor(Math.max(ax, bx, cx) / cellSize);
    const minCz = Math.floor(Math.min(az, bz, cz) / cellSize);
    const maxCz = Math.floor(Math.max(az, bz, cz) / cellSize);
    for (let gz = minCz; gz <= maxCz; gz++) {
      for (let gx = minCx; gx <= maxCx; gx++) {
        const key = keyOf(gx, gz);
        let bucket = cells.get(key);
        if (!bucket) {
          bucket = [];
          cells.set(key, bucket);
        }
        bucket.push(k);
      }
    }
  }

  return {
    sample(x: number, z: number): ArashiTerrainSample {
      const gx = Math.floor(x / cellSize);
      const gz = Math.floor(z / cellSize);
      const bucket = cells.get(keyOf(gx, gz));
      let bestY = -0.15;
      let bestNy = 1.0;
      let hit = false;
      if (bucket) {
        for (let i = 0; i < bucket.length; i++) {
          const k = bucket[i];
          const ax = pos[k], ay = pos[k + 1], az = pos[k + 2];
          const e1x = pos[k + 3] - ax, e1z = pos[k + 5] - az;
          const e2x = pos[k + 6] - ax, e2z = pos[k + 8] - az;
          const det = e1x * e2z - e1z * e2x;
          if (Math.abs(det) < 1e-5) continue;
          const dx = x - ax, dz = z - az;
          const u = (dx * e2z - dz * e2x) / det;
          if (u < -1e-4 || u > 1.0001) continue;
          const v = (dz * e1x - dx * e1z) / det;
          if (v < -1e-4 || u + v > 1.0001) continue;
          const y = ay * (1 - u - v) + pos[k + 4] * u + pos[k + 7] * v;
          if (!hit || y > bestY) {
            bestY = y;
            bestNy = Math.abs(norm[k + 1]);
            hit = true;
          }
        }
      }
      return { y: bestY, ny: bestNy, onTerrain: hit };
    },
  };
}

/**
 * Emits Custom Mesh #2 (`arashi-terrain`): sculpted alpine granite canyon walls, waterfall cliff
 * escarpment, gorge floor relief, boulder banks, and outer horizon ridges — with zero baked low-poly
 * conifer cones. Returns `ArashiTerrainSurface` for grounding GPU-instanced pines, boulders & ferns.
 */
export function emitArashiTerrain(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
): ArashiTerrainSurface {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const keepouts = collectArashiBuildingKeepouts(plan);

  // 1. East Canyon Rim Massif behind S0/S1 & wrapping around S2a Intake Switchback
  buildCliffWall(
    pos, norm, col, low,
    [
      [48, -110, 44],
      [115, -245, 62],
      [210, -355, 72],
      [340, -455, 82],
      [426, -518, 92],
      [426, -595, 88],
      [335, -622, 82],
      [235, -620, 76],
    ],
    1, -3.0, 134, 1.4, keepouts, route,
  );

  // 2. North Upper Reservoir Alpine Massif closing the northern horizon behind Arashi Dam
  buildCliffWall(
    pos, norm, col, low,
    [
      [260, -630, 78],
      [205, -775, 98],
      [85, -865, 118],
      [-55, -875, 126],
      [-195, -835, 108],
      [-295, -700, 94],
      [-265, -535, 78],
    ],
    1, 14.0, 156, 6.2,
  );

  // 3. West Canyon Wall flanking S3b, S4 tunnels & S4b->S5 approach
  buildCliffWall(
    pos, norm, col, low,
    [
      [-240, -510, 74],
      [-370, -445, 84],
      [-475, -310, 90],
      [-508, -155, 86],
      [-505, -25, 78],
      [-435, 95, 66],
    ],
    1, -3.0, 138, 11.8,
  );

  // 4. South Gorge Bluff behind S6a Hairpin & framing the 68 m Relay Mast silhouette
  buildCliffWall(
    pos, norm, col, low,
    [
      [-345, 220, 58],
      [-225, 290, 68],
      [-125, 315, 74],
      [-15, 295, 66],
      [62, 200, 54],
      [54, 70, 46],
    ],
    1, -3.0, 122, 17.5, keepouts, route,
  );

  // 4b. Distant layered alpine skyline ridges closing the South, East, West & Far North horizons
  buildCliffWall(
    pos, norm, col, low,
    [
      [-520, 330, 112],
      [-290, 455, 134],
      [-80, 480, 142],
      [135, 435, 124],
      [285, 295, 108],
    ],
    1, -4.0, 175, 29.3,
  );
  buildCliffWall(
    pos, norm, col, low,
    [
      [215, 240, 102],
      [285, 60, 114],
      [355, -145, 126],
      [495, -360, 136],
      [520, -640, 132],
    ],
    1, -4.0, 168, 37.1,
  );
  buildCliffWall(
    pos, norm, col, low,
    [
      [-380, -760, 122],
      [-560, -540, 128],
      [-640, -250, 136],
      [-620, 20, 128],
      [-545, 260, 118],
    ],
    1, -4.0, 172, 43.7,
  );

  // 5. Smooth rock-cut mountain overburden mantles sweeping cleanly over damTunnelWest & damTunnelEast
  buildTunnelMountainMantles(pos, norm, col, route, low);

  // 6. Wet fractured granite waterfall cliff escarpment framing Hero Scene 1 on `s1EastClimb`
  buildWaterfallCliffEscarpment(pos, norm, col, route, low);

  // 7. Near-field dam abutment shoulders & inner gorge rock spurs
  buildCliffWall(pos, norm, col, low, [
    [93, -405, 24], [118, -415, 44], [138, -425, 49], [159, -430, 38],
  ], 1, -4, 22, 8, keepouts, route);
  buildCliffWall(pos, norm, col, low, [
    [-129, -425, 32], [-156, -409, 58], [-173, -367, 52], [-198, -311, 38],
  ], 1, -4, 28, 19, keepouts, route);
  buildCliffWall(pos, norm, col, low, [
    [-58, -222, 22], [-66, -150, 36], [-72, -71, 30], [-98, 12, 26],
  ], 1, -4, 32, 4, keepouts, route);
  buildCliffWall(pos, norm, col, low, [
    [-335, -126, 38], [-285, -76, 57], [-220, -55, 44], [-198, -124, 53], [-208, -195, 22],
  ], 1, -4, 46, 3, keepouts, route);

  // 8. Rocky shore talus & sculpted valley floor landforms (excluding water basins & buildings)
  addRockBanks(pos, norm, col, route, low);
  addSculptedGorgeRelief(pos, norm, col, route, keepouts, low);

  const surface = buildTerrainSurfaceSampler(pos, norm);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));

  const uniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });
  mat.customProgramCacheKey = () => `arashi-terrain-dusk-v3-${low ? 'l' : 'h'}`;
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
      shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + URR_SURFACE_GLSL_COMMON)
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            terrainSurfaceColorChunk({ posVar: 'vArashiPos', normVar: 'vArashiNorm', theme: 'arashi', low }),
        )
        .replace('#include <normal_fragment_maps>', URR_NORMAL_BUMP_CHUNK)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + urrRoughDelta, 0.72, 0.98);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
        {
          float ng = clamp(uNightGlow, 0.0, 1.0);
          if (ng > 0.001) {
            vec3 wn = normalize(vArashiNorm);
            float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
            // Clearing alpine storm: cool slate zenith + pale gold western sky break
            float rimKey = pow(max(0.0, dot(wn, normalize(vec3(-0.68, 0.44, -0.58)))), 1.35);
            vec3 stormSky = mix(vec3(0.07, 0.09, 0.14), vec3(0.18, 0.23, 0.32), skyUp);
            vec3 goldRim = vec3(0.26, 0.18, 0.11) * rimKey;
            float gorgeBand = exp(-max(0.0, vArashiPos.y - 24.0) * 0.045);
            vec3 sodiumBounce = vec3(0.10, 0.072, 0.038) * gorgeBand * (1.0 - abs(wn.y) * 0.5);
            float depth = smoothstep(70.0, 440.0, distance(cameraPosition, vArashiPos));
            totalEmissiveRadiance += (diffuseColor.rgb * (stormSky * 1.55 + goldRim * 1.38 + sodiumBounce)
                + vec3(0.015, 0.022, 0.042) * depth) * ng;
          }
        }`,
        );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arashi-terrain';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = () => {
    uniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(mesh);
  return surface;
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
 * Emits Custom Mesh #3 (`arashi-water`): combined alpine emerald Upper Reservoir (`y = +20.0 m`)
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

  const { material: mat, syncUniforms } = createWaterMaterial('alpine', {
    flow: [0.15, 0.85],
    splitY: 8.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arashi-water';
  mesh.userData.noShadowCast = true;
  mesh.userData.disposeMaterial = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = syncUniforms;
  batches.customMeshes.push(mesh);
}
