import type { Car } from '../../car/Car';
import type { System } from '../system';
import type { World } from '../world';
import type { GameBus } from '../events';

/** Frame system 1: interpolate every car's mesh between physics steps. */
export function visualsSystem(world: World<Car>, bus: GameBus): System {
  const reset = () => { for (const car of world.cars) car.resetVisual(); };
  world.resetHooks.push(reset);
  const offLanding = bus.on('landing', ({ car, impact }) => {
    if (world.cars.includes(car as Car)) (car as Car).landVisual(impact);
  });
  const offTakeoff = bus.on('takeoff', ({ car }) => {
    if (world.cars.includes(car as Car)) (car as Car).takeoffVisual();
  });
  return {
    dispose() {
      offLanding(); offTakeoff();
      const index = world.resetHooks.indexOf(reset);
      if (index >= 0) world.resetHooks.splice(index, 1);
    },
    frame(dt, alpha, time) {
      for (const c of world.cars) c.syncVisual(alpha, dt, time, world.inputs?.get(c)?.brake ?? 0);
    },
  };
}
