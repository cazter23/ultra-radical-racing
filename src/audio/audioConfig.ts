// Procedural audio tuning: volumes per layer plus the sound-design curve parameters. Objects are
// mutable so the lil-gui panel can tweak them live; read values at the point of use.

export const AUDIO = {
  muted: false, // M toggles
  master: 0.7,

  // Per-layer volumes (0..1.5, multiplied by master).
  engine: 0.8,
  wind: 0.8,
  screech: 0.7,
  whoosh: 0.8,
  crunch: 0.9,
  nitro: 0.8,

  // Engine: recorded loops (decision 0007), with the synth as a placeholder while they load.
  engineSamples: true, // E toggles: recorded loops (true) or the synth placeholder (false)
  sampleLevel: 0.9, // loudness of the recorded loops relative to the engine layer volume
  sampleCrossfade: 0.35, // share of the gap between two loops' rpms spent crossfading (0 = hard switch, 1 = whole gap)
  sampleMaxPitchUp: 0.8, // a loop may play at most this much faster than recorded (0.8 = +80%)
  sampleMaxPitchDown: 0.45, // ...or this much slower (0.45 = -45%)
  sampleOffLoadGain: 0.75, // volume of the off-load (throttle lifted) loops

  // Synth placeholder: firing frequency of an N-cylinder four-stroke is rpm/60 * N/2.
  engineCylinders: 6,
  synthFilterHz: 1600, // fixed lowpass cutoff
  // engineFilter*: the old throttle-swept cutoff. Unused since 0007, kept because audioCurves tests pin it.
  engineFilterBase: 450,
  engineFilterThrottle: 2600,
  engineFilterRpm: 0.25,
  engineIdleGain: 0.3, // synth gain off the throttle
  engineDrive: 3, // synth waveshaper drive: more = more growl
  rpmResponse: 28, // how fast the audible rpm follows the drivetrain rpm (1/s); both engines

  // Gear shifts.
  shiftDipDepth: 0.65, // engine volume dip on a shift (0..1)
  shiftDipTime: 0.14, // s
  downshiftBlipRpm: 900, // rpm overshoot on a downshift
  blipTime: 0.12, // s

  // Wind: gain and cutoff follow speed².
  windRefSpeed: 70, // m/s at which wind is at 1.0 (about max speed)
  windGain: 0.55,
  windFilterMin: 250, // Hz at a standstill
  windFilterMax: 5200, // Hz at windRefSpeed

  // Tyre screech.
  screechSlipStart: 0.1, // rad of slip where it starts to be audible
  screechSlipFull: 0.5, // rad of slip where it is full
  screechMinSpeed: 25, // m/s to reach full volume
  screechGain: 0.5,

  // One-shots.
  whooshCar: 1,
  whooshWall: 0.5,
  crunchMinImpact: 1.5, // m/s; lighter taps are silent
  crunchFullImpact: 25, // m/s wall impact for a full-strength crunch
  crunchFullImpulse: 12, // m/s car-car impulse for a full-strength crunch
  nitroBurstGain: 0.8,
  nitroRoarGain: 0.45,
};
