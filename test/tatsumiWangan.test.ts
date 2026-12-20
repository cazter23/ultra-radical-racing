import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { type RaceDifficulty } from '../src/ai/aiConfig';
import { CarPhysics } from '../src/car/CarPhysics';
import { getCar, ROSTER } from '../src/car/cars';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { buildRaceWorld, defaultRaceSetup, deriveDriverSeed } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { TATSUMI_WANGAN_TRACK } from '../src/track/tatsumiWanganDef';

const DT = 1 / 120;
const SEEDS = [1234, 5678] as const;

const route = new NetworkRoute(TATSUMI_WANGAN_TRACK);
const split = route.legalSplits[0];

const worlds: PhysicsWorld[] = [];
afterEach(() => {
  while (worlds.length > 0) worlds.pop()!.free();
});

function buildSolo(carId: string, difficulty: RaceDifficulty, seed: number) {
  const physics = new PhysicsWorld(route);
  worlds.push(physics);
  const carDef = getCar(carId);
  const phys = new CarPhysics(route, physics, carDef.stats);
  const driver = new AIDriver(route, 0, 1, 0, seed, true, difficulty);
  const car: CarEntity = { role: 'player', phys, driver };
  phys.placeAt(route.wrapS(route.startS - 18), 0);
  const world = createWorld(route, [car]);
  return { physics, phys, driver, car, world };
}

