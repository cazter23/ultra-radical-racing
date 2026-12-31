// Headless integration tests for the upgraded Node-safe ModeSimPlugin seam:
// infinite laps, custom standings & finish predicates, world.modeState + restart determinism,
// disableRivalAssistance, live totalLaps sync, and single-player ?rivals= / ?laps=0 parsing.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AI } from '../src/ai/aiConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import {
  registerModeSimPlugin,
  type ModeSimPlugin,
} from '../src/game/modeRuntime';
import { RACE } from '../src/game/raceConfig';
import {
  buildRaceWorld,
  defaultRaceSetup,
  raceSetupFromSearch,
} from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { rivalAssistanceSystem } from '../src/game/systems/rivalAssistance';
import type { CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { initPhysics } from '../src/physics/rapier';
import { DT } from './harness';

const DEFAULT_RACE = { ...RACE };
const cleanups: (() => void)[] = [];

beforeAll(async () => {
  await initPhysics();
});

afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  Object.assign(RACE, DEFAULT_RACE);
});

const seconds = (s: number) => Math.round(s / DT);

describe('ModeSimPlugin seam — infinite-lap Time Trial style plugin', () => {
  interface TimeTrialState {
    tag: string;
    lapsCompleted: number;
    bestLap: number | null;
  }

  function makeTimeTrialPlugin(id = 'synthetic-time-trial'): ModeSimPlugin {
    return {
      id,
      infiniteLaps: true,
      skipCountdown: true,
      disableRivalAssistance: true,
      createStepSystems(world, bus, opts) {
        const tag = typeof opts?.modeConfig?.tag === 'string' ? opts.modeConfig.tag : 'default';
        let lapsCompleted = 0;
        let bestLap: number | null = null;
        const sync = () => {
          world.modeState = { tag, lapsCompleted, bestLap } satisfies TimeTrialState;
        };
        sync();
        const unsub = bus.on('lapComplete', ({ car, lapTime }) => {
          if (car !== world.player) return;
          lapsCompleted++;
          bestLap = bestLap === null ? lapTime : Math.min(bestLap, lapTime);
          sync();
        });
        world.resetHooks.push(() => {
          lapsCompleted = 0;
          bestLap = null;
          sync();
        });
        return [{ dispose: unsub }];
      },
    };
  }

  it('runs past multiple laps without crashing resetMarkers or ending the race, and restarts cleanly', () => {
    const plugin = makeTimeTrialPlugin();
    cleanups.push(registerModeSimPlugin(plugin));

    const setup = raceSetupFromSearch('?track=test&mode=synthetic-time-trial&laps=0&rivals=0&autopilot&seed=101');
    setup.modeConfig = { tag: 'hotlap-session' };
    expect(setup.laps).toBe(0);
    expect(setup.entrants).toHaveLength(1);
    expect(setup.entrants[0].driver).toBe('player');

    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const raceSystems = createStepSystems(world, bus, emptyInput, { mode: 'race', laps: 3 });
      // Recreate cleanly on a fresh world to compare system counts (disableRivalAssistance omits rivalAssistance + dda).
      const ttWorld = buildRaceWorld(setup);
      try {
        const ttBus = new EventBus<GameEvents>();
        const ttSystems = createStepSystems(ttWorld, ttBus, emptyInput, {
          mode: setup.mode,
          modeConfig: setup.modeConfig,
          laps: setup.laps,
        });
        // Race has 9 systems (rivalAssistance, driving, physics, nitro, eventDetection, gears, race, dda = 8)
        // TT omits rivalAssistance & dda (-2) and adds 1 mode system (+1) => raceSystems.length - 1.
        expect(ttSystems.length).toBe(raceSystems.length - 1);
        expect(ttWorld.race!.phase).toBe('racing');
        expect(ttWorld.race!.totalLaps).toBeNull();

        const lapEvents: number[] = [];
        const raceFinishes: GameEvents['raceFinish'][] = [];
        ttBus.on('lapComplete', (e) => lapEvents.push(e.lap));
        ttBus.on('raceFinish', (e) => raceFinishes.push(e));

        const st = ttWorld.race!.cars.get(ttWorld.player)!;
        // Run past 2 full laps, also mutating gapMarkerSpacing mid-run to verify resetMarkers stays safe.
        for (let i = 0; i < seconds(110) && lapEvents.length < 2; i++) {
          if (i === seconds(5)) RACE.gapMarkerSpacing = 10;
          stepWorld(ttWorld, ttSystems, DT);
        }

        expect(lapEvents).toEqual([1, 2]);
        expect(st.lap).toBe(3);
        expect(st.finishTime).toBeNull();
        expect(ttWorld.race!.phase).toBe('racing');
        expect(ttWorld.race!.totalLaps).toBeNull();
        expect(ttWorld.race!.results).toBeNull();
        expect(ttWorld.race!.gapAhead).toBeNull();
        expect(ttWorld.race!.gapBehind).toBeNull();
        expect(raceFinishes).toHaveLength(0);

        const stateBeforeRestart = ttWorld.modeState as TimeTrialState;
        expect(stateBeforeRestart.tag).toBe('hotlap-session');
        expect(stateBeforeRestart.lapsCompleted).toBe(2);
        expect(stateBeforeRestart.bestLap).toBeGreaterThan(20);

        // Restart resets world.modeState and closure state deterministically.
        restartRace(ttWorld);
        expect(ttWorld.modeState).toEqual({ tag: 'hotlap-session', lapsCompleted: 0, bestLap: null });
        expect(ttWorld.race!.phase).toBe('racing');
        expect(ttWorld.race!.totalLaps).toBeNull();

        // Re-run to lap 1 and confirm deterministic lap time matches original lap 1.
        const firstRunLap1 = st.lapTimes[0];
        lapEvents.length = 0;
        for (let i = 0; i < seconds(70) && lapEvents.length < 1; i++) {
          stepWorld(ttWorld, ttSystems, DT);
        }
        expect(lapEvents).toEqual([1]);
        expect(ttWorld.race!.cars.get(ttWorld.player)!.lapTimes[0]).toBe(firstRunLap1);
        expect((ttWorld.modeState as TimeTrialState).bestLap).toBe(firstRunLap1);
      } finally {
        ttWorld.physics.free();
      }
    } finally {
      world.physics.free();
    }
  });
});

