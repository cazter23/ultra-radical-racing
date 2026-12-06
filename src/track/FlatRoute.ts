import * as THREE from 'three';
import { TRACK } from './trackConfig';
import type { Track, TrackProjection } from './Track';
import {
  createSection, createProjection, type BarrierRun, type FlatSample, type Hint,
  type Projection, type RoadEdge, type Section, type FlatRouteDefinition,
} from './route';

/** Compiles one flat periodic edge. No junctions, reverse traversals or elevation yet. */
export class FlatRoute implements Track {
  readonly length: number;
  readonly n: number;
  readonly ds: number;
  readonly halfWidth: number; // legacy sampler bound only; never the local road width
  readonly px: Float32Array;
  readonly pz: Float32Array;
  readonly tx: Float32Array;
  readonly tz: Float32Array;
  readonly curvature: Float32Array;
  readonly sampleS: Float64Array;
  readonly edges: readonly RoadEdge[];
  readonly traversals;
  readonly barriers: readonly BarrierRun[];
  readonly landmarks: Readonly<Record<string, number>>;
  private readonly projection: TrackProjection = { index: -1, s: 0, lateral: 0, tx: 0, tz: 1 };

  constructor(readonly definition: FlatRouteDefinition) {
    const { edge, profiles, route } = definition;
    if (route.length !== 1 || route[0].edgeId !== edge.id || route[0].direction !== 1) {
      throw new Error('FlatRoute requires one forward periodic edge');
    }
    if (!edge.profileKeys.length || edge.profileKeys[0].u !== 0) throw new Error('First profile key must be at u = 0');
    if (edge.profileKeys.some((key, i) => i > 0 && key.u < edge.profileKeys[i - 1].u)) throw new Error('Profile keys must be ordered');
    if (Object.values(profiles).some(p => p.bank !== 0 || p.leftWidth <= 0 || p.rightWidth <= 0)) {
      throw new Error('FlatRoute requires positive widths and zero bank');
    }
    const path = new THREE.CurvePath<THREE.Vector3>();
    const landmarks: Record<string, number> = {};
    let u = 0;
    for (let i = 0; i < edge.spans.length; i++) {
      const span = edge.spans[i];
      const next = edge.spans[(i + 1) % edge.spans.length];
      const a = span.controlsXYZ, b = next.controlsXYZ;
      const end = new THREE.Vector3(...a[3]), start = new THREE.Vector3(...b[0]);
      const incoming = end.clone().sub(new THREE.Vector3(...a[2])).normalize();
      const outgoing = new THREE.Vector3(...b[1]).sub(start).normalize();
      if (end.distanceTo(start) > 1e-6 || incoming.dot(outgoing) < 1 - 1e-6) {
        throw new Error(`FlatRoute requires connected, tangent-matched spans: ${span.name}`);
      }
      landmarks[span.name] = u;
      const controls = span.controlsXYZ.map(p => new THREE.Vector3(...p));
      if (controls.some(p => p.y !== 0)) throw new Error('FlatRoute requires Y = 0');
      const curve = new THREE.CubicBezierCurve3(controls[0], controls[1], controls[2], controls[3]);
      curve.arcLengthDivisions = 1000;
      path.add(curve);
      u += curve.getLength();
    }
    this.length = path.getLength();
    const first = path.getPoint(0), last = path.getPoint(1);
    if (first.distanceTo(last) > 1e-6) throw new Error('FlatRoute must close');
    this.landmarks = landmarks;
    this.traversals = route;
    this.edges = [{ id: edge.id, closed: true, controls: edge.spans.flatMap(s => s.controlsXYZ),
      profile: profiles[edge.profile] }];
    this.halfWidth = Math.max(...Object.values(profiles).flatMap(p => [p.leftWidth, p.rightWidth]));
    // Insert profile and span boundaries in the shared sampler: lane changes occur at exact metres.
    const distances = Array.from({ length: TRACK.samples }, (_, i) => i * this.length / TRACK.samples);
    for (const key of edge.profileKeys) {
      if (key.u < 0 || key.u >= this.length || !profiles[key.profile]) throw new Error('Invalid profile key');
      distances.push(key.u);
    }
    distances.push(...Object.values(landmarks));
    this.sampleS = Float64Array.from([...new Set(distances)].sort((a, b) => a - b));
    this.n = this.sampleS.length;
    this.ds = this.length / this.n;
    this.px = new Float32Array(this.n);
    this.pz = new Float32Array(this.n);
    this.tx = new Float32Array(this.n);
    this.tz = new Float32Array(this.n);
    this.curvature = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const s = this.sampleS[i];
      const p = path.getPoint(s / this.length);
      const t = path.getTangent(s / this.length);
      this.px[i] = p.x; this.pz[i] = p.z;
      this.tx[i] = t.x; this.tz[i] = t.z;
      const before = path.getTangent(this.wrapS(s - 0.5) / this.length);
      const after = path.getTangent(this.wrapS(s + 0.5) / this.length);
      const angle = Math.atan2(after.x, after.z) - Math.atan2(before.x, before.z);
      this.curvature[i] = -Math.atan2(Math.sin(angle), Math.cos(angle));
    }
    const section = createSection();
    this.barriers = ([1, -1] as const).map(side => ({ side, closed: true,
      points: Array.from({ length: this.n }, (_, i) => {
        const p = this.sectionAt(i, section);
        const b = side === 1 ? p.rightBarrier : p.leftBarrier;
        if (!b) throw new Error('FlatRoute requires continuous side barriers');
        const nx = -p.tz * side, nz = p.tx * side;
        return { x: p.x + nx * Math.abs(b.offset), y: 0, z: p.z + nz * Math.abs(b.offset),
          nx, nz, offset: b.offset, height: b.height, thickness: b.thickness };
      }),
    }));
  }

  /** Lower sample index at wrapped distance s, with nonuniform boundary samples. */
  private indexAt(s: number) {
    let lo = 0, hi = this.n;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sampleS[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  sectionAt<T extends FlatSample>(index: number, out: T): T & Section {
    const i = this.wrapIndex(index);
    out.x = this.px[i]; out.z = this.pz[i]; out.tx = this.tx[i]; out.tz = this.tz[i];
    return this.withProfile(this.sampleS[i], out);
  }

  sampleAt<T extends FlatSample>(s: number, out: T): T & Section {
    s = this.wrapS(s);
    const i = this.indexAt(s), j = this.wrapIndex(i + 1);
    const end = j === 0 ? this.length : this.sampleS[j];
    const f = (s - this.sampleS[i]) / (end - this.sampleS[i]);
    out.x = this.px[i] + (this.px[j] - this.px[i]) * f;
    out.z = this.pz[i] + (this.pz[j] - this.pz[i]) * f;
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    const tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const length = Math.hypot(tx, tz) || 1;
    out.tx = tx / length; out.tz = tz / length;
    return this.withProfile(s, out);
  }

  curvatureAt(s: number) { return this.curvature[this.indexAt(this.wrapS(s))]; }

  private withProfile<T extends FlatSample>(s: number, out: T): T & Section {
    const { edge, profiles } = this.definition;
    const keys = edge.profileKeys;
    let k = 0;
    while (k + 1 < keys.length && keys[k + 1].u <= s) k++;
    const a = profiles[keys[k].profile];
    const next = keys[k + 1];
    const b = next ? profiles[next.profile] : profiles[edge.profile];
    const end = next?.u ?? this.length;
    const f = (s - keys[k].u) / (end - keys[k].u);
    const lerp = (x: number, y: number) => x + (y - x) * f;
    const p = out as T & Section;
    p.position ??= { x: 0, y: 0, z: 0 };
    p.tangent ??= { x: 0, y: 0, z: 1 };
    p.right ??= { x: -1, y: 0, z: 0 };
    p.up ??= { x: 0, y: 1, z: 0 };
    p.position.x = p.x; p.position.y = 0; p.position.z = p.z;
    p.tangent.x = p.tx; p.tangent.y = 0; p.tangent.z = p.tz;
    p.right.x = -p.tz; p.right.y = 0; p.right.z = p.tx;
    p.up.x = 0; p.up.y = 1; p.up.z = 0;
    p.leftWidth = lerp(a.leftWidth, b.leftWidth);
    p.rightWidth = lerp(a.rightWidth, b.rightWidth);
    p.bank = 0;
    if (p.lanes?.length !== a.lanes.length || p.lanes.some((l, i) => l.id !== a.lanes[i].id)) {
      p.lanes = a.lanes.map(l => ({ ...l }));
    }
    a.lanes.forEach((lane, i) => {
      const target = b.lanes.find(l => l.id === lane.id) ?? lane;
      p.lanes[i].centre = lerp(lane.centre, target.centre);
      p.lanes[i].direction = lane.direction;
    });
    for (const name of ['leftBarrier', 'rightBarrier'] as const) {
      const barrier = a[name];
      if (!barrier) { p[name] = null; continue; }
      p[name] ??= { ...barrier };
      const target = b[name] ?? barrier;
      p[name]!.offset = lerp(barrier.offset, target.offset);
      p[name]!.height = lerp(barrier.height, target.height);
      p[name]!.thickness = lerp(barrier.thickness, target.thickness);
    }
    return p;
  }

  wrapIndex(i: number) {
    return ((i % this.n) + this.n) % this.n;
  }

  wrapS(s: number) {
    const wrapped = s % this.length;
    return wrapped < 0 ? wrapped + this.length : wrapped;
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
    // Flat compatibility reserves Y; deck selection and height rejection come with elevation.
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
    const endS = b === 0 ? this.length : this.sampleS[b];
    out.s = this.sampleS[a] + u * (endS - this.sampleS[a]);
    out.lateral = (x - cx) * -tz + (z - cz) * tx;
    out.tx = tx;
    out.tz = tz;
    return out;
  }
}
