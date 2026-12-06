// Rendering tuning: bloom, exposure, fog. Objects are mutable so the lil-gui panel can tweak them live.

export const RENDER = {
  bloomStrength: 0.9,
  bloomRadius: 0.4,
  bloomThreshold: 0.55,
  bloomNitroAdd: 0.2,
  exposure: 1.0,
  fogDensity: 0.0024,
};

// Speed lines: streaks rushing past the camera at high speed (phase 1). Switched off by the F key.
export const SPEED_LINES = {
  startKmh: 180, // no lines below this
  fullKmh: 300, // full density and length by here
  density: 1, // overall multiplier on how many streaks are alive
  innerRadius: 0.5, // streaks stay outside this fraction of the screen half-height (0 centre, 1 edge)
  lengthMin: 6, // m of streak length when they first appear
  lengthMax: 22, // m at full speed
  closing: 1.5, // how fast streaks rush past, as a multiple of car speed
  width: 0.0024, // streak half-width as a fraction of the screen half-height
  brightness: 2.2, // HDR colour multiplier, so the bloom catches them
  nitroBoost: 0.5, // extra density and length while boosting
};
