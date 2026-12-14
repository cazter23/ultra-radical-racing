// Shinkai Bay Circuit (`c1-shinkai-bay`): the first real city circuit (C1b). Node-safe, plain data.
// Layout, heights and radii follow docs/tracks/city-circuit-1/CONCEPT.md; scripts/plan-city-circuit.mjs
// imports this definition (single source of truth), validates it and regenerates plan.svg.
//
// Coordinates: Y up, North = -Z, East = +X. Plan arcs are `center + radius * (cos a, sin a)` in (x, z).
//
// Junction pattern (see junctionTrackDef.ts for the minimal fixture):
// - Every junction approach ends or starts at a mouth on the flat y = 0 plane.
// - The race passes each junction on a short `via` edge (a race edge in route[]) that lies inside the
//   junction patch. The via edge keeps its barrier on the inside of the turn and opens the other side
//   with a `barrierGap`; the patch's kerb-return corners carry the walls there.
// - J1 and J3 patches hold the whole 90° turn. J2, J5 and J6 hold the first 45–53° of the turn and the
//   outgoing edge starts mid-arc, so the patch stays star-shaped from its centroid (routeValidator Rule 2).
// - J4 is a straight box on Station Approach where the midtownBranch shortcut merges in from the west.
import type {
  AuthoredLandmark, AuthoredOverhead, BlockedSideStreet, JunctionDefinition, LaneConnector,
  NetworkEdgeDefinition, NetworkRouteDefinition, RoadProfile, WaterfrontDefinition,
} from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

// Forward lane ids persist around the loop: `fwd1` / `fwd2` are the two right-hand forward lanes on
// every profile, so civilian lane chains (0012 §7) carry across every profile key and seam. Extra
// forward lanes that exist only on some roads (the boulevard's left pair, the highway's fast lane)
// use their own ids and get no civilians.
const PROFILES: Record<string, RoadProfile> = {
  /** 16.0 m Start/Finish boulevard: 4 one-way lanes. */
  boulevard4: {
    leftWidth: 8.0, rightWidth: 8.0, bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'l2', centre: -2.0, direction: 1 },
      { id: 'fwd1', centre: 2.0, direction: 1 },
      { id: 'fwd2', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4), rightBarrier: barrier(8.4),
  },
  /** 15.0 m two-way avenue: 2 oncoming + 2 forward. */
  avenue4: {
    leftWidth: 7.5, rightWidth: 7.5, bank: 0,
    lanes: [
      { id: 'on1', centre: -5.625, direction: -1 },
      { id: 'on2', centre: -1.875, direction: -1 },
      { id: 'fwd1', centre: 1.875, direction: 1 },
      { id: 'fwd2', centre: 5.625, direction: 1 },
    ],
    leftBarrier: barrier(-7.9), rightBarrier: barrier(7.9),
  },
  /** 12.0 m two-way street: 1 oncoming + 2 forward (decision 0010 'market'). */
  street3: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'on1', centre: -4.0, direction: -1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /**
   * 14.0 m Akiba street around the tight J2 / J3 corners (CONCEPT §4 lever: "widen to ±7.0 m"). On ±6 m the
   * AI's inside-corner margin leaves two cars side by side less than its 3.5 m side clearance, and a
   * pair level on `s` yields to each other to a standstill.
   */
  street3w: {
    leftWidth: 7.0, rightWidth: 7.0, bank: 0,
    lanes: [
      { id: 'on1', centre: -4.5, direction: -1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.5, direction: 1 },
    ],
    leftBarrier: barrier(-7.4), rightBarrier: barrier(7.4),
  },
  /** 12.0 m one-way expressway on-ramp: 2 lanes. */
  ramp2: {
    leftWidth: 6.0, rightWidth: 6.0, bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.0, direction: 1 },
      { id: 'fwd2', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4), rightBarrier: barrier(6.4),
  },
  /**
   * avenue4's two forward lanes alone, where rampApproach drops the oncoming lanes. They keep their
   * avenue4 centres, then taper across to ramp2's, so a lane never jumps sideways at the drop.
   */
  ramp2w: {
    leftWidth: 7.5, rightWidth: 7.5, bank: 0,
    lanes: [
      { id: 'fwd1', centre: 1.875, direction: 1 },
      { id: 'fwd2', centre: 5.625, direction: 1 },
    ],
    leftBarrier: barrier(-7.9), rightBarrier: barrier(7.9),
  },
  /** 13.0 m one-way elevated highway and tunnel: 3 lanes (civilians keep to the right two). */
  highway3: {
    leftWidth: 6.5, rightWidth: 6.5, bank: 0,
    lanes: [
      { id: 'h1', centre: -4.2, direction: 1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.2, direction: 1 },
    ],
    leftBarrier: barrier(-6.9), rightBarrier: barrier(6.9),
  },
  /** 19.0 m waterfront hairpin apron: 2 + 2 wide lanes. */
  hairpin4: {
    leftWidth: 9.5, rightWidth: 9.5, bank: 0,
    lanes: [
      { id: 'on1', centre: -7.125, direction: -1 },
      { id: 'on2', centre: -2.375, direction: -1 },
      { id: 'fwd1', centre: 2.375, direction: 1 },
      { id: 'fwd2', centre: 7.125, direction: 1 },
    ],
    leftBarrier: barrier(-9.9), rightBarrier: barrier(9.9),
  },
};

