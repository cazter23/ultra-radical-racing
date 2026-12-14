import { DEFAULT_CAR } from './cars';
import type { CarStats } from './carStats';
import { NITRO } from './nitroConfig';
import { CAR } from './carConfig';
import { applyGrip, longitudinal, steerAndYaw, steerInAir, type BodyFrame } from './handling';
import { driveGround, updateSupport } from './ground';
import { wallResponse } from './collision';
import { CAR_HALF_WIDTH, createCarBody, type CarBodyOptions } from './carBody';
import { carsWithin, relativeSpeed, wallGap } from './proximity';
import { drainNitro, fillCarNearMiss, fillNitro } from './nitro';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld, WallContact } from '../physics/PhysicsWorld';
import type { RAPIER } from '../physics/rapier';
import type { TrackProjection } from '../track/Track';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute } from '../track/NetworkRoute';
import { createProjection, createSection, type Hint } from '../track/route';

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
export interface DriveModifiers { speed: number; acceleration: number }

export class CarPhysics {
  /** Invalidates external driving intent on every teleport, including fall recovery. */
  placementRevision = 0;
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
  driftInputActive = false;

  nitro: number;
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
  /**
   * Run 0011's launch look-ahead after the step. Racers always do. On network routes the traffic
   * runtime clears it for cruising civilians away from marked crests and jump lips (0012 §7).
   */
  launchProbe = true;

  wallImpact = 0; // impact speed this step (for camera shake)
  touchingWall = false;
  /** Cars this one touched in the last step (read by near-miss sensing, which skips them). */
  readonly touching = new Set<CarPhysics>();
  private lastWallT = -10;
  private t = 0;

