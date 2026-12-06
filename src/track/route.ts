/** Road authoring and route query contracts. Plain data; safe in Node. See decision 0010. */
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
export type XYZ = readonly [number, number, number];
export interface FlatSpan { name: string; controlsXYZ: readonly [XYZ, XYZ, XYZ, XYZ] }
export interface ProfileKey { u: number; profile: string }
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