describe('C6 Milestone 1: Tatsumi Wangan Loop multi-car pack, cross-class pace & determinism', () => {
  for (const seed of SEEDS) {
    it(`completes a 3-lap 6-class pack race cleanly with late-lap split usage and zero hits/resets (seed=${seed})`, () => {
      const PACK_CARS = ['shinkai-rs', 'kanjo-r', 'breaker-gt', 'strada-evo', 'vector-s', 'solstice-lm'];
      const total = PACK_CARS.length;
      const entrants = PACK_CARS.map((carId, k) => {
        const slot = gridSlot(k, total, route.startS, 1);
        return {
          driver: slot.isPlayer ? ('player' as const) : ({ ai: { skill: slot.skill } } as const),
          ...(slot.isPlayer ? { playerIndex: 0 } : {}),
          carId,
        };
      });

      const setup = defaultRaceSetup({
        trackId: 'c6-tatsumi-wangan',
        difficulty: 'normal',
        laps: 3,
        seed,
        autopilot: true,
        entrants,
      });
      const world = buildRaceWorld(setup, {
        track: route,
        createCar: (b) => ({
          phys: new CarPhysics(b.track, b.physics, b.definition.stats),
          role: b.role,
          driver: b.driver,
          label: b.definition.id,
        }),
      });
      worlds.push(world.physics);

      const bus = new EventBus<GameEvents>();
      let wallHits = 0;
      let carHits = 0;
      let resets = 0;
      let wrongWayEvents = 0;
      const usedMain = new Set<string>();
      const usedBranch = new Set<string>();
      const prevPos = new Map<CarEntity, { x: number; z: number }>();

      bus.on('wallHit', () => { wallHits++; });
      bus.on('carHit', () => { carHits++; });
      bus.on('wrongWay', ({ on }) => { if (on) wrongWayEvents++; });

      const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 3 });

      for (const c of world.cars) {
        prevPos.set(c, { x: c.phys.x, z: c.phys.z });
      }

      const maxSteps = 190 / DT;
      for (let i = 0; i < maxSteps; i++) {
        stepWorld(world, systems, DT);
        for (const c of world.cars) {
          const pp = prevPos.get(c)!;
          if (Math.hypot(c.phys.x - pp.x, c.phys.z - pp.z) > 5.0) resets++;
          pp.x = c.phys.x;
          pp.z = c.phys.z;

          if (c.phys.s >= split.mainStartS + 25 && c.phys.s <= split.mainEndS - 25) {
            const leg = route.legalSplitIdForHint(c.phys.routeProjection.hint);
            if (leg === split.id) usedBranch.add(c.label ?? '?');
            else usedMain.add(c.label ?? '?');
          }
        }
        if (world.race?.phase === 'finished') break;
      }

      expect(world.race?.phase).toBe('finished');
      expect(world.race?.results?.length).toBe(6);
      expect(wallHits).toBe(0);
      expect(carHits).toBe(0);
      expect(resets).toBe(0);
      expect(wrongWayEvents).toBe(0);
      expect(usedMain.size).toBeGreaterThan(0);
      expect(usedBranch.size).toBeGreaterThan(0);
    }, 90_000);
  }

  it('keeps class-matched Lap 1 supercar pack clean with zero wall/car hits and competitive spread', () => {
    const entrants = Array.from({ length: 6 }, (_, k) => {
      const slot = gridSlot(k, 6, route.startS, 1);
      return {
        driver: slot.isPlayer ? ('player' as const) : ({ ai: { skill: slot.skill } } as const),
        ...(slot.isPlayer ? { playerIndex: 0 } : {}),
        carId: 'vector-s',
      };
    });
    const setup = defaultRaceSetup({
      trackId: 'c6-tatsumi-wangan',
      difficulty: 'normal',
      laps: 1,
      seed: 1234,
      autopilot: true,
      entrants,
    });
    const world = buildRaceWorld(setup, {
      track: route,
      createCar: (b) => ({
        phys: new CarPhysics(b.track, b.physics, b.definition.stats),
        role: b.role,
        driver: b.driver,
      }),
    });
    worlds.push(world.physics);

    const bus = new EventBus<GameEvents>();
    let wallHits = 0;
    let carHits = 0;
    let resets = 0;
    bus.on('wallHit', () => { wallHits++; });
    bus.on('carHit', () => { carHits++; });
    const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 1 });
    const prevPos = world.cars.map((c) => ({ x: c.phys.x, z: c.phys.z }));

    for (let i = 0; i < 80 / DT; i++) {
      stepWorld(world, systems, DT);
      world.cars.forEach((c, idx) => {
        if (Math.hypot(c.phys.x - prevPos[idx].x, c.phys.z - prevPos[idx].z) > 5.0) resets++;
        prevPos[idx].x = c.phys.x;
        prevPos[idx].z = c.phys.z;
      });
      if (world.race?.phase === 'finished') break;
    }

    expect(world.race?.phase).toBe('finished');
    expect(wallHits).toBe(0);
    expect(carHits).toBe(0);
    expect(resets).toBe(0);
    const times = world.race!.results!.map((r) => r.finishTime!);
    const spread = Math.max(...times) - Math.min(...times);
    expect(spread).toBeGreaterThan(0.1);
    expect(spread).toBeLessThan(12.0);
  }, 60_000);

  it('runs all 6 stock ROSTER cars cleanly across easy/normal/hard difficulties with zero hits or resets', () => {
    const difficulties: RaceDifficulty[] = ['easy', 'normal', 'hard'];
    for (let i = 0; i < ROSTER.length; i++) {
      const carId = ROSTER[i];
      const diff = difficulties[i % difficulties.length];
      const { world, physics } = buildSolo(carId, diff, deriveDriverSeed(9001, i).seed);
      const bus = new EventBus<GameEvents>();
      let wallHits = 0;
      let resets = 0;
      bus.on('wallHit', () => { wallHits++; });
      const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 1 });
      let px = world.player.phys.x;
      let pz = world.player.phys.z;

      for (let step = 0; step < 80 / DT; step++) {
        stepWorld(world, systems, DT);
        const p = world.player.phys;
        if (Math.hypot(p.x - px, p.z - pz) > 5.0) resets++;
        px = p.x;
        pz = p.z;
        if (world.race?.phase === 'finished') break;
      }

      expect(world.race?.phase, `${carId} (${diff}) did not finish`).toBe('finished');
      expect(wallHits, `${carId} (${diff}) wallHits`).toBe(0);
      expect(resets, `${carId} (${diff}) resets`).toBe(0);
      expect(physics.wallContact(world.player.phys.collider)).toBeNull();
    }
  }, 180_000);

  it('matches high-speed Wangan pace targets (~43 s shinkai-rs, ~38 s solstice-lm) with supercars leading', () => {
    const testedIds = ['shinkai-rs', 'vector-s', 'solstice-lm'] as const;
    const lap2Times: Record<string, number> = {};

    for (const carId of testedIds) {
      const { world } = buildSolo(carId, 'hard', 4242);
      const bus = new EventBus<GameEvents>();
      let wallHits = 0;
      let lap1Time = 0;
      let lap2Time = 0;
      bus.on('wallHit', () => { wallHits++; });
      bus.on('lapComplete', (e) => {
        if (e.lap === 1) lap1Time = e.lapTime;
        if (e.lap === 2) lap2Time = e.lapTime;
      });
      const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 2 });
      for (let step = 0; step < 120 / DT; step++) {
        stepWorld(world, systems, DT);
        if (world.race?.phase === 'finished') break;
      }
      expect(world.race?.phase, `${carId} finish`).toBe('finished');
      expect(wallHits, `${carId} wallHits`).toBe(0);
      expect(lap1Time).toBeGreaterThan(30);
      expect(lap2Time).toBeGreaterThan(30);
      lap2Times[carId] = lap2Time;
    }

    expect(lap2Times['shinkai-rs']).toBeGreaterThan(40);
    expect(lap2Times['shinkai-rs']).toBeLessThan(58);
    expect(lap2Times['solstice-lm']).toBeGreaterThan(36);
    expect(lap2Times['solstice-lm']).toBeLessThan(54);
    expect(lap2Times['shinkai-rs'] - lap2Times['solstice-lm']).toBeGreaterThan(2.5);
    expect(lap2Times['shinkai-rs'] - lap2Times['vector-s']).toBeGreaterThan(2.0);
  }, 90_000);

  it('replays deterministically across AIDriver.reset(false) on the 3D Wangan network route', () => {
    const { physics, phys, driver, world } = buildSolo('shinkai-rs', 'normal', 7777);
    const runShort = () => {
      for (let i = 0; i < 600; i++) {
        const input = driver.drive(phys, [phys], i * DT, DT);
        phys.drive(input, DT);
        physics.step(DT);
        phys.afterStep(0, 0, 0, DT);
        world.time += DT;
      }
      return {
        x: phys.x,
        y: phys.y,
        z: phys.z,
        s: phys.s,
        lateral: phys.proj.lateral,
        heading: phys.heading,
        fwdSpeed: phys.fwdSpeed,
      };
    };

    const runA = runShort();
    driver.reset(false);
    phys.placeAt(route.wrapS(route.startS - 18), 0);
    world.time = 0;
    const runB = runShort();

    expect(runB).toEqual(runA);
  });
});
