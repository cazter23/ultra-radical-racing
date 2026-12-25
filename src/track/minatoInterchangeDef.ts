// Minato Freight & Interchange (`c3-minato-interchange`): City Circuit 3 (Milestone 1 Greybox).
// Node-safe, plain data. Follows docs/tracks/NEXT-COURSES-SPEC.md §2 and §3;
// scripts/plan-course-3.mjs validates the compiled route and generates docs/tracks/city-circuit-3/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with bank = 0.
import type {
  AuthoredLandmark, JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment, WaterfrontDefinition, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish Freight Boulevard & Quay Return (4 one-way lanes). */
  portGrid4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 12.0 m narrow container-canyon straights & drydock chute (high optical speed). */
  freight12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 13.0 m climbing helical ramps & upper concrete interchange decks (3 lanes). */
  interchange13: {
    leftWidth: 6.5, rightWidth: 6.5, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.1, direction: 1 },
      { id: 'fwd1', centre: -0.4, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.9), rightBarrier: barrier(6.9),
  },
  /** 11.0 m narrow upper split leg (`portFlyover`, shorter high-precision deck). */
  flyover11: {
    leftWidth: 5.5, rightWidth: 5.5, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.7, direction: 1 },
      { id: 'fwd2', centre: 2.7, direction: 1 },
    ],
    leftBarrier: barrier(-5.9), rightBarrier: barrier(5.9),
  },
  /** 14.0 m wide lower split leg (`portRailYard`, plunging two-wide rail gantry yard). */
  railYard14: {
    leftWidth: 7.0, rightWidth: 7.0, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.5, direction: 1 },
      { id: 'fwd1', centre: -1.0, direction: 1 },
      { id: 'fwd2', centre: 3.8, direction: 1 },
    ],
    leftBarrier: barrier(-7.4), rightBarrier: barrier(7.4),
  },
  /** 18.0 m flared braking aprons, split mouths & jump landing zone. */
  dockApron18: {
    leftWidth: 9.0, rightWidth: 9.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.2, direction: 1 },
      { id: 'fwd1', centre: -2.1, direction: 1 },
      { id: 'fwd2', centre: 2.1, direction: 1 },
      { id: 'r1', centre: 6.2, direction: 1 },
    ],
    leftBarrier: barrier(-9.4), rightBarrier: barrier(9.4),
  },
  /** 19.0 m wide Terminal Hairpin apron for heavy braking & drift rotation. */
  terminalHairpin19: {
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
    throw new Error(`Invalid vertical transition: len=${len.toFixed(2)}, dy=${dy}, lMid=${lMid.toFixed(2)}, trailFlat=${trailFlat.toFixed(2)}`);
  }
  const segs: VerticalSegment[] = [];
  if (leadFlat > 1e-6) segs.push({ kind: 'grade', length: leadFlat, grade: 0 });
  segs.push({ kind: 'curve', radius: rFirst, fromGrade: 0, toGrade: g });
  if (lMid > 1e-6) segs.push({ kind: 'grade', length: lMid, grade: g });
  segs.push({ kind: 'curve', radius: rSecond, fromGrade: g, toGrade: 0 });
  if (trailFlat > 1e-6) segs.push({ kind: 'grade', length: trailFlat, grade: 0 });
  return segs;
}

/** Computes a symmetric bow split leg connecting `p1Cur` to a point `span` metres ahead along the split axis. */
function buildSymmetricSplitLeg(
  p1Cur: Cursor,
  span: number,
  splitA: number,
  sign: 1 | -1,
  R1: number,
  bowA: number,
  R2: number,
  dOut: number,
) {
  const extra = bowA - splitA;
  const halfAlong = R1 * (Math.sin(bowA) - Math.sin(splitA)) + dOut * Math.cos(bowA) + R2 * Math.sin(bowA);
  const dMid = span - 2 * halfAlong;
  if (dMid < 0) {
    throw new Error(`Invalid split leg: dMid=${dMid.toFixed(2)} < 0`);
  }
  const steps: PlanStep[] = [];
  if (Math.abs(extra) > 1e-6) steps.push({ kind: 'arc', radius: R1, dPsi: sign * extra });
  if (dOut > 1e-6) steps.push({ kind: 'line', len: dOut });
  steps.push({ kind: 'arc', radius: R2, dPsi: -sign * bowA });
  if (dMid > 1e-6) steps.push({ kind: 'line', len: dMid });
  steps.push({ kind: 'arc', radius: R2, dPsi: -sign * bowA });
  if (dOut > 1e-6) steps.push({ kind: 'line', len: dOut });
  if (Math.abs(extra) > 1e-6) steps.push({ kind: 'arc', radius: R1, dPsi: sign * extra });
  return chainPlan(p1Cur, steps);
}

