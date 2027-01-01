import type { Car } from '../../car/Car';
import type { DevToolsHandle } from '../../debug/devTools';
import type { System } from '../system';
import type { World } from '../world';

/** Frame system 4: debug HUD readout. */
export function hudSystem(
  world: World<Car>,
  dev: DevToolsHandle,
  autopilot: boolean | (() => boolean),
): System {
  return {
    frame(dt) {
      dev.update(world.player, dt, typeof autopilot === 'function' ? autopilot() : autopilot);
    },
  };
}
