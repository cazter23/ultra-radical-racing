// Sculpted faceted volcanic canyon walls, mountain massifs, tunnel overburden mantles, and
// two-level dusk water (Upper Reservoir y=+20 m + Lower Gorge Tailrace River y=-1.6 m) for
// Arashi Dam & Canyon (`c4-arashi-dam`). Pure Three.js BufferGeometry (Node-safe, zero canvas).
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame, polygonSignedDistance } from '../cityPlanning';
import type { SceneryLots } from './sceneryLots';
import { createWaterMaterial } from '../waterShader';
import { RENDER } from '../renderConfig';
import { terrainSurfaceColorChunk, URR_NORMAL_BUMP_CHUNK, URR_SURFACE_GLSL_COMMON } from '../surfaceShader';
import {
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_GORGE_WATER_Y,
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

const C_SHADOW = new THREE.Color(0x404456);
const C_BASALT = new THREE.Color(0x565d70);
const C_FACE = new THREE.Color(0x747a89);
const C_CAP = new THREE.Color(0x959798);
const C_LICHEN = new THREE.Color(0x56695e);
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
  low: boolean,
  anchors: readonly (readonly [number, number, number])[],
  outSign: 1 | -1,
  baseY: number,
  depth: number,
  salt: number,
): void {
  // Keep the large outline fixed across presets. Subdivide the long spans with
  // fractured buttresses and ledges instead of stretching a single triangular face.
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
    const pt = (d: number, y: number): Pt => ({ x: x + nx * d, y, z: z + nz * d });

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

/** Shore profiles and low-poly conifers share the terrain's vertex colours. */
/** Builds a multi-tier irregular alpine cedar/pine directly into the terrain buffer (+0 draw calls). */
function emitAlpineConifer(
  pos: number[],
  norm: number[],
  col: number[],
  px: number,
  baseY: number,
  pz: number,
  height: number,
  tint: number,
  seed: number,
  low: boolean,
): void {
  const leanX = (arashiHash(px, pz, seed + 1) - 0.5) * height * 0.06;
  const leanZ = (arashiHash(px, pz, seed + 2) - 0.5) * height * 0.06;
  const trunkR = Math.max(0.28, height * 0.028);
  const trunkTop = baseY + height * 0.62;
  const trunkTip = { x: px + leanX * 0.6, y: trunkTop, z: pz + leanZ * 0.6 };
  for (let m = 0; m < 5; m++) {
    const a0 = (m / 5) * Math.PI * 2 + seed;
    const a1 = ((m + 1) / 5) * Math.PI * 2 + seed;
    pushFlatTri(
      pos,
      norm,
      col,
      { x: px + Math.cos(a0) * trunkR, y: baseY - 1.2, z: pz + Math.sin(a0) * trunkR },
      trunkTip,
      { x: px + Math.cos(a1) * trunkR, y: baseY - 1.2, z: pz + Math.sin(a1) * trunkR },
    );
    for (let v = col.length - 9; v < col.length; v += 3) {
      col[v] *= 0.42;
      col[v + 1] *= 0.30;
      col[v + 2] *= 0.21;
    }
  }

  const tiers = low ? 3 : 4;
  const lobes = low ? 6 : 8;
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const tierBaseY = baseY + height * (0.16 + frac * 0.62);
    const tierApexY = baseY + height * Math.min(1.0, 0.42 + frac * 0.60);
    const tierR = height * (0.24 - frac * 0.145);
    const cx = px + leanX * (0.3 + frac * 0.7);
    const cz = pz + leanZ * (0.3 + frac * 0.7);
    const tip = { x: cx, y: tierApexY, z: cz };
    const phase = seed * 1.7 + t * 0.85;
    const shade = (0.76 + frac * 0.34) * tint;
    const rim = (m: number) => {
      const a = (m / lobes) * Math.PI * 2 + phase;
      const jagged = m % 2 === 0 ? 1.14 : 0.74;
      const jitter = 0.88 + arashiHash(px + m * 3, pz + t * 7, seed) * 0.24;
      const r = tierR * jagged * jitter;
      const droop = (m % 2 === 0 ? -0.35 : 0.15) * (1 - frac * 0.5);
      return { x: cx + Math.cos(a) * r, y: tierBaseY + droop, z: cz + Math.sin(a) * r };
    };
    for (let m = 0; m < lobes; m++) {
      pushFlatTri(pos, norm, col, rim(m), tip, rim((m + 1) % lobes));
      const boughVar = 0.90 + (m % 2) * 0.14;
      for (let v = col.length - 9; v < col.length; v += 3) {
        col[v] *= 0.16 * shade * boughVar;
        col[v + 1] *= 0.54 * shade * boughVar;
        col[v + 2] *= 0.28 * shade * boughVar;
      }
    }
  }
}

