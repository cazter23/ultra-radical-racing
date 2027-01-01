// Tests for Phase 2 Node-safe 20 Hz ghost engine, urr.ghosts.v1 persistence,
// and live Time Trial session-best / PB ghost integration & restart determinism.
import { beforeAll, describe, expect, it } from 'vitest';
import { EventBus, type GameEvents } from '../src/game/events';
import {
  GHOST_FLAG_BRAKE,
  GHOST_FLAG_DRIFT,
  GHOST_FLAG_NITRO,
  GhostPlayback,
  GhostRecorder,
  createGhostPose,
  decodeGhostPayload,
  encodeGhostPayload,
  type GhostRecording,
  type GhostSample,
} from '../src/game/ghost';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { getTimeTrialState } from '../src/game/systems/timeTrial';
import { emptyInput } from '../src/input/Keyboard';
import type { StorageAdapter } from '../src/meta/garage';
import {
  GHOST_STORE_KEY,
  MAX_STORED_GHOSTS,
  clearAllGhosts,
  deleteGhost,
  loadAllGhosts,
  loadGhost,
  saveGhost,
} from '../src/meta/ghostStore';
import { initPhysics } from '../src/physics/rapier';
import { DT } from './harness';

beforeAll(async () => {
  await initPhysics();
});

const seconds = (s: number) => Math.round(s / DT);

