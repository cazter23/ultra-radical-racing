import type { Car } from '../../car/Car';
import type { createDevTools } from '../../debug/devTools';
import type { System } from '../system';
import type { World } from '../world';

/** Frame system 4: debug HUD readout. */
export function hudSystem(world: World<Car>, dev: ReturnType<typeof createDevTools>, autopilot: boolean): System {
  return {
    frame(dt) {
      dev.update(world.player, dt, autopilot);
    },
  };
}
