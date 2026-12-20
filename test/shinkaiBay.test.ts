// C1b: Shinkai Bay Circuit (`c1-shinkai-bay`): authored route data and validator results, city-kit
// placement from route data, seeded 6-AI races, and the barricaded J2-E roadworks arm (B3-1).
import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import type { RaceDifficulty } from '../src/ai/aiConfig';
import { getCar, ROSTER } from '../src/car/cars';
import { defaultSlots } from '../src/car/customization';
import { MODES } from '../src/meta/catalog';
import { EventBus } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { buildRaceWorld, defaultRaceSetup, deriveDriverSeed, type RaceSetup } from '../src/game/raceSetup';
import { RACE } from '../src/game/raceConfig';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { CarPhysics } from '../src/car/CarPhysics';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';

const DT = 1 / 120;
const SEEDS = [1234, 42, 991122] as const;
const LAPS = 3;
const route = new NetworkRoute(SHINKAI_BAY_TRACK);
const worlds: PhysicsWorld[] = [];
const savedRace = { ...RACE };
afterEach(() => {
  Object.assign(RACE, savedRace);
  for (const w of worlds.splice(0)) w.free();
});

interface CarRun { role: 'player' | 'rival'; lapTimes: number[]; boostSeconds: number[]; wallTouchSteps: number; rivalTouchSteps: number; resets: number; badLaunches: number; jumps: number; landings: number }

/** Runs a seeded race with the game's own world builder and systems, recording per-car telemetry. */
function runSetup(setup: RaceSetup): CarRun[] {
  const world = buildRaceWorld(setup);
  worlds.push(world.physics);
  RACE.finishGraceSeconds = 60;
  const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
  const jumps = (world.track as NetworkRoute).jumpRanges;
  const runs: CarRun[] = world.cars.map(c => ({ role: c.role, lapTimes: [], boostSeconds: [0, 0, 0], wallTouchSteps: 0, rivalTouchSteps: 0, resets: 0, badLaunches: 0, jumps: 0, landings: 0 }));
  world.cars.forEach((c, k) => {
    const place = c.phys.placeAt.bind(c.phys);
    c.phys.placeAt = (s, lat) => { runs[k].resets++; place(s, lat); };
  });
  const wasAirborne = world.cars.map(() => false);
  for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
    const sBefore = world.cars.map(c => c.phys.s);
    stepWorld(world, systems, DT);
    world.cars.forEach((c, k) => {
      const p = c.phys;
      const state = world.race!.cars.get(c)!;
      if (p.boosting && state.finishTime === null) runs[k].boostSeconds[Math.min(LAPS - 1, state.lapTimes.length)] += DT;
      if (state.finishTime === null && world.physics.wallContact(p.collider) !== null) runs[k].wallTouchSteps++;
      if (c.role === 'rival' && state.finishTime === null) {
        for (const other of world.cars) if (other.role === 'rival' && p.touching.has(other.phys)) runs[k].rivalTouchSteps++;
      }
      if (state.finishTime === null) {
        if (p.airborne && !wasAirborne[k]) {
          if (jumps.some(j => sBefore[k] >= j.startS - 2 && sBefore[k] <= j.endS + 8)) runs[k].jumps++;
          else runs[k].badLaunches++;
        }
        if (!p.airborne && wasAirborne[k] && p.grounded && p.routeProjection.hint.edgeId === 'harbourJump') runs[k].landings++;
      }
      wasAirborne[k] = p.airborne;
    });
  }
  world.cars.forEach((c, k) => { runs[k].lapTimes = [...world.race!.cars.get(c)!.lapTimes]; });
  return runs;
}

function runRace(seed: number, entrants?: 1, difficulty: RaceDifficulty = 'normal'): CarRun[] {
  const setup = defaultRaceSetup({ trackId: 'c1-shinkai-bay', laps: LAPS, seed, autopilot: true, difficulty });
  if (entrants === 1) setup.entrants = [{ driver: 'player' }];
  return runSetup(setup);
}

