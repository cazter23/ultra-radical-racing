import * as THREE from 'three';
import { CAR } from '../car/carConfig';
import { CAMERA } from './cameraConfig';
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

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  addShake(amount: number) {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  snap(car: Car) {
    const h = car.vis.root.rotation.y;
    this.dir.set(Math.sin(h), 0, Math.cos(h));
    this.lookDir.copy(this.dir);
    this.update(car, 1);
  }

  update(car: Car, dt: number) {
    const p = car.phys;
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
    cam.position.set(
      pos.x - this.dir.x * this.dist,
      CAMERA.height - speedRatio * 0.3,
      pos.z - this.dir.z * this.dist,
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
      1.1,
      pos.z + this.lookDir.z * CAMERA.lookAhead,
    );

    const targetFov = CAMERA.baseFov + CAMERA.speedFov * Math.min(1, speedRatio) + CAMERA.nitroFov * car.boostVis;
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-5 * dt));
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
