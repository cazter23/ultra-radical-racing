import { CAR } from '../../car/carConfig';
import { NITRO } from '../../car/nitroConfig';
import { TRACK } from '../../track/trackConfig';
import type { GameBus } from '../events';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { CarEntity, World } from '../world';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface CarRaceState {
  readonly car: CarEntity;
  /** Unwrapped distance travelled from the start line (m). Negative while on the grid behind the line. */
  progress: number;
  /** Current lap, 1..RACE.laps. */
  lap: number;
  /** Completed lap times in seconds, in order (index 0 = lap 1). */
  lapTimes: number[];
  /** Race time (s since `raceStart`) when this car finished, or null if not yet finished. */
  finishTime: number | null;
  /** Current 1-based standing (1 = first). */
  position: number;
}

export interface RaceResult {
  readonly car: CarEntity;
  readonly position: number;
  readonly finishTime: number | null;
  readonly progress: number;
  readonly lapTimes: readonly number[];
}

export interface RaceState {
  phase: RacePhase;
  /** Seconds remaining in the countdown (0 once racing). */
  countdownLeft: number;
  /** Race clock in seconds since `raceStart` (0 during countdown). */
  elapsed: number;
  /** Per-car race state, keyed by CarEntity. */
  cars: Map<CarEntity, CarRaceState>;
  /** Cars ordered by current standing (index 0 = 1st). */
  standings: CarRaceState[];
  /** Final results once `phase === 'finished'`, else null. */
  results: RaceResult[] | null;
}

export interface RaceOptions {
  /** Whether to run the start countdown (default true). Headless rigs that spawn mid-drive can pass false. */
  countdown?: boolean;
}

const EPS = 1e-9;
/** Deadband (m) before a trailing car overtakes the car ahead in live standings, preventing level-car flicker. */
const POSITION_HYSTERESIS = 0.1;
/**
 * Max plausible one-step |ds| as a multiple of nitro top speed. On the inside wall of the tightest
 * corner `ds/dt` reaches ~1.2× car speed; 1.8× leaves margin for bumps while catching `placeAt` teleports.
 */
const TELEPORT_SPEED_MULT = 1.8;

interface CarTracker {
  state: CarRaceState;
  prevS: number;
  completedLaps: number;
  lapStartTime: number;
}

/** Signed shortest wrapped delta from `fromS` to `toS` on a closed loop of length `length`. */
function wrappedDelta(fromS: number, toS: number, length: number): number {
  let d = toS - fromS;
  if (d < -length / 2) d += length;
  if (d > length / 2) d -= length;
  return d;
}

/**
 * Fixed step 6: race rules (countdown, unwrapped progress, laps, positions, finish). Owns
 * `world.race` and emits `countdown`, `raceStart`, `lapComplete`, `carFinished` and `raceFinish`.
 * Node-safe and deterministic.
 */
