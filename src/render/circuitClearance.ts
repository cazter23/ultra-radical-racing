// Shared Node-safe heading, hash, and road/water clearance helpers for circuit district passes.
// Extracted verbatim from the per-circuit *Common.ts copies — bit-identical math, no placement shifts.
import type { NetworkRoute } from '../track/NetworkRoute';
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
