import { createSection, type Lane, type RaceRoute, type Section } from '../track/route';
import { TRAFFIC } from './trafficConfig';

/**
 * Pure, allocation-free lane-following queries on a `RaceRoute` (decision 0012 §2, 0010).
 * Reads only `RaceRoute` / `Section` queries; works identically on `LegacyLoop` and `FlatRoute`.
 */

/** Minimal lane-tracking state stored per civilian vehicle. */
export interface LaneCursor {
  edgeId: string;
  laneId: string;
  direction: 1 | -1;
  /** Local distance along the edge in metres. */
  u: number;
}

/** Caller-owned output for lane-centre sampling and pursuit targeting. */
export interface PursuitTarget {
  x: number;
  y: number;
  z: number;
  /** Travel-direction unit tangent in XZ (flipped when direction === -1). */
  tx: number;
  tz: number;
  /** Wrapped local distance `u` at the sampled point. */
  u: number;
  /** Signed lateral offset of the lane centre along the section's right vector. */
  laneCentre: number;
  /** False if the edge or lane ID does not exist at the sampled distance. */
  found: boolean;
}

/** Allocates a reusable `PursuitTarget` output object once at setup. */
export function createPursuitTarget(): PursuitTarget {
  return { x: 0, y: 0, z: 0, tx: 0, tz: 1, u: 0, laneCentre: 0, found: false };
}

/** Finds an edge on `route` by ID without allocating. */
function findEdge(route: RaceRoute, edgeId: string) {
  const edges = route.edges;
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].id === edgeId) return edges[i];
  }
  return undefined;
}

/** Finds the route traversal direction for `edgeId`, or `0` if absent. */
function traversalDirection(route: RaceRoute, edgeId: string): 1 | -1 | 0 {
  const traversals = route.traversals;
  for (let i = 0; i < traversals.length; i++) {
    if (traversals[i].edgeId === edgeId) return traversals[i].direction;
  }
  return 0;
}

/** Maps a canonical edge distance `u` to route distance `s` on single-edge routes. */
function edgeUToRouteS(route: RaceRoute, edgeId: string, u: number): number {
  const dir = traversalDirection(route, edgeId);
  const wrapped = wrapEdgeU(route, edgeId, u);
  return dir === -1 ? route.wrapS(route.length - wrapped) : wrapped;
}

/**
 * Wraps local edge distance `u` through the seam of a periodic (`closed`) edge,
 * or clamps it to `[0, route.length]` for a non-closed edge.
 */
export function wrapEdgeU(route: RaceRoute, edgeId: string, u: number): number {
  const edge = findEdge(route, edgeId);
  if (!edge || edge.closed) return route.wrapS(u);
  if (u < 0) return 0;
  if (u > route.length) return route.length;
  return u;
}

/** Zero-allocation lookup of a lane by ID (and optional direction) inside a sampled `Section`. */
export function findLaneInSection(
  section: Readonly<Section>,
  laneId: string,
  direction?: 1 | -1,
): Lane | undefined {
  const lanes = section.lanes;
  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i];
    if (lane.id === laneId && (direction === undefined || lane.direction === direction)) {
      return lane;
    }
  }
  return undefined;
}

/**
 * Discovers every forward lane (`direction === 1`) that persists around the entire route
 * without ending at a narrow or taper boundary (e.g. `['left', 'right']` on the test route,
 * and all three lanes on the legacy loop). Called once at setup; uses only `RaceRoute` queries.
 */
export function findPersistentForwardLanes(
  route: RaceRoute,
  edgeId?: string,
  sampleStep = 1,
  direction: 1 | -1 | 0 = 1,
): string[] {
  const targetEdge = edgeId ?? route.edges[0]?.id;
  if (!targetEdge || !findEdge(route, targetEdge) || route.length <= 0) return [];

  const section = createSection();
  route.sampleAt(0, section);

  const persistent: string[] = [];
  for (let i = 0; i < section.lanes.length; i++) {
    const lane = section.lanes[i];
    if (direction === 0 || lane.direction === direction) persistent.push(lane.id);
  }
  if (persistent.length === 0) return persistent;

  const step = Math.max(0.25, Math.min(sampleStep, route.length / 64));
  for (let s = step; s < route.length; s += step) {
    route.sampleAt(s, section);
    for (let i = persistent.length - 1; i >= 0; i--) {
      if (!findLaneInSection(section, persistent[i], direction || undefined)) {
        persistent.splice(i, 1);
      }
    }
    if (persistent.length === 0) break;
  }
  return persistent;
}

