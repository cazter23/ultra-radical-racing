// Headless simulation tests for Phase 1 Time Trial mode:
// rolling flying start across all 8 circuits (c1-c8), run-up -> Lap 1 clock zeroing,
// 50% nitro reset on crossings, 3-sector splits, carReset dirty-lap flagging & clearing,
// session finishing, and bit-identical restartRace(world) determinism.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { MODE_SIM_PLUGINS } from '../src/game/modeRuntime';
import { buildRaceWorld, defaultRaceSetup, raceSetupFromSearch } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import {
  finishTimeTrialSession,
  getTimeTrialState,
  type TimeTrialState,
} from '../src/game/systems/timeTrial';
import { TIME_TRIAL } from '../src/game/timeTrialConfig';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { initPhysics } from '../src/physics/rapier';
import { TRACKS, getTrackDef } from '../src/tracks/registry';
import { DT } from './harness';

const DEFAULT_TIME_TRIAL = { ...TIME_TRIAL };
const SELECTABLE_CIRCUITS = TRACKS.filter((t) => t.selectable).map((t) => t.id);

beforeAll(async () => {
  await initPhysics();
});

afterEach(() => {
  Object.assign(TIME_TRIAL, DEFAULT_TIME_TRIAL);
});

const seconds = (s: number) => Math.round(s / DT);

function createTimeTrialRig(
  trackId: string,
  opts: { autopilot?: boolean; seed?: number; input?: () => DriveInput } = {},
) {
  const setup = defaultRaceSetup({
    trackId,
    mode: 'time-trial',
    autopilot: opts.autopilot ?? true,
    seed: opts.seed ?? 42,
  });
  const world = buildRaceWorld(setup);
  const bus = new EventBus<GameEvents>();
  const readInput = opts.input ?? emptyInput;
  const systems = createStepSystems(world, bus, readInput, {
    mode: setup.mode,
    modeConfig: setup.modeConfig,
    laps: setup.laps,
  });
  return { setup, world, bus, systems };
}

describe('Time Trial setup, config & CarPhysics.placeAtSpeed', () => {
  it('defaults ?mode=time-trial to solo 0 rivals and laps=0 and registers ModeSimPlugin flags', () => {
    const setup = raceSetupFromSearch('?mode=time-trial&track=c1-shinkai-bay');
    expect(setup.mode).toBe('time-trial');
    expect(setup.laps).toBe(0);
    expect(setup.entrants).toHaveLength(1);
    expect(setup.entrants[0].driver).toBe('player');

    // Even if ?players=2 or ?rivals=5 is passed, time-trial remains solo with 0 rivals.
    const soloOnly = raceSetupFromSearch('?mode=time-trial&players=2&rivals=5');
    expect(soloOnly.entrants).toHaveLength(1);
    expect(soloOnly.entrants[0].driver).toBe('player');

    const explicitRivalsIgnored = raceSetupFromSearch('?mode=time-trial&rivals=5');
    expect(explicitRivalsIgnored.entrants).toHaveLength(1);
    expect(explicitRivalsIgnored.entrants[0].driver).toBe('player');

    const plugin = MODE_SIM_PLUGINS['time-trial'];
    expect(plugin.infiniteLaps).toBe(true);
    expect(plugin.skipCountdown).toBe(true);
    expect(plugin.disableRivalAssistance).toBe(true);
  });

  it('placeAtSpeed sets heading-aligned forward velocity without altering placeAt rest behavior', () => {
    const track = getTrackDef('test').build();
    const physics = new PhysicsWorld(track);
    try {
      const car = new CarPhysics(track, physics);
      car.placeAt(100, 1.5);
      expect(car.vx).toBe(0);
      expect(car.vz).toBe(0);
      expect(car.fwdSpeed).toBe(0);
      expect(car.speed).toBe(0);

      const speed = 52.5;
      car.placeAtSpeed(100, -1.0, speed);
      expect(car.fwdSpeed).toBe(speed);
      expect(car.vx).toBeCloseTo(Math.sin(car.heading) * speed, 9);
      expect(car.vz).toBeCloseTo(Math.cos(car.heading) * speed, 9);
      expect(car.speed).toBeCloseTo(speed, 9);
      const linvel = car.body.linvel();
      expect(linvel.x).toBeCloseTo(car.vx, 4);
      expect(linvel.z).toBeCloseTo(car.vz, 4);
      expect(car.grounded).toBe(true);
      expect(car.airborne).toBe(false);
    } finally {
      physics.free();
    }
  });
});

