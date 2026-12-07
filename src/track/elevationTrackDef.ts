// Authored figure-eight elevation acceptance fixture from decision 0011 §8. Node-safe.
import type { NetworkRouteDefinition, RoadProfile } from './route';

const barrier = (offset: number) => ({ offset, height: 4, thickness: 3 });

const street: RoadProfile = {
  leftWidth: 7,
  rightWidth: 7,
  bank: 0,
  lanes: [
    { id: 'a', centre: -3.5, direction: 1 },
    { id: 'b', centre: 3.5, direction: 1 },
  ],
  leftBarrier: barrier(-7.4),
  rightBarrier: barrier(7.4),
};

const deck: RoadProfile = {
  leftWidth: 6,
  rightWidth: 6,
  bank: 0,
  lanes: [
    { id: 'a', centre: -3, direction: 1 },
    { id: 'b', centre: 3, direction: 1 },
  ],
  leftBarrier: barrier(-6.4),
  rightBarrier: barrier(6.4),
};

const R = 50; // quarter-turn radius (m)
const NORTH_LOOP_LEN = 300 + 3 * (Math.PI / 2) * R;
const WIDTH_TAPER = 40; // m: smooth street (7 m) <-> deck (6 m) width taper at ramp/jump joins

/**
 * Start line on `edges.street` (s = 130 m, z = -120 m): the 6-car grid spans s = 86..116 m
 * at lateral ±4.5 m (within ±7 m width with 1.4 m margin per side), and the straight ahead
 * leads directly under the bridge at z = 0 (s = 250 m).
 */
export const ELEVATION_START_S = 130;

export const ELEVATION_TRACK: NetworkRouteDefinition = {
  startS: ELEVATION_START_S,
  profiles: { street, deck },
  // C1a-4: street look + 3D city (visual only; physics, AI and race read nothing from this flag).
  presentation: 'city',
  edges: [
    {
      id: 'street',
      profile: 'street',
      plan: [{ kind: 'line', from: [0, -250], to: [0, 150] }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'northLoop',
      profile: 'street',
      plan: [
        { kind: 'arc', center: [-50, 150], radius: R, startAngle: 0, sweep: Math.PI / 2 },
        { kind: 'line', from: [-50, 200], to: [-250, 200] },
        { kind: 'arc', center: [-250, 150], radius: R, startAngle: Math.PI / 2, sweep: Math.PI / 2 },
        { kind: 'line', from: [-300, 150], to: [-300, 50] },
        { kind: 'arc', center: [-250, 50], radius: R, startAngle: Math.PI, sweep: Math.PI / 2 },
      ],
      profileKeys: [
        { u: 0, profile: 'street' },
        { u: NORTH_LOOP_LEN - WIDTH_TAPER, profile: 'street' },
        { u: NORTH_LOOP_LEN, profile: 'deck' },
      ],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'ramp',
      profile: 'deck',
      plan: [{ kind: 'line', from: [-250, 0], to: [-100, 0] }],
      // Exact lengths 54/7 ≈ 7.714 m and 604/7 ≈ 86.286 m (0011 §8 rounds to 7.7 / 86.3) so y closes at exact 8.000 m.
      vertical: {
        startY: 0,
        segments: [
          { kind: 'grade', length: 54 / 7, grade: 0 },
          { kind: 'curve', radius: 300, fromGrade: 0, toGrade: 0.07 },
          { kind: 'grade', length: 604 / 7, grade: 0.07 },
          { kind: 'curve', radius: 500, fromGrade: 0.07, toGrade: 0 },
        ],
      },
    },
    {
      id: 'bridge',
      profile: 'deck',
      plan: [{ kind: 'line', from: [-100, 0], to: [60, 0] }],
      vertical: { startY: 8, segments: [] },
      slabThickness: 1,
      piers: [{ x: -12, z: 0 }, { x: 12, z: 0 }],
    },
    {
      id: 'jump',
      profile: 'deck',
      plan: [{ kind: 'line', from: [60, 0], to: [209, 0] }],
      vertical: {
        startY: 8,
        segments: [
          { kind: 'curve', radius: 200, fromGrade: 0, toGrade: 0.10 },
          { kind: 'grade', length: 10, grade: 0.10 },
          { kind: 'curve', radius: 20, fromGrade: 0.10, toGrade: -0.10 },
          { kind: 'grade', length: 85, grade: -0.10 },
          { kind: 'curve', radius: 300, fromGrade: -0.10, toGrade: 0 },
        ],
      },
      // Edge starts at x = 60, so x ∈ [70, 100] (approach + R=20 crest at x ∈ [90, 94]) maps to edge u ∈ [10, 40].
      jumps: [{ startU: 10, endU: 40 }],
    },
    {
      id: 'southLoop',
      profile: 'street',
      plan: [
        { kind: 'line', from: [209, 0], to: [340, 0] },
        { kind: 'arc', center: [340, -50], radius: R, startAngle: Math.PI / 2, sweep: -Math.PI / 2 },
        { kind: 'line', from: [390, -50], to: [390, -250] },
        { kind: 'arc', center: [340, -250], radius: R, startAngle: 0, sweep: -Math.PI / 2 },
        { kind: 'line', from: [340, -300], to: [50, -300] },
        { kind: 'arc', center: [50, -250], radius: R, startAngle: -Math.PI / 2, sweep: -Math.PI / 2 },
      ],
      profileKeys: [
        { u: 0, profile: 'deck' },
        { u: WIDTH_TAPER, profile: 'street' },
      ],
      vertical: { startY: 0, segments: [] },
    },
  ],
  route: [
    { edgeId: 'street', direction: 1 },
    { edgeId: 'northLoop', direction: 1 },
    { edgeId: 'ramp', direction: 1 },
    { edgeId: 'bridge', direction: 1 },
    { edgeId: 'jump', direction: 1 },
    { edgeId: 'southLoop', direction: 1 },
  ],
};
