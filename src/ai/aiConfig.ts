// AI tuning. Objects are mutable so the lil-gui panel can tweak them live.

export const AI = {
  count: 5,
  lateralGrip: 42, // m/s² — reference cornering grip (autopilot & base for rivals)
  brakeDecelFraction: 0.6, // conservative share of the car's brake acceleration for bend planning
  brakeBuffer: 8, // m kept before the sampled corner for braking margin
  brakeReactionTime: 0.12, // s of extra braking margin at current speed
  lookAheadBase: 14,
  lookAheadPerSpeed: 0.5,
  steerGain: 2.6,

  // Road margin & tight-corner chord-cut protection (rivals)
  wallMargin: 3.0, // m kept from local road edges
  tightCornerCurv: 0.012, // 1/m — curvature above which inside-wall chord-cut margin kicks in
  tightCornerGain: 280, // m² — extra inside margin per unit curvature above tightCornerCurv
  tightCornerMarginMax: 3.8, // m — cap on extra inside-wall margin in tight hairpins
  tightCornerChordComp: 0.7, // fraction of tight-corner margin subtracted from neighbour offsets for chord-cut

  // Per-driver character (rivals only; player autopilot at skill=1 keeps reference behaviour)
  topSpeedBase: 0.915, // straight-line cap share; racers still use ordinary thrust and drag
  topSpeedSpread: 0.95, // straight-line cap loss per unit skill below top rival
  speedJitter: 0.038, // straight-line speed contrast (±fraction of car.stats.maxSpeed, traded against cornering)
  cornerSkillSpread: 1.15, // lateralGrip share loss per unit (1 - skill)
  brakePointSpread: 2.0, // planning horizon increase per unit (1 - skill)
  traitJitter: 0.095, // cornering/braking personality contrast (±fraction, opposite to speedJitter)

  // Overtaking, side-by-side clearance & hysteresis
  passLookAhead: 42, // m ahead to detect a slower car and pull out
  passRoomAhead: 64, // m ahead sampled for road-width room checks so passes don't enter narrows
  passClearance: 3.8, // m centre-to-centre offset for passing (> 2× CAR_HALF_WIDTH = 2.2 m)
  passMinGap: 0.6, // m minimum extra gap beyond 2× CAR_HALF_WIDTH before a committed side counts as closed
  sideClearance: 3.5, // m minimum centre-to-centre separation kept from cars alongside
  sideHysteresis: 0.8, // m lateral crossover required before flipping which side of a neighbour we hold
  yieldTieDistance: 0.5, // m longitudinal deadband for stable entrant-order right of way
  alongsideBehind: 3.6, // m behind car centre counted as alongside (capsule length = 3.0 m)
  alongsideAhead: 4.4, // m ahead of car centre counted as alongside (excludes blockers further ahead)
  passHysteresis: 2.2, // m extra room required on the other side before switching sides
  passCrossGap: 15, // m: closer than this, never commit to the blocker's far side (no cutting across it)
  passReopenDelay: 0.6, // s to wait after a committed side closes before committing to any side again
  passHoldTime: 1.2, // s minimum time to hold a chosen passing side while it stays open
  laneChangeRate: 3.6, // 1/s lateral tracking rate while passing or giving room
  followGap: 6.5, // m centre-to-centre safe following gap when unable to pass (> 3.0 m capsule length)
  yieldRange: 19.0, // m distance at which a blocked rival starts matching the car ahead
  brakeMargin: 4.0, // m/s over corner target before brakes engage
  yieldBrakeMargin: 0.8, // m/s over yield cap before brakes engage
  brakeRamp: 10.0, // m/s excess speed for full brake

  // Small mistakes (rivals only; strictly clamped away from walls)
  mistakeRate: 3.8, // average mistakes per minute per rival (0 disables)
  mistakeStrength: 1.0, // scales early-brake, mid-corner lift and wide-line magnitude
  wideLineMaxCurv: 0.016, // 1/m — skip wide-line offsets on tighter bends than this
  wideLineWallBuffer: 1.2, // m extra margin inside wallMargin for wide-line mistakes
  wideLineOffset: 2.5, // m base outward nudge during a wide-line mistake

  // AI nitro (rivals only)
  nitroMinTank: 0.22, // minimum tank to start a boost
  nitroMinSpeed: 42, // m/s (~151 km/h) minimum speed to fire nitro
  nitroStraightAhead: 160, // m of low-curvature road required ahead
  nitroMaxCurvature: 0.0045, // max |curvature| (1/m) along the straight ahead
  nitroClearAhead: 26, // m clear ahead in our lane before boosting
  nitroBurstMax: 0.95, // s max continuous boost burst so rivals spread nitro across laps
  nitroCooldown: 3.5, // s minimum gap between rival nitro bursts
  nitroInitialDelayMax: 30, // s cap on seeded initial readiness delay
};

