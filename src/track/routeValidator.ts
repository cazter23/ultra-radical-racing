// Authoring validator for multi-edge 3D road networks. Node-safe, zero Three.js/DOM dependencies.
import type {
  BarrierRun, BlockedSideStreet, JunctionDefinition, Lane, LaneConnector,
  NetworkEdgeDefinition, NetworkRouteDefinition, PlanSegment, RoadProfile, VerticalSegment,
} from './route';

/** Maximum allowed 3D position gap or vertical step at any seam (m). See decision 0011 risk 12. */
export const MAX_SEAM_GAP = 0.001; // 1 mm
/** Maximum allowed vertical grade magnitude at a junction approach mouth (Rule 1). */
export const MAX_JUNCTION_MOUTH_GRADE = 1e-4;
/** Minimum allowed tangent dot product for continuous seams and lane connectors. */
export const MIN_TANGENT_DOT = 0.999;
/** Minimum allowed overlap (m) between a blocked-street barricade collider and flanking corner barriers (Rule 4). */
export const MIN_BARRICADE_OVERLAP = 0.25;
/** Minimum vertical separation between stacked road surfaces (m). See decision 0011 §2. */
export const MIN_DECK_SURFACE_CLEARANCE = 5.0;
/** Minimum vertical clearance from lower road surface to upper deck underside (m). See decision 0011 §2. */
export const MIN_DECK_HEADROOM = 3.0;
/** Default launch acceleration a_L (m/s²) from decision 0011 §3 for crest launch-speed reporting. */
const DEFAULT_LAUNCH_ACCEL = 24;
/** Default nitro top speed (m/s) for ballistic overshoot & blind-crest checks (70 * 1.35). */
const DEFAULT_NITRO_SPEED = 94.5;
/** Default gravity (m/s²) for ballistic jump checks (CAR.gravity). */
const DEFAULT_GRAVITY = 16;
/** Default corner lateral grip (m/s²) for blind-crest braking check (AI.lateralGrip). */
const DEFAULT_CORNER_GRIP = 42;
/** Default braking deceleration (m/s²) for blind-crest braking check (DEFAULT_CAR.stats.brake). */
const DEFAULT_BRAKE_DECEL = 55;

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
  warnings: readonly string[];
}

/** Ground footprint record passed from the compiler into the all-network deck clearance check. */
export interface CompiledRibbonSegment {
  edgeId: string;
  occurrence: number;
  sMid: number;
  /** Optional edge-local midpoint distance u for same-edge adjacency checks. */
  uMid?: number;
  /** Optional junction IDs that legitimately own or touch this surface element. */
  junctionIds?: readonly string[];
  slabThickness: number;
  /** Convex polygon footprint in XZ (4 corners for ribbons/aprons, 3+ for junction triangles). */
  lx0: number; lz0: number;
  rx0: number; rz0: number;
  rx1: number; rz1: number;
  lx1: number; lz1: number;
  /** Optional arbitrary convex XZ polygon (overrides the 4 quad corners when present, e.g. junction fan triangles). */
  polyXZ?: readonly Pt2[];
  y0: number;
  y1: number;
  /** Centreline endpoints in XZ for interpolating y across the quad. */
  ax: number; az: number;
  bx: number; bz: number;
}

/** Minimal edge interface consumed by junction & shortcut validators (avoids circular imports). */
export interface ValidatorEdgeView {
  readonly id: string;
  readonly definition: NetworkEdgeDefinition;
  readonly planLength: number;
  readonly length: number;
  readonly sampleCount: number;
  readonly sampleU: Float64Array;
  readonly sampleD: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly planTx: Float64Array;
  readonly planTz: Float64Array;
  readonly curvature: Float64Array;
  readonly grade: Float64Array;
  readonly leftWidths: Float64Array;
  readonly rightWidths: Float64Array;
  readonly leftRibbonOffsets: Float64Array;
  readonly rightRibbonOffsets: Float64Array;
  readonly jumps: readonly { startU: number; endU: number }[];
  planToArc(d: number): number;
  evalVerticalAtPlan(d: number, out: { y: number; grade: number; verticalCurvature: number }): void;
  profileAt(u: number): { leftWidth: number; rightWidth: number; lanes: readonly Lane[] };
}

export interface ValidatorJunctionView {
  readonly id: string;
  readonly definition: JunctionDefinition;
  readonly y: number;
  readonly cx: number;
  readonly cz: number;
  readonly mouths: readonly {
    readonly kind: 'approach' | 'blocked';
    readonly id: string;
    readonly attach?: 'start' | 'end';
    readonly sampleIndex?: number;
    readonly ccwStartX: number;
    readonly ccwStartZ: number;
    readonly ccwEndX: number;
    readonly ccwEndZ: number;
    readonly ccwStartSide?: 'left' | 'right';
    readonly ccwEndSide?: 'left' | 'right';
  }[];
  readonly boundary: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  readonly blockedArms: readonly BlockedSideStreet[];
}

