import { DEFAULT_CAR, type CarDef } from './cars';
import * as THREE from 'three';
import type { AIDriver } from '../ai/AIDriver';
import type { CarEntity, CarRole } from '../game/world';
import { CAR } from './carConfig';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import type { CarVisual } from './carMesh';
import { getCarModel } from './models';
import type { CarMods, PaintSpec } from './customization';
import { CarPhysics } from './CarPhysics';
import { LandingSpring } from './landingSpring';
import { DRIVING_FX } from '../render/fx/drivingFxConfig';

const GROUND_ATTITUDE_RATE = 14;
const LANDING_ATTITUDE_RATE = 20;
const LANDING_SETTLE_TIME = 0.25;
const AIR_PITCH_MAX = 0.35;

const LEVEL = Object.freeze({ pitch: 0, roll: 0 });

function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/**
 * Target root pitch (rad, nose-up negative) and roll (rad) for a support normal at `heading`
 * with rotation order 'YXZ'. Returns exact {0, 0} on a level normal (0, 1, 0).
 */
export function supportPitchRoll(
  nx: number,
  ny: number,
  nz: number,
  heading: number,
): { pitch: number; roll: number } {
  if (nx === 0 && nz === 0) return LEVEL;
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  const nFwd = nx * s + nz * c;
  const nRight = -nx * c + nz * s;
  return {
    pitch: Math.atan2(nFwd, ny),
    roll: Math.atan2(nRight, Math.hypot(ny, nFwd)),
  };
}

export class Car implements CarEntity {
  readonly phys: CarPhysics;
  readonly vis: CarVisual;
  input!: DriveInput;
  boostVis = 0; // smoothed 0..1 for visuals/camera
  private roll = 0;
  private pitch = 0;
  private rootPitch = 0;
  private rootRoll = 0;
  private wasAirborne = false;
  private landingSettle = 0;
  private wheelSpin = 0;
  private readonly landingSpring = new LandingSpring();
  private visualRevision = 0;
  readonly hex: number;

  constructor(
    track: DrivingRoute,
    physics: PhysicsWorld,
    hex: number,
    readonly role: CarRole = 'rival',
    readonly driver: AIDriver | null = null,
    readonly definition: CarDef = DEFAULT_CAR,
    paint: PaintSpec = { base: hex, finish: 'gloss' },
    mods?: CarMods,
  ) {
    this.hex = paint.base;
    this.phys = new CarPhysics(track, physics, definition.stats);
    this.vis = getCarModel(definition.model).build(paint, mods);
    this.vis.root.rotation.order = 'YXZ';
  }

  /** Clears smoothed cosmetic motion (called on race restart before syncing to the grid pose). */
  resetVisual() {
    this.landingSpring.reset();
    this.visualRevision = this.phys.placementRevision;
    this.boostVis = 0;
    this.roll = 0;
    this.pitch = 0;
    this.rootPitch = 0;
    this.rootRoll = 0;
    this.wasAirborne = false;
    this.landingSettle = 0;
    this.wheelSpin = 0;
    this.vis.body.position.y = (this.vis.body.userData?.rideOffset as number | undefined) ?? 0;
  }

  /** Event-driven touchdown feedback; never changes the physics pose or wheel positions. */
  landVisual(impact: number) {
    if (this.visualRevision !== this.phys.placementRevision) this.resetVisual();
    this.landingSpring.land(impact);
    this.landingSettle = LANDING_SETTLE_TIME;
  }

  takeoffVisual() {
    this.landingSpring.reset();
  }