function addRockBanks(pos: number[], norm: number[], col: number[], route: NetworkRoute, low: boolean): void {
  // Irregular interlocking talus at the two water levels. Keep the spillway outfall
  // open and taper the far shore down below the waterline.
  for (const [poly, water] of [[ARASHI_UPPER_RESERVOIR_POLY, 20], [ARASHI_GORGE_RIVER_POLY, -1.6]] as const) {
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
        const crest = upper ? water + (i < 4 ? 1 : 4 + 9 * n) : 0.5 + 2.8 * n;
        const width = isClearOfAllEdges(route, px, pz, 13) ? 10 : 2.4;
        const pt = (d: number, y: number) => ({ x: px + nx * d, z: pz + nz * d, y });
        rings.push([pt(-width, -4), pt(-width * 0.56, crest - 0.35), pt(-n, crest),
          pt(0.4 + n, water + 0.18), pt(1.7 + n, water - 1.2)]);
      }
      emitRibbon(pos, norm, col, rings, true, -4);
    }
  }

  // Sculpted volcanic boulder clusters & rocky gorge shelves breaking up the flat valley floor
  // around S5 Spillway Jump, S0/S1 canyon toes, and S6 lower gorge shelves (strictly road-clear).
  const boulderSites: readonly [number, number, number][] = [
    [-265, 22, 1.3], [-210, 62, 1.2], [-155, 95, 1.1], [-105, 138, 1.25],
    [-290, 152, 1.35], [-215, 185, 1.2], [-152, 205, 1.15], [-42, 188, 1.1],
    [-35, 128, 1.2], [-58, 52, 1.1], [28, -58, 1.15], [55, -135, 1.2],
    [82, -210, 1.25], [148, -285, 1.3], [-68, -295, 1.2], [-115, -350, 1.15],
    [-345, 72, 1.25], [-385, 18, 1.2], [-190, 255, 1.3], [22, 165, 1.15],
  ];
  for (let bi = 0; bi < boulderSites.length; bi++) {
    const [bx, bz, sc] = boulderSites[bi];
    const rockCount = low ? 2 : 4;
    for (let r = 0; r < rockCount; r++) {
      const rx = bx + (arashiHash(bx, r, 31) - 0.5) * 28;
      const rz = bz + (arashiHash(bz, r, 47) - 0.5) * 28;
      if (!isClearOfAllEdges(route, rx, rz, 10.5)) continue;
      if (polyClearance(ARASHI_GORGE_RIVER_POLY, rx, rz) < 2.5) continue;
      if (polyClearance(ARASHI_UPPER_RESERVOIR_POLY, rx, rz) < 4.0) continue;
      const rad = (4.2 + arashiHash(rx, rz, 13) * 5.6) * sc;
      const h = (2.6 + arashiHash(rz, rx, 19) * 5.2) * sc;
      const sides = 6;
      const baseY = -1.2;
      const peak: Pt = {
        x: rx + (arashiHash(rx, r, 3) - 0.5) * rad * 0.45,
        y: h,
        z: rz + (arashiHash(rz, r, 7) - 0.5) * rad * 0.45,
      };
      const ring: Pt[] = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 + arashiHash(bx, s, bi) * 0.4;
        const rr = rad * (0.72 + arashiHash(s, bi, r) * 0.42);
        ring.push({ x: rx + Math.cos(a) * rr, y: baseY, z: rz + Math.sin(a) * rr });
      }
      for (let s = 0; s < sides; s++) {
        pushFlatTri(pos, norm, col, ring[s], peak, ring[(s + 1) % sides]);
      }
    }
  }

  // Lush alpine conifer groves rooted along dry gorge shelves, spillway banks, and canyon slopes.
  // Built directly into the same terrain buffer so trunks and foliage add zero draw calls.
  const groveSites: readonly [number, number, number][] = [
    // S0/S1 canyon floor & lower east slope
    [37, -167, 1.0], [61, -234, 1.1], [133, -296, 1.15], [-47, -226, 1.0], [-26, -62, 0.95],
    [42, -96, 1.05], [78, -182, 1.1], [112, -252, 1.1], [178, -335, 1.2], [255, -398, 1.15],
    // S5 Spillway Jump canyon floor & tailrace banks (high visibility from jump launch!)
    [-123, 131, 1.15], [-163, 173, 1.25], [-291, 191, 1.2], [-8, 248, 1.1],
    [-225, 152, 1.25], [-185, 118, 1.15], [-92, 176, 1.2], [-44, 212, 1.15],
    [-34, 142, 1.1], [-48, 86, 1.05], [-74, 26, 1.0], [-110, 68, 1.1],
    [-258, 224, 1.25], [-174, 248, 1.2], [-115, 225, 1.15], [-335, 145, 1.2],
    [-362, 82, 1.15], [-320, 24, 1.1], [18, 198, 1.1], [28, 112, 1.05],
    // Upper dam shoulders & reservoir headlands
    [352, -542, 1.1], [299, -529, 1.1], [-410, -44, 1.15],
    [-395, -180, 1.15], [-285, -385, 1.1], [225, -490, 1.15],
  ];
  for (let gi = 0; gi < groveSites.length; gi++) {
    const [x, z, scale] = groveSites[gi];
    const count = low ? 5 : 11;
    for (let j = 0; j < count; j++) {
      const px = x + (arashiHash(x, j, gi) - 0.5) * 34;
      const pz = z + (arashiHash(z, j, gi + 11) - 0.5) * 32;
      if (!isClearOfAllEdges(route, px, pz, 5.2)) continue;
      if (polyClearance(ARASHI_GORGE_RIVER_POLY, px, pz) < 3.5) continue;
      if (polyClearance(ARASHI_UPPER_RESERVOIR_POLY, px, pz) < 4.5) continue;
      const height = (6.8 + arashiHash(px, pz, gi) * 10.5) * scale;
      const tint = 0.80 + arashiHash(px, pz, gi + 31) * 0.44;
      emitAlpineConifer(pos, norm, col, px, 0, pz, height, tint, gi * 13 + j, low);
    }
  }
}

