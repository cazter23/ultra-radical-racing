// Authoring validator for multi-edge 3D road networks. Node-safe, zero Three.js/DOM dependencies.
import type {
  NetworkEdgeDefinition, NetworkRouteDefinition, PlanSegment, RoadProfile, VerticalSegment,
} from './route';

/** Maximum allowed 3D position gap or vertical step at any seam (m). See decision 0011 risk 12. */
export const MAX_SEAM_GAP = 0.001; // 1 mm
/** Minimum vertical separation between stacked road surfaces (m). See decision 0011 §2. */
export const MIN_DECK_SURFACE_CLEARANCE = 5.0;
/** Minimum vertical clearance from lower road surface to upper deck underside (m). See decision 0011 §2. */
export const MIN_DECK_HEADROOM = 3.0;
/** Default launch acceleration a_L (m/s²) from decision 0011 §3 for crest launch-speed reporting. */
const DEFAULT_LAUNCH_ACCEL = 24;

export interface CrestReport {
  edgeId: string;
  startU: number;
  endU: number;
  radius: number;
  launchSpeed: number;
  flaggedJump: boolean;
}

export interface ValidationReport {
  minSurfaceClearance: number;
  minHeadroom: number;
  maxSeamGap: number;
  maxSeamVerticalStep: number;
  crests: readonly CrestReport[];
}

/** Ribbon segment record passed from the compiler into the stacked-deck clearance check. */
export interface CompiledRibbonSegment {
  edgeId: string;
  occurrence: number;
  sMid: number;
  slabThickness: number;
  /** Quad corners in XZ (left0, right0, right1, left1) and heights at start (y0) and end (y1). */
  lx0: number; lz0: number;
  rx0: number; rz0: number;
  rx1: number; rz1: number;
  lx1: number; lz1: number;
  y0: number;
  y1: number;
  /** Centreline endpoints in XZ for interpolating y across the quad. */
  ax: number; az: number;
  bx: number; bz: number;
}

/** Validates profile definitions (positive widths, zero bank, lane bounds, barrier offsets). */
export function validateProfiles(profiles: Readonly<Record<string, RoadProfile>>): void {
  const entries = Object.entries(profiles);
  if (entries.length === 0) throw new Error('NetworkRoute requires at least one profile');
  for (const [name, p] of entries) {
    if (!Number.isFinite(p.leftWidth) || p.leftWidth <= 0 || !Number.isFinite(p.rightWidth) || p.rightWidth <= 0) {
      throw new Error(`Profile "${name}" requires positive finite leftWidth and rightWidth`);
    }
    if (p.bank !== 0) {
      throw new Error(`Profile "${name}" has non-zero bank (${p.bank}); bank is not supported yet`);
    }
    for (const lane of p.lanes) {
      if (!Number.isFinite(lane.centre) || lane.centre < -p.leftWidth || lane.centre > p.rightWidth) {
        throw new Error(
          `Profile "${name}" lane "${lane.id}" centre ${lane.centre} lies outside [-${p.leftWidth}, ${p.rightWidth}]`,
        );
      }
    }
    if (p.leftBarrier) {
      const b = p.leftBarrier;
      if (!Number.isFinite(b.offset) || b.offset > -p.leftWidth) {
        throw new Error(
          `Profile "${name}" leftBarrier offset ${b.offset} intrudes inside leftWidth (-${p.leftWidth})`,
        );
      }
      if (!Number.isFinite(b.height) || b.height <= 0 || !Number.isFinite(b.thickness) || b.thickness <= 0) {
        throw new Error(`Profile "${name}" leftBarrier requires positive height and thickness`);
      }
    }
    if (p.rightBarrier) {
      const b = p.rightBarrier;
      if (!Number.isFinite(b.offset) || b.offset < p.rightWidth) {
        throw new Error(
          `Profile "${name}" rightBarrier offset ${b.offset} intrudes inside rightWidth (+${p.rightWidth})`,
        );
      }
      if (!Number.isFinite(b.height) || b.height <= 0 || !Number.isFinite(b.thickness) || b.thickness <= 0) {
        throw new Error(`Profile "${name}" rightBarrier requires positive height and thickness`);
      }
    }
  }
}

