import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { EventBus, type GameEvents } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { buildMultiplayerSetup, buildRaceWorld } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import type { CarEntity } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { DT } from './harness';

const DEFAULT_RACE = { ...RACE };

afterEach(() => {
  Object.assign(RACE, DEFAULT_RACE);
});

const seconds = (s: number) => Math.round(s / DT);

describe('Phase 1: multi-player simulation core', () => {
  it('buildMultiplayerSetup caps grid at 8 cars, places humans at the back, and builds world.players cleanly', () => {
    const setup = buildMultiplayerSetup({
      trackId: 'test',
      players: [{ label: 'P1' }, { label: 'P2' }, { label: 'P3' }, { label: 'P4' }],
      aiCount: 6, // requested 6 AI + 4 humans = 10 -> capped to 4 AI + 4 humans = 8
      laps: 2,
      difficulty: 'normal',
      seed: 101,
    });
    expect(setup.entrants).toHaveLength(8);
    expect(setup.entrants.slice(0, 4).every((e) => typeof e.driver === 'object')).toBe(true);
    expect(setup.entrants.slice(4).every((e) => e.driver === 'player')).toBe(true);

    const world = buildRaceWorld(setup);
    try {
      expect(world.cars).toHaveLength(8);
      expect(world.players).toHaveLength(4);
      expect(world.players.map((p) => p.playerIndex)).toEqual([0, 1, 2, 3]);
      expect(world.players.map((p) => p.label)).toEqual(['P1', 'P2', 'P3', 'P4']);
      expect(world.player).toBe(world.players[0]);
    } finally {
      world.physics.free();
    }
  });

  it('runs 2-player pure PvP (0 AI) with independent inputs, disables DDA, and finishes when all humans finish', () => {
    const setup = buildMultiplayerSetup({
      trackId: 'test',
      players: [{ label: 'P1' }, { label: 'P2' }],
      aiCount: 0,
      laps: 1,
      difficulty: 'normal',
      seed: 7,
    });
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const inputs: DriveInput[] = [{ ...emptyInput(), throttle: 1 }, { ...emptyInput(), throttle: 0.75 }];
      // Steer both players along the loop using helper AI instances outside World so we test pure 'player' role + 0 AI grid.
      const guides = world.players.map((p) => new AIDriver(world.track, p.phys.proj.lateral, p === world.players[0] ? 1.0 : 0.92, 0, 1));
      let finishCount = 0;
      bus.on('raceFinish', () => { finishCount++; });

      const systems = createStepSystems(
        world,
        bus,
        (idx) => {
          const c = world.players[idx];
          if (world.race?.phase === 'racing') {
            return guides[idx].drive(c.phys, world.physList, world.time, DT, 1, 0);
          }
          return inputs[idx];
        },
        { countdown: false, laps: 1 },
      );

      // Step up to 60 s of simulated race time.
      for (let i = 0; i < seconds(60) && world.race!.phase !== 'finished'; i++) {
        stepWorld(world, systems, DT);
      }

      expect(world.dda.eligible).toBe(false);
      expect(world.dda.requested).toBe(0);
      expect(world.dda.reason).toBe('Multiplayer');
      expect(world.race!.phase).toBe('finished');
      expect(finishCount).toBe(1);
      expect(world.race!.results).toHaveLength(2);
      expect(world.players.every((p) => world.race!.cars.get(p)!.finishTime !== null)).toBe(true);
    } finally {
      world.physics.free();
    }
  });

  it('finishes a mixed race via mpFinishGraceSeconds when one human stalls, preserving DNF rank', () => {
    RACE.mpFinishGraceSeconds = 3;
    const setup = buildMultiplayerSetup({
      trackId: 'test',
      players: [{ label: 'P1' }, { label: 'P2' }],
      aiCount: 2,
      laps: 1,
      difficulty: 'normal',
      seed: 12,
    });
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const systems = createStepSystems(
        world,
        bus,
        () => emptyInput(), // no input needed since we place P1 near finish after countdown=false
        { countdown: false, laps: 1 },
      );

      // Teleport P1 just before the finish line moving forward; P2 stays stationary near start.
      const p1 = world.players[0];
      const p2 = world.players[1];
      stepWorld(world, systems, DT);
      p1.phys.placeAt(world.track.wrapS(world.track.startS - 2), 0);
      // Advance P1 progress via driving or simulated progress near lap completion.
      const p1State = world.race!.cars.get(p1)!;
      p1State.progress = world.track.length - 3;

      const guide = new AIDriver(world.track, 0, 1, 0, 1);
      const sys2 = createStepSystems(
        world,
        bus,
        (idx) => idx === 0 ? guide.drive(p1.phys, world.physList, world.time, DT, 1, 0) : emptyInput(),
        { countdown: false, laps: 1 },
      );

      // Copy current progress into fresh race state after initialising sys2, or simply drive sys2 for 1 s then bump progress.
      const s1 = world.race!.cars.get(p1)!;
      s1.progress = world.track.length - 5;
      p1.phys.placeAt(world.track.wrapS(world.track.startS - 5), 0);
      p1.phys.vx = Math.sin(p1.phys.heading) * 40;
      p1.phys.vz = Math.cos(p1.phys.heading) * 40;

      for (let i = 0; i < seconds(6) && world.race!.phase !== 'finished'; i++) {
        stepWorld(world, sys2, DT);
      }

      expect(world.race!.cars.get(p1)!.finishTime).not.toBeNull();
      expect(world.race!.cars.get(p2)!.finishTime).toBeNull();
      expect(world.race!.phase).toBe('finished');
      const p2Res = world.race!.results!.find((r) => r.car === p2)!;
      expect(p2Res.finishTime).toBeNull();
    } finally {
      world.physics.free();
    }
  });

  it('tracks wrongWay independently per human player', () => {
    const setup = buildMultiplayerSetup({
      trackId: 'test',
      players: [{ label: 'P1' }, { label: 'P2' }],
      aiCount: 0,
      laps: 1,
      difficulty: 'normal',
    });
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const wrongEvents: CarEntity[] = [];
      bus.on('wrongWay', ({ car, on }) => { if (on) wrongEvents.push(car); });

      const systems = createStepSystems(
        world,
        bus,
        (idx) => idx === 0
          ? { ...emptyInput(), throttle: 1 }
          : { ...emptyInput(), brake: 1 }, // P2 reverses!
        { countdown: false, laps: 1 },
      );

      for (let i = 0; i < seconds(RACE.wrongWaySeconds + 1.0); i++) {
        stepWorld(world, systems, DT);
      }

      const [p1, p2] = world.players;
      expect(world.race!.wrongWay).toBe(false);
      expect(world.race!.byPlayer.get(p1)!.wrongWay).toBe(false);
      expect(world.race!.byPlayer.get(p2)!.wrongWay).toBe(true);
      expect(wrongEvents).toEqual([p2]);
    } finally {
      world.physics.free();
    }
  });

  it('restartRace restores exact deterministic state and supports AI takeover on disconnected guests', () => {
    const setup = buildMultiplayerSetup({
      trackId: 'test',
      players: [{ label: 'P1' }, { label: 'P2' }],
      aiCount: 2,
      laps: 2,
      difficulty: 'normal',
      seed: 42,
    });
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const takeovers = new Set<CarEntity>();
      const systems = createStepSystems(
        world,
        bus,
        (idx) => ({ ...emptyInput(), throttle: idx === 0 ? 1 : 0.6 }),
        { countdown: true, laps: 2, takeovers },
      );

      for (let i = 0; i < seconds(4); i++) stepWorld(world, systems, DT);
      const snap1 = world.cars.map((c) => [c.phys.x, c.phys.z, c.phys.heading]);

      restartRace(world);
      for (let i = 0; i < seconds(4); i++) stepWorld(world, systems, DT);
      const snap2 = world.cars.map((c) => [c.phys.x, c.phys.z, c.phys.heading]);
      expect(snap2).toEqual(snap1);

      // Trigger takeover for P2 with zero human input: car accelerates via AI takeover.
      const p2 = world.players[1];
      const p2PosBefore = p2.phys.s;
      takeovers.add(p2);
      const systemsIdle = createStepSystems(
        world,
        bus,
        () => emptyInput(),
        { countdown: false, laps: 2, takeovers },
      );
      for (let i = 0; i < seconds(2); i++) stepWorld(world, systemsIdle, DT);
      expect(world.race!.cars.get(p2)!.progress).toBeGreaterThan(5);
      expect(p2.phys.fwdSpeed).toBeGreaterThan(10);
      void p2PosBefore;
    } finally {
      world.physics.free();
    }
  });
});
