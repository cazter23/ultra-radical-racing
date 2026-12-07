import { LAND_EPS, LAUNCH_LOOKAHEAD } from '../car/carBody';
import { CAR } from '../car/carConfig';
import type { NetworkRoute, RouteOccurrence } from '../track/NetworkRoute';
import { createSection, type Hint, type LaneConnector, type Section } from '../track/route';
import { findLaneInSection, type PursuitTarget } from './laneFollow';
import { TRAFFIC } from './trafficConfig';

/**
 * Route-wide civilian lanes on a 3D `NetworkRoute` (decision 0012 §7, T5). Node-safe.
 *
 * On a network route a civilian tracks **route distance `s`** along the race traversal sequence
 * (the same coordinate racers use), so it follows the race route across every edge seam and
 * never takes an off-route branch. A *lane chain* gives each civilian lane a stable identity
 * around the whole loop: at each occurrence seam the physical lane id carries over unchanged, or
 * through the junction's authored (non-off-route) lane connector when ids differ or a via edge
 * sits between the two edges. A lane that ends, changes direction or cannot close around the loop
 * is not a chain, so it never receives civilians (the flat routes' persistent-lane rule).
 *
 * Everything is precomputed once at setup; the per-step queries read typed arrays only.
 * Reads only NetworkRoute's public API (no edits to src/track).
 */
export class NetworkLaneMap {
  readonly route: NetworkRoute;
  /** Chain names (the lane id each chain carries on occurrence 0); these are the pool lane ids. */
  readonly chainIds: readonly string[];
  /** `laneIds[chain][occurrence]` = physical lane id of the chain on that occurrence. */
  readonly laneIds: readonly (readonly string[])[];
  /** Travel-frame direction of each chain (only forward chains are populated in T5). */
  readonly directions: readonly (1 | -1)[];
  /** Occurrence start distances (route s), ascending, for binary search. */
  private readonly occStart: Float64Array;
  private readonly occurrences: readonly RouteOccurrence[];
  /** Per-metre bins over the route. */
  private readonly binCount: number;
  /** 1 where spawning is forbidden: jump ranges + landing apron, authored `noTrafficSpawn` ranges. */
  readonly noSpawn: Uint8Array;
  /** 1 where a cruising civilian needs the launch probe: marked jumps and launch-capable crests. */
  readonly launchZone: Uint8Array;
  /** Safe crest speed cap (m/s) for any crest within `crestHorizon` metres ahead of each bin. */
  readonly crestCapAhead: Float64Array;

