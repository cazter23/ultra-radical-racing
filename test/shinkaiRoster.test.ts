// The six-car roster on Shinkai Bay (3D): every stock car and every Radical build crests the
// unflagged shutoRamp at its full boosted cap without launching, and seeded all-roster races
// finish with clean crests and Harbour Jump landings.
import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { getCar, ROSTER } from '../src/car/cars';
import type { CarStats } from '../src/car/carStats';
import { resolveCarStats } from '../src/car/customization';
import { EventBus } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { RACE } from '../src/game/raceConfig';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { stepBare } from './harness';

const DT = 1 / 120;
const LAPS = 2;
const RADICAL = { engine: 'engine:radical', turbo: 'turbo:radical', tyres: 'tyres:radical', drift: 'drift:radical' };
const route = new NetworkRoute(SHINKAI_BAY_TRACK);
const savedRace = { ...RACE };
const worlds: PhysicsWorld[] = [];
afterEach(() => {
  Object.assign(RACE, savedRace);
  for (const w of worlds.splice(0)) w.free();
});

/** Unsupported steps while holding `speed` (horizontal) from the foot of shutoRamp over its crest. */
function crestAirSteps(stats: CarStats, speed: number, lateral: number): number {
  const physics = new PhysicsWorld(route);
  worlds.push(physics);
  const ramp = route.occurrences.find(o => o.edgeId === 'shutoRamp')!;
  const car = new CarPhysics(route, physics, { ...stats, maxSpeed: speed });
  car.placeAt(ramp.startS, lateral);
  let air = 0;
  for (let i = 0; i < 3 / DT && car.s < ramp.endS + 40; i++) {
    if (!car.airborne) {
      const h = Math.hypot(car.vx, car.vz) || 1;
      car.vx = car.vx / h * speed || Math.sin(car.heading) * speed;
      car.vz = car.vz / h * speed || Math.cos(car.heading) * speed;
    }
    stepBare(physics, [car], [{ ...emptyInput(), throttle: 1 }]);
    if (car.airborne) air++;
  }
  expect(car.s).toBeGreaterThan(ramp.endS);
  return air;
}

describe('shutoRamp crest at full boost', () => {
  it('launches a car held at 107 m/s, so the probe can see a launch', () => {
    expect(crestAirSteps(getCar('solstice-lm').stats, 107, 0)).toBeGreaterThan(20);
  });

  it.each(ROSTER)('%s stays grounded at its stock and Radical boosted cap in every lane', id => {
    for (const stats of [getCar(id).stats, resolveCarStats(getCar(id), RADICAL)]) {
      const cap = stats.maxSpeed * stats.speedMult;
      for (const lateral of [-5, 5]) expect(crestAirSteps(stats, cap, lateral)).toBe(0);
    }
  });
});

interface Run { id: string; laps: number; resets: number; badLaunches: number; jumps: number; landings: number; walls: number; peak: number; cap: number }

function runRoster(seed: number, radical: boolean, carIds: readonly string[]): Run[] {
  const setup = defaultRaceSetup({ trackId: 'c1-shinkai-bay', laps: LAPS, seed, autopilot: true });
  const rivals = setup.entrants.filter(e => e.driver !== 'player');
  const player = setup.entrants.find(e => e.driver === 'player')!;
  setup.entrants = [...rivals.slice(0, carIds.length - 1), player].map((e, k) => {
    const carId = carIds[k];
    return { ...e, carId, loadout: { carId, slots: radical ? { ...RADICAL } : {} } };
  });
  const world = buildRaceWorld(setup);
  worlds.push(world.physics);
  RACE.finishGraceSeconds = 60;
  const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
  const jumps = (world.track as NetworkRoute).jumpRanges;
  const runs: Run[] = world.cars.map((c, k) => ({
    id: carIds[k], laps: 0, resets: 0, badLaunches: 0, jumps: 0, landings: 0, walls: 0, peak: 0,
    cap: c.phys.stats.maxSpeed * c.phys.stats.speedMult,
  }));
  world.cars.forEach((c, k) => {
    const place = c.phys.placeAt.bind(c.phys);
    c.phys.placeAt = (s, lat) => { runs[k].resets++; place(s, lat); };
  });
  const wasAirborne = world.cars.map(() => false);
  for (let step = 0; step < 160 / DT && world.race!.phase !== 'finished'; step++) {
    const sBefore = world.cars.map(c => c.phys.s);
    stepWorld(world, systems, DT);
    world.cars.forEach((c, k) => {
      const p = c.phys;
      if (world.race!.cars.get(c)!.finishTime !== null) return;
      runs[k].peak = Math.max(runs[k].peak, p.speed);
      if (world.physics.wallContact(p.collider) !== null) runs[k].walls++;
      if (p.airborne && !wasAirborne[k]) {
        if (jumps.some(j => sBefore[k] >= j.startS - 2 && sBefore[k] <= j.endS + 8)) runs[k].jumps++;
        else runs[k].badLaunches++;
      }
      if (!p.airborne && wasAirborne[k] && p.grounded && p.routeProjection.hint.edgeId === 'harbourJump') runs[k].landings++;
      wasAirborne[k] = p.airborne;
    });
  }
  world.cars.forEach((c, k) => { runs[k].laps = world.race!.cars.get(c)!.lapTimes.length; });
  return runs;
}

describe('all-roster races on Shinkai Bay', () => {
  // Wall touches are logged, not asserted: competitive AI plans corners for the reference grip
  // (AI.lateralGrip), so low-grip cars such as Breaker GT clip walls here on main too.
  it.each([[1234, false], [42, true]] as const)('seed %i, radical %s: all roster cars finish across heats of 5 with clean crests and landings', (seed, radical) => {
    const heats: string[][] = [];
    for (let i = 0; i < ROSTER.length; i += 5) heats.push(ROSTER.slice(i, i + 5));
    const runs = heats.flatMap((heat, h) => runRoster(seed + h, radical, heat));
    console.log(`Shinkai roster seed ${seed} radical ${radical}`, JSON.stringify(runs.map(r => ({ ...r, peak: +r.peak.toFixed(1), cap: +r.cap.toFixed(1) }))));
    expect(runs).toHaveLength(ROSTER.length);
    for (const r of runs) {
      expect(r.laps).toBe(LAPS);
      expect(r.resets).toBe(0);
      expect(r.badLaunches).toBe(0);
      expect(r.jumps).toBe(LAPS);
      expect(r.landings).toBe(LAPS);
      // Above-cap bleed (1.2/s) lets a step finish a fraction over the cap.
      expect(r.peak).toBeLessThanOrEqual(r.cap + 0.5);
    }
  }, 180_000);
});
