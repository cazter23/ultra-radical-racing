import { CAR } from './carConfig';
import { NITRO } from './nitroConfig';
import type { DriveInput } from '../input/Keyboard';
import { Track, type TrackProjection } from '../track/Track';

/**
 * Arcade car model on a flat XZ plane.
 * Conventions: heading h → forward f = (sin h, cos h), right r = (-cos h, sin h).
 * Positive steer (right) decreases h.
 */
export class CarPhysics {
  x = 0;
  z = 0;
  heading = 0;
  vx = 0;
  vz = 0;
  yawRate = 0;
  steer = 0;

  prevX = 0;
  prevZ = 0;
  prevHeading = 0;

  fwdSpeed = 0;
  latSpeed = 0;
  slip = 0;
  longAccel = 0;
  drifting = false;
  handbraking = false;

  nitro = 0.35;
  boosting = false;
  nearMissWall = false;
  nearMissCar = false;

  wallImpact = 0; // impact speed this step (for camera shake)
  private lastWallT = -10;
  private t = 0;

  maxSpeedMul = 1; // AI skill
  proj: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };

  constructor(private track: Track) {}

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  placeAt(s: number, lateral: number) {
    const p = this.track.sampleAt(s, { x: 0, z: 0, tx: 0, tz: 1 });
    this.x = this.prevX = p.x - p.tz * lateral;
    this.z = this.prevZ = p.z + p.tx * lateral;
    this.heading = this.prevHeading = Math.atan2(p.tx, p.tz);
    this.vx = this.vz = this.yawRate = this.steer = 0;
    this.proj.index = -1;
    this.track.project(this.x, this.z, -1, this.proj);
  }

  step(inp: DriveInput, dt: number) {
    this.t += dt;
    this.prevX = this.x;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.wallImpact = 0;
    this.nearMissWall = false;

    // --- Steering / yaw --------------------------------------------------
    // Ramp toward the key quickly; return to centre even faster so the car settles.
    const returning = Math.abs(inp.steer) < Math.abs(this.steer) || inp.steer * this.steer < 0;
    const steerK = returning ? CAR.steerReturn : CAR.steerResponse;
    this.steer += (inp.steer - this.steer) * Math.min(1, steerK * dt);
    const fwd0 = this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
    const speedRatio = Math.min(1, Math.abs(fwd0) / CAR.maxSpeed);

    // Sliding only starts from the handbrake; normal turns stay planted (their
    // slip stays under driftSlipAngle). Once a drift is going, grip eases back
    // in as the slip shrinks, so releasing Shift doesn't snap the car straight.
    this.handbraking = inp.handbrake && fwd0 > 10;
    const holdK = Math.min(1, Math.max(0, (this.slip - CAR.driftSlipAngle) / 0.15));
    const grip = this.handbraking ? CAR.handbrakeGrip : CAR.grip + (CAR.driftHoldGrip - CAR.grip) * holdK;

    // Extra yaw only in a real drift (beyond the drift threshold), so normal
    // cornering doesn't feed back into itself.
    const driftAmt = this.handbraking
      ? 1
      : Math.min(1, Math.max(0, (this.slip - CAR.driftSlipAngle) / 0.2));
    let rate = CAR.steerRateLow + (CAR.steerRateHigh - CAR.steerRateLow) * speedRatio;
    rate *= Math.min(1, Math.abs(fwd0) / 8); // no spinning on the spot
    rate *= 1 + (CAR.driftSteerBoost - 1) * driftAmt;
    const targetYaw = -this.steer * rate * Math.sign(fwd0 || 1);
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, CAR.yawResponse * dt);
    this.heading += this.yawRate * dt;

    // --- Grip ---------------------------------------------------------------
    // Arcade model: grip rotates the velocity *direction* toward the nose, so
    // speed survives a drift. Slip is capped so a drift can never become a spin.
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = -fz;
    const rz = fx;
    let spd = Math.hypot(this.vx, this.vz);
    if (spd > 3 && this.vx * fx + this.vz * fz > 0) {
      const velAngle = Math.atan2(this.vx, this.vz);
      let slip = Math.atan2(Math.sin(velAngle - this.heading), Math.cos(velAngle - this.heading));
      slip *= Math.exp(-grip * dt);
      slip = Math.max(-CAR.maxSlip, Math.min(CAR.maxSlip, slip));
      spd -= spd * CAR.slideScrub * Math.abs(slip) * dt;
      const a = this.heading + slip;
      this.vx = Math.sin(a) * spd;
      this.vz = Math.cos(a) * spd;
    } else {
      // Slow / reversing: plain lateral damping.
      const f0 = this.vx * fx + this.vz * fz;
      const l0 = (this.vx * rx + this.vz * rz) * Math.exp(-CAR.grip * dt);
      this.vx = fx * f0 + rx * l0;
      this.vz = fz * f0 + rz * l0;
    }
    let fwd = this.vx * fx + this.vz * fz;
    const lat = this.vx * rx + this.vz * rz;
    const fwdBefore = fwd;

    // --- Nitro ------------------------------------------------------------
    this.boosting = inp.nitro && this.nitro > 0;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - NITRO.drainRate * dt);
    const vmax = CAR.maxSpeed * this.maxSpeedMul * (this.boosting ? NITRO.speedMult : 1);

    // --- Longitudinal -----------------------------------------------------
    if (inp.throttle > 0 && fwd < vmax) {
      const r = Math.max(0, fwd) / vmax;
      fwd += CAR.accel * inp.throttle * (1 - r * r) * dt;
    }
    if (this.boosting && fwd < vmax) fwd += NITRO.extraAccel * dt;
    if (fwd > vmax) fwd -= (fwd - vmax) * 1.2 * dt; // bleed off after boost ends
    if (inp.brake > 0) {
      if (fwd > 0.5) fwd = Math.max(0, fwd - CAR.brake * inp.brake * dt);
      else fwd = Math.max(-CAR.reverseMax, fwd - CAR.accel * 0.5 * inp.brake * dt);
    }
    fwd -= fwd * (CAR.drag + (inp.throttle > 0 ? 0 : 0.15)) * dt;
    if (this.handbraking) fwd -= fwd * CAR.handbrakeDrag * dt;

    this.slip = Math.atan2(Math.abs(lat), Math.max(Math.abs(fwd), 1));
    this.drifting = this.slip > CAR.driftSlipAngle && fwd > 15;
    if (this.drifting) fwd -= fwd * CAR.driftDrag * dt;

    this.longAccel = (fwd - fwdBefore) / dt;
    this.fwdSpeed = fwd;
    this.latSpeed = lat;
    this.vx = fx * fwd + rx * lat;
    this.vz = fz * fwd + rz * lat;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // --- Walls ------------------------------------------------------------
    const p = this.track.project(this.x, this.z, this.proj.index, this.proj);
    const limit = this.track.halfWidth + 0.4 - 1.1;
    const absLat = Math.abs(p.lateral);
    if (absLat > limit) {
      const side = Math.sign(p.lateral);
      const nx = -p.tz * side; // outward normal
      const nz = p.tx * side;
      const pen = absLat - limit;
      this.x -= nx * pen;
      this.z -= nz * pen;
      p.lateral -= side * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        const spd = Math.max(this.speed, 1);
        const impact = vn / spd; // sin of hit angle
        this.vx -= nx * vn * (1 + CAR.wallBounce);
        this.vz -= nz * vn * (1 + CAR.wallBounce);
        const scrub = 1 - CAR.wallScrub * impact;
        this.vx *= scrub;
        this.vz *= scrub;
        this.wallImpact = vn;
        // Nudge the nose back along the track so you glance off instead of sticking.
        const dir = this.vx * p.tx + this.vz * p.tz >= 0 ? 1 : -1;
        const target = Math.atan2(p.tx * dir, p.tz * dir);
        let d = target - this.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.heading += d * Math.min(1, 0.6 * impact + 0.05);
        this.yawRate *= 0.5;
      }
      this.lastWallT = this.t;
    }

    // --- Nitro fill -------------------------------------------------------
    if (fwd > NITRO.minSpeedForFill) {
      const speedK = Math.min(1, fwd / CAR.maxSpeed);
      if (this.drifting) this.nitro += NITRO.driftFill * Math.min(1, this.slip / 0.5) * speedK * dt;
      const gap = limit - Math.abs(p.lateral);
      if (gap < NITRO.wallNearMissDist && this.t - this.lastWallT > 0.4) {
        this.nitro += NITRO.wallNearMissFill * (1 - gap / NITRO.wallNearMissDist) * dt;
        this.nearMissWall = true;
      }
    }
    this.nitro = Math.min(1, this.nitro);
  }

  /** Track progress in metres, continuous across laps. */
  get s() {
    return this.proj.s;
  }
}

