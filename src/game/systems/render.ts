import type { createPostFx } from '../../render/postfx';
import type { System } from '../system';

/** Frame system 5 (last): draw through the post-fx composer. */
export function renderSystem(fx: ReturnType<typeof createPostFx>): System {
  return {
    frame(dt) {
      fx.composer.render(dt);
    },
  };
}
