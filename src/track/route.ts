/** Road authoring and route query contracts. Plain data; safe in Node. See decision 0010. */
import type { GantryVariant } from '../render/cityProps';

export interface Vec3 { x: number; y: number; z: number }
export interface Lane { id: string; centre: number; direction: 1 | -1 }
/** Signed offset of the inner face along the section's right vector. */
export interface Barrier { offset: number; height: number; thickness: number }
export interface RoadProfile {
  leftWidth: number;
  rightWidth: number;
  bank: number;
  lanes: readonly Lane[];
  leftBarrier: Barrier | null;
  rightBarrier: Barrier | null;
}
export type XZ = readonly [number, number];
export type XYZ = readonly [number, number, number];
export interface FlatSpan { name: string; controlsXYZ: readonly [XYZ, XYZ, XYZ, XYZ] }
export interface ProfileKey { u: number; profile: string }
/** Plan-view geometry segment for a 3D road edge (XZ plane, Y up). */
export type PlanSegment =
  | { kind: 'line'; from: XZ; to: XZ }
  | { kind: 'arc'; center: XZ; radius: number; startAngle: number; sweep: number }
  | { kind: 'cubic'; controls: readonly [XZ, XZ, XZ, XZ] };
/** Vertical profile segment over plan distance: constant grade or parabolic vertical curve (y'' = ±1/radius). */
export type VerticalSegment =
  | { kind: 'grade'; length: number; grade: number }
  | { kind: 'curve'; radius: number; fromGrade: number; toGrade: number };
export interface VerticalProfile {
  /** Surface elevation y (m) at the start of the edge. */
  startY: number;
  /** Ordered grade/curve segments covering the edge's plan length. Empty means level at startY. */
  segments: readonly VerticalSegment[];
}
/** Distance interval along an edge (in edge metres u) flagged as a deliberate jump. */
export interface JumpRange { startU: number; endU: number }
/** Optional support pier metadata for elevated decks. */
export interface BridgePier { x: number; z: number; radius?: number }
/** Optional barrier opening along one side of an edge, owned by a junction. */
export interface BarrierGap {
  side: 1 | -1;
  startU: number;
  endU: number;
  /** Junction id owning this gap (checked by routeValidator so unintentional gaps fail). */
  junctionId: string;
}
/**
 * Optional tag marking an off-route branch as a candidate shortcut (adaptable policy).
 * Default race progress stays strict (0010: progress never passes the next unpassed checkpoint).
 */
