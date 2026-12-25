// Arashi Dam & Canyon (`c4-arashi-dam`): City Circuit 4 — Milestone 1 greybox. Node-safe, plain data.
// Layout, widths, twin-tunnel split and spillway jump follow docs/tracks/NEXT-COURSES-SPEC.md §2 & §4;
// scripts/plan-course-4.mjs validates the compiled route and generates docs/tracks/city-circuit-4/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with `bank: 0`.
import type {
  AuthoredLandmark, JunctionDefinition, NetworkEdgeDefinition, NetworkRouteDefinition,
  PlanSegment, RoadProfile, VerticalSegment,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Powerhouse Valley Start/Finish & canyon return (4 one-way lanes). */
  gorgeStart4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 11.5 m exposed narrow hydro-dam crest straight (max optical speed). */
  damCrest11: {
    leftWidth: 5.75, rightWidth: 5.75, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.15), rightBarrier: barrier(6.15),
  },
  /** 10.5 m narrow inner rock-bored split tunnel (`damTunnelWest`). */
  tunnelBore10: {
    leftWidth: 5.25, rightWidth: 5.25, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.5, direction: 1 },
      { id: 'fwd2', centre: 2.5, direction: 1 },
    ],
    leftBarrier: barrier(-5.65), rightBarrier: barrier(5.65),
  },
  /** 12.0 m narrow spillway plunge bridge approach before the flared landing terrace. */
  spillway12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.9, direction: 1 },
      { id: 'fwd2', centre: 2.9, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 13.0 m outer open-balcony reservoir tunnel (`damTunnelEast`) & canyon straights. */
  gallery13: {
    leftWidth: 6.5, rightWidth: 6.5, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.0, direction: 1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.9), rightBarrier: barrier(6.9),
  },
  /** 18.0 m flared canyon braking, split entry/rejoin & jump landing aprons. */
  canyonApron18: {
    leftWidth: 9.0, rightWidth: 9.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.2, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.2, direction: 1 },
    ],
    leftBarrier: barrier(-9.4), rightBarrier: barrier(9.4),
  },
  /** 19.0 m wide terraced switchback hairpin aprons (`R = 26–28 m`). */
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

