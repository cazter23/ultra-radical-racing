// Node-safe full race restart: restores the world, Rapier physics, every car, AI drivers,
// drivetrain, event-detection memory, race state and any registered system hooks back to a fresh start.
import { gridSlot } from './grid';
import type { World } from './world';

/**
 * Resets `world` back to an identical fresh start:
 * - clears `time`, `contacts`, `inputs` and `drivetrains`
 * - rebuilds the Rapier `PhysicsWorld` so broad-phase/solver state matches a brand-new world
 * - resets every `CarPhysics` (nitro, velocity, steer, flags, timers, new Rapier body) and places
 *   each car on its `gridSlot`, and resets every `AIDriver`
 * - runs `world.resetHooks` (clearing `eventDetection` memory, resetting `race` to countdown,
 *   clearing post-finish cool-down AI, and resetting any browser-side HUD/audio/speed-line state)
 */
export function restartRace(world: World): void {
  world.time = 0;
  world.contacts = [];
  world.inputs.clear();
  world.drivetrains.clear();

  world.physics.reset();

  const total = world.cars.length;
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total);
    const car = world.cars[k];
    car.phys.reset();
    car.phys.placeAt(world.track.wrapS(slot.s), slot.lane);
    car.driver?.reset?.();
  }

  for (const hook of world.resetHooks) hook();
}
