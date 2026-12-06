// Headless 3-lap all-AI racing tests on both routes (default loop and flat test route),
// plus verification of restartRace({ reroll }) and AI nitro usage.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FlatRoute } from '../src/track/FlatRoute';
import type { Track } from '../src/track/Track';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { DT, getTrack, seededRandom } from './harness';

const DEFAULT_RACE = { ...RACE };
const SEEDS = [1234, 42, 991122, 7, 2025] as const;

afterEach(() => {
  Object.assign(RACE, DEFAULT_RACE);
  vi.restoreAllMocks();
});

export interface RaceMetrics {
  seed: number;
  finished: number;
  spreadSec: number;
  overtakesAfterLap1: number;
  overtakesAfterStart: number;
  wallImpactSteps: number;
  wallTouchSteps: number;
  stuckResets: number;
  nitroSec: number;
  finishOrder: number[];
}

function runAllAIRace(track: Track, seed: number, laps = 3): RaceMetrics {
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
  RACE.laps = laps;
  RACE.finishGraceSeconds = 60;
  const physics = new PhysicsWorld(track);
  try {
    const total = AI.count + 1;
    const cars: CarEntity[] = [];
    let stuckResets = 0;

    for (let k = 0; k < total; k++) {
      const slot = gridSlot(k, total);
      const phys = new CarPhysics(track, physics);
      phys.placeAt(track.wrapS(slot.s), slot.lane);
      const origPlace = phys.placeAt.bind(phys);
      phys.placeAt = (s, lat) => {
        stuckResets++;
        origPlace(s, lat);
      };
      const driver = new AIDriver(track, slot.aiLane, slot.skill);
      cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver });
    }

    const world = createWorld(track, cars);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput);

    let wallImpactSteps = 0;
    let wallTouchSteps = 0;
    let nitroSteps = 0;

    // Pairwise order tracking with 1.5 m hysteresis so nose-to-nose flicker never counts as an overtake.
    const pairOrderAfterStart: number[][] = Array.from({ length: total }, () => new Array(total).fill(0));
    const pairOrderAfterLap1: number[][] = Array.from({ length: total }, () => new Array(total).fill(0));
    let overtakesAfterStart = 0;
    let overtakesAfterLap1 = 0;
    const HYST = 1.5;
    const L = track.length;

    const maxSeconds = 260;
    for (let step = 0; step < Math.round(maxSeconds / DT); step++) {
      stepWorld(world, systems, DT);

      for (const c of cars) {
        if (c.phys.wallImpact > 0) wallImpactSteps++;
        if (physics.wallContact(c.phys.collider) !== null) wallTouchSteps++;
        if (c.phys.boosting) nitroSteps++;
      }

      const race = world.race!;
      if (race.phase === 'racing') {
        for (let i = 0; i < total; i++) {
          const si = race.cars.get(cars[i])!;
          if (si.finishTime !== null) continue;
          for (let j = i + 1; j < total; j++) {
            const sj = race.cars.get(cars[j])!;
            if (sj.finishTime !== null) continue;
            const diff = si.progress - sj.progress;
            const sign = diff > HYST ? 1 : diff < -HYST ? -1 : 0;
            if (sign === 0) continue;

            if (si.progress >= 150 && sj.progress >= 150) {
              const prev = pairOrderAfterStart[i][j];
              if (prev !== 0 && prev !== sign) overtakesAfterStart++;
              pairOrderAfterStart[i][j] = sign;
            }
            if (si.progress >= L && sj.progress >= L) {
              const prev = pairOrderAfterLap1[i][j];
              if (prev !== 0 && prev !== sign) overtakesAfterLap1++;
              pairOrderAfterLap1[i][j] = sign;
            }
          }
        }
      }

      if (race.phase === 'finished') break;
    }

    const race = world.race!;
    const times = cars.map((c) => race.cars.get(c)!.finishTime);
    const validTimes = times.filter((t): t is number => t !== null);
    const spreadSec = validTimes.length >= 2 ? Math.max(...validTimes) - Math.min(...validTimes) : 0;
    const finishOrder = race.standings.map((st) => cars.indexOf(st.car));

    return {
      seed,
      finished: validTimes.length,
      spreadSec,
      overtakesAfterLap1,
      overtakesAfterStart,
      wallImpactSteps,
      wallTouchSteps,
      stuckResets,
      nitroSec: nitroSteps * DT,
      finishOrder,
    };
  } finally {
    random.mockRestore();
    Object.assign(RACE, DEFAULT_RACE);
    physics.world.free();
  }
}

