// Builds 3D road-surface triangles from a NetworkRoute's ribbons, junction patches, and blocked-arm aprons. Node-safe.
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';

const BLOCKED_APRON_EXTRA = 2.0; // m ground apron past barricadeSetback (C1A-DESIGN §1.3)
const TWIST_SUBDIVIDE_TRIGGER = 0.01; // subdivide curved sloped edges when quad slope twist > 1.0%
const TARGET_STRIP_TWIST = 0.003; // target <= 0.3% slope twist per strip
const MAX_CROSS_STRIPS = 16;

export interface GroundTriangles {
  vertices: Float32Array;
  indices: Uint32Array;
}

/**
 * Triangulates the network's paved surface (all physical edges from left barrier inner face to
 * right barrier inner face, shared-vertex junction patches, and blocked-street ground aprons)
 * into a shared-vertex triangle mesh with upward (+Y) normals for `GroundIndex.addGround()`.
 *
 * Consecutive edges, junction mouths, and blocked-street aprons share exact seam vertex indices
 * with zero T-junctions, leaving 0.000 mm gaps and 0.000 mm vertical steps.
 */
export function buildRouteGroundMesh(
  route: NetworkRoute,
  // Optional render metadata. Report the source row before its edge identity is lost at welded seams.
  visitRow?: (edge: CompiledEdge, sample: number, indices: Uint32Array) => void,
): GroundTriangles {
  const uniqueRouteEdges = new Set(route.occurrences.map(o => o.edgeId));
  const isSimpleRouteOnly = route.junctions.length === 0 && route.compiledEdges.length === uniqueRouteEdges.size;

  // Preserve the exact legacy vertex/index buffer layout for simple junction-free routes (e.g. elevation fixture).
  if (isSimpleRouteOnly) {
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
    const emittedEdges = new Set<string>();
    const indexList: number[] = [];
    for (const occ of route.occurrences) {
      if (visitRow) {
        const edge = route.edgeById(occ.edgeId)!;
        for (let k = 0; k < occ.segmentCount; k++) {
          const a = (occ.firstSegment + k) * 2;
          if (occ.direction === 1) visitRow(edge, k, new Uint32Array([a, a + 1]));
          else visitRow(edge, occ.segmentCount - k, new Uint32Array([a + 1, a]));
        }
      }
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

  // General network path: all physical edges + shared-vertex junction patches + blocked-street aprons.
  const verts: number[] = [];
  const indexList: number[] = [];
  const seamBuckets = new Map<string, number[]>();

  const addRawVertex = (x: number, y: number, z: number): number => {
    const idx = verts.length / 3;
    verts.push(x, y, z);
    return idx;
  };

  /** Allocates or reuses a seam vertex within 1e-6 m so touching seams share exact indices. */
  const addSeamVertex = (x: number, y: number, z: number): number => {
    const qx = Math.round(x * 1000);
    const qy = Math.round(y * 1000);
    const qz = Math.round(z * 1000);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = seamBuckets.get(`${qx + dx},${qy + dy},${qz + dz}`);
          if (!list) continue;
          for (const idx of list) {
            const vx = verts[idx * 3];
            const vy = verts[idx * 3 + 1];
            const vz = verts[idx * 3 + 2];
            if (Math.hypot(vx - x, vy - y, vz - z) <= 1e-6) return idx;
          }
        }
      }
    }
    const idx = addRawVertex(x, y, z);
    const key = `${qx},${qy},${qz}`;
    let list = seamBuckets.get(key);
    if (!list) seamBuckets.set(key, list = []);
    list.push(idx);
    return idx;
  };

  // Track which sample indices on each edge are junction mouth seams (so setback mouths weld too).
  const mouthSampleByEdge = new Map<string, Set<number>>();
  const internalViaEdges = new Set<string>();
  for (const junc of route.junctions) {
    for (const viaId of junc.internalViaEdgeIds) internalViaEdges.add(viaId);
    for (const m of junc.mouths) {
      if (m.kind !== 'approach' || m.sampleIndex === undefined) continue;
      let set = mouthSampleByEdge.get(m.id);
      if (!set) mouthSampleByEdge.set(m.id, set = new Set());
      set.add(m.sampleIndex);
    }
  }

  // Exact edge ribbon vertex index lookup for junction mouth sharing.
  const edgeCornerIdx = new Map<string, number>();

  // 1. Emit every physical edge (route + off-route), skipping internal junction viaEdges covered by patches.
  for (const edge of route.compiledEdges) {
    if (internalViaEdges.has(edge.id)) continue;
    const mouthSamples = mouthSampleByEdge.get(edge.id);
    const m = edge.sampleCount;

    let maxTwist = 0;
    for (let i = 0; i < m - 1; i++) {
      const dy = Math.abs(edge.py[i + 1] - edge.py[i]);
      if (dy <= 1e-6) continue;
      const ds = Math.hypot(edge.px[i + 1] - edge.px[i], edge.pz[i + 1] - edge.pz[i]);
      if (ds <= 1e-6) continue;
      const dTheta = Math.hypot(-edge.planTz[i + 1] + edge.planTz[i], edge.planTx[i + 1] - edge.planTx[i]);
      const w = Math.max(
        edge.rightRibbonOffsets[i] - edge.leftRibbonOffsets[i],
        edge.rightRibbonOffsets[i + 1] - edge.leftRibbonOffsets[i + 1],
      );
      const twist = (dy / ds) * ((w * dTheta) / ds);
      if (twist > maxTwist) maxTwist = twist;
    }
    const strips = maxTwist > TWIST_SUBDIVIDE_TRIGGER
      ? Math.min(MAX_CROSS_STRIPS, Math.max(2, Math.ceil(maxTwist / TARGET_STRIP_TWIST)))
      : 1;

    const rows = new Array<Uint32Array>(m);
    for (let i = 0; i < m; i++) {
      const px = edge.px[i], py = edge.py[i], pz = edge.pz[i];
      const rx = -edge.planTz[i], rz = edge.planTx[i];
      const leftOff = edge.leftRibbonOffsets[i];
      const rightOff = edge.rightRibbonOffsets[i];
      const isSeam = i === 0 || i === m - 1 || (mouthSamples?.has(i) ?? false);

      if (isSeam || strips === 1) {
        const lx = px + rx * leftOff;
        const lz = pz + rz * leftOff;
        const rpx = px + rx * rightOff;
        const rpz = pz + rz * rightOff;
        const vl = isSeam ? addSeamVertex(lx, py, lz) : addRawVertex(lx, py, lz);
        const vr = isSeam ? addSeamVertex(rpx, py, rpz) : addRawVertex(rpx, py, rpz);
        rows[i] = new Uint32Array([vl, vr]);
        if (isSeam) {
          edgeCornerIdx.set(`${edge.id}:${i}:left`, vl);
          edgeCornerIdx.set(`${edge.id}:${i}:right`, vr);
        }
      } else {
        const row = new Uint32Array(strips + 1);
        for (let k = 0; k <= strips; k++) {
          const off = leftOff + (rightOff - leftOff) * (k / strips);
          row[k] = addRawVertex(px + rx * off, py, pz + rz * off);
        }
        rows[i] = row;
      }
      visitRow?.(edge, i, rows[i]);
    }

    for (let i = 0; i < m - 1; i++) {
      const rowA = rows[i];
      const rowB = rows[i + 1];
      if (rowA.length === rowB.length) {
        for (let k = 0; k < rowA.length - 1; k++) {
          // Upward (+Y) counter-clockwise winding viewed from +Y: (L0, R0, L1) and (R0, R1, L1).
          indexList.push(rowA[k], rowA[k + 1], rowB[k], rowA[k + 1], rowB[k + 1], rowB[k]);
        }
      } else if (rowA.length === 2) {
        const l0 = rowA[0], r0 = rowA[1], kMax = rowB.length - 1, mid = kMax >> 1;
        for (let k = 0; k < mid; k++) indexList.push(l0, rowB[k + 1], rowB[k]);
        indexList.push(l0, r0, rowB[mid]);
        for (let k = mid; k < kMax; k++) indexList.push(r0, rowB[k + 1], rowB[k]);
      } else {
        const l1 = rowB[0], r1 = rowB[1], kMax = rowA.length - 1, mid = kMax >> 1;
        for (let k = 0; k < mid; k++) indexList.push(rowA[k], rowA[k + 1], l1);
        indexList.push(rowA[mid], r1, l1);
        for (let k = mid; k < kMax; k++) indexList.push(rowA[k], rowA[k + 1], r1);
      }
    }
  }

  // 2. Emit shared-vertex junction patches and blocked-street ground aprons.
  for (const junc of route.junctions) {
    const vCenter = addRawVertex(junc.cx, junc.y, junc.cz);
    const blockedCorners = new Map<string, { start?: number; end?: number }>();
    const ring: number[] = [];

    for (const bv of junc.boundary) {
      let idx: number;
      if (bv.edgeRef) {
        const key = `${bv.edgeRef.edgeId}:${bv.edgeRef.sampleIndex}:${bv.edgeRef.side}`;
        idx = edgeCornerIdx.get(key) ?? addSeamVertex(bv.x, bv.y, bv.z);
      } else {
        idx = addSeamVertex(bv.x, bv.y, bv.z);
        if (bv.blockedRef) {
          let rec = blockedCorners.get(bv.blockedRef.armId);
          if (!rec) blockedCorners.set(bv.blockedRef.armId, rec = {});
          rec[bv.blockedRef.corner] = idx;
        }
      }
      if (ring.length === 0 || ring[ring.length - 1] !== idx) ring.push(idx);
    }
    if (ring.length > 1 && ring[0] === ring[ring.length - 1]) ring.pop();

    // Star-fan triangulation from centroid (vCenter, ring[k], ring[k+1]) with exact +Y upward normal.
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      if (a !== b) indexList.push(vCenter, a, b);
    }

    // Blocked-street ground aprons: extend barricadeSetback + 2 m past the mouth, sharing exact mouth vertices.
    for (const arm of junc.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const outRightX = -dz;
      const outRightZ = dx;
      const hw = arm.width * 0.5;
      const ox = arm.origin[0];
      const oz = arm.origin[2];
      const depth = arm.barricadeSetback + BLOCKED_APRON_EXTRA;

      const rec = blockedCorners.get(arm.id);
      const vStart = rec?.start ?? addSeamVertex(ox + outRightX * hw, junc.y, oz + outRightZ * hw);
      const vEnd = rec?.end ?? addSeamVertex(ox - outRightX * hw, junc.y, oz - outRightZ * hw);
      const vFarStart = addRawVertex(ox + dx * depth + outRightX * hw, junc.y, oz + dz * depth + outRightZ * hw);
      const vFarEnd = addRawVertex(ox + dx * depth - outRightX * hw, junc.y, oz + dz * depth - outRightZ * hw);

      // Upward (+Y) CCW viewed from +Y: (vEnd, vStart, vFarEnd) and (vStart, vFarStart, vFarEnd).
      indexList.push(vEnd, vStart, vFarEnd, vStart, vFarStart, vFarEnd);
    }
  }

  return { vertices: new Float32Array(verts), indices: new Uint32Array(indexList) };
}
