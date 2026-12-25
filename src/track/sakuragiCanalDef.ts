// Sakuragi Old Town & Canal (`c7-sakuragi-canal`): City Circuit 7 — Milestone 1 greybox. Node-safe, plain data.
// Layout, widths, 8 blockedArms, two legalSplits (marketSplit + 3D canalSplit), S5 Drawbridge hop and
// S6 Tram Depot hairpin follow docs/tracks/COURSES-6-8-SPEC.md §2, §5 & §7;
// scripts/plan-course-7.mjs validates the compiled route and generates docs/tracks/city-circuit-7/plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. All profiles are one-way (`direction: 1`) with `bank: 0`.
import type {
  BlockedSideStreet, JunctionDefinition, LaneConnector, NetworkEdgeDefinition,
  NetworkRouteDefinition, PlanSegment, RoadProfile, VerticalSegment, XZ,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish Tram Avenue & Return (4 one-way lanes). */
  tramBlvd4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'fwd1', centre: -2.0, direction: 1 },
      { id: 'fwd2', centre: 2.0, direction: 1 },
      { id: 'r1', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 11.5 m Covered-awning Market Arcade split & Canal Truss Overpass (2 one-way lanes). */
  market11: {
    leftWidth: 5.75, rightWidth: 5.75, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.8, direction: 1 },
      { id: 'fwd2', centre: 2.8, direction: 1 },
    ],
    leftBarrier: barrier(-6.15), rightBarrier: barrier(6.15),
  },
  /** 12.0 m Old-Town grid streets, Canal Underpass & Drawbridge run-up (2 one-way lanes). */
  street12: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /** 14.0 m Open Canal Embankment split & Warehouse avenues (3 one-way lanes). */
  canal14: {
    leftWidth: 7.0, rightWidth: 7.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -4.5, direction: 1 },
      { id: 'mid', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.5, direction: 1 },
    ],
    leftBarrier: barrier(-7.4), rightBarrier: barrier(7.4),
  },
  /** 17.5 m Flared split mouths, junction aprons & Drawbridge landing (4 one-way lanes). */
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
  /** 19.0 m Tram Depot turnaround hairpin (R = 30 m, 4 one-way lanes). */
  depotHairpin19: {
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
  return { seg: { kind: 'line', from: [cur.x, cur.z], to: [nx, nz] }, end: { x: nx, z: nz, psi: cur.psi } };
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
    end: { x: cx + radius * Math.cos(endAngle), z: cz + radius * Math.sin(endAngle), psi: cur.psi + dPsi },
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

/** Asymmetric or symmetric 0 -> peakY -> 0 vertical dip/rise with zero endpoint grades. */
function verticalDipOffset(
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

/** Analytically solves branch entry/exit straight lengths (B1, B2) between two split/rejoin junctions. */
function solveSplitBranch(
  startCur: Cursor,
  endCur: Cursor,
  branchStartSign: 1 | -1,
  branchEndSign: 1 | -1,
  splitA: number,
  splitR: number,
  legLen: number,
  preSteps: readonly PlanStep[],
  midSteps: readonly PlanStep[],
  postSteps: readonly PlanStep[],
) {
  const d0 = branchStartSign * splitA;
  const d1 = branchEndSign * splitA;
  const bSplit = chainPlan(startCur, [{ kind: 'arc', radius: splitR, dPsi: d0 }, { kind: 'line', len: legLen }]);
  const pre = chainPlan(bSplit.end, preSteps);
  const postTurn = postSteps.reduce((a, s) => a + (s.kind === 'arc' ? s.dPsi : 0), 0);
  const postDelta = chainPlan({ x: 0, z: 0, psi: endCur.psi - d1 - postTurn }, [
    ...postSteps,
    { kind: 'line', len: legLen },
    { kind: 'arc', radius: splitR, dPsi: d1 },
  ]).end;
  const targetX = endCur.x - postDelta.x;
  const targetZ = endCur.z - postDelta.z;
  const psi1 = pre.end.psi;
  const mid = chainPlan({ x: 0, z: 0, psi: psi1 }, midSteps);
  const psi2 = mid.end.psi;
  const remX = targetX - pre.end.x - mid.end.x;
  const remZ = targetZ - pre.end.z - mid.end.z;
  const u0x = Math.cos(psi1), u0z = Math.sin(psi1);
  const u2x = Math.cos(psi2), u2z = Math.sin(psi2);
  const det = u0x * u2z - u0z * u2x;
  const B1 = (remX * u2z - remZ * u2x) / det;
  const B2 = (u0x * remZ - u0z * remX) / det;
  if (B1 <= 2 || B2 <= 2) {
    throw new Error(`Invalid Sakuragi split branch closure: B1=${B1.toFixed(2)}, B2=${B2.toFixed(2)}`);
  }
  const bodySteps: PlanStep[] = [...preSteps, { kind: 'line', len: B1 }, ...midSteps, { kind: 'line', len: B2 }, ...postSteps];
  const body = chainPlan(bSplit.end, bodySteps);
  const bRej = chainPlan(body.end, [{ kind: 'line', len: legLen }, { kind: 'arc', radius: splitR, dPsi: d1 }]);
  return { bSplit, body, bRej, B1, B2, bodySteps };
}

function arm(
  id: string,
  origin: readonly [number, number],
  dirXZ: readonly [number, number],
  width: number,
  visualLength: number,
  blockerStyle: BlockedSideStreet['blockerStyle'],
): BlockedSideStreet {
  return { id, origin: [origin[0], 0, origin[1]], dirXZ, width, visualLength, barricadeSetback: 2.5, blockerStyle };
}

function throughLanes(junction: string, from: string, via: string, to: string): LaneConnector[] {
  return ['fwd1', 'fwd2'].map(lane => ({
    id: `${junction.toLowerCase()}-thru-${lane}`,
    fromEdgeId: from, fromLaneId: lane, toEdgeId: to, toLaneId: lane, viaEdgeId: via,
  }));
}

function splitLanes(
  prefix: string,
  from: string,
  to: string,
  via: string,
  offRoute?: boolean,
): LaneConnector[] {
  return ['fwd1', 'fwd2'].map((lane, idx) => ({
    id: `${prefix}${idx + 1}`,
    fromEdgeId: from, fromLaneId: lane, toEdgeId: to, toLaneId: lane, viaEdgeId: via,
    ...(offRoute ? { offRoute: true } : {}),
  }));
}

const DEG = Math.PI / 180;
const flat = { startY: 0, segments: [] } as const;
const gap = (side: 1 | -1, length: number, junctionId: string) => ({ side, startU: 0, endU: length, junctionId });

// ---- Sector builders (kept focused for readability) ----

function buildS0S1(edges: NetworkEdgeDefinition[], junctions: JunctionDefinition[], c0: Cursor): Cursor {
  // S0: Sakuragi Tram Avenue — (0, 0) -> (0, -215) heading North (-90°), level y = 0, startS = 100
  const s0 = chainPlan(c0, [{ kind: 'line', len: 215 }]);
  edges.push({
    id: 's0TramAve',
    profile: 'tramBlvd4',
    profileKeys: [{ u: 0, profile: 'tramBlvd4' }, { u: 175, profile: 'tramBlvd4' }, { u: s0.planLen, profile: 'canal14' }],
    district: 'downtown',
    surfaceOverlay: 'tramRails',
    plan: s0.plan,
    vertical: flat,
  });

  // J1: Old-Town 90° Right Crossroads (R = 36 m, 2 blockedArms: N roadworks + W bollards)
  const R1 = 36;
  const j1Via = chainPlan(s0.end, [{ kind: 'arc', radius: R1, dPsi: 90 * DEG }]);
  edges.push({
    id: 'j1Turn', profile: 'canal14', district: 'downtown', plan: j1Via.plan, vertical: flat,
    barrierGaps: [gap(-1, j1Via.planLen, 'J1')],
  });

  // S1a: Sunlit Old-Town Shop Alley (East, 92 m, narrows 14 m -> 12 m -> 17.5 m into J2)
  const s1a = chainPlan(j1Via.end, [{ kind: 'line', len: 92 }]);
  edges.push({
    id: 's1OldTownEast',
    profile: 'canal14',
    profileKeys: [{ u: 0, profile: 'canal14' }, { u: 20, profile: 'street12' }, { u: 68, profile: 'street12' }, { u: s1a.planLen, profile: 'plaza17' }],
    district: 'commercial',
    surfaceOverlay: 'cobble',
    plan: s1a.plan,
    vertical: flat,
  });

  // J2: Old-Town 90° Left Crossroads (R = 34 m, 2 blockedArms: E roadworks + S bollards)
  const R2 = 34;
  const j2Via = chainPlan(s1a.end, [{ kind: 'arc', radius: R2, dPsi: -90 * DEG }]);
  edges.push({
    id: 'j2Turn', profile: 'plaza17', district: 'commercial', plan: j2Via.plan, vertical: flat,
    barrierGaps: [gap(1, j2Via.planLen, 'J2')],
  });

  // S1b: Market Approach holding 17.5 m apron into J3_MARKET_SPLIT
  const s1b = chainPlan(j2Via.end, [{ kind: 'line', len: 30 }]);
  edges.push({
    id: 's1MarketApproach',
    profile: 'plaza17',
    district: 'commercial',
    plan: s1b.plan,
    vertical: flat,
  });

  const j1Ix = s0.end.x;
  const j1Iz = s0.end.z - R1;
  const armKerb = 6;
  junctions.push(
    {
      id: 'J1', y: 0, cornerRadius: 8,
      approaches: [{ edgeId: 's0TramAve', attach: 'end' }, { edgeId: 's1OldTownEast', attach: 'start' }],
      blockedArms: [
        arm('J1-N', [j1Ix, j1Iz - 7.4 - armKerb], [0, -1], 14.8, 58, 'roadworks'),
        arm('J1-W', [j1Ix - 7.4 - armKerb, j1Iz], [-1, 0], 14.8, 52, 'bollards'),
      ],
      connectors: throughLanes('J1', 's0TramAve', 'j1Turn', 's1OldTownEast'),
    },
    {
      id: 'J2', y: 0, cornerRadius: 8,
      approaches: [{ edgeId: 's1OldTownEast', attach: 'end' }, { edgeId: 's1MarketApproach', attach: 'start' }],
      blockedArms: [
        arm('J2-E', [s1a.end.x + R2 + 9.15 + armKerb, s1a.end.z], [1, 0], 18.3, 58, 'roadworks'),
        arm('J2-S', [s1a.end.x + R2, s1a.end.z + 9.15 + armKerb], [0, 1], 18.3, 52, 'bollards'),
      ],
      connectors: throughLanes('J2', 's1OldTownEast', 'j2Turn', 's1MarketApproach'),
    },
  );
  return s1b.end;
}

function buildS2S3(edges: NetworkEdgeDefinition[], junctions: JunctionDefinition[], J3: Cursor): Cursor {
  // S2: Legal Split #1 — `marketSplit` (`J3_MARKET_SPLIT` -> `J4_MARKET_REJOIN`, y = 0, net +44° R)
  const sp1R = 120, sp1A = 16 * DEG, sp1L = 18;
  const sp1JoinLen = sp1R * sp1A + sp1L;
  const m1Split = chainPlan(J3, [{ kind: 'arc', radius: sp1R, dPsi: sp1A }, { kind: 'line', len: sp1L }]);
  const market = chainPlan(m1Split.end, [
    { kind: 'arc', radius: 95, dPsi: -sp1A },
    { kind: 'line', len: 42 },
    { kind: 'arc', radius: 44, dPsi: 44 * DEG },
    { kind: 'line', len: 42 },
    { kind: 'arc', radius: 95, dPsi: -sp1A },
  ]);
  const m1Rejoin = chainPlan(market.end, [{ kind: 'line', len: sp1L }, { kind: 'arc', radius: sp1R, dPsi: sp1A }]);
  const J4 = m1Rejoin.end;

  const emb = solveSplitBranch(
    J3, J4, -1, -1, sp1A, sp1R, sp1L,
    [{ kind: 'arc', radius: 95, dPsi: sp1A }],
    [{ kind: 'arc', radius: 76, dPsi: 44 * DEG }],
    [{ kind: 'arc', radius: 120, dPsi: sp1A }],
  );

  edges.push(
    {
      id: 'j3SplitMain', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: sp1JoinLen, profile: 'market11' }],
      district: 'commercial', plan: m1Split.plan, vertical: flat,
      barrierGaps: [gap(-1, sp1JoinLen, 'J3_MARKET_SPLIT'), gap(1, sp1JoinLen, 'J3_MARKET_SPLIT')],
    },
    { id: 'marketArcade', profile: 'market11', district: 'commercial', surfaceOverlay: 'cobble', plan: market.plan, vertical: flat },
    {
      id: 'j4RejoinMain', profile: 'market11',
      profileKeys: [{ u: 0, profile: 'market11' }, { u: sp1JoinLen, profile: 'plaza17' }],
      district: 'commercial', plan: m1Rejoin.plan, vertical: flat,
      barrierGaps: [gap(-1, sp1JoinLen, 'J4_MARKET_REJOIN'), gap(1, sp1JoinLen, 'J4_MARKET_REJOIN')],
    },
    {
      id: 'j3SplitBranch', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: sp1JoinLen, profile: 'canal14' }],
      district: 'waterfront', plan: emb.bSplit.plan, vertical: flat,
      barrierGaps: [gap(-1, sp1JoinLen, 'J3_MARKET_SPLIT'), gap(1, sp1JoinLen, 'J3_MARKET_SPLIT')],
    },
    {
      id: 'canalEmbankment', profile: 'canal14',
      profileKeys: [
        { u: 0, profile: 'canal14' },
        { u: 45, profile: 'canal14' },
        { u: 65, profile: 'plaza17' },
        { u: emb.body.planLen, profile: 'plaza17' },
      ],
      district: 'waterfront', surfaceOverlay: 'cobble', plan: emb.body.plan, vertical: flat,
    },
    {
      id: 'j4RejoinBranch', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: sp1JoinLen, profile: 'plaza17' }],
      district: 'waterfront', plan: emb.bRej.plan, vertical: flat,
      barrierGaps: [gap(-1, sp1JoinLen, 'J4_MARKET_REJOIN'), gap(1, sp1JoinLen, 'J4_MARKET_REJOIN')],
    },
  );

  // S3: Brick Warehouse Link + J5 Crossroads (2 blockedArms: truck + bollards) + Warehouse Esses
  const s3Pre = chainPlan(J4, [{ kind: 'line', len: 22 }]);
  const j5BoxLen = 30;
  const j5Via = chainPlan(s3Pre.end, [{ kind: 'line', len: j5BoxLen }]);
  const s3Post = chainPlan(j5Via.end, [
    { kind: 'line', len: 16 },
    { kind: 'arc', radius: 42, dPsi: -30 * DEG },
    { kind: 'line', len: 16 },
    { kind: 'arc', radius: 46, dPsi: 172 * DEG },
    { kind: 'line', len: 312 },
  ]);

  edges.push(
    {
      id: 's3WarehouseIn', profile: 'plaza17',
      barrierTheme: 'harbour',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: s3Pre.planLen, profile: 'canal14' }],
      district: 'industrial', plan: s3Pre.plan, vertical: flat,
    },
    {
      id: 'j5Thru', profile: 'canal14', district: 'industrial', plan: j5Via.plan, vertical: flat,
      barrierGaps: [gap(-1, j5BoxLen, 'J5'), gap(1, j5BoxLen, 'J5')],
    },
    {
      id: 's3WarehouseLink', profile: 'canal14',
      barrierTheme: 'harbour',
      profileKeys: [
        { u: 0, profile: 'canal14' },
        { u: 25, profile: 'canal14' },
        { u: 45, profile: 'plaza17' },
        { u: 195, profile: 'plaza17' },
        { u: 230, profile: 'street12' },
        { u: s3Post.planLen - 45, profile: 'street12' },
        { u: s3Post.planLen - 20, profile: 'plaza17' },
        { u: s3Post.planLen, profile: 'plaza17' },
      ],
      district: 'industrial', plan: s3Post.plan, vertical: flat,
    },
  );

  const j5Tx = Math.cos(J4.psi), j5Tz = Math.sin(J4.psi);
  const j5Rx = -j5Tz, j5Rz = j5Tx;
  const j5Mx = s3Pre.end.x + j5Tx * (j5BoxLen * 0.5);
  const j5Mz = s3Pre.end.z + j5Tz * (j5BoxLen * 0.5);
  const j5ArmOff = 15.0;

  junctions.push(
    {
      id: 'J3_MARKET_SPLIT', y: 0, cornerRadius: 4,
      approaches: [
        { edgeId: 's1MarketApproach', attach: 'end' },
        { edgeId: 'marketArcade', attach: 'start' },
        { edgeId: 'canalEmbankment', attach: 'start' },
      ],
      connectors: [
        ...splitLanes('splitMarket', 's1MarketApproach', 'marketArcade', 'j3SplitMain'),
        ...splitLanes('splitEmb', 's1MarketApproach', 'canalEmbankment', 'j3SplitBranch', true),
      ],
    },
    {
      id: 'J4_MARKET_REJOIN', y: 0, cornerRadius: 4,
      approaches: [
        { edgeId: 's3WarehouseIn', attach: 'start' },
        { edgeId: 'canalEmbankment', attach: 'end' },
        { edgeId: 'marketArcade', attach: 'end' },
      ],
      connectors: [
        ...splitLanes('rejoinMarket', 'marketArcade', 's3WarehouseIn', 'j4RejoinMain'),
        ...splitLanes('rejoinEmb', 'canalEmbankment', 's3WarehouseIn', 'j4RejoinBranch', true),
      ],
    },
    {
      id: 'J5', y: 0, cornerRadius: 7.6,
      approaches: [{ edgeId: 's3WarehouseIn', attach: 'end' }, { edgeId: 's3WarehouseLink', attach: 'start' }],
      blockedArms: [
        arm('J5-L', [j5Mx - j5Rx * j5ArmOff, j5Mz - j5Rz * j5ArmOff], [-j5Rx, -j5Rz], 14.8, 56, 'truck'),
        arm('J5-R', [j5Mx + j5Rx * j5ArmOff, j5Mz + j5Rz * j5ArmOff], [j5Rx, j5Rz], 14.8, 54, 'bollards'),
      ],
      connectors: throughLanes('J5', 's3WarehouseIn', 'j5Thru', 's3WarehouseLink'),
    },
  );
  return s3Post.end;
}

