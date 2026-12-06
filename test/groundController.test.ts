import { afterEach, expect, it, vi } from 'vitest';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { DT, getTrack } from './harness';

const worlds: PhysicsWorld[] = [];
function openWorld() {
  const physics = new PhysicsWorld(null);
  worlds.push(physics);
  return physics;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const physics of worlds.splice(0)) physics.free();
});

it.each([true, false])('chooses the impulse dimension from both actual locks (second locked: %s)', locked => {
  const physics = openWorld();
  const a = new CarPhysics(getTrack(), physics);
  const b = new CarPhysics(getTrack(), physics);
  b.grounded = locked;
  b.drive(emptyInput(), DT);
  expect([a.isYLocked, b.isYLocked]).toEqual([true, locked]);
  // Replay the measured manifold of test/race-90s-seed-1234, step 1470.
  const impulse = 0.18436433374881744;
  const nx = 0.976844310760498 * impulse;
  const ny = -8.940696716308594e-8 * impulse;
  const nz = 0.21395209431648254 * impulse;
  vi.spyOn(physics, 'impulseBetween').mockReturnValue({ impulse, nx, ny, nz });
  const beforeVy = b.vy;
  expect(stepCars(physics, [a, b], DT)).toHaveLength(1);
  const length = locked ? Math.hypot(nx, nz) : Math.hypot(nx, ny, nz);
  expect(b.vx).toBe((nx / length) * impulse);
  expect(b.vz).toBe((nz / length) * impulse);
  expect(a.vy).toBe(0);
  expect(b.vy).toBe(locked ? 0 : beforeVy + (ny / length) * impulse);
});
