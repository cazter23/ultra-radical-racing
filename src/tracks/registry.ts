// Node-safe track registry: single lookup table for every playable route and test fixture.
// Mesh selection (buildTrackMesh vs buildNetworkMesh) stays keyed off the returned route type.
import type { DrivingRoute } from '../track/DrivingRoute';
import { ELEVATION_TRACK } from '../track/elevationTrackDef';
import { FlatRoute } from '../track/FlatRoute';
import { JUNCTION_TRACK } from '../track/junctionTrackDef';
import { NetworkRoute } from '../track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../track/shinkaiBayDef';
import { TEST_TRACK } from '../track/testTrackDef';
import { Track } from '../track/Track';
import { TWO_WAY_TRACK } from '../track/twoWayTrackDef';

export interface TrackDef {
  readonly id: string;
  readonly name: string;
  readonly selectable: boolean;
  readonly description: string;
  readonly colour: string;
  readonly poster?: { image: string; subtitle: string };
  build(): DrivingRoute;
  readonly defaultLaps: number;
  readonly crewLiveries?: boolean;
  readonly rivalPace?: 'competitive';
  readonly traffic: {
    readonly allowed: boolean;
    readonly densityMul?: number;
  };
  readonly tags: readonly string[];
}

export const DEFAULT_TRACK_ID = 'legacy';

export const TRACKS: readonly TrackDef[] = [
  {
    id: 'legacy',
    name: 'Legacy Loop',
    selectable: false, colour: '#256484',
    description: 'The original street circuit.',
    build: () => new Track(),
    defaultLaps: 3,
    traffic: { allowed: true },
    tags: [],
  },
  {
    id: 'test',
    name: 'Test Track',
    selectable: false, colour: '#755892',
    description: 'A flat handling course.',
    build: () => new FlatRoute(TEST_TRACK),
    defaultLaps: 3,
    traffic: { allowed: true },
    tags: ['test-fixture'],
  },
  {
    id: 'elevation',
    name: 'Elevation Figure-8',
    selectable: false, colour: '#417ca2',
    description: 'Climb and cross over the lower road.',
    build: () => new NetworkRoute(ELEVATION_TRACK),
    defaultLaps: 3,
    traffic: { allowed: true },
    tags: ['test-fixture'],
  },
  {
    id: 'junction',
    name: 'Junction Fork Fixture',
    selectable: false, colour: '#c04772',
    description: 'Take the fork and rejoin the main road.',
    build: () => new NetworkRoute(JUNCTION_TRACK),
    defaultLaps: 3,
    traffic: { allowed: true },
    tags: ['fixture'],
  },
  {
    id: 'two-way',
    name: 'Two-way Street',
    selectable: false, colour: '#295593',
    description: 'Watch for oncoming traffic.',
    build: () => new FlatRoute(TWO_WAY_TRACK),
    defaultLaps: 2,
    traffic: { allowed: true },
    tags: ['test-fixture'],
  },
  {
    id: 'c1-shinkai-bay',
    name: 'Shinkai Bay',
    poster: { image: '/circuits/shinkai-bay.webp', subtitle: 'Waterfront circuit' },
    selectable: true, colour: '#087e9a',
    description: 'Sweep through the city and across the bay.',
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(SHINKAI_BAY_TRACK),
    defaultLaps: 3,
    traffic: { allowed: false },
    tags: ['city'],
  },
];

const BY_ID = new Map<string, TrackDef>(TRACKS.map((t) => [t.id, t]));

/** Looks up a registered track by id, or returns undefined if unknown. */
export function findTrackDef(id: string): TrackDef | undefined {
  return BY_ID.get(id);
}

/** Looks up a registered track by id; throws if the id is not registered. */
export function getTrackDef(id: string): TrackDef {
  const def = BY_ID.get(id);
  if (!def) {
    throw new Error(`Unknown track id "${id}". Registered tracks: ${TRACKS.map((t) => t.id).join(', ')}`);
  }
  return def;
}
