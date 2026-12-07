// Traffic tuning: cruise speeds, IDM car-following, pool/spawning density and fixed
// simulation-side visibility bounds (decision 0012, amended).
// Objects are mutable so dev tools can tweak them later; read values at the point of use,
// never copy them into module-level constants. Node-safe; never reads CAMERA.

export const TRAFFIC = {
  // --- Feature switch (OFF by default until T3 rival avoidance ships; ?traffic turns it on) ---
  enabled: false,

  // --- Cruise speed & lane following (0012 §2) -----------------------------------
  cruiseSpeedMin: 14, // m/s
  cruiseSpeedMax: 22, // m/s
  lookAheadBase: 6, // m minimum pure-pursuit look-ahead along lane centre
  lookAheadPerSpeed: 0.35, // s extra look-ahead per m/s of speed
  steerGain: 2.6, // rad^-1 pure-pursuit steering gain
  cornerLateralGrip: 8, // m/s² comfortable civilian cornering acceleration
  curvatureHorizonBase: 20, // m minimum upcoming bend scan horizon
  curvatureHorizonPerSpeed: 1.0, // s extra bend scan horizon per m/s
  curvatureSampleStep: 4, // m spacing between curvature samples ahead

  // --- IDM car-following model (0012 §2) -----------------------------------------
  idmAccel: 2, // m/s² comfortable acceleration (a)
  idmComfortDecel: 4, // m/s² comfortable deceleration (b)
  idmMinGap: 3, // m minimum bumper-to-bumper gap at standstill (s0)
  idmTimeHeadway: 1.2, // s desired time headway (T)
  idmMaxBrake: 8, // m/s² maximum braking deceleration
  idmGapFloor: 0.1, // m floor on bumper gap in (g* / max(g, floor))²
  idmAccelExp: 4, // exponent δ in 1 - (v / vTarget)^δ

  // --- Longitudinal pedal inversion (matched to car/handling.ts) -----------------
  coastDragExtra: 0.15, // 1/s extra drag in handling.longitudinal when throttle === 0
  overspeedBleedRate: 1.2, // 1/s speed bleed in handling.longitudinal when fwd > vmax
  stopBrakeSpeed: 0.55, // m/s; below this, hold brake = 0 so handling.ts (> 0.5) never reverses
  stopSpeed: 0.05, // m/s; below this with non-positive accel, hold zero input

  // --- Vehicle footprint (0012 §1, matching 0009 capsule) ------------------------
  vehicleLength: 3.0, // m capsule length tip to tip (2 × 1.5 m)
  vehicleHalfWidth: 1.1, // m capsule radius (half-width)

  // --- Pool, density & spawn window (0012 §3) ------------------------------------
  laneMetresPerCar: 65, // m of eligible lane per civilian, rounded down
  maxActive: 20, // cap on active civilian slots (including wrecks)
  windowAhead: 350, // m ahead of player along the route
  windowBehind: 150, // m behind player along the route
  spawnCandidatesPerCheck: 4, // candidates tried per spawn check tick
  spawnCheckIntervalTicks: 12, // fixed ticks between spawn checks
  initialSpawnAttemptsPerSlot: 12, // bounded attempts per target slot in seedInitial

  // --- Spawn clearance & roadblock prevention (0012 §3) --------------------------
  spawnOverlapMargin: 0.5, // m extra physical clearance beyond capsule contact
  laneOverlapMargin: 0.3, // m extra lateral tolerance for lane-overlap tests
  spawnSideBySideWindow: 10, // m ±longitudinal band checked for full-width roadblocks
  externalTimeHeadway: 0.8, // s conservative reaction/headway for external racers behind a spawn
  externalBrakeDecel: 15, // m/s² conservative racer braking decel for spawn-gap checks
  forwardSpawnWeight: 0.7, // share of spawn candidates aimed at the forward hidden band

  // --- Fixed simulation-side visibility bounds (0012 §3, amended) ----------------
  // Covers the chase camera's widest default framing (including nitro FOV/lag) with margin.
  // Never read from CAMERA so live camera edits cannot alter simulation replays.
  visHalfAngle: (75 * Math.PI) / 180, // rad (~75°) horizontal view cone half-angle
  visEyeBack: 14, // m conservative camera eye offset behind the player
  visEyeUp: 3.5, // m conservative camera eye offset above the player
  visFadeDistance: 250, // m distance at which traffic fade-in/out completes
  visDrawDistance: 270, // m fade distance + margin for camera offset, lag and one tick of motion
  visNearRadius: 20, // m conservative near-player exclusion radius (always treated as visible)

  // --- Crashes & wrecks (0012 §1, §5) --------------------------------------------
  wreckImpulseThreshold: 2, // m/s (unit mass) vehicle impulse or barrier inward speed to start wreck
  wreckLinearDrag: 1.5, // 1/s ground drag applied once per fixed step while a wreck is supported
  wreckAngularDamping: 3.0, // 1/s angular damping applied once per fixed step while supported
  wreckSleepLinearSpeed: 0.3, // m/s below which the wreck sleep timer accumulates
  wreckSleepAngularSpeed: 0.15, // rad/s below which the wreck sleep timer accumulates
  wreckSleepDelay: 0.5, // s below both thresholds before zeroing residual motion and sleeping
  racerYawInertia: 0.75, // unit-mass·m² effective yaw inertia dividing signed (r × J).y on a racer (T2 tuned from 1.0)
  racerYawKickMax: 3.5, // rad/s clamp on the sum of new traffic yaw kicks per racer per step (T2 tuned from 2.0)

  // --- 3D NetworkRoutes: grades, decks and jumps (0012 §7, T5) -------------------
  // Civilians never jump on purpose: over any crest (flagged jump or not) they hold the AI's
  // crest cap √(margin · a_L / κ) so they stay grounded and in lane. The launch probe still runs
  // on marked jumps and launch-capable crests, so a pushed civilian or a wreck flies and lands.
  crestSpeedMargin: 0.9, // fraction of the 0011 launch threshold a_L (same margin as AIDriver.crestSpeed)
  crestHorizon: 60, // m of route ahead scanned for the crest cap (precomputed per metre at setup)
  launchZoneMargin: 12, // m added before/after each launch zone (> τ·v_max look-ahead plus a slide)
  jumpSpawnApronBefore: 30, // m before a flagged jump range where spawning is forbidden
  jumpLandingApron: 120, // m after a flagged jump range kept spawn-free (covers a nitro-speed landing)
  wreckClassifiedLateral: 8, // m |lateral| within which a wreck is on the classified road (else full launch path)

  // --- Deterministic seeding -----------------------------------------------------
  defaultSeed: 0x54524146, // default u32 traffic seed ('TRAF')
};
