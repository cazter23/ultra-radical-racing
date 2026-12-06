import * as THREE from 'three';
import { TRACK } from './trackConfig';
import { TRACK_POINTS } from './trackDef';
import {
  createSection, createProjection,
  type BarrierRun, type FlatSample, type Hint, type Projection,
  type RaceRoute, type RoadEdge, type RouteTraversal, type Section,
} from './route';

export interface TrackProjection {
  index: number; // nearest sample index
  s: number; // distance along the track (0..length)
  lateral: number; // signed offset from the centreline, + = right of travel direction
  tx: number; // tangent at projection
  tz: number;
}

/**
 * Centreline sampled at uniform arc length. Directions live in the XZ plane:
 * tangent t = (tx, tz), right-hand normal n = (-tz, tx).
 */
export class LegacyLoop implements RaceRoute {
  readonly n: number;
  readonly length: number;
  readonly halfWidth = TRACK.halfWidth;
  readonly px: Float32Array;
  readonly pz: Float32Array;
  readonly tx: Float32Array;
  readonly tz: Float32Array;
  readonly curvature: Float32Array; // signed 1/radius, + = turning right
  readonly ds: number;
  readonly edges: readonly RoadEdge[];
  readonly traversals: readonly RouteTraversal[] = [{ edgeId: 'legacy-loop', direction: 1 }];
  private barrierWidth = NaN;
  private barrierHeight = NaN;
  private barrierRuns: readonly BarrierRun[] = [];
  private readonly section = createSection();
  private readonly projection: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };

  constructor() {
    const loop = this;
    this.edges = [{
      id: 'legacy-loop', closed: true,
      controls: TRACK_POINTS.map(([x, z]) => [x, 0, z] as const),
      get profile() { return loop.sectionAt(0, createSection()); },
    }];
    const curve = new THREE.CatmullRomCurve3(
      TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal',
    );
    const n = TRACK.samples;
    this.n = n;
    this.length = curve.getLength();
    this.ds = this.length / n;
    const pts = curve.getSpacedPoints(n); // n+1 points, last == first
    this.px = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.curvature = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.px[i] = pts[i].x;
      this.pz[i] = pts[i].z;
    }
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      const dx = this.px[b] - this.px[a];
      const dz = this.pz[b] - this.pz[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    let minR = Infinity;
    for (let i = 0; i < n; i++) {
      const b = (i + 1) % n;
      const a0 = Math.atan2(this.tx[i], this.tz[i]);
      const a1 = Math.atan2(this.tx[b], this.tz[b]);
      let d = a1 - a0;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      // heading angle decreasing == turning right (see CarPhysics conventions)
      this.curvature[i] = -d / this.ds;
    }
    // light smoothing of curvature so AI speed targets aren't noisy
    const c = Float32Array.from(this.curvature);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -4; k <= 4; k++) sum += c[(i + k + n) % n];
      this.curvature[i] = sum / 9;
      minR = Math.min(minR, 1 / Math.max(Math.abs(this.curvature[i]), 1e-6));
    }
    if (minR < TRACK.minRadiusWarn) {
      console.warn(`[track] tightest radius ${minR.toFixed(1)} m < ${TRACK.minRadiusWarn} m`);
    }
    console.info(`[track] length ${this.length.toFixed(0)} m, min radius ${minR.toFixed(1)} m`);
  }

  /** Raw sampled cross-section: do not renormalize its original Float32 tangent. */
  sectionAt<T extends FlatSample>(index: number, out: T): T & Section {
    const i = this.wrapIndex(index);
    out.x = this.px[i];
    out.z = this.pz[i];
    out.tx = this.tx[i];
    out.tz = this.tz[i];
    return this.withProfile(out);
  }

  private withProfile<T extends FlatSample>(out: T): T & Section {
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
    // Deliberately derived at query time: openTrack() overrides the legacy scalar.
    p.leftWidth = p.rightWidth = this.halfWidth;
    p.bank = 0;
    if (p.lanes?.length !== 3) p.lanes = [
      { id: 'legacy-left', centre: 0, direction: 1 },
      { id: 'legacy-centre', centre: 0, direction: 1 },
      { id: 'legacy-right', centre: 0, direction: 1 },
    ];
    p.lanes[0].centre = -2 / 3 * p.leftWidth;
    p.lanes[1].centre = 0;
    p.lanes[2].centre = 2 / 3 * p.rightWidth;
    p.leftBarrier ??= { offset: 0, height: 0, thickness: 3 };
    p.rightBarrier ??= { offset: 0, height: 0, thickness: 3 };
    p.leftBarrier.offset = -p.leftWidth - 0.4;
    p.rightBarrier.offset = p.rightWidth + 0.4;
    p.leftBarrier.height = p.rightBarrier.height = TRACK.wallHeight;
    p.leftBarrier.thickness = p.rightBarrier.thickness = 3;
    return p;
  }

  /** The same continuous wall lines feed collision bands, visible faces and furniture. */
  get barriers(): readonly BarrierRun[] {
    if (this.barrierWidth !== this.halfWidth || this.barrierHeight !== TRACK.wallHeight) {
      this.barrierRuns = ([1, -1] as const).map(side => ({
        side, closed: true,
        points: Array.from({ length: this.n }, (_, i) => {
          const p = this.sectionAt(i, this.section);
          const barrier = (side === 1 ? p.rightBarrier : p.leftBarrier)!;
          const nx = -p.tz * side;
          const nz = p.tx * side;
          const width = Math.abs(barrier.offset);
          return {
            x: p.x + nx * width, y: 0, z: p.z + nz * width,
            nx, nz, offset: barrier.offset, height: barrier.height, thickness: barrier.thickness,
          };
        }),
      }));
      this.barrierWidth = this.halfWidth;
      this.barrierHeight = TRACK.wallHeight;
    }
    return this.barrierRuns;
  }

  wrapIndex(i: number) {
    return ((i % this.n) + this.n) % this.n;
  }

  wrapS(s: number) {
    return ((s % this.length) + this.length) % this.length;
  }

  /** Point + tangent at arc length s (linear interpolation between samples). */
  sampleAt<T extends FlatSample>(s: number, out: T): T & Section {
    const f = this.wrapS(s) / this.ds;
    const i = Math.floor(f) % this.n;
    const j = (i + 1) % this.n;
    const u = f - Math.floor(f);
    out.x = this.px[i] + (this.px[j] - this.px[i]) * u;
    out.z = this.pz[i] + (this.pz[j] - this.pz[i]) * u;
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * u;
    const tz = this.tz[i] + (this.tz[j] - this.tz[i]) * u;
    const l = Math.hypot(tx, tz) || 1;
    out.tx = tx / l;
    out.tz = tz / l;
    return this.withProfile(out);
  }

  curvatureAt(s: number) {
    return this.curvature[Math.floor(this.wrapS(s) / this.ds) % this.n];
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
    // B2 is flat: Y is reserved, with no deck selection or height rejection yet.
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
    out.s = (a + u) * this.ds;
    out.lateral = (x - cx) * -tz + (z - cz) * tx;
    out.tx = tx;
    out.tz = tz;
    return out;
  }
}
