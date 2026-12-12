import { seededRandom } from '../cityPlan';
import { createSection, type RaceRoute } from '../../track/route';

// Where a street that has been raced on carries old tyre marks: braking stripes in front of sharp
// corners and drift arcs through their apex. Pure and seeded (same route and seed, same marks), no
// Three.js, so tests can check it. The mesh is built from this in streetSkids.ts.

/** One tyre stripe: a polyline on the road. `points` is x, y, z triples. */
export interface SkidStripe {
  points: Float32Array;
  /** Half the stripe width, m. */
  halfWidth: number;
  /** Peak darkness 0..1 (the ends taper off). */
  alpha: number;
}

export type SkidRoute = Pick<RaceRoute, 'length' | 'startS' | 'sampleAt' | 'wrapS'>;

export const STREET_SKID_STEP = 1.3; // m between points along a stripe
const SCAN = 3; // m between curvature samples
const MIN_TURN_RATE = 0.012; // rad/m: a bend tighter than about an 80 m radius
const MIN_CORNER_ANGLE = 0.6; // rad of total turn for a corner worth marking
const START_CLEAR = 35; // m either side of the start line kept clean (the grid)
const WHEEL_TRACK = 0.8; // m from the stripe pair's centre to each tyre
const EDGE_MARGIN = 0.6; // m kept between a stripe edge and the wall

interface Corner {
  s0: number; // entry
  s1: number; // exit
  apex: number;
  sign: 1 | -1; // +1 turns right
  angle: number;
}

/** Quads a stripe of `points` points draws. */
export const stripeQuads = (points: number) => Math.max(0, points - 1);

/** Finds the sharp corners of the circuit, in route order. */
export function findCorners(route: SkidRoute): Corner[] {
  const a = createSection();
  const b = createSection();
  const n = Math.floor(route.length / SCAN);
  const rate: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const s0 = i * SCAN;
    route.sampleAt(route.wrapS(s0), a);
    route.sampleAt(route.wrapS(s0 + SCAN), b);
    // sin(h0 - h1) = cross(t0, t1): positive when the heading decreases, a right turn.
    rate[i] = Math.asin(Math.max(-1, Math.min(1, a.tx * b.tz - a.tz * b.tx))) / SCAN;
  }
  const smooth = rate.map((_, i) => (rate[(i + n - 1) % n] + rate[i] * 2 + rate[(i + 1) % n]) / 4);
  const corners: Corner[] = [];
  let i = 0;
  while (i < n) {
    if (Math.abs(smooth[i]) < MIN_TURN_RATE) { i++; continue; }
    const sign = smooth[i] > 0 ? 1 : -1;
    let j = i, angle = 0, apex = i;
    while (j < n && Math.sign(smooth[j]) === sign && Math.abs(smooth[j]) >= MIN_TURN_RATE * 0.6) {
      angle += Math.abs(smooth[j]) * SCAN;
      if (Math.abs(smooth[j]) > Math.abs(smooth[apex])) apex = j;
      j++;
    }
    if (angle >= MIN_CORNER_ANGLE) corners.push({ s0: i * SCAN, s1: j * SCAN, apex: apex * SCAN, sign: sign as 1 | -1, angle });
    i = Math.max(j, i + 1);
  }
  return corners;
}

/**
 * Plans the old marks of a route within `maxQuads`. Corners are visited in route order, each rolls
 * for a few braking stripe pairs and (the sharper ones) drift arcs; when the roll exceeds the budget the
 * lowest-priority stripes are dropped, so a long circuit is covered evenly, not just its first bends.
 */
export function planStreetSkids(route: SkidRoute, seed: number, maxQuads: number): SkidStripe[] {
  const rand = seededRandom(seed);
  const corners = findCorners(route);
  const sec = createSection();
  const out: { stripe: SkidStripe; priority: number }[] = [];
  const clearOfStart = (s: number) => {
    let d = Math.abs(route.wrapS(s) - route.startS);
    d = Math.min(d, route.length - d);
    return d > START_CLEAR;
  };

  /** A stripe from s a to s b along the road, its offset easing from lat0 to lat1. Null if it leaves the road. */
  const stripe = (sa: number, sb: number, lat0: number, lat1: number, halfWidth: number, alpha: number): SkidStripe | null => {
    const count = Math.max(2, Math.round((sb - sa) / STREET_SKID_STEP) + 1);
    const pts = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const u = k / (count - 1);
      const s = sa + (sb - sa) * u;
      if (!clearOfStart(s)) return null;
      route.sampleAt(route.wrapS(s), sec);
      if (sec.jump) return null;
      const lat = lat0 + (lat1 - lat0) * (u * u * (3 - 2 * u));
      const limit = (lat < 0 ? sec.leftWidth : sec.rightWidth) - EDGE_MARGIN - halfWidth;
      if (Math.abs(lat) > limit) return null;
      pts[k * 3] = sec.position.x + sec.right.x * lat;
      pts[k * 3 + 1] = sec.position.y + sec.right.y * lat;
      pts[k * 3 + 2] = sec.position.z + sec.right.z * lat;
    }
    return { points: pts, halfWidth, alpha };
  };

  for (const c of corners) {
    // Braking: one to three passes of stripe pairs ending near the corner entry, on the outside,
    // easing inward. Each pass has its own line, as if different cars had braked here.
    const passes = 1 + (rand() < 0.6 ? 1 : 0) + (rand() < 0.3 ? 1 : 0);
    for (let k = 0; k < passes; k++) {
      if (rand() > 0.85) continue;
      const len = 7 + rand() * 9;
      const end = c.s0 + 2 + rand() * 7;
      const outside = -c.sign; // a right turn is entered from the left
      const lat = outside * (0.4 + rand() * 2.8);
      const drift = c.sign * (0.2 + rand() * 1.1);
      const w = 0.1 + rand() * 0.04;
      const alpha = 0.4 + rand() * 0.45;
      const pri = rand();
      for (const side of [-1, 1]) {
        const st = stripe(end - len, end, lat + side * WHEEL_TRACK, lat + drift + side * WHEEL_TRACK, w, alpha);
        if (st) out.push({ stripe: st, priority: pri });
      }
    }
    // Apex: one or two drift arcs, from the entry side toward the outside of the exit.
    if (c.angle >= 0.9) {
      const arcs = 1 + (rand() < 0.7 ? 1 : 0);
      for (let k = 0; k < arcs; k++) {
        if (rand() > 0.85) continue;
        const from = c.apex - 5 - rand() * 4;
        const to = c.apex + 8 + rand() * 7;
        const inside = c.sign;
        const lat0 = inside * (0.8 + rand() * 1.8);
        const lat1 = -inside * (0.5 + rand() * 2.2);
        const w = 0.16 + rand() * 0.07;
        const alpha = 0.45 + rand() * 0.4;
        const pri = rand();
        for (const side of [-1, 1]) {
          const st = stripe(from, to, lat0 + side * WHEEL_TRACK, lat1 + side * WHEEL_TRACK, w, alpha);
          if (st) out.push({ stripe: st, priority: pri });
        }
      }
    }
  }

  out.sort((p, q) => q.priority - p.priority);
  const kept: SkidStripe[] = [];
  let quads = 0;
  for (const o of out) {
    const q = stripeQuads(o.stripe.points.length / 3);
    if (quads + q > maxQuads) continue;
    kept.push(o.stripe);
    quads += q;
  }
  return kept;
}