function chainPlan(
  start: Cursor,
  steps: readonly ({ kind: 'line'; len: number } | { kind: 'arc'; radius: number; dPsi: number })[],
) {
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

function buildArashiDamTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];

  // S0: Powerhouse Tailrace Straight — (0, 0) -> (0, -270) heading North (-pi/2), level y = 0.
  // Aims directly across the gorge at the S3 Arashi Dam Crest (+24 m) ahead.
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };
  const s0 = chainPlan(c0, [{ kind: 'line', len: 270 }]);
  edges.push({
    id: 's0Tailrace',
    profile: 'gorgeStart4',
    profileKeys: [
      { u: 0, profile: 'gorgeStart4' },
      { u: 230, profile: 'gorgeStart4' },
      { u: 270, profile: 'canyonApron18' },
    ],
    district: 'industrial',
    plan: s0.plan,
    vertical: { startY: 0, segments: [] },
  });

  // S1: East Canyon Climb — fast right-left-right climbing esses (R=80 +85° R -> R=68 -55° L -> R=62 +80° R)
  // at steady 18.0 m width; the entire 0 -> +12.0 m climb sits on the 186 m straight between turns 2 and 3
  // (crest R = 560 m) so all sharp curves stay level. Passes under S2b Rim Climb with > 15 m clearance.
  const s1PreLen = 80 * 85 * DEG + 42 + 68 * 55 * DEG;
  const s1 = chainPlan(s0.end, [
    { kind: 'arc', radius: 80, dPsi: 85 * DEG },
    { kind: 'line', len: 42 },
    { kind: 'arc', radius: 68, dPsi: -55 * DEG },
    { kind: 'line', len: 186 },
    { kind: 'arc', radius: 62, dPsi: 80 * DEG },
    { kind: 'line', len: 15 },
  ]);
  edges.push({
    id: 's1EastClimb',
    profile: 'canyonApron18',
    barrierTheme: 'touge',
    profileKeys: [
      { u: 0, profile: 'canyonApron18' },
      { u: s1.planLen - 35, profile: 'canyonApron18' },
      { u: s1.planLen, profile: 'hairpin19' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s1.plan,
    vertical: {
      startY: 0,
      segments: verticalTransition(s1.planLen, 12.0, 0.080, 340, 560, s1PreLen),
    },
  });

  // S2a: Intake Switchback — flared 19.0 m R = 28 m right-handed drift hairpin (+145° R) at y = +12.0 m.
  const s2a = chainPlan(s1.end, [
    { kind: 'line', len: 28 },
    { kind: 'arc', radius: 28, dPsi: 145 * DEG },
    { kind: 'line', len: 25 },
  ]);
  edges.push({
    id: 's2aIntakeHairpin',
    profile: 'hairpin19',
    slabThickness: 1.0,
    barrierTheme: 'touge',
    district: 'commercial',
    plan: s2a.plan,
    vertical: { startY: 12.0, segments: [] },
  });

  // S2b: Rim Climb — dead-straight climb (y = +12.0 -> +24.0 m, crest R = 560 m),
  // crossing cleanly over S1 East Canyon Climb onto the Arashi Dam Crest apron.
  const s2b = chainPlan(s2a.end, [{ kind: 'line', len: 192 }]);
  edges.push({
    id: 's2bRimClimb',
    profile: 'hairpin19',
    barrierTheme: 'touge',
    profileKeys: [
      { u: 0, profile: 'hairpin19' },
      { u: 20, profile: 'hairpin19' },
      { u: 70, profile: 'damCrest11' },
      { u: s2b.planLen, profile: 'damCrest11' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s2b.plan,
    vertical: {
      startY: 12.0,
      segments: verticalTransition(s2b.planLen, 12.0, 0.078, 340, 560, 2),
    },
  });

  // S3: Arashi Dam Crest Drag — 300 m narrow 11.5 m road atop the curved arch dam crest (R = 320 m, +25° R),
  // spanning East-to-West at y = +24.0 m directly across the gorge ahead of S0.
  const s3 = chainPlan(s2b.end, [
    { kind: 'line', len: 20 },
    { kind: 'arc', radius: 320, dPsi: 25 * DEG },
    { kind: 'line', len: 142 },
  ]);
  edges.push({
    id: 's3DamCrest',
    profile: 'damCrest11',
    slabThickness: 1.0,
    district: 'waterfront',
    surfaceOverlay: 'concreteDeck',
    plan: s3.plan,
    vertical: { startY: 24.0, segments: [] },
  });

  // S3b: West Dam Abutment — R = 65 m (-60° L) flaring 11.5 -> 18.0 m into J1_TUNNEL_SPLIT at y = +24.0 m.
  const s3b = chainPlan(s3.end, [
    { kind: 'arc', radius: 65, dPsi: -60 * DEG },
    { kind: 'line', len: 25 },
  ]);
  edges.push({
    id: 's3bDamExit',
    profile: 'damCrest11',
    profileKeys: [
      { u: 0, profile: 'damCrest11' },
      { u: 25, profile: 'damCrest11' },
      { u: s3b.planLen - 16, profile: 'canyonApron18' },
      { u: s3b.planLen, profile: 'canyonApron18' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    plan: s3b.plan,
    vertical: { startY: 24.0, segments: [] },
  });

  // S4: Twin Rock-Bored Split Tunnels (J1_TUNNEL_SPLIT @ y=+24 m -> J2_TUNNEL_REJOIN @ y=+18 m).
  // Travel axis is SSW (+130°): RIGHT (+dPsi) = West (-X, inside mountain) -> damTunnelWest (10.5 m, authored tunnels[]);
  // LEFT (-dPsi) = East (+X, overlooking gorge/reservoir) -> damTunnelEast (13.0 m wide open-arch gallery).
  const splitR = 140;
  const splitA = 18 * DEG;
  const legLen = 22;
  const joinLen = splitR * splitA + legLen;
  const splitSpan = 228;

  const splitStart = s3b.end;
  // Main leg (West, RIGHT side of fork)
  const mJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: splitA },
    { kind: 'line', len: legLen },
  ]);
  // Branch leg (East, LEFT side of fork)
  const bJoin = chainPlan(splitStart, [
    { kind: 'arc', radius: splitR, dPsi: -splitA },
    { kind: 'line', len: legLen },
  ]);

  // Exact symmetric analytic main tunnel (`damTunnelWest`, R = 110 m, 10.5 m wide):
  // line(westL) -> arc(110, -2*splitA) -> line(westL) spans exactly `splitSpan` along splitStart.psi with 0 lateral drift.
  const westR = 110;
  const westL = (splitSpan - 2 * westR * Math.sin(splitA)) / (2 * Math.cos(splitA));
  const westTunnel = chainPlan(mJoin.end, [
    { kind: 'line', len: westL },
    { kind: 'arc', radius: westR, dPsi: -2 * splitA },
    { kind: 'line', len: westL },
  ]);

  // Exact symmetric analytic branch gallery (`damTunnelEast`, R = 62 m -> R = 70 m -> R = 62 m, 13.0 m wide):
  // Swings slightly wider East (`dOut`) before sweeping back into J2_TUNNEL_REJOIN, tuned for < 0.4 s pace parity.
  const eastR1 = 62;
  const eastR2 = 70;
  const dOut = 7 * DEG;
  const aPeak = splitA + dOut;
  const eastL = (
    splitSpan
    - 2 * eastR1 * (Math.sin(aPeak) - Math.sin(splitA))
    - 2 * eastR2 * Math.sin(aPeak)
  ) / (2 * Math.cos(aPeak));
  const eastTunnel = chainPlan(bJoin.end, [
    { kind: 'arc', radius: eastR1, dPsi: -dOut },
    { kind: 'line', len: eastL },
    { kind: 'arc', radius: eastR2, dPsi: 2 * aPeak },
    { kind: 'line', len: eastL },
    { kind: 'arc', radius: eastR1, dPsi: -dOut },
  ]);

  const mRejoin = chainPlan(westTunnel.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: splitA },
  ]);
  const bRejoin = chainPlan(eastTunnel.end, [
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: -splitA },
  ]);

  edges.push(
    {
      id: 'jSplitMain',
      profile: 'canyonApron18',
      profileKeys: [{ u: 0, profile: 'canyonApron18' }, { u: joinLen, profile: 'tunnelBore10' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mJoin.plan,
      vertical: { startY: 24.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_TUNNEL_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_TUNNEL_SPLIT' },
      ],
    },
    {
      id: 'damTunnelWest',
      profile: 'tunnelBore10',
      slabThickness: 1.0,
      visualBarrierStyle: 'tunnel',
      district: 'industrial',
      plan: westTunnel.plan,
      vertical: {
        startY: 24.0,
        segments: verticalTransition(westTunnel.planLen, -6.0, 0.036, 450, 600, 12),
      },
      tunnels: [{ startU: 14, endU: westTunnel.planLen - 14, customShell: true, customLights: true }],
    },
    {
      id: 'jRejoinMain',
      profile: 'tunnelBore10',
      profileKeys: [{ u: 0, profile: 'tunnelBore10' }, { u: joinLen, profile: 'canyonApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: mRejoin.plan,
      vertical: { startY: 18.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_TUNNEL_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_TUNNEL_REJOIN' },
      ],
    },
    {
      id: 'jSplitBranch',
      profile: 'canyonApron18',
      profileKeys: [{ u: 0, profile: 'canyonApron18' }, { u: joinLen, profile: 'gallery13' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bJoin.plan,
      vertical: { startY: 24.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J1_TUNNEL_SPLIT' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J1_TUNNEL_SPLIT' },
      ],
    },
    {
      id: 'damTunnelEast',
      profile: 'gallery13',
      slabThickness: 1.0,
      district: 'waterfront',
      plan: eastTunnel.plan,
      vertical: {
        startY: 24.0,
        segments: verticalTransition(eastTunnel.planLen, -6.0, 0.036, 450, 600, 12),
      },
    },
    {
      id: 'jRejoinBranch',
      profile: 'gallery13',
      profileKeys: [{ u: 0, profile: 'gallery13' }, { u: joinLen, profile: 'canyonApron18' }],
      slabThickness: 1.0,
      district: 'industrial',
      plan: bRejoin.plan,
      vertical: { startY: 18.0, segments: [] },
      barrierGaps: [
        { side: -1, startU: 0, endU: joinLen, junctionId: 'J2_TUNNEL_REJOIN' },
        { side: 1, startU: 0, endU: joinLen, junctionId: 'J2_TUNNEL_REJOIN' },
      ],
    },
  );

  // S4b: Tunnel Rejoin Sweep — fast R = 70 m (-90° L) aligning out of J2_TUNNEL_REJOIN onto S5 Spillway Plunge.
  const s4b = chainPlan(mRejoin.end, [
    { kind: 'line', len: 15 },
    { kind: 'arc', radius: 70, dPsi: -90 * DEG },
  ]);
  edges.push({
    id: 's4bTunnelExit',
    profile: 'canyonApron18',
    profileKeys: [
      { u: 0, profile: 'canyonApron18' },
      { u: 60, profile: 'canyonApron18' },
      { u: s4b.planLen, profile: 'spillway12' },
    ],
    slabThickness: 1.0,
    district: 'industrial',
    plan: s4b.plan,
    vertical: { startY: 18.0, segments: [] },
  });

  // S5: Spillway Plunge & Canyon Jump — 415 m straight heading SE (+40°), y = +18.0 -> +14.5 -> +4.0 m.
  // Fast -6.5% plunge into a short +7.5% launch lip (flagged jump crest R = 22 m at y ~ +14.5 m),
  // plunging at -9.0% down to the y = +4.0 m gorge terrace with >= 115 m landing runout into S6 hairpin.
  const s5Len = 408;
  const s5 = chainPlan(s4b.end, [{ kind: 'line', len: s5Len }]);
  const s5LeadFlat = 12;
  const appGrade = -0.065;
  const appCrestR = 600;
  const appCrestLen = appCrestR * Math.abs(appGrade); // 39.0 m
  const appCrestDy = 0.5 * appGrade * appCrestLen; // -1.2675 m
  const appDescLen = 64;
  const appDescDy = appGrade * appDescLen; // -4.16 m
  const rampGrade = 0.075;
  const lipSagR = 140;
  const lipSagLen = lipSagR * (rampGrade - appGrade); // 19.6 m
  const lipSagDy = 0.5 * (appGrade + rampGrade) * lipSagLen; // +0.098 m
  const rampLen = 24;
  const rampDy = rampGrade * rampLen; // +1.80 m
  const descGrade = 0.090;
  const crestR = 22;
  const crestLen = crestR * (rampGrade + descGrade); // 3.63 m
  const crestDy = 0.5 * (rampGrade - descGrade) * crestLen; // -0.027225 m
  const crestEndY = 18.0 + appCrestDy + appDescDy + lipSagDy + rampDy + crestDy; // 14.443275 m
  const landSagR = 380;
  const landSagLen = landSagR * descGrade; // 34.2 m
  const landSagDy = -0.5 * descGrade * landSagLen; // -1.539 m
  const descLen = (crestEndY - 4.0 + landSagDy) / descGrade; // ~98.94 m
  const flatLandingLen = s5Len - (s5LeadFlat + appCrestLen + appDescLen + lipSagLen + rampLen + crestLen + descLen + landSagLen);
  const crestStartU = s5LeadFlat + appCrestLen + appDescLen + lipSagLen + rampLen;
  const crestEndU = crestStartU + crestLen;

  edges.push({
    id: 's5SpillwayJump',
    profile: 'spillway12',
    profileKeys: [
      { u: 0, profile: 'spillway12' },
      { u: 205, profile: 'spillway12' },
      { u: 255, profile: 'canyonApron18' },
      { u: 380, profile: 'canyonApron18' },
      { u: s5Len, profile: 'hairpin19' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    plan: s5.plan,
    vertical: {
      startY: 18.0,
      segments: [
        { kind: 'grade', length: s5LeadFlat, grade: 0 },
        { kind: 'curve', radius: appCrestR, fromGrade: 0, toGrade: appGrade },
        { kind: 'grade', length: appDescLen, grade: appGrade },
        { kind: 'curve', radius: lipSagR, fromGrade: appGrade, toGrade: rampGrade },
        { kind: 'grade', length: rampLen, grade: rampGrade },
        { kind: 'curve', radius: crestR, fromGrade: rampGrade, toGrade: -descGrade },
        { kind: 'grade', length: descLen, grade: -descGrade },
        { kind: 'curve', radius: landSagR, fromGrade: -descGrade, toGrade: 0 },
        { kind: 'grade', length: flatLandingLen, grade: 0 },
      ],
    },
    jumps: [{ startU: crestStartU - 0.5, endU: crestEndU + 0.5 }],
  });

  // S6a: Lower Gorge Hairpin — flared 19.0 m R = 26 m left-handed drift hairpin (-140° L) at y = +4.0 m.
  // Balances S2a's right-handed drift hairpin.
  const s6a = chainPlan(s5.end, [
    { kind: 'line', len: 22 },
    { kind: 'arc', radius: 26, dPsi: -140 * DEG },
    { kind: 'line', len: 14 },
  ]);
  edges.push({
    id: 's6aGorgeHairpin',
    profile: 'hairpin19',
    slabThickness: 1.0,
    district: 'commercial',
    plan: s6a.plan,
    vertical: { startY: 4.0, segments: [] },
  });

  // S6b: Gorge Terraces & Return Sweep — smooth -2.5% descent (+4.0 -> 0.0 m, crest R = 600 m) through
  // R = 68 m (+55° R) and exact analytical R = 76 m (-45° L) closure back to (0, 0) heading North (-pi/2).
  const s6bPre = chainPlan(s6a.end, [
    { kind: 'line', len: 10 },
    { kind: 'arc', radius: 68, dPsi: 55 * DEG },
  ]);
  const R6c = 76;
  const psiEnd = -Math.PI / 2;
  const delta = psiEnd - s6bPre.end.psi; // -45° (left turn)
  const arcDx = R6c * (1 + Math.sin(s6bPre.end.psi));
  const arcDz = -R6c * Math.cos(s6bPre.end.psi);
  const d1 = (-s6bPre.end.x - arcDx) / Math.cos(s6bPre.end.psi);
  const d2 = s6bPre.end.z + d1 * Math.sin(s6bPre.end.psi) + arcDz;
  if (d1 <= 10 || d2 < 35) {
    throw new Error(`Invalid S6b closure geometry: d1=${d1.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }
  const s6bClose = chainPlan(s6bPre.end, [
    { kind: 'line', len: d1 },
    { kind: 'arc', radius: R6c, dPsi: delta },
    { kind: 'line', len: d2 },
  ]);
  const s6bPlan = [...s6bPre.plan, ...s6bClose.plan];
  const s6bPlanLen = s6bPre.planLen + s6bClose.planLen;

  edges.push({
    id: 's6bGorgeReturn',
    profile: 'hairpin19',
    profileKeys: [
      { u: 0, profile: 'hairpin19' },
      { u: s6bPlanLen - 32, profile: 'hairpin19' },
      { u: s6bPlanLen, profile: 'gorgeStart4' },
    ],
    district: 'industrial',
    plan: s6bPlan,
    vertical: {
      startY: 4.0,
      segments: verticalTransition(s6bPlanLen, -4.0, 0.025, 450, 600, 18),
    },
  });

  const junctions: JunctionDefinition[] = [
    {
      id: 'J1_TUNNEL_SPLIT',
      y: 24.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's3bDamExit', attach: 'end' },
        { edgeId: 'damTunnelWest', attach: 'start' },
        { edgeId: 'damTunnelEast', attach: 'start' },
      ],
      connectors: [
        { id: 'splitWest1', fromEdgeId: 's3bDamExit', fromLaneId: 'fwd1', toEdgeId: 'damTunnelWest', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
        { id: 'splitWest2', fromEdgeId: 's3bDamExit', fromLaneId: 'fwd2', toEdgeId: 'damTunnelWest', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
        { id: 'splitEast1', fromEdgeId: 's3bDamExit', fromLaneId: 'fwd1', toEdgeId: 'damTunnelEast', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
        { id: 'splitEast2', fromEdgeId: 's3bDamExit', fromLaneId: 'fwd2', toEdgeId: 'damTunnelEast', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
      ],
    },
    {
      id: 'J2_TUNNEL_REJOIN',
      y: 18.0,
      cornerRadius: 4,
      approaches: [
        { edgeId: 's4bTunnelExit', attach: 'start' },
        { edgeId: 'damTunnelEast', attach: 'end' },
        { edgeId: 'damTunnelWest', attach: 'end' },
      ],
      connectors: [
        { id: 'rejoinWest1', fromEdgeId: 'damTunnelWest', fromLaneId: 'fwd1', toEdgeId: 's4bTunnelExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinWest2', fromEdgeId: 'damTunnelWest', fromLaneId: 'fwd2', toEdgeId: 's4bTunnelExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
        { id: 'rejoinEast1', fromEdgeId: 'damTunnelEast', fromLaneId: 'fwd1', toEdgeId: 's4bTunnelExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
        { id: 'rejoinEast2', fromEdgeId: 'damTunnelEast', fromLaneId: 'fwd2', toEdgeId: 's4bTunnelExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
      ],
    },
  ];

  // Proxy 68 m Canyon Hydro Relay Mast positioned directly down the S5 Spillway Plunge landing axis behind S6a.
  const mastDist = 66;
  const landmarks: AuthoredLandmark[] = [
    {
      kind: 'broadcastSpire',
      x: s5.end.x + mastDist * Math.cos(s5.end.psi),
      z: s5.end.z + mastDist * Math.sin(s5.end.psi),
      y0: 4.0,
      yaw: 0,
      scale: 0.375, // ~68.4 m tall proxy Relay Mast
    },
  ];

  return {
    startS: 110,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    edges,
    route: [
      { edgeId: 's0Tailrace', direction: 1 },
      { edgeId: 's1EastClimb', direction: 1 },
      { edgeId: 's2aIntakeHairpin', direction: 1 },
      { edgeId: 's2bRimClimb', direction: 1 },
      { edgeId: 's3DamCrest', direction: 1 },
      { edgeId: 's3bDamExit', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'damTunnelWest', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 's4bTunnelExit', direction: 1 },
      { edgeId: 's5SpillwayJump', direction: 1 },
      { edgeId: 's6aGorgeHairpin', direction: 1 },
      { edgeId: 's6bGorgeReturn', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'damTunnelSplit',
        splitJunctionId: 'J1_TUNNEL_SPLIT',
        rejoinJunctionId: 'J2_TUNNEL_REJOIN',
        mainEdgeIds: ['jSplitMain', 'damTunnelWest', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'damTunnelEast', 'jRejoinBranch'],
      },
    ],
    landmarks,
    cityDecorator: 'arashi-dam',
    arashiArea: {
      suppressRects: [
        // S0 Powerhouse & Tailrace corridor + unobstructed view directly up at the +24 m Arashi Concrete Arch Dam
        { id: 'dam-gorge-vista', minX: -260, maxX: 215, minZ: -520, maxZ: -18 },
        // Upper Arashi Reservoir north of the dam crest
        { id: 'upper-reservoir', minX: -280, maxX: 240, minZ: -880, maxZ: -445 },
        // S1 East Canyon Climb, S2a Intake Switchback & S2b Rim Climb massif
        { id: 'east-canyon-massif', minX: 120, maxX: 490, minZ: -660, maxZ: -280 },
        // S3b West Abutment & S4 Twin Rock-Bored Split Tunnel mountain massif
        { id: 'west-tunnel-massif', minX: -540, maxX: -165, minZ: -520, maxZ: 20 },
        // S5 Spillway Plunge river gorge + S6a Gorge Hairpin + 68 m Relay Mast bluff sightline
        { id: 'spillway-gorge-sightline', minX: -480, maxX: 80, minZ: -45, maxZ: 360 },
      ],
      heightCaps: [
        // Keep any surviving outer valley utility buildings low so canyon cliffs & Relay Mast own the horizon
        { id: 'outer-valley-cap', minX: -620, maxX: 560, minZ: -920, maxZ: 440, maxH: 11.0 },
      ],
    },
    guessedGantries: false,
  };
}

export const ARASHI_DAM_TRACK: NetworkRouteDefinition = buildArashiDamTrack();
