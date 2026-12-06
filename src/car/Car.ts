import * as THREE from 'three';
import type { AIDriver } from '../ai/AIDriver';
import type { CarEntity, CarRole } from '../game/world';
import { CAR } from './carConfig';
import type { DriveInput } from '../input/Keyboard';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { DrivingRoute } from '../track/DrivingRoute';
import { buildCarMesh, type CarVisual } from './carMesh';
import { CarPhysics } from './CarPhysics';

function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

export class Car implements CarEntity {
  readonly phys: CarPhysics;
  readonly vis: CarVisual;
  input!: DriveInput;
  boostVis = 0; // smoothed 0..1 for visuals/camera
  private roll = 0;
  private pitch = 0;
  private wheelSpin = 0;
  readonly hex: number;

  constructor(
    track: DrivingRoute,
    physics: PhysicsWorld,
    hex: number,
    readonly role: CarRole = 'rival',
    readonly driver: AIDriver | null = null,
  ) {
    this.hex = hex;
    this.phys = new CarPhysics(track, physics);
    this.vis = buildCarMesh(hex);
  }

  /** Clears smoothed cosmetic motion (called on race restart before syncing to the grid pose). */
  resetVisual() {
    this.boostVis = 0;
    this.roll = 0;
    this.pitch = 0;
    this.wheelSpin = 0;
  }

  /** Interpolates between physics steps and drives all the cosmetic motion. */
  syncVisual(alpha: number, dt: number, time: number) {
    const p = this.phys;
    const { root, body } = this.vis;
    root.position.set(
      p.prevX + (p.x - p.prevX) * alpha,
      p.prevY + (p.y - p.prevY) * alpha,
      p.prevZ + (p.z - p.prevZ) * alpha,
    );
    root.rotation.y = lerpAngle(p.prevHeading, p.heading, alpha);

    const k = 1 - Math.exp(-14 * dt);
    const targetRoll = THREE.MathUtils.clamp(p.yawRate * p.fwdSpeed * CAR.bodyRoll, -CAR.bodyRollMax, CAR.bodyRollMax);
    const targetPitch = THREE.MathUtils.clamp(-p.longAccel * 0.0018, -0.05, 0.05);
    this.roll += (targetRoll - this.roll) * k;
    this.pitch += (targetPitch - this.pitch) * k;
    body.rotation.z = this.roll;
    body.rotation.x = this.pitch;
    body.position.y = Math.sin(time * 30 + this.hex) * 0.006 * Math.min(1, p.speed / 30);

    this.wheelSpin += (p.fwdSpeed / 0.38) * dt;
    for (const s of this.vis.spinners) s.rotation.x = this.wheelSpin;
    for (const f of this.vis.frontPivots) f.rotation.y = -p.steer * 0.45;

    // Nitro visuals
    this.boostVis += ((p.boosting ? 1 : 0) - this.boostVis) * (1 - Math.exp(-10 * dt));
    const b = this.boostVis;
    const fullPulse = p.nitro >= 0.999 ? 0.5 + 0.5 * Math.sin(time * 8) : 0;
    this.vis.shellMat.opacity = 0.03 + fullPulse * 0.1 + b * 0.28;
    this.vis.shellMat.color.setHex(this.hex).multiplyScalar(1.2 + b * 1.3);
    this.vis.underglowMat.color.setHex(this.hex).multiplyScalar(0.55 + b * 0.8 + fullPulse * 0.25);
    this.vis.stripMat.color.setHex(this.hex).multiplyScalar(2.2 + b * 1.6);
    for (const f of this.vis.flames) {
      f.visible = b > 0.02;
      const flick = 0.75 + Math.random() * 0.5;
      f.scale.set(0.8 + b * 0.5, 0.8 + b * 0.5, b * flick * 1.1);
    }
  }
}
