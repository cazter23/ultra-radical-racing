// Dev fixture for C1a junctions, off-route branch, blocked side street and shortcut tag. Node-safe.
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

export const JUNCTION_START_S = 100;

/**
 * Closed ~1.21 km flat loop with:
 * - J1 at (0, 175): open 3-way fork onto off-route `shortcutBranch` (right/-X) + blocked side street `J1-east` (left/+X)
 * - `shortcutBranch`: 170 m off-route street tagged `shortcut: { rejoinsAt: 'southStraight' }` (~314 m shorter than the north loop)
 * - J2 at (-200, 175): open 3-way rejoin back onto `southStraight`
 *
 * Select in browser with `?track=junction&mute`.
 */
export const JUNCTION_TRACK: NetworkRouteDefinition = {
  startS: JUNCTION_START_S,
  profiles: { street },
  visualOnlyStructures: true,
  presentation: 'city',
  edges: [
    {
      id: 'startStraight',
      profile: 'street',
      district: 'downtown',
      plan: [{ kind: 'line', from: [0, 0], to: [0, 160] }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'j1Thru',
      profile: 'street',
      district: 'downtown',
      plan: [{ kind: 'line', from: [0, 160], to: [0, 190] }],
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: 1, startU: 0, endU: 30, junctionId: 'J1' },
        { side: -1, startU: 0, endU: 30, junctionId: 'J1' },
      ],
    },
    {
      id: 'northApproach',
      profile: 'street',
      district: 'commercial',
      plan: [{ kind: 'line', from: [0, 190], to: [0, 290] }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'northArc',
      profile: 'street',
      district: 'commercial',
      plan: [{ kind: 'arc', center: [-100, 290], radius: 100, startAngle: 0, sweep: Math.PI }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'westApproach',
      profile: 'street',
      district: 'commercial',
      plan: [{ kind: 'line', from: [-200, 290], to: [-200, 190] }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'j2Thru',
      profile: 'street',
      district: 'downtown',
      plan: [{ kind: 'line', from: [-200, 190], to: [-200, 160] }],
      vertical: { startY: 0, segments: [] },
      barrierGaps: [
        { side: 1, startU: 0, endU: 30, junctionId: 'J2' },
      ],
    },
    {
      id: 'southStraight',
      profile: 'street',
      district: 'downtown',
      plan: [{ kind: 'line', from: [-200, 160], to: [-200, 0] }],
      vertical: { startY: 0, segments: [] },
    },
    {
      id: 'southArc',
      profile: 'street',
      district: 'waterfront',
      plan: [{ kind: 'arc', center: [-100, 0], radius: 100, startAngle: Math.PI, sweep: Math.PI }],
      vertical: { startY: 0, segments: [] },
    },
    // Off-route branch edge (not in route[]): leaves J1 right (-X) and rejoins J2 onto southStraight.
    {
      id: 'shortcutBranch',
      profile: 'street',
      district: 'commercial',
      plan: [{ kind: 'line', from: [-15, 175], to: [-185, 175] }],
      vertical: { startY: 0, segments: [] },
      shortcut: { rejoinsAt: 'southStraight' },
    },
  ],
  route: [
    { edgeId: 'startStraight', direction: 1 },
    { edgeId: 'j1Thru', direction: 1 },
    { edgeId: 'northApproach', direction: 1 },
    { edgeId: 'northArc', direction: 1 },
    { edgeId: 'westApproach', direction: 1 },
    { edgeId: 'j2Thru', direction: 1 },
    { edgeId: 'southStraight', direction: 1 },
    { edgeId: 'southArc', direction: 1 },
  ],
  junctions: [
    {
      id: 'J1',
      y: 0,
      cornerRadius: 7.6,
      approaches: [
        { edgeId: 'startStraight', attach: 'end' },
        { edgeId: 'shortcutBranch', attach: 'start' },
        { edgeId: 'northApproach', attach: 'start' },
      ],
      blockedArms: [
        {
          id: 'J1-east',
          origin: [15, 0, 175],
          dirXZ: [1, 0],
          width: 14.8,
          visualLength: 55,
          barricadeSetback: 2.5,
          blockerStyle: 'roadworks',
        },
      ],
      connectors: [
        {
          id: 'j1-thru-a',
          fromEdgeId: 'startStraight',
          fromLaneId: 'a',
          toEdgeId: 'northApproach',
          toLaneId: 'a',
          viaEdgeId: 'j1Thru',
        },
        {
          id: 'j1-thru-b',
          fromEdgeId: 'startStraight',
          fromLaneId: 'b',
          toEdgeId: 'northApproach',
          toLaneId: 'b',
          viaEdgeId: 'j1Thru',
        },
        {
          id: 'j1-fork-a',
          fromEdgeId: 'startStraight',
          fromLaneId: 'a',
          toEdgeId: 'shortcutBranch',
          toLaneId: 'a',
          offRoute: true,
          plan: [{ kind: 'arc', center: [-15, 160], radius: 18.5, startAngle: 0, sweep: Math.PI / 2 }],
        },
        {
          id: 'j1-fork-b',
          fromEdgeId: 'startStraight',
          fromLaneId: 'b',
          toEdgeId: 'shortcutBranch',
          toLaneId: 'b',
          offRoute: true,
          plan: [{ kind: 'arc', center: [-15, 160], radius: 11.5, startAngle: 0, sweep: Math.PI / 2 }],
        },
      ],
    },
    {
      id: 'J2',
      y: 0,
      cornerRadius: 7.6,
      approaches: [
        { edgeId: 'westApproach', attach: 'end' },
        { edgeId: 'southStraight', attach: 'start' },
        { edgeId: 'shortcutBranch', attach: 'end' },
      ],
      connectors: [
        {
          id: 'j2-thru-a',
          fromEdgeId: 'westApproach',
          fromLaneId: 'a',
          toEdgeId: 'southStraight',
          toLaneId: 'a',
          viaEdgeId: 'j2Thru',
        },
        {
          id: 'j2-thru-b',
          fromEdgeId: 'westApproach',
          fromLaneId: 'b',
          toEdgeId: 'southStraight',
          toLaneId: 'b',
          viaEdgeId: 'j2Thru',
        },
        {
          id: 'j2-rejoin-a',
          fromEdgeId: 'shortcutBranch',
          fromLaneId: 'a',
          toEdgeId: 'southStraight',
          toLaneId: 'a',
          offRoute: true,
          plan: [{ kind: 'arc', center: [-185, 160], radius: 18.5, startAngle: Math.PI / 2, sweep: Math.PI / 2 }],
        },
        {
          id: 'j2-rejoin-b',
          fromEdgeId: 'shortcutBranch',
          fromLaneId: 'b',
          toEdgeId: 'southStraight',
          toLaneId: 'b',
          offRoute: true,
          plan: [{ kind: 'arc', center: [-185, 160], radius: 11.5, startAngle: Math.PI / 2, sweep: Math.PI / 2 }],
        },
      ],
    },
  ],
};
