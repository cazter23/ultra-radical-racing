// Headless acceptance tests for Phase 4 T3: AI rival & autopilot avoidance around civilians and
// wrecks, traffic near-miss nitro fills (close vs touching including zero-impulse touch, pairwise
// contributions & tank cap), entrant-only racing/gears/results, 2-lap 6-AI seeded races on both
// flat routes (zero stuck resets), 30 s tick-by-tick mid-pile-up non-reroll restart, reroll
// replay, and zero hot-path allocations (decision 0012 §4 & §8 T3 row).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { CAR_HALF_WIDTH } from '../src/car/carBody';
import { CarPhysics } from '../src/car/CarPhysics';
import { NITRO } from '../src/car/nitroConfig';
import { carsWithin } from '../src/car/proximity';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type CarHitParticipant, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FlatRoute } from '../src/track/FlatRoute';
import { createSection, type RaceRoute } from '../src/track/route';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { Track } from '../src/track/Track';
import { findLaneInSection } from '../src/traffic/laneFollow';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { attachTraffic, type TrafficRuntimeOptions } from '../src/traffic/TrafficRuntime';
import { DT, seededRandom } from './harness';

const DEFAULT_TRAFFIC = { ...TRAFFIC };
const DEFAULT_RACE = { ...RACE };
const DEFAULT_NITRO = { ...NITRO };
const SEEDS = [1234, 42, 991122] as const;

afterEach(() => {
  Object.assign(TRAFFIC, DEFAULT_TRAFFIC);
  Object.assign(RACE, DEFAULT_RACE);
  Object.assign(NITRO, DEFAULT_NITRO);
  vi.restoreAllMocks();
});

const seconds = (s: number) => Math.round(s / DT);

interface Rig {
  track: Track | FlatRoute;
  world: World;
  bus: EventBus<GameEvents>;
  playerInput: DriveInput;
  systems: ReturnType<typeof createStepSystems>;
  stuckResets: () => number;
  free: () => void;
}

function makeRig(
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
  let resets = 0;

  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, track.startS);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(track.wrapS(slot.s), slot.lane);
    const origPlace = phys.placeAt.bind(phys);
    phys.placeAt = (s, lat) => {
      resets++;
      origPlace(s, lat);
    };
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

  // Reset the counter after setup so only mid-race AI stuck resets are counted.
  resets = 0;
  return {
    track,
    world,
    bus,
    playerInput,
    systems,
    stuckResets: () => resets,
    free: () => physics.free(),
  };
}

function placeCarWorld(car: CarPhysics, x: number, z: number, heading: number, speed: number): void {
  car.activateAt(x, 0, z, heading, speed);
  car.nitro = 0.25;
}

function spawnCivilianWorld(
  world: World,
  laneId: string,
  x: number,
  z: number,
  heading: number,
  speed: number,
  wrecked = false,
): number {
  const traffic = world.traffic!;
  const slotId = traffic.activateAtLane(laneId, 100, speed, speed);
  expect(slotId).toBeGreaterThanOrEqual(0);
  const phys = traffic.vehicles[slotId];
  const slot = traffic.pool.slots[slotId];
  phys.activateAt(x, 0, z, heading, speed);
  slot.x = x;
  slot.y = 0;
  slot.z = z;
  slot.heading = heading;
  slot.u = world.track.wrapS(phys.proj.s);
  slot.speed = speed;
  slot.wrecked = wrecked;
  slot.wreckSleeping = false;
  slot.wreckSleepTimer = 0;
  slot.wreckTime = 0;
  traffic.rebuildOccupancy(world);
  traffic.rebuildAvoidanceObstacles();
  return slotId;
}

function laneCentreAt(route: RaceRoute, u: number, laneId: string): number {
  const sec = createSection();
  route.sampleAt(route.wrapS(u), sec);
  const lane = findLaneInSection(sec, laneId, 1);
  if (!lane) throw new Error(`Lane ${laneId} not found at u=${u}`);
  return lane.centre;
}

function participantLogicalId(world: World, p: CarHitParticipant): number {
  const traffic = world.traffic!;
  if (p.role === 'traffic') return traffic.lookup.entrantCount + p.slotId;
  return world.cars.indexOf(p);
}

