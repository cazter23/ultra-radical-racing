// Runs a full headless race with every car AI-driven (as in ?autopilot) and
// checks the pack drives the circuit cleanly.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { AI } from '../src/ai/aiConfig';
import { gridSlot } from '../src/game/grid';
import { DT, getTrack, newPhysics, seededRandom } from './harness';

const SECONDS = 90;

interface Result {
  laps: number[];
  minKmhAfter8s: number[];
  wallImpacts: number[];
  stuckResets: number[];
}

function race(): Result {
  const track = getTrack();
  const total = AI.count + 1;
  const physics = newPhysics(track);
  const cars: CarPhysics[] = [];
  const drivers: AIDriver[] = [];
  const resets = new Array(total).fill(0);
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, track.startS);
    const car = new CarPhysics(track, physics);
    car.placeAt(track.wrapS(slot.s), slot.lane);
    // Count AI stuck-recovery teleports (they call placeAt).
    const place = car.placeAt.bind(car);
    car.placeAt = (s, lat) => {
      resets[k]++;
      place(s, lat);
    };
    cars.push(car);
    drivers.push(new AIDriver(track, slot.aiLane, slot.skill));
  }

  const L = track.length;
  const prev = cars.map((c) => c.s);
  const dist = cars.map(() => 0);
  const minV = cars.map(() => Infinity);
  const walls = cars.map(() => 0);
  let t = 0;
  for (let i = 0; i < SECONDS / DT; i++) {
    // Same order as the game's fixed step: per car AI then handling, then one physics step for all.
    cars.forEach((c, k) => c.drive(drivers[k].drive(c, cars, t, DT), DT));
    stepCars(physics, cars, DT);
    senseCars(cars, DT);
    t += DT;
    cars.forEach((c, k) => {
      let d = c.s - prev[k];
      if (d < -L / 2) d += L;
      if (d > L / 2) d -= L;
      dist[k] += d;
      prev[k] = c.s;
      if (t > 8) minV[k] = Math.min(minV[k], c.speed * 3.6);
      if (c.wallImpact > 0) walls[k]++;
    });
  }
  return { laps: dist.map((d) => d / L), minKmhAfter8s: minV, wallImpacts: walls, stuckResets: resets };
}

describe(`AI pack, ${SECONDS} s headless race`, () => {
  let r: Result;
  beforeAll(() => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    r = race();
  });
  afterAll(() => vi.restoreAllMocks());

  it('every car makes steady progress (≥ 1.6 laps)', () => {
    for (const laps of r.laps) expect(laps).toBeGreaterThanOrEqual(1.6);
  });

  it('nobody gets stuck and needs a reset', () => {
    expect(r.stuckResets).toEqual(r.stuckResets.map(() => 0));
  });

  it('nobody hits the walls', () => {
    expect(r.wallImpacts).toEqual(r.wallImpacts.map(() => 0));
  });

  it('the pack stays fast through corners (≥ 170 km/h after the start)', () => {
    for (const v of r.minKmhAfter8s) expect(v).toBeGreaterThanOrEqual(170);
  });
});
