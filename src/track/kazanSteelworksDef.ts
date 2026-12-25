// Kazan Steelworks & Quarry (`c8-kazan-steelworks`): City Circuit 8 — Milestone 1 greybox. Node-safe, plain data.
// Layout, widths, asymmetric Jump-vs-Tunnel split and open-pit quarry follow docs/tracks/COURSES-6-8-SPEC.md §2 & §6;
// scripts/plan-course-8.mjs validates the compiled route and generates docs/tracks/city-circuit-8/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with `bank: 0`.
import type {
  JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish Foundry Yard Straight & Return (4 one-way lanes). */
  foundryGrid4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 11.5 m elevated Ore-Conveyor Jump split leg (narrow high-speed takeoff). */
  conveyor11: {
    leftWidth: 5.75, rightWidth: 5.75, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.15), rightBarrier: barrier(6.15),
  },
  /** 12.0 m narrow quarry rim straights, steel viaduct & pit plunge. */
  quarry12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 13.5 m Lower Blast-Furnace Tunnel split leg & medium quarry bends (planted 2-wide). */
  slagTunnel13: {
    leftWidth: 6.75, rightWidth: 6.75, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.2, direction: 1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.2, direction: 1 },
    ],
    leftBarrier: barrier(-7.15), rightBarrier: barrier(7.15),
  },
  /** 18.0 m flared split mouths & Conveyor Jump landing zone. */
  foundryApron18: {
    leftWidth: 9.0, rightWidth: 9.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.2, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.2, direction: 1 },
    ],
    leftBarrier: barrier(-9.4), rightBarrier: barrier(9.4),
  },
  /** 19.0 m opposing Upper Crusher & Pit-Floor drift hairpins (R = 28 m). */
  quarryHairpin19: {
    leftWidth: 9.5, rightWidth: 9.5, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.5, direction: 1 },
      { id: 'fwd1', centre: -2.2, direction: 1 },
      { id: 'fwd2', centre: 2.2, direction: 1 },
      { id: 'r1', centre: 6.5, direction: 1 },
    ],
    leftBarrier: barrier(-9.9), rightBarrier: barrier(9.9),
  },
};

// ---- Analytical 2D & vertical chain helpers (exact < 1e-12 m loop closure) ----

interface Cursor { x: number; z: number; psi: number }
type PlanStep = { kind: 'line'; len: number } | { kind: 'arc'; radius: number; dPsi: number };

function addLine(cur: Cursor, len: number): { seg: PlanSegment; end: Cursor } {
  const nx = cur.x + len * Math.cos(cur.psi);
  const nz = cur.z + len * Math.sin(cur.psi);
  return {
    seg: { kind: 'line', from: [cur.x, cur.z], to: [nx, nz] },
    end: { x: nx, z: nz, psi: cur.psi },
  };
}