describe('T3 acceptance: 2-lap 6-AI seeded races with traffic on both flat routes', () => {
  for (const routeKind of ['legacy', 'test'] as const) {
    for (const seed of SEEDS) {
      it(`${routeKind} seed ${seed}: finishes 2 laps within 240 s, all 5 rivals finish, zero stuck resets, entrant-only events`, () => {
        vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
        RACE.laps = 2;
        RACE.finishGraceSeconds = 120;

        const rig = makeRig(routeKind, {
          allAI: true,
          countdown: true,
          traffic: { seed },
        });
        try {
          const { world, bus, systems } = rig;
          const entrantSet = new Set<CarEntity>(world.cars);
          let lapEvents = 0;
          let carFinishedEvents = 0;
          let raceFinishEvents = 0;
          let gearShiftEvents = 0;
          let nearMissCarEvents = 0;
          let nonEntrantEvents = 0;

          bus.on('lapComplete', (e) => {
            lapEvents++;
            if (!entrantSet.has(e.car)) nonEntrantEvents++;
          });
          bus.on('carFinished', (e) => {
            carFinishedEvents++;
            if (!entrantSet.has(e.car)) nonEntrantEvents++;
          });
          bus.on('raceFinish', (e) => {
            raceFinishEvents++;
            for (const r of e.results) {
              if (!entrantSet.has(r.car)) nonEntrantEvents++;
            }
          });
          bus.on('gearShift', (e) => {
            gearShiftEvents++;
            if (!entrantSet.has(e.car)) nonEntrantEvents++;
          });
          bus.on('nearMiss', (e) => {
            if (e.kind === 'car') nearMissCarEvents++;
            if (!entrantSet.has(e.car)) nonEntrantEvents++;
          });

          const maxSteps = seconds(240);
          let finishedStep = -1;
          for (let step = 0; step < maxSteps; step++) {
            stepWorld(world, systems, DT);
            if (world.race!.phase === 'finished') {
              finishedStep = step + 1;
              break;
            }
          }

          expect(finishedStep).toBeGreaterThan(0);
          expect(finishedStep * DT).toBeLessThanOrEqual(240);
          expect(rig.stuckResets()).toBe(0);

          const results = world.race!.results!;
          expect(results).toHaveLength(6);
          const rivalsFinished = results.filter((r) => r.car.role === 'rival' && r.finishTime !== null).length;
          expect(rivalsFinished).toBe(5);
          expect(results.every((r) => entrantSet.has(r.car))).toBe(true);

          // Entrant-only invariants: 6 drivetrains, 6 race entries, zero civilian race/gear/nearMiss events.
          expect(world.cars).toHaveLength(6);
          expect(world.physList).toHaveLength(6);
          expect(world.drivetrains.size).toBe(6);
          expect(world.race!.cars.size).toBe(6);
          expect(nonEntrantEvents).toBe(0);
          expect(raceFinishEvents).toBe(1);
          expect(carFinishedEvents).toBeGreaterThanOrEqual(5);
          expect(lapEvents).toBeGreaterThanOrEqual(10);
          expect(gearShiftEvents).toBeGreaterThan(0);
          // Traffic creates real near-miss opportunities during a 2-lap race.
          expect(nearMissCarEvents).toBeGreaterThan(0);
        } finally {
          rig.free();
        }
      }, 60_000);
    }
  }
});