describe('ModeSimPlugin seam — timed score-challenge plugin', () => {
  interface ScoreChallengeState {
    scores: Map<CarEntity, number>;
    ticks: number;
    timeLimitSec: number;
  }

  function makeScoreChallengePlugin(): ModeSimPlugin {
    return {
      id: 'synthetic-score-challenge',
      infiniteLaps: true,
      skipCountdown: true,
      compareStandings(a, b, world) {
        const state = world.modeState as ScoreChallengeState | null;
        const sa = state?.scores.get(a.car) ?? 0;
        const sb = state?.scores.get(b.car) ?? 0;
        if (sb !== sa) return sb - sa;
        return b.progress - a.progress;
      },
      shouldFinishRace(world, raceState) {
        const state = world.modeState as ScoreChallengeState | null;
        return state !== null && raceState.elapsed >= state.timeLimitSec - 1e-9;
      },
      createStepSystems(world, _bus, opts) {
        const timeLimitSec = typeof opts?.modeConfig?.timeLimitSec === 'number'
          ? opts.modeConfig.timeLimitSec
          : 4;
        let ticks = 0;
        const scores = new Map<CarEntity, number>();

        const reset = () => {
          ticks = 0;
          scores.clear();
          for (const car of world.cars) scores.set(car, 0);
          world.modeState = { scores, ticks, timeLimitSec } satisfies ScoreChallengeState;
        };
        reset();
        world.resetHooks.push(reset);

        return [{
          step(dt) {
            if (world.race?.phase !== 'racing') return;
            ticks++;
            // Award the trailing human player 3x score per step so score order intentionally inverts progress order.
            for (const car of world.cars) {
              const rate = car === world.player ? 300 : 100;
              scores.set(car, (scores.get(car) ?? 0) + rate * dt);
            }
            world.modeState = { scores, ticks, timeLimitSec } satisfies ScoreChallengeState;
          },
        }];
      },
    };
  }

  it('emits raceFinish via shouldFinishRace with custom compareStandings ordering and restarts deterministically', () => {
    const setup = defaultRaceSetup({
      trackId: 'test',
      laps: 0,
      autopilot: true,
      seed: 202,
      modeConfig: { timeLimitSec: 3 },
      eventId: 'evt-score-challenge',
      entrants: [
        { driver: { ai: { skill: 1 } } },
        { driver: 'player', playerIndex: 0 },
      ],
    });
    expect(setup.modeConfig).toEqual({ timeLimitSec: 3 });
    expect(setup.eventId).toBe('evt-score-challenge');

    const plugin = makeScoreChallengePlugin();
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const finishes: GameEvents['raceFinish'][] = [];
      bus.on('raceFinish', (e) => finishes.push(e));

      const systems = createStepSystems(world, bus, emptyInput, {
        modePlugin: plugin,
        modeConfig: setup.modeConfig,
        laps: setup.laps,
      });

      const runOnce = () => {
        finishes.length = 0;
        for (let i = 0; i < seconds(5) && world.race!.phase !== 'finished'; i++) {
          stepWorld(world, systems, DT);
        }
        const state = world.modeState as ScoreChallengeState;
        return {
          elapsed: world.race!.elapsed,
          ticks: state.ticks,
          playerScore: state.scores.get(world.player)!,
          rivalScore: state.scores.get(world.cars[0])!,
          results: finishes[0]?.results.map((r) => ({
            isPlayer: r.car === world.player,
            position: r.position,
            progress: r.progress,
            finishTime: r.finishTime,
          })),
        };
      };

      const first = runOnce();
      expect(finishes).toHaveLength(1);
      expect(world.race!.phase).toBe('finished');
      expect(first.elapsed).toBeCloseTo(3, 5);
      expect(first.results).toHaveLength(2);
      // Player started behind the rival (lower track progress) yet placed 1st via custom compareStandings!
      expect(first.results![0].isPlayer).toBe(true);
      expect(first.results![0].position).toBe(1);
      expect(first.results![1].isPlayer).toBe(false);
      expect(first.results![1].position).toBe(2);
      expect(first.results![0].progress).toBeLessThan(first.results![1].progress);
      expect(first.playerScore).toBeGreaterThan(first.rivalScore);

      // Restart clears closure state & modeState, and a second run matches bit-for-bit.
      restartRace(world);
      const afterReset = world.modeState as ScoreChallengeState;
      expect(afterReset.ticks).toBe(0);
      expect(afterReset.scores.get(world.player)).toBe(0);
      expect(world.race!.phase).toBe('racing');
      expect(world.race!.results).toBeNull();

      const second = runOnce();
      expect(second).toEqual(first);
    } finally {
      world.physics.free();
    }
  });

  it('clears world.modeState back to null on restartRace even when a mode does not register a resetHook', () => {
    const lazyPlugin: ModeSimPlugin = {
      id: 'synthetic-lazy',
      skipCountdown: true,
      createStepSystems(world) {
        return [{
          step() {
            world.modeState = { touched: true };
          },
        }];
      },
    };
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'test', seed: 1 }));
    try {
      const systems = createStepSystems(world, new EventBus(), emptyInput, { modePlugin: lazyPlugin });
      expect(world.modeState).toBeNull();
      stepWorld(world, systems, DT);
      expect(world.modeState).toEqual({ touched: true });

      restartRace(world);
      expect(world.modeState).toBeNull();
    } finally {
      world.physics.free();
    }
  });
});

