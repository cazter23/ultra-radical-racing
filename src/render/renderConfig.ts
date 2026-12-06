// Rendering tuning: bloom, exposure, fog. Objects are mutable so the lil-gui panel can tweak them live.

export const RENDER = {
  bloomStrength: 0.9,
  bloomRadius: 0.4,
  bloomThreshold: 0.55,
  bloomNitroAdd: 0.2,
  exposure: 1.0,
  fogDensity: 0.0024,
};

// Speed lines: faint wind streaks in the world around the car at high speed (phase 1). Each is a
// still point of air drawn as a motion-blur trail along the car's velocity. Switched off by F.
export const SPEED_LINES = {
  startKmh: 150, // no streaks below this
  fullKmh: 280, // full count by here
  density: 1, // overall multiplier on how many streaks are alive
  sideMin: 2.2, // m either side of the car's path that stays clear
  sideMax: 11, // m out to the side at most (also kept inside the walls)
  heightMin: 0.15, // m above the road
  heightMax: 3.5, // m; biased low, never up in the sky
  aheadMax: 90, // m ahead where streaks appear (fading in)
  trailTime: 0.12, // s of motion blur: streak length = speed × this
  width: 0.035, // m half-width
  brightness: 0.45, // linear colour; keep under the bloom threshold (0.55) so they don't glow
  nitroBoost: 0.6, // extra length and strength while boosting
};