/** Validates a single plan segment's parameters. */
export function validatePlanSegment(edgeId: string, index: number, seg: PlanSegment): void {
  if (seg.kind === 'line') {
    const len = Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]);
    if (!Number.isFinite(len) || len <= 1e-9) {
      throw new Error(`Edge "${edgeId}" plan segment ${index} (line) has zero or non-finite length`);
    }
  } else if (seg.kind === 'arc') {
    if (!Number.isFinite(seg.radius) || seg.radius <= 0) {
      throw new Error(`Edge "${edgeId}" plan segment ${index} (arc) requires positive radius`);
    }
    if (!Number.isFinite(seg.startAngle) || !Number.isFinite(seg.sweep) || Math.abs(seg.sweep) <= 1e-9) {
      throw new Error(`Edge "${edgeId}" plan segment ${index} (arc) requires non-zero finite sweep`);
    }
  } else {
    for (const [x, z] of seg.controls) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        throw new Error(`Edge "${edgeId}" plan segment ${index} (cubic) has non-finite control point`);
      }
    }
  }
}

/** Validates an edge's vertical profile against its compiled plan length. */
export function validateVerticalProfile(edge: NetworkEdgeDefinition, planLength: number): void {
  const v = edge.vertical;
  if (!v) return;
  if (!Number.isFinite(v.startY)) {
    throw new Error(`Edge "${edge.id}" vertical profile startY must be finite`);
  }
  if (v.segments.length === 0) return;
  let totalLen = 0;
  let prevGrade: number | null = null;
  for (let i = 0; i < v.segments.length; i++) {
    const seg: VerticalSegment = v.segments[i];
    if (seg.kind === 'grade') {
      if (!Number.isFinite(seg.length) || seg.length < 0 || !Number.isFinite(seg.grade)) {
        throw new Error(`Edge "${edge.id}" vertical segment ${i} (grade) has invalid length or grade`);
      }
      if (prevGrade !== null && Math.abs(seg.grade - prevGrade) > 1e-6) {
        throw new Error(
          `Edge "${edge.id}" vertical segment ${i} grade discontinuity: ${prevGrade} -> ${seg.grade}`,
        );
      }
      totalLen += seg.length;
      prevGrade = seg.grade;
    } else {
      if (!Number.isFinite(seg.radius) || seg.radius <= 0) {
        throw new Error(`Edge "${edge.id}" vertical segment ${i} (curve) requires positive radius`);
      }
      if (!Number.isFinite(seg.fromGrade) || !Number.isFinite(seg.toGrade) || seg.fromGrade === seg.toGrade) {
        throw new Error(`Edge "${edge.id}" vertical segment ${i} (curve) requires distinct finite grades`);
      }
      if (prevGrade !== null && Math.abs(seg.fromGrade - prevGrade) > 1e-6) {
        throw new Error(
          `Edge "${edge.id}" vertical segment ${i} grade discontinuity: ${prevGrade} -> ${seg.fromGrade}`,
        );
      }
      totalLen += seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
      prevGrade = seg.toGrade;
    }
  }
  if (Math.abs(totalLen - planLength) > MAX_SEAM_GAP) {
    throw new Error(
      `Edge "${edge.id}" vertical profile length ${totalLen.toFixed(4)} m does not match plan length ${planLength.toFixed(4)} m`,
    );
  }
}

