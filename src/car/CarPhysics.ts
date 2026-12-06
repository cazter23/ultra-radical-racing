import { NITRO } from './nitroConfig';
import { applyGrip, longitudinal, steerAndYaw } from './handling';
import { integrate } from './integrate';
import { bumpCars, collideWalls } from './collision';
import { carsWithin, relativeSpeed, wallGap } from './proximity';
import { drainNitro, fillCarNearMiss, fillNitro } from './nitro';
import type { DriveInput } from '../input/Keyboard';
import { Track, type TrackProjection } from '../track/Track';

/**
 * Arcade car model on a flat XZ plane. Owns the car state; the work is done by
 * plain functions in handling, integrate, collision, proximity and nitro.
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

  /**
   * One fixed step, in this order: steer/yaw → grip → nitro drain → longitudinal
   * → integrate → walls → nitro fill. Rapier replaces integrate + walls (and
   * `collideCars`' bump); handling and nitro stay.
   */
  step(inp: DriveInput, dt: number) {
    this.t += dt;
    this.prevX = this.x;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.wallImpact = 0;
    this.nearMissWall = false;

    const grip = steerAndYaw(this, inp, dt);
    const frame = applyGrip(this, grip, dt);
    const vmax = drainNitro(this, inp, dt);
    longitudinal(this, frame, inp, this.boosting, vmax, dt);

    integrate(this, dt);

    this.track.project(this.x, this.z, this.proj.index, this.proj);
    if (collideWalls(this, this.track)) this.lastWallT = this.t;

    fillNitro(this, wallGap(this.track, this.proj.lateral), this.t - this.lastWallT, dt);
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
 * One pair loop: per pair, the bump response, then near-miss sensing + fill if the
 * cars didn't touch. Two passes would change results when 3+ cars bunch up.
 */
export function collideCars(cars: CarPhysics[], dt: number): CarContact[] {
  const contacts: CarContact[] = [];
  for (const c of cars) c.nearMissCar = false;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      // Broad phase is the near-miss radius (it's larger than a bump), as before the split.
      if (!carsWithin(a, b, NITRO.carNearMissDist)) continue;
      if (bumpCars(a, b, contacts)) continue;
      const rel = relativeSpeed(a, b);
      fillCarNearMiss(a, rel, dt);
      fillCarNearMiss(b, rel, dt);
    }
  }
  return contacts;
}