function buildS4(edges: NetworkEdgeDefinition[], junctions: JunctionDefinition[], J6: Cursor) {
  // S4: Legal Split #2 — `canalSplit` (`J6_CANAL_SPLIT` -> `J7_CANAL_REJOIN`, 3D Vertical Fork, net +44° R)
  const sp2R = 120, sp2A = 18 * DEG, sp2L = 18;
  const sp2JoinLen = sp2R * sp2A + sp2L;
  const m2Split = chainPlan(J6, [{ kind: 'arc', radius: sp2R, dPsi: -sp2A }, { kind: 'line', len: sp2L }]);
  const underpassSteps: PlanStep[] = [
    { kind: 'line', len: 22 },
    { kind: 'arc', radius: 62, dPsi: 84 * DEG },
    { kind: 'line', len: 108 },
    { kind: 'arc', radius: 68, dPsi: -40 * DEG },
    { kind: 'line', len: 30 },
  ];
  const underpass = chainPlan(m2Split.end, underpassSteps);
  const m2Rejoin = chainPlan(underpass.end, [{ kind: 'line', len: sp2L }, { kind: 'arc', radius: sp2R, dPsi: sp2A }]);
  const J7 = m2Rejoin.end;

  const overpass = solveSplitBranch(
    J6, J7, +1, -1, sp2A, sp2R, sp2L,
    [],
    [
      { kind: 'arc', radius: 64, dPsi: -35 * DEG },
      { kind: 'line', len: 12 },
      { kind: 'arc', radius: 62, dPsi: 79 * DEG },
    ],
    [],
  );

  edges.push(
    {
      id: 'j6SplitMain', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: sp2JoinLen, profile: 'street12' }],
      district: 'industrial', plan: m2Split.plan, vertical: flat,
      barrierGaps: [gap(-1, sp2JoinLen, 'J6_CANAL_SPLIT'), gap(1, sp2JoinLen, 'J6_CANAL_SPLIT')],
    },
    {
      id: 'canalUnderpass', profile: 'street12', district: 'industrial', plan: underpass.plan,
      vertical: { startY: 0, segments: verticalDipOffset(underpass.planLen, -4.5, 0.095, 140, 560, 4) },
      tunnels: [{ startU: 104, endU: 194, archHeadroom: 6.4, tunnelTheme: 'masonry', accentA: 0xffc66e, accentB: 0xffa84c }],
    },
    {
      id: 'j7RejoinMain', profile: 'street12',
      profileKeys: [{ u: 0, profile: 'street12' }, { u: sp2JoinLen, profile: 'plaza17' }],
      district: 'waterfront', plan: m2Rejoin.plan, vertical: flat,
      barrierGaps: [gap(-1, sp2JoinLen, 'J7_CANAL_REJOIN'), gap(1, sp2JoinLen, 'J7_CANAL_REJOIN')],
    },
    {
      id: 'j6SplitBranch', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: sp2JoinLen, profile: 'canal14' }],
      district: 'waterfront', plan: overpass.bSplit.plan, vertical: flat,
      barrierGaps: [gap(-1, sp2JoinLen, 'J6_CANAL_SPLIT'), gap(1, sp2JoinLen, 'J6_CANAL_SPLIT')],
    },
    {
      id: 'canalOverpass', profile: 'market11',
      profileKeys: [
        { u: 0, profile: 'canal14' },
        { u: 28, profile: 'market11' },
        { u: overpass.body.planLen - 28, profile: 'market11' },
        { u: overpass.body.planLen, profile: 'canal14' },
      ],
      slabThickness: 1.0, district: 'waterfront', plan: overpass.body.plan,
      vertical: { startY: 0, segments: verticalDipOffset(overpass.body.planLen, 9.0, 0.105, 140, 560, 4) },
    },
    {
      id: 'j7RejoinBranch', profile: 'canal14',
      profileKeys: [{ u: 0, profile: 'canal14' }, { u: sp2JoinLen, profile: 'plaza17' }],
      district: 'waterfront', plan: overpass.bRej.plan, vertical: flat,
      barrierGaps: [gap(-1, sp2JoinLen, 'J7_CANAL_REJOIN'), gap(1, sp2JoinLen, 'J7_CANAL_REJOIN')],
    },
  );

  junctions.push(
    {
      id: 'J6_CANAL_SPLIT', y: 0, cornerRadius: 4,
      approaches: [
        { edgeId: 's3WarehouseLink', attach: 'end' },
        { edgeId: 'canalOverpass', attach: 'start' },
        { edgeId: 'canalUnderpass', attach: 'start' },
      ],
      connectors: [
        ...splitLanes('splitUnder', 's3WarehouseLink', 'canalUnderpass', 'j6SplitMain'),
        ...splitLanes('splitOver', 's3WarehouseLink', 'canalOverpass', 'j6SplitBranch', true),
      ],
    },
    {
      id: 'J7_CANAL_REJOIN', y: 0, cornerRadius: 4,
      approaches: [
        { edgeId: 's5DrawbridgeJump', attach: 'start' },
        { edgeId: 'canalUnderpass', attach: 'end' },
        { edgeId: 'canalOverpass', attach: 'end' },
      ],
      connectors: [
        ...splitLanes('rejoinUnder', 'canalUnderpass', 's5DrawbridgeJump', 'j7RejoinMain'),
        ...splitLanes('rejoinOver', 'canalOverpass', 's5DrawbridgeJump', 'j7RejoinBranch', true),
      ],
    },
  );

  const underpassCutout = buildTrenchCutout(m2Split.end, underpassSteps, 5, 5, 8.0, 8.0);
  return { J7, underpassCutout };
}

