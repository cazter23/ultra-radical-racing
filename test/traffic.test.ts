import { DEFAULT_CAR } from '../src/car/cars';
import { describe, expect, it, vi } from 'vitest';
import { FlatRoute } from '../src/track/FlatRoute';
import { LegacyLoop } from '../src/track/LegacyLoop';
import { createSection, type RaceRoute } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { accelToPedals, createPedalOutput, idmAcceleration, idmDesiredGap } from '../src/traffic/idm';
import {
  computeBendSpeedLimit,
  computeLookAhead,
  computePursuitSteer,
  computePursuitTarget,
  createPursuitTarget,
  findLaneInSection,
  findPersistentForwardLanes,
  sampleLanePoint,
  wrapEdgeU,
  type LaneCursor,
} from '../src/traffic/laneFollow';
import { createLeaderLookup, TrafficPool } from '../src/traffic/pool';
import {
  computeDensityTarget,
  isPointVisible,
  requiredBrakingGap,
  TrafficSpawner,
  wrapDelta,
  type ExternalVehicle,
  type PlayerReference,
} from '../src/traffic/spawn';
import { TRAFFIC } from '../src/traffic/trafficConfig';

const DT = 1 / 120;

interface NodeProcessLike {
  memoryUsage(): { heapUsed: number };
}

function heapUsedBytes(): number {
  const proc = (globalThis as { process?: NodeProcessLike }).process;
  if (!proc) throw new Error('Expected Node runtime for heap measurement');
  return proc.memoryUsage().heapUsed;
}

/** Simple 1D longitudinal integrator matching `car/handling.ts` (no physics world or CarPhysics). */
function stepLongitudinal1D(state: { x: number; v: number }, throttle: number, brake: number, dt: number): number {
  let fwd = state.v;
  const before = fwd;
  const vmax = DEFAULT_CAR.stats.maxSpeed;
  if (throttle > 0 && fwd < vmax) {
    const r = Math.max(0, fwd) / vmax;
    fwd += DEFAULT_CAR.stats.accel * throttle * (1 - r * r) * dt;
  }
  if (fwd > vmax) fwd -= (fwd - vmax) * 1.2 * dt;
  if (brake > 0) {
    if (fwd > 0.5) fwd = Math.max(0, fwd - DEFAULT_CAR.stats.brake * brake * dt);
    else fwd = Math.max(-DEFAULT_CAR.stats.reverseMax, fwd - DEFAULT_CAR.stats.accel * 0.5 * brake * dt);
  }
  fwd -= fwd * (DEFAULT_CAR.stats.drag + (throttle > 0 ? 0 : 0.15)) * dt;
  state.v = fwd;
  state.x += fwd * dt;
  return (fwd - before) / dt;
}

/** Constructs a `PlayerReference` placed on `route` at distance `u` and lateral offset `lateral`. */
function makePlayer(route: RaceRoute, u: number, speed = 20, lateral = 0): PlayerReference {
  const s = createSection();
  route.sampleAt(route.wrapS(u), s);
  return {
    x: s.position.x + s.right.x * lateral,
    y: s.position.y,
    z: s.position.z + s.right.z * lateral,
    heading: Math.atan2(s.tx, s.tz),
    u: route.wrapS(u),
    speed,
  };
}

/** Constructs an `ExternalVehicle` placed on `route` at distance `u` and lateral offset `lateral`. */
function makeExternal(route: RaceRoute, u: number, lateral: number, speed: number): ExternalVehicle {
  const p = makePlayer(route, u, speed, lateral);
  return { ...p, lateral };
}

/** Captures a deterministic snapshot of all active traffic slots for exact comparison. */
function snapshotActive(pool: TrafficPool) {
  const out: Array<{
    id: number;
    generation: number;
    laneId: string;
    u: number;
    x: number;
    z: number;
    speed: number;
    cruiseSpeed: number;
  }> = [];
  pool.forEachActive((s) => {
    out.push({
      id: s.id,
      generation: s.generation,
      laneId: s.laneId,
      u: s.u,
      x: s.x,
      z: s.z,
      speed: s.speed,
      cruiseSpeed: s.cruiseSpeed,
    });
  });
  return out;
}

