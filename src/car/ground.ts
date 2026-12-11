import type { GroundHit, PhysicsWorld } from '../physics/PhysicsWorld';
import { LAND_EPS, LAUNCH_LOOKAHEAD, PROBE_LIFT } from './carBody';
import { CAR } from './carConfig';

interface GroundState {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  grounded: boolean; airborne: boolean; airTime: number; landImpact: number; landedAirTime: number;
  support: GroundHit; supportMisses: number; lookAheadMisses: number;
  /** False skips the launch look-ahead (civilians off marked crests, 0012 §7). Undefined = probe. */
  launchProbe?: boolean;
}

/** Vertical speed tangent to the support plane at the car's horizontal velocity. */
export function planeVy(support: GroundHit, vx: number, vz: number): number {
  return -(support.nx * vx + support.nz * vz) / support.ny;
}

/** Correct the ride height over one fixed step. Adding +0 canonicalizes signed zero. */
function groundedVy(support: GroundHit, y: number, vx: number, vz: number, dt: number): number {
  return planeVy(support, vx, vz) + (support.y - y) / dt + 0;
}

/** Keep roundoff in Rapier's f32 substeps on the upper side of the touchdown surface. */
function touchdownBodyVy(y: number, surface: number, vy: number, dt: number, physics: PhysicsWorld) {
  if (vy === 0) return 0;
  const steps = physics.world.numSolverIterations;
  const displacement = Math.fround(Math.fround(vy) * Math.fround(Math.fround(dt) / steps));
  let end = y;
  for (let i = 0; i < steps; i++) end = Math.fround(end + displacement);
  if (end >= surface) return vy;
  const roundoff = 2 ** -23 * (Math.abs(y - surface) + steps * Math.max(Math.abs(y), Math.abs(surface)));
  const corrected = vy + roundoff / dt;
  return vy < 0 ? Math.min(0, corrected) : corrected;
}

/** Set the f64 controller velocity and return the vertical command for the Rapier step. */
export function driveGround(c: GroundState, physics: PhysicsWorld, hit: GroundHit, dt: number) {
  c.landImpact = 0;
  c.landedAirTime = 0;
  if (c.grounded) {
    c.vy = groundedVy(c.support, c.y, c.vx, c.vz, dt);
    if (c.vy < 0 && c.support.nx === 0 && c.support.nz === 0) {
      return touchdownBodyVy(c.y, c.support.y, c.vy, dt, physics);
    }
    return c.vy;
  }
  c.vy -= CAR.gravity * (c.vy <= 0 ? CAR.fallGravityMultiplier : 1) * dt;
  const dy = c.vy * dt;
  const top = c.y + PROBE_LIFT;
  const range = PROBE_LIFT + Math.max(0, -dy) + LAND_EPS;
  // Test the surface under the car. A departing uphill car can still be above the
  // ramp for several steps before it clears the lip.
  if (!physics.groundBelow(c.x, top, c.z, range, hit) || c.y + dy > hit.y) return c.vy;
  // The target height belongs to the touchdown footprint, especially on a downslope.
  if (physics.groundBelow(c.x + c.vx * dt, top, c.z + c.vz * dt, range, hit) && c.y + dy <= hit.y) {
    c.landImpact = Math.max(0, -(c.vx * hit.nx + c.vy * hit.ny + c.vz * hit.nz));
    c.vy = (hit.y - c.y) / dt;
    return touchdownBodyVy(c.y, hit.y, c.vy, dt, physics);
  }
  return c.vy;
}

/** Read support at the new pose and look for a road falling away ahead of the car. */
export function updateSupport(c: GroundState, physics: PhysicsWorld, ahead: GroundHit, dt: number) {
  const supported = physics.groundBelow(c.x, c.y + PROBE_LIFT, c.z, PROBE_LIFT + 0.25, c.support);
  if (!supported) c.supportMisses++;
  const t = LAUNCH_LOOKAHEAD;
  const atSurface = supported && Math.abs(c.y - c.support.y) <= LAND_EPS;
  // A landing clamp can correct upward after a missed seam. That one-step correction
  // is consumed at touchdown; the outgoing road tangent determines the look-ahead.
  // A grounded command describes the preceding step's plane. At a sharp crest it
  // overstates the outgoing tangent by ~kappa*v^2*dt/2 and can defeat the AI margin.
  // Predict from the refreshed support tangent, but retain the actual vy at takeoff.
  let leaving = false;
  if (c.launchProbe !== false) {
    const probeVy = atSurface && (c.grounded || c.landImpact > 0) ? planeVy(c.support, c.vx, c.vz) : c.vy;
    const predictedY = c.y + probeVy * t - 0.5 * (CAR.gravity + CAR.crestStick) * t * t;
    const aheadHit = physics.groundBelow(c.x + c.vx * t, predictedY + PROBE_LIFT,
      c.z + c.vz * t, PROBE_LIFT + 0.5, ahead);
    if (!aheadHit) c.lookAheadMisses++;
    leaving = !aheadHit || predictedY - ahead.y > LAND_EPS;
  }
  c.grounded = supported && !leaving && (c.grounded || atSurface);
  if (c.grounded && c.airTime > 0 && c.landImpact === 0) {
    c.landImpact = Math.max(0, -(c.vx * c.support.nx + c.vy * c.support.ny + c.vz * c.support.nz));
  }
  if (c.grounded) {
    c.landedAirTime = c.airTime;
    c.airTime = 0;
    c.airborne = false;
  } else {
    c.landImpact = 0;
    c.airTime += dt;
    // Six 1/120 s additions round one ULP below 0.05 s.
    c.airborne = c.airTime >= CAR.coyoteTime * (1 - Number.EPSILON);
  }
}
