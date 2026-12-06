import {
  createSection, createProjection,
  type BarrierRun, type FlatSample, type Hint, type Projection,
  type RaceRoute, type RoadEdge, type RouteTraversal, type Section,
} from './route';

/** Flat compatibility projection, reused by `CarPhysics.proj` to avoid per-step allocation. */
export interface TrackProjection {
  index: number; // nearest sample index
  s: number; // distance along the track (0..length)
  lateral: number; // signed offset from the centreline, + = right of travel direction
  tx: number; // tangent at projection
  tz: number;
}

/** The sampled centreline a route compiles to. Float32 storage is part of the contract. */
export interface RouteSamples {
  length: number;
  n: number;
  /** Uniform spacing on the legacy loop; only the average spacing on routes with boundary samples. */
  ds: number;
  px: Float32Array;
  pz: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  curvature: Float32Array; // signed 1/radius, + = turning right
}

/** Where distance `s` falls between two samples. Filled by a route's `locate`. */
export interface SampleLocation {
  i: number; // lower sample index
  j: number; // upper sample index (wraps to 0)
  f: number; // fraction from i to j
  s: number; // the wrapped distance
}

/**
 * The sampled-centreline machinery shared by every flat route: nearest-sample search, the two-form
 * `project`, section frames, barrier runs and the `sampleAt` interpolation. A concrete route compiles
 * its own samples and supplies four things: how distance wraps, which samples bracket a distance, how
 * a segment fraction maps to distance, and its cross-section profile.
 *
 * Directions live in the XZ plane: tangent t = (tx, tz), right-hand normal n = (-tz, tx).
 */
