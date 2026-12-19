// Multi-edge 3D road network compiler and RaceRoute implementation. Node-safe (no Three.js/DOM).
import {
  createProjection, createSection,
  type Barrier, type BarrierGap, type BarrierPoint, type BarrierRun, type BlockedSideStreet,
  type FlatSample, type Hint, type JunctionDefinition, type Lane,
  type NetworkEdgeDefinition, type NetworkRouteDefinition, type PlanSegment, type ProfileKey,
  type Projection, type RaceRoute, type RoadEdge, type RoadProfile, type RouteTraversal, type Section,
  type Vec3, type XYZ,
} from './route';
import {
  collectCrestReports, collectRouteWarnings, MAX_SEAM_GAP, validateBarrierGapsAndBarricades,
  validateDeckClearances, validateDefinitionStructure, validateJunctionApproaches,
  validateJunctionPatch, validateLaneConnectors, validateLegalSplits, validateOffRouteReachability,
  validatePlanSegment, validateSeam, validateShortcutTags, validateVerticalProfile,
  type CompiledRibbonSegment, type ConnectorPlanMetrics, type Pt2, type ValidationReport,
} from './routeValidator';

const BASE_SAMPLE_SPACING = 1.0; // m on straight/flat segments
// Bound support-normal quantization too: 1 m crest facets can falsely launch the
// E3 look-ahead at nitro speed even when their positional chord error is <0.5 mm.
const MAX_VERTICAL_SAMPLE_SPACING = 0.25;
// E5: bound normal quantization within the AI crest margin (R=20 -> 5 cm).
const MAX_VERTICAL_GRADE_STEP = 0.0025;
const MAX_VERTICAL_SAGITTA = 0.0005; // 0.5 mm chord tolerance on vertical curves
const PLAN_INTERNAL_TOL = 0.001; // 1 mm between consecutive plan segments in an edge
const CUBIC_LUT_STEPS = 256;
const CORNER_FILLET_SEGMENTS = 5; // 4 interior vertices along each kerb-return fillet arc
const BLOCKED_APRON_EXTRA = 2.0; // m ground apron past barricadeSetback (C1A-DESIGN §1.3)
const BLOCKED_FLANK_DEPTH = 3.0; // m flanking barrier extension along blocked-arm stubs (matches wall thickness)

// Projection tolerances (decisions 0010 & 0011 §2: min deck separation is 5 m, slab is 1 m).
const HINT_LOCAL_WINDOW = 20; // segments each side along the route (~20 m on straights, ~5 m on 0.25 m crests)
const HINT_BELOW_TOL = 1.0; // m below road surface before rejecting a deck
const HINT_ABOVE_TOL = 2.0; // m above road surface (strictly < 5 m / 2)
const GLOBAL_BELOW_TOL = 1.0; // m below road surface
const GLOBAL_ABOVE_TOL = 20.0; // m airborne above road surface (matches 0011 §7 fall guard)
const GRID_CELL_SIZE = 16; // m per XZ projection grid cell

function wrapPeriodic(s: number, length: number): number {
  const w = s % length;
  return w < 0 ? w + length : w;
}

// ---- Plan curve evaluation (pure f64)

interface PlanEval {
  x: number;
  z: number;
  tx: number;
  tz: number;
  curvature: number; // signed 1/R, + = turning right
}

interface CompiledPlanSegment {
  seg: PlanSegment;
  d0: number;
  d1: number;
  length: number;
  /** Arc-length lookup table for cubic segments (cumulative lengths at t = i / CUBIC_LUT_STEPS). */
  cubicLut?: Float64Array;
}

function evalCubicRaw(
  c: readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]],
  t: number,
  out: PlanEval,
): void {
  const u = 1 - t;
  const u2 = u * u, t2 = t * t;
  const x0 = c[0][0], z0 = c[0][1];
  const x1 = c[1][0], z1 = c[1][1];
  const x2 = c[2][0], z2 = c[2][1];
  const x3 = c[3][0], z3 = c[3][1];
  out.x = u2 * u * x0 + 3 * u2 * t * x1 + 3 * u * t2 * x2 + t2 * t * x3;
  out.z = u2 * u * z0 + 3 * u2 * t * z1 + 3 * u * t2 * z2 + t2 * t * z3;
  const dx = 3 * u2 * (x1 - x0) + 6 * u * t * (x2 - x1) + 3 * t2 * (x3 - x2);
  const dz = 3 * u2 * (z1 - z0) + 6 * u * t * (z2 - z1) + 3 * t2 * (z3 - z2);
  const ddx = 6 * u * (x2 - 2 * x1 + x0) + 6 * t * (x3 - 2 * x2 + x1);
  const ddz = 6 * u * (z2 - 2 * z1 + z0) + 6 * t * (z3 - 2 * z2 + z1);
  const sp2 = dx * dx + dz * dz;
  const sp = Math.sqrt(sp2) || 1;
  out.tx = dx / sp;
  out.tz = dz / sp;
  // Positive curvature = turning right (heading atan2(tx, tz) decreasing).
  out.curvature = sp2 > 1e-12 ? (dx * ddz - dz * ddx) / (sp2 * sp) : 0;
}

function compilePlanSegment(seg: PlanSegment, d0: number): CompiledPlanSegment {
  if (seg.kind === 'line') {
    const length = Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1]);
    return { seg, d0, d1: d0 + length, length };
  }
  if (seg.kind === 'arc') {
    const length = seg.radius * Math.abs(seg.sweep);
    return { seg, d0, d1: d0 + length, length };
  }
  const lut = new Float64Array(CUBIC_LUT_STEPS + 1);
  const tmp: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  evalCubicRaw(seg.controls, 0, tmp);
  let px = tmp.x, pz = tmp.z;
  let acc = 0;
  for (let i = 1; i <= CUBIC_LUT_STEPS; i++) {
    evalCubicRaw(seg.controls, i / CUBIC_LUT_STEPS, tmp);
    acc += Math.hypot(tmp.x - px, tmp.z - pz);
    lut[i] = acc;
    px = tmp.x; pz = tmp.z;
  }
  if (acc <= 1e-9) throw new Error('Cubic plan segment has zero length');
  return { seg, d0, d1: d0 + acc, length: acc, cubicLut: lut };
}

function evalPlanSegment(cp: CompiledPlanSegment, localD: number, out: PlanEval): void {
  const seg = cp.seg;
  const clamped = Math.min(cp.length, Math.max(0, localD));
  if (seg.kind === 'line') {
    const t = clamped / cp.length;
    const dx = seg.to[0] - seg.from[0];
    const dz = seg.to[1] - seg.from[1];
    out.x = seg.from[0] + dx * t;
    out.z = seg.from[1] + dz * t;
    out.tx = dx / cp.length;
    out.tz = dz / cp.length;
    out.curvature = 0;
    return;
  }
  if (seg.kind === 'arc') {
    const t = clamped / cp.length;
    const angle = seg.startAngle + seg.sweep * t;
    const sign = seg.sweep > 0 ? 1 : -1;
    out.x = seg.center[0] + seg.radius * Math.cos(angle);
    out.z = seg.center[1] + seg.radius * Math.sin(angle);
    out.tx = -Math.sin(angle) * sign;
    out.tz = Math.cos(angle) * sign;
    out.curvature = sign / seg.radius;
    return;
  }
  const lut = cp.cubicLut!;
  let lo = 0, hi = CUBIC_LUT_STEPS;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (lut[mid] <= clamped) lo = mid;
    else hi = mid;
  }
  const span = lut[hi] - lut[lo];
  const f = span > 1e-12 ? (clamped - lut[lo]) / span : 0;
  evalCubicRaw(seg.controls, (lo + f) / CUBIC_LUT_STEPS, out);
}

function evalConnectorPlanMetrics(
  junctionId: string,
  connId: string,
  plan: readonly PlanSegment[],
): ConnectorPlanMetrics {
  const compiled: CompiledPlanSegment[] = [];
  let acc = 0;
  const prevEnd: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  const currStart: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  for (let i = 0; i < plan.length; i++) {
    validatePlanSegment(`${junctionId}/${connId}`, i, plan[i]);
    const cp = compilePlanSegment(plan[i], acc);
    if (i > 0) {
      evalPlanSegment(compiled[i - 1], compiled[i - 1].length, prevEnd);
      evalPlanSegment(cp, 0, currStart);
      const gap = Math.hypot(prevEnd.x - currStart.x, prevEnd.z - currStart.z);
      const dot = prevEnd.tx * currStart.tx + prevEnd.tz * currStart.tz;
      if (gap > PLAN_INTERNAL_TOL || dot < 1 - 1e-3) {
        throw new Error(
          `Junction "${junctionId}" connector "${connId}" plan discontinuity between segments ${i - 1} and ${i} `
          + `(gap ${(gap * 1000).toFixed(2)} mm, tangent dot ${dot.toFixed(6)})`,
        );
      }
    }
    compiled.push(cp);
    acc += cp.length;
  }
  const startEv: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  const endEv: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  evalPlanSegment(compiled[0], 0, startEv);
  evalPlanSegment(compiled[compiled.length - 1], compiled[compiled.length - 1].length, endEv);

  let minRadius = Infinity;
  const tmp: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  for (const cp of compiled) {
    if (cp.seg.kind === 'arc') {
      if (cp.seg.radius < minRadius) minRadius = cp.seg.radius;
    } else if (cp.seg.kind === 'cubic') {
      for (let k = 0; k <= 32; k++) {
        evalPlanSegment(cp, (cp.length * k) / 32, tmp);
        const absK = Math.abs(tmp.curvature);
        if (absK > 1e-9) minRadius = Math.min(minRadius, 1 / absK);
      }
    }
  }
  return {
    startX: startEv.x,
    startZ: startEv.z,
    startTx: startEv.tx,
    startTz: startEv.tz,
    endX: endEv.x,
    endZ: endEv.z,
    endTx: endEv.tx,
    endTz: endEv.tz,
    minRadius,
  };
}

// ---- Vertical profile evaluation (pure f64)

interface CompiledVerticalPiece {
  d0: number;
  d1: number;
  y0: number;
  startGrade: number;
  ySecond: number; // d²y/dd² (+1/R for sag, -1/R for crest, 0 for grade)
  radius: number; // Infinity for constant grade
}

interface VerticalEval {
  y: number;
  grade: number;
  verticalCurvature: number; // positive = crest (-ySecond)
}

function compileVerticalPieces(edge: NetworkEdgeDefinition, planLength: number): CompiledVerticalPiece[] {
  const v = edge.vertical;
  if (!v || v.segments.length === 0) {
    const startY = v?.startY ?? 0;
    return [{ d0: 0, d1: planLength, y0: startY, startGrade: 0, ySecond: 0, radius: Infinity }];
  }
  const pieces: CompiledVerticalPiece[] = [];
  let d = 0;
  let y = v.startY;
  for (const seg of v.segments) {
    if (seg.kind === 'grade') {
      pieces.push({ d0: d, d1: d + seg.length, y0: y, startGrade: seg.grade, ySecond: 0, radius: Infinity });
      d += seg.length;
      y += seg.grade * seg.length;
    } else {
      const len = seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
      const ySecond = (seg.toGrade - seg.fromGrade) / len;
      pieces.push({ d0: d, d1: d + len, y0: y, startGrade: seg.fromGrade, ySecond, radius: seg.radius });
      d += len;
      y += 0.5 * (seg.fromGrade + seg.toGrade) * len;
    }
  }
  return pieces;
}

function evalVertical(pieces: readonly CompiledVerticalPiece[], d: number, out: VerticalEval): void {
  let piece = pieces[pieces.length - 1];
  for (let i = 0; i < pieces.length; i++) {
    if (d <= pieces[i].d1 + 1e-12 || i === pieces.length - 1) {
      piece = pieces[i];
      break;
    }
  }
  const t = Math.min(piece.d1 - piece.d0, Math.max(0, d - piece.d0));
  out.y = piece.y0 + piece.startGrade * t + 0.5 * piece.ySecond * t * t;
  out.grade = piece.startGrade + piece.ySecond * t;
  out.verticalCurvature = -piece.ySecond;
}

// ---- Compiled physical edge

export interface CompiledEdge {
  readonly id: string;
  readonly definition: NetworkEdgeDefinition;
  readonly planLength: number;
  readonly length: number; // 3D arc length
  readonly slabThickness: number;
  readonly sampleCount: number; // includes both u = 0 and u = length
  readonly sampleU: Float64Array;
  readonly sampleD: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly tx: Float64Array; // 3D unit tangent
  readonly ty: Float64Array;
  readonly tz: Float64Array;
  readonly planTx: Float64Array; // horizontal unit tangent
  readonly planTz: Float64Array;
  readonly curvature: Float64Array; // plan curvature, + = right
  readonly verticalCurvature: Float64Array; // + = crest
  readonly grade: Float64Array;
  readonly leftWidths: Float64Array;
  readonly rightWidths: Float64Array;
  /** Signed road-ribbon edge offsets (profile barrier offsets ignoring gaps, falling back to ±width). */
  readonly leftRibbonOffsets: Float64Array;
  readonly rightRibbonOffsets: Float64Array;
  readonly profileKeys: readonly ProfileKey[];
  readonly jumps: readonly { startU: number; endU: number }[];
  readonly barrierGaps: readonly BarrierGap[];
  planToArc(d: number): number;
  arcToPlan(u: number): number;
  evalVerticalAtPlan(d: number, out: VerticalEval): void;
  profileAt(u: number): { leftWidth: number; rightWidth: number; lanes: readonly Lane[] };
}

// ---- Compiled junction types (C1a-1)

export interface CompiledJunctionMouth {
  readonly kind: 'approach' | 'blocked';
  /** Edge ID (for 'approach') or blocked arm ID (for 'blocked'). */
  readonly id: string;
  readonly attach?: 'start' | 'end';
  readonly sampleIndex?: number;
  readonly blockedArm?: BlockedSideStreet;
  /** Outward unit direction in XZ (pointing away from junction interior). */
  readonly outDirX: number;
  readonly outDirZ: number;
  /** Mouth centre in world XZ. */
  readonly cx: number;
  readonly cz: number;
  /** First mouth corner encountered when walking the junction boundary CCW viewed from +Y. */
  readonly ccwStartX: number;
  readonly ccwStartZ: number;
  /** Second mouth corner encountered when walking the junction boundary CCW viewed from +Y. */
  readonly ccwEndX: number;
  readonly ccwEndZ: number;
  /** Canonical left/right side of the approach edge matching ccwStart/ccwEnd. */
  readonly ccwStartSide?: 'left' | 'right';
  readonly ccwEndSide?: 'left' | 'right';
  readonly barrierHeight: number;
  readonly barrierThickness: number;
}

export interface JunctionBoundaryVertex {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Identifies exact compiled edge seam vertex for zero-T-junction sharing in routeGround. */
  readonly edgeRef?: { readonly edgeId: string; readonly sampleIndex: number; readonly side: 'left' | 'right' };
  /** Identifies exact blocked-arm mouth corner for apron seam sharing in routeGround. */
  readonly blockedRef?: { readonly armId: string; readonly corner: 'start' | 'end' };
}

export interface JunctionCornerFillet {
  readonly fromMouthIndex: number;
  readonly toMouthIndex: number;
  /** Ordered points along the kerb-return corner (from M_a.ccwEnd to M_b.ccwStart, inclusive). */
  readonly points: readonly Vec3[];
  readonly barrierHeight: number;
  readonly barrierThickness: number;
}

