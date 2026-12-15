import { FX } from '../game/fx';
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
import { RENDER } from '../render/renderConfig';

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
  playerIndex?: number;
  label?: string;
  input!: DriveInput;
  boostVis = 0; // smoothed 0..1 for visuals/camera
  private roll = 0;
  private driftRoll = 0;
  private pitch = 0;
  private rootPitch = 0;
  private rootRoll = 0;
  private wasAirborne = false;
  private landingSettle = 0;
  private wheelSpin = 0;
  private readonly landingSpring = new LandingSpring();
  private rotorHeat = 0;
  private motionPhase = 0;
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
    this.rotorHeat = 0;
    this.motionPhase = 0;
    if (this.vis.wingPivot) this.vis.wingPivot.rotation.x = 0;
    this.vis.paintMat?.emissive.setHex(0);
    this.vis.brakeMat?.emissive.setHex(0);
    if (this.vis.rotorHeatUniform) this.vis.rotorHeatUniform.value = 0;
    if (this.vis.surfaceUniforms) {
      const su = this.vis.surfaceUniforms;
      su.uMotionPhase.value = 0;
      su.uSpeedHighlight.value = 0;
      su.uTunnelLevel.value = 0;
      su.uTunnelWave.value = 0;
      su.uTunnelPortal.value = 0;
      su.uBoostRear.value = 0;
    }
    this.vis.tailMat?.color.setHex(0xff1430).multiplyScalar(2.2);
    this.boostVis = 0;
    this.roll = this.driftRoll = 0;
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
  syncVisual(alpha: number, dt: number, time: number, brake = 0) {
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
    const targetRoll = THREE.MathUtils.clamp(p.yawRate * p.fwdSpeed * p.stats.bodyRoll, -p.stats.bodyRollMax, p.stats.bodyRollMax);
    let targetDriftRoll = 0;
    if (FX.enabled && !p.airborne && (p.drifting || p.handbraking)) {
      // Lean toward the outside of the slide (positive roll = lean right; positive lateral = sliding right).
      const slide = Math.min(1, p.slip / Math.max(0.05, p.stats.maxSlip));
      targetDriftRoll = Math.sign(p.latSpeed) * slide * DRIVING_FX.driftLean;
    }
    const pitchMax = DRIVING_FX.pitchMax;
    const targetPitch = THREE.MathUtils.clamp(-p.longAccel * DRIVING_FX.pitchPerAccel, -pitchMax, pitchMax);
    this.roll += (targetRoll - this.roll) * k;
    this.driftRoll = FX.enabled ? THREE.MathUtils.lerp(this.driftRoll ?? 0, targetDriftRoll, k) : 0;
    this.pitch = FX.enabled ? THREE.MathUtils.lerp(this.pitch, targetPitch, k) : 0;
    body.rotation.z = this.roll + this.driftRoll;
    body.rotation.x = this.pitch;
    this.landingSpring.step(dt);
    const rideOffset = (body.userData?.rideOffset as number | undefined) ?? 0;
    body.position.y = rideOffset + this.landingSpring.offset
      + (FX.enabled ? Math.sin(time * 30 + this.hex) * 0.006 * Math.min(1, p.speed / 30) : 0);

    // Accumulated travel is shared; each axle turns through its own visual tyre radius.
    this.wheelSpin += p.fwdSpeed * dt;
    for (const s of this.vis.spinners) s.rotation.x = this.wheelSpin / s.userData.wheelRadius;
    for (const f of this.vis.frontPivots) f.rotation.y = -p.steer * 0.45;

    const kmh = Math.max(0, p.fwdSpeed * 3.6);
    const brakeDemand = FX.enabled ? THREE.MathUtils.clamp(brake, 0, 1) : 0;
    const braking = !p.airborne && kmh > 3 ? brakeDemand : 0;
    const { wingPivot, brakeMat, tailMat, surfaceUniforms, rotorHeatUniform } = this.vis;
    if (wingPivot) {
      const cruise = THREE.MathUtils.smoothstep(kmh, 90, 180) * 0.19;
      const airBrake = kmh > 100 && braking > 0.65 ? 0.35 * braking : 0;
      wingPivot.rotation.x = FX.enabled
        ? THREE.MathUtils.damp(wingPivot.rotation.x, cruise + airBrake, 8, dt) : 0;
    }
    const heatRate = braking * Math.min(kmh / 135, 1.45) * 0.72;
    const coolRate = 0.15 + 0.16 * Math.min(1, kmh / 200);
    this.rotorHeat = FX.enabled ? THREE.MathUtils.clamp(this.rotorHeat + dt * (heatRate - coolRate), 0, 1) : 0;
    const heat = this.rotorHeat * this.rotorHeat;
    this.vis.paintMat?.emissive.setHex(0);
    brakeMat?.emissive.setRGB(2.2 * heat, 0.32 * heat * heat, 0.02 * heat);
    if (rotorHeatUniform) rotorHeatUniform.value = this.rotorHeat;

    const brakeCurve = brakeDemand > 0 ? Math.pow(brakeDemand, 0.78) : 0;
    if (tailMat) {
      const tailGain = 2.2 + brakeCurve * 2.2;
      tailMat.color.setRGB(1.0, 0.078 + brakeCurve * 0.082, 0.188 - brakeCurve * 0.068).multiplyScalar(tailGain);
    }

    this.motionPhase += p.fwdSpeed * dt * 0.42;
    if (surfaceUniforms) {
      const speedHighlight = FX.enabled ? THREE.MathUtils.smoothstep(kmh, 30, 175) * (RENDER.gfxPreset === 'low' ? 0.35 : 1) : 0;
      surfaceUniforms.uMotionPhase.value = this.motionPhase;
      surfaceUniforms.uSpeedHighlight.value = speedHighlight;
      surfaceUniforms.uTunnelLevel.value = 0;
      surfaceUniforms.uTunnelWave.value = 0;
      surfaceUniforms.uTunnelPortal.value = 0;
      surfaceUniforms.uBoostRear.value = 0;
    }

    // Nitro visuals
    this.boostVis += ((p.boosting ? 1 : 0) - this.boostVis) * (1 - Math.exp(-10 * dt));
    const b = FX.enabled ? this.boostVis : 0;
    const fullPulse = FX.enabled && p.nitro >= 0.999 ? 0.5 + 0.5 * Math.sin(time * 8) : 0;
    const glowHex = (this.vis.underglowMat.userData?.customColor as number | null | undefined) ?? this.hex;
    this.vis.underglowMat.color.setHex(glowHex).multiplyScalar(0.55 + b * 0.8 + fullPulse * 0.25);
    this.vis.stripMat.color.setHex(glowHex).multiplyScalar((0.55 + 1.25 * RENDER.nightGlow) + b * (1.2 + 0.35 * Math.sin(time * 19)));
  }
}
