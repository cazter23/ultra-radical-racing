// Fixed-step Time Trial system: rolling flying start, 50% nitro reset per crossing,
// 3-sector splits, `carReset` dirty-lap invalidation, 20 Hz live ghost recording/playback,
// and deterministic restart hooks. Node-safe: no DOM, no Three.js.
import { getCar, type CarClassId } from '../../car/cars';
import { trackDefForRoute } from '../../tracks/registry';
import type { GameBus } from '../events';
import {
  createGhostPlayback,
  extractCarGhostSample,
  GhostRecorder,
  type GhostPlayback,
  type GhostPose,
  type GhostRecording,
} from '../ghost';
import type { StepRaceOptions } from '../stepSystems';
import type { System } from '../system';
import { TIME_TRIAL } from '../timeTrialConfig';
import type { World } from '../world';
import { setRaceLapStartTime, syncRaceTrackers } from './race';

const EPS = 1e-9;

export type TimeTrialPhase = 'runup' | 'running';

export interface TimeTrialLapRecord {
  readonly lap: number;
  readonly time: number;
  readonly sectors: readonly number[];
  readonly dirty: boolean;
}

export interface TimeTrialState {
  readonly kind: 'time-trial';
  phase: TimeTrialPhase;
  /** 1-based current lap index (1 during run-up and Lap 1, 2 during Lap 2, etc.). */
  lapIndex: number;
  /** Sim timestamp when the active flying lap crossed `startS`, or null during run-up. */
  currentLapStartTime: number | null;
  /** Elapsed time on the active flying lap (s); 0 during run-up. */
  currentLapElapsed: number;
  /** Active 0-based sector index (`0 | 1 | 2` for 3 sectors). */
  currentSector: number;
  /** Completed sector split times for the active lap (null for sectors not yet crossed). */
  currentSectorTimes: (number | null)[];
  /** True if `carReset` occurred while running on the current lap; clears on next start/finish crossing. */
  dirty: boolean;
  /** Completed laps in this session, in chronological order. */
  laps: TimeTrialLapRecord[];
  /** Fastest clean lap completed in this session, or null if none yet. */
  sessionBestLap: TimeTrialLapRecord | null;
  /** Fastest clean split for each sector in this session. */
  sessionBestSectors: [number | null, number | null, number | null];
  /** Sum of `sessionBestSectors` once all sectors have a clean best, else null. */
  theoreticalBest: number | null;
  /** Live signed delta (s) vs active ghost at current progress (<0 ahead, >0 behind), or null. */
  liveDelta: number | null;
  /** Currently active reference ghost (initial PB ghost or promoted session best), or null. */
  activeGhost: GhostRecording | null;
  /** Most recently finalized clean lap ghost recording from this session, or null. */
  latestCleanGhost: GhostRecording | null;
  /** Samples the active ghost's interpolated pose at `lapElapsed` (s) into `outPose`. */
  sampleGhostAt(lapElapsed: number, outPose: GhostPose): boolean;
  /** Set true via `finishTimeTrialSession(world)` when the player ends the session. */
  sessionFinished: boolean;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function computeTheoreticalBest(
  bestSectors: readonly (number | null)[],
  sectorCount: number,
): number | null {
  let sum = 0;
  for (let i = 0; i < sectorCount; i++) {
    const best = bestSectors[i];
    if (best === null || best === undefined) return null;
    sum += best;
  }
  return sum;
}

function resolveGhostMetadata(world: World, opts?: StepRaceOptions): {
  trackId: string;
  carId: string;
  classId: CarClassId;
  slots: Record<string, string>;
  initialPbGhost: GhostRecording | null;
} {
  const cfg = opts?.modeConfig;
  const trackId = typeof cfg?.trackId === 'string' && cfg.trackId.length > 0
    ? cfg.trackId
    : (trackDefForRoute(world.track)?.id ?? 'unknown');
  const playerDefId = (world.player as { definition?: { id?: string } }).definition?.id;
  const carId = typeof cfg?.carId === 'string' && cfg.carId.length > 0
    ? cfg.carId
    : (playerDefId ?? 'shinkai-rs');
  const car = getCar(carId);
  const rawClass = cfg?.classId;
  const classId: CarClassId = rawClass === 'street' || rawClass === 'tuner' || rawClass === 'super'
    ? rawClass
    : car.class;
  const slots: Record<string, string> = {};
  if (cfg?.slots && typeof cfg.slots === 'object' && !Array.isArray(cfg.slots)) {
    for (const [k, v] of Object.entries(cfg.slots as Record<string, unknown>)) {
      if (typeof v === 'string') slots[k] = v;
    }
  }
  const candidate = cfg?.pbGhost as GhostRecording | null | undefined;
  const validPlayback = createGhostPlayback(candidate);
  const lengthTolerance = Math.max(5, world.track.length * 0.05);
  const matchesBoard = Boolean(
    validPlayback
    && candidate
    && candidate.trackId === trackId
    && candidate.classId === classId
    && Math.abs(validPlayback.trackLength - world.track.length) <= lengthTolerance,
  );
  const initialPbGhost = matchesBoard && candidate ? candidate : null;
  return { trackId, carId: car.id, classId, slots, initialPbGhost };
}

function createInitialTimeTrialState(
  sectorCount: number,
  initialGhost: GhostRecording | null,
  sampleGhostAt: (lapElapsed: number, outPose: GhostPose) => boolean,
): TimeTrialState {
  const bestSectors = Array<number | null>(sectorCount).fill(null) as [
    number | null,
    number | null,
    number | null,
  ];
  return {
    kind: 'time-trial',
    phase: 'runup',
    lapIndex: 1,
    currentLapStartTime: null,
    currentLapElapsed: 0,
    currentSector: 0,
    currentSectorTimes: Array<number | null>(sectorCount).fill(null),
    dirty: false,
    laps: [],
    sessionBestLap: null,
    sessionBestSectors: bestSectors,
    theoreticalBest: null,
    liveDelta: null,
    activeGhost: initialGhost,
    latestCleanGhost: null,
    sampleGhostAt,
    sessionFinished: false,
  };
}

function placePlayerRollingStart(world: World): void {
  const player = world.player;
  const L = world.track.length;
  const rawLeadIn = Number.isFinite(TIME_TRIAL.rollingLeadInMeters) && TIME_TRIAL.rollingLeadInMeters > 0
    ? TIME_TRIAL.rollingLeadInMeters
    : 90;
  const leadIn = Math.max(1, Math.min(rawLeadIn, L * 0.25));
  const spawnS = world.track.wrapS(world.track.startS - leadIn);
  const rawRatio = Number.isFinite(TIME_TRIAL.rollingSpeedRatio) && TIME_TRIAL.rollingSpeedRatio >= 0
    ? TIME_TRIAL.rollingSpeedRatio
    : 0.78;
  const rollingSpeed = Math.max(0, player.phys.stats.maxSpeed * rawRatio);
  player.phys.placeAtSpeed(spawnS, 0, rollingSpeed);
  player.phys.nitro = clamp01(TIME_TRIAL.lapStartNitro);
  syncRaceTrackers(world);
}

/** Reads the typed `TimeTrialState` from `world.modeState` when Time Trial is active. */
export function getTimeTrialState(world: World): TimeTrialState | null {
  const s = world.modeState;
  if (!s || typeof s !== 'object' || (s as Partial<TimeTrialState>).kind !== 'time-trial') {
    return null;
  }
  return s as TimeTrialState;
}

/** Marks the active Time Trial session finished so `raceSystem` emits `raceFinish` on the next step. */
export function finishTimeTrialSession(world: World): boolean {
  const state = getTimeTrialState(world);
  if (!state || state.sessionFinished) return false;
  state.sessionFinished = true;
  return true;
}

/**
 * Fixed-step mode system for solo Time Trial hotlapping.
 * Places `world.player` at a rolling flying start behind `world.track.startS`, syncs `raceSystem`
 * trackers so crossing `startS` begins Lap 1 cleanly, tracks equal-distance sectors, resets nitro
 * to `TIME_TRIAL.lapStartNitro` on every start/finish crossing, flags dirty laps on `carReset`,
 * and drives 20 Hz ghost recording, live delta calculation, and session-best ghost promotion.
 */
export function timeTrialSystem(
  world: World,
  bus: GameBus,
  opts?: StepRaceOptions,
): System {
  const L = world.track.length;
  const meta = resolveGhostMetadata(world, opts);
  const recorder = new GhostRecorder(L, TIME_TRIAL.ghostSampleHz);

  let sectorCount = 3;
  let completedLaps = 0;
  let currentSectorStartTime = 0;
  let prevProgress = 0;
  let finishedHandled = false;
  let activePlayback: GhostPlayback | null = null;
  let state!: TimeTrialState;

  const sampleGhostAt = (lapElapsed: number, outPose: GhostPose): boolean =>
    activePlayback ? activePlayback.sampleAtTime(lapElapsed, outPose) : false;

  function beginGhostLap(): void {
    const p = world.player.phys;
    const sample = extractCarGhostSample(0, p, world.inputs.get(world.player), world.track.wrapS(p.s));
    recorder.beginLap(sample, TIME_TRIAL.ghostSampleHz);
  }

  function reset(): void {
    sectorCount = Number.isFinite(TIME_TRIAL.sectorCount)
      ? Math.max(1, Math.round(TIME_TRIAL.sectorCount))
      : 3;
    completedLaps = 0;
    currentSectorStartTime = 0;
    finishedHandled = false;
    recorder.discard();
    placePlayerRollingStart(world);
    activePlayback = createGhostPlayback(meta.initialPbGhost);
    state = createInitialTimeTrialState(sectorCount, activePlayback?.recording ?? null, sampleGhostAt);
    world.modeState = state;
    prevProgress = world.race?.cars.get(world.player)?.progress ?? 0;
  }

  function recordSector(sectorIndex: number, crossTime: number): void {
    const sectorTime = crossTime - currentSectorStartTime;
    const prevBest = state.sessionBestSectors[sectorIndex] ?? null;
    const delta = prevBest !== null ? sectorTime - prevBest : null;
    const isBest = !state.dirty && (prevBest === null || sectorTime < prevBest);

    if (isBest) {
      state.sessionBestSectors[sectorIndex] = sectorTime;
      state.theoreticalBest = computeTheoreticalBest(state.sessionBestSectors, sectorCount);
    }
    state.currentSectorTimes[sectorIndex] = sectorTime;
    currentSectorStartTime = crossTime;
    bus.emit('timeTrialSector', { sectorIndex, sectorTime, delta, isBest, dirty: state.dirty });
  }

  function completeLap(crossTime: number): void {
    const lapTime = crossTime - (state.currentLapStartTime ?? 0);
    const sectors = Array.from(
      { length: sectorCount },
      (_, i) => state.currentSectorTimes[i] ?? 0,
    );
    const dirty = state.dirty;
    const isSessionBest = !dirty && (state.sessionBestLap === null || lapTime < state.sessionBestLap.time);
    const record: TimeTrialLapRecord = { lap: state.lapIndex, time: lapTime, sectors, dirty };
    state.laps.push(record);
    if (isSessionBest) state.sessionBestLap = record;

    if (!dirty) {
      const p = world.player.phys;
      const finalSample = extractCarGhostSample(lapTime, p, world.inputs.get(world.player), world.track.wrapS(p.s));
      const ghostSectors: [number, number, number] = [
        sectors[0] ?? 0,
        sectors[1] ?? 0,
        sectors[2] ?? 0,
      ];
      const ghost = recorder.finishLap({
        trackId: meta.trackId,
        classId: meta.classId,
        carId: meta.carId,
        slots: meta.slots,
        lapTime,
        sectors: ghostSectors,
      }, finalSample);
      if (ghost) {
        state.latestCleanGhost = ghost;
        if (!state.activeGhost || ghost.lapTime < state.activeGhost.lapTime) {
          const playback = createGhostPlayback(ghost);
          if (playback) {
            activePlayback = playback;
            state.activeGhost = ghost;
          }
        }
      }
    } else {
      recorder.discard();
    }

    bus.emit('timeTrialLap', {
      lap: record.lap,
      lapTime: record.time,
      sectors: record.sectors,
      dirty: record.dirty,
      isSessionBest,
    });

    completedLaps++;
    state.lapIndex = completedLaps + 1;
    state.currentLapStartTime = crossTime;
    currentSectorStartTime = crossTime;
    state.currentSector = 0;
    state.currentSectorTimes = Array<number | null>(sectorCount).fill(null);
    state.dirty = false;
    world.player.phys.nitro = clamp01(TIME_TRIAL.lapStartNitro);
    beginGhostLap();
  }

  const unsubReset = bus.on('carReset', ({ car }) => {
    if (car === world.player && world.race?.phase !== 'finished' && state.phase === 'running') {
      state.dirty = true;
      recorder.discard();
    }
  });

  reset();
  world.resetHooks.push(reset);

  return {
    step(dt) {
      const race = world.race;
      if (!race) return;
      const finishedNow = race.phase === 'finished';
      if (finishedNow && finishedHandled) return;
      const carState = race.cars.get(world.player);
      if (!carState) return;

      const progress = carState.progress;
      const ds = progress - prevProgress;
      const now = world.time + dt;

      if (state.phase === 'runup') {
        if (progress < 0) {
          state.currentLapElapsed = 0;
          state.liveDelta = null;
          prevProgress = progress;
          if (finishedNow) finishedHandled = true;
          return;
        }
        const frac = ds > EPS ? Math.min(1, Math.max(0, (0 - prevProgress) / ds)) : 1;
        const crossTime = world.time + dt * frac;
        const raceCrossTime = race.elapsed - dt + dt * frac;
        state.phase = 'running';
        state.lapIndex = 1;
        state.currentLapStartTime = crossTime;
        currentSectorStartTime = crossTime;
        state.currentSector = 0;
        state.currentSectorTimes = Array<number | null>(sectorCount).fill(null);
        state.dirty = false;
        world.player.phys.nitro = clamp01(TIME_TRIAL.lapStartNitro);
        setRaceLapStartTime(world, world.player, raceCrossTime);
        beginGhostLap();
      }

      while (true) {
        const isFinalSector = state.currentSector >= sectorCount - 1;
        const target = isFinalSector
          ? (completedLaps + 1) * L
          : completedLaps * L + ((state.currentSector + 1) / sectorCount) * L;
        if (progress < target) break;

        const frac = ds > EPS ? Math.min(1, Math.max(0, (target - prevProgress) / ds)) : 1;
        const crossTime = world.time + dt * frac;
        recordSector(state.currentSector, crossTime);
        if (isFinalSector) completeLap(crossTime);
        else state.currentSector++;
      }

      const elapsed = Math.max(0, now - (state.currentLapStartTime ?? now));
      state.currentLapElapsed = elapsed;
      const wrappedS = world.track.wrapS(world.player.phys.s);
      if (!state.dirty && !finishedNow) {
        recorder.maybeRecordCar(elapsed, world.player.phys, world.inputs.get(world.player), wrappedS);
      }
      state.liveDelta = activePlayback ? activePlayback.deltaAtProgress(wrappedS, elapsed) : null;
      prevProgress = progress;
      if (finishedNow) finishedHandled = true;
    },
    dispose() {
      unsubReset();
      recorder.discard();
      const idx = world.resetHooks.indexOf(reset);
      if (idx >= 0) world.resetHooks.splice(idx, 1);
    },
  };
}