// ---- Vertical profiles (exact closure: y = 0 -> 9 m on the ramp, 9 -> 10.52 -> 0 m over the jump) ----
const RAMP_SAG_LEN = 350 * 0.065;
const RAMP_CREST_LEN = 500 * 0.065;
const RAMP_GRADE_DY = 9.0 - 0.5 * 0.065 * RAMP_SAG_LEN - 0.5 * 0.065 * RAMP_CREST_LEN;
const RAMP_GRADE_LEN = RAMP_GRADE_DY / 0.065;
const RAMP_LEAD_LEN = 180.0 - RAMP_SAG_LEN - RAMP_GRADE_LEN - RAMP_CREST_LEN;

const JUMP_LEAD = 20.0;
const JUMP_SAG1_LEN = 200 * 0.08;
const JUMP_UP_LEN = 10.0;
const JUMP_CREST_LEN = 24 * (0.08 + 0.09);
const JUMP_SAG2_LEN = 350 * 0.09;
const JUMP_DOWN_DY = 9.0 + 0.5 * 0.08 * JUMP_SAG1_LEN + 0.08 * JUMP_UP_LEN
  + 0.5 * (0.08 - 0.09) * JUMP_CREST_LEN - 0.5 * 0.09 * JUMP_SAG2_LEN;
const JUMP_DOWN_LEN = JUMP_DOWN_DY / 0.09;
const JUMP_RUNOUT = 350.0 - (JUMP_LEAD + JUMP_SAG1_LEN + JUMP_UP_LEN + JUMP_CREST_LEN + JUMP_DOWN_LEN + JUMP_SAG2_LEN);

// ---- Radii (CONCEPT §2) and the junction split angles ----
export const SHINKAI_RADII = {
  civic: 36, akiba: 36, metro: 38, station: 48, rampApproach: 70, sweeper: 100, hairpin: 40, waterfront: 42,
} as const;
const R = SHINKAI_RADII;
const DEG = Math.PI / 180;
/** Share of the J2 left turn held by the J2 patch (the rest belongs to akibaNorth). */
const J2_VIA_SWEEP = 53 * DEG;
/** Share of the J5 and J6 turns held by their patches. */
const J56_VIA_SWEEP = 45 * DEG;

const CIVIC_ARC = (Math.PI / 2) * R.civic;
const J2_ARC = J2_VIA_SWEEP * R.akiba;
const METRO_ARC = (Math.PI / 2) * R.metro;
const J4_BOX = 31; // 2 × (7.9 barrier + 7.6 kerb return)
const J4_LEAD = 20.5; // straight run from the J4 box to the R = 70 sweeper
const RAMP_APP_LEN = J4_LEAD + (Math.PI / 2) * R.rampApproach;
const J56_ARC = J56_VIA_SWEEP * R.waterfront;
const BAYVIEW_LEN = (Math.PI / 2 - J56_VIA_SWEEP) * R.waterfront + 66;
const BRANCH_START_X = 236;
const BRANCH_END_X = 412.5;
const BRANCH_LEN = BRANCH_END_X - BRANCH_START_X;

const flat = { startY: 0, segments: [] } as const;
const deck = { startY: 9.0, segments: [] } as const;
const gap = (side: 1 | -1, length: number, junctionId: string) => ({ side, startU: 0, endU: length, junctionId });

