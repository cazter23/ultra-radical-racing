import type * as THREE from 'three';
import type { Car } from '../../car/Car';
import { ChaseCamera } from '../../camera/ChaseCamera';
import { CAMERA } from '../../camera/cameraConfig';
import type { GameBus } from '../events';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

/**
 * Frame system 2: chase camera. Wall-hit shake and the phase 1 kicks (upshift, nitro ignition)
 * come from events, player only. Speed shake and acceleration lag live inside the camera.
 */
export function cameraSystem(
  world: World<Car>,
  bus: GameBus,
  camera: THREE.PerspectiveCamera,
  targetCar: Car = world.player,
) {
  const chase = new ChaseCamera(camera);
  const offs = [
    bus.on('wallHit', ({ car, impact }) => {
      if (car === targetCar && impact > 3) chase.addShake(Math.min(1, impact / 25));
    }),
    // Landing is impact feedback like wallHit, so it ignores FX.enabled (decision 0011 §5).
    bus.on('landing', ({ car, impact }) => {
      if (car === targetCar && impact > 3) chase.addShake(Math.min(1, impact / 25));
    }),
    // Car/traffic crash shake is impact feedback like wallHit/landing (decision 0012 §4).
    bus.on('carHit', ({ a, b, impulse }) => {
      if ((a === targetCar || b === targetCar) && impulse > 1.5) chase.addShake(Math.min(1, impulse / 18));
    }),
    bus.on('gearShift', ({ car, up }) => {
      chase.effectsOn = FX.enabled;
      if (car === targetCar && up) chase.kick(CAMERA.gearKickFov, CAMERA.gearKickShake, CAMERA.gearKickBack);
    }),
    bus.on('nitroStart', ({ car }) => {
      chase.effectsOn = FX.enabled;
      if (car === targetCar) chase.kick(CAMERA.nitroKickFov, CAMERA.nitroKickShake, CAMERA.nitroKickBack);
    }),
  ];
  const reset = () => {
    targetCar.syncVisual?.(1, 0, 0);
    chase.snap(targetCar);
  };
  world.resetHooks.push(reset);
  const system: System = {
    frame(dt) {
      chase.effectsOn = FX.enabled;
      chase.update(targetCar, dt);
    },
    dispose() {
      for (const off of offs) off();
      const index = world.resetHooks.indexOf(reset);
      if (index >= 0) world.resetHooks.splice(index, 1);
    },
  };
  return { system, chase };
}
