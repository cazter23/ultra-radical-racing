// The sampled engine's maths: rpm crossfade, playback rate and the on/off-load blend.
import { describe, expect, it } from 'vitest';
import { crossfadeWeights, loadWeights, playbackRate } from '../src/audio/engineMix';

const RPMS = [800, 2500, 4500, 6500];
const weights = (rpm: number, width = 0.8) => crossfadeWeights(rpm, RPMS, width, RPMS.map(() => 0));
const sumSq = (w: number[]) => w.reduce((a, v) => a + v * v, 0);

describe('rpm crossfade', () => {
  it('is equal-power: the squares of the weights sum to 1 at every rpm and width', () => {
    for (const width of [0, 0.3, 0.8, 1]) {
      for (let rpm = 0; rpm <= 9000; rpm += 37) expect(sumSq(weights(rpm, width))).toBeCloseTo(1, 9);
    }
  });

  it('only the two loops either side of the rpm are active', () => {
    for (let rpm = 801; rpm < 6500; rpm += 53) {
      const w = weights(rpm, 1);
      const hi = RPMS.findIndex((r) => r > rpm);
      w.forEach((v, i) => {
        if (i !== hi - 1 && i !== hi) expect(v).toBe(0);
      });
      expect(w.filter((v) => v > 0).length).toBeLessThanOrEqual(2);
    }
  });

  it('below the lowest or above the highest loop, the nearest loop takes full weight', () => {
    expect(weights(0)).toEqual([1, 0, 0, 0]);
    expect(weights(500)).toEqual([1, 0, 0, 0]);
    expect(weights(800)).toEqual([1, 0, 0, 0]);
    expect(weights(6500)).toEqual([0, 0, 0, 1]);
    expect(weights(9000)).toEqual([0, 0, 0, 1]);
  });

  it('at a loop rpm that loop plays alone; between two loops the weight moves smoothly from one to the other', () => {
    expect(weights(2500)).toEqual([0, 1, 0, 0]);
    let prev = 1;
    for (let rpm = 2500; rpm <= 4500; rpm += 20) {
      const lo = weights(rpm, 1)[1];
      expect(lo).toBeLessThanOrEqual(prev + 1e-12);
      expect(prev - lo).toBeLessThan(0.05); // no jumps at width 1
      prev = lo;
    }
    // At the midpoint in pitch (geometric mean) the two are equal.
    const mid = Math.sqrt(2500 * 4500);
    const w = weights(mid, 0.5);
    expect(w[1]).toBeCloseTo(w[2], 9);
  });

  it('a narrower width keeps each loop pure for longer', () => {
    expect(weights(2700, 0.4)).toEqual([0, 1, 0, 0]);
    expect(weights(2700, 1)[2]).toBeGreaterThan(0);
    expect(weights(3300, 0)[1]).toBe(1); // hard switch: below the midpoint, all low loop
    expect(weights(3400, 0)[2]).toBe(1);
  });
});

describe('playback rate', () => {
  it('equals rpm / sampleRpm inside the limit', () => {
    for (const rpm of [2000, 2500, 3000, 3200]) {
      const r = playbackRate(rpm, 2500, 0.3, 0.3);
      expect(r.rate).toBeCloseTo(rpm / 2500, 12);
      expect(r.clamped).toBe(false);
    }
  });

  it('is clamped to ±30% and reports the clamping', () => {
    const up = playbackRate(4000, 2500, 0.3, 0.3);
    expect(up.rate).toBeCloseTo(1.3, 12);
    expect(up.clamped).toBe(true);
    const down = playbackRate(1000, 2500, 0.3, 0.3);
    expect(down.rate).toBeCloseTo(0.7, 12);
    expect(down.clamped).toBe(true);
    expect(playbackRate(2500 * 1.3, 2500, 0.3, 0.3).clamped).toBe(false); // the edge itself is allowed
  });

  it('the up and down limits are separate', () => {
    expect(playbackRate(5000, 2500, 0.6, 0.45).rate).toBeCloseTo(1.6, 12);
    expect(playbackRate(1000, 2500, 0.6, 0.45).rate).toBeCloseTo(0.55, 12);
  });

  it('reuses the object it is given', () => {
    const out = { rate: 0, clamped: true };
    expect(playbackRate(2500, 2500, 0.3, 0.3, out)).toBe(out);
    expect(out).toEqual({ rate: 1, clamped: false });
  });
});

describe('on/off-load blend', () => {
  it('is equal-power, all off-load when lifted and all on-load at full throttle', () => {
    const o = { on: 0, off: 0 };
    expect(loadWeights(0, o)).toEqual({ on: 0, off: 1 });
    loadWeights(1, o);
    expect(o.on).toBeCloseTo(1, 12);
    expect(o.off).toBeCloseTo(0, 12);
    for (let t = 0; t <= 1; t += 0.05) {
      loadWeights(t, o);
      expect(o.on * o.on + o.off * o.off).toBeCloseTo(1, 12);
    }
  });
});
