// Driving feedback effects: tyre smoke, skid marks, sparks, wall scuffs, nitro flames and trails,
// landing dust and drift body language.
// Visual only: nothing here feeds back into the simulation. Objects are mutable so the lil-gui
// panel can tweak them live; read values at the point of use. Node-safe (no Three.js / DOM).
// Pool sizes are read when a race is built; ?gfx=low halves them.

export const DRIVING_FX = {
  enabled: true, // master switch for smoke, skids, sparks, nitro effects and dust (body lean has its own values)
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

  // Skid marks under the wheels (drifts and hard braking). Width and darkness follow slip.
  skidPool: 6000, // quads in the ring buffer (all cars, whole race); the oldest is overwritten first
  skidWidth: 0.34, // m at full slip
  skidMinWidth: 0.5, // share of skidWidth a barely-sliding mark gets
  skidStep: 0.45, // m between mark points
  skidOpacity: 0.85,
  skidTread: 0.7, // 0..1 strength of the faint tread grooves
  skidLife: 0, // s before a mark has faded out; 0 = marks last the whole race
  skidLift: 0.025, // m above the road surface
  skidMinSlipK: 0.04, // slip share (0..1) where marks begin
  skidFrontStrength: 0.45, // front-wheel marks relative to the rear ones
  skidFrontSlipK: 0.6, // slip share above which the front wheels leave marks too
  brakeAccel: 38, // m/s² of deceleration that counts as hard braking (marks + light smoke)

  // Sparks: wall hits, continuous scrapes, car contact, hard landings
  sparkPool: 700,
  sparkHitCount: 26, // sparks per wallHit at 20 m/s impact
  sparkScrapeRate: 3.2, // sparks per second per m/s of speed while scraping
  sparkCarHitCount: 20, // sparks per carHit at 10 m/s impulse
  sparkLife: 0.45, // s (each spark randomises 0.5x to 1.5x)
  sparkSize: 0.08, // m half-width (each spark randomises 0.6x to 1.4x)
  sparkStretch: 0.045, // s of motion stretch (streak length = speed × this; longer for fast sparks); read when the race is built
  sparkBrightness: 2.6, // HDR multiplier: sparks bloom
  sparkLandingImpact: 11, // m/s landing impact that also throws underbody sparks
  sparkBounce: 0.35, // share of fall speed kept in the one bounce off the road
  sparkEmberShare: 0.08, // share of sparks that are slow, long-lived embers
  flashBrightness: 1.3, // HDR multiplier of the contact flash on wallHit / carHit
  flashSize: 1.0, // m, flash radius at 20 m/s impact
  flashLife: 0.11, // s

  // Wall scuffs: dark scrape marks on the barrier while scraping
  scuffPool: 700,
  scuffWidth: 0.26, // m tall
  scuffHeight: 0.45, // m above the road
  scuffStep: 0.4, // m between mark points
  scuffOpacity: 0.85,

  // Nitro: exhaust flames, backfire, end-of-boost smoke, light trails
  flameLength: 3.8, // m at full boost
  flameWidth: 0.3, // m half-width of the flame body
  flameBrightness: 1.3, // HDR multiplier
  flameFlicker: 0.18, // 0..1 share of the length that flickers
  backfireFlash: 1.6, // HDR multiplier of the nitroStart flash
  backfireSparks: 9, // sparks per exhaust on nitroStart
  backfireSmoke: 2, // smoke puffs per exhaust on nitroStart
  endSmoke: 4, // dark puffs per exhaust on nitroEnd
  endSmokeOpacity: 0.55,
  trailPool: 640, // ribbon quads, all cars
  trailWidth: 0.09, // m half-width at full boost
  trailLife: 0.4, // s a ribbon takes to fade out
  trailBrightness: 2.2, // HDR multiplier
  trailStep: 0.4, // m between ribbon points
  nightTrailMinKmh: 135, // km/h where sleek night crimson taillight trails begin

  // Landing dust
  dustCount: 22, // puffs at 15 m/s impact
  dustMinImpact: 3, // m/s
  dustLife: 0.9, // s
  dustSize: 3.2, // m end size
  dustOpacity: 0.5,

  // Ground light: orange glow decals on the road and barrier (nitro flame, scraping sparks, hit pulses, night beams)
  glowPool: 128, // decal slots, all cars
  nitroGlowRadius: 2.6, // m, length of the glow behind the exhausts at full boost
  nitroGlowBrightness: 0.8, // linear add on the dark road
  nitroGlowFlicker: 0.3, // 0..1 flicker depth
  headlightBeamLength: 14, // m ahead of nose at night
  headlightBeamWidth: 2.8, // m width of projected headlamp beam pair
  headlightBeamBrightness: 0.24, // linear add on dark wet road
  tailRoadGlow: 0.26, // crimson wet-asphalt reflection behind rear diffuser
  rearTint: 0.5, // 0..1 warm tint on the car's rear while boosting
  emberDelay: 1.1, // s of boost before the ember trickle starts
  emberRate: 15, // embers per second per exhaust once going
  sparkGlowRadius: 2.4, // m, scrape glow on the road and barrier
  sparkGlowBrightness: 1.1,
  hitGlowRadius: 4.2, // m at 20 m/s impact
  hitGlowBrightness: 1.8,
  hitGlowLife: 0.24, // s
  crashLightDecay: 0.35, // s: how long a crash light keeps dimming the next ones (pile-ups)
  crashLightDim: 1.2, // how hard fresh crash light dims new flashes, glows and spark counts

  // Spark motion
  sparkRicochet: 0.85, // share of the reflected velocity a wall spark carries along the wall
  sparkFan: 0.4, // 0..1 spread of that along-wall speed (the fan)
  sparkBottomOut: 16, // sparks in an underbody scrape
  bottomOutAccel: 40, // m/s² upward acceleration on the road that counts as bottoming out
  bottomOutMinSpeed: 25, // m/s

  // Wake debris and wingtip vapour (windFx.ts)
  debrisPool: 260,
  debrisRate: 12, // bits per second per car at full speed on the clean middle of the road
  debrisMinSpeed: 20, // m/s where the wake starts to pull debris
  debrisFullSpeed: 55,
  debrisWallBoost: 4.5, // x the rate beside a barrier: dirt collects at the edges
  debrisWallReach: 3.5, // m from the barrier that counts as beside it
  debrisLife: 2.0, // s: flight, settling on the road, then a fade
  debrisPaperShare: 0.14, // share of bits that are paper litter
  debrisLeafShare: 0.22, // share that are leaves, at the very edge (scaled by closeness to the edge)
  debrisFlutter: 7, // m/s² side-to-side flutter of paper and leaves
  debrisSize: 0.06, // m half-width
  debrisOpacity: 0.9,
  debrisSwirl: 3.2, // rad/s the bits curl behind the car
  vapourPool: 320, // ribbon quads, all cars
  vapourMinSpeed: 56, // m/s (about 200 km/h) where tip vapour starts
  vapourFullSpeed: 72,
  vapourCornerAccel: 24, // m/s² of cornering where vapour starts at lower speed
  vapourWidth: 0.06, // m half-width
  vapourLife: 0.6, // s
  vapourOpacity: 0.32,
  vapourStep: 0.5, // m between ribbon points

  // Skids: slip-driven width, streets that have been raced on, burnouts, lingering drift haze
  skidSlipWidth: 0.9, // extra stripe width share at the slip cap
  skidSlipCap: 0.55, // rad of slip angle where the width stops growing
  streetSkids: true,
  streetSkidBudget: 2600, // quads in the static old-marks mesh (halved on ?gfx=low)
  streetSkidOpacity: 0.24,
  streetSkidSeed: 8675309,
  burnoutTime: 0.9, // s after the start that wheelspin can leave marks
  burnoutMaxSpeed: 17, // m/s: marks stop once the car is going this fast
  burnoutSmoke: 12, // puffs per second per rear wheel
  startPuffs: 2, // smoke puffs per rear wheel on raceStart
  startPuffOpacity: 0.28,
  driftHazeMin: 1.3, // s of drifting before the corner stays hazy
  driftHazeLife: 3.6, // s
  driftHazeOpacity: 0.15,
  driftHazeSize: 6.5, // m end size

  // Body language (Car.ts): extra roll in a slide, squat and dive under throttle and brake
  driftLean: 0.07, // rad of extra roll at full slip, toward the outside of the slide
  pitchPerAccel: 0.0022, // rad of pitch per m/s² of longitudinal acceleration
  pitchMax: 0.065, // rad
};
