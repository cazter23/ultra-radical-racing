import { AIDriver } from '../../ai/AIDriver';
import type { DriveInput } from '../../input/Keyboard';
import { gridSlot } from '../grid';
import { RACE } from '../raceConfig';
import type { System } from '../system';
import type { CarEntity, World } from '../world';

const HOLD_BRAKE: DriveInput = { throttle: 0, brake: 1, steer: 0, nitro: false, handbrake: false };
const HOLD_STILL: DriveInput = { throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false };

/** Confirmed, unwrapped race progress avoids chasing lapped cars or a car that has already finished. */
export function gapToNextRacer(world: World, car: CarEntity): number {
  const own = world.race?.cars.get(car);
  if (!own || own.finishTime !== null) return 0;
  let nearest = Infinity;
  for (const other of world.cars) {
    const state = world.race!.cars.get(other);
    if (!state || state.finishTime !== null) continue;
    const gap = state.progress - own.progress;
    if (gap > 0) nearest = Math.min(nearest, gap);
  }
  return nearest < Infinity ? nearest : 0;
}

/**
 * Fixed step 1: pick each car's input (AI or player), then run its handling (the car moves in the
 * physics system). Holds every car during countdown, and hands finished cars (including the player)
 * to cool-down AI cruising at `RACE.cooldownSpeedMul` with nitro off.
 */
export function drivingSystem(world: World, readPlayerInput: () => DriveInput): System {
  let playerCooldownAI: AIDriver | null = null;
  world.resetHooks.push(() => {
    playerCooldownAI = null;
  });

  return {
    step(dt) {
      const race = world.race;
      const held = race?.phase === 'countdown';
      const raceOver = race?.phase === 'finished';
      const playerInput = readPlayerInput();
      const trafficObs = world.traffic ? world.traffic.avoidanceObstacles : undefined;
      for (let k = 0; k < world.cars.length; k++) {
        const car = world.cars[k];
        let input: DriveInput;
        if (held) {
          // Hold every car on the grid during countdown. `handling.ts` reverses on brake at <= 0.5 m/s,
          // so only apply full brake while moving forward and zero out once stopped.
          input = car.phys.fwdSpeed > 0.5 ? HOLD_BRAKE : HOLD_STILL;
        } else {
          const carFinished = raceOver || race?.cars.get(car)?.finishTime != null;
          if (carFinished) {
            let driver = car.driver;
            if (!driver && car === world.player) {
              if (!playerCooldownAI) {
                const slot = gridSlot(k, world.cars.length, world.track.startS);
                // Fixed phase avoids consuming Math.random() mid-race on manual takeover.
                playerCooldownAI = new AIDriver(world.track, slot.aiLane, slot.skill, 0);
                playerCooldownAI.snapLane(car.phys.proj.lateral, car.phys.s);
              }
              driver = playerCooldownAI;
            }
            if (driver) {
              input = driver.drive(car.phys, world.physList, world.time, dt, RACE.cooldownSpeedMul, trafficObs);
              input.nitro = false;
            } else {
              input = HOLD_STILL;
            }
          } else {
            const d = car.driver;
            input = d ? d.drive(car.phys, world.physList, world.time, dt, 1, trafficObs, gapToNextRacer(world, car)) : playerInput;
            if (d && car === world.player) {
              input.nitro = playerInput.nitro; // autopilot still lets you test nitro
            }
          }
        }
        world.inputs.set(car, input);
        car.phys.drive(input, dt, car.role === 'rival' ? car.driver?.driveModifiers?.(car.phys) : undefined);
      }
      world.traffic?.driveCivilians(dt);
    },
  };
}
