// Node-safe track registry: single lookup table for every playable route and test fixture.
// Mesh selection (buildTrackMesh vs buildNetworkMesh) stays keyed off the returned route type.
import type { BiomeThemeId, HorizonProfile, LookPresetId } from '../render/lookPresets';
import type { DrivingRoute } from '../track/DrivingRoute';
import { ARASHI_DAM_TRACK } from '../track/arashiDamDef';
import { ELEVATION_TRACK } from '../track/elevationTrackDef';
import { FlatRoute } from '../track/FlatRoute';
import { JUNCTION_TRACK } from '../track/junctionTrackDef';
import { KUROGANE_RIDGE_TRACK } from '../track/kuroganeRidgeDef';
import { MINATO_INTERCHANGE_TRACK } from '../track/minatoInterchangeDef';
import { NetworkRoute } from '../track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../track/shinkaiBayDef';
import { TEST_TRACK } from '../track/testTrackDef';
import { YOTSUBA_METRO_TRACK } from '../track/yotsubaMetroDef';
import { TATSUMI_WANGAN_TRACK } from '../track/tatsumiWanganDef';
import { SAKURAGI_CANAL_TRACK } from '../track/sakuragiCanalDef';
import { KAZAN_STEELWORKS_TRACK } from '../track/kazanSteelworksDef';
import type { CityDecorator, DistrictPass, DistrictPasses, NetworkRouteDefinition } from '../track/route';

export interface TrackDef {
  readonly id: string;
  readonly name: string;
  readonly selectable: boolean;
  readonly description: string;
  readonly colour: string;
  readonly poster?: { image: string; subtitle: string };
  build(): DrivingRoute;
  readonly defaultLaps: number;
  readonly biome?: BiomeThemeId;
  readonly defaultLook?: LookPresetId;
  readonly horizonProfile?: HorizonProfile;
  readonly cityDecorator?: CityDecorator;
  readonly crewLiveries?: boolean;
  readonly rivalPace?: 'competitive';
  readonly tags: readonly string[];
}

export const DEFAULT_TRACK_ID = 'c1-shinkai-bay';

// Established zoning for the original authored circuit. New circuits declare districtPass on their edges.
export const SHINKAI_DISTRICT_PASSES = {
  akiba: { district: 'commercial', edges: { akibaWest: Infinity, j2Turn: Infinity, akibaNorth: Infinity, j3Turn: Infinity, metroNorth: Infinity } },
  boulevard: { district: 'downtown', edges: { shinkaiBlvd: Infinity, civicTurn: Infinity, bayviewReturn: 40 } },
  docks: { district: 'industrial', edges: { skywaySweeper: Infinity, harbourJump: Infinity, pierHairpin: Infinity, dockExit: Infinity } },
  waterfront: { district: 'waterfront', edges: { j5Turn: Infinity, waterfrontS: Infinity, j6Turn: Infinity, bayviewReturn: Infinity } },
  station: { district: 'commercial', edges: { stationSouth: Infinity, j4Thru: Infinity, rampApproach: Infinity } },
  skyway: { district: 'downtown', edges: { shutoRamp: Infinity, bayTunnel: Infinity, shinkaiOverpass: Infinity } },
} as const;

const shinkaiPassesByEdge = new Map<string, DistrictPasses>();
for (const pass of Object.keys(SHINKAI_DISTRICT_PASSES) as DistrictPass[]) {
  for (const [edge, metres] of Object.entries(SHINKAI_DISTRICT_PASSES[pass].edges)) {
    let tags = shinkaiPassesByEdge.get(edge);
    if (!tags) shinkaiPassesByEdge.set(edge, tags = {});
    tags[pass] = metres;
  }
}

/** Compatibility lookup for the original district helpers when called outside a city plan. */
export const originalDistrictPasses: ReadonlyMap<string, DistrictPasses> = shinkaiPassesByEdge;

export function originalCityPasses(definition: NetworkRouteDefinition): ReadonlyMap<string, DistrictPasses> | undefined {
  return definition === SHINKAI_BAY_TRACK ? originalDistrictPasses : undefined;
}

export function cityDecoratorFor(definition: NetworkRouteDefinition): CityDecorator | undefined {
  return definition.cityDecorator ?? (definition === SHINKAI_BAY_TRACK ? 'shinkai-bay' : undefined);
}

