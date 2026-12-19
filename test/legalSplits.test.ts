import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { resetLateral } from '../src/game/resetSpot';
import { raceSystem } from '../src/game/systems/race';
import { minimapOutline } from '../src/game/systems/raceHud';
import { createWorld, type CarEntity } from '../src/game/world';
import type { DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection, type NetworkRouteDefinition, type RoadProfile, type VerticalSegment } from '../src/track/route';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import type { TrackDef } from '../src/tracks/registry';
import { outline } from '../src/ui/circuit';

const DT = 1 / 120;
const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const PROFILES: Record<string, RoadProfile> = {
  wide: {
    leftWidth: 9,
    rightWidth: 9,
    bank: 0,
    lanes: [
      { id: 'fwd1', centre: -3.5, direction: 1 },
      { id: 'fwd2', centre: 3.5, direction: 1 },
    ],
    leftBarrier: barrier(-9.4),
    rightBarrier: barrier(9.4),
  },
  narrow: {
    leftWidth: 5.5,
    rightWidth: 5.5,
    bank: 0,
    lanes: [
      { id: 'fwd1', centre: -2.5, direction: 1 },
      { id: 'fwd2', centre: 2.5, direction: 1 },
    ],
    leftBarrier: barrier(-5.9),
    rightBarrier: barrier(5.9),
  },
};

