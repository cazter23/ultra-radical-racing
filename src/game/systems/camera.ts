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
export function cameraSystem(world: World<Car>, bus: GameBus, camera: THREE.PerspectiveCamera) {
  const chase = new ChaseCamera(camera);
  bus.on('wallHit', ({ car, impact }) => {
    if (car === world.player && impact > 3) chase.addShake(Math.min(1, impact / 25));
  });
  // TODO(E5): subscribe to `landing` once E5 adds it to GameEvents — impact-style shake
  // scaling with `impact` (like `wallHit`), ignoring `FX.enabled`.
  bus.on('gearShift', ({ car, up }) => {
    chase.effectsOn = FX.enabled;
    if (car === world.player && up) chase.kick(CAMERA.gearKickFov, CAMERA.gearKickShake, CAMERA.gearKickBack);
  });
  bus.on('nitroStart', ({ car }) => {
    chase.effectsOn = FX.enabled;
    if (car === world.player) chase.kick(CAMERA.nitroKickFov, CAMERA.nitroKickShake, CAMERA.nitroKickBack);
  });
  const system: System = {
    frame(dt) {
      chase.effectsOn = FX.enabled;
      chase.update(world.player, dt);
    },
  };
  return { system, chase };
}