describe('AI racing: default loop (3 laps, 5 seeds)', () => {
  let rows: RaceMetrics[] = [];

  beforeAll(() => {
    const track = getTrack();
    rows = SEEDS.map((s) => runAllAIRace(track, s, 3));
  }, 30000);

  afterAll(() => {
    Object.assign(RACE, DEFAULT_RACE);
    vi.restoreAllMocks();
  });

  it('every car finishes with zero stuck resets and zero wall impacts', () => {
    for (const r of rows) {
      expect(r.finished).toBe(6);
      expect(r.stuckResets).toBe(0);
      expect(r.wallImpactSteps).toBe(0);
    }
  });

  it('spreads the field cleanly (average ≥ 5.5 s, every race ≥ 4.5 s)', () => {
    const avg = rows.reduce((a, r) => a + r.spreadSec, 0) / rows.length;
    expect(avg).toBeGreaterThanOrEqual(5.5);
    for (const r of rows) expect(r.spreadSec).toBeGreaterThanOrEqual(4.5);
  });

  it('produces overtakes after lap 1 (average ≥ 3.5, every race ≥ 2) and uses nitro', () => {
    const avgOvertakes = rows.reduce((a, r) => a + r.overtakesAfterLap1, 0) / rows.length;
    expect(avgOvertakes).toBeGreaterThanOrEqual(3.5);
    for (const r of rows) {
      expect(r.overtakesAfterLap1).toBeGreaterThanOrEqual(2);
      expect(r.nitroSec).toBeGreaterThan(2);
    }
  });
});

describe('AI racing: flat test route (3 laps, 5 seeds)', () => {
  let rows: RaceMetrics[] = [];

  beforeAll(() => {
    const track = new FlatRoute(TEST_TRACK);
    rows = SEEDS.map((s) => runAllAIRace(track, s, 3));
  }, 30000);

  afterAll(() => {
    Object.assign(RACE, DEFAULT_RACE);
    vi.restoreAllMocks();
  });

  it('every car finishes with zero stuck resets and wall touches within the route limit (≤ 5)', () => {
    for (const r of rows) {
      expect(r.finished).toBe(6);
      expect(r.stuckResets).toBe(0);
      expect(r.wallTouchSteps).toBeLessThanOrEqual(5);
    }
  });

  it('spreads the field cleanly (average ≥ 5.0 s, every race ≥ 4.0 s)', () => {
    const avg = rows.reduce((a, r) => a + r.spreadSec, 0) / rows.length;
    expect(avg).toBeGreaterThanOrEqual(5.0);
    for (const r of rows) expect(r.spreadSec).toBeGreaterThanOrEqual(4.0);
  });

  it('produces overtakes after lap 1 (average ≥ 3.5) and uses nitro', () => {
    const avgOvertakes = rows.reduce((a, r) => a + r.overtakesAfterLap1, 0) / rows.length;
    expect(avgOvertakes).toBeGreaterThanOrEqual(3.5);
    for (const r of rows) {
      expect(r.overtakesAfterStart).toBeGreaterThanOrEqual(10);
      expect(r.nitroSec).toBeGreaterThan(2);
    }
  });
});

describe('AI RNG & restartRace({ reroll })', () => {
  it('never calls Math.random() while driving, keeps reroll:false exact, and rerolls on reroll:true', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(seededRandom(1234));
    const track = getTrack();
    const physics = new PhysicsWorld(track);
    try {
      const total = AI.count + 1;
      const cars: CarEntity[] = [];
      for (let k = 0; k < total; k++) {
        const slot = gridSlot(k, total);
        const phys = new CarPhysics(track, physics);
        phys.placeAt(track.wrapS(slot.s), slot.lane);
        cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver: new AIDriver(track, slot.aiLane, slot.skill) });
      }
      const world = createWorld(track, cars);
      const bus = new EventBus<GameEvents>();
      const systems = createStepSystems(world, bus, emptyInput, { countdown: false });

      const callsAfterInit = spy.mock.calls.length;
      const snapshot = () => cars.map((c) => [c.phys.x, c.phys.z, c.phys.heading, c.phys.fwdSpeed]);

      for (let i = 0; i < Math.round(15 / DT); i++) stepWorld(world, systems, DT);
      const run1 = snapshot();
      expect(spy.mock.calls.length).toBe(callsAfterInit); // zero Math.random() calls while driving

      // Default restart (reroll: false): bit-identical run, still zero Math.random() calls.
      restartRace(world);
      expect(spy.mock.calls.length).toBe(callsAfterInit);
      for (let i = 0; i < Math.round(15 / DT); i++) stepWorld(world, systems, DT);
      const run2 = snapshot();
      expect(run2).toEqual(run1);

      // Reroll restart (reroll: true): draws new seeds/phases and produces a different race.
      restartRace(world, { reroll: true });
      expect(spy.mock.calls.length).toBeGreaterThan(callsAfterInit);
      const callsAfterReroll = spy.mock.calls.length;
      for (let i = 0; i < Math.round(15 / DT); i++) stepWorld(world, systems, DT);
      const run3 = snapshot();
      expect(spy.mock.calls.length).toBe(callsAfterReroll); // still zero calls while driving
      expect(run3).not.toEqual(run1);
    } finally {
      physics.world.free();
    }
  }, 15000);
});
