import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics } from '../src/car/CarPhysics';
import { CARS, getCar, ROSTER } from '../src/car/cars';
import { EventBus } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { buildRaceWorld, defaultRaceSetup, deriveDriverSeed } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { KAZAN_STEELWORKS_TRACK } from '../src/track/kazanSteelworksDef';
import { NetworkRoute } from '../src/track/NetworkRoute';

const DT = 1 / 120;
const LAPS = 3;
const SEEDS = [1234, 5678] as const;

const baseRoute = new NetworkRoute(KAZAN_STEELWORKS_TRACK);
const s2Start = baseRoute.occurrences.find(o => o.edgeId === 's2aCrusherHairpin')!.startS;
const s3Start = baseRoute.legalSplits[0].mainStartS;
const s4Start = baseRoute.occurrences.find(o => o.edgeId === 's4QuarryPlunge')!.startS;
const SECTOR_BOUNDS = [
  { name: 'S0+S1 RimClimb', start: 0, end: s2Start },
  { name: 'S2 CrusherViaduct', start: s2Start, end: s3Start },
  { name: 'S3 FurnaceSplit', start: s3Start, end: s4Start },
  { name: 'S4-S6 QuarryReturn', start: s4Start, end: baseRoute.length },
] as const;

const worlds: PhysicsWorld[] = [];
const savedRace = { ...RACE };
afterEach(() => {
  Object.assign(RACE, savedRace);
  while (worlds.length) worlds.pop()!.free();
});

