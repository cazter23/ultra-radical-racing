import type { GroundHit } from '../physics/groundIndex';

/** Vertical speed tangent to the support plane at the car's horizontal velocity. */
export function planeVy(support: GroundHit, vx: number, vz: number): number {
  return -(support.nx * vx + support.nz * vz) / support.ny;
}

/** Correct the ride height over one fixed step. Adding +0 canonicalizes signed zero. */
export function groundedVy(support: GroundHit, y: number, vx: number, vz: number, dt: number): number {
  return planeVy(support, vx, vz) + (support.y - y) / dt + 0;
}
