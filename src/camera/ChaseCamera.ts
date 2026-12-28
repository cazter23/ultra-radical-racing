import * as THREE from 'three';
import type { GroundHit } from '../physics/PhysicsWorld';
import { CAMERA } from './cameraConfig';
import { lagOffset, shakeAmplitude, smoothNoise } from './cameraFx';
import type { Car } from '../car/Car';

const CLEARANCE_PROBE_LIFT = 1.5; // m above cam.y; stays below any stacked overpass deck
const KICK_ATTACK = 22; // 1/s smooth rise for event kicks so they surge rather than snap in 1 frame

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
  private carYs: number | null = null;
  private grade = 0;
  private tmp = new THREE.Vector3();
  private target = new THREE.Vector3();
  private vdir = new THREE.Vector3();
  /** Smoothed signed slide amount, -1..1 (+ = sliding right). Feeds the drift swing. */
  private swing = 0;
  private groundHit: GroundHit = { y: 0, nx: 0, ny: 1, nz: 0 };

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
  private kickFovOut = 0;
  private kickShakeOut = 0;
  private kickBackOut = 0;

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
    this.camera.clearViewOffset();
    const h = car.vis.root.rotation.y;
    const p = car.phys;
    this.dir.set(Math.sin(h), 0, Math.cos(h));
    this.lookDir.copy(this.dir);
    this.carYs = car.vis.root.position.y;
    const n = p.support;
    this.grade =
      n && !p.airborne && (n.nx !== 0 || n.nz !== 0)
        ? -(n.nx * this.dir.x + n.nz * this.dir.z) / n.ny
        : 0;
    this.shake = 0;
    this.lagAccel = 0;
    this.kickFov = 0;
    this.kickShake = 0;
    this.kickBack = 0;
    this.kickFovOut = 0;
    this.kickShakeOut = 0;
    this.kickBackOut = 0;
    this.swing = 0;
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
      const attack = 1 - Math.exp(-KICK_ATTACK * dt);
      this.kickFovOut += (this.kickFov - this.kickFovOut) * attack;
      this.kickShakeOut += (this.kickShake - this.kickShakeOut) * attack;
      this.kickBackOut += (this.kickBack - this.kickBackOut) * attack;
    } else {
      this.kickFov = this.kickShake = this.kickBack = 0;
      this.kickFovOut = this.kickShakeOut = this.kickBackOut = 0;
    }
    const pos = car.vis.root.position;
    const h = car.vis.root.rotation.y;
    const fwd = this.tmp.set(Math.sin(h), 0, Math.cos(h));

    // Blend heading with velocity direction so drifts show the car's angle.
    // In a slide the drift swing adds more of the velocity direction (speed-feel: nothing with FX off).
    const sliding = !p.airborne && (p.drifting || p.handbraking);
    const targetSwing = sliding ? Math.sign(p.latSpeed) * Math.min(1, p.slip / Math.max(0.05, p.stats.maxSlip)) : 0;
    this.swing += (targetSwing - this.swing) * (1 - Math.exp(-CAMERA.driftSwingSharpness * dt));
    const swingAmt = fxOn ? Math.abs(this.swing) : 0;
    const target = this.target.copy(fwd);
    const spd = p.speed;
    if (spd > 5 && p.fwdSpeed > 0) {
      const vdir = this.vdir.set(p.vx / spd, 0, p.vz / spd);
      target.lerp(vdir, Math.min(1, CAMERA.velocityBlend + CAMERA.driftSwing * swingAmt)).normalize();
    }
    this.dir.lerp(target, 1 - Math.exp(-CAMERA.posSharpness * dt)).normalize();
    this.lookDir.lerp(fwd, 1 - Math.exp(-CAMERA.lookSharpness * dt)).normalize();

    const hk = 1 - Math.exp(-CAMERA.heightSharpness * dt);
    this.carYs = this.carYs === null ? pos.y : this.carYs + (pos.y - this.carYs) * hk;
    const n = p.support;
    const targetGrade =
      n && !p.airborne && (n.nx !== 0 || n.nz !== 0)
        ? -(n.nx * fwd.x + n.nz * fwd.z) / n.ny
        : 0;
    this.grade += (targetGrade - this.grade) * hk;

    const speedRatio = Math.min(1.4, Math.abs(p.fwdSpeed) / p.stats.maxSpeed);
    const targetDist = CAMERA.distance + CAMERA.distanceSpeedAdd * speedRatio + car.boostVis * 1.0;
    this.dist += (targetDist - this.dist) * (1 - Math.exp(-4 * dt));

    const cam = this.camera;
    const dist = fxOn ? this.dist + lagOffset(this.lagAccel) + this.kickBackOut : this.dist;
    cam.position.set(
      pos.x - this.dir.x * dist,
      this.carYs + CAMERA.height - speedRatio * 0.3,
      pos.z - this.dir.z * dist,
    );

    if (this.shake > 0.001) {
      const s = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-7 * dt);
    }

    // Read-only ground clearance probe (starts below any deck above). Never fires on flat roads.
    const physics = p.physics;
    if (physics) {
      const maxDrop = CLEARANCE_PROBE_LIFT + CAMERA.groundClearance;
      if (physics.groundBelow(cam.position.x, cam.position.y + CLEARANCE_PROBE_LIFT, cam.position.z, maxDrop, this.groundHit)) {
        const minY = this.groundHit.y + CAMERA.groundClearance;
        if (cam.position.y < minY) cam.position.y = minY;
      }
    }

    cam.lookAt(
      pos.x + this.lookDir.x * CAMERA.lookAhead,
      this.carYs + 1.1 + CAMERA.lookAhead * this.grade * CAMERA.slopeLook,
      pos.z + this.lookDir.z * CAMERA.lookAhead,
    );

    const fovKick = fxOn ? this.kickFovOut : 0;
    const targetFov = CAMERA.baseFov + CAMERA.speedFov * Math.min(1, speedRatio) + CAMERA.nitroFov * car.boostVis;
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-5 * dt));
    const fovOut = this.fov + fovKick;
    if (Math.abs(cam.fov - fovOut) > 0.01) {
      cam.fov = fovOut;
      cam.updateProjectionMatrix();
    }

    // Speed shake last, in camera space: a smooth noise wobble, never per-frame random.
    if (fxOn) {
      const amp = shakeAmplitude(p.speed * 3.6, car.boostVis) + this.kickShakeOut;
      if (amp > 0) {
        const n = this.time * CAMERA.shakeFreq;
        cam.translateX(smoothNoise(n, 1) * amp);
        cam.translateY(smoothNoise(n, 2) * amp);
        cam.rotateZ(smoothNoise(n, 3) * amp * CAMERA.shakeRoll);
      }
      // Bank into the slide: sliding right happens in a left turn, so roll left (positive Z).
      if (this.swing !== 0) cam.rotateZ(this.swing * CAMERA.driftRoll);
    }
  }
}
