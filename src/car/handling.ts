import type { CarStats } from './carStats';
import { CAR } from './carConfig';
import type { DriveInput } from '../input/Keyboard';

/**
 * Handling: steering ramp, yaw, the grip model (decision 0002), longitudinal
 * accel/brake/drag and drift detection. Plain functions over the car state; they
 * produce the new velocity but never move the car (that's `integrate`).
 * Conventions: heading h → forward f = (sin h, cos h), right r = (-cos h, sin h).
 * Positive steer (right) decreases h.
 */

/** What steering and yaw read and write. */
export interface SteerState {
  readonly stats: CarStats;
  heading: number;
  vx: number;
  vz: number;
  yawRate: number;
  steer: number;
  slip: number;
  handbraking: boolean;
  driftInputActive: boolean;
}

/** Ramps the steering, sets the handbrake flag, turns the car. Returns the grip for this step. */
export function steerAndYaw(c: SteerState, inp: DriveInput, dt: number): number {
  const fwd0 = c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading);
  c.handbraking = inp.handbrake && fwd0 > 10;
  // Retain snappy control through countersteering/recovery, without changing crash slides.
  c.driftInputActive = c.handbraking || (c.driftInputActive && c.slip > c.stats.driftSlipAngle && fwd0 > 10);
  // Ramp toward the key quickly; return to centre even faster so the car settles.
  const returning = Math.abs(inp.steer) < Math.abs(c.steer) || inp.steer * c.steer < 0;
  const steerK = c.driftInputActive
    ? (returning ? c.stats.driftSteerReturn : c.stats.driftSteerResponse)
    : (returning ? c.stats.steerReturn : c.stats.steerResponse);
  c.steer += (inp.steer - c.steer) * Math.min(1, steerK * dt);
  const speedRatio = Math.min(1, Math.abs(fwd0) / c.stats.maxSpeed);

  // Sliding only starts from the handbrake; normal turns stay planted (their
  // slip stays under driftSlipAngle). Once a drift is going, grip eases back
  // in as the slip shrinks, so releasing Shift doesn't snap the car straight.
  const holdK = Math.min(1, Math.max(0, (c.slip - c.stats.driftSlipAngle) / 0.15));
  const grip = c.handbraking ? c.stats.handbrakeGrip : c.stats.grip + (c.stats.driftHoldGrip - c.stats.grip) * holdK;

  // Extra yaw only in a real drift (beyond the drift threshold), so normal
  // cornering doesn't feed back into itself.
  const driftAmt = c.handbraking ? 1 : Math.min(1, Math.max(0, (c.slip - c.stats.driftSlipAngle) / 0.2));
  let rate = c.stats.steerRateLow + (c.stats.steerRateHigh - c.stats.steerRateLow) * speedRatio;
  rate *= Math.min(1, Math.abs(fwd0) / 8); // no spinning on the spot
  rate *= 1 + (c.stats.driftSteerBoost - 1) * driftAmt;
  const targetYaw = -c.steer * rate * Math.sign(fwd0 || 1);
  const yawResponse = c.driftInputActive ? c.stats.driftYawResponse : c.stats.yawResponse;
  c.yawRate += (targetYaw - c.yawRate) * Math.min(1, yawResponse * dt);
  c.heading += c.yawRate * dt;
  return grip;
}

/** The car's body frame after grip, handed from `applyGrip` to `longitudinal`. */
export interface BodyFrame {
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  /** Forward speed after grip. */
  fwd: number;
  /** Lateral speed after grip (+ = right). */
  lat: number;
}

/** What grip reads and writes. */
export type GripState = Pick<SteerState, 'heading' | 'vx' | 'vz' | 'stats'>;

/**
 * Arcade model: grip rotates the velocity *direction* toward the nose, so
 * speed survives a drift. Slip is capped so a drift can never become a spin.
 */
export function applyGrip(c: GripState, grip: number, dt: number, out?: BodyFrame): BodyFrame {
  const fx = Math.sin(c.heading);
  const fz = Math.cos(c.heading);
  const rx = -fz;
  const rz = fx;
  let spd = Math.hypot(c.vx, c.vz);
  if (spd > 3 && c.vx * fx + c.vz * fz > 0) {
    const velAngle = Math.atan2(c.vx, c.vz);
    let slip = Math.atan2(Math.sin(velAngle - c.heading), Math.cos(velAngle - c.heading));
    slip *= Math.exp(-grip * dt);
    slip = Math.max(-c.stats.maxSlip, Math.min(c.stats.maxSlip, slip));
    spd -= spd * c.stats.slideScrub * Math.abs(slip) * dt;
    const a = c.heading + slip;
    c.vx = Math.sin(a) * spd;
    c.vz = Math.cos(a) * spd;
  } else {
    // Slow / reversing: plain lateral damping.
    const f0 = c.vx * fx + c.vz * fz;
    const l0 = (c.vx * rx + c.vz * rz) * Math.exp(-c.stats.grip * dt);
    c.vx = fx * f0 + rx * l0;
    c.vz = fz * f0 + rz * l0;
  }
  const fwd = c.vx * fx + c.vz * fz;
  const lat = c.vx * rx + c.vz * rz;
  if (out) {
    out.fx = fx;
    out.fz = fz;
    out.rx = rx;
    out.rz = rz;
    out.fwd = fwd;
    out.lat = lat;
    return out;
  }
  return { fx, fz, rx, rz, fwd, lat };
}

