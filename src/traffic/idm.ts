import { CAR } from '../car/carConfig';
import { NITRO } from '../car/nitroConfig';
import { TRAFFIC } from './trafficConfig';

/**
 * IDM car-following model and longitudinal pedal inversion (decision 0012 §2).
 * Pure, allocation-free functions; every constant is read from `TRAFFIC`, `CAR` or `NITRO`
 * at the point of use.
 */

/** Caller-owned output for longitudinal pedal commands. */
export interface PedalOutput {
  throttle: number; // 0..1
  brake: number; // 0..1
}

/** Allocates a reusable `PedalOutput` once at setup. */
export function createPedalOutput(): PedalOutput {
  return { throttle: 0, brake: 0 };
}

/**
 * IDM desired bumper-to-bumper gap `g*` (metres):
 * `g* = s0 + max(0, v·T + v(v − w) / (2√(ab)))`
 */
export function idmDesiredGap(v: number, leaderSpeed: number): number {
  const s0 = TRAFFIC.idmMinGap;
  const T = TRAFFIC.idmTimeHeadway;
  const a = TRAFFIC.idmAccel;
  const b = TRAFFIC.idmComfortDecel;
  const ownV = Math.max(0, v);
  const dv = ownV - leaderSpeed;
  const dynamic = ownV * T + (ownV * dv) / (2 * Math.sqrt(a * b));
  return s0 + (dynamic > 0 ? dynamic : 0);
}

/**
 * IDM requested longitudinal acceleration (m/s²):
 * `a [1 − (v / vTarget)^4 − (g* / max(g, 0.1))²]`, omitting the gap term when `leaderGap` is
 * omitted or non-finite (empty lane), clamped below at `-TRAFFIC.idmMaxBrake`.
 */
export function idmAcceleration(
  v: number,
  vTarget: number,
  leaderGap?: number,
  leaderSpeed?: number,
): number {
  const a = TRAFFIC.idmAccel;
  const maxBrake = TRAFFIC.idmMaxBrake;
  const ownV = Math.max(0, v);

  let freeTerm: number;
  if (vTarget <= 0) {
    if (ownV <= 0) {
      freeTerm = 0;
    } else {
      return -maxBrake;
    }
  } else {
    freeTerm = 1 - Math.pow(ownV / vTarget, TRAFFIC.idmAccelExp);
  }

  let interactionTerm = 0;
  if (leaderGap !== undefined && Number.isFinite(leaderGap)) {
    const gStar = idmDesiredGap(ownV, leaderSpeed ?? 0);
    const gap = Math.max(leaderGap, TRAFFIC.idmGapFloor);
    const ratio = gStar / gap;
    interactionTerm = ratio * ratio;
  }

  const raw = a * (freeTerm - interactionTerm);
  return raw < -maxBrake ? -maxBrake : raw;
}

/**
 * Translates a requested longitudinal acceleration (m/s²) into `{ throttle, brake }` against
 * the shared longitudinal model in `car/handling.ts`:
 * - compensates aerodynamic/rolling drag (`CAR.drag`) while cruising so steady speed holds accurately
 * - accounts for `CAR.accel * (1 - (v / vmax)²)` thrust roll-off, `CAR.brake`, `NITRO` boost when
 *   enabled, overspeed bleed and lift-off drag (`TRAFFIC.coastDragExtra`)
 * - holds zero input once stopped or below `TRAFFIC.stopBrakeSpeed` so braking never engages reverse
 */
export function accelToPedals(
  requestedAccel: number,
  speed: number,
  out: PedalOutput,
  boosting = false,
): PedalOutput {
  const clampedAccel = Math.max(-TRAFFIC.idmMaxBrake, requestedAccel);
  const v = Math.max(0, speed);

  // Hold zero input once stopped with non-positive acceleration request.
  if (speed <= TRAFFIC.stopSpeed && clampedAccel <= 0) {
    out.throttle = 0;
    out.brake = 0;
    return out;
  }

  const vmax = boosting ? CAR.maxSpeed * NITRO.speedMult : CAR.maxSpeed;
  const extraAccel = boosting && v < vmax ? NITRO.extraAccel : 0;
  const baseDrag = v * CAR.drag;
  const neededThrust = clampedAccel + baseDrag - extraAccel;

  if (neededThrust > 0 && v < vmax) {
    const r = v / vmax;
    const availAccel = CAR.accel * (1 - r * r);
    if (availAccel > 0) {
      const t = neededThrust / availAccel;
      out.throttle = t > 1 ? 1 : t;
      out.brake = 0;
      return out;
    }
  }

  // Deceleration / coasting branch.
  out.throttle = 0;

  // Never press brake at or below handling.ts's reverse threshold (0.5 m/s).
  if (speed <= TRAFFIC.stopBrakeSpeed) {
    out.brake = 0;
    return out;
  }

  const coastDrag = v * (CAR.drag + TRAFFIC.coastDragExtra);
  const overspeedBleed = v > vmax ? (v - vmax) * TRAFFIC.overspeedBleedRate : 0;
  const passiveDecel = coastDrag + overspeedBleed;
  const neededBrake = -clampedAccel - passiveDecel;

  if (neededBrake > 0 && CAR.brake > 0) {
    const b = neededBrake / CAR.brake;
    out.brake = b > 1 ? 1 : b;
  } else {
    out.brake = 0;
  }
  return out;
}