function buildS5S6(edges: NetworkEdgeDefinition[], junctions: JunctionDefinition[], J7: Cursor, c0: Cursor): XZ[] {
  // S5: Drawbridge Straight & Canal Hop (416 m heading +140° SW)
  const s5Len = 416;
  const s5 = chainPlan(J7, [{ kind: 'line', len: s5Len }]);
  const s5Lead = 36, climbG = 0.058, climbSagR = 180, climbCrestR = 560, deckY = 4.55;
  const cL1 = climbSagR * climbG, cL2 = climbCrestR * climbG;
  const cMid = (deckY - 0.5 * climbG * (cL1 + cL2)) / climbG;
  const deckStartD = s5Lead + cL1 + cMid + cL2;

  const lipG = 0.071, descG = 0.085, lipSagR = 140, lipLen = 7.5, jumpCrestR = 23, crestD = 205;
  const lipSagLen = lipSagR * lipG;
  const crestLen = jumpCrestR * (lipG + descG);
  const flatDeckLen = crestD - deckStartD - lipSagLen - lipLen;
  if (flatDeckLen < 2) throw new Error(`Invalid S5 drawbridge flatDeckLen=${flatDeckLen.toFixed(2)}`);

  const crestEndY = deckY + 0.5 * lipG * lipSagLen + lipG * lipLen + 0.5 * (lipG - descG) * crestLen;
  const landSagR = 280;
  const landSagLen = landSagR * descG;
  const descLen = (crestEndY - 0.5 * descG * landSagLen) / descG;
  const s5VertSegs: VerticalSegment[] = [
    { kind: 'grade', length: s5Lead, grade: 0 },
    { kind: 'curve', radius: climbSagR, fromGrade: 0, toGrade: climbG },
    { kind: 'grade', length: cMid, grade: climbG },
    { kind: 'curve', radius: climbCrestR, fromGrade: climbG, toGrade: 0 },
    { kind: 'grade', length: flatDeckLen, grade: 0 },
    { kind: 'curve', radius: lipSagR, fromGrade: 0, toGrade: lipG },
    { kind: 'grade', length: lipLen, grade: lipG },
    { kind: 'curve', radius: jumpCrestR, fromGrade: lipG, toGrade: -descG },
    { kind: 'grade', length: descLen, grade: -descG },
    { kind: 'curve', radius: landSagR, fromGrade: -descG, toGrade: 0 },
  ];
  const s5Used = s5VertSegs.reduce(
    (acc, seg) => acc + (seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade)),
    0,
  );
  s5VertSegs.push({ kind: 'grade', length: s5Len - s5Used, grade: 0 });
  let s5CrestU = 0;
  for (let i = 0; i < 7; i++) {
    const seg = s5VertSegs[i];
    s5CrestU += seg.kind === 'grade' ? seg.length : seg.radius * Math.abs(seg.toGrade - seg.fromGrade);
  }

  edges.push({
    id: 's5DrawbridgeJump',
    profile: 'plaza17',
    profileKeys: [
      { u: 0, profile: 'plaza17' },
      { u: 30, profile: 'plaza17' },
      { u: 55, profile: 'street12' },
      { u: 230, profile: 'street12' },
      { u: 265, profile: 'plaza17' },
      { u: s5Len, profile: 'plaza17' },
    ],
    slabThickness: 1.0,
    district: 'waterfront',
    surfaceOverlay: 'cobble',
    plan: s5.plan,
    vertical: { startY: 0, segments: s5VertSegs },
    jumps: [{ startU: s5CrestU - 0.5, endU: s5CrestU + crestLen + 0.5 }],
  });

  // S6a: Tram Depot Hairpin (R = 30 m, -160° L, 19.0 m apron)
  const s6a = chainPlan(s5.end, [
    { kind: 'line', len: 14 },
    { kind: 'arc', radius: 30, dPsi: -160 * DEG },
    { kind: 'line', len: 12 },
  ]);
  edges.push({
    id: 's6DepotHairpin',
    profile: 'plaza17',
    profileKeys: [
      { u: 0, profile: 'plaza17' },
      { u: 14, profile: 'depotHairpin19' },
      { u: s6a.planLen - 12, profile: 'depotHairpin19' },
      { u: s6a.planLen, profile: 'plaza17' },
    ],
    district: 'commercial',
    plan: s6a.plan,
    vertical: flat,
  });

  // S6b: Return via J8 Crossroads (2 blockedArms: portGate + bollards), R = 62 m (-70° L) & Sunken Canal Quay under S5
  const R6 = 62;
  const targetPsi = Math.round((s6a.end.psi - c0.psi) / (2 * Math.PI)) * 2 * Math.PI + c0.psi;
  const delta6 = targetPsi - s6a.end.psi;
  const sign6 = delta6 >= 0 ? 1 : -1;
  const a06 = s6a.end.psi - sign6 * (Math.PI / 2);
  const a16 = a06 + delta6;
  const arcDx = R6 * (Math.cos(a16) - Math.cos(a06));
  const arcDz = R6 * (Math.sin(a16) - Math.sin(a06));
  const d1 = (-s6a.end.x - arcDx) / Math.cos(s6a.end.psi);
  const d2 = s6a.end.z + d1 * Math.sin(s6a.end.psi) + arcDz;
  const j8BoxLen = 30, j8Lead = 24;
  const j8Tail = d1 - j8Lead - j8BoxLen;
  if (j8Tail < 10 || d2 < 185) {
    throw new Error(`Invalid S6 closure geometry: d1=${d1.toFixed(2)}, j8Tail=${j8Tail.toFixed(2)}, d2=${d2.toFixed(2)}`);
  }

  const s6PreJ8 = chainPlan(s6a.end, [{ kind: 'line', len: j8Lead }]);
  const j8Via = chainPlan(s6PreJ8.end, [{ kind: 'line', len: j8BoxLen }]);
  const s6ReturnSteps: PlanStep[] = [
    { kind: 'line', len: j8Tail },
    { kind: 'arc', radius: R6, dPsi: delta6 },
    { kind: 'line', len: d2 },
  ];
  const s6Return = chainPlan(j8Via.end, s6ReturnSteps);

  const s6StraightStartU = j8Tail + R6 * Math.abs(delta6);
  const s6DipStartFlat = s6StraightStartU + 8;
  const s6DipEndFlat = 12;

  edges.push(
    {
      id: 's6PreJ8', profile: 'plaza17',
      profileKeys: [{ u: 0, profile: 'plaza17' }, { u: s6PreJ8.planLen, profile: 'canal14' }],
      district: 'commercial', plan: s6PreJ8.plan, vertical: flat,
    },
    {
      id: 'j8Thru', profile: 'canal14', district: 'commercial', plan: j8Via.plan, vertical: flat,
      barrierGaps: [gap(-1, j8BoxLen, 'J8'), gap(1, j8BoxLen, 'J8')],
    },
    {
      id: 's6CanalReturn',
      profile: 'canal14',
      profileKeys: [
        { u: 0, profile: 'canal14' },
        { u: s6Return.planLen - 45, profile: 'canal14' },
        { u: s6Return.planLen, profile: 'tramBlvd4' },
      ],
      district: 'downtown',
      plan: s6Return.plan,
      vertical: { startY: 0, segments: verticalDipOffset(s6Return.planLen, -4.0, 0.095, 140, 560, s6DipStartFlat, s6DipEndFlat) },
    },
  );

  const j8Tx = Math.cos(s6a.end.psi), j8Tz = Math.sin(s6a.end.psi);
  const j8Rx = -j8Tz, j8Rz = j8Tx;
  const j8Mx = s6PreJ8.end.x + j8Tx * (j8BoxLen * 0.5);
  const j8Mz = s6PreJ8.end.z + j8Tz * (j8BoxLen * 0.5);
  const j8ArmOff = 15.0;

  junctions.push({
    id: 'J8', y: 0, cornerRadius: 7.6,
    approaches: [{ edgeId: 's6PreJ8', attach: 'end' }, { edgeId: 's6CanalReturn', attach: 'start' }],
    blockedArms: [
      arm('J8-L', [j8Mx - j8Rx * j8ArmOff, j8Mz - j8Rz * j8ArmOff], [-j8Rx, -j8Rz], 14.8, 56, 'portGate'),
      arm('J8-R', [j8Mx + j8Rx * j8ArmOff, j8Mz + j8Rz * j8ArmOff], [j8Rx, j8Rz], 14.8, 52, 'bollards'),
    ],
    connectors: throughLanes('J8', 's6PreJ8', 'j8Thru', 's6CanalReturn'),
  });

  return buildTrenchCutout(j8Via.end, s6ReturnSteps, s6DipStartFlat + 4, s6DipEndFlat + 4, 9.2, 9.2);
}