/** `dPsi > 0` turns RIGHT (clockwise in heading), `dPsi < 0` turns LEFT. */
function addArc(cur: Cursor, radius: number, dPsi: number): { seg: PlanSegment; end: Cursor } {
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

function chainPlan(start: Cursor, steps: readonly PlanStep[]) {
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
function verticalTransition(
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

/** Evaluates elevation y along a VerticalSegment sequence at plan distance d. */
function evalVerticalY(startY: number, segs: readonly VerticalSegment[], dTarget: number): number {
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
function sampleChainSlice(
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
function offsetXZ(p: Cursor, lat: number): XZ {
  const rx = -Math.sin(p.psi);
  const rz = Math.cos(p.psi);
  return [p.x + rx * lat, p.z + rz * lat];
}

const DEG = Math.PI / 180;

function buildKazanSteelworksTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Foundry Yard Straight — (0, 0) -> (0, -270) heading North (-pi/2), level y = 0.0 m.
  // S2b Ore-Conveyor Viaduct crosses cleanly overhead at z ~ -234 m (y = +20.0 m, 19.0 m headroom).
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0 = chainPlan(c0, [{ kind: 'line', len: 265 }]);
  edges.push({
    id: 's0FoundryStraight',
    profile: 'foundryGrid4',
    district: 'industrial',
    surfaceOverlay: 'freightRails',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: Quarry Rim Climb — R=78 (+55° R) at 16.0 m -> straight 190 m climb (0 -> +12.0 m, +7.8%, crest R = 560 m) ->
  // R=58 (-50° L) -> 10 m -> R=56 (+75° R) -> 18 m. All three sharp curves stay flat at y = 0 or y = +12.0 m.
  const s1Arc1Len = 78 * 55 * DEG;
  const s1StrLen = 186;
  const s1Steps: PlanStep[] = [
    { kind: 'arc', radius: 78, dPsi: 55 * DEG },
    { kind: 'line', len: s1StrLen },
    { kind: 'arc', radius: 58, dPsi: -50 * DEG },
    { kind: 'line', len: 10 },
    { kind: 'arc', radius: 56, dPsi: 75 * DEG },
    { kind: 'line', len: 18 },
  ];
  const s1 = chainPlan(s0.end, s1Steps);
  edges.push({
    id: 's1QuarryClimb',
    profile: 'foundryGrid4',
    barrierTheme: 'touge',
    profileKeys: [
      { u: 0, profile: 'foundryGrid4' },
      { u: s1Arc1Len + 4, profile: 'foundryGrid4' },
      { u: s1Arc1Len + 30, profile: 'quarry12' },
      { u: s1Arc1Len + s1StrLen - 28, profile: 'quarry12' },
      { u: s1Arc1Len + s1StrLen - 4, profile: 'slagTunnel13' },
      { u: s1.planLen - 28, profile: 'slagTunnel13' },
      { u: s1.planLen, profile: 'quarryHairpin19' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s1.plan,
    vertical: {
      startY: 0,
      segments: verticalTransition(s1.planLen, 12.0, 0.080, 340, 560, s1Arc1Len + 0.1),
    },
  });

  // S2a: Crusher Switchback — flared 19.0 m R = 28 m right-handed drift hairpin (+150° R) at y = +12.0 m.
  // Exits heading +140° (SW) onto the elevated Ore-Conveyor Viaduct.
  const s2a = chainPlan(s1.end, [
    { kind: 'line', len: 26 },
    { kind: 'arc', radius: 28, dPsi: 150 * DEG },
    { kind: 'line', len: 22 },
  ]);
  edges.push({
    id: 's2aCrusherHairpin',
    profile: 'quarryHairpin19',
    slabThickness: 1.0,
    district: 'industrial',
    plan: s2a.plan,
    vertical: { startY: 12.0, segments: [] },
  });

  // S2b: Steel Viaduct Climb — dead-straight +7.2% climb (+12.0 -> +20.0 m, crest R = 560 m),
  // crossing cleanly over S0 Foundry Yard Straight at y = +20.0 m (19.0 m headroom) into J1_FURNACE_SPLIT.
  const s2bLen = 412;
  const s2b = chainPlan(s2a.end, [{ kind: 'line', len: s2bLen }]);
  edges.push({
    id: 's2bViaductClimb',
    profile: 'quarryHairpin19',
    profileKeys: [
      { u: 0, profile: 'quarryHairpin19' },
      { u: 14, profile: 'quarryHairpin19' },
      { u: 44, profile: 'quarry12' },
      { u: s2bLen - 32, profile: 'quarry12' },
      { u: s2bLen, profile: 'foundryApron18' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s2b.plan,
    vertical: {
      startY: 12.0,
      segments: verticalTransition(s2bLen, 8.0, 0.072, 340, 560, 12),
    },
  });

  // S3: Signature Asymmetric Split — `furnaceSplit` (J1_FURNACE_SPLIT @ y=+20.0 m -> J2_FURNACE_REJOIN @ y=+4.0 m).
  // Travel axis is SW (+140°):
  // - Main leg (`conveyorJump`, LEFT/SE side, ~506 m): narrow 11.5 m elevated ore-conveyor deck plunging -6.0%
  //   into a flagged R = 22 m jump crest (+6.6% lip -> -8.8% landing ramp, ~1.15–1.30 s air) over the Slag Canal
  //   onto a flared 18.0 m landing terrace with >= 110 m straight runout before J2_FURNACE_REJOIN.
  // - Branch leg (`slagTunnel`, RIGHT/NW side, ~520 m): planted 13.5 m non-launching -6.2% curved sweep through
  //   a ~190 m dark Blast-Furnace Tunnel (`tunnels[]`, R = 82 m, visualBarrierStyle: 'tunnel').
  const splitR = 130;
  const splitA = 13.5 * DEG;
  const legLen = 28;
  const joinLen = splitR * splitA + legLen;

  const splitStart = s2b.end;
  // Main fork (LEFT / -dPsi)
  const mJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: legLen },
  ]);
  // Branch fork (RIGHT / +dPsi)
  const bJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: legLen },
  ]);

  // Main leg: gentle R=120 straighten-out (+splitA) while level at +20 m -> 332 m dead-straight jump & landing ->
  // gentle R=120 curve (+splitA) while level at +4 m into jRejoinMain (-splitA). Exact 0 mm analytic closure.
  const mainEaseR = 120;
  const mainStraightLen = 332;
  const mainEaseLen = mainEaseR * splitA;
  const conveyor = chainPlan(mJoin.end, [
    { kind: 'arc', radius: mainEaseR, dPsi: splitA },
    { kind: 'line', len: mainStraightLen },
    { kind: 'arc', radius: mainEaseR, dPsi: splitA },
  ]);
  const mRejoin = chainPlan(conveyor.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);

  // Conveyor Jump vertical profile (+20.0 -> +4.0 m) strictly inside the 332 m dead-straight section.
  const cLeadFlat = mainEaseLen + 2.0; // entry ease arc stays dead-level at y = +20.0 m
  const appGrade = -0.060;
  const appCrestR = 600;
  const appCrestLen = appCrestR * Math.abs(appGrade); // 36.0 m
  const appCrestDy = 0.5 * appGrade * appCrestLen; // -1.08 m
  const appDescLen = 24.0;
  const appDescDy = appGrade * appDescLen; // -1.44 m
  const rampGrade = 0.082;
  const lipSagR = 140;
  const lipSagLen = lipSagR * (rampGrade - appGrade); // 19.6 m
  const lipSagDy = 0.5 * (appGrade + rampGrade) * lipSagLen; // +0.196 m
  const rampLen = 20.0;
  const rampDy = rampGrade * rampLen; // +1.60 m
  const descGrade = 0.096;
  const crestR = 20;
  const crestLen = crestR * (rampGrade + descGrade); // 3.52 m
  const crestDy = 0.5 * (rampGrade - descGrade) * crestLen; // -0.02816 m
  const crestEndY = 20.0 + appCrestDy + appDescDy + lipSagDy + rampDy + crestDy; // 18.52784 m
  const landSagR = 360;
  const landSagLen = landSagR * descGrade; // 34.56 m
  const landSagDy = -0.5 * descGrade * landSagLen; // -1.65888 m
  const descLen = (crestEndY - 4.0 + landSagDy) / descGrade; // ~134.05 m
  const cCrestStartD = cLeadFlat + appCrestLen + appDescLen + lipSagLen + rampLen;
  const cCrestEndD = cCrestStartD + crestLen;
  const cUsed = cCrestEndD + descLen + landSagLen;
  const cTrailFlat = conveyor.planLen - cUsed;
  if (cTrailFlat < mainEaseLen) {
    throw new Error(`Conveyor jump trailFlat ${cTrailFlat.toFixed(2)} m < mainEaseLen ${mainEaseLen.toFixed(2)} m`);
  }

  // Exact symmetric analytic branch leg (`slagTunnel`, R = 82 m central tunnel bore, 13.5 m wide):
  // Spans the identical axial distance `midSpan` between bJoin.end and bRejoin.start with 0 lateral drift.
  const midSpan = 2 * mainEaseR * Math.sin(splitA) + mainStraightLen;
  const tunOutR = 96;
  const tunCoreR = 88;
  const dOut = 3.0 * DEG;
  const aPeak = splitA + dOut;
  const tunL = (
    midSpan
    - 2 * tunOutR * (Math.sin(aPeak) - Math.sin(splitA))
    - 2 * tunCoreR * Math.sin(aPeak)
  ) / (2 * Math.cos(aPeak));
  const slagTunnel = chainPlan(bJoin.end, [
    { kind: 'arc', radius: tunOutR, dPsi: dOut },
    { kind: 'line', len: tunL },
    { kind: 'arc', radius: tunCoreR, dPsi: -2 * aPeak },
    { kind: 'line', len: tunL },
    { kind: 'arc', radius: tunOutR, dPsi: dOut },
  ]);
  const bRejoin = chainPlan(slagTunnel.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);
  // ~190 m dark curved Blast-Furnace Tunnel centered symmetrically around the R = 82 m apex.
  const tunMidU = slagTunnel.planLen * 0.5;
  const tunHalfLen = 95;

  edges.push(
    {
      id: 'jSplitMain',
      profile: 'foundryApron18',
      profileKeys: [{ u: 0, profile: 'foundryApron18' }, { u: joinLen, profile: 'conveyor11' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mJoin.plan,
      vertical: { startY: 20.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_FURNACE_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_FURNACE_SPLIT' },
      ],
    },
    {
      id: 'conveyorJump',
      profile: 'conveyor11',
      profileKeys: [
        { u: 0, profile: 'conveyor11' },
        { u: 185, profile: 'conveyor11' },
        { u: 215, profile: 'foundryApron18' },
        { u: conveyor.planLen, profile: 'foundryApron18' },
      ],
      slabThickness: 1.0,
      district: 'industrial',
      surfaceOverlay: 'steelGrate',
      plan: conveyor.plan,
      vertical: {
        startY: 20.0,
        segments: [
          { kind: 'grade', length: cLeadFlat, grade: 0 },
          { kind: 'curve', radius: appCrestR, fromGrade: 0, toGrade: appGrade },
          { kind: 'grade', length: appDescLen, grade: appGrade },
          { kind: 'curve', radius: lipSagR, fromGrade: appGrade, toGrade: rampGrade },
          { kind: 'grade', length: rampLen, grade: rampGrade },
          { kind: 'curve', radius: crestR, fromGrade: rampGrade, toGrade: -descGrade },
          { kind: 'grade', length: descLen, grade: -descGrade },
          { kind: 'curve', radius: landSagR, fromGrade: -descGrade, toGrade: 0 },
          { kind: 'grade', length: cTrailFlat, grade: 0 },
        ],
      },
      jumps: [{ startU: cCrestStartD - 0.5, endU: cCrestEndD + 0.5 }],
    },
    {
      id: 'jRejoinMain',
      profile: 'foundryApron18',
      profileKeys: [{ u: 0, profile: 'foundryApron18' }, { u: joinLen, profile: 'foundryApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mRejoin.plan,
      vertical: { startY: 4.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_FURNACE_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_FURNACE_REJOIN' },
      ],
    },
    {
      id: 'jSplitBranch',
      profile: 'foundryApron18',
      profileKeys: [{ u: 0, profile: 'foundryApron18' }, { u: joinLen, profile: 'slagTunnel13' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bJoin.plan,
      vertical: { startY: 20.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_FURNACE_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_FURNACE_SPLIT' },
      ],
    },
    {
      id: 'slagTunnel',
      profile: 'slagTunnel13',
      slabThickness: 1.0,
      visualBarrierStyle: 'tunnel',
      district: 'industrial',
      plan: slagTunnel.plan,
      vertical: {
        startY: 20.0,
        segments: verticalTransition(slagTunnel.planLen, -16.0, 0.062, 420, 580, 18),
      },
      tunnels: [{ startU: Math.round(tunMidU - tunHalfLen), endU: Math.round(tunMidU + tunHalfLen), customShell: true, customLights: true }],
    },
    {
      id: 'jRejoinBranch',
      profile: 'slagTunnel13',
      profileKeys: [{ u: 0, profile: 'slagTunnel13' }, { u: joinLen, profile: 'foundryApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bRejoin.plan,
      vertical: { startY: 4.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_FURNACE_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_FURNACE_REJOIN' },
      ],
    },
  );

  // S4: Open-Pit Quarry Plunge — R=56 (-80° L) at y=+4.0 m -> straight 190 m -7.8% plunge (+4.0 -> -8.0 m,
  // crest R = 560 m) into the basalt pit -> R=52 (+65° R) at y=-8.0 m.
  const s4PreStr = 16 + 56 * 80 * DEG;
  const s4StrLen = 186;
  const s4Steps: PlanStep[] = [
    { kind: 'line', len: 16 },
    { kind: 'arc', radius: 56, dPsi: -80 * DEG },
    { kind: 'line', len: s4StrLen },
    { kind: 'arc', radius: 52, dPsi: 65 * DEG },
    { kind: 'line', len: 24 },
  ];
  const s4 = chainPlan(mRejoin.end, s4Steps);
  const s4VertSegs = verticalTransition(s4.planLen, -12.0, 0.080, 340, 560, s4PreStr + 0.1);
  edges.push({
    id: 's4QuarryPlunge',
    profile: 'foundryApron18',
    barrierTheme: 'touge',
    profileKeys: [
      { u: 0, profile: 'foundryApron18' },
      { u: 22, profile: 'slagTunnel13' },
      { u: s4PreStr, profile: 'slagTunnel13' },
      { u: s4PreStr + 24, profile: 'quarry12' },
      { u: s4PreStr + s4StrLen - 24, profile: 'quarry12' },
      { u: s4PreStr + s4StrLen, profile: 'slagTunnel13' },
      { u: s4.planLen - 28, profile: 'slagTunnel13' },
      { u: s4.planLen, profile: 'quarryHairpin19' },
    ],
    district: 'industrial',
    plan: s4.plan,
    vertical: { startY: 4.0, segments: s4VertSegs },
  });

  // S5: Pit-Floor Hairpin — flared 19.0 m R = 28 m left-handed drift hairpin (-155° L) at y = -8.0 m,
  // balancing S2a's right-handed drift hairpin at the bottom of the excavated quarry.
  const s5Steps: PlanStep[] = [
    { kind: 'line', len: 24 },
    { kind: 'arc', radius: 28, dPsi: -155 * DEG },
    { kind: 'line', len: 22 },
  ];
  const s5 = chainPlan(s4.end, s5Steps);
  edges.push({
    id: 's5PitHairpin',
    profile: 'quarryHairpin19',
    district: 'industrial',
    plan: s5.plan,
    vertical: { startY: -8.0, segments: [] },
  });

  // S6: Pit-Exit Climb & Foundry Sprint — full-throttle +6.8% climb (-8.0 -> 0.0 m, crest R = 580 m)
  // along d1, then sweeping R = 80 m (-60° L) analytical closure back to (0, 0) heading North (-pi/2).
  const R6 = 80;
  const targetPsi = -Math.PI / 2;
  const delta6 = targetPsi - s5.end.psi;
  const sign6 = delta6 >= 0 ? 1 : -1;
  const a06 = s5.end.psi - sign6 * (Math.PI / 2);
  const a16 = a06 + delta6;
  const arcDx = R6 * (Math.cos(a16) - Math.cos(a06));
  const arcDz = R6 * (Math.sin(a16) - Math.sin(a06));
  const d1 = (-s5.end.x - arcDx) / Math.cos(s5.end.psi);
  const d2 = s5.end.z + d1 * Math.sin(s5.end.psi) + arcDz;
  if (d1 < 175 || d2 < 60) {
    throw new Error(`Invalid S6 closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6Steps: PlanStep[] = [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6, dPsi: delta6 },
    { kind: 'line', len: d2 },
  ];
  const s6 = chainPlan(s5.end, s6Steps);
  const s6VertSegs = verticalTransition(s6.planLen, 8.0, 0.068, 340, 580, 12);
  edges.push({
    id: 's6PitExitReturn',
    profile: 'quarryHairpin19',
    profileKeys: [
      { u: 0, profile: 'quarryHairpin19' },
      { u: 14, profile: 'quarryHairpin19' },
      { u: 44, profile: 'slagTunnel13' },
      { u: d1 + R6 * Math.abs(delta6) + 20, profile: 'slagTunnel13' },
      { u: d1 + R6 * Math.abs(delta6) + 56, profile: 'foundryGrid4' },
      { u: s6.planLen, profile: 'foundryGrid4' },
    ],
    district: 'industrial',
    plan: s6.plan,
    vertical: { startY: -8.0, segments: s6VertSegs },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_FURNACE_SPLIT',
      y: 20.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's2bViaductClimb', attach: 'end' },
        { edgeId: 'conveyorJump', attach: 'start' },
        { edgeId: 'slagTunnel', attach: 'start' },
      ],
      connectors: [
        { id: 'splitJump1', fromEdgeId: 's2bViaductClimb', fromLaneId: 'fwd1', toEdgeId: 'conveyorJump', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
        { id: 'splitJump2', fromEdgeId: 's2bViaductClimb', fromLaneId: 'fwd2', toEdgeId: 'conveyorJump', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
        { id: 'splitTunnel1', fromEdgeId: 's2bViaductClimb', fromLaneId: 'fwd1', toEdgeId: 'slagTunnel', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
        { id: 'splitTunnel2', fromEdgeId: 's2bViaductClimb', fromLaneId: 'fwd2', toEdgeId: 'slagTunnel', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
      ],
    },
    {
      id: 'J2_FURNACE_REJOIN',
      y: 4.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's4QuarryPlunge', attach: 'start' },
        { edgeId: 'slagTunnel', attach: 'end' },
        { edgeId: 'conveyorJump', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinJump1', fromEdgeId: 'conveyorJump', fromLaneId: 'fwd1', toEdgeId: 's4QuarryPlunge', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinJump2', fromEdgeId: 'conveyorJump', fromLaneId: 'fwd2', toEdgeId: 's4QuarryPlunge', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinTunnel1', fromEdgeId: 'slagTunnel', fromLaneId: 'fwd1', toEdgeId: 's4QuarryPlunge', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
        { id: 'rejoinTunnel2', fromEdgeId: 'slagTunnel', fromLaneId: 'fwd2', toEdgeId: 's4QuarryPlunge', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
      ],
    },
  ];

  // Build one clean, non-self-intersecting open-pit quarry cutout wrapping every road sample with y < 0
  // (lower S4 plunge -> S5 pit-floor hairpin -> lower S6 climb) plus the interior pit amphitheatre.
  let s4ZeroD = s4PreStr;
  for (let d = s4PreStr; d <= s4.planLen; d += 0.5) {
    if (evalVerticalY(4.0, s4VertSegs, d) <= 0.15) { s4ZeroD = Math.max(s4PreStr, d - 3); break; }
  }
  let s6ZeroD = 160;
  for (let d = 12; d <= d1; d += 0.5) {
    if (evalVerticalY(-8.0, s6VertSegs, d) >= -0.15) { s6ZeroD = Math.min(d1 - 10, d + 3); break; }
  }
  const s4SinkPts = sampleChainSlice(mRejoin.end, s4Steps, s4ZeroD, s4.planLen, 8);
  const s5SinkPts = sampleChainSlice(s4.end, s5Steps, 0, s5.planLen, 6);
  const s6SinkPts = sampleChainSlice(s5.end, s6Steps, 0, s6ZeroD, 8);
  const quarryCutout: XZ[] = [
    offsetXZ(s4SinkPts[0], -11.5),
    ...s4SinkPts.map(p => offsetXZ(p, 12.5)),
    ...s5SinkPts.slice(1).map(p => offsetXZ(p, 14.0)),
    ...s6SinkPts.slice(1).map(p => offsetXZ(p, 12.5)),
    offsetXZ(s6SinkPts[s6SinkPts.length - 1], -11.5),
  ];

  return {
    startS: 105,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    cityDecorator: 'kazan-steelworks',
    edges,
    route: [
      { edgeId: 's0FoundryStraight', direction: 1 },
      { edgeId: 's1QuarryClimb', direction: 1 },
      { edgeId: 's2aCrusherHairpin', direction: 1 },
      { edgeId: 's2bViaductClimb', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'conveyorJump', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 's4QuarryPlunge', direction: 1 },
      { edgeId: 's5PitHairpin', direction: 1 },
      { edgeId: 's6PitExitReturn', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'furnaceSplit',
        splitJunctionId: 'J1_FURNACE_SPLIT',
        rejoinJunctionId: 'J2_FURNACE_REJOIN',
        mainEdgeIds: ['jSplitMain', 'conveyorJump', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'slagTunnel', 'jRejoinBranch'],
      },
    ],
    // No proxy `broadcastSpire` landmarks (COURSES-6-8-SPEC §2.2); bespoke steelworks landmarks arrive in M2 `kazanKit.ts`.
    landmarks: [],
    groundCutouts: [quarryCutout],
    guessedGantries: false,
    kazanArea: {
      suppressRects: [
        // S0 Foundry Yard Straight & S2b Viaduct crossing vista
        { id: 'foundry-yard-corridor', minX: -55, maxX: 55, minZ: -290, maxZ: 20 },
        // S1 Quarry Rim Climb & S2a Ore Crusher Switchback basalt massif
        { id: 'east-quarry-rim', minX: 40, maxX: 380, minZ: -540, maxZ: -230 },
        // S3 Furnace Split (Slag Canal + Conveyor Jump + Blast-Furnace Tunnel)
        { id: 'furnace-split-corridor', minX: -480, maxX: -20, minZ: -310, maxZ: 140 },
        // S4/S5/S6 Open-Pit Basalt Quarry Amphitheatre
        { id: 'open-pit-quarry', minX: -470, maxX: -10, minZ: 60, maxZ: 460 },
      ],
      heightCaps: [
        // Keep outer harbour/industrial skyline clear of blast-furnace & quarry horizons
        { id: 'outer-steelworks-cap', minX: -620, maxX: 520, minZ: -640, maxZ: 540, maxH: 14.0 },
      ],
    },
  };
}

export const KAZAN_STEELWORKS_TRACK: NetworkRouteDefinition = buildKazanSteelworksTrack();
