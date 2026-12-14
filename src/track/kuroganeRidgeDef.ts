// Kurogane Ridge & Viaduct (`c2-kurogane-ridge`): City Circuit 2. Node-safe, plain data.
// Layout, widths, split fork and jump ballistics follow docs/tracks/city-circuit-2/CONCEPT.md;
// scripts/plan-course-2.mjs validates the compiled route and generates docs/tracks/city-circuit-2/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with persistent
// `fwd1` and `fwd2` lane IDs so civilian traffic chains carry seamlessly around the canonical loop.
import type {
  AuthoredLandmark, JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish causeway & promenade return (4 one-way lanes). */
  causeway4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 12.5 m narrow climbing viaduct & cliff gallery for high optical speed. */
  galleryTight: {
    leftWidth: 6.25, rightWidth: 6.25, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.1, direction: 1 },
      { id: 'fwd1', centre: -0.4, direction: 1 },
      { id: 'fwd2', centre: 3.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.65), rightBarrier: barrier(6.65),
  },
  /** 16.0 m flared chicane apron. */
  chicaneApron: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -5.5, direction: 1 },
      { id: 'fwd1', centre: -1.5, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 13.0 m ridge expressway sprint. */
  ridgeSprint: {
    leftWidth: 6.5, rightWidth: 6.5, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.2, direction: 1 },
      { id: 'fwd1', centre: -0.5, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.9), rightBarrier: barrier(6.9),
  },
  /** 18.0 m flared split & landing apron. */
  splitApron: {
    leftWidth: 9.0, rightWidth: 9.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.2, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
      { id: 'r1', centre: 6.4, direction: 1 },
    ],
    leftBarrier: barrier(-9.4), rightBarrier: barrier(9.4),
  },
  /** 10.5 m inner ridge split leg (short apex line, tight walls). */
  ridgeUpper: {
    leftWidth: 5.25, rightWidth: 5.25, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.5, direction: 1 },
      { id: 'fwd2', centre: 2.5, direction: 1 },
    ],
    leftBarrier: barrier(-5.65), rightBarrier: barrier(5.65),
  },
  /** 12.5 m outer ridge split leg (two-wide late braking). */
  ridgeLower: {
    leftWidth: 6.25, rightWidth: 6.25, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.65), rightBarrier: barrier(6.65),
  },
  /** 19.0 m wide switchback apron for side-by-side braking & drift rotation. */
  switchbackApron: {
    leftWidth: 9.5, rightWidth: 9.5, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.5, direction: 1 },
      { id: 'fwd1', centre: -2.2, direction: 1 },
      { id: 'fwd2', centre: 2.6, direction: 1 },
      { id: 'r1', centre: 6.6, direction: 1 },
    ],
    leftBarrier: barrier(-9.9), rightBarrier: barrier(9.9),
  },
  /** 14.0 m terraced switchback chute. */
  chute14: {
    leftWidth: 7.0, rightWidth: 7.0, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.5, direction: 1 },
      { id: 'fwd1', centre: -1.0, direction: 1 },
      { id: 'fwd2', centre: 3.8, direction: 1 },
    ],
    leftBarrier: barrier(-7.4), rightBarrier: barrier(7.4),
  },
  /** 12.0 m narrow cable-stayed suspension deck. */
  bridgeSpan: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
};

// ---- Analytical 2D & vertical chain helpers (exact < 1e-12 m loop closure) ----

interface Cursor { x: number; z: number; psi: number }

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

function chainPlan(start: Cursor, steps: readonly ({ kind: 'line'; len: number } | { kind: 'arc'; radius: number; dPsi: number })[]) {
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
function verticalTransition(len: number, dy: number, gradeMag: number, sagR: number, crestR: number, leadFlat = 0): VerticalSegment[] {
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
    throw new Error(`Invalid vertical transition: lMid=${lMid}, trailFlat=${trailFlat}`);
  }
  const segs: VerticalSegment[] = [];
  if (leadFlat > 1e-6) segs.push({ kind: 'grade', length: leadFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: rFirst, fromGrade: 0, toGrade: g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: g });
  segs.push({ kind: 'curve', radius: rSecond, fromGrade: g, toGrade: 0 });
  if (trailFlat > 1e-6) segs.push({ kind: 'grade', length: trailFlat, grade: 0 });
  return segs;
}