export interface ShortcutTag {
  /** Downstream route edge id (or occurrence checkpoint) where this branch rejoins the circuit. */
  rejoinsAt: string;
}
/** Physical edge endpoint attached to a junction mouth. */
export interface JunctionApproach {
  edgeId: string;
  /** 'end' = edge terminates at the junction (u = length); 'start' = edge begins at the junction (u = 0). */
  attach: 'start' | 'end';
  /** Optional explicit mouth setback (m) along the edge if the paved patch trims back before the endpoint. Default 0. */
  setback?: number;
}
/** One legal lane-to-lane path through a junction (0010 §Authoring, 0012 §2/T6). */
export interface LaneConnector {
  id: string;
  fromEdgeId: string;
  fromLaneId: string;
  toEdgeId: string;
  toLaneId: string;
  /** Connecting curve edge id (compiled in edges[], may be traversed by route[] or off-route branches). */
  viaEdgeId?: string;
  /** Optional explicit plan curve when the connector lives purely inside the junction patch (no separate ribbon edge). */
  plan?: readonly PlanSegment[];
  /** True if this connector is part of an active off-route branch (non-race) so overlay/T6 can distinguish it. */
  offRoute?: boolean;
}
/** Visual-only recessed stub of a blocked side street behind a static barricade collider. */
export interface BlockedSideStreet {
  id: string;
  /** Explicit world origin + outward unit XZ direction. */
  origin: XYZ;
  dirXZ: XZ;
  width: number;
  /** Visible asphalt stub depth past the mouth (e.g. 40–85 m) for clean sightlines. */
  visualLength: number;
  /** Distance from the junction mouth to the static barricade collider face (recommended: 2.5 m). */
  barricadeSetback: number;
  /** Styling tag consumed by the city pack / C1a prop placer. */
  blockerStyle: 'roadworks' | 'bollards' | 'truck' | 'portGate';
}
/** One authored intersection: shared ground patch, open mouths, lane links, and optional blocked arms. */
export interface JunctionDefinition {
  id: string;
  /** Elevation plane of the junction patch (m). All incident edge endpoints must match within MAX_SEAM_GAP. */
  y: number;
  /** Incident physical edges in counter-clockwise angular order around the junction centre. */
  approaches: readonly JunctionApproach[];
  /** Legal directed lane transitions (read by debug overlay; validated by routeValidator). */
  connectors: readonly LaneConnector[];
  /** Optional blocked cross-street arms radiating from this junction. */
  blockedArms?: readonly BlockedSideStreet[];
  /** Optional kerb-return fillet radius (m) connecting adjacent approach outer corners (default 4 m). */
  cornerRadius?: number;
}
export type DistrictPass = 'akiba' | 'boulevard' | 'docks' | 'waterfront' | 'station' | 'skyway';
export type DistrictPasses = Partial<Record<DistrictPass, true | number>>;
export const CITY_DECORATORS = [
  'shinkai-bay',
  'kurogane-ridge',
  'minato-interchange',
  'arashi-dam',
  'yotsuba-metro',
  'tatsumi-wangan',
  'sakuragi-canal',
  'kazan-steelworks',
] as const;
export type CityDecorator = (typeof CITY_DECORATORS)[number];
export type BarrierTheme = 'cyber' | 'touge' | 'harbour' | 'dam' | 'metro' | 'shuto' | 'heritage' | 'industrial';
export type TunnelTheme = 'cyber' | 'immersed' | 'masonry';
export type RoadSurfaceTheme = 'cyber' | 'touge' | 'harbour' | 'dam' | 'metro' | 'wangan' | 'heritage' | 'industrial';
export type EdgeSurfaceOverlay = 'cobble' | 'tramRails' | 'concreteDeck' | 'steelGrate' | 'freightRails' | 'expansionJoints';
export type AccentMarkingKind =
  | 'opticalSlowdown'
  | 'etcApproach'
  | 'etcToll'
  | 'etcBypass'
  | 'transitStripes'
  | 'hazardHatches'
  | 'hazardHatchesStart'
  | 'hazardHatchesEnd';
export type AudioEnclosureKind =
  | 'foundryHall'
  | 'concourse'
  | 'arcade'
  | 'marketAwning'
  | 'underpass'
  | 'cliffGallery'
  | 'waterfallGallery'
  | 'stackedDeck';
/** Declarative architectural audio enclosure metadata for non-tunnel overhangs, halls, and sunken passages. */
export interface EdgeAudioEnclosure {
  readonly kind: AudioEnclosureKind;
  /** Optional peak enclosure factor (0..1); defaults from `kind`. */
  readonly factor?: number;
  readonly zMin?: number;
  readonly zMax?: number;
  readonly zRamp?: number;
  readonly uMin?: number;
  readonly uMax?: number;
  readonly uRamp?: number;
  readonly yMax?: number;
}

const DEFAULT_ROAD_THEME: Readonly<Record<CityDecorator, RoadSurfaceTheme>> = {
  'shinkai-bay': 'cyber',
  'kurogane-ridge': 'touge',
  'minato-interchange': 'harbour',
  'arashi-dam': 'dam',
  'yotsuba-metro': 'metro',
  'tatsumi-wangan': 'wangan',
  'sakuragi-canal': 'heritage',
  'kazan-steelworks': 'industrial',
};

export function defaultRoadThemeFor(decorator?: CityDecorator): RoadSurfaceTheme {
  return decorator ? DEFAULT_ROAD_THEME[decorator] : 'cyber';
}

/** Resolves the effective CityDecorator on a NetworkRouteDefinition. */
export function resolvedCityDecorator(
  def: Pick<NetworkRouteDefinition, 'cityDecorator'>,
): CityDecorator | undefined {
  return def.cityDecorator;
}

const DEFAULT_BARRIER_THEME: Readonly<Record<CityDecorator, BarrierTheme>> = {
  'shinkai-bay': 'cyber',
  'kurogane-ridge': 'touge',
  'minato-interchange': 'harbour',
  'arashi-dam': 'dam',
  'yotsuba-metro': 'metro',
  'tatsumi-wangan': 'shuto',
  'sakuragi-canal': 'heritage',
  'kazan-steelworks': 'industrial',
};

export function defaultBarrierThemeFor(decorator?: CityDecorator): BarrierTheme {
  return decorator ? DEFAULT_BARRIER_THEME[decorator] : 'cyber';
}

