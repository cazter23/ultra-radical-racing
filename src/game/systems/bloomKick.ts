import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Car } from '../../car/Car';
import { RENDER } from '../../render/renderConfig';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

/** Frame system 3: bloom swells while the player boosts. */
export function bloomKickSystem(world: World<Car>, bloom: UnrealBloomPass): System {
  return {
    frame() {
      bloom.strength = RENDER.bloomStrength + (FX.enabled ? RENDER.bloomNitroAdd * world.player.boostVis : 0);
    },
  };
}
