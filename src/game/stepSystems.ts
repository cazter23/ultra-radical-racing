// The fixed-step system list. Node-safe, so headless tests run the same systems as the game.
import type { DriveInput } from '../input/Keyboard';
import type { GameBus } from './events';
import { drivingSystem } from './systems/driving';
import { eventDetectionSystem } from './systems/eventDetection';
import { gearSystem } from './systems/gears';
import { nitroSystem } from './systems/nitro';
import { physicsSystem } from './systems/physics';
import type { System } from './system';
import type { World } from './world';

/** Order matters: drive → physics (Rapier) → nitro + near-miss → detect events → gears. */
export function createStepSystems(world: World, bus: GameBus, readPlayerInput: () => DriveInput): System[] {
  return [
    drivingSystem(world, readPlayerInput),
    physicsSystem(world),
    nitroSystem(world),
    eventDetectionSystem(world, bus),
    gearSystem(world, bus),
  ];
}

/** Advance the sim by one fixed step. */
export function stepWorld(world: World, systems: System[], dt: number) {
  for (const s of systems) s.step?.(dt);
  world.time += dt;
}
