// The simulated world: track, cars, player, sim clock. Node-safe: type imports only, so headless
// tests can build a World from bare physics cars.
import type { AIDriver } from '../ai/AIDriver';
import type { CarContact, CarPhysics } from '../car/CarPhysics';
import type { DrivetrainState } from '../car/drivetrain';
import type { DriveInput } from '../input/Keyboard';
import type { Track } from '../track/Track';

/** What a car is for. Traffic joins this union in phase 4. */
export type CarRole = 'player' | 'rival';

/** The sim-side view of a car. The browser `Car` adds visuals on top (`vis`). */
export interface CarEntity {
  readonly phys: CarPhysics;
  readonly role: CarRole;
  /** AI driver, or null when the keyboard drives it. */
  readonly driver: AIDriver | null;
}

export interface World<C extends CarEntity = CarEntity> {
  track: Track;
  cars: C[];
  /** `cars[i].phys`, kept in step with `cars`, for the AI and `collideCars`. */
  physList: CarPhysics[];
  player: C;
  /** Sim seconds, advanced once per fixed step (never by frame time). */
  time: number;
  /** Car-vs-car bumps from this step's collision system; read by event detection. */
  contacts: CarContact[];
  /** The input each car used this step, set by the driving system. Read by the gear system. */
  inputs: Map<CarEntity, DriveInput>;
  /** Cosmetic gear and rpm per car, owned by the gear system. Read by audio. */
  drivetrains: Map<CarEntity, DrivetrainState>;
}

export function createWorld<C extends CarEntity>(track: Track, cars: C[]): World<C> {
  const player = cars.find((c) => c.role === 'player');
  if (!player) throw new Error('World needs a player car');
  return { track, cars, physList: cars.map((c) => c.phys), player, time: 0, contacts: [], inputs: new Map(), drivetrains: new Map() };
}