describe('Time Trial rolling start across all 8 circuits (c1-c8)', () => {
  it('places the solo player at rolling speed behind startS and enters Lap 1 cleanly on every circuit', () => {
    expect(SELECTABLE_CIRCUITS).toHaveLength(8);

    for (const trackId of SELECTABLE_CIRCUITS) {
      const { world, bus, systems } = createTimeTrialRig(trackId, { autopilot: true, seed: 17 });
      try {
        const p = world.player.phys;
        const expectedLeadIn = Math.min(TIME_TRIAL.rollingLeadInMeters, world.track.length * 0.25);
        const expectedSpawnS = world.track.wrapS(world.track.startS - expectedLeadIn);
        const expectedSpeed = p.stats.maxSpeed * TIME_TRIAL.rollingSpeedRatio;

        // Initial rolling-start placement & state before step 1.
        expect(world.cars, `${trackId} should be solo`).toHaveLength(1);
        expect(world.race?.phase, `${trackId} should skip countdown`).toBe('racing');
        expect(world.race?.totalLaps, `${trackId} should run infinite laps`).toBeNull();
        expect(p.s, `${trackId} spawnS`).toBeCloseTo(expectedSpawnS, 1);
        expect(p.proj.lateral, `${trackId} lateral`).toBeCloseTo(0, 2);
        expect(p.fwdSpeed, `${trackId} fwdSpeed`).toBeCloseTo(expectedSpeed, 6);
        expect(p.speed, `${trackId} speed`).toBeCloseTo(expectedSpeed, 6);
        expect(p.nitro, `${trackId} nitro`).toBe(TIME_TRIAL.lapStartNitro);
        expect(p.grounded, `${trackId} grounded`).toBe(true);
        expect(p.airborne, `${trackId} airborne`).toBe(false);
        expect(world.race!.cars.get(world.player)!.progress, `${trackId} initial progress`).toBeCloseTo(
          -expectedLeadIn,
          1,
        );

        const state = getTimeTrialState(world)!;
        expect(state, `${trackId} TimeTrialState`).not.toBeNull();
        expect(state.phase).toBe('runup');
        expect(state.lapIndex).toBe(1);
        expect(state.currentLapStartTime).toBeNull();
        expect(state.currentLapElapsed).toBe(0);
        expect(state.currentSector).toBe(0);
        expect(state.dirty).toBe(false);
        expect(state.laps).toEqual([]);
        expect(state.sessionBestLap).toBeNull();
        expect(state.sessionBestSectors).toEqual([null, null, null]);
        expect(state.theoreticalBest).toBeNull();
        expect(state.sessionFinished).toBe(false);

        const lapCompletes: GameEvents['lapComplete'][] = [];
        const ttLaps: GameEvents['timeTrialLap'][] = [];
        const wallHits: GameEvents['wallHit'][] = [];
        bus.on('lapComplete', (e) => lapCompletes.push(e));
        bus.on('timeTrialLap', (e) => ttLaps.push(e));
        bus.on('wallHit', (e) => wallHits.push(e));

        // Step until crossing startS into Lap 1 (should take ~1.5-2.0s at 78% maxSpeed over 90m).
        let crossedStep = -1;
        for (let i = 0; i < seconds(5); i++) {
          stepWorld(world, systems, DT);
          if (state.phase === 'running') {
            crossedStep = i;
            break;
          }
        }

        expect(crossedStep, `${trackId} failed to cross startS`).toBeGreaterThan(0);
        expect(state.phase, `${trackId} should be running`).toBe('running');
        expect(state.lapIndex, `${trackId} lapIndex`).toBe(1);
        expect(state.currentLapStartTime, `${trackId} lapStartTime`).toBeGreaterThan(0.5);
        expect(state.currentLapStartTime!, `${trackId} lapStartTime upper`).toBeLessThan(3.0);
        expect(state.currentLapElapsed, `${trackId} elapsed at crossing`).toBeGreaterThanOrEqual(0);
        expect(state.currentLapElapsed, `${trackId} elapsed at crossing <= dt`).toBeLessThanOrEqual(DT + 1e-9);
        expect(lapCompletes, `${trackId} false lapComplete during run-up`).toHaveLength(0);
        expect(ttLaps, `${trackId} false timeTrialLap during run-up`).toHaveLength(0);
        expect(wallHits, `${trackId} wall hit during run-up`).toHaveLength(0);
      } finally {
        world.physics.free();
      }
    }
  });
});

