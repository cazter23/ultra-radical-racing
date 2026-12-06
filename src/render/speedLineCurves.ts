// Pure maths for the speed lines. Node-safe.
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

/** Fraction of the streak pool alive at this level. */
export function speedLineDensity(level: number): number {
  return Math.min(1, level) * SPEED_LINES.density;
}

/** Streak length (m) at this level. */
export function speedLineLength(level: number): number {
  const t = Math.min(1 + SPEED_LINES.nitroBoost, level);
  return SPEED_LINES.lengthMin + (SPEED_LINES.lengthMax - SPEED_LINES.lengthMin) * t;
}