export interface ConnectorPlanMetrics {
  startX: number;
  startZ: number;
  startTx: number;
  startTz: number;
  endX: number;
  endZ: number;
  endTx: number;
  endTz: number;
  minRadius: number;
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

/** Validates top-level definition references (unique edges, valid route traversals, slab thickness, junctions). */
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
  const junctionIds = new Set<string>();
  for (const j of definition.junctions ?? []) {
    if (junctionIds.has(j.id)) throw new Error(`Duplicate junction id "${j.id}"`);
    junctionIds.add(j.id);
    if (!Number.isFinite(j.y)) throw new Error(`Junction "${j.id}" elevation y must be finite`);
    if (j.approaches.length < 2) {
      throw new Error(`Junction "${j.id}" requires at least 2 approaches (got ${j.approaches.length})`);
    }
    if (j.cornerRadius !== undefined && (!Number.isFinite(j.cornerRadius) || j.cornerRadius < 0)) {
      throw new Error(`Junction "${j.id}" cornerRadius must be finite and non-negative`);
    }
    const appSeen = new Set<string>();
    for (const a of j.approaches) {
      if (!seen.has(a.edgeId)) {
        throw new Error(`Junction "${j.id}" approach references unknown edge "${a.edgeId}"`);
      }
      if (a.attach !== 'start' && a.attach !== 'end') {
        throw new Error(`Junction "${j.id}" approach "${a.edgeId}" has invalid attach "${String(a.attach)}"`);
      }
      if (a.setback !== undefined && (!Number.isFinite(a.setback) || a.setback < 0)) {
        throw new Error(`Junction "${j.id}" approach "${a.edgeId}" setback must be finite and non-negative`);
      }
      const key = `${a.edgeId}:${a.attach}`;
      if (appSeen.has(key)) {
        throw new Error(`Junction "${j.id}" has duplicate approach (${a.edgeId}, ${a.attach})`);
      }
      appSeen.add(key);
    }
    const armIds = new Set<string>();
    for (const arm of j.blockedArms ?? []) {
      if (armIds.has(arm.id)) throw new Error(`Junction "${j.id}" has duplicate blockedArm id "${arm.id}"`);
      armIds.add(arm.id);
      if (!arm.origin.every(Number.isFinite)) {
        throw new Error(`Junction "${j.id}" blockedArm "${arm.id}" origin must be finite`);
      }
      if (Math.abs(arm.origin[1] - j.y) > MAX_SEAM_GAP) {
        throw new Error(
          `Junction "${j.id}" blockedArm "${arm.id}" origin y=${arm.origin[1]} does not match junction y=${j.y}`,
        );
      }
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]);
      if (!Number.isFinite(dl) || dl <= 1e-6) {
        throw new Error(`Junction "${j.id}" blockedArm "${arm.id}" dirXZ must be non-zero finite`);
      }
      if (!Number.isFinite(arm.width) || arm.width <= 0) {
        throw new Error(`Junction "${j.id}" blockedArm "${arm.id}" width must be positive finite`);
      }
      if (!Number.isFinite(arm.visualLength) || arm.visualLength <= 0) {
        throw new Error(`Junction "${j.id}" blockedArm "${arm.id}" visualLength must be positive finite`);
      }
      if (!Number.isFinite(arm.barricadeSetback) || arm.barricadeSetback < 0) {
        throw new Error(`Junction "${j.id}" blockedArm "${arm.id}" barricadeSetback must be finite and non-negative`);
      }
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
  if (dot < MIN_TANGENT_DOT) {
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

// ---- Rule 1: Junction approach attachment (elevation plane & zero grade)

export function validateJunctionApproaches(
  junction: JunctionDefinition,
  edgeMap: ReadonlyMap<string, ValidatorEdgeView>,
  approachSampleIndex: (edge: ValidatorEdgeView, attach: 'start' | 'end', setback: number) => number,
): void {
  for (const app of junction.approaches) {
    const edge = edgeMap.get(app.edgeId);
    if (!edge) {
      throw new Error(`Junction "${junction.id}" approach references unknown edge "${app.edgeId}"`);
    }
    const setback = app.setback ?? 0;
    if (setback >= edge.length - MAX_SEAM_GAP) {
      throw new Error(
        `Junction "${junction.id}" approach "${app.edgeId}" setback ${setback} m exceeds edge length ${edge.length.toFixed(3)} m`,
      );
    }
    const idx = approachSampleIndex(edge, app.attach, setback);
    const yStep = Math.abs(edge.py[idx] - junction.y);
    if (yStep > MAX_SEAM_GAP) {
      throw new Error(
        `Junction "${junction.id}" approach "${app.edgeId}" (${app.attach}) height step `
        + `${(yStep * 1000).toFixed(2)} mm (edge y=${edge.py[idx].toFixed(4)} vs junction y=${junction.y.toFixed(4)}) `
        + `exceeds ${MAX_SEAM_GAP * 1000} mm`,
      );
    }
    const g = Math.abs(edge.grade[idx]);
    if (g > MAX_JUNCTION_MOUTH_GRADE) {
      throw new Error(
        `Junction "${junction.id}" approach "${app.edgeId}" (${app.attach}) has non-zero vertical grade `
        + `${g.toFixed(5)} at mouth (must be <= ${MAX_JUNCTION_MOUTH_GRADE})`,
      );
    }
  }
}

// ---- Rule 2: Junction patch seam sharing, simplicity & star-shaped geometry

function segmentsProperlyIntersect2D(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): boolean {
  const cross = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) =>
    (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = cross(ax, az, bx, bz, cx, cz);
  const d2 = cross(ax, az, bx, bz, dx, dz);
  const d3 = cross(cx, cz, dx, dz, ax, az);
  const d4 = cross(cx, cz, dx, dz, bx, bz);
  if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9))
    && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) {
    return true;
  }
  return false;
}