  constructor(route: NetworkRoute) {
    this.route = route;
    this.occurrences = route.occurrences;
    const occCount = route.occurrences.length;
    this.occStart = new Float64Array(occCount);
    for (let o = 0; o < occCount; o++) this.occStart[o] = route.occurrences[o].startS;

    // 1. Lanes present (with their travel direction) throughout each occurrence.
    const section = createSection();
    const presentByOcc: Map<string, 1 | -1>[] = [];
    for (let o = 0; o < occCount; o++) {
      const occ = route.occurrences[o];
      const present = new Map<string, 1 | -1>();
      const span = occ.endS - occ.startS;
      // Sample just inside the occurrence so a seam sample never reads the neighbour's profile.
      const first = occ.startS + Math.min(0.01, span * 0.25);
      route.sampleAt(first, section);
      for (const lane of section.lanes) present.set(lane.id, lane.direction);
      const step = Math.max(0.25, Math.min(1, span / 16));
      for (let s = first + step; s < occ.endS - 0.01 && present.size > 0; s += step) {
        route.sampleAt(s, section);
        for (const [id, dir] of present) {
          const lane = findLaneInSection(section, id);
          if (!lane || lane.direction !== dir) present.delete(id);
        }
      }
      route.sampleAt(Math.max(first, occ.endS - Math.min(0.01, span * 0.25)), section);
      for (const [id, dir] of present) {
        const lane = findLaneInSection(section, id);
        if (!lane || lane.direction !== dir) present.delete(id);
      }
      presentByOcc.push(present);
    }

    // 2. Chains from occurrence 0, carried across every seam and required to close the loop.
    const connectors: LaneConnector[] = [];
    for (const j of route.junctions) {
      for (const c of j.definition.connectors) if (!c.offRoute) connectors.push(c);
    }
    const chainIds: string[] = [];
    const laneIds: string[][] = [];
    const directions: (1 | -1)[] = [];
    if (occCount > 0) {
      for (const [startId, dir] of presentByOcc[0]) {
        if (dir !== 1) continue; // T5 populates forward lanes only; oncoming network lanes need T6 connectors.
        const ids: string[] = [startId];
        let ok = true;
        for (let o = 0; o < occCount && ok; o++) {
          const next = (o + 1) % occCount;
          const carried = carryLane(route.occurrences, connectors, presentByOcc, ids, o, next);
          if (carried === null) {
            ok = false;
          } else if (next === 0) {
            ok = carried === startId;
          } else {
            ids.push(carried);
          }
        }
        if (!ok) continue;
        chainIds.push(startId);
        laneIds.push(ids);
        directions.push(1);
      }
    }
    this.chainIds = chainIds;
    this.laneIds = laneIds;
    this.directions = directions;

    // 3. Per-metre tables: spawn exclusions, launch-probe zones and crest speed caps.
    const length = route.length;
    const bins = Math.max(1, Math.ceil(length));
    this.binCount = bins;
    this.noSpawn = new Uint8Array(bins);
    this.launchZone = new Uint8Array(bins);
    this.crestCapAhead = new Float64Array(bins);

    const markRange = (arr: Uint8Array, startS: number, endS: number) => {
      // Inclusive bins covering [startS, endS] in route metres, wrapping through the seam.
      const a = Math.floor(startS);
      const b = Math.ceil(endS);
      for (let k = a; k <= b; k++) arr[((k % bins) + bins) % bins] = 1;
    };

    for (const j of route.jumpRanges) {
      markRange(this.noSpawn, j.startS - TRAFFIC.jumpSpawnApronBefore, j.endS + TRAFFIC.jumpLandingApron);
      markRange(this.launchZone, j.startS - TRAFFIC.launchZoneMargin, j.endS + TRAFFIC.launchZoneMargin);
    }
    for (const occ of route.occurrences) {
      const edge = route.edgeById(occ.edgeId);
      for (const r of edge?.definition.noTrafficSpawn ?? []) {
        const s0 = occ.direction === 1 ? occ.startS + r.startU : occ.startS + (occ.length - r.endU);
        const s1 = occ.direction === 1 ? occ.startS + r.endU : occ.startS + (occ.length - r.startU);
        markRange(this.noSpawn, s0, s1);
      }
    }

    // Launch threshold a_L from 0011 §3; a crest is launch-capable for a civilian when even twice
    // the fastest cruise speed would launch there (a pushed civilian never cruises that fast).
    const launchAccel = launchAcceleration();
    const vProbe = 2 * TRAFFIC.cruiseSpeedMax;
    const capableCurv = launchAccel / (vProbe * vProbe);
    const crestCapPerBin = new Float64Array(bins).fill(Infinity);
    const n = route.n;
    for (let i = 0; i < n; i++) {
      const k = route.verticalCurvature[i];
      if (!(k > 0)) continue;
      const s0 = route.sampleS[i];
      const s1 = i + 1 < n ? route.sampleS[i + 1] : length;
      const cap = Math.sqrt(TRAFFIC.crestSpeedMargin * launchAccel / k);
      for (let b = Math.floor(s0); b <= Math.min(bins - 1, Math.floor(s1)); b++) {
        if (cap < crestCapPerBin[b]) crestCapPerBin[b] = cap;
      }
      if (k >= capableCurv) markRange(this.launchZone, s0 - TRAFFIC.launchZoneMargin, s1 + TRAFFIC.launchZoneMargin);
    }
    // Minimum crest cap over the horizon ahead of each bin (civilians never jump on purpose).
    const horizon = Math.max(0, Math.ceil(TRAFFIC.crestHorizon));
    for (let b = 0; b < bins; b++) {
      let cap = Infinity;
      for (let k = 0; k <= horizon; k++) {
        const c = crestCapPerBin[(b + k) % bins];
        if (c < cap) cap = c;
      }
      this.crestCapAhead[b] = cap;
    }
  }

  /** Per-metre bin of a (possibly unwrapped) route distance. */
  binAt(s: number): number {
    const w = this.route.wrapS(s);
    const b = Math.floor(w);
    return b >= this.binCount ? this.binCount - 1 : b < 0 ? 0 : b;
  }

