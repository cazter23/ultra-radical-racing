import * as THREE from 'three';
import { TRACK } from './trackConfig';
import { TRACK_POINTS } from './trackDef';
import { createSection, type BarrierRun, type RoadEdge, type RouteTraversal, type Section } from './route';
import { SampledRoute, type RouteSamples, type SampleLocation } from './SampledRoute';

/** Original front-straight start; also retained for the unchanged parity harness grid API. */
export const LEGACY_START_S = 130;

/** Catmull-Rom centreline of `TRACK_POINTS`, resampled at uniform arc length. */
function sampleLegacyLoop(): RouteSamples {
  const curve = new THREE.CatmullRomCurve3(
    TRACK_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  const n = TRACK.samples;
  const length = curve.getLength();
  const ds = length / n;
  const pts = curve.getSpacedPoints(n); // n+1 points, last == first
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  const tx = new Float32Array(n);
  const tz = new Float32Array(n);
  const curvature = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = pts[i].x;
    pz[i] = pts[i].z;
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    const dx = px[b] - px[a];
    const dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  let minR = Infinity;
  for (let i = 0; i < n; i++) {
    const b = (i + 1) % n;
    const a0 = Math.atan2(tx[i], tz[i]);
    const a1 = Math.atan2(tx[b], tz[b]);
    let d = a1 - a0;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    // heading angle decreasing == turning right (see CarPhysics conventions)
    curvature[i] = -d / ds;
  }
  // light smoothing of curvature so AI speed targets aren't noisy
  const c = Float32Array.from(curvature);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += c[(i + k + n) % n];
    curvature[i] = sum / 9;
    minR = Math.min(minR, 1 / Math.max(Math.abs(curvature[i]), 1e-6));
  }
  if (minR < TRACK.minRadiusWarn) {
    console.warn(`[track] tightest radius ${minR.toFixed(1)} m < ${TRACK.minRadiusWarn} m`);
  }
  console.info(`[track] length ${length.toFixed(0)} m, min radius ${minR.toFixed(1)} m`);
  return { length, n, ds, px, pz, tx, tz, curvature };
}

/**
 * The original loop: centreline sampled at uniform arc length, one fixed-width profile read at query
 * time (`openTrack()` overrides `halfWidth`), barrier runs rebuilt lazily when width or wall height
 * change. Sampling, projection and section frames live in `SampledRoute`.
 */
export class LegacyLoop extends SampledRoute {
  readonly startS = LEGACY_START_S;
  readonly halfWidth = TRACK.halfWidth;
  readonly edges: readonly RoadEdge[];
  readonly traversals: readonly RouteTraversal[] = [{ edgeId: 'legacy-loop', direction: 1 }];
  private barrierWidth = NaN;
  private barrierHeight = NaN;
  private barrierRuns: readonly BarrierRun[] = [];

  constructor() {
    super(sampleLegacyLoop());
    const loop = this;
    this.edges = [{
      id: 'legacy-loop', closed: true,
      controls: TRACK_POINTS.map(([x, z]) => [x, 0, z] as const),
      get profile() { return loop.sectionAt(0, createSection()); },
    }];
  }

  /** The same continuous wall lines feed collision bands, visible faces and furniture. */
  get barriers(): readonly BarrierRun[] {
    if (this.barrierWidth !== this.halfWidth || this.barrierHeight !== TRACK.wallHeight) {
      this.barrierRuns = this.buildBarriers();
      this.barrierWidth = this.halfWidth;
      this.barrierHeight = TRACK.wallHeight;
    }
    return this.barrierRuns;
  }

  wrapS(s: number) {
    return ((s % this.length) + this.length) % this.length;
  }

  protected locate(s: number, at: SampleLocation) {
    const wrapped = this.wrapS(s);
    const f = wrapped / this.ds;
    const i = Math.floor(f) % this.n;
    at.i = i;
    at.j = (i + 1) % this.n;
    at.f = f - Math.floor(f);
    at.s = wrapped;
  }

  protected distanceAlong(a: number, u: number) {
    return (a + u) * this.ds;
  }

  protected writeProfile(_s: number, p: Section) {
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
  }
}
