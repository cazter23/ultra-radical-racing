import { describe, expect, it } from 'vitest';
import { emptyInput } from '../src/input/Keyboard';
import { readSplitKeyboard, splitResetCode } from '../src/input/splitBindings';
import { splitInfoRect, splitViewports } from '../src/render/viewports';

describe('Phase 2: splitscreen keyboard bindings & viewports', () => {
  it('isolates P1 WASD from P2 Arrow keys when splitscreen is active', () => {
    const down = new Set<string>(['ArrowUp', 'ArrowRight', 'ShiftRight', 'Enter']);
    const p1 = readSplitKeyboard(down, 0, emptyInput(), undefined, false);
    const p2 = readSplitKeyboard(down, 1, emptyInput(), undefined, false);

    // Arrow keys must NOT drive P1 when multi-player is active.
    expect(p1).toEqual(emptyInput());
    expect(p2).toEqual({
      throttle: 1,
      brake: 0,
      steer: 1,
      nitro: true,
      handbrake: true,
    });

    // Legacy single-player fallback still works when explicitly enabled.
    const sp = readSplitKeyboard(down, 0, emptyInput(), undefined, true);
    expect(sp.throttle).toBe(1);
    expect(sp.steer).toBe(1);
  });

  it('supports alternative P2 controls (CtrlRight + Numpad0) and P3/P4 key zones cleanly', () => {
    const down = new Set<string>([
      'ControlRight', 'Numpad0', 'ArrowDown', // P2
      'KeyI', 'KeyJ', 'KeyU', 'KeyO',        // P3
      'Numpad8', 'Numpad6', 'NumpadAdd', 'NumpadEnter', // P4
    ]);
    const p2 = readSplitKeyboard(down, 1, emptyInput());
    const p3 = readSplitKeyboard(down, 2, emptyInput());
    const p4 = readSplitKeyboard(down, 3, emptyInput());

    expect(p2).toEqual({ throttle: 0, brake: 1, steer: 0, nitro: true, handbrake: true });
    expect(p3).toEqual({ throttle: 1, brake: 0, steer: -1, nitro: true, handbrake: true });
    expect(p4).toEqual({ throttle: 1, brake: 0, steer: 1, nitro: true, handbrake: true });

    const resets = [0, 1, 2, 3].map((i) => splitResetCode(i));
    expect(new Set(resets).size).toBe(4);
    expect(resets).toEqual(['KeyR', 'Backspace', 'KeyP', 'NumpadDivide']);
  });

  it('produces valid non-overlapping normalized viewports for 1..4 players', () => {
    const overlaps = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number },
    ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    for (const [count, layout] of [
      [1, 'horizontal'],
      [2, 'horizontal'],
      [2, 'vertical'],
      [3, 'horizontal'],
      [4, 'horizontal'],
    ] as const) {
      const rects = splitViewports(count, layout);
      expect(rects).toHaveLength(count);
      const allTiles = count === 3 ? [...rects, splitInfoRect(3)!] : rects;
      let area = 0;
      for (let i = 0; i < allTiles.length; i++) {
        const r = allTiles[i];
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(1);
        expect(r.y + r.h).toBeLessThanOrEqual(1);
        area += r.w * r.h;
        for (let j = i + 1; j < allTiles.length; j++) {
          expect(overlaps(r, allTiles[j])).toBe(false);
        }
      }
      expect(area).toBeCloseTo(1, 6);
    }
    expect(splitInfoRect(2)).toBeNull();
    expect(splitInfoRect(4)).toBeNull();
  });
});