/** Validates top-level definition references (unique edges, valid route traversals, slab thickness). */
export function validateDefinitionStructure(definition: NetworkRouteDefinition): void {
  validateProfiles(definition.profiles);
  if (definition.edges.length === 0) throw new Error('NetworkRoute requires at least one edge');
  if (definition.route.length === 0) throw new Error('NetworkRoute requires at least one traversal');
  const seen = new Set<string>();
  for (const edge of definition.edges) {
    if (seen.has(edge.id)) throw new Error(`Duplicate edge id "${edge.id}"`);
    seen.add(edge.id);
    if (!definition.profiles[edge.profile]) {
      throw new Error(`Edge "${edge.id}" references unknown profile "${edge.profile}"`);
    }
    if (edge.plan.length === 0) throw new Error(`Edge "${edge.id}" requires at least one plan segment`);
    if (edge.slabThickness !== undefined && (!Number.isFinite(edge.slabThickness) || edge.slabThickness < 0)) {
      throw new Error(`Edge "${edge.id}" slabThickness must be finite and non-negative`);
    }
    for (let i = 0; i < edge.plan.length; i++) validatePlanSegment(edge.id, i, edge.plan[i]);
  }
  for (let i = 0; i < definition.route.length; i++) {
    const t = definition.route[i];
    if (!seen.has(t.edgeId)) throw new Error(`Route traversal ${i} references unknown edge "${t.edgeId}"`);
    if (t.direction !== 1 && t.direction !== -1) {
      throw new Error(`Route traversal ${i} (${t.edgeId}) has invalid direction ${String(t.direction)}`);
    }
  }
}

