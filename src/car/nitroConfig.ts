// Shared nitro refill rules. Per-car drain, boost and initial meter live in cars.ts.
// Objects are mutable so the lil-gui panel can tweak them live.

export const NITRO = {
  refillWhileBoosting: false, // earn between boosts; sensing/events still run during boost
  driftFill: 0.3, // per second at full slip + speed
  wallNearMissFill: 0.35,
  wallNearMissDist: 1.6, // m between car edge and wall
  carNearMissFill: 0.5,
  carNearMissDist: 4.5,
  carNearMissMaxDy: 2.5, // maximum vertical separation (m)
  minSpeedForFill: 28, // m/s along the nose for wall and car near-miss fills
  driftFillMinSpeed: 20, // m/s horizontal road speed for drift fill (hairpin drifts earn too)
};
