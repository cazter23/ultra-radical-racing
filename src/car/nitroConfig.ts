// Nitro tuning: drain, fills (drift and near-miss) and the boost itself.
// Objects are mutable so the lil-gui panel can tweak them live.

export const NITRO = {
  drainRate: 0.33, // full tank lasts ~3 s
  driftFill: 0.3, // per second at full slip + speed
  wallNearMissFill: 0.35,
  wallNearMissDist: 1.6, // m between car edge and wall
  carNearMissFill: 0.5,
  carNearMissDist: 4.5,
  carNearMissMaxDy: 2.5, // maximum vertical separation (m)
  minSpeedForFill: 28,
  speedMult: 1.35,
  extraAccel: 26,
};
