import { NITRO } from './nitroConfig';
import { CAR } from './carConfig';
import { applyGrip, longitudinal, steerAndYaw, steerInAir } from './handling';
import { driveGround, updateSupport } from './ground';
import { wallResponse } from './collision';
import { CAR_HALF_WIDTH, createCarBody, yawRotation } from './carBody';
import { carsWithin, relativeSpeed, wallGap } from './proximity';
import { drainNitro, fillCarNearMiss, fillNitro } from './nitro';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { RAPIER } from '../physics/rapier';
import type { TrackProjection } from '../track/Track';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { createProjection, createSection } from '../track/route';

/**
 * Arcade car on a Rapier body (decision 0009). Owns the car state; handling, nitro and proximity
 * are plain functions over it, and Rapier moves the body and resolves contacts.
 * A fixed step for all cars is: `drive` each car (handling sets heading and velocity) →
 * `stepCars` (one Rapier step, read back, walls, car contacts) → `senseCars` (nitro fills,
 * near-misses).
 * Conventions: heading h → forward f = (sin h, cos h), right r = (-cos h, sin h).
 * Positive steer (right) decreases h.
 *
 * `x, z` are read back from the body after each step; move a car only with `placeAt`. `heading`,
 * `vx, vz` and `yawRate` belong to handling: they're written to the body before the Rapier step,
 * and after it the velocity takes the contact impulses and the wall response.
 */
export const STARTING_NITRO = 0.35;

export class CarPhysics {
  x = 0;
  z = 0;
  y = 0;
  vy = 0;
  heading = 0;
  vx = 0;
  vz = 0;
  yawRate = 0;
  steer = 0;

  prevX = 0;
  prevZ = 0;
  prevY = 0;
  prevHeading = 0;

  fwdSpeed = 0;
  latSpeed = 0;
  slip = 0;
  longAccel = 0;
  drifting = false;
  handbraking = false;

  nitro = STARTING_NITRO;
  boosting = false;
  nearMissWall = false;
  nearMissCar = false;

  // Ground support at the body origin (decision 0011).
  grounded = true;
  airborne = false;
  airTime = 0;
  landImpact = 0;
  /** Duration retained for the touchdown step, before airTime resets to zero. */
  landedAirTime = 0;
  private projectionValid = false;
  readonly support = { y: 0, nx: 0, ny: 1, nz: 0 };
  private readonly aheadSupport = { y: 0, nx: 0, ny: 1, nz: 0 };
  // Probe miss counters for the flat parity gate.
  supportMisses = 0;
  lookAheadMisses = 0;

  wallImpact = 0; // impact speed this step (for camera shake)
  /** Cars this one touched in the last step (read by near-miss sensing, which skips them). */
  readonly touching = new Set<CarPhysics>();
  private lastWallT = -10;
  private t = 0;

