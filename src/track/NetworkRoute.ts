// Multi-edge 3D road network compiler and RaceRoute implementation. Node-safe (no Three.js/DOM).
import {
  createProjection, createSection,
  type Barrier, type BarrierPoint, type BarrierRun, type FlatSample, type Hint,
  type NetworkEdgeDefinition, type NetworkRouteDefinition, type PlanSegment, type ProfileKey,
  type Projection, type RaceRoute, type RoadEdge, type RoadProfile, type RouteTraversal,
  type Section, type XYZ,
} from './route';
import {
  collectCrestReports, validateDeckClearances, validateDefinitionStructure, validateSeam,
  validateVerticalProfile, type CompiledRibbonSegment, type ValidationReport,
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
  readonly profileKeys: readonly ProfileKey[];
  readonly jumps: readonly { startU: number; endU: number }[];
  planToArc(d: number): number;
  arcToPlan(u: number): number;
  evalVerticalAtPlan(d: number, out: VerticalEval): void;
}

function compileEdge(edge: NetworkEdgeDefinition, profiles: Readonly<Record<string, RoadProfile>>): CompiledEdge {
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

  // 5. Collect adaptive sample plan distances (including all exact boundaries & vertical apexes).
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

  // 6. Evaluate geometry at every sample.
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

  return {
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
    profileKeys: rawKeys,
    jumps,
    planToArc,
    arcToPlan,
    evalVerticalAtPlan: (d, out) => evalVertical(vPieces, d, out),
  };
}

/** Writes interpolated cross-section profile at edge distance `u` (canonical edge orientation). */
function writeEdgeProfile(
  edge: CompiledEdge,
  profiles: Readonly<Record<string, RoadProfile>>,
  u: number,
  direction: 1 | -1,
  out: Section,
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
    copyBarrier(a.leftBarrier, b.leftBarrier, f, 1, out, 'leftBarrier');
    copyBarrier(a.rightBarrier, b.rightBarrier, f, 1, out, 'rightBarrier');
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
    copyBarrier(a.rightBarrier, b.rightBarrier, f, -1, out, 'leftBarrier');
    copyBarrier(a.leftBarrier, b.leftBarrier, f, -1, out, 'rightBarrier');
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

/**
 * Multi-edge 3D road network implementing `RaceRoute` (decisions 0010 & 0011).
 * Compiles edges with plan spans, vertical profiles, keyed road profiles, jump flags,
 * shared seam vertices, barrier runs, deck-clearance validation, and 3D hinted projection.
 */
export class NetworkRoute implements RaceRoute {
  readonly startS: number;
  readonly length: number;
  readonly n: number;
  readonly ds: number;
  readonly edges: readonly RoadEdge[];
  readonly traversals: readonly RouteTraversal[];
  readonly barriers: readonly BarrierRun[];
  readonly occurrences: readonly RouteOccurrence[];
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
  private readonly segOccurrence: Int32Array;
  private readonly segLocalIndex: Int32Array;
  private readonly segEdgeU0: Float64Array;
  private readonly segEdgeU1: Float64Array;
  private readonly segJump: Uint8Array;
  private readonly grid = new Map<number, Map<number, Int32Array>>();

  constructor(readonly definition: NetworkRouteDefinition) {
    validateDefinitionStructure(definition);

    // 1. Compile every physical edge.
    const edgeMap = new Map<string, CompiledEdge>();
    for (const edgeDef of definition.edges) {
      edgeMap.set(edgeDef.id, compileEdge(edgeDef, definition.profiles));
    }
    this.edgeMap = edgeMap;
    this.traversals = definition.route;
    this.edges = definition.edges.map(e => ({
      id: e.id,
      closed: false,
      controls: extractEdgeControls(edgeMap.get(e.id)!),
      profile: definition.profiles[e.profile],
    }));

    // 2. Validate every seam between consecutive traversals (including final-to-first closure).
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

      writeEdgeProfile(currE, definition.profiles, endU, currT.direction, tmpEnd);
      writeEdgeProfile(nextE, definition.profiles, startU, nextT.direction, tmpStart);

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

        writeEdgeProfile(e, definition.profiles, u0, dir, sec);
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

    // 4. Build compiled ribbon segments for stacked-deck clearance validation.
    const ribbons: CompiledRibbonSegment[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const occ = occurrences[this.segOccurrence[i]];
      const e = edgeMap.get(occ.edgeId)!;
      const rx0 = -this.planTz[i], rz0 = this.planTx[i];
      const rx1 = -this.planTz[j], rz1 = this.planTx[j];
      const endS = j === 0 ? totalLength : this.sampleS[j];
      ribbons[i] = {
        edgeId: occ.edgeId,
        occurrence: occ.occurrence,
        sMid: 0.5 * (this.sampleS[i] + endS),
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

    const clearances = validateDeckClearances(ribbons, totalLength);
    const crests = collectCrestReports(definition.edges, (id, d) => edgeMap.get(id)!.planToArc(d));
    this.validation = {
      minSurfaceClearance: clearances.minSurfaceClearance,
      minHeadroom: clearances.minHeadroom,
      maxSeamGap,
      maxSeamVerticalStep,
      crests,
    };

    // 5. Build barriers and XZ spatial index for fast 3D projection.
    this.barriers = this.buildBarriers();
    this.buildProjectionGrid(ribbons);
  }

  /** Returns the compiled physical edge by ID, if present. */
  edgeById(id: string): CompiledEdge | undefined {
    return this.edgeMap.get(id);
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

  private buildBarriers(): readonly BarrierRun[] {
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
        // Split into contiguous open barrier runs around any null gaps.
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
  private readonly cand = { seg: -1, f: 0, lateral: 0, surfaceY: 0, tier: 3 };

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