export interface CompiledJunction {
  readonly id: string;
  readonly definition: JunctionDefinition;
  readonly y: number;
  readonly cx: number;
  readonly cz: number;
  /** Incident mouths ordered CCW viewed from +Y around (cx, cz). */
  readonly mouths: readonly CompiledJunctionMouth[];
  /** Simple star-shaped closed polygon boundary vertices in CCW order viewed from +Y. */
  readonly boundary: readonly JunctionBoundaryVertex[];
  /** Kerb-return corner curves between consecutive mouths (when they do not already touch). */
  readonly corners: readonly JunctionCornerFillet[];
  /** Blocked arms attached to this junction. */
  readonly blockedArms: readonly BlockedSideStreet[];
  /** Internal viaEdgeIds completely covered by this junction patch (skipped in ground ribbons to avoid overlap). */
  readonly internalViaEdgeIds: readonly string[];
}

function compileEdge(
  edge: NetworkEdgeDefinition,
  profiles: Readonly<Record<string, RoadProfile>>,
  extraApproachUs: readonly number[] = [],
): CompiledEdge {
  // 1. Compile plan segments and verify internal continuity.
  const planSegs: CompiledPlanSegment[] = [];
  let planLength = 0;
  const prevEnd: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  const currStart: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  for (let i = 0; i < edge.plan.length; i++) {
    const cp = compilePlanSegment(edge.plan[i], planLength);
    if (i > 0) {
      evalPlanSegment(planSegs[i - 1], planSegs[i - 1].length, prevEnd);
      evalPlanSegment(cp, 0, currStart);
      const gap = Math.hypot(prevEnd.x - currStart.x, prevEnd.z - currStart.z);
      const dot = prevEnd.tx * currStart.tx + prevEnd.tz * currStart.tz;
      if (gap > PLAN_INTERNAL_TOL || dot < 1 - 1e-3) {
        throw new Error(
          `Edge "${edge.id}" plan discontinuity between segments ${i - 1} and ${i} `
          + `(gap ${(gap * 1000).toFixed(2)} mm, tangent dot ${dot.toFixed(6)})`,
        );
      }
    }
    planSegs.push(cp);
    planLength += cp.length;
  }

  // 2. Validate and compile vertical profile.
  validateVerticalProfile(edge, planLength);
  const vPieces = compileVerticalPieces(edge, planLength);
  const vEval: VerticalEval = { y: 0, grade: 0, verticalCurvature: 0 };

  // 3. Build fine plan-distance <-> 3D arc-length table (composite Simpson per 0.25 m step).
  const lutSteps = Math.max(16, Math.ceil(planLength / 0.25));
  const lutD = new Float64Array(lutSteps + 1);
  const lutU = new Float64Array(lutSteps + 1);
  let totalU = 0;
  for (let i = 0; i < lutSteps; i++) {
    const dA = (i / lutSteps) * planLength;
    const dB = ((i + 1) / lutSteps) * planLength;
    const dM = 0.5 * (dA + dB);
    evalVertical(vPieces, dA, vEval); const fA = Math.hypot(1, vEval.grade);
    evalVertical(vPieces, dM, vEval); const fM = Math.hypot(1, vEval.grade);
    evalVertical(vPieces, dB, vEval); const fB = Math.hypot(1, vEval.grade);
    totalU += ((dB - dA) / 6) * (fA + 4 * fM + fB);
    lutD[i + 1] = dB;
    lutU[i + 1] = totalU;
  }

  const planToArc = (d: number): number => {
    const cd = Math.min(planLength, Math.max(0, d));
    const idx = Math.min(lutSteps - 1, Math.floor((cd / planLength) * lutSteps));
    const span = lutD[idx + 1] - lutD[idx];
    const f = span > 1e-12 ? (cd - lutD[idx]) / span : 0;
    return lutU[idx] + (lutU[idx + 1] - lutU[idx]) * f;
  };

  const arcToPlan = (u: number): number => {
    const cu = Math.min(totalU, Math.max(0, u));
    let lo = 0, hi = lutSteps;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (lutU[mid] <= cu) lo = mid;
      else hi = mid;
    }
    const span = lutU[hi] - lutU[lo];
    const f = span > 1e-12 ? (cu - lutU[lo]) / span : 0;
    return lutD[lo] + (lutD[hi] - lutD[lo]) * f;
  };

  // 4. Validate profile keys and jump ranges against edge 3D arc length.
  const rawKeys = edge.profileKeys && edge.profileKeys.length > 0
    ? edge.profileKeys
    : [{ u: 0, profile: edge.profile }];
  if (rawKeys[0].u !== 0) {
    throw new Error(`Edge "${edge.id}" first profile key must be at u = 0`);
  }
  for (let i = 0; i < rawKeys.length; i++) {
    const k = rawKeys[i];
    if (!profiles[k.profile]) {
      throw new Error(`Edge "${edge.id}" profile key ${i} references unknown profile "${k.profile}"`);
    }
    if (!Number.isFinite(k.u) || k.u < 0 || k.u > totalU + 1e-6) {
      throw new Error(`Edge "${edge.id}" profile key ${i} u=${k.u} out of range [0, ${totalU.toFixed(3)}]`);
    }
    if (i > 0 && k.u < rawKeys[i - 1].u) {
      throw new Error(`Edge "${edge.id}" profile keys must be non-decreasing`);
    }
  }

  const jumps = edge.jumps ?? [];
  for (let i = 0; i < jumps.length; i++) {
    const j = jumps[i];
    if (!Number.isFinite(j.startU) || !Number.isFinite(j.endU) || j.startU < 0 || j.endU <= j.startU || j.endU > totalU + 1e-6) {
      throw new Error(
        `Edge "${edge.id}" jump range ${i} [${j.startU}, ${j.endU}] invalid for edge length ${totalU.toFixed(3)} m`,
      );
    }
  }

  const barrierGaps = edge.barrierGaps ?? [];

  // 5. Collect adaptive sample plan distances (including all exact boundaries, gap bounds & vertical apexes).
  const dList: number[] = [0, planLength];
  for (const cp of planSegs) {
    dList.push(cp.d0, cp.d1);
    const steps = Math.max(1, Math.ceil(cp.length / BASE_SAMPLE_SPACING));
    for (let k = 1; k < steps; k++) dList.push(cp.d0 + (cp.length * k) / steps);
  }
  for (const vp of vPieces) {
    dList.push(vp.d0, vp.d1);
    if (Number.isFinite(vp.radius)) {
      const segLen = vp.d1 - vp.d0;
      const maxStep = Math.min(MAX_VERTICAL_SAMPLE_SPACING, MAX_VERTICAL_GRADE_STEP * vp.radius, Math.sqrt(8 * MAX_VERTICAL_SAGITTA * vp.radius));
      const steps = Math.max(2, Math.ceil(segLen / maxStep));
      for (let k = 1; k < steps; k++) dList.push(vp.d0 + (segLen * k) / steps);
      // Insert exact vertical apex (where grade crosses 0) if it falls inside this curve.
      if (vp.ySecond !== 0) {
        const tApex = -vp.startGrade / vp.ySecond;
        if (tApex > 1e-6 && tApex < segLen - 1e-6) dList.push(vp.d0 + tApex);
      }
    }
  }
  for (const k of rawKeys) dList.push(arcToPlan(Math.min(k.u, totalU)));
  for (const j of jumps) {
    dList.push(arcToPlan(j.startU), arcToPlan(Math.min(j.endU, totalU)));
  }
  for (const g of barrierGaps) {
    if (Number.isFinite(g.startU) && g.startU >= 0 && g.startU <= totalU + 1e-6) {
      dList.push(arcToPlan(Math.min(g.startU, totalU)));
    }
    if (Number.isFinite(g.endU) && g.endU >= 0 && g.endU <= totalU + 1e-6) {
      dList.push(arcToPlan(Math.min(g.endU, totalU)));
    }
  }
  for (const u of extraApproachUs) {
    if (Number.isFinite(u) && u >= 0 && u <= totalU + 1e-6) {
      dList.push(arcToPlan(Math.min(u, totalU)));
    }
  }

  dList.sort((a, b) => a - b);
  const uniqueD: number[] = [];
  for (const d of dList) {
    const clamped = Math.min(planLength, Math.max(0, d));
    if (uniqueD.length === 0 || clamped - uniqueD[uniqueD.length - 1] > 1e-6) {
      uniqueD.push(clamped);
    }
  }
  uniqueD[0] = 0;
  uniqueD[uniqueD.length - 1] = planLength;

  // 6. Evaluate geometry & underlying ribbon widths at every sample.
  const m = uniqueD.length;
  const sampleD = Float64Array.from(uniqueD);
  const sampleU = new Float64Array(m);
  const px = new Float64Array(m);
  const py = new Float64Array(m);
  const pz = new Float64Array(m);
  const tx = new Float64Array(m);
  const ty = new Float64Array(m);
  const tz = new Float64Array(m);
  const planTx = new Float64Array(m);
  const planTz = new Float64Array(m);
  const curvature = new Float64Array(m);
  const verticalCurvature = new Float64Array(m);
  const grade = new Float64Array(m);
  const leftWidths = new Float64Array(m);
  const rightWidths = new Float64Array(m);
  const leftRibbonOffsets = new Float64Array(m);
  const rightRibbonOffsets = new Float64Array(m);

  const pEval: PlanEval = { x: 0, z: 0, tx: 0, tz: 1, curvature: 0 };
  let segIdx = 0;
  for (let i = 0; i < m; i++) {
    const d = sampleD[i];
    while (segIdx + 1 < planSegs.length && d > planSegs[segIdx].d1 + 1e-9) segIdx++;
    const cp = planSegs[segIdx];
    evalPlanSegment(cp, d - cp.d0, pEval);
    evalVertical(vPieces, d, vEval);
    sampleU[i] = i === m - 1 ? totalU : planToArc(d);
    px[i] = pEval.x;
    py[i] = vEval.y;
    pz[i] = pEval.z;
    planTx[i] = pEval.tx;
    planTz[i] = pEval.tz;
    const inv3D = 1 / Math.hypot(1, vEval.grade);
    tx[i] = pEval.tx * inv3D;
    ty[i] = vEval.grade * inv3D;
    tz[i] = pEval.tz * inv3D;
    curvature[i] = pEval.curvature;
    verticalCurvature[i] = vEval.verticalCurvature;
    grade[i] = vEval.grade;
  }

  const compiled: CompiledEdge = {
    id: edge.id,
    definition: edge,
    planLength,
    length: totalU,
    slabThickness: edge.slabThickness ?? 0,
    sampleCount: m,
    sampleU,
    sampleD,
    px, py, pz,
    tx, ty, tz,
    planTx, planTz,
    curvature,
    verticalCurvature,
    grade,
    leftWidths,
    rightWidths,
    leftRibbonOffsets,
    rightRibbonOffsets,
    profileKeys: rawKeys,
    jumps,
    barrierGaps,
    planToArc,
    arcToPlan,
    evalVerticalAtPlan: (d, out) => evalVertical(vPieces, d, out),
    profileAt: (u) => {
      const sec = createSection();
      writeEdgeProfile(compiled, profiles, u, 1, sec, false);
      return { leftWidth: sec.leftWidth, rightWidth: sec.rightWidth, lanes: sec.lanes };
    },
  };

  const sec = createSection();
  for (let i = 0; i < m; i++) {
    writeEdgeProfile(compiled, profiles, sampleU[i], 1, sec, false);
    leftWidths[i] = sec.leftWidth;
    rightWidths[i] = sec.rightWidth;
    leftRibbonOffsets[i] = sec.leftBarrier ? sec.leftBarrier.offset : -sec.leftWidth;
    rightRibbonOffsets[i] = sec.rightBarrier ? sec.rightBarrier.offset : sec.rightWidth;
  }

  return compiled;
}

/** True when canonical edge distance `u` lies inside an authored BarrierGap on canonical side `side`. */
function isInBarrierGap(edge: CompiledEdge, side: 1 | -1, u: number): boolean {
  const gaps = edge.barrierGaps;
  for (let i = 0; i < gaps.length; i++) {
    const g = gaps[i];
    if (g.side !== side) continue;
    if (u > g.startU + 1e-9 && u < g.endU - 1e-9) return true;
    if (g.startU <= 1e-9 && u <= 1e-9) return true;
    if (g.endU >= edge.length - 1e-6 && u >= edge.length - 1e-6) return true;
  }
  return false;
}

/** Writes interpolated cross-section profile at edge distance `u` (canonical edge orientation). */
function writeEdgeProfile(
  edge: CompiledEdge,
  profiles: Readonly<Record<string, RoadProfile>>,
  u: number,
  direction: 1 | -1,
  out: Section,
  applyGaps = true,
): void {
  const keys = edge.profileKeys;
  const clampedU = Math.min(edge.length, Math.max(0, u));
  let k = 0;
  while (k + 1 < keys.length && keys[k + 1].u <= clampedU) k++;
  const a = profiles[keys[k].profile];
  const next = keys[k + 1];
  const b = next ? profiles[next.profile] : a;
  const span = next ? next.u - keys[k].u : 0;
  const f = span > 1e-12 ? Math.min(1, Math.max(0, (clampedU - keys[k].u) / span)) : 0;
  const lerp = (x: number, y: number) => x + (y - x) * f;

  const leftW = lerp(a.leftWidth, b.leftWidth);
  const rightW = lerp(a.rightWidth, b.rightWidth);
  out.bank = 0;

  if (direction === 1) {
    out.leftWidth = leftW;
    out.rightWidth = rightW;
    if (out.lanes?.length !== a.lanes.length || out.lanes.some((l, i) => l.id !== a.lanes[i].id)) {
      out.lanes = a.lanes.map(l => ({ ...l }));
    }
    for (let i = 0; i < a.lanes.length; i++) {
      const lane = a.lanes[i];
      const target = b.lanes.find(l => l.id === lane.id) ?? lane;
      out.lanes[i].centre = lerp(lane.centre, target.centre);
      out.lanes[i].direction = lane.direction;
    }
    if (applyGaps && isInBarrierGap(edge, -1, clampedU)) out.leftBarrier = null;
    else copyBarrier(a.leftBarrier, b.leftBarrier, f, 1, out, 'leftBarrier');
    if (applyGaps && isInBarrierGap(edge, 1, clampedU)) out.rightBarrier = null;
    else copyBarrier(a.rightBarrier, b.rightBarrier, f, 1, out, 'rightBarrier');
  } else {
    // Reverse traversal swaps left/right and negates lateral offsets and lane directions (0010).
    out.leftWidth = rightW;
    out.rightWidth = leftW;
    if (out.lanes?.length !== a.lanes.length || out.lanes.some((l, i) => l.id !== a.lanes[a.lanes.length - 1 - i].id)) {
      out.lanes = [...a.lanes].reverse().map(l => ({ id: l.id, centre: -l.centre, direction: (l.direction === 1 ? -1 : 1) as 1 | -1 }));
    }
    for (let i = 0; i < a.lanes.length; i++) {
      const lane = a.lanes[a.lanes.length - 1 - i];
      const target = b.lanes.find(l => l.id === lane.id) ?? lane;
      out.lanes[i].centre = -lerp(lane.centre, target.centre);
      out.lanes[i].direction = lane.direction === 1 ? -1 : 1;
    }
    if (applyGaps && isInBarrierGap(edge, 1, clampedU)) out.leftBarrier = null;
    else copyBarrier(a.rightBarrier, b.rightBarrier, f, -1, out, 'leftBarrier');
    if (applyGaps && isInBarrierGap(edge, -1, clampedU)) out.rightBarrier = null;
    else copyBarrier(a.leftBarrier, b.leftBarrier, f, -1, out, 'rightBarrier');
  }
}

