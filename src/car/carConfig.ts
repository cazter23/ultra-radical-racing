// Shared world/air rules and legacy palette; per-car values live in cars.ts. Objects are mutable so the lil-gui panel can tweak
// them live; read values at the point of use, never copy them into module-level constants.

export const CAR = {
  gradeFactor: 1, // arcade gravity along the nose on slopes
  airYawRate: 1.2, // rad/s at full steer; velocity direction stays fixed
  landingMinAir: 0.15, // seconds: shorter hops need impact >= 3 m/s to emit landing
  gravity: 16, // m/s² in free flight
  fallGravityMultiplier: 1.2, // stronger arcade descent after the apex; takeoff prediction stays unchanged
  crestStick: 4, // extra m/s² in the launch prediction
  coyoteTime: 0.05, // seconds without support before airborne turns on
  radius: 1.5, // legacy radius; shared capsule dimensions remain in carBody.ts
  airPitchFollow: 0.8, // visual nose follow of flight path in the air (clamped ±0.35 rad)
  landingSpringFrequency: 22, // rad/s; cosmetic chassis motion relative to the wheels
  landingSpringDamping: 0.8, // damping ratio, below 1 for a small rebound
  landingImpulseScale: 0.35,
  landingImpulseMax: 4, // m/s cosmetic spring velocity
  landingImpactMin: 3, // m/s: ignore soft touchdowns
  landingCompressionMax: 0.1, // m
  landingReboundMax: 0.025, // m
};

export const CAR_COLORS = [0x00f0ff, 0xff2bd6, 0xffd400, 0x39ff14, 0xff5a1f, 0x8a5cff];
