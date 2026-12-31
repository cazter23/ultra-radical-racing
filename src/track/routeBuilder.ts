// Shared Node-safe analytical plan/vertical chain helpers for authored NetworkRoute circuits.
// Extracted verbatim from C2–C8 *Def.ts files: arithmetic order stays bit-identical so compiled
// geometry, PRNG usage, validation metrics, and physics colliders do not drift.
import type { PlanSegment, VerticalSegment, XZ } from './route';

export const DEG = Math.PI / 180;

export interface Cursor { x: number; z: number; psi: number }

export type LineStep = { kind: 'line'; len: number };
export type ArcStep = { kind: 'arc'; radius: number; dPsi: number };
export type PlanStep = LineStep | ArcStep;

export interface ChainPlanResult {
  plan: PlanSegment[];
  end: Cursor;
  planLen: number;
}

export function addLine(cur: Cursor, len: number): { seg: PlanSegment; end: Cursor } {
  const nx = cur.x + len * Math.cos(cur.psi);
  const nz = cur.z + len * Math.sin(cur.psi);
  return {
    seg: { kind: 'line', from: [cur.x, cur.z], to: [nx, nz] },
    end: { x: nx, z: nz, psi: cur.psi },
  };
}

/** `dPsi > 0` turns RIGHT (clockwise in heading), `dPsi < 0` turns LEFT. */
export function addArc(cur: Cursor, radius: number, dPsi: number): { seg: PlanSegment; end: Cursor } {
  const sign = dPsi >= 0 ? 1 : -1;
  const startAngle = cur.psi - sign * (Math.PI / 2);
  const cx = cur.x - radius * Math.cos(startAngle);
  const cz = cur.z - radius * Math.sin(startAngle);
  const endAngle = startAngle + dPsi;
  return {
    seg: { kind: 'arc', center: [cx, cz], radius, startAngle, sweep: dPsi },
    end: {
      x: cx + radius * Math.cos(endAngle),
      z: cz + radius * Math.sin(endAngle),
      psi: cur.psi + dPsi,
    },
  };
}

export function chainPlan(start: Cursor, steps: readonly PlanStep[]): ChainPlanResult {
  const plan: PlanSegment[] = [];
  let cur = start;
  let planLen = 0;
  for (const st of steps) {
    if (st.kind === 'line') {
      const r = addLine(cur, st.len);
      plan.push(r.seg);
      cur = r.end;
      planLen += st.len;
    } else {
      const r = addArc(cur, st.radius, st.dPsi);
      plan.push(r.seg);
      cur = r.end;
      planLen += st.radius * Math.abs(st.dPsi);
    }
  }
  return { plan, end: cur, planLen };
}

/** Computes a smooth S-grade transition between two level elevations at zero endpoint grades. */
export function verticalTransition(
  len: number,
  dy: number,
  gradeMag: number,
  sagR: number,
  crestR: number,
  leadFlat = 0,
): VerticalSegment[] {
  const sign = dy >= 0 ? 1 : -1;
  const g = sign * Math.abs(gradeMag);
  const rFirst = sign > 0 ? sagR : crestR;
  const rSecond = sign > 0 ? crestR : sagR;
  const lFirst = rFirst * Math.abs(g);
  const lSecond = rSecond * Math.abs(g);
  const dyCurves = 0.5 * g * (lFirst + lSecond);
  const lMid = (dy - dyCurves) / g;
  const trailFlat = len - leadFlat - lFirst - lMid - lSecond;
  if (lMid < -1e-6 || trailFlat < -1e-6) {
    throw new Error(`Invalid vertical transition: lMid=${lMid.toFixed(3)}, trailFlat=${trailFlat.toFixed(3)}`);
  }
  const segs: VerticalSegment[] = [];
  if (leadFlat > 1e-6) segs.push({ kind: 'grade', length: leadFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: rFirst, fromGrade: 0, toGrade: g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: g });
  segs.push({ kind: 'curve', radius: rSecond, fromGrade: g, toGrade: 0 });
  if (trailFlat > 1e-6) segs.push({ kind: 'grade', length: trailFlat, grade: 0 });
  return segs;
}

