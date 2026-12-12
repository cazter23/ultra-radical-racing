import { describe, expect, it } from 'vitest';
import { findCorners, planStreetSkids, stripeQuads } from '../src/render/fx/streetSkidPlan';
import { createProjection, createSection } from '../src/track/route';
import { getTrackDef } from '../src/tracks/registry';

const route = getTrackDef('c1-shinkai-bay').build();
const quadsOf = (plan: ReturnType<typeof planStreetSkids>) => plan.reduce((n, s) => n + stripeQuads(s.points.length / 3), 0);

describe('street skid plan (old marks on a raced-on street)', () => {
  it('finds the circuit corners', () => {
    expect(findCorners(route).length).toBeGreaterThan(3);
  });

  it('is deterministic: the same seed gives byte-identical stripes, another seed does not', () => {
    const a = planStreetSkids(route, 4242, 3000);
    const b = planStreetSkids(route, 4242, 3000);
    const c = planStreetSkids(route, 4243, 3000);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) {
      expect(Array.from(b[i].points)).toEqual(Array.from(a[i].points));
      expect(b[i].alpha).toBe(a[i].alpha);
    }
    const same = c.length === a.length && c.every((s, i) => Array.from(s.points).join() === Array.from(a[i].points).join());
    expect(same).toBe(false);
  });

  it('stays inside the quad budget, and a smaller budget keeps fewer marks', () => {
    const big = planStreetSkids(route, 7, 3000);
    const small = planStreetSkids(route, 7, 300);
    expect(quadsOf(big)).toBeLessThanOrEqual(3000);
    expect(quadsOf(small)).toBeLessThanOrEqual(300);
    expect(quadsOf(small)).toBeGreaterThan(0);
    expect(quadsOf(small)).toBeLessThan(quadsOf(big));
    expect(planStreetSkids(route, 7, 0)).toHaveLength(0);
  });

  it('puts every mark on the road and keeps the grid clean', () => {
    const plan = planStreetSkids(route, 99, 3000);
    const sec = createSection();
    const proj = createProjection();
    let checked = 0;
    for (const stripe of plan) {
      for (let k = 0; k < stripe.points.length / 3; k += 3) {
        const x = stripe.points[k * 3], y = stripe.points[k * 3 + 1], z = stripe.points[k * 3 + 2];
        const p = route.project(x, y, z, undefined, proj);
        if (!p) continue;
        route.sampleAt(p.s, sec);
        const limit = (p.lateral < 0 ? sec.leftWidth : sec.rightWidth) + 0.05;
        expect(Math.abs(p.lateral)).toBeLessThanOrEqual(limit);
        let d = Math.abs(p.s - route.startS);
        d = Math.min(d, route.length - d);
        expect(d).toBeGreaterThan(30);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