const EDGES: NetworkEdgeDefinition[] = [
  {
    id: 'shinkaiBlvd', district: 'downtown', profile: 'boulevard4', vertical: flat,
    plan: [{ kind: 'line', from: [0, 200], to: [0, -110] }],
    profileKeys: [{ u: 0, profile: 'boulevard4' }, { u: 270, profile: 'boulevard4' }, { u: 310, profile: 'avenue4' }],
  },
  {
    // J1 via: 90° right, R = 36. Outer (left) side opens onto the J1 patch and its blocked N/W arms.
    id: 'civicTurn', district: 'downtown', profile: 'avenue4', vertical: flat,
    plan: [{ kind: 'arc', center: [36, -110], radius: R.civic, startAngle: Math.PI, sweep: Math.PI / 2 }],
    barrierGaps: [gap(-1, CIVIC_ARC, 'J1')],
  },
  {
    id: 'akibaWest', district: 'commercial', profile: 'street3', vertical: flat,
    plan: [{ kind: 'line', from: [36, -146], to: [186, -146] }],
    profileKeys: [
      { u: 0, profile: 'avenue4' }, { u: 40, profile: 'street3' }, { u: 90, profile: 'street3' }, { u: 130, profile: 'street3w' },
    ],
  },
  {
    // J2 via: first 53° of the 90° left, R = 36. Outer (right) side opens to the midtownBranch fork.
    id: 'j2Turn', district: 'commercial', profile: 'street3w', vertical: flat,
    plan: [{ kind: 'arc', center: [186, -182], radius: R.akiba, startAngle: Math.PI / 2, sweep: -J2_VIA_SWEEP }],
    barrierGaps: [gap(1, J2_ARC, 'J2')],
  },
  {
    id: 'akibaNorth', district: 'commercial', profile: 'street3w', vertical: flat,
    plan: [
      { kind: 'arc', center: [186, -182], radius: R.akiba, startAngle: Math.PI / 2 - J2_VIA_SWEEP, sweep: -(Math.PI / 2 - J2_VIA_SWEEP) },
      { kind: 'line', from: [222, -182], to: [222, -282] },
    ],
  },
  {
    // J3 via: 90° right, R = 38. Outer (left) side opens onto the blocked N/W arms.
    id: 'j3Turn', district: 'commercial', profile: 'street3w', vertical: flat,
    plan: [{ kind: 'arc', center: [260, -282], radius: R.metro, startAngle: Math.PI, sweep: Math.PI / 2 }],
    barrierGaps: [gap(-1, METRO_ARC, 'J3')],
  },
  {
    id: 'metroNorth', district: 'commercial', profile: 'street3', vertical: flat,
    plan: [{ kind: 'line', from: [260, -320], to: [380, -320] }],
    profileKeys: [
      { u: 0, profile: 'street3w' }, { u: 20, profile: 'street3w' }, { u: 50, profile: 'street3' },
      { u: 70, profile: 'street3' }, { u: 120, profile: 'avenue4' },
    ],
  },
  {
    id: 'stationSouth', district: 'commercial', profile: 'avenue4', vertical: flat,
    plan: [
      { kind: 'arc', center: [380, -272], radius: R.station, startAngle: -Math.PI / 2, sweep: Math.PI / 2 },
      { kind: 'line', from: [428, -272], to: [428, -110 - J4_LEAD - J4_BOX] },
    ],
  },
  {
    // J4 via: straight box; midtownBranch merges from the west, the east arm is blocked.
    id: 'j4Thru', district: 'downtown', profile: 'avenue4', vertical: flat,
    plan: [{ kind: 'line', from: [428, -110 - J4_LEAD - J4_BOX], to: [428, -110 - J4_LEAD] }],
    barrierGaps: [gap(1, J4_BOX, 'J4'), gap(-1, J4_BOX, 'J4')],
  },
  {
    id: 'rampApproach', district: 'downtown', profile: 'ramp2', vertical: flat,
    plan: [
      { kind: 'line', from: [428, -110 - J4_LEAD], to: [428, -110] },
      { kind: 'arc', center: [358, -110], radius: R.rampApproach, startAngle: 0, sweep: Math.PI / 2 },
    ],
    profileKeys: [
      { u: 0, profile: 'avenue4' }, { u: J4_LEAD + 30, profile: 'avenue4' },
      { u: J4_LEAD + 31, profile: 'ramp2w' }, { u: J4_LEAD + 50, profile: 'ramp2w' }, { u: RAMP_APP_LEN, profile: 'ramp2' },
    ],
  },
  {
    id: 'shutoRamp', district: 'downtown', profile: 'ramp2', slabThickness: 1.2,
    plan: [{ kind: 'line', from: [358, -40], to: [178, -40] }],
    profileKeys: [{ u: 0, profile: 'ramp2' }, { u: 140, profile: 'ramp2' }, { u: 180, profile: 'highway3' }],
    vertical: {
      startY: 0,
      segments: [
        { kind: 'grade', length: RAMP_LEAD_LEN, grade: 0 },
        { kind: 'curve', radius: 350, fromGrade: 0, toGrade: 0.065 },
        { kind: 'grade', length: RAMP_GRADE_LEN, grade: 0.065 },
        { kind: 'curve', radius: 500, fromGrade: 0.065, toGrade: 0 },
      ],
    },
  },
  {
    id: 'bayTunnel', district: 'downtown', profile: 'highway3', vertical: deck, slabThickness: 1.2,
    plan: [{ kind: 'line', from: [178, -40], to: [38, -40] }],
    tunnels: [{ startU: 10, endU: 130 }],
  },
  {
    id: 'shinkaiOverpass', district: 'downtown', profile: 'highway3', vertical: deck, slabThickness: 1.2,
    plan: [{ kind: 'line', from: [38, -40], to: [-132, -40] }],
    visualBarrierStyle: 'soundwall',
    piers: [
      { x: 14, z: -40, radius: 1.2 },
      { x: -14, z: -40, radius: 1.2 },
      { x: -56, z: -40, radius: 1.2 },
      { x: -98, z: -40, radius: 1.2 },
    ],
  },
  {
    id: 'skywaySweeper', district: 'industrial', profile: 'highway3', vertical: deck, slabThickness: 1.2,
    plan: [{ kind: 'arc', center: [-132, 60], radius: R.sweeper, startAngle: -Math.PI / 2, sweep: -Math.PI / 2 }],
    visualBarrierStyle: 'soundwall',
  },
  {
    id: 'harbourJump', district: 'industrial', profile: 'highway3',
    plan: [{ kind: 'line', from: [-232, 60], to: [-232, 410] }],
    profileKeys: [{ u: 0, profile: 'highway3' }, { u: 290, profile: 'highway3' }, { u: 350, profile: 'hairpin4' }],
    vertical: {
      startY: 9.0,
      segments: [
        { kind: 'grade', length: JUMP_LEAD, grade: 0 },
        { kind: 'curve', radius: 200, fromGrade: 0, toGrade: 0.08 },
        { kind: 'grade', length: JUMP_UP_LEN, grade: 0.08 },
        { kind: 'curve', radius: 24, fromGrade: 0.08, toGrade: -0.09 },
        { kind: 'grade', length: JUMP_DOWN_LEN, grade: -0.09 },
        { kind: 'curve', radius: 350, fromGrade: -0.09, toGrade: 0 },
        { kind: 'grade', length: JUMP_RUNOUT, grade: 0 },
      ],
    },
    jumps: [{ startU: 30, endU: 60 }],
    // Crest, flight and landing apron stay free of traffic (CONCEPT §6, decided).
    noTrafficSpawn: [{ startU: 20, endU: 300 }],
  },
  {
    id: 'pierHairpin', district: 'waterfront', profile: 'hairpin4', vertical: flat,
    plan: [{ kind: 'arc', center: [-192, 410], radius: R.hairpin, startAngle: Math.PI, sweep: -Math.PI }],
  },
  {
    id: 'dockExit', district: 'industrial', profile: 'avenue4', vertical: flat,
    plan: [{ kind: 'line', from: [-152, 410], to: [-152, 350] }],
    profileKeys: [{ u: 0, profile: 'hairpin4' }, { u: 45, profile: 'avenue4' }],
  },
  {
    // J5 via: first 45° of the 90° right, R = 42. Outer (left) side opens onto the blocked port gate.
    id: 'j5Turn', district: 'waterfront', profile: 'avenue4', vertical: flat,
    plan: [{ kind: 'arc', center: [-110, 350], radius: R.waterfront, startAngle: Math.PI, sweep: J56_VIA_SWEEP }],
    barrierGaps: [gap(-1, J56_ARC, 'J5')],
  },
  {
    id: 'waterfrontS', district: 'waterfront', profile: 'avenue4', vertical: flat,
    plan: [
      { kind: 'arc', center: [-110, 350], radius: R.waterfront, startAngle: Math.PI + J56_VIA_SWEEP, sweep: Math.PI / 2 - J56_VIA_SWEEP },
      { kind: 'line', from: [-110, 308], to: [-42, 308] },
    ],
  },
  {
    // J6 via: first 45° of the 90° left, R = 42. Outer (right) side opens onto the blocked coastal road.
    id: 'j6Turn', district: 'waterfront', profile: 'avenue4', vertical: flat,
    plan: [{ kind: 'arc', center: [-42, 266], radius: R.waterfront, startAngle: Math.PI / 2, sweep: -J56_VIA_SWEEP }],
    barrierGaps: [gap(1, J56_ARC, 'J6')],
  },
  {
    id: 'bayviewReturn', district: 'waterfront', profile: 'avenue4', vertical: flat,
    plan: [
      { kind: 'arc', center: [-42, 266], radius: R.waterfront, startAngle: Math.PI / 2 - J56_VIA_SWEEP, sweep: -(Math.PI / 2 - J56_VIA_SWEEP) },
      { kind: 'line', from: [0, 266], to: [0, 200] },
    ],
    profileKeys: [{ u: 0, profile: 'avenue4' }, { u: BAYVIEW_LEN - 40, profile: 'avenue4' }, { u: BAYVIEW_LEN, profile: 'boulevard4' }],
  },
  {
    // Off-route T6 branch J2 -> J4, tagged as a possible shortcut. Strict checkpoints by default (0010):
    // a car that takes it holds its lap at akibaNorth and gets the WRONG WAY warning (race.ts).
    id: 'midtownBranch', district: 'commercial', profile: 'street3', vertical: flat,
    plan: [{ kind: 'line', from: [BRANCH_START_X, -146], to: [BRANCH_END_X, -146] }],
    profileKeys: [
      { u: 0, profile: 'street3w' }, { u: 20, profile: 'street3w' }, { u: 50, profile: 'street3' },
      { u: 120, profile: 'street3' }, { u: BRANCH_LEN, profile: 'avenue4' },
    ],
    shortcut: { rejoinsAt: 'rampApproach' },
  },
];