/** Symmetric 0 -> peakY -> 0 vertical dip or rise with zero endpoint grades. */
export function verticalDip(
  totalLen: number,
  peakY: number,
  gradeMag: number,
  sagR: number,
  crestR: number,
  leadFlat = 4,
): VerticalSegment[] {
  const sign = peakY >= 0 ? 1 : -1;
  const g = sign * Math.abs(gradeMag);
  const r1 = sign > 0 ? sagR : crestR;
  const r2 = sign > 0 ? crestR : sagR;
  const l1 = r1 * Math.abs(g);
  const l2 = r2 * Math.abs(g);
  const lMid = (peakY - 0.5 * g * (l1 + l2)) / g;
  const rampLen = l1 + lMid + l2;
  const midFlat = totalLen - 2 * leadFlat - 2 * rampLen;
  if (lMid < -1e-6 || midFlat < -1e-6) {
    throw new Error(`Invalid verticalDip: lMid=${lMid.toFixed(3)}, midFlat=${midFlat.toFixed(3)}`);
  }
  const segs: VerticalSegment[] = [];
  if (leadFlat > 1e-6) segs.push({ kind: 'grade', length: leadFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: r1, fromGrade: 0, toGrade: g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: g });
  segs.push({ kind: 'curve', radius: r2, fromGrade: g, toGrade: 0 });
  if (midFlat > 1e-6) segs.push({ kind: 'grade', length: midFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: r2, fromGrade: 0, toGrade: -g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: -g });
  segs.push({ kind: 'curve', radius: r1, fromGrade: -g, toGrade: 0 });
  if (leadFlat > 1e-6) segs.push({ kind: 'grade', length: leadFlat, grade: 0 });
  return segs;
}

/** Asymmetric or symmetric 0 -> peakY -> 0 vertical dip/rise with zero endpoint grades. */
export function verticalDipOffset(
  totalLen: number,
  peakY: number,
  gradeMag: number,
  sagR: number,
  crestR: number,
  startFlat: number,
  endFlat = startFlat,
): VerticalSegment[] {
  const sign = peakY >= 0 ? 1 : -1;
  const g = sign * Math.abs(gradeMag);
  const r1 = sign > 0 ? sagR : crestR;
  const r2 = sign > 0 ? crestR : sagR;
  const l1 = r1 * Math.abs(g);
  const l2 = r2 * Math.abs(g);
  const lMid = (peakY - 0.5 * g * (l1 + l2)) / g;
  const rampLen = l1 + lMid + l2;
  const midFlat = totalLen - startFlat - endFlat - 2 * rampLen;
  if (lMid < -1e-6 || midFlat < -1e-6) {
    throw new Error(`Invalid verticalDipOffset: lMid=${lMid.toFixed(3)}, midFlat=${midFlat.toFixed(3)}`);
  }
  const segs: VerticalSegment[] = [];
  if (startFlat > 1e-6) segs.push({ kind: 'grade', length: startFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: r1, fromGrade: 0, toGrade: g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: g });
  segs.push({ kind: 'curve', radius: r2, fromGrade: g, toGrade: 0 });
  if (midFlat > 1e-6) segs.push({ kind: 'grade', length: midFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: r2, fromGrade: 0, toGrade: -g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: -g });
  segs.push({ kind: 'curve', radius: r1, fromGrade: -g, toGrade: 0 });
  if (endFlat > 1e-6) segs.push({ kind: 'grade', length: endFlat, grade: 0 });
  return segs;
}

