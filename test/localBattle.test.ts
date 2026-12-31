import { expect, it } from 'vitest';
import { ARROW_KEY_BINDINGS, DEFAULT_KEY_BINDINGS } from '../src/input/inputConfig';
import { ROSTER } from '../src/car/cars';
import { battleCar, hasBattleCarPlate } from '../src/ui/battlePrint';
import { renderSplitKeyboardSchematic } from '../src/ui/controlsSchematics';
import { assignPad, getSplitSetupDraft, resetSplitSetupDraft, seatControlChips, seatKey } from '../src/ui/screens/splitSetup';

it('routes simultaneous keyboard zones independently, including both Enter keys', () => {
  for (const [i, keys] of [
    ['KeyA','KeyD','KeyW','KeyS','Space'],
    ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'],
    ['KeyJ','KeyL','KeyI','KeyK','KeyO'],
    ['Numpad4','Numpad6','Numpad8','Numpad5','NumpadEnter'],
  ].entries()) {
    expect(keys.map(k => seatKey(k, 4))).toEqual(
      ['left','right','up','down','confirm'].map(action => ({seat:i, action})));
    expect(seatKey(keys[0], i)).toBeUndefined();
  }
  expect(seatKey('Escape', 4)).toBeUndefined();
});

it('swaps occupied controllers without duplicating a pad and resets the draft', () => {
  resetSplitSetupDraft();
  const seats = getSplitSetupDraft().pads;
  seats.push(2, 0, -1, -1);
  assignPad(seats, 1, 2);
  expect(seats).toEqual([0, 2, -1, -1]);
  assignPad(seats, 3, 0);
  expect(seats).toEqual([-1, 2, -1, 0]);
  assignPad(seats, 3, -1);
  expect(seats).toEqual([-1, 2, -1, -1]);
  resetSplitSetupDraft();
  expect(getSplitSetupDraft().pads).toEqual([]);
});

it('prints a unique paintable illustration for every roster car', () => {
  expect(ROSTER).toHaveLength(15);
  const prints = ROSTER.map(battleCar);
  expect(new Set(prints).size).toBe(ROSTER.length);
  const bodies = prints.map((svg, i) => {
    expect(hasBattleCarPlate(ROSTER[i])).toBe(true);
    expect(svg).toMatch(/^<svg viewBox="0 0 590 268"[^>]*>[\s\S]+<\/svg>$/);
    expect(svg).not.toMatch(/NaN|undefined|Infinity|d=""/);
    // Node has no DOMParser. Reduce the closed drawing elements and nested
    // groups, leaving only the root if all tags are balanced.
    let tree = svg.replace(/<(?:path|circle|ellipse)(?: [\w-]+="[^"]*")*\/>/g, '').replace(/>\s+</g, '><');
    while (/<g(?: [\w-]+="[^"]*")*><\/g>/.test(tree)) {
      tree = tree.replace(/<g(?: [\w-]+="[^"]*")*><\/g>/g, '');
    }
    expect(tree).toMatch(/^<svg [^>]+><\/svg>$/);
    const body = svg.match(/<path data-body="([^"]+)" d="(M[^"]+Z)" fill="var\(--paint\)"/);
    expect(body, ROSTER[i]).toBeTruthy();
    return { family: body![1], contour: body![2] };
  });
  expect(new Set(bodies.map(b => b.family)).size).toBe(5);
  // Both ends must differ even if every model has its own roof and glass.
  for (const offset of [0, -22]) {
    const ends = bodies.map(({ contour }) => contour.slice(offset).slice(0, 22));
    expect(new Set(ends).size).toBe(ROSTER.length);
  }
});

it('formats seat control chips for keyboard and gamepad layouts and filters the split keyboard map by player count', () => {
  expect(seatControlChips(0, -1, 'standard')).toEqual([
    { keys: 'W A S D', label: 'Drive' },
    { keys: 'L-Shift', label: 'Drift' },
    { keys: 'Space', label: 'Nitro' },
    { keys: 'R', label: 'Reset' },
  ]);
  expect(seatControlChips(1, -1, 'standard')[0]).toEqual({ keys: '↑ ↓ ← →', label: 'Drive' });
  expect(seatControlChips(0, 0, 'classic')).toContainEqual({ keys: 'A / X', label: 'Gas / Brake' });
  expect(seatControlChips(0, 0, 'bumperNitro')).toContainEqual({ keys: 'LB', label: 'Nitro' });

  const twoPlayer = renderSplitKeyboardSchematic(null, { playerCount: 2, p1Bindings: DEFAULT_KEY_BINDINGS });
  expect(twoPlayer).toContain('data-player="P1"');
  expect(twoPlayer).toContain('data-player="P2"');
  expect(twoPlayer).not.toContain('data-player="P3"');
  expect(twoPlayer).not.toContain('data-player="P4"');

  const customP1 = renderSplitKeyboardSchematic(0, { playerCount: 2, p1Bindings: ARROW_KEY_BINDINGS });
  expect(customP1).toContain('data-player="P1"');
  expect(customP1).not.toContain('data-player="P3"');
});
