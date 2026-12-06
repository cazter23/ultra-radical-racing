import * as THREE from 'three';
import { CAR } from '../car/carConfig';
import { CAMERA } from './cameraConfig';
import { lagOffset, shakeAmplitude, smoothNoise } from './cameraFx';
import type { Car } from '../car/Car';

/**
 * Follows in car-relative space (smoothed direction + distance) rather than
 * smoothing world position, so the camera never falls behind at 250 km/h.
 */
export class ChaseCamera {
  private dir = new THREE.Vector3(0, 0, 1);
  private lookDir = new THREE.Vector3(0, 0, 1);
  private shake = 0;
  private fov = CAMERA.baseFov;
  private dist = CAMERA.distance;
  private tmp = new THREE.Vector3();

  /**
   * The phase 1 speed-feel effects (speed shake, acceleration lag, kicks). When false they add
   * exactly nothing. `cameraSystem` keeps this in step with the global FX switch.
   */
  effectsOn = true;
  private time = 0;
  private lagAccel = 0; // smoothed longAccel (m/s²)
  private kickFov = 0;
  private kickShake = 0;
  private kickBack = 0;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  /** A decaying punch: FOV (deg), shake (m) and a backward jolt (m). Ignored when effects are off. */
  kick(fov: number, shake: number, back: number) {
    if (!this.effectsOn) return;
    this.kickFov = Math.min(14, this.kickFov + fov);
    this.kickShake = Math.min(0.4, this.kickShake + shake);
    this.kickBack = Math.min(2, this.kickBack + back);
  }

  addShake(amount: number) {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  snap(car: Car) {
    const h = car.vis.root.rotation.y;
    this.dir.set(Math.sin(h), 0, Math.cos(h));
    this.lookDir.copy(this.dir);
    this.shake = 0;
    this.lagAccel = 0;
    this.kickFov = 0;
    this.kickShake = 0;
    this.kickBack = 0;
    this.dist = CAMERA.distance;
    this.fov = CAMERA.baseFov;
    this.update(car, 1);
  }

  update(car: Car, dt: number) {
    const p = car.phys;
    const fxOn = this.effectsOn;
    this.time += dt;
    this.lagAccel += (p.longAccel - this.lagAccel) * (1 - Math.exp(-CAMERA.lagSharpness * dt));
    if (fxOn) {
      const decay = Math.exp(-CAMERA.kickDecay * dt);
      this.kickFov *= decay;
      this.kickShake *= decay;
      this.kickBack *= decay;
    } else {
      this.kickFov = this.kickShake = this.kickBack = 0;
    }
    const pos = car.vis.root.position;
    const h = car.vis.root.rotation.y;
    const fwd = this.tmp.set(Math.sin(h), 0, Math.cos(h));

    // Blend heading with velocity direction so drifts show the car's angle.
    const target = fwd.clone();
    const spd = p.speed;
    if (spd > 5 && p.fwdSpeed > 0) {
      const vdir = new THREE.Vector3(p.vx / spd, 0, p.vz / spd);
      target.lerp(vdir, CAMERA.velocityBlend).normalize();
    }
    this.dir.lerp(target, 1 - Math.exp(-CAMERA.posSharpness * dt)).normalize();
    this.lookDir.lerp(fwd, 1 - Math.exp(-CAMERA.lookSharpness * dt)).normalize();

    const speedRatio = Math.min(1.4, Math.abs(p.fwdSpeed) / CAR.maxSpeed);
    const targetDist = CAMERA.distance + CAMERA.distanceSpeedAdd * speedRatio + car.boostVis * 1.0;
    this.dist += (targetDist - this.dist) * (1 - Math.exp(-4 * dt));

    const cam = this.camera;
    const dist = fxOn ? this.dist + lagOffset(this.lagAccel) + this.kickBack : this.dist;
    cam.position.set(
      pos.x - this.dir.x * dist,
      pos.y + CAMERA.height - speedRatio * 0.3,
      pos.z - this.dir.z * dist,
    );

    if (this.shake > 0.001) {
      const s = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-7 * dt);
    }

    cam.lookAt(
      pos.x + this.lookDir.x * CAMERA.lookAhead,
      pos.y + 1.1,
      pos.z + this.lookDir.z * CAMERA.lookAhead,
    );

    const fovKick = fxOn ? this.kickFov : 0;
    const targetFov = CAMERA.baseFov + CAMERA.speedFov * Math.min(1, speedRatio) + CAMERA.nitroFov * car.boostVis;
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-5 * dt));
    const fovOut = this.fov + fovKick;
    if (Math.abs(cam.fov - fovOut) > 0.01) {
      cam.fov = fovOut;
      cam.updateProjectionMatrix();
    }

    // Speed shake last, in camera space: a smooth noise wobble, never per-frame random.
    if (fxOn) {
      const amp = shakeAmplitude(p.speed * 3.6, car.boostVis) + this.kickShake;
      if (amp > 0) {
        const n = this.time * CAMERA.shakeFreq;
        cam.translateX(smoothNoise(n, 1) * amp);
        cam.translateY(smoothNoise(n, 2) * amp);
        cam.rotateZ(smoothNoise(n, 3) * amp * CAMERA.shakeRoll);
      }
    }
  }
}