/** Checks a seam between two consecutive route traversals (including final-to-first closure). */
export function validateSeam(
  fromId: string,
  toId: string,
  isClosure: boolean,
  endPos: readonly [number, number, number],
  startPos: readonly [number, number, number],
  endTanXZ: readonly [number, number],
  startTanXZ: readonly [number, number],
  endLeft: readonly [number, number, number],
  startLeft: readonly [number, number, number],
  endRight: readonly [number, number, number],
  startRight: readonly [number, number, number],
): { gap: number; verticalStep: number } {
  const dx = endPos[0] - startPos[0];
  const dy = endPos[1] - startPos[1];
  const dz = endPos[2] - startPos[2];
  const gap = Math.hypot(dx, dy, dz);
  const verticalStep = Math.abs(dy);
  if (gap > MAX_SEAM_GAP) {
    const kind = isClosure ? 'Route does not close' : 'Seam gap';
    throw new Error(
      `${kind} between "${fromId}" and "${toId}": 3D gap ${(gap * 1000).toFixed(2)} mm `
      + `(vertical step ${(verticalStep * 1000).toFixed(2)} mm) exceeds ${MAX_SEAM_GAP * 1000} mm`,
    );
  }
  const dot = endTanXZ[0] * startTanXZ[0] + endTanXZ[1] * startTanXZ[1];
  if (dot < 1 - 1e-3) {
    const kind = isClosure ? 'Route closure tangent mismatch' : 'Seam tangent mismatch';
    throw new Error(`${kind} between "${fromId}" and "${toId}": tangent dot ${dot.toFixed(6)}`);
  }
  const leftGap = Math.hypot(endLeft[0] - startLeft[0], endLeft[1] - startLeft[1], endLeft[2] - startLeft[2]);
  const rightGap = Math.hypot(endRight[0] - startRight[0], endRight[1] - startRight[1], endRight[2] - startRight[2]);
  const edgeGap = Math.max(leftGap, rightGap);
  if (edgeGap > MAX_SEAM_GAP) {
    const kind = isClosure ? 'Route closure ribbon mismatch' : 'Seam ribbon gap';
    throw new Error(
      `${kind} between "${fromId}" and "${toId}": edge gap ${(edgeGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
    );
  }
  return { gap: Math.max(gap, edgeGap), verticalStep };
}

// ---- 2D convex quad intersection & deck-clearance check

type Pt2 = [number, number];

/** Clips polygon `subject` against the half-plane to the left/right of directed edge a→b (sign = winding). */
function clipPolygonByEdge(subject: Pt2[], ax: number, az: number, bx: number, bz: number, sign: number): Pt2[] {
  if (subject.length === 0) return [];
  const ex = bx - ax;
  const ez = bz - az;
  const out: Pt2[] = [];
  let prev = subject[subject.length - 1];
  let prevSide = ((prev[0] - ax) * ez - (prev[1] - az) * ex) * sign;
  for (let i = 0; i < subject.length; i++) {
    const curr = subject[i];
    const currSide = ((curr[0] - ax) * ez - (curr[1] - az) * ex) * sign;
    const prevIn = prevSide >= -1e-9;
    const currIn = currSide >= -1e-9;
    if (currIn) {
      if (!prevIn) {
        const denom = prevSide - currSide;
        const t = Math.abs(denom) > 1e-15 ? prevSide / denom : 0;
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      }
      out.push(curr);
    } else if (prevIn) {
      const denom = prevSide - currSide;
      const t = Math.abs(denom) > 1e-15 ? prevSide / denom : 0;
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
    }
    prev = curr;
    prevSide = currSide;
  }
  return out;
}

function polygonSignedArea2(poly: readonly Pt2[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area;
}

/** Returns vertices of the 2D XZ intersection polygon between two convex quads, or empty if disjoint. */
function intersectQuadsXZ(a: CompiledRibbonSegment, b: CompiledRibbonSegment): Pt2[] {
  const qa: Pt2[] = [[a.lx0, a.lz0], [a.rx0, a.rz0], [a.rx1, a.rz1], [a.lx1, a.lz1]];
  const qb: Pt2[] = [[b.lx0, b.lz0], [b.rx0, b.rz0], [b.rx1, b.rz1], [b.lx1, b.lz1]];
  const areaB = polygonSignedArea2(qb);
  if (Math.abs(areaB) < 1e-9) return [];
  // Keep points on the interior side of each directed edge of qb.
  const sign = areaB > 0 ? -1 : 1;
  let poly: Pt2[] = qa;
  for (let i = 0; i < 4; i++) {
    const p0 = qb[i];
    const p1 = qb[(i + 1) % 4];
    poly = clipPolygonByEdge(poly, p0[0], p0[1], p1[0], p1[1], sign);
    if (poly.length < 3) return [];
  }
  if (Math.abs(polygonSignedArea2(poly)) < 1e-6) return [];
  return poly;
}

/** Interpolates surface height y at XZ point (x, z) along a level-banked ribbon segment. */
function segmentYAt(seg: CompiledRibbonSegment, x: number, z: number): number {
  const dx = seg.bx - seg.ax;
  const dz = seg.bz - seg.az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-12) return seg.y0;
  const f = Math.min(1, Math.max(0, ((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq));
  return seg.y0 + (seg.y1 - seg.y0) * f;
}

/**
 * Checks all non-adjacent ribbon segments that overlap in XZ against decision 0011 §2:
 * at least 5 m surface-to-surface and at least 3 m underside headroom.
 */
export function validateDeckClearances(
  segments: readonly CompiledRibbonSegment[],
  routeLength: number,
): { minSurfaceClearance: number; minHeadroom: number } {
  const CELL = 16;
  const grid = new Map<string, number[]>();
  const minX = new Float64Array(segments.length);
  const maxX = new Float64Array(segments.length);
  const minZ = new Float64Array(segments.length);
  const maxZ = new Float64Array(segments.length);

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const x0 = Math.min(s.lx0, s.rx0, s.rx1, s.lx1);
    const x1 = Math.max(s.lx0, s.rx0, s.rx1, s.lx1);
    const z0 = Math.min(s.lz0, s.rz0, s.rz1, s.lz1);
    const z1 = Math.max(s.lz0, s.rz0, s.rz1, s.lz1);
    minX[i] = x0; maxX[i] = x1; minZ[i] = z0; maxZ[i] = z1;
    const cx0 = Math.floor(x0 / CELL);
    const cx1 = Math.floor(x1 / CELL);
    const cz0 = Math.floor(z0 / CELL);
    const cz1 = Math.floor(z1 / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        let list = grid.get(key);
        if (!list) grid.set(key, list = []);
        list.push(i);
      }
    }
  }

  let minSurfaceClearance = Infinity;
  let minHeadroom = Infinity;
  const tested = new Set<number>();
  const stride = segments.length;

  for (const cell of grid.values()) {
    for (let a = 0; a < cell.length; a++) {
      const i = cell[a];
      const segA = segments[i];
      for (let b = a + 1; b < cell.length; b++) {
        const j = cell[b];
        const segB = segments[j];
        // Skip neighbouring segments along the same continuous road (within 12 m wrapped distance).
        let ds = Math.abs(segA.sMid - segB.sMid);
        if (ds > routeLength * 0.5) ds = routeLength - ds;
        if (ds < 12) continue;

        if (maxX[i] < minX[j] || maxX[j] < minX[i] || maxZ[i] < minZ[j] || maxZ[j] < minZ[i]) continue;
        const pairKey = i < j ? i * stride + j : j * stride + i;
        if (tested.has(pairKey)) continue;
        tested.add(pairKey);

        const overlap = intersectQuadsXZ(segA, segB);
        if (overlap.length === 0) continue;

        for (let k = 0; k < overlap.length; k++) {
          const [x, z] = overlap[k];
          const ya = segmentYAt(segA, x, z);
          const yb = segmentYAt(segB, x, z);
          const aAbove = ya >= yb;
          const surfaceGap = aAbove ? ya - yb : yb - ya;
          const upper = aAbove ? segA : segB;
          const lower = aAbove ? segB : segA;
          const headroom = surfaceGap - upper.slabThickness;
          if (surfaceGap < minSurfaceClearance) minSurfaceClearance = surfaceGap;
          if (headroom < minHeadroom) minHeadroom = headroom;

          if (surfaceGap < MIN_DECK_SURFACE_CLEARANCE - 1e-6) {
            throw new Error(
              `Deck clearance violation between "${upper.edgeId}" and "${lower.edgeId}" at (${x.toFixed(1)}, ${z.toFixed(1)}): `
              + `surface-to-surface ${surfaceGap.toFixed(3)} m < ${MIN_DECK_SURFACE_CLEARANCE} m`,
            );
          }
          if (headroom < MIN_DECK_HEADROOM - 1e-6) {
            throw new Error(
              `Deck headroom violation between "${upper.edgeId}" (slab ${upper.slabThickness} m) and "${lower.edgeId}" `
              + `at (${x.toFixed(1)}, ${z.toFixed(1)}): underside headroom ${headroom.toFixed(3)} m < ${MIN_DECK_HEADROOM} m`,
            );
          }
        }
      }
    }
  }

  return { minSurfaceClearance, minHeadroom };
}

/** Computes launch-speed metadata for every vertical crest in the route. */
export function collectCrestReports(
  edges: readonly NetworkEdgeDefinition[],
  planToArc: (edgeId: string, d: number) => number,
): readonly CrestReport[] {
  const crests: CrestReport[] = [];
  for (const edge of edges) {
    const v = edge.vertical;
    if (!v) continue;
    let d = 0;
    for (const seg of v.segments) {
      if (seg.kind === 'grade') {
        d += seg.length;
        continue;
      }
      const len = seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
      if (seg.toGrade < seg.fromGrade) {
        const startU = planToArc(edge.id, d);
        const endU = planToArc(edge.id, d + len);
        const flaggedJump = (edge.jumps ?? []).some(j => j.startU <= startU + 1e-6 && j.endU >= endU - 1e-6);
        crests.push({
          edgeId: edge.id,
          startU,
          endU,
          radius: seg.radius,
          launchSpeed: Math.sqrt(DEFAULT_LAUNCH_ACCEL * seg.radius),
          flaggedJump,
        });
      }
      d += len;
    }
  }
  return crests;
}
