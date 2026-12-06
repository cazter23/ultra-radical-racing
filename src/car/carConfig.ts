// Car handling tuning, plus the car colours. Objects are mutable so the lil-gui panel can tweak
// them live; read values at the point of use, never copy them into module-level constants.

export const CAR = {
  gradeFactor: 1, // arcade gravity along the nose on slopes
  airYawRate: 1.2, // rad/s at full steer; velocity direction stays fixed
  landingMinAir: 0.15, // seconds: shorter hops need impact >= 3 m/s to emit landing
  gravity: 16, // m/s² in free flight
  crestStick: 4, // extra m/s² in the launch prediction
  coyoteTime: 0.05, // seconds without support before airborne turns on
  radius: 1.5, // collision circle
  maxSpeed: 70, // m/s (~250 km/h)
  accel: 34, // m/s² from standstill
  brake: 55,
  reverseMax: 14,
  drag: 0.12, // fraction of speed lost per second when coasting
  steerRateLow: 2.4, // rad/s yaw at low speed
  steerRateHigh: 1.15, // rad/s yaw at max speed (keeps turns wide)
  steerResponse: 18, // how quickly steering input ramps in (1/s)
  steerReturn: 30, // how quickly steering recentres on release (1/s)
  yawResponse: 30, // how quickly the car's rotation follows the steering (1/s)
  grip: 22, // how fast travel direction snaps to the nose (1/s) — high = planted
  handbrakeGrip: 1.1, // grip while Shift held (big drift)
  driftHoldGrip: 4, // grip while still sliding after Shift is released
  driftSteerBoost: 1.3, // extra yaw authority while drifting
  driftDrag: 0.05, // extra speed loss per second while sliding
  maxSlip: 0.6, // rad (~35°) — drift angle cap, prevents spin-outs
  slideScrub: 0.12, // speed loss per second per radian of slip
  handbrakeDrag: 0.12,
  driftSlipAngle: 0.16, // rad of slip before it counts as a drift
  wallBounce: 0.25,
  wallScrub: 0.25, // tangential speed lost on a head-on hit (scaled by impact angle)
  bodyRoll: 0.0012, // visual lean per (yaw rate × speed)
  bodyRollMax: 0.045, // rad (~2.6°)
  airPitchFollow: 0.5, // visual nose follow of flight path in the air (clamped ±0.35 rad)
};

export const CAR_COLORS = [0x00f0ff, 0xff2bd6, 0xffd400, 0x39ff14, 0xff5a1f, 0x8a5cff];