// Opt-in pace for authored circuits; all values are live planning controls, not physical bonuses.
export const COMPETITIVE_AI = {
  lateralGrip: 124,
  cornerBudgetMax: 128, // planning ceiling, including positive DDA
  sustainedCornerBudget: 92, // long turns must remain within ordinary steering authority
  sustainedTurnAngle: 2, // radians of continuous same-radius turn
  lookAheadPerSpeed: 0.56,
  steerGain: 3.1,
  wallMargin: 2.8,
  closeRacingRange: 6.8, // m: give extra steering room during close encounters
  closeRacingBudget: 98,
  closeSustainedBudget: 80,
  closeWallMargin: 3,
  closeLookAheadPerSpeed: 0.46,
  closeSteerGain: 2.6,
  closeYawReserve: 1.04, // cap wide-line yaw reserve when side-by-side in a bend
  brakeDecelFraction: 0.8,
  brakeBuffer: 5.5,
  brakeMarginScale: 0.55,
  apexCommitment: 0.78,
  driftCommitment: 1, // scales turn selection and pulse length
  nitroCommitment: 1, // scales burst length and inversely scales the minimum window
  pursuitResponseScale: 1, // time to reach the same bounded pressure
  cornerYawReserve: 1.045, // yaw budget including the wider line available off the centreline
  wallPreviewTime: 0.35, // s of lateral motion to reserve ahead of the wall
  shortBendYawScale: 1.24, // extra allowance for transient yaw in a short bend
  traitSpread: 0.75,
  catchupScale: 1,
  sideClearance: 4,
  passClearance: 4.2,
  mergeLookAhead: 85, // m before a branch rejoins, where drivers can adjust arrival time
  mergeClearTime: 0.34, // s of separation at entry to the rejoin
  jumpRacerClearAhead: 100, // m: do not boost into a landing encounter, even from another lane
  landingLaneHold: 0.35, // s to keep the chosen approach lane after touchdown
  topSpeedBase: 0.99,
  topSpeedSpread: 0.22,
  cornerSkillSpread: 0.24,
  brakePointSpread: 0.8,
  mistakeRate: 0.15,
  nitroMinTank: 0.04,
  nitroMinSpeed: 31,
  nitroPlanAhead: 340, // m scanned for a usable boost followed by safe braking
  nitroMinWindow: 0.4, // s of useful boost required to start
  nitroExitCurvature: 0.020, // 1/m, only on bends that open over the next few samples
  nitroBurstMax: 2.25,
  nitroAttackRange: 100,
  nitroDefendRange: 45,
  nitroTacticalBurstBonus: 0.75,
  nitroCooldown: 1,
  nitroInitialDelayMax: 5,
  pursuitStartGap: 35, // m to the next unfinished racer ahead, using confirmed race progress
  pursuitFullGap: 180,
  pursuitResponseTime: 3, // s to move from zero to full pressure (and back)
  pursuitMistakeReduction: 0.65, // fewer deliberate mistakes, never extra grip/thrust/fuel
  pursuitCooldownReduction: 0.5,
  // Car-aware cornering capability scaling (B1; competitive rivals only)
  gripScaleMin: 0.72,
  gripScaleMax: 1.03,
  lowGripThreshold: 21, // stats.grip below this gets extra outside-wall buffer on sharp bends
  lowGripCurv: 0.022, // 1/m (R < 45 m)
  lowGripOutsideBuffer: 0.55, // m extra outside-wall margin
  // Bounded corner-entry handbrake drift
  driftMinCurv: 0.022, // 1/m (R <= 45 m)
  driftMinSpeed: 28, // m/s
  driftEntryBudget: 86, // m/s², avoids breaking traction at high entry speeds
  driftMaxAngle: 0.42, // rad slip ceiling
  driftTargetSlip: 0.31, // rad slip to release initiation pulse
  driftHoldMax: 0.52, // s max continuous handbrake pulse
  driftCooldown: 1.0, // s minimum gap between drift pulses
  driftMinHeadingErr: 0.14, // rad heading error into corner required to trigger
  driftWallClearance: 3.4, // m minimum distance to either road edge
};

