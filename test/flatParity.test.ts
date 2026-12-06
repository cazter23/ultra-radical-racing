import { describe, expect, it } from 'vitest';
import golden from './flatGolden.json';
import { FIXED_SCENARIOS, runScenario } from './flatScenarios';
import { traceHash } from './flatTrace';

describe('flat driving golden traces (fixed inputs only)', () => {
  it('contains exactly the fixed-input scenario set', () => {
    expect(Object.keys(golden.scenarios)).toEqual(FIXED_SCENARIOS.map((s) => s.name));
  });
  for (const scenario of FIXED_SCENARIOS) {
    it(scenario.name, () => {
      const hash = traceHash();
      runScenario(scenario, (snapshot, cars, step) => {
        for (const [index, car] of cars.entries()) {
          if (!Object.is(car.y, 0) || !Object.is(car.vy, 0) || car.grounded !== true || car.airborne !== false) {
            throw new Error(`${scenario.name}, step ${step + 1}, car ${index}: y=${Object.is(car.y, -0) ? '-0' : car.y}, vy=${Object.is(car.vy, -0) ? '-0' : car.vy}, grounded=${car.grounded}, airborne=${car.airborne}`);
          }
        }
        for (const car of cars) {
          const h = car.support;
          if (h.y !== 0 || h.nx !== 0 || h.ny !== 1 || h.nz !== 0 || car.supportMisses !== 0 || car.lookAheadMisses !== 0) {
            throw new Error(`${scenario.name}, step ${step + 1}: ground=${JSON.stringify(h)}, misses=${car.supportMisses}/${car.lookAheadMisses}`);
          }
        }
        hash.add(snapshot);
      });
      expect(hash.hex()).toBe(golden.scenarios[scenario.name as keyof typeof golden.scenarios]);
    });
  }
});

describe('trace normalization', () => {
  const hash = (value: Parameters<ReturnType<typeof traceHash>['add']>[0]) => {
    const h = traceHash(); h.add(value); return h.hex();
  };
  it('normalizes signed zero and NaN without losing infinities', () => {
    expect(hash([-0, NaN])).toBe(hash([0, Number.NaN]));
    expect(hash(Infinity)).not.toBe(hash(-Infinity));
    expect(hash(NaN)).not.toBe(hash(null));
  });
  it('protects numeric bits, field names, types and sequence order', () => {
    expect(hash(1)).not.toBe(hash(1 + Number.EPSILON));
    expect(hash({ x: 1 })).not.toBe(hash({ z: 1 }));
    expect(hash([1, 2])).not.toBe(hash([2, 1]));
    expect(hash(false)).not.toBe(hash(0));
    expect(hash({ b: 2, a: 1 })).toBe(hash({ a: 1, b: 2 }));
  });
});
