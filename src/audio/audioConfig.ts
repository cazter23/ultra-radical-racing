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

  // Engine pitch: firing frequency of an N-cylinder four-stroke is rpm/60 * N/2.
  engineCylinders: 6,
  engineFilterBase: 450, // lowpass cutoff (Hz) at idle, off the throttle
  engineFilterThrottle: 2600, // + Hz at full throttle
  engineFilterRpm: 0.25, // + Hz per rpm
  engineIdleGain: 0.3, // gain off the throttle
  engineDrive: 3, // waveshaper drive: more = more growl
  rpmResponse: 28, // how fast the audible pitch follows rpm (1/s)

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