function buildSakuragiCanalTrack(): NetworkRouteDefinition {
  const edges: NetworkEdgeDefinition[] = [];
  const junctions: JunctionDefinition[] = [];
  const c0: Cursor = { x: 0, z: 0, psi: -Math.PI / 2 };

  const J3 = buildS0S1(edges, junctions, c0);
  const J6 = buildS2S3(edges, junctions, J3);
  const { J7, underpassCutout } = buildS4(edges, junctions, J6);
  const s6Cutout = buildS5S6(edges, junctions, J7, c0);

  return {
    startS: 100,
    profiles: PROFILES,
    visualOnlyStructures: true,
    presentation: 'city',
    cityDecorator: 'sakuragi-canal',
    edges,
    route: [
      { edgeId: 's0TramAve', direction: 1 },
      { edgeId: 'j1Turn', direction: 1 },
      { edgeId: 's1OldTownEast', direction: 1 },
      { edgeId: 'j2Turn', direction: 1 },
      { edgeId: 's1MarketApproach', direction: 1 },
      { edgeId: 'j3SplitMain', direction: 1 },
      { edgeId: 'marketArcade', direction: 1 },
      { edgeId: 'j4RejoinMain', direction: 1 },
      { edgeId: 's3WarehouseIn', direction: 1 },
      { edgeId: 'j5Thru', direction: 1 },
      { edgeId: 's3WarehouseLink', direction: 1 },
      { edgeId: 'j6SplitMain', direction: 1 },
      { edgeId: 'canalUnderpass', direction: 1 },
      { edgeId: 'j7RejoinMain', direction: 1 },
      { edgeId: 's5DrawbridgeJump', direction: 1 },
      { edgeId: 's6DepotHairpin', direction: 1 },
      { edgeId: 's6PreJ8', direction: 1 },
      { edgeId: 'j8Thru', direction: 1 },
      { edgeId: 's6CanalReturn', direction: 1 },
    ],
    junctions,
    legalSplits: [
      {
        id: 'marketSplit',
        splitJunctionId: 'J3_MARKET_SPLIT',
        rejoinJunctionId: 'J4_MARKET_REJOIN',
        mainEdgeIds: ['j3SplitMain', 'marketArcade', 'j4RejoinMain'],
        branchEdgeIds: ['j3SplitBranch', 'canalEmbankment', 'j4RejoinBranch'],
      },
      {
        id: 'canalSplit',
        splitJunctionId: 'J6_CANAL_SPLIT',
        rejoinJunctionId: 'J7_CANAL_REJOIN',
        mainEdgeIds: ['j6SplitMain', 'canalUnderpass', 'j7RejoinMain'],
        branchEdgeIds: ['j6SplitBranch', 'canalOverpass', 'j7RejoinBranch'],
      },
    ],
    groundCutouts: [underpassCutout, s6Cutout],
    guessedGantries: false,
    sakuragiArea: {
      skylineBand: { minX: -280, maxX: 540, minZ: -800, maxZ: 420, minH: 26, maxH: 52 },
      suppressRects: [
        { id: 's0-tram-ave', minX: -30, maxX: 30, minZ: -225, maxZ: 20 },
        { id: 's2-market-split', minX: 140, maxX: 310, minZ: -620, maxZ: -340 },
        { id: 's4-canal-split', minX: 130, maxX: 430, minZ: -340, maxZ: -10 },
        { id: 's5-drawbridge', minX: -165, maxX: 180, minZ: -35, maxZ: 255 },
        { id: 's6-tram-depot', minX: -225, maxX: -75, minZ: 195, maxZ: 340 },
      ],
      heightCaps: [
        { id: 'old-town-scale', minX: -35, maxX: 250, minZ: -410, maxZ: -190, maxH: 18 },
        { id: 'canal-corridor', minX: -195, maxX: 430, minZ: -340, maxZ: 315, maxH: 20 },
      ],
    },
  };
}

export const SAKURAGI_CANAL_TRACK: NetworkRouteDefinition = buildSakuragiCanalTrack();
