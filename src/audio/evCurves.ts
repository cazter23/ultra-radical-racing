// Sound-design maths for the electric motor voice (decision 0008): pure functions from speed and
// throttle to pitch and gain. Node-safe, so tests pin them; AudioEngine.ts builds the oscillators.
//
// Modelled on a real electric sports car. An EV has one fixed gear, so the motor turns in
// proportion to road speed: every tone follows speed, not the cosmetic gearbox rpm, and there are
// no shifts. What you hear:
// - the motor's electromagnetic whine: clean tones (an order and its double), loud under torque,
//   much quieter when lifted (regen);
// - the reduction gear's whine at a non-integer ratio below it, with ripple at shaft rate;
// - at low speed, the inverter's faint whistle, which falls in pitch as the car speeds up;
// - tyre roar on the road, which grows with speed;
// - a low "sport sound" layer pitched from the motor, like the optional sound on cars such as the
//   Porsche Taycan, for weight;
// - below ~30 km/h, the pedestrian warning hum real EVs must make.
import { AUDIO } from './audioConfig';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const pos = (v: number) => Math.max(0, v);

/** Motor electromagnetic whine (Hz): proportional to road speed (m/s), zero at a standstill. */
export function evMotorHz(speed: number): number {
  return AUDIO.evWhineHzPerMps * pos(speed);
}

/** Torque the motor is making 0..1: full on throttle, `evRegenLoad` when lifted (regen braking). */
export function evLoad(throttle: number): number {
  return AUDIO.evRegenLoad + (1 - AUDIO.evRegenLoad) * clamp01(throttle);
}

/** Fades the tonal layers in from a standstill: a motor turning slowly is near-silent. */
function spinUp(speed: number): number {
  return Math.sqrt(clamp01(pos(speed) / AUDIO.evWhineFullSpeed));
}

/** Motor whine loudness before the layer volume: follows torque, and grows as the motor spins up. */
export function evWhineGain(speed: number, throttle: number): number {
  return evLoad(throttle) * spinUp(speed);
}

/** Reduction-gear whine (Hz): a fixed, non-integer multiple of the motor whine. */
export function evGearHz(speed: number): number {
  return evMotorHz(speed) * AUDIO.evGearOrder;
}

/** Gear whine loudness: gears whine under drive and under regen alike, a bit more under load. */
export function evGearGain(speed: number, throttle: number): number {
  return AUDIO.evGearGain * (0.6 + 0.4 * evLoad(throttle)) * spinUp(speed);
}

/** Gear-whine ripple rate (Hz): shaft rotation, so it is roughness at speed, not a slow wobble. */
export function evGearRippleHz(speed: number): number {
  return evMotorHz(speed) * AUDIO.evGearRippleOrder;
}

/** Inverter whistle (Hz): a switching sideband, so it falls as the motor speeds up. */
export function evInverterHz(speed: number): number {
  return Math.max(AUDIO.evInverterMinHz, AUDIO.evInverterHz - AUDIO.evInverterFall * evMotorHz(speed));
}

/** Inverter whistle loudness: only when moving slowly under torque, gone by evInverterFadeSpeed. */
export function evInverterGain(speed: number, throttle: number): number {
  const moving = clamp01(pos(speed) / 1.5);
  return AUDIO.evInverterGain * clamp01(throttle) * moving * clamp01(1 - pos(speed) / AUDIO.evInverterFadeSpeed);
}

/** Sport-sound layer pitch (Hz): low, and tied to the motor so it rises with speed. */
export function evBodyHz(speed: number): number {
  return AUDIO.evBodyBaseHz + evMotorHz(speed) * AUDIO.evBodyRatio;
}

/** Sport-sound loudness: mostly throttle, with a little kept on a lift. */
export function evBodyGain(speed: number, throttle: number): number {
  const launch = 0.4 + 0.6 * clamp01(pos(speed) / 6); // a standing start still has some
  return AUDIO.evBodyGain * (0.25 + 0.75 * clamp01(throttle)) * launch;
}

/** Tyre roar loudness: grows a bit faster than linearly with speed, capped at nitro speeds. */
export function evRoadGain(speed: number): number {
  const k = pos(speed) / AUDIO.evRoadRefSpeed;
  return AUDIO.evRoadGain * Math.min(1.6, Math.pow(k, 1.3));
}

/** Low-speed warning hum: full at a standstill, gone by evAvasFadeSpeed (~30 km/h). */
export function evAvasGain(speed: number): number {
  return AUDIO.evAvasGain * clamp01(1 - pos(speed) / AUDIO.evAvasFadeSpeed);
}

/** Warning hum pitch (Hz): a slight rise as the car pulls away. */
export function evAvasHz(speed: number): number {
  return AUDIO.evAvasHz * (1 + 0.25 * clamp01(pos(speed) / AUDIO.evAvasFadeSpeed));
}
