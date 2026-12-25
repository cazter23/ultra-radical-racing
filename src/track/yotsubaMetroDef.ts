// Yotsuba Metro Circuit (`c5-yotsuba-metro`): City Circuit 5 — Milestone 1 greybox. Node-safe, plain data.
// Layout, widths, 3D-stacked split and Golden Overpass jump follow docs/tracks/NEXT-COURSES-SPEC.md §2 & §5;
// scripts/plan-course-5.mjs validates the compiled route and generates docs/tracks/city-circuit-5/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with `bank: 0`.
import type {
  AuthoredLandmark, JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish Concourse & Twilight Boulevard Return (4 one-way lanes). */
  metroBlvd4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 12.0 m tight shopping alleys, sunken rail trench & overpass viaduct approach. */
  alley12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 11.5 m narrow upper split arcade deck (`arcadeUpper`). */
  deck11: {
    leftWidth: 5.75, rightWidth: 5.75, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.15), rightBarrier: barrier(6.15),
  },
  /** 17.5 m flared double-apex chicane, split mouths & corner aprons. */
  plaza17: {
    leftWidth: 8.75, rightWidth: 8.75, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-9.15), rightBarrier: barrier(9.15),
  },
  /** 19.0 m Central Station hairpin & tight plaza apex turnaround. */
  hairpin19: {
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

/** Symmetric 0 -> peakY -> 0 vertical dip or rise with zero endpoint grades. */
function verticalDip(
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

/** Builds a clean floor-cutout polygon wrapping the sunken road and rail cutting of a plan chain. */
function buildTrenchCutout(
  start: Cursor,
  steps: readonly PlanStep[],
  trimStart: number,
  trimEnd: number,
  leftW: number,
  rightW = leftW,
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
    const n = Math.max(2, Math.ceil(segLen / 8));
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

const DEG = Math.PI / 180;

function buildYotsubaMetroTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Yotsuba Concourse — (0, 0) -> (0, -188) heading North (-90°), level y = 0, startS = 86.
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0 = chainPlan(c0, [{ kind: 'line', len: 188 }]);
  edges.push({
    id: 's0Concourse',
    profile: 'metroBlvd4',
    profileKeys: [
      { u: 0, profile: 'metroBlvd4' },
      { u: 162, profile: 'metroBlvd4' },
      { u: s0.planLen, profile: 'plaza17' },
    ],
    district: 'downtown',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: Arcade Grid Esses — 3 sharp corners (R=32 +105° R -> R=32 +105° R -> R=34 -155° L)
  // separated by narrow 12.0 m shopping alleys, flaring into 17.5 m corner aprons.
  // Final A3 straight passes cleanly UNDER S4 Golden Overpass (+7.9 m).
  const s1Steps: PlanStep[] = [
    { kind: 'arc', radius: 32, dPsi: 105 * DEG },
    { kind: 'line', len: 120 },
    { kind: 'arc', radius: 32, dPsi: 105 * DEG },
    { kind: 'line', len: 55 },
    { kind: 'arc', radius: 34, dPsi: -155 * DEG },
    { kind: 'line', len: 104 },
  ];
  const s1 = chainPlan(s0.end, s1Steps);
  // Cumulative arc positions along S1:
  // T1: [0, 58.64], A1: [58.64, 178.64], T2: [178.64, 237.29], A2: [237.29, 292.29], T3: [292.29, 384.27], A3: [384.27, 488.27]
  edges.push({
    id: 's1ArcadeEsses',
    profile: 'plaza17',
    profileKeys: [
      { u: 0, profile: 'plaza17' },
      { u: 62, profile: 'plaza17' },
      { u: 80, profile: 'alley12' },
      { u: 134, profile: 'alley12' },
      { u: 152, profile: 'plaza17' },
      { u: 238, profile: 'plaza17' },
      { u: 252, profile: 'alley12' },
      { u: 266, profile: 'alley12' },
      { u: 280, profile: 'plaza17' },
      { u: 389, profile: 'plaza17' },
      { u: 405, profile: 'alley12' },
      { u: 445, profile: 'alley12' },
      { u: 463, profile: 'plaza17' },
      { u: s1.planLen, profile: 'plaza17' },
    ],
    district: 'commercial',
    plan: s1.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S2: 3D-Stacked Split (`J1_METRO_SPLIT` at psiJ1 = -35° -> `J2_METRO_REJOIN` at psiJ2 = -80°, net -45°).
  // `trenchLower` (main, 12.0 m) dives 0 -> -6.0 -> 0 m along R=52 m (-85° L, +40° R).
  // `arcadeUpper` (branch, 11.5 m, slabThickness=1.0) climbs 0 -> +4.5 -> 0 m along R=40/42 m (+36° R, -81° L),
  // braiding directly overhead with >= 9.5 m vertical headroom where footprints overlap.
  const splitR = 120;
  const splitA = 18 * DEG;
  const legLen = 18;
  const joinLen = splitR * splitA + legLen;
  const psiJ1 = s1.end.psi; // -35°
  const s2Net = -45 * DEG;
  const psiJ2 = psiJ1 + s2Net; // -80°

  const mSplit = chainPlan(s1.end, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: legLen },
  ]);
  const bSplit = chainPlan(s1.end, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: legLen },
  ]);
  const bRejDelta = chainPlan({ x: 0, z: 0, psi: psiJ2 - splitA }, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]).end;

  const trenchSteps: PlanStep[] = [
    { kind: 'line', len: 22 },
    { kind: 'arc', radius: 52, dPsi: -85 * DEG },
    { kind: 'line', len: 36 },
    { kind: 'arc', radius: 52, dPsi: 40 * DEG },
    { kind: 'line', len: 62 },
  ];
  const trench = chainPlan(mSplit.end, trenchSteps);
  const mRejoin = chainPlan(trench.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);
  const J2 = mRejoin.end;

  // Solve arcadeUpper entry/exit straight lengths (B1, B2) analytically to close into J2 - bRejDelta.
  const bTargetX = J2.x - bRejDelta.x;
  const bTargetZ = J2.z - bRejDelta.z;
  const beta1 = 36 * DEG;
  const bMidLen = 8;
  const bMid = chainPlan({ x: 0, z: 0, psi: psiJ1 - splitA }, [
    { kind: 'arc', radius: 40, dPsi: beta1 },
    { kind: 'line', len: bMidLen },
    { kind: 'arc', radius: 52, dPsi: s2Net - beta1 },
  ]);
  const remX = bTargetX - bSplit.end.x - bMid.end.x;
  const remZ = bTargetZ - bSplit.end.z - bMid.end.z;
  const u0x = Math.cos(psiJ1 - splitA);
  const u0z = Math.sin(psiJ1 - splitA);
  const u2x = Math.cos(psiJ2 - splitA);
  const u2z = Math.sin(psiJ2 - splitA);
  const det = u0x * u2z - u0z * u2x;
  const B1 = (remX * u2z - remZ * u2x) / det;
  const B2 = (u0x * remZ - u0z * remX) / det;

  const arcadeSteps: PlanStep[] = [
    { kind: 'line', len: B1 },
    { kind: 'arc', radius: 40, dPsi: beta1 },
    { kind: 'line', len: bMidLen },
    { kind: 'arc', radius: 52, dPsi: s2Net - beta1 },
    { kind: 'line', len: B2 },
  ];
  const arcade = chainPlan(bSplit.end, arcadeSteps);
  const bRejoin = chainPlan(arcade.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);
  const aFlare0 = Math.max(8, B1 - 22);
  const aFlare1 = aFlare0 + 14;

  edges.push(
    {
      id: 'jSplitMain',
      profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: joinLen, profile: 'alley12' }],
      district: 'commercial',
      plan: mSplit.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_METRO_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_METRO_SPLIT' },
      ],
    },
    {
      id: 'trenchLower',
      profile: 'alley12',
      district: 'industrial',
      surfaceOverlay: 'steelGrate',
      plan: trench.plan,
      vertical: {
        startY: 0,
        segments: verticalDip(trench.planLen, -6.0, 0.10, 140, 560, 4),
      },
    },
    {
      id: 'jRejoinMain',
      profile: 'alley12',
      profileKeys: [{ u: 0, profile: 'alley12' }, { u: joinLen, profile: 'hairpin19' }],
      district: 'commercial',
      plan: mRejoin.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_METRO_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_METRO_REJOIN' },
      ],
    },
    {
      id: 'jSplitBranch',
      profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: joinLen, profile: 'deck11' }],
      district: 'commercial',
      plan: bSplit.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_METRO_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_METRO_SPLIT' },
      ],
    },
    {
      id: 'arcadeUpper',
      profile: 'deck11',
      profileKeys: [
        { u: 0, profile: 'deck11' },
        { u: aFlare0, profile: 'deck11' },
        { u: aFlare1, profile: 'hairpin19' },
        { u: arcade.planLen, profile: 'hairpin19' },
      ],
      slabThickness: 1.0,
      district: 'commercial',
      plan: arcade.plan,
      vertical: {
        startY: 0,
        segments: verticalDip(arcade.planLen, 4.5, 0.095, 140, 560, 4),
      },
    },
    {
      id: 'jRejoinBranch',
      profile: 'hairpin19',
      profileKeys: [{ u: 0, profile: 'hairpin19' }, { u: joinLen, profile: 'hairpin19' }],
      district: 'commercial',
      plan: bRejoin.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_METRO_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_METRO_REJOIN' },
      ],
    },
  );

  // S3: Central Station Hairpin — heavy braking out of J2 into R = 26 m (-170° L) drift hairpin (19.0 m apron).
  // Exits heading +110° SSW.
  const s3 = chainPlan(J2, [
    { kind: 'line', len: 28 },
    { kind: 'arc', radius: 26, dPsi: -170 * DEG },
    { kind: 'line', len: 14 },
  ]);
  edges.push({
    id: 's3StationHairpin',
    profile: 'hairpin19',
    district: 'commercial',
    plan: s3.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S4: Golden Overpass & Transit Hop — 502 m straight viaduct heading +110° SSW.
  // Climbs 0 -> +7.12 m plateau -> crosses directly OVER S1-A3 (y ~ +7.8 m) ->
  // flagged R = 24 m jump crest (+5.6% -> -8.2%, peak y ~ +8.0 m) -> lands with >= 60 m runout to S5.
  const s4Len = 504;
  const s4 = chainPlan(s3.end, [{ kind: 'line', len: s4Len }]);
  const s4Lead = 6;
  const climbG = 0.068;
  const climbSagR = 200;
  const climbCrestR = 560;
  const platY = 7.24;
  const cL1 = climbSagR * climbG;
  const cL2 = climbCrestR * climbG;
  const cMid = (platY - 0.5 * climbG * (cL1 + cL2)) / climbG;
  const platStartD = s4Lead + cL1 + cMid + cL2;

  const lipG = 0.050;
  const descG = 0.084;
  const lipSagR = 140;
  const lipSagLen = lipSagR * lipG;
  const lipLen = 10.5;
  const jumpCrestR = 24;
  const crestLen = jumpCrestR * (lipG + descG);
  const crestEndY = platY + 0.5 * lipG * lipSagLen + lipG * lipLen + 0.5 * (lipG - descG) * crestLen;
  const landSagR = 320;
  const landSagLen = landSagR * descG;
  const descLen = (crestEndY - 0.5 * descG * landSagLen) / descG;
  const crestD = 304;
  const flatPlatLen = crestD - platStartD - lipSagLen - lipLen;
  const s4VerticalSegs: VerticalSegment[] = [
    { kind: 'grade', length: s4Lead, grade: 0 },
    { kind: 'curve', radius: climbSagR, fromGrade: 0, toGrade: climbG },
    { kind: 'grade', length: cMid, grade: climbG },
    { kind: 'curve', radius: climbCrestR, fromGrade: climbG, toGrade: 0 },
    { kind: 'grade', length: flatPlatLen, grade: 0 },
    { kind: 'curve', radius: lipSagR, fromGrade: 0, toGrade: lipG },
    { kind: 'grade', length: lipLen, grade: lipG },
    { kind: 'curve', radius: jumpCrestR, fromGrade: lipG, toGrade: -descG },
    { kind: 'grade', length: descLen, grade: -descG },
    { kind: 'curve', radius: landSagR, fromGrade: -descG, toGrade: 0 },
  ];
  const s4Used = s4VerticalSegs.reduce(
    (acc, seg) => acc + (seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade)),
    0,
  );
  s4VerticalSegs.push({ kind: 'grade', length: s4Len - s4Used, grade: 0 });
  // Compute exact 3D arc length range for the jump crest (d in [crestD, crestD + crestLen]).
  let uPre = 0;
  for (let i = 0; i < 7; i++) {
    const seg = s4VerticalSegs[i];
    const len = seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
    uPre += len;
  }

  edges.push({
    id: 's4OverpassJump',
    profile: 'hairpin19',
    profileKeys: [
      { u: 0, profile: 'hairpin19' },
      { u: 45, profile: 'alley12' },
      { u: 318, profile: 'alley12' },
      { u: 350, profile: 'plaza17' },
      { u: s4Len, profile: 'plaza17' },
    ],
    slabThickness: 1.0,
    district: 'downtown',
    plan: s4.plan,
    vertical: { startY: 0, segments: s4VerticalSegs },
    jumps: [{ startU: uPre - 0.5, endU: uPre + crestLen + 0.5 }],
  });

  // S5: Plaza Double-Apex Chicane — R=32 (+120° R) -> 44 m -> R=28 (-175° L) -> 34 m -> R=34 (+103° R).
  const s5 = chainPlan(s4.end, [
    { kind: 'line', len: 16 },
    { kind: 'arc', radius: 32, dPsi: 120 * DEG },
    { kind: 'line', len: 44 },
    { kind: 'arc', radius: 28, dPsi: -175 * DEG },
    { kind: 'line', len: 34 },
    { kind: 'arc', radius: 34, dPsi: 103 * DEG },
  ]);
  edges.push({
    id: 's5PlazaChicane',
    profile: 'plaza17',
    profileKeys: [
      { u: 0, profile: 'plaza17' },
      { u: 102, profile: 'plaza17' },
      { u: 124, profile: 'hairpin19' },
      { u: 220, profile: 'hairpin19' },
      { u: 242, profile: 'plaza17' },
      { u: s5.planLen, profile: 'plaza17' },
    ],
    district: 'commercial',
    plan: s5.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S6: Twilight Boulevard Sprint — exact analytic closure via R = 40 m back to (0, 0) heading North (-pi/2).
  const targetPsi = Math.round((s5.end.psi - c0.psi) / (2 * Math.PI)) * 2 * Math.PI + c0.psi;
  const delta6 = targetPsi - s5.end.psi;
  const R6 = 40;
  const sign6 = delta6 >= 0 ? 1 : -1;
  const a06 = s5.end.psi - sign6 * (Math.PI / 2);
  const a16 = a06 + delta6;
  const arcDx = R6 * (Math.cos(a16) - Math.cos(a06));
  const arcDz = R6 * (Math.sin(a16) - Math.sin(a06));
  const d1 = (-s5.end.x - arcDx) / Math.cos(s5.end.psi);
  const d2 = s5.end.z + d1 * Math.sin(s5.end.psi) + arcDz;
  if (d1 < 25 || d2 < 45) {
    throw new Error(`Invalid S6 closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6 = chainPlan(s5.end, [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6, dPsi: delta6 },
    { kind: 'line', len: d2 },
  ]);
  edges.push({
    id: 's6TwilightReturn',
    profile: 'plaza17',
    profileKeys: [
      { u: 0, profile: 'plaza17' },
      { u: s6.planLen - 40, profile: 'plaza17' },
      { u: s6.planLen, profile: 'metroBlvd4' },
    ],
    district: 'downtown',
    plan: s6.plan,
    vertical: { startY: 0, segments: [] },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_METRO_SPLIT',
      y: 0.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's1ArcadeEsses', attach: 'end' },
        { edgeId: 'trenchLower', attach: 'start' },
        { edgeId: 'arcadeUpper', attach: 'start' },
      ],
      connectors: [
        { id: 'splitTrench1', fromEdgeId: 's1ArcadeEsses', fromLaneId: 'fwd1', toEdgeId: 'trenchLower', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
        { id: 'splitTrench2', fromEdgeId: 's1ArcadeEsses', fromLaneId: 'fwd2', toEdgeId: 'trenchLower', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
        { id: 'splitArcade1', fromEdgeId: 's1ArcadeEsses', fromLaneId: 'fwd1', toEdgeId: 'arcadeUpper', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
        { id: 'splitArcade2', fromEdgeId: 's1ArcadeEsses', fromLaneId: 'fwd2', toEdgeId: 'arcadeUpper', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
      ],
    },
    {
      id: 'J2_METRO_REJOIN',
      y: 0.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's3StationHairpin', attach: 'start' },
        { edgeId: 'arcadeUpper', attach: 'end' },
        { edgeId: 'trenchLower', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinTrench1', fromEdgeId: 'trenchLower', fromLaneId: 'fwd1', toEdgeId: 's3StationHairpin', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinTrench2', fromEdgeId: 'trenchLower', fromLaneId: 'fwd2', toEdgeId: 's3StationHairpin', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinArcade1', fromEdgeId: 'arcadeUpper', fromLaneId: 'fwd1', toEdgeId: 's3StationHairpin', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
        { id: 'rejoinArcade2', fromEdgeId: 'arcadeUpper', fromLaneId: 'fwd2', toEdgeId: 's3StationHairpin', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
      ],
    },
  ];

  // Proxy 62 m Yotsuba Clock Tower positioned directly down the S4 Golden Overpass landing sightline behind S5 entry.
  const towerDist = 68;
  const landmarks: AuthoredLandmark[] = [
    {
      kind: 'broadcastSpire',
      x: s4.end.x + towerDist * Math.cos(s4.end.psi),
      z: s4.end.z + towerDist * Math.sin(s4.end.psi),
      y0: 0,
      yaw: 0,
      scale: 0.34, // ~62 m tall proxy Yotsuba Clock Tower
    },
  ];

  // Cut out the -0.15 m urban ground plane around the sunken y = -6.0 m road + dual-track rail trench.
  const groundCutouts = [buildTrenchCutout(mSplit.end, trenchSteps, 18, 18, 7.8, 17.6)];

  return {
    startS: 86,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    cityDecorator: 'yotsuba-metro',
    edges,
    route: [
      { edgeId: 's0Concourse', direction: 1 },
      { edgeId: 's1ArcadeEsses', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'trenchLower', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 's3StationHairpin', direction: 1 },
      { edgeId: 's4OverpassJump', direction: 1 },
      { edgeId: 's5PlazaChicane', direction: 1 },
      { edgeId: 's6TwilightReturn', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'yotsubaMetroSplit',
        splitJunctionId: 'J1_METRO_SPLIT',
        rejoinJunctionId: 'J2_METRO_REJOIN',
        mainEdgeIds: ['jSplitMain', 'trenchLower', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'arcadeUpper', 'jRejoinBranch'],
      },
    ],
    landmarks,
    groundCutouts,
    guessedGantries: false,
    yotsubaArea: {
      skylineBand: { minX: -150, maxX: 550, minZ: -550, maxZ: 290, minH: 34, maxH: 60 },
      suppressRects: [
        { id: 's0-concourse', minX: -28, maxX: 28, minZ: -195, maxZ: 12 },
        { id: 's2-trench-split', minX: 270, maxX: 465, minZ: -380, maxZ: -100 },
        { id: 's3-station-hairpin', minX: 365, maxX: 465, minZ: -455, maxZ: -365 },
        { id: 's4-clock-sightline', minX: 165, maxX: 245, minZ: 45, maxZ: 165 },
        { id: 's5-plaza-chicane', minX: 60, maxX: 225, minZ: 25, maxZ: 195 },
      ],
      heightCaps: [
        { id: 's1-arcade-scale', minX: 10, maxX: 285, minZ: -265, maxZ: -60, maxH: 22 },
        { id: 's4-overpass-corridor', minX: 215, maxX: 395, minZ: -410, maxZ: 85, maxH: 20 },
      ],
    },
  };
}

export const YOTSUBA_METRO_TRACK: NetworkRouteDefinition = buildYotsubaMetroTrack();
