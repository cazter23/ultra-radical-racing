import { CAR } from './carConfig';
import { CAR_RADIUS, wallLimit } from './carBody';
import type { Track, TrackProjection } from '../track/Track';

/**
 * Collision response: walls and car-vs-car. This is the part Rapier replaces in
 * Phase 2. No nitro and no near-miss logic in here (that's `nitro` + `proximity`).
 */

/** What the wall response reads and writes. `proj` must already hold this step's projection. */
export interface WallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;
  wallImpact: number;
  proj: TrackProjection;
}

/**
 * Pushes the car back inside the walls, bounces and scrubs it, and nudges the
 * nose back along the track. Keeps `proj.lateral` in step with the push-out.
 * Returns true if the car touched a wall this step.
 */
export function collideWalls(c: WallState, track: Track): boolean {
  const p = c.proj;
  const limit = wallLimit(track);
  const absLat = Math.abs(p.lateral);
  if (!(absLat > limit)) return false;

  const side = Math.sign(p.lateral);
  const nx = -p.tz * side; // outward normal
  const nz = p.tx * side;
  const pen = absLat - limit;
  c.x -= nx * pen;
  c.z -= nz * pen;
  p.lateral -= side * pen;
  const vn = c.vx * nx + c.vz * nz;
  if (vn > 0) {
    const spd = Math.max(Math.hypot(c.vx, c.vz), 1);
    const impact = vn / spd; // sin of hit angle
    c.vx -= nx * vn * (1 + CAR.wallBounce);
    c.vz -= nz * vn * (1 + CAR.wallBounce);
    const scrub = 1 - CAR.wallScrub * impact;
    c.vx *= scrub;
    c.vz *= scrub;
    c.wallImpact = vn;
    // Nudge the nose back along the track so you glance off instead of sticking.
    const dir = c.vx * p.tx + c.vz * p.tz >= 0 ? 1 : -1;
    const target = Math.atan2(p.tx * dir, p.tz * dir);
    let d = target - c.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.heading += d * Math.min(1, 0.6 * impact + 0.05);
    c.yawRate *= 0.5;
  }
  return true;
}

/** What the car-vs-car bump reads and writes. */
export interface BumpState {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/**
 * Circle-vs-circle bump between two cars (unit mass, restitution 0.3). Pushes a
 * bump that exchanged momentum onto `contacts`. Returns true if the cars overlap.
 */
export function bumpCars<T extends BumpState>(a: T, b: T, contacts: { a: T; b: T; impulse: number }[]): boolean {
  const R = CAR_RADIUS;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.sqrt(dx * dx + dz * dz) || 0.001;
  if (!(d < R * 2)) return false;
  const nx = dx / d;
  const nz = dz / d;
  const pen = (R * 2 - d) / 2;
  a.x -= nx * pen;
  a.z -= nz * pen;
  b.x += nx * pen;
  b.z += nz * pen;
  const vrel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vrel < 0) {
    const jImp = (-(1 + 0.3) * vrel) / 2;
    a.vx -= nx * jImp;
    a.vz -= nz * jImp;
    b.vx += nx * jImp;
    b.vz += nz * jImp;
    contacts.push({ a, b, impulse: jImp });
  }
  return true;
}