  /** Occurrence index containing route distance `s` (binary search, allocation-free). */
  occurrenceAt(s: number): number {
    const w = this.route.wrapS(s);
    const starts = this.occStart;
    let lo = 0;
    let hi = starts.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (starts[mid] <= w) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** Physical lane id of `chain` at route distance `s`. */
  laneIdAt(chain: number, s: number): string {
    return this.laneIds[chain][this.occurrenceAt(s)];
  }

  /** Physical edge id at route distance `s`. */
  edgeIdAt(s: number): string {
    return this.occurrences[this.occurrenceAt(s)].edgeId;
  }

  /** Chain index of a pool lane id (the chain's occurrence-0 name), or -1. */
  chainIndexOf(chainId: string): number {
    for (let i = 0; i < this.chainIds.length; i++) if (this.chainIds[i] === chainId) return i;
    return -1;
  }

  /** True if spawning at route distance `s` is forbidden (jump, landing apron, noTrafficSpawn). */
  isNoSpawn(s: number): boolean {
    return this.noSpawn[this.binAt(s)] === 1;
  }

  /** True if a cruising civilian at route distance `s` must run 0011's launch probe. */
  needsLaunchProbe(s: number): boolean {
    return this.launchZone[this.binAt(s)] === 1;
  }

  /** Safe crest speed (m/s) for the next `TRAFFIC.crestHorizon` metres ahead of `s` (Infinity if none). */
  crestCapAt(s: number): number {
    return this.crestCapAhead[this.binAt(s)];
  }

  /**
   * Writes the occurrence/segment projection hint for route distance `s` into `out`, so a spawn
   * starts on the intended edge, height and occurrence (0012 §7).
   */
  writeHint(s: number, out: Hint): Hint {
    const route = this.route;
    const w = route.wrapS(s);
    const o = this.occurrenceAt(w);
    const occ = this.occurrences[o];
    const sampleS = route.sampleS;
    let lo = occ.firstSegment;
    let hi = occ.firstSegment + occ.segmentCount;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (sampleS[mid] <= w) lo = mid;
      else hi = mid;
    }
    out.occurrence = o;
    out.edgeId = occ.edgeId;
    out.segment = lo - occ.firstSegment;
    return out;
  }

  /**
   * Samples chain `chain`'s lane centre at route distance `s` into caller-owned `out`
   * (plan tangent, wrapped route distance in `out.u`). Allocation-free.
   */
  sampleChainPoint(chain: number, s: number, out: PursuitTarget, section: Section): PursuitTarget {
    const route = this.route;
    const w = route.wrapS(s);
    route.sampleAt(w, section);
    const lane = findLaneInSection(section, this.laneIds[chain][this.occurrenceAt(w)]);
    out.u = w;
    if (!lane) {
      out.found = false;
      return out;
    }
    const centre = lane.centre;
    const dir = this.directions[chain];
    out.x = section.position.x + section.right.x * centre;
    out.y = section.position.y + section.right.y * centre;
    out.z = section.position.z + section.right.z * centre;
    out.tx = section.tx * dir;
    out.tz = section.tz * dir;
    out.laneCentre = centre;
    out.found = true;
    return out;
  }

  /** Bend speed limit ahead of `s` from plan curvature (same rule as the flat `computeBendSpeedLimit`). */
  bendSpeedLimit(s: number, speed: number): number {
    const route = this.route;
    const horizon = TRAFFIC.curvatureHorizonBase + Math.max(0, speed) * TRAFFIC.curvatureHorizonPerSpeed;
    const step = Math.max(0.5, TRAFFIC.curvatureSampleStep);
    let maxC = 0;
    for (let k = 0; k <= horizon; k += step) {
      const c = Math.abs(route.curvatureAt(s + k));
      if (c > maxC) maxC = c;
    }
    return Math.sqrt(TRAFFIC.cornerLateralGrip / Math.max(maxC, 1e-4));
  }
}

/** 0011 §3 launch threshold a_L = g + stick + 2ε/τ². */
export function launchAcceleration(): number {
  return CAR.gravity + CAR.crestStick + (2 * LAND_EPS) / (LAUNCH_LOOKAHEAD * LAUNCH_LOOKAHEAD);
}

/**
 * Carries chain lane `ids[o]` (occurrence `o`) into occurrence `next`, or returns null if the lane
 * ends there. Order: a direct connector (`from` → `to`), a connector whose via edge is `next`
 * (keep the id on the via edge when present, else take the connector's destination lane), a
 * connector whose via edge is `o` (finish the crossing onto its destination lane), else the same id.
 */
function carryLane(
  occurrences: readonly RouteOccurrence[],
  connectors: readonly LaneConnector[],
  present: readonly Map<string, 1 | -1>[],
  ids: readonly string[],
  o: number,
  next: number,
): string | null {
  const here = occurrences[o].edgeId;
  const there = occurrences[next].edgeId;
  const lane = ids[o];
  const nextPresent = present[next];
  const accept = (id: string) => (nextPresent.get(id) === 1 ? id : null);

  for (const c of connectors) {
    if (c.fromEdgeId === here && c.toEdgeId === there && c.fromLaneId === lane && !c.viaEdgeId) {
      return accept(c.toLaneId);
    }
  }
  for (const c of connectors) {
    if (c.fromEdgeId === here && c.viaEdgeId === there && c.fromLaneId === lane) {
      return nextPresent.get(lane) === 1 ? lane : accept(c.toLaneId);
    }
  }
  if (o > 0) {
    const prev = occurrences[o - 1].edgeId;
    const prevLane = ids[o - 1];
    for (const c of connectors) {
      if (c.viaEdgeId === here && c.fromEdgeId === prev && c.toEdgeId === there && c.fromLaneId === prevLane) {
        return accept(c.toLaneId);
      }
    }
  }
  return accept(lane);
}
