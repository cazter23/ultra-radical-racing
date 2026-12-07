// Headless integration tests for Phase 4 T1: wired traffic pool, lane following, IDM braking
// behind racers, seam wrap, B3 taper/narrow street, spawn exclusion & cap freeze, overtake +
// reverse retire/respawn & generation rules, exact deterministic restart/reroll, and hot-path
// allocation checks (decision 0012 §8 T1 row).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { FlatRoute } from '../src/track/FlatRoute';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { createSection, type RaceRoute } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { Track } from '../src/track/Track';
import { findLaneInSection } from '../src/traffic/laneFollow';
import { computeDensityTarget, isPointVisible, wrapDelta } from '../src/traffic/spawn';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { attachTraffic, type TrafficRuntimeOptions } from '../src/traffic/TrafficRuntime';
import { DT, seededRandom } from './harness';

const DEFAULT_TRAFFIC = { ...TRAFFIC };

afterEach(() => {
  Object.assign(TRAFFIC, DEFAULT_TRAFFIC);
  vi.restoreAllMocks();
});

const seconds = (s: number) => Math.round(s / DT);

interface Rig {
  track: Track | FlatRoute;
  world: World;
  bus: EventBus<GameEvents>;
  playerInput: DriveInput;
  systems: ReturnType<typeof createStepSystems>;
  free: () => void;
}

function makeTrafficWorld(
  routeKind: 'legacy' | 'test',
  opts: {
    entrantCount?: number;
    allAI?: boolean;
    countdown?: boolean;
    traffic?: TrafficRuntimeOptions;
  } = {},
): Rig {
  const track = routeKind === 'legacy' ? new Track() : new FlatRoute(TEST_TRACK);
  const physics = new PhysicsWorld(track);
  const total = opts.entrantCount ?? AI.count + 1;
  const cars: CarEntity[] = [];
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, track.startS);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(track.wrapS(slot.s), slot.lane);
    const aiDriven = !slot.isPlayer || (opts.allAI ?? false);
    const driver = aiDriven ? new AIDriver(track, slot.aiLane, slot.skill) : null;
    cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver });
  }
  const world = createWorld(track, cars);
  attachTraffic(world, opts.traffic);
  const bus = new EventBus<GameEvents>();
  const playerInput: DriveInput = { ...emptyInput() };
  const systems = createStepSystems(world, bus, () => playerInput, {
    countdown: opts.countdown ?? false,
  });
  return { track, world, bus, playerInput, systems, free: () => physics.free() };
}

function laneCentreAt(route: RaceRoute, u: number, laneId: string): number {
  const sec = createSection();
  route.sampleAt(route.wrapS(u), sec);
  const lane = findLaneInSection(sec, laneId, 1);
  if (!lane) throw new Error(`Lane ${laneId} not found at u=${u}`);
  return lane.centre;
}

function snapshotTraffic(world: World) {
  const t = world.traffic!;
  const slots = [];
  for (let i = 0; i < t.capacity; i++) {
    const s = t.pool.slots[i];
    const p = t.vehicles[i];
    slots.push({
      id: s.id,
      active: s.active,
      generation: s.generation,
      laneId: s.laneId,
      u: s.u,
      x: s.x,
      z: s.z,
      heading: s.heading,
      speed: s.speed,
      cruiseSpeed: s.cruiseSpeed,
      enabled: p.body.isEnabled(),
    });
  }
  const entrants = world.cars.map((c) => ({
    x: c.phys.x,
    z: c.phys.z,
    heading: c.phys.heading,
    vx: c.phys.vx,
    vz: c.phys.vz,
  }));
  return {
    time: world.time,
    tick: t.spawner.currentTick,
    seed: t.spawner.seed,
    activeCount: t.pool.activeCount,
    slots,
    entrants,
  };
}

