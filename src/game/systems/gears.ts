import { createDrivetrain, presentationSpeed, stepDrivetrain } from '../../car/drivetrain';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { CarEntity, World } from '../world';

/**
 * Fixed step 4: cosmetic gearbox for every car, from speed and the throttle the driver used this
 * step. Emits `gearShift` on each shift. Reads physics, never writes it.
 */
export function gearSystem(world: World, bus: GameBus): System {
  const revisions = new Map<CarEntity, number>();
  world.resetHooks.push(() => revisions.clear());
  return {
    step(dt) {
      for (const car of world.cars) {
        let state = world.drivetrains.get(car);
        if (!state) world.drivetrains.set(car, (state = createDrivetrain()));
        const revision = car.phys.placementRevision;
        const previous = revisions.get(car);
        const placed = previous !== undefined && previous !== revision;
        if (previous !== revision) revisions.set(car, revision);
        if (placed) {
          state.initialised = false;
          state.sinceShift = 0;
        }
        const throttle = world.inputs.get(car)?.throttle ?? 0;
        // All cosmetic gearboxes use the player reference (0013); default scaling is exactly 1.
        const shift = stepDrivetrain(state, presentationSpeed(car.phys.fwdSpeed, world.player.phys.stats), throttle, dt);
        if (!placed && shift !== 0) bus.emit('gearShift', { car, gear: state.gear, up: shift > 0 });
      }
    },
  };
}
