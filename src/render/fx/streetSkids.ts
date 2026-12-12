import * as THREE from 'three';
import { planStreetSkids, stripeQuads, type SkidRoute } from './streetSkidPlan';
import { newSkidTrail, SkidMarks } from './skidMarks';

/**
 * Old tyre marks laid on the road when a race loads: one static mesh in its own ring (never the live
 * skid pool), built once and disposed with the race. Placement comes from `planStreetSkids`, seeded,
 * so a track always shows the same marks. Marks taper in and out along each stripe.
 */
export class StreetSkids {
  readonly mesh: THREE.Mesh;
  readonly quads: number;
  private readonly marks: SkidMarks;

  constructor(route: SkidRoute, seed: number, maxQuads: number, lift: number) {
    const plan = maxQuads > 0 ? planStreetSkids(route, seed, maxQuads) : [];
    let quads = 0;
    for (const s of plan) quads += stripeQuads(s.points.length / 3);
    this.quads = quads;
    this.marks = new SkidMarks(Math.max(1, quads), { color: new THREE.Color(0.03, 0.03, 0.034), tread: 0.5 });
    const trail = newSkidTrail();
    for (const s of plan) {
      const n = s.points.length / 3;
      trail.active = false;
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1);
        const taper = Math.min(1, u / 0.18) * Math.min(1, (1 - u) / 0.3);
        const a = s.alpha * (0.15 + 0.85 * taper);
        // Across the stripe: horizontal and perpendicular to the way it runs.
        const p0 = Math.max(0, k - 1), p1 = Math.min(n - 1, k + 1);
        const tx = s.points[p1 * 3] - s.points[p0 * 3], tz = s.points[p1 * 3 + 2] - s.points[p0 * 3 + 2];
        const tl = Math.hypot(tx, tz) || 1;
        this.marks.extend(trail, s.points[k * 3], s.points[k * 3 + 1] + lift, s.points[k * 3 + 2], tz / tl, 0, -tx / tl, s.halfWidth, a);
      }
    }
    this.mesh = this.marks.mesh;
  }

  /** Pushes the live opacity slider; the marks themselves never change. */
  update(opacity: number) {
    this.marks.update(0, 0, opacity);
    this.mesh.visible = opacity > 0 && this.quads > 0;
  }

  dispose() {
    this.marks.dispose();
  }
}
