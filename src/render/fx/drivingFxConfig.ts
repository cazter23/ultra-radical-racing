// Driving feedback effects: tyre smoke, skid marks, sparks, landing dust and drift body language.
// Visual only: nothing here feeds back into the simulation. Objects are mutable so the lil-gui
// panel can tweak them live; read values at the point of use. Node-safe (no Three.js / DOM).
// Pool sizes are read when a race is built; ?gfx=low halves them.

export const DRIVING_FX = {
  enabled: true, // master switch for smoke, skids, sparks and dust (body lean has its own values)
  spawnRange: 160, // m from the camera beyond which cars spawn no new effects

  // Tyre smoke from the rear wheels while sliding or braking hard
  smokePool: 700,
  smokeRate: 34, // puffs per second per rear wheel at full intensity
  smokeLife: 1.7, // s
  smokeSizeStart: 0.55, // m
  smokeSizeEnd: 4.2, // m
  smokeOpacity: 0.42,
  smokeBrightness: 0.82, // linear grey; stays well below the bloom threshold
  smokeCarry: 0.22, // share of the car's velocity a puff keeps
  smokeRise: 1.1, // m/s upward drift
  smokeSpread: 1.4, // m/s random spread
  smokeMinSlip: 0.1, // rad of slip where smoke starts
  smokeFullSlip: 0.45, // rad of slip for full smoke
  smokeMinSpeed: 8, // m/s

  // Skid marks under the rear wheels (drifts and hard braking)
  skidPool: 1800, // quads in the ring buffer
  skidWidth: 0.34, // m
  skidStep: 0.45, // m between mark points
  skidOpacity: 0.8,
  skidLife: 24, // s before a mark has faded out
  skidLift: 0.025, // m above the road surface
  brakeAccel: 38, // m/s² of deceleration that counts as hard braking (marks + light smoke)

  // Sparks: wall hits, continuous scrapes, car contact, hard landings
  sparkPool: 500,
  sparkHitCount: 26, // sparks per wallHit at 20 m/s impact
  sparkScrapeRate: 3.2, // sparks per second per m/s of speed while scraping
  sparkCarHitCount: 20, // sparks per carHit at 10 m/s impulse
  sparkLife: 0.45, // s
  sparkSize: 0.07, // m half-width
  sparkStretch: 0.045, // s of motion stretch (streak length = speed × this)
  sparkBrightness: 3.2, // HDR multiplier: sparks bloom
  sparkLandingImpact: 11, // m/s landing impact that also throws underbody sparks

  // Landing dust
  dustCount: 22, // puffs at 15 m/s impact
  dustMinImpact: 3, // m/s
  dustLife: 0.9, // s
  dustSize: 3.2, // m end size
  dustOpacity: 0.5,

  // Body language (Car.ts): extra roll in a slide, squat and dive under throttle and brake
  driftLean: 0.07, // rad of extra roll at full slip, toward the outside of the slide
  pitchPerAccel: 0.0022, // rad of pitch per m/s² of longitudinal acceleration
  pitchMax: 0.065, // rad
};
