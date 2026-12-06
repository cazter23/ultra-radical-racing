import type { DriveInput } from '../../input/Keyboard';
import type { System } from '../system';
import type { World } from '../world';

const HOLD_BRAKE: DriveInput = { throttle: 0, brake: 1, steer: 0, nitro: false, handbrake: false };
const HOLD_STILL: DriveInput = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };

/** Fixed step 1: pick each car's input (AI or player), then run its handling (the car moves in the physics system). */
export function drivingSystem(world: World, readPlayerInput: () => DriveInput): System {
  return {
    step(dt) {
      const held = world.race?.phase === 'countdown';
      const playerInput = readPlayerInput();
      for (const car of world.cars) {
        let input: DriveInput;
        if (held) {
          // Hold every car on the grid during countdown. `handling.ts` reverses on brake at <= 0.5 m/s,
          // so only apply full brake while moving forward and zero out once stopped.
          input = car.phys.fwdSpeed > 0.5 ? HOLD_BRAKE : HOLD_STILL;
        } else {
          const d = car.driver;
          input = d ? d.drive(car.phys, world.physList, world.time, dt) : playerInput;
          if (d && car === world.player) {
            input.nitro = playerInput.nitro; // autopilot still lets you test nitro
          }
        }
        world.inputs.set(car, input);
        car.phys.drive(input, dt);
      }
    },
  };
}