// Project the cliff triangles onto jittered planting sites. Take the uppermost
// surface so trees on a tunnel roof never start inside the bore.
function forest(pos: number[], norm: number[], col: number[], lots: SceneryLots, low: boolean) {
  const step = low ? 12 : 9;
  const width = Math.ceil(1200/step);
  const size = width*width;
  const xs = new Float32Array(size), zs = new Float32Array(size);
  const heights = new Float32Array(size).fill(-0.15);
  const slopes = new Float32Array(size).fill(1);
  for (let i=0;i<size;i++) {
    xs[i] = -630+(i%width+arashiHash(i,7)*0.85)*step;
    zs[i] = -790+(Math.floor(i/width)+arashiHash(i,8)*0.85)*step;
  }
  for (let k=0;k<pos.length;k+=9) {
    const x=pos[k], z=pos[k+2], ax=pos[k+3]-x, az=pos[k+5]-z, bx=pos[k+6]-x, bz=pos[k+8]-z;
    const det=ax*bz-az*bx;
    if (Math.abs(det)<0.001) continue;
    const left=Math.max(0,Math.floor((630+x+Math.min(0,ax,bx))/step));
    const right=Math.min(width-1,Math.floor((630+x+Math.max(0,ax,bx))/step));
    const top=Math.max(0,Math.floor((790+z+Math.min(0,az,bz))/step));
    const bottom=Math.min(width-1,Math.floor((790+z+Math.max(0,az,bz))/step));
    for (let j=top;j<=bottom;j++) for (let a=left;a<=right;a++) {
      const i=j*width+a, dx=xs[i]-x, dz=zs[i]-z;
      const u=(dx*bz-dz*bx)/det, v=(dz*ax-dx*az)/det;
      if (u<0 || v<0 || u+v>1) continue;
      const y=pos[k+1]*(1-u-v)+u*pos[k+4]+v*pos[k+7];
      if (y>heights[i]) {
        heights[i]=y;
        slopes[i]=Math.abs(norm[k+1]);
      }
    }
  }
  const waters = [ARASHI_UPPER_RESERVOIR_POLY,ARASHI_GORGE_RIVER_POLY].map(p =>
    [p.map(v=>v[0]),p.map(v=>v[1])]);
  for (let i=0;i<size;i++) {
    const x=xs[i], z=zs[i], y=heights[i];
    if (slopes[i]<0.42 || y>64 || !lots.free(x,z,4,4)) continue;
    if (waters.some(([a,b])=>polygonSignedDistance(a,b,x,z)<5)) continue;
    const distance=lots.distance(x,z);
    if (distance>185 || (distance>110 && y<1)) continue;
    const patch=Math.sin(x*0.033+Math.cos(z*0.05))+Math.cos(z*0.046+x*0.017);
    if (arashiHash(x,z,10)>0.66+patch*0.29) continue;
    const height=(9+arashiHash(x,z,11)*12)*(1-y/180);
    const tint=0.72+arashiHash(x,z,12)*0.54;
    emitAlpineConifer(pos, norm, col, x, y, z, height, tint, i, low || distance > 110);
  }
}