/** Race edges in driving order. */
const ROUTE_EDGE_IDS = [
  'shinkaiBlvd', 'civicTurn', 'akibaWest', 'j2Turn', 'akibaNorth', 'j3Turn', 'metroNorth', 'stationSouth',
  'j4Thru', 'rampApproach', 'shutoRamp', 'bayTunnel', 'shinkaiOverpass', 'skywaySweeper', 'harbourJump',
  'pierHairpin', 'dockExit', 'j5Turn', 'waterfrontS', 'j6Turn', 'bayviewReturn',
] as const;

/** The two forward lanes of a race approach, passed through `via` onto the same lanes of `to`. */
function throughLanes(junction: string, from: string, via: string, to: string): LaneConnector[] {
  return ['fwd1', 'fwd2'].map(lane => ({
    id: `${junction.toLowerCase()}-thru-${lane}`, fromEdgeId: from, fromLaneId: lane, toEdgeId: to, toLaneId: lane, viaEdgeId: via,
  }));
}

function arm(id: string, origin: readonly [number, number], dirXZ: readonly [number, number], width: number,
  visualLength: number, blockerStyle: BlockedSideStreet['blockerStyle']): BlockedSideStreet {
  return { id, origin: [origin[0], 0, origin[1]], dirXZ, width, visualLength, barricadeSetback: 2.5, blockerStyle };
}