function copyBarrier(
  a: Barrier | null,
  b: Barrier | null,
  f: number,
  sign: 1 | -1,
  out: Section,
  slot: 'leftBarrier' | 'rightBarrier',
): void {
  if (!a) { out[slot] = null; return; }
  const target = b ?? a;
  out[slot] ??= { offset: 0, height: 0, thickness: 0 };
  out[slot]!.offset = (a.offset + (target.offset - a.offset) * f) * sign;
  out[slot]!.height = a.height + (target.height - a.height) * f;
  out[slot]!.thickness = a.thickness + (target.thickness - a.thickness) * f;
}

// ---- Junction compilation helpers

function approachSampleIndex(edge: { sampleCount: number; sampleU: Float64Array; length: number }, attach: 'start' | 'end', setback: number): number {
  if (setback <= 1e-9) return attach === 'start' ? 0 : edge.sampleCount - 1;
  const targetU = attach === 'start' ? setback : Math.max(0, edge.length - setback);
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < edge.sampleCount; i++) {
    const d = Math.abs(edge.sampleU[i] - targetU);
    if (d < bestDiff) { bestDiff = d; best = i; }
  }
  return best;
}

/** Builds a smooth kerb-return corner curve from P (outward dir da) to Q (outward dir db) in CCW order from +Y. */
function buildCornerFilletPoints(
  px: number, pz: number, daX: number, daZ: number,
  qx: number, qz: number, dbX: number, dbZ: number,
  y: number, cornerRadius: number,
): Vec3[] {
  if (cornerRadius <= 1e-6) return [{ x: px, y, z: pz }, { x: qx, y, z: qz }];

  // Outward-from-road normals at P (coming in along -da) and Q (leaving along +db).
  const naX = daZ, naZ = -daX;
  const nbX = -dbZ, nbZ = dbX;
  const det = naZ * nbX - naX * nbZ;
  if (Math.abs(det) > 1e-6) {
    const dx = qx - px;
    const dz = qz - pz;
    const t1 = (dz * nbX - dx * nbZ) / det;
    const t2 = (naX * dz - naZ * dx) / det;
    // Exact circular fillet when both tangent normals intersect at equal positive distance.
    if (t1 > 1e-3 && t2 > 1e-3 && Math.abs(t1 - t2) < 0.05) {
      const r = 0.5 * (t1 + t2);
      const ox = px + naX * r;
      const oz = pz + naZ * r;
      const a0 = Math.atan2(pz - oz, px - ox);
      const a1 = Math.atan2(qz - oz, qx - ox);
      let sweep = a1 - a0;
      while (sweep <= -Math.PI) sweep += 2 * Math.PI;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      if (Math.abs(sweep) > 1e-3 && Math.abs(sweep) < Math.PI - 1e-3) {
        const pts: Vec3[] = [];
        for (let k = 0; k <= CORNER_FILLET_SEGMENTS; k++) {
          if (k === 0) { pts.push({ x: px, y, z: pz }); continue; }
          if (k === CORNER_FILLET_SEGMENTS) { pts.push({ x: qx, y, z: qz }); continue; }
          const ang = a0 + (sweep * k) / CORNER_FILLET_SEGMENTS;
          pts.push({ x: ox + Math.cos(ang) * r, y, z: oz + Math.sin(ang) * r });
        }
        return pts;
      }
    }
    // Fallback smooth quadratic Bézier when tangent rays (-da, -db) intersect ahead of both corners.
    const iaX = -daX, iaZ = -daZ;
    const ibX = -dbX, ibZ = -dbZ;
    const tDet = iaX * (-ibZ) - iaZ * (-ibX);
    if (Math.abs(tDet) > 1e-6) {
      const s1 = (dx * (-ibZ) - dz * (-ibX)) / tDet;
      const s2 = (iaX * dz - iaZ * dx) / tDet;
      const maxReach = Math.max(cornerRadius * 4, 24);
      if (s1 > 1e-3 && s2 > 1e-3 && s1 <= maxReach && s2 <= maxReach) {
        const ix = px + iaX * s1;
        const iz = pz + iaZ * s1;
        const pts: Vec3[] = [];
        for (let k = 0; k <= CORNER_FILLET_SEGMENTS; k++) {
          if (k === 0) { pts.push({ x: px, y, z: pz }); continue; }
          if (k === CORNER_FILLET_SEGMENTS) { pts.push({ x: qx, y, z: qz }); continue; }
          const t = k / CORNER_FILLET_SEGMENTS;
          const u = 1 - t;
          pts.push({
            x: u * u * px + 2 * u * t * ix + t * t * qx,
            y,
            z: u * u * pz + 2 * u * t * iz + t * t * qz,
          });
        }
        return pts;
      }
    }
  }
  return [{ x: px, y, z: pz }, { x: qx, y, z: qz }];
}

function pointInStarPolygonXZ(
  x: number, z: number,
  cx: number, cz: number,
  boundary: readonly { readonly x: number; readonly z: number }[],
  tol = 1e-3,
): boolean {
  const n = boundary.length;
  for (let i = 0; i < n; i++) {
    const a = boundary[i];
    const b = boundary[(i + 1) % n];
    // Test against triangle (centroid, a, b) in CCW order viewed from +Y.
    const c1 = (a.z - cz) * (b.x - cx) - (a.x - cx) * (b.z - cz);
    if (c1 <= 0) continue;
    const w0 = ((a.z - z) * (b.x - x) - (a.x - x) * (b.z - z)) / c1;
    const w1 = ((b.z - z) * (cx - x) - (b.x - x) * (cz - z)) / c1;
    const w2 = ((cz - z) * (a.x - x) - (cx - x) * (a.z - z)) / c1;
    const edgeTol = tol / Math.max(1, Math.sqrt(c1));
    if (w0 >= -edgeTol && w1 >= -edgeTol && w2 >= -edgeTol) return true;
  }
  return false;
}

function compileJunction(
  jDef: JunctionDefinition,
  edgeMap: ReadonlyMap<string, CompiledEdge>,
  profiles: Readonly<Record<string, RoadProfile>>,
): CompiledJunction {
  // Rule 1: approach attachment height & grade validation.
  validateJunctionApproaches(jDef, edgeMap, approachSampleIndex);

  const sec = createSection();
  const rawMouths: CompiledJunctionMouth[] = [];
  let defaultBarrierH = 4;
  let defaultBarrierT = 3;

  for (const app of jDef.approaches) {
    const edge = edgeMap.get(app.edgeId)!;
    const idx = approachSampleIndex(edge, app.attach, app.setback ?? 0);
    const rx = -edge.planTz[idx];
    const rz = edge.planTx[idx];
    const lx = edge.px[idx] + rx * edge.leftRibbonOffsets[idx];
    const lz = edge.pz[idx] + rz * edge.leftRibbonOffsets[idx];
    const rpx = edge.px[idx] + rx * edge.rightRibbonOffsets[idx];
    const rpz = edge.pz[idx] + rz * edge.rightRibbonOffsets[idx];

    writeEdgeProfile(edge, profiles, edge.sampleU[idx], 1, sec, false);
    const bh = sec.leftBarrier?.height ?? sec.rightBarrier?.height ?? defaultBarrierH;
    const bt = sec.leftBarrier?.thickness ?? sec.rightBarrier?.thickness ?? defaultBarrierT;
    defaultBarrierH = bh;
    defaultBarrierT = bt;

    const isStart = app.attach === 'start';
    const outDirX = isStart ? edge.planTx[idx] : -edge.planTx[idx];
    const outDirZ = isStart ? edge.planTz[idx] : -edge.planTz[idx];
    // CCW viewed from +Y: 'end' enters at L and exits at R; 'start' enters at R and exits at L.
    rawMouths.push({
      kind: 'approach',
      id: app.edgeId,
      attach: app.attach,
      sampleIndex: idx,
      outDirX,
      outDirZ,
      cx: edge.px[idx],
      cz: edge.pz[idx],
      ccwStartX: isStart ? rpx : lx,
      ccwStartZ: isStart ? rpz : lz,
      ccwEndX: isStart ? lx : rpx,
      ccwEndZ: isStart ? lz : rpz,
      ccwStartSide: isStart ? 'right' : 'left',
      ccwEndSide: isStart ? 'left' : 'right',
      barrierHeight: bh,
      barrierThickness: bt,
    });
  }

  const blockedArms = jDef.blockedArms ?? [];
  for (const arm of blockedArms) {
    const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
    const dx = arm.dirXZ[0] / dl;
    const dz = arm.dirXZ[1] / dl;
    const outRightX = -dz;
    const outRightZ = dx;
    const hw = arm.width * 0.5;
    rawMouths.push({
      kind: 'blocked',
      id: arm.id,
      blockedArm: arm,
      outDirX: dx,
      outDirZ: dz,
      cx: arm.origin[0],
      cz: arm.origin[2],
      ccwStartX: arm.origin[0] + outRightX * hw,
      ccwStartZ: arm.origin[2] + outRightZ * hw,
      ccwEndX: arm.origin[0] - outRightX * hw,
      ccwEndZ: arm.origin[2] - outRightZ * hw,
      barrierHeight: defaultBarrierH,
      barrierThickness: defaultBarrierT,
    });
  }

  let sumX = 0, sumZ = 0;
  for (const m of rawMouths) { sumX += m.cx; sumZ += m.cz; }
  const cx = sumX / rawMouths.length;
  const cz = sumZ / rawMouths.length;

  // Order all incident mouths CCW viewed from +Y: atan2(-(z - cz), x - cx) increasing.
  const mouths = [...rawMouths].sort(
    (a, b) => Math.atan2(-(a.cz - cz), a.cx - cx) - Math.atan2(-(b.cz - cz), b.cx - cx),
  );

  const cornerRadius = jDef.cornerRadius ?? 4;
  const rawBoundary: JunctionBoundaryVertex[] = [];
  const corners: JunctionCornerFillet[] = [];

  for (let i = 0; i < mouths.length; i++) {
    const ma = mouths[i];
    const mb = mouths[(i + 1) % mouths.length];
    if (ma.kind === 'approach') {
      rawBoundary.push({
        x: ma.ccwStartX, y: jDef.y, z: ma.ccwStartZ,
        edgeRef: { edgeId: ma.id, sampleIndex: ma.sampleIndex!, side: ma.ccwStartSide! },
      });
      rawBoundary.push({
        x: ma.ccwEndX, y: jDef.y, z: ma.ccwEndZ,
        edgeRef: { edgeId: ma.id, sampleIndex: ma.sampleIndex!, side: ma.ccwEndSide! },
      });
    } else {
      rawBoundary.push({
        x: ma.ccwStartX, y: jDef.y, z: ma.ccwStartZ,
        blockedRef: { armId: ma.id, corner: 'start' },
      });
      rawBoundary.push({
        x: ma.ccwEndX, y: jDef.y, z: ma.ccwEndZ,
        blockedRef: { armId: ma.id, corner: 'end' },
      });
    }

    const chord = Math.hypot(mb.ccwStartX - ma.ccwEndX, mb.ccwStartZ - ma.ccwEndZ);
    if (chord > MAX_SEAM_GAP) {
      const filletPts = buildCornerFilletPoints(
        ma.ccwEndX, ma.ccwEndZ, ma.outDirX, ma.outDirZ,
        mb.ccwStartX, mb.ccwStartZ, mb.outDirX, mb.outDirZ,
        jDef.y, cornerRadius,
      );
      for (let k = 1; k < filletPts.length - 1; k++) {
        rawBoundary.push({ x: filletPts[k].x, y: jDef.y, z: filletPts[k].z });
      }
      corners.push({
        fromMouthIndex: i,
        toMouthIndex: (i + 1) % mouths.length,
        points: filletPts,
        barrierHeight: Math.max(ma.barrierHeight, mb.barrierHeight),
        barrierThickness: Math.max(ma.barrierThickness, mb.barrierThickness),
      });
    }
  }

  // Deduplicate consecutive touching boundary vertices (prefer keeping edgeRef over blockedRef/fillet).
  const boundary: JunctionBoundaryVertex[] = [];
  for (const v of rawBoundary) {
    if (boundary.length > 0) {
      const prev = boundary[boundary.length - 1];
      if (Math.hypot(v.x - prev.x, v.z - prev.z) <= MAX_SEAM_GAP) {
        if (!prev.edgeRef && v.edgeRef) boundary[boundary.length - 1] = v;
        continue;
      }
    }
    boundary.push(v);
  }
  if (boundary.length > 1) {
    const first = boundary[0];
    const last = boundary[boundary.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= MAX_SEAM_GAP) {
      if (!first.edgeRef && last.edgeRef) boundary[0] = last;
      boundary.pop();
    }
  }

  // Identify internal viaEdgeIds completely covered by this junction patch.
  const approachEdgeIds = new Set(jDef.approaches.map(a => a.edgeId));
  const seenVia = new Set<string>();
  const internalViaEdgeIds: string[] = [];
  for (const conn of jDef.connectors) {
    if (!conn.viaEdgeId || seenVia.has(conn.viaEdgeId) || approachEdgeIds.has(conn.viaEdgeId)) continue;
    seenVia.add(conn.viaEdgeId);
    const via = edgeMap.get(conn.viaEdgeId);
    if (!via) continue;
    const matchesMouth = (x: number, y: number, z: number) =>
      Math.abs(y - jDef.y) <= MAX_SEAM_GAP && mouths.some(m => m.kind === 'approach' && Math.hypot(m.cx - x, m.cz - z) <= MAX_SEAM_GAP);
    const lastIdx = via.sampleCount - 1;
    if (!matchesMouth(via.px[0], via.py[0], via.pz[0]) || !matchesMouth(via.px[lastIdx], via.py[lastIdx], via.pz[lastIdx])) {
      continue;
    }
    let allInside = true;
    for (let i = 0; i < via.sampleCount; i++) {
      if (Math.abs(via.py[i] - jDef.y) > MAX_SEAM_GAP) { allInside = false; break; }
      const rx = -via.planTz[i], rz = via.planTx[i];
      const lx = via.px[i] + rx * via.leftRibbonOffsets[i];
      const lz = via.pz[i] + rz * via.leftRibbonOffsets[i];
      const rpx = via.px[i] + rx * via.rightRibbonOffsets[i];
      const rpz = via.pz[i] + rz * via.rightRibbonOffsets[i];
      if (!pointInStarPolygonXZ(lx, lz, cx, cz, boundary) || !pointInStarPolygonXZ(rpx, rpz, cx, cz, boundary)) {
        allInside = false;
        break;
      }
    }
    if (allInside) internalViaEdgeIds.push(via.id);
  }

  return {
    id: jDef.id,
    definition: jDef,
    y: jDef.y,
    cx,
    cz,
    mouths,
    boundary,
    corners,
    blockedArms,
    internalViaEdgeIds,
  };
}

// ---- Occurrence & route jump metadata

