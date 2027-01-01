import type { CarPhysics } from '../../car/CarPhysics';
import { NetworkRoute } from '../../track/NetworkRoute';
import { createSection } from '../../track/route';
import type { GameBus } from '../events';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { CarEntity, World } from '../world';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface CarRaceState {
  readonly car: CarEntity;
  /** Unwrapped distance travelled from the start line (m). Negative while on the grid behind the line. */
  progress: number;
  /** Current lap, 1..totalLaps (unbounded when `infiniteLaps` is enabled). */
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

export interface PlayerRaceMeta {
  wrongWay: boolean;
  gapAhead: number | null;
  gapBehind: number | null;
}

export interface RaceState {
  phase: RacePhase;
  /** Seconds remaining in the countdown (0 once racing). */
  countdownLeft: number;
  /** Race clock in seconds since `raceStart` (0 during countdown). */
  elapsed: number;
  /** Active lap target (`null` when `infiniteLaps` is enabled); live-synced with `RACE.laps` when `opts.laps` is omitted. */
  totalLaps: number | null;
  /** Last measured interval to the adjacent cars in the standings (s) for `world.player`, or null without a shared marker. */
  gapAhead: number | null;
  gapBehind: number | null;
  wrongWay: boolean;
  /** Per-human-player HUD/status tracking (keyed by player `CarEntity`). */
  byPlayer: Map<CarEntity, PlayerRaceMeta>;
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
  /** Alias for `countdown: false` used by declarative `ModeSimPlugin` definitions. */
  skipCountdown?: boolean;
  /** Optional explicit lap count; when omitted, reads live `RACE.laps` (used by the tuning panel). */
  laps?: number;
  /** When true, never triggers lap-limit finish (`world.race.totalLaps === null`) and skips fixed-length gap marker arrays. */
  infiniteLaps?: boolean;
  /** When true, instructs `createStepSystems` to omit `rivalAssistanceSystem` and `ddaSystem`. */
  disableRivalAssistance?: boolean;
  /** Optional custom rank comparator for standings and final results; defaults to finishTime/progress order. */
  compareStandings?: (a: CarRaceState, b: CarRaceState, world: World) => number;
  /** Optional custom finish predicate for timed/elimination modes; defaults to player-finish + grace logic. */
  shouldFinishRace?: (world: World, state: RaceState) => boolean;
}

const EPS = 1e-9;
/** Deadband (m) before a trailing car overtakes the car ahead in live standings, preventing level-car flicker. */
const POSITION_HYSTERESIS = 0.1;
/**
 * Max plausible one-step |ds| as a multiple of nitro top speed. On the inside wall of the tightest
 * corner `ds/dt` reaches ~1.2× car speed; 1.8× leaves margin for bumps while catching `placeAt` teleports.
 */
const TELEPORT_SPEED_MULT = 1.8;
/**
 * A grounded checkpoint crossing only counts with the car on the road there: its projected lateral
 * within the ribbon half-width plus this margin (m). Off-route ground (a shortcut branch beside a
 * junction) still projects onto the nearest race edge, and must not confirm that edge's join (0010).
 */
const CHECKPOINT_LATERAL_MARGIN = 3;
/**
 * A car whose crossing was rejected (pushed onto a junction patch beside the ribbon) still confirms the
 * checkpoint once it is back on its own ribbon within this many metres past it, and its progress catches
 * up to where it is. An off-route branch never meets this: it is never on the race ribbon that close
 * to the join it skipped.
 */
const CHECKPOINT_RECOVERY_DISTANCE = 30;

interface CarTracker {
  state: CarRaceState;
  prevS: number;
  nextCheckpoint: number;
  completedLaps: number;
  lapStartTime: number;
  markerTimes: Float64Array;
  /** Furthest forward marker reached; reversing/re-crossing never overwrites a pass time. */
  latestMarker: number;
}

interface RaceSyncHandle {
  syncTrackers(): void;
  setLapStartTime(car: CarEntity, time: number): void;
  syncCarPosition(car: CarEntity): void;
  advanceLap(car: CarEntity): { lap: number; completedLaps: number; totalLaps: number | null; finished: boolean } | null;
  forceFinish(): boolean;
}

const raceSyncByWorld = new WeakMap<World, RaceSyncHandle>();

/** Re-syncs race trackers to current car positions (e.g. after Time Trial rolling-start placement). */
export function syncRaceTrackers(world: World): void {
  raceSyncByWorld.get(world)?.syncTrackers();
}

/** Updates a car's active lap start time in `raceSystem` (e.g. Time Trial flying start crossing). */
export function setRaceLapStartTime(world: World, car: CarEntity, time: number): void {
  raceSyncByWorld.get(world)?.setLapStartTime(car, time);
}

/** Dev console shortcut: re-syncs a teleported car's progress/checkpoints and clears wrong-way state. */
export function syncCarTrackPosition(world: World, car: CarEntity): void {
  raceSyncByWorld.get(world)?.syncCarPosition(car);
}

/** Dev console shortcut: completes the car's current lap cleanly without altering normal race stepping. */
export function advanceCarLap(
  world: World,
  car: CarEntity,
): { lap: number; completedLaps: number; totalLaps: number | null; finished: boolean } | null {
  return raceSyncByWorld.get(world)?.advanceLap(car) ?? null;
}

/** Dev console shortcut: transitions the race to `finished` and emits `raceFinish` immediately. */
export function forceFinishRace(world: World): boolean {
  return raceSyncByWorld.get(world)?.forceFinish() ?? false;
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
 * `world.race`, marker intervals and wrong-way detection. Emits countdown, lap, finish and wrongWay events.
 * Node-safe and deterministic.
 */
export function raceSystem(world: World, bus: GameBus, opts: RaceOptions = {}): System {
  const L = world.track.length;
  const infiniteLaps = Boolean(opts.infiniteLaps);
  const runCountdown = opts.skipCountdown ? false : (opts.countdown ?? true);
  const compareStandings = opts.compareStandings;
  const shouldFinishRace = opts.shouldFinishRace;
  const initialRaceLaps = RACE.laps;
  let raceLapsEdited = false;
  const activeTotalLaps = (): number | null => {
    if (infiniteLaps) return null;
    if (RACE.laps !== initialRaceLaps) raceLapsEdited = true;
    const raw = opts.laps !== undefined && !raceLapsEdited ? opts.laps : RACE.laps;
    return Math.max(1, Math.round(raw));
  };
  // Flat races keep their original path. Networks confirm joins in traversal order.
  const checkpoints = world.track instanceof NetworkRoute
    ? [...new Set([0, ...world.track.occurrences.map(o => world.track.wrapS(o.startS - world.track.startS))])].sort((a, b) => a - b)
    : [];
  const cpSection = createSection();
  /** True when the car's projected lateral lies on the race ribbon at its own route distance. */
  function onOwnRibbon(p: CarPhysics, s: number): boolean {
    const here = world.track instanceof NetworkRoute
      ? world.track.sampleForProjection(p.routeProjection, cpSection)
      : world.track.sampleAt(s, cpSection);
    const lat = p.proj.lateral;
    return lat >= -here.leftWidth && lat <= here.rightWidth;
  }
  function checkpointAfter(progress: number): number {
    const lap = Math.floor(progress / L);
    const local = progress - lap * L;
    return lap * L + (checkpoints.find(s => s > local + EPS) ?? L);
  }

  interface PlayerWrongWay {
    backwardsFor: number;
    forwardsFor: number;
    heldFor: number;
    meta: PlayerRaceMeta;
  }

  let carsMap!: Map<CarEntity, CarRaceState>;
  let trackers!: CarTracker[];
  let race!: RaceState;
  let lastAnnounced = Infinity;
  let raceStartTime = 0;
  let markerSpacing = 0;
  let markerFinish = 0;
  let firstMarker = 0;
  const playerTrack = new Map<CarEntity, PlayerWrongWay>();
  const trackerByCar = new Map<CarEntity, CarTracker>();

  function resetMarkers(spacing: number, finish: number, time: number) {
    markerSpacing = spacing;
    markerFinish = finish;
    firstMarker = 0;
    for (const t of trackers) firstMarker = Math.min(firstMarker, Math.floor(t.state.progress / spacing));
    const count = Math.ceil(finish / spacing) - firstMarker + 1;
    for (const t of trackers) {
      t.markerTimes = new Float64Array(count).fill(NaN);
      t.latestMarker = Math.floor(t.state.progress / spacing);
      // Only an exact initial marker has a known time; never invent history ahead of the grid.
      if (Math.abs(t.state.progress - t.latestMarker * spacing) < EPS) {
        t.markerTimes[t.latestMarker - firstMarker] = time;
      }
    }
    race.gapAhead = race.gapBehind = null;
    for (const pt of playerTrack.values()) {
      pt.meta.gapAhead = pt.meta.gapBehind = null;
    }
  }

  function recordMarkers(t: CarTracker, previous: number, ds: number, elapsed: number, dt: number) {
    if (infiniteLaps || ds <= 0) return;
    const last = Math.floor(Math.min(t.state.progress, markerFinish) / markerSpacing);
    for (let marker = Math.max(t.latestMarker + 1, Math.floor(previous / markerSpacing) + 1); marker <= last; marker++) {
      const fraction = Math.min(1, Math.max(0, (marker * markerSpacing - previous) / ds));
      t.markerTimes[marker - firstMarker] = elapsed - dt + dt * fraction;
      t.latestMarker = marker;
    }
  }

  /** Time at the trailing car's latest marker minus the leading car's time at that same marker. */
  function interval(trailing: CarTracker, leading: CarTracker): number | null {
    if (infiniteLaps) return null;
    const i = trailing.latestMarker - firstMarker;
    const difference = trailing.markerTimes[i] - leading.markerTimes[i];
    return Number.isFinite(difference) && difference >= -EPS ? Math.max(0, difference) : null;
  }

  function updateGaps() {
    for (const playerCar of world.players) {
      const tracker = trackerByCar.get(playerCar)!;
      const pt = playerTrack.get(playerCar)!;
      const position = tracker.state.position - 1;
      const ahead = race.standings[position - 1];
      const behind = race.standings[position + 1];
      if (tracker.state.finishTime !== null) {
        pt.meta.gapAhead = ahead?.finishTime != null ? Math.max(0, tracker.state.finishTime - ahead.finishTime) : null;
        pt.meta.gapBehind = null;
      } else {
        pt.meta.gapAhead = ahead ? interval(tracker, trackerByCar.get(ahead.car)!) : null;
        pt.meta.gapBehind = behind ? interval(trackerByCar.get(behind.car)!, tracker) : null;
      }
    }
    const primary = playerTrack.get(world.player)?.meta;
    if (primary) {
      race.gapAhead = primary.gapAhead;
      race.gapBehind = primary.gapBehind;
    }
  }

  function setWrongWay(car: CarEntity, pt: PlayerWrongWay, on: boolean) {
    if (pt.meta.wrongWay === on) return;
    pt.meta.wrongWay = on;
    if (car === world.player) race.wrongWay = on;
    bus.emit('wrongWay', { car, on });
  }

  function updateWrongWay(dt: number) {
    for (const playerCar of world.players) {
      const pt = playerTrack.get(playerCar)!;
      if (race.phase !== 'racing' || carsMap.get(playerCar)!.finishTime !== null) {
        pt.backwardsFor = pt.forwardsFor = pt.heldFor = 0;
        setWrongWay(playerCar, pt, false);
        continue;
      }
      // Off course: progress held at a skipped checkpoint (an off-route branch such as Shinkai Bay's
      // midtownBranch). Driving on never confirms it, so it warns as going backwards does until the
      // player turns back and crosses the checkpoint on the road.
      const tracker = trackerByCar.get(playerCar)!;
      const held = checkpoints.length > 0 && tracker.state.progress >= tracker.nextCheckpoint - EPS;
      pt.heldFor = held ? pt.heldFor + dt : 0;
      const offCourse = pt.heldFor + EPS >= RACE.wrongWaySeconds;
      const p = playerCar.phys;
      const along = p.vx * p.proj.tx + p.vz * p.proj.tz;
      if (along < 0 && Math.hypot(p.vx, p.vz) > RACE.wrongWayMinSpeed) {
        pt.backwardsFor += dt;
        pt.forwardsFor = 0;
        if (pt.backwardsFor + EPS >= RACE.wrongWaySeconds) setWrongWay(playerCar, pt, true);
      } else {
        pt.backwardsFor = 0;
        pt.forwardsFor = along > 0 ? pt.forwardsFor + dt : 0;
        if (!offCourse && pt.forwardsFor + EPS >= RACE.wrongWayClearSeconds) setWrongWay(playerCar, pt, false);
      }
      if (offCourse) setWrongWay(playerCar, pt, true);
    }
    const primary = playerTrack.get(world.player)?.meta;
    if (primary) race.wrongWay = primary.wrongWay;
  }

  function initRace() {
    const totalLaps0 = activeTotalLaps();
    carsMap = new Map<CarEntity, CarRaceState>();
    trackers = [];
    trackerByCar.clear();
    playerTrack.clear();

    const byPlayer = new Map<CarEntity, PlayerRaceMeta>();
    for (const playerCar of world.players) {
      const meta: PlayerRaceMeta = { wrongWay: false, gapAhead: null, gapBehind: null };
      byPlayer.set(playerCar, meta);
      playerTrack.set(playerCar, { backwardsFor: 0, forwardsFor: 0, heldFor: 0, meta });
    }

    for (const car of world.cars) {
      const progress = wrappedDelta(world.track.startS, car.phys.s, L);
      const lap = totalLaps0 === null
        ? Math.max(1, Math.floor(progress / L) + 1)
        : Math.max(1, Math.min(totalLaps0, Math.floor(progress / L) + 1));
      const state: CarRaceState = {
        car,
        progress,
        lap,
        lapTimes: [],
        finishTime: null,
        position: 1,
      };
      carsMap.set(car, state);
      const tracker: CarTracker = { state, prevS: car.phys.s, nextCheckpoint: checkpointAfter(progress), completedLaps: 0, lapStartTime: 0,
        markerTimes: new Float64Array(0), latestMarker: -1 };
      trackers.push(tracker);
      trackerByCar.set(car, tracker);
    }

    // Initial standings: custom comparator when provided, else progress descending (preserving car order on ties).
    const standings = trackers.map((t) => t.state);
    race = {
      phase: runCountdown ? 'countdown' : 'racing',
      countdownLeft: runCountdown ? Math.max(0, RACE.countdownSeconds) : 0,
      elapsed: 0,
      totalLaps: totalLaps0,
      gapAhead: null,
      gapBehind: null,
      wrongWay: false,
      byPlayer,
      cars: carsMap,
      standings,
      results: null,
    };
    world.race = race;
    if (compareStandings) {
      standings.sort((a, b) => compareStandings(a, b, world));
    } else {
      standings.sort((a, b) => b.progress - a.progress);
    }
    standings.forEach((s, i) => (s.position = i + 1));

    lastAnnounced = Infinity;
    raceStartTime = world.time;
    if (totalLaps0 !== null) {
      resetMarkers(Math.max(1, RACE.gapMarkerSpacing), totalLaps0 * L, 0);
    } else {
      markerSpacing = Math.max(1, RACE.gapMarkerSpacing);
      markerFinish = 0;
      firstMarker = 0;
    }
  }

  initRace();
  world.resetHooks.push(initRace);
  raceSyncByWorld.set(world, {
    syncTrackers: initRace,
    setLapStartTime(car, time) {
      const tracker = trackerByCar.get(car);
      if (tracker) tracker.lapStartTime = time;
    },
    syncCarPosition(car) {
      const t = trackerByCar.get(car);
      if (!t) return;
      const curS = car.phys.s;
      t.prevS = curS;
      const sFromStart = ((curS - world.track.startS) % L + L) % L;
      t.state.progress = t.completedLaps * L + sFromStart;
      t.nextCheckpoint = checkpointAfter(t.state.progress);
      const pt = playerTrack.get(car);
      if (pt) {
        pt.backwardsFor = pt.forwardsFor = pt.heldFor = 0;
        setWrongWay(car, pt, false);
        const primary = playerTrack.get(world.player)?.meta;
        if (primary) race.wrongWay = primary.wrongWay;
      }
      updateStandings(false);
      updateGaps();
    },
    advanceLap(car) {
      if (race.phase === 'finished') return null;
      const t = trackerByCar.get(car);
      if (!t) return null;
      if (race.phase === 'countdown') {
        race.countdownLeft = 0;
        race.phase = 'racing';
        raceStartTime = world.time;
        bus.emit('raceStart');
      }
      const totalLaps = activeTotalLaps();
      race.totalLaps = totalLaps;
      if (t.state.finishTime !== null) {
        return { lap: t.state.lap, completedLaps: t.completedLaps, totalLaps, finished: true };
      }
      const target = (t.completedLaps + 1) * L;
      t.state.progress = Math.max(t.state.progress, target);
      t.nextCheckpoint = checkpointAfter(t.state.progress);
      t.completedLaps++;
      const crossTime = Math.max(race.elapsed, t.lapStartTime + 0.01);
      const lapTime = crossTime - t.lapStartTime;
      t.lapStartTime = crossTime;
      t.state.lapTimes.push(lapTime);
      bus.emit('lapComplete', { car: t.state.car, lap: t.completedLaps, lapTime });
      if (totalLaps !== null && t.completedLaps >= totalLaps) {
        t.state.finishTime = crossTime;
        t.state.lap = totalLaps;
        updateStandings(false);
        updateGaps();
        bus.emit('carFinished', { car: t.state.car, position: t.state.position, time: crossTime });
        return { lap: t.state.lap, completedLaps: t.completedLaps, totalLaps, finished: true };
      }
      t.state.lap = totalLaps === null
        ? t.completedLaps + 1
        : Math.min(totalLaps, t.completedLaps + 1);
      updateStandings(false);
      updateGaps();
      return { lap: t.state.lap, completedLaps: t.completedLaps, totalLaps, finished: false };
    },
    forceFinish() {
      if (race.phase === 'finished') return false;
      if (race.phase === 'countdown') {
        race.countdownLeft = 0;
        race.phase = 'racing';
        raceStartTime = world.time;
      }
      const totalLaps = activeTotalLaps();
      race.totalLaps = totalLaps;
      if (totalLaps !== null) {
        const playerState = carsMap.get(world.player);
        if (playerState && playerState.finishTime === null) {
          playerState.finishTime = Math.max(0.01, race.elapsed);
          playerState.lap = totalLaps;
        }
      }
      updateStandings(true);
      updateGaps();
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
      return true;
    },
  });

  function updateStandings(exact: boolean) {
    if (compareStandings) {
      race.standings = [...race.standings].sort((a, b) => compareStandings(a, b, world));
      race.standings.forEach((s, i) => (s.position = i + 1));
      return;
    }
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
      if (race.phase === 'finished') { updateWrongWay(0); return; }

      // --- Countdown ---------------------------------------------------------
      if (race.phase === 'countdown') {
        race.totalLaps = activeTotalLaps();
        updateWrongWay(0);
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

      const totalLaps = activeTotalLaps();
      race.totalLaps = totalLaps;
      const justFinished: CarRaceState[] = [];
      if (totalLaps !== null) {
        const spacing = Math.max(1, RACE.gapMarkerSpacing);
        if (spacing !== markerSpacing || totalLaps * L !== markerFinish) {
          // A live tuning edit starts a fresh measurement history; normal fixed steps allocate nothing for gaps.
          resetMarkers(spacing, totalLaps * L, elapsed - dt);
        }
      }

      for (const t of trackers) {
        const st = t.state;
        const p = st.car.phys;
        const maxStepDist = Math.max(p.stats.maxSpeed * p.stats.speedMult * TELEPORT_SPEED_MULT, 1) * dt;
        const s = p.s;
        let ds = wrappedDelta(t.prevS, s, L);
        t.prevS = s;

        if (checkpoints.length && !p.grounded) ds = 0;
        const landing = checkpoints.length > 0 && p.landedAirTime > 0;
        const allowed = landing ? p.landedAirTime * p.speed * 1.2 + 5 : maxStepDist;
        // A teleport (R reset, AI stuck reset, or placeAt) must never gain distance.
        if (Math.abs(ds) > allowed) ds = 0;
        if (checkpoints.length && ds > 0) {
          if (landing) {
            // A touchdown inside the flight bound confirms the checkpoints the flight carried the car
            // over (decision 0014). A rejected landing has already zeroed ds and still earns nothing.
            // Only checkpoints between the take-off and the touchdown count: a car whose progress is
            // held behind an unconfirmed join (off-route earlier) gains nothing from a later flight.
            while (st.progress + ds >= t.nextCheckpoint - EPS) {
              const flown = wrappedDelta(world.track.wrapS(world.track.startS + t.nextCheckpoint), s, L);
              if (flown < -EPS || flown > ds + EPS) break;
              t.nextCheckpoint = checkpointAfter(t.nextCheckpoint);
            }
          } else if (st.progress + ds >= t.nextCheckpoint - EPS) {
            const checkpointS = world.track.wrapS(world.track.startS + t.nextCheckpoint);
            const distanceAfter = wrappedDelta(checkpointS, s, L);
            const onBranch = world.track instanceof NetworkRoute
              && world.track.legalSplitIdForHint(p.routeProjection.hint) !== undefined;
            const at = onBranch
              ? (world.track as NetworkRoute).sampleForProjection(p.routeProjection, cpSection)
              : world.track.sampleAt(checkpointS, cpSection);
            const lat = p.proj.lateral;
            const onRoad = lat >= -(at.leftWidth + CHECKPOINT_LATERAL_MARGIN) && lat <= at.rightWidth + CHECKPOINT_LATERAL_MARGIN;
            if (onRoad && distanceAfter >= -EPS && distanceAfter <= maxStepDist) {
              t.nextCheckpoint = checkpointAfter(t.nextCheckpoint);
            } else if (distanceAfter > maxStepDist && distanceAfter <= CHECKPOINT_RECOVERY_DISTANCE && onOwnRibbon(p, s)) {
              ds = Math.max(0, t.nextCheckpoint - st.progress) + distanceAfter;
              t.nextCheckpoint = checkpointAfter(t.nextCheckpoint);
            } else ds = Math.max(0, t.nextCheckpoint - st.progress);
          }
          ds = Math.min(ds, Math.max(0, t.nextCheckpoint - st.progress));
        }

        const prevProgress = st.progress;
        st.progress += ds;

        if (totalLaps !== null && st.finishTime === null && t.completedLaps >= totalLaps) {
          // The lap count was lowered mid-race to laps this car has already done: it finished when it
          // crossed the line for lap `totalLaps` (race-clock time = sum of those lap times).
          let crossTime = 0;
          for (let k = 0; k < totalLaps; k++) crossTime += st.lapTimes[k];
          st.finishTime = crossTime;
          st.lap = totalLaps;
          justFinished.push(st);
        } else if (st.finishTime === null) {
          recordMarkers(t, prevProgress, ds, elapsed, dt);
          while ((totalLaps === null || t.completedLaps < totalLaps) && st.progress >= (t.completedLaps + 1) * L) {
            t.completedLaps++;
            const target = t.completedLaps * L;
            const frac = ds > 0 ? Math.min(1, Math.max(0, (target - prevProgress) / ds)) : 1;
            const crossTime = elapsed - dt + dt * frac;
            const lapTime = crossTime - t.lapStartTime;
            t.lapStartTime = crossTime;
            st.lapTimes.push(lapTime);
            bus.emit('lapComplete', { car: st.car, lap: t.completedLaps, lapTime });

            if (totalLaps !== null && t.completedLaps >= totalLaps) {
              st.finishTime = crossTime;
              justFinished.push(st);
              break;
            }
          }
          st.lap = totalLaps === null
            ? Math.max(1, Math.floor(st.progress / L) + 1)
            : Math.max(1, Math.min(totalLaps, Math.floor(st.progress / L) + 1));
        } else if (totalLaps !== null) {
          st.lap = totalLaps;
        }
      }

      updateStandings(false);
      updateGaps();
      updateWrongWay(dt);

      if (justFinished.length > 0) {
        justFinished.sort((a, b) => a.position - b.position);
        for (const st of justFinished) {
          bus.emit('carFinished', { car: st.car, position: st.position, time: st.finishTime! });
        }
      }

      let shouldFinish = false;
      if (shouldFinishRace) {
        shouldFinish = shouldFinishRace(world, race);
      } else if (world.players.length === 1) {
        const playerState = carsMap.get(world.player)!;
        if (playerState.finishTime !== null) {
          const allFinished = trackers.every((t) => t.state.finishTime !== null);
          const graceElapsed = elapsed - playerState.finishTime >= RACE.finishGraceSeconds - EPS;
          shouldFinish = allFinished || graceElapsed;
        }
      } else {
        let firstHumanFinish: number | null = null;
        let allHumansFinished = true;
        for (const p of world.players) {
          const ft = carsMap.get(p)!.finishTime;
          if (ft === null) allHumansFinished = false;
          else if (firstHumanFinish === null || ft < firstHumanFinish) firstHumanFinish = ft;
        }
        const allCarsFinished = trackers.every((t) => t.state.finishTime !== null);
        const graceElapsed = firstHumanFinish !== null && elapsed - firstHumanFinish >= RACE.mpFinishGraceSeconds - EPS;
        shouldFinish = allCarsFinished || allHumansFinished || graceElapsed;
      }

      if (shouldFinish) {
        updateStandings(true);
        updateGaps();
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
    },
    dispose() {
      raceSyncByWorld.delete(world);
    },
  };
}