export abstract class SampledRoute implements RaceRoute {
  readonly length: number;
  readonly n: number;
  readonly ds: number;
  readonly px: Float32Array;
  readonly pz: Float32Array;
  readonly tx: Float32Array;
  readonly tz: Float32Array;
  readonly curvature: Float32Array;
  /** Read at query time: the legacy sampler bound is writable (`openTrack()`), so never cache it. */
  abstract readonly halfWidth: number;
  abstract readonly startS: number;
  abstract readonly edges: readonly RoadEdge[];
  abstract readonly traversals: readonly RouteTraversal[];
  abstract readonly barriers: readonly BarrierRun[];
  private readonly projection: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };
  private readonly at: SampleLocation = { i: 0, j: 0, f: 0, s: 0 };

  protected constructor(samples: RouteSamples) {
    this.length = samples.length;
    this.n = samples.n;
    this.ds = samples.ds;
    this.px = samples.px;
    this.pz = samples.pz;
    this.tx = samples.tx;
    this.tz = samples.tz;
    this.curvature = samples.curvature;
  }

  // ---- per-route hooks

  /** Wraps a distance into [0, length). Each route keeps its own arithmetic: the two round differently. */
  abstract wrapS(s: number): number;
  /** Finds the samples bracketing `s`, writing into `at`. */
  protected abstract locate(s: number, at: SampleLocation): void;
  /** Distance of the point a fraction `u` along the segment that starts at sample `a`. */
  protected abstract distanceAlong(a: number, u: number): number;
  /** Writes the cross-section (widths, bank, lanes, barriers) at distance `s` into `p`. */
  protected abstract writeProfile(s: number, p: Section): void;

  // ---- shared queries

  wrapIndex(i: number) {
    return ((i % this.n) + this.n) % this.n;
  }

  /** Raw sampled cross-section: do not renormalize its original Float32 tangent. */
  sectionAt<T extends FlatSample>(index: number, out: T): T & Section {
    const i = this.wrapIndex(index);
    out.x = this.px[i];
    out.z = this.pz[i];
    out.tx = this.tx[i];
    out.tz = this.tz[i];
    return this.withProfile(this.distanceAlong(i, 0), out);
  }

  /** Point + tangent at distance s (linear interpolation between samples, tangent renormalised). */
  sampleAt<T extends FlatSample>(s: number, out: T): T & Section {
    const at = this.at;
    this.locate(s, at);
    const { i, j, f } = at;
    out.x = this.px[i] + (this.px[j] - this.px[i]) * f;
    out.z = this.pz[i] + (this.pz[j] - this.pz[i]) * f;
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    const tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const l = Math.hypot(tx, tz) || 1;
    out.tx = tx / l;
    out.tz = tz / l;
    return this.withProfile(at.s, out);
  }

  curvatureAt(s: number) {
    this.locate(s, this.at);
    return this.curvature[this.at.i];
  }

  /** The section frame from `out.x/z/tx/tz`, then the route's profile. */
  private withProfile<T extends FlatSample>(s: number, out: T): T & Section {
    const p = out as T & Section;
    p.position ??= { x: 0, y: 0, z: 0 };
    p.tangent ??= { x: 0, y: 0, z: 1 };
    p.right ??= { x: -1, y: 0, z: 0 };
    p.up ??= { x: 0, y: 1, z: 0 };
    p.position.x = p.x;
    p.position.y = 0;
    p.position.z = p.z;
    p.tangent.x = p.tx;
    p.tangent.y = 0;
    p.tangent.z = p.tz;
    p.right.x = -p.tz;
    p.right.y = 0;
    p.right.z = p.tx;
    p.up.x = 0;
    p.up.y = 1;
    p.up.z = 0;
    this.writeProfile(s, p);
    return p;
  }

  /** The two continuous wall lines, from the barriers of each sample's section. */
  protected buildBarriers(): readonly BarrierRun[] {
    const section = createSection();
    return ([1, -1] as const).map(side => ({
      side, closed: true,
      points: Array.from({ length: this.n }, (_, i) => {
        const p = this.sectionAt(i, section);
        const barrier = side === 1 ? p.rightBarrier : p.leftBarrier;
        if (!barrier) throw new Error('A sampled route requires continuous side barriers');
        const nx = -p.tz * side;
        const nz = p.tx * side;
        const width = Math.abs(barrier.offset);
        return {
          x: p.x + nx * width, y: 0, z: p.z + nz * width,
          nx, nz, offset: barrier.offset, height: barrier.height, thickness: barrier.thickness,
        };
      }),
    }));
  }

  /** Nearest-sample search; local around `hint` when given, global otherwise. */
  nearestIndex(x: number, z: number, hint = -1): number {
    let best = -1;
    let bestD = Infinity;
    if (hint >= 0) {
      for (let k = -40; k <= 40; k++) {
        const i = this.wrapIndex(hint + k);
        const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      // Way off the local window (teleport/reset) → fall back to global search.
      if (bestD < (this.halfWidth * 3) ** 2) return best;
    }
    for (let i = 0; i < this.n; i++) {
      const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  project(x: number, z: number, hint: number, out: TrackProjection): TrackProjection;
  project(x: number, y: number, z: number, hint?: Hint, out?: Projection): Projection;
  project(x: number, zOrY: number, hintOrZ: number, hintOrOut?: Hint | TrackProjection, out?: Projection): TrackProjection | Projection {
    if (hintOrOut && 'index' in hintOrOut) return this.projectFlat(x, zOrY, hintOrZ, hintOrOut);
    // Flat routes reserve Y: no deck selection or height rejection until elevation arrives.
    const hint = hintOrOut?.edgeId === this.edges[0].id && hintOrOut.occurrence === 0
      ? hintOrOut.segment : -1;
    const p = this.projectFlat(x, hintOrZ, hint, this.projection);
    const result = out ?? createProjection();
    result.hint.occurrence = 0;
    result.hint.edgeId = this.edges[0].id;
    // Identify the actual projected segment, rather than the nearest sample.
    const along = (x - this.px[p.index]) * this.tx[p.index] + (hintOrZ - this.pz[p.index]) * this.tz[p.index];
    result.hint.segment = along >= 0 ? p.index : this.wrapIndex(p.index - 1);
    result.s = result.u = p.s;
    result.lateral = p.lateral;
    result.surfaceY = 0;
    return result;
  }

  private projectFlat(x: number, z: number, hint: number, out: TrackProjection): TrackProjection {
    const i = this.nearestIndex(x, z, hint);
    // Pick the segment (i-1,i) or (i,i+1) the point actually lies over.
    const along = (x - this.px[i]) * this.tx[i] + (z - this.pz[i]) * this.tz[i];
    const a = along >= 0 ? i : this.wrapIndex(i - 1);
    const b = this.wrapIndex(a + 1);
    const sx = this.px[b] - this.px[a];
    const sz = this.pz[b] - this.pz[a];
    const segL2 = sx * sx + sz * sz || 1;
    const u = Math.min(1, Math.max(0, ((x - this.px[a]) * sx + (z - this.pz[a]) * sz) / segL2));
    const cx = this.px[a] + sx * u;
    const cz = this.pz[a] + sz * u;
    let tx = this.tx[a] + (this.tx[b] - this.tx[a]) * u;
    let tz = this.tz[a] + (this.tz[b] - this.tz[a]) * u;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    out.index = i;
    out.s = this.distanceAlong(a, u);
    out.lateral = (x - cx) * -tz + (z - cz) * tx;
    out.tx = tx;
    out.tz = tz;
    return out;
  }
}