/** Kerb return between the two blocked arms of J1 / J3 (their far corner). */
const J1_ARM_KERB = 6;
const J3_ARM_KERB = 8;

const JUNCTIONS: JunctionDefinition[] = [
  {
    id: 'J1', y: 0, cornerRadius: 8,
    approaches: [
      { edgeId: 'shinkaiBlvd', attach: 'end' },
      { edgeId: 'akibaWest', attach: 'start' },
    ],
    blockedArms: [
      arm('J1-N', [0, -146 - 7.9 - J1_ARM_KERB], [0, -1], 15.8, 60, 'roadworks'),
      arm('J1-W', [-7.9 - J1_ARM_KERB, -146], [-1, 0], 15.8, 50, 'bollards'),
    ],
    connectors: throughLanes('J1', 'shinkaiBlvd', 'civicTurn', 'akibaWest'),
  },
  {
    id: 'J2', y: 0,
    approaches: [
      { edgeId: 'akibaWest', attach: 'end' },
      { edgeId: 'akibaNorth', attach: 'start' },
      { edgeId: 'midtownBranch', attach: 'start' },
    ],
    connectors: [
      ...throughLanes('J2', 'akibaWest', 'j2Turn', 'akibaNorth'),
      ...([['fwd1', 0], ['fwd2', 4.5]] as const).map(([lane, lat]): LaneConnector => ({
        id: `j2-fork-${lane}`, fromEdgeId: 'akibaWest', fromLaneId: lane, toEdgeId: 'midtownBranch', toLaneId: lane, offRoute: true,
        plan: [{ kind: 'line', from: [186, -146 + lat], to: [BRANCH_START_X, -146 + lat] }],
      })),
    ],
  },
  {
    id: 'J3', y: 0, cornerRadius: 8,
    approaches: [
      { edgeId: 'akibaNorth', attach: 'end' },
      { edgeId: 'metroNorth', attach: 'start' },
    ],
    blockedArms: [
      arm('J3-N', [222, -320 - 7.4 - J3_ARM_KERB], [0, -1], 14.8, 60, 'truck'),
      arm('J3-W', [222 - 7.4 - J3_ARM_KERB, -320], [-1, 0], 14.8, 55, 'bollards'),
    ],
    connectors: throughLanes('J3', 'akibaNorth', 'j3Turn', 'metroNorth'),
  },
  {
    id: 'J4', y: 0, cornerRadius: 7.6,
    approaches: [
      { edgeId: 'stationSouth', attach: 'end' },
      { edgeId: 'rampApproach', attach: 'start' },
      { edgeId: 'midtownBranch', attach: 'end' },
    ],
    blockedArms: [
      // The CONCEPT's "J4-S" (blocked straight-on street): the race itself now runs south out of the
      // box, so the blocked continuation is the east arm across from the merging branch.
      arm('J4-E', [428 + 7.9 + 7.6, -146], [1, 0], 15.8, 55, 'roadworks'),
    ],
    connectors: [
      ...throughLanes('J4', 'stationSouth', 'j4Thru', 'rampApproach'),
      // Right-turn merges from the branch's forward lanes onto the same lanes heading south.
      ...([['fwd1', 1.875], ['fwd2', 5.625]] as const).map(([lane, lat]): LaneConnector => {
        const z0 = -146 + lat;
        const r = -110 - J4_LEAD - z0;
        return {
          id: `j4-merge-${lane}`, fromEdgeId: 'midtownBranch', fromLaneId: lane, toEdgeId: 'rampApproach', toLaneId: lane, offRoute: true,
          plan: [{ kind: 'arc', center: [BRANCH_END_X, z0 + r], radius: r, startAngle: -Math.PI / 2, sweep: Math.PI / 2 }],
        };
      }),
    ],
  },
  {
    id: 'J5', y: 0,
    approaches: [
      { edgeId: 'dockExit', attach: 'end' },
      { edgeId: 'waterfrontS', attach: 'start' },
    ],
    blockedArms: [arm('J5-N', [-152, 308 - 7.9], [0, -1], 15.8, 60, 'portGate')],
    connectors: throughLanes('J5', 'dockExit', 'j5Turn', 'waterfrontS'),
  },
  {
    id: 'J6', y: 0,
    approaches: [
      { edgeId: 'waterfrontS', attach: 'end' },
      { edgeId: 'bayviewReturn', attach: 'start' },
    ],
    blockedArms: [arm('J6-E', [7.9, 308], [1, 0], 15.8, 55, 'bollards')],
    connectors: throughLanes('J6', 'waterfrontS', 'j6Turn', 'bayviewReturn'),
  },
];