/** One car-vs-car bump that actually exchanged momentum this step. */
export interface CarContact {
  a: CarPhysics;
  b: CarPhysics;
  /** Velocity change applied to each car along the contact normal (m/s, unit mass). */
  impulse: number;
}

/**
 * Circle-vs-circle bumping between cars, plus car near-miss nitro.
 * Returns the bumps that exchanged momentum this step (empty almost always).
 */
export function collideCars(cars: CarPhysics[], dt: number): CarContact[] {
  const R = 1.5;
  const contacts: CarContact[] = [];
  for (const c of cars) c.nearMissCar = false;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > NITRO.carNearMissDist * NITRO.carNearMissDist) continue;
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d;
      const nz = dz / d;
      if (d < R * 2) {
        const pen = (R * 2 - d) / 2;
        a.x -= nx * pen;
        a.z -= nz * pen;
        b.x += nx * pen;
        b.z += nz * pen;
        const vrel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (vrel < 0) {
          const jImp = (-(1 + 0.3) * vrel) / 2;
          a.vx -= nx * jImp;
          a.vz -= nz * jImp;
          b.vx += nx * jImp;
          b.vz += nz * jImp;
          contacts.push({ a, b, impulse: jImp });
        }
      } else {
        const rel = Math.hypot(b.vx - a.vx, b.vz - a.vz);
        for (const c of [a, b]) {
          if (c.fwdSpeed > NITRO.minSpeedForFill && rel > 4) {
            c.nitro = Math.min(1, c.nitro + NITRO.carNearMissFill * dt);
            c.nearMissCar = true;
          }
        }
      }
    }
  }
  return contacts;
}
