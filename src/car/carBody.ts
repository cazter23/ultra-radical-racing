import type { Track } from '../track/Track';

/**
 * The car's footprint, shared by collision (which Rapier replaces) and near-miss
 * sensing (which stays). Values are unchanged from the original CarPhysics.
 */

/** Car radius for car-vs-car bumps (m). */
export const CAR_RADIUS = 1.5;

/** Furthest the car's centre may sit from the centreline before it touches a wall (m). */
export function wallLimit(track: Track) {
  return track.halfWidth + 0.4 - 1.1;
}