/** What the longitudinal step reads and writes. */
export interface LongitudinalState {
  readonly stats: CarStats;
  vx: number;
  vz: number;
  handbraking: boolean;
  slip: number;
  drifting: boolean;
  longAccel: number;
  fwdSpeed: number;
  latSpeed: number;
}

/**
 * Throttle, nitro thrust, top-speed bleed, brake/reverse and drag along the nose,
 * then drift detection (sets `slip` and `drifting`) and the new velocity.
 * `boosting` and `vmax` come from nitro; handling doesn't decide them.
 */
export function longitudinal(
  c: LongitudinalState,
  frame: BodyFrame,
  inp: DriveInput,
  boosting: boolean,
  vmax: number,
  dt: number,
  gradeAccel = 0,
  accelMultiplier = 1,
) {
  const { fx, fz, rx, rz, lat } = frame;
  let fwd = frame.fwd;
  const fwdBefore = fwd;

  if (inp.throttle > 0 && fwd < vmax) {
    const r = Math.max(0, fwd) / vmax;
    fwd += c.stats.accel * accelMultiplier * inp.throttle * (1 - r * r) * dt;
  }
  if (boosting && fwd < vmax) fwd += c.stats.extraAccel * dt;
  if (fwd > vmax) fwd -= (fwd - vmax) * 1.2 * dt; // bleed off after boost ends
  if (inp.brake > 0) {
    if (fwd > 0.5) fwd = Math.max(0, fwd - c.stats.brake * inp.brake * dt);
    else fwd = Math.max(-c.stats.reverseMax, fwd - c.stats.accel * 0.5 * inp.brake * dt);
  }
  fwd -= fwd * (c.stats.drag + (inp.throttle > 0 ? 0 : 0.15)) * dt;
  if (c.handbraking) fwd -= fwd * c.stats.handbrakeDrag * dt;

  if (gradeAccel !== 0) fwd += gradeAccel * dt;

  c.slip = Math.atan2(Math.abs(lat), Math.max(Math.abs(fwd), 1));
  c.drifting = c.slip > c.stats.driftSlipAngle && fwd > 15;
  if (c.drifting) fwd -= fwd * c.stats.driftDrag * dt;

  c.longAccel = (fwd - fwdBefore) / dt;
  c.fwdSpeed = fwd;
  c.latSpeed = lat;
  c.vx = fx * fwd + rx * lat;
  c.vz = fz * fwd + rz * lat;
}

/**
 * Air control turns only the nose; no grip, brake, throttle, drag or drift detection.
 * Nitro still pushes along the nose, but only up to this step's boosted top speed `vmax`, as on the ground.
 */
export function steerInAir(c: SteerState & LongitudinalState, inp: DriveInput, boosting: boolean, vmax: number, dt: number) {
  c.driftInputActive = false;
  const before = c.heading;
  const direction = Math.atan2(c.vx, c.vz);
  c.steer = Math.max(-1, Math.min(1, inp.steer));
  const wanted = c.heading - c.steer * CAR.airYawRate * dt;
  const slip = Math.atan2(Math.sin(wanted - direction), Math.cos(wanted - direction));
  c.heading = wanted + Math.max(-c.stats.maxSlip, Math.min(c.stats.maxSlip, slip)) - slip;
  c.yawRate = Math.atan2(Math.sin(c.heading - before), Math.cos(c.heading - before)) / dt;
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  const fwd = c.vx * fx + c.vz * fz;
  const full = c.stats.extraAccel * dt;
  const push = boosting && fwd < vmax ? Math.min(full, vmax - fwd) : 0;
  if (push > 0) {
    c.vx += fx * push;
    c.vz += fz * push;
  }
  c.longAccel = push === full ? c.stats.extraAccel : push / dt;
  c.fwdSpeed = c.vx * fx + c.vz * fz;
  c.latSpeed = c.vx * -fz + c.vz * fx;
}
