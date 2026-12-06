// Maths for the sampled engine: which loops play, how loud, and how fast. Pure and Node-safe, so tests
// pin it; AudioEngine.ts only applies the numbers. See docs/decisions/0007-engine-samples.md.

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Equal-power crossfade weights for loops recorded at `rpms` (sorted ascending), written into `out`
 * (same length, reused so nothing allocates). Returns `out`.
 *
 * - Only the two loops either side of `rpm` get weight; the squares of their weights sum to 1.
 * - Below the lowest or above the highest loop, the nearest loop has weight 1.
 * - Position between two loops is measured in log rpm (pitch), and the fade happens over the middle
 *   `width` of the gap: 1 fades across the whole gap, 0 is a hard switch at the midpoint.
 */
export function crossfadeWeights(rpm: number, rpms: readonly number[], width: number, out: number[]): number[] {
  const n = rpms.length;
  for (let i = 0; i < n; i++) out[i] = 0;
  if (n === 0) return out;
  if (!(rpm > rpms[0])) {
    out[0] = 1;
    return out;
  }
  if (rpm >= rpms[n - 1]) {
    out[n - 1] = 1;
    return out;
  }
  let lo = 0;
  while (rpms[lo + 1] <= rpm) lo++;
  const hi = lo + 1;
  const t = Math.log(rpm / rpms[lo]) / Math.log(rpms[hi] / rpms[lo]);
  const w = clamp01(width);
  const u = w > 0 ? clamp01((t - (0.5 - w / 2)) / w) : t < 0.5 ? 0 : 1;
  out[lo] = Math.cos((u * Math.PI) / 2);
  out[hi] = Math.sin((u * Math.PI) / 2);
  return out;
}

export interface RateResult {
  /** playbackRate to apply. */
  rate: number;
  /** True when rpm / sampleRpm fell outside the allowed shift and was clamped. */
  clamped: boolean;
}

/**
 * Playback rate for a loop recorded at `sampleRpm` to sound like `rpm`: `rpm / sampleRpm`, kept within
 * [1 - maxDown, 1 + maxUp] so a loop is never stretched into a chipmunk or a slur. Writes into `out`.
 */
export function playbackRate(
  rpm: number,
  sampleRpm: number,
  maxUp: number,
  maxDown: number,
  out: RateResult = { rate: 1, clamped: false },
): RateResult {
  const raw = Math.max(0, rpm) / sampleRpm;
  const lo = Math.max(0.05, 1 - maxDown);
  const hi = 1 + Math.max(0, maxUp);
  out.rate = raw < lo ? lo : raw > hi ? hi : raw;
  out.clamped = out.rate !== raw;
  return out;
}

/** Equal-power blend of the on-load and off-load sets by (smoothed) throttle 0..1. */
export function loadWeights(throttle: number, out: { on: number; off: number }): { on: number; off: number } {
  const t = clamp01(throttle);
  out.on = Math.sin((t * Math.PI) / 2);
  out.off = Math.cos((t * Math.PI) / 2);
  return out;
}