const DEG = Math.PI / 180;

function buildMinatoInterchangeTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Minato Customs Straight — (0, 0) -> (0, -210) heading North (-pi/2), dead-level y = 0.
  // Passes directly beneath the y = +9 m (S2a) and y = +18 m (S2b/S2c) stacked interchange hub at (0, -162).
  // Combined with S6's final North straight (~80 m), gives ~290 m straight launch through startS = 20.
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0 = chainPlan(c0, [{ kind: 'line', len: 200 }]);
  edges.push({
    id: 's0CustomsStraight',
    profile: 'portGrid4',
    district: 'industrial',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: East Berth Sweeper & Ramp — fast R = 86 m (+90° R, 16 m wide) climbing viaduct (0 -> +4.5 m, +4.5% grade, crest R = 600 m)
  // leveling out completely before the 18 m-wide R = 42 m (+158° R) East Berth turnaround onto the 13 m mid-deck collector.
  const s1 = chainPlan(s0.end, [
    { kind: 'arc', radius: 86, dPsi: 90 * DEG },
    { kind: 'line', len: 18 },
    { kind: 'arc', radius: 42, dPsi: 158 * DEG },
  ]);
  const s1Turn2StartU = 86 * 90 * DEG + 18;
  edges.push({
    id: 's1EastBerthRamp',
    profile: 'portGrid4',
    profileKeys: [
      { u: 0, profile: 'portGrid4' },
      { u: s1Turn2StartU - 30, profile: 'portGrid4' },
      { u: s1Turn2StartU, profile: 'dockApron18' },
      { u: s1.planLen - 28, profile: 'dockApron18' },
      { u: s1.planLen, profile: 'interchange13' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    plan: s1.plan,
    vertical: {
      startY: 0,
      segments: verticalTransition(s1.planLen, 4.5, 0.045, 450, 600, 4),
    },
  });

  // S2a: Central Interchange Mid-Deck Collector — straight WSW climb (+4.5 -> +9.0 m, leveling out ~30 m before the hub)
  // crossing dead-level at y = +9.0 m directly over S0 at (0, zHub).
  const distToHub = -s1.end.x / Math.cos(s1.end.psi);
  const zHub = s1.end.z + distToHub * Math.sin(s1.end.psi);
  const s2a = chainPlan(s1.end, [{ kind: 'line', len: distToHub }]);
  edges.push({
    id: 's2aInterchangeMid',
    profile: 'interchange13',
    slabThickness: 1.0,
    district: 'downtown',
    plan: s2a.plan,
    vertical: {
      startY: 4.5,
      segments: verticalTransition(s2a.planLen, 4.5, 0.068, 420, 560, 0),
    },
  });

  // S2b: Central Interchange Helical Climb — West teardrop loop (-220° L, R = 42 m) split into two dead-straight
  // climbing ramps (+9.0 -> +13.5 m on entry straight, flat 18 m apron around the -220° L curve at y = +13.5 m,
  // then +13.5 -> +18.0 m on exit straight) so there is ZERO helicoid twist in the turn and exact dead-level
  // y = +9.0 / +18.0 m (8.0 m headroom) across the 3-tier Central Interchange Hub (0, zHub)!
  const helixR = 42;
  const helixDeg = 222;
  const evalHelixLead = (p: number) => {
    const r = chainPlan(s2a.end, [
      { kind: 'line', len: p },
      { kind: 'arc', radius: helixR, dPsi: -helixDeg * DEG },
    ]);
    const vx = 0 - r.end.x;
    const vz = zHub - r.end.z;
    return {
      cross: vx * Math.sin(r.end.psi) - vz * Math.cos(r.end.psi),
      along: vx * Math.cos(r.end.psi) + vz * Math.sin(r.end.psi),
    };
  };
  const h0 = evalHelixLead(0);
  const h1 = evalHelixLead(100);
  const helixLead = -h0.cross / ((h1.cross - h0.cross) / 100);
  const helixExit = evalHelixLead(helixLead).along;
  const helixArcLen = helixR * helixDeg * DEG;
  const s2b = chainPlan(s2a.end, [
    { kind: 'line', len: helixLead },
    { kind: 'arc', radius: helixR, dPsi: -helixDeg * DEG },
    { kind: 'line', len: helixExit },
  ]);
  const s2bClimb1 = verticalTransition(helixLead, 4.5, 0.072, 420, 560, 11);
  const s2bClimb2 = verticalTransition(helixExit, 4.5, 0.072, 420, 560, 0);
  edges.push({
    id: 's2bHelicalClimb',
    profile: 'interchange13',
    profileKeys: [
      { u: 0, profile: 'interchange13' },
      { u: helixLead - 28, profile: 'interchange13' },
      { u: helixLead, profile: 'dockApron18' },
      { u: helixLead + helixArcLen + 28, profile: 'dockApron18' },
      { u: helixLead + helixArcLen + 78, profile: 'interchange13' },
    ],
    slabThickness: 1.0,
    district: 'downtown',
    plan: s2b.plan,
    vertical: {
      startY: 9.0,
      segments: [
        ...s2bClimb1,
        { kind: 'grade', length: helixArcLen, grade: 0 },
        ...s2bClimb2,
      ],
    },
  });

  // S2c: Upper Interchange Collector — exits the +18 m 3-tier hub, sweeps RIGHT (R = 40 m) into the East Harbour
  // heading +105° (SSW) and flares to 18 m at J1_PORT_SPLIT (y = +18.0 m).
  const s3Psi = 105 * DEG;
  const s2cTurn = s3Psi - s2b.end.psi;
  const s2c = chainPlan(s2b.end, [
    { kind: 'line', len: 8 },
    { kind: 'arc', radius: 40, dPsi: s2cTurn },
    { kind: 'line', len: 10 },
  ]);
  edges.push({
    id: 's2cUpperCollector',
    profile: 'interchange13',
    barrierTheme: 'shuto',
    profileKeys: [
      { u: 0, profile: 'interchange13' },
      { u: 8, profile: 'dockApron18' },
      { u: s2c.planLen, profile: 'dockApron18' },
    ],
    slabThickness: 1.0,
    district: 'downtown',
    plan: s2c.plan,
    vertical: { startY: 18.0, segments: [] },
  });

  // S3: Asymmetric Legal Split (J1_PORT_SPLIT at y = +18.0 m -> J2_PORT_REJOIN at y = +9.0 m).
  // - Main leg (`portFlyover`, 11.0 m wide, RIGHT/West side): shorter (~422 m total), tighter S-entry/exit (R = 50 m),
  //   smoothly descends y = +18.0 -> +9.0 m (-6.0%, crest R = 600 m).
  // - Branch leg (`portRailYard`, 14.0 m wide, LEFT/East side): ~17 m longer (~439 m total), wider sweeping curves
  //   (R >= 105 m) plunging y = +18.0 -> +4.0 m (-7.5%, sagR = 450 m, crestR = 550 m) and climbing back to +9.0 m.
  const splitR = 108;
  const splitA = 18 * DEG;
  const splitLeg = 18;
  const splitSpan = 316;
  const joinLen = splitR * splitA + splitLeg;

  const mJoin = chainPlan(s2c.end, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: splitLeg },
  ]);
  const bJoin = chainPlan(s2c.end, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: splitLeg },
  ]);

  const flyoverMid = buildSymmetricSplitLeg(mJoin.end, splitSpan, splitA, +1, 70, 20 * DEG, 50, 8);
  const railYardMid = buildSymmetricSplitLeg(bJoin.end, splitSpan, splitA, -1, 125, 27 * DEG, 125, 18);

  const mRejoin = chainPlan(flyoverMid.end, [
    { kind: 'line', len: splitLeg },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);
  const bRejoin = chainPlan(railYardMid.end, [
    { kind: 'line', len: splitLeg },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);

  // Rail Yard plunge +18.0 -> +5.4 -> +9.0 m (sagR >= 450 m, crestR >= 550 m -> v_launch >= 114.9 m/s > 103 m/s),
  // arriving dead-level at y = +9.0 m well ahead of J2_PORT_REJOIN for full 8.0 m headroom above S6b!
  const railDownLen = 198.0;
  const railDownSegs = verticalTransition(railDownLen, -12.6, 0.080, 450, 550, 0);
  const railUpSegs = verticalTransition(railYardMid.planLen - railDownLen, +3.6, 0.064, 480, 620, 0);

  edges.push(
    {
      id: 'jSplitFlyover',
      profile: 'dockApron18',
      profileKeys: [{ u: 0, profile: 'dockApron18' }, { u: joinLen, profile: 'flyover11' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mJoin.plan,
      vertical: { startY: 18.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_PORT_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_PORT_SPLIT' },
      ],
    },
    {
      id: 'portFlyover',
      profile: 'flyover11',
      slabThickness: 1.0,
      barrierTheme: 'shuto',
      district: 'industrial',
      plan: flyoverMid.plan,
      vertical: {
        startY: 18.0,
        segments: verticalTransition(flyoverMid.planLen, -9.0, 0.06, 360, 600, 40),
      },
    },
    {
      id: 'jRejoinFlyover',
      profile: 'flyover11',
      profileKeys: [{ u: 0, profile: 'flyover11' }, { u: joinLen, profile: 'dockApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mRejoin.plan,
      vertical: { startY: 9.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_PORT_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_PORT_REJOIN' },
      ],
    },
    {
      id: 'jSplitRailYard',
      profile: 'dockApron18',
      profileKeys: [{ u: 0, profile: 'dockApron18' }, { u: joinLen, profile: 'railYard14' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bJoin.plan,
      vertical: { startY: 18.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_PORT_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_PORT_SPLIT' },
      ],
    },
    {
      id: 'portRailYard',
      profile: 'railYard14',
      slabThickness: 1.0,
      district: 'industrial',
      surfaceOverlay: 'freightRails',
      plan: railYardMid.plan,
      vertical: {
        startY: 18.0,
        segments: [...railDownSegs, ...railUpSegs],
      },
    },
    {
      id: 'jRejoinRailYard',
      profile: 'railYard14',
      profileKeys: [{ u: 0, profile: 'railYard14' }, { u: joinLen, profile: 'dockApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bRejoin.plan,
      vertical: { startY: 9.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_PORT_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_PORT_REJOIN' },
      ],
    },
  );

  // S4a: Drydock Descent Bridge — exits J2_PORT_REJOIN at y = +9.0 m, turns RIGHT (R = 38 m, +76° R -> West 180°),
  // crosses cleanly at y = +9.0 m above S6 causeway return (8.0 m headroom), then descends y = +9.0 -> 0.0 m
  // (-8.0%, crest R = 560 m) through a narrow 12 m drydock chute before flaring to 18 m ahead of S4b.
  const s4aTurn = Math.PI - mRejoin.end.psi;
  const s4a = chainPlan(mRejoin.end, [
    { kind: 'arc', radius: 38, dPsi: s4aTurn },
    { kind: 'line', len: 128 },
  ]);
  const s4aTurnLen = 38 * s4aTurn;
  edges.push({
    id: 's4aDrydockDescent',
    profile: 'dockApron18',
    profileKeys: [
      { u: 0, profile: 'dockApron18' },
      { u: s4aTurnLen, profile: 'dockApron18' },
      { u: s4aTurnLen + 22, profile: 'freight12' },
      { u: s4a.planLen - 30, profile: 'freight12' },
      { u: s4a.planLen, profile: 'dockApron18' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s4a.plan,
    vertical: {
      startY: 9.0,
      segments: verticalTransition(s4a.planLen, -9.0, 0.080, 420, 560, 26),
    },
  });

  // S4b: Drydock S-Chicane — flared 18 m heavy braking double-left (R = 36 m, -95° L -> 18 m link -> R = 38 m, -90.5° L)
  // aligning onto the Eastbound S5 Container Quay Drag (-5.5° ENE), tapering 18 m -> 12 m freight canyon.
  const s5Psi = -5.5 * DEG;
  const s4bA1 = -95 * DEG;
  const s4bA2 = -(Math.PI - 95 * DEG - s5Psi);
  const s4b = chainPlan(s4a.end, [
    { kind: 'arc', radius: 36, dPsi: s4bA1 },
    { kind: 'line', len: 18 },
    { kind: 'arc', radius: 38, dPsi: s4bA2 },
    { kind: 'line', len: 30 },
  ]);
  edges.push({
    id: 's4bDrydockChicane',
    profile: 'dockApron18',
    profileKeys: [
      { u: 0, profile: 'dockApron18' },
      { u: s4b.planLen - 30, profile: 'dockApron18' },
      { u: s4b.planLen - 10, profile: 'freight12' },
      { u: s4b.planLen, profile: 'freight12' },
    ],
    district: 'industrial',
    plan: s4b.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S5: Container Quay Drag & Harbour Jump — 430 m straight Eastbound quay:
  // ~210 m on S5 + 30 m exit from S4b = ~240 m narrow 12 m container-canyon run-up ->
  // +8.0% launch ramp to y = +5.4 m, flagged crest R = 22 m -> -8.5% landing ramp down to y = 0 m,
  // flaring to 18 m dockApron18 with >= 100 m landing runout (plus 14 m straight into S6 hairpin).
  const s5Len = 430;
  const s5 = chainPlan(s4b.end, [{ kind: 'line', len: s5Len }]);
  const leadFlat = 138;
  const rampGrade = 0.08;
  const descGrade = 0.085;
  const rampSagR = 120;
  const crestR = 22;
  const landSagR = 360;
  const targetPeakY = 5.4;
  const rampSagLen = rampSagR * rampGrade; // 9.6 m
  const rampSagDy = 0.5 * rampGrade * rampSagLen; // 0.384 m
  const crestUpDy = 0.5 * rampGrade * (crestR * rampGrade); // 0.0704 m
  const rampLen = (targetPeakY - rampSagDy - crestUpDy) / rampGrade; // 61.82 m
  const crestLen = crestR * (rampGrade + descGrade); // 3.63 m
  const crestStartY = rampSagDy + rampGrade * rampLen;
  const crestEndY = crestStartY + 0.5 * (rampGrade - descGrade) * crestLen;
  const landSagLen = landSagR * descGrade; // 30.6 m
  const landSagDy = -0.5 * descGrade * landSagLen; // -1.3005 m
  const descLen = (crestEndY + landSagDy) / descGrade;
  const flatLandingLen = s5Len - (leadFlat + rampSagLen + rampLen + crestLen + descLen + landSagLen);
  const crestStartU = leadFlat + rampSagLen + rampLen;
  const crestEndU = crestStartU + crestLen;

  edges.push({
    id: 's5QuayJump',
    profile: 'freight12',
    profileKeys: [
      { u: 0, profile: 'freight12' },
      { u: crestEndU + 35, profile: 'freight12' },
      { u: crestEndU + 85, profile: 'dockApron18' },
      { u: s5Len - 30, profile: 'dockApron18' },
      { u: s5Len, profile: 'terminalHairpin19' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    plan: s5.plan,
    vertical: {
      startY: 0,
      segments: [
        { kind: 'grade', length: leadFlat, grade: 0 },
        { kind: 'curve', radius: rampSagR, fromGrade: 0, toGrade: rampGrade },
        { kind: 'grade', length: rampLen, grade: rampGrade },
        { kind: 'curve', radius: crestR, fromGrade: rampGrade, toGrade: -descGrade },
        { kind: 'grade', length: descLen, grade: -descGrade },
        { kind: 'curve', radius: landSagR, fromGrade: -descGrade, toGrade: 0 },
        { kind: 'grade', length: flatLandingLen, grade: 0 },
      ],
    },
    jumps: [{ startU: crestStartU - 0.5, endU: crestEndU + 0.5 }],
  });

  // S6a: Terminal Hairpin — flared 19.0 m drift hairpin (R = 34 m, -166° L) wrapping counter-clockwise
  // around the 75 m proxy Port Control Tower, exiting West-Northwest (-173°). Keeps full 19 m exit apron
  // into S6b where it tapers gently to 16 m portGrid4.
  const s6a = chainPlan(s5.end, [
    { kind: 'line', len: 14 },
    { kind: 'arc', radius: 34, dPsi: -168.5 * DEG },
    { kind: 'line', len: 16 },
  ]);
  edges.push({
    id: 's6aTerminalHairpin',
    profile: 'terminalHairpin19',
    district: 'waterfront',
    plan: s6a.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S6b: Causeway Sprint — solve exact analytical closure back to (0, 0) heading North (-pi/2)!
  // Path: straight `d1` along s6a.end.psi -> fast R = 78 m right sweeper (`+83° R`) -> straight `d2` North to (0, 0).
  const R6 = 78;
  const psiEnd = -Math.PI / 2;
  let delta = psiEnd - s6a.end.psi;
  while (delta < 0) delta += 2 * Math.PI;
  while (delta > 2 * Math.PI) delta -= 2 * Math.PI;
  const rArc = addArc({ x: 0, z: 0, psi: s6a.end.psi }, R6, delta);
  const d1 = (-s6a.end.x - rArc.end.x) / Math.cos(s6a.end.psi);
  const d2 = s6a.end.z + d1 * Math.sin(s6a.end.psi) + rArc.end.z;
  if (d1 <= 15 || d2 <= 30) {
    throw new Error(`Invalid S6b closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6b = chainPlan(s6a.end, [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6, dPsi: delta },
    { kind: 'line', len: d2 },
  ]);
  edges.push({
    id: 's6bCausewaySprint',
    profile: 'portGrid4',
    profileKeys: [
      { u: 0, profile: 'terminalHairpin19' },
      { u: 45, profile: 'portGrid4' },
      { u: s6b.planLen, profile: 'portGrid4' },
    ],
    district: 'waterfront',
    plan: s6b.plan,
    vertical: { startY: 0, segments: [] },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_PORT_SPLIT',
      y: 18.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's2cUpperCollector', attach: 'end' },
        { edgeId: 'portFlyover', attach: 'start' },
        { edgeId: 'portRailYard', attach: 'start' },
      ],
      connectors: [
        { id: 'splitFlyover1', fromEdgeId: 's2cUpperCollector', fromLaneId: 'fwd1', toEdgeId: 'portFlyover', toLaneId: 'fwd1', viaEdgeId: 'jSplitFlyover' },
        { id: 'splitFlyover2', fromEdgeId: 's2cUpperCollector', fromLaneId: 'fwd2', toEdgeId: 'portFlyover', toLaneId: 'fwd2', viaEdgeId: 'jSplitFlyover' },
        { id: 'splitRail1', fromEdgeId: 's2cUpperCollector', fromLaneId: 'fwd1', toEdgeId: 'portRailYard', toLaneId: 'fwd1', viaEdgeId: 'jSplitRailYard', offRoute: true },
        { id: 'splitRail2', fromEdgeId: 's2cUpperCollector', fromLaneId: 'fwd2', toEdgeId: 'portRailYard', toLaneId: 'fwd2', viaEdgeId: 'jSplitRailYard', offRoute: true },
      ],
    },
    {
      id: 'J2_PORT_REJOIN',
      y: 9.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's4aDrydockDescent', attach: 'start' },
        { edgeId: 'portRailYard', attach: 'end' },
        { edgeId: 'portFlyover', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinFlyover1', fromEdgeId: 'portFlyover', fromLaneId: 'fwd1', toEdgeId: 's4aDrydockDescent', toLaneId: 'fwd1', viaEdgeId: 'jRejoinFlyover' },
        { id: 'rejoinFlyover2', fromEdgeId: 'portFlyover', fromLaneId: 'fwd2', toEdgeId: 's4aDrydockDescent', toLaneId: 'fwd2', viaEdgeId: 'jRejoinFlyover' },
        { id: 'rejoinRail1', fromEdgeId: 'portRailYard', fromLaneId: 'fwd1', toEdgeId: 's4aDrydockDescent', toLaneId: 'fwd1', viaEdgeId: 'jRejoinRailYard', offRoute: true },
        { id: 'rejoinRail2', fromEdgeId: 'portRailYard', fromLaneId: 'fwd2', toEdgeId: 's4aDrydockDescent', toLaneId: 'fwd2', viaEdgeId: 'jRejoinRailYard', offRoute: true },
      ],
    },
  ];

  // 75 m proxy Port Control Tower directly down the S5 Quay Jump landing axis behind S6a Terminal Hairpin.
  const towerDist = 74;
  const landmarks: AuthoredLandmark[] = [
    {
      kind: 'broadcastSpire',
      x: s5.end.x + towerDist * Math.cos(s5.end.psi),
      z: s5.end.z + towerDist * Math.sin(s5.end.psi),
      y0: 0,
      yaw: 0,
      scale: 0.44, // ~75 m tall proxy silhouette
    },
  ];

  // East & South Harbour water polygon with recessed barge slip passing cleanly beneath the elevated
  // S5 Container Quay jump crest (x = 32..76, y = 3.2..5.4 m). Visual only; zero road/physics impact.
  const SEA = 2200;
  const seawallLine: XZ[] = [
    [185, -520],
    [185, -295],
    [182, -195],
    [156, -140],
    [156, 115],
    [175, 190],
    [260, 232],
    [355, 252],
    [395, 295],
    [395, 385],
    [360, 412],
    [265, 386],
    [92, 398],
    [73, 398],
    [73, 312],
    [30, 312],
    [30, 405],
    [-165, 424],
    [-262, 428],
    [-285, 385],
    [-285, 295],
    [-340, 250],
  ];
  const waterfront: WaterfrontDefinition = {
    water: [
      ...seawallLine,
      [-SEA, 250],
      [-SEA, SEA],
      [SEA, SEA],
      [SEA, -520],
    ],
    waterY: -1.8,
    promenadeY: 0,
    seawall: seawallLine,
  };

  return {
    startS: 10,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    cityDecorator: 'minato-interchange',
    waterfront,
    minatoArea: {
      portSkyline: { minX: -360, maxX: -145, minZ: -250, maxZ: 155, minH: 26, maxH: 64 },
      suppressRects: [
        { id: 's0CustomsAndInterchange', minX: -145, maxX: 185, minZ: -310, maxZ: -15 },
        { id: 's3SplitAndRailYard', minX: -55, maxX: 165, minZ: -135, maxZ: 285 },
        { id: 's4DrydockYard', minX: -290, maxX: -25, minZ: 255, maxZ: 430 },
        { id: 's5QuayAndJump', minX: -175, maxX: 285, minZ: 300, maxZ: 435 },
        { id: 's6TowerHeadland', minX: 245, maxX: 405, minZ: 240, maxZ: 420 },
        { id: 's6CausewayFlanks', minX: -40, maxX: 265, minZ: 195, maxZ: 310 },
      ],
      heightCaps: [
        { id: 'westMidApron', minX: -170, maxX: -20, minZ: -20, maxZ: 260, maxH: 18 },
        { id: 'northBerthBack', minX: -240, maxX: 190, minZ: -440, maxZ: -305, maxH: 22 },
      ],
    },
    edges,
    route: [
      { edgeId: 's0CustomsStraight', direction: 1 },
      { edgeId: 's1EastBerthRamp', direction: 1 },
      { edgeId: 's2aInterchangeMid', direction: 1 },
      { edgeId: 's2bHelicalClimb', direction: 1 },
      { edgeId: 's2cUpperCollector', direction: 1 },
      { edgeId: 'jSplitFlyover', direction: 1 },
      { edgeId: 'portFlyover', direction: 1 },
      { edgeId: 'jRejoinFlyover', direction: 1 },
      { edgeId: 's4aDrydockDescent', direction: 1 },
      { edgeId: 's4bDrydockChicane', direction: 1 },
      { edgeId: 's5QuayJump', direction: 1 },
      { edgeId: 's6aTerminalHairpin', direction: 1 },
      { edgeId: 's6bCausewaySprint', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'portSplit',
        splitJunctionId: 'J1_PORT_SPLIT',
        rejoinJunctionId: 'J2_PORT_REJOIN',
        mainEdgeIds: ['jSplitFlyover', 'portFlyover', 'jRejoinFlyover'],
        branchEdgeIds: ['jSplitRailYard', 'portRailYard', 'jRejoinRailYard'],
      },
    ],
    landmarks,
    guessedGantries: false,
  };
}

export const MINATO_INTERCHANGE_TRACK: NetworkRouteDefinition = buildMinatoInterchangeTrack();