export function raceSystem(world: World, bus: GameBus, opts: RaceOptions = {}): System {
  const L = world.track.length;
  const runCountdown = opts.countdown ?? true;

  let carsMap!: Map<CarEntity, CarRaceState>;
  let trackers!: CarTracker[];
  let race!: RaceState;
  let lastAnnounced = Infinity;
  let raceStartTime = 0;

  function initRace() {
    const totalLaps0 = Math.max(1, Math.round(RACE.laps));
    carsMap = new Map<CarEntity, CarRaceState>();
    trackers = [];

    for (const car of world.cars) {
      const progress = wrappedDelta(TRACK.startS, car.phys.s, L);
      const lap = Math.max(1, Math.min(totalLaps0, Math.floor(progress / L) + 1));
      const state: CarRaceState = {
        car,
        progress,
        lap,
        lapTimes: [],
        finishTime: null,
        position: 1,
      };
      carsMap.set(car, state);
      trackers.push({ state, prevS: car.phys.s, completedLaps: 0, lapStartTime: 0 });
    }

    // Initial standings: strictly by progress descending, preserving car order on ties.
    const standings = trackers.map((t) => t.state);
    standings.sort((a, b) => b.progress - a.progress);
    standings.forEach((s, i) => (s.position = i + 1));

    race = {
      phase: runCountdown ? 'countdown' : 'racing',
      countdownLeft: runCountdown ? Math.max(0, RACE.countdownSeconds) : 0,
      elapsed: 0,
      cars: carsMap,
      standings,
      results: null,
    };
    world.race = race;
    lastAnnounced = Infinity;
    raceStartTime = world.time;
  }

  initRace();
  world.resetHooks.push(initRace);

  function updateStandings(exact: boolean) {
    const finished: CarRaceState[] = [];
    const unfinished: CarRaceState[] = [];
    // Partition in previous standing order so ties never flicker.
    for (const s of race.standings) {
      if (s.finishTime !== null) finished.push(s);
      else unfinished.push(s);
    }
    finished.sort((a, b) => a.finishTime! - b.finishTime!);
    if (exact) {
      unfinished.sort((a, b) => b.progress - a.progress);
    } else {
      for (let i = 1; i < unfinished.length; i++) {
        let j = i;
        while (j > 0 && unfinished[j].progress > unfinished[j - 1].progress + POSITION_HYSTERESIS) {
          const tmp = unfinished[j - 1];
          unfinished[j - 1] = unfinished[j];
          unfinished[j] = tmp;
          j--;
        }
      }
    }
    race.standings = [...finished, ...unfinished];
    race.standings.forEach((s, i) => (s.position = i + 1));
  }

  return {
    step(dt) {
      if (race.phase === 'finished') return;

      // --- Countdown ---------------------------------------------------------
      if (race.phase === 'countdown') {
        for (const t of trackers) t.prevS = t.state.car.phys.s;

        if (race.countdownLeft <= EPS) {
          race.countdownLeft = 0;
          race.phase = 'racing';
          raceStartTime = world.time;
          bus.emit('raceStart');
          return;
        }

        const sec = Math.ceil(race.countdownLeft - EPS);
        if (sec < lastAnnounced && sec > 0) {
          lastAnnounced = sec;
          bus.emit('countdown', { secondsLeft: sec });
        }

        race.countdownLeft = Math.max(0, race.countdownLeft - dt);
        if (race.countdownLeft <= EPS) {
          race.countdownLeft = 0;
          race.phase = 'racing';
          raceStartTime = world.time + dt;
          bus.emit('raceStart');
        }
        return;
      }

      // --- Racing ------------------------------------------------------------
      const now = world.time + dt;
      const elapsed = now - raceStartTime;
      race.elapsed = elapsed;

      const totalLaps = Math.max(1, Math.round(RACE.laps));
      const maxStepDist = Math.max(CAR.maxSpeed * NITRO.speedMult * TELEPORT_SPEED_MULT, 1) * dt;
      const justFinished: CarRaceState[] = [];

      for (const t of trackers) {
        const st = t.state;
        const s = st.car.phys.s;
        let ds = wrappedDelta(t.prevS, s, L);
        t.prevS = s;

        // A teleport (R reset, AI stuck reset, or placeAt) must never gain distance.
        if (Math.abs(ds) > maxStepDist) ds = 0;

        const prevProgress = st.progress;
        st.progress += ds;

        if (st.finishTime === null) {
          while (t.completedLaps < totalLaps && st.progress >= (t.completedLaps + 1) * L) {
            t.completedLaps++;
            const target = t.completedLaps * L;
            const frac = ds > 0 ? Math.min(1, Math.max(0, (target - prevProgress) / ds)) : 1;
            const crossTime = elapsed - dt + dt * frac;
            const lapTime = crossTime - t.lapStartTime;
            t.lapStartTime = crossTime;
            st.lapTimes.push(lapTime);
            bus.emit('lapComplete', { car: st.car, lap: t.completedLaps, lapTime });

            if (t.completedLaps >= totalLaps) {
              st.finishTime = crossTime;
              justFinished.push(st);
              break;
            }
          }
          st.lap = Math.max(1, Math.min(totalLaps, Math.floor(st.progress / L) + 1));
        } else {
          st.lap = totalLaps;
        }
      }

      updateStandings(false);

      if (justFinished.length > 0) {
        justFinished.sort((a, b) => a.position - b.position);
        for (const st of justFinished) {
          bus.emit('carFinished', { car: st.car, position: st.position, time: st.finishTime! });
        }
      }

      const playerState = carsMap.get(world.player)!;
      if (playerState.finishTime !== null) {
        const allFinished = trackers.every((t) => t.state.finishTime !== null);
        const graceElapsed = elapsed - playerState.finishTime >= RACE.finishGraceSeconds - EPS;
        if (allFinished || graceElapsed) {
          updateStandings(true);
          race.phase = 'finished';
          const results: RaceResult[] = race.standings.map((st) => ({
            car: st.car,
            position: st.position,
            finishTime: st.finishTime,
            progress: st.progress,
            lapTimes: [...st.lapTimes],
          }));
          race.results = results;
          bus.emit('raceFinish', { results });
        }
      }
    },
  };
}
