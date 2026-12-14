// Procedural audio tuning: volumes per layer plus the sound-design curve parameters. Objects are
// mutable so the lil-gui panel can tweak them live; read values at the point of use.

/** Which engine sound plays. */
export type EngineVoice = 'electric' | 'samples' | 'synth';
export const ENGINE_VOICES: readonly EngineVoice[] = ['electric', 'samples', 'synth'];

export const AUDIO = {
  muted: false, // M toggles
  master: 0.7,

  // Per-layer volumes (0..1.5, multiplied by master).
  music: 1,
  engine: 0.8,
  effects: 1.35,
  ambience: .7,
  opponents: .8,
  wind: 0.48,
  screech: 0.7,
  whoosh: 0.8,
  crunch: 0.9,
  nitro: 0.8,

  // Engine voice. E cycles: electric motor (decision 0008), recorded petrol loops (0007), and the synth
  // placeholder (also what 'samples' plays if the loops fail).
  engineVoice: 'samples' as EngineVoice,

  // Electric motor, modelled on a real EV sports car (pitch follows road speed: one gear, no shifts).
  evLevel: 0.55, // loudness of the electric voice relative to the engine layer volume
  evWhineHzPerMps: 28, // motor whine Hz per m/s of road speed (~780 Hz at 100 km/h, ~1.7 kHz at top speed)
  evWhineFullSpeed: 25, // m/s by which the tonal layers have faded in from a standstill
  evRegenLoad: 0.3, // motor whine off the throttle (regen) vs full throttle
  evSecondGain: 0.3, // the whine's 2nd order (an octave up), relative to the whine
  evGearOrder: 0.625, // reduction-gear whine as a multiple of the motor whine
  evGearGain: 0.45, // gear whine loudness
  evGearRippleOrder: 0.0625, // gear whine ripple rate as a multiple of the motor whine (shaft rate)
  evGearRipple: 0.35, // ripple depth 0..1
  evInverterHz: 4200, // inverter whistle at a standstill; it falls as speed rises
  evInverterFall: 1.6, // Hz it falls per Hz of motor whine
  evInverterMinHz: 1500,
  evInverterGain: 0.12, // faint, and only at low speed under throttle
  evInverterFadeSpeed: 20, // m/s where it has faded out
  evBodyBaseHz: 36, // low sport-sound layer pitch at a standstill
  evBodyRatio: 0.1, // + this × the motor whine pitch
  evBodyGain: 0.35, // its loudness on full throttle
  evRoadGain: 0.4, // tyre roar loudness at evRoadRefSpeed
  evRoadRefSpeed: 40, // m/s
  evAvasHz: 220, // low-speed warning hum pitch (with a fifth above)
  evAvasGain: 0.15, // its loudness at a standstill
  evAvasFadeSpeed: 9, // m/s (~30 km/h) where it has faded out, as on a real EV

  // Recorded petrol loops (decision 0007).
  sampleLevel: 0.42, // loudness of the recorded loops relative to the engine layer volume
  sampleCrossfade: 0.82, // share of the gap between two loops' rpms spent crossfading (0 = hard switch, 1 = whole gap)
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

  // Wind: three bands of noise, all following speed², all moved by slow random gusts.
  // Rush (the main airflow): pink noise through a lowpass that opens with speed.
  windRefSpeed: 70, // m/s at which wind is at 1.0 (about max speed)
  windGain: 0.55,
  windFilterMin: 200, // Hz at a standstill
  windFilterMax: 2200, // Hz at windRefSpeed (was 5200: bright hiss, read as a hair dryer)
  // Buffet: low pressure rumble.
  windBuffetGain: 0.5,
  windBuffetHz: 160, // fixed lowpass cutoff
  // Whistle: a faint narrow whistle off the mirrors and seals, pitch rising with speed.
  windWhistleGain: 0.035,
  windWhistleBaseHz: 700,
  windWhistleHzPerMps: 24, // + Hz per m/s (~2.2 kHz at top speed)
  windWhistleStart: 25, // m/s (~90 km/h) where it starts
  windWhistleFull: 60, // m/s where it is at full level
  windWhistleQ: 9,
  // Gusts: slow random swells (not a regular wobble). Depth of each band's swell, 0..1, times windGust.
  windGust: 1, // overall gust amount (0 = steady wind)
  windGustRush: 0.35,
  windGustBuffet: 0.55,
  windGustWhistle: 0.9,
  windGustRate: 0.7, // gust changes per second (fixed when the AudioContext is created)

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
  nitroRoarGain: 0.26,
};
