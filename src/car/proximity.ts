import { NITRO } from './nitroConfig';
import { wallLimit } from './carBody';
import type { RaceRoute } from '../track/route';

/**
 * Near-miss sensing: how close the car is to a wall or another car. Rapier reports
 * contacts, not near-misses, so this stays ours.
 */

/** Space left between the car's side and the nearer wall (m), along the track normal. About 0 while touching. */
export function wallGap(track: RaceRoute, lateral: number, s = 0) {
  return Math.min(wallLimit(track, s, -1) + lateral, wallLimit(track, s, 1) - lateral);
}

type Body = { x: number; y?: number; z: number; vx: number; vz: number };

/** True if the two cars' centres are within `dist` metres. */
export function carsWithin(a: Body, b: Body, dist: number) {
  if (Math.abs((b.y ?? 0) - (a.y ?? 0)) > NITRO.carNearMissMaxDy) return false;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return !(dx * dx + dz * dz > dist * dist);
}

/** Speed of one car relative to the other (m/s). */
export function relativeSpeed(a: Body, b: Body) {
  return Math.hypot(b.vx - a.vx, b.vz - a.vz);
}
