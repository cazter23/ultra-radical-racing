// Tatsumi Wangan Loop (`c6-tatsumi-wangan`): City Circuit 6 — Milestone 1 greybox. Node-safe, plain data.
// Layout, widths, immersed bay tunnel, S2 hop and late-lap finish split follow docs/tracks/COURSES-6-8-SPEC.md §2 & §4;
// scripts/plan-course-6.mjs validates the compiled route and generates docs/tracks/city-circuit-6/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with `bank: 0`.
import type {
  JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish Bay Straight & Final Drag (4 one-way lanes). */
  wanganGrid4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 11.5 m narrow inner ETC Toll Plaza split leg (short, high optical speed). */
  tollExpress11: {
    leftWidth: 5.75, rightWidth: 5.75, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.15), rightBarrier: barrier(6.15),
  },
  /** 12.0 m curved immersed bay tunnel & high-speed hop viaduct. */
  bayTube12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 13.5 m main sweeping elevated expressway (3 one-way lanes, persistent fwd1/fwd2). */
  viaduct13: {
    leftWidth: 6.75, rightWidth: 6.75, bank: 0,
    lanes: [
      { id: 'l1', centre: -4.2, direction: 1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.2, direction: 1 },
    ],
    leftBarrier: barrier(-7.15), rightBarrier: barrier(7.15),
  },
  /** 14.0 m outer Tatsumi PA sweeping split leg (2-wide slipstream). */
  paBypass14: {
    leftWidth: 7.0, rightWidth: 7.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -4.5, direction: 1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.5, direction: 1 },
    ],
    leftBarrier: barrier(-7.4), rightBarrier: barrier(7.4),
  },
  /** 17.5 m flared J1_WANGAN_SPLIT / J2_WANGAN_REJOIN mouths only (<= 18% total lap). */
  splitMouth17: {
    leftWidth: 8.75, rightWidth: 8.75, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-9.15), rightBarrier: barrier(9.15),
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
    throw new Error(`Invalid verticalTransition: lMid=${lMid.toFixed(3)}, trailFlat=${trailFlat.toFixed(3)}`);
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