/** Remaining hero landmarks, clear of roads, decks and blocked stubs. */
const LANDMARKS: AuthoredLandmark[] = [
  { kind: 'broadcastSpire', x: -78, z: -190 },
  { kind: 'helixTower', x: 330, z: -380 },
  { kind: 'expoDome', x: -192, z: 505 },
];

/** Decorative spans D1–D3 (yaw = travel direction of the street underneath). */
const OVERHEADS: AuthoredOverhead[] = [
  { kind: 'monorail', akiba: true, x: 112, z: -146, yaw: Math.PI / 2, leftPier: 12, rightPier: 12 },
  { kind: 'skybridge', akiba: true, x: 222, z: -232, yaw: Math.PI, leftPier: 13, rightPier: 13 },
  { kind: 'skytube', x: 0, z: 18, yaw: Math.PI, leftPier: 14, rightPier: 14 },
];

/**
 * Shinkai Bay: open sea south of the Waterfront Promenade and west of the Kuroshio Docks, out to the fog
 * (kept inside the 6 km ground square it is cut from), around the Pier 7 peninsula that carries the Expo
 * Dome. The seawall runs along the land edge; every road keeps at least 4 m to the water line.
 */
const SEA = 2300;
const WATERFRONT: WaterfrontDefinition = {
  water: [
    [-138, 352], [-131.2, 328.8], [-110, 320], [SEA, 320], [SEA, SEA],
    [-SEA, SEA], [-SEA, 470], [-255, 470], [-255, 548], [-138, 548],
  ],
  seawall: [
    [-700, 470], [-255, 470], [-255, 548], [-138, 548], [-138, 352], [-131.2, 328.8], [-110, 320], [700, 320],
  ],
};

