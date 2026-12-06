import type { TrafficVisuals } from '../../traffic/trafficVisuals';
import type { System } from '../system';

/** Frame system: interpolates active civilian traffic meshes between physics steps. */
export function trafficVisualsSystem(visuals: TrafficVisuals): System {
  return {
    frame(_dt, alpha) {
      visuals.sync(alpha);
    },
  };
}
