// Pure maths for the speed-feel camera effects. Node-safe.
import { CAMERA } from './cameraConfig';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Integer lattice hash -> [-1, 1]. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/**
 * Smooth 1-D value noise in [-1, 1], continuous in `x`. `seed` picks an independent stream. Used
 * instead of per-frame random so the shake is a smooth wobble, not jitter.
 */
export function smoothNoise(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i + seed * 57.3);
  const b = hash(i + 1 + seed * 57.3);
  return a + (b - a) * u;
}

/** Steady shake amplitude (m) from speed (km/h) and boost (0..1): none below shakeStartKmh. */
export function shakeAmplitude(kmh: number, boost: number): number {
  const k = smoothstep(CAMERA.shakeStartKmh, CAMERA.shakeFullKmh, kmh);
  return CAMERA.shakeAmount * k + CAMERA.shakeBoost * clamp(boost, 0, 1);
}

/** Camera distance offset (m) from smoothed longitudinal acceleration: + when accelerating. */
export function lagOffset(smoothedAccel: number): number {
  return clamp(smoothedAccel / CAMERA.lagRefAccel, -1, 1) * CAMERA.lagDistance;
}
