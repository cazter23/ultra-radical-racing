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
  yieldBrakeMargin: 0.8, // m/s over traffic yield cap before brakes engage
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

  // Traffic & wreck avoidance (read only when world.traffic is active; traffic-off path untouched)
  oncomingReturnTime: 1.6, // s reserved to clear an opposing lane before a meeting
  trafficBrakeDecel: 34, // m/s² conservative decel used for closing-speed sight distance & braking
  trafficSightTime: 0.75, // s lead time × closing speed for early lane changes around traffic/wrecks
  trafficMaxLookAhead: 145, // m max forward sight distance for stopped wrecks at top/nitro speed
  trafficNitroClearAhead: 75, // m clear ahead of civilians/wrecks before starting/holding AI nitro
  trafficTightWallMargin: 2.0, // m fallback wall margin only when normal margin leaves no passing room
  trafficTightPassGap: 0.55, // m minimum extra body-to-body gap in narrow-street squeeze fallback
  trafficFunnelStoppedSpeed: 2, // m/s; on network routes a traffic obstacle this slow (or wrecked) is passed at a crawl, never yielded behind in a narrow funnel (T5)
};

// Opt-in pace for authored circuits; all values are live planning controls, not physical bonuses.
export const COMPETITIVE_AI = {
  lateralGrip: 110,
  cornerBudgetMax: 113, // planning ceiling, including positive DDA
  sustainedCornerBudget: 83, // long turns must remain within ordinary steering authority
  sustainedTurnAngle: 2, // radians of continuous same-radius turn
  lookAheadPerSpeed: 0.55,
  steerGain: 2.8,
  wallMargin: 3.6,
  closeRacingRange: 10, // m: retain the proven lower targets during close encounters
  closeRacingBudget: 82,
  closeSustainedBudget: 70, // leave steering room for a neighbour throughout a long turn
  sideClearance: 4,
  passClearance: 4.2,
  jumpRacerClearAhead: 100, // m: do not boost into a landing encounter, even from another lane
  topSpeedBase: 0.975,
  topSpeedSpread: 0.35,
  cornerSkillSpread: 0.4,
  brakePointSpread: 0.8,
  mistakeRate: 0.3,
  nitroMinTank: 0.04,
  nitroMinSpeed: 34,
  nitroPlanAhead: 340, // m scanned for a usable boost followed by safe braking
  nitroMinWindow: 0.4, // s of useful boost required to start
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
};

export type RaceDifficulty = 'easy' | 'normal' | 'hard';
type PacePreset = Pick<typeof COMPETITIVE_AI,
  'lateralGrip' | 'cornerBudgetMax' | 'sustainedCornerBudget' | 'topSpeedBase'
  | 'topSpeedSpread' | 'cornerSkillSpread' | 'mistakeRate' | 'lookAheadPerSpeed'
  | 'steerGain' | 'wallMargin' | 'closeRacingBudget' | 'closeSustainedBudget'>;
/** Per-race selection; keep live references so simultaneous worlds never mutate each other's pace. */
export const COMPETITIVE_PACES: Record<RaceDifficulty, PacePreset> = {
  easy: {
    lateralGrip: 82, cornerBudgetMax: 85, sustainedCornerBudget: 76,
    closeRacingBudget: 82, closeSustainedBudget: 70,
    topSpeedBase: 0.93, topSpeedSpread: 0.55, cornerSkillSpread: 0.60,
    mistakeRate: 1.75, lookAheadPerSpeed: 0.5, steerGain: 2.6, wallMargin: 3,
  },
  normal: COMPETITIVE_AI,
  hard: {
    lateralGrip: 129, cornerBudgetMax: 131.5, sustainedCornerBudget: 83,
    closeRacingBudget: 83, closeSustainedBudget: 71,
    topSpeedBase: 1.0, topSpeedSpread: 0.14, cornerSkillSpread: 0.16,
    mistakeRate: 0, lookAheadPerSpeed: 0.55, steerGain: 2.8, wallMargin: 4.0,
  },
};

/** Bounded, opt-in race catch-up; independent from tactical pursuit. */
export const CATCHUP = {
  enabled: true, strength: 0.35, startGap: 60, fullGap: 240,
  riseSeconds: 4, fallSeconds: 2, speedBonus: 0.08, accelBonus: 0.20,
  minSpeed: 20,
};

/** In-race pace learning; shared physical assistance still has a single upper budget. */
export const DDA = {
  enabled: true, strength: 1, speedBonus: 0.03, accelBonus: 0.06, cornerBudgetBonus: 3,
  deadband: 0.02, fullDifference: 0.08, riseRate: 0.05, fallRate: 0.025,
  closeGap: 60, finishFraction: 0.25, impactThreshold: 3,
};
