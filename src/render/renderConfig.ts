// Rendering tuning: bloom, exposure, fog. Objects are mutable so the lil-gui panel can tweak them live.

export const RENDER = {
  bloomStrength: 0.9,
  bloomRadius: 0.4,
  bloomThreshold: 0.55,
  bloomNitroAdd: 0.2,
  exposure: 1.0,
  fogDensity: 0.0024,

  // Neon city around the route (render/city.ts). Placement is seeded, so every load looks the same.
  // Layout values take effect on a rebuild (the tuning panel rebuilds on release).
  citySeed: 20261206,
  cityDensity: 0.85, // share of street-front plots that get a building; the rest are gaps
  cityLayers: 3, // 1 = street front only, 2 = + a taller back row, 3 = + distant skyline
  citySetback: 2, // m from a wall's outer face to the building fronts on a 7 m half-width street
  citySetbackPerWidth: 0.6, // extra setback per metre of half-width above 7 m: wide roads feel more open
  cityHeightMin: 9, // m, street-front buildings (back row and skyline scale up from these)
  cityHeightMax: 55,
  windowBrightness: 0.9, // linear multiplier on lit windows; around 1 sits at the bloom threshold
  neonBrightness: 2.4, // HDR multiplier for signs, roof strips and gantry panels
  lampSpacing: 34, // m between street lamps along each side (staggered)
  lampBrightness: 3, // HDR multiplier for lamp heads
  lampPoolStrength: 0.16, // additive light pool on the road under each lamp
  gantrySpacing: 480, // m, minimum between sign gantries over straights and gentle bends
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