/** One physical road edge in a multi-edge 3D road network. */
export interface NetworkEdgeDefinition {
  id: string;
  plan: readonly PlanSegment[];
  profile: string;
  profileKeys?: readonly ProfileKey[];
  vertical?: VerticalProfile;
  /** Structural slab thickness below the road surface (m) used for headroom validation. Defaults to 0. */
  slabThickness?: number;
  jumps?: readonly JumpRange[];
  piers?: readonly BridgePier[];
  barrierGaps?: readonly BarrierGap[];
  /** Optional visual barrier style override; physics collider always stays 4 m tall (0011 §2). */
  visualBarrierStyle?: 'jersey' | 'parapet' | 'soundwall' | 'tunnel';
  /** Optional per-edge visual road-border theme override (visual only; colliders stay unchanged). */
  barrierTheme?: BarrierTheme;
  /** Optional visual road-surface inlay overlay (cobbles, tram rails, concrete deck, steel grate, freight rails). Visual only. */
  surfaceOverlay?: EdgeSurfaceOverlay;
  /** Optional circuit-signature painted road markings (ETC lanes, slowdown bars, transit stripes, hazard hatches). Visual only. */
  accentMarking?: AccentMarkingKind;
  /** Optional architectural audio enclosure bounds beyond authored `tunnels`. Audio only. */
  audioEnclosure?: EdgeAudioEnclosure;
  /** Optional explicit district override for the 3D city placer. */
  district?: 'downtown' | 'commercial' | 'industrial' | 'waterfront';
  /** Pass opt-ins. A number limits the pass to that many metres back from the edge end. */
  districtPass?: DistrictPass | DistrictPasses;
  /** Optional covered tunnel interval(s) along the edge (metres u). */
  tunnels?: readonly {
    startU: number;
    endU: number;
    /** Skip generic emitNeonTunnel shell when the circuit kit renders a custom bore (e.g., damTunnelWest, slagTunnel). */
    customShell?: boolean;
    /** Skip generic sequential wall light strip in cityMotion. */
    customLights?: boolean;
    /** Override architectural vault headroom (m) (e.g., canalUnderpass: 6.4, s3ImmersedTube: 8.2). */
    archHeadroom?: number;
    /** Optional architectural tunnel archetype ('cyber' | 'immersed' | 'masonry'). */
    tunnelTheme?: TunnelTheme;
    /** Optional accent hex overrides for generic architectural tunnel portals. */
    accentA?: number;
    accentB?: number;
  }[];
  /** Optional shortcut tag for an off-route branch. */
  shortcut?: ShortcutTag;
  /** Optional opt-out from T6 off-route reachability dead-end validation. */
  deadEnd?: boolean;
}
/**
 * Hand-placed hero landmark for the 3D city placer (C1a-4). Visual only.
 * `kind` matches `LandmarkKind` in src/render/landmarks.ts.
 */
export interface AuthoredLandmark {
  kind: 'broadcastSpire' | 'helixTower' | 'expoDome' | 'megaGate' | 'transitHub';
  /** World plan position of the landmark centre (m). */
  x: number;
  z: number;
  /** Ground height under the landmark (m). Defaults to 0. */
  y0?: number;
  /** Yaw (rad), THREE rotation.y convention (local +Z = (sin yaw, cos yaw)). Defaults to 0. */
  yaw?: number;
  /** Uniform scale. Defaults to 1. */
  scale?: number;
}
/**
 * Hand-placed overhead span crossing a street, for the 3D city placer (C1a-4). Visual only.
 * The span crosses the street at (x, z): `yaw` is the street's travel direction under it
 * (tangent (sin yaw, cos yaw)); piers stand `leftPier` / `rightPier` metres left / right of (x, z)
 * along the street's right vector (-cos yaw, sin yaw).
 */
export interface AuthoredOverhead {
  /** Use the shopping district's commuter rail or covered gallery treatment. */
  akiba?: boolean;
  kind: 'monorail' | 'skybridge' | 'skytube';
  x: number;
  z: number;
  yaw: number;
  leftPier: number;
  rightPier: number;
  /** Pier base height (m). Defaults to 0. */
  y0?: number;
  /** Underside clearance above y0 (m). Defaults: monorail 12.2, skybridge 9.8, skytube 15.6. */
  clearanceY?: number;
  /** Accent colour (hex). Defaults per kind. */
  accentHex?: number;
}
/**
 * Authored bay water and seawall for the 3D city (C1a-5, M8). Visual only: no collider, nothing the
 * fixed step reads. The city planner keeps buildings and props out of the water polygon.
 */