describe('Time Trial flying laps, 3-sector splits & 50% nitro reset', () => {
  it('tracks 3 sectors per lap, zeroes Lap 1 at the gantry, resets nitro to 50% on every crossing, and finishes cleanly on demand', () => {
    let holdNitro = false;
    const { world, bus, systems } = createTimeTrialRig('test', {
      autopilot: true,
      seed: 101,
      input: () => ({ ...emptyInput(), nitro: holdNitro }),
    });
    try {
      const state = getTimeTrialState(world)!;
      const sectorEvents: GameEvents['timeTrialSector'][] = [];
      const ttLapEvents: GameEvents['timeTrialLap'][] = [];
      const raceLapEvents: GameEvents['lapComplete'][] = [];
      const finishEvents: GameEvents['raceFinish'][] = [];
      bus.on('timeTrialSector', (e) => sectorEvents.push(e));
      bus.on('timeTrialLap', (e) => ttLapEvents.push(e));
      bus.on('lapComplete', (e) => raceLapEvents.push(e));
      bus.on('raceFinish', (e) => finishEvents.push(e));

      // Burn nitro during run-up so it drops below 0.5 before the gantry.
      holdNitro = true;
      let nitroBeforeGantry = world.player.phys.nitro;
      for (let i = 0; i < seconds(5); i++) {
        const wasRunup = state.phase === 'runup';
        if (wasRunup) nitroBeforeGantry = world.player.phys.nitro;
        stepWorld(world, systems, DT);
        if (wasRunup && state.phase === 'running') {
          // Immediately after crossing startS, nitro must reset to lapStartNitro (0.5).
          expect(nitroBeforeGantry).toBeLessThan(TIME_TRIAL.lapStartNitro);
          expect(world.player.phys.nitro).toBe(TIME_TRIAL.lapStartNitro);
          break;
        }
      }
      expect(state.phase).toBe('running');
      expect(raceLapEvents).toHaveLength(0);
      expect(ttLapEvents).toHaveLength(0);

      // Keep holding nitro into Lap 1 until drained well below 0.5, then release so Lap 1 crossing reads cleanly.
      let drainedBelowHalf = false;
      let nitroAtLap1Crossing: number | null = null;
      for (let i = 0; i < seconds(120) && ttLapEvents.length < 2; i++) {
        if (ttLapEvents.length === 0) {
          if (world.player.phys.nitro <= 0.1) {
            holdNitro = false;
            drainedBelowHalf = true;
          }
        } else {
          holdNitro = false;
        }
        const prevLaps = ttLapEvents.length;
        stepWorld(world, systems, DT);
        if (prevLaps === 0 && ttLapEvents.length === 1) {
          nitroAtLap1Crossing = world.player.phys.nitro;
        }
      }

      expect(drainedBelowHalf).toBe(true);
      expect(nitroAtLap1Crossing).toBe(TIME_TRIAL.lapStartNitro);
      expect(ttLapEvents).toHaveLength(2);
      expect(raceLapEvents).toHaveLength(2);
      expect(sectorEvents).toHaveLength(6);

      // Sector indices cycle 0, 1, 2 for each lap.
      expect(sectorEvents.map((e) => e.sectorIndex)).toEqual([0, 1, 2, 0, 1, 2]);
      // First lap sectors have null delta and are initial bests.
      expect(sectorEvents.slice(0, 3).every((e) => e.delta === null && e.isBest && !e.dirty)).toBe(true);
      // Second lap sectors carry numeric deltas against Lap 1 bests.
      expect(sectorEvents.slice(3, 6).every((e) => typeof e.delta === 'number' && !e.dirty)).toBe(true);

      // Sum of 3 sectors equals lap time on each lap, and matches raceSystem's lapComplete lapTime.
      for (let idx = 0; idx < 2; idx++) {
        const lap = ttLapEvents[idx];
        expect(lap.lap).toBe(idx + 1);
        expect(lap.dirty).toBe(false);
        const sum = lap.sectors[0] + lap.sectors[1] + lap.sectors[2];
        expect(sum).toBeCloseTo(lap.lapTime, 9);
        expect(lap.lapTime).toBeCloseTo(raceLapEvents[idx].lapTime, 9);
      }

      // Verify state aggregates: laps, sessionBestLap, sessionBestSectors, theoreticalBest.
      expect(state.laps).toHaveLength(2);
      expect(state.lapIndex).toBe(3);
      const fastestLapTime = Math.min(state.laps[0].time, state.laps[1].time);
      expect(state.sessionBestLap?.time).toBe(fastestLapTime);
      for (let s = 0; s < 3; s++) {
        const minSector = Math.min(state.laps[0].sectors[s], state.laps[1].sectors[s]);
        expect(state.sessionBestSectors[s]).toBe(minSector);
      }
      expect(state.theoreticalBest).toBeCloseTo(
        state.sessionBestSectors[0]! + state.sessionBestSectors[1]! + state.sessionBestSectors[2]!,
        9,
      );
      expect(state.theoreticalBest!).toBeLessThanOrEqual(state.sessionBestLap!.time + 1e-9);

      // Session stays active infinitely until finishTimeTrialSession(world) is called.
      expect(world.race?.phase).toBe('racing');
      expect(finishEvents).toHaveLength(0);
      expect(finishTimeTrialSession(world)).toBe(true);
      expect(finishTimeTrialSession(world)).toBe(false);
      stepWorld(world, systems, DT);
      expect(world.race?.phase).toBe('finished');
      expect(finishEvents).toHaveLength(1);
    } finally {
      world.physics.free();
    }
  });
});

