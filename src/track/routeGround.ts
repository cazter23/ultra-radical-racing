// Builds 3D road-surface triangles from a NetworkRoute's ribbons for GroundIndex. Node-safe.
import type { NetworkRoute } from './NetworkRoute';

export interface GroundTriangles {
  vertices: Float32Array;
  indices: Uint32Array;
}

/**
 * Triangulates the route's paved surface (from left barrier inner face to right barrier inner face,
 * or road width when a barrier is absent) into a shared-vertex triangle mesh with upward (+Y)
 * normals, ready for `GroundIndex.addGround(vertices, indices)`.
 *
 * Consecutive edges share exact seam vertex indices (including the final-to-first closure),
 * leaving zero gaps or vertical steps at edge joins. If a future city route traverses the same
 * physical edge more than once, its triangles are emitted only once.
 */
export function buildRouteGroundMesh(route: NetworkRoute): GroundTriangles {
  const n = route.n;
  const vertices = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const px = route.px[i];
    const py = route.py[i];
    const pz = route.pz[i];
    const rx = -route.planTz[i];
    const rz = route.planTx[i];
    const leftOff = route.leftBarrierOffsets[i];
    const rightOff = route.rightBarrierOffsets[i];
    const base = i * 6;
    vertices[base] = px + rx * leftOff;
    vertices[base + 1] = py;
    vertices[base + 2] = pz + rz * leftOff;
    vertices[base + 3] = px + rx * rightOff;
    vertices[base + 4] = py;
    vertices[base + 5] = pz + rz * rightOff;
  }

  // Deduplicate by physical edge ID so a repeated edge never emits overlapping coplanar triangles.
  const emittedEdges = new Set<string>();
  const indexList: number[] = [];
  for (const occ of route.occurrences) {
    if (emittedEdges.has(occ.edgeId)) continue;
    emittedEdges.add(occ.edgeId);
    for (let k = 0; k < occ.segmentCount; k++) {
      const i = occ.firstSegment + k;
      const j = (i + 1) % n;
      const a = i * 2;
      const b = j * 2;
      // Upward (+Y) counter-clockwise winding viewed from +Y: (L0, R0, L1) and (R0, R1, L1).
      indexList.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  return { vertices, indices: new Uint32Array(indexList) };
}