describe('C1b: AI laps of Shinkai Bay', () => {
  it('a lone AI car laps in 50–54 s (the CONCEPT pace target)', () => {
    const [solo] = runRace(1234, 1);
    console.log('Shinkai solo laps', solo.lapTimes.map(t => t.toFixed(2)).join(' '));
    expect(solo.lapTimes).toHaveLength(LAPS);
    expect(solo.lapTimes[1]).toBeGreaterThan(50);
    expect(solo.lapTimes[1]).toBeLessThan(54);
    expect(solo.wallTouchSteps).toBe(0);
  });

  it.each((['easy', 'normal', 'hard'] as const).flatMap(d => SEEDS.map(seed => [d, seed] as const)))(
    '%s seed %i: six cars finish 3 laps with zero walls, rival contacts or resets and clean jumps', (difficulty, seed) => {
    const runs = runRace(seed, undefined, difficulty);
    console.log(`Shinkai ${difficulty} seed ${seed}`, JSON.stringify(runs.map(r => ({
      laps: r.lapTimes.map(t => +t.toFixed(2)), boost: r.boostSeconds.map(t => +t.toFixed(2)), wall: r.wallTouchSteps, contacts: r.rivalTouchSteps, resets: r.resets, jumps: r.jumps, landings: r.landings,
    }))));
    const minRivalLap = difficulty === 'hard' ? 37 : 39.5;
    for (const r of runs) {
      expect(r.lapTimes).toHaveLength(LAPS);
      expect(r.resets).toBe(0);
      expect(r.badLaunches).toBe(0);
      expect(r.jumps).toBe(LAPS);
      expect(r.landings).toBe(LAPS);
      expect(r.wallTouchSteps).toBe(0);
      expect(r.rivalTouchSteps).toBe(0);
      // Difficulty changes planning targets, never physical limits or checkpoint safety.
      // Reference autopilot retains its old limits; checkpoint/jump/reset guards above still apply.
      for (const lap of r.lapTimes.slice(1)) {
        expect(lap).toBeGreaterThan(r.role === 'rival' ? minRivalLap : 50);
        expect(lap).toBeLessThan(r.role === 'rival' ? 50 : 57);
      }
    }
    for (let lap = 1; lap < LAPS; lap++) {
      const leadingLap = Math.min(...runs.filter(r => r.role === 'rival').map(r => r.lapTimes[lap]));
      expect(leadingLap).toBeGreaterThan(minRivalLap);
      expect(leadingLap).toBeLessThan(44.5);
    }
  }, 120_000);

  it('runs hard mode with scaled Street/Pro tuned rivals cleanly and faster than normal', () => {
    const setup = MODES[0].toRaceSetup({
      trackId: 'c1-shinkai-bay',
      players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots: defaultSlots() } }],
      options: { difficulty: 'hard', laps: LAPS },
    });
    setup.seed = 42;
    setup.autopilot = true;
    const hardTuned = runSetup(setup);
    const normalStock = runRace(42, undefined, 'normal');
    for (const r of hardTuned) {
      expect(r.lapTimes).toHaveLength(LAPS);
      expect(r.resets).toBe(0);
      expect(r.badLaunches).toBe(0);
      expect(r.jumps).toBe(LAPS);
      expect(r.landings).toBe(LAPS);
      expect(r.wallTouchSteps).toBe(0);
      expect(r.rivalTouchSteps).toBe(0);
    }
    const hardBest = Math.min(...hardTuned.filter(r => r.role === 'rival').map(r => r.lapTimes[2]));
    const normalBest = Math.min(...normalStock.filter(r => r.role === 'rival').map(r => r.lapTimes[2]));
    console.log('Shinkai hard tuned vs normal stock lap 3', { hardBest: +hardBest.toFixed(2), normalBest: +normalBest.toFixed(2) });
    expect(hardBest).toBeLessThan(normalBest - 1.5);
  }, 120_000);
});

