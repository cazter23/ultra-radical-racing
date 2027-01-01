// Typed event bus. Node-safe: no DOM, no Three.js.
import type { RaceResult } from './systems/race';
import type { CarEntity } from './world';

export interface GameEvents {
  /** Car hit a wall. Once per impact; a continuous scrape counts as one, unless a much harder hit lands mid-scrape. */
  wallHit: { car: CarEntity; impact: number };
  /** Car entered a near-miss with a wall or another car. */
  nearMiss: { car: CarEntity; kind: 'wall' | 'car' };
  /** Handling entered flight after coyote time. */
  takeoff: { car: CarEntity };
  /** Touchdown after a meaningful flight or a hard impact; emitted once. */
  landing: { car: CarEntity; impact: number; airTime: number };
  driftStart: { car: CarEntity };
  driftEnd: { car: CarEntity };
  nitroStart: { car: CarEntity };
  nitroEnd: { car: CarEntity };
  /** Two entrants bumped. `impulse` is the velocity change (m/s) each received. */
  carHit: { a: CarEntity; b: CarEntity; impulse: number };
  /** The cosmetic gearbox changed gear. `gear` is the new gear (1-based). */
  gearShift: { car: CarEntity; gear: number; up: boolean };
  /** Player has sustained reverse travel along the route, or recovered. Once per transition. */
  wrongWay: { car: CarEntity; on: boolean };
  /** Start countdown tick, once per whole second. */
  countdown: { secondsLeft: number };
  /** Countdown hit zero; cars are released and the race clock starts. */
  raceStart: void;
  /** A car completed a lap (`lap` is 1-based; `lapTime` in seconds). */
  lapComplete: { car: CarEntity; lap: number; lapTime: number };
  /** A car completed all laps (`position` is 1-based; `time` in race seconds). */
  carFinished: { car: CarEntity; position: number; time: number };
  /** The race is over (player finished and all cars finished or grace elapsed). */
  raceFinish: { results: RaceResult[] };
  /** Player triggered a mid-drive car reset (`KeyR` / splitscreen reset). */
  carReset: { car: CarEntity };
  /** Time Trial sector boundary crossed (`sectorIndex` is 0-based). */
  timeTrialSector: {
    sectorIndex: number;
    sectorTime: number;
    delta: number | null;
    isBest: boolean;
    dirty: boolean;
  };
  /** Time Trial flying lap completed (`lap` is 1-based). */
  timeTrialLap: {
    lap: number;
    lapTime: number;
    sectors: readonly number[];
    dirty: boolean;
    isSessionBest: boolean;
  };
}

type Listener<T> = (payload: T) => void;

export class EventBus<E extends object> {
  private subs = new Map<keyof E, Set<Listener<never>>>();

  /** Subscribe. Returns a function that unsubscribes. */
  on<K extends keyof E>(type: K, fn: Listener<E[K]>): () => void {
    let set = this.subs.get(type);
    if (!set) this.subs.set(type, (set = new Set()));
    set.add(fn as Listener<never>);
    return () => void set.delete(fn as Listener<never>);
  }

  emit<K extends keyof E>(type: K, ...args: E[K] extends void ? [payload?: void] : [payload: E[K]]): void {
    const set = this.subs.get(type);
    if (set) for (const fn of [...set]) (fn as Listener<E[K]>)(args[0] as E[K]);
  }
}

export type GameBus = EventBus<GameEvents>;
