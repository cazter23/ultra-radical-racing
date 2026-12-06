import { wallLimit } from './carBody';
import type { Track } from '../track/Track';

/**
 * Near-miss sensing: how close the car is to a wall or another car. Kept out of
 * collision because Rapier reports contacts, not near-misses, so this stays when
 * Rapier replaces the collision response.
 */

/** Space left between the car and the nearer wall (m); negative never survives `collideWalls`. */
export function wallGap(track: Track, lateral: number) {
  return wallLimit(track) - Math.abs(lateral);
}

type Body = { x: number; z: number; vx: number; vz: number };

/** True if the two cars' centres are within `dist` metres. */
export function carsWithin(a: Body, b: Body, dist: number) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return !(dx * dx + dz * dz > dist * dist);
}

/** Speed of one car relative to the other (m/s). */
export function relativeSpeed(a: Body, b: Body) {
  return Math.hypot(b.vx - a.vx, b.vz - a.vz);
}