function makeCubicSplitFixture(): NetworkRouteDefinition {
  const R = 120;
  const a = (22 * Math.PI) / 180;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const legLen = 15;
  const arcLen = R * a;
  const joinLen = arcLen + legLen;

  const zSplitStart = 120;
  const zMidStart = zSplitStart + R * sinA + legLen * cosA; // 178.859...
  const zMidEnd = zMidStart + 200;
  const zRejoinEnd = zMidEnd + legLen * cosA + R * sinA;

  const mArcX = -R + R * cosA;
  const mArcZ = zSplitStart + R * sinA;
  const m1x = mArcX - legLen * sinA;
  const m1z = zMidStart;
  const bArcX = -mArcX;
  const bArcZ = mArcZ;
  const b1x = -m1x;
  const b1z = zMidStart;

  const m2x = m1x;
  const m2z = zMidEnd;
  const mRejArcX = mArcX;
  const mRejArcZ = zRejoinEnd - R * sinA;
  const b2x = b1x;
  const b2z = zMidEnd;
  const bRejArcX = bArcX;
  const bRejArcZ = mRejArcZ;

  return {
    startS: 50,
    profiles: PROFILES,
    visualOnlyStructures: true,
    edges: [
      {
        id: 'approach',
        profile: 'wide',
        plan: [{ kind: 'line', from: [0, 0], to: [0, zSplitStart] }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'jSplitMain',
        profile: 'wide',
        profileKeys: [{ u: 0, profile: 'wide' }, { u: joinLen, profile: 'narrow' }],
        plan: [
          { kind: 'arc', center: [-R, zSplitStart], radius: R, startAngle: 0, sweep: a },
          { kind: 'line', from: [mArcX, mArcZ], to: [m1x, m1z] },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J1' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J1' }],
      },
      {
        id: 'mainLeg',
        profile: 'narrow',
        plan: [{
          kind: 'cubic',
          controls: [[m1x, m1z], [m1x - sinA * 65, m1z + cosA * 65], [m2x - sinA * 65, m2z - cosA * 65], [m2x, m2z]],
        }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'jRejoinMain',
        profile: 'narrow',
        profileKeys: [{ u: 0, profile: 'narrow' }, { u: joinLen, profile: 'wide' }],
        plan: [
          { kind: 'line', from: [m2x, m2z], to: [mRejArcX, mRejArcZ] },
          { kind: 'arc', center: [-R, zRejoinEnd], radius: R, startAngle: -a, sweep: a },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J2' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J2' }],
      },
      {
        id: 'jSplitBranch',
        profile: 'wide',
        profileKeys: [{ u: 0, profile: 'wide' }, { u: joinLen, profile: 'narrow' }],
        plan: [
          { kind: 'arc', center: [R, zSplitStart], radius: R, startAngle: Math.PI, sweep: -a },
          { kind: 'line', from: [bArcX, bArcZ], to: [b1x, b1z] },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J1' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J1' }],
      },
      {
        id: 'branchLeg',
        profile: 'narrow',
        plan: [{
          kind: 'cubic',
          controls: [[b1x, b1z], [b1x + sinA * 95, b1z + cosA * 95], [b2x + sinA * 95, b2z - cosA * 95], [b2x, b2z]],
        }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'jRejoinBranch',
        profile: 'narrow',
        profileKeys: [{ u: 0, profile: 'narrow' }, { u: joinLen, profile: 'wide' }],
        plan: [
          { kind: 'line', from: [b2x, b2z], to: [bRejArcX, bRejArcZ] },
          { kind: 'arc', center: [R, zRejoinEnd], radius: R, startAngle: Math.PI + a, sweep: -a },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J2' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J2' }],
      },
      {
        id: 'rejoinExit',
        profile: 'wide',
        plan: [{ kind: 'line', from: [0, zRejoinEnd], to: [0, 520] }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'northArc',
        profile: 'wide',
        plan: [{ kind: 'arc', center: [-150, 520], radius: 150, startAngle: 0, sweep: Math.PI }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'westStraight',
        profile: 'wide',
        plan: [{ kind: 'line', from: [-300, 520], to: [-300, 0] }],
        vertical: { startY: 0, segments: [] },
      },
      {
        id: 'southArc',
        profile: 'wide',
        plan: [{ kind: 'arc', center: [-150, 0], radius: 150, startAngle: Math.PI, sweep: Math.PI }],
        vertical: { startY: 0, segments: [] },
      },
    ],
    route: [
      { edgeId: 'approach', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'mainLeg', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 'rejoinExit', direction: 1 },
      { edgeId: 'northArc', direction: 1 },
      { edgeId: 'westStraight', direction: 1 },
      { edgeId: 'southArc', direction: 1 },
    ],
    junctions: [
      {
        id: 'J1',
        y: 0,
        cornerRadius: 4,
        approaches: [
          { edgeId: 'approach', attach: 'end' },
          { edgeId: 'branchLeg', attach: 'start' },
          { edgeId: 'mainLeg', attach: 'start' },
        ],
        connectors: [
          { id: 'cMain1', fromEdgeId: 'approach', fromLaneId: 'fwd1', toEdgeId: 'mainLeg', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
          { id: 'cMain2', fromEdgeId: 'approach', fromLaneId: 'fwd2', toEdgeId: 'mainLeg', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
          { id: 'cBr1', fromEdgeId: 'approach', fromLaneId: 'fwd1', toEdgeId: 'branchLeg', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
          { id: 'cBr2', fromEdgeId: 'approach', fromLaneId: 'fwd2', toEdgeId: 'branchLeg', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
        ],
      },
      {
        id: 'J2',
        y: 0,
        cornerRadius: 4,
        approaches: [
          { edgeId: 'rejoinExit', attach: 'start' },
          { edgeId: 'mainLeg', attach: 'end' },
          { edgeId: 'branchLeg', attach: 'end' },
        ],
        connectors: [
          { id: 'rMain1', fromEdgeId: 'mainLeg', fromLaneId: 'fwd1', toEdgeId: 'rejoinExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
          { id: 'rMain2', fromEdgeId: 'mainLeg', fromLaneId: 'fwd2', toEdgeId: 'rejoinExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
          { id: 'rBr1', fromEdgeId: 'branchLeg', fromLaneId: 'fwd1', toEdgeId: 'rejoinExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
          { id: 'rBr2', fromEdgeId: 'branchLeg', fromLaneId: 'fwd2', toEdgeId: 'rejoinExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
        ],
      },
    ],
    legalSplits: [
      {
        id: 'testSplit',
        splitJunctionId: 'J1',
        rejoinJunctionId: 'J2',
        mainEdgeIds: ['jSplitMain', 'mainLeg', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'branchLeg', 'jRejoinBranch'],
      },
    ],
  };
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

function buildFixtureWorld(def: NetworkRouteDefinition) {
  const route = new NetworkRoute(def);
  const physics = new PhysicsWorld(route);
  const phys = new CarPhysics(route, physics);
  const car: CarEntity = { role: 'player', phys, driver: null };
  const world = createWorld(route, [car]);
  cleanups.push(() => physics.free());
  return { route, physics, phys, car, world };
}

/** Drive a lap along canonical centreline or forcing `targetSplitId` branch samples via simple pure-pursuit. */
function drivePathLap(route: NetworkRoute, forceBranch: boolean): { laps: number; wrongWayTriggered: boolean; branchEntered: boolean } {
  const physics = new PhysicsWorld(route);
  cleanups.push(() => physics.free());
  const phys = new CarPhysics(route, physics);
  const car: CarEntity = { role: 'player', phys, driver: null };
  const world = createWorld(route, [car]);
  const bus = new EventBus<GameEvents>();
  let wrongWayTriggered = false;
  bus.on('wrongWay', ({ on }) => { if (on) wrongWayTriggered = true; });
  phys.placeAt(route.startS, 0);
  const sys = raceSystem(world, bus, { countdown: false, laps: 1 });

  const split = route.legalSplits[0];
  const sec = createSection();
  let branchEntered = false;
  for (let step = 0; step < 90 / DT && world.race!.phase !== 'finished'; step++) {
    const targetS = phys.s + 14;
    const ws = route.wrapS(targetS);
    if (forceBranch && ws >= split.mainStartS && ws <= split.mainEndS) {
      route.sampleBranchAtCanonicalS(split.id, ws, sec);
    } else {
      route.sampleAt(targetS, sec);
    }
    const dx = sec.x - phys.x;
    const dz = sec.z - phys.z;
    const fx = Math.sin(phys.heading);
    const fz = Math.cos(phys.heading);
    const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    const inp: DriveInput = {
      steer: Math.max(-1, Math.min(1, ang * 2.5)),
      throttle: phys.fwdSpeed < 48 ? 1 : 0,
      brake: phys.fwdSpeed > 52 ? 0.4 : 0,
      handbrake: false,
      nitro: false,
    };
    phys.drive(inp, DT);
    physics.step(DT);
    phys.afterStep(0, 0, 0, DT);
    sys.step!(DT);
    if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) branchEntered = true;
  }
  return {
    laps: world.race!.cars.get(car)!.lapTimes.length,
    wrongWayTriggered,
    branchEntered,
  };
}

describe('Dual-branch legal splits (NetworkRoute + race + AI + UI)', () => {
  it('compiles legalSplit and validates seams, junctions and branch lengths', () => {
    const def = makeCubicSplitFixture();
    const route = new NetworkRoute(def);
    expect(route.legalSplits).toHaveLength(1);
    const split = route.legalSplits[0];
    expect(split.id).toBe('testSplit');
    expect(split.branchLength).toBeGreaterThan(split.mainLength);
    expect(route.junctionById('J1')!.internalViaEdgeIds).toEqual(expect.arrayContaining(['jSplitMain', 'jSplitBranch']));
    expect(route.junctionById('J2')!.internalViaEdgeIds).toEqual(expect.arrayContaining(['jRejoinMain', 'jRejoinBranch']));
  });

  it('rejects invalid legalSplits definitions cleanly', () => {
    const base = makeCubicSplitFixture();
    expect(() => new NetworkRoute({
      ...base,
      legalSplits: [base.legalSplits![0], base.legalSplits![0]],
    })).toThrow(/Duplicate legalSplit id/);

    expect(() => new NetworkRoute({
      ...base,
      legalSplits: [{ ...base.legalSplits![0], splitJunctionId: 'NO_SUCH' }],
    })).toThrow(/unknown splitJunctionId/);

    expect(() => new NetworkRoute({
      ...base,
      legalSplits: [{ ...base.legalSplits![0], mainEdgeIds: ['jSplitMain', 'northArc'] }],
    })).toThrow(/contiguous slice/);

    expect(() => new NetworkRoute({
      ...base,
      legalSplits: [{ ...base.legalSplits![0], branchEdgeIds: ['approach'] }],
    })).toThrow(/already in route/);

    // Seam mismatch between consecutive branch edges (reversed order).
    expect(() => new NetworkRoute({
      ...base,
      legalSplits: [{ ...base.legalSplits![0], branchEdgeIds: ['jSplitBranch', 'jRejoinBranch', 'branchLeg'] }],
    })).toThrow(/Seam/);
  });

  it('projects continuously across approach -> J1 branch -> J2 rejoin -> exit without s jumps', () => {
    const route = new NetworkRoute(makeCubicSplitFixture());
    const split = route.legalSplits[0];
    const sec = createSection();
    let prevProj = route.project(0, 0, 110)!;
    expect(route.legalSplitIdForHint(prevProj.hint)).toBeUndefined();

    // Walk all along the branch at 5 m steps from u=8 to branchLength-5, then exit onto rejoinExit.
    for (let u = 8; u <= split.branchLength - 5; u += 5) {
      route.sampleBranchAt(split.id, u, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevProj.hint)!;
      expect(p).toBeDefined();
      // Beyond the shared 18 m Y-mouth throat (u >= 25), projection switches cleanly onto the branch centreline.
      if (u >= 25 && u <= split.branchLength - 25) {
        expect(route.legalSplitIdForHint(p.hint)).toBe('testSplit');
        expect(Math.abs(p.lateral)).toBeLessThan(0.05);
      } else {
        expect(Math.abs(p.lateral)).toBeLessThan(2.0);
      }
      expect(p.s).toBeGreaterThanOrEqual(prevProj.s - 1e-6);
      prevProj = p;
    }
    // Step 10 m into rejoinExit -> cleanly returns to main route occurrence hint.
    route.sampleAt(split.mainEndS + 10, sec);
    const exited = route.project(sec.x, sec.position.y, sec.z, prevProj.hint)!;
    expect(exited.hint.occurrence).toBeGreaterThanOrEqual(0);
    expect(exited.hint.edgeId).toBe('rejoinExit');
    expect(exited.s).toBeCloseTo(split.mainEndS + 10, 1);
  });

  it('completes laps cleanly on BOTH main and branch without triggering WRONG WAY, while keeping Shinkai midtown strict', () => {
    const route = new NetworkRoute(makeCubicSplitFixture());
    const mainRes = drivePathLap(route, false);
    expect(mainRes.laps).toBe(1);
    expect(mainRes.wrongWayTriggered).toBe(false);
    expect(mainRes.branchEntered).toBe(false);

    const branchRes = drivePathLap(route, true);
    expect(branchRes.laps).toBe(1);
    expect(branchRes.wrongWayTriggered).toBe(false);
    expect(branchRes.branchEntered).toBe(true);

    // Non-split NetworkRoute invariant (Shinkai Bay): zero legalSplits.
    const shinkai = new NetworkRoute(SHINKAI_BAY_TRACK);
    expect(shinkai.legalSplits).toHaveLength(0);
  });

  it('supports resetLateral + placeAt mid-branch on branch coordinates', () => {
    const { route, phys, world } = buildFixtureWorld(makeCubicSplitFixture());
    const split = route.legalSplits[0];
    const midCanonicalS = 0.5 * (split.mainStartS + split.mainEndS);
    const sec = createSection();
    route.sampleBranchAtCanonicalS(split.id, midCanonicalS, sec);

    phys.placeAt(midCanonicalS, 1.5, split.id);
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe('testSplit');
    expect(Math.hypot(phys.x - (sec.x - sec.tz * 1.5), phys.z - (sec.z + sec.tx * 1.5))).toBeLessThan(0.15);

    const lat = resetLateral(world, phys, phys.s);
    expect(lat).toBe(0);
    phys.placeAt(phys.s, lat, route.legalSplitIdForHint(phys.routeProjection.hint));
    expect(route.legalSplitIdForHint(phys.routeProjection.hint)).toBe('testSplit');
    expect(Math.hypot(phys.x - sec.x, phys.z - sec.z)).toBeLessThan(0.15);
  });

  it('drives AI deterministically across both split legs and replays bit-identically after reset(false)', () => {
    const def = makeCubicSplitFixture();
    const route = new NetworkRoute(def);
    const split = route.legalSplits[0];
    const seenLegs = new Set<'main' | 'branch'>();

    for (let i = 0; i < 6; i++) {
      const physics = new PhysicsWorld(route);
      cleanups.push(() => physics.free());
      const phys = new CarPhysics(route, physics);
      const ai = new AIDriver(route, 0, 0.96, i * 0.9, 9000 + i * 17, true, 'normal');
      phys.placeAt(split.mainStartS - 80, 0);
      let enteredBranch = false;
      for (let step = 0; step < 12 / DT; step++) {
        const inp = ai.drive(phys, [phys], step * DT, DT);
        phys.drive(inp, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        if (route.legalSplitIdForHint(phys.routeProjection.hint) === split.id) enteredBranch = true;
      }
      seenLegs.add(enteredBranch ? 'branch' : 'main');
    }
    expect(seenLegs.size).toBe(2);

    // Deterministic reset(false) check.
    const physics = new PhysicsWorld(route);
    cleanups.push(() => physics.free());
    const phys = new CarPhysics(route, physics);
    const ai = new AIDriver(route, 0, 0.96, 1.1, 4242, true, 'normal');
    const sampleTrace = () => {
      phys.placeAt(split.mainStartS - 80, 0);
      for (let step = 0; step < 6 / DT; step++) {
        const inp = ai.drive(phys, [phys], step * DT, DT);
        phys.drive(inp, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
      }
      return { x: phys.x, z: phys.z, s: phys.s, hintOcc: phys.routeProjection.hint.occurrence };
    };
    const first = sampleTrace();
    physics.reset();
    phys.reset();
    ai.reset(false);
    const second = sampleTrace();
    expect(second).toEqual(first);
  });

  it('includes legalSplit branch paths inside outline() and minimapOutline() bounds', () => {
    const def = makeCubicSplitFixture();
    const trackDef: TrackDef = {
      id: 'split-test-fixture',
      name: 'Split Fixture',
      selectable: false,
      colour: '#00aaff',
      description: 'Test split',
      build: () => new NetworkRoute(def),
      defaultLaps: 1,
      tags: [],
    };
    const uiOutline = outline(trackDef);
    expect(uiOutline.branches).toHaveLength(1);
    const coords = uiOutline.branches[0].slice(1).split(/[\s,]+/).map(Number);
    for (const c of coords) {
      expect(c).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(c).toBeLessThanOrEqual(290 + 1e-6);
    }

    const hudOutline = minimapOutline(trackDef.build());
    expect(hudOutline.branches).toHaveLength(1);
    expect(hudOutline.branches[0].startsWith('M')).toBe(true);
  });

  it('disambiguates vertically stacked legalSplit legs in NetworkRoute.project() without cross-level snapping (§5.4a)', () => {
    const route = new NetworkRoute(makeStackedSplitFixture({ lowerY: -6.0, upperY: 4.5, upperSlab: 1.0 }));
    const split = route.legalSplits[0];
    expect(split.id).toBe('stackedSplit');
    const sec = createSection();

    // 1. Walk continuously along mainLeg (trench at y = -6.0 m) across the XZ overlap zone:
    // projection stays on canonical main route (never snaps up onto arcadeUpper).
    const mainOcc = route.occurrences.find(o => o.edgeId === 'trenchLower')!;
    let prevMain = route.project(0, 0, 110)!;
    for (let s = mainOcc.startS + 5; s <= mainOcc.endS - 5; s += 5) {
      route.sampleAt(s, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevMain.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBeUndefined();
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(Math.abs(p.lateral)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevMain.s - 1e-6);
      prevMain = p;
    }

    // 2. Walk continuously along branchLeg (upper deck at y = +4.5 m) across the XZ overlap zone:
    // projection stays locked on stackedSplit branch (never snaps down into trenchLower).
    let prevBranch = route.project(0, 0, 110)!;
    for (let u = 25; u <= split.branchLength - 25; u += 5) {
      route.sampleBranchAt(split.id, u, sec);
      const p = route.project(sec.x, sec.position.y, sec.z, prevBranch.hint)!;
      expect(route.legalSplitIdForHint(p.hint)).toBe('stackedSplit');
      expect(Math.abs(p.surfaceY - sec.position.y)).toBeLessThan(0.05);
      expect(Math.abs(p.lateral)).toBeLessThan(0.05);
      expect(p.s).toBeGreaterThanOrEqual(prevBranch.s - 1e-6);
      prevBranch = p;
    }

    // 3. Unhinted & cross-level-hinted projection at the exact XZ crossing midpoint (x = 0, z ~ 296.4):
    const midS = 0.5 * (mainOcc.startS + mainOcc.endS);
    const mainMidSec = route.sampleAt(midS, createSection());
    const branchMidSec = route.sampleBranchAt(split.id, 0.5 * split.branchLength, createSection());
    expect(Math.hypot(mainMidSec.x - branchMidSec.x, mainMidSec.z - branchMidSec.z)).toBeLessThan(0.1);
    expect(mainMidSec.position.y).toBeCloseTo(-6.0, 2);
    expect(branchMidSec.position.y).toBeCloseTo(4.5, 2);

    const unhintedLower = route.project(mainMidSec.x, mainMidSec.position.y, mainMidSec.z)!;
    expect(route.legalSplitIdForHint(unhintedLower.hint)).toBeUndefined();
    expect(unhintedLower.surfaceY).toBeCloseTo(-6.0, 1);

    const unhintedUpper = route.project(branchMidSec.x, branchMidSec.position.y, branchMidSec.z)!;
    expect(route.legalSplitIdForHint(unhintedUpper.hint)).toBe('stackedSplit');
    expect(unhintedUpper.surfaceY).toBeCloseTo(4.5, 1);

    // Cross-level stale hints must still resolve to the car's actual vertical deck:
    const crossFromUpperToLower = route.project(mainMidSec.x, mainMidSec.position.y, mainMidSec.z, unhintedUpper.hint)!;
    expect(route.legalSplitIdForHint(crossFromUpperToLower.hint)).toBeUndefined();
    expect(crossFromUpperToLower.surfaceY).toBeCloseTo(-6.0, 1);

    const crossFromLowerToUpper = route.project(branchMidSec.x, branchMidSec.position.y, branchMidSec.z, unhintedLower.hint)!;
    expect(route.legalSplitIdForHint(crossFromLowerToUpper.hint)).toBe('stackedSplit');
    expect(crossFromLowerToUpper.surfaceY).toBeCloseTo(4.5, 1);

    // 4. Airborne (+2.5 m above upper deck -> y = +7.0 m, both tier 1) even offset toward mainLeg centreline
    // must select the upper deck (tier 1 vertical preference), never snap down to -6.0 m trench:
    const airX = mainMidSec.x - mainMidSec.tz * 1.5;
    const airZ = mainMidSec.z + mainMidSec.tx * 1.5;
    const airborneUpper = route.project(airX, branchMidSec.position.y + 2.5, airZ)!;
    expect(route.legalSplitIdForHint(airborneUpper.hint)).toBe('stackedSplit');
    expect(airborneUpper.surfaceY).toBeCloseTo(4.5, 1);
  });

  it('enforces MIN_DECK_SURFACE_CLEARANCE >= 5.0 m and MIN_DECK_HEADROOM >= 3.0 m across overlapping split legs (§5.4b)', () => {
    const valid = new NetworkRoute(makeStackedSplitFixture({ lowerY: -6.0, upperY: 4.5, upperSlab: 1.0 }));
    expect(valid.validation.minSurfaceClearance).toBeGreaterThanOrEqual(5.0);
    expect(valid.validation.minHeadroom).toBeGreaterThanOrEqual(3.0);
    expect(valid.validation.minSurfaceClearance).toBeCloseTo(10.5, 1);
    expect(valid.validation.minHeadroom).toBeCloseTo(9.5, 1);

    // Surface separation < 5.0 m must throw Deck clearance violation:
    expect(() => new NetworkRoute(makeStackedSplitFixture({ lowerY: -2.0, upperY: 2.2, upperSlab: 0 })))
      .toThrow(/Deck clearance violation/);

    // Surface separation >= 5.0 m (5.4 m) but slab thickness 2.8 m -> 2.6 m headroom < 3.0 m must throw:
    expect(() => new NetworkRoute(makeStackedSplitFixture({ lowerY: -2.0, upperY: 3.4, upperSlab: 2.8 })))
      .toThrow(/Deck headroom violation/);
  });
});

function makeStackedDipVertical(planLen: number, peakY: number): VerticalSegment[] {
  if (Math.abs(peakY) < 1e-6) return [];
  const sign = peakY >= 0 ? 1 : -1;
  const g = sign * 0.08;
  const r1 = 120;
  const r2 = 200;
  const l1 = r1 * Math.abs(g);
  const l2 = r2 * Math.abs(g);
  const lMid = (peakY - 0.5 * g * (l1 + l2)) / g;
  const lead = 6;
  const midFlat = planLen - 2 * lead - 2 * (l1 + lMid + l2);
  if (midFlat < 0) throw new Error(`Stacked fixture dip too short: midFlat=${midFlat}`);
  return [
    { kind: 'grade', length: lead, grade: 0 },
    { kind: 'curve', radius: r1, fromGrade: 0, toGrade: g },
    { kind: 'grade', length: lMid, grade: g },
    { kind: 'curve', radius: r2, fromGrade: g, toGrade: 0 },
    { kind: 'grade', length: midFlat, grade: 0 },
    { kind: 'curve', radius: r2, fromGrade: 0, toGrade: -g },
    { kind: 'grade', length: lMid, grade: -g },
    { kind: 'curve', radius: r1, fromGrade: -g, toGrade: 0 },
    { kind: 'grade', length: lead, grade: 0 },
  ];
}

function makeStackedSplitFixture(opts?: { lowerY?: number; upperY?: number; upperSlab?: number }): NetworkRouteDefinition {
  const lowerY = opts?.lowerY ?? -6.0;
  const upperY = opts?.upperY ?? 4.5;
  const upperSlab = opts?.upperSlab ?? 1.0;

  const R = 120;
  const a = (22 * Math.PI) / 180;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const legLen = 15;
  const joinLen = R * a + legLen;

  const zSplitStart = 120;
  const mArcX = -R + R * cosA;
  const mArcZ = zSplitStart + R * sinA;
  const m1x = mArcX - legLen * sinA;
  const m1z = mArcZ + legLen * cosA;
  const bArcX = -mArcX;
  const bArcZ = mArcZ;
  const b1x = -m1x;
  const b1z = m1z;

  // X-braid crossing: mainLeg goes (m1x, m1z) -> (b1x, zMidEnd); branchLeg goes (b1x, m1z) -> (m1x, zMidEnd).
  const Rc = 60;
  const stepArc = (x: number, z: number, psi: number, r: number, dPsi: number) => {
    const s = dPsi >= 0 ? 1 : -1;
    const a0 = psi - s * Math.PI / 2;
    const cx = x - r * Math.cos(a0);
    const cz = z - r * Math.sin(a0);
    const a1 = a0 + dPsi;
    return { x: cx + r * Math.cos(a1), z: cz + r * Math.sin(a1), psi: psi + dPsi, cx, cz, a0, a1 };
  };
  const psiM = Math.PI / 2 + a;
  const mP1 = { x: m1x + 20 * Math.cos(psiM), z: m1z + 20 * Math.sin(psiM) };
  const mA1 = stepArc(mP1.x, mP1.z, psiM, Rc, -2 * a);
  const Ldiag = (-2 * mA1.x) / Math.cos(mA1.psi);
  const mP3 = { x: mA1.x + Ldiag * Math.cos(mA1.psi), z: mA1.z + Ldiag * Math.sin(mA1.psi) };
  const mA2 = stepArc(mP3.x, mP3.z, mA1.psi, Rc, 2 * a);
  const mP5 = { x: mA2.x + 20 * Math.cos(mA2.psi), z: mA2.z + 20 * Math.sin(mA2.psi) };
  const zMidEnd = mP5.z;
  const braidLen = 20 + Rc * 2 * a + Ldiag + Rc * 2 * a + 20;

  const psiB = Math.PI / 2 - a;
  const bP1 = { x: b1x + 20 * Math.cos(psiB), z: b1z + 20 * Math.sin(psiB) };
  const bA1 = stepArc(bP1.x, bP1.z, psiB, Rc, 2 * a);
  const bP3 = { x: bA1.x + Ldiag * Math.cos(bA1.psi), z: bA1.z + Ldiag * Math.sin(bA1.psi) };
  const bA2 = stepArc(bP3.x, bP3.z, bA1.psi, Rc, -2 * a);

  const zRejoinEnd = zMidEnd + legLen * cosA + R * sinA;
  const mRejArcX = bArcX;
  const mRejArcZ = zRejoinEnd - R * sinA;
  const bRejArcX = mArcX;
  const bRejArcZ = mRejArcZ;

  return {
    startS: 50,
    profiles: PROFILES,
    visualOnlyStructures: true,
    edges: [
      { id: 'approach', profile: 'wide', plan: [{ kind: 'line', from: [0, 0], to: [0, zSplitStart] }], vertical: { startY: 0, segments: [] } },
      {
        id: 'jSplitMain',
        profile: 'wide',
        profileKeys: [{ u: 0, profile: 'wide' }, { u: joinLen, profile: 'narrow' }],
        plan: [
          { kind: 'arc', center: [-R, zSplitStart], radius: R, startAngle: 0, sweep: a },
          { kind: 'line', from: [mArcX, mArcZ], to: [m1x, m1z] },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J1' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J1' }],
      },
      {
        id: 'trenchLower',
        profile: 'narrow',
        plan: [
          { kind: 'line', from: [m1x, m1z], to: [mP1.x, mP1.z] },
          { kind: 'arc', center: [mA1.cx, mA1.cz], radius: Rc, startAngle: mA1.a0, sweep: -2 * a },
          { kind: 'line', from: [mA1.x, mA1.z], to: [mP3.x, mP3.z] },
          { kind: 'arc', center: [mA2.cx, mA2.cz], radius: Rc, startAngle: mA2.a0, sweep: 2 * a },
          { kind: 'line', from: [mA2.x, mA2.z], to: [b1x, zMidEnd] },
        ],
        vertical: { startY: 0, segments: makeStackedDipVertical(braidLen, lowerY) },
      },
      {
        id: 'jRejoinMain',
        profile: 'narrow',
        profileKeys: [{ u: 0, profile: 'narrow' }, { u: joinLen, profile: 'wide' }],
        plan: [
          { kind: 'line', from: [b1x, zMidEnd], to: [mRejArcX, mRejArcZ] },
          { kind: 'arc', center: [R, zRejoinEnd], radius: R, startAngle: Math.PI + a, sweep: -a },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J2' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J2' }],
      },
      {
        id: 'jSplitBranch',
        profile: 'wide',
        profileKeys: [{ u: 0, profile: 'wide' }, { u: joinLen, profile: 'narrow' }],
        plan: [
          { kind: 'arc', center: [R, zSplitStart], radius: R, startAngle: Math.PI, sweep: -a },
          { kind: 'line', from: [bArcX, bArcZ], to: [b1x, b1z] },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J1' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J1' }],
      },
      {
        id: 'arcadeUpper',
        profile: 'narrow',
        slabThickness: upperSlab,
        plan: [
          { kind: 'line', from: [b1x, b1z], to: [bP1.x, bP1.z] },
          { kind: 'arc', center: [bA1.cx, bA1.cz], radius: Rc, startAngle: bA1.a0, sweep: 2 * a },
          { kind: 'line', from: [bA1.x, bA1.z], to: [bP3.x, bP3.z] },
          { kind: 'arc', center: [bA2.cx, bA2.cz], radius: Rc, startAngle: bA2.a0, sweep: -2 * a },
          { kind: 'line', from: [bA2.x, bA2.z], to: [m1x, zMidEnd] },
        ],
        vertical: { startY: 0, segments: makeStackedDipVertical(braidLen, upperY) },
      },
      {
        id: 'jRejoinBranch',
        profile: 'narrow',
        profileKeys: [{ u: 0, profile: 'narrow' }, { u: joinLen, profile: 'wide' }],
        plan: [
          { kind: 'line', from: [m1x, zMidEnd], to: [bRejArcX, bRejArcZ] },
          { kind: 'arc', center: [-R, zRejoinEnd], radius: R, startAngle: -a, sweep: a },
        ],
        vertical: { startY: 0, segments: [] },
        barrierGaps: [{ side: -1, startU: 0, endU: joinLen, junctionId: 'J2' }, { side: 1, startU: 0, endU: joinLen, junctionId: 'J2' }],
      },
      { id: 'rejoinExit', profile: 'wide', plan: [{ kind: 'line', from: [0, zRejoinEnd], to: [0, 620] }], vertical: { startY: 0, segments: [] } },
      { id: 'northArc', profile: 'wide', plan: [{ kind: 'arc', center: [-150, 620], radius: 150, startAngle: 0, sweep: Math.PI }], vertical: { startY: 0, segments: [] } },
      { id: 'westStraight', profile: 'wide', plan: [{ kind: 'line', from: [-300, 620], to: [-300, 0] }], vertical: { startY: 0, segments: [] } },
      { id: 'southArc', profile: 'wide', plan: [{ kind: 'arc', center: [-150, 0], radius: 150, startAngle: Math.PI, sweep: Math.PI }], vertical: { startY: 0, segments: [] } },
    ],
    route: [
      { edgeId: 'approach', direction: 1 },
      { edgeId: 'jSplitMain', direction: 1 },
      { edgeId: 'trenchLower', direction: 1 },
      { edgeId: 'jRejoinMain', direction: 1 },
      { edgeId: 'rejoinExit', direction: 1 },
      { edgeId: 'northArc', direction: 1 },
      { edgeId: 'westStraight', direction: 1 },
      { edgeId: 'southArc', direction: 1 },
    ],
    junctions: [
      {
        id: 'J1',
        y: 0,
        cornerRadius: 4,
        approaches: [
          { edgeId: 'approach', attach: 'end' },
          { edgeId: 'arcadeUpper', attach: 'start' },
          { edgeId: 'trenchLower', attach: 'start' },
        ],
        connectors: [
          { id: 'cMain1', fromEdgeId: 'approach', fromLaneId: 'fwd1', toEdgeId: 'trenchLower', toLaneId: 'fwd1', viaEdgeId: 'jSplitMain' },
          { id: 'cMain2', fromEdgeId: 'approach', fromLaneId: 'fwd2', toEdgeId: 'trenchLower', toLaneId: 'fwd2', viaEdgeId: 'jSplitMain' },
          { id: 'cBr1', fromEdgeId: 'approach', fromLaneId: 'fwd1', toEdgeId: 'arcadeUpper', toLaneId: 'fwd1', viaEdgeId: 'jSplitBranch', offRoute: true },
          { id: 'cBr2', fromEdgeId: 'approach', fromLaneId: 'fwd2', toEdgeId: 'arcadeUpper', toLaneId: 'fwd2', viaEdgeId: 'jSplitBranch', offRoute: true },
        ],
      },
      {
        id: 'J2',
        y: 0,
        cornerRadius: 4,
        approaches: [
          { edgeId: 'rejoinExit', attach: 'start' },
          { edgeId: 'arcadeUpper', attach: 'end' },
          { edgeId: 'trenchLower', attach: 'end' },
        ],
        connectors: [
          { id: 'rMain1', fromEdgeId: 'trenchLower', fromLaneId: 'fwd1', toEdgeId: 'rejoinExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinMain' },
          { id: 'rMain2', fromEdgeId: 'trenchLower', fromLaneId: 'fwd2', toEdgeId: 'rejoinExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinMain' },
          { id: 'rBr1', fromEdgeId: 'arcadeUpper', fromLaneId: 'fwd1', toEdgeId: 'rejoinExit', toLaneId: 'fwd1', viaEdgeId: 'jRejoinBranch', offRoute: true },
          { id: 'rBr2', fromEdgeId: 'arcadeUpper', fromLaneId: 'fwd2', toEdgeId: 'rejoinExit', toLaneId: 'fwd2', viaEdgeId: 'jRejoinBranch', offRoute: true },
        ],
      },
    ],
    legalSplits: [
      {
        id: 'stackedSplit',
        splitJunctionId: 'J1',
        rejoinJunctionId: 'J2',
        mainEdgeIds: ['jSplitMain', 'trenchLower', 'jRejoinMain'],
        branchEdgeIds: ['jSplitBranch', 'arcadeUpper', 'jRejoinBranch'],
      },
    ],
  };
}
