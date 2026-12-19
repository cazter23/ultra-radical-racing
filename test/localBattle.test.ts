import { expect, it } from 'vitest';
import { ROSTER } from '../src/car/cars';
import { battleCar } from '../src/ui/battlePrint';
import { assignPad, getSplitSetupDraft, resetSplitSetupDraft, seatKey } from '../src/ui/screens/splitSetup';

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
  const prints = ROSTER.map(battleCar);
  expect(new Set(prints).size).toBe(ROSTER.length);
  for (const svg of prints) {
    expect(svg).toContain('var(--paint)');
    expect(svg).not.toMatch(/NaN|undefined/);
  }
});