const DEG = Math.PI / 180;

function buildKuroganeRidgeTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Kurogane Causeway — (0, 0) -> (0, -310) heading North (-pi/2), level y = 0.
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0 = chainPlan(c0, [{ kind: 'line', len: 310 }]);
  edges.push({
    id: 's0Causeway',
    profile: 'causeway4',
    profileKeys: [
      { u: 0, profile: 'causeway4' },
      { u: 255, profile: 'causeway4' },
      { u: 310, profile: 'galleryTight' },
    ],
    district: 'downtown',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: Viaduct Climb — R=120 left 90° climbing sweeper + straight West -> y = +14.0 m (crest R=550 m).
  const s1 = chainPlan(s0.end, [
    { kind: 'arc', radius: 120, dPsi: -90 * DEG },
    { kind: 'line', len: 140 },
  ]);
  edges.push({
    id: 's1ViaductClimb',
    profile: 'galleryTight',
    slabThickness: 1.0,
    district: 'industrial',
    plan: s1.plan,
    vertical: {
      startY: 0,
      segments: verticalTransition(s1.planLen, 14.0, 0.068, 450, 550, 20),
    },
  });

  // S2: Cliff Gallery & Colonnade Chicane — narrow 12.5 m canyon flaring to 16.0 m R=65->R=55 chicane -> heading South (+pi/2).
  const s2 = chainPlan(s1.end, [
    { kind: 'line', len: 105 },
    { kind: 'arc', radius: 65, dPsi: 45 * DEG },
    { kind: 'line', len: 32 },
    { kind: 'arc', radius: 55, dPsi: -135 * DEG },
    { kind: 'line', len: 22 },
  ]);
  edges.push({
    id: 's2CliffGallery',
    profile: 'galleryTight',
    profileKeys: [
      { u: 0, profile: 'galleryTight' },
      { u: 75, profile: 'galleryTight' },
      { u: 105, profile: 'chicaneApron' },
      { u: s2.planLen - 38, profile: 'chicaneApron' },
      { u: s2.planLen, profile: 'ridgeSprint' },
    ],
    slabThickness: 1.0,
    district: 'commercial',
    plan: s2.plan,
    vertical: { startY: 14.0, segments: [] },
  });

  // S3a: Ridge Climb — heading South (+pi/2), climbs y = 14.0 -> 16.0 m (crest R=600 m), flares 13 -> 18 m.
  const s3a = chainPlan(s2.end, [{ kind: 'line', len: 150 }]);
  edges.push({
    id: 's3aRidgeClimb',
    profile: 'ridgeSprint',
    profileKeys: [
      { u: 0, profile: 'ridgeSprint' },
      { u: 110, profile: 'ridgeSprint' },
      { u: 150, profile: 'splitApron' },
    ],
    slabThickness: 1.0,
    district: 'downtown',
    plan: s3a.plan,
    vertical: {
      startY: 14.0,
      segments: verticalTransition(s3a.planLen, 2.0, 0.025, 450, 600, 30),
    },
  });

  // S3 Dual Split (J1_SPLIT -> ridgeUpper / ridgeLower -> J2_REJOIN), heading straight South (+pi/2) at y = +16.0 m.
  const splitR = 140;
  const splitA = 18 * DEG;
  const legLen = 24;
  const joinLen = splitR * splitA + legLen;
  const sinA = Math.sin(splitA);
  const cosA = Math.cos(splitA);
  const splitSpanZ = 162; // straight Z separation between J1 exit mouths and J2 entry mouths

  // Left (+X when facing +Z) = ridgeUpper (shorter inner line, 10.5 m)
  const splitStart = s3a.end;
  const mJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: legLen },
  ]);
  const bJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: legLen },
  ]);

  const m1: XZ = [mJoin.end.x, mJoin.end.z];
  const m2: XZ = [m1[0], m1[1] + splitSpanZ];
  const b1: XZ = [bJoin.end.x, bJoin.end.z];
  const b2: XZ = [b1[0], b1[1] + splitSpanZ];

  const rejoinStartMain: Cursor = { x: m2[0], z: m2[1], psi: Math.PI / 2 + splitA };
  const rejoinStartBranch: Cursor = { x: b2[0], z: b2[1], psi: Math.PI / 2 - splitA };
  const mRejoin = chainPlan(rejoinStartMain, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);
  const bRejoin = chainPlan(rejoinStartBranch, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);

  edges.push(
    {
      id: 'jSplitMain',
      profile: 'splitApron',
      profileKeys: [{ u: 0, profile: 'splitApron' }, { u: joinLen, profile: 'ridgeUpper' }],
      slabThickness: 1.0,
      district: 'downtown',
      plan: mJoin.plan,
      vertical: { startY: 16.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_SPLIT' },
      ],
    },
    {
      id: 'ridgeUpper',
      profile: 'ridgeUpper',
      slabThickness: 1.0,
      district: 'downtown',
      plan: [{
        kind: 'cubic',
        controls: [m1, [m1[0] + sinA * 48, m1[1] + cosA * 48], [m2[0] + sinA * 48, m2[1] - cosA * 48], m2],
      }],
      vertical: { startY: 16.0, segments: [] },
    },
    {
      id: 'jRejoinMain',
      profile: 'ridgeUpper',
      profileKeys: [{ u: 0, profile: 'ridgeUpper' }, { u: joinLen, profile: 'splitApron' }],
      slabThickness: 1.0,
      district: 'downtown',
      plan: mRejoin.plan,
      vertical: { startY: 16.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_REJOIN' },
      ],
    },
    {
      id: 'jSplitBranch',
      profile: 'splitApron',
      profileKeys: [{ u: 0, profile: 'splitApron' }, { u: joinLen, profile: 'ridgeLower' }],
      slabThickness: 1.0,
      district: 'downtown',
      plan: bJoin.plan,
      vertical: { startY: 16.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_SPLIT' },
      ],
    },
    {
      id: 'ridgeLower',
      profile: 'ridgeLower',
      slabThickness: 1.0,
      district: 'downtown',
      plan: [{
        kind: 'cubic',
        controls: [b1, [b1[0] - sinA * 60, b1[1] + cosA * 60], [b2[0] - sinA * 60, b2[1] - cosA * 60], b2],
      }],
      vertical: { startY: 16.0, segments: [] },
    },
    {
      id: 'jRejoinBranch',
      profile: 'ridgeLower',
      profileKeys: [{ u: 0, profile: 'ridgeLower' }, { u: joinLen, profile: 'splitApron' }],
      slabThickness: 1.0,
      district: 'downtown',
      plan: bRejoin.plan,
      vertical: { startY: 16.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_REJOIN' },
      ],
    },
  );

  // S3b: Rejoin Exit tapering 18 m -> 19 m switchbackApron.
  const s3b = chainPlan(mRejoin.end, [{ kind: 'line', len: 55 }]);
  edges.push({
    id: 's3bSplitExit',
    profile: 'splitApron',
    profileKeys: [{ u: 0, profile: 'splitApron' }, { u: 30, profile: 'splitApron' }, { u: 55, profile: 'switchbackApron' }],
    slabThickness: 1.0,
    district: 'downtown',
    plan: s3b.plan,
    vertical: { startY: 16.0, segments: [] },
  });

  // S4a: Switchback 1 (R = 26 m left hairpin -165°, y = +16.0 m).
  const s4a = chainPlan(s3b.end, [
    { kind: 'line', len: 30 },
    { kind: 'arc', radius: 26, dPsi: -165 * DEG },
    { kind: 'line', len: 25 },
  ]);
  edges.push({
    id: 's4aSwitchback1',
    profile: 'switchbackApron',
    slabThickness: 1.0,
    district: 'commercial',
    plan: s4a.plan,
    vertical: { startY: 16.0, segments: [] },
  });

  // S4b: Terraced Chute (14.0 m neck, y = +16.0 -> +10.0 m descent, R_crest = 550 m).
  const s4b = chainPlan(s4a.end, [{ kind: 'line', len: 155 }]);
  edges.push({
    id: 's4bChute',
    profile: 'switchbackApron',
    profileKeys: [
      { u: 0, profile: 'switchbackApron' },
      { u: 30, profile: 'chute14' },
      { u: 125, profile: 'chute14' },
      { u: 155, profile: 'switchbackApron' },
    ],
    slabThickness: 1.0,
    district: 'commercial',
    plan: s4b.plan,
    vertical: {
      startY: 16.0,
      segments: verticalTransition(s4b.planLen, -6.0, 0.055, 450, 550, 10),
    },
  });

  // S4c: Switchback 2 (R = 29 m right hairpin +140°, turns from -75° -> +65° SE, y = +10.0 m -> tapers 19 -> 12 m bridge).
  const s4c = chainPlan(s4b.end, [
    { kind: 'line', len: 20 },
    { kind: 'arc', radius: 29, dPsi: 140 * DEG },
    { kind: 'line', len: 45 },
  ]);
  edges.push({
    id: 's4cSwitchback2',
    profile: 'switchbackApron',
    profileKeys: [
      { u: 0, profile: 'switchbackApron' },
      { u: s4c.planLen - 45, profile: 'switchbackApron' },
      { u: s4c.planLen, profile: 'bridgeSpan' },
    ],
    slabThickness: 1.0,
    district: 'commercial',
    plan: s4c.plan,
    vertical: { startY: 10.0, segments: [] },
  });

  // S5: Kurogane Cable-Stayed Span & Drop Jump (straight 445 m, y: +10 -> +10.78 -> 0 m, flagged bridgeJump R = 22 m).
  const s5Len = 445;
  const s5 = chainPlan(s4c.end, [{ kind: 'line', len: s5Len }]);
  const leadFlat = 175;
  const rampLen = 10;
  const rampSagLen = 100 * 0.06; // 6.0 m, dy = +0.18
  const crestLen = 22 * (0.06 + 0.075); // 2.97 m, dy = -0.022275
  const crestEndY = 10.0 + 0.5 * 0.06 * rampSagLen + 0.06 * rampLen + 0.5 * (0.06 - 0.075) * crestLen;
  const landSagLen = 420 * 0.075; // 31.5 m
  const landSagDy = -0.5 * 0.075 * landSagLen; // -1.18125 m
  const descLen = (crestEndY + landSagDy) / 0.075;
  const flatLandingLen = s5Len - (leadFlat + rampSagLen + rampLen + crestLen + descLen + landSagLen);
  const crestStartU = leadFlat + rampSagLen + rampLen;
  const crestEndU = crestStartU + crestLen;

  edges.push({
    id: 's5BridgeJump',
    profile: 'bridgeSpan',
    profileKeys: [
      { u: 0, profile: 'bridgeSpan' },
      { u: 310, profile: 'bridgeSpan' },
      { u: 375, profile: 'splitApron' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    plan: s5.plan,
    vertical: {
      startY: 10.0,
      segments: [
        { kind: 'grade', length: leadFlat, grade: 0 },
        { kind: 'curve', radius: 100, fromGrade: 0, toGrade: 0.06 },
        { kind: 'grade', length: rampLen, grade: 0.06 },
        { kind: 'curve', radius: 22, fromGrade: 0.06, toGrade: -0.075 },
        { kind: 'grade', length: descLen, grade: -0.075 },
        { kind: 'curve', radius: 420, fromGrade: -0.075, toGrade: 0 },
        { kind: 'grade', length: flatLandingLen, grade: 0 },
      ],
    },
    jumps: [{ startU: crestStartU - 0.5, endU: crestEndU + 0.5 }],
    noTrafficSpawn: [{ startU: 150, endU: s5Len }],
  });

  // S5b: Coastal Turn — flared 18 m -> 16 m R = 32 m left corner (-95°) after bridge landing runout.
  const s5b = chainPlan(s5.end, [
    { kind: 'arc', radius: 32, dPsi: -95 * DEG },
    { kind: 'line', len: 40 },
  ]);
  edges.push({
    id: 's5bCoastalTurn',
    profile: 'splitApron',
    profileKeys: [
      { u: 0, profile: 'splitApron' },
      { u: 53, profile: 'splitApron' },
      { u: s5b.planLen, profile: 'causeway4' },
    ],
    district: 'waterfront',
    plan: s5b.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S6: Coastal Promenade & Finish Drag — solve exact analytical closure back to (0, 0) heading -pi/2!
  // Path: straight `d1` along s5b.end.psi -> arc radius `R6` turning left by `delta = -pi/2 - s5b.end.psi` -> straight `d2` North to (0, 0).
  const R6 = 95;
  const psiEnd = -Math.PI / 2;
  const delta = psiEnd - s5b.end.psi; // negative (left turn)
  // Arc unit displacement for left sweep from psi to -pi/2: (1 + sin psi, -cos psi) * R6.
  const arcDx = R6 * (1 + Math.sin(s5b.end.psi));
  const arcDz = -R6 * Math.cos(s5b.end.psi);
  const d1 = (-s5b.end.x - arcDx) / Math.cos(s5b.end.psi);
  const d2 = s5b.end.z + d1 * Math.sin(s5b.end.psi) + arcDz; // ends at z=0 going -Z
  if (d1 <= 10 || d2 < 90) {
    throw new Error(`Invalid S6 closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6 = chainPlan(s5b.end, [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6, dPsi: delta },
    { kind: 'line', len: d2 },
  ]);
  edges.push({
    id: 's6Promenade',
    profile: 'causeway4',
    district: 'waterfront',
    plan: s6.plan,
    vertical: { startY: 0, segments: [] },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_SPLIT',
      y: 16.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's3aRidgeClimb', attach: 'end' },
        { edgeId: 'ridgeLower', attach: 'start' },
        { edgeId: 'ridgeUpper', attach: 'start' },
      ],
      connectors: [
        { id: 'splitUpper1', fromEdgeId: 's3aRidgeClimb', fromLaneId: 'fwd1', toEdgeId: 'ridgeUpper', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
        { id: 'splitUpper2', fromEdgeId: 's3aRidgeClimb', fromLaneId: 'fwd2', toEdgeId: 'ridgeUpper', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
        { id: 'splitLower1', fromEdgeId: 's3aRidgeClimb', fromLaneId: 'fwd1', toEdgeId: 'ridgeLower', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
        { id: 'splitLower2', fromEdgeId: 's3aRidgeClimb', fromLaneId: 'fwd2', toEdgeId: 'ridgeLower', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
      ],
    },
    {
      id: 'J2_REJOIN',
      y: 16.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's3bSplitExit', attach: 'start' },
        { edgeId: 'ridgeUpper', attach: 'end' },
        { edgeId: 'ridgeLower', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinUpper1', fromEdgeId: 'ridgeUpper', fromLaneId: 'fwd1', toEdgeId: 's3bSplitExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinUpper2', fromEdgeId: 'ridgeUpper', fromLaneId: 'fwd2', toEdgeId: 's3bSplitExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinLower1', fromEdgeId: 'ridgeLower', fromLaneId: 'fwd1', toEdgeId: 's3bSplitExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
        { id: 'rejoinLower2', fromEdgeId: 'ridgeLower', fromLaneId: 'fwd2', toEdgeId: 's3bSplitExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
      ],
    },
  ];

  // Proxy Coastal Observatory Spire directly down the bridgeJump landing axis behind S5b.
  const spireDist = 62;
  const landmarks: AuthoredLandmark[] = [
    {
      kind: 'broadcastSpire',
      x: s5.end.x + spireDist * Math.cos(s5.end.psi),
      z: s5.end.z + spireDist * Math.sin(s5.end.psi),
      y0: 0,
      yaw: 0,
      scale: 0.56, // ~95 m tall silhouette
    },
  ];

  return {
    startS: 110,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    edges,
    route: [
      { edgeId: 's0Causeway', direction: 1 },
      { edgeId: 's1ViaductClimb', direction: 1 },
      { edgeId: 's2CliffGallery', direction: 1 },
      { edgeId: 's3aRidgeClimb', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'ridgeUpper', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 's3bSplitExit', direction: 1 },
      { edgeId: 's4aSwitchback1', direction: 1 },
      { edgeId: 's4bChute', direction: 1 },
      { edgeId: 's4cSwitchback2', direction: 1 },
      { edgeId: 's5BridgeJump', direction: 1 },
      { edgeId: 's5bCoastalTurn', direction: 1 },
      { edgeId: 's6Promenade', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'ridgeSplit',
        splitJunctionId: 'J1_SPLIT',
        rejoinJunctionId: 'J2_REJOIN',
        mainEdgeIds: ['jSplitMain', 'ridgeUpper', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'ridgeLower', 'jRejoinBranch'],
      },
    ],
    landmarks,
  };
}

export const KUROGANE_RIDGE_TRACK: NetworkRouteDefinition = buildKuroganeRidgeTrack();
