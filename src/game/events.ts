// Typed event bus. Node-safe: no DOM, no Three.js.
import type { CarEntity } from './world';

export interface GameEvents {
  /** Car hit a wall. Once per impact; a continuous scrape counts as one, unless a much harder hit lands mid-scrape. */
  wallHit: { car: CarEntity; impact: number };
  /** Car entered a near-miss with a wall or another car. */
  nearMiss: { car: CarEntity; kind: 'wall' | 'car' };
  driftStart: { car: CarEntity };
  driftEnd: { car: CarEntity };
  nitroStart: { car: CarEntity };
  nitroEnd: { car: CarEntity };
  /** Two cars bumped. `impulse` is the velocity change (m/s) each car received. */
  carHit: { a: CarEntity; b: CarEntity; impulse: number };
  /** The cosmetic gearbox changed gear. `gear` is the new gear (1-based). */
  gearShift: { car: CarEntity; gear: number; up: boolean };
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

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.subs.get(type);
    if (set) for (const fn of [...set]) (fn as Listener<E[K]>)(payload);
  }
}

export type GameBus = EventBus<GameEvents>;
