// Sound-design maths: pure functions from game state to audio parameters. Node-safe (no Web
// Audio), so tests can pin the curves. The Web Audio graph lives in AudioEngine.ts.
import { DRIVETRAIN } from '../car/drivetrainConfig';
import { AUDIO } from './audioConfig';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Fundamental (firing) frequency in Hz for an engine at `rpm`. */
export function enginePitchHz(rpm: number): number {
  return ((Math.max(0, rpm) / 60) * AUDIO.engineCylinders) / 2;
}

/** rpm as 0 at idle .. 1 at redline. */
export function rpmNorm(rpm: number): number {
  return clamp01((rpm - DRIVETRAIN.idleRpm) / (DRIVETRAIN.redlineRpm - DRIVETRAIN.idleRpm));
}

/** Engine lowpass cutoff: opens with throttle and with rpm. */
export function engineFilterHz(rpm: number, throttle: number): number {
  return AUDIO.engineFilterBase + clamp01(throttle) * AUDIO.engineFilterThrottle + Math.max(0, rpm) * AUDIO.engineFilterRpm;
}

/** Engine loudness before the layer volume: louder on throttle and at high rpm. */
export function engineGain(rpm: number, throttle: number): number {
  const load = AUDIO.engineIdleGain + (1 - AUDIO.engineIdleGain) * clamp01(throttle);
  return load * (0.55 + 0.45 * rpmNorm(rpm));
}

/** Multiplier on engine volume after a shift: dips right at the shift, then recovers. */
export function shiftDip(sinceShift: number): number {
  if (!(sinceShift >= 0)) return 1;
  return 1 - AUDIO.shiftDipDepth * Math.exp(-sinceShift / AUDIO.shiftDipTime);
}

/** Extra rpm on a downshift, a rev blip that dies away. */
export function downshiftBlip(sinceShift: number): number {
  if (!(sinceShift >= 0)) return 0;
  return AUDIO.downshiftBlipRpm * Math.exp(-sinceShift / AUDIO.blipTime);
}

/** (speed / ref)², the shared shape of the wind curves. Capped so nitro speeds can't blow up. */
function windShape(speed: number): number {
  const k = Math.max(0, speed) / AUDIO.windRefSpeed;
  return Math.min(2, k * k);
}

/** Wind loudness before the layer volume: roughly speed². */
export function windGain(speed: number): number {
  return AUDIO.windGain * windShape(speed);
}

/** Wind lowpass cutoff: opens steeply with speed. */
export function windFilterHz(speed: number): number {
  return AUDIO.windFilterMin + (AUDIO.windFilterMax - AUDIO.windFilterMin) * Math.min(1, windShape(speed));
}

/** Tyre screech loudness: silent unless drifting, then follows slip and speed. */
export function screechGain(drifting: boolean, slip: number, speed: number): number {
  if (!drifting) return 0;
  const s = clamp01((slip - AUDIO.screechSlipStart) / (AUDIO.screechSlipFull - AUDIO.screechSlipStart));
  return AUDIO.screechGain * s * clamp01(speed / AUDIO.screechMinSpeed);
}

/** Screech bandpass centre: a harder slide screams higher. */
export function screechFilterHz(slip: number): number {
  return 1300 + 1500 * clamp01(slip / AUDIO.screechSlipFull);
}

/** Whoosh strength for a near-miss: louder for cars than for walls. */
export function whooshStrength(kind: 'wall' | 'car'): number {
  return kind === 'car' ? AUDIO.whooshCar : AUDIO.whooshWall;
}

/** Crunch strength 0..1 from a wall impact speed (m/s). Taps below the minimum are silent. */
export function wallCrunchStrength(impact: number): number {
  return impact < AUDIO.crunchMinImpact ? 0 : clamp01(impact / AUDIO.crunchFullImpact);
}

/** Crunch strength 0..1 from a car-car impulse (m/s). */
export function carCrunchStrength(impulse: number): number {
  return impulse < AUDIO.crunchMinImpact * 0.5 ? 0 : clamp01(impulse / AUDIO.crunchFullImpulse);
}
