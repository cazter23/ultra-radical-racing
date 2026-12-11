import type * as THREE from 'three';
import { disposeEnvironment, prepareSunMeshes, updateSunShadow } from '../../render/environment';
import type { createPostFx } from '../../render/postfx';
import type { System } from '../system';

/** Frame system 5 (last): draw through the post-fx composer. */
export function renderSystem(fx: ReturnType<typeof createPostFx>, scene: THREE.Scene, player: THREE.Object3D): System {
  prepareSunMeshes(scene);
  return {
    frame(dt) {
      updateSunShadow(fx.composer.renderer, player);
      fx.composer.render(dt);
    },
    dispose: disposeEnvironment,
  };
}