export interface WaterfrontDefinition {
  /** Closed water polygon in plan (x, z), either winding. Must stay clear of every road surface. */
  water: readonly XZ[];
  /** Water surface height (m). Defaults to -1.8. */
  waterY?: number;
  /** Seawall coping line (x, z) along the land edge, in order. The water side is found from `water`. */
  seawall?: readonly XZ[];
  /** Promenade (seawall top) height (m). Defaults to 0. */
  promenadeY?: number;
}
export interface LegalSplitDefinition {
  readonly id: string;
  readonly splitJunctionId: string;
  readonly rejoinJunctionId: string;
  /** Contiguous race-route edge IDs forming the canonical main leg of the split. */
  readonly mainEdgeIds: readonly string[];
  /** Ordered physical edge IDs forming the alternate branch leg (direction +1). */
  readonly branchEdgeIds: readonly string[];
}
/** Multi-edge 3D road network with one closed race route traversal list. */
export interface NetworkRouteDefinition {
  /** Start/finish distance in route metres, in [0, length). */
  startS: number;
  profiles: Readonly<Record<string, RoadProfile>>;
  edges: readonly NetworkEdgeDefinition[];
  route: readonly RouteTraversal[];
  /** Optional authored intersections with shared patches, lane links, and blocked arms. */
  junctions?: readonly JunctionDefinition[];
  /** Optional legal alternate branch routes between split and rejoin junctions. */
  legalSplits?: readonly LegalSplitDefinition[];
  /** Optional flag marking elevated slabs/piers visual-only (no Rapier structure colliders). */
  visualOnlyStructures?: boolean;
  /** Optional visual presentation mode for NetworkRoute meshes. Defaults to 'fixture'. */
  presentation?: 'fixture' | 'city';
  /** Opt in to location-specific city assets authored for this circuit. */
  cityDecorator?: CityDecorator;
  /** Optional visual road-border architecture theme (visual only; colliders unchanged). */
  barrierTheme?: BarrierTheme;
  /** Optional hand-placed hero landmarks for 'city' presentation (placed before any guessed landmark). */
  landmarks?: readonly AuthoredLandmark[];
  /** Optional hand-placed monorail / skybridge / skytube spans for 'city' presentation (placed before any guessed span). */
  overheads?: readonly AuthoredOverhead[];
  startArea?: StartArea;
  stationArea?: StationArea;
  skywayArea?: SkywayArea;
  /** Preserve the original scatter sequence around redeveloped landmark plots. */
  reservedPlots?: readonly [x: number, z: number, radius: number][];
  docksArea?: DocksArea;
  waterfrontArea?: WaterfrontArea;
  /** Far ends of the shopping streets and the protected sightline half-width. */
  shopVistas?: { north: [number, number]; east: [number, number]; halfWidth: number };
  /** Visual shop corners. Position is the building centre, independent of junction geometry. */
  shopCorners?: readonly { kind: 'billboard' | 'plaza'; x: number; z: number }[];
  /** Optional bay water + seawall for 'city' presentation (C1a-5, M8). Visual only. */
  waterfront?: WaterfrontDefinition;
  /** Optional ground-plane cutout polygons (XZ) for sunken trenches/cuttings (y < 0); cuts both visual floor and y=0 fallback. */
  groundCutouts?: readonly (readonly XZ[])[];
  /** Optional explicit gantry tile overrides per junction (`primary`, `forkLeft`, `forkRight`). Visual only. */
  junctionSignVariants?: Readonly<Record<string, { primary?: number; forkLeft?: number; forkRight?: number }>>;
  /**
   * Ground-level overhead gantries the city planner guesses on straights. `false` disables them; a list
   * restricts their sign tiles. Omitted = the generic tiles 0-3. Visual only.
   */
  guessedGantries?: false | readonly GantryVariant[];
  /** Paint every lane as one-way (dashed white dividers, no double yellow), whatever `Lane.direction` says. Visual only. */
  paintOneWay?: boolean;
  /** When true, lane turn arrows omit off-route bypass connectors if a legal race connector exists on that lane. */
  strictRaceArrows?: boolean;
  /**
   * Generic district zoning rules (suppression rects + sightline height caps + optional skyline band).
   * Future circuits (C9+) author their zoning here instead of adding a circuit-specific `*Area` field.
   */
  areaRules?: CircuitAreaRules;
  /** Optional Kurogane Ridge district zoning, sightline height caps, and paddock/station anchors. */
  kuroganeArea?: KuroganeArea;
  /** Optional Minato Freight & Interchange district zoning, sightline height caps, and skyline anchors. */
  minatoArea?: MinatoArea;
  /** Optional Arashi Dam & Canyon gorge suppression rects and canyon-rim height caps. Visual only. */
  arashiArea?: ArashiArea;
  /** Optional Yotsuba Metro Circuit district zoning, height caps, and outer skyline band. Visual only. */
  yotsubaArea?: YotsubaArea;
  /** Optional Tatsumi Wangan Loop district zoning, height caps, and bay skyline band. Visual only. */
  tatsumiArea?: TatsumiArea;
  /** Optional Sakuragi Old Town & Canal district zoning, height caps, and outer skyline band. Visual only. */
  sakuragiArea?: SakuragiArea;
  /** Optional Kazan Steelworks & Quarry district zoning, quarry/foundry suppression rects, and height caps. Visual only. */
  kazanArea?: KazanArea;
}