export function validateJunctionPatch(
  junction: ValidatorJunctionView,
  edgeMap: ReadonlyMap<string, ValidatorEdgeView>,
): { maxSeamGap: number; maxVerticalStep: number } {
  let maxSeamGap = 0;
  let maxVerticalStep = 0;

  // Verify every approach mouth's (L, R) vertices match the compiled edge's exact f64 ribbon seam within 1 mm.
  for (const m of junction.mouths) {
    if (m.kind !== 'approach') continue;
    const edge = edgeMap.get(m.id)!;
    const idx = m.sampleIndex!;
    const rx = -edge.planTz[idx];
    const rz = edge.planTx[idx];
    const exL = edge.px[idx] + rx * edge.leftRibbonOffsets[idx];
    const ezL = edge.pz[idx] + rz * edge.leftRibbonOffsets[idx];
    const exR = edge.px[idx] + rx * edge.rightRibbonOffsets[idx];
    const ezR = edge.pz[idx] + rz * edge.rightRibbonOffsets[idx];

    const startExpX = m.ccwStartSide === 'left' ? exL : exR;
    const startExpZ = m.ccwStartSide === 'left' ? ezL : ezR;
    const endExpX = m.ccwEndSide === 'left' ? exL : exR;
    const endExpZ = m.ccwEndSide === 'left' ? ezL : ezR;

    const gapStart = Math.hypot(m.ccwStartX - startExpX, m.ccwStartZ - startExpZ);
    const gapEnd = Math.hypot(m.ccwEndX - endExpX, m.ccwEndZ - endExpZ);
    const yStep = Math.abs(edge.py[idx] - junction.y);
    const seamGap = Math.max(gapStart, gapEnd, yStep);
    if (seamGap > MAX_SEAM_GAP) {
      throw new Error(
        `Junction "${junction.id}" mouth "${m.id}" seam mismatch ${(seamGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
      );
    }
    if (seamGap > maxSeamGap) maxSeamGap = seamGap;
    if (yStep > maxVerticalStep) maxVerticalStep = yStep;
  }

  const poly = junction.boundary;
  const n = poly.length;
  if (n < 3) {
    throw new Error(`Junction "${junction.id}" patch polygon is degenerate (${n} vertices)`);
  }

  // Check simplicity: no two non-adjacent boundary edges may intersect.
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsProperlyIntersect2D(a.x, a.z, b.x, b.z, c.x, c.z, d.x, d.z)) {
        throw new Error(
          `Junction "${junction.id}" patch polygon is self-intersecting between boundary edges ${i} and ${j}`,
        );
      }
    }
  }

  // Check star-shapedness from centroid (cx, cz) and upward (+Y) CCW winding viewed from +Y.
  let totalArea2 = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    // (a - c) x (b - c) Y-component = (a.z - cz)*(b.x - cx) - (a.x - cx)*(b.z - cz) > 0 for CCW from +Y.
    const crossY = (a.z - junction.cz) * (b.x - junction.cx) - (a.x - junction.cx) * (b.z - junction.cz);
    if (crossY <= 1e-6) {
      throw new Error(
        `Junction "${junction.id}" patch polygon is not star-shaped from centroid `
        + `(${junction.cx.toFixed(2)}, ${junction.cz.toFixed(2)}) at boundary edge ${i} (signed area2=${crossY.toFixed(6)})`,
      );
    }
    totalArea2 += crossY;
  }
  if (totalArea2 <= 1e-3) {
    throw new Error(`Junction "${junction.id}" patch polygon has near-zero area`);
  }

  return { maxSeamGap, maxVerticalStep };
}

// ---- Rule 3: Lane connector validity

export function validateLaneConnectors(
  junction: JunctionDefinition,
  edgeMap: ReadonlyMap<string, ValidatorEdgeView>,
  approachSampleIndex: (edge: ValidatorEdgeView, attach: 'start' | 'end', setback: number) => number,
  evalConnectorPlan: (junctionId: string, connId: string, plan: readonly PlanSegment[]) => ConnectorPlanMetrics,
): void {
  const approachByEdge = new Map(junction.approaches.map(a => [a.edgeId, a]));
  const seenIds = new Set<string>();

  for (const conn of junction.connectors) {
    if (seenIds.has(conn.id)) {
      throw new Error(`Junction "${junction.id}" has duplicate connector id "${conn.id}"`);
    }
    seenIds.add(conn.id);

    const fromApp = approachByEdge.get(conn.fromEdgeId);
    if (!fromApp) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" fromEdgeId "${conn.fromEdgeId}" is not attached to this junction`,
      );
    }
    const toApp = approachByEdge.get(conn.toEdgeId);
    if (!toApp) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" toEdgeId "${conn.toEdgeId}" is not attached to this junction`,
      );
    }

    const fromEdge = edgeMap.get(conn.fromEdgeId)!;
    const toEdge = edgeMap.get(conn.toEdgeId)!;
    const fromIdx = approachSampleIndex(fromEdge, fromApp.attach, fromApp.setback ?? 0);
    const toIdx = approachSampleIndex(toEdge, toApp.attach, toApp.setback ?? 0);
    const fromProfile = fromEdge.profileAt(fromEdge.sampleU[fromIdx]);
    const toProfile = toEdge.profileAt(toEdge.sampleU[toIdx]);

    const fromLane = fromProfile.lanes.find(l => l.id === conn.fromLaneId);
    if (!fromLane) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" references unknown lane "${conn.fromLaneId}" on edge "${conn.fromEdgeId}"`,
      );
    }
    const toLane = toProfile.lanes.find(l => l.id === conn.toLaneId);
    if (!toLane) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" references unknown lane "${conn.toLaneId}" on edge "${conn.toEdgeId}"`,
      );
    }

    // Travel direction check: fromLane must enter the junction; toLane must leave the junction.
    const expectedFromDir = fromApp.attach === 'end' ? 1 : -1;
    if (fromLane.direction !== expectedFromDir) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" inconsistent travel direction: `
        + `lane "${conn.fromLaneId}" on "${conn.fromEdgeId}" (${fromApp.attach}) has direction ${fromLane.direction}, expected ${expectedFromDir} into junction`,
      );
    }
    const expectedToDir = toApp.attach === 'start' ? 1 : -1;
    if (toLane.direction !== expectedToDir) {
      throw new Error(
        `Junction "${junction.id}" connector "${conn.id}" inconsistent travel direction: `
        + `lane "${conn.toLaneId}" on "${conn.toEdgeId}" (${toApp.attach}) has direction ${toLane.direction}, expected ${expectedToDir} out of junction`,
      );
    }

    const fromRx = -fromEdge.planTz[fromIdx];
    const fromRz = fromEdge.planTx[fromIdx];
    const p0x = fromEdge.px[fromIdx] + fromRx * fromLane.centre;
    const p0z = fromEdge.pz[fromIdx] + fromRz * fromLane.centre;
    const t0x = fromEdge.planTx[fromIdx] * fromLane.direction;
    const t0z = fromEdge.planTz[fromIdx] * fromLane.direction;

    const toRx = -toEdge.planTz[toIdx];
    const toRz = toEdge.planTx[toIdx];
    const p1x = toEdge.px[toIdx] + toRx * toLane.centre;
    const p1z = toEdge.pz[toIdx] + toRz * toLane.centre;
    const t1x = toEdge.planTx[toIdx] * toLane.direction;
    const t1z = toEdge.planTz[toIdx] * toLane.direction;

    const maxHalfWidth = Math.max(
      fromProfile.leftWidth, fromProfile.rightWidth, toProfile.leftWidth, toProfile.rightWidth,
    );

    if (conn.viaEdgeId !== undefined) {
      const via = edgeMap.get(conn.viaEdgeId);
      if (!via) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" references unknown viaEdgeId "${conn.viaEdgeId}"`,
        );
      }
      validateConnectorViaEdge(junction.id, conn, via, p0x, p0z, t0x, t0z, p1x, p1z, t1x, t1z, maxHalfWidth);
    } else if (conn.plan && conn.plan.length > 0) {
      const m = evalConnectorPlan(junction.id, conn.id, conn.plan);
      const startGap = Math.hypot(m.startX - p0x, m.startZ - p0z);
      const endGap = Math.hypot(m.endX - p1x, m.endZ - p1z);
      if (startGap > MAX_SEAM_GAP) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" plan start gap ${(startGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
        );
      }
      if (endGap > MAX_SEAM_GAP) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" plan end gap ${(endGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
        );
      }
      const dot0 = m.startTx * t0x + m.startTz * t0z;
      const dot1 = m.endTx * t1x + m.endTz * t1z;
      if (dot0 < MIN_TANGENT_DOT) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" plan start tangent dot ${dot0.toFixed(6)} < ${MIN_TANGENT_DOT}`,
        );
      }
      if (dot1 < MIN_TANGENT_DOT) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" plan end tangent dot ${dot1.toFixed(6)} < ${MIN_TANGENT_DOT}`,
        );
      }
      if (m.minRadius <= maxHalfWidth + 1e-6) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" inner radius ${m.minRadius.toFixed(3)} m folds (must exceed maxHalfWidth ${maxHalfWidth.toFixed(3)} m)`,
        );
      }
    } else {
      // Direct mouth-to-mouth connection (no separate curve): endpoints and tangents must match directly.
      const gap = Math.hypot(p1x - p0x, p1z - p0z);
      if (gap > MAX_SEAM_GAP) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" direct endpoint gap ${(gap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm (provide viaEdgeId or plan)`,
        );
      }
      const dot = t0x * t1x + t0z * t1z;
      if (dot < MIN_TANGENT_DOT) {
        throw new Error(
          `Junction "${junction.id}" connector "${conn.id}" direct tangent dot ${dot.toFixed(6)} < ${MIN_TANGENT_DOT}`,
        );
      }
    }
  }
}

