// Shared world/air rules and legacy palette; per-car values live in cars.ts. Objects are mutable so the lil-gui panel can tweak
// them live; read values at the point of use, never copy them into module-level constants.

export const CAR = {
  gradeFactor: 1, // arcade gravity along the nose on slopes
  airYawRate: 1.2, // rad/s at full steer; velocity direction stays fixed
  landingMinAir: 0.15, // seconds: shorter hops need impact >= 3 m/s to emit landing
  gravity: 16, // m/s² in free flight
  crestStick: 4, // extra m/s² in the launch prediction
  coyoteTime: 0.05, // seconds without support before airborne turns on
  radius: 1.5, // legacy radius; shared capsule dimensions remain in carBody.ts
  airPitchFollow: 0.5, // visual nose follow of flight path in the air (clamped ±0.35 rad)
};

export const CAR_COLORS = [0x00f0ff, 0xff2bd6, 0xffd400, 0x39ff14, 0xff5a1f, 0x8a5cff];
