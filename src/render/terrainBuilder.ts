// Shared, Node-safe terrain planning helpers: road-clearance math, cross-section ribbon
// triangulation, and the build-time spatial elevation sampler used by circuit terrain builders.
import type { NetworkRoute } from '../track/NetworkRoute';

export interface TerrainPoint {
  x: number;
  y: number;
  z: number;
}

/** Sampled terrain surface result at world `(x, z)`. */
export interface TerrainSample {
  /** Finished elevation Y in metres (`-0.15` when on base biome floor). */
  y: number;
  /** Upward normal component `ny in [0, 1]` (`1` = flat, `< 0.55` = steep cliff). */
  ny: number;
  /** True when `(x, z)` hit an authored 3D terrain triangle rather than falling back to the base floor. */
  onTerrain: boolean;
}

/** Build-time spatial triangle query for planting instanced scenery flush on 3D terrain. */
export interface TerrainSurface {
  sample(x: number, z: number): TerrainSample;
}

/** Returns the lowest nearby road elevation if `(x, z)` lies over/under a road ribbon, else `Infinity`. */
export function lowestRoadYAt(route: NetworkRoute, x: number, z: number, margin = 2.4): number {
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

/** Clamps a terrain vertex Y safely below any overhead road deck so under-viaduct slopes never clip decks. */
export function clampUnderRoad(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  margin = 2.6,
  viaductClearance = 1.85,
): number {
  const ry = lowestRoadYAt(route, x, z, margin);
  if (ry === Infinity) return y;
  // On ground-level roads (ry < 1.5), sink strictly below -0.45 m; under viaducts, leave >= viaductClearance below deck!
  return ry < 1.5 ? Math.min(y, -0.45) : Math.min(y, ry - viaductClearance);
}

export interface TerrainRibbonOptions {
  flipWinding?: boolean;
  capEnds?: boolean;
  capBaseY?: number | 'ring0';
}

/** Triangulates cross-section rings into a faceted ridge ribbon with optional closed end caps. */
export function emitTerrainRibbon(
  rings: readonly (readonly TerrainPoint[])[],
  emitTri: (a: TerrainPoint, b: TerrainPoint, c: TerrainPoint) => void,
  options?: TerrainRibbonOptions,
): void {
  const flipWinding = options?.flipWinding ?? true;
  const capEnds = options?.capEnds ?? true;
  const capBaseY = options?.capBaseY ?? -2.4;
  if (rings.length < 2) return;
  const cols = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const p00 = r0[c];
      const p01 = r0[c + 1];
      const p10 = r1[c];
      const p11 = r1[c + 1];
      const alt = (r + c) % 2 === 0;
      if (!flipWinding) {
        if (alt) {
          emitTri(p00, p10, p11);
          emitTri(p00, p11, p01);
        } else {
          emitTri(p00, p10, p01);
          emitTri(p10, p11, p01);
        }
      } else {
        if (alt) {
          emitTri(p00, p11, p10);
          emitTri(p00, p01, p11);
        } else {
          emitTri(p00, p01, p10);
          emitTri(p10, p01, p11);
        }
      }
    }
  }
  if (!capEnds) return;
  const closeCap = (ring: readonly TerrainPoint[], reverse: boolean) => {
    const hub: TerrainPoint = {
      x: (ring[0].x + ring[ring.length - 1].x) * 0.5,
      y: capBaseY === 'ring0' ? ring[0].y : capBaseY,
      z: (ring[0].z + ring[ring.length - 1].z) * 0.5,
    };
    for (let c = 0; c < ring.length - 1; c++) {
      if (reverse) emitTri(hub, ring[c + 1], ring[c]);
      else emitTri(hub, ring[c], ring[c + 1]);
    }
  };
  closeCap(rings[0], flipWinding);
  closeCap(rings[rings.length - 1], !flipWinding);
}

/** Builds a fast 2D spatial grid triangle sampler (`O(1)` per query) over emitted terrain triangles. */
export function buildTerrainSurfaceSampler(
  pos: ArrayLike<number>,
  norm: ArrayLike<number>,
  cellSize = 24,
  minNy = 0.05,
): TerrainSurface {
  const invCell = 1 / cellSize;
  const buckets = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 16384) * 32768 + (cz + 16384);
  const triCount = Math.floor(pos.length / 9);

  for (let t = 0; t < triCount; t++) {
    const o = t * 9;
    // Skip downward/vertical-backfacing triangles for top-surface height queries
    if (norm[o + 1] <= minNy) continue;
    const ax = pos[o], az = pos[o + 2];
    const bx = pos[o + 3], bz = pos[o + 5];
    const cx = pos[o + 6], cz = pos[o + 8];
    const minCx = Math.floor(Math.min(ax, bx, cx) * invCell);
    const maxCx = Math.floor(Math.max(ax, bx, cx) * invCell);
    const minCz = Math.floor(Math.min(az, bz, cz) * invCell);
    const maxCz = Math.floor(Math.max(az, bz, cz) * invCell);
    for (let ix = minCx; ix <= maxCx; ix++) {
      for (let iz = minCz; iz <= maxCz; iz++) {
        const k = key(ix, iz);
        let list = buckets.get(k);
        if (!list) buckets.set(k, (list = []));
        list.push(t);
      }
    }
  }

  return {
    sample(x: number, z: number): TerrainSample {
      const list = buckets.get(key(Math.floor(x * invCell), Math.floor(z * invCell)));
      if (!list) return { y: -0.15, ny: 1.0, onTerrain: false };
      let bestY = -Infinity;
      let bestNy = 1.0;
      for (let i = 0; i < list.length; i++) {
        const o = list[i] * 9;
        const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
        const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
        const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
        const v0x = cx - ax, v0z = cz - az;
        const v1x = bx - ax, v1z = bz - az;
        const v2x = x - ax, v2z = z - az;
        const det = v0x * v1z - v0z * v1x;
        if (Math.abs(det) < 1e-6) continue;
        const invDet = 1 / det;
        const u = (v2x * v1z - v2z * v1x) * invDet;
        const v = (v0x * v2z - v0z * v2x) * invDet;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
          const y = ay + u * (cy - ay) + v * (by - ay);
          if (y > bestY) {
            bestY = y;
            bestNy = norm[o + 1];
          }
        }
      }
      if (bestY === -Infinity) return { y: -0.15, ny: 1.0, onTerrain: false };
      return { y: bestY, ny: bestNy, onTerrain: true };
    },
  };
}
