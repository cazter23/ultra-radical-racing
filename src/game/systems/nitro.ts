import { senseCars } from '../../car/CarPhysics';
import type { System } from '../system';
import type { World } from '../world';

/**
 * Fixed step 3: nitro fills (drift, wall near-miss) and car near-miss sensing, after the cars have
 * moved.
 */
export function nitroSystem(world: World): System {
  return {
    step(dt) {
      senseCars(world.physList, dt);
    },
  };
}
