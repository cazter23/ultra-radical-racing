// The fixed-step system list. Node-safe, so headless tests run the same systems as the game.
import type { GameBus } from './events';
import { rivalAssistanceSystem } from './systems/rivalAssistance';
import { ddaSystem } from './systems/dda';
import { drivingSystem, type PlayerInputReader } from './systems/driving';
import { eventDetectionSystem } from './systems/eventDetection';
import { gearSystem } from './systems/gears';
import { nitroSystem } from './systems/nitro';
import { physicsSystem } from './systems/physics';
import { raceSystem, type RaceOptions } from './systems/race';
import { createModeStepSystems, resolveModeRaceOptions } from './modeRuntime';
import type { RaceMode } from './raceSetup';
import type { System } from './system';
import type { CarEntity, World } from './world';

export interface StepRaceOptions extends RaceOptions {
  /** Game mode id; defaults to `'race'`. */
  mode?: RaceMode;
  /** Allow AI catch-up against the lead human in multiplayer (defaults to false). */
  mpCatchup?: boolean;
  /** Disconnected remote human cars temporarily steered by AI. */
  takeovers?: ReadonlySet<CarEntity>;
}

/**
 * Order matters: rival assistance → drive → physics (Rapier) → nitro + near-miss →
 * detect events → gears → race → mode systems → DDA telemetry.
 * `race` comes after `physics` (and the other per-step car systems) because it needs this step's
 * projected track positions (`phys.s`) to update progress, laps, standings and finish state; when
 * its countdown ends, `driving` releases every car on the very next step.
 */
export function createStepSystems(
  world: World,
  bus: GameBus,
  readPlayerInput: PlayerInputReader,
  raceOpts?: StepRaceOptions,
): System[] {
  return [
    rivalAssistanceSystem(world, raceOpts?.laps, raceOpts?.mpCatchup ?? false),
    drivingSystem(world, readPlayerInput, { takeovers: raceOpts?.takeovers }),
    physicsSystem(world),
    nitroSystem(world),
    eventDetectionSystem(world, bus),
    gearSystem(world, bus),
    raceSystem(world, bus, resolveModeRaceOptions(raceOpts)),
    ...createModeStepSystems(world, bus, raceOpts),
    ddaSystem(world, bus),
  ];
}

/** Advance the sim by one fixed step. */
export function stepWorld(world: World, systems: System[], dt: number) {
  for (const s of systems) s.step?.(dt);
  world.time += dt;
}
