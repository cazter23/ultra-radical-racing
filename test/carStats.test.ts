import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { CARS, CIVILIAN_CAR, DEFAULT_CAR, getCar } from '../src/car/cars';
import type { CarStats } from '../src/car/carStats';
import { wallResponse } from '../src/car/collision';
import { presentationSpeed } from '../src/car/drivetrain';
import { drainNitro } from '../src/car/nitro';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { accelToPedals, createPedalOutput } from '../src/traffic/idm';
import { DT, getTrack, newPhysics, openTrack, seededRandom, simulate, turnResponse } from './harness';

const raceDefaults = { ...RACE };
afterEach(() => { Object.assign(RACE, raceDefaults); vi.restoreAllMocks(); });

/** Real full-throttle handling, no boost, on open ground; includes drag and thrust roll-off. */
function straight(stats: CarStats) {
  const track = openTrack(), physics = newPhysics(track);
  try {
    const car = new CarPhysics(track, physics, stats);
    car.placeAt(60, 0);
    const input = { ...emptyInput(), throttle: 1 };
    let zero100 = Infinity;
    for (let i = 0; i < 60 / DT; i++) {
      car.drive(input, DT);
      stepCars(physics, [car], DT);
      if (zero100 === Infinity && car.speed >= 100 / 3.6) zero100 = (i + 1) * DT;
    }
    return { top: car.speed, zero100 };
  } finally { physics.free(); }
}

const baseline = straight.bind(null, DEFAULT_CAR.stats);
describe.each(['test-quick', 'test-fast'])('%s per-car handling', id => {
  it('has the intended top speed, acceleration and turn radius, with safe normal turns', () => {
    const stats = CARS[id].stats;
    const base = baseline(), measured = straight(stats);
    const turn = turnResponse(openTrack(), 120, 1.5, stats);
    const defaultTurn = turnResponse(openTrack(), 120);
    // Exact drag-limited equilibrium of the existing discrete longitudinal model.
    const a = stats.accel / (stats.maxSpeed * stats.maxSpeed);
    const b = stats.drag / (1 - stats.drag * DT);
    const terminal = (-b + Math.sqrt(b * b + 4 * a * stats.accel)) / (2 * a);
    expect(measured.top).toBeCloseTo(terminal, 4);
    if (id === 'test-quick') {
      expect(measured.top).toBeLessThan(base.top);
      expect(measured.zero100).toBeLessThan(base.zero100);
      expect(turn.radius).toBeLessThan(defaultTurn.radius);
      expect(measured.top * 3.6).toBeGreaterThan(200);
      expect(measured.top * 3.6).toBeLessThan(210);
      expect(measured.zero100).toBeLessThan(0.85);
      expect(turn.radius).toBeGreaterThan(13);
      expect(turn.radius).toBeLessThan(17);
    } else {
      expect(measured.top).toBeGreaterThan(base.top);
      expect(measured.zero100).toBeGreaterThan(base.zero100);
      expect(turn.radius).toBeGreaterThan(defaultTurn.radius);
      expect(measured.top * 3.6).toBeGreaterThan(240);
      expect(measured.top * 3.6).toBeLessThan(245);
      expect(measured.zero100).toBeGreaterThan(1.05);
      expect(measured.zero100).toBeLessThan(1.2);
      expect(turn.radius).toBeGreaterThan(18);
      expect(turn.radius).toBeLessThan(22);
    }
    expect(turn.path90).toBeLessThanOrEqual(0.35);
    expect(turn.settle).toBeLessThanOrEqual(0.3);
    expect(turn.steadySlipDeg).toBeLessThanOrEqual(6);
    expect(turn.everDrifting).toBe(false);
    console.log(id, { ...measured, topKmh: measured.top * 3.6, radius: turn.radius });
  });

  it('caps drift without spinning and settles after release', () => {
    const stats = CARS[id].stats;
    const rows = simulate(openTrack(), 200, 2.4,
      t => ({ steer: t < 1.4 ? 1 : 0, handbrake: t < 0.8 }), stats);
    expect(Math.max(...rows.map(r => Math.abs(r.slipDeg)))).toBeLessThanOrEqual(stats.maxSlip * 180 / Math.PI + 1);
    expect(rows.some(r => r.drifting)).toBe(true);
    expect(rows.every(r => Number.isFinite(r.kmh) && r.kmh > 100)).toBe(true);
    expect(Math.abs(rows.at(-1)!.slipDeg)).toBeLessThan(3);
  });

  it('bounces away from a wall using its own bounce and scrub', () => {
    const stats = { ...CARS[id].stats, wallBounce: 0.4, wallScrub: 0.1 };
    const c = { stats, vx: 20, vz: 40, heading: 0, yawRate: 1, wallImpact: 0 };
    const scrub = 1 - stats.wallScrub * 20 / Math.hypot(20, 40);
    wallResponse(c, 1, 0);
    expect(c.vx).toBeCloseTo(-20 * stats.wallBounce * scrub, 12);
    expect(c.vz).toBeCloseTo(40 * scrub, 12);
    expect(c.wallImpact).toBe(20);
    expect(c.yawRate).toBe(0.5);
  });
});