  /** Interpolates between physics steps and drives all the cosmetic motion. */
  syncVisual(alpha: number, dt: number, time: number) {
    const p = this.phys;
    if (this.visualRevision !== p.placementRevision) this.resetVisual();
    const { root, body } = this.vis;
    root.position.set(
      p.prevX + (p.x - p.prevX) * alpha,
      p.prevY + (p.y - p.prevY) * alpha,
      p.prevZ + (p.z - p.prevZ) * alpha,
    );
    const heading = lerpAngle(p.prevHeading, p.heading, alpha);
    root.rotation.order = 'YXZ';
    root.rotation.y = heading;

    let targetRootPitch: number;
    let targetRootRoll: number;
    let attitudeRate = GROUND_ATTITUDE_RATE;
    if (p.airborne) {
      this.wasAirborne = true;
      this.landingSettle = 0;
      targetRootPitch = THREE.MathUtils.clamp(-Math.atan2(p.vy, p.speed) * CAR.airPitchFollow, -AIR_PITCH_MAX, AIR_PITCH_MAX);
      targetRootRoll = 0;
    } else {
      if (this.wasAirborne) {
        this.wasAirborne = false;
        this.landingSettle = LANDING_SETTLE_TIME;
      }
      if (this.landingSettle > 0) {
        attitudeRate = LANDING_ATTITUDE_RATE;
        this.landingSettle = Math.max(0, this.landingSettle - dt);
      }
      const n = p.support;
      const attitude = supportPitchRoll(n.nx, n.ny, n.nz, heading);
      targetRootPitch = attitude.pitch;
      targetRootRoll = attitude.roll;
    }
    const ka = 1 - Math.exp(-attitudeRate * dt);
    this.rootPitch = (this.rootPitch || 0) + (targetRootPitch - (this.rootPitch || 0)) * ka;
    this.rootRoll = (this.rootRoll || 0) + (targetRootRoll - (this.rootRoll || 0)) * ka;
    root.rotation.x = this.rootPitch;
    root.rotation.z = this.rootRoll;

    const k = 1 - Math.exp(-14 * dt);
    let targetRoll = THREE.MathUtils.clamp(p.yawRate * p.fwdSpeed * p.stats.bodyRoll, -p.stats.bodyRollMax, p.stats.bodyRollMax);
    if (!p.airborne && (p.drifting || p.handbraking)) {
      // Lean toward the outside of the slide (positive roll = lean right; positive lateral = sliding right).
      const slide = Math.min(1, p.slip / Math.max(0.05, p.stats.maxSlip));
      targetRoll += Math.sign(p.latSpeed) * slide * DRIVING_FX.driftLean;
    }
    const pitchMax = DRIVING_FX.pitchMax;
    const targetPitch = THREE.MathUtils.clamp(-p.longAccel * DRIVING_FX.pitchPerAccel, -pitchMax, pitchMax);
    this.roll += (targetRoll - this.roll) * k;
    this.pitch += (targetPitch - this.pitch) * k;
    body.rotation.z = this.roll;
    body.rotation.x = this.pitch;
    this.landingSpring.step(dt);
    const rideOffset = (body.userData?.rideOffset as number | undefined) ?? 0;
    body.position.y = rideOffset + this.landingSpring.offset
      + Math.sin(time * 30 + this.hex) * 0.006 * Math.min(1, p.speed / 30);

    // Accumulated travel is shared; each axle turns through its own visual tyre radius.
    this.wheelSpin += p.fwdSpeed * dt;
    for (const s of this.vis.spinners) s.rotation.x = this.wheelSpin / s.userData.wheelRadius;
    for (const f of this.vis.frontPivots) f.rotation.y = -p.steer * 0.45;

    // Nitro visuals
    this.boostVis += ((p.boosting ? 1 : 0) - this.boostVis) * (1 - Math.exp(-10 * dt));
    const b = this.boostVis;
    const fullPulse = p.nitro >= 0.999 ? 0.5 + 0.5 * Math.sin(time * 8) : 0;
    const glowHex = (this.vis.underglowMat.userData?.customColor as number | null | undefined) ?? this.hex;
    this.vis.underglowMat.color.setHex(glowHex).multiplyScalar(0.55 + b * 0.8 + fullPulse * 0.25);
    this.vis.stripMat.color.setHex(glowHex).multiplyScalar(2.2 + b * 1.6);
  }
}
