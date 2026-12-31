// Shared Node-safe heading, hash, and road/water clearance helpers for circuit district passes.
// Extracted verbatim from the per-circuit *Common.ts copies — bit-identical math, no placement shifts.
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import { polygonSignedDistance } from './cityPlanning';

/** Plan heading (THREE rotation.y convention: local +Z = (sin yaw, cos yaw)). */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Deterministic local hash in [0, 1) — never touches shared city RNG streams. */
export function sinHash(a: number, b: number, salt = 0): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Signed distance outside a closed XZ polygon (> 0 outside, < 0 inside). */
export function polyClearance(poly: readonly (readonly [number, number])[], x: number, z: number): number {
  const xs = new Float64Array(poly.length);
  const zs = new Float64Array(poly.length);
  for (let i = 0; i < poly.length; i++) {
    xs[i] = poly[i][0];
    zs[i] = poly[i][1];
  }
  return polygonSignedDistance(xs, zs, x, z);
}

/** Signed distance outside the route waterfront water polygon (> 0 = on land, < 0 = in water). */
export function waterfrontClearance(route: NetworkRoute, x: number, z: number): number {
  const water = route.definition.waterfront?.water;
  if (!water) return 999;
  return polyClearance(water, x, z);
}

/** Checks whether `(x, z)` maintains at least `margin` metres outside every compiled road ribbon/barrier. */
export function isClearOfAllEdges(route: NetworkRoute, x: number, z: number, margin = 2.0): boolean {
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
      if (lat > -(lo + margin) && lat < ro + margin) return false;
    }
  }
  return true;
}

/**
 * Checks 3D clearance of world point `(x, y, z)` against every compiled road ribbon.
 * Vertical band filtering respects 3D-stacked splits/crossings so structures under an
 * overhead deck stay valid while never entering any deck.
 */
export function isClearOfRoadsBand(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  padHoriz = 2.0,
  minVertClear = 6.2,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i++) {
      const roadY = e.py[i];
      if (y < roadY - 0.35 || y > roadY + minVertClear) continue;
      const half = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      const d = Math.hypot(e.px[i] - x, e.pz[i] - z);
      if (d < half + padHoriz) return false;
    }
  }
  return true;
}

/**
 * Checks whether a vertical column / box centered at `(x, z)` spanning `[yMin, yMax]` stays clear
 * of every road's drivable clearance envelope (accounting for stacked decks).
 */
export function isClearOfRoadEnvelope(
  route: NetworkRoute,
  x: number,
  z: number,
  yMin: number,
  yMax: number,
  margin = 1.6,
  headroom = 7.4,
): boolean {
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
        const roadY = Math.max(e.py[i], e.py[i + 1]);
        const roadMinY = Math.min(e.py[i], e.py[i + 1]) - 0.35;
        if (yMax > roadMinY && yMin < roadY + headroom) return false;
      }
    }
  }
  return true;
}


/** Exact per-edge AABB broadphase boxes used by forest clearance oracles. */
export interface RoadClearanceBox {
  e: CompiledEdge;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function buildRoadClearanceBoxes(route: NetworkRoute, padExtra = 14.0): RoadClearanceBox[] {
  return route.compiledEdges.map(e => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxOff = 0;
    for (let i = 0; i < e.sampleCount; i++) {
      const x = e.px[i], z = e.pz[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      const off = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      if (off > maxOff) maxOff = off;
    }
    const pad = maxOff + padExtra;
    return { e, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  });
}

export interface RoadCylinderClearanceOptions {
  x: number;
  z: number;
  radius: number;
  /** Extra along-track padding beyond `radius` (Arashi/Kurogane use 1 m). */
  alongPad?: number;
  /** Extra lateral padding beyond `radius` (Kurogane uses 0.65 m). */
  lateralExtra?: number;
  /** How the broadphase box is expanded by `radius`; Arashi/Kurogane keep their original comparison form. */
  boxPadMode?: 'none' | 'add' | 'subtract';
  /** Return true when the vertical span overlaps the road clearance band at this segment. */
  overlaps: (
    e: CompiledEdge,
    i: number,
    minRoadY: number,
    maxRoadY: number,
  ) => boolean;
}

/** Shared vertical-cylinder versus road-ribbon clearance loop for forest/craft oracles. */
export function isClearOfRoadCylinder(
  boxes: readonly RoadClearanceBox[],
  opts: RoadCylinderClearanceOptions,
): boolean {
  const { x, z, radius } = opts;
  const alongPad = opts.alongPad ?? 0;
  const lateralExtra = opts.lateralExtra ?? 0;
  const boxMode = opts.boxPadMode ?? 'none';
  for (let bi = 0; bi < boxes.length; bi++) {
    const eb = boxes[bi];
    if (boxMode === 'add') {
      if (x + radius < eb.minX || x - radius > eb.maxX || z + radius < eb.minZ || z - radius > eb.maxZ) continue;
    } else if (boxMode === 'subtract') {
      if (x < eb.minX - radius || x > eb.maxX + radius || z < eb.minZ - radius || z > eb.maxZ + radius) continue;
    } else if (x < eb.minX || x > eb.maxX || z < eb.minZ || z > eb.maxZ) {
      continue;
    }
    const e = eb.e;
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -(radius + alongPad) || along > len + radius + alongPad) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]) + radius + lateralExtra;
      const ro = Math.abs(e.rightRibbonOffsets[i]) + radius + lateralExtra;
      if (lat > -lo && lat < ro) {
        const minRoadY = Math.min(e.py[i], e.py[i + 1]);
        const maxRoadY = Math.max(e.py[i], e.py[i + 1]);
        if (opts.overlaps(e, i, minRoadY, maxRoadY)) return false;
      }
    }
  }
  return true;
}

/** Minimum horizontal distance from `(x, z)` to road centrelines sampled at `stride`. */
export function minRoadDistance(boxes: readonly RoadClearanceBox[], x: number, z: number, stride = 3): number {
  let best = Infinity;
  for (let bi = 0; bi < boxes.length; bi++) {
    const e = boxes[bi].e;
    for (let i = 0; i < e.sampleCount; i += stride) {
      const d = Math.hypot(x - e.px[i], z - e.pz[i]);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Point-in-ribbon check using sampled centre points (Kazan district pass stride-2 form). */
export function isClearOfAllEdgesSampled(
  route: NetworkRoute,
  x: number,
  z: number,
  margin: number,
  stride = 2,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount; i += stride) {
      const half = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i])) + margin;
      if (Math.hypot(e.px[i] - x, e.pz[i] - z) < half) return false;
    }
  }
  return true;
}

/** 3D point-vs-road-ribbon band check with segment projection (Tatsumi district props/scenery). */
export function isClearOfRoadBandProjected(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  margin = 2.0,
  below = 1.5,
  above = 7.5,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], az = e.pz[i], bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]) + margin;
      const ro = Math.abs(e.rightRibbonOffsets[i]) + margin;
      if (lat > -lo && lat < ro) {
        const roadY = 0.5 * (e.py[i] + e.py[i + 1]);
        if (y >= roadY - below && y <= roadY + above) return false;
      }
    }
  }
  return true;
}
