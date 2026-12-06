import type { DriveInput } from '../../input/Keyboard';
import type { System } from '../system';
import type { World } from '../world';

/** Fixed step 1: pick each car's input (AI or player), then run its physics. */
export function drivingSystem(world: World, readPlayerInput: () => DriveInput): System {
  return {
    step(dt) {
      const playerInput = readPlayerInput();
      for (const car of world.cars) {
        const d = car.driver;
        const input = d ? d.drive(car.phys, world.physList, world.time, dt) : playerInput;
        if (d && car === world.player) {
          input.nitro = playerInput.nitro; // autopilot still lets you test nitro
        }
        world.inputs.set(car, input);
        car.phys.step(input, dt);
      }
    },
  };
}
