// Pure maths for the speed lines (wind streaks). Node-safe.
import { SPEED_LINES } from './renderConfig';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * How strong the speed lines are: 0 below `startKmh`, ramping to 1 at `fullKmh`, with a boost
 * while nitro is on (so it can exceed 1). `boost` is 0..1.
 */
export function speedLineLevel(kmh: number, boost: number): number {
  const t = clamp01((kmh - SPEED_LINES.startKmh) / (SPEED_LINES.fullKmh - SPEED_LINES.startKmh));
  return t * t * (3 - 2 * t) * (1 + SPEED_LINES.nitroBoost * clamp01(boost));
}

/** How many streaks of a pool of `pool` are alive at this level. */
export function streakCount(level: number, pool: number): number {
  return Math.round(pool * Math.min(1, Math.max(0, level)) * SPEED_LINES.density);
}

/**
 * Streak length (m): a motion-blur trail, the distance the air point moves relative to the car in
 * `trailTime` seconds. Nitro stretches it.
 */
export function streakLength(speed: number, boost: number): number {
  return Math.max(0, speed) * SPEED_LINES.trailTime * (1 + SPEED_LINES.nitroBoost * clamp01(boost));
}

/** Where a streak spawns, relative to the car: metres ahead along its velocity, to the right, and up. */
export interface StreakSpot {
  ahead: number;
  lateral: number;
  height: number;
}

/**
 * Place a streak from four uniform randoms in [0, 1). Streaks stay to the sides of the car's path
 * (never in the lane ahead) and low (never in the sky), biased towards the road surface.
 * `fresh` spreads them over the whole range (first appearance); otherwise they spawn far ahead and
 * fade in.
 */
export function streakSpawn(r0: number, r1: number, r2: number, r3: number, fresh: boolean, out: StreakSpot): StreakSpot {
  const side = r0 < 0.5 ? -1 : 1;
  out.lateral = side * (SPEED_LINES.sideMin + r1 * (SPEED_LINES.sideMax - SPEED_LINES.sideMin));
  out.height = SPEED_LINES.heightMin + (SPEED_LINES.heightMax - SPEED_LINES.heightMin) * r2 * r2;
  out.ahead = fresh ? r3 * SPEED_LINES.aheadMax : SPEED_LINES.aheadMax * (0.7 + 0.3 * r3);
  return out;
}

/** Brightness factor from how far ahead a streak is: fades in over the far 30%, so nothing pops. */
export function streakFade(ahead: number): number {
  return clamp01((SPEED_LINES.aheadMax - ahead) / (0.3 * SPEED_LINES.aheadMax));
}
