/**
 * Moves the car by its velocity. Kept as its own step because Rapier takes it over
 * in Phase 2 (the body integrates, and handling only sets the velocity).
 */
export function integrate(c: { x: number; z: number; vx: number; vz: number }, dt: number) {
  c.x += c.vx * dt;
  c.z += c.vz * dt;
}