describe('URL flags, totalLaps live sync and rivalAssistance safety', () => {
  it('honors ?rivals=0 and ?rivals=N in single-player while preserving defaults when omitted', () => {
    const soloZero = raceSetupFromSearch('?track=test&rivals=0');
    expect(soloZero.entrants).toHaveLength(1);
    expect(soloZero.entrants[0].driver).toBe('player');

    const soloTwo = raceSetupFromSearch('?track=test&rivals=2');
    expect(soloTwo.entrants).toHaveLength(3);
    expect(soloTwo.entrants.filter((e) => e.driver === 'player')).toHaveLength(1);
    expect(soloTwo.entrants.filter((e) => e.driver !== 'player')).toHaveLength(2);

    const omitted = raceSetupFromSearch('?track=test');
    expect(omitted.entrants).toHaveLength(AI.count + 1);

    const mpDefault = raceSetupFromSearch('?track=test&players=2');
    expect(mpDefault.entrants.filter((e) => e.driver === 'player')).toHaveLength(2);
    expect(mpDefault.entrants.filter((e) => e.driver !== 'player')).toHaveLength(2);

    const mpZero = raceSetupFromSearch('?track=test&players=2&rivals=0');
    expect(mpZero.entrants.filter((e) => e.driver === 'player')).toHaveLength(2);
    expect(mpZero.entrants.filter((e) => e.driver !== 'player')).toHaveLength(0);
  });

  it('allows ?laps=0 only when the resolved ModeSimPlugin supports infiniteLaps', () => {
    expect(raceSetupFromSearch('?mode=race&laps=0').laps).toBe(RACE.laps);

    const finitePlugin: ModeSimPlugin = { id: 'synthetic-finite', createStepSystems: () => [] };
    const infinitePlugin: ModeSimPlugin = { id: 'synthetic-infinite', infiniteLaps: true, createStepSystems: () => [] };
    cleanups.push(registerModeSimPlugin(finitePlugin), registerModeSimPlugin(infinitePlugin));

    expect(raceSetupFromSearch('?mode=synthetic-finite&laps=0').laps).toBe(RACE.laps);
    expect(raceSetupFromSearch('?mode=synthetic-infinite&laps=0').laps).toBe(0);
    expect(raceSetupFromSearch('?mode=synthetic-infinite').laps).toBe(RACE.laps);
  });

  it('rejects overriding built-in mode plugins via registerModeSimPlugin', () => {
    expect(() => registerModeSimPlugin({ id: 'race', createStepSystems: () => [] })).toThrow(/built-in/i);
  });

  it('exposes totalLaps live-synced with RACE.laps in race mode and handles infiniteLaps safely in rivalAssistanceSystem', () => {
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'test', seed: 9 }));
    try {
      const bus = new EventBus<GameEvents>();
      const systems = createStepSystems(world, bus, emptyInput, { countdown: false });
      expect(world.race!.totalLaps).toBe(RACE.laps);
      RACE.laps = 5;
      stepWorld(world, systems, DT);
      expect(world.race!.totalLaps).toBe(5);

      // Explicit opts.laps stays latched to RACE.laps once tuned live (never snaps back to opts.laps).
      RACE.laps = 3;
      const explicitWorld = buildRaceWorld(defaultRaceSetup({ trackId: 'test', seed: 9 }));
      try {
        const explicitSystems = createStepSystems(explicitWorld, new EventBus(), emptyInput, {
          countdown: false,
          laps: 2,
        });
        expect(explicitWorld.race!.totalLaps).toBe(2);
        RACE.laps = 5;
        stepWorld(explicitWorld, explicitSystems, DT);
        expect(explicitWorld.race!.totalLaps).toBe(5);
        RACE.laps = 3;
        stepWorld(explicitWorld, explicitSystems, DT);
        expect(explicitWorld.race!.totalLaps).toBe(3);
      } finally {
        explicitWorld.physics.free();
      }
    } finally {
      world.physics.free();
    }

    // Infinite-lap race with rivals: rivalAssistanceSystem must handle laps === undefined & totalLaps === null without freezing DDA.
    const infWorld = buildRaceWorld(defaultRaceSetup({ trackId: 'test', seed: 9 }));
    try {
      const infPlugin: ModeSimPlugin = {
        id: 'synthetic-inf-rivals',
        infiniteLaps: true,
        skipCountdown: true,
        createStepSystems: () => [],
      };
      createStepSystems(infWorld, new EventBus(), emptyInput, { modePlugin: infPlugin });
      expect(infWorld.race!.totalLaps).toBeNull();
      const assistance = rivalAssistanceSystem(infWorld);
      expect(() => assistance.step!(DT)).not.toThrow();
    } finally {
      infWorld.physics.free();
    }
  });
});
