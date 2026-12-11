import { DEFAULT_CAR } from '../src/car/cars';
import { afterEach, expect, it, vi } from 'vitest';
import { CAR } from '../src/car/carConfig';
import { CAR_HALF_WIDTH } from '../src/car/carBody';
import { planeVy } from '../src/car/ground';
import { RAPIER } from '../src/physics/rapier';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { DT, getTrack } from './harness';

const worlds: PhysicsWorld[] = [];
const carDefaults = { ...CAR };
function openWorld() {
  const physics = new PhysicsWorld(null);
  worlds.push(physics);
  return physics;
}
afterEach(() => {
  Object.assign(CAR, carDefaults);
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

/** One strip along +Z, with a common edge wherever consecutive strips meet. */
function strip(physics: PhysicsWorld, z0: number, y0: number, z1: number, y1: number) {
  physics.addGround(new Float32Array([-6,y0,z0, 6,y0,z0, -6,y1,z1, 6,y1,z1]),
    new Uint32Array([0,2,1, 1,2,3]));
}

function spawn(physics: PhysicsWorld, z: number, y: number, grounded = true) {
  const car = new CarPhysics(getTrack(), physics);
  car.y = car.prevY = y;
  car.z = car.prevZ = z;
  car.body.setTranslation({ x: 0, y, z }, true);
  car.grounded = grounded;
  if (grounded) expect(physics.groundBelow(0, y + 0.1, z, 0.2, car.support)).toBe(true);
  return car;
}

// Set entry speed so the real coasting handling produces exactly the nominated test speed.
function drive(car: CarPhysics, speed = 0) {
  const slope = -car.support.nz / car.support.ny;
  const grade = car.grounded && speed >= 0.5 ? -CAR.gravity * CAR.gradeFactor * slope / Math.sqrt(1 + slope * slope) : 0;
  car.vz = car.airborne ? speed : (speed - grade * DT) / (1 - (DEFAULT_CAR.stats.drag + 0.15) * DT);
  car.drive(emptyInput(), DT);
}

it('climbs a 10% ramp from the flat at 30 m/s', () => {
  const physics = openWorld();
  strip(physics, 0, 2, 50, 7);
  strip(physics, -5, 2, 0, 2);
  const car = spawn(physics, -2, 2);
  for (let i = 0; i < 160; i++) {
    drive(car, 30);
    const tangentVy = planeVy(car.support, car.vx, car.vz);
    expect(Math.abs(car.vy - tangentVy)).toBeLessThan(0.001);
    stepCars(physics, [car], DT);
    expect(car.grounded).toBe(true);
    expect(Math.abs(car.y - (2 + Math.max(0, car.z / 10)))).toBeLessThan(0.001);
  }
  expect(car.y).toBeGreaterThan(3);
});

function crest(speed: number, rounded: boolean) {
  const physics = openWorld();
  strip(physics, -50, 5, 0, 10);
  // Radius-20 crest at its apex. Quadratic height matches the two 10% tangent planes.
  const end = rounded ? 4 : 0;
  const height = (z: number) => 10 + 0.1 * z - z * z / 40;
  for (let z = 0; z < end; z += 0.25) strip(physics, z, height(z), z + 0.25, height(z + 0.25));
  strip(physics, end, 10, end + 90, 1);
  const car = spawn(physics, -10, 9);
  const flights: { launch: number; steps: number; landing?: number; impact?: number }[] = [];
  for (let step = 0; car.z < 60 && step < 1000; step++) {
    drive(car, speed);
    const wasGrounded = car.grounded;
    stepCars(physics, [car], DT);
    if (wasGrounded && !car.grounded) flights.push({ launch: car.z, steps: 0 });
    if (!car.grounded) flights[flights.length - 1].steps++;
    if (!wasGrounded && car.grounded) {
      const flight = flights[flights.length - 1];
      flight.landing = car.z;
      flight.impact = car.landImpact;
    }
  }
  expect(car.z).toBeGreaterThanOrEqual(60);
  return flights;
}

it('launches at the sharp two-plane crest according to the ballistic look-ahead', () => {
  for (const speed of [15, 40]) {
    const flights = crest(speed, false);
    expect(flights).toHaveLength(1);
    expect(flights[0].launch).toBeGreaterThanOrEqual(-2);
    expect(flights[0].launch).toBeLessThan(0);
    expect(flights[0].landing).toBeGreaterThan(0);
    if (speed === 40) expect(Math.abs(flights[0].steps - 103)).toBeLessThanOrEqual(3);
  }
});

it('separates 15 and 40 m/s on the radius-20 crest from decision 0011', () => {
  expect(crest(15, true)).toEqual([]);
  const flights = crest(40, true);
  expect(flights).toHaveLength(1);
  expect(flights[0].launch).toBeGreaterThanOrEqual(-2);
  expect(flights[0].launch).toBeLessThan(0);
  expect(flights[0].landing).toBeGreaterThan(32);
  expect(Math.abs(flights[0].steps - 100)).toBeLessThanOrEqual(3);
  expect(Math.abs(flights[0].impact! - 6.7)).toBeLessThan(0.5);
});

it('keeps the launch point with stronger descent, lands sooner and reads live fall gravity', () => {
  CAR.fallGravityMultiplier = 1;
  const original = crest(40, true)[0];
  CAR.fallGravityMultiplier = 1.2;
  const weighted = crest(40, true)[0];
  expect(weighted.launch).toBe(original.launch);
  expect(original.steps).toBe(111);
  expect(weighted.steps).toBe(100);
  expect(weighted.landing!).toBeLessThan(original.landing!);
  expect(weighted.impact!).toBeGreaterThan(original.impact!);
});

it('uses normal gravity while rising and stronger gravity while descending without changing XZ motion', () => {
  const physics = openWorld();
  const car = spawn(physics, 0, 100, false);
  car.airborne = true;
  car.vy = 4;
  for (let i = 0; i < 90; i++) {
    const before = car.vy;
    drive(car, 30);
    expect(car.vy).toBe(before - CAR.gravity * (before <= 0 ? CAR.fallGravityMultiplier : 1) * DT);
    expect(car.vx).toBe(0); expect(car.vz).toBe(30);
    stepCars(physics, [car], DT);
    expect(car.grounded).toBe(false);
  }
});

it('leaves a ramp lip, falls ballistically and lands without changing horizontal speed', () => {
  const physics = openWorld();
  strip(physics, -40, 4, 0, 8);
  const car = spawn(physics, -10, 7);
  let departed = false;
  for (let i = 0; i < 300; i++) {
    const wasGrounded = car.grounded;
    const fallVy = car.vy - CAR.gravity * (car.vy <= 0 ? CAR.fallGravityMultiplier : 1) * DT;
    drive(car, 30);
    if (departed && car.z > 0 && car.y + fallVy * DT > 0.005) expect(car.vy).toBe(fallVy);
    const vx = car.vx, vz = car.vz;
    stepCars(physics, [car], DT);
    if (wasGrounded && !car.grounded) departed = true;
    expect(car.y).toBeGreaterThanOrEqual(-0.01);
    if (!wasGrounded && car.grounded) {
      expect(car.z).toBeGreaterThan(0);
      expect(car.landImpact).toBeCloseTo(-fallVy, 8);
      expect(car.vx).toBe(vx);
      expect(car.vz).toBe(vz);
      expect(car.airborne).toBe(false);
      return;
    }
  }
  throw Error('No touchdown after ramp lip');
});

it('drops from 20 m onto the floor', () => {
  const physics = openWorld();
  const car = spawn(physics, 0, 20, false);
  for (let i = 0; i < 240; i++) {
    drive(car);
    stepCars(physics, [car], DT);
    expect(car.y).toBeGreaterThanOrEqual(0);
    if (car.grounded) {
      const gravity = CAR.gravity * CAR.fallGravityMultiplier;
      expect(Math.abs(car.landImpact - Math.sqrt(2 * gravity * 20))).toBeLessThan(gravity * DT);
      expect(car.airTime).toBe(0);
      drive(car);
      expect(car.landImpact).toBe(0);
      return;
    }
  }
  throw Error('No touchdown after 20 m drop');
});

it('tolerates one missed step, marks six as airborne, and clears immediately on landing', () => {
  const physics = openWorld();
  const car = spawn(physics, 0, 0);
  for (const missing of [1, 6]) {
    const absent = vi.spyOn(physics, 'groundBelow').mockReturnValue(false);
    for (let n = 1; n <= missing; n++) {
      drive(car);
      stepCars(physics, [car], DT);
      expect(car.grounded).toBe(false);
      expect(car.airTime).toBeCloseTo(n * DT, 14);
      expect(car.airborne).toBe(n === 6);
    }
    absent.mockRestore();
    drive(car);
    stepCars(physics, [car], DT);
    expect([car.grounded, car.airborne, car.airTime]).toEqual([true, false, 0]);
  }
});

it('filters the top of a wall box but responds to its side', () => {
  const track = getTrack();
  const physics = new PhysicsWorld(track);
  worlds.push(physics);
  // Use a registered route wall, replacing its shape with a single box away from the circuit.
  const box = physics.world.colliders.getAll()[0];
  box.setShape(new RAPIER.Cuboid(5, 1, 5));
  box.setTranslation({ x: 0, y: 1, z: 900 });
  const car = spawn(physics, 900, 8, false);
  const initialWallTime = car['lastWallT'];
  for (let i = 0; i < 200; i++) {
    drive(car);
    stepCars(physics, [car], DT);
    expect(car.y).toBeGreaterThan(2 + CAR_HALF_WIDTH - 0.01);
    expect(car.wallImpact).toBe(0);
    expect(car['lastWallT']).toBe(initialWallTime);
  }
  expect(car.y).toBeCloseTo(2 + CAR_HALF_WIDTH, 2);
  expect(Math.abs(car.vy)).toBeLessThan(0.01);
  const side = spawn(physics, 890, 0);
  for (let i = 0; i < 60 && !side.wallImpact; i++) {
    drive(side, 30);
    stepCars(physics, [side], DT);
  }
  expect(side.wallImpact).toBeGreaterThan(0);
  expect(side['lastWallT']).toBeGreaterThan(0);
});

it('keeps a grounded ramp car on its commanded vy and adds vertical bump to the free car', () => {
  const physics = openWorld();
  strip(physics, -30, 2, 30, 8);
  const lower = spawn(physics, 0, 5);
  const upper = spawn(physics, 0.6, 7.1, false);
  upper.vy = -10;
  for (let i = 0; i < 12; i++) {
    drive(lower, 10);
    drive(upper);
    const lowerVy = lower.vy, upperVy = upper.vy;
    const contacts = stepCars(physics, [lower, upper], DT);
    if (contacts.length) {
      const raw = physics.impulseBetween(lower.collider, upper.collider);
      const length = Math.hypot(raw.nx, raw.ny, raw.nz);
      expect(raw.ny).toBeGreaterThan(0);
      expect(upper.vy).toBe(upperVy + (raw.ny / length) * raw.impulse);
      expect(lower.isYLocked).toBe(false);
      expect(lower.grounded).toBe(true);
      expect(lower.vy).toBe(lowerVy);
      return;
    }
  }
  throw Error('Expected a ramp car contact');
});