describe('C8 Milestone 1: Kazan Steelworks & Quarry 6-class pack telemetry', () => {
  it.each(SEEDS)('seed %i: 6 classes finish 3 laps cleanly, trade fastest sectors and use both furnaceSplit legs', (seed) => {
    const setup = defaultRaceSetup({
      trackId: 'c8-kazan-steelworks',
      laps: LAPS,
      seed,
      autopilot: true,
      difficulty: 'normal',
    });
    const carOrder = Object.keys(CARS);
    setup.entrants = setup.entrants.map((e, idx) => ({ ...e, carId: carOrder[idx % carOrder.length] }));

    const world = buildRaceWorld(setup);
    worlds.push(world.physics);
    RACE.finishGraceSeconds = 60;
    const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
    const route = world.track as NetworkRoute;
    const split = route.legalSplits[0];

    let resets = 0;
    const legsSeen = new Set<'main' | 'branch'>();
    const secEnter = world.cars.map(() => Array<number | null>(SECTOR_BOUNDS.length).fill(null));
    const secTime = world.cars.map(() => Array<number | null>(SECTOR_BOUNDS.length).fill(null));
    const prevLap = world.cars.map(() => 0);
    let lap1Spread: number | null = null;
    let midRaceSpread: number | null = null;

    world.cars.forEach((c) => {
      const place = c.phys.placeAt.bind(c.phys);
      c.phys.placeAt = (s, lat, splitId) => {
        resets++;
        place(s, lat, splitId);
      };
    });

    for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
      stepWorld(world, systems, DT);
      const tRace = world.race!.elapsed;
      if (lap1Spread === null && tRace >= 30) {
        const rp = world.cars.filter(c => c.role === 'rival').map(c => world.race!.cars.get(c)!.progress).sort((a, b) => b - a);
        lap1Spread = rp[0] - rp[rp.length - 1];
      }
      if (midRaceSpread === null && tRace >= 90) {
        const rp = world.cars.filter(c => c.role === 'rival').map(c => world.race!.cars.get(c)!.progress).sort((a, b) => b - a);
        midRaceSpread = rp[0] - rp[rp.length - 1];
      }
      world.cars.forEach((c, idx) => {
        const st = world.race!.cars.get(c)!;
        const s = c.phys.s;
        if (st.lap === 2) {
          if (prevLap[idx] !== 2) { prevLap[idx] = 2; secEnter[idx][0] = tRace; }
          for (let k = 0; k < SECTOR_BOUNDS.length; k++) {
            if (secEnter[idx][k] === null && s >= SECTOR_BOUNDS[k].start) secEnter[idx][k] = tRace;
            if (secEnter[idx][k] !== null && secTime[idx][k] === null && k < SECTOR_BOUNDS.length - 1 && s >= SECTOR_BOUNDS[k].end) {
              secTime[idx][k] = tRace - secEnter[idx][k]!;
            }
          }
        } else if (prevLap[idx] === 2 && st.lap === 3) {
          prevLap[idx] = 3;
          secTime[idx][3] = tRace - secEnter[idx][3]!;
        }
        if (s >= split.mainStartS + 55 && s <= split.mainEndS - 55) {
          legsSeen.add(route.legalSplitIdForHint(c.phys.routeProjection.hint) ? 'branch' : 'main');
        }
      });
    }

    expect(world.race!.phase).toBe('finished');
    expect(resets).toBe(0);
    expect(legsSeen.has('main')).toBe(true);
    expect(legsSeen.has('branch')).toBe(true);
    expect(lap1Spread!).toBeGreaterThan(5);
    expect(lap1Spread!).toBeLessThan(180);
    expect(midRaceSpread!).toBeGreaterThan(5);
    expect(midRaceSpread!).toBeLessThan(260);

    const sectorWinners = new Set<string>();
    for (let k = 0; k < SECTOR_BOUNDS.length; k++) {
      let bestCar = '';
      let best = Infinity;
      world.cars.forEach((_, idx) => {
        const dt = secTime[idx][k];
        if (dt !== null && dt < best) { best = dt; bestCar = carOrder[idx % carOrder.length]; }
      });
      sectorWinners.add(bestCar);
    }
    console.log(`Kazan Steelworks pack seed ${seed}:`, {
      lap1Spread: +lap1Spread!.toFixed(1),
      midRaceSpread: +midRaceSpread!.toFixed(1),
      sectorWinners: [...sectorWinners],
      laps: world.cars.map((c, idx) => `${carOrder[idx]}:${world.race!.cars.get(c)!.lapTimes.map(x => x.toFixed(1)).join('/')}`),
    });
    expect(sectorWinners.size).toBeGreaterThanOrEqual(2);
    for (const c of world.cars) {
      expect(world.race!.cars.get(c)!.lapTimes).toHaveLength(LAPS);
    }
  }, 60_000);

  it.each(SEEDS)('seed %i: class-matched pack holds tight Lap 1 spread without bottlenecks', (seed) => {
    const setup = defaultRaceSetup({
      trackId: 'c8-kazan-steelworks',
      laps: 1,
      seed,
      autopilot: true,
      difficulty: 'normal',
    });
    const world = buildRaceWorld(setup);
    worlds.push(world.physics);
    const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: 1 });

    let resets = 0;
    world.cars.forEach((c) => {
      const place = c.phys.placeAt.bind(c.phys);
      c.phys.placeAt = (s, lat, splitId) => {
        resets++;
        place(s, lat, splitId);
      };
    });

    let lap1Spread: number | null = null;
    for (let step = 0; step < 45 / DT && lap1Spread === null; step++) {
      stepWorld(world, systems, DT);
      if (world.race!.elapsed >= 30) {
        const rp = world.cars.filter(c => c.role === 'rival').map(c => world.race!.cars.get(c)!.progress).sort((a, b) => b - a);
        lap1Spread = rp[0] - rp[rp.length - 1];
      }
    }
    expect(resets).toBe(0);
    expect(lap1Spread!).toBeGreaterThanOrEqual(15);
    expect(lap1Spread!).toBeLessThanOrEqual(95);
  }, 30_000);
});

