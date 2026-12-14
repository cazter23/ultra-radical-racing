import { afterEach, describe, expect, it } from 'vitest';
import { CARS } from '../src/car/cars';
import { EventBus } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { emptyInput } from '../src/input/Keyboard';
import { NetworkRoute } from '../src/track/NetworkRoute';

const DT = 1 / 120;
const LAPS = 3;
const SEEDS = [1234, 5678] as const;
const SECTOR_BOUNDS = [
  { name: 'S0+S1 Climb', start: 0, end: 639 },
  { name: 'S2+S3 Split', start: 639, end: 1484 },
  { name: 'S4 Switchbacks', start: 1484, end: 1905 },
  { name: 'S5+S6 BridgeDrag', start: 1905, end: 2846.6 },
] as const;

const worlds: PhysicsWorld[] = [];
const savedRace = { ...RACE };
afterEach(() => {
  Object.assign(RACE, savedRace);
  while (worlds.length) worlds.pop()!.free();
});

describe('C2 Milestone 1: Kurogane Ridge 6-class pack telemetry', () => {
  it.each(SEEDS)('seed %i: 6 classes finish 3 laps cleanly, trade fastest sectors and use both split legs', (seed) => {
    const setup = defaultRaceSetup({
      trackId: 'c2-kurogane-ridge',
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
        if (s >= 1150 && s <= 1410) {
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
    console.log(`Kurogane pack (no traffic) seed ${seed}:`, {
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

  it.each(SEEDS)('seed %i: class-matched pack holds 20-90 m Lap 1 spread without bottlenecks', (seed) => {
    const setup = defaultRaceSetup({
      trackId: 'c2-kurogane-ridge',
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
    expect(lap1Spread!).toBeGreaterThanOrEqual(20);
    expect(lap1Spread!).toBeLessThanOrEqual(90);
  }, 30_000);

  it.each(SEEDS)('seed %i: 6 cars finish 3 laps with live forward civilian traffic, zero resets and healthy population', (seed) => {
    RACE.finishGraceSeconds = 60;
    const setup = defaultRaceSetup({
      trackId: 'c2-kurogane-ridge',
      laps: LAPS,
      seed,
      autopilot: true,
      traffic: { enabled: true, densityMul: 1 },
      difficulty: 'normal',
    });
    const carOrder = Object.keys(CARS);
    setup.entrants = setup.entrants.map((e, idx) => ({ ...e, carId: carOrder[idx % carOrder.length] }));

    const world = buildRaceWorld(setup);
    worlds.push(world.physics);
    const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
    const traffic = world.traffic!;
    expect(traffic.laneIds).toEqual(['fwd1', 'fwd2']);

    let resets = 0;
    world.cars.forEach((c) => {
      const place = c.phys.placeAt.bind(c.phys);
      c.phys.placeAt = (s, lat, splitId) => {
        resets++;
        place(s, lat, splitId);
      };
    });

    const stoppedFor = world.cars.map(() => 0);
    let longestStop = 0;
    let samples = 0;
    let activeSum = 0;
    let activeMin = Infinity;
    for (let step = 0; step < 320 / DT && world.race!.phase !== 'finished'; step++) {
      stepWorld(world, systems, DT);
      if (world.race!.phase !== 'racing') continue;
      world.cars.forEach((c, k) => {
        if (world.race!.cars.get(c)!.finishTime !== null) return;
        stoppedFor[k] = c.phys.speed < 3 ? stoppedFor[k] + DT : 0;
        longestStop = Math.max(longestStop, stoppedFor[k]);
      });
      if (step % 120 === 0) {
        let active = 0;
        for (const slot of traffic.pool.slots) if (slot.active) active++;
        samples++;
        activeSum += active;
        activeMin = Math.min(activeMin, active);
      }
    }

    const laps = world.cars.map(c => world.race!.cars.get(c)!.lapTimes);
    console.log(`Kurogane traffic seed ${seed}:`, JSON.stringify({
      laps: laps.map(l => l.map(t => +t.toFixed(1))),
      resets,
      longestStop: +longestStop.toFixed(1),
      activeAvg: +(activeSum / Math.max(1, samples)).toFixed(1),
      activeMin,
    }));
    expect(world.race!.phase).toBe('finished');
    for (const l of laps) expect(l).toHaveLength(LAPS);
    expect(resets).toBe(0);
    expect(longestStop).toBeLessThan(10);
    expect(activeSum / Math.max(1, samples)).toBeGreaterThan(10);
    expect(activeMin).toBeGreaterThanOrEqual(6);
  }, 120_000);
});
