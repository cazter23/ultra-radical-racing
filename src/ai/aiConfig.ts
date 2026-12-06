// AI tuning. Objects are mutable so the lil-gui panel can tweak them live.

export const AI = {
  count: 5,
  lateralGrip: 42, // m/s² — reference cornering grip (autopilot & base for rivals)
  lookAheadBase: 14,
  lookAheadPerSpeed: 0.5,
  steerGain: 2.6,

  // Per-driver character (rivals only; player autopilot at skill=1 keeps reference behaviour)
  topSpeedSpread: 1.5, // straight-line speed cap reduction per unit (1 - skill)
  cornerSkillSpread: 1.6, // lateralGrip share loss per unit (1 - skill); e.g. 0.88 → 0.81× grip
  brakePointSpread: 2.2, // braking horizon increase per unit (1 - skill); lower skill brakes earlier
  traitJitter: 0.08, // per-driver seeded corner/brake personality spread (±fraction)

  // Overtaking & side-by-side clearance
  passLookAhead: 42, // m ahead to detect a slower car and pull out
  passClearance: 3.8, // m centre-to-centre offset for passing (> 2× CAR_HALF_WIDTH = 2.2 m)
  sideClearance: 3.4, // m minimum centre-to-centre separation kept from cars alongside
  passHysteresis: 2.2, // m extra room required on the other side before switching sides
  passHoldTime: 1.2, // s minimum time to hold a chosen passing side while valid
  laneChangeRate: 3.6, // 1/s lateral tracking rate while passing or giving room

  // Small mistakes (rivals only; strictly clamped away from walls)
  mistakeRate: 3.2, // average mistakes per minute per rival (0 disables)
  mistakeStrength: 1.0, // scales early-brake, mid-corner lift and wide-line magnitude

  // AI nitro (rivals only)
  nitroMinTank: 0.22, // minimum tank to start a boost
  nitroMinSpeed: 42, // m/s (~151 km/h) minimum speed to fire nitro
  nitroStraightAhead: 160, // m of low-curvature road required ahead
  nitroMaxCurvature: 0.0045, // max |curvature| (1/m) along the straight ahead
  nitroClearAhead: 26, // m clear ahead in our lane before boosting
};
