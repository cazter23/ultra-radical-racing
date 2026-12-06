// Node-safe full race restart: restores the world, Rapier physics, every car, AI drivers,
// drivetrain, event-detection memory, race state and any registered system hooks back to a fresh start.
import { gridSlot } from './grid';
import type { World } from './world';

export interface RestartOptions {
  /** Give every AI driver a fresh RNG seed and lane-wobble phase (default false: exact deterministic restart). */
  reroll?: boolean;
}

/**
 * Resets `world` back to an identical fresh start (or a freshly seeded race when `reroll: true`):
 * - clears `time`, `contacts`, `inputs` and `drivetrains`
 * - rebuilds the Rapier `PhysicsWorld` so broad-phase/solver state matches a brand-new world
 * - resets every `CarPhysics` (nitro, velocity, steer, flags, timers, new Rapier body) and places
 *   each car on its `gridSlot`, and resets every `AIDriver` (re-rolling seeds/phase if `reroll`)
 * - runs `world.resetHooks` (clearing `eventDetection` memory, resetting `race` to countdown,
 *   clearing post-finish cool-down AI, and resetting any browser-side HUD/audio/speed-line state)
 */
export function restartRace(world: World, opts: RestartOptions = {}): void {
  const reroll = opts.reroll ?? false;
  world.time = 0;
  world.contacts = [];
  world.inputs.clear();
  world.drivetrains.clear();

  world.physics.reset();

  const total = world.cars.length;
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, world.track.startS);
    const car = world.cars[k];
    car.phys.reset();
    car.phys.placeAt(world.track.wrapS(slot.s), slot.lane);
    car.driver?.reset?.(reroll);
  }

  // Rebuild disabled traffic pool bodies in slot order AFTER the six grid bodies (decision 0012 §3).
  world.traffic?.reset(world, { reroll });

  for (const hook of world.resetHooks) hook();
}
