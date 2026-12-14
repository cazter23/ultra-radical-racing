// Where an R reset puts the player across the road. Node-safe.
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from '../car/carBody';
import type { CarPhysics } from '../car/CarPhysics';
import { NetworkRoute } from '../track/NetworkRoute';
import { createSection } from '../track/route';
import type { World } from './world';

/** Centre distance (m) at which another vehicle counts as clear of the reset car: two capsules plus 1 m. */
const CLEARANCE = 2 * CAR_HALF_LENGTH + 1;
/** Vehicles further apart than this vertically are on another deck (bridge over street). */
const MAX_DY = 2.5;
/** Spacing of the lateral candidates (m). */
const STEP = 0.5;
/** Kept between the car's side and the road edge (m). */
const EDGE_MARGIN = 0.3;

const section = createSection();

function nearestGap(world: World, car: CarPhysics, x: number, y: number, z: number): number {
  let best = Infinity;
  const check = (o: CarPhysics) => {
    if (o === car || Math.abs(o.y - y) > MAX_DY) return;
    best = Math.min(best, Math.hypot(o.x - x, o.z - z));
  };
  for (const o of world.physList) check(o);
  const traffic = world.traffic?.avoidanceObstacles;
  if (traffic) for (const o of traffic) check(o.phys);
  return best;
}

/**
 * Lateral offset for resetting `car` at route distance `s`: the centreline when nothing is within
 * `CLEARANCE`, otherwise the nearest-to-centre clear spot across the road, otherwise the spot farthest
 * from every other entrant, civilian and wreck on the same deck. The reset never changes `s`, so race
 * progress and checkpoints are unaffected.
 */
export function resetLateral(world: World, car: CarPhysics, s: number): number {
  const splitId = world.track instanceof NetworkRoute
    ? world.track.legalSplitIdForHint(car.routeProjection.hint)
    : undefined;
  const sec = splitId
    ? (world.track as NetworkRoute).sampleBranchAtCanonicalS(splitId, s, section)
    : world.track.sampleAt(s, section);
  const minLat = -Math.max(0, sec.leftWidth - CAR_HALF_WIDTH - EDGE_MARGIN);
  const maxLat = Math.max(0, sec.rightWidth - CAR_HALF_WIDTH - EDGE_MARGIN);
  const y = sec.position.y;
  let best = 0;
  let bestGap = -Infinity;
  const reach = Math.max(-minLat, maxLat);
  for (let d = 0; d <= reach + 1e-9; d += STEP) {
    for (const lat of d === 0 ? [0] : [d, -d]) {
      if (lat < minLat || lat > maxLat) continue;
      const gap = nearestGap(world, car, sec.x - sec.tz * lat, y, sec.z + sec.tx * lat);
      if (gap >= CLEARANCE) return lat;
      if (gap > bestGap) {
        bestGap = gap;
        best = lat;
      }
    }
  }
  return best;
}
