import { describe, expect, it } from 'vitest';
import { AI, COMPETITIVE_PACES } from '../src/ai/aiConfig';
import { CAR_COLORS } from '../src/car/carConfig';
import { DEFAULT_CAR, getCar } from '../src/car/cars';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import {
  buildRaceWorld,
  defaultRaceSetup,
  deriveDriverSeed,
  deriveTrafficSeed,
  raceSetupFromSearch,
} from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { FlatRoute } from '../src/track/FlatRoute';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { Track } from '../src/track/Track';
import { DEFAULT_TRACK_ID, findTrackDef, getTrackDef, TRACKS } from '../src/tracks/registry';

describe('G1 track registry', () => {
  it('registers legacy, test, elevation, junction, two-way, c1-shinkai-bay and c2-kurogane-ridge with expected metadata and route types', () => {
    expect(TRACKS.map((t) => t.id)).toEqual(['legacy', 'test', 'elevation', 'junction', 'two-way', 'c1-shinkai-bay', 'c2-kurogane-ridge']);
    expect(DEFAULT_TRACK_ID).toBe('legacy');

    const legacy = getTrackDef('legacy');
    expect(legacy.defaultLaps).toBe(3);
    expect(legacy.traffic.allowed).toBe(true);
    expect(legacy.tags).not.toContain('test-fixture');
    expect(legacy.build()).toBeInstanceOf(Track);

    const testTrack = getTrackDef('test');
    expect(testTrack.traffic.allowed).toBe(true);
    expect(testTrack.tags).toContain('test-fixture');
    expect(testTrack.build()).toBeInstanceOf(FlatRoute);

    const elevation = getTrackDef('elevation');
    expect(elevation.traffic.allowed).toBe(true);
    expect(elevation.tags).toContain('test-fixture');
    expect(elevation.build()).toBeInstanceOf(NetworkRoute);

    const junction = getTrackDef('junction');
    expect(junction.traffic.allowed).toBe(true);
    expect(junction.tags).toContain('fixture');
    expect(junction.build()).toBeInstanceOf(NetworkRoute);
  });

  it('throws on unknown track id and returns undefined from findTrackDef', () => {
    expect(findTrackDef('does-not-exist')).toBeUndefined();
    expect(() => getTrackDef('does-not-exist')).toThrow(/Unknown track id/);
  });
});

describe('G1 RaceSetup & URL parsing', () => {
  it.each(['easy', 'normal', 'hard'] as const)('selects the %s preset through RaceSetup without altering car stats', difficulty => {
    const setup = raceSetupFromSearch(`?track=c1-shinkai-bay&difficulty=${difficulty}&seed=42`);
    expect(setup.difficulty).toBe(difficulty);
    const world = buildRaceWorld(setup);
    try {
      for (const car of world.cars) {
        expect(car.phys.stats).toEqual(DEFAULT_CAR.stats);
        if (car.driver) expect(car.driver.cornerPlanningBudget).toBe(COMPETITIVE_PACES[difficulty].lateralGrip);
      }
    } finally { world.physics.free(); }
  });

  it('defaults missing and invalid difficulties to normal, including direct setups', () => {
    expect(defaultRaceSetup().difficulty).toBe('normal');
    for (const search of ['', '?difficulty=', '?difficulty=impossible', '?difficulty=HARD']) {
      expect(raceSetupFromSearch(search).difficulty).toBe('normal');
    }
  });

  it.each(['easy', 'normal', 'hard'] as const)('leaves flat-route AI unchanged on %s', difficulty => {
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'test', difficulty, seed: 42 }));
    try {
      for (const car of world.cars) if (car.driver) expect(car.driver.cornerPlanningBudget).toBe(AI.lateralGrip);
    } finally { world.physics.free(); }
  });

  it('defaultRaceSetup() reproduces today’s field exactly', () => {
    const setup = defaultRaceSetup();
    const total = AI.count + 1;
    expect(setup.trackId).toBe('legacy');
    expect(setup.mode).toBe('race');
    expect(setup.laps).toBe(RACE.laps);
    expect(setup.traffic).toEqual({ enabled: false, densityMul: 1 });
    expect(setup.seed).toBeUndefined();
    expect(setup.entrants).toHaveLength(total);

    for (let k = 0; k < total; k++) {
      const slot = gridSlot(k, total, 0);
      const expectedPaint = slot.isPlayer ? CAR_COLORS[0] : CAR_COLORS[(k % (CAR_COLORS.length - 1)) + 1];
      const e = setup.entrants[k];
      expect(e.paint).toBe(expectedPaint);
      if (slot.isPlayer) {
        expect(e.driver).toBe('player');
      } else {
        expect(e.driver).toEqual({ ai: { skill: slot.skill } });
      }
    }
  });

  it('raceSetupFromSearch parses track, laps, traffic, autopilot and seed flags', () => {
    const parsed = raceSetupFromSearch('?track=test&laps=5&traffic&autopilot&seed=12345');
    expect(parsed.trackId).toBe('test');
    expect(parsed.laps).toBe(5);
    expect(parsed.traffic.enabled).toBe(true);
    expect(parsed.autopilot).toBe(true);
    expect(parsed.seed).toBe(12345);

    const fallback = raceSetupFromSearch('?track=unknown&laps=0');
    expect(fallback.trackId).toBe('legacy');
    expect(fallback.laps).toBe(RACE.laps);
    expect(fallback.traffic.enabled).toBe(false);
    expect(fallback.autopilot).toBe(false);
    expect(fallback.seed).toBeUndefined();
  });
});