/** Steers toward (x, z) at `speed` (positive steer = right = heading decreases). */
function toward(car: CarPhysics, x: number, z: number, speed: number): DriveInput {
  let err = Math.atan2(x - car.x, z - car.z) - car.heading;
  while (err > Math.PI) err -= 2 * Math.PI;
  while (err < -Math.PI) err += 2 * Math.PI;
  return { ...emptyInput(), steer: Math.max(-1, Math.min(1, -err * 2.5)), throttle: car.speed < speed ? 0.8 : 0, brake: car.speed > speed + 4 ? 0.6 : 0 };
}

describe('C1b: J2-E roadworks barricade (B3-1)', () => {
  // Pure racing barricades off the former midtownBranch exit at J2 so players cannot wander into a
  // WRONG WAY dead-end trap. Strict-checkpoint unit coverage lives in test/junctions.test.ts.
  it('physically stops a car driving straight east at J2 before x = 238.5 m without triggering WRONG WAY', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const car = new CarPhysics(route, physics);
    const akibaWest = route.occurrences.find(o => o.edgeId === 'akibaWest')!;
    car.placeAt(akibaWest.endS - 40, 0);
    const world: World<CarEntity> = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
    const systems = createStepSystems(world, new EventBus(), () => toward(car, 260, -146, 25), { laps: 3, countdown: false });

    let hitWall = false;
    let maxX = -Infinity;
    let wrongWay = false;
    for (let step = 0; step < 6 / DT; step++) {
      stepWorld(world, systems, DT);
      maxX = Math.max(maxX, car.x);
      if (physics.wallContact(car.collider) !== null) hitWall = true;
      if (world.race!.wrongWay) wrongWay = true;
    }
    // J2-E origin is x = 236, barricadeSetback = 2.5 -> solid collider face at x = 238.5 m.
    expect(hitWall).toBe(true);
    expect(maxX).toBeLessThan(239.0);
    expect(wrongWay).toBe(false);
  }, 30000);
});

describe('B1: all 6 stock ROSTER cars finish 3 solo laps cleanly on Shinkai Bay', () => {
  it.each(['easy', 'normal', 'hard'] as const)(
    '%s: every ROSTER car completes 3 solo competitive laps with 0 wall hits and 0 resets', (difficulty) => {
    const derived = deriveDriverSeed(1234, 0);
    const slot = gridSlot(0, 1, route.startS);
    for (const carId of ROSTER) {
      const physics = new PhysicsWorld(route);
      worlds.push(physics);
      const car = new CarPhysics(route, physics, getCar(carId).stats);
      car.placeAt(route.wrapS(slot.s), slot.lane);
      const ai = new AIDriver(route, slot.aiLane, 0.94, derived.phase, derived.seed, true, difficulty);
      const world: World<CarEntity> = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
      const systems = createStepSystems(
        world, new EventBus(), () => ai.drive(car, world.physList, world.time, DT, 1, 0), { laps: LAPS, countdown: false },
      );
      let walls = 0;
      let resets = 0;
      const place = car.placeAt.bind(car);
      car.placeAt = (s, lat, splitId) => { resets++; place(s, lat, splitId); };
      for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
        stepWorld(world, systems, DT);
        const st = world.race!.cars.get(world.cars[0])!;
        if (st.finishTime === null && physics.wallContact(car.collider) !== null) walls++;
      }
      const laps = world.race!.cars.get(world.cars[0])!.lapTimes;
      expect(laps, `${carId} (${difficulty}) laps`).toHaveLength(LAPS);
      expect(walls, `${carId} (${difficulty}) wall hits`).toBe(0);
      expect(resets, `${carId} (${difficulty}) resets`).toBe(0);
    }
  }, 150_000);
});