export interface RouteOccurrence {
  readonly occurrence: number;
  readonly edgeId: string;
  readonly direction: 1 | -1;
  readonly startS: number;
  readonly endS: number;
  readonly length: number;
  readonly firstSegment: number;
  readonly segmentCount: number;
}

export interface RouteJumpRange {
  readonly occurrence: number;
  readonly edgeId: string;
  readonly startS: number;
  readonly endS: number;
  readonly startU: number;
  readonly endU: number;
}

export interface CompiledLegalSplit {
  readonly id: string;
  readonly splitJunctionId: string;
  readonly rejoinJunctionId: string;
  readonly mainStartS: number;
  readonly mainEndS: number;
  readonly mainLength: number;
  readonly branchLength: number;
  readonly mainEdgeIds: readonly string[];
  readonly branchEdgeIds: readonly string[];
  readonly segmentCount: number;
  readonly sampleU: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly tx: Float64Array;
  readonly ty: Float64Array;
  readonly tz: Float64Array;
  readonly planTx: Float64Array;
  readonly planTz: Float64Array;
  readonly curvature: Float64Array;
  readonly verticalCurvature: Float64Array;
  readonly grade: Float64Array;
  readonly leftWidths: Float64Array;
  readonly rightWidths: Float64Array;
  readonly leftBarrierOffsets: Float64Array;
  readonly rightBarrierOffsets: Float64Array;
  readonly segEdgeIndex: Int32Array;
  readonly segEdgeU0: Float64Array;
  readonly segEdgeU1: Float64Array;
  readonly segJump: Uint8Array;
  canonicalToBranchU(s: number): number;
  branchUToCanonical(u: number): number;
}

/**
 * Multi-edge 3D road network implementing `RaceRoute` (decisions 0010 & 0011).
 * Compiles all physical edges (route + off-route), junctions, barrier gaps, shared seam vertices,
 * all-network deck-clearance and junction validation, and 3D hinted projection on route[].
 */
export class NetworkRoute implements RaceRoute {
  readonly startS: number;
  readonly length: number;
  readonly n: number;
  readonly ds: number;
  readonly edges: readonly RoadEdge[];
  readonly compiledEdges: readonly CompiledEdge[];
  readonly junctions: readonly CompiledJunction[];
  readonly traversals: readonly RouteTraversal[];
  readonly barriers: readonly BarrierRun[];
  readonly occurrences: readonly RouteOccurrence[];
  readonly legalSplits: readonly CompiledLegalSplit[];
  readonly jumpRanges: readonly RouteJumpRange[];
  readonly validation: ValidationReport;

  // Shared closed-route sample arrays (vertex i connects to (i + 1) % n).
  readonly sampleS: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly tx: Float64Array; // 3D unit tangent
  readonly ty: Float64Array;
  readonly tz: Float64Array;
  readonly planTx: Float64Array; // horizontal unit tangent
  readonly planTz: Float64Array;
  readonly curvature: Float64Array; // plan curvature (+ = right)
  readonly verticalCurvature: Float64Array; // vertical curvature (+ = crest)
  readonly grade: Float64Array;
  readonly leftWidths: Float64Array;
  readonly rightWidths: Float64Array;
  readonly leftBarrierOffsets: Float64Array; // negative; falls back to -leftWidth when absent
  readonly rightBarrierOffsets: Float64Array; // positive; falls back to +rightWidth when absent

  private readonly edgeMap: ReadonlyMap<string, CompiledEdge>;
  private readonly junctionMap: ReadonlyMap<string, CompiledJunction>;
  private readonly legalSplitMap = new Map<string, number>();
  private readonly segOccurrence: Int32Array;
  private readonly segLocalIndex: Int32Array;
  private readonly segEdgeU0: Float64Array;
  private readonly segEdgeU1: Float64Array;
  private readonly segJump: Uint8Array;
  private readonly segSplitIndex: Int32Array;
  private readonly grid = new Map<number, Map<number, Int32Array>>();
  private readonly branchGrid = new Map<number, Map<number, Int32Array>>();
  private allBranchPacked = new Int32Array(0);

