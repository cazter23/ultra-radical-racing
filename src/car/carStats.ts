// Node-safe, mutable per-car handling and boost values. Read stats at the point of use.
// World/air rules remain in carConfig; nitro refill rules remain in nitroConfig (0013).
export interface CarStats {
  maxSpeed: number;
  accel: number;
  brake: number;
  reverseMax: number;
  drag: number;
  steerRateLow: number;
  steerRateHigh: number;
  steerResponse: number;
  steerReturn: number;
  yawResponse: number;
  driftSteerResponse: number;
  driftSteerReturn: number;
  driftYawResponse: number;
  grip: number;
  handbrakeGrip: number;
  driftHoldGrip: number;
  driftSteerBoost: number;
  driftDrag: number;
  maxSlip: number;
  slideScrub: number;
  handbrakeDrag: number;
  driftSlipAngle: number;
  wallBounce: number;
  wallScrub: number;
  bodyRoll: number;
  bodyRollMax: number;
  drainRate: number;
  speedMult: number;
  extraAccel: number;
  startingNitro: number;
}
