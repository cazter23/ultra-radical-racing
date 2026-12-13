import { describe, expect, it } from 'vitest';
import {
  barStep,
  fitMinimap,
  formatTime,
  formatUnfinishedGap,
  minimapHeadingDeg,
  minimapX,
  minimapY,
  ordinal,
} from '../src/game/systems/raceHud';

describe('raceHud formatting', () => {
  it('ordinal handles teens and 1/2/3 endings', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th',
    ]);
  });

  it('formatTime rounds to centiseconds and carries into seconds and minutes', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(-3)).toBe('0:00.00');
    expect(formatTime(5.004)).toBe('0:05.00');
    expect(formatTime(59.996)).toBe('1:00.00');
    expect(formatTime(83.456)).toBe('1:23.46');
    expect(formatTime(600)).toBe('10:00.00');
  });

  it('formatUnfinishedGap reports metres under a lap and laps beyond', () => {
    expect(formatUnfinishedGap(2900, 3, 1000)).toBe('+100 m');
    expect(formatUnfinishedGap(2999.9, 3, 1000)).toBe('+1 m');
    expect(formatUnfinishedGap(3000, 3, 1000)).toBe('+1 m');
    expect(formatUnfinishedGap(2000, 3, 1000)).toBe('+1 lap');
    expect(formatUnfinishedGap(500, 3, 1000)).toBe('+2 laps');
  });
});

describe('raceHud minimap', () => {
  it('fits a wide shape into the padded square, centred, aspect kept', () => {
    const fit = fitMinimap([-500, 500, 500, -500], [100, 100, 300, 300], 200, 10);
    expect(fit.scale).toBeCloseTo(180 / 1000);
    // Long axis spans exactly the padded box.
    expect(minimapX(fit, -500)).toBeCloseTo(10);
    expect(minimapX(fit, 500)).toBeCloseTo(190);
    // Short axis is centred, not stretched.
    expect(minimapY(fit, 100)).toBeCloseTo(100 - 18);
    expect(minimapY(fit, 300)).toBeCloseTo(100 + 18);
  });

  it('keeps every sample inside the box for a tall shape', () => {
    const xs = [3, 7, 5];
    const zs = [-2000, 0, 1000];
    const fit = fitMinimap(xs, zs, 200, 14);
    for (let i = 0; i < xs.length; i++) {
      for (const v of [minimapX(fit, xs[i]), minimapY(fit, zs[i])]) {
        expect(v).toBeGreaterThanOrEqual(14 - 1e-9);
        expect(v).toBeLessThanOrEqual(186 + 1e-9);
      }
    }
  });

  it('degenerate input does not produce NaN', () => {
    const empty = fitMinimap([], [], 200, 10);
    expect(Number.isFinite(minimapX(empty, 5))).toBe(true);
    const dot = fitMinimap([4], [4], 200, 10);
    expect(minimapX(dot, 4)).toBeCloseTo(100);
    expect(minimapY(dot, 4)).toBeCloseTo(100);
  });

  it('heading rotation turns an up-pointing marker onto forward (sin h, cos h)', () => {
    for (const h of [0, 0.7, Math.PI / 2, -2.1, Math.PI]) {
      const t = (minimapHeadingDeg(h) * Math.PI) / 180;
      // Rotating (0, -1) clockwise by t in y-down space gives (sin t, -cos t).
      expect(Math.sin(t)).toBeCloseTo(Math.sin(h));
      expect(-Math.cos(t)).toBeCloseTo(Math.cos(h));
    }
  });

  it('barStep clamps and quantises', () => {
    expect(barStep(-1)).toBe(0);
    expect(barStep(NaN)).toBe(0);
    expect(barStep(0.504)).toBe(50);
    expect(barStep(1.2)).toBe(100);
  });
});