  maxSpeedMul = 1; // AI skill
  proj: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };

  /** Last confirmed 3D occurrence; reused as the next projection hint on network routes. */
  readonly routeProjection = createProjection();
  private readonly routeSection = createSection();

  private yLocked = false;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;

  constructor(
    private track: DrivingRoute,
    readonly physics: PhysicsWorld,
  ) {
    const { body, collider } = createCarBody(physics);
    this.body = body;
    this.collider = collider;
    this.syncYLock();
  }

  get isYLocked() {
    return this.yLocked;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  /**
   * Resets every physics field back to fresh-start defaults and recreates the Rapier body in
   * `this.physics` (called after `physics.reset()` during `restartRace`, before `placeAt`).
   */
  reset() {
    this.x = this.z = this.heading = 0;
    this.y = this.vy = this.prevY = 0;
    this.grounded = true;
    this.airborne = false;
    this.airTime = this.landImpact = this.landedAirTime = 0;
    this.projectionValid = false;
    this.support.y = this.support.nx = this.support.nz = 0;
    this.support.ny = 1;
    this.supportMisses = this.lookAheadMisses = 0;
    this.vx = this.vz = this.yawRate = this.steer = 0;
    this.prevX = this.prevZ = this.prevHeading = 0;
    this.fwdSpeed = this.latSpeed = this.slip = this.longAccel = 0;
    this.drifting = this.handbraking = false;
    this.nitro = STARTING_NITRO;
    this.boosting = this.nearMissWall = this.nearMissCar = false;
    this.wallImpact = 0;
    this.touching.clear();
    this.lastWallT = -10;
    this.t = 0;
    this.proj = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };
    this.routeProjection.s = this.routeProjection.u = this.routeProjection.lateral = this.routeProjection.surfaceY = 0;
    this.routeProjection.hint.occurrence = -1;
    this.routeProjection.hint.edgeId = '';
    this.routeProjection.hint.segment = -1;
    const { body, collider } = createCarBody(this.physics);
    this.body = body;
    this.collider = collider;
    this.yLocked = false;
    this.syncYLock();
  }

  /** Teleports the car onto the track, at rest. Also the AI's stuck reset. */
  placeAt(s: number, lateral: number) {
    const p = this.track.sampleAt(s, { x: 0, z: 0, tx: 0, tz: 1 });
    this.y = this.prevY = this.track instanceof NetworkRoute ? p.position.y : 0;
    this.vy = 0;
    this.grounded = true;
    this.airborne = false;
    this.airTime = this.landImpact = this.landedAirTime = 0;
    this.projectionValid = false;
    this.support.y = this.support.nx = this.support.nz = 0;
    this.support.ny = 1;
    this.supportMisses = this.lookAheadMisses = 0;
    this.x = this.prevX = p.x - p.tz * lateral;
    this.z = this.prevZ = p.z + p.tx * lateral;
    this.heading = this.prevHeading = Math.atan2(p.tx, p.tz);
    this.vx = this.vz = this.yawRate = this.steer = 0;
    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    if (this.track instanceof NetworkRoute) {
      this.physics.groundBelow(this.x, this.y + 0.1, this.z, 0.2, this.support);
    }
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncBody();
    this.proj.index = -1;
    if (this.track instanceof NetworkRoute) this.projectNetwork(false);
    else this.track.project(this.x, this.z, -1, this.proj);
  }

  /**
   * The handling half of a fixed step, in this order: steer/yaw → grip → nitro drain →
   * longitudinal. Writes the new heading and velocity to the body; the car moves in `stepCars`.
   */
  drive(inp: DriveInput, dt: number) {
    this.t += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.wallImpact = 0;
    this.nearMissWall = false;

    if (this.airborne) {
      drainNitro(this, inp, dt);
      steerInAir(this, inp, this.boosting, dt);
    } else {
      const grip = steerAndYaw(this, inp, dt);
      const frame = applyGrip(this, grip, dt);
      const vmax = drainNitro(this, inp, dt);
      let gradeAccel = 0;
      if (this.grounded) {
        const n = this.support;
        const slopeFwd = -(n.nx * frame.fx + n.nz * frame.fz) / n.ny;
        const noCreep = Math.abs(frame.fwd) < 0.5 && inp.throttle === 0 && Math.abs(slopeFwd) < 0.15;
        if (!noCreep) gradeAccel = -CAR.gravity * CAR.gradeFactor * slopeFwd / Math.sqrt(1 + slopeFwd * slopeFwd);
      }
      longitudinal(this, frame, inp, this.boosting, vmax, dt, gradeAccel);
    }
    const bodyVy = driveGround(this, this.physics, this.aheadSupport, dt);
    this.syncBody(bodyVy);
  }

  /**
   * After the Rapier step: read the position back, add the car-contact velocity change `dvx, dvz`
   * (unit mass, so impulse = Δv), project onto the track, then the wall response if a wall is touched.
   */
  afterStep(dvx: number, dvz: number, dvy: number, dt: number) {
    const p = this.body.translation();
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.vx += dvx;
    if (!this.grounded) this.vy += dvy;
    this.vz += dvz;
    if (!(this.track instanceof NetworkRoute)) {
      this.track.project(this.x, this.z, this.proj.index, this.proj);
    }
    const wall = this.physics.wallContact(this.collider, this.grounded ? undefined : this.readVerticalWallVelocity);
    if (wall) {
      this.lastWallT = this.t;
      wallResponse(this, wall.nx, wall.nz);
    }
    this.probeGround(dt);
    if (!this.grounded && (this.airTime > 3 || this.y < this.physics.lowestGroundY - 20)) {
      this.placeAt(this.proj.s, this.proj.lateral);
    }
    if (this.track instanceof NetworkRoute && this.grounded) this.projectNetwork(true);
    this.syncBody();
  }

  private projectNetwork(useHint: boolean) {
    if (!(this.track instanceof NetworkRoute)) return;
    const projected = this.track.project(this.x, this.y, this.z,
      useHint ? this.routeProjection.hint : undefined, this.routeProjection);
    this.projectionValid = projected !== undefined;
    if (!projected) return; // Preserve the last confirmed projection on a miss.
    const section = this.track.sampleAt(projected.s, this.routeSection);
    this.proj.s = projected.s;
    this.proj.lateral = projected.lateral;
    this.proj.tx = section.tx;
    this.proj.tz = section.tz;
    const occurrence = this.track.occurrences[projected.hint.occurrence];
    this.proj.index = occurrence.firstSegment + projected.hint.segment;
  }

  // Keep the solver's vertical stop on a barrier top or underside, including simultaneous bumps.
  private readonly readVerticalWallVelocity = () => { this.vy = this.body.linvel().y; };

  private probeGround(dt: number) {
    updateSupport(this, this.physics, this.aheadSupport, dt);
  }

  /** Drift and wall near-miss nitro fills, from this step's state. */
  fillNitro(dt: number) {
    let gap = Infinity;
    if (this.track instanceof NetworkRoute) {
      if (!this.airborne && this.projectionValid) {
        const p = this.track.sampleAt(this.proj.s, this.routeSection);
        // Current road only; the support point must be below the barrier top (decision 0011, section 5).
        if (p.leftBarrier && this.y >= p.position.y - 2 - CAR_HALF_WIDTH && this.y <= p.position.y + p.leftBarrier.height) {
          gap = Math.min(gap, -p.leftBarrier.offset - CAR_HALF_WIDTH + this.proj.lateral);
        }
        if (p.rightBarrier && this.y >= p.position.y - 2 - CAR_HALF_WIDTH && this.y <= p.position.y + p.rightBarrier.height) {
          gap = Math.min(gap, p.rightBarrier.offset - CAR_HALF_WIDTH - this.proj.lateral);
        }
      }
    } else if (!this.airborne) gap = wallGap(this.track, this.proj.lateral, this.proj.s);
    fillNitro(this, gap, this.t - this.lastWallT, dt);
  }

  /** Track progress in metres, continuous across laps. */
  get s() {
    return this.proj.s;
  }

  /** Keep the flat solver path only while resting exactly on a level support (0011 risk 1). */
  private syncYLock() {
    const lock = this.grounded && this.y === this.support.y
      && this.support.nx === 0 && this.support.nz === 0 && this.support.ny === 1;
    if (lock !== this.yLocked) {
      this.body.setEnabledTranslations(true, !lock, true, true);
      this.yLocked = lock;
    }
  }

  /** Body ← handling: heading (rotation is locked, so Rapier never turns it) and velocity. */
  private syncBody(bodyVy = this.vy) {
    this.syncYLock();
    this.body.setRotation(yawRotation(this.heading), true);
    this.body.setLinvel({ x: this.vx, y: bodyVy, z: this.vz }, true);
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
 * The physics half of a fixed step for every car in `physics`: one Rapier step, then per pair the
 * car-vs-car impulse (and whether they touch), then per car the read-back and wall response.
 * Returns the bumps that exchanged momentum, in car order (a before b).
 */
export function stepCars(physics: PhysicsWorld, cars: CarPhysics[], dt: number): CarContact[] {
  physics.step(dt);

  const index = new Map<number, number>();
  cars.forEach((c, i) => {
    index.set(c.collider.handle, i);
    c.touching.clear();
  });
  const dvx = new Array<number>(cars.length).fill(0);
  const dvy = new Array<number>(cars.length).fill(0);
  const dvz = new Array<number>(cars.length).fill(0);
  const contacts: CarContact[] = [];
  const js: number[] = [];
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    js.length = 0;
    physics.forEachPair(a.collider, (other) => {
      const j = index.get(other.handle);
      if (j !== undefined && j > i) js.push(j);
    });
    js.sort((p, q) => p - q);
    for (const j of js) {
      const b = cars[j];
      const hit = physics.impulseBetween(a.collider, b.collider);
      if (hit.impulse > 0) {
        contacts.push({ a, b, impulse: hit.impulse });
        const flatPair = a.isYLocked && b.isYLocked;
        const length = flatPair ? Math.hypot(hit.nx, hit.nz) : Math.hypot(hit.nx, hit.ny, hit.nz);
        if (length > 0) {
          const ix = (hit.nx / length) * hit.impulse;
          const iy = flatPair ? 0 : (hit.ny / length) * hit.impulse;
          const iz = (hit.nz / length) * hit.impulse;
          dvx[i] -= ix;
          dvy[i] -= iy;
          dvz[i] -= iz;
          dvx[j] += ix;
          dvy[j] += iy;
          dvz[j] += iz;
        }
      }
      if (hit.impulse > 0 || physics.touching(a.collider, b.collider)) {
        a.touching.add(b);
        b.touching.add(a);
      }
    }
  }
  cars.forEach((c, i) => c.afterStep(dvx[i], dvz[i], dvy[i], dt));
  return contacts;
}

/**
 * Nitro fills and near-miss sensing after the physics step: each car's drift and wall near-miss
 * fill, then one pair loop for car near-misses. Pairs that touched this step are a bump, not a
 * near-miss, so they're skipped (as before the port).
 */
export function senseCars(cars: CarPhysics[], dt: number) {
  for (const c of cars) c.fillNitro(dt);
  for (const c of cars) c.nearMissCar = false;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (!carsWithin(a, b, NITRO.carNearMissDist) || a.touching.has(b)) continue;
      const rel = relativeSpeed(a, b);
      fillCarNearMiss(a, rel, dt);
      fillCarNearMiss(b, rel, dt);
    }
  }
}