it('isolates live edits between cars of the same definition and preserves stats on restart', () => {
  const track = getTrack(), physics = newPhysics(track);
  try {
    const a = new CarPhysics(track, physics), b = new CarPhysics(track, physics);
    a.placeAt(60, 0); b.placeAt(100, 0);
    expect(a.stats).not.toBe(b.stats);
    expect(a.stats).not.toBe(DEFAULT_CAR.stats);
    a.stats.accel *= 2;
    a.stats.extraAccel = 51;
    a.stats.drainRate = 0.6;
    a.stats.speedMult = 1.7;
    a.stats.startingNitro = 0.8;
    const input = { ...emptyInput(), throttle: 1 };
    a.drive(input, DT); b.drive(input, DT);
    expect(a.speed).toBe(b.speed * 2);
    expect(b.stats).toEqual(DEFAULT_CAR.stats);
    const boost = { ...input, nitro: true };
    const before = a.nitro;
    expect(drainNitro(a, boost, DT)).toBe(a.stats.maxSpeed * 1.7);
    expect(a.nitro).toBe(before - 0.6 * DT);
    const world = createWorld(track, [
      { phys: a, role: 'player', driver: null }, { phys: b, role: 'rival', driver: null },
    ]);
    const ref = a.stats;
    restartRace(world);
    expect(a.stats).toBe(ref);
    expect(a.nitro).toBe(0.8);
    expect(b.nitro).toBe(0.35);
    expect(DEFAULT_CAR.stats.accel).toBe(34);
  } finally { physics.free(); }
});

it('inverts the civilian longitudinal model with the supplied live stats', () => {
  const stats = { ...CIVILIAN_CAR.stats, accel: 12, brake: 31, maxSpeed: 45, drag: 0.2 };
  const out = createPedalOutput();
  accelToPedals(2, 20, out, false, stats);
  expect(out.throttle).toBeCloseTo((2 + 20 * stats.drag) / (stats.accel * (1 - (20 / stats.maxSpeed) ** 2)), 12);
  expect(out.brake).toBe(0);
  expect(CIVILIAN_CAR.stats).toEqual(DEFAULT_CAR.stats);
});

it('uses the live player reference for presentation and safely resolves dev ids', () => {
  expect(presentationSpeed(50, DEFAULT_CAR.stats)).toBe(50);
  expect(presentationSpeed(40, CARS['test-fast'].stats)).toBe(35);
  expect(getCar('test-quick')).toBe(CARS['test-quick']);
  expect(getCar('__proto__')).toBe(DEFAULT_CAR);
  expect(getCar('unknown')).toBe(DEFAULT_CAR);
});

it('finishes a seeded mixed-car two-lap AI field without stuck resets', () => {
  vi.spyOn(Math, 'random').mockImplementation(seededRandom(1234));
  RACE.laps = 2;
  RACE.finishGraceSeconds = 120;
  const track = getTrack(), physics = newPhysics(track);
  try {
    let resets = 0;
    const ids = ['default', 'test-quick', 'test-fast', 'test-quick', 'test-fast', 'default'];
    const cars: CarEntity[] = ids.map((id, k) => {
      const slot = gridSlot(k, ids.length, track.startS);
      const phys = new CarPhysics(track, physics, CARS[id].stats);
      phys.placeAt(track.wrapS(slot.s), slot.lane);
      const place = phys.placeAt.bind(phys);
      phys.placeAt = (s, lane) => { resets++; place(s, lane); };
      return { phys, role: slot.isPlayer ? 'player' : 'rival', driver: new AIDriver(track, slot.aiLane, slot.skill) };
    });
    const world = createWorld(track, cars);
    const systems = createStepSystems(world, new EventBus<GameEvents>(), emptyInput);
    const peak = cars.map(() => 0);
    for (let i = 0; i < 250 / DT && world.race?.phase !== 'finished'; i++) {
      stepWorld(world, systems, DT);
      cars.forEach((c, k) => { peak[k] = Math.max(peak[k], c.phys.speed); });
    }
    expect(world.race!.phase).toBe('finished');
    expect(world.race!.results).toHaveLength(cars.length);
    expect([...world.race!.cars.values()].every(c => c.finishTime !== null)).toBe(true);
    expect(resets).toBe(0);
    cars.forEach((c, k) => {
      expect(peak[k]).toBeLessThanOrEqual(c.phys.stats.maxSpeed * c.phys.stats.speedMult + 0.1);
      expect(peak[k]).toBeGreaterThan(c.phys.stats.maxSpeed * 0.75);
    });
    console.log('mixed field', { seconds: world.time, resets, peak });
  } finally { physics.free(); }
}, 30000);