  constructor(readonly definition: NetworkRouteDefinition) {
    validateDefinitionStructure(definition);

    // Collect any explicit junction mouth setback distances so edges sample exact mouth positions.
    const setbackByEdge = new Map<string, number[]>();
    for (const j of definition.junctions ?? []) {
      for (const a of j.approaches) {
        if (a.setback && a.setback > 0) {
          let list = setbackByEdge.get(a.edgeId);
          if (!list) setbackByEdge.set(a.edgeId, list = []);
          list.push(a.attach === 'start' ? a.setback : -a.setback);
        }
      }
    }

    // 1. Compile every physical edge in definition.edges (both route[] and off-route edges).
    const edgeMap = new Map<string, CompiledEdge>();
    const compiledEdges: CompiledEdge[] = [];
    for (const edgeDef of definition.edges) {
      const rawSetbacks = setbackByEdge.get(edgeDef.id) ?? [];
      // First pass if negative (end-relative) setbacks exist, otherwise direct compile.
      let compiled = compileEdge(edgeDef, definition.profiles, rawSetbacks.filter(v => v > 0));
      const endSetbacks = rawSetbacks.filter(v => v < 0).map(v => compiled.length + v);
      if (endSetbacks.length > 0) {
        compiled = compileEdge(edgeDef, definition.profiles, [
          ...rawSetbacks.filter(v => v > 0),
          ...endSetbacks,
        ]);
      }
      edgeMap.set(edgeDef.id, compiled);
      compiledEdges.push(compiled);
    }
    this.edgeMap = edgeMap;
    this.compiledEdges = compiledEdges;
    this.traversals = definition.route;
    this.edges = definition.edges.map(e => ({
      id: e.id,
      closed: false,
      controls: extractEdgeControls(edgeMap.get(e.id)!),
      profile: definition.profiles[e.profile],
    }));

    // 2. Validate every seam between consecutive route[] traversals (including final-to-first closure).
    let maxSeamGap = 0;
    let maxSeamVerticalStep = 0;
    const tmpEnd = createSection();
    const tmpStart = createSection();
    const occCount = definition.route.length;

    for (let o = 0; o < occCount; o++) {
      const currT = definition.route[o];
      const nextT = definition.route[(o + 1) % occCount];
      const currE = edgeMap.get(currT.edgeId)!;
      const nextE = edgeMap.get(nextT.edgeId)!;
      const endIdx = currT.direction === 1 ? currE.sampleCount - 1 : 0;
      const startIdx = nextT.direction === 1 ? 0 : nextE.sampleCount - 1;
      const endU = currT.direction === 1 ? currE.length : 0;
      const startU = nextT.direction === 1 ? 0 : nextE.length;

      // Ignore barrierGaps here so ribbon-edge seam validation checks the underlying paved surface.
      writeEdgeProfile(currE, definition.profiles, endU, currT.direction, tmpEnd, false);
      writeEdgeProfile(nextE, definition.profiles, startU, nextT.direction, tmpStart, false);

      const eTx = currE.planTx[endIdx] * currT.direction;
      const eTz = currE.planTz[endIdx] * currT.direction;
      const sTx = nextE.planTx[startIdx] * nextT.direction;
      const sTz = nextE.planTz[startIdx] * nextT.direction;
      const eRx = -eTz, eRz = eTx;
      const sRx = -sTz, sRz = sTx;

      const eLeftOff = tmpEnd.leftBarrier ? tmpEnd.leftBarrier.offset : -tmpEnd.leftWidth;
      const eRightOff = tmpEnd.rightBarrier ? tmpEnd.rightBarrier.offset : tmpEnd.rightWidth;
      const sLeftOff = tmpStart.leftBarrier ? tmpStart.leftBarrier.offset : -tmpStart.leftWidth;
      const sRightOff = tmpStart.rightBarrier ? tmpStart.rightBarrier.offset : tmpStart.rightWidth;

      const seam = validateSeam(
        currT.edgeId,
        nextT.edgeId,
        o === occCount - 1,
        [currE.px[endIdx], currE.py[endIdx], currE.pz[endIdx]],
        [nextE.px[startIdx], nextE.py[startIdx], nextE.pz[startIdx]],
        [eTx, eTz],
        [sTx, sTz],
        [currE.px[endIdx] + eRx * eLeftOff, currE.py[endIdx], currE.pz[endIdx] + eRz * eLeftOff],
        [nextE.px[startIdx] + sRx * sLeftOff, nextE.py[startIdx], nextE.pz[startIdx] + sRz * sLeftOff],
        [currE.px[endIdx] + eRx * eRightOff, currE.py[endIdx], currE.pz[endIdx] + eRz * eRightOff],
        [nextE.px[startIdx] + sRx * sRightOff, nextE.py[startIdx], nextE.pz[startIdx] + sRz * sRightOff],
      );
      if (seam.gap > maxSeamGap) maxSeamGap = seam.gap;
      if (seam.verticalStep > maxSeamVerticalStep) maxSeamVerticalStep = seam.verticalStep;
    }

    // 2b. Compile and validate authored junctions (Rules 1, 2, 3).
    const junctions: CompiledJunction[] = [];
    const junctionMap = new Map<string, CompiledJunction>();
    for (const jDef of definition.junctions ?? []) {
      const compiled = compileJunction(jDef, edgeMap, definition.profiles);
      const patchStats = validateJunctionPatch(compiled, edgeMap);
      if (patchStats.maxSeamGap > maxSeamGap) maxSeamGap = patchStats.maxSeamGap;
      if (patchStats.maxVerticalStep > maxSeamVerticalStep) maxSeamVerticalStep = patchStats.maxVerticalStep;
      validateLaneConnectors(jDef, edgeMap, approachSampleIndex, evalConnectorPlanMetrics);
      junctions.push(compiled);
      junctionMap.set(compiled.id, compiled);
    }
    this.junctions = junctions;
    this.junctionMap = junctionMap;

    // 3. Assemble shared-vertex closed route sample arrays across all traversals.
    let totalSegments = 0;
    let totalLength = 0;
    const occurrences: RouteOccurrence[] = [];
    const jumpRanges: RouteJumpRange[] = [];

    for (let o = 0; o < occCount; o++) {
      const t = definition.route[o];
      const e = edgeMap.get(t.edgeId)!;
      const segCount = e.sampleCount - 1;
      occurrences.push({
        occurrence: o,
        edgeId: t.edgeId,
        direction: t.direction,
        startS: totalLength,
        endS: totalLength + e.length,
        length: e.length,
        firstSegment: totalSegments,
        segmentCount: segCount,
      });
      for (const j of e.jumps) {
        const startS = t.direction === 1 ? totalLength + j.startU : totalLength + (e.length - j.endU);
        const endS = t.direction === 1 ? totalLength + j.endU : totalLength + (e.length - j.startU);
        jumpRanges.push({ occurrence: o, edgeId: t.edgeId, startS, endS, startU: j.startU, endU: j.endU });
      }
      totalSegments += segCount;
      totalLength += e.length;
    }

    if (!Number.isFinite(definition.startS) || definition.startS < 0 || definition.startS >= totalLength) {
      throw new Error(`NetworkRoute startS (${definition.startS}) must be finite and in [0, ${totalLength.toFixed(3)})`);
    }

    this.startS = definition.startS;
    this.length = totalLength;
    this.n = totalSegments;
    this.ds = totalLength / totalSegments;
    this.occurrences = occurrences;
    this.jumpRanges = jumpRanges;

    const n = totalSegments;
    this.sampleS = new Float64Array(n);
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.ty = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.planTx = new Float64Array(n);
    this.planTz = new Float64Array(n);
    this.curvature = new Float64Array(n);
    this.verticalCurvature = new Float64Array(n);
    this.grade = new Float64Array(n);
    this.leftWidths = new Float64Array(n);
    this.rightWidths = new Float64Array(n);
    this.leftBarrierOffsets = new Float64Array(n);
    this.rightBarrierOffsets = new Float64Array(n);
    this.segOccurrence = new Int32Array(n);
    this.segLocalIndex = new Int32Array(n);
    this.segEdgeU0 = new Float64Array(n);
    this.segEdgeU1 = new Float64Array(n);
    this.segJump = new Uint8Array(n);

    const sec = createSection();
    let idx = 0;
    for (let o = 0; o < occCount; o++) {
      const occ = occurrences[o];
      const e = edgeMap.get(occ.edgeId)!;
      const dir = occ.direction;
      for (let k = 0; k < occ.segmentCount; k++) {
        const ei = dir === 1 ? k : e.sampleCount - 1 - k;
        const ej = dir === 1 ? k + 1 : e.sampleCount - 2 - k;
        const u0 = e.sampleU[ei];
        const u1 = e.sampleU[ej];
        const s0 = dir === 1 ? occ.startS + u0 : occ.startS + (e.length - u0);
        this.sampleS[idx] = s0;
        this.px[idx] = e.px[ei];
        this.py[idx] = e.py[ei];
        this.pz[idx] = e.pz[ei];
        this.tx[idx] = e.tx[ei] * dir;
        this.ty[idx] = e.ty[ei] * dir;
        this.tz[idx] = e.tz[ei] * dir;
        this.planTx[idx] = e.planTx[ei] * dir;
        this.planTz[idx] = e.planTz[ei] * dir;
        this.curvature[idx] = e.curvature[ei] * dir;
        // Midpoint vertical curvature & grade of the segment (matches vertical pieces cleanly).
        const dMid = 0.5 * (e.sampleD[ei] + e.sampleD[ej]);
        const vMid: VerticalEval = { y: 0, grade: 0, verticalCurvature: 0 };
        e.evalVerticalAtPlan(dMid, vMid);
        this.verticalCurvature[idx] = vMid.verticalCurvature;
        this.grade[idx] = vMid.grade * dir;

        // Use underlying profile ribbon extent (ignoring barrierGaps) so road surface & projection never pinch.
        writeEdgeProfile(e, definition.profiles, u0, dir, sec, false);
        this.leftWidths[idx] = sec.leftWidth;
        this.rightWidths[idx] = sec.rightWidth;
        this.leftBarrierOffsets[idx] = sec.leftBarrier ? sec.leftBarrier.offset : -sec.leftWidth;
        this.rightBarrierOffsets[idx] = sec.rightBarrier ? sec.rightBarrier.offset : sec.rightWidth;

        this.segOccurrence[idx] = o;
        this.segLocalIndex[idx] = k;
        this.segEdgeU0[idx] = u0;
        this.segEdgeU1[idx] = u1;
        const uMid = 0.5 * (u0 + u1);
        this.segJump[idx] = e.jumps.some(j => uMid >= j.startU - 1e-6 && uMid <= j.endU + 1e-6) ? 1 : 0;
        idx++;
      }
    }

    // 4. Build compiled ribbon segments for projection grid (route[]) and all-network deck clearance (Rule 5).
    const junctionOwnership = buildJunctionOwnershipMap(junctions, edgeMap);
    const routeRibbons: CompiledRibbonSegment[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const occ = occurrences[this.segOccurrence[i]];
      const e = edgeMap.get(occ.edgeId)!;
      const rx0 = -this.planTz[i], rz0 = this.planTx[i];
      const rx1 = -this.planTz[j], rz1 = this.planTx[j];
      const endS = j === 0 ? totalLength : this.sampleS[j];
      const uMid = 0.5 * (this.segEdgeU0[i] + this.segEdgeU1[i]);
      routeRibbons[i] = {
        edgeId: occ.edgeId,
        occurrence: occ.occurrence,
        sMid: 0.5 * (this.sampleS[i] + endS),
        uMid,
        junctionIds: junctionOwnership(occ.edgeId, uMid),
        slabThickness: e.slabThickness,
        lx0: this.px[i] + rx0 * this.leftBarrierOffsets[i],
        lz0: this.pz[i] + rz0 * this.leftBarrierOffsets[i],
        rx0: this.px[i] + rx0 * this.rightBarrierOffsets[i],
        rz0: this.pz[i] + rz0 * this.rightBarrierOffsets[i],
        rx1: this.px[j] + rx1 * this.rightBarrierOffsets[j],
        rz1: this.pz[j] + rz1 * this.rightBarrierOffsets[j],
        lx1: this.px[j] + rx1 * this.leftBarrierOffsets[j],
        lz1: this.pz[j] + rz1 * this.leftBarrierOffsets[j],
        y0: this.py[i],
        y1: this.py[j],
        ax: this.px[i], az: this.pz[i],
        bx: this.px[j], bz: this.pz[j],
      };
    }

    const allGroundSegments: CompiledRibbonSegment[] = [...routeRibbons];
    const routeEdgeIds = new Set(occurrences.map(o => o.edgeId));
    for (const e of compiledEdges) {
      if (routeEdgeIds.has(e.id)) continue;
      for (let k = 0; k < e.sampleCount - 1; k++) {
        const rx0 = -e.planTz[k], rz0 = e.planTx[k];
        const rx1 = -e.planTz[k + 1], rz1 = e.planTx[k + 1];
        const uMid = 0.5 * (e.sampleU[k] + e.sampleU[k + 1]);
        allGroundSegments.push({
          edgeId: e.id,
          occurrence: -1,
          sMid: -1,
          uMid,
          junctionIds: junctionOwnership(e.id, uMid),
          slabThickness: e.slabThickness,
          lx0: e.px[k] + rx0 * e.leftRibbonOffsets[k],
          lz0: e.pz[k] + rz0 * e.leftRibbonOffsets[k],
          rx0: e.px[k] + rx0 * e.rightRibbonOffsets[k],
          rz0: e.pz[k] + rz0 * e.rightRibbonOffsets[k],
          rx1: e.px[k + 1] + rx1 * e.rightRibbonOffsets[k + 1],
          rz1: e.pz[k + 1] + rz1 * e.rightRibbonOffsets[k + 1],
          lx1: e.px[k + 1] + rx1 * e.leftRibbonOffsets[k + 1],
          lz1: e.pz[k + 1] + rz1 * e.leftRibbonOffsets[k + 1],
          y0: e.py[k],
          y1: e.py[k + 1],
          ax: e.px[k], az: e.pz[k],
          bx: e.px[k + 1], bz: e.pz[k + 1],
        });
      }
    }
    for (const junc of junctions) {
      const b = junc.boundary;
      for (let k = 0; k < b.length; k++) {
        const va = b[k];
        const vb = b[(k + 1) % b.length];
        const tri: Pt2[] = [[junc.cx, junc.cz], [va.x, va.z], [vb.x, vb.z]];
        allGroundSegments.push({
          edgeId: `junction:${junc.id}`,
          occurrence: -1,
          sMid: -1,
          junctionIds: [junc.id],
          slabThickness: 0,
          lx0: junc.cx, lz0: junc.cz, rx0: va.x, rz0: va.z, rx1: vb.x, rz1: vb.z, lx1: junc.cx, lz1: junc.cz,
          polyXZ: tri,
          y0: junc.y, y1: junc.y,
          ax: junc.cx, az: junc.cz, bx: va.x, bz: va.z,
        });
      }
      for (const arm of junc.blockedArms) {
        const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
        const dx = arm.dirXZ[0] / dl, dz = arm.dirXZ[1] / dl;
        const rx = -dz, rz = dx;
        const hw = arm.width * 0.5;
        const depth = arm.barricadeSetback + BLOCKED_APRON_EXTRA;
        const ox = arm.origin[0], oz = arm.origin[2];
        const fx = ox + dx * depth, fz = oz + dz * depth;
        allGroundSegments.push({
          edgeId: `blocked:${arm.id}`,
          occurrence: -1,
          sMid: -1,
          junctionIds: [junc.id],
          slabThickness: 0,
          lx0: ox - rx * hw, lz0: oz - rz * hw,
          rx0: ox + rx * hw, rz0: oz + rz * hw,
          rx1: fx + rx * hw, rz1: fz + rz * hw,
          lx1: fx - rx * hw, lz1: fz - rz * hw,
          y0: junc.y, y1: junc.y,
          ax: ox, az: oz, bx: fx, bz: fz,
        });
      }
    }

    // Rule 5: all-network deck clearance.
    const clearances = validateDeckClearances(allGroundSegments, totalLength);
    // Rule 6: off-route branch reachability (no T6 dead-ends).
    validateOffRouteReachability(definition);
    // Rule 9: shortcut tag validity.
    validateShortcutTags(definition);
    // Rule 10: legal dual-branch splits.
    validateLegalSplits(definition, edgeMap, junctionMap, occurrences);

    // Compile legal dual-branch splits when authored (empty on legacy / single-loop networks).
    const compiledSplits: CompiledLegalSplit[] = [];
    this.segSplitIndex = new Int32Array(n).fill(-1);
    const branchRibbons: { splitIdx: number; seg: number; r: CompiledRibbonSegment }[] = [];
    for (let sIdx = 0; sIdx < (definition.legalSplits?.length ?? 0); sIdx++) {
      const splitDef = definition.legalSplits![sIdx];
      let matchOcc = 0;
      for (let o = 0; o + splitDef.mainEdgeIds.length <= occCount; o++) {
        let ok = true;
        for (let k = 0; k < splitDef.mainEdgeIds.length; k++) {
          if (occurrences[o + k].edgeId !== splitDef.mainEdgeIds[k]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          matchOcc = o;
          break;
        }
      }
      const mainStartS = occurrences[matchOcc].startS;
      const mainEndS = occurrences[matchOcc + splitDef.mainEdgeIds.length - 1].endS;
      const mainLength = mainEndS - mainStartS;
      for (let k = 0; k < splitDef.mainEdgeIds.length; k++) {
        const occ = occurrences[matchOcc + k];
        for (let seg = occ.firstSegment; seg < occ.firstSegment + occ.segmentCount; seg++) {
          this.segSplitIndex[seg] = sIdx;
        }
      }

      let bSegCount = 0;
      let branchLength = 0;
      for (const bid of splitDef.branchEdgeIds) {
        const be = edgeMap.get(bid)!;
        bSegCount += be.sampleCount - 1;
        branchLength += be.length;
      }
      const bVCount = bSegCount + 1;
      const bSampleU = new Float64Array(bVCount);
      const bPx = new Float64Array(bVCount);
      const bPy = new Float64Array(bVCount);
      const bPz = new Float64Array(bVCount);
      const bTx = new Float64Array(bVCount);
      const bTy = new Float64Array(bVCount);
      const bTz = new Float64Array(bVCount);
      const bPlanTx = new Float64Array(bVCount);
      const bPlanTz = new Float64Array(bVCount);
      const bCurvature = new Float64Array(bVCount);
      const bVerticalCurvature = new Float64Array(bVCount);
      const bGrade = new Float64Array(bVCount);
      const bLeftWidths = new Float64Array(bVCount);
      const bRightWidths = new Float64Array(bVCount);
      const bLeftBarrierOffsets = new Float64Array(bVCount);
      const bRightBarrierOffsets = new Float64Array(bVCount);
      const bSegEdgeIndex = new Int32Array(bSegCount);
      const bSegEdgeU0 = new Float64Array(bSegCount);
      const bSegEdgeU1 = new Float64Array(bSegCount);
      const bSegJump = new Uint8Array(bSegCount);

      let vIdx = 0;
      let accU = 0;
      const vEvalMid: VerticalEval = { y: 0, grade: 0, verticalCurvature: 0 };
      for (let bi = 0; bi < splitDef.branchEdgeIds.length; bi++) {
        const be = edgeMap.get(splitDef.branchEdgeIds[bi])!;
        const edgeSegs = be.sampleCount - 1;
        for (let k = 0; k < edgeSegs; k++) {
          const u0 = be.sampleU[k];
          const u1 = be.sampleU[k + 1];
          bSampleU[vIdx] = accU + u0;
          bPx[vIdx] = be.px[k];
          bPy[vIdx] = be.py[k];
          bPz[vIdx] = be.pz[k];
          bTx[vIdx] = be.tx[k];
          bTy[vIdx] = be.ty[k];
          bTz[vIdx] = be.tz[k];
          bPlanTx[vIdx] = be.planTx[k];
          bPlanTz[vIdx] = be.planTz[k];
          bCurvature[vIdx] = be.curvature[k];
          const dMid = 0.5 * (be.sampleD[k] + be.sampleD[k + 1]);
          be.evalVerticalAtPlan(dMid, vEvalMid);
          bVerticalCurvature[vIdx] = vEvalMid.verticalCurvature;
          bGrade[vIdx] = vEvalMid.grade;
          writeEdgeProfile(be, definition.profiles, u0, 1, sec, false);
          bLeftWidths[vIdx] = sec.leftWidth;
          bRightWidths[vIdx] = sec.rightWidth;
          bLeftBarrierOffsets[vIdx] = sec.leftBarrier ? sec.leftBarrier.offset : -sec.leftWidth;
          bRightBarrierOffsets[vIdx] = sec.rightBarrier ? sec.rightBarrier.offset : sec.rightWidth;
          bSegEdgeIndex[vIdx] = bi;
          bSegEdgeU0[vIdx] = u0;
          bSegEdgeU1[vIdx] = u1;
          const uMid = 0.5 * (u0 + u1);
          bSegJump[vIdx] = be.jumps.some(j => uMid >= j.startU - 1e-6 && uMid <= j.endU + 1e-6) ? 1 : 0;
          vIdx++;
        }
        if (bi === splitDef.branchEdgeIds.length - 1) {
          const last = be.sampleCount - 1;
          bSampleU[vIdx] = branchLength;
          bPx[vIdx] = be.px[last];
          bPy[vIdx] = be.py[last];
          bPz[vIdx] = be.pz[last];
          bTx[vIdx] = be.tx[last];
          bTy[vIdx] = be.ty[last];
          bTz[vIdx] = be.tz[last];
          bPlanTx[vIdx] = be.planTx[last];
          bPlanTz[vIdx] = be.planTz[last];
          bCurvature[vIdx] = be.curvature[last];
          bVerticalCurvature[vIdx] = vEvalMid.verticalCurvature;
          bGrade[vIdx] = vEvalMid.grade;
          writeEdgeProfile(be, definition.profiles, be.length, 1, sec, false);
          bLeftWidths[vIdx] = sec.leftWidth;
          bRightWidths[vIdx] = sec.rightWidth;
          bLeftBarrierOffsets[vIdx] = sec.leftBarrier ? sec.leftBarrier.offset : -sec.leftWidth;
          bRightBarrierOffsets[vIdx] = sec.rightBarrier ? sec.rightBarrier.offset : sec.rightWidth;
        }
        accU += be.length;
      }

      const compiledSplit: CompiledLegalSplit = {
        id: splitDef.id,
        splitJunctionId: splitDef.splitJunctionId,
        rejoinJunctionId: splitDef.rejoinJunctionId,
        mainStartS,
        mainEndS,
        mainLength,
        branchLength,
        mainEdgeIds: splitDef.mainEdgeIds,
        branchEdgeIds: splitDef.branchEdgeIds,
        segmentCount: bSegCount,
        sampleU: bSampleU,
        px: bPx,
        py: bPy,
        pz: bPz,
        tx: bTx,
        ty: bTy,
        tz: bTz,
        planTx: bPlanTx,
        planTz: bPlanTz,
        curvature: bCurvature,
        verticalCurvature: bVerticalCurvature,
        grade: bGrade,
        leftWidths: bLeftWidths,
        rightWidths: bRightWidths,
        leftBarrierOffsets: bLeftBarrierOffsets,
        rightBarrierOffsets: bRightBarrierOffsets,
        segEdgeIndex: bSegEdgeIndex,
        segEdgeU0: bSegEdgeU0,
        segEdgeU1: bSegEdgeU1,
        segJump: bSegJump,
        canonicalToBranchU: (s: number) => {
          const w = wrapPeriodic(s, totalLength);
          const clamped = Math.min(mainEndS, Math.max(mainStartS, w));
          return mainLength > 1e-12 ? ((clamped - mainStartS) / mainLength) * branchLength : 0;
        },
        branchUToCanonical: (u: number) => {
          const clamped = Math.min(branchLength, Math.max(0, u));
          return branchLength > 1e-12 ? mainStartS + (clamped / branchLength) * mainLength : mainStartS;
        },
      };
      compiledSplits.push(compiledSplit);
      this.legalSplitMap.set(splitDef.id, sIdx);

      for (let i = 0; i < bSegCount; i++) {
        const j = i + 1;
        const rx0 = -bPlanTz[i], rz0 = bPlanTx[i];
        const rx1 = -bPlanTz[j], rz1 = bPlanTx[j];
        branchRibbons.push({
          splitIdx: sIdx,
          seg: i,
          r: {
            edgeId: splitDef.branchEdgeIds[bSegEdgeIndex[i]],
            occurrence: -(sIdx + 2),
            sMid: -1,
            slabThickness: 0,
            lx0: bPx[i] + rx0 * bLeftBarrierOffsets[i],
            lz0: bPz[i] + rz0 * bLeftBarrierOffsets[i],
            rx0: bPx[i] + rx0 * bRightBarrierOffsets[i],
            rz0: bPz[i] + rz0 * bRightBarrierOffsets[i],
            rx1: bPx[j] + rx1 * bRightBarrierOffsets[j],
            rz1: bPz[j] + rz1 * bRightBarrierOffsets[j],
            lx1: bPx[j] + rx1 * bLeftBarrierOffsets[j],
            lz1: bPz[j] + rz1 * bLeftBarrierOffsets[j],
            y0: bPy[i],
            y1: bPy[j],
            ax: bPx[i], az: bPz[i],
            bx: bPx[j], bz: bPz[j],
          },
        });
      }
    }
    this.legalSplits = compiledSplits;

    // 5. Build barriers across all physical edges & junction corners, then run Rule 4.
    const isSimpleRouteOnly = junctions.length === 0 && compiledEdges.length === routeEdgeIds.size
      && compiledEdges.every(e => e.barrierGaps.length === 0);
    this.barriers = isSimpleRouteOnly ? this.buildLegacyRouteBarriers() : this.buildNetworkBarriers();
    validateBarrierGapsAndBarricades(compiledEdges, junctions, this.barriers);

    // Rules 7 & 8: jump-vs-checkpoint overshoot warning + blind-crest braking warning.
    const crests = collectCrestReports(definition.edges, (id, d) => edgeMap.get(id)!.planToArc(d));
    const warnings = collectRouteWarnings(
      occurrences,
      edgeMap,
      totalLength,
      this.startS,
      (s) => this.sampleYAt(s),
      (s) => this.curvatureAt(s),
    );
    this.validation = {
      minSurfaceClearance: clearances.minSurfaceClearance,
      minHeadroom: clearances.minHeadroom,
      maxSeamGap,
      maxSeamVerticalStep,
      crests,
      warnings,
    };

    // 6. Build XZ spatial index for fast 3D race-route projection.
    this.buildProjectionGrid(routeRibbons);
    if (branchRibbons.length > 0) this.buildBranchGrid(branchRibbons);
  }

  /** Returns the compiled physical edge by ID, if present. */
  edgeById(id: string): CompiledEdge | undefined {
    return this.edgeMap.get(id);
  }

  /** Returns the compiled junction by ID, if present. */
  junctionById(id: string): CompiledJunction | undefined {
    return this.junctionMap.get(id);
  }

  /** Returns the compiled legal split by ID, if present. */
  legalSplitById(id: string): CompiledLegalSplit | undefined {
    const idx = this.legalSplitMap.get(id);
    return idx !== undefined ? this.legalSplits[idx] : undefined;
  }

  /** Returns the split ID encoded in a projection hint, or undefined for canonical route hints. */
  legalSplitIdForHint(hint: Readonly<Hint>): string | undefined {
    const idx = -hint.occurrence - 2;
    return idx >= 0 && idx < this.legalSplits.length ? this.legalSplits[idx].id : undefined;
  }

  private sampleBranchCompiled<T extends FlatSample>(split: CompiledLegalSplit, u: number, out: T): T & Section {
    const clampedU = Math.min(split.branchLength, Math.max(0, u));
    const nSeg = split.segmentCount;
    let lo = 0, hi = nSeg;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (split.sampleU[mid] <= clampedU) lo = mid;
      else hi = mid;
    }
    const i = lo;
    const j = i + 1;
    const span = split.sampleU[j] - split.sampleU[i];
    const f = span > 1e-12 ? (clampedU - split.sampleU[i]) / span : 0;

    const x = split.px[i] + (split.px[j] - split.px[i]) * f;
    const y = split.py[i] + (split.py[j] - split.py[i]) * f;
    const z = split.pz[i] + (split.pz[j] - split.pz[i]) * f;

    let ptx = split.planTx[i] + (split.planTx[j] - split.planTx[i]) * f;
    let ptz = split.planTz[i] + (split.planTz[j] - split.planTz[i]) * f;
    const pl = Math.hypot(ptx, ptz) || 1;
    ptx /= pl;
    ptz /= pl;

    let tx3 = split.tx[i] + (split.tx[j] - split.tx[i]) * f;
    let ty3 = split.ty[i] + (split.ty[j] - split.ty[i]) * f;
    let tz3 = split.tz[i] + (split.tz[j] - split.tz[i]) * f;
    const l3 = Math.hypot(tx3, ty3, tz3) || 1;
    tx3 /= l3; ty3 /= l3; tz3 /= l3;

    const p = out as T & Section;
    p.x = x;
    p.z = z;
    p.tx = ptx;
    p.tz = ptz;
    this.writeFrame(p, x, y, z, tx3, ty3, tz3, ptx, ptz);

    const edge = this.edgeMap.get(split.branchEdgeIds[split.segEdgeIndex[i]])!;
    const localU = split.segEdgeU0[i] + (split.segEdgeU1[i] - split.segEdgeU0[i]) * f;
    writeEdgeProfile(edge, this.definition.profiles, localU, 1, p);
    p.jump = split.segJump[i] === 1;
    return p;
  }

