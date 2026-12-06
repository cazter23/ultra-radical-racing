import { collideCars } from '../../car/CarPhysics';
import type { System } from '../system';
import type { World } from '../world';

/** Fixed step 2: car-vs-car bumps. Contacts are left on the world for event detection. */
export function collisionSystem(world: World): System {
  return {
    step(dt) {
      world.contacts = collideCars(world.physList, dt);
    },
  };
}