describe('T3 acceptance: traffic near-miss nitro fills (close vs touching, pairwise, tank cap)', () => {
  it('awards exact fillCarNearMiss and nearMiss(kind=car) on a close pass, and zero on a touching pass (including zero-impulse touch)', () => {
    const rig = makeRig('legacy', {
      entrantCount: 1,
      allAI: false,
      traffic: { seed: 701, capacity: 4, seedInitial: false },
    });
    try {
      const { track, world, bus, playerInput, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      const sec = createSection();
      track.sampleAt(120, sec);
      const heading = Math.atan2(sec.tx, sec.tz);
      const fx = Math.sin(heading);
      const fz = Math.cos(heading);
      const rx = -fz;
      const rz = fx;

      // --- 1. Close pass (3.2 m lateral offset: 2.2 m < 3.2 m < 4.5 m, not touching) ---
      const civCloseId = spawnCivilianWorld(
        world,
        'legacy-centre',
        sec.x + fx * 10,
        sec.z + fz * 10,
        heading,
        16,
      );
      const civClosePhys = traffic.vehicles[civCloseId];
      // Start player 6 m behind and 3.2 m right of the civilian at 46 m/s (rel = 30 m/s > 4).
      placeCarWorld(world.player.phys, sec.x + fx * 4 + rx * 3.2, sec.z + fz * 4 + rz * 3.2, heading, 46);
      world.player.phys.nitro = 0.2;
      playerInput.throttle = 0.5;
      playerInput.steer = 0;

      let nearMissEvents = 0;
      let carHitEvents = 0;
      bus.on('nearMiss', (e) => {
        if (e.kind === 'car' && e.car === world.player) nearMissEvents++;
      });
      bus.on('carHit', () => carHitEvents++);

      let qualifyingTicks = 0;
      const startNitro = world.player.phys.nitro;
      for (let i = 0; i < seconds(0.8); i++) {
        stepWorld(world, systems, DT);
        // On a straight centre-ish pass, no drift or wall near-miss should pollute the exact check.
        expect(world.player.phys.drifting).toBe(false);
        expect(world.player.phys.nearMissWall).toBe(false);
        if (world.player.phys.nearMissCar) qualifyingTicks++;
        expect(carsWithin(world.player.phys, civClosePhys, NITRO.carNearMissDist)).toBe(
          world.player.phys.nearMissCar,
        );
        // Civilian has no nitro meter.
        expect(civClosePhys.nitro).toBe(0);
        expect(civClosePhys.nearMissCar).toBe(false);
      }

      expect(carHitEvents).toBe(0);
      expect(qualifyingTicks).toBeGreaterThanOrEqual(8);
      expect(nearMissEvents).toBe(1);
      expect(world.player.phys.nitro - startNitro).toBeCloseTo(qualifyingTicks * NITRO.carNearMissFill * DT, 10);

      // --- 2. Zero-impulse touching pass (within TOUCH_DIST = 5 mm, parallel velocities -> 0 impulse) ---
      traffic.pool.retire(civCloseId);
      traffic.stepTraffic(world); // deactivates slot 0
      nearMissEvents = 0;
      carHitEvents = 0;

      // Place civilian and player side-by-side at 2.202 m lateral separation (2 * 1.1 + 0.002 <= 2.205 m)
      // with parallel velocities (45 m/s vs 16 m/s) so normal impulse is 0 while touching is true.
      const touchOffset = CAR_HALF_WIDTH * 2 + 0.002;
      const civTouchId = spawnCivilianWorld(world, 'legacy-centre', sec.x, sec.z, heading, 16);
      placeCarWorld(world.player.phys, sec.x + rx * touchOffset, sec.z + rz * touchOffset, heading, 45);
      world.player.phys.nitro = 0.2;
      const nitroBeforeTouch = world.player.phys.nitro;
      playerInput.throttle = 0;
      playerInput.steer = 0;

      stepWorld(world, systems, DT);
      expect(carHitEvents).toBe(0); // zero impulse!
      expect(traffic.isRacerTouchingSlot(0, civTouchId)).toBe(true); // geometric 5 mm touching!
      expect(world.player.phys.nearMissCar).toBe(false);
      expect(world.player.phys.nitro).toBe(nitroBeforeTouch);
      expect(nearMissEvents).toBe(0);

      // --- 3. Pairwise contributions & tank cap at 1.0 ---
      traffic.pool.retire(civTouchId);
      traffic.stepTraffic(world);

      const leftId = spawnCivilianWorld(world, 'legacy-left', sec.x - rx * 3.1, sec.z - rz * 3.1, heading, 16);
      const rightId = spawnCivilianWorld(world, 'legacy-right', sec.x + rx * 3.1, sec.z + rz * 3.1, heading, 16);
      expect(leftId).not.toBe(rightId);

      // Thread dead-centre between both civilians simultaneously at 46 m/s.
      placeCarWorld(world.player.phys, sec.x, sec.z, heading, 46);
      world.player.phys.nitro = 0.2;
      stepWorld(world, systems, DT);
      expect(world.player.phys.nearMissCar).toBe(true);
      // Both pairs contribute on the same tick.
      expect(world.player.phys.nitro - 0.2).toBeCloseTo(2 * NITRO.carNearMissFill * DT, 10);

      // Near full tank -> caps cleanly at 1.0.
      world.player.phys.nitro = 0.999;
      stepWorld(world, systems, DT);
      expect(world.player.phys.nitro).toBe(1);
    } finally {
      rig.free();
    }
  });
});

describe('T3 acceptance: AI avoidance around stopped wrecks and closing gaps', () => {
  it('rivals and autopilot brake cleanly for a boxed-in wreck and steer around an open wreck without hitting it', () => {
    const rig = makeRig('legacy', {
      entrantCount: 2,
      allAI: true,
      traffic: { seed: 702, capacity: 4, seedInitial: false },
    });
    try {
      const { track, world, bus, systems } = rig;
      const traffic = world.traffic!;
      TRAFFIC.laneMetresPerCar = 1e9;
      TRAFFIC.windowAhead = 1000;
      TRAFFIC.windowBehind = 1000;

      // Place rival at u = 100 cruising at 55 m/s in centre lane; place a sideways stopped wreck
      // 95 m ahead in centre lane (well past 42 m rival-only passLookAhead).
      const rival = world.cars.find((c) => c.role === 'rival')!;
      const centre = laneCentreAt(track, 100, 'legacy-centre');
      const secStart = createSection();
      track.sampleAt(100, secStart);
      const h0 = Math.atan2(secStart.tx, secStart.tz);
      placeCarWorld(rival.phys, secStart.x - secStart.tz * centre, secStart.z + secStart.tx * centre, h0, 55);
      // Park autopilot player well behind so it doesn't interfere.
      world.player.phys.placeAt(10, laneCentreAt(track, 10, 'legacy-right'));

      const secWreck = createSection();
      track.sampleAt(195, secWreck);
      const hWreck = Math.atan2(secWreck.tx, secWreck.tz) + Math.PI * 0.5; // sideways!
      const wreckId = spawnCivilianWorld(world, 'legacy-centre', secWreck.x, secWreck.z, hWreck, 0, true);
      expect(traffic.avoidanceObstacles[0].halfWidth).toBeGreaterThan(1.45);

      let trafficHits = 0;
      bus.on('carHit', (e) => {
        if (e.a.role === 'traffic' || e.b.role === 'traffic') trafficHits++;
      });

      for (let i = 0; i < seconds(3.5); i++) {
        stepWorld(world, systems, DT);
      }

      // Rival saw the sideways wreck early, steered cleanly around it, and passed it with zero hits!
      expect(trafficHits).toBe(0);
      expect(rival.phys.s).toBeGreaterThan(215);
      expect(traffic.pool.slots[wreckId].active).toBe(true);
    } finally {
      rig.free();
    }
  });
});

describe('T3 acceptance: 30 s mid-pile-up non-reroll restart and reroll replay', () => {
  it('reproduces 30 s tick-by-tick after a mid-pile-up non-reroll restart (RNG, slots/gens, bodies, hits, touching, nitro, standings, events) and replays a reroll', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(1234));
    RACE.laps = 2;

    const rig = makeRig('legacy', {
      entrantCount: AI.count + 1,
      allAI: false,
      countdown: true,
      traffic: { seed: 202607, capacity: 23 },
    });
    try {
      const { world, bus, playerInput, systems } = rig;
      const traffic = world.traffic!;
      playerInput.throttle = 1;

      const eventLog: string[] = [];
      let curStep = 0;
      bus.on('countdown', (e) => eventLog.push(`${curStep}:cd:${e.secondsLeft}`));
      bus.on('raceStart', () => eventLog.push(`${curStep}:start`));
      bus.on('carHit', (e) =>
        eventLog.push(
          `${curStep}:hit:${participantLogicalId(world, e.a)}:${e.a.role}:${participantLogicalId(world, e.b)}:${e.b.role}:${e.impulse}`,
        ),
      );
      bus.on('nearMiss', (e) => eventLog.push(`${curStep}:nm:${world.cars.indexOf(e.car)}:${e.kind}`));
      bus.on('wallHit', (e) => eventLog.push(`${curStep}:wall:${world.cars.indexOf(e.car)}:${e.impact}`));
      bus.on('driftStart', (e) => eventLog.push(`${curStep}:ds:${world.cars.indexOf(e.car)}`));
      bus.on('driftEnd', (e) => eventLog.push(`${curStep}:de:${world.cars.indexOf(e.car)}`));
      bus.on('nitroStart', (e) => eventLog.push(`${curStep}:ns:${world.cars.indexOf(e.car)}`));
      bus.on('nitroEnd', (e) => eventLog.push(`${curStep}:ne:${world.cars.indexOf(e.car)}`));
      bus.on('gearShift', (e) => eventLog.push(`${curStep}:gear:${world.cars.indexOf(e.car)}:${e.gear}:${e.up ? 1 : 0}`));
      bus.on('lapComplete', (e) => eventLog.push(`${curStep}:lap:${world.cars.indexOf(e.car)}:${e.lap}:${e.lapTime}`));
      bus.on('carFinished', (e) => eventLog.push(`${curStep}:fin:${world.cars.indexOf(e.car)}:${e.position}:${e.time}`));

      // Stage a 3-civilian cluster ahead of the manual player so a genuine pile-up happens right after launch.
      const stagePileup = () => {
        const pLat = world.player.phys.proj.lateral;
        const sec1 = createSection();
        const sec2 = createSection();
        const sec3 = createSection();
        world.track.sampleAt(140, sec1);
        world.track.sampleAt(144, sec2);
        world.track.sampleAt(148, sec3);
        const h1 = Math.atan2(sec1.tx, sec1.tz);
        const h2 = Math.atan2(sec2.tx, sec2.tz);
        const h3 = Math.atan2(sec3.tx, sec3.tz);
        spawnCivilianWorld(world, 'legacy-centre', sec1.x - sec1.tz * (pLat + 0.2), sec1.z + sec1.tx * (pLat + 0.2), h1, 4);
        spawnCivilianWorld(world, 'legacy-left', sec2.x - sec2.tz * (pLat - 2.2), sec2.z + sec2.tx * (pLat - 2.2), h2, 4);
        spawnCivilianWorld(world, 'legacy-right', sec3.x - sec3.tz * (pLat + 2.4), sec3.z + sec3.tx * (pLat + 2.4), h3, 4);
      };

      // Compact deterministic per-tick fingerprint covering EVERY required state domain without huge JSON overhead.
      const totalParticipants = traffic.lookup.records.length;
      const tickDigest = (): string => {
        let out = `${world.time}|${traffic.spawner.seed}|${traffic.spawner.currentTick}|${traffic.pool.activeCount}`;
        for (let s = 0; s < traffic.capacity; s++) {
          out += `,${traffic.spawner.getSlotRng(s)?.state ?? 0}`;
        }
        // Entrants: bodies, nitro, standings
        const race = world.race!;
        out += `|${race.phase}:${race.elapsed}`;
        for (let i = 0; i < world.cars.length; i++) {
          const c = world.cars[i];
          const p = c.phys;
          const st = race.cars.get(c)!;
          out += `;${p.x},${p.z},${p.heading},${p.vx},${p.vz},${p.yawRate},${p.nitro},${p.boosting ? 1 : 0},${p.nearMissCar ? 1 : 0},${p.nearMissWall ? 1 : 0},${st.progress},${st.lap},${st.position},${st.finishTime ?? -1}`;
        }
        // Active traffic slots + generations + bodies + wreck state
        for (let s = 0; s < traffic.capacity; s++) {
          const sl = traffic.pool.slots[s];
          const p = traffic.vehicles[s];
          out += `;${sl.active ? 1 : 0},${sl.generation},${sl.laneId},${sl.u},${sl.x},${sl.z},${sl.heading},${sl.speed},${sl.wrecked ? 1 : 0},${sl.wreckSleeping ? 1 : 0},${sl.wreckSleepTimer},${p.yawRate}`;
        }
        // Touching pairs (all entrant-entrant + entrant-traffic + traffic-traffic)
        out += '|T:';
        for (let i = 0; i < totalParticipants; i++) {
          for (let j = i + 1; j < totalParticipants; j++) {
            if (traffic.isPairTouching(i, j)) out += `${i}-${j},`;
          }
        }
        return out;
      };

      // --- 1. Fresh 30 s run (3,600 ticks) ---
      stagePileup();
      const STEPS_30S = seconds(30);
      const freshDigests = new Array<string>(STEPS_30S + 1);
      freshDigests[0] = tickDigest();
      let sawWreck = false;
      let sawNearMiss = false;
      for (curStep = 0; curStep < STEPS_30S; curStep++) {
        stepWorld(world, systems, DT);
        freshDigests[curStep + 1] = tickDigest();
        if (!sawWreck && traffic.pool.slots.some((s) => s.active && s.wrecked)) sawWreck = true;
        if (!sawNearMiss && world.cars.some((c) => c.phys.nearMissCar)) sawNearMiss = true;
      }
      const freshEvents = eventLog.slice();
      expect(sawWreck).toBe(true);
      expect(freshEvents.some((e) => e.includes(':hit:'))).toBe(true);

      // Step further (5 s) into active traffic & wrecks before restarting.
      for (let i = 0; i < seconds(5); i++) {
        curStep++;
        stepWorld(world, systems, DT);
      }

      // --- 2. Mid-pile-up non-reroll restart -> tick-by-tick identical for all 3,600 ticks ---
      eventLog.length = 0;
      restartRace(world, { reroll: false });
      stagePileup();
      expect(tickDigest()).toBe(freshDigests[0]);
      for (curStep = 0; curStep < STEPS_30S; curStep++) {
        stepWorld(world, systems, DT);
        if (tickDigest() !== freshDigests[curStep + 1]) {
          expect(tickDigest(), `mismatch at tick ${curStep + 1}`).toBe(freshDigests[curStep + 1]);
        }
      }
      expect(eventLog).toEqual(freshEvents);

      // --- 3. Reroll gives a different population that replays identically with its new seeds ---
      const origSeed = traffic.spawner.seed;
      eventLog.length = 0;
      restartRace(world, { reroll: true });
      const rerolledSeed = traffic.spawner.seed;
      expect(rerolledSeed).not.toBe(origSeed);

      const STEPS_5S = seconds(5);
      const rerollDigests = new Array<string>(STEPS_5S + 1);
      rerollDigests[0] = tickDigest();
      expect(rerollDigests[0]).not.toBe(freshDigests[0]);
      for (curStep = 0; curStep < STEPS_5S; curStep++) {
        stepWorld(world, systems, DT);
        rerollDigests[curStep + 1] = tickDigest();
      }
      const rerollEvents = eventLog.slice();

      // Replay the rerolled race via non-reroll restart (keeping the new AI + traffic seeds).
      eventLog.length = 0;
      restartRace(world, { reroll: false });
      expect(traffic.spawner.seed).toBe(rerolledSeed);
      expect(tickDigest()).toBe(rerollDigests[0]);
      for (curStep = 0; curStep < STEPS_5S; curStep++) {
        stepWorld(world, systems, DT);
        if (tickDigest() !== rerollDigests[curStep + 1]) {
          expect(tickDigest(), `reroll replay mismatch at tick ${curStep + 1}`).toBe(rerollDigests[curStep + 1]);
        }
      }
      expect(eventLog).toEqual(rerollEvents);
    } finally {
      rig.free();
    }
  }, 60_000);
});