  /** Samples a legal split branch at branch-local distance `u` in [0, branchLength]. */
  sampleBranchAt<T extends FlatSample>(splitId: string, u: number, out: T): T & Section {
    const split = this.legalSplitById(splitId);
    if (!split) throw new Error(`Unknown legalSplit "${splitId}"`);
    return this.sampleBranchCompiled(split, u, out);
  }

  /** Samples a legal split branch mapped from canonical route distance `s` in [mainStartS, mainEndS]. */
  sampleBranchAtCanonicalS<T extends FlatSample>(splitId: string, s: number, out: T): T & Section {
    const split = this.legalSplitById(splitId);
    if (!split) throw new Error(`Unknown legalSplit "${splitId}"`);
    return this.sampleBranchCompiled(split, split.canonicalToBranchU(s), out);
  }

  /** Signed plan curvature (+ = right) on a legal split branch mapped from canonical `s`. */
  branchCurvatureAtCanonicalS(splitId: string, s: number): number {
    const split = this.legalSplitById(splitId);
    if (!split) throw new Error(`Unknown legalSplit "${splitId}"`);
    const u = split.canonicalToBranchU(s);
    let lo = 0, hi = split.segmentCount;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (split.sampleU[mid] <= u) lo = mid;
      else hi = mid;
    }
    return split.curvature[lo];
  }

  /** Samples either the canonical route or the hinted legal split branch matching `proj`. */
  sampleForProjection<T extends FlatSample>(proj: Readonly<Projection>, out: T): T & Section {
    const splitIdx = -proj.hint.occurrence - 2;
    if (splitIdx >= 0 && splitIdx < this.legalSplits.length) {
      return this.sampleBranchCompiled(this.legalSplits[splitIdx], proj.u, out);
    }
    return this.sampleAt(proj.s, out);
  }

  wrapS(s: number): number {
    return wrapPeriodic(s, this.length);
  }

  wrapIndex(i: number): number {
    return ((i % this.n) + this.n) % this.n;
  }

  private segmentAtS(wrappedS: number): number {
    let lo = 0, hi = this.n;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sampleS[mid] <= wrappedS) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  private sampleYAt(s: number): number {
    const wrapped = this.wrapS(s);
    const i = this.segmentAtS(wrapped);
    const j = (i + 1) % this.n;
    const endS = j === 0 ? this.length : this.sampleS[j];
    const span = endS - this.sampleS[i];
    const f = span > 1e-12 ? (wrapped - this.sampleS[i]) / span : 0;
    return this.py[i] + (this.py[j] - this.py[i]) * f;
  }

  sectionAt<T extends FlatSample>(index: number, out: T): T & Section {
    const i = this.wrapIndex(index);
    const occ = this.occurrences[this.segOccurrence[i]];
    const edge = this.edgeMap.get(occ.edgeId)!;
    const p = out as T & Section;
    p.x = this.px[i];
    p.z = this.pz[i];
    p.tx = this.planTx[i];
    p.tz = this.planTz[i];
    this.writeFrame(p, this.px[i], this.py[i], this.pz[i], this.tx[i], this.ty[i], this.tz[i], this.planTx[i], this.planTz[i]);
    writeEdgeProfile(edge, this.definition.profiles, this.segEdgeU0[i], occ.direction, p);
    p.jump = this.segJump[i] === 1;
    return p;
  }

  sampleAt<T extends FlatSample>(s: number, out: T): T & Section {
    const wrapped = this.wrapS(s);
    const i = this.segmentAtS(wrapped);
    const j = (i + 1) % this.n;
    const endS = j === 0 ? this.length : this.sampleS[j];
    const span = endS - this.sampleS[i];
    const f = span > 1e-12 ? (wrapped - this.sampleS[i]) / span : 0;

    const x = this.px[i] + (this.px[j] - this.px[i]) * f;
    const y = this.py[i] + (this.py[j] - this.py[i]) * f;
    const z = this.pz[i] + (this.pz[j] - this.pz[i]) * f;

    let ptx = this.planTx[i] + (this.planTx[j] - this.planTx[i]) * f;
    let ptz = this.planTz[i] + (this.planTz[j] - this.planTz[i]) * f;
    const pl = Math.hypot(ptx, ptz) || 1;
    ptx /= pl;
    ptz /= pl;

    let tx3 = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    let ty3 = this.ty[i] + (this.ty[j] - this.ty[i]) * f;
    let tz3 = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const l3 = Math.hypot(tx3, ty3, tz3) || 1;
    tx3 /= l3; ty3 /= l3; tz3 /= l3;

    const p = out as T & Section;
    p.x = x;
    p.z = z;
    p.tx = ptx;
    p.tz = ptz;
    this.writeFrame(p, x, y, z, tx3, ty3, tz3, ptx, ptz);

    const occ = this.occurrences[this.segOccurrence[i]];
    const edge = this.edgeMap.get(occ.edgeId)!;
    const u = this.segEdgeU0[i] + (this.segEdgeU1[i] - this.segEdgeU0[i]) * f;
    writeEdgeProfile(edge, this.definition.profiles, u, occ.direction, p);
    p.jump = this.segJump[i] === 1;
    return p;
  }

  curvatureAt(s: number): number {
    return this.curvature[this.segmentAtS(this.wrapS(s))];
  }

  verticalCurvatureAt(s: number): number {
    return this.verticalCurvature[this.segmentAtS(this.wrapS(s))];
  }

  isJumpAt(s: number): boolean {
    return this.segJump[this.segmentAtS(this.wrapS(s))] === 1;
  }

  /**
   * 3D projection with occurrence/segment hints (decisions 0010 & 0011).
   * Prefers the hinted occurrence while `y` is plausibly on that deck, recovers in one call from
   * stale hints, uses `y` to disambiguate stacked decks, and allocates nothing when `out` is passed.
   */
  project(x: number, y: number, z: number, hint?: Hint, out?: Projection): Projection | undefined {
    if (this.legalSplits.length > 0) {
      return this.projectWithBranches(x, y, z, hint, out);
    }
    // 1. Try local search around the hinted occurrence & segment when valid.
    if (hint && hint.occurrence >= 0 && hint.occurrence < this.occurrences.length) {
      const occ = this.occurrences[hint.occurrence];
      if (occ.edgeId === hint.edgeId && hint.segment >= 0 && hint.segment < occ.segmentCount) {
        const centerSeg = occ.firstSegment + hint.segment;
        const localBest = this.searchLocal(x, y, z, centerSeg);
        if (localBest !== null) {
          return this.writeProjection(localBest.seg, localBest.f, localBest.lateral, localBest.surfaceY, out);
        }
      }
    }

    // 2. Global 3D search via XZ spatial grid (with full-route fallback when far off-road).
    const globalBest = this.searchGlobal(x, y, z);
    if (globalBest === null) return undefined;
    return this.writeProjection(globalBest.seg, globalBest.f, globalBest.lateral, globalBest.surfaceY, out);
  }

  private projectWithBranches(x: number, y: number, z: number, hint?: Hint, out?: Projection): Projection | undefined {
    if (hint && hint.occurrence <= -2) {
      const splitIdx = -hint.occurrence - 2;
      if (splitIdx >= 0 && splitIdx < this.legalSplits.length) {
        const split = this.legalSplits[splitIdx];
        if (hint.segment >= 0 && hint.segment < split.segmentCount) {
          const localBranch = this.searchBranchLocal(x, y, z, splitIdx, hint.segment);
          if (localBranch !== null) {
            return this.writeBranchProjection(splitIdx, localBranch.seg, localBranch.f, localBranch.lateral, localBranch.surfaceY, out);
          }
        }
      }
    } else if (hint && hint.occurrence >= 0 && hint.occurrence < this.occurrences.length) {
      const occ = this.occurrences[hint.occurrence];
      if (occ.edgeId === hint.edgeId && hint.segment >= 0 && hint.segment < occ.segmentCount) {
        const centerSeg = occ.firstSegment + hint.segment;
        const localBest = this.searchLocal(x, y, z, centerSeg);
        if (localBest !== null) {
          if (localBest.latExcess > 0 || this.segSplitIndex[localBest.seg] >= 0) {
            const branchHit = this.searchBranchGrid(x, y, z, true);
            if (
              branchHit !== null
              && branchHit.tier === 0
              && (localBest.latExcess > 0 || localBest.planD2 - branchHit.primary > 2.5)
            ) {
              return this.writeBranchProjection(branchHit.splitIdx, branchHit.seg, branchHit.f, branchHit.lateral, branchHit.surfaceY, out);
            }
          }
          return this.writeProjection(localBest.seg, localBest.f, localBest.lateral, localBest.surfaceY, out);
        }
      }
    }

    const mainBest = this.searchGlobal(x, y, z);
    const branchBest = this.searchBranchGrid(x, y, z, false);
    let preferBranch = false;
    if (branchBest !== null) {
      if (mainBest === null || branchBest.tier < mainBest.tier) {
        preferBranch = true;
      } else if (branchBest.tier === mainBest.tier) {
        if (branchBest.tier === 1) {
          const bDy = y - branchBest.surfaceY;
          const mDy = y - mainBest.surfaceY;
          if (bDy < mDy - 2.0) preferBranch = true;
          else if (mDy >= bDy - 2.0 && branchBest.primary < mainBest.primary - 1e-9) preferBranch = true;
        } else if (branchBest.primary < mainBest.primary - 1e-9) {
          preferBranch = true;
        }
      }
    }
    if (preferBranch) {
      return this.writeBranchProjection(branchBest!.splitIdx, branchBest!.seg, branchBest!.f, branchBest!.lateral, branchBest!.surfaceY, out);
    }
    if (mainBest === null) return undefined;
    return this.writeProjection(mainBest.seg, mainBest.f, mainBest.lateral, mainBest.surfaceY, out);
  }

  private writeFrame(
    p: Section,
    x: number, y: number, z: number,
    tx: number, ty: number, tz: number,
    ptx: number, ptz: number,
  ): void {
    p.position ??= { x: 0, y: 0, z: 0 };
    p.tangent ??= { x: 0, y: 0, z: 1 };
    p.right ??= { x: -1, y: 0, z: 0 };
    p.up ??= { x: 0, y: 1, z: 0 };
    p.position.x = x; p.position.y = y; p.position.z = z;
    p.tangent.x = tx; p.tangent.y = ty; p.tangent.z = tz;
    // Zero bank: horizontal right = (-ptz, 0, ptx), up = right × tangent.
    const rx = -ptz, rz = ptx;
    p.right.x = rx; p.right.y = 0; p.right.z = rz;
    p.up.x = -rz * ty;
    p.up.y = rz * tx - rx * tz;
    p.up.z = rx * ty;
  }

  /** Original closed-route barrier builder (preserved exactly for simple junction-free routes). */
  private buildLegacyRouteBarriers(): readonly BarrierRun[] {
    const runs: BarrierRun[] = [];
    const sec = createSection();
    for (const side of [1, -1] as const) {
      const present: (BarrierPoint | null)[] = new Array(this.n);
      let hasGap = false;
      for (let i = 0; i < this.n; i++) {
        const p = this.sectionAt(i, sec);
        const b = side === 1 ? p.rightBarrier : p.leftBarrier;
        if (!b) {
          present[i] = null;
          hasGap = true;
          continue;
        }
        const rx = -p.tz;
        const rz = p.tx;
        present[i] = {
          x: p.x + rx * b.offset,
          y: p.position.y,
          z: p.z + rz * b.offset,
          nx: rx * side,
          nz: rz * side,
          offset: b.offset,
          height: b.height,
          thickness: b.thickness,
        };
      }
      if (!hasGap) {
        runs.push({ side, closed: true, points: present as BarrierPoint[] });
      } else {
        let i = 0;
        while (i < this.n) {
          while (i < this.n && !present[i]) i++;
          if (i >= this.n) break;
          const pts: BarrierPoint[] = [];
          while (i < this.n && present[i]) { pts.push(present[i]!); i++; }
          if (pts.length >= 2) runs.push({ side, closed: false, points: pts });
        }
      }
    }
    return runs;
  }

  /**
   * Builds barrier runs per physical edge (honouring barrierGaps), adds junction kerb-return corner
   * barriers (plus blocked-arm stub flanks), and joins compatible runs across plain seams so
   * continuous walls stay seamless while open junction mouths cap cleanly.
   */
  private buildNetworkBarriers(): readonly BarrierRun[] {
    interface BarrierPiece {
      side: 1 | -1;
      points: BarrierPoint[];
    }
    const pieces: BarrierPiece[] = [];
    const sec = createSection();

    // 1. Per-edge barrier pieces across ALL physical edges (route[] + off-route).
    const makeEdgePoint = (e: CompiledEdge, i: number, side: 1 | -1): BarrierPoint | null => {
      writeEdgeProfile(e, this.definition.profiles, e.sampleU[i], 1, sec, false);
      const b = side === 1 ? sec.rightBarrier : sec.leftBarrier;
      if (!b) return null;
      const rx = -e.planTz[i];
      const rz = e.planTx[i];
      return {
        x: e.px[i] + rx * b.offset,
        y: e.py[i],
        z: e.pz[i] + rz * b.offset,
        nx: rx * side,
        nz: rz * side,
        offset: b.offset,
        height: b.height,
        thickness: b.thickness,
      };
    };

    for (const e of this.compiledEdges) {
      const segCount = e.sampleCount - 1;
      for (const side of [1, -1] as const) {
        const active = new Uint8Array(segCount);
        for (let k = 0; k < segCount; k++) {
          const uMid = 0.5 * (e.sampleU[k] + e.sampleU[k + 1]);
          if (isInBarrierGap(e, side, uMid)) continue;
          writeEdgeProfile(e, this.definition.profiles, uMid, 1, sec, false);
          const b = side === 1 ? sec.rightBarrier : sec.leftBarrier;
          if (b) active[k] = 1;
        }
        let k = 0;
        while (k < segCount) {
          while (k < segCount && !active[k]) k++;
          if (k >= segCount) break;
          const startSeg = k;
          while (k < segCount && active[k]) k++;
          const endSeg = k; // exclusive; vertices are startSeg .. endSeg inclusive
          const pts: BarrierPoint[] = [];
          for (let i = startSeg; i <= endSeg; i++) {
            const pt = makeEdgePoint(e, i, side);
            if (pt) pts.push(pt);
          }
          if (pts.length >= 2) pieces.push({ side, points: pts });
        }
      }
    }

    // 2. Junction kerb-return corner barriers (skip any corner already covered by an active viaEdge barrier).
    for (const junc of this.junctions) {
      const viaBarriers: { x0: number; z0: number; x1: number; z1: number }[] = [];
      for (const viaId of junc.internalViaEdgeIds) {
        const via = this.edgeMap.get(viaId);
        if (!via) continue;
        for (const side of [1, -1] as const) {
          const midU = via.length * 0.5;
          if (isInBarrierGap(via, side, midU)) continue;
          const p0 = makeEdgePoint(via, 0, side);
          const p1 = makeEdgePoint(via, via.sampleCount - 1, side);
          if (p0 && p1) viaBarriers.push({ x0: p0.x, z0: p0.z, x1: p1.x, z1: p1.z });
        }
      }

      for (const corner of junc.corners) {
        const raw = corner.points;
        if (raw.length < 2) continue;
        const pFirst = raw[0];
        const pLast = raw[raw.length - 1];
        const coveredByVia = viaBarriers.some(vb =>
          (Math.hypot(vb.x0 - pFirst.x, vb.z0 - pFirst.z) <= MAX_SEAM_GAP && Math.hypot(vb.x1 - pLast.x, vb.z1 - pLast.z) <= MAX_SEAM_GAP)
          || (Math.hypot(vb.x1 - pFirst.x, vb.z1 - pFirst.z) <= MAX_SEAM_GAP && Math.hypot(vb.x0 - pLast.x, vb.z0 - pLast.z) <= MAX_SEAM_GAP),
        );
        if (coveredByVia) continue;

        const ma = junc.mouths[corner.fromMouthIndex];
        const mb = junc.mouths[corner.toMouthIndex];
        const extPts: Vec3[] = [...raw];
        // Extend corners bordering a blocked arm by BLOCKED_FLANK_DEPTH along the blocked arm so
        // the recessed barricade overlaps the corner flanks cleanly without diagonal leaks.
        if (ma.kind === 'blocked') {
          extPts.unshift({
            x: pFirst.x + ma.outDirX * BLOCKED_FLANK_DEPTH,
            y: junc.y,
            z: pFirst.z + ma.outDirZ * BLOCKED_FLANK_DEPTH,
          });
        }
        if (mb.kind === 'blocked') {
          extPts.push({
            x: pLast.x + mb.outDirX * BLOCKED_FLANK_DEPTH,
            y: junc.y,
            z: pLast.z + mb.outDirZ * BLOCKED_FLANK_DEPTH,
          });
        }

        const pts: BarrierPoint[] = [];
        for (let i = 0; i < extPts.length; i++) {
          const prev = extPts[Math.max(0, i - 1)];
          const next = extPts[Math.min(extPts.length - 1, i + 1)];
          let tx = next.x - prev.x;
          let tz = next.z - prev.z;
          const len = Math.hypot(tx, tz) || 1;
          tx /= len; tz /= len;
          // Outward normal of CCW junction boundary viewed from +Y is (-tz, tx).
          let nx = -tz;
          let nz = tx;
          // Exact endpoint normals match adjacent approach/blocked outward directions so plain seams join cleanly.
          if (i === 0 && ma.kind === 'approach') {
            nx = ma.outDirZ;
            nz = -ma.outDirX;
          } else if (i === extPts.length - 1 && mb.kind === 'approach') {
            nx = -mb.outDirZ;
            nz = mb.outDirX;
          }
          pts.push({
            x: extPts[i].x,
            y: extPts[i].y,
            z: extPts[i].z,
            nx,
            nz,
            offset: 0,
            height: corner.barrierHeight,
            thickness: corner.barrierThickness,
          });
        }
        if (pts.length >= 2) pieces.push({ side: 1, points: pts });
      }
    }

    // 3. Join compatible barrier pieces across continuous seams (only when endpoints & outward normals match).
    const pointsMatch = (a: BarrierPoint, b: BarrierPoint): boolean => {
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > MAX_SEAM_GAP) return false;
      if (a.nx * b.nx + a.nz * b.nz < 0.99) return false;
      if (Math.abs(a.height - b.height) > 1e-3 || Math.abs(a.thickness - b.thickness) > 1e-3) return false;
      return true;
    };

    const used = new Uint8Array(pieces.length);
    const runs: BarrierRun[] = [];
    for (let i = 0; i < pieces.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain: BarrierPoint[] = [...pieces[i].points];
      const side = pieces[i].side;

      // Grow forward from chain end, then backward from chain start.
      let grew = true;
      while (grew) {
        grew = false;
        const tail = chain[chain.length - 1];
        for (let j = 0; j < pieces.length; j++) {
          if (used[j]) continue;
          const p = pieces[j].points;
          if (pointsMatch(tail, p[0])) {
            used[j] = 1;
            for (let k = 1; k < p.length; k++) chain.push(p[k]);
            grew = true;
            break;
          }
          if (pointsMatch(tail, p[p.length - 1])) {
            used[j] = 1;
            for (let k = p.length - 2; k >= 0; k--) chain.push(p[k]);
            grew = true;
            break;
          }
        }
        const head = chain[0];
        for (let j = 0; j < pieces.length; j++) {
          if (used[j]) continue;
          const p = pieces[j].points;
          if (pointsMatch(p[p.length - 1], head)) {
            used[j] = 1;
            for (let k = p.length - 2; k >= 0; k--) chain.unshift(p[k]);
            grew = true;
            break;
          }
          if (pointsMatch(p[0], head)) {
            used[j] = 1;
            for (let k = 1; k < p.length; k++) chain.unshift(p[k]);
            grew = true;
            break;
          }
        }
      }

      let closed = false;
      if (chain.length >= 3 && pointsMatch(chain[0], chain[chain.length - 1])) {
        chain.pop();
        closed = true;
      }
      runs.push({ side, closed, points: chain });
    }
    return runs;
  }

  private buildProjectionGrid(ribbons: readonly CompiledRibbonSegment[]): void {
    const margin = 4; // extra margin around ribbon AABB so edge-adjacent points hit the grid cell
    const buckets = new Map<number, Map<number, number[]>>();
    for (let i = 0; i < ribbons.length; i++) {
      const r = ribbons[i];
      const cx0 = Math.floor((Math.min(r.lx0, r.rx0, r.rx1, r.lx1) - margin) / GRID_CELL_SIZE);
      const cx1 = Math.floor((Math.max(r.lx0, r.rx0, r.rx1, r.lx1) + margin) / GRID_CELL_SIZE);
      const cz0 = Math.floor((Math.min(r.lz0, r.rz0, r.rz1, r.lz1) - margin) / GRID_CELL_SIZE);
      const cz1 = Math.floor((Math.max(r.lz0, r.rz0, r.rz1, r.lz1) + margin) / GRID_CELL_SIZE);
      for (let cx = cx0; cx <= cx1; cx++) {
        let col = buckets.get(cx);
        if (!col) buckets.set(cx, col = new Map());
        for (let cz = cz0; cz <= cz1; cz++) {
          let list = col.get(cz);
          if (!list) col.set(cz, list = []);
          list.push(i);
        }
      }
    }
    for (const [cx, col] of buckets) {
      const frozen = new Map<number, Int32Array>();
      for (const [cz, list] of col) frozen.set(cz, Int32Array.from(list));
      this.grid.set(cx, frozen);
    }
  }

  // Reusable scratch fields so project() allocates zero objects in the hot path.
  private readonly cand = { seg: -1, f: 0, lateral: 0, surfaceY: 0, tier: 3, primary: Infinity, latExcess: 0, planD2: 0 };
  private readonly branchCand = { splitIdx: -1, seg: -1, f: 0, lateral: 0, surfaceY: 0, tier: 3, primary: Infinity };

  private buildBranchGrid(items: readonly { splitIdx: number; seg: number; r: CompiledRibbonSegment }[]): void {
    const margin = 4;
    const allPacked = new Int32Array(items.length);
    const buckets = new Map<number, Map<number, number[]>>();
    for (let i = 0; i < items.length; i++) {
      const { splitIdx, seg, r } = items[i];
      const packed = (splitIdx << 20) | seg;
      allPacked[i] = packed;
      const cx0 = Math.floor((Math.min(r.lx0, r.rx0, r.rx1, r.lx1) - margin) / GRID_CELL_SIZE);
      const cx1 = Math.floor((Math.max(r.lx0, r.rx0, r.rx1, r.lx1) + margin) / GRID_CELL_SIZE);
      const cz0 = Math.floor((Math.min(r.lz0, r.rz0, r.rz1, r.lz1) - margin) / GRID_CELL_SIZE);
      const cz1 = Math.floor((Math.max(r.lz0, r.rz0, r.rz1, r.lz1) + margin) / GRID_CELL_SIZE);
      for (let cx = cx0; cx <= cx1; cx++) {
        let col = buckets.get(cx);
        if (!col) buckets.set(cx, col = new Map());
        for (let cz = cz0; cz <= cz1; cz++) {
          let list = col.get(cz);
          if (!list) col.set(cz, list = []);
          list.push(packed);
        }
      }
    }
    this.allBranchPacked = allPacked;
    for (const [cx, col] of buckets) {
      const frozen = new Map<number, Int32Array>();
      for (const [cz, list] of col) frozen.set(cz, Int32Array.from(list));
      this.branchGrid.set(cx, frozen);
    }
  }

  private searchBranchLocal(x: number, y: number, z: number, splitIdx: number, centerSeg: number): typeof this.branchCand | null {
    const split = this.legalSplits[splitIdx];
    const lo = Math.max(0, centerSeg - HINT_LOCAL_WINDOW);
    const hi = Math.min(split.segmentCount - 1, centerSeg + HINT_LOCAL_WINDOW);
    let bestSeg = -1;
    let bestF = 0;
    let bestLat = 0;
    let bestY = 0;
    let bestLatExcess = Infinity;
    let bestPlanD2 = Infinity;
    let bestStepDist = Infinity;

    for (let seg = lo; seg <= hi; seg++) {
      const b = seg + 1;
      const ax = split.px[seg], ay = split.py[seg], az = split.pz[seg];
      const dx = split.px[b] - ax, dz = split.pz[b] - az;
      const lenSq = dx * dx + dz * dz || 1;
      const f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const surfaceY = ay + (split.py[b] - ay) * f;
      const dy = y - surfaceY;
      if (dy < -HINT_BELOW_TOL || dy > HINT_ABOVE_TOL) continue;

      const cx = ax + dx * f;
      const cz = az + dz * f;
      const planD2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      let tx = split.planTx[seg] + (split.planTx[b] - split.planTx[seg]) * f;
      let tz = split.planTz[seg] + (split.planTz[b] - split.planTz[seg]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const lateral = (x - cx) * -tz + (z - cz) * tx;

      const leftBound = split.leftBarrierOffsets[seg] + (split.leftBarrierOffsets[b] - split.leftBarrierOffsets[seg]) * f;
      const rightBound = split.rightBarrierOffsets[seg] + (split.rightBarrierOffsets[b] - split.rightBarrierOffsets[seg]) * f;
      const latExcess = lateral < leftBound ? leftBound - lateral : lateral > rightBound ? lateral - rightBound : 0;
      const alongExcessSq = Math.max(0, planD2 - lateral * lateral);
      if (latExcess > 0 || alongExcessSq > 0.25) continue;

      const stepDist = Math.abs(seg - centerSeg);
      const better = bestSeg < 0
        || (planD2 < bestPlanD2 - 1e-9)
        || (Math.abs(planD2 - bestPlanD2) <= 1e-9 && stepDist < bestStepDist);
      if (better) {
        bestSeg = seg;
        bestF = f;
        bestLat = lateral;
        bestY = surfaceY;
        bestLatExcess = latExcess;
        bestPlanD2 = planD2;
        bestStepDist = stepDist;
      }
    }

    if (bestSeg < 0 || bestLatExcess > 0) return null;
    this.branchCand.splitIdx = splitIdx;
    this.branchCand.seg = bestSeg;
    this.branchCand.f = bestF;
    this.branchCand.lateral = bestLat;
    this.branchCand.surfaceY = bestY;
    this.branchCand.tier = 0;
    this.branchCand.primary = bestPlanD2;
    return this.branchCand;
  }

  private searchBranchGrid(x: number, y: number, z: number, cellOnly: boolean): typeof this.branchCand | null {
    const cell = this.branchGrid.get(Math.floor(x / GRID_CELL_SIZE))?.get(Math.floor(z / GRID_CELL_SIZE));
    if (cell) {
      const hit = this.scanBranchList(x, y, z, cell);
      if (hit !== null && hit.tier <= 1) return hit;
      if (cellOnly) return hit;
    } else if (cellOnly) {
      return null;
    }
    return this.scanBranchList(x, y, z, this.allBranchPacked);
  }

  private scanBranchList(x: number, y: number, z: number, cell: Int32Array): typeof this.branchCand | null {
    let bestSplit = -1;
    let bestSeg = -1;
    let bestTier = 3;
    let bestPrimary = Infinity;
    let bestSecondary = Infinity;
    let bestDy = Infinity;
    let bestF = 0;
    let bestLat = 0;
    let bestY = 0;

    for (let idx = 0; idx < cell.length; idx++) {
      const packed = cell[idx];
      const splitIdx = packed >>> 20;
      const seg = packed & 0xfffff;
      const split = this.legalSplits[splitIdx];
      const b = seg + 1;
      const ax = split.px[seg], ay = split.py[seg], az = split.pz[seg];
      const dx = split.px[b] - ax, dz = split.pz[b] - az;
      const lenSq = dx * dx + dz * dz || 1;
      const f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const surfaceY = ay + (split.py[b] - ay) * f;
      const dy = y - surfaceY;
      if (dy < -GLOBAL_BELOW_TOL || dy > GLOBAL_ABOVE_TOL) continue;

      const cx = ax + dx * f;
      const cz = az + dz * f;
      const planD2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      let tx = split.planTx[seg] + (split.planTx[b] - split.planTx[seg]) * f;
      let tz = split.planTz[seg] + (split.planTz[b] - split.planTz[seg]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const lateral = (x - cx) * -tz + (z - cz) * tx;

      const leftBound = split.leftBarrierOffsets[seg] + (split.leftBarrierOffsets[b] - split.leftBarrierOffsets[seg]) * f;
      const rightBound = split.rightBarrierOffsets[seg] + (split.rightBarrierOffsets[b] - split.rightBarrierOffsets[seg]) * f;
      const latExcess = lateral < leftBound ? leftBound - lateral : lateral > rightBound ? lateral - rightBound : 0;
      const alongExcessSq = Math.max(0, planD2 - lateral * lateral);
      const onRibbon = latExcess === 0 && alongExcessSq <= 0.25;

      const tier = onRibbon && dy <= HINT_ABOVE_TOL ? 0 : onRibbon ? 1 : 2;
      const primary = tier < 2 ? planD2 : latExcess * latExcess + alongExcessSq + dy * dy;
      const secondary = tier === 0 ? dy * dy : tier === 1 ? dy : planD2;

      let better = false;
      if (tier < bestTier) better = true;
      else if (tier === bestTier) {
        if (tier === 1) {
          if (dy < bestDy - 2.0) better = true;
          else if (dy <= bestDy + 2.0) {
            better = primary < bestPrimary - 1e-9
              || (Math.abs(primary - bestPrimary) <= 1e-9 && (secondary < bestSecondary - 1e-9
                || (Math.abs(secondary - bestSecondary) <= 1e-9 && seg < bestSeg)));
          }
        } else {
          better = primary < bestPrimary - 1e-9
            || (Math.abs(primary - bestPrimary) <= 1e-9 && (secondary < bestSecondary - 1e-9
              || (Math.abs(secondary - bestSecondary) <= 1e-9 && seg < bestSeg)));
        }
      }
      if (better) {
        bestSplit = splitIdx; bestSeg = seg; bestTier = tier;
        bestPrimary = primary; bestSecondary = secondary; bestDy = dy;
        bestF = f; bestLat = lateral; bestY = surfaceY;
      }
    }
    if (bestSeg < 0) return null;
    this.branchCand.splitIdx = bestSplit;
    this.branchCand.seg = bestSeg;
    this.branchCand.f = bestF;
    this.branchCand.lateral = bestLat;
    this.branchCand.surfaceY = bestY;
    this.branchCand.tier = bestTier;
    this.branchCand.primary = bestPrimary;
    return this.branchCand;
  }

  private writeBranchProjection(
    splitIdx: number,
    seg: number,
    f: number,
    lateral: number,
    surfaceY: number,
    out?: Projection,
  ): Projection {
    const result = out ?? createProjection();
    const split = this.legalSplits[splitIdx];
    const branchU = split.sampleU[seg] + f * (split.sampleU[seg + 1] - split.sampleU[seg]);
    const s = this.wrapS(split.branchUToCanonical(branchU));
    result.hint.occurrence = -(splitIdx + 2);
    result.hint.edgeId = split.branchEdgeIds[split.segEdgeIndex[seg]];
    result.hint.segment = seg;
    result.s = s;
    result.u = branchU;
    result.lateral = lateral;
    result.surfaceY = surfaceY;
    return result;
  }

  private searchLocal(x: number, y: number, z: number, centerSeg: number): typeof this.cand | null {
    const n = this.n;
    let bestSeg = -1;
    let bestF = 0;
    let bestLat = 0;
    let bestY = 0;
    let bestLatExcess = Infinity;
    let bestPlanD2 = Infinity;
    let bestStepDist = Infinity;

    for (let k = -HINT_LOCAL_WINDOW; k <= HINT_LOCAL_WINDOW; k++) {
      const seg = ((centerSeg + k) % n + n) % n;
      const b = (seg + 1) % n;
      const ax = this.px[seg], ay = this.py[seg], az = this.pz[seg];
      const dx = this.px[b] - ax, dz = this.pz[b] - az;
      const lenSq = dx * dx + dz * dz || 1;
      const f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const surfaceY = ay + (this.py[b] - ay) * f;
      const dy = y - surfaceY;
      if (dy < -HINT_BELOW_TOL || dy > HINT_ABOVE_TOL) continue;

      const cx = ax + dx * f;
      const cz = az + dz * f;
      const planD2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      let tx = this.planTx[seg] + (this.planTx[b] - this.planTx[seg]) * f;
      let tz = this.planTz[seg] + (this.planTz[b] - this.planTz[seg]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const lateral = (x - cx) * -tz + (z - cz) * tx;

      const leftBound = this.leftBarrierOffsets[seg] + (this.leftBarrierOffsets[b] - this.leftBarrierOffsets[seg]) * f;
      const rightBound = this.rightBarrierOffsets[seg] + (this.rightBarrierOffsets[b] - this.rightBarrierOffsets[seg]) * f;
      const maxSpan = Math.max(-leftBound, rightBound);
      const latExcess = lateral < leftBound ? leftBound - lateral : lateral > rightBound ? lateral - rightBound : 0;
      const alongExcessSq = Math.max(0, planD2 - lateral * lateral);
      // If way off-road laterally or longitudinally past the local window (stale/teleported hint), fall back to global.
      if (latExcess > maxSpan * 2 || alongExcessSq > 0.25) continue;

      const stepDist = Math.abs(k);
      const better = bestSeg < 0
        || (latExcess < bestLatExcess - 1e-6)
        || (Math.abs(latExcess - bestLatExcess) <= 1e-6 && planD2 < bestPlanD2 - 1e-9)
        || (Math.abs(latExcess - bestLatExcess) <= 1e-6 && Math.abs(planD2 - bestPlanD2) <= 1e-9 && stepDist < bestStepDist);
      if (better) {
        bestSeg = seg;
        bestF = f;
        bestLat = lateral;
        bestY = surfaceY;
        bestLatExcess = latExcess;
        bestPlanD2 = planD2;
        bestStepDist = stepDist;
      }
    }

    if (bestSeg < 0) return null;
    this.cand.seg = bestSeg;
    this.cand.f = bestF;
    this.cand.lateral = bestLat;
    this.cand.surfaceY = bestY;
    this.cand.latExcess = bestLatExcess;
    this.cand.planD2 = bestPlanD2;
    return this.cand;
  }

  private searchGlobal(x: number, y: number, z: number): typeof this.cand | null {
    const cell = this.grid.get(Math.floor(x / GRID_CELL_SIZE))?.get(Math.floor(z / GRID_CELL_SIZE));
    if (cell) {
      const hit = this.scanSegments(x, y, z, cell, cell.length);
      // Any Tier 0/1 (on-ribbon) match in the cell is guaranteed exact because every containing
      // ribbon is indexed into this cell. Only fall back to a full scan for off-ribbon points.
      if (hit !== null && hit.tier <= 1) return hit;
    }
    return this.scanSegments(x, y, z, null, this.n);
  }

  private scanSegments(
    x: number, y: number, z: number,
    list: Int32Array | null,
    count: number,
  ): typeof this.cand | null {
    const n = this.n;
    // Tier 0: inside ribbon & within [-HINT_BELOW_TOL, +HINT_ABOVE_TOL]
    // Tier 1: inside ribbon & airborne above surface (+HINT_ABOVE_TOL < dy <= +GLOBAL_ABOVE_TOL); highest deck wins
    // Tier 2: outside ribbon & within [-GLOBAL_BELOW_TOL, +GLOBAL_ABOVE_TOL]; closest 3D distance wins
    let bestSeg = -1;
    let bestTier = 3;
    let bestPrimary = Infinity;
    let bestSecondary = Infinity;
    let bestDy = Infinity;
    let bestF = 0;
    let bestLat = 0;
    let bestY = 0;

    for (let idx = 0; idx < count; idx++) {
      const seg = list ? list[idx] : idx;
      const b = (seg + 1) % n;
      const ax = this.px[seg], ay = this.py[seg], az = this.pz[seg];
      const dx = this.px[b] - ax, dz = this.pz[b] - az;
      const lenSq = dx * dx + dz * dz || 1;
      const f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lenSq));
      const surfaceY = ay + (this.py[b] - ay) * f;
      const dy = y - surfaceY;
      if (dy < -GLOBAL_BELOW_TOL || dy > GLOBAL_ABOVE_TOL) continue;

      const cx = ax + dx * f;
      const cz = az + dz * f;
      const planD2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      let tx = this.planTx[seg] + (this.planTx[b] - this.planTx[seg]) * f;
      let tz = this.planTz[seg] + (this.planTz[b] - this.planTz[seg]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const lateral = (x - cx) * -tz + (z - cz) * tx;

      const leftBound = this.leftBarrierOffsets[seg] + (this.leftBarrierOffsets[b] - this.leftBarrierOffsets[seg]) * f;
      const rightBound = this.rightBarrierOffsets[seg] + (this.rightBarrierOffsets[b] - this.rightBarrierOffsets[seg]) * f;
      const latExcess = lateral < leftBound ? leftBound - lateral : lateral > rightBound ? lateral - rightBound : 0;
      const alongExcessSq = Math.max(0, planD2 - lateral * lateral);
      const onRibbon = latExcess === 0 && alongExcessSq <= 0.25;

      let tier: number;
      let primary: number;
      let secondary: number;
      if (onRibbon && dy <= HINT_ABOVE_TOL) {
        tier = 0;
        // On a valid route at most one deck lies within [-1, +2] m vertically; pick closest segment on it.
        primary = planD2;
        secondary = dy * dy;
      } else if (onRibbon) {
        tier = 1;
        // Airborne above road(s): prefer the highest surface underneath (decks are >= 5 m apart).
        primary = planD2;
        secondary = dy;
      } else {
        tier = 2;
        // Off-ribbon: 3D distance to ribbon edge (horizontal excess + longitudinal overshoot + vertical).
        primary = latExcess * latExcess + alongExcessSq + dy * dy;
        secondary = planD2;
      }

      let better = false;
      if (tier < bestTier) {
        better = true;
      } else if (tier === bestTier) {
        if (tier === 1) {
          // Decks are separated by >= 5 m: > 2 m lower dy is strictly a higher deck directly below.
          if (dy < bestDy - 2.0) better = true;
          else if (dy <= bestDy + 2.0) {
            better = primary < bestPrimary - 1e-9
              || (Math.abs(primary - bestPrimary) <= 1e-9 && (secondary < bestSecondary - 1e-9
                || (Math.abs(secondary - bestSecondary) <= 1e-9 && seg < bestSeg)));
          }
        } else {
          better = primary < bestPrimary - 1e-9
            || (Math.abs(primary - bestPrimary) <= 1e-9 && (secondary < bestSecondary - 1e-9
              || (Math.abs(secondary - bestSecondary) <= 1e-9 && seg < bestSeg)));
        }
      }

      if (better) {
        bestSeg = seg;
        bestTier = tier;
        bestPrimary = primary;
        bestSecondary = secondary;
        bestDy = dy;
        bestF = f;
        bestLat = lateral;
        bestY = surfaceY;
      }
    }

    if (bestSeg < 0) return null;
    this.cand.seg = bestSeg;
    this.cand.f = bestF;
    this.cand.lateral = bestLat;
    this.cand.surfaceY = bestY;
    this.cand.tier = bestTier;
    this.cand.primary = bestPrimary;
    return this.cand;
  }

  private writeProjection(seg: number, f: number, lateral: number, surfaceY: number, out?: Projection): Projection {
    const result = out ?? createProjection();
    const occ = this.occurrences[this.segOccurrence[seg]];
    const b = (seg + 1) % this.n;
    const endS = b === 0 ? this.length : this.sampleS[b];
    const s = this.wrapS(this.sampleS[seg] + f * (endS - this.sampleS[seg]));
    const u = this.segEdgeU0[seg] + f * (this.segEdgeU1[seg] - this.segEdgeU0[seg]);
    result.hint.occurrence = occ.occurrence;
    result.hint.edgeId = occ.edgeId;
    result.hint.segment = this.segLocalIndex[seg];
    result.s = s;
    result.u = u;
    result.lateral = lateral;
    result.surfaceY = surfaceY;
    return result;
  }
}

/** Maps `(edgeId, u)` to any junction IDs whose flat mouth/interior legitimately touches it. */
function buildJunctionOwnershipMap(
  junctions: readonly CompiledJunction[],
  edgeMap: ReadonlyMap<string, CompiledEdge>,
): (edgeId: string, u: number) => readonly string[] | undefined {
  const byEdge = new Map<string, { junctionId: string; uMin: number; uMax: number }[]>();
  const add = (edgeId: string, junctionId: string, uMin: number, uMax: number) => {
    let list = byEdge.get(edgeId);
    if (!list) byEdge.set(edgeId, list = []);
    list.push({ junctionId, uMin, uMax });
  };
  for (const j of junctions) {
    for (const app of j.definition.approaches) {
      const e = edgeMap.get(app.edgeId);
      if (!e) continue;
      const sb = app.setback ?? 0;
      if (app.attach === 'start') add(e.id, j.id, 0, sb + 12);
      else add(e.id, j.id, e.length - sb - 12, e.length);
    }
    for (const c of j.definition.connectors) {
      if (c.viaEdgeId) {
        const e = edgeMap.get(c.viaEdgeId);
        if (e) add(e.id, j.id, 0, e.length);
      }
    }
  }
  return (edgeId: string, u: number) => {
    const entries = byEdge.get(edgeId);
    if (!entries) return undefined;
    let out: string[] | undefined;
    for (const entry of entries) {
      if (u >= entry.uMin - 1e-6 && u <= entry.uMax + 1e-6) {
        out ??= [];
        if (!out.includes(entry.junctionId)) out.push(entry.junctionId);
      }
    }
    return out;
  };
}

function extractEdgeControls(compiled: CompiledEdge): readonly XYZ[] {
  const pts: XYZ[] = [];
  for (let i = 0; i < compiled.sampleCount; i += Math.max(1, Math.floor(compiled.sampleCount / 8))) {
    pts.push([compiled.px[i], compiled.py[i], compiled.pz[i]]);
  }
  const last = compiled.sampleCount - 1;
  if (pts.length === 0 || pts[pts.length - 1][0] !== compiled.px[last] || pts[pts.length - 1][2] !== compiled.pz[last]) {
    pts.push([compiled.px[last], compiled.py[last], compiled.pz[last]]);
  }
  return pts;
}