function angleDiff(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

function makeSyntheticLap(opts: {
  trackLength?: number;
  startS?: number;
  lapTime?: number;
  sampleHz?: number;
  trackId?: string;
  classId?: 'street' | 'tuner' | 'super';
  carId?: string;
} = {}): { samples: GhostSample[]; recording: GhostRecording } {
  const L = opts.trackLength ?? 2650;
  const startS = opts.startS ?? 120;
  const lapTime = opts.lapTime ?? 60;
  const sampleHz = opts.sampleHz ?? 20;
  const recorder = new GhostRecorder(L, sampleHz);
  const samples: GhostSample[] = [];
  const totalSteps = Math.round(lapTime * sampleHz);

  for (let i = 0; i <= totalSteps; i++) {
    const t = i === totalSteps ? lapTime : i / sampleHz;
    const u = t / lapTime;
    const theta = u * Math.PI * 2;
    const s = (startS + u * L) % L;
    const sample: GhostSample = {
      t,
      s,
      x: Math.cos(theta) * 420 + Math.sin(theta * 3) * 35,
      y: Math.sin(theta * 2) * 18,
      z: Math.sin(theta) * 420 + Math.cos(theta * 2) * 28,
      heading: Math.atan2(Math.sin(theta + Math.PI * 0.5), Math.cos(theta + Math.PI * 0.5)),
      pitch: Math.sin(theta * 2) * 0.14,
      roll: Math.cos(theta * 4) * 0.04,
      flags: (i % 5 === 0 ? GHOST_FLAG_DRIFT : 0)
        | (i % 7 === 0 ? GHOST_FLAG_NITRO : 0)
        | (i % 11 === 0 ? GHOST_FLAG_BRAKE : 0),
    };
    samples.push(sample);
    if (i === 0) recorder.beginLap(sample, sampleHz);
    else if (i < totalSteps) recorder.recordSample(sample);
  }

  const recording = recorder.finishLap({
    trackId: opts.trackId ?? 'c1-shinkai-bay',
    classId: opts.classId ?? 'street',
    carId: opts.carId ?? 'shinkai-rs',
    slots: { engine: 'engine:pro', paint: 'paint:bay-blue' },
    lapTime,
    sectors: [lapTime / 3, lapTime / 3, lapTime / 3],
  }, samples[samples.length - 1])!;

  return { samples, recording };
}

function memoryStorage() {
  const map = new Map<string, string>();
  const store: StorageAdapter = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
  return { map, store };
}

describe('Ghost binary quantization codec & playback', () => {
  it('round-trips a 60s 20 Hz lap within <5 cm position and <0.01 rad angle accuracy in a compact payload', () => {
    const { samples, recording } = makeSyntheticLap({ lapTime: 60, sampleHz: 20, trackLength: 2650 });
    expect(recording.sampleHz).toBe(20);
    // 1201 samples × 16 bytes + 28 header ≈ 19.2 KB raw -> ~25.7 KB base64 (< 28 KB).
    expect(recording.payload.length).toBeLessThan(28_000);

    const decoded = decodeGhostPayload(recording.payload)!;
    expect(decoded).not.toBeNull();
    expect(decoded.samples).toHaveLength(samples.length);
    expect(decoded.sampleHz).toBe(20);
    expect(decoded.trackLength).toBeCloseTo(2650, 2);

    let maxPosErr = 0;
    let maxHeadingErr = 0;
    let maxPitchErr = 0;
    let maxRollErr = 0;

    for (let i = 0; i < samples.length; i++) {
      const src = samples[i];
      const dst = decoded.samples[i];
      expect(dst.t).toBeCloseTo(src.t, 2);
      maxPosErr = Math.max(
        maxPosErr,
        Math.abs(dst.x - src.x),
        Math.abs(dst.y - src.y),
        Math.abs(dst.z - src.z),
      );
      maxHeadingErr = Math.max(maxHeadingErr, angleDiff(dst.heading, src.heading));
      maxPitchErr = Math.max(maxPitchErr, Math.abs(dst.pitch - src.pitch));
      maxRollErr = Math.max(maxRollErr, Math.abs(dst.roll - src.roll));
      expect(dst.flags).toBe(src.flags);
    }

    expect(maxPosErr).toBeLessThan(0.05);
    expect(maxHeadingErr).toBeLessThan(0.001);
    expect(maxPitchErr).toBeLessThan(0.01);
    expect(maxRollErr).toBeLessThan(0.01);

    // Corrupt payloads decode safely to null.
    expect(decodeGhostPayload('')).toBeNull();
    expect(decodeGhostPayload('not-valid-base64!!!')).toBeNull();
    expect(decodeGhostPayload('AAAA')).toBeNull();
  });

  it('interpolates smoothly across the ±π heading wrap boundary', () => {
    const samples: GhostSample[] = [
      { t: 0, s: 100, x: 0, y: 0, z: 0, heading: Math.PI - 0.1, pitch: 0, roll: 0, flags: 0 },
      { t: 1, s: 150, x: 10, y: 2, z: 50, heading: -Math.PI + 0.1, pitch: 0.1, roll: -0.04, flags: GHOST_FLAG_NITRO },
    ];
    const recording: GhostRecording = {
      version: 1,
      trackId: 'test',
      classId: 'street',
      carId: 'shinkai-rs',
      slots: {},
      lapTime: 1,
      sectors: [0.3, 0.3, 0.4],
      sampleHz: 20,
      payload: encodeGhostPayload(samples, 1500, 20),
    };
    const playback = new GhostPlayback(recording);
    const out = createGhostPose();

    expect(playback.sampleAtTime(0.5, out)).toBe(true);
    // Midpoint between (+π - 0.1) and (-π + 0.1) must be ±π, NOT 0!
    expect(angleDiff(out.heading, Math.PI)).toBeLessThan(0.01);
    expect(out.x).toBeCloseTo(5, 1);
    expect(out.y).toBeCloseTo(1, 1);
    expect(out.z).toBeCloseTo(25, 1);
    expect(out.flags).toBe(GHOST_FLAG_NITRO);

    // Clamping outside [0, lapTime] stays finite and safe.
    expect(playback.sampleAtTime(-1, out)).toBe(true);
    expect(out.t).toBe(0);
    expect(playback.sampleAtTime(99, out)).toBe(true);
    expect(out.t).toBe(1);
  });

  it('computes signed deltaAtProgress across startS wrap-around and start-line jitter', () => {
    const L = 2650;
    const startS = 120;
    const { recording } = makeSyntheticLap({ trackLength: L, startS, lapTime: 50, sampleHz: 20 });
    const playback = new GhostPlayback(recording);

    // Halfway around the lap (dist = L/2 -> wrappedS = (120 + 1325) % 2650 = 1445), ghost time = 25s.
    const halfS = (startS + L * 0.5) % L;
    expect(playback.deltaAtProgress(halfS, 24.2)).toBeCloseTo(-0.8, 1); // ahead = negative
    expect(playback.deltaAtProgress(halfS, 25.0)).toBeCloseTo(0, 1);
    expect(playback.deltaAtProgress(halfS, 25.7)).toBeCloseTo(0.7, 1); // behind = positive

    // Past the s=0 wrap-around point (e.g. 90% of lap -> dist = 2385 -> wrappedS = 2505; 98% -> dist = 2597 -> wrappedS = 67).
    const lateS = (startS + L * 0.98) % L;
    expect(lateS).toBeLessThan(startS);
    expect(playback.deltaAtProgress(lateS, 48.0)).toBeCloseTo(-1.0, 1);

    // Tiny negative jitter just behind startS at t=0.05s must clamp to dist=0 (not wrap to ~50s ahead).
    const jitterS = (startS - 0.5 + L) % L;
    expect(playback.deltaAtProgress(jitterS, 0.05)).toBeCloseTo(0.05, 1);
  });
});

describe('Ghost persistence (urr.ghosts.v1)', () => {
  it('saves, loads, overwrites, deletes, caps at 24 boards, and degrades safely on corrupt/quota storage', () => {
    const { map, store } = memoryStorage();
    const { recording: g1 } = makeSyntheticLap({ trackId: 'c1-shinkai-bay', classId: 'street', lapTime: 42.1 });
    const { recording: g1Fast } = makeSyntheticLap({ trackId: 'c1-shinkai-bay', classId: 'street', lapTime: 40.3 });

    expect(loadGhost('c1-shinkai-bay', 'street', store)).toBeNull();
    expect(saveGhost(g1, store)).toBe(true);
    expect(loadGhost('c1-shinkai-bay', 'street', store)?.lapTime).toBe(42.1);

    // Replaces existing board ghost cleanly.
    expect(saveGhost(g1Fast, store)).toBe(true);
    expect(loadGhost('c1-shinkai-bay', 'street', store)?.lapTime).toBe(40.3);
    expect(Object.keys(loadAllGhosts(store))).toHaveLength(1);

    // Delete single entry.
    expect(deleteGhost('c1-shinkai-bay', 'street', store)).toBe(true);
    expect(loadGhost('c1-shinkai-bay', 'street', store)).toBeNull();

    // Enforces MAX_STORED_GHOSTS = 24 cap.
    const classes: ('street' | 'tuner' | 'super')[] = ['street', 'tuner', 'super'];
    for (let t = 0; t < 10; t++) {
      for (const cls of classes) {
        const { recording } = makeSyntheticLap({
          trackId: `circuit-${t}`,
          classId: cls,
          lapTime: 40 + t,
          sampleHz: 10,
        });
        expect(saveGhost(recording, store)).toBe(true);
      }
    }
    expect(Object.keys(loadAllGhosts(store)).length).toBeLessThanOrEqual(MAX_STORED_GHOSTS);

    // clearAllGhosts wipes the store cleanly.
    clearAllGhosts(store);
    expect(map.has(GHOST_STORE_KEY)).toBe(false);
    expect(Object.keys(loadAllGhosts(store))).toHaveLength(0);

    // Corrupt storage falls back to empty without throwing.
    map.set(GHOST_STORE_KEY, '{corrupt-json');
    expect(loadAllGhosts(store)).toEqual({});
    map.set(GHOST_STORE_KEY, JSON.stringify({
      version: 1,
      entries: {
        bad: { version: 1, trackId: 'c1-shinkai-bay', classId: 'street', carId: 'shinkai-rs', lapTime: 40, sectors: [13, 13, 14], sampleHz: 20, payload: 'corrupt!' },
      },
    }));
    expect(loadGhost('c1-shinkai-bay', 'street', store)).toBeNull();

    // Quota error returns false without throwing.
    const quotaStore: StorageAdapter = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    expect(saveGhost(g1, quotaStore)).toBe(false);

    // Prototype keys in ghost slots must be stripped cleanly without throwing.
    const protoGhost: GhostRecording = {
      ...g1,
      slots: { engine: 'engine:pro', toString: 'bad', constructor: 'bad' },
    };
    expect(saveGhost(protoGhost, store)).toBe(true);
    expect(loadGhost('c1-shinkai-bay', 'street', store)?.slots).toEqual({ engine: 'engine:pro' });

    // Non-finite sampleHz falls back to 20 Hz cleanly instead of encoding unreadable 0 Hz payloads.
    const badHzPayload = encodeGhostPayload([
      { t: 0, s: 0, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, flags: 0 },
      { t: 1, s: 50, x: 10, y: 0, z: 50, heading: 0, pitch: 0, roll: 0, flags: 0 },
    ], 1000, Number.NaN);
    const decodedBadHz = decodeGhostPayload(badHzPayload);
    expect(decodedBadHz?.sampleHz).toBe(20);
    const playback = new GhostPlayback({ ...g1, payload: badHzPayload });
    expect(playback.sampleAtTime(Number.NaN, createGhostPose())).toBe(false);
    expect(playback.deltaAtProgress(Number.NaN, 5)).toBe(0);
  });
});

describe('Time Trial live ghost integration & restart determinism', () => {
  it('promotes Lap 1 clean ghost to activeGhost on Lap 2, ignores dirty laps, and resets deterministically on restartRace', () => {
    const setup = defaultRaceSetup({
      trackId: 'test',
      mode: 'time-trial',
      autopilot: true,
      seed: 123,
    });
    const world = buildRaceWorld(setup);
    try {
      const bus = new EventBus<GameEvents>();
      const lapEvents: GameEvents['timeTrialLap'][] = [];
      bus.on('timeTrialLap', (e) => lapEvents.push(e));

      const systems = createStepSystems(world, bus, emptyInput, {
        mode: setup.mode,
        laps: setup.laps,
        modeConfig: { carId: 'shinkai-rs', slots: { engine: 'engine:street' } },
      });

      const state = getTimeTrialState(world)!;
      expect(state.activeGhost).toBeNull();
      expect(state.latestCleanGhost).toBeNull();
      expect(state.liveDelta).toBeNull();

      // Run through Lap 1 (clean).
      for (let i = 0; i < seconds(90) && lapEvents.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(lapEvents).toHaveLength(1);
      const lap1Ghost = state.latestCleanGhost!;
      expect(lap1Ghost).not.toBeNull();
      expect(lap1Ghost.trackId).toBe('test');
      expect(lap1Ghost.carId).toBe('shinkai-rs');
      expect(lap1Ghost.lapTime).toBe(lapEvents[0].lapTime);
      // Promoted to activeGhost automatically for Lap 2+!
      expect(state.activeGhost).toBe(lap1Ghost);

      // Sample pose on Lap 2 and confirm liveDelta is active and finite.
      const pose = createGhostPose();
      expect(state.sampleGhostAt(lap1Ghost.lapTime * 0.5, pose)).toBe(true);
      expect(Number.isFinite(pose.x)).toBe(true);

      for (let i = 0; i < seconds(3); i++) stepWorld(world, systems, DT);
      expect(state.liveDelta).not.toBeNull();
      expect(Number.isFinite(state.liveDelta!)).toBe(true);

      // Trigger carReset on Lap 2 -> dirty lap must NOT overwrite latestCleanGhost or activeGhost.
      bus.emit('carReset', { car: world.player });
      for (let i = 0; i < seconds(90) && lapEvents.length < 2; i++) {
        stepWorld(world, systems, DT);
      }
      expect(lapEvents).toHaveLength(2);
      expect(lapEvents[1].dirty).toBe(true);
      expect(state.latestCleanGhost).toBe(lap1Ghost);
      expect(state.activeGhost).toBe(lap1Ghost);

      // restartRace clears session-recorded ghosts & restores initial state cleanly.
      restartRace(world);
      const afterRestart = getTimeTrialState(world)!;
      expect(afterRestart.activeGhost).toBeNull();
      expect(afterRestart.latestCleanGhost).toBeNull();
      expect(afterRestart.liveDelta).toBeNull();
      expect(afterRestart.sampleGhostAt(5, pose)).toBe(false);

      // Re-running Lap 1 produces an identical ghost payload & lap time.
      lapEvents.length = 0;
      for (let i = 0; i < seconds(90) && lapEvents.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(afterRestart.latestCleanGhost?.lapTime).toBe(lap1Ghost.lapTime);
      expect(afterRestart.latestCleanGhost?.payload).toBe(lap1Ghost.payload);
    } finally {
      world.physics.free();
    }
  });

  it('loads an initial pbGhost from modeConfig and live-swaps when beaten cleanly', () => {
    const setup = defaultRaceSetup({
      trackId: 'test',
      mode: 'time-trial',
      autopilot: true,
      seed: 123,
    });
    const world = buildRaceWorld(setup);
    try {
      const { recording: slowPb } = makeSyntheticLap({
        trackId: 'test',
        trackLength: world.track.length,
        startS: world.track.startS,
        lapTime: 120, // slow PB easily beaten by autopilot
        sampleHz: 20,
      });
      const bus = new EventBus<GameEvents>();
      const lapEvents: GameEvents['timeTrialLap'][] = [];
      bus.on('timeTrialLap', (e) => lapEvents.push(e));

      const systems = createStepSystems(world, bus, emptyInput, {
        mode: setup.mode,
        laps: setup.laps,
        modeConfig: { pbGhost: slowPb },
      });

      const state = getTimeTrialState(world)!;
      expect(state.activeGhost).toBe(slowPb);

      // Drive into Lap 1: liveDelta should be negative (way ahead of slow 120s PB!).
      for (let i = 0; i < seconds(10); i++) stepWorld(world, systems, DT);
      expect(state.phase).toBe('running');
      expect(state.liveDelta!).toBeLessThan(0);

      // Complete Lap 1 faster than 120s -> live-swaps activeGhost to the new PB!
      for (let i = 0; i < seconds(90) && lapEvents.length < 1; i++) {
        stepWorld(world, systems, DT);
      }
      expect(state.activeGhost).not.toBe(slowPb);
      expect(state.activeGhost?.lapTime).toBeLessThan(slowPb.lapTime);

      // restartRace restores the initial pbGhost passed in modeConfig!
      restartRace(world);
      expect(getTimeTrialState(world)!.activeGhost).toBe(slowPb);
    } finally {
      world.physics.free();
    }
  });

  it('rejects initial pbGhost recordings whose trackId, classId, or trackLength do not match the session', () => {
    const setup = defaultRaceSetup({
      trackId: 'test',
      mode: 'time-trial',
      autopilot: true,
      seed: 123,
    });
    const world = buildRaceWorld(setup);
    try {
      const L = world.track.length;
      const wrongTrack = makeSyntheticLap({ trackId: 'c1-shinkai-bay', classId: 'street', trackLength: L }).recording;
      const wrongClass = makeSyntheticLap({ trackId: 'test', classId: 'super', trackLength: L }).recording;
      const wrongLength = makeSyntheticLap({ trackId: 'test', classId: 'street', trackLength: L * 0.5 }).recording;

      for (const badGhost of [wrongTrack, wrongClass, wrongLength]) {
        const bus = new EventBus<GameEvents>();
        const systems = createStepSystems(world, bus, emptyInput, {
          mode: setup.mode,
          laps: setup.laps,
          modeConfig: { pbGhost: badGhost },
        });
        expect(getTimeTrialState(world)!.activeGhost).toBeNull();
        for (const s of systems) s.dispose?.();
      }
    } finally {
      world.physics.free();
    }
  });
});
