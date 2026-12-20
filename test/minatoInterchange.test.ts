import { afterEach, describe, expect, it } from 'vitest';
import { CARS } from '../src/car/cars';
import { EventBus } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';

const DT = 1 / 120;
const LAPS = 3;
const SEEDS = [1234, 5678] as const;

const worlds: PhysicsWorld[] = [];
const savedRace = { ...RACE };
afterEach(() => {
  Object.assign(RACE, savedRace);
  while (worlds.length) worlds.pop()!.free();
});

describe('C3 Milestone 1: Minato Freight & Interchange 6-car pack telemetry', () => {
  it.each(SEEDS)('seed %i: 6-car pack finishes 3 laps with 0 resets, 0 contacts, 0 walls and uses both split legs', (seed) => {
    const setup = defaultRaceSetup({
      trackId: 'c3-minato-interchange',
      laps: LAPS,
      seed,
      autopilot: true,
      difficulty: 'normal',
    });
    const carOrder = ['shinkai-rs', 'kanjo-r', 'breaker-gt', 'strada-evo', 'vector-s', 'solstice-lm'];
    setup.entrants = setup.entrants.map((e, idx) => ({ ...e, carId: carOrder[idx % carOrder.length] }));

    const world = buildRaceWorld(setup);
    worlds.push(world.physics);
    RACE.finishGraceSeconds = 60;
    const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
    const route = world.track as NetworkRoute;
    const split = route.legalSplits[0];

    let resets = 0;
    let walls = 0;
    let contacts = 0;
    const legsSeen = new Set<'main' | 'branch'>();
    let lap1Spread: number | null = null;
    let midRaceSpread: number | null = null;

    world.cars.forEach((c) => {
      const place = c.phys.placeAt.bind(c.phys);
      c.phys.placeAt = (s, lat, splitId) => {
        resets++;
        place(s, lat, splitId);
      };
    });

    const splitSampleStart = split.mainStartS + 80;
    const splitSampleEnd = split.mainEndS - 80;

    for (let step = 0; step < 220 / DT && world.race!.phase !== 'finished'; step++) {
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
      for (const c of world.cars) {
        const st = world.race!.cars.get(c)!;
        if (st.finishTime !== null) continue;
        if (world.physics.wallContact(c.phys.collider) !== null) walls++;
        for (const o of world.cars) {
          if (o !== c && c.phys.touching.has(o.phys)) contacts++;
        }
        const s = c.phys.s;
        if (s >= splitSampleStart && s <= splitSampleEnd) {
          legsSeen.add(route.legalSplitIdForHint(c.phys.routeProjection.hint) ? 'branch' : 'main');
        }
      }
    }

    console.log(`Minato pack seed ${seed}:`, {
      resets,
      walls,
      contacts,
      legs: [...legsSeen],
      lap1Spread: lap1Spread !== null ? +lap1Spread.toFixed(1) : null,
      midRaceSpread: midRaceSpread !== null ? +midRaceSpread.toFixed(1) : null,
      laps: world.cars.map((c, idx) => `${carOrder[idx]}:${world.race!.cars.get(c)!.lapTimes.map(x => x.toFixed(1)).join('/')}`),
    });

    expect(world.race!.phase).toBe('finished');
    expect(resets).toBe(0);
    expect(walls).toBe(0);
    expect(contacts).toBe(0);
    expect(legsSeen.has('main')).toBe(true);
    expect(legsSeen.has('branch')).toBe(true);
    expect(lap1Spread!).toBeGreaterThan(5);
    expect(lap1Spread!).toBeLessThan(200);
    expect(midRaceSpread!).toBeGreaterThan(5);
    expect(midRaceSpread!).toBeLessThan(280);
    for (const c of world.cars) {
      expect(world.race!.cars.get(c)!.lapTimes).toHaveLength(LAPS);
    }
  }, 60_000);

  it('class-matched pack (all default cars) finishes 3 laps cleanly across 2 seeds with 0 resets, 0 contacts, 0 walls', () => {
    for (const seed of SEEDS) {
      const setup = defaultRaceSetup({
        trackId: 'c3-minato-interchange',
        laps: LAPS,
        seed,
        autopilot: true,
        difficulty: 'normal',
      });
      const world = buildRaceWorld(setup);
      worlds.push(world.physics);
      RACE.finishGraceSeconds = 60;
      const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
      const route = world.track as NetworkRoute;
      const split = route.legalSplits[0];

      let resets = 0;
      let walls = 0;
      let contacts = 0;
      const legsSeen = new Set<'main' | 'branch'>();
      world.cars.forEach((c) => {
        const place = c.phys.placeAt.bind(c.phys);
        c.phys.placeAt = (s, lat, splitId) => { resets++; place(s, lat, splitId); };
      });

      const splitSampleStart = split.mainStartS + 80;
      const splitSampleEnd = split.mainEndS - 80;
      for (let step = 0; step < 220 / DT && world.race!.phase !== 'finished'; step++) {
        stepWorld(world, systems, DT);
        for (const c of world.cars) {
          const st = world.race!.cars.get(c)!;
          if (st.finishTime !== null) continue;
          if (world.physics.wallContact(c.phys.collider) !== null) walls++;
          for (const o of world.cars) {
            if (o !== c && c.phys.touching.has(o.phys)) contacts++;
          }
          const s = c.phys.s;
          if (s >= splitSampleStart && s <= splitSampleEnd) {
            legsSeen.add(route.legalSplitIdForHint(c.phys.routeProjection.hint) ? 'branch' : 'main');
          }
        }
      }

      const lapTimes = world.cars.map(c => world.race!.cars.get(c)!.lapTimes);
      console.log(`Minato class-matched seed ${seed}:`, {
        resets, walls, contacts, legs: [...legsSeen],
        carCount: Object.keys(CARS).length,
        meanLap2: +(lapTimes.reduce((a, l) => a + (l[1] ?? 0), 0) / lapTimes.length).toFixed(2),
      });

      expect(world.race!.phase).toBe('finished');
      expect(resets, `seed ${seed} resets`).toBe(0);
      expect(walls, `seed ${seed} walls`).toBe(0);
      expect(contacts, `seed ${seed} contacts`).toBe(0);
      expect(legsSeen.has('main'), `seed ${seed} main leg`).toBe(true);
      expect(legsSeen.has('branch'), `seed ${seed} branch leg`).toBe(true);
      for (const l of lapTimes) expect(l).toHaveLength(LAPS);
    }
  }, 90_000);
});