/** Builds a clean floor-cutout polygon wrapping the depressed immersed-tube corridor (y < 0). */
function buildCorridorCutout(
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
    const n = Math.max(2, Math.ceil(segLen / 10));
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

function buildTatsumiWanganTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Tatsumi Bay Straight — (0, 0) -> (0, -295) heading North (-90°), level y = 0, startS = 105.
  // Passes directly beneath the elevated +13.5 m Wangan Viaduct crossing at z = -215 m.
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0Len = 295;
  const s0 = chainPlan(c0, [{ kind: 'line', len: s0Len }]);
  edges.push({
    id: 's0BayStraight',
    profile: 'wanganGrid4',
    profileKeys: [
      { u: 0, profile: 'wanganGrid4' },
      { u: s0.planLen, profile: 'wanganGrid4' },
    ],
    district: 'waterfront',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: Rainbow Viaduct Climb — Upper-East bay loop turning RIGHT (+R) out over Tokyo Bay, then climbing
  // 0 -> +13.1 m along a dead-straight 216 m viaduct ramp (grade +7.2%, sagR=170, crestR=560) aiming WSW
  // directly across S0 at (0, -215). Analytically solved so the crossing hits z = -215 cleanly on S2.
  const r1a = 84, s1a = 44 * DEG;
  const r1b = 57, s1b = 60 * DEG;
  const r1c = 98, s1c = 144 * DEG;
  const zTarget = -215;
  const a1 = addArc(s0.end, r1a, s1a).end;
  const b0 = chainPlan({ x: 0, z: 0, psi: a1.psi }, [
    { kind: 'arc', radius: r1b, dPsi: s1b },
    { kind: 'arc', radius: r1c, dPsi: s1c },
  ]).end;
  const c1 = Math.cos(a1.psi), sn1 = Math.sin(a1.psi);
  const c2 = Math.cos(b0.psi), sn2 = Math.sin(b0.psi);
  const det1 = c1 * sn2 - sn1 * c2;
  const rx1 = -(a1.x + b0.x);
  const rz1 = zTarget - (a1.z + b0.z);
  const L_east = (rx1 * sn2 - rz1 * c2) / det1;
  const L_total = (c1 * rz1 - sn1 * rx1) / det1;
  const s1ClimbLen = 216;
  const s1PreLen = r1a * s1a + L_east + r1b * s1b + r1c * s1c;
  const s1 = chainPlan(s0.end, [
    { kind: 'arc', radius: r1a, dPsi: s1a },
    { kind: 'line', len: L_east },
    { kind: 'arc', radius: r1b, dPsi: s1b },
    { kind: 'arc', radius: r1c, dPsi: s1c },
    { kind: 'line', len: s1ClimbLen },
  ]);
  const s1LeadFlat = s1PreLen + 1.0;
  const s1bEnd = r1a * s1a + L_east + r1b * s1b;
  edges.push({
    id: 's1RainbowViaduct',
    profile: 'viaduct13',
    profileKeys: [
      { u: 0, profile: 'wanganGrid4' },
      { u: s1bEnd + 25, profile: 'wanganGrid4' },
      { u: s1bEnd + 75, profile: 'viaduct13' },
      { u: s1.planLen, profile: 'viaduct13' },
    ],
    slabThickness: 1.0,
    visualBarrierStyle: 'soundwall',
    district: 'waterfront',
    plan: s1.plan,
    vertical: {
      startY: 0,
      segments: verticalTransition(s1.planLen, 13.1, 0.072, 170, 560, s1LeadFlat),
    },
  });

  // S2: Bay-Island Hop & Sweeper Landing — straight elevated viaduct (+13.1 m) spanning cleanly OVER S0
  // at d = tCross (~29.7 m, headroom = 12.1 m), immediately hitting a medium-air flagged crest (R_crest = 26 m,
  // +5.8% lip -> -7.5% landing ramp, peak y = +14.02 m, ~0.86–0.98 s unboosted air) down to y = 0.0 m with
  // >= 110 m straight runout before pitching into a committing R = 95 m (+62° R) sweeping exit.
  const tCross = L_total - s1ClimbLen;
  const s2StraightLen = 330;
  const s2SweepR = 95;
  const s2SweepA = 42 * DEG;
  const s2 = chainPlan(s1.end, [
    { kind: 'line', len: s2StraightLen },
    { kind: 'arc', radius: s2SweepR, dPsi: s2SweepA },
  ]);

  const platY = 13.1;
  const lipStartD = Math.ceil(tCross + 16); // clear of S0 crossing before lip rises
  const lipG = 0.058;
  const descG = 0.075;
  const lipSagR = 160;
  const lipSagLen = lipSagR * lipG; // 5.76 m
  const lipLen = 10.5;
  const jumpCrestR = 26;
  const crestLen = jumpCrestR * (lipG + descG); // 2.704 m
  const crestEndY = platY + 0.5 * lipG * lipSagLen + lipG * lipLen + 0.5 * (lipG - descG) * crestLen;
  const landSagR = 320;
  const landSagLen = landSagR * descG; // 21.76 m
  const descLen = (crestEndY - 0.5 * descG * landSagLen) / descG;
  const s2VerticalSegs: VerticalSegment[] = [
    { kind: 'grade', length: lipStartD, grade: 0 },
    { kind: 'curve', radius: lipSagR, fromGrade: 0, toGrade: lipG },
    { kind: 'grade', length: lipLen, grade: lipG },
    { kind: 'curve', radius: jumpCrestR, fromGrade: lipG, toGrade: -descG },
    { kind: 'grade', length: descLen, grade: -descG },
    { kind: 'curve', radius: landSagR, fromGrade: -descG, toGrade: 0 },
  ];
  const s2VertUsed = s2VerticalSegs.reduce(
    (acc, seg) => acc + (seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade)),
    0,
  );
  if (s2VertUsed > s2StraightLen - 4) {
    throw new Error(`S2 vertical landing exceeds straight: used=${s2VertUsed.toFixed(2)} > ${s2StraightLen}`);
  }
  s2VerticalSegs.push({ kind: 'grade', length: s2.planLen - s2VertUsed, grade: 0 });
  const crestStartD = lipStartD + lipSagLen + lipLen;

  edges.push({
    id: 's2BayHop',
    profile: 'viaduct13',
    profileKeys: [
      { u: 0, profile: 'viaduct13' },
      { u: 55, profile: 'viaduct13' },
      { u: 100, profile: 'wanganGrid4' },
      { u: s2.planLen, profile: 'wanganGrid4' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s2.plan,
    vertical: { startY: platY, segments: s2VerticalSegs },
    jumps: [{ startU: crestStartD - 0.5, endU: crestStartD + crestLen + 1.0 }],
  });

  // S3: Immersed Bay Tube — smooth -6.6% straight plunge (136 m, groundCutouts) into a ~298 m curved tunnel
  // (R = 180 m, -95° L, authored tunnels[], visualBarrierStyle: 'tunnel') flat at y = -7.0 m, then +6.6%
  // straight climb (136 m) back to y = 0.0 m. Straight plunge/climb ramps prevent curved-ramp quad sawtooth.
  const s3Steps: PlanStep[] = [
    { kind: 'line', len: 136 },
    { kind: 'arc', radius: 180, dPsi: -95 * DEG },
    { kind: 'line', len: 136 },
  ];
  const s3 = chainPlan(s2.end, s3Steps);
  const s3Vert = verticalDip(s3.planLen, -7.0, 0.066, 200, 560, 4);
  edges.push({
    id: 's3ImmersedTube',
    profile: 'wanganGrid4',
    profileKeys: [
      { u: 0, profile: 'wanganGrid4' },
      { u: s3.planLen, profile: 'wanganGrid4' },
    ],
    visualBarrierStyle: 'tunnel',
    district: 'waterfront',
    plan: s3.plan,
    vertical: { startY: 0, segments: s3Vert },
    tunnels: [{ startU: 136, endU: s3.planLen - 136, archHeadroom: 8.2, tunnelTheme: 'immersed', accentA: 0xffe4a8, accentB: 0xd8f0ff }], // ~298 m rectangular tiled immersed bay tube at y = -7.0 m
  });

  // S4: Reclaimed-Island S-Bends — alternating 4-bend high-speed flowing S-complex:
  // R = 57 m (-80° L) -> R = 56 m (+40° R) -> R = 52 m (-95° L, tightest corner on track!) -> R = 56 m (+38° R),
  // flaring cleanly from 13.5 m -> 16.0 m -> 17.5 m into J1_WANGAN_SPLIT.
  const s4 = chainPlan(s3.end, [
    { kind: 'arc', radius: 57, dPsi: -80 * DEG },
    { kind: 'line', len: 26 },
    { kind: 'arc', radius: 56, dPsi: 40 * DEG },
    { kind: 'line', len: 28 },
    { kind: 'arc', radius: 52, dPsi: -95 * DEG },
    { kind: 'line', len: 38 },
    { kind: 'arc', radius: 56, dPsi: 38 * DEG },
    { kind: 'line', len: 28 },
  ]);
  edges.push({
    id: 's4IslandSBends',
    profile: 'wanganGrid4',
    profileKeys: [
      { u: 0, profile: 'wanganGrid4' },
      { u: s4.planLen - 28, profile: 'wanganGrid4' },
      { u: s4.planLen, profile: 'splitMouth17' },
    ],
    district: 'industrial',
    plan: s4.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S5: Late-Lap Finish Split (`wanganFinalSplit` at ~77% lap, ~378 m, y = 0.0 m):
  // - Main (`tollExpress`, 11.5 m): narrow illuminated ETC toll-plaza lane on straighter R = 105 m arc (~8.1 m shorter).
  // - Branch (`paBypass`, 14.0 m): wide outer Tatsumi PA sweeping bypass (R = 95 / 102 m) for two-wide slipstreaming.
  const splitR = 140;
  const splitA = 16 * DEG;
  const legLen = 18;
  const joinLen = splitR * splitA + legLen;
  const splitSpan = 255;

  const mSplit = chainPlan(s4.end, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: legLen },
  ]);
  const bSplit = chainPlan(s4.end, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: legLen },
  ]);

  const tollR = 105;
  const tollL = (splitSpan - 2 * tollR * Math.sin(splitA)) / (2 * Math.cos(splitA));
  const toll = chainPlan(mSplit.end, [
    { kind: 'line', len: tollL },
    { kind: 'arc', radius: tollR, dPsi: -2 * splitA },
    { kind: 'line', len: tollL },
  ]);
  const mRejoin = chainPlan(toll.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);

  const paR1 = 95;
  const paR2 = 102;
  const dOut = 7 * DEG;
  const aPeak = splitA + dOut;
  const paL = (
    splitSpan
    - 2 * paR1 * (Math.sin(aPeak) - Math.sin(splitA))
    - 2 * paR2 * Math.sin(aPeak)
  ) / (2 * Math.cos(aPeak));
  const pa = chainPlan(bSplit.end, [
    { kind: 'arc', radius: paR1, dPsi: -dOut },
    { kind: 'line', len: paL },
    { kind: 'arc', radius: paR2, dPsi: 2 * aPeak },
    { kind: 'line', len: paL },
    { kind: 'arc', radius: paR1, dPsi: -dOut },
  ]);
  const bRejoin = chainPlan(pa.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);

  edges.push(
    {
      id: 'jSplitMain',
      profile: 'splitMouth17',
      profileKeys: [{ u: 0, profile: 'splitMouth17' }, { u: joinLen, profile: 'tollExpress11' }],
      district: 'commercial',
      plan: mSplit.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_WANGAN_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_WANGAN_SPLIT' },
      ],
    },
    {
      id: 'tollExpress',
      profile: 'tollExpress11',
      district: 'commercial',
      plan: toll.plan,
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'jRejoinMain',
      profile: 'tollExpress11',
      profileKeys: [{ u: 0, profile: 'tollExpress11' }, { u: joinLen, profile: 'splitMouth17' }],
      district: 'commercial',
      plan: mRejoin.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_WANGAN_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_WANGAN_REJOIN' },
      ],
    },
    {
      id: 'jSplitBranch',
      profile: 'splitMouth17',
      profileKeys: [{ u: 0, profile: 'splitMouth17' }, { u: joinLen, profile: 'paBypass14' }],
      district: 'commercial',
      plan: bSplit.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_WANGAN_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_WANGAN_SPLIT' },
      ],
    },
    {
      id: 'paBypass',
      profile: 'paBypass14',
      district: 'commercial',
      plan: pa.plan,
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'jRejoinBranch',
      profile: 'paBypass14',
      profileKeys: [{ u: 0, profile: 'paBypass14' }, { u: joinLen, profile: 'splitMouth17' }],
      district: 'commercial',
      plan: bRejoin.plan,
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_WANGAN_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_WANGAN_REJOIN' },
      ],
    },
  );

  // S6: Wangan Return Drag — fast R = 110 m sweep closing analytically (< 1e-12 m) back to (0, 0) heading North.
  const start6 = mRejoin.end;
  const targetPsi = Math.round((start6.psi - c0.psi) / (2 * Math.PI)) * 2 * Math.PI + c0.psi;
  const delta6 = targetPsi - start6.psi;
  const R6 = 110;
  const sign6 = delta6 >= 0 ? 1 : -1;
  const a06 = start6.psi - sign6 * (Math.PI / 2);
  const a16 = a06 + delta6;
  const arcDx = R6 * (Math.cos(a16) - Math.cos(a06));
  const arcDz = R6 * (Math.sin(a16) - Math.sin(a06));
  const d1 = (-start6.x - arcDx) / Math.cos(start6.psi);
  const d2 = start6.z + d1 * Math.sin(start6.psi) + arcDz;
  if (d1 < 20 || d2 < 60) {
    throw new Error(`Invalid S6 closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6 = chainPlan(start6, [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6, dPsi: delta6 },
    { kind: 'line', len: d2 },
  ]);
  edges.push({
    id: 's6WanganReturn',
    profile: 'splitMouth17',
    profileKeys: [
      { u: 0, profile: 'splitMouth17' },
      { u: 28, profile: 'wanganGrid4' },
      { u: s6.planLen, profile: 'wanganGrid4' },
    ],
    district: 'waterfront',
    plan: s6.plan,
    vertical: { startY: 0, segments: [] },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_WANGAN_SPLIT',
      y: 0.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's4IslandSBends', attach: 'end' },
        { edgeId: 'tollExpress', attach: 'start' },
        { edgeId: 'paBypass', attach: 'start' },
      ],
      connectors: [
        { id: 'splitToll1', fromEdgeId: 's4IslandSBends', fromLaneId: 'fwd1', toEdgeId: 'tollExpress', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
        { id: 'splitToll2', fromEdgeId: 's4IslandSBends', fromLaneId: 'fwd2', toEdgeId: 'tollExpress', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
        { id: 'splitPa1', fromEdgeId: 's4IslandSBends', fromLaneId: 'fwd1', toEdgeId: 'paBypass', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
        { id: 'splitPa2', fromEdgeId: 's4IslandSBends', fromLaneId: 'fwd2', toEdgeId: 'paBypass', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
      ],
    },
    {
      id: 'J2_WANGAN_REJOIN',
      y: 0.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's6WanganReturn', attach: 'start' },
        { edgeId: 'paBypass', attach: 'end' },
        { edgeId: 'tollExpress', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinToll1', fromEdgeId: 'tollExpress', fromLaneId: 'fwd1', toEdgeId: 's6WanganReturn', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinToll2', fromEdgeId: 'tollExpress', fromLaneId: 'fwd2', toEdgeId: 's6WanganReturn', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinPa1', fromEdgeId: 'paBypass', fromLaneId: 'fwd1', toEdgeId: 's6WanganReturn', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
        { id: 'rejoinPa2', fromEdgeId: 'paBypass', fromLaneId: 'fwd2', toEdgeId: 's6WanganReturn', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
      ],
    },
  ];

  // Clean floor-cutout polygon wrapping the depressed S3 immersed bay tube corridor (y < 0).
  // Trims 10 m inside each level approach so the y = 0 ground plane meets the portal headwalls cleanly.
  const groundCutouts = [buildCorridorCutout(s2.end, s3Steps, 10, 10, 11.2, 11.2)];

  return {
    startS: 105,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    cityDecorator: 'tatsumi-wangan',
    edges,
    route: [
      { edgeId: 's0BayStraight', direction: 1 },
      { edgeId: 's1RainbowViaduct', direction: 1 },
      { edgeId: 's2BayHop', direction: 1 },
      { edgeId: 's3ImmersedTube', direction: 1 },
      { edgeId: 's4IslandSBends', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'tollExpress', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 's6WanganReturn', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'wanganFinalSplit',
        splitJunctionId: 'J1_WANGAN_SPLIT',
        rejoinJunctionId: 'J2_WANGAN_REJOIN',
        mainEdgeIds: ['jSplitMain', 'tollExpress', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'paBypass', 'jRejoinBranch'],
      },
    ],
    groundCutouts,
    guessedGantries: false,
    tatsumiArea: {
      skylineBand: { minX: -900, maxX: -75, minZ: -620, maxZ: 340, minH: 40, maxH: 76 },
      suppressRects: [
        { id: 'east-bay-water', minX: 20, maxX: 680, minZ: -640, maxZ: 460 },
        { id: 's0-bay-straight', minX: -28, maxX: 28, minZ: -315, maxZ: 25 },
        { id: 's2-hop-corridor', minX: -480, maxX: 36, minZ: -255, maxZ: 25 },
        { id: 's3-immersed-tube', minX: -835, maxX: -345, minZ: -210, maxZ: 155 },
        { id: 's5-wangan-split', minX: -525, maxX: -120, minZ: 150, maxZ: 360 },
      ],
      heightCaps: [
        { id: 's0-west-embankment', minX: -125, maxX: -28, minZ: -315, maxZ: 160, maxH: 26 },
        { id: 's4-island-low', minX: -860, maxX: -490, minZ: 110, maxZ: 340, maxH: 18 },
      ],
    },
  };
}

export const TATSUMI_WANGAN_TRACK: NetworkRouteDefinition = buildTatsumiWanganTrack();
