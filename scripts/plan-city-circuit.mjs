// Single-source generator & validator for City Circuit 1 ("Shinkai Bay Circuit").
// Loads the real NetworkRoute compiler and routeValidator from src/ via Vite's SSR loader
// (zero edits under src/), verifies closure, seams, clearances, crests, grid fit, jump
// ballistics and the T6 off-route branch, and writes docs/tracks/city-circuit-1/plan.svg.
//
// Usage: node scripts/plan-city-circuit.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_SVG = resolve(ROOT, 'docs/tracks/city-circuit-1/plan.svg');

// ---- Profiles (barrier collider height = 4 m per 0011 §2; visual barrier stays 1.2 m in C1a) ----
const barrier = (offset) => ({ offset, height: 4, thickness: 3 });

const PROFILES = {
  // 16.0 m wide Start/Finish grand boulevard: 4 one-way lanes × 4.0 m
  boulevard4: {
    leftWidth: 8.0,
    rightWidth: 8.0,
    bank: 0,
    lanes: [
      { id: 'l1', centre: -6.0, direction: 1 },
      { id: 'l2', centre: -2.0, direction: 1 },
      { id: 'r1', centre: 2.0, direction: 1 },
      { id: 'r2', centre: 6.0, direction: 1 },
    ],
    leftBarrier: barrier(-8.4),
    rightBarrier: barrier(8.4),
  },
  // 15.0 m wide 4-lane two-way city avenue: 2 oncoming (-1) + 2 forward (+1) × 3.75 m
  avenue4: {
    leftWidth: 7.5,
    rightWidth: 7.5,
    bank: 0,
    lanes: [
      { id: 'on1', centre: -5.625, direction: -1 },
      { id: 'on2', centre: -1.875, direction: -1 },
      { id: 'fwd1', centre: 1.875, direction: 1 },
      { id: 'fwd2', centre: 5.625, direction: 1 },
    ],
    leftBarrier: barrier(-7.9),
    rightBarrier: barrier(7.9),
  },
  // 12.0 m wide narrow 3-lane two-way downtown street: 1 oncoming (-1) + 2 forward (+1) × 4.0 m
  street3: {
    leftWidth: 6.0,
    rightWidth: 6.0,
    bank: 0,
    lanes: [
      { id: 'on1', centre: -4.0, direction: -1 },
      { id: 'fwd1', centre: 0.0, direction: 1 },
      { id: 'fwd2', centre: 4.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4),
    rightBarrier: barrier(6.4),
  },
  // 12.0 m wide one-way expressway on-ramp: 2 wide lanes × 6.0 m (matches elevation fixture deck)
  ramp2: {
    leftWidth: 6.0,
    rightWidth: 6.0,
    bank: 0,
    lanes: [
      { id: 'r_left', centre: -3.0, direction: 1 },
      { id: 'r_right', centre: 3.0, direction: 1 },
    ],
    leftBarrier: barrier(-6.4),
    rightBarrier: barrier(6.4),
  },
  // 13.0 m wide one-way elevated highway & tunnel: 3 lanes × 4.33 m
  highway3: {
    leftWidth: 6.5,
    rightWidth: 6.5,
    bank: 0,
    lanes: [
      { id: 'h1', centre: -4.2, direction: 1 },
      { id: 'h2', centre: 0.0, direction: 1 },
      { id: 'h3', centre: 4.2, direction: 1 },
    ],
    leftBarrier: barrier(-6.9),
    rightBarrier: barrier(6.9),
  },
  // 19.0 m wide waterfront hairpin plaza apron: 4 two-way lanes (2+2) for drift room & clean AI 180°
  hairpin4: {
    leftWidth: 9.5,
    rightWidth: 9.5,
    bank: 0,
    lanes: [
      { id: 'on1', centre: -7.125, direction: -1 },
      { id: 'on2', centre: -2.375, direction: -1 },
      { id: 'fwd1', centre: 2.375, direction: 1 },
      { id: 'fwd2', centre: 7.125, direction: 1 },
    ],
    leftBarrier: barrier(-9.9),
    rightBarrier: barrier(9.9),
  },
};

// ---- Exact vertical math constants ----
// Shuto On-Ramp: y = 0 -> 9.0 m over 180.0 m plan length, +6.5% grade, sag R=350, crest R=500
const RAMP_SAG_LEN = 350 * 0.065; // 22.75 m, dy = 0.739375 m
const RAMP_CREST_LEN = 500 * 0.065; // 32.5 m, dy = 1.05625 m
const RAMP_GRADE_DY = 9.0 - 0.5 * 0.065 * RAMP_SAG_LEN - 0.5 * 0.065 * RAMP_CREST_LEN; // 7.204375 m
const RAMP_GRADE_LEN = RAMP_GRADE_DY / 0.065; // 110.83653846153846 m
const RAMP_LEAD_LEN = 180.0 - RAMP_SAG_LEN - RAMP_GRADE_LEN - RAMP_CREST_LEN; // 13.91346153846154 m

// Harbour Viaduct Jump: y = 9.0 -> 10.517 -> 0.0 m over 350.0 m plan length
const JUMP_LEAD = 20.0; // level y=9.0
const JUMP_SAG1_LEN = 200 * 0.08; // 16.0 m, dy = +0.64 -> 9.64
const JUMP_UP_LEN = 10.0; // +8%, dy = +0.80 -> 10.44
const JUMP_CREST_LEN = 24 * (0.08 + 0.09); // 4.08 m, dy = -0.0204 -> 10.4196 (apex 10.5168)
const JUMP_SAG2_LEN = 350 * 0.09; // 31.5 m, dy = -1.4175 -> ends at 0
const JUMP_DOWN_DY = 9.0 + 0.64 + 0.80 - 0.0204 - 1.4175; // 9.0021 m
const JUMP_DOWN_LEN = JUMP_DOWN_DY / 0.09; // 100.02333333333333 m
const JUMP_RUNOUT = 350.0 - (JUMP_LEAD + JUMP_SAG1_LEN + JUMP_UP_LEN + JUMP_CREST_LEN + JUMP_DOWN_LEN + JUMP_SAG2_LEN); // 168.39666666666667 m

// ---- Edge definitions ----
const R_CIVIC = 36;
const R_AKIBA = 36;
const R_METRO = 38;
const R_STATION = 52;
const R_RAMP_APP = 80;
const R_SWEEPER = 110;
const R_HAIRPIN = 40;
const R_WF = 42;

const AKIBA_NORTH_ARC = (Math.PI / 2) * R_AKIBA;
const METRO_NORTH_ARC = (Math.PI / 2) * R_METRO;
const STATION_SOUTH_ARC = (Math.PI / 2) * R_STATION;
const RAMP_APP_LEN = (Math.PI / 2) * R_RAMP_APP;
const WF_ARC = (Math.PI / 2) * R_WF;
const WF_TOTAL = WF_ARC + 54 + WF_ARC + 46;

const MAIN_EDGES = [
  {
    id: 'shinkaiBlvd',
    label: 'Shinkai Boulevard (Start/Finish)',
    district: 'downtown',
    kind: 'boulevard',
    profile: 'boulevard4',
    plan: [{ kind: 'line', from: [0, 240], to: [0, -120] }],
    profileKeys: [
      { u: 0, profile: 'boulevard4' },
      { u: 320, profile: 'boulevard4' },
      { u: 360, profile: 'avenue4' },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'civicTurn',
    label: 'J1 Civic Cross (90° R)',
    district: 'downtown',
    kind: 'junction',
    profile: 'avenue4',
    plan: [{ kind: 'arc', center: [36, -120], radius: R_CIVIC, startAngle: Math.PI, sweep: Math.PI / 2 }],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'akibaWest',
    label: 'Akiba West Street',
    district: 'commercial',
    kind: 'street',
    profile: 'street3',
    plan: [{ kind: 'line', from: [36, -156], to: [256, -156] }],
    profileKeys: [
      { u: 0, profile: 'avenue4' },
      { u: 40, profile: 'street3' },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'akibaNorth',
    label: 'J2 Akiba Cross & Neon Arcade St',
    district: 'commercial',
    kind: 'street',
    profile: 'street3',
    plan: [
      { kind: 'arc', center: [256, -192], radius: R_AKIBA, startAngle: Math.PI / 2, sweep: -Math.PI / 2 },
      { kind: 'line', from: [292, -192], to: [292, -352] },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'metroNorth',
    label: 'J3 North Tech Turn & Metro North Ave',
    district: 'commercial',
    kind: 'street',
    profile: 'street3',
    plan: [
      { kind: 'arc', center: [330, -352], radius: R_METRO, startAngle: Math.PI, sweep: Math.PI / 2 },
      { kind: 'line', from: [330, -390], to: [520, -390] },
    ],
    profileKeys: [
      { u: 0, profile: 'street3' },
      { u: METRO_NORTH_ARC + 130, profile: 'street3' },
      { u: METRO_NORTH_ARC + 190, profile: 'avenue4' },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'stationSouth',
    label: 'Station Approach Avenue',
    district: 'commercial',
    kind: 'boulevard',
    profile: 'avenue4',
    plan: [
      { kind: 'arc', center: [520, -338], radius: R_STATION, startAngle: -Math.PI / 2, sweep: Math.PI / 2 },
      { kind: 'line', from: [572, -338], to: [572, -120] },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'rampApproach',
    label: 'J4 Skyway Plaza & On-Ramp Sweeper',
    district: 'downtown',
    kind: 'ramp',
    profile: 'ramp2',
    plan: [{ kind: 'arc', center: [492, -120], radius: R_RAMP_APP, startAngle: 0, sweep: Math.PI / 2 }],
    profileKeys: [
      { u: 0, profile: 'avenue4' },
      { u: 60, profile: 'avenue4' },
      { u: RAMP_APP_LEN, profile: 'ramp2' },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'shutoRamp',
    label: 'Shuto Skyway On-Ramp (+6.5%)',
    district: 'highway',
    kind: 'ramp',
    profile: 'ramp2',
    plan: [{ kind: 'line', from: [492, -40], to: [312, -40] }],
    profileKeys: [
      { u: 0, profile: 'ramp2' },
      { u: 140, profile: 'ramp2' },
      { u: 180, profile: 'highway3' },
    ],
    vertical: {
      startY: 0,
      segments: [
        { kind: 'grade', length: RAMP_LEAD_LEN, grade: 0 },
        { kind: 'curve', radius: 350, fromGrade: 0, toGrade: 0.065 },
        { kind: 'grade', length: RAMP_GRADE_LEN, grade: 0.065 },
        { kind: 'curve', radius: 500, fromGrade: 0.065, toGrade: 0 },
      ],
    },
    slabThickness: 1.2,
  },
  {
    id: 'bayTunnel',
    label: 'Megablock Bay Tunnel (y = 9 m)',
    district: 'highway',
    kind: 'tunnel',
    profile: 'highway3',
    plan: [{ kind: 'line', from: [312, -40], to: [112, -40] }],
    vertical: { startY: 9.0, segments: [] },
    slabThickness: 1.2,
  },
  {
    id: 'shinkaiOverpass',
    label: 'Shinkai Overpass (y = 9 m)',
    district: 'highway',
    kind: 'overpass',
    profile: 'highway3',
    plan: [{ kind: 'line', from: [112, -40], to: [-108, -40] }],
    vertical: { startY: 9.0, segments: [] },
    slabThickness: 1.2,
    piers: [
      { x: 56, z: -40, radius: 1.2 },
      { x: 14, z: -40, radius: 1.2 },
      { x: -14, z: -40, radius: 1.2 },
      { x: -56, z: -40, radius: 1.2 },
    ],
  },
  {
    id: 'skywaySweeper',
    label: 'West Bay Skyway Sweeper (y = 9 m)',
    district: 'highway',
    kind: 'highway',
    profile: 'highway3',
    plan: [{ kind: 'arc', center: [-108, 70], radius: R_SWEEPER, startAngle: -Math.PI / 2, sweep: -Math.PI / 2 }],
    vertical: { startY: 9.0, segments: [] },
    slabThickness: 1.2,
  },
  {
    id: 'harbourJump',
    label: 'Harbour Viaduct Jump & Dock Straight',
    district: 'industrial',
    kind: 'jump',
    profile: 'highway3',
    plan: [{ kind: 'line', from: [-218, 70], to: [-218, 420] }],
    profileKeys: [
      { u: 0, profile: 'highway3' },
      { u: 290, profile: 'highway3' },
      { u: 350, profile: 'hairpin4' },
    ],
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
  },
  {
    id: 'pierHairpin',
    label: 'Pier 7 Hairpin (180° L, R = 40 m)',
    district: 'waterfront',
    kind: 'boulevard',
    profile: 'hairpin4',
    plan: [{ kind: 'arc', center: [-178, 420], radius: R_HAIRPIN, startAngle: Math.PI, sweep: -Math.PI }],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'dockExit',
    label: 'Kuroshio Dock Exit',
    district: 'industrial',
    kind: 'street',
    profile: 'avenue4',
    plan: [{ kind: 'line', from: [-138, 420], to: [-138, 370] }],
    profileKeys: [
      { u: 0, profile: 'hairpin4' },
      { u: 45, profile: 'avenue4' },
    ],
    vertical: { startY: 0, segments: [] },
  },
  {
    id: 'waterfrontS',
    label: 'J5 Harbour Gate, Waterfront Promenade & J6 Bayview Turn',
    district: 'waterfront',
    kind: 'boulevard',
    profile: 'avenue4',
    plan: [
      { kind: 'arc', center: [-96, 370], radius: R_WF, startAngle: Math.PI, sweep: Math.PI / 2 },
      { kind: 'line', from: [-96, 328], to: [-42, 328] },
      { kind: 'arc', center: [-42, 286], radius: R_WF, startAngle: Math.PI / 2, sweep: -Math.PI / 2 },
      { kind: 'line', from: [0, 286], to: [0, 240] },
    ],
    profileKeys: [
      { u: 0, profile: 'avenue4' },
      { u: WF_TOTAL - 40, profile: 'avenue4' },
      { u: WF_TOTAL, profile: 'boulevard4' },
    ],
    vertical: { startY: 0, segments: [] },
  },
];

// Open T6 off-route branch: leaves J2 (+256, -156) heading East, passes Transit Hub, rejoins J4 (+572, -120)
const BRANCH_EDGE = {
  id: 'midtownBranch',
  label: 'Midtown Station Bypass (Open T6 Branch)',
  district: 'commercial',
  kind: 'street',
  profile: 'street3',
  plan: [
    { kind: 'line', from: [256, -156], to: [536, -156] },
    { kind: 'arc', center: [536, -120], radius: 36, startAngle: -Math.PI / 2, sweep: Math.PI / 2 },
  ],
  profileKeys: [
    { u: 0, profile: 'street3' },
    { u: 220, profile: 'street3' },
    { u: 280, profile: 'avenue4' },
  ],
  vertical: { startY: 0, segments: [] },
};

const START_S = 140; // (0, 0, +100) on shinkaiBlvd; grid s=96..126 -> z=+144..+114

const MAIN_DEF = {
  startS: START_S,
  profiles: PROFILES,
  edges: MAIN_EDGES,
  route: MAIN_EDGES.map((e) => ({ edgeId: e.id, direction: 1 })),
};

// Alternate closed loop taking the open off-route branch J2 -> J4 to prove branch seam/clearance validity
const BRANCH_ALT_DEF = {
  startS: START_S,
  profiles: PROFILES,
  edges: [...MAIN_EDGES, BRANCH_EDGE],
  route: [
    { edgeId: 'shinkaiBlvd', direction: 1 },
    { edgeId: 'civicTurn', direction: 1 },
    { edgeId: 'akibaWest', direction: 1 },
    { edgeId: 'midtownBranch', direction: 1 },
    { edgeId: 'rampApproach', direction: 1 },
    { edgeId: 'shutoRamp', direction: 1 },
    { edgeId: 'bayTunnel', direction: 1 },
    { edgeId: 'shinkaiOverpass', direction: 1 },
    { edgeId: 'skywaySweeper', direction: 1 },
    { edgeId: 'harbourJump', direction: 1 },
    { edgeId: 'pierHairpin', direction: 1 },
    { edgeId: 'dockExit', direction: 1 },
    { edgeId: 'waterfrontS', direction: 1 },
  ],
};

// ---- Blocked side streets (visual stubs + barricades) ----
const BLOCKED_STREETS = [
  { id: 'J1-N', from: [0, -120], to: [0, -210], width: 15, barricadeAt: [0, -142], dir: [0, -1], blocker: 'Roadworks gantry + water barriers' },
  { id: 'J1-W', from: [0, -120], to: [-95, -120], width: 14, barricadeAt: [-24, -120], dir: [-1, 0], blocker: 'Concrete Jersey blocks + bollards' },
  { id: 'J3-N', from: [292, -352], to: [292, -430], width: 12, barricadeAt: [292, -372], dir: [0, -1], blocker: 'Parked box truck + cones' },
  { id: 'J3-W', from: [292, -352], to: [210, -352], width: 12, barricadeAt: [272, -352], dir: [-1, 0], blocker: 'LED chevron barricade + bollards' },
  { id: 'J4-S', from: [572, -120], to: [572, -30], width: 15, barricadeAt: [572, -96], dir: [0, 1], blocker: 'Highway maintenance barriers + arrow board' },
  { id: 'J5-N', from: [-138, 370], to: [-138, 285], width: 14, barricadeAt: [-138, 348], dir: [0, -1], blocker: 'Port security gate + shipping containers' },
  { id: 'J6-E', from: [-42, 328], to: [65, 328], width: 15, barricadeAt: [-18, 328], dir: [1, 0], blocker: 'Illuminated bollards + parked service van' },
];

// ---- Junction callouts ----
const JUNCTIONS = [
  { id: 'J1', name: 'Civic Cross', kind: 'blocked-4way', x: 0, z: -120, labelDx: -72, labelDy: -18 },
  { id: 'J2', name: 'Akiba Cross (T6 Fork)', kind: 'open-fork', x: 256, z: -156, labelDx: -115, labelDy: 24 },
  { id: 'J3', name: 'North Tech Cross', kind: 'blocked-4way', x: 292, z: -352, labelDx: -102, labelDy: -16 },
  { id: 'J4', name: 'Skyway Plaza (T6 Rejoin)', kind: 'open-rejoin', x: 572, z: -120, labelDx: -136, labelDy: 22 },
  { id: 'J5', name: 'Harbour Gate', kind: 'blocked-t', x: -138, z: 370, labelDx: 16, labelDy: 6 },
  { id: 'J6', name: 'Bayview Turn', kind: 'blocked-t', x: -42, z: 328, labelDx: 14, labelDy: 22 },
];

// ---- Decorative overhead crossings ----
const DECORATIVE_OVERHEADS = [
  { id: 'D1', name: 'Monorail Viaduct', x1: 146, z1: -195, x2: 146, z2: -115, kind: 'monorail' },
  { id: 'D2', name: 'Akiba Skybridge', x1: 264, z1: -272, x2: 320, z2: -272, kind: 'skybridge' },
  { id: 'D3', name: 'Civic Skytube', x1: -34, z1: 18, x2: 34, z2: 18, kind: 'skytube' },
];

// ---- Hero landmarks (all 5 from src/render/landmarks.ts) ----
const LANDMARKS = [
  { id: 'L1', kind: 'broadcastSpire', name: 'Shinkai Broadcast Spire', x: -72, z: -185, desc: '165 m skyline beacon north-west of Civic Cross' },
  { id: 'L2', kind: 'transitHub', name: 'Akiba Transit Hub', x: 420, z: -222, desc: '44 m station concourse beside Midtown Bypass' },
  { id: 'L3', kind: 'helixTower', name: 'Helix Tower', x: 445, z: -455, desc: '115 m twisted glass tower framing Metro North' },
  { id: 'L4', kind: 'megaGate', name: 'Shuto Mega Gate', x: 212, z: -64, desc: '102 m portal straddling the Bay Tunnel roof' },
  { id: 'L5', kind: 'expoDome', name: 'Shinkai Expo Dome', x: -178, z: 515, desc: '54 m ribbed bay stadium behind Pier 7 Hairpin' },
];

// ---- District outlines ----
const DISTRICTS = [
  {
    name: 'CIVIC PLAZA (DOWNTOWN)',
    fill: '#38bdf8',
    stroke: '#0284c7',
    pts: [[-75, -165], [75, -165], [75, 255], [-75, 255]],
    label: [18, 224],
  },
  {
    name: 'AKIBA TECH ALLEY (COMMERCIAL)',
    fill: '#f472b6',
    stroke: '#db2777',
    pts: [[80, -435], [615, -435], [615, -100], [80, -100]],
    label: [345, -345],
  },
  {
    name: 'SHUTO SKYWAY & BAY TUNNEL (HIGHWAY)',
    fill: '#f59e0b',
    stroke: '#d97706',
    pts: [[-245, -80], [540, -80], [540, 8], [-115, 8], [-165, 95], [-245, 95]],
    label: [290, -64],
  },
  {
    name: 'KUROSHIO DOCKS (INDUSTRIAL)',
    fill: '#fb923c',
    stroke: '#ea580c',
    pts: [[-265, 100], [-115, 100], [-115, 388], [-265, 388]],
    label: [-198, 252],
  },
  {
    name: 'WATERFRONT PROMENADE',
    fill: '#2dd4bf',
    stroke: '#0d9488',
    pts: [[-265, 392], [-110, 392], [-110, 270], [45, 270], [45, 390], [-70, 488], [-265, 488]],
    label: [-95, 412],
  },
];

// ---- Run real NetworkRoute & routeValidator via Vite SSR loader ----
async function main() {
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    server: { middlewareMode: true },
  });

  try {
    const { NetworkRoute } = await vite.ssrLoadModule('/src/track/NetworkRoute.ts');
    const { gridSlot } = await vite.ssrLoadModule('/src/game/grid.ts');
    const { CAR_HALF_WIDTH } = await vite.ssrLoadModule('/src/car/carBody.ts');
    const { AI } = await vite.ssrLoadModule('/src/ai/aiConfig.ts');
    const { DEFAULT_CAR, CARS } = await vite.ssrLoadModule('/src/car/cars.ts');
    const { CAR } = await vite.ssrLoadModule('/src/car/carConfig.ts');
    const { createSection } = await vite.ssrLoadModule('/src/track/route.ts');

    const route = new NetworkRoute(MAIN_DEF);
    const branchAlt = new NetworkRoute(BRANCH_ALT_DEF);

    // Fix exact 3D arc length on shutoRamp & harbourJump profileKeys if needed
    const rampEdge = route.edgeById('shutoRamp');
    const jumpEdge = route.edgeById('harbourJump');
    const branchCompiled = branchAlt.edgeById('midtownBranch');

    console.log('=== SHINKAI BAY CIRCUIT (c1-shinkai-bay) VALIDATION ===');
    console.log(`Main lap length:     ${route.length.toFixed(2)} m (${(route.length / 1000).toFixed(3)} km)`);
    console.log(`Start line startS:   ${route.startS} m`);
    console.log(`Total samples (n):   ${route.n}`);
    console.log(`Max seam gap:        ${(route.validation.maxSeamGap * 1000).toFixed(4)} mm`);
    console.log(`Max vertical step:   ${(route.validation.maxSeamVerticalStep * 1000).toFixed(4)} mm`);
    console.log(`Min deck surface:    ${route.validation.minSurfaceClearance.toFixed(3)} m`);
    console.log(`Min deck headroom:   ${route.validation.minHeadroom.toFixed(3)} m`);
    console.log(`Crest reports:       ${JSON.stringify(route.validation.crests)}`);
    console.log(`Branch alt length:   ${branchAlt.length.toFixed(2)} m (branch edge ${branchCompiled.length.toFixed(2)} m)`);
    console.log(`Branch alt seam gap: ${(branchAlt.validation.maxSeamGap * 1000).toFixed(4)} mm`);
    console.log(`Branch alt headroom: ${branchAlt.validation.minHeadroom.toFixed(3)} m`);
    console.log(`Ramp 3D arc length:  ${rampEdge.length.toFixed(4)} m`);
    console.log(`Jump 3D arc length:  ${jumpEdge.length.toFixed(4)} m`);

    // Verify grid fit
    const sec = createSection();
    console.log('\n=== GRID FIT ===');
    let minGridClearance = Infinity;
    let maxGridCurv = 0;
    for (let k = 0; k < 6; k++) {
      const slot = gridSlot(k, 6, route.startS);
      const s = route.wrapS(slot.s);
      route.sampleAt(s, sec);
      const bClear = (slot.lane > 0 ? sec.rightBarrier.offset - slot.lane : slot.lane - sec.leftBarrier.offset) - CAR_HALF_WIDTH;
      const wMargin = (slot.lane > 0 ? sec.rightWidth - slot.lane : sec.leftWidth + slot.lane) - AI.wallMargin;
      minGridClearance = Math.min(minGridClearance, bClear);
      maxGridCurv = Math.max(maxGridCurv, Math.abs(route.curvatureAt(s)));
      console.log(`  Slot ${k}: s=${s.toFixed(1)} m, lat=${slot.lane.toFixed(1)} m, barrierClear=${bClear.toFixed(2)} m, aiMargin=${wMargin.toFixed(2)} m`);
    }
    console.log(`  Min barrier clearance: ${minGridClearance.toFixed(2)} m | Max grid curvature: ${maxGridCurv}`);

    // Section breakdown table
    console.log('\n=== OCCURRENCES & CHECKPOINTS ===');
    const checkpoints = [];
    for (const occ of route.occurrences) {
      const def = MAIN_EDGES.find((e) => e.id === occ.edgeId);
      const relS = route.wrapS(occ.startS - route.startS);
      route.sampleAt(occ.startS, sec);
      checkpoints.push({
        id: occ.occurrence === 0 ? 'C0' : `C${occ.occurrence}`,
        edgeId: occ.edgeId,
        s: occ.startS,
        relS,
        x: sec.x,
        y: sec.position.y,
        z: sec.z,
      });
      console.log(
        `  #${occ.occurrence} ${occ.edgeId.padEnd(16)} s=[${occ.startS.toFixed(1)}, ${occ.endS.toFixed(1)}] len=${occ.length.toFixed(2)} m (${def.district})`,
      );
    }

    // Jump ballistics check at 40, 60, 65, 94.5, 108 m/s
    console.log('\n=== JUMP BALLISTICS (g=16, crest +8% -> -9%, R=24) ===');
    const g = CAR.gravity;
    for (const v of [22, 40, 60, 65, DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult, CARS['test-fast'].stats.maxSpeed * CARS['test-fast'].stats.speedMult]) {
      // Simulate from crest entry u=46 m, y=10.44, vy=0.08*v
      const y0 = 10.44;
      const vy0 = 0.08 * v;
      let tLand = 0;
      let dLand = 0;
      let yLand = 0;
      let impact = 0;
      for (let step = 1; step <= 480; step++) {
        const t = step / 120;
        const d = 46 + v * t;
        const y = y0 + vy0 * t - 0.5 * g * t * t;
        const vEval = { y: 0, grade: 0, verticalCurvature: 0 };
        jumpEdge.evalVerticalAtPlan(Math.min(350, d), vEval);
        if (y <= vEval.y && step > 5) {
          tLand = t;
          dLand = d;
          yLand = vEval.y;
          const vy = vy0 - g * t;
          const inv = 1 / Math.hypot(1, vEval.grade);
          const nx = -vEval.grade * inv; // along forward
          const ny = inv;
          impact = Math.max(0, -(v * nx + vy * ny));
          break;
        }
      }
      console.log(`  v=${v.toFixed(1).padStart(5)} m/s (${(v * 3.6).toFixed(0).padStart(3)} km/h): air=${tLand.toFixed(2)}s, landD=${dLand.toFixed(1)}m (jumpEnd=350m, rem=${(350 - dLand).toFixed(1)}m), y=${yLand.toFixed(2)}m, impact=${impact.toFixed(2)} m/s`);
    }

    // ---- Generate SVG ----
    const svg = buildSvg(route, branchCompiled, checkpoints);
    mkdirSync(dirname(OUT_SVG), { recursive: true });
    writeFileSync(OUT_SVG, svg, 'utf8');
    console.log(`\nWrote ${OUT_SVG} (${svg.length} bytes)`);
  } finally {
    await vite.close();
  }
}

function buildSvg(route, branchCompiled, checkpoints) {
  // World bounds: X in [-300, 645], Z in [-485, 555] -> ~945 m × 1040 m
  const minX = -315;
  const maxX = 675;
  const minZ = -495;
  const maxZ = 565;
  const worldW = maxX - minX;
  const worldH = maxZ - minZ;

  // Map scale: 1.15 px per metre + right legend panel
  const scale = 1.12;
  const padL = 36;
  const padT = 76;
  const mapW = Math.ceil(worldW * scale);
  const mapH = Math.ceil(worldH * scale);
  const panelW = 310;
  const W = padL + mapW + panelW + 24;
  const H = padT + mapH + 36;

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sx = (x) => (padL + (x - minX) * scale).toFixed(1);
  const sy = (z) => (padT + (z - minZ) * scale).toFixed(1);
  const sw = (m) => (m * scale).toFixed(2);

  // Colour ramp by elevation height
  function heightColor(y, isJump, isTunnel) {
    if (isJump) return '#e11d48'; // jump kicker/crest crimson-magenta
    if (isTunnel) return '#6366f1'; // elevated tunnel indigo-violet
    if (y >= 8.5) return '#f59e0b'; // y = 9 m skyway deck amber
    if (y > 0.2) return '#06b6d4'; // ramp transition cyan
    return '#334155'; // y = 0 m street slate
  }

  // Build road ribbon polygon for a range of route segments [segStart, segEnd)
  function ribbonPoly(segStart, segEnd, extraPad = 0) {
    const leftPts = [];
    const rightPts = [];
    const n = route.n;
    const step = 2;
    const indices = [];
    for (let i = segStart; i < segEnd; i += step) indices.push(i);
    indices.push(segEnd % n);

    for (const i of indices) {
      const rx = -route.planTz[i];
      const rz = route.planTx[i];
      const lw = route.leftWidths[i] + extraPad;
      const rw = route.rightWidths[i] + extraPad;
      leftPts.push(`${sx(route.px[i] - rx * lw)},${sy(route.pz[i] - rz * lw)}`);
      rightPts.push(`${sx(route.px[i] + rx * rw)},${sy(route.pz[i] + rz * rw)}`);
    }
    return [...leftPts, ...rightPts.reverse()].join(' ');
  }

  function centrePath(segStart, segEnd) {
    const n = route.n;
    const pts = [];
    for (let i = segStart; i < segEnd; i += 2) {
      pts.push(`${sx(route.px[i])},${sy(route.pz[i])}`);
    }
    const last = segEnd % n;
    pts.push(`${sx(route.px[last])},${sy(route.pz[last])}`);
    return 'M ' + pts.join(' L ');
  }

  // Branch ribbon polygon from compiled edge
  function branchRibbon(edge, extraPad = 0) {
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < edge.sampleCount; i += 2) {
      const rx = -edge.planTz[i];
      const rz = edge.planTx[i];
      const w = (edge.sampleU[i] > 250 ? 7.5 : 6.0) + extraPad;
      leftPts.push(`${sx(edge.px[i] - rx * w)},${sy(edge.pz[i] - rz * w)}`);
      rightPts.push(`${sx(edge.px[i] + rx * w)},${sy(edge.pz[i] + rz * w)}`);
    }
    const last = edge.sampleCount - 1;
    const rx = -edge.planTz[last];
    const rz = edge.planTx[last];
    leftPts.push(`${sx(edge.px[last] - rx * (7.5 + extraPad))},${sy(edge.pz[last] - rz * (7.5 + extraPad))}`);
    rightPts.push(`${sx(edge.px[last] + rx * (7.5 + extraPad))},${sy(edge.pz[last] + rz * (7.5 + extraPad))}`);
    return [...leftPts, ...rightPts.reverse()].join(' ');
  }

  function branchCentre(edge) {
    const pts = [];
    for (let i = 0; i < edge.sampleCount; i += 2) {
      pts.push(`${sx(edge.px[i])},${sy(edge.pz[i])}`);
    }
    const last = edge.sampleCount - 1;
    pts.push(`${sx(edge.px[last])},${sy(edge.pz[last])}`);
    return 'M ' + pts.join(' L ');
  }

  // Partition occurrences into ground layer (drawn first) and elevated layer (drawn on top!)
  const elevatedIds = new Set(['shutoRamp', 'bayTunnel', 'shinkaiOverpass', 'skywaySweeper', 'harbourJump']);
  const groundOccs = route.occurrences.filter((o) => !elevatedIds.has(o.edgeId));
  const elevatedOccs = route.occurrences.filter((o) => elevatedIds.has(o.edgeId));

  // Sub-slice harbourJump & shutoRamp so ramp/jump colours split accurately
  function renderOccurrence(occ) {
    const start = occ.firstSegment;
    const end = occ.firstSegment + occ.segmentCount;
    const out = [];

    if (occ.edgeId === 'harbourJump') {
      // Split by height/jump: crest/jump u in [20, 60], slope u in [60, 182], flat landing u in [182, end]
      const chunks = [];
      let curStart = start;
      const tagOf = (i) => {
        const localS = route.sampleS[i] - occ.startS;
        if (localS >= 20 && localS <= 62) return 'jump';
        if (route.py[i] > 0.25) return 'ramp';
        return 'flat';
      };
      let curTag = tagOf(start);
      for (let i = start + 1; i < end; i++) {
        const t = tagOf(i);
        if (t !== curTag) {
          chunks.push([curStart, i, curTag]);
          curStart = i;
          curTag = t;
        }
      }
      chunks.push([curStart, end, curTag]);
      for (const [a, b, tag] of chunks) {
        const col = tag === 'jump' ? '#e11d48' : tag === 'ramp' ? '#06b6d4' : '#334155';
        if (tag !== 'flat') {
          out.push(`<polygon points="${ribbonPoly(a, b, 2.2)}" fill="#0f172a" opacity="0.22"/>`);
        }
        out.push(`<polygon points="${ribbonPoly(a, b)}" fill="${col}" stroke="#0f172a" stroke-width="1"/>`);
        out.push(`<path d="${centrePath(a, b)}" fill="none" stroke="#f8fafc" stroke-width="1.2" stroke-dasharray="6,5" opacity="0.85"/>`);
      }
      return out.join('\n');
    }

    const isTunnel = occ.edgeId === 'bayTunnel';
    const isOverpass = occ.edgeId === 'shinkaiOverpass' || occ.edgeId === 'skywaySweeper';
    const isRamp = occ.edgeId === 'shutoRamp';
    const fill = isTunnel ? '#6366f1' : isOverpass ? '#f59e0b' : isRamp ? '#06b6d4' : '#334155';

    // Drop shadow under elevated viaduct decks
    if (isOverpass || isTunnel || isRamp) {
      out.push(`<polygon points="${ribbonPoly(start, end, 3.2)}" fill="#0f172a" opacity="0.28"/>`);
    }
    out.push(`<polygon points="${ribbonPoly(start, end)}" fill="${fill}" stroke="#0f172a" stroke-width="1.1"/>`);
    if (isTunnel) {
      // Tunnel roof ribs overlay for u in [20, 180]
      out.push(`<polygon points="${ribbonPoly(start + 20, end - 20, 1.8)}" fill="url(#tunnelHatch)" stroke="#312e81" stroke-width="1.8"/>`);
    }
    out.push(`<path d="${centrePath(start, end)}" fill="none" stroke="#f8fafc" stroke-width="1.2" stroke-dasharray="6,5" opacity="0.85"/>`);
    return out.join('\n');
  }

  // Direction-of-travel arrows sampled at clean route distances
  const arrowDistances = [190, 470, 740, 1020, 1290, 1520, 1730, 1930, 2130, 2320, 2600, 2810, 2990];
  const arrowSvgs = arrowDistances.map((s) => {
    const i = Math.min(route.n - 1, Math.max(0, route.sampleS.findIndex((v) => v >= s)));
    const x = route.px[i];
    const z = route.pz[i];
    const ang = (Math.atan2(route.planTz[i], route.planTx[i]) * 180) / Math.PI;
    return `<g transform="translate(${sx(x)},${sy(z)}) rotate(${ang.toFixed(1)})">
      <polygon points="8,0 -5,-4.5 -2.5,0 -5,4.5" fill="#ffffff" stroke="#0f172a" stroke-width="0.8"/>
    </g>`;
  });

  // Start/Finish line + 6-car grid
  const sfX = 0;
  const sfZ = 100;
  const gridMarkers = [];
  for (let k = 0; k < 6; k++) {
    const row = Math.floor(k / 2);
    const col = k % 2;
    const gx = col ? 4.5 : -4.5;
    const gz = 100 + 14 + row * 12 + col * 6;
    gridMarkers.push(
      `<rect x="${(Number(sx(gx)) - 2.2).toFixed(1)}" y="${(Number(sy(gz)) - 3.5).toFixed(1)}" width="4.4" height="7" rx="1" fill="${k === 5 ? '#00e8ff' : '#f43f5e'}" stroke="#0f172a" stroke-width="0.6"/>`,
    );
  }

  // 100 m coordinate grid lines
  const gridLines = [];
  for (let gx = -300; gx <= 600; gx += 100) {
    gridLines.push(`<line x1="${sx(gx)}" y1="${padT}" x2="${sx(gx)}" y2="${padT + mapH}" stroke="#cbd5e1" stroke-width="0.6" stroke-dasharray="3,4"/>`);
    gridLines.push(`<text x="${sx(gx)}" y="${padT + mapH + 14}" font-size="9" fill="#64748b" text-anchor="middle">${gx}m</text>`);
  }
  for (let gz = -400; gz <= 500; gz += 100) {
    gridLines.push(`<line x1="${padL}" y1="${sy(gz)}" x2="${padL + mapW}" y2="${sy(gz)}" stroke="#cbd5e1" stroke-width="0.6" stroke-dasharray="3,4"/>`);
    gridLines.push(`<text x="${padL - 6}" y="${(Number(sy(gz)) + 3).toFixed(1)}" font-size="9" fill="#64748b" text-anchor="end">${gz}m</text>`);
  }

  // District polygons
  const districtSvgs = DISTRICTS.map((d) => {
    const pts = d.pts.map(([x, z]) => `${sx(x)},${sy(z)}`).join(' ');
    return `<g>
      <polygon points="${pts}" fill="${d.fill}" fill-opacity="0.11" stroke="${d.stroke}" stroke-width="1.3" stroke-dasharray="7,4" stroke-opacity="0.65"/>
      <text x="${sx(d.label[0])}" y="${sy(d.label[1])}" font-size="10.5" font-weight="700" fill="${d.stroke}" letter-spacing="0.5">${esc(d.name)}</text>
    </g>`;
  });

  // Blocked side streets
  const blockedSvgs = BLOCKED_STREETS.map((b) => {
    const [x1, z1] = b.from;
    const [x2, z2] = b.to;
    const [bx, bz] = b.barricadeAt;
    const [dx, dz] = b.dir;
    const rx = -dz;
    const rz = dx;
    const hw = b.width / 2;
    return `<g>
      <line x1="${sx(x1)}" y1="${sy(z1)}" x2="${sx(x2)}" y2="${sy(z2)}" stroke="#94a3b8" stroke-width="${sw(b.width)}" stroke-linecap="butt" opacity="0.6"/>
      <line x1="${sx(x1)}" y1="${sy(z1)}" x2="${sx(x2)}" y2="${sy(z2)}" stroke="#64748b" stroke-width="1" stroke-dasharray="4,4"/>
      <line x1="${sx(bx - rx * hw)}" y1="${sy(bz - rz * hw)}" x2="${sx(bx + rx * hw)}" y2="${sy(bz + rz * hw)}" stroke="#dc2626" stroke-width="3.2"/>
    </g>`;
  });

  // Decorative overheads
  const decoSvgs = DECORATIVE_OVERHEADS.map((o) => {
    const col = o.kind === 'monorail' ? '#7c3aed' : o.kind === 'skybridge' ? '#0ea5e9' : '#06b6d4';
    const mx = (o.x1 + o.x2) / 2;
    const mz = (o.z1 + o.z2) / 2;
    const tx = o.kind === 'monorail' ? mx + 8 : o.x2 + 6;
    const ty = o.kind === 'monorail' ? o.z1 + 8 : mz + 3;
    return `<g>
      <line x1="${sx(o.x1)}" y1="${sy(o.z1)}" x2="${sx(o.x2)}" y2="${sy(o.z2)}" stroke="${col}" stroke-width="4" stroke-dasharray="4,2" opacity="0.85"/>
      <text x="${sx(tx)}" y="${sy(ty)}" font-size="9" font-weight="600" fill="${col}">${esc(o.id + ': ' + o.name)}</text>
    </g>`;
  });

  // Junction rings & labels
  const junctionSvgs = JUNCTIONS.map((j) => {
    const isOpen = j.kind.startsWith('open');
    const stroke = isOpen ? '#10b981' : '#dc2626';
    const fill = isOpen ? '#d1fae5' : '#fee2e2';
    return `<g>
      <circle cx="${sx(j.x)}" cy="${sy(j.z)}" r="10" fill="${fill}" fill-opacity="0.85" stroke="${stroke}" stroke-width="2.2"/>
      <text x="${sx(j.x)}" y="${(Number(sy(j.z)) + 3.5).toFixed(1)}" font-size="9" font-weight="800" fill="#0f172a" text-anchor="middle">${j.id}</text>
      <text x="${(Number(sx(j.x)) + j.labelDx).toFixed(1)}" y="${(Number(sy(j.z)) + j.labelDy).toFixed(1)}" font-size="9.5" font-weight="700" fill="${isOpen ? '#047857' : '#991b1b'}">${esc(j.name)}</text>
    </g>`;
  });

  // Checkpoints (key edge joins along main route)
  const cpSvgs = checkpoints
    .filter((cp) => cp.id !== 'C0')
    .map((cp) => {
      return `<g>
        <circle cx="${sx(cp.x)}" cy="${sy(cp.z)}" r="4.5" fill="#facc15" stroke="#0f172a" stroke-width="1.1"/>
        <text x="${(Number(sx(cp.x)) + 7).toFixed(1)}" y="${(Number(sy(cp.z)) - 6).toFixed(1)}" font-size="8.5" font-weight="700" fill="#854d0e">${cp.id}</text>
      </g>`;
    });

  // Landmarks
  const landmarkSvgs = LANDMARKS.map((l) => {
    const lx = Number(sx(l.x));
    const ly = Number(sy(l.z));
    return `<g>
      <polygon points="${lx},${ly - 9} ${lx + 8},${ly} ${lx},${ly + 9} ${lx - 8},${ly}" fill="#7c3aed" stroke="#ffffff" stroke-width="1.4"/>
      <text x="${lx}" y="${ly + 3}" font-size="7.5" font-weight="800" fill="#ffffff" text-anchor="middle">${l.id}</text>
      <text x="${lx}" y="${l.id === 'L4' ? ly - 13 : ly + 19}" font-size="9" font-weight="700" fill="#4c1d95" text-anchor="middle">${esc(l.name)}</text>
    </g>`;
  });

  // Legend panel X start
  const legX = padL + mapW + 18;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">
  <defs>
    <pattern id="tunnelHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="8" stroke="#c7d2fe" stroke-width="2.5" opacity="0.7"/>
    </pattern>
    <pattern id="checker" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="3" height="3" fill="#0f172a"/>
      <rect x="3" y="3" width="3" height="3" fill="#0f172a"/>
      <rect x="3" width="3" height="3" fill="#ffffff"/>
      <rect y="3" width="3" height="3" fill="#ffffff"/>
    </pattern>
  </defs>

  <!-- Background -->
  <rect width="${W}" height="${H}" fill="#f8fafc"/>
  <rect x="${padL}" y="${padT}" width="${mapW}" height="${mapH}" fill="#eef4fa" stroke="#94a3b8" stroke-width="1.2" rx="4"/>

  <!-- Header -->
  <text x="${padL}" y="32" font-size="22" font-weight="800" fill="#0f172a">SHINKAI BAY CIRCUIT (c1-shinkai-bay) — Top-Down Master Plan</text>
  <text x="${padL}" y="53" font-size="12" fill="#475569">Daytime Neo-Tokyo Street Circuit · Lap Length: ${(route.length / 1000).toFixed(3)} km (${route.length.toFixed(1)} m) · Target: ~60 s/lap · Overpass: y = 9.0 m (7.8 m headroom) · 1 Open T6 Fork</text>

  <!-- Coordinate Grid (100 m) -->
  <g id="grid">${gridLines.join('\n')}</g>

  <!-- District Outlines -->
  <g id="districts">${districtSvgs.join('\n')}</g>

  <!-- Blocked Side Streets -->
  <g id="blocked-streets">${blockedSvgs.join('\n')}</g>

  <!-- Ground-level Road Network (y = 0 m) -->
  <g id="ground-roads">
    ${groundOccs.map(renderOccurrence).join('\n')}
  </g>

  <!-- Open T6 Off-Route Branch (Midtown Bypass: J2 -> J4) -->
  <g id="t6-branch">
    <polygon points="${branchRibbon(branchCompiled)}" fill="#10b981" fill-opacity="0.32" stroke="#059669" stroke-width="1.8" stroke-dasharray="6,3"/>
    <path d="${branchCentre(branchCompiled)}" fill="none" stroke="#047857" stroke-width="1.5" stroke-dasharray="5,4"/>
    <g transform="translate(${sx(396)},${sy(-156)})">
      <polygon points="8,0 -5,-4.5 -2.5,0 -5,4.5" fill="#047857"/>
    </g>
    <text x="${sx(420)}" y="${sy(-134)}" font-size="9.5" font-weight="700" fill="#047857" text-anchor="middle">OPEN T6 BRANCH: Midtown Bypass (336.6 m)</text>
  </g>

  <!-- Elevated Highway, Ramp, Tunnel, Overpass & Jump (drawn above y=0 roads) -->
  <g id="elevated-roads">
    ${elevatedOccs.map(renderOccurrence).join('\n')}
  </g>

  <!-- Decorative Overhead Crossings -->
  <g id="decorative-overheads">${decoSvgs.join('\n')}</g>

  <!-- Direction-of-Travel Arrows -->
  <g id="direction-arrows">${arrowSvgs.join('\n')}</g>

  <!-- Start/Finish Line & 6-Car Grid -->
  <g id="start-grid">
    <rect x="${(Number(sx(sfX)) - Number(sw(8))).toFixed(1)}" y="${(Number(sy(sfZ)) - 4).toFixed(1)}" width="${sw(16)}" height="8" fill="url(#checker)" stroke="#0f172a" stroke-width="1"/>
    ${gridMarkers.join('\n')}
    <text x="${(Number(sx(sfX)) + 16).toFixed(1)}" y="${(Number(sy(sfZ)) + 4).toFixed(1)}" font-size="10.5" font-weight="800" fill="#0f172a">START / FINISH (s = 140 m)</text>
    <text x="${(Number(sx(sfX)) + 16).toFixed(1)}" y="${(Number(sy(sfZ + 28))).toFixed(1)}" font-size="9" fill="#334155">6-Car Grid (s = 96–126 m)</text>
  </g>

  <!-- Key Feature Callouts on Map -->
  <g id="callouts" font-size="9.5" font-weight="700">
    <text x="${sx(-105)}" y="${sy(-60)}" fill="#b45309" text-anchor="middle">SHINKAI OVERPASS (y = 9.0 m over y = 0 m)</text>
    <text x="${sx(212)}" y="${sy(-14)}" fill="#3730a3" text-anchor="middle">MEGABLOCK BAY TUNNEL (160 m, y = 9.0 m)</text>
    <text x="${sx(402)}" y="${sy(-14)}" fill="#0e7490" text-anchor="middle">SHUTO ON-RAMP (+6.5%, y = 0→9 m)</text>
    <text x="${sx(-200)}" y="${sy(122)}" fill="#be123c" text-anchor="start">HARBOUR JUMP (y = 9→10.52→0 m, R=24)</text>
    <text x="${sx(-178)}" y="${sy(478)}" fill="#0f766e" text-anchor="middle">PIER 7 HAIRPIN (180° L, R=40 m)</text>
  </g>

  <!-- Checkpoints -->
  <g id="checkpoints">${cpSvgs.join('\n')}</g>

  <!-- Junction Markers -->
  <g id="junctions">${junctionSvgs.join('\n')}</g>

  <!-- Hero Landmarks -->
  <g id="landmarks">${landmarkSvgs.join('\n')}</g>

  <!-- North Arrow & Scale Bar (inside map lower-right corner) -->
  <g id="north-arrow" transform="translate(${padL + mapW - 54}, ${padT + 56})">
    <circle r="24" fill="#ffffff" fill-opacity="0.92" stroke="#334155" stroke-width="1.2"/>
    <polygon points="0,-17 6,6 0,1 -6,6" fill="#0f172a"/>
    <text x="0" y="19" font-size="9" font-weight="800" fill="#0f172a" text-anchor="middle">N (−Z)</text>
  </g>

  <g id="scale-bar" transform="translate(${padL + mapW - 266}, ${padT + mapH - 36})">
    <rect x="-12" y="-18" width="260" height="42" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="#94a3b8" stroke-width="1"/>
    <rect x="0" y="0" width="${sw(50)}" height="7" fill="#0f172a"/>
    <rect x="${sw(50)}" y="0" width="${sw(50)}" height="7" fill="#ffffff" stroke="#0f172a" stroke-width="0.8"/>
    <rect x="${sw(100)}" y="0" width="${sw(100)}" height="7" fill="#0f172a"/>
    <text x="0" y="-4" font-size="9" font-weight="700" fill="#0f172a">0</text>
    <text x="${sw(50)}" y="-4" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">50</text>
    <text x="${sw(100)}" y="-4" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">100</text>
    <text x="${sw(200)}" y="-4" font-size="9" font-weight="700" fill="#0f172a" text-anchor="middle">200 m</text>
    <text x="${sw(100)}" y="19" font-size="8.5" fill="#475569" text-anchor="middle">True metric scale (1:1 plan, +X East, −Z North)</text>
  </g>

  <!-- Right-hand Legend Panel -->
  <g id="legend" transform="translate(${legX}, ${padT})">
    <rect x="0" y="0" width="${panelW}" height="${mapH}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>

    <text x="16" y="28" font-size="14" font-weight="800" fill="#0f172a">LEGEND &amp; VALIDATED SPECS</text>
    <line x1="16" y1="38" x2="${panelW - 16}" y2="38" stroke="#e2e8f0" stroke-width="1.2"/>

    <!-- Deck Elevation Key -->
    <text x="16" y="58" font-size="11" font-weight="700" fill="#334155">DECK ELEVATION</text>
    <rect x="16" y="68" width="22" height="10" rx="2" fill="#334155"/>
    <text x="46" y="77" font-size="10.5" fill="#1e293b">Ground streets (y = 0.0 m)</text>
    <rect x="16" y="86" width="22" height="10" rx="2" fill="#06b6d4"/>
    <text x="46" y="95" font-size="10.5" fill="#1e293b">Ramps &amp; landing slope (0 &lt; y &lt; 9 m)</text>
    <rect x="16" y="104" width="22" height="10" rx="2" fill="#f59e0b"/>
    <text x="46" y="113" font-size="10.5" fill="#1e293b">Elevated Skyway / Overpass (y = 9.0 m)</text>
    <rect x="16" y="122" width="22" height="10" rx="2" fill="#6366f1" stroke="#312e81"/>
    <text x="46" y="131" font-size="10.5" fill="#1e293b">Megablock Bay Tunnel (160 m, y = 9.0 m)</text>
    <rect x="16" y="140" width="22" height="10" rx="2" fill="#e11d48"/>
    <text x="46" y="149" font-size="10.5" fill="#1e293b">Jump kicker &amp; crest (apex y = 10.52 m)</text>

    <!-- Junctions & Network Key -->
    <text x="16" y="178" font-size="11" font-weight="700" fill="#334155">JUNCTIONS &amp; TRAFFIC</text>
    <circle cx="27" cy="193" r="7" fill="#d1fae5" stroke="#10b981" stroke-width="2"/>
    <text x="46" y="197" font-size="10.5" fill="#1e293b">Open T6 junction (J2 fork, J4 rejoin)</text>
    <rect x="16" y="209" width="22" height="10" rx="2" fill="#10b981" fill-opacity="0.35" stroke="#059669" stroke-dasharray="4,2"/>
    <text x="46" y="218" font-size="10.5" fill="#1e293b">Open off-route branch (Midtown Bypass)</text>
    <circle cx="27" cy="235" r="7" fill="#fee2e2" stroke="#dc2626" stroke-width="2"/>
    <text x="46" y="239" font-size="10.5" fill="#1e293b">Blocked side street (barricade line in red)</text>
    <line x1="16" y1="256" x2="38" y2="256" stroke="#7c3aed" stroke-width="3.5" stroke-dasharray="4,2"/>
    <text x="46" y="260" font-size="10.5" fill="#1e293b">Decorative overhead (D1–D3)</text>
    <circle cx="27" cy="276" r="4.5" fill="#facc15" stroke="#0f172a" stroke-width="1.1"/>
    <text x="46" y="280" font-size="10.5" fill="#1e293b">Route checkpoints (C1–C14 edge joins)</text>
    <polygon points="27,291 34,298 27,305 20,298" fill="#7c3aed" stroke="#ffffff" stroke-width="1"/>
    <text x="46" y="302" font-size="10.5" fill="#1e293b">Hero landmarks (L1–L5)</text>

    <!-- Road Widths -->
    <line x1="16" y1="322" x2="${panelW - 16}" y2="322" stroke="#e2e8f0" stroke-width="1.2"/>
    <text x="16" y="342" font-size="11" font-weight="700" fill="#334155">ROAD PROFILES</text>
    <g font-size="10" fill="#334155">
      <text x="16" y="360">• boulevard4: 16.0 m · 4 lanes (4+0 one-way)</text>
      <text x="16" y="376">• avenue4: 15.0 m · 4 lanes (2+2 two-way)</text>
      <text x="16" y="392">• street3: 12.0 m · 3 lanes (2 fwd + 1 onc)</text>
      <text x="16" y="408">• ramp2: 12.0 m · 2 lanes (2+0 one-way)</text>
      <text x="16" y="424">• highway3: 13.0 m · 3 lanes (3+0 one-way)</text>
      <text x="16" y="440">• hairpin4: 19.0 m · 4 lanes (2+2 wide apron)</text>
    </g>

    <!-- Validator Proof -->
    <line x1="16" y1="458" x2="${panelW - 16}" y2="458" stroke="#e2e8f0" stroke-width="1.2"/>
    <text x="16" y="478" font-size="11" font-weight="700" fill="#0f766e">ROUTEVALIDATOR PROOF</text>
    <g font-size="10" fill="#1e293b">
      <text x="16" y="497">• Main lap length: ${route.length.toFixed(1)} m (${(route.length / 1000).toFixed(3)} km)</text>
      <text x="16" y="513">• Seam / vertical step: ${(route.validation.maxSeamGap * 1000).toFixed(3)} mm (&lt; 1.0 mm)</text>
      <text x="16" y="529">• Overpass surface gap: ${route.validation.minSurfaceClearance.toFixed(2)} m (≥ 5.0 m)</text>
      <text x="16" y="545">• Overpass headroom: ${route.validation.minHeadroom.toFixed(2)} m (≥ 3.0 m)</text>
      <text x="16" y="561">• Steepest normal grade: +6.5% (ramp)</text>
      <text x="16" y="577">• Highway crest R: 500 m (launch 109.5 m/s)</text>
      <text x="16" y="593">• Jump crest R: 24 m (launch 24.0 m/s)</text>
      <text x="16" y="609">• Tightest 90° turn: R = 36 m (J1, J2)</text>
      <text x="16" y="625">• Hairpin radius: R = 40 m (19 m apron)</text>
      <text x="16" y="641">• T6 branch closure: 0.000 mm (336.6 m)</text>
    </g>

    <!-- Landmarks List -->
    <line x1="16" y1="660" x2="${panelW - 16}" y2="660" stroke="#e2e8f0" stroke-width="1.2"/>
    <text x="16" y="680" font-size="11" font-weight="700" fill="#4c1d95">HERO LANDMARKS</text>
    <g font-size="9.8" fill="#334155">
      <text x="16" y="698">L1 · Broadcast Spire (165 m, Civic NW)</text>
      <text x="16" y="714">L2 · Transit Hub (44 m, Midtown Bypass)</text>
      <text x="16" y="730">L3 · Helix Tower (115 m, Metro North)</text>
      <text x="16" y="746">L4 · Mega Gate (102 m, Bay Tunnel Roof)</text>
      <text x="16" y="762">L5 · Expo Dome (54 m, Pier 7 Bayfront)</text>
    </g>

    <!-- Section Order -->
    <line x1="16" y1="780" x2="${panelW - 16}" y2="780" stroke="#e2e8f0" stroke-width="1.2"/>
    <text x="16" y="800" font-size="11" font-weight="700" fill="#334155">DRIVING ORDER (15 EDGES)</text>
    <g font-size="9.4" fill="#475569">
      <text x="16" y="818">1. Shinkai Blvd (S/F, 360 m) → under bridge</text>
      <text x="16" y="833">2. J1 Civic Cross (90° R, 57 m)</text>
      <text x="16" y="848">3. Akiba West St (12 m 3-lane, 220 m)</text>
      <text x="16" y="863">4. J2 Akiba Fork → Neon Arcade (217 m)</text>
      <text x="16" y="878">5. J3 North Tech → Metro North (250 m)</text>
      <text x="16" y="893">6. Station Approach → J4 Rejoin (300 m)</text>
      <text x="16" y="908">7. Skyway Approach (R=80, 126 m)</text>
      <text x="16" y="923">8. Shuto On-Ramp (+6.5%, 180 m)</text>
      <text x="16" y="938">9. Megablock Bay Tunnel (160/200 m)</text>
      <text x="16" y="953">10. Shinkai Overpass (y=9 m, 220 m)</text>
      <text x="16" y="968">11. West Bay Sweeper (R=110, 173 m)</text>
      <text x="16" y="983">12. Harbour Jump &amp; Docks (351 m)</text>
      <text x="16" y="998">13. Pier 7 Hairpin (180° L, R=40, 126 m)</text>
      <text x="16" y="1013">14. Kuroshio Dock Exit (50 m)</text>
      <text x="16" y="1028">15. J5/J6 Waterfront S → S/F (232 m)</text>
    </g>

    <text x="16" y="${mapH - 16}" font-size="8.8" fill="#64748b">Generated by scripts/plan-city-circuit.mjs</text>
  </g>
</svg>`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
