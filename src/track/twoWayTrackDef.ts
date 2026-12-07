import type { FlatRouteDefinition, FlatSpan, RoadProfile, XYZ } from './route';

const xyz = (x: number, z: number): XYZ => [x, 0, z];
const span = (name: string, a: XYZ, b: XYZ, c: XYZ, d: XYZ): FlatSpan => ({ name, controlsXYZ: [a, b, c, d] });
const straight = (name: string, x: number, z: number, ex: number, ez: number) => span(name,
  xyz(x, z), xyz(x + (ex - x) / 3, z + (ez - z) / 3), xyz(x + 2 * (ex - x) / 3, z + 2 * (ez - z) / 3), xyz(ex, ez));
const profile = (width: number, wide: boolean): RoadProfile => ({
  leftWidth: width, rightWidth: width, bank: 0,
  // Keep one lane in each direction continuous. Outer lanes end at the narrow street;
  // civilians use persistent lanes only (0012 §2), racers may use the full road.
  lanes: [
    { id: 'reverse', centre: -3.5, direction: -1 },
    { id: 'forward', centre: 3.5, direction: 1 },
    ...(wide ? [
      { id: 'reverse-outer', centre: -10.5, direction: -1 as const },
      { id: 'forward-outer', centre: 10.5, direction: 1 as const },
    ] : []),
  ],
  leftBarrier: { offset: -width - 0.4, height: 1.2, thickness: 3 },
  rightBarrier: { offset: width + 0.4, height: 1.2, thickness: 3 },
});
const K = 0.5522847498307936;
const R = 80;

/** Flat stadium: 700 m head-on straight, broad bends and a 14 m two-lane return street. */
export const TWO_WAY_TRACK: FlatRouteDefinition = {
  startS: 130,
  profiles: { wide: profile(14, true), narrow: profile(7, false) },
  edge: {
    id: 'two-way', profile: 'wide',
    spans: [
      straight('wide head-on straight', 0, 0, 0, 700),
      span('north entry', xyz(0, 700), xyz(0, 700 + K * R), xyz(-R + K * R, 780), xyz(-R, 780)),
      span('north exit', xyz(-R, 780), xyz(-R - K * R, 780), xyz(-160, 700 + K * R), xyz(-160, 700)),
      straight('two-lane street', -160, 700, -160, 0),
      span('south entry', xyz(-160, 0), xyz(-160, -K * R), xyz(-R - K * R, -80), xyz(-R, -80)),
      span('south exit', xyz(-R, -80), xyz(-R + K * R, -80), xyz(0, -K * R), xyz(0, 0)),
    ],
    profileKeys: [
      { u: 0, profile: 'wide' }, { u: 960, profile: 'wide' },
      { u: 1040, profile: 'narrow' }, { u: 1560, profile: 'narrow' },
      { u: 1640, profile: 'wide' },
    ],
  },
  route: [{ edgeId: 'two-way', direction: 1 }],
};