/** Axis-aligned plan-view zoning rectangle (metres). */
export interface AreaRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Axis-aligned zoning rectangle with a maximum building height (metres). */
export interface AreaHeightCap extends AreaRect {
  readonly maxH: number;
}

/** Shared rectangular skyline band / composed cluster bounds used by district passes. */
export interface AreaSkylineBand {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minH: number;
  readonly maxH: number;
}

/** Shared circuit district-area zoning rules consumed by Node-safe district passes. */
export interface CircuitAreaRules {
  readonly suppressRects: readonly AreaRect[];
  readonly heightCaps: readonly AreaHeightCap[];
  readonly skylineBand?: AreaSkylineBand;
}

/** Backwards-compatible aliases for the original Kurogane-prefixed zoning rectangle names. */
export type KuroganeRect = AreaRect;
export type KuroganeHeightCap = AreaHeightCap;

export interface YotsubaArea extends CircuitAreaRules {
  readonly skylineBand: AreaSkylineBand;
}

export type ArashiArea = CircuitAreaRules;

export interface KuroganeArea extends CircuitAreaRules {
  readonly downtownCluster: AreaSkylineBand;
  readonly gallery: { readonly edgeId: string; readonly startU: number; readonly endU: number };
  readonly paddock: { readonly minZ: number; readonly maxZ: number; readonly grandstandZ: number; readonly gatewayZ: number };
  readonly station: { readonly x: number; readonly z: number; readonly y: number; readonly length: number };
}

export interface MinatoArea extends CircuitAreaRules {
  readonly portSkyline: AreaSkylineBand;
}
/** One periodic physical edge, with explicit tangent-controlled spans and metre-based overrides. */
export interface FlatRouteDefinition {
  /** Start/finish distance in route metres, in [0, length). */
  startS: number;
  edge: { id: string; spans: readonly FlatSpan[]; profile: string; profileKeys: readonly ProfileKey[] };
  profiles: Readonly<Record<string, RoadProfile>>;
  route: readonly RouteTraversal[];
}

export interface RoadEdge {
  id: string;
  closed: boolean;
  controls: readonly (readonly [number, number, number])[];
  readonly profile: RoadProfile;
}
export interface RouteTraversal { edgeId: string; direction: 1 | -1 }
export interface Hint { occurrence: number; edgeId: string; segment: number }
/** Compatibility coordinates for today's flat callers. */
export interface FlatSample { x: number; z: number; tx: number; tz: number }
export interface Section extends FlatSample, RoadProfile {
  position: Vec3;
  tangent: Vec3;
  right: Vec3;
  up: Vec3;
  /** True when the section lies inside an authored jump range (0011 §3/§7). */
  jump?: boolean;
}
export interface Projection {
  hint: Hint;
  s: number;
  u: number;
  lateral: number;
  surfaceY: number;
}
/** One continuous inner face, in sample order. Coordinates stay f64 until mesh upload. */
export interface BarrierPoint extends Vec3 {
  nx: number;
  nz: number;
  offset: number;
  height: number;
  thickness: number;
}
export interface BarrierRun {
  side: 1 | -1;
  closed: boolean;
  points: readonly BarrierPoint[];
}
export interface RaceRoute {
  readonly startS: number;
  readonly length: number;
  readonly edges: readonly RoadEdge[];
  readonly traversals: readonly RouteTraversal[];
  readonly barriers: readonly BarrierRun[];
  wrapS(s: number): number;
  sampleAt<T extends FlatSample>(s: number, out: T): T & Section;
  curvatureAt(s: number): number;
  verticalCurvatureAt?(s: number): number;
  isJumpAt?(s: number): boolean;
  project(x: number, y: number, z: number, hint?: Hint, out?: Projection): Projection | undefined;
}
/** Reusable output for route sampling (no per-query vectors or lane arrays). */
export function createSection(): Section {
  return {
    x: 0, z: 0, tx: 0, tz: 1,
    position: { x: 0, y: 0, z: 0 }, tangent: { x: 0, y: 0, z: 1 },
    right: { x: -1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 },
    leftWidth: 0, rightWidth: 0, bank: 0, lanes: [], leftBarrier: null, rightBarrier: null,
  };
}
export function createProjection(): Projection {
  return { hint: { occurrence: 0, edgeId: '', segment: -1 }, s: 0, u: 0, lateral: 0, surfaceY: 0 };
}

