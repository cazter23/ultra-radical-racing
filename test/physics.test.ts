import { DEFAULT_CAR } from '../src/car/cars';
// The Rapier seam (decision 0009): free driving moves the body by exactly handling's velocity, the
// wall response is applied once, nothing tunnels through a wall, and the sim is deterministic.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { wallLimit } from '../src/car/carBody';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { gridSlot } from '../src/game/grid';
import { emptyInput } from '../src/input/Keyboard';
import { DT, getTrack, newPhysics, openTrack, seededRandom, stepBare } from './harness';

describe('free driving', () => {
  it('Rapier moves the car by handling velocity × dt, to f32 precision (< 0.2 mm per step)', () => {
    const track = openTrack();
    const physics = newPhysics(track);
    const car = new CarPhysics(track, physics);
    car.placeAt(60, 0);
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const input = { ...emptyInput(), throttle: 1, steer: Math.sin(i * 0.02), handbrake: i > 200 && i < 260 };
      car.drive(input, DT);
      const ex = car.x + car.vx * DT;
      const ez = car.z + car.vz * DT;
      stepCars(physics, [car], DT);
      senseCars([car], DT);
      worst = Math.max(worst, Math.hypot(car.x - ex, car.z - ez));
    }
    expect(worst).toBeLessThan(2e-4);
  });
});

describe('walls', () => {
  /** Head-on-ish into the right wall from the centre of the front straight. */
  function hit(kmh: number, angleDeg: number) {
    const track = getTrack();
    const physics = newPhysics(track);
    const car = new CarPhysics(track, physics);
    car.placeAt(40, 0);
    car.heading -= (angleDeg * Math.PI) / 180; // positive steer = right = heading decreases
    car.vx = Math.sin(car.heading) * (kmh / 3.6);
    car.vz = Math.cos(car.heading) * (kmh / 3.6);
    return { track, physics, car };
  }

  it.each([15, 45, 90])('never tunnels: %i° into the wall at nitro top speed, holding throttle and nitro', (angle) => {
    const { track, physics, car } = hit(DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult * 3.6, angle);
    car.nitro = 1;
    let maxLat = 0;
    for (let i = 0; i < 240; i++) {
      stepBare(physics, [car], [{ ...emptyInput(), throttle: 1, nitro: true }]);
      maxLat = Math.max(maxLat, car.proj.lateral);
    }
    expect(maxLat).toBeLessThanOrEqual(wallLimit(track) + 0.01);
  });

  it('applies the bounce once: the car leaves at wallBounce × its impact speed (after scrub)', () => {
    const { physics, car } = hit(150, 30);
    for (let i = 0; i < 240 && car.wallImpact === 0; i++) {
      car.drive(emptyInput(), DT);
      const vIn = { vx: car.vx, vz: car.vz };
      stepCars(physics, [car], DT);
      if (car.wallImpact > 0) {
        const wall = physics.wallContact(car.collider)!; // still touching: same face, same normal
        expect(wall.nx * -car.proj.tz + wall.nz * car.proj.tx).toBeGreaterThan(0.999); // ≈ the right wall's outward normal
        const { nx, nz } = wall;
        const vn = vIn.vx * nx + vIn.vz * nz;
        const scrub = 1 - DEFAULT_CAR.stats.wallScrub * (vn / Math.hypot(vIn.vx, vIn.vz));
        const vnOut = car.vx * nx + car.vz * nz;
        expect(car.wallImpact).toBeCloseTo(vn, 3);
        expect(vnOut).toBeCloseTo(-DEFAULT_CAR.stats.wallBounce * vn * scrub, 2);
      }
    }
    expect(car.wallImpact).toBeGreaterThan(0);
  });
});

describe('determinism', () => {
  beforeAll(() => void vi.spyOn(Math, 'random').mockImplementation(seededRandom()));
  afterAll(() => vi.restoreAllMocks());

  function race(seconds: number) {
    const track = getTrack();
    const physics = newPhysics(track);
    const total = AI.count + 1;
    const cars: CarPhysics[] = [];
    const drivers: AIDriver[] = [];
    for (let k = 0; k < total; k++) {
      const slot = gridSlot(k, total, track.startS);
      const car = new CarPhysics(track, physics);
      car.placeAt(track.wrapS(slot.s), slot.lane);
      cars.push(car);
      drivers.push(new AIDriver(track, slot.aiLane, slot.skill));
    }
    let bumps = 0;
    for (let i = 0; i < seconds / DT; i++) {
      cars.forEach((c, k) => {
        const inp = drivers[k].drive(c, cars, i * DT, DT);
        // Trigger back-of-grid nitro into the opening pack so Rapier contact resolution is exercised.
        if (k === total - 1 && i < 4 / DT) inp.nitro = true;
        c.drive(inp, DT);
      });
      bumps += stepCars(physics, cars, DT).length;
      senseCars(cars, DT);
    }
    return { state: cars.map((c) => [c.x, c.z, c.heading, c.vx, c.vz, c.nitro]), bumps };
  }

  it('the same inputs give bit-identical results, bumps included', () => {
    vi.mocked(Math.random).mockImplementation(seededRandom(7));
    const a = race(20);
    vi.mocked(Math.random).mockImplementation(seededRandom(7));
    const b = race(20);
    expect(a.bumps).toBeGreaterThan(0); // the pack really did touch
    expect(b).toEqual(a);
  });
});