/** Both authored directions, retaining the original stable lane order on one-way routes. */
export function findPersistentLanes(route: RaceRoute, edgeId?: string): string[] {
  return findPersistentForwardLanes(route, edgeId, 1, 0);
}

/** Speed-scaled pure-pursuit look-ahead distance for a civilian (reads `TRAFFIC` at point of use). */
export function computeLookAhead(speed: number): number {
  return TRAFFIC.lookAheadBase + Math.max(0, speed) * TRAFFIC.lookAheadPerSpeed;
}

/**
 * Samples the world-space lane centre at canonical distance `u` on `edgeId`, writing into `out`.
 * Uses caller-owned `out` and `section` so the hot path allocates nothing.
 */
export function sampleLanePoint(
  route: RaceRoute,
  edgeId: string,
  laneId: string,
  direction: 1 | -1,
  u: number,
  out: PursuitTarget,
  section: Section,
): PursuitTarget {
  const edge = findEdge(route, edgeId);
  if (!edge) {
    out.found = false;
    return out;
  }
  const wrappedU = wrapEdgeU(route, edgeId, u);
  const s = edgeUToRouteS(route, edgeId, wrappedU);
  route.sampleAt(s, section);
  const lane = findLaneInSection(section, laneId);
  if (!lane) {
    out.found = false;
    out.u = wrappedU;
    return out;
  }
  const centre = lane.centre;
  out.x = section.position.x + section.right.x * centre;
  out.y = section.position.y + section.right.y * centre;
  out.z = section.position.z + section.right.z * centre;
  out.tx = section.tangent.x * direction;
  out.tz = section.tangent.z * direction;
  out.u = wrappedU;
  out.laneCentre = centre;
  out.found = true;
  return out;
}

/**
 * Computes the pure-pursuit target point `lookAhead` metres ahead of `cursor` along its lane centre
 * in its travel direction, wrapping through periodic edge seams. Writes into caller-owned `out`.
 */
export function computePursuitTarget(
  route: RaceRoute,
  cursor: Readonly<LaneCursor>,
  lookAhead: number,
  out: PursuitTarget,
  section: Section,
): PursuitTarget {
  const targetU = cursor.u + cursor.direction * Math.max(0, lookAhead);
  return sampleLanePoint(route, cursor.edgeId, cursor.laneId, cursor.direction, targetU, out, section);
}

/**
 * Pure-pursuit steering command in `[-1, +1]` toward `(targetX, targetZ)`.
 * Follows the repo sign convention: heading `h` → forward `(sin h, cos h)`, right `(-cos h, sin h)`,
 * positive steer = right (heading decreases).
 */
export function computePursuitSteer(
  carX: number,
  carZ: number,
  carHeading: number,
  targetX: number,
  targetZ: number,
): number {
  const dx = targetX - carX;
  const dz = targetZ - carZ;
  const fx = Math.sin(carHeading);
  const fz = Math.cos(carHeading);
  const f = dx * fx + dz * fz;
  const r = dx * -fz + dz * fx;
  const angle = Math.atan2(r, f);
  const raw = angle * TRAFFIC.steerGain;
  return raw < -1 ? -1 : raw > 1 ? 1 : raw;
}

/**
 * Maximum comfortable speed for upcoming bends ahead of `u` in `direction`,
 * using only `route.curvatureAt` and `TRAFFIC` config values. Zero allocation.
 */
export function computeBendSpeedLimit(
  route: RaceRoute,
  edgeId: string,
  u: number,
  direction: 1 | -1,
  speed: number,
): number {
  const horizon = TRAFFIC.curvatureHorizonBase + Math.max(0, speed) * TRAFFIC.curvatureHorizonPerSpeed;
  const step = Math.max(0.5, TRAFFIC.curvatureSampleStep);
  let maxC = 0;
  const edge = findEdge(route, edgeId);
  const traversal = traversalDirection(route, edgeId);
  for (let k = 0; k <= horizon; k += step) {
    const query = u + direction * k;
    const wrapped = !edge || edge.closed ? route.wrapS(query) : Math.max(0, Math.min(route.length, query));
    const s = traversal === -1 ? route.wrapS(route.length - wrapped) : wrapped;
    const c = Math.abs(route.curvatureAt(s));
    if (c > maxC) maxC = c;
  }
  return Math.sqrt(TRAFFIC.cornerLateralGrip / Math.max(maxC, 1e-4));
}
