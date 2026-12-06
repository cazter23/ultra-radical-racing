import type { Car } from '../../car/Car';
import type { System } from '../system';
import type { World } from '../world';

/** Frame system 1: interpolate every car's mesh between physics steps. */
export function visualsSystem(world: World<Car>): System {
  return {
    frame(dt, alpha, time) {
      for (const c of world.cars) c.syncVisual(alpha, dt, time);
    },
  };
}