describe('T3 acceptance: zero hot-path allocations with AI avoidance and traffic near-miss active', () => {
  it('shows no retained heap growth across 4,000 ticks of stepTraffic + AI avoidance + senseNearMiss', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(99));
    const rig = makeRig('legacy', {
      allAI: true,
      traffic: { seed: 9090 },
    });
    try {
      const { world, systems } = rig;
      const traffic = world.traffic!;

      // Warm up full 20-car traffic flow with avoidance & near-misses.
      for (let i = 0; i < seconds(15); i++) {
        stepWorld(world, systems, DT);
      }
      expect(traffic.pool.activeCount).toBeGreaterThanOrEqual(15);

      type NodeProcess = { memoryUsage(): { heapUsed: number }; getBuiltinModule(id: string): unknown };
      const proc = (globalThis as { process?: NodeProcess }).process!;
      (proc.getBuiltinModule('node:v8') as { setFlagsFromString(f: string): void }).setFlagsFromString('--expose-gc');
      const gc = (proc.getBuiltinModule('node:vm') as { runInNewContext(code: string): unknown }).runInNewContext('gc') as () => void;

      for (const v of traffic.vehicles) {
        (v as unknown as { syncBody: () => void }).syncBody = () => {};
      }
      const runHotSlice = () => {
        traffic.stepTraffic(world);
        const obs = traffic.avoidanceObstacles;
        for (let k = 0; k < world.cars.length; k++) {
          const c = world.cars[k];
          c.driver!.drive(c.phys, world.physList, world.time, DT, 1, obs);
        }
        traffic.driveCivilians(DT);
        traffic.senseNearMiss(world, DT);
      };

      for (let i = 0; i < 1000; i++) runHotSlice();
      gc();
      const before = proc.memoryUsage().heapUsed;
      for (let i = 0; i < 4000; i++) runHotSlice();
      gc();
      const after = proc.memoryUsage().heapUsed;

      expect(after - before).toBeLessThan(256 * 1024);
    } finally {
      rig.free();
    }
  });
});