describe('T1 wired traffic integration', () => {
  it('attaches traffic to a NetworkRoute (elevation) since T5, on route-wide lane chains', () => {
    const track = new NetworkRoute(ELEVATION_TRACK);
    const physics = new PhysicsWorld(track);
    try {
      const phys = new CarPhysics(track, physics);
      phys.placeAt(track.startS, 0);
      const world = createWorld(track, [{ phys, role: 'player', driver: null }]);
      const runtime = attachTraffic(world);
      expect(runtime).not.toBeNull();
      expect(world.traffic).toBe(runtime);
      expect(runtime!.network).not.toBeNull();
      expect(runtime!.laneIds).toEqual(['a', 'b']);
    } finally {
      physics.free();
    }
  });

  it('wraps civilians cleanly across the legacy loop seam and brakes for a leader past the seam', () => {
    const rig = makeTrafficWorld('legacy', {
      entrantCount: 1,
      traffic: { seed: 101, capacity: 4, seedInitial: false },
    });
    try {
      const { track, world, systems } = rig;
      const traffic = world.traffic!;
      // Park the player far away in another lane so the spawner does not retire our test cars.
      world.player.phys.placeAt(track.length - 50, laneCentreAt(track, track.length - 50, 'legacy-right'));

      // 1. Free cruising civilian crossing the periodic seam (u = length - 45 -> past 0).
      const cruiseId = traffic.activateAtLane('legacy-left', track.length - 45, 18, 18);
      expect(cruiseId).toBe(0);

      // 2. Leader just past the seam (u = 25, slow 8 m/s) and follower before the seam (u = length - 35, 20 m/s).
      const leaderId = traffic.activateAtLane('legacy-centre', 25, 8, 8);
      const followerId = traffic.activateAtLane('legacy-centre', track.length - 35, 20, 20);
      expect(leaderId).toBe(1);
      expect(followerId).toBe(2);

      // Disable automatic spawning so only our 3 test civilians occupy the loop.
      TRAFFIC.laneMetresPerCar = 1e9;

      let crossedSeam = false;
      let minCentreGap = Infinity;
      for (let i = 0; i < seconds(10); i++) {
        const prevU = traffic.pool.slots[cruiseId].u;
        stepWorld(world, systems, DT);

        const sCruise = traffic.pool.slots[cruiseId];
        if (prevU > track.length - 50 && sCruise.u < 50) crossedSeam = true;
        expect(traffic.vehicles[cruiseId].wallImpact).toBe(0);

        const sLead = traffic.pool.slots[leaderId];
        const sFol = traffic.pool.slots[followerId];
        let delta = sLead.u - sFol.u;
        if (delta < 0) delta += track.length;
        if (delta < minCentreGap) minCentreGap = delta;
        expect(traffic.vehicles[followerId].wallImpact).toBe(0);
      }

      expect(crossedSeam).toBe(true);
      expect(traffic.pool.slots[cruiseId].u).toBeGreaterThan(80);
      expect(traffic.pool.slots[cruiseId].u).toBeLessThan(300);
      // Follower must brake across the seam and stay safely behind the slower leader.
      expect(minCentreGap).toBeGreaterThan(TRAFFIC.vehicleLength + 2);
      expect(traffic.pool.slots[followerId].speed).toBeLessThan(12);
    } finally {
      rig.free();
    }
  });

  it('drives civilians cleanly through B3 narrow street, hairpin and taper using persistent lanes only', () => {
    const rig = makeTrafficWorld('test', {
      entrantCount: 1,
      traffic: { seed: 202, capacity: 4, seedInitial: false },
    });
    try {
      const { track, world, systems } = rig;
      const traffic = world.traffic!;
      expect(traffic.laneIds).toEqual(['left', 'right']);

      TRAFFIC.laneMetresPerCar = 1e9;
      // Place player near the narrow/taper region far off to keep cars in window.
      world.player.phys.placeAt(1080, 0);

      // Spawn two civilians approaching B3's taper (u = 1040..1150) on 'left' and 'right',
      // and two approaching B3's narrow street (265..370) + 40 m hairpin (370..495).
      const taperLeft = traffic.activateAtLane('left', 980, 18, 18);
      const taperRight = traffic.activateAtLane('right', 1005, 18, 18);
      const narrowLeft = traffic.activateAtLane('left', 220, 18, 18);
      const narrowRight = traffic.activateAtLane('right', 245, 18, 18);
      const ids = [taperLeft, taperRight, narrowLeft, narrowRight];
      expect(ids).toEqual([0, 1, 2, 3]);

      // Keep them inside window by turning window large for this trajectory test.
      TRAFFIC.windowAhead = 2000;
      TRAFFIC.windowBehind = 2000;

      // Put player safely away from all lanes (outside track centre on wide section behind them).
      world.player.phys.placeAt(800, 0);

      const sec = createSection();
      let maxLatErr = 0;
      for (let i = 0; i < seconds(18); i++) {
        stepWorld(world, systems, DT);
        for (const id of ids) {
          const slot = traffic.pool.slots[id];
          const phys = traffic.vehicles[id];
          expect(slot.active).toBe(true);
          expect(['left', 'right']).toContain(slot.laneId);
          expect(phys.wallImpact).toBe(0);
          track.sampleAt(slot.u, sec);
          const lane = findLaneInSection(sec, slot.laneId, 1)!;
          expect(lane).toBeDefined();
          const err = Math.abs(phys.proj.lateral - lane.centre);
          if (err > maxLatErr) maxLatErr = err;
        }
      }

      // Taper cars passed through u = 1040..1150 and beyond 1200; narrow cars passed narrow + hairpin (> 500).
      expect(traffic.pool.slots[taperLeft].u).toBeGreaterThan(1200);
      expect(traffic.pool.slots[taperRight].u).toBeGreaterThan(1220);
      expect(traffic.pool.slots[narrowLeft].u).toBeGreaterThan(500);
      expect(traffic.pool.slots[narrowRight].u).toBeGreaterThan(520);
      expect(maxLatErr).toBeLessThan(1.5);
    } finally {
      rig.free();
    }
  });

  it('brakes behind a stopped player without reversing or colliding, then resumes after clearance', () => {
    const rig = makeTrafficWorld('legacy', {
      entrantCount: 1,
      traffic: { seed: 303, capacity: 2, seedInitial: false },
    });
    try {
      const { track, world, bus, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      const laneId = 'legacy-centre';
      const centre = laneCentreAt(track, 220, laneId);
      // Stopped player at u = 220 in centre lane.
      world.player.phys.placeAt(220, centre);

      // Approaching civilian 90 m behind at 20 m/s.
      const civId = traffic.activateAtLane(laneId, 130, 20, 20);
      const civPhys = traffic.vehicles[civId];
      const civSlot = traffic.pool.slots[civId];

      let carHits = 0;
      bus.on('carHit', () => carHits++);

      let minGap = Infinity;
      for (let i = 0; i < seconds(15); i++) {
        stepWorld(world, systems, DT);
        const gap = wrapDelta(civSlot.u, world.player.phys.s, track.length) - TRAFFIC.vehicleLength;
        if (gap < minGap) minGap = gap;
        // Never engages reverse while braking to a stop.
        expect(civPhys.fwdSpeed).toBeGreaterThanOrEqual(-1e-6);
      }

      expect(carHits).toBe(0);
      expect(minGap).toBeGreaterThan(0.5);
      expect(civPhys.fwdSpeed).toBeLessThan(0.15);
      // Player never got bumped.
      expect(world.player.phys.speed).toBeLessThan(0.01);

      // Move the player out of the lane (into legacy-right) -> civilian resumes cruising.
      world.player.phys.placeAt(220, laneCentreAt(track, 220, 'legacy-right'));
      for (let i = 0; i < seconds(12); i++) {
        stepWorld(world, systems, DT);
      }
      expect(civSlot.speed).toBeGreaterThan(16);
      expect(civSlot.u).toBeGreaterThan(250);
    } finally {
      rig.free();
    }
  });

  it('brakes behind a slower rival in the same lane and resumes once the rival clears', () => {
    const rig = makeTrafficWorld('legacy', {
      entrantCount: 2,
      traffic: { seed: 304, capacity: 2, seedInitial: false },
    });
    try {
      const { track, world, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      const laneId = 'legacy-left';
      const leftLat = laneCentreAt(track, 200, laneId);
      const rightLat = laneCentreAt(track, 200, 'legacy-right');

      // Player parked far to the right out of the way.
      world.player.phys.placeAt(180, rightLat);

      // Replace rival's driver with a steady ~10 m/s cruise along the straight in legacy-left.
      const rival = world.cars.find((c) => c.role === 'rival')!;
      rival.phys.placeAt(210, leftLat);
      let rivalTargetSpeed = 10;
      (rival as { driver: AIDriver | null }).driver = {
        drive: (c: CarPhysics) => ({
          throttle: c.fwdSpeed < rivalTargetSpeed ? 0.35 : 0,
          brake: c.fwdSpeed > rivalTargetSpeed + 0.5 ? 0.2 : 0,
          steer: 0,
          nitro: false,
          handbrake: false,
        }),
        reset: () => {},
      } as unknown as AIDriver;

      // Faster civilian 65 m behind at 20 m/s in the same lane.
      const civId = traffic.activateAtLane(laneId, 145, 20, 20);
      const civSlot = traffic.pool.slots[civId];

      let minGap = Infinity;
      for (let i = 0; i < seconds(12); i++) {
        stepWorld(world, systems, DT);
        const gap = wrapDelta(civSlot.u, rival.phys.s, track.length) - TRAFFIC.vehicleLength;
        if (gap < minGap) minGap = gap;
      }

      expect(minGap).toBeGreaterThan(1.5);
      expect(civSlot.speed).toBeGreaterThan(7);
      expect(civSlot.speed).toBeLessThan(13);

      // Move rival to right lane -> civilian accelerates back up toward 20 m/s.
      rivalTargetSpeed = 0;
      rival.phys.placeAt(rival.phys.s, rightLat);
      for (let i = 0; i < seconds(10); i++) {
        stepWorld(world, systems, DT);
      }
      expect(civSlot.speed).toBeGreaterThan(17.5);
    } finally {
      rig.free();
    }
  });

  it('enforces the frozen cap, spawn exclusion, no roadblocks, 6-entrant world.cars and T1 contact rules', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(1234));
    for (const routeKind of ['legacy', 'test'] as const) {
      const rig = makeTrafficWorld(routeKind, {
        allAI: true,
        traffic: { seed: 404 },
      });
      try {
        const { track, world, bus, systems } = rig;
        const traffic = world.traffic!;
        expect(world.cars).toHaveLength(6);
        expect(world.physList).toHaveLength(6);
        expect(traffic.lookup.entrantCount).toBe(6);
        expect(traffic.lookup.records).toHaveLength(6 + TRAFFIC.maxActive);

        const initialCap = traffic.spawner.cap;
        const expectedMax = computeDensityTarget(track.length, traffic.laneIds.length, traffic.capacity, initialCap);

        // Mutating TRAFFIC.maxActive mid-race must NOT alter the active race cap (0012 §6).
        TRAFFIC.maxActive = 5;
        expect(traffic.spawner.cap).toBe(initialCap);

        const prevGen = new Int32Array(traffic.capacity);
        const carHitPayloads: GameEvents['carHit'][] = [];
        bus.on('carHit', (e) => carHitPayloads.push(e));

        const minPhys = TRAFFIC.vehicleLength + TRAFFIC.spawnOverlapMargin;
        const playerRef = () => ({
          x: world.player.phys.x,
          y: world.player.phys.y,
          z: world.player.phys.z,
          heading: world.player.phys.heading,
          u: track.wrapS(world.player.phys.s),
          speed: world.player.phys.fwdSpeed,
        });

        // Initial seeded slots must all be hidden and non-overlapping.
        const p0 = playerRef();
        for (let s = 0; s < traffic.capacity; s++) {
          const slot = traffic.pool.slots[s];
          if (slot.active) {
            expect(isPointVisible(p0, slot.x, slot.y, slot.z)).toBe(false);
            prevGen[s] = slot.generation;
          }
        }

        // Step for 15 seconds of live driving.
        for (let step = 0; step < seconds(15); step++) {
          stepWorld(world, systems, DT);
          expect(traffic.pool.activeCount).toBeLessThanOrEqual(expectedMax);
          expect(world.cars).toHaveLength(6);

          // Every freshly activated slot must obey visibility, non-overlap and no full-width roadblock.
          const pNow = playerRef();
          for (let s = 0; s < traffic.capacity; s++) {
            const slot = traffic.pool.slots[s];
            if (slot.active && slot.generation !== prevGen[s]) {
              expect(isPointVisible(pNow, slot.x, slot.y, slot.z)).toBe(false);
              for (const car of world.cars) {
                expect(Math.hypot(slot.x - car.phys.x, slot.z - car.phys.z)).toBeGreaterThanOrEqual(minPhys - 0.5);
              }
              prevGen[s] = slot.generation;
            }
          }
        }

        // Every carHit emitted carries valid participant roles (entrants and/or traffic).
        for (const hit of carHitPayloads) {
          expect(['player', 'rival', 'traffic']).toContain(hit.a.role);
          expect(['player', 'rival', 'traffic']).toContain(hit.b.role);
          if (hit.a.role !== 'traffic') expect(world.cars).toContain(hit.a);
          if (hit.b.role !== 'traffic') expect(world.cars).toContain(hit.b);
        }

        // Restore TRAFFIC.maxActive before next route iteration.
        TRAFFIC.maxActive = DEFAULT_TRAFFIC.maxActive;
      } finally {
        rig.free();
      }
    }
  });

  it('applies real Rapier contact response between racer and civilian, emits traffic carHit, and skips nearMiss while touching', () => {
    const rig = makeTrafficWorld('legacy', {
      entrantCount: 1,
      traffic: { seed: 405, capacity: 2, seedInitial: false },
    });
    try {
      const { track, world, bus, playerInput, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      const laneId = 'legacy-centre';
      const centre = laneCentreAt(track, 100, laneId);
      world.player.phys.placeAt(100, centre);
      // Set player cruising at 50 m/s directly behind a 16 m/s civilian 12 m ahead.
      world.player.phys.vx = Math.sin(world.player.phys.heading) * 50;
      world.player.phys.vz = Math.cos(world.player.phys.heading) * 50;
      playerInput.throttle = 1;

      const civId = traffic.activateAtLane(laneId, 112, 16, 16);
      const civPhys = traffic.vehicles[civId];

      const carHits: GameEvents['carHit'][] = [];
      let nearMissWhileTouching = 0;
      bus.on('carHit', (e) => carHits.push(e));

      let sawContact = false;
      let playerSpeedBeforeHit = 50;
      let playerSpeedAfterHit = 50;
      let civSpeedAfterHit = 16;

      for (let i = 0; i < seconds(1); i++) {
        const preV = world.player.phys.speed;
        stepWorld(world, systems, DT);
        if (traffic.isRacerTouchingSlot(0, civId) && world.player.phys.nearMissCar) {
          nearMissWhileTouching++;
        }
        if (traffic.isSlotInContact(civId) && !sawContact) {
          sawContact = true;
          playerSpeedBeforeHit = preV;
          playerSpeedAfterHit = world.player.phys.speed;
          civSpeedAfterHit = civPhys.speed;
        }
      }

      expect(sawContact).toBe(true);
      // Normal two-sided impulse: racer slows down significantly, civilian gets pushed forward.
      expect(playerSpeedAfterHit).toBeLessThan(playerSpeedBeforeHit - 10);
      expect(civSpeedAfterHit).toBeGreaterThan(25);
      // T2 emits carHit with roles for traffic contacts; T3 skips nearMiss on touching ticks.
      expect(carHits.length).toBeGreaterThanOrEqual(1);
      expect(carHits[0].a).toBe(world.player);
      expect(carHits[0].b.role).toBe('traffic');
      expect(nearMissWhileTouching).toBe(0);
    } finally {
      rig.free();
    }
  });

  it('overtake, retire, reverse and revisit: generations bump only on legal retirement and never while in contact', () => {
    const rig = makeTrafficWorld('legacy', {
      entrantCount: 1,
      traffic: { seed: 505, capacity: 4, seedInitial: false },
    });
    try {
      const { track, world, playerInput, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9; // hold automatic spawns off during overtake/retire phase

      const rightLat = laneCentreAt(track, 100, 'legacy-right');

      // Player starts behind in right lane; civilian starts ahead in left lane (generation 1).
      world.player.phys.placeAt(100, rightLat);
      const slotId = traffic.activateAtLane('legacy-left', 160, 15, 15);
      expect(slotId).toBe(0);
      const slot = traffic.pool.slots[slotId];
      const rec = traffic.lookup.getTrafficSlot(slotId)!;
      expect(slot.generation).toBe(1);
      expect(rec.generation).toBe(1);
      expect(rec.active).toBe(true);

      // Drive player at full throttle in right lane to overtake the civilian.
      playerInput.throttle = 1;
      let overtook = false;
      let retiredTick = -1;

      for (let tick = 0; tick < seconds(25); tick++) {
        // Keep player aligned to right lane via simple steering on the straight/curve.
        const sec = createSection();
        track.sampleAt(track.wrapS(world.player.phys.s + 18), sec);
        const lane = findLaneInSection(sec, 'legacy-right', 1)!;
        const tx = sec.position.x + sec.right.x * lane.centre;
        const tz = sec.position.z + sec.right.z * lane.centre;
        const dx = tx - world.player.phys.x;
        const dz = tz - world.player.phys.z;
        const fx = Math.sin(world.player.phys.heading);
        const fz = Math.cos(world.player.phys.heading);
        const r = dx * -fz + dz * fx;
        const f = dx * fx + dz * fz;
        playerInput.steer = Math.max(-1, Math.min(1, Math.atan2(r, f) * 2.5));

        const wasActive = slot.active;
        const prevDs = wrapDelta(world.player.phys.s, slot.u, track.length);
        stepWorld(world, systems, DT);

        if (prevDs < -10) overtook = true;
        if (wasActive && slot.active) {
          // Generation must NEVER change while active.
          expect(slot.generation).toBe(1);
          expect(rec.generation).toBe(1);
        }
        if (wasActive && !slot.active) {
          retiredTick = tick;
          // At retirement, it must have been outside [-windowBehind, +windowAhead] and hidden.
          expect(prevDs < -TRAFFIC.windowBehind || prevDs > TRAFFIC.windowAhead).toBe(true);
          expect(traffic.vehicles[slotId].body.isEnabled()).toBe(false);
          expect(rec.active).toBe(false);
          break;
        }
      }

      expect(overtook).toBe(true);
      expect(retiredTick).toBeGreaterThan(0);

      // Re-enable density and reverse player back toward the revisited stretch -> slot 0 respawns with generation 2!
      TRAFFIC.laneMetresPerCar = DEFAULT_TRAFFIC.laneMetresPerCar;
      playerInput.throttle = 0;
      playerInput.brake = 1;
      playerInput.steer = 0;
      for (let tick = 0; tick < seconds(6); tick++) {
        stepWorld(world, systems, DT);
      }

      // Slot 0 should have been reused with generation >= 2 and enabled body.
      expect(slot.generation).toBeGreaterThanOrEqual(2);
      expect(slot.active).toBe(true);
      expect(rec.generation).toBe(slot.generation);
      expect(rec.active).toBe(true);
      expect(traffic.vehicles[slotId].body.isEnabled()).toBe(true);

      // Verify contact-pair guard: a slot outside the window with active contact is NOT retired,
      // and retires immediately once contact clears.
      const heldId = traffic.pool.slots.find((s) => s.active)?.id ?? 0;
      const heldSlot = traffic.pool.slots[heldId];
      const genBefore = heldSlot.generation;
      const fakeInContact = new Uint8Array(traffic.capacity);
      fakeInContact[heldId] = 1;
      // Place player far ahead so heldSlot is well behind -windowBehind and hidden.
      const farU = track.wrapS(heldSlot.u + 400);
      const secFar = createSection();
      track.sampleAt(farU, secFar);
      const farPlayer = { x: secFar.x, y: 0, z: secFar.z, heading: Math.atan2(secFar.tx, secFar.tz), u: farU, speed: 30 };
      traffic.spawner.recycleOutOfWindow(farPlayer, [], fakeInContact);
      expect(heldSlot.active).toBe(true);
      expect(heldSlot.generation).toBe(genBefore);

      // Once contact clears, the same out-of-window hidden slot legally retires.
      fakeInContact[heldId] = 0;
      const retiredAfterClear = traffic.spawner.recycleOutOfWindow(farPlayer, [], fakeInContact);
      expect(retiredAfterClear).toBe(1);
      expect(heldSlot.active).toBe(false);
      expect(heldSlot.generation).toBe(genBefore); // bumps only when later reused
    } finally {
      rig.free();
    }
  });

  it('is tick-by-tick deterministic: same seed matches, non-reroll restart matches fresh, and reroll differs yet replays', () => {
    const mathRandomSpy = vi.spyOn(Math, 'random').mockImplementation(seededRandom(777));
    const rigA = makeTrafficWorld('legacy', {
      allAI: true,
      traffic: { seed: 202604 },
    });
    vi.mocked(Math.random).mockImplementation(seededRandom(777));
    const rigB = makeTrafficWorld('legacy', {
      allAI: true,
      traffic: { seed: 202604 },
    });

    try {
      // 1. Two fresh worlds with the same seed match tick-by-tick for 8 seconds.
      const freshTrace: ReturnType<typeof snapshotTraffic>[] = [snapshotTraffic(rigB.world)];
      expect(snapshotTraffic(rigA.world)).toEqual(freshTrace[0]);

      for (let i = 0; i < seconds(8); i++) {
        stepWorld(rigA.world, rigA.systems, DT);
        stepWorld(rigB.world, rigB.systems, DT);
        const snapB = snapshotTraffic(rigB.world);
        freshTrace.push(snapB);
        if (i % 12 === 0 || i === seconds(8) - 1) {
          expect(snapshotTraffic(rigA.world)).toEqual(snapB);
        }
      }

      // Run rigA further so traffic spawns, moves and retires before restarting.
      for (let i = 0; i < seconds(6); i++) {
        stepWorld(rigA.world, rigA.systems, DT);
      }

      // 2. Non-reroll restart reproduces the fresh run bit-for-bit tick by tick.
      const callsBeforeRestart = mathRandomSpy.mock.calls.length;
      restartRace(rigA.world, { reroll: false });
      expect(mathRandomSpy.mock.calls.length).toBe(callsBeforeRestart);
      expect(snapshotTraffic(rigA.world)).toEqual(freshTrace[0]);

      for (let i = 0; i < seconds(8); i++) {
        stepWorld(rigA.world, rigA.systems, DT);
        if (i % 12 === 0 || i === seconds(8) - 1) {
          expect(snapshotTraffic(rigA.world)).toEqual(freshTrace[i + 1]);
        }
      }

      // 3. Reroll produces a different seed & population, and replaying it reproduces identically.
      const seedBeforeReroll = rigA.world.traffic!.spawner.seed;
      restartRace(rigA.world, { reroll: true });
      const rerolledSeed = rigA.world.traffic!.spawner.seed;
      expect(rerolledSeed).not.toBe(seedBeforeReroll);

      const rerolledSnap0 = snapshotTraffic(rigA.world);
      expect(rerolledSnap0.slots).not.toEqual(freshTrace[0].slots);
      for (let i = 0; i < seconds(4); i++) {
        stepWorld(rigA.world, rigA.systems, DT);
      }
      const rerolledSnapEnd = snapshotTraffic(rigA.world);

      // Replaying via restartRace({ reroll: false }) reproduces the rerolled run exactly.
      restartRace(rigA.world, { reroll: false });
      expect(rigA.world.traffic!.spawner.seed).toBe(rerolledSeed);
      expect(snapshotTraffic(rigA.world)).toEqual(rerolledSnap0);
      for (let i = 0; i < seconds(4); i++) {
        stepWorld(rigA.world, rigA.systems, DT);
      }
      expect(snapshotTraffic(rigA.world)).toEqual(rerolledSnapEnd);

      // 4. Traffic setup, stepping and reroll itself never touch Math.random().
      const soloRig = makeTrafficWorld('test', { entrantCount: 1, allAI: false, traffic: { seed: 555 } });
      try {
        const beforeSolo = mathRandomSpy.mock.calls.length;
        for (let i = 0; i < seconds(2); i++) stepWorld(soloRig.world, soloRig.systems, DT);
        restartRace(soloRig.world, { reroll: true });
        for (let i = 0; i < seconds(2); i++) stepWorld(soloRig.world, soloRig.systems, DT);
        expect(mathRandomSpy.mock.calls.length).toBe(beforeSolo);
      } finally {
        soloRig.free();
      }
    } finally {
      rigA.free();
      rigB.free();
    }
  });

  it('performs no traffic-side heap growth or buffer churn after warm-up on the hot path', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(99));
    const rig = makeTrafficWorld('legacy', {
      allAI: true,
      traffic: { seed: 8080 },
    });
    try {
      const { world, systems } = rig;
      const traffic = world.traffic!;

      // Capture setup object identities to confirm zero replacement/churn during play.
      const origSlots = traffic.pool.slots.slice();
      const origVehicles = traffic.vehicles.slice();
      const origRecords = traffic.lookup.records.slice();

      // Warm up JIT + full population (let traffic reach steady ~20-car flow with spawns/retires).
      for (let i = 0; i < seconds(15); i++) {
        stepWorld(world, systems, DT);
      }
      expect(traffic.pool.activeCount).toBeGreaterThanOrEqual(15);

      // Advance the full wired simulation (including Rapier stepPhysics, spawns and retirements)
      // and verify every preallocated slot, CarPhysics and VehicleRecord keeps exact object identity.
      for (let i = 0; i < seconds(10); i++) {
        stepWorld(world, systems, DT);
      }
      for (let s = 0; s < traffic.capacity; s++) {
        expect(traffic.pool.slots[s]).toBe(origSlots[s]);
        expect(traffic.vehicles[s]).toBe(origVehicles[s]);
      }
      for (let r = 0; r < traffic.lookup.records.length; r++) {
        expect(traffic.lookup.records[r]).toBe(origRecords[r]);
      }

      // Measure game-side heap growth across 4,000 consecutive ticks of stepTraffic + driveCivilians
      // (stubbing Rapier's internal WASM RawVector/RawRotation marshalling in syncBody so we strictly
      // measure game-side JS allocations per 0012 §3: "No game-side per-step allocation for traffic").
      // Force a full GC on both sides so this measures retained growth, independent of GC timing.
      // Unforced heapUsed also counts V8's short-lived HeapNumber boxes from float maths (~3 KB/tick
      // for 20 civilians, the same shared handling code racers run), which made the reading flaky.
      type NodeProcess = { memoryUsage(): { heapUsed: number }; getBuiltinModule(id: string): unknown };
      const proc = (globalThis as { process?: NodeProcess }).process!;
      (proc.getBuiltinModule('node:v8') as { setFlagsFromString(f: string): void }).setFlagsFromString('--expose-gc');
      const gc = (proc.getBuiltinModule('node:vm') as { runInNewContext(code: string): unknown }).runInNewContext('gc') as () => void;
      for (const v of traffic.vehicles) {
        (v as unknown as { syncBody: () => void }).syncBody = () => {};
      }
      for (let i = 0; i < 1000; i++) {
        traffic.stepTraffic(world);
        traffic.driveCivilians(DT);
      }
      gc();
      const before = proc.memoryUsage().heapUsed;
      for (let i = 0; i < 4000; i++) {
        traffic.stepTraffic(world);
        traffic.driveCivilians(DT);
      }
      gc();
      const after = proc.memoryUsage().heapUsed;

      expect(after - before).toBeLessThan(256 * 1024);
    } finally {
      rig.free();
    }
  });
});
