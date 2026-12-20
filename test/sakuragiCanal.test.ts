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
import { SAKURAGI_CANAL_TRACK } from '../src/track/sakuragiCanalDef';

const DT = 1 / 120;
const SEEDS = [1234, 5678] as const;

const route = new NetworkRoute(SAKURAGI_CANAL_TRACK);
const marketSplit = route.legalSplits[0];
const canalSplit = route.legalSplits[1];

const SECTOR_BOUNDS = [
  { name: 'S0+S1', start: 0, end: marketSplit.mainStartS },
  { name: 'S2+S3', start: marketSplit.mainStartS, end: canalSplit.mainStartS },
  { name: 'S4', start: canalSplit.mainStartS, end: canalSplit.mainEndS },
  { name: 'S5+S6', start: canalSplit.mainEndS, end: route.length },
] as const;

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

describe('C7 Milestone 1: Sakuragi Old Town & Canal multi-car pack, dual splits & determinism', () => {
  for (const seed of SEEDS) {
    it(`completes a 3-lap 6-class pack race cleanly with BOTH splits exercised and 0 contacts/walls/resets (seed=${seed})`, () => {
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
        trackId: 'c7-sakuragi-canal',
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
      let driftCount = 0;
      const usedMain1 = new Set<string>();
      const usedBranch1 = new Set<string>();
      const usedMain2 = new Set<string>();
      const usedBranch2 = new Set<string>();
      const sectorStartTime = new Map<string, number>();
      const sectorBest = new Map<number, { label: string; time: number }>();
      const prevSectorIdx = new Map<CarEntity, number>();
      const prevPos = new Map<CarEntity, { x: number; z: number }>();

      bus.on('wallHit', () => { wallHits++; });
      bus.on('carHit', () => { carHits++; });
      bus.on('driftStart', () => { driftCount++; });

      const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 3 });

      for (const c of world.cars) {
        prevSectorIdx.set(c, 0);
        prevPos.set(c, { x: c.phys.x, z: c.phys.z });
        sectorStartTime.set(`${c.label}:0`, 0);
      }

      const maxSteps = 210 / DT;
      for (let i = 0; i < maxSteps; i++) {
        stepWorld(world, systems, DT);
        for (const c of world.cars) {
          const pp = prevPos.get(c)!;
          if (Math.hypot(c.phys.x - pp.x, c.phys.z - pp.z) > 5.0) resets++;
          pp.x = c.phys.x;
          pp.z = c.phys.z;

          if (c.phys.s >= marketSplit.mainStartS + 25 && c.phys.s <= marketSplit.mainEndS - 25) {
            const leg = route.legalSplitIdForHint(c.phys.routeProjection.hint);
            if (leg === marketSplit.id) usedBranch1.add(c.label ?? '?');
            else usedMain1.add(c.label ?? '?');
          }
          if (c.phys.s >= canalSplit.mainStartS + 25 && c.phys.s <= canalSplit.mainEndS - 25) {
            const leg = route.legalSplitIdForHint(c.phys.routeProjection.hint);
            if (leg === canalSplit.id) usedBranch2.add(c.label ?? '?');
            else usedMain2.add(c.label ?? '?');
          }

          const sIdx = SECTOR_BOUNDS.findIndex((b) => c.phys.s >= b.start && c.phys.s < b.end);
          const curIdx = sIdx >= 0 ? sIdx : 0;
          const prevIdx = prevSectorIdx.get(c)!;
          if (curIdx !== prevIdx) {
            const key = `${c.label}:${prevIdx}`;
            const t0 = sectorStartTime.get(key);
            if (t0 !== undefined && world.race && world.race.phase !== 'countdown') {
              const dtSec = world.time - t0;
              if (dtSec > 2.0) {
                const best = sectorBest.get(prevIdx);
                if (!best || dtSec < best.time) {
                  sectorBest.set(prevIdx, { label: c.label ?? '?', time: dtSec });
                }
              }
            }
            sectorStartTime.set(`${c.label}:${curIdx}`, world.time);
            prevSectorIdx.set(c, curIdx);
          }
        }
        if (world.race?.phase === 'finished') break;
      }

      expect(world.race?.phase).toBe('finished');
      expect(world.race?.results?.length).toBe(6);
      expect(wallHits, `seed=${seed} wallHits`).toBe(0);
      expect(carHits, `seed=${seed} carHits`).toBe(0);
      expect(resets, `seed=${seed} resets`).toBe(0);
      expect(driftCount).toBeGreaterThan(0);
      expect(usedMain1.size, 'marketSplit main used').toBeGreaterThan(0);
      expect(usedBranch1.size, 'marketSplit branch used').toBeGreaterThan(0);
      expect(usedMain2.size, 'canalSplit main used').toBeGreaterThan(0);
      expect(usedBranch2.size, 'canalSplit branch used').toBeGreaterThan(0);

      const sectorWinners = new Set([...sectorBest.values()].map((v) => v.label));
      expect(sectorWinners.size).toBeGreaterThanOrEqual(2);
    }, 90_000);
  }

  it('keeps class-matched Lap 1 pack clean with zero resets and competitive spread', () => {
    const entrants = Array.from({ length: 6 }, (_, k) => {
      const slot = gridSlot(k, 6, route.startS, 1);
      return {
        driver: slot.isPlayer ? ('player' as const) : ({ ai: { skill: slot.skill } } as const),
        ...(slot.isPlayer ? { playerIndex: 0 } : {}),
        carId: 'kanjo-r',
      };
    });
    const setup = defaultRaceSetup({
      trackId: 'c7-sakuragi-canal',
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
    let resets = 0;
    bus.on('wallHit', () => { wallHits++; });
    const systems = createStepSystems(world, bus, () => emptyInput(), { laps: 1 });
    const prevPos = world.cars.map((c) => ({ x: c.phys.x, z: c.phys.z }));

    for (let i = 0; i < 85 / DT; i++) {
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
    expect(resets).toBe(0);
    const times = world.race!.results!.map((r) => r.finishTime!);
    const spread = Math.max(...times) - Math.min(...times);
    expect(spread).toBeGreaterThan(0.1);
    expect(spread).toBeLessThan(12.0);
  }, 60_000);

  it('runs all 6 classes cleanly across easy/normal/hard difficulties', () => {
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

      for (let step = 0; step < 85 / DT; step++) {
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

  it('replays deterministically across AIDriver.reset(false) on dual-split 3D network route', () => {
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
