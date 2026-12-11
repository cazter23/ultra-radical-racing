// The fixed-step system list. Node-safe, so headless tests run the same systems as the game.
import type { DriveInput } from '../input/Keyboard';
import type { GameBus } from './events';
import { rivalAssistanceSystem } from './systems/rivalAssistance';
import { ddaSystem } from './systems/dda';
import { drivingSystem } from './systems/driving';
import { eventDetectionSystem } from './systems/eventDetection';
import { gearSystem } from './systems/gears';
import { nitroSystem } from './systems/nitro';
import { physicsSystem } from './systems/physics';
import { raceSystem, type RaceOptions } from './systems/race';
import { trafficSystem } from './systems/traffic';
import type { System } from './system';
import type { World } from './world';

/**
 * Order matters: traffic (window + occupancy) → rival assistance → drive → physics (Rapier) → nitro + near-miss →
 * detect events → gears → race → DDA telemetry. `traffic` is an exact no-op when `world.traffic === null`.
 * `race` comes after `physics` (and the other per-step car systems) because it needs this step's
 * projected track positions (`phys.s`) to update progress, laps, standings and finish state; when
 * its countdown ends, `driving` releases every car on the very next step.
 */
export function createStepSystems(
  world: World,
  bus: GameBus,
  readPlayerInput: () => DriveInput,
  raceOpts?: RaceOptions,
): System[] {
  return [
    trafficSystem(world),
    rivalAssistanceSystem(world, raceOpts?.laps),
    drivingSystem(world, readPlayerInput),
    physicsSystem(world),
    nitroSystem(world),
    eventDetectionSystem(world, bus),
    gearSystem(world, bus),
    raceSystem(world, bus, raceOpts),
    ddaSystem(world, bus),
  ];
}

/** Advance the sim by one fixed step. */
export function stepWorld(world: World, systems: System[], dt: number) {
  for (const s of systems) s.step?.(dt);
  world.time += dt;
}
