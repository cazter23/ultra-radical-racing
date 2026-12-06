import type { FlatRouteDefinition, FlatSpan, RoadProfile, XYZ } from './route';

const xyz = (x: number, z: number): XYZ => [x, 0, z];
const span = (name: string, a: XYZ, b: XYZ, c: XYZ, d: XYZ): FlatSpan => ({ name, controlsXYZ: [a, b, c, d] });
const straight = (name: string, x: number, z: number, ex: number, ez: number) => span(name,
  xyz(x, z), xyz(x + (ex - x) / 3, z + (ez - z) / 3), xyz(x + 2 * (ex - x) / 3, z + 2 * (ez - z) / 3), xyz(ex, ez));
const profile = (leftWidth: number, rightWidth: number, lanes: readonly [string, number][]): RoadProfile => ({
  leftWidth, rightWidth, bank: 0,
  lanes: lanes.map(([id, centre]) => ({ id, centre, direction: 1 })),
  leftBarrier: { offset: -leftWidth - 0.4, height: 1.2, thickness: 3 },
  rightBarrier: { offset: rightWidth + 0.4, height: 1.2, thickness: 3 },
});
const K = 0.5522847498307936; // cubic quarter-circle control distance / radius
const R = 40;

export const TEST_TRACK: FlatRouteDefinition = {
  // Preserve the measured race grid: s=86..116 on the 26 m wide straight.
  startS: 130,
  profiles: {
    start: profile(13, 13, [['left', -26 / 3], ['middle', 0], ['right', 26 / 3]]),
    narrow: profile(7, 7, [['left', -3.5], ['right', 3.5]]),
    bend: profile(10, 10, [['left', -6.5], ['middle', 0], ['right', 6.5]]),
    taper: profile(10, 17, [['left', -6.5], ['middle', 0], ['right', 6.5]]),
    four: profile(10, 17, [['left', -6.5], ['middle', 0], ['right', 6.5], ['extra', 13.5]]),
    sweeper: profile(16, 16, [['left', -10.5], ['middle', 0], ['right', 10.5]]),
  },
  edge: {
    id: 'flat-test', profile: 'start',
    spans: [
      straight('start / narrow straight', 0, 0, 0, 430),
      span('hairpin entry', xyz(0, 430), xyz(0, 430 + K * R), xyz(-R + K * R, 430 + R), xyz(-R, 430 + R)),
      span('hairpin exit', xyz(-R, 430 + R), xyz(-R - K * R, 430 + R), xyz(-2 * R, 430 + K * R), xyz(-2 * R, 430)),
      straight('hairpin runout', -80, 430, -80, 340),
      span('chicane west', xyz(-80, 340), xyz(-80, 285), xyz(-135, 255), xyz(-135, 200)),
      span('chicane east', xyz(-135, 200), xyz(-135, 160), xyz(-110, 140), xyz(-110, 100)),
      span('return bend', xyz(-110, 100), xyz(-110, 50), xyz(-180, 10), xyz(-180, -40)),
      straight('one-sided lane taper', -180, -40, -180, -100),
      span('wide sweeper entry', xyz(-180, -100), xyz(-180, -100 - K * 90), xyz(-90 - K * 90, -190), xyz(-90, -190)),
      span('wide sweeper exit', xyz(-90, -190), xyz(-90 + K * 90, -190), xyz(0, -100 - K * 90), xyz(0, -100)),
      straight('start approach', 0, -100, 0, 0),
    ],
    profileKeys: [
      { u: 0, profile: 'start' }, { u: 190, profile: 'start' },
      { u: 265, profile: 'narrow' }, { u: 370, profile: 'narrow' },
      { u: 425, profile: 'bend' }, { u: 970, profile: 'bend' },
      { u: 1040, profile: 'taper' }, { u: 1040, profile: 'four' },
      { u: 1080, profile: 'four' }, { u: 1150, profile: 'sweeper' },
      { u: 1390, profile: 'sweeper' }, { u: 1470, profile: 'start' },
    ],
  },
  route: [{ edgeId: 'flat-test', direction: 1 }],
};