/** Visual lots in metres. Yaw faces the frontage toward local +Z. */
export interface StationArea {
  hall: [number, number];
  terminal: [number, number];
  plaza: [number, number];
  store: [number, number];
  offices: readonly [x: number, z: number, width: number, depth: number, yaw: number, floors: number][];
}

export interface SkywayBand {
  /** Max distance (m) from the deck outer edge. */
  maxDist: number;
  /** Floor count range [minFloors, maxFloors]. */
  floors: readonly [number, number];
  /** Optional height cap above deck elevation (m). */
  maxAboveDeck?: number;
}

export interface SkywayCorridor {
  /** Edge IDs the corridor follows. */
  edges: readonly string[];
  /** Minimum deck elevation (m) where the corridor applies. */
  minDeckY: number;
  /** Ordered bands by increasing distance from the deck edge. */
  bands: readonly SkywayBand[];
}

export interface SkywayArea {
  tunnel: string;
  name: string;
  /** Low service wings along the highway, with painted boards on selected roofs. */
  wings: readonly [x: number, z: number, width: number, depth: number, height: number, brand?: string][];
  /** Height bands along the elevated deck so the skyway looks over rooftops to the skyline. */
  corridor?: SkywayCorridor;
}

export interface DocksArea {
  blocks: [x:number, z:number, rows:number, heights:number[]][];
  cranes: [x:number, z:number, yaw:number, raised:boolean][];
  lots: [x:number, z:number, width:number, depth:number, yaw:number, floors:number, use:'warehouse'|'office'|'shed'][];
  gate: [number,number];
  lighthouse: [number,number];
  fences: [x:number,z:number,length:number,yaw:number][];
  towers: [number,number][];
  quay: [x:number,z:number,count:number,yaw:number][];
}

export interface WaterfrontArea {
  lots: [x:number,z:number,width:number,depth:number,yaw:number,floors:number,use:'hotel'|'cafe'|'apartments'][];
  runs: [x:number,z:number,count:number,yaw:number][];
  wheel: [x:number,z:number,yaw:number,radius:number];
  marina: [x:number,z:number,berths:number];
  sails: [x:number,z:number,yaw:number][];
}

/** Visual layout on a northbound start straight. All lengths are in metres. */
export interface StartArea {
  lots: readonly [x: number, z: number, width: number, depth: number, floors: number, transverse?: boolean][];
  stand: [number, number];
  portal: [number, number];
  square: [number, number];
  crossing: { z: number; pierX: number };
  bridgeClearance: number;
  skyline: { west: number; east: number; north: number; south: number; cluster: number };
  street: { halfWidth: number; from: number; to: number; lampX: number; treeX: number; shelters: number[] };
  rows: { side: number; lamps: number[]; trees: number[] }[];
  meet: {
    gridZ: number; flagger: [number, number]; booth: [number, number]; truck: [number, number];
    tents: [number, number][]; cars: [number, number][]; cabinets: [number, number][];
    murals: [x: number, z: number, panel: 0 | 1 | 2][]; hero: [number, number];
  };
  banners: Partial<Record<number, number>>;
}

export interface TatsumiArea extends CircuitAreaRules {
  readonly skylineBand: AreaSkylineBand;
}

export interface SakuragiArea extends CircuitAreaRules {
  readonly skylineBand: AreaSkylineBand;
}

export type KazanArea = CircuitAreaRules;