const trackDefs: readonly TrackDef[] = [
  {
    id: 'test',
    name: 'Test Track',
    selectable: false, colour: '#755892',
    description: 'A flat handling course.',
    build: () => new FlatRoute(TEST_TRACK),
    defaultLaps: 3,
    tags: ['test-fixture'],
  },
  {
    id: 'elevation',
    name: 'Elevation Figure-8',
    selectable: false, colour: '#417ca2',
    description: 'Climb and cross over the lower road.',
    build: () => new NetworkRoute(ELEVATION_TRACK),
    defaultLaps: 3,
    tags: ['test-fixture'],
  },
  {
    id: 'junction',
    name: 'Junction Fork Fixture',
    selectable: false, colour: '#c04772',
    description: 'Take the fork and rejoin the main road.',
    build: () => new NetworkRoute(JUNCTION_TRACK),
    defaultLaps: 3,
    tags: ['fixture'],
  },
  {
    id: 'c1-shinkai-bay',
    name: 'Shinkai Bay',
    poster: { image: 'circuits/shinkai-bay.webp', subtitle: 'Waterfront circuit' },
    selectable: true, colour: '#087e9a',
    description: 'Sweep through the city and across the bay.',
    biome: 'neoTokyo',
    defaultLook: 'night',
    horizonProfile: 'metro',
    cityDecorator: cityDecoratorFor(SHINKAI_BAY_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(SHINKAI_BAY_TRACK),
    defaultLaps: 3,
    tags: ['city'],
  },
  {
    id: 'c2-kurogane-ridge',
    name: 'Kurogane Ridge',
    poster: { image: 'circuits/kurogane-ridge.webp', subtitle: 'Coastal ridge & viaduct' },
    selectable: true,
    colour: '#1e90ff',
    description: 'Coastal neon touge, dual-branch split and cable-stayed bay span.',
    biome: 'coastal',
    defaultLook: 'night',
    horizonProfile: 'mountainCanyon',
    cityDecorator: cityDecoratorFor(KUROGANE_RIDGE_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(KUROGANE_RIDGE_TRACK),
    defaultLaps: 3,
    tags: ['city', 'coastal'],
  },
  {
    id: 'c3-minato-interchange',
    name: 'Minato Freight & Interchange',
    poster: { image: 'circuits/minato-interchange.webp', subtitle: 'Daylight harbour interchange' },
    selectable: true,
    colour: '#f59e0b',
    description: 'Three-tier sunlit harbour interchange, rail-yard vs flyover split and container quay jump.',
    biome: 'harbour',
    defaultLook: 'daylight',
    horizonProfile: 'harbour',
    cityDecorator: cityDecoratorFor(MINATO_INTERCHANGE_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(MINATO_INTERCHANGE_TRACK),
    defaultLaps: 3,
    tags: ['city', 'harbour'],
  },
  {
    id: 'c4-arashi-dam',
    name: 'Arashi Dam & Canyon',
    poster: { image: 'circuits/arashi-dam.webp', subtitle: 'Dusk hydro-dam & canyon' },
    selectable: true, colour: '#7c5cff',
    description: 'High-altitude canyon climb, narrow hydro-dam crest, twin split tunnels and spillway plunge.',
    biome: 'coastal',
    defaultLook: 'dusk',
    horizonProfile: 'mountainCanyon',
    cityDecorator: cityDecoratorFor(ARASHI_DAM_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(ARASHI_DAM_TRACK),
    defaultLaps: 3,
    tags: ['city', 'coastal'],
  },
  {
    id: 'c5-yotsuba-metro',
    name: 'Yotsuba Metro Circuit',
    poster: { image: 'circuits/yotsuba-metro.webp', subtitle: 'Golden-hour metro & rail trench' },
    selectable: true,
    colour: '#eab308',
    description: 'Tight golden-hour street & rail-trench circuit, 3D-stacked split, Central Station hairpin and Golden Overpass hop.',
    biome: 'neoTokyo',
    defaultLook: 'goldenHour',
    horizonProfile: 'metro',
    cityDecorator: cityDecoratorFor(YOTSUBA_METRO_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(YOTSUBA_METRO_TRACK),
    defaultLaps: 4,
    tags: ['city', 'technical'],
  },
  {
    id: 'c6-tatsumi-wangan',
    name: 'Tatsumi Wangan Loop',
    poster: { image: 'circuits/tatsumi-wangan.webp', subtitle: 'Golden-hour bay expressway' },
    selectable: true,
    colour: '#ffbe46',
    description: 'High-speed golden-hour bay expressway, curved immersed tube, island hop and late-lap Toll vs PA split.',
    biome: 'coastal',
    defaultLook: 'goldenHour',
    horizonProfile: 'harbour',
    cityDecorator: cityDecoratorFor(TATSUMI_WANGAN_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(TATSUMI_WANGAN_TRACK),
    defaultLaps: 3,
    tags: ['city', 'coastal'],
  },
  {
    id: 'c7-sakuragi-canal',
    name: 'Sakuragi Old Town & Canal',
    poster: { image: 'circuits/sakuragi-canal.webp', subtitle: 'Daylight old town & canal' },
    selectable: true,
    colour: '#ff785a',
    description: 'Sunlit street grid with barricaded crossroads, dual legal splits, canal underpass and drawbridge hop.',
    biome: 'neoTokyo',
    defaultLook: 'daylight',
    horizonProfile: 'oldTown',
    cityDecorator: cityDecoratorFor(SAKURAGI_CANAL_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(SAKURAGI_CANAL_TRACK),
    defaultLaps: 3,
    tags: ['city', 'technical'],
  },
  {
    id: 'c8-kazan-steelworks',
    name: 'Kazan Steelworks & Quarry',
    poster: { image: 'circuits/kazan-steelworks.webp', subtitle: 'Dusk steelworks & quarry' },
    selectable: true,
    colour: '#ff8a3d',
    description: 'Twilight blast furnaces, 28 m vertical range, airborne ore-conveyor jump vs curved furnace tunnel split, and open-pit basalt quarry.',
    biome: 'harbour',
    defaultLook: 'dusk',
    horizonProfile: 'industrialBasin',
    cityDecorator: cityDecoratorFor(KAZAN_STEELWORKS_TRACK),
    crewLiveries: true,
    rivalPace: 'competitive',
    build: () => new NetworkRoute(KAZAN_STEELWORKS_TRACK),
    defaultLaps: 3,
    tags: ['city', 'harbour'],
  },
];

const trackByRoute = new WeakMap<DrivingRoute, TrackDef>();
export const TRACKS: readonly TrackDef[] = trackDefs.map(def => ({
  ...def,
  build() {
    const route = def.build();
    trackByRoute.set(route, def);
    return route;
  },
}));

export function trackDefForRoute(route: DrivingRoute): TrackDef | undefined {
  return trackByRoute.get(route);
}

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
