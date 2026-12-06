import { describe, expect, it } from 'vitest';
import { SPEED_LINES } from '../src/render/renderConfig';
import {
  speedLineLevel,
  streakCount,
  streakFade,
  streakLength,
  streakSpawn,
  type StreakSpot,
} from '../src/render/speedLineCurves';
import { seededRandom } from './harness';

describe('speed lines (wind streaks)', () => {
  it('are off below startKmh and full by fullKmh', () => {
    expect(speedLineLevel(SPEED_LINES.startKmh - 1, 0)).toBe(0);
    expect(speedLineLevel(SPEED_LINES.fullKmh, 0)).toBeCloseTo(1);
    expect(speedLineLevel(SPEED_LINES.fullKmh, 1)).toBeGreaterThan(1); // nitro pushes past full
    expect(streakCount(0, 120)).toBe(0);
    expect(streakCount(2, 120)).toBe(Math.round(120 * SPEED_LINES.density));
  });

  it('are a motion-blur trail: length grows with speed, and nitro stretches it', () => {
    expect(streakLength(0, 0)).toBe(0);
    expect(streakLength(60, 0)).toBeCloseTo(60 * SPEED_LINES.trailTime);
    expect(streakLength(60, 1)).toBeGreaterThan(streakLength(60, 0));
  });

  it('never spawn in the lane ahead or up in the sky', () => {
    const rand = seededRandom(7);
    const out: StreakSpot = { ahead: 0, lateral: 0, height: 0 };
    let left = 0;
    for (let k = 0; k < 2000; k++) {
      streakSpawn(rand(), rand(), rand(), rand(), k % 2 === 0, out);
      expect(Math.abs(out.lateral)).toBeGreaterThanOrEqual(SPEED_LINES.sideMin);
      expect(Math.abs(out.lateral)).toBeLessThanOrEqual(SPEED_LINES.sideMax);
      expect(out.height).toBeGreaterThanOrEqual(SPEED_LINES.heightMin);
      expect(out.height).toBeLessThanOrEqual(SPEED_LINES.heightMax);
      expect(out.ahead).toBeGreaterThanOrEqual(0);
      expect(out.ahead).toBeLessThanOrEqual(SPEED_LINES.aheadMax);
      if (out.lateral < 0) left++;
    }
    expect(left / 2000).toBeGreaterThan(0.4); // both sides
    expect(left / 2000).toBeLessThan(0.6);
  });

  it('respawn far ahead and fade in there, so nothing pops in close', () => {
    const out: StreakSpot = { ahead: 0, lateral: 0, height: 0 };
    streakSpawn(0.5, 0.5, 0.5, 0, false, out);
    expect(out.ahead).toBeGreaterThanOrEqual(0.7 * SPEED_LINES.aheadMax);
    expect(streakFade(SPEED_LINES.aheadMax)).toBe(0);
    expect(streakFade(0.5 * SPEED_LINES.aheadMax)).toBe(1);
  });

  it('stay under the bloom threshold, so they read as air, not neon', () => {
    expect(SPEED_LINES.brightness).toBeLessThan(0.55);
  });
});
