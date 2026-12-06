import type { System } from '../system';
import type { World } from '../world';

/**
 * Fixed step 0 (before driving): updates the player-centred traffic spawn/recycle window,
 * activates/deactivates pooled civilian bodies, and rebuilds start-of-step lane occupancy
 * (including entrants). Exact no-op when traffic is disabled (`world.traffic === null`).
 */
export function trafficSystem(world: World): System {
  return {
    step() {
      world.traffic?.stepTraffic(world);
    },
  };
}
