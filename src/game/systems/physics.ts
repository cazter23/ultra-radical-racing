import { stepCars } from '../../car/CarPhysics';
import type { System } from '../system';
import type { World } from '../world';

/**
 * Fixed step 2: one Rapier step for every car, then the read-back, wall response and car-vs-car
 * impulses. The bumps are left on the world for event detection.
 */
export function physicsSystem(world: World): System {
  return {
    step(dt) {
      if (world.traffic) {
        world.traffic.stepPhysics(world, dt);
      } else {
        world.contacts = stepCars(world.physics, world.physList, dt);
      }
    },
  };
}