/** Builds a clean floor-cutout polygon wrapping a sunken road corridor along a plan chain. */
export function buildTrenchCutout(
  start: Cursor,
  steps: readonly PlanStep[],
  trimStart: number,
  trimEnd: number,
  leftW: number,
  rightW = leftW,
  sampleSpacing = 8,
): XZ[] {
  const left: XZ[] = [];
  const right: XZ[] = [];
  let cur = start;
  let acc = 0;
  const totalLen = steps.reduce((a, st) => a + (st.kind === 'line' ? st.len : st.radius * Math.abs(st.dPsi)), 0);
  const uMin = trimStart;
  const uMax = totalLen - trimEnd;
  const pushPt = (p: Cursor) => {
    const rx = -Math.sin(p.psi);
    const rz = Math.cos(p.psi);
    left.push([p.x - rx * leftW, p.z - rz * leftW]);
    right.push([p.x + rx * rightW, p.z + rz * rightW]);
  };
  for (const st of steps) {
    const segLen = st.kind === 'line' ? st.len : st.radius * Math.abs(st.dPsi);
    const n = Math.max(2, Math.ceil(segLen / sampleSpacing));
    for (let k = 0; k <= n; k++) {
      const u = acc + (segLen * k) / n;
      if (u < uMin - 1e-6 || u > uMax + 1e-6) continue;
      const frac = k / n;
      const sub = st.kind === 'line'
        ? addLine(cur, st.len * frac).end
        : addArc(cur, st.radius, st.dPsi * frac).end;
      pushPt(sub);
    }
    cur = st.kind === 'line' ? addLine(cur, st.len).end : addArc(cur, st.radius, st.dPsi).end;
    acc += segLen;
  }
  return [...left, ...right.reverse()];
}

/** Evaluates elevation y along a VerticalSegment sequence at plan distance d. */
export function evalVerticalY(startY: number, segs: readonly VerticalSegment[], dTarget: number): number {
  let y = startY;
  let d = 0;
  for (const seg of segs) {
    const segLen = seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
    if (dTarget <= d + segLen + 1e-9) {
      const local = Math.max(0, Math.min(segLen, dTarget - d));
      if (seg.kind === 'grade') return y + seg.grade * local;
      const gAt = seg.fromGrade + (seg.toGrade - seg.fromGrade) * (local / segLen);
      return y + 0.5 * (seg.fromGrade + gAt) * local;
    }
    if (seg.kind === 'grade') y += seg.grade * segLen;
    else y += 0.5 * (seg.fromGrade + seg.toGrade) * segLen;
    d += segLen;
  }
  return y;
}

/** Samples cursor poses along a plan chain between [dStart, dEnd] at spacing stepM. */
export function sampleChainSlice(
  start: Cursor,
  steps: readonly PlanStep[],
  dStart: number,
  dEnd: number,
  stepM = 8,
): Cursor[] {
  const out: Cursor[] = [];
  let cur = start;
  let acc = 0;
  for (const st of steps) {
    const segLen = st.kind === 'line' ? st.len : st.radius * Math.abs(st.dPsi);
    const a = Math.max(0, dStart - acc);
    const b = Math.min(segLen, dEnd - acc);
    if (b >= a - 1e-9) {
      const span = Math.max(0, b - a);
      const n = Math.max(1, Math.ceil(span / stepM));
      for (let k = 0; k <= n; k++) {
        const local = a + (span * k) / n;
        const p = st.kind === 'line'
          ? addLine(cur, local).end
          : addArc(cur, st.radius, st.dPsi * (local / segLen)).end;
        if (out.length === 0 || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) > 0.25) {
          out.push(p);
        }
      }
    }
    cur = st.kind === 'line' ? addLine(cur, st.len).end : addArc(cur, st.radius, st.dPsi).end;
    acc += segLen;
  }
  return out;
}

/** Offsets a cursor laterally (`+offset` = right of travel, `-offset` = left of travel). */
export function offsetXZ(p: Cursor, lat: number): XZ {
  const rx = -Math.sin(p.psi);
  const rz = Math.cos(p.psi);
  return [p.x + rx * lat, p.z + rz * lat];
}