export function emitArashiTerrain(batches: CityBatches, route: NetworkRoute, low: boolean, lots: SceneryLots): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];

  // 1. East Canyon Rim Massif behind S0/S1 & wrapping around S2a Intake Switchback (x > +120..+430)
  buildCliffWall(
    pos, norm, col, low,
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
    pos, norm, col, low,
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
    pos, norm, col, low,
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
    pos, norm, col, low,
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

  // 4b. Distant layered twilight mountain silhouette ridges framing the outer South, West & East horizons
  buildCliffWall(
    pos, norm, col, low,
    [
      [-480, 340, 108],
      [-280, 445, 126],
      [-80, 470, 134],
      [125, 425, 118],
      [255, 295, 102],
    ],
    1, -4.0, 160, 29.3,
  );
  buildCliffWall(
    pos, norm, col, low,
    [
      [215, 240, 96],
      [285, 60, 108],
      [345, -145, 118],
      [485, -350, 128],
    ],
    1, -4.0, 155, 37.1,
  );

  // 5. Rock-cut overburden mantles sweeping cleanly over damTunnelWest & damTunnelEast
  buildTunnelMountainMantles(pos, norm, col, route, low);

  // Near ridges carry the two shoulders of the dam down into the valley.
  buildCliffWall(pos, norm, col, low, [
    [93,-405,24], [118,-415,44], [138,-425,49], [159,-430,38],
  ], 1, -4, 21, 8);
  buildCliffWall(pos, norm, col, low, [
    [-129,-425,32], [-156,-409,58], [-173,-367,52], [-198,-311,38],
  ], 1, -4, 27, 19);
  buildCliffWall(pos, norm, col, low, [
    [-49,-216,22], [-54,-150,37], [-66,-71,30], [-96,10,26],
  ], 1, -4, 30, 4);
  buildCliffWall(pos, norm, col, low, [
    [-335,-126,38], [-285,-76,57], [-220,-55,44], [-198,-124,53], [-208,-195,22],
  ], 1, -4, 46, 3);

  forest(pos, norm, col, lots, low);
  addRockBanks(pos, norm, col, route, low);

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
  mat.customProgramCacheKey = () => `arashi-terrain-dusk-v2-${low ? 'l' : 'h'}`;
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
            // Warm sunset/twilight rim from WNW + deep violet-indigo dusk zenith fill
            float rimKey = pow(max(0.0, dot(wn, normalize(vec3(-0.68, 0.42, -0.60)))), 1.4);
            vec3 twilightSky = mix(vec3(0.08, 0.075, 0.14), vec3(0.20, 0.18, 0.30), skyUp);
            vec3 sunsetRim = vec3(0.28, 0.14, 0.16) * rimKey;
            float gorgeBand = exp(-max(0.0, vArashiPos.y - 24.0) * 0.045);
            vec3 sodiumBounce = vec3(0.11, 0.075, 0.04) * gorgeBand * (1.0 - abs(wn.y) * 0.5);
            float depth = smoothstep(65.0, 430.0, distance(cameraPosition, vArashiPos));
            totalEmissiveRadiance += (diffuseColor.rgb * (twilightSky * 1.62 + sunsetRim * 1.48 + sodiumBounce)
                + vec3(0.016,0.018,0.046) * depth) * ng;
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