export type RaceDifficulty = 'easy' | 'normal' | 'hard';
export type PacePreset = Pick<typeof COMPETITIVE_AI,
  'lateralGrip' | 'cornerBudgetMax' | 'sustainedCornerBudget' | 'topSpeedBase'
  | 'topSpeedSpread' | 'cornerSkillSpread' | 'mistakeRate' | 'lookAheadPerSpeed'
  | 'steerGain' | 'wallMargin' | 'closeRacingBudget' | 'closeSustainedBudget'
  | 'brakeDecelFraction' | 'brakeBuffer' | 'apexCommitment' | 'driftCommitment'
  | 'nitroCommitment' | 'pursuitResponseScale' | 'cornerYawReserve' | 'traitSpread' | 'catchupScale'>;
/** Per-race selection; keep live references so simultaneous worlds never mutate each other's pace. */
export const COMPETITIVE_PACES: Record<RaceDifficulty, PacePreset> = {
  easy: {
    lateralGrip: 102, cornerBudgetMax: 106, sustainedCornerBudget: 80,
    closeRacingBudget: 82, closeSustainedBudget: 70,
    topSpeedBase: 0.965, topSpeedSpread: 0.42, cornerSkillSpread: 0.45,
    mistakeRate: 0.9, lookAheadPerSpeed: 0.55, steerGain: 2.8, wallMargin: 3.1,
    brakeDecelFraction: 0.68, brakeBuffer: 7, apexCommitment: 0.45,
    driftCommitment: 0.9, nitroCommitment: 0.8, pursuitResponseScale: 1.25,
    cornerYawReserve: 0.99,
    traitSpread: 1, catchupScale: 0.9,
  },
  normal: COMPETITIVE_AI,
  hard: {
    lateralGrip: 142, cornerBudgetMax: 146, sustainedCornerBudget: 109,
    closeRacingBudget: 112, closeSustainedBudget: 88,
    topSpeedBase: 1.0, topSpeedSpread: 0.08, cornerSkillSpread: 0.10,
    mistakeRate: 0, lookAheadPerSpeed: 0.56, steerGain: 3.35, wallMargin: 2.55,
    brakeDecelFraction: 0.90, brakeBuffer: 4.2, apexCommitment: 1,
    driftCommitment: 1.12, nitroCommitment: 1.20, pursuitResponseScale: 0.65,
    cornerYawReserve: 1.075,
    traitSpread: 0.42, catchupScale: 2.35,
  },
};

/** Bounded, opt-in race catch-up; independent from tactical pursuit. */
export const CATCHUP = {
  enabled: true, strength: 0.4, startGap: 60, fullGap: 240,
  riseSeconds: 4, fallSeconds: 2, speedBonus: 0.08, accelBonus: 0.20,
  minSpeed: 20,
};

/** In-race pace learning; shared physical assistance still has a single upper budget. */
export const DDA = {
  enabled: true, strength: 1, speedBonus: 0.03, accelBonus: 0.06, cornerBudgetBonus: 3,
  deadband: 0.02, fullDifference: 0.08, riseRate: 0.05, fallRate: 0.025,
  closeGap: 60, finishFraction: 0.25, impactThreshold: 3,
};