describe('traffic core', () => {
  const legacy = new LegacyLoop();
  const testRoute = new FlatRoute(TEST_TRACK);

  describe('laneFollow', () => {
    it('places the pursuit target on the sampled lane centre ahead on both routes', () => {
      const target = createPursuitTarget();
      const scratch = createSection();
      const verify = createSection();

      for (const route of [legacy, testRoute] as const) {
        const edgeId = route.edges[0].id;
        const lanes = findPersistentForwardLanes(route, edgeId);
        expect(lanes.length).toBeGreaterThanOrEqual(2);

        const lookAhead = computeLookAhead(18);
        for (const laneId of lanes) {
          for (const u of [0, 120, route.length * 0.5, route.length - 5]) {
            const cursor: LaneCursor = { edgeId, laneId, direction: 1, u };
            computePursuitTarget(route, cursor, lookAhead, target, scratch);
            expect(target.found).toBe(true);

            const expectedU = route.wrapS(u + lookAhead);
            expect(target.u).toBeCloseTo(expectedU, 6);

            route.sampleAt(expectedU, verify);
            const lane = findLaneInSection(verify, laneId, 1);
            expect(lane).toBeDefined();
            const expectedX = verify.position.x + verify.right.x * lane!.centre;
            const expectedZ = verify.position.z + verify.right.z * lane!.centre;
            expect(target.x).toBeCloseTo(expectedX, 6);
            expect(target.z).toBeCloseTo(expectedZ, 6);
            expect(target.laneCentre).toBeCloseTo(lane!.centre, 6);
            expect(target.tx).toBeCloseTo(verify.tx, 6);
            expect(target.tz).toBeCloseTo(verify.tz, 6);
          }
        }
      }
    });

    it('wraps cleanly across the periodic seam in both directions', () => {
      const target = createPursuitTarget();
      const scratch = createSection();

      for (const route of [legacy, testRoute] as const) {
        const edgeId = route.edges[0].id;
        const laneId = findPersistentForwardLanes(route, edgeId)[0];

        // Forward wrap past length
        const fwd: LaneCursor = { edgeId, laneId, direction: 1, u: route.length - 4 };
        computePursuitTarget(route, fwd, 14, target, scratch);
        expect(target.found).toBe(true);
        expect(target.u).toBeCloseTo(10, 5);

        // Reverse wrap below 0
        const rev: LaneCursor = { edgeId, laneId, direction: -1, u: 4 };
        computePursuitTarget(route, rev, 14, target, scratch);
        expect(target.found).toBe(true);
        expect(target.u).toBeCloseTo(route.length - 10, 5);

        // Negative input to wrapEdgeU wraps into [0, length)
        expect(wrapEdgeU(route, edgeId, -5)).toBeCloseTo(route.length - 5, 5);
        expect(wrapEdgeU(route, edgeId, route.length + 7)).toBeCloseTo(7, 5);
      }
    });

    it('uses only persistent forward lanes and never chooses ending lanes on the test route taper or narrow', () => {
      expect(findPersistentForwardLanes(legacy)).toEqual(['legacy-left', 'legacy-centre', 'legacy-right']);
      expect(findPersistentForwardLanes(testRoute)).toEqual(['left', 'right']);

      // Verify that 'extra' (taper-only) and 'middle' (missing on narrow) are excluded
      const persistent = findPersistentForwardLanes(testRoute);
      expect(persistent).not.toContain('extra');
      expect(persistent).not.toContain('middle');

      // Sampling an ending lane past its boundary explicitly reports found = false
      const target = createPursuitTarget();
      const scratch = createSection();
      sampleLanePoint(testRoute, 'flat-test', 'extra', 1, 1060, target, scratch);
      expect(target.found).toBe(true);
      sampleLanePoint(testRoute, 'flat-test', 'extra', 1, 1200, target, scratch);
      expect(target.found).toBe(false);

      // Persistent lanes remain valid across the taper (u = 1040..1150) and narrow (u = 265..370)
      for (const laneId of persistent) {
        for (const u of [200, 300, 1040, 1060, 1150, 1300]) {
          sampleLanePoint(testRoute, 'flat-test', laneId, 1, u, target, scratch);
          expect(target.found).toBe(true);
        }
      }
    });

    it('follows the repo steering sign convention and slows for tight bends', () => {
      // Heading 0 -> forward +Z (0, 1), right -X (-1, 0). Target to the right (-5, 20) -> positive steer.
      expect(computePursuitSteer(0, 0, 0, -5, 20)).toBeGreaterThan(0);
      // Target to the left (+5, 20) -> negative steer.
      expect(computePursuitSteer(0, 0, 0, 5, 20)).toBeLessThan(0);
      // Straight ahead -> zero steer.
      expect(computePursuitSteer(0, 0, 0, 0, 20)).toBeCloseTo(0, 8);

      // Bend speed limit drops on the 40 m hairpin (u ~ 430) compared to the straight (u ~ 50)
      const straightLimit = computeBendSpeedLimit(testRoute, 'flat-test', 50, 1, 20);
      const hairpinLimit = computeBendSpeedLimit(testRoute, 'flat-test', 420, 1, 20);
      expect(hairpinLimit).toBeLessThan(straightLimit);
      expect(hairpinLimit).toBeLessThan(TRAFFIC.cruiseSpeedMax);
    });
  });

  describe('idm (120 Hz 1D integrator)', () => {
    it('converges smoothly to target speed on an empty lane with drag compensation', () => {
      const pedals = createPedalOutput();
      const targetSpeed = 19;
      const car = { x: 0, v: 0 };

      for (let step = 0; step < 120 * 35; step++) {
        const reqA = idmAcceleration(car.v, targetSpeed);
        accelToPedals(reqA, car.v, pedals);
        expect(pedals.brake).toBe(0);
        stepLongitudinal1D(car, pedals.throttle, pedals.brake, DT);
      }

      expect(Math.abs(car.v - targetSpeed)).toBeLessThan(0.02);
      // At cruising speed, throttle compensates DEFAULT_CAR.stats.drag cleanly and holds speed steady
      const cruise = { x: 0, v: targetSpeed };
      for (let step = 0; step < 120 * 5; step++) {
        const reqA = idmAcceleration(cruise.v, targetSpeed);
        accelToPedals(reqA, cruise.v, pedals);
        expect(pedals.throttle).toBeGreaterThan(0);
        expect(pedals.brake).toBe(0);
        stepLongitudinal1D(cruise, pedals.throttle, pedals.brake, DT);
      }
      expect(Math.abs(cruise.v - targetSpeed)).toBeLessThan(0.02);
    });

    it('settles behind a slower leader at the IDM equilibrium gap without collision', () => {
      const pedals = createPedalOutput();
      const leaderSpeed = 12;
      const followerTarget = 20;
      const follower = { x: 0, v: 20 };
      let leaderX = 65;
      const halfLen = TRAFFIC.vehicleLength * 0.5;
      let minGap = Infinity;

      for (let step = 0; step < 120 * 40; step++) {
        const bumperGap = leaderX - follower.x - halfLen * 2;
        if (bumperGap < minGap) minGap = bumperGap;
        const reqA = idmAcceleration(follower.v, followerTarget, bumperGap, leaderSpeed);
        accelToPedals(reqA, follower.v, pedals);
        stepLongitudinal1D(follower, pedals.throttle, pedals.brake, DT);
        leaderX += leaderSpeed * DT;
      }

      const gStar = idmDesiredGap(leaderSpeed, leaderSpeed);
      const eqGap = gStar / Math.sqrt(1 - Math.pow(leaderSpeed / followerTarget, TRAFFIC.idmAccelExp));
      const finalGap = leaderX - follower.x - halfLen * 2;

      expect(minGap).toBeGreaterThan(TRAFFIC.idmMinGap);
      expect(follower.v).toBeCloseTo(leaderSpeed, 1);
      expect(Math.abs(finalGap - eqGap)).toBeLessThan(0.5);
    });

    it('stops behind a stopped car without passing or reversing, holds zero input, then pulls away once cleared', () => {
      const pedals = createPedalOutput();
      const follower = { x: 0, v: 20 };
      const stoppedLeaderX = 110;
      const halfLen = TRAFFIC.vehicleLength * 0.5;
      let minGap = Infinity;

      for (let step = 0; step < 120 * 30; step++) {
        const bumperGap = stoppedLeaderX - follower.x - halfLen * 2;
        if (bumperGap < minGap) minGap = bumperGap;
        const reqA = idmAcceleration(follower.v, 20, bumperGap, 0);
        accelToPedals(reqA, follower.v, pedals);
        stepLongitudinal1D(follower, pedals.throttle, pedals.brake, DT);
        // Never engages reverse
        expect(follower.v).toBeGreaterThanOrEqual(0);
      }

      const stoppedGap = stoppedLeaderX - follower.x - halfLen * 2;
      expect(minGap).toBeGreaterThan(0);
      expect(stoppedGap).toBeGreaterThan(0);
      expect(follower.v).toBeLessThan(0.05);

      // Once stopped behind the obstacle, input must be zero (never engages reverse)
      const holdA = idmAcceleration(follower.v, 20, stoppedGap, 0);
      accelToPedals(holdA, follower.v, pedals);
      expect(pedals.throttle).toBe(0);
      expect(pedals.brake).toBe(0);

      // Leader clears -> follower pulls away cleanly back to cruise speed
      for (let step = 0; step < 120 * 25; step++) {
        const reqA = idmAcceleration(follower.v, 20);
        accelToPedals(reqA, follower.v, pedals);
        stepLongitudinal1D(follower, pedals.throttle, pedals.brake, DT);
      }
      expect(follower.v).toBeCloseTo(20, 1);
    });

    it('never exceeds maximum braking deceleration', () => {
      const pedals = createPedalOutput();

      // Direct IDM clamp check across extreme tiny gaps and high closing speeds
      for (const gap of [-2, 0, 0.01, 0.1, 1, 5]) {
        for (const v of [5, 15, 22, 40]) {
          const a = idmAcceleration(v, 20, gap, 0);
          expect(a).toBeGreaterThanOrEqual(-TRAFFIC.idmMaxBrake - 1e-9);
        }
      }

      // Integrated emergency stop from cruise speed (22 m/s) behind a sudden stopped car 40 m ahead
      const car = { x: 0, v: 22 };
      const obstacleX = 43;
      const halfLen = TRAFFIC.vehicleLength * 0.5;
      let maxObservedDecel = 0;

      for (let step = 0; step < 120 * 10; step++) {
        const gap = obstacleX - car.x - halfLen * 2;
        const reqA = idmAcceleration(car.v, 22, gap, 0);
        expect(reqA).toBeGreaterThanOrEqual(-TRAFFIC.idmMaxBrake - 1e-9);
        accelToPedals(reqA, car.v, pedals);
        const actualA = stepLongitudinal1D(car, pedals.throttle, pedals.brake, DT);
        if (-actualA > maxObservedDecel) maxObservedDecel = -actualA;
      }

      expect(maxObservedDecel).toBeLessThanOrEqual(TRAFFIC.idmMaxBrake + 0.05);
      expect(obstacleX - car.x - halfLen * 2).toBeGreaterThan(0);
    });
  });

  describe('pool', () => {
    it('activates the lowest free slot, increments generation on reuse, enforces capacity and iterates in slot order', () => {
      const pool = new TrafficPool(3, ['left', 'right']);
      expect(pool.activeCount).toBe(0);

      const s0 = pool.activate('flat-test', 'left', 1, 10, 0, 0, 10, 0, 16, 16);
      const s1 = pool.activate('flat-test', 'right', 1, 40, 0, 0, 40, 0, 18, 18);
      const s2 = pool.activate('flat-test', 'left', 1, 80, 0, 0, 80, 0, 20, 20);
      expect(s0?.id).toBe(0);
      expect(s0?.generation).toBe(1);
      expect(s1?.id).toBe(1);
      expect(s1?.generation).toBe(1);
      expect(s2?.id).toBe(2);
      expect(s2?.generation).toBe(1);
      expect(pool.activeCount).toBe(3);

      // Capacity is respected
      expect(pool.activate('flat-test', 'right', 1, 120, 0, 0, 120, 0, 15, 15)).toBeNull();
      expect(pool.activeCount).toBe(3);

      // Explicit retirement with stale generation guard
      expect(pool.retire(1, 99)).toBe(false);
      expect(pool.activeCount).toBe(3);
      expect(pool.retire(1, 1)).toBe(true);
      expect(pool.retire(0)).toBe(true);
      expect(pool.retire(0)).toBe(false); // already retired
      expect(pool.activeCount).toBe(1);

      // Lowest free slot (0) is reused first with generation 2, then slot 1 with generation 2
      const r0 = pool.activate('flat-test', 'right', 1, 150, 0, 0, 150, 0, 17, 17);
      expect(r0?.id).toBe(0);
      expect(r0?.generation).toBe(2);
      const r1 = pool.activate('flat-test', 'left', 1, 200, 0, 0, 200, 0, 19, 19);
      expect(r1?.id).toBe(1);
      expect(r1?.generation).toBe(2);

      // Stable iteration in slot order
      const visited: number[] = [];
      pool.forEachActive((slot) => visited.push(slot.id));
      expect(visited).toEqual([0, 1, 2]);
    });

    it('finds the nearest leader ahead in a lane across the periodic seam', () => {
      const length = 1000;
      const pool = new TrafficPool(6, ['left', 'right']);
      const lookup = createLeaderLookup();

      const a = pool.activate('e', 'left', 1, 980, 0, 0, 0, 0, 15, 15)!;
      const b = pool.activate('e', 'left', 1, 15, 0, 0, 0, 0, 18, 18)!;
      const c = pool.activate('e', 'left', 1, 400, 0, 0, 0, 0, 20, 20)!;
      const d = pool.activate('e', 'right', 1, 990, 0, 0, 0, 0, 16, 16)!;
      pool.rebuildOccupancy(length, true);

      // From slot a (u = 980) looking forward -> slot b (u = 15) across seam at 35 m centre gap
      pool.findNearestLeader(0, a.u, 1, length, a.id, lookup, true);
      expect(lookup.found).toBe(true);
      expect(lookup.slotId).toBe(b.id);
      expect(lookup.centreGap).toBeCloseTo(35, 6);
      expect(lookup.bumperGap).toBeCloseTo(35 - TRAFFIC.vehicleLength, 6);
      expect(lookup.speed).toBe(18);

      // From slot b (u = 15) looking forward -> slot c (u = 400) at 385 m
      pool.findNearestLeader(0, b.u, 1, length, b.id, lookup, true);
      expect(lookup.found).toBe(true);
      expect(lookup.slotId).toBe(c.id);
      expect(lookup.centreGap).toBeCloseTo(385, 6);

      // From slot c (u = 400) looking forward -> slot a (u = 980) at 580 m
      pool.findNearestLeader(0, c.u, 1, length, c.id, lookup, true);
      expect(lookup.found).toBe(true);
      expect(lookup.slotId).toBe(a.id);
      expect(lookup.centreGap).toBeCloseTo(580, 6);

      // Reverse lookup from b (u = 15, direction = -1) across seam -> slot a (u = 980) at 35 m
      pool.findNearestLeader(0, b.u, -1, length, b.id, lookup, true);
      expect(lookup.found).toBe(true);
      expect(lookup.slotId).toBe(a.id);
      expect(lookup.centreGap).toBeCloseTo(35, 6);
      expect(lookup.speed).toBe(-15); // opposite direction projected onto our travel axis

      // Lane 'right' only has slot d -> excluding self finds no leader
      pool.findNearestLeader(1, d.u, 1, length, d.id, lookup, true);
      expect(lookup.found).toBe(false);
    });

    it('allocates nothing after setup across a sustained spawn/occupancy/lookup/retire stress loop', () => {
      const pool = new TrafficPool(TRAFFIC.maxActive, ['left', 'middle', 'right']);
      const lookup = createLeaderLookup();
      const length = 1500;
      const laneNames = pool.laneIds;
      const originalSlots = pool.slots.slice();

      const runSpawnRetireAndOcc = (cycles: number) => {
        for (let c = 0; c < cycles; c++) {
          for (let i = 0; i < TRAFFIC.maxActive; i++) {
            const laneIdx = i % 3;
            pool.activate(
              'flat-test',
              laneNames[laneIdx],
              1,
              (i * 67 + c * 3) % length,
              0,
              0,
              0,
              0,
              18,
              18,
              laneIdx,
            );
          }
          pool.rebuildOccupancy(length, true);
          for (let i = 0; i < TRAFFIC.maxActive; i++) pool.retire(i);
        }
      };

      const runFullCycle = (cycles: number) => {
        let checksum = 0;
        for (let c = 0; c < cycles; c++) {
          for (let i = 0; i < TRAFFIC.maxActive; i++) {
            const laneIdx = i % 3;
            pool.activate(
              'flat-test',
              laneNames[laneIdx],
              1,
              (i * 67 + c * 3) % length,
              0,
              0,
              0,
              0,
              18,
              18,
              laneIdx,
            );
          }
          pool.rebuildOccupancy(length, true);
          for (let i = 0; i < TRAFFIC.maxActive; i++) {
            const slot = pool.slots[i];
            pool.findNearestLeader(slot.laneIndex, slot.u, 1, length, slot.id, lookup, true);
            if (lookup.found) checksum += lookup.centreGap;
          }
          for (let i = 0; i < TRAFFIC.maxActive; i++) pool.retire(i);
        }
        return checksum;
      };

      // Warm up JIT / inline caches before measuring heap growth.
      runSpawnRetireAndOcc(2000);
      runFullCycle(2000);

      // 5,000 cycles = 100,000 activates + 5,000 occupancy rebuilds + 100,000 retires.
      // Because slots and typed-array buffers are reused in place, heapUsed stays flat.
      const beforeCore = heapUsedBytes();
      runSpawnRetireAndOcc(5000);
      const afterCore = heapUsedBytes();
      expect(afterCore - beforeCore).toBeLessThan(256 * 1024);

      // 15,000 full cycles (300,000 activates + 15,000 occupancy rebuilds + 300,000 leader lookups
      // + 300,000 retires): heap growth stays flat well under 512 KB (< 1 byte per op).
      const beforeFull = heapUsedBytes();
      const sum = runFullCycle(15000);
      const afterFull = heapUsedBytes();
      expect(sum).toBeGreaterThan(0);
      expect(afterFull - beforeFull).toBeLessThan(512 * 1024);

      // Every slot object is the exact instance allocated in the constructor.
      for (let i = 0; i < TRAFFIC.maxActive; i++) {
        expect(pool.slots[i]).toBe(originalSlots[i]);
        expect(pool.slots[i].generation).toBe(2000 + 2000 + 5000 + 15000);
      }
      expect(pool.activeCount).toBe(0);
    });
  });

  describe('spawn', () => {
    it('is deterministic for a given seed and never calls Math.random()', () => {
      const spy = vi.spyOn(Math, 'random');
      try {
        const lanes = findPersistentForwardLanes(testRoute);
        const poolA = new TrafficPool(TRAFFIC.maxActive, lanes);
        const poolB = new TrafficPool(TRAFFIC.maxActive, lanes);
        const spawnerA = new TrafficSpawner(testRoute, poolA, { seed: 1234 });
        const spawnerB = new TrafficSpawner(testRoute, poolB, { seed: 1234 });

        const player = makePlayer(testRoute, 100, 30, 0);
        const others = [makeExternal(testRoute, 100, 0, 30)];

        spawnerA.seedInitial(player, others);
        spawnerB.seedInitial(player, others);
        for (let tick = 0; tick < 120; tick++) {
          const moved = makePlayer(testRoute, 100 + tick * 0.25, 30, 0);
          const movedOthers = [makeExternal(testRoute, 100 + tick * 0.25, 0, 30)];
          spawnerA.step(moved, movedOthers);
          spawnerB.step(moved, movedOthers);
        }

        expect(poolA.activeCount).toBeGreaterThan(0);
        expect(snapshotActive(poolA)).toEqual(snapshotActive(poolB));

        // Reset without reroll replays identically
        spawnerA.reset();
        spawnerA.seedInitial(player, others);
        for (let tick = 0; tick < 120; tick++) {
          const moved = makePlayer(testRoute, 100 + tick * 0.25, 30, 0);
          const movedOthers = [makeExternal(testRoute, 100 + tick * 0.25, 0, 30)];
          spawnerA.step(moved, movedOthers);
        }
        expect(snapshotActive(poolA)).toEqual(snapshotActive(poolB));
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('rerolls to different spawns and reproduces the rerolled sequence on replay', () => {
      const spy = vi.spyOn(Math, 'random');
      try {
        const lanes = findPersistentForwardLanes(legacy);
        const pool = new TrafficPool(TRAFFIC.maxActive, lanes);
        const spawner = new TrafficSpawner(legacy, pool, { seed: 42 });
        const player = makePlayer(legacy, 200, 25, 0);
        const others = [makeExternal(legacy, 200, 0, 25)];

        spawner.seedInitial(player, others);
        const firstRun = snapshotActive(pool);
        const firstSeed = spawner.seed;

        // Reroll selects a new seed and yields a different population
        spawner.reset({ reroll: true });
        expect(spawner.seed).not.toBe(firstSeed);
        const rerolledSeed = spawner.seed;
        spawner.seedInitial(player, others);
        const rerolledRun = snapshotActive(pool);
        expect(rerolledRun).not.toEqual(firstRun);

        // Replaying via reset() (reroll = false) reproduces the rerolled population
        spawner.reset();
        expect(spawner.seed).toBe(rerolledSeed);
        spawner.seedInitial(player, others);
        expect(snapshotActive(pool)).toEqual(rerolledRun);

        // Constructing a fresh spawner with the rerolled seed reproduces it too
        const freshPool = new TrafficPool(TRAFFIC.maxActive, lanes);
        const freshSpawner = new TrafficSpawner(legacy, freshPool, { seed: rerolledSeed });
        freshSpawner.seedInitial(player, others);
        expect(snapshotActive(freshPool)).toEqual(rerolledRun);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('never spawns overlapping any vehicle or inside anyone’s required braking gap', () => {
      const lanes = findPersistentForwardLanes(testRoute);
      const pool = new TrafficPool(TRAFFIC.maxActive, lanes);
      const spawner = new TrafficSpawner(testRoute, pool, { seed: 991122 });

      const player = makePlayer(testRoute, 50, 20, 0);
      // Place a fast rival in the 'left' lane inside the forward hidden band (u = 340, speed = 50 m/s)
      const secAt340 = createSection();
      testRoute.sampleAt(340, secAt340);
      const leftCentre = findLaneInSection(secAt340, 'left', 1)!.centre;
      const fastRival = makeExternal(testRoute, 340, leftCentre, 50);
      const others = [makeExternal(testRoute, 50, 0, 20), fastRival];

      // Direct boundary checks: exact overlap and braking gap ahead of the 50 m/s rival must be rejected
      const candSpeed = 16;
      const rivalGap = requiredBrakingGap(fastRival.speed, candSpeed, false);
      expect(spawner.canSpawnAt(player, others, 0, 340, candSpeed, false)).toBe(false);
      expect(spawner.canSpawnAt(player, others, 0, 340 + 10, candSpeed, false)).toBe(false);
      expect(
        spawner.canSpawnAt(player, others, 0, 340 + TRAFFIC.vehicleLength + rivalGap - 5, candSpeed, false),
      ).toBe(false);

      // Behind the rival (cand at 340 - 15): civilian IDM gap check rejects a close spawn behind a slower car
      const slowRival = makeExternal(testRoute, 360, leftCentre, 10);
      const civGap = requiredBrakingGap(20, 10, true);
      expect(
        spawner.canSpawnAt(player, [slowRival], 0, 360 - TRAFFIC.vehicleLength - civGap + 2, 20, false),
      ).toBe(false);

      // Run full seeded spawning and verify pairwise separation & braking gaps across all active slots
      spawner.seedInitial(player, others);
      for (let t = 0; t < 240; t++) {
        spawner.step(player, others);
      }

      const active = snapshotActive(pool);
      expect(active.length).toBeGreaterThan(0);

      const minPhys = TRAFFIC.vehicleLength + TRAFFIC.spawnOverlapMargin;
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        // Check against every external vehicle
        for (const o of others) {
          expect(Math.hypot(a.x - o.x, a.z - o.z)).toBeGreaterThanOrEqual(minPhys - 1e-6);
        }
        // Check against every other active traffic slot
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(minPhys - 1e-6);
          if (a.laneId === b.laneId) {
            const ds = wrapDelta(a.u, b.u, testRoute.length);
            const bumperGap = Math.abs(ds) - TRAFFIC.vehicleLength;
            const followerSpeed = ds >= 0 ? a.speed : b.speed;
            const leaderSpeed = ds >= 0 ? b.speed : a.speed;
            expect(bumperGap).toBeGreaterThanOrEqual(requiredBrakingGap(followerSpeed, leaderSpeed, true) - 1e-6);
          }
        }
      }
    });

    it('never blocks all usable forward lanes side by side', () => {
      // 2-lane test route: placing a car in 'left' at u = 350 blocks spawning in 'right' within ±spawnSideBySideWindow
      const testLanes = findPersistentForwardLanes(testRoute);
      expect(testLanes).toEqual(['left', 'right']);
      const testPool = new TrafficPool(TRAFFIC.maxActive, testLanes);
      const testSpawner = new TrafficSpawner(testRoute, testPool, { seed: 7 });
      const player = makePlayer(testRoute, 50, 20, 0);

      const sec = createSection();
      testRoute.sampleAt(350, sec);
      const leftCentre = findLaneInSection(sec, 'left', 1)!.centre;
      testPool.activate(
        'flat-test',
        'left',
        1,
        350,
        sec.position.x + sec.right.x * leftCentre,
        0,
        sec.position.z + sec.right.z * leftCentre,
        Math.atan2(sec.tx, sec.tz),
        18,
        18,
        0,
      );

      // Right lane side-by-side at u = 350 or u = 355 would block all 2 lanes -> rejected
      expect(testSpawner.canSpawnAt(player, [], 1, 350, 18, true)).toBe(false);
      expect(testSpawner.canSpawnAt(player, [], 1, 355, 18, true)).toBe(false);
      // Staggered beyond spawnSideBySideWindow (e.g. u = 370) -> allowed
      expect(testSpawner.canSpawnAt(player, [], 1, 370, 18, true)).toBe(true);

      // 3-lane legacy loop: 2 lanes occupied allows the 3rd? No, 3rd would block all 3 -> rejected!
      const legLanes = findPersistentForwardLanes(legacy);
      const legPool = new TrafficPool(TRAFFIC.maxActive, legLanes);
      const legSpawner = new TrafficSpawner(legacy, legPool, { seed: 7 });
      const legPlayer = makePlayer(legacy, 0, 20, 0);
      legacy.sampleAt(320, sec);
      for (let idx = 0; idx < 2; idx++) {
        const lane = findLaneInSection(sec, legLanes[idx], 1)!;
        legPool.activate(
          'legacy-loop',
          lane.id,
          1,
          320,
          sec.position.x + sec.right.x * lane.centre,
          0,
          sec.position.z + sec.right.z * lane.centre,
          Math.atan2(sec.tx, sec.tz),
          18,
          18,
          idx,
        );
      }
      expect(legSpawner.canSpawnAt(legPlayer, [], 2, 322, 18, true)).toBe(false);
      expect(legSpawner.canSpawnAt(legPlayer, [], 2, 345, 18, true)).toBe(true);
    });

    it('respects the rounded-down density target and the pool / TRAFFIC.maxActive cap', () => {
      // Exact density math: window = 350 + 150 = 500 m
      // 2 lanes -> floor(1000 / 65) = 15; 3 lanes -> floor(1500 / 65) = 23 -> capped at 20
      expect(computeDensityTarget(testRoute.length, 2, 20)).toBe(15);
      expect(computeDensityTarget(legacy.length, 3, 20)).toBe(20);
      expect(computeDensityTarget(legacy.length, 3, 12)).toBe(12); // respects smaller pool capacity
      expect(computeDensityTarget(100, 1, 20)).toBe(1); // floor(100 / 65) = 1 (rounded down)

      // Live run on legacy loop (3 lanes, cap 20) and smaller pool (cap 6) never exceeds target/cap
      const lanes = findPersistentForwardLanes(legacy);
      const smallPool = new TrafficPool(6, lanes);
      const smallSpawner = new TrafficSpawner(legacy, smallPool, { seed: 2026 });
      const player = makePlayer(legacy, 0, 25, 0);
      smallSpawner.seedInitial(player, []);
      for (let tick = 0; tick < 600; tick++) {
        const p = makePlayer(legacy, tick * 0.5, 25, 0);
        smallSpawner.step(p, []);
        expect(smallPool.activeCount).toBeLessThanOrEqual(6);
      }
      expect(smallPool.activeCount).toBe(6);

      // Full-capacity pool on testRoute (2 lanes -> target 15 < cap 20) never exceeds 15
      const testLanes = findPersistentForwardLanes(testRoute);
      const testPool = new TrafficPool(TRAFFIC.maxActive, testLanes);
      const testSpawner = new TrafficSpawner(testRoute, testPool, { seed: 2026 });
      testSpawner.seedInitial(makePlayer(testRoute, 0, 25, 0), []);
      for (let tick = 0; tick < 1200; tick++) {
        const p = makePlayer(testRoute, tick * 0.5, 25, 0);
        testSpawner.step(p, []);
        expect(testPool.activeCount).toBeLessThanOrEqual(15);
      }
      expect(testPool.activeCount).toBeGreaterThan(0);
    });

    it('never spawns visibly according to TRAFFIC visibility values, including across hairpins', () => {
      // Hairpin test on TEST_TRACK: player heading +Z at u = 350 (x = 0, z = 350).
      // Opposite leg of the 40 m hairpin at u = 600 is at x = -80, z ~ 386:
      // 250 m ahead along the route, yet only ~90 m straight-line and inside the forward view cone!
      const playerAtHairpin = makePlayer(testRoute, 350, 25, 0);
      const secOpposite = createSection();
      testRoute.sampleAt(600, secOpposite);
      expect(isPointVisible(playerAtHairpin, secOpposite.x, 0, secOpposite.z)).toBe(true);

      const testLanes = findPersistentForwardLanes(testRoute);
      const pool = new TrafficPool(TRAFFIC.maxActive, testLanes);
      const spawner = new TrafficSpawner(testRoute, pool, { seed: 31415 });
      expect(spawner.canSpawnAt(playerAtHairpin, [], 0, 600, 18, true)).toBe(false);

      // Straight ahead beyond visDrawDistance (e.g. 310 m ahead along straight) is hidden
      const playerAtStart = makePlayer(testRoute, 20, 25, 0);
      const secFarAhead = createSection();
      testRoute.sampleAt(330, secFarAhead);
      expect(isPointVisible(playerAtStart, secFarAhead.x, 0, secFarAhead.z)).toBe(false);

      // Straight ahead inside visDrawDistance (e.g. 120 m ahead) is visible
      const secMidAhead = createSection();
      testRoute.sampleAt(140, secMidAhead);
      expect(isPointVisible(playerAtStart, secMidAhead.x, 0, secMidAhead.z)).toBe(true);

      // Verify across an entire lap on both routes that no newly spawned slot is ever visible
      for (const route of [testRoute, legacy] as const) {
        const lanes = findPersistentForwardLanes(route);
        const rPool = new TrafficPool(TRAFFIC.maxActive, lanes);
        const rSpawner = new TrafficSpawner(route, rPool, { seed: 8080 });
        const prevGen = new Int32Array(rPool.capacity);

        const p0 = makePlayer(route, 0, 25, 0);
        rSpawner.seedInitial(p0, [makeExternal(route, 0, 0, 25)]);
        for (let i = 0; i < rPool.capacity; i++) {
          const s = rPool.slots[i];
          if (s.active) {
            expect(isPointVisible(p0, s.x, s.y, s.z)).toBe(false);
            prevGen[i] = s.generation;
          }
        }

        for (let tick = 0; tick < 1800; tick++) {
          const u = tick * 0.8;
          const p = makePlayer(route, u, 25, 0);
          const others = [makeExternal(route, u, 0, 25)];
          rSpawner.step(p, others);
          for (let i = 0; i < rPool.capacity; i++) {
            const s = rPool.slots[i];
            if (s.active && s.generation !== prevGen[i]) {
              // Every freshly activated slot must be hidden from the player at spawn time
              expect(isPointVisible(p, s.x, s.y, s.z)).toBe(false);
              prevGen[i] = s.generation;
            }
          }
        }
      }
    });

    it('recycles out-of-window slots only when hidden and clear of all racers, and reads TRAFFIC live', () => {
      const lanes = findPersistentForwardLanes(testRoute);
      const pool = new TrafficPool(TRAFFIC.maxActive, lanes);
      const spawner = new TrafficSpawner(testRoute, pool, { seed: 55 });

      // Player at u = 300 heading +Z; place a car 200 m behind (u = 100, outside windowBehind = 150)
      const player = makePlayer(testRoute, 300, 25, 0);
      const secBehind = createSection();
      testRoute.sampleAt(100, secBehind);
      const leftBehind = findLaneInSection(secBehind, 'left', 1)!;
      const slot = pool.activate(
        'flat-test',
        'left',
        1,
        100,
        secBehind.position.x + secBehind.right.x * leftBehind.centre,
        0,
        secBehind.position.z + secBehind.right.z * leftBehind.centre,
        Math.atan2(secBehind.tx, secBehind.tz),
        18,
        18,
        0,
      )!;

      // Rival sitting right next to the car prevents retirement
      const nearbyRival = makeExternal(testRoute, 100, leftBehind.centre, 20);
      expect(spawner.recycleOutOfWindow(player, [nearbyRival])).toBe(0);
      expect(slot.active).toBe(true);

      // Once clear of all racers and hidden behind the player, it recycles cleanly
      expect(spawner.recycleOutOfWindow(player, [])).toBe(1);
      expect(slot.active).toBe(false);

      // Mutable TRAFFIC config is read at the point of use (no stale module-level copies)
      const origGap = TRAFFIC.idmMinGap;
      const origCap = TRAFFIC.maxActive;
      try {
        TRAFFIC.idmMinGap = 7;
        expect(idmDesiredGap(0, 0)).toBe(7);
        TRAFFIC.maxActive = 8;
        expect(computeDensityTarget(legacy.length, 3, 20)).toBe(8);
      } finally {
        TRAFFIC.idmMinGap = origGap;
        TRAFFIC.maxActive = origCap;
      }
    });
  });
});

describe('spawning around a displaced wreck', () => {
  it('judges a wreck by where it slid, not by the lane it spawned in', () => {
    const route = new FlatRoute(TEST_TRACK);
    const lanes = findPersistentForwardLanes(route);
    expect(lanes).toEqual(['left', 'right']);
    const pool = new TrafficPool(TRAFFIC.maxActive, lanes);
    const spawner = new TrafficSpawner(route, pool, { seed: 7 });
    const player = makePlayer(route, 50, 20, 0);
    const wreckU = 400;
    const sec = createSection();
    route.sampleAt(wreckU, sec);
    const rightCentre = findLaneInSection(sec, 'right', 1)!.centre;
    // Spawned in 'left', crashed and slid into 'right', stopped.
    const slot = pool.activate('flat-test', 'left', 1, wreckU,
      sec.position.x + sec.right.x * rightCentre, 0, sec.position.z + sec.right.z * rightCentre,
      Math.atan2(sec.tx, sec.tz), 0, 18, 0)!;
    slot.wrecked = true;
    slot.lateral = rightCentre;

    const candSpeed = TRAFFIC.cruiseSpeedMax;
    const needed = TRAFFIC.vehicleLength + requiredBrakingGap(candSpeed, 0, true);
    // Behind the wreck in the lane it now blocks: needs the full stopping gap (the stale lane check allowed 10.5 m).
    expect(spawner.canSpawnAt(player, [], 1, wreckU - 30, candSpeed, false)).toBe(false);
    expect(spawner.canSpawnAt(player, [], 1, wreckU - needed + 1, candSpeed, false)).toBe(false);
    expect(spawner.canSpawnAt(player, [], 1, wreckU - needed - 1, candSpeed, false)).toBe(true);
    // The lane it left is free again outside the side-by-side window.
    expect(spawner.canSpawnAt(player, [], 0, wreckU - 30, candSpeed, false)).toBe(true);
    // Before its first read-back (lateral NaN) a wreck is still judged by its lane.
    slot.lateral = NaN;
    expect(spawner.canSpawnAt(player, [], 0, wreckU - 30, candSpeed, false)).toBe(false);
  });
});