function validateConnectorViaEdge(
  junctionId: string,
  conn: LaneConnector,
  via: ValidatorEdgeView,
  p0x: number, p0z: number, t0x: number, t0z: number,
  p1x: number, p1z: number, t1x: number, t1z: number,
  maxHalfWidth: number,
): void {
  const last = via.sampleCount - 1;
  const startProf = via.profileAt(0);
  const endProf = via.profileAt(via.length);

  // Pick forward (+1) or reverse (-1) traversal of viaEdge based on which endpoint is closer to p0.
  const evalEnd = (idx: number, laneId: string, prof: { lanes: readonly Lane[] }, dir: 1 | -1) => {
    const lane = prof.lanes.find(l => l.id === laneId);
    const rx = -via.planTz[idx];
    const rz = via.planTx[idx];
    const lat = lane ? lane.centre : 0;
    return {
      x: via.px[idx] + rx * lat,
      z: via.pz[idx] + rz * lat,
      tx: via.planTx[idx] * dir,
      tz: via.planTz[idx] * dir,
    };
  };

  const fwdStart = evalEnd(0, conn.fromLaneId, startProf, 1);
  const revStart = evalEnd(last, conn.fromLaneId, endProf, -1);
  const dFwd = Math.hypot(fwdStart.x - p0x, fwdStart.z - p0z);
  const dRev = Math.hypot(revStart.x - p0x, revStart.z - p0z);
  const dir: 1 | -1 = dFwd <= dRev ? 1 : -1;
  const vStart = dir === 1 ? fwdStart : revStart;
  const vEnd = dir === 1 ? evalEnd(last, conn.toLaneId, endProf, 1) : evalEnd(0, conn.toLaneId, startProf, -1);

  const startGap = Math.hypot(vStart.x - p0x, vStart.z - p0z);
  const endGap = Math.hypot(vEnd.x - p1x, vEnd.z - p1z);
  if (startGap > MAX_SEAM_GAP) {
    throw new Error(
      `Junction "${junctionId}" connector "${conn.id}" viaEdge "${via.id}" start gap ${(startGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
    );
  }
  if (endGap > MAX_SEAM_GAP) {
    throw new Error(
      `Junction "${junctionId}" connector "${conn.id}" viaEdge "${via.id}" end gap ${(endGap * 1000).toFixed(2)} mm exceeds ${MAX_SEAM_GAP * 1000} mm`,
    );
  }
  const dot0 = vStart.tx * t0x + vStart.tz * t0z;
  const dot1 = vEnd.tx * t1x + vEnd.tz * t1z;
  if (dot0 < MIN_TANGENT_DOT) {
    throw new Error(
      `Junction "${junctionId}" connector "${conn.id}" viaEdge "${via.id}" start tangent dot ${dot0.toFixed(6)} < ${MIN_TANGENT_DOT}`,
    );
  }
  if (dot1 < MIN_TANGENT_DOT) {
    throw new Error(
      `Junction "${junctionId}" connector "${conn.id}" viaEdge "${via.id}" end tangent dot ${dot1.toFixed(6)} < ${MIN_TANGENT_DOT}`,
    );
  }
  for (let i = 0; i < via.sampleCount; i++) {
    const k = Math.abs(via.curvature[i]);
    const hw = Math.max(maxHalfWidth, via.leftWidths[i], via.rightWidths[i]);
    if (k > 1e-9 && 1 / k <= hw + 1e-6) {
      throw new Error(
        `Junction "${junctionId}" connector "${conn.id}" viaEdge "${via.id}" inner radius ${(1 / k).toFixed(3)} m folds (must exceed maxHalfWidth ${hw.toFixed(3)} m)`,
      );
    }
  }
}

// ---- Rule 4: Barrier gap ownership, run continuity & blocked-street barricade overlap

export function validateBarrierGapsAndBarricades(
  edges: readonly ValidatorEdgeView[],
  junctions: readonly ValidatorJunctionView[],
  barriers: readonly BarrierRun[],
): void {
  const junctionIds = new Set(junctions.map(j => j.id));

  for (const edge of edges) {
    const gaps = edge.definition.barrierGaps ?? [];
    for (let i = 0; i < gaps.length; i++) {
      const gap = gaps[i];
      if (gap.side !== 1 && gap.side !== -1) {
        throw new Error(`Edge "${edge.id}" barrierGap ${i} has invalid side ${String(gap.side)}`);
      }
      if (!junctionIds.has(gap.junctionId)) {
        throw new Error(
          `Edge "${edge.id}" barrierGap ${i} references unknown junctionId "${gap.junctionId}"`,
        );
      }
      if (!Number.isFinite(gap.startU) || !Number.isFinite(gap.endU)
        || gap.startU < 0 || gap.endU <= gap.startU || gap.endU > edge.length + 1e-6) {
        throw new Error(
          `Edge "${edge.id}" barrierGap ${i} [${gap.startU}, ${gap.endU}] lies outside [0, ${edge.length.toFixed(3)}]`,
        );
      }
    }
  }

  for (let i = 0; i < barriers.length; i++) {
    if (barriers[i].points.length < 2) {
      throw new Error(`Barrier run ${i} has fewer than 2 points (${barriers[i].points.length})`);
    }
  }

  // Collect all barrier-run segment quads in XZ so we can measure real physical overlap with each blocked-arm barricade.
  const barrierQuads: Pt2[][] = [];
  for (const run of barriers) {
    const pts = run.points;
    const segs = run.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      barrierQuads.push([
        [a.x, a.z],
        [b.x, b.z],
        [b.x + b.nx * b.thickness, b.z + b.nz * b.thickness],
        [a.x + a.nx * a.thickness, a.z + a.nz * a.thickness],
      ]);
    }
  }

  // For every BlockedSideStreet, verify both left and right barricade ends overlap flanking corner barriers by >= 0.25 m.
  for (const j of junctions) {
    for (const arm of j.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const rx = -dz;
      const rz = dx;
      const ox = arm.origin[0];
      const oz = arm.origin[2];
      const d0 = arm.barricadeSetback;
      const d1 = d0 + 3.0;
      const hw = arm.width * 0.5;
      const ext = 0.5; // barricade extends 0.5 m past each mouth side

      // Check each side's end-cap region: lateral in [hw, hw + ext] (right) and [-(hw + ext), -hw] (left).
      for (const side of [-1, 1] as const) {
        const latA = side * hw;
        const latB = side * (hw + ext);
        const capQuad: Pt2[] = [
          [ox + dx * d0 + rx * latA, oz + dz * d0 + rz * latA],
          [ox + dx * d1 + rx * latA, oz + dz * d1 + rz * latA],
          [ox + dx * d1 + rx * latB, oz + dz * d1 + rz * latB],
          [ox + dx * d0 + rx * latB, oz + dz * d0 + rz * latB],
        ];
        // Measure max longitudinal (along dir) and lateral (along right) overlap span across flanking barrier quads.
        let maxLongSpan = 0;
        let maxLatSpan = 0;
        let totalOverlapArea = 0;
        for (const bq of barrierQuads) {
          const inter = intersectPolygonsXZ(capQuad, bq);
          if (inter.length < 3) continue;
          const area = Math.abs(polygonSignedArea2(inter)) * 0.5;
          if (area <= 1e-6) continue;
          totalOverlapArea += area;
          let minL = Infinity, maxL = -Infinity;
          let minW = Infinity, maxW = -Infinity;
          for (const [px, pz] of inter) {
            const relX = px - ox;
            const relZ = pz - oz;
            const along = relX * dx + relZ * dz;
            const across = relX * rx + relZ * rz;
            if (along < minL) minL = along;
            if (along > maxL) maxL = along;
            if (across < minW) minW = across;
            if (across > maxW) maxW = across;
          }
          maxLongSpan = Math.max(maxLongSpan, maxL - minL);
          maxLatSpan = Math.max(maxLatSpan, maxW - minW);
        }
        const overlap = Math.min(maxLongSpan, maxLatSpan);
        if (totalOverlapArea <= 1e-6 || overlap < MIN_BARRICADE_OVERLAP - 1e-6) {
          throw new Error(
            `Junction "${j.id}" blockedArm "${arm.id}" (${side === 1 ? 'right' : 'left'} side) barricade collider `
            + `overlaps flanking corner barriers by ${overlap.toFixed(3)} m < ${MIN_BARRICADE_OVERLAP} m `
            + `(barricadeSetback=${arm.barricadeSetback} m)`,
          );
        }
      }
    }
  }
}

// ---- Rule 6: Off-route branch reachability (no T6 dead-ends)

export function validateOffRouteReachability(
  definition: NetworkRouteDefinition,
): void {
  const routeEdgeIds = new Set(definition.route.map(t => t.edgeId));
  const incoming = new Map<string, Set<string>>();
  const outgoing = new Map<string, Set<string>>();
  const addLink = (from: string, to: string) => {
    let out = outgoing.get(from);
    if (!out) outgoing.set(from, out = new Set());
    out.add(to);
    let inc = incoming.get(to);
    if (!inc) incoming.set(to, inc = new Set());
    inc.add(from);
  };

  for (const j of definition.junctions ?? []) {
    for (const c of j.connectors) {
      if (c.viaEdgeId) {
        addLink(c.fromEdgeId, c.viaEdgeId);
        addLink(c.viaEdgeId, c.toEdgeId);
      } else {
        addLink(c.fromEdgeId, c.toEdgeId);
      }
    }
  }
  for (const split of definition.legalSplits ?? []) {
    for (let k = 0; k + 1 < split.branchEdgeIds.length; k++) {
      addLink(split.branchEdgeIds[k], split.branchEdgeIds[k + 1]);
    }
  }

  for (const edge of definition.edges) {
    if (routeEdgeIds.has(edge.id) || edge.deadEnd === true) continue;
    const isReachable = (incoming.get(edge.id)?.size ?? 0) > 0;
    if (!isReachable) continue;

    // BFS over outgoing connectors to verify this reachable off-route edge can return to the network.
    const outSet = outgoing.get(edge.id);
    if (!outSet || outSet.size === 0) {
      throw new Error(
        `Off-route edge "${edge.id}" is reachable via a lane connector but has no legal outgoing connector `
        + `back to the network (set deadEnd: true if intentional)`,
      );
    }
    const visited = new Set<string>([edge.id]);
    const queue: string[] = [...outSet];
    let canReturn = false;
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (routeEdgeIds.has(curr)) {
        canReturn = true;
        break;
      }
      if (visited.has(curr)) continue;
      visited.add(curr);
      for (const nxt of outgoing.get(curr) ?? []) {
        if (nxt === edge.id || routeEdgeIds.has(nxt)) {
          canReturn = true;
          break;
        }
        if (!visited.has(nxt)) queue.push(nxt);
      }
      if (canReturn) break;
    }
    if (!canReturn) {
      throw new Error(
        `Off-route edge "${edge.id}" leads to a dead-end and cannot return to the network via legal lane connectors `
        + `(set deadEnd: true if intentional)`,
      );
    }
  }
}

// ---- Rule 9: Shortcut tag validity

export function validateShortcutTags(
  definition: NetworkRouteDefinition,
): void {
  const routeEdgeIds = new Set(definition.route.map(t => t.edgeId));
  for (const edge of definition.edges) {
    if (!edge.shortcut) continue;
    if (routeEdgeIds.has(edge.id)) {
      throw new Error(
        `Edge "${edge.id}" carries a shortcut tag but is part of the main race route[]`,
      );
    }
    const target = edge.shortcut.rejoinsAt;
    if (!routeEdgeIds.has(target)) {
      throw new Error(
        `Edge "${edge.id}" shortcut.rejoinsAt "${target}" is not an edge in route[]`,
      );
    }
    let hasRejoinConnector = false;
    for (const j of definition.junctions ?? []) {
      const attached = j.approaches.some(a => a.edgeId === edge.id);
      if (!attached) continue;
      if (j.connectors.some(c => c.fromEdgeId === edge.id && (c.toEdgeId === target || c.viaEdgeId === target))) {
        hasRejoinConnector = true;
        break;
      }
    }
    if (!hasRejoinConnector) {
      throw new Error(
        `Edge "${edge.id}" shortcut tag requires terminating at a junction with a legal LaneConnector entering "${target}"`,
      );
    }
  }
}

/** Validates legal alternate split branches (junction endpoints, route slice, seams & edge ownership). */
export function validateLegalSplits(
  definition: NetworkRouteDefinition,
  edgeMap: ReadonlyMap<string, ValidatorEdgeView>,
  junctionMap: ReadonlyMap<string, ValidatorJunctionView>,
  occurrences: readonly RouteOccurrenceView[],
): void {
  const splits = definition.legalSplits ?? [];
  if (splits.length === 0) return;

  const routeEdgeIds = new Set(occurrences.map(o => o.edgeId));
  const seenIds = new Set<string>();
  const usedBranchEdges = new Set<string>();

  for (const split of splits) {
    if (!split.id) throw new Error('LegalSplit requires a non-empty id');
    if (seenIds.has(split.id)) throw new Error(`Duplicate legalSplit id "${split.id}"`);
    seenIds.add(split.id);

    if (split.mainEdgeIds.length === 0) {
      throw new Error(`LegalSplit "${split.id}" requires at least one mainEdgeId`);
    }
    if (split.branchEdgeIds.length === 0) {
      throw new Error(`LegalSplit "${split.id}" requires at least one branchEdgeId`);
    }
    const splitJunc = junctionMap.get(split.splitJunctionId);
    if (!splitJunc) {
      throw new Error(`LegalSplit "${split.id}" references unknown splitJunctionId "${split.splitJunctionId}"`);
    }
    const rejoinJunc = junctionMap.get(split.rejoinJunctionId);
    if (!rejoinJunc) {
      throw new Error(`LegalSplit "${split.id}" references unknown rejoinJunctionId "${split.rejoinJunctionId}"`);
    }
    if (split.splitJunctionId === split.rejoinJunctionId) {
      throw new Error(`LegalSplit "${split.id}" splitJunctionId and rejoinJunctionId cannot be the same ("${split.splitJunctionId}")`);
    }

    // Main leg must match a contiguous occurrence slice in route[].
    let matchIdx = -1;
    for (let o = 0; o + split.mainEdgeIds.length <= occurrences.length; o++) {
      let ok = true;
      for (let k = 0; k < split.mainEdgeIds.length; k++) {
        if (occurrences[o + k].edgeId !== split.mainEdgeIds[k]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matchIdx = o;
        break;
      }
    }
    if (matchIdx < 0) {
      throw new Error(
        `LegalSplit "${split.id}" mainEdgeIds [${split.mainEdgeIds.join(', ')}] do not form a contiguous slice of route[]`,
      );
    }

    const mainStartS = occurrences[matchIdx].startS;
    const mainEndS = occurrences[matchIdx + split.mainEdgeIds.length - 1].endS;
    if (definition.startS > mainStartS + 1e-6 && definition.startS < mainEndS - 1e-6) {
      throw new Error(
        `LegalSplit "${split.id}" covers startS=${definition.startS}, which is not supported inside a split fork`,
      );
    }

    for (const branchId of split.branchEdgeIds) {
      if (!edgeMap.has(branchId)) {
        throw new Error(`LegalSplit "${split.id}" references unknown branch edge "${branchId}"`);
      }
      if (routeEdgeIds.has(branchId)) {
        throw new Error(`LegalSplit "${split.id}" branch edge "${branchId}" is already in route[]`);
      }
      if (usedBranchEdges.has(branchId)) {
        throw new Error(`LegalSplit "${split.id}" branch edge "${branchId}" is claimed by multiple legalSplits`);
      }
      usedBranchEdges.add(branchId);
    }

    // Verify internal branch seams (direction +1).
    for (let k = 0; k + 1 < split.branchEdgeIds.length; k++) {
      const currE = edgeMap.get(split.branchEdgeIds[k])!;
      const nextE = edgeMap.get(split.branchEdgeIds[k + 1])!;
      const endIdx = currE.sampleCount - 1;
      const eTx = currE.planTx[endIdx];
      const eTz = currE.planTz[endIdx];
      const sTx = nextE.planTx[0];
      const sTz = nextE.planTz[0];
      const eRx = -eTz, eRz = eTx;
      const sRx = -sTz, sRz = sTx;
      const eLeftOff = currE.leftRibbonOffsets[endIdx];
      const eRightOff = currE.rightRibbonOffsets[endIdx];
      const sLeftOff = nextE.leftRibbonOffsets[0];
      const sRightOff = nextE.rightRibbonOffsets[0];
      validateSeam(
        currE.id,
        nextE.id,
        false,
        [currE.px[endIdx], currE.py[endIdx], currE.pz[endIdx]],
        [nextE.px[0], nextE.py[0], nextE.pz[0]],
        [eTx, eTz],
        [sTx, sTz],
        [currE.px[endIdx] + eRx * eLeftOff, currE.py[endIdx], currE.pz[endIdx] + eRz * eLeftOff],
        [nextE.px[0] + sRx * sLeftOff, nextE.py[0], nextE.pz[0] + sRz * sLeftOff],
        [currE.px[endIdx] + eRx * eRightOff, currE.py[endIdx], currE.pz[endIdx] + eRz * eRightOff],
        [nextE.px[0] + sRx * sRightOff, nextE.py[0], nextE.pz[0] + sRz * sRightOff],
      );
    }

    const firstBranchId = split.branchEdgeIds[0];
    const lastBranchId = split.branchEdgeIds[split.branchEdgeIds.length - 1];
    const hasSplitConn = splitJunc.definition.connectors.some(
      c => c.viaEdgeId === firstBranchId || c.toEdgeId === firstBranchId,
    );
    if (!hasSplitConn) {
      throw new Error(
        `LegalSplit "${split.id}" splitJunction "${split.splitJunctionId}" has no connector entering "${firstBranchId}"`,
      );
    }
    const hasRejoinConn = rejoinJunc.definition.connectors.some(
      c => c.viaEdgeId === lastBranchId || c.fromEdgeId === lastBranchId,
    );
    if (!hasRejoinConn) {
      throw new Error(
        `LegalSplit "${split.id}" rejoinJunction "${split.rejoinJunctionId}" has no connector leaving "${lastBranchId}"`,
      );
    }
  }
}

// ---- Rules 7 & 8: Jump-vs-checkpoint overshoot warning & blind-crest braking warning

export interface RouteOccurrenceView {
  readonly occurrence: number;
  readonly edgeId: string;
  readonly direction: 1 | -1;
  readonly startS: number;
  readonly endS: number;
  readonly length: number;
}

/**
 * Evaluates Rules 7 & 8 along the compiled race route and returns warnings (never throws):
 * - Rule 7 (WARNING): flagged jump crest whose ballistic landing at 94.5 m/s nitro overshoots
 *   the end of the current edge occurrence (or an intermediate start/finish checkpoint).
 * - Rule 8 (WARNING): crest with launchSpeed < 94.5 m/s where a horizontal bend requiring
 *   braking (v_corner < launchSpeed) starts within landingDist + brakingDist after the crest.
 */
export function collectRouteWarnings(
  occurrences: readonly RouteOccurrenceView[],
  edgeMap: ReadonlyMap<string, ValidatorEdgeView>,
  routeLength: number,
  startS: number,
  sampleYAtS: (s: number) => number,
  curvatureAtS: (s: number) => number,
): string[] {
  const warnings: string[] = [];
  const vEval = { y: 0, grade: 0, verticalCurvature: 0 };

  for (const occ of occurrences) {
    const edge = edgeMap.get(occ.edgeId)!;
    const v = edge.definition.vertical;
    if (!v || v.segments.length === 0) continue;

    let d = 0;
    for (const seg of v.segments) {
      if (seg.kind === 'grade') {
        d += seg.length;
        continue;
      }
      const len = seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
      // Only crests (concave down: toGrade < fromGrade in canonical direction; sign invariant under reversal).
      if (seg.toGrade < seg.fromGrade) {
        const crestStartD = d;
        const crestEndD = d + len;
        const startU = edge.planToArc(crestStartD);
        const endU = edge.planToArc(crestEndD);
        const launchSpeed = Math.sqrt(DEFAULT_LAUNCH_ACCEL * seg.radius);
        const flaggedJump = edge.jumps.some(j => j.startU <= startU + 1e-6 && j.endU >= endU - 1e-6);

        // Launch entry along traversal direction.
        const launchPlanD = occ.direction === 1 ? crestStartD : crestEndD;
        edge.evalVerticalAtPlan(launchPlanD, vEval);
        const y0 = vEval.y;
        const g0 = vEval.grade * occ.direction;
        const launchU = edge.planToArc(launchPlanD);
        const launchS = occ.direction === 1 ? occ.startS + launchU : occ.startS + (edge.length - launchU);

        // Rule 7 (WARNING): ballistic landing at default nitro speed vs next checkpoint.
        if (flaggedJump && DEFAULT_NITRO_SPEED > launchSpeed) {
          // Next checkpoint in race.ts is occ.endS (or startS if startS lies strictly ahead on this occurrence).
          let nextCpS = occ.endS;
          if (startS > launchS + 1e-6 && startS < occ.endS - 1e-6) nextCpS = startS;
          const availS = nextCpS - launchS;

          // Step forward along the route to find ballistic touchdown distance.
          const step = 0.5;
          let landDist = Infinity;
          const maxCheck = Math.min(routeLength, 600);
          for (let dx = step; dx <= maxCheck; dx += step) {
            const t = dx / DEFAULT_NITRO_SPEED;
            const yBall = y0 + g0 * dx - 0.5 * DEFAULT_GRAVITY * t * t;
            const roadY = sampleYAtS(launchS + dx);
            if (yBall <= roadY + 1e-6) {
              landDist = dx;
              break;
            }
          }
          if (landDist > availS + 1e-3) {
            warnings.push(
              `Jump overshoot (Rule 7) on edge "${edge.id}" (occurrence ${occ.occurrence}): `
              + `at ${DEFAULT_NITRO_SPEED} m/s nitro, ballistic landing (${landDist.toFixed(1)} m past crest) `
              + `overshoots next checkpoint (${availS.toFixed(1)} m available)`,
            );
          }
        }

        // Rule 8 (WARNING): blind-crest braking check for crests with launchSpeed < 94.5 m/s.
        if (launchSpeed < DEFAULT_NITRO_SPEED) {
          // Ballistic landing distance at launchSpeed (at least the crest arc length itself).
          const step = 0.5;
          let landingDist = len;
          const maxFlight = Math.min(routeLength, 400);
          for (let dx = Math.max(step, len); dx <= maxFlight; dx += step) {
            const t = dx / launchSpeed;
            const yBall = y0 + g0 * dx - 0.5 * DEFAULT_GRAVITY * t * t;
            const roadY = sampleYAtS(launchS + dx);
            if (yBall <= roadY + 1e-6) {
              landingDist = dx;
              break;
            }
          }
          const maxBrakingDist = (launchSpeed * launchSpeed) / (2 * DEFAULT_BRAKE_DECEL);
          const scanHorizon = Math.min(routeLength, landingDist + maxBrakingDist);
          for (let dx = 1.0; dx <= scanHorizon; dx += 1.0) {
            const curv = Math.abs(curvatureAtS(launchS + dx));
            if (curv <= 1e-6) continue;
            const vCorner = Math.sqrt(DEFAULT_CORNER_GRIP / curv);
            if (vCorner < launchSpeed - 1e-3) {
              const brakingDist = (launchSpeed * launchSpeed - vCorner * vCorner) / (2 * DEFAULT_BRAKE_DECEL);
              const needed = landingDist + brakingDist;
              if (dx < needed) {
                warnings.push(
                  `Blind-crest braking (Rule 8) on edge "${edge.id}" (occurrence ${occ.occurrence}): `
                  + `crest launchSpeed=${launchSpeed.toFixed(1)} m/s approaches bend (v_corner=${vCorner.toFixed(1)} m/s) `
                  + `in ${dx.toFixed(1)} m < landingDist+brakingDist (${needed.toFixed(1)} m)`,
                );
                break;
              }
            }
          }
        }
      }
      d += len;
    }
  }

  return warnings;
}

// ---- 2D convex polygon intersection & all-network deck-clearance check (Rule 5)

export type Pt2 = [number, number];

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

/** Returns vertices of the 2D XZ intersection polygon between two convex polygons, or empty if disjoint. */
function intersectPolygonsXZ(qa: readonly Pt2[], qb: readonly Pt2[]): Pt2[] {
  const areaB = polygonSignedArea2(qb);
  if (Math.abs(areaB) < 1e-9) return [];
  const sign = areaB > 0 ? -1 : 1;
  let poly: Pt2[] = qa as Pt2[];
  for (let i = 0; i < qb.length; i++) {
    const p0 = qb[i];
    const p1 = qb[(i + 1) % qb.length];
    poly = clipPolygonByEdge(poly, p0[0], p0[1], p1[0], p1[1], sign);
    if (poly.length < 3) return [];
  }
  if (Math.abs(polygonSignedArea2(poly)) < 1e-6) return [];
  return poly;
}

function segmentPolygon(s: CompiledRibbonSegment): readonly Pt2[] {
  return s.polyXZ ?? [[s.lx0, s.lz0], [s.rx0, s.rz0], [s.rx1, s.rz1], [s.lx1, s.lz1]];
}

/** Interpolates surface height y at XZ point (x, z) along a level-banked ribbon segment or flat polygon. */
function segmentYAt(seg: CompiledRibbonSegment, x: number, z: number): number {
  if (seg.y0 === seg.y1) return seg.y0;
  const dx = seg.bx - seg.ax;
  const dz = seg.bz - seg.az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-12) return seg.y0;
  const f = Math.min(1, Math.max(0, ((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq));
  return seg.y0 + (seg.y1 - seg.y0) * f;
}

function sharesJunction(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (!a || !b || a.length === 0 || b.length === 0) return false;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (a[i] === b[j]) return true;
    }
  }
  return false;
}

/**
 * Checks all non-adjacent ground elements (route ribbons, off-route ribbons, junction patches,
 * and blocked-street aprons) that overlap in XZ against decision 0011 §2:
 * at least 5 m surface-to-surface and at least 3 m underside headroom (Rule 5).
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
    const poly = segmentPolygon(segments[i]);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < poly.length; k++) {
      const [px, pz] = poly[k];
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (pz < z0) z0 = pz;
      if (pz > z1) z1 = pz;
    }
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

        // Skip neighbouring segments along the same race route (within 12 m wrapped distance).
        if (segA.occurrence >= 0 && segB.occurrence >= 0) {
          let ds = Math.abs(segA.sMid - segB.sMid);
          if (ds > routeLength * 0.5) ds = routeLength - ds;
          if (ds < 12) continue;
        }
        // Skip neighbouring segments on the same physical edge (including off-route edges).
        if (segA.edgeId === segB.edgeId && segA.uMid !== undefined && segB.uMid !== undefined) {
          if (Math.abs(segA.uMid - segB.uMid) < 12) continue;
        }
        // Skip elements legitimately sharing the same flat junction (patch, aprons, incident mouths, via edges).
        if (sharesJunction(segA.junctionIds, segB.junctionIds)) continue;

        if (maxX[i] < minX[j] || maxX[j] < minX[i] || maxZ[i] < minZ[j] || maxZ[j] < minZ[i]) continue;
        const pairKey = i < j ? i * stride + j : j * stride + i;
        if (tested.has(pairKey)) continue;
        tested.add(pairKey);

        const overlap = intersectPolygonsXZ(segmentPolygon(segA), segmentPolygon(segB));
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