export const SHINKAI_BAY_START_S = 120; // (0, 0, +80) on shinkaiBlvd; grid s = 76..106

export const SHINKAI_BAY_TRACK: NetworkRouteDefinition = {
  startS: SHINKAI_BAY_START_S,
  profiles: PROFILES,
  visualOnlyStructures: true,
  presentation: 'city',
  strictRaceArrows: true,
  junctionSignVariants: {
    J1: { primary: 4 },
    J2: { primary: 5, forkLeft: 5, forkRight: 12 },
    J3: { primary: 8 },
    J4: { primary: 9 },
    J5: { primary: 10 },
    J6: { primary: 11 },
  },
  edges: EDGES,
  route: ROUTE_EDGE_IDS.map(edgeId => ({ edgeId, direction: 1 as const })),
  junctions: JUNCTIONS,
  landmarks: LANDMARKS,
  overheads: OVERHEADS,
  reservedPlots: [[325, -206, 26.5], [108, -82, 27.5]],
  stationArea: {
    hall: [398, -246], terminal: [402, -181], plaza: [403, -117], store: [451, -246],
    offices: [
      [385, -342, 24, 16, Math.PI/2, 8], [416, -331, 23, 16, 1, 10],
      [441, -307, 21, 15, 0.52, 7], [451, -280, 22, 17, 0, 12],
      [450, -211, 22, 16, 0, 9], [450, -178, 16, 16, 0, 7],
      [372, -225, 27, 21, 0, 10], [371, -192, 25, 20, 0, 8],
    ],
  },
  skywayArea: {
    tunnel: 'bayTunnel', name: 'AORA BAY TUNNEL',
    corridor: {
      edges: ['shutoRamp', 'bayTunnel', 'shinkaiOverpass'],
      minDeckY: 5,
      bands: [
        { maxDist: 30, floors: [3, 6], maxAboveDeck: 12 },
        { maxDist: 60, floors: [6, 12] },
      ],
    },
    wings: [
      [307, -27.3, 15, 3.3, 4.8, 'VELUNE'], [273, -53, 19, 3.8, 5.3],
      [253, -27.3, 25, 3.4, 6.1, 'SORAVA'], [233, -53, 17, 3.7, 5.6],
      [212, -27.3, 21, 3.4, 6.8], [191, -53, 16, 3.6, 7, 'KIRUNO'],
      [108, -76, 36, 34, 7.5],
      [-46, -27.3, 17, 3.2, 8.6, 'MAVORA'], [-70, -53, 24, 3.5, 9.3],
      [-91, -27.3, 21, 3.3, 8.8], [-112, -53, 21, 3.6, 9.1, 'PONDEL'],
    ],
  },
  docksArea: {
    // Each column runs along +Z. Gaps between blocks are service aisles.
    blocks: [
      [-250, 72, 3, [3,4,5,5,4]], [-216, 70, 3, [4,5,4,5,5]],
      [-250, 138, 3, [5,5,4,5,4]], [-216, 136, 3, [5,4,5,5,3]],
      [-250, 204, 3, [3,4,4,2]], [-216, 202, 3, [4,3,2,4]],
      [-250, 264, 3, [3,2,4,3]], [-216, 268, 3, [2,4,3]],
      [-250, 324, 3, [2,3,2]], [-215, 328, 3, [3,2,2]],
      [-284, 92, 5, [3,5,4,3,5]], [-285, 210, 5, [4,3,2,4,3]],
      [-291, 372, 5, [3,4,5,3]], [-345, 365, 6, [2,4,3,5]],
    ],
    cranes: [
      [-267, 171, Math.PI/2, false],
      [-273, 451, 0, false], [-318, 451, 0, true],
      [-363, 451, 0, false], [-408, 451, 0, true],
    ],
    lots: [
      [-190, 103, 64, 24, -Math.PI/2, 4, 'warehouse'],
      [-190, 187, 68, 24, -Math.PI/2, 3, 'warehouse'],
      [-190, 275, 64, 24, -Math.PI/2, 3, 'warehouse'],
      [-188, 350, 32, 18, Math.PI, 3, 'office'],
      [-280, 305, 60, 24, Math.PI/2, 3, 'warehouse'],
      [-263, 400, 42, 16, Math.PI/2, 2, 'shed'],
      [-152, 216, 40, 20, 0, 2, 'shed'],
      [-322, 276, 60, 34, 0, 4, 'warehouse'],
    ],
    gate: [-152, 236], lighthouse: [-148, 530],
    fences: [[-245, 207, 270, Math.PI/2], [-219, 204, 268, Math.PI/2], [-177, 328, 27, 0]],
    towers: [[-256, 116], [-207, 183], [-256, 250], [-206, 316], [-310, 418]],
    quay: [[-421, 467, 14, 0], [-252, 544, 9, 0], [-141, 465, 5, -Math.PI/2]],
  },
  waterfrontArea: {
    lots: [
      [-125, 276, 21, 18, 0, 4, 'hotel'], [-102, 283, 22, 16, 0, 3, 'cafe'],
      [-77, 282, 24, 18, 0, 5, 'apartments'], [-50, 282, 25, 17, 0, 4, 'hotel'],
      [-30, 264, 20, 16, Math.PI/2, 3, 'cafe'], [27, 259, 32, 18, -Math.PI/2, 5, 'apartments'],
      [54, 279, 28, 17, 0, 4, 'hotel'], [86, 288, 24, 16, 0, 3, 'cafe'],
      [-99, 253, 28, 19, 0, 6, 'apartments'], [-72, 255, 23, 16, 0, 5, 'hotel'],
    ],
    runs: [[-109, 323.4, 9, 0], [-134.6, 377, 2, Math.PI/2]],
    wheel: [54, 352, -0.81, 38],
    marina: [-72, 340, 4],
    sails: [[-107, 372, 0.6], [-31, 364, -0.4], [8, 351, 0.8], [125, 363, -0.5]],
  },
  startArea: {
    lots: [
      [-24, 215, 27, 14, 15],
      [-26, 180, 30, 18, 18],
      [-31, 121, 36, 14, 19],
      [-31, 78, 36, 14, 25],
      [-24, 34, 19, 15, 28],
      [-23, 0, 22, 13, 24],
      [-24, -87, 28, 14, 32],
      [24, 215, 27, 14, 15],
      [26, 180, 30, 18, 18],
      [27, 142, 34, 19, 23],
      [27, 106, 30, 20, 30],
      [27, 65, 32, 20, 21],
      [24, 34, 19, 15, 28],
      [23, 0, 22, 13, 24],
      [24, -87, 28, 14, 32],
      [-27, -165, 23, 14, 18, true],
      [-22, -188, 20, 18, 31, true],
      [23, -182, 21, 24, 25, true],
      [-10, -246, 34, 31, 46, true],
      [-51, -259, 33, 34, 50, true],
      [-94, -238, 31, 32, 39, true],
    ],
    stand: [-16.6, 94], portal: [16, 86], square: [-22, -130],
    crossing: { z: -40, pierX: 14 },
    bridgeClearance: 9.725,
    skyline: { west: -500, east: 330, north: -835, south: 240, cluster: -125 },
    street: { halfWidth: 16, from: -110, to: 240, lampX: 12, treeX: 13, shelters: [34, 194] },
    meet: {
      gridZ: 94, flagger: [12.3, 91], booth: [-15, 55], truck: [-15, 138],
      tents: [[14.2, 69], [14.2, 112], [-14, 159]],
      cars: [[-14, 148], [14, 150], [-14, 131], [14, 134], [14, 119], [14, 96],
        [14, 76], [14, 62], [-14, 47], [14, 49], [-14, 22], [14, 23]],
      cabinets: [[12.4, 106], [-12.5, 143], [12.4, 55]], hero: [-51, -259],
      murals: [[-31,121,0], [-31,78,0], [-24,34,1], [27,142,0], [27,106,2], [27,65,1], [24,34,0]],
    },
    banners: { 26: 0, 58: 1, 90: 2, 102: 2, 122: 3, 154: 4 },
    rows: [
      { side: -1, lamps: [218, 186, 154, 122, 90, 58, 26, -6, -69, -99], trees: [-94, -78, -62, -14, 2, 50, 146, 162, 178, 210, 226] },
      { side: 1, lamps: [218, 186, 154, 122, 102, 58, 26, -6, -69, -99], trees: [-94, -78, -62, -14, 2, 50, 66, 114, 130, 146, 162, 178, 210, 226] },
    ],
  },
  shopVistas: { north: [222, -282], east: [186, -146], halfWidth: 36 },
  shopCorners: [
    { kind: 'billboard', x: 211, z: -124 },
    { kind: 'plaza', x: 200, z: -352 },
  ],
  waterfront: WATERFRONT,
};
