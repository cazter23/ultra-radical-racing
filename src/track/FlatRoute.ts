import * as THREE from 'three';
import { TRACK } from './trackConfig';
import type { Track } from './Track';
import type {
  BarrierRun, FlatRouteDefinition, RoadEdge, RouteTraversal, Section,
} from './route';
import { SampledRoute, type RouteSamples, type SampleLocation } from './SampledRoute';

/** Wraps `s` into [0, length) without the double modulo (FlatRoute's own rounding; the legacy loop differs). */
function wrapPeriodic(s: number, length: number) {
  const wrapped = s % length;
  return wrapped < 0 ? wrapped + length : wrapped;
}

interface CompiledFlatRoute {
  samples: RouteSamples;
  sampleS: Float64Array;
  halfWidth: number;
  landmarks: Record<string, number>;
}

/** Validates the definition and samples its cubic spans, with extra samples at span and profile boundaries. */
function compileFlatRoute(definition: FlatRouteDefinition): CompiledFlatRoute {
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
  const length = path.getLength();
  if (!Number.isFinite(definition.startS) || definition.startS < 0 || definition.startS >= length) {
    throw new Error('FlatRoute startS must be finite and in [0, length)');
  }
  const first = path.getPoint(0), last = path.getPoint(1);
  if (first.distanceTo(last) > 1e-6) throw new Error('FlatRoute must close');
  const halfWidth = Math.max(...Object.values(profiles).flatMap(p => [p.leftWidth, p.rightWidth]));
  // Insert profile and span boundaries in the shared sampler: lane changes occur at exact metres.
  const distances = Array.from({ length: TRACK.samples }, (_, i) => i * length / TRACK.samples);
  for (const key of edge.profileKeys) {
    if (key.u < 0 || key.u >= length || !profiles[key.profile]) throw new Error('Invalid profile key');
    distances.push(key.u);
  }
  distances.push(...Object.values(landmarks));
  const sampleS = Float64Array.from([...new Set(distances)].sort((a, b) => a - b));
  const n = sampleS.length;
  const ds = length / n;
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  const tx = new Float32Array(n);
  const tz = new Float32Array(n);
  const curvature = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = sampleS[i];
    const p = path.getPoint(s / length);
    const t = path.getTangent(s / length);
    px[i] = p.x; pz[i] = p.z;
    tx[i] = t.x; tz[i] = t.z;
    const before = path.getTangent(wrapPeriodic(s - 0.5, length) / length);
    const after = path.getTangent(wrapPeriodic(s + 0.5, length) / length);
    const angle = Math.atan2(after.x, after.z) - Math.atan2(before.x, before.z);
    curvature[i] = -Math.atan2(Math.sin(angle), Math.cos(angle));
  }
  return { samples: { length, n, ds, px, pz, tx, tz, curvature }, sampleS, halfWidth, landmarks };
}

/** Compiles one flat periodic edge. No junctions, reverse traversals or elevation yet. */
export class FlatRoute extends SampledRoute implements Track {
  readonly startS: number;
  readonly halfWidth: number; // legacy sampler bound only; never the local road width
  readonly sampleS: Float64Array;
  readonly edges: readonly RoadEdge[];
  readonly traversals: readonly RouteTraversal[];
  readonly barriers: readonly BarrierRun[];
  readonly landmarks: Readonly<Record<string, number>>;

  constructor(readonly definition: FlatRouteDefinition) {
    const compiled = compileFlatRoute(definition);
    super(compiled.samples);
    const { edge, profiles, route } = definition;
    this.startS = definition.startS;
    this.sampleS = compiled.sampleS;
    this.halfWidth = compiled.halfWidth;
    this.landmarks = compiled.landmarks;
    this.traversals = route;
    this.edges = [{ id: edge.id, closed: true, controls: edge.spans.flatMap(s => s.controlsXYZ),
      profile: profiles[edge.profile] }];
    this.barriers = this.buildBarriers();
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

  wrapS(s: number) {
    return wrapPeriodic(s, this.length);
  }

  protected locate(s: number, at: SampleLocation) {
    const wrapped = this.wrapS(s);
    const i = this.indexAt(wrapped), j = this.wrapIndex(i + 1);
    const end = j === 0 ? this.length : this.sampleS[j];
    at.i = i;
    at.j = j;
    at.f = (wrapped - this.sampleS[i]) / (end - this.sampleS[i]);
    at.s = wrapped;
  }

  protected distanceAlong(a: number, u: number) {
    const b = this.wrapIndex(a + 1);
    const endS = b === 0 ? this.length : this.sampleS[b];
    return this.sampleS[a] + u * (endS - this.sampleS[a]);
  }

  protected writeProfile(s: number, p: Section) {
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
  }
}