describe('C8 Milestone 1: 6-car solo cleanliness, S2a/S5 hairpin drifting and deterministic replay', () => {
  it.each(['easy', 'normal', 'hard'] as const)(
    '%s: all 6 stock ROSTER cars finish 3 solo competitive laps with 0 wall hits, 0 resets and active hairpin drifting',
    (difficulty) => {
      const derived = deriveDriverSeed(1234, 0);
      const slot = gridSlot(0, 1, baseRoute.startS);
      let totalDriftL2 = 0;
      for (const carId of ROSTER) {
        const physics = new PhysicsWorld(baseRoute);
        worlds.push(physics);
        const car = new CarPhysics(baseRoute, physics, getCar(carId).stats);
        car.placeAt(baseRoute.wrapS(slot.s), slot.lane);
        const ai = new AIDriver(baseRoute, slot.aiLane, 0.94, derived.phase, derived.seed, true, difficulty);
        const world: World<CarEntity> = createWorld(baseRoute, [{ phys: car, role: 'player', driver: null }]);
        const systems = createStepSystems(
          world, new EventBus(), () => ai.drive(car, world.physList, world.time, DT, 1, 0), { laps: LAPS, countdown: false },
        );
        let walls = 0;
        let resets = 0;
        let driftSecL2 = 0;
        const place = car.placeAt.bind(car);
        car.placeAt = (s, lat, splitId) => { resets++; place(s, lat, splitId); };
        for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
          stepWorld(world, systems, DT);
          const st = world.race!.cars.get(world.cars[0])!;
          if (st.finishTime === null) {
            if (physics.wallContact(car.collider) !== null) walls++;
            if (st.lap === 2 && car.drifting) driftSecL2 += DT;
          }
        }
        const laps = world.race!.cars.get(world.cars[0])!.lapTimes;
        expect(laps, `${carId} (${difficulty}) laps`).toHaveLength(LAPS);
        expect(walls, `${carId} (${difficulty}) wall hits`).toBe(0);
        expect(resets, `${carId} (${difficulty}) resets`).toBe(0);
        expect(driftSecL2, `${carId} (${difficulty}) driftSecL2`).toBeGreaterThan(0.15);
        totalDriftL2 += driftSecL2;
      }
      if (difficulty !== 'easy') {
        expect(totalDriftL2 / ROSTER.length, `${difficulty} mean 6-car driftSecL2`).toBeGreaterThan(0.4);
      }
    },
    150_000,
  );

  it('drifts S2a/S5 cleanly across 2 pack seeds with 0 wall hits, 0 rival contacts and bit-identical reset(false) replay', () => {
    const PACK_CARS = ['shinkai-rs', 'kanjo-r', 'breaker-gt', 'strada-evo', 'vector-s', 'solstice-lm'];
    for (const seed of [1234, 5678] as const) {
      const setup = defaultRaceSetup({ trackId: 'c8-kazan-steelworks', laps: LAPS, seed, autopilot: true, difficulty: 'normal' });
      setup.entrants = setup.entrants.map((e, idx) => ({ ...e, carId: PACK_CARS[idx % PACK_CARS.length] }));
      const world = buildRaceWorld(setup);
      worlds.push(world.physics);
      RACE.finishGraceSeconds = 60;
      const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
      let walls = 0;
      let contacts = 0;
      let resets = 0;
      let hairpinDriftSec = 0;
      world.cars.forEach(c => {
        const place = c.phys.placeAt.bind(c.phys);
        c.phys.placeAt = (s, lat, splitId) => { resets++; place(s, lat, splitId); };
      });
      for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
        stepWorld(world, systems, DT);
        for (const c of world.cars) {
          const st = world.race!.cars.get(c)!;
          if (st.finishTime !== null) continue;
          if (world.physics.wallContact(c.phys.collider) !== null) walls++;
          if (c.role === 'rival') {
            const edge = c.phys.routeProjection.hint.edgeId;
            if (c.phys.drifting && (edge === 's2aCrusherHairpin' || edge === 's5PitHairpin')) hairpinDriftSec += DT;
            for (const o of world.cars) if (o.role === 'rival' && c.phys.touching.has(o.phys)) contacts++;
          }
        }
      }
      expect(walls, `seed ${seed} wall hits`).toBe(0);
      expect(contacts, `seed ${seed} rival contacts`).toBe(0);
      expect(resets, `seed ${seed} resets`).toBe(0);
      expect(hairpinDriftSec, `seed ${seed} S2a/S5 rival drift`).toBeGreaterThan(1.5);
    }

    // Deterministic replay after AIDriver.reset(false) across S2a/S5 drifting.
    const physics = new PhysicsWorld(baseRoute);
    worlds.push(physics);
    const slot = gridSlot(0, 1, baseRoute.startS);
    const derived = deriveDriverSeed(1234, 0);
    const car = new CarPhysics(baseRoute, physics, getCar('shinkai-rs').stats);
    const ai = new AIDriver(baseRoute, slot.aiLane, 0.94, derived.phase, derived.seed, true, 'normal');

    const runWindow = () => {
      physics.reset();
      car.reset();
      ai.reset(false);
      car.placeAt(baseRoute.wrapS(slot.s), slot.lane);
      const world: World<CarEntity> = createWorld(baseRoute, [{ phys: car, role: 'player', driver: null }]);
      const systems = createStepSystems(
        world, new EventBus(), () => ai.drive(car, world.physList, world.time, DT, 1, 0), { laps: 2, countdown: false },
      );
      let driftSec = 0;
      for (let step = 0; step < 50 / DT; step++) {
        stepWorld(world, systems, DT);
        if (car.drifting) driftSec += DT;
      }
      return { x: car.x, y: car.y, z: car.z, vx: car.vx, vz: car.vz, heading: car.heading, slip: car.slip, driftSec };
    };

    const first = runWindow();
    const second = runWindow();
    expect(first.driftSec).toBeGreaterThan(0.2);
    expect(second).toEqual(first);
  }, 90_000);
});
