import type { CarStats } from './carStats';

/**
 * The wall response: how a car leaves a wall. Rapier finds the contact and stops the car at the
 * wall face (walls have no restitution or friction in Rapier); this sets the velocity it leaves
 * with, from the velocity it hit with, so the glance-off feel stays ours and is applied once.
 * Car-vs-car bumps are Rapier's (restitution `CAR_RESTITUTION`). No nitro or near-miss logic here.
 */

/** What the wall response reads and writes. */
export interface WallState {
  readonly stats: CarStats;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;
  wallImpact: number;
}

/**
 * Bounces and scrubs the car off a wall and nudges the nose back along it, so you glance off
 * instead of sticking. `nx, nz` is the contact normal (unit, XZ) from the car into the wall, and
 * `vx, vz` must still be the velocity the car hit with. Sets `wallImpact` if it was moving into the wall.
 */
export function wallResponse(c: WallState, nx: number, nz: number) {
  const vn = c.vx * nx + c.vz * nz;
  if (!(vn > 0)) return;
  const spd = Math.max(Math.hypot(c.vx, c.vz), 1);
  const impact = vn / spd; // sin of hit angle
  c.vx -= nx * vn * (1 + c.stats.wallBounce);
  c.vz -= nz * vn * (1 + c.stats.wallBounce);
  const scrub = 1 - c.stats.wallScrub * impact;
  c.vx *= scrub;
  c.vz *= scrub;
  c.wallImpact = vn;
  // Nudge the nose toward the wall's direction, whichever way along it the car is going.
  let tx = nz;
  let tz = -nx;
  if (c.vx * tx + c.vz * tz < 0) {
    tx = -tx;
    tz = -tz;
  }
  const target = Math.atan2(tx, tz);
  let d = target - c.heading;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  c.heading += d * Math.min(1, 0.6 * impact + 0.05);
  c.yawRate *= 0.5;
}
