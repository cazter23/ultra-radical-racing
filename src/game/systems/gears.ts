import { createDrivetrain, stepDrivetrain } from '../../car/drivetrain';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

/**
 * Fixed step 4: cosmetic gearbox for every car, from speed and the throttle the driver used this
 * step. Emits `gearShift` on each shift. Reads physics, never writes it.
 */
export function gearSystem(world: World, bus: GameBus): System {
  return {
    step(dt) {
      for (const car of world.cars) {
        let state = world.drivetrains.get(car);
        if (!state) world.drivetrains.set(car, (state = createDrivetrain()));
        const throttle = world.inputs.get(car)?.throttle ?? 0;
        const shift = stepDrivetrain(state, car.phys.fwdSpeed, throttle, dt);
        if (shift !== 0) bus.emit('gearShift', { car, gear: state.gear, up: shift > 0 });
      }
    },
  };
}
