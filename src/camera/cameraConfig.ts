// Chase camera tuning. Objects are mutable so the lil-gui panel can tweak them live.

export const CAMERA = {
  distance: 7.2,
  distanceSpeedAdd: 1.6,
  height: 2.9,
  lookAhead: 7,
  posSharpness: 12, // how fast the camera swings round behind the car (1/s)
  lookSharpness: 20,
  heightSharpness: 6, // how fast camera height and look grade follow elevation (1/s)
  slopeLook: 0.5, // fraction of road grade added to the look-ahead height
  groundClearance: 1.2, // m minimum camera height above the road beneath it
  baseFov: 68,
  speedFov: 14,
  nitroFov: 10,
  velocityBlend: 0.15, // how much drift angle shows in the camera direction
  // Drift swing (speed-feel, off with F): in a slide the camera swings further toward the direction
  // of travel, showing more of the car's flank, and rolls slightly into the slide.
  driftSwing: 0.3, // extra velocity blend at full slip
  driftRoll: 0.03, // rad of camera roll at full slip
  driftSwingSharpness: 4, // how fast the swing builds and settles (1/s)

  // --- Speed-feel effects (phase 1). All switched off together by the F key. -------------
  // High-speed shake: smooth noise, starts at shakeStartKmh and reaches full at shakeFullKmh.
  shakeStartKmh: 150,
  shakeFullKmh: 300,
  shakeAmount: 0.05, // camera offset in m at full speed
  shakeBoost: 0.04, // extra offset in m while boosting
  shakeFreq: 14, // noise rate (Hz)
  shakeRoll: 0.04, // rad of camera roll per metre of shake
  // Acceleration lag: pulls back when accelerating hard, pushes in when braking.
  lagDistance: 0.9, // m at lagRefAccel
  lagRefAccel: 30, // m/s² that counts as "hard"
  lagSharpness: 3.5, // how quickly the lag follows longAccel (1/s)
  // Kicks on events; each rises smoothly and decays at kickDecay.
  gearKickFov: 0, // deg, on an upshift (off by default so rapid launch shifts stay steady)
  gearKickShake: 0, // m
  gearKickBack: 0, // m
  nitroKickFov: 7, // deg, on nitroStart
  nitroKickShake: 0.13, // m
  nitroKickBack: 0.9, // m
  kickDecay: 6, // 1/s
};