describe('G1 setup -> world construction & deterministic seeds', () => {
  it('builds a World for each registered track and enforces traffic.allowed', () => {
    for (const def of TRACKS) {
      const setup = defaultRaceSetup({
        trackId: def.id,
        traffic: { enabled: true, densityMul: 1 },
        seed: 42,
      });
      const world = buildRaceWorld(setup);
      expect(world.cars).toHaveLength(setup.entrants.length);
      expect(world.player.role).toBe('player');
      expect(world.player.driver).toBeNull();
      if (def.traffic.allowed) {
        expect(world.traffic).not.toBeNull();
      } else {
        expect(world.traffic).toBeNull();
      }
      world.physics.free();
    }
  });

  it('same setup.seed produces bit-identical simulation and restartRace replays it', () => {
    const setup = defaultRaceSetup({
      trackId: 'test',
      traffic: { enabled: true, densityMul: 1 },
      autopilot: true,
      seed: 987654,
    });

    const run = () => {
      const world = buildRaceWorld(setup);
      const bus = new EventBus<GameEvents>();
      const systems = createStepSystems(world, bus, () => emptyInput(), { countdown: false, laps: setup.laps });
      for (let i = 0; i < 360; i++) stepWorld(world, systems, 1 / 120);
      const snapA = world.cars.map((c) => [c.phys.x, c.phys.z, c.phys.heading, c.phys.speed]);
      const trafA = world.traffic!.pool.slots.map((s) => [s.active ? 1 : 0, s.u, s.speed]);

      restartRace(world, { reroll: false });
      for (let i = 0; i < 360; i++) stepWorld(world, systems, 1 / 120);
      const snapB = world.cars.map((c) => [c.phys.x, c.phys.z, c.phys.heading, c.phys.speed]);
      const trafB = world.traffic!.pool.slots.map((s) => [s.active ? 1 : 0, s.u, s.speed]);

      world.physics.free();
      return { snapA, trafA, snapB, trafB };
    };

    const r1 = run();
    const r2 = run();
    expect(r1.snapA).toEqual(r2.snapA);
    expect(r1.trafA).toEqual(r2.trafA);
    expect(r1.snapB).toEqual(r1.snapA);
    expect(r1.trafB).toEqual(r1.trafA);
  });

  it('different setup.seed values derive distinct AI and traffic seeds', () => {
    expect(deriveTrafficSeed(1)).not.toBe(deriveTrafficSeed(2));
    expect(deriveDriverSeed(1, 0)).not.toEqual(deriveDriverSeed(2, 0));
    expect(deriveDriverSeed(42, 0)).not.toEqual(deriveDriverSeed(42, 1));
  });
});

describe('G1 + G2: car ids in the race setup', () => {
  it('?car sets only the player entrant, and buildRaceWorld gives each entrant its car stats', () => {
    const setup = raceSetupFromSearch('?car=test-fast');
    const player = setup.entrants.find((e) => e.driver === 'player');
    expect(player?.carId).toBe('test-fast');
    expect(setup.entrants.filter((e) => e.carId !== undefined)).toHaveLength(1);

    const world = buildRaceWorld(setup);
    try {
      expect(world.player.phys.stats.maxSpeed).toBe(getCar('test-fast').stats.maxSpeed);
      for (const car of world.cars) {
        if (car !== world.player) expect(car.phys.stats.maxSpeed).toBe(DEFAULT_CAR.stats.maxSpeed);
      }
      // Stats are per-instance copies, never the registry template itself.
      expect(world.player.phys.stats).not.toBe(getCar('test-fast').stats);
    } finally {
      world.physics.free();
    }
  });

  it('an unknown or missing ?car leaves the player on the default car', () => {
    for (const search of ['', '?car=does-not-exist']) {
      const world = buildRaceWorld(raceSetupFromSearch(search));
      try {
        expect(world.player.phys.stats).toEqual(DEFAULT_CAR.stats);
      } finally {
        world.physics.free();
      }
    }
  });
});
