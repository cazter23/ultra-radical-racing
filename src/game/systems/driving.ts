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

export type PlayerInputReader = (playerIndex: number) => DriveInput;

export interface DrivingOptions {
  /** Disconnected remote human cars temporarily steered by AI during a multiplayer race. */
  takeovers?: ReadonlySet<CarEntity>;
}

/**
 * Fixed step 1: pick each car's input (AI or player), then run its handling (the car moves in the
 * physics system). Holds every car during countdown, and hands finished cars (including human players)
 * to cool-down AI cruising at `RACE.cooldownSpeedMul` with nitro off.
 */
export function drivingSystem(
  world: World,
  readPlayerInput: PlayerInputReader,
  opts: DrivingOptions = {},
): System {
  const cooldownAIs = new Map<CarEntity, AIDriver>();
  world.resetHooks.push(() => {
    cooldownAIs.clear();
  });

  function ensureAiFor(car: CarEntity, gridIndex: number): AIDriver {
    let ai = cooldownAIs.get(car);
    if (!ai) {
      const slot = gridSlot(gridIndex, world.cars.length, world.track.startS, world.players.length);
      // Fixed phase avoids consuming Math.random() mid-race on manual takeover.
      ai = new AIDriver(world.track, slot.aiLane, slot.skill, 0);
      ai.snapLane(car.phys.proj.lateral, car.phys.s);
      cooldownAIs.set(car, ai);
    }
    return ai;
  }

  return {
    step(dt) {
      const race = world.race;
      const held = race?.phase === 'countdown';
      const raceOver = race?.phase === 'finished';
      const singlePlayer = world.players.length === 1;
      const singleInput = singlePlayer ? readPlayerInput(0) : null;
      let fallbackPlayerIdx = 0;

      for (let k = 0; k < world.cars.length; k++) {
        const car = world.cars[k];
        const isHuman = car.role === 'player';
        const pIdx = isHuman ? (car.playerIndex ?? fallbackPlayerIdx++) : 0;
        let input: DriveInput;
        if (held) {
          // Hold every car on the grid during countdown. `handling.ts` reverses on brake at <= 0.5 m/s,
          // so only apply full brake while moving forward and zero out once stopped.
          input = car.phys.fwdSpeed > 0.5 ? HOLD_BRAKE : HOLD_STILL;
        } else {
          const carFinished = raceOver || race?.cars.get(car)?.finishTime != null;
          const isTakeover = Boolean(opts.takeovers?.has(car));
          if (carFinished) {
            let driver = car.driver;
            if (!driver && isHuman) {
              driver = ensureAiFor(car, k);
            }
            if (driver) {
              input = driver.drive(car.phys, world.physList, world.time, dt, RACE.cooldownSpeedMul);
              input.nitro = false;
            } else {
              input = HOLD_STILL;
            }
          } else if (isTakeover && !car.driver) {
            const driver = ensureAiFor(car, k);
            input = driver.drive(car.phys, world.physList, world.time, dt, 1, gapToNextRacer(world, car));
          } else {
            const d = car.driver;
            if (d) {
              input = d.drive(car.phys, world.physList, world.time, dt, 1, gapToNextRacer(world, car));
              if (isHuman && car === world.player) {
                input.nitro = (singleInput ?? readPlayerInput(pIdx)).nitro; // autopilot still lets you test nitro
              }
            } else {
              input = singleInput ?? readPlayerInput(pIdx);
            }
          }
        }
        world.inputs.set(car, input);
        car.phys.drive(input, dt, car.role === 'rival' ? car.driver?.driveModifiers?.(car.phys) : undefined);
      }
    },
  };
}
