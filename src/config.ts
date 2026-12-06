// All tuning lives here. Objects are mutable so the lil-gui panel can tweak them live.

export const TRACK = {
  halfWidth: 13, // road is 26 m wide
  wallHeight: 1.2,
  samples: 1600,
  minRadiusWarn: 80, // dev warning if any curve is tighter than this
  archSpacing: 160,
  startS: 130, // start line sits on the front straight; grid lines up behind it
};

export const CAR = {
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
};

export const NITRO = {
  drainRate: 0.33, // full tank lasts ~3 s
  driftFill: 0.3, // per second at full slip + speed
  wallNearMissFill: 0.35,
  wallNearMissDist: 1.6, // m between car edge and wall
  carNearMissFill: 0.5,
  carNearMissDist: 4.5,
  minSpeedForFill: 28,
  speedMult: 1.35,
  extraAccel: 26,
};

export const AI = {
  count: 5,
  lateralGrip: 42, // m/s² — how hard they'll corner
  lookAheadBase: 14,
  lookAheadPerSpeed: 0.5,
  steerGain: 2.6,
};

export const CAMERA = {
  distance: 7.2,
  distanceSpeedAdd: 1.6,
  height: 2.9,
  lookAhead: 7,
  posSharpness: 12, // how fast the camera swings round behind the car (1/s)
  lookSharpness: 20,
  baseFov: 68,
  speedFov: 14,
  nitroFov: 10,
  velocityBlend: 0.15, // how much drift angle shows in the camera direction
};

export const RENDER = {
  bloomStrength: 0.9,
  bloomRadius: 0.4,
  bloomThreshold: 0.55,
  bloomNitroAdd: 0.2,
  exposure: 1.0,
  fogDensity: 0.0024,
};

export const CAR_COLORS = [0x00f0ff, 0xff2bd6, 0xffd400, 0x39ff14, 0xff5a1f, 0x8a5cff];