  maxSpeedMul = 1; // AI skill
  proj: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };

  /** Last confirmed 3D occurrence; reused as the next projection hint on network routes. */
  readonly routeProjection = createProjection();
  private readonly routeSection = createSection();

  // Reusable scratch objects to keep hot-path driving and body sync allocation-free.
  private readonly bodyFrame: BodyFrame = { fx: 0, fz: 1, rx: -1, rz: 0, fwd: 0, lat: 0 };
  private readonly tmpVec = { x: 0, y: 0, z: 0 };
  private readonly tmpQuat = { x: 0, y: 0, z: 0, w: 1 };
  private readonly tmpZero = { x: 0, y: 0, z: 0 };
  private readonly tmpWall: WallContact = { nx: 0, nz: 0, distance: 0 };

  private readonly startEnabled: boolean;
  private readonly lockYaw: boolean;
  private yLocked = false;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;

  readonly stats: CarStats;

  constructor(
    private track: DrivingRoute,
    readonly physics: PhysicsWorld,
    stats: CarStats = DEFAULT_CAR.stats,
    opts?: CarBodyOptions,
  ) {
    this.stats = { ...stats }; // one mutable copy per instance; no per-tick allocation
    this.nitro = this.stats.startingNitro;
    this.startEnabled = opts?.enabled ?? true;
    this.lockYaw = opts?.lockYaw ?? true;
    const { body, collider } = opts ? createCarBody(physics, opts) : createCarBody(physics);
    this.body = body;
    this.collider = collider;
    if (this.startEnabled) {
      this.syncYLock();
    } else {
      this.yLocked = true;
    }
  }

  get isYLocked() {
    return this.yLocked;
  }

  /** The last wall contact (normal points from the car into the wall). Valid while `touchingWall`. Read-only, for effects. */
  get wallNormal(): Readonly<WallContact> {
    return this.tmpWall;
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  /**
   * Resets every physics field back to fresh-start defaults and recreates the Rapier body in
   * `this.physics` (called after `physics.reset()` during `restartRace`, before `placeAt`).
   */
  reset() {
    this.placementRevision = 0;
    this.maxSpeedMul = 1;
    this.x = this.z = this.heading = 0;
    this.y = this.vy = this.prevY = 0;
    this.grounded = true;
    this.airborne = false;
    this.airTime = this.landImpact = this.landedAirTime = 0;
    this.projectionValid = false;
    this.support.y = this.support.nx = this.support.nz = 0;
    this.support.ny = 1;
    this.supportMisses = this.lookAheadMisses = 0;
    this.launchProbe = true;
    this.vx = this.vz = this.yawRate = this.steer = 0;
    this.prevX = this.prevZ = this.prevHeading = 0;
    this.fwdSpeed = this.latSpeed = this.slip = this.longAccel = 0;
    this.drifting = this.handbraking = this.driftInputActive = false;
    this.nitro = this.stats.startingNitro;
    this.boosting = this.nearMissWall = this.nearMissCar = false;
    this.wallImpact = 0;
    this.touchingWall = false;
    this.touching.clear();
    this.lastWallT = -10;
    this.t = 0;
    this.proj = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };
    this.routeProjection.s = this.routeProjection.u = this.routeProjection.lateral = this.routeProjection.surfaceY = 0;
    this.routeProjection.hint.occurrence = -1;
    this.routeProjection.hint.edgeId = '';
    this.routeProjection.hint.segment = -1;
    const { body, collider } =
      this.startEnabled && this.lockYaw
        ? createCarBody(this.physics)
        : createCarBody(this.physics, { enabled: this.startEnabled, lockYaw: this.lockYaw });
    this.body = body;
    this.collider = collider;
    if (this.startEnabled) {
      this.yLocked = false;
      this.syncYLock();
    } else {
      this.yLocked = true;
    }
  }

  /**
   * Activates a pooled civilian body at an explicit world pose and forward speed without allocating.
   * Resets both current and previous poses, velocities, locks, sleep and projection together (0012 §3).
   * On a network route, `hint` seeds the projection with the intended occurrence (0012 §7) and the
   * support is probed at the spawn point, so a spawn on a grade or deck starts on the right surface.
   */
  activateAt(x: number, y: number, z: number, heading: number, speed: number, hint?: Readonly<Hint>) {
    this.placementRevision++;
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.heading = this.prevHeading = heading;
    this.vx = Math.sin(heading) * speed;
    this.vz = Math.cos(heading) * speed;
    this.vy = 0;
    this.fwdSpeed = speed;
    this.latSpeed = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.slip = 0;
    this.longAccel = 0;
    this.drifting = false;
    this.handbraking = false;
    this.driftInputActive = false;
    this.nitro = 0;
    this.boosting = false;
    this.nearMissWall = false;
    this.nearMissCar = false;
    this.wallImpact = 0;
    this.touchingWall = false;
    this.touching.clear();
    this.lastWallT = -10;
    this.t = 0;
    this.grounded = true;
    this.airborne = false;
    this.airTime = this.landImpact = this.landedAirTime = 0;
    this.projectionValid = false;
    this.support.y = y;
    this.support.nx = this.support.nz = 0;
    this.support.ny = 1;
    this.supportMisses = this.lookAheadMisses = 0;

    this.body.setEnabled(true);
    this.collider.setEnabled(true);
    this.body.wakeUp();
    this.body.setEnabledTranslations(true, false, true, false);
    this.yLocked = true;
    if (!this.lockYaw) {
      this.body.setEnabledRotations(false, true, false, false);
    }
    this.tmpVec.x = x;
    this.tmpVec.y = y;
    this.tmpVec.z = z;
    this.body.setTranslation(this.tmpVec, true);
    this.tmpQuat.x = 0;
    this.tmpQuat.y = Math.sin(heading * 0.5);
    this.tmpQuat.z = 0;
    this.tmpQuat.w = Math.cos(heading * 0.5);
    this.body.setRotation(this.tmpQuat, true);
    this.tmpVec.x = this.vx;
    this.tmpVec.y = 0;
    this.tmpVec.z = this.vz;
    this.body.setLinvel(this.tmpVec, true);
    this.body.setAngvel(this.tmpZero, true);
    this.proj.index = -1;
    if (this.track instanceof NetworkRoute) {
      this.physics.groundBelow(x, y + 0.1, z, 0.2, this.support);
      if (hint) {
        const h = this.routeProjection.hint;
        h.occurrence = hint.occurrence;
        h.edgeId = hint.edgeId;
        h.segment = hint.segment;
      }
      this.projectNetwork(hint !== undefined);
    } else this.track.project(x, z, -1, this.proj);
  }

  /** Disables a pooled civilian body and collider on legal retirement (zero allocations). */
  deactivate() {
    this.body.setEnabled(false);
    this.collider.setEnabled(false);
    this.vx = this.vy = this.vz = 0;
    this.fwdSpeed = this.latSpeed = this.yawRate = this.steer = this.slip = this.longAccel = 0;
    this.drifting = this.handbraking = this.driftInputActive = this.boosting = false;
    this.nearMissWall = this.nearMissCar = false;
    this.wallImpact = 0;
    this.touchingWall = false;
    this.touching.clear();
  }

  /** Reads solved yaw angle and angular velocity from a yaw-unlocked Rapier body before sync overwrites them. */
  readSolvedYaw() {
    const rot = this.body.rotation(this.tmpQuat);
    this.heading = 2 * Math.atan2(rot.y, rot.w);
    this.yawRate = this.body.angvel(this.tmpVec).y;
  }

  /**
   * Prepares a wrecked civilian for the Rapier step without overwriting its Rapier-owned XZ/yaw or
   * waking a sleeping body (decision 0012 §1). Zero allocations.
   */
  prepareWreckStep(dt: number) {
    this.t += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.wallImpact = 0;
    this.nearMissWall = false;
    this.steer = 0;
    this.drifting = false;
    this.handbraking = false;
    this.driftInputActive = false;
    this.boosting = false;
    this.longAccel = 0;
    if (this.track instanceof NetworkRoute && !this.body.isSleeping()) {
      // Rapier keeps XZ and yaw; the ground controller owns vertical motion on grades, crests and
      // in the air exactly as for a driven car (0011 §3, 0012 §7). The ground never makes a wall hit.
      const bodyVy = driveGround(this, this.physics, this.aheadSupport, dt);
      this.syncYLock();
      this.tmpVec.x = this.vx;
      this.tmpVec.y = bodyVy;
      this.tmpVec.z = this.vz;
      this.body.setLinvel(this.tmpVec, false);
    }
  }

  /**
   * Post-solve read-back for a wrecked civilian (decision 0012 §1): reads Rapier's solved pose,
   * linear velocity and angular velocity directly (never adding reported impulses onto a velocity
   * that already includes them), updates route projection and wall-touch state, and applies
   * ground drag and angular damping once per fixed step while awake and supported. Zero allocations.
   */
  afterStepWreck(dt: number, linearDrag: number, angularDamping: number) {
    if (this.body.isSleeping()) {
      this.vx = this.vy = this.vz = 0;
      this.yawRate = 0;
      this.fwdSpeed = this.latSpeed = this.slip = 0;
      return;
    }
    const p = this.body.translation(this.tmpVec);
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    const rot = this.body.rotation(this.tmpQuat);
    this.heading = 2 * Math.atan2(rot.y, rot.w);
    const lv = this.body.linvel(this.tmpVec);
    this.vx = lv.x;
    if (!this.grounded) this.vy = lv.y;
    this.vz = lv.z;
    this.yawRate = this.body.angvel(this.tmpVec).y;

    if (!(this.track instanceof NetworkRoute)) {
      this.track.project(this.x, this.z, this.proj.index, this.proj);
    }
    this.touchingWall = this.physics.wallContactInto(this.collider, this.tmpWall);
    this.probeGround(dt);
    if (this.track instanceof NetworkRoute && this.grounded) this.projectNetwork(true);

    if (this.grounded) {
      const linMul = Math.exp(-Math.max(0, linearDrag) * dt);
      this.vx *= linMul;
      this.vz *= linMul;
      const angMul = Math.exp(-Math.max(0, angularDamping) * dt);
      this.yawRate *= angMul;
      this.tmpVec.x = this.vx;
      this.tmpVec.y = this.vy;
      this.tmpVec.z = this.vz;
      this.body.setLinvel(this.tmpVec, false);
      this.tmpVec.x = 0;
      this.tmpVec.y = this.yawRate;
      this.tmpVec.z = 0;
      this.body.setAngvel(this.tmpVec, false);
    }

    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    this.fwdSpeed = this.vx * fx + this.vz * fz;
    this.latSpeed = this.vx * -fz + this.vz * fx;
    this.slip = Math.atan2(Math.abs(this.latSpeed), Math.max(Math.abs(this.fwdSpeed), 1));
  }

  /** Zeroes residual motion and puts a settled wreck to sleep in Rapier (wakes automatically on hit). */
  sleepWreck() {
    this.vx = this.vy = this.vz = 0;
    this.yawRate = 0;
    this.fwdSpeed = this.latSpeed = this.slip = 0;
    this.body.setLinvel(this.tmpZero, false);
    this.body.setAngvel(this.tmpZero, false);
    this.body.sleep();
  }

  /** Restores `this.yawRate` onto a yaw-unlocked body after a barrier hit starts a wreck. */
  syncWreckAngvel() {
    if (this.lockYaw) return;
    this.tmpVec.x = 0;
    this.tmpVec.y = this.yawRate;
    this.tmpVec.z = 0;
    this.body.setAngvel(this.tmpVec, false);
  }

  /** Teleports the car onto the track, at rest. Also the AI's stuck reset. */
  placeAt(s: number, lateral: number, branchSplitId?: string) {
    this.placementRevision++;
    const split = this.track instanceof NetworkRoute && branchSplitId
      ? this.track.legalSplitById(branchSplitId)
      : undefined;
    const p = split
      ? (this.track as NetworkRoute).sampleBranchAtCanonicalS(split.id, s, this.routeSection)
      : this.track.sampleAt(s, this.routeSection);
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
    // Clear per-step motion readouts too, so frames between a reset and the next fixed step see a car
    // at rest (the nitro meter is kept).
    this.fwdSpeed = this.latSpeed = this.slip = this.longAccel = 0;
    this.drifting = this.handbraking = this.driftInputActive = this.boosting = false;
    this.nearMissWall = this.nearMissCar = false;
    this.wallImpact = 0;
    this.touchingWall = false;
    this.touching.clear();
    this.body.setTranslation({ x: this.x, y: this.y, z: this.z }, true);
    if (this.track instanceof NetworkRoute) {
      this.physics.groundBelow(this.x, this.y + 0.1, this.z, 0.2, this.support);
    }
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncBody();
    this.proj.index = -1;
    if (this.track instanceof NetworkRoute) {
      let hasHint = false;
      if (split) {
        const splitIdx = this.track.legalSplits.indexOf(split);
        const u = split.canonicalToBranchU(s);
        let seg = 0;
        while (seg + 1 < split.segmentCount && split.sampleU[seg + 1] <= u) seg++;
        const hint = this.routeProjection.hint;
        hint.occurrence = -(splitIdx + 2);
        hint.edgeId = split.branchEdgeIds[split.segEdgeIndex[seg]];
        hint.segment = seg;
        hasHint = true;
      } else {
        const wrappedS = this.track.wrapS(s);
        const occurrence = this.track.occurrences.find((o) => wrappedS < o.endS);
        if (occurrence) {
          const { firstSegment, segmentCount } = occurrence;
          let segment = 0;
          while (segment + 1 < segmentCount && this.track.sampleS[firstSegment + segment + 1] <= wrappedS) segment++;
          const hint = this.routeProjection.hint;
          hint.occurrence = occurrence.occurrence;
          hint.edgeId = occurrence.edgeId;
          hint.segment = segment;
          hasHint = true;
        }
      }
      this.projectNetwork(hasHint);
    } else {
      this.track.project(this.x, this.z, -1, this.proj);
    }
  }

  /**
   * The handling half of a fixed step, in this order: steer/yaw → grip → nitro drain →
   * longitudinal. Writes the new heading and velocity to the body; the car moves in `stepCars`.
   */
  drive(inp: DriveInput, dt: number, modifiers?: Readonly<DriveModifiers>) {
    this.t += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.wallImpact = 0;
    this.nearMissWall = false;

    if (this.airborne) {
      const vmax = drainNitro(this, inp, dt);
      steerInAir(this, inp, this.boosting, vmax, dt);
    } else {
      const grip = steerAndYaw(this, inp, dt);
      const frame = applyGrip(this, grip, dt, this.bodyFrame);
      let vmax = drainNitro(this, inp, dt);
      const assisted = modifiers && !this.boosting && this.grounded && inp.brake === 0;
      if (assisted) vmax *= modifiers.speed;
      let gradeAccel = 0;
      if (this.grounded) {
        const n = this.support;
        const slopeFwd = -(n.nx * frame.fx + n.nz * frame.fz) / n.ny;
        const noCreep = Math.abs(frame.fwd) < 0.5 && inp.throttle === 0 && Math.abs(slopeFwd) < 0.15;
        if (!noCreep) gradeAccel = -CAR.gravity * CAR.gradeFactor * slopeFwd / Math.sqrt(1 + slopeFwd * slopeFwd);
      }
      longitudinal(this, frame, inp, this.boosting, vmax, dt, gradeAccel, assisted ? modifiers.acceleration : 1);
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
    const hasWall = this.physics.wallContactInto(
      this.collider,
      this.tmpWall,
      this.grounded ? undefined : this.readVerticalWallVelocity,
    );
    this.touchingWall = hasWall;
    if (hasWall) {
      this.lastWallT = this.t;
      wallResponse(this, this.tmpWall.nx, this.tmpWall.nz);
    }
    this.probeGround(dt);
    if (!this.grounded && (this.airTime > 3 || this.y < this.physics.lowestGroundY - 20)) {
      const splitId = this.track instanceof NetworkRoute
        ? this.track.legalSplitIdForHint(this.routeProjection.hint)
        : undefined;
      this.placeAt(this.proj.s, this.proj.lateral, splitId);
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
    const section = this.track.sampleForProjection(projected, this.routeSection);
    this.proj.s = projected.s;
    this.proj.lateral = projected.lateral;
    this.proj.tx = section.tx;
    this.proj.tz = section.tz;
    if (projected.hint.occurrence >= 0) {
      const occurrence = this.track.occurrences[projected.hint.occurrence];
      this.proj.index = occurrence.firstSegment + projected.hint.segment;
    } else {
      this.proj.index = -1;
    }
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
        const p = this.track.sampleForProjection(this.routeProjection, this.routeSection);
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

  /** Body ← handling: heading and velocity. For yaw-unlocked civilians, zeroes physical angvel at solve entry. */
  private syncBody(bodyVy = this.vy) {
    this.syncYLock();
    const half = this.heading * 0.5;
    this.tmpQuat.x = 0;
    this.tmpQuat.y = Math.sin(half);
    this.tmpQuat.z = 0;
    this.tmpQuat.w = Math.cos(half);
    this.body.setRotation(this.tmpQuat, true);
    this.tmpVec.x = this.vx;
    this.tmpVec.y = bodyVy;
    this.tmpVec.z = this.vz;
    this.body.setLinvel(this.tmpVec, true);
    if (!this.lockYaw) {
      this.body.setAngvel(this.tmpZero, false);
    }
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
