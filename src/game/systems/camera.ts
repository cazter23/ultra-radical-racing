import type * as THREE from 'three';
import type { Car } from '../../car/Car';
import { ChaseCamera } from '../../camera/ChaseCamera';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

/** Frame system 2: chase camera. Shake comes from `wallHit` events (player only). */
export function cameraSystem(world: World<Car>, bus: GameBus, camera: THREE.PerspectiveCamera) {
  const chase = new ChaseCamera(camera);
  bus.on('wallHit', ({ car, impact }) => {
    if (car === world.player && impact > 3) chase.addShake(Math.min(1, impact / 25));
  });
  const system: System = {
    frame(dt) {
      chase.update(world.player, dt);
    },
  };
  return { system, chase };
}
