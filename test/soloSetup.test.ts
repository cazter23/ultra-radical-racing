import { describe, expect, it } from 'vitest';
import type { Options } from '../src/meta/catalog';
import { payoutDelta, timingDisplay } from '../src/ui/soloSetup';

const standard: Options = { laps: 2, difficulty: 'normal', look: 'daylight', rivals: 3 };
const display = (options: Partial<Options> = {}) => timingDisplay({ ...standard, ...options }, 2650, 65);

describe('Solo Race timing display', () => {
  it('updates distance and purse with lap count while risk stays standard', () => {
    const one = display({ laps: 1 });
    const two = display();
    expect(one).toMatchObject({ laps: '1 Lap', duration: '~1:00', base: '×0.70 base', multiplier: '×1.00' });
    expect(two).toMatchObject({ laps: '2 Laps', duration: '~2:00', base: '×0.85 base', multiplier: '×1.00' });
    expect(two.first).toBeGreaterThan(one.first);
    expect(Object.values(two.tags).filter(Boolean)).toEqual([]);
  });

  it('shows only active risk tags, including the bonus at five through seven rivals', () => {
    for (const rivals of [5, 6, 7]) {
      expect(display({ difficulty: 'hard', look: 'night', rivals })).toMatchObject({
        multiplier: '×1.75',
        tags: {
          time: { text: 'NIGHT +15%', positive: true },
          difficulty: { text: 'HARD +50%', positive: true },
          grid: { text: '5+ RIVALS +10%', positive: true },
        },
      });
    }
    expect(display({ difficulty: 'easy', rivals: 2 }).tags).toEqual({
      time: undefined,
      difficulty: { text: 'EASY -30%', positive: false },
      grid: { text: 'SMALL GRID -15%', positive: false },
    });
  });

  it('replaces podium estimates with a solo finish purse at zero rivals', () => {
    expect(display().podium).toEqual({ second: '$650', third: '$450' });
    const solo = display({ rivals: 0 });
    expect(solo.podium).toBeUndefined();
    expect(solo.first).toBe(120);
    expect(solo.tags.grid).toEqual({ text: 'SOLO -40%', positive: false });
  });

  it('formats payout changes without showing a delta on first render or a tie', () => {
    expect(payoutDelta(undefined, 1000)).toBeUndefined();
    expect(payoutDelta(1000, 1000)).toBeUndefined();
    expect(payoutDelta(1000, 1210)).toBe('↑ +$210');
    expect(payoutDelta(1000, 860)).toBe('↓ -$140');
  });
});
