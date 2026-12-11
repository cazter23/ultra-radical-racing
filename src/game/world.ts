// The simulated world: track, cars, physics world, player, sim clock. Node-safe;
// headless tests build a World from bare physics cars and plain DDA diagnostics.
import { newDdaDiagnostics, type DdaDiagnostics } from '../ai/dda';
import type { AIDriver } from '../ai/AIDriver';
import type { CarContact, CarPhysics } from '../car/CarPhysics';
import type { DrivetrainState } from '../car/drivetrain';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import type { TrafficRuntime } from '../traffic/TrafficRuntime';
import type { RaceState } from './systems/race';

/** What a car is for. Traffic joins this union in phase 4. */
export type CarRole = 'player' | 'rival';

/** The sim-side view of a car. The browser `Car` adds visuals on top (`vis`). */
export interface CarEntity {
  readonly phys: CarPhysics;
  readonly role: CarRole;
  /** AI driver, or null when the keyboard drives it. */
  readonly driver: AIDriver | null;
}

/** Traffic endpoint in `carHit` events (decision 0012 §4). Narrow on `role === 'traffic'`. */
export interface TrafficParticipant {
  readonly phys: CarPhysics;
  readonly role: 'traffic';
  readonly slotId: number;
  readonly generation: number;
}

/** Any vehicle endpoint in a `carHit` event: an entrant `CarEntity` or a `TrafficParticipant`. */
export type CarHitParticipant = CarEntity | TrafficParticipant;

export interface World<C extends CarEntity = CarEntity> {
  track: DrivingRoute;
  cars: C[];
  /** `cars[i].phys`, kept in step with `cars`, for the AI and the physics step. */
  physList: CarPhysics[];
  /** The Rapier world every car's body lives in (taken from the cars). */
  physics: PhysicsWorld;
  player: C;
  /** Sim seconds, advanced once per fixed step (never by frame time). */
  time: number;
  /** Car-vs-car bumps from this step's physics system; read by event detection. */
  contacts: CarContact[];
  /** The input each car used this step, set by the driving system. Read by the gear system. */
  inputs: Map<CarEntity, DriveInput>;
  /** Cosmetic gear and rpm per car, owned by the gear system. Read by audio. */
  drivetrains: Map<CarEntity, DrivetrainState>;
  /** Race phase, progress, laps, standings and results, owned by the race system. */
  race: RaceState | null;
  /** Pooled civilian traffic runtime when enabled on a flat route, else null. */
  traffic: TrafficRuntime | null;
  /** Read-only telemetry owned by the DDA system. */
  dda: Readonly<DdaDiagnostics>;
  /** Callbacks invoked by `restartRace(world)` after resetting physics and cars, so systems clear closure state. */
  resetHooks: (() => void)[];
}

export function createWorld<C extends CarEntity>(track: DrivingRoute, cars: C[]): World<C> {
  const player = cars.find((c) => c.role === 'player');
  if (!player) throw new Error('World needs a player car');
  const physics = player.phys.physics;
  if (cars.some((c) => c.phys.physics !== physics)) throw new Error('Every car must live in the same PhysicsWorld');
  return {
    track,
    cars,
    physList: cars.map((c) => c.phys),
    physics,
    player,
    time: 0,
    contacts: [],
    inputs: new Map(),
    drivetrains: new Map(),
    race: null,
    traffic: null,
    dda: newDdaDiagnostics(),
    resetHooks: [],
  };
}
