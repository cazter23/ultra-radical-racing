// The simulated world: track, cars, physics world, player, sim clock. Node-safe;
// headless tests build a World from bare physics cars and plain DDA diagnostics.
import { newDdaDiagnostics, type DdaDiagnostics } from '../ai/dda';
import type { AIDriver } from '../ai/AIDriver';
import type { CarContact, CarPhysics } from '../car/CarPhysics';
import type { DrivetrainState } from '../car/drivetrain';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import type { AceDuelState } from './systems/aceDuel';
import type { RaceState } from './systems/race';

/** What a car is for. */
export type CarRole = 'player' | 'rival';

/** The sim-side view of a car. The browser `Car` adds visuals on top (`vis`). */
export interface CarEntity {
  readonly phys: CarPhysics;
  readonly role: CarRole;
  /** AI driver, or null when a human player drives it. */
  readonly driver: AIDriver | null;
  /** 0-based human player index when `role === 'player'`. */
  playerIndex?: number;
  /** Display label for grids/HUD (e.g. `P1`, `P2`, peer name, or rival callsign). */
  label?: string;
  /** Roster id from `src/game/rivals.ts` when `role === 'rival'`. */
  rivalId?: string;
}

export interface World<C extends CarEntity = CarEntity> {
  track: DrivingRoute;
  cars: C[];
  /** `cars[i].phys`, kept in step with `cars`, for the AI and the physics step. */
  physList: CarPhysics[];
  /** The Rapier world every car's body lives in (taken from the cars). */
  physics: PhysicsWorld;
  /** Primary / local human player car (`players[0]` in single-player and splitscreen). */
  player: C;
  /** All human player cars in the race, ordered by `playerIndex` (or grid order when omitted). */
  readonly players: C[];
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
  /** Read-only telemetry owned by the DDA system. */
  dda: Readonly<DdaDiagnostics>;
  /** Ace duel state, owned by the Ace duel system; absent in ordinary races. */
  aceDuel?: Readonly<AceDuelState>;
  /** Callbacks invoked by `restartRace(world)` after resetting physics and cars, so systems clear closure state. */
  resetHooks: (() => void)[];
}

export function createWorld<C extends CarEntity>(
  track: DrivingRoute,
  cars: C[],
  localPlayerIndex = 0,
): World<C> {
  const players = cars
    .filter((c) => c.role === 'player')
    .sort((a, b) => (a.playerIndex ?? 0) - (b.playerIndex ?? 0));
  if (players.length === 0) throw new Error('World needs a player car');
  const player = players[localPlayerIndex] ?? players[0];
  const physics = player.phys.physics;
  if (cars.some((c) => c.phys.physics !== physics)) throw new Error('Every car must live in the same PhysicsWorld');
  return {
    track,
    cars,
    physList: cars.map((c) => c.phys),
    physics,
    player,
    players,
    time: 0,
    contacts: [],
    inputs: new Map(),
    drivetrains: new Map(),
    race: null,
    dda: newDdaDiagnostics(),
    resetHooks: [],
  };
}
