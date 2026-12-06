// Camera speed-feel effects: shake, acceleration lag and kicks must vanish completely when FX is
// off, and the pure helpers must behave.
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { CAMERA } from '../src/camera/cameraConfig';
import { lagOffset, shakeAmplitude, smoothNoise } from '../src/camera/cameraFx';
import type { Car } from '../src/car/Car';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { cameraSystem } from '../src/game/systems/camera';
import type { CarEntity, World } from '../src/game/world';

const NEW_GAINS = [
  'shakeAmount',
  'shakeBoost',
  'lagDistance',
  'gearKickFov',
  'gearKickShake',
  'gearKickBack',
  'nitroKickFov',
  'nitroKickShake',
  'nitroKickBack',
] as const;

/** A stand-in for the player car with just what the camera reads. */
function fakeCar() {
  const phys = { speed: 80, fwdSpeed: 80, vx: 0, vz: 80, longAccel: 30 };
  const car = {
    role: 'player',
    driver: null,
    phys,
    boostVis: 1,
    vis: { root: { position: new THREE.Vector3(0, 0, 0), rotation: { y: 0 } } },
  };
  return car as unknown as Car & { phys: typeof phys };
}

/** Run the camera system for 3 s of frames at 250+ km/h with hard acceleration and event kicks. */
function run() {
  const car = fakeCar();
  const world = { player: car } as unknown as World<Car>;
  const bus = new EventBus<GameEvents>();
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 7000);
  const { system, chase } = cameraSystem(world, bus, cam);
  chase.snap(car);
  const out: number[] = [];
  for (let i = 0; i < 180; i++) {
    car.vis.root.position.z += 1.3;
    if (i === 20 || i === 90) bus.emit('gearShift', { car: car as unknown as CarEntity, gear: 3, up: true });
    if (i === 40) bus.emit('nitroStart', { car: car as unknown as CarEntity });
    system.frame!(1 / 60, 0, i / 60);
    out.push(...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov);
  }
  return out;
}

describe('camera effects', () => {
  const saved = { ...CAMERA };
  afterEach(() => {
    Object.assign(CAMERA, saved);
    FX.enabled = true;
  });

  it('with FX off, shake, lag and kicks add exactly nothing', () => {
    FX.enabled = false;
    const off = run();

    // Reference: effects "on" but every new gain at zero.
    FX.enabled = true;
    for (const k of NEW_GAINS) CAMERA[k] = 0;
    const zero = run();

    expect(off).toHaveLength(zero.length);
    off.forEach((v, i) => expect(v).toBeCloseTo(zero[i], 9));
  });

  it('with FX on, the same drive does move the camera', () => {
    FX.enabled = false;
    const off = run();
    FX.enabled = true;
    const on = run();
    const diff = off.reduce((m, v, i) => Math.max(m, Math.abs(v - on[i])), 0);
    expect(diff).toBeGreaterThan(0.1);
  });

  it('kicks are ignored while off, even if the event fires', () => {
    FX.enabled = false;
    const car = fakeCar();
    const world = { player: car } as unknown as World<Car>;
    const bus = new EventBus<GameEvents>();
    const { chase } = cameraSystem(world, bus, new THREE.PerspectiveCamera());
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    expect((chase as unknown as { kickFov: number }).kickFov).toBe(0);
    FX.enabled = true;
    bus.emit('nitroStart', { car: car as unknown as CarEntity });
    expect((chase as unknown as { kickFov: number }).kickFov).toBe(CAMERA.nitroKickFov);
  });
});

describe('camera fx helpers', () => {
  it('speed shake is zero below the start speed, grows with speed, and boost adds', () => {
    expect(shakeAmplitude(CAMERA.shakeStartKmh - 1, 0)).toBe(0);
    expect(shakeAmplitude(220, 0)).toBeGreaterThan(0);
    expect(shakeAmplitude(300, 0)).toBeGreaterThan(shakeAmplitude(220, 0));
    expect(shakeAmplitude(300, 1)).toBeGreaterThan(shakeAmplitude(300, 0));
  });

  it('noise is smooth and bounded (no per-frame jitter)', () => {
    let prev = smoothNoise(0, 1);
    for (let x = 0.01; x < 50; x += 0.01) {
      const n = smoothNoise(x, 1);
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
      expect(Math.abs(n - prev)).toBeLessThan(0.1);
      prev = n;
    }
    expect(smoothNoise(3.3, 1)).not.toBe(smoothNoise(3.3, 2)); // independent streams
  });

  it('lag pulls back when accelerating, pushes in when braking, and is capped', () => {
    expect(lagOffset(30)).toBeGreaterThan(0);
    expect(lagOffset(-50)).toBeLessThan(0);
    expect(lagOffset(1000)).toBeCloseTo(CAMERA.lagDistance, 9);
    expect(lagOffset(0)).toBe(0);
  });
});