describe('Time Trial carReset dirty-lap invalidation', () => {
  it('ignores carReset during run-up, marks the running lap dirty, excludes it from bests, and clears on next crossing', () => {
    const { world, bus, systems } = createTimeTrialRig('test', { autopilot: true, seed: 77 });
    try {
      const state = getTimeTrialState(world)!;
      const sectorEvents: GameEvents['timeTrialSector'][] = [];
      const lapEvents: GameEvents['timeTrialLap'][] = [];
      bus.on('timeTrialSector', (e) => sectorEvents.push(e));
      bus.on('timeTrialLap', (e) => lapEvents.push(e));

      // carReset during run-up must NOT mark the upcoming lap dirty.
      stepWorld(world, systems, DT);
      expect(state.phase).toBe('runup');
      bus.emit('carReset', { car: world.player });
      expect(state.dirty).toBe(false);

      // Cross into Lap 1.
      for (let i = 0; i < seconds(5) && state.phase === 'runup'; i++) {
        stepWorld(world, systems, DT);
      }
      expect(state.phase).toBe('running');
      expect(state.dirty).toBe(false);

      // Trigger carReset in Sector 0 while running -> immediately dirty.
      stepWorld(world, systems, DT);
      bus.emit('carReset', { car: world.player });
      expect(state.dirty).toBe(true);

      // Complete Lap 1 (dirty).
      for (let i = 0; i < seconds(80) && lapEvents.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(lapEvents).toHaveLength(1);
      expect(lapEvents[0].lap).toBe(1);
      expect(lapEvents[0].dirty).toBe(true);
      expect(lapEvents[0].isSessionBest).toBe(false);
      expect(sectorEvents.slice(0, 3).every((s) => s.dirty && !s.isBest)).toBe(true);

      // Dirty lap must not pollute sessionBestLap / sessionBestSectors / theoreticalBest,
      // and dirty flag must clear immediately upon starting Lap 2.
      expect(state.dirty).toBe(false);
      expect(state.laps).toHaveLength(1);
      expect(state.laps[0].dirty).toBe(true);
      expect(state.sessionBestLap).toBeNull();
      expect(state.sessionBestSectors).toEqual([null, null, null]);
      expect(state.theoreticalBest).toBeNull();

      // Complete Lap 2 cleanly -> becomes sessionBestLap and sets all 3 best sectors.
      for (let i = 0; i < seconds(80) && lapEvents.length < 2; i++) {
        stepWorld(world, systems, DT);
      }
      expect(lapEvents).toHaveLength(2);
      expect(lapEvents[1].lap).toBe(2);
      expect(lapEvents[1].dirty).toBe(false);
      expect(lapEvents[1].isSessionBest).toBe(true);
      expect(sectorEvents.slice(3, 6).every((s) => !s.dirty && s.isBest)).toBe(true);
      expect(state.sessionBestLap?.lap).toBe(2);
      expect(state.sessionBestLap?.time).toBe(lapEvents[1].lapTime);
      expect(state.theoreticalBest).toBeCloseTo(lapEvents[1].lapTime, 9);
    } finally {
      world.physics.free();
    }
  });
});

describe('Time Trial restartRace(world) determinism', () => {
  it('restores identical rolling-start state and produces bit-identical Lap 1 results on c1-shinkai-bay after restartRace', () => {
    const { world, bus, systems } = createTimeTrialRig('c1-shinkai-bay', { autopilot: true, seed: 303 });
    try {
      const snapshotCar = () => {
        const p = world.player.phys;
        return {
          s: p.s,
          x: p.x,
          y: p.y,
          z: p.z,
          heading: p.heading,
          vx: p.vx,
          vy: p.vy,
          vz: p.vz,
          fwdSpeed: p.fwdSpeed,
          nitro: p.nitro,
          progress: world.race!.cars.get(world.player)!.progress,
        };
      };

      const initialPose = snapshotCar();

      const runOneLap = (dirtyAfterStart: boolean) => {
        const sectors: GameEvents['timeTrialSector'][] = [];
        const laps: GameEvents['timeTrialLap'][] = [];
        const unsubS = bus.on('timeTrialSector', (e) => sectors.push(e));
        const unsubL = bus.on('timeTrialLap', (e) => laps.push(e));
        try {
          const state = getTimeTrialState(world)!;
          let lap1StartTime: number | null = null;
          let dirtied = false;
          for (let i = 0; i < seconds(120) && laps.length < 1; i++) {
            stepWorld(world, systems, DT);
            if (lap1StartTime === null && state.phase === 'running') {
              lap1StartTime = state.currentLapStartTime;
            }
            if (dirtyAfterStart && !dirtied && state.phase === 'running') {
              bus.emit('carReset', { car: world.player });
              dirtied = true;
            }
          }
          return {
            lap1StartTime,
            sectors,
            lap: laps[0],
            endPose: snapshotCar(),
            modeState: { ...getTimeTrialState(world)! } as TimeTrialState,
          };
        } finally {
          unsubS();
          unsubL();
        }
      };

      // Run 1: clean Lap 1 + mutate dirty + finish session before restarting.
      const run1 = runOneLap(false);
      expect(run1.lap).toBeDefined();
      expect(run1.sectors).toHaveLength(3);
      bus.emit('carReset', { car: world.player });
      finishTimeTrialSession(world);
      expect(getTimeTrialState(world)!.dirty).toBe(true);
      expect(getTimeTrialState(world)!.sessionFinished).toBe(true);

      // Restart must snap straight back to the identical rolling-start pose & clean runup state.
      restartRace(world);
      expect(snapshotCar()).toEqual(initialPose);
      const resetState = getTimeTrialState(world)!;
      expect(resetState.phase).toBe('runup');
      expect(resetState.lapIndex).toBe(1);
      expect(resetState.currentLapStartTime).toBeNull();
      expect(resetState.currentLapElapsed).toBe(0);
      expect(resetState.currentSector).toBe(0);
      expect(resetState.currentSectorTimes).toEqual([null, null, null]);
      expect(resetState.dirty).toBe(false);
      expect(resetState.laps).toEqual([]);
      expect(resetState.sessionBestLap).toBeNull();
      expect(resetState.sessionBestSectors).toEqual([null, null, null]);
      expect(resetState.theoreticalBest).toBeNull();
      expect(resetState.sessionFinished).toBe(false);

      // Run 2: must match Run 1 bit-for-bit!
      const run2 = runOneLap(false);
      expect(run2.lap1StartTime).toBe(run1.lap1StartTime);
      expect(run2.sectors).toEqual(run1.sectors);
      expect(run2.lap).toEqual(run1.lap);
      expect(run2.endPose).toEqual(run1.endPose);
    } finally {
      world.physics.free();
    }
  });
});

describe('Time Trial edge-case regressions', () => {
  it('keeps raceSystem lapComplete aligned with timeTrialLap when initialized at non-zero world.time', () => {
    const setup = defaultRaceSetup({ trackId: 'test', mode: 'time-trial', autopilot: true, seed: 55 });
    const world = buildRaceWorld(setup);
    world.time = 12.5;
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, {
      mode: setup.mode,
      laps: setup.laps,
    });
    try {
      const raceLaps: GameEvents['lapComplete'][] = [];
      const ttLaps: GameEvents['timeTrialLap'][] = [];
      bus.on('lapComplete', (e) => raceLaps.push(e));
      bus.on('timeTrialLap', (e) => ttLaps.push(e));

      for (let i = 0; i < seconds(80) && ttLaps.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(ttLaps).toHaveLength(1);
      expect(raceLaps).toHaveLength(1);
      expect(raceLaps[0].lapTime).toBeCloseTo(ttLaps[0].lapTime, 9);
    } finally {
      world.physics.free();
    }
  });

  it('sanitizes non-finite TIME_TRIAL config values and preserves all splits when sectorCount !== 3', () => {
    TIME_TRIAL.rollingLeadInMeters = Number.NaN;
    TIME_TRIAL.rollingSpeedRatio = Number.NaN;
    TIME_TRIAL.sectorCount = 4;
    const { world, bus, systems } = createTimeTrialRig('test', { autopilot: true, seed: 88 });
    try {
      const p = world.player.phys;
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
      expect(Number.isFinite(p.fwdSpeed)).toBe(true);
      expect(p.fwdSpeed).toBeGreaterThan(0);

      const laps: GameEvents['timeTrialLap'][] = [];
      bus.on('timeTrialLap', (e) => laps.push(e));
      for (let i = 0; i < seconds(80) && laps.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(laps).toHaveLength(1);
      expect(laps[0].sectors).toHaveLength(4);
      const sum = laps[0].sectors.reduce((acc, v) => acc + v, 0);
      expect(sum).toBeCloseTo(laps[0].lapTime, 9);
    } finally {
      world.physics.free();
    }
  });

  it('flushes a lap completed on the same step finishTimeTrialSession is triggered', () => {
    const { world, bus, systems } = createTimeTrialRig('test', { autopilot: true, seed: 99 });
    try {
      const state = getTimeTrialState(world)!;
      const L = world.track.length;
      const ttLaps: GameEvents['timeTrialLap'][] = [];
      bus.on('timeTrialLap', (e) => ttLaps.push(e));

      // Step until within ~1 step of finishing Lap 1.
      for (let i = 0; i < seconds(80); i++) {
        stepWorld(world, systems, DT);
        const progress = world.race!.cars.get(world.player)!.progress;
        if (state.phase === 'running' && progress >= L - world.player.phys.fwdSpeed * DT * 0.8) {
          finishTimeTrialSession(world);
          stepWorld(world, systems, DT);
          break;
        }
      }
      expect(world.race?.phase).toBe('finished');
      const raceLapCount = world.race!.results![0].lapTimes.length;
      expect(raceLapCount).toBe(1);
      expect(state.laps).toHaveLength(raceLapCount);
      expect(ttLaps).toHaveLength(raceLapCount);
    } finally {
      world.physics.free();
    }
  });
});
