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
import { createSection, type NetworkRouteDefinition, type RoadProfile } from '../src/track/route';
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
      traffic: { allowed: false },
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
});
