import { afterEach, describe, expect, it } from 'vitest';
import { CAR } from '../src/car/carConfig';
import { LandingSpring } from '../src/car/landingSpring';

const defaults = { ...CAR };
afterEach(() => Object.assign(CAR, defaults));

function flight(impact: number, fps = 120) {
  const spring = new LandingSpring();
  spring.land(impact);
  const offsets: number[] = [];
  for (let i = 0; i < fps; i++) {
    spring.step(1 / fps);
    offsets.push(spring.offset);
  }
  return { offsets, spring, compression: -Math.min(...offsets), rebound: Math.max(...offsets) };
}

describe('cosmetic landing suspension', () => {
  it('ignores soft and invalid impacts and remains exactly at rest without a landing', () => {
    for (const impact of [0, 2.99, -5, NaN, Infinity]) {
      const { offsets, spring } = flight(impact);
      expect(offsets.every(x => x === 0)).toBe(true);
      expect(spring.velocity).toBe(0);
    }
  });

  it('scales compression with impact, caps hard landings and gives one small rebound', () => {
    const soft = flight(3), normal = flight(10), hard = flight(50);
    expect(normal.compression).toBeGreaterThan(0.05);
    expect(normal.compression).toBeGreaterThan(soft.compression);
    expect(hard.compression).toBeGreaterThan(normal.compression);
    expect(hard.compression).toBeLessThanOrEqual(CAR.landingCompressionMax);
    expect(normal.rebound).toBeGreaterThan(0);
    expect(hard.rebound).toBeLessThanOrEqual(CAR.landingReboundMax);
    expect(Math.abs(normal.offsets[59])).toBeLessThan(0.001); // settled within 0.5 s
    expect(normal.spring.offset).toBe(0);
    expect(normal.spring.velocity).toBe(0);
    // Later mathematical oscillations are below a tenth of a millimetre, not visible rebounds.
    expect(normal.offsets.filter((x, i, a) => i > 0 && x > 1e-4 && a[i - 1] < 0)).toHaveLength(1);
  });

  it('matches at common times at 30, 60 and 144 FPS', () => {
    const springs = [30, 60, 144].map(fps => {
      const spring = new LandingSpring(); spring.land(10);
      for (let i = 0; i < fps / 6; i++) spring.step(1 / fps);
      return spring;
    });
    for (const spring of springs.slice(1)) {
      expect(spring.offset).toBeCloseTo(springs[0].offset, 12);
      expect(spring.velocity).toBeCloseTo(springs[0].velocity, 12);
    }
    const peaks = [30, 60, 144].map(fps => flight(10, fps).compression);
    expect(Math.max(...peaks) - Math.min(...peaks)).toBeLessThan(0.008);
  });

  it('resets offset and velocity before reuse', () => {
    const spring = new LandingSpring(); spring.land(10); spring.step(0.05);
    spring.reset(); spring.step(0.01);
    expect(spring.offset).toBe(0); expect(spring.velocity).toBe(0);
    spring.land(10); spring.step(0.05);
    const fresh = new LandingSpring(); fresh.land(10); fresh.step(0.05);
    expect(spring).toEqual(fresh);
  });

  it('reads live settings and keeps extreme impulses within compression/rebound limits', () => {
    CAR.landingCompressionMax = 0.01; CAR.landingReboundMax = 0.001;
    CAR.landingSpringDamping = 0.1;
    const { offsets } = flight(1000);
    expect(offsets.every(x => x >= -0.01 && x <= 0.001)).toBe(true);
    const spring = new LandingSpring();
    spring.land(100); spring.land(100);
    expect(spring.velocity).toBe(-CAR.landingImpulseMax);
    spring.step(0); expect(spring.offset).toBe(0);
    spring.step(10); expect(spring.offset).toBe(0);
  });
});
