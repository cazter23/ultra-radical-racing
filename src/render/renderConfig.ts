// Rendering tuning: daytime sky, sun, fog, grading, bloom, city, road and car look.
// Objects are mutable so the lil-gui panel can tweak them live. Node-safe (no Three.js / DOM).

export const RENDER = {
  // Bloom & tone mapping (daytime: threshold > 1 so sunlit surfaces never bloom, HDR accents do)
  bloomStrength: 0.34,
  bloomRadius: 0.32,
  bloomThreshold: 1.12,
  bloomNitroAdd: 0.28,
  exposure: 1.02,

  // Daylight colour grade (post-tonemap pass in postfx.ts)
  saturation: 1.17,
  contrast: 1.09,
  shadowCool: 0.11, // cool blue-violet lift in shadows
  highlightWarm: 0.1, // soft warm sunlight kiss in highlights

  // Sky dome, sun & atmospheric haze (render/environment.ts)
  skyTop: '#247ee8',
  skyMid: '#5ebbff',
  skyHorizon: '#c8ecff',
  cloudAmount: 0.56, // 0 = clear sky, 1 = dense sunlit cumulus wisps
  fogColor: '#bae4ff',
  fogDensity: 0.00095,

  sunAzimuth: 228, // degrees around Y (cross-lights the street canyon)
  sunElevation: 38, // degrees above horizon (mid-afternoon)
  sunColor: '#fff0cf',
  sunIntensity: 2.5,
  sunGlow: 0.55, // atmospheric sun disc + Mie halo on sky dome
  hemiSkyColor: '#86c8ff',
  hemiGroundColor: '#525666',
  hemiIntensity: 1.05,
  envIntensity: 0.85, // procedural sky reflection strength on glossy cars, glass & satin asphalt

  // Daytime city look & placement (render/city.ts). Placement is seeded, so every load looks the same.
  // Layout values take effect on a rebuild (the tuning panel rebuilds on release).
  citySeed: 20261206,
  cityDensity: 0.85, // share of street-front plots that get a building; the rest are gaps
  cityLayers: 3, // 1 = street front only, 2 = + a taller back row, 3 = + distant skyline
  citySetback: 2, // m from a wall's outer face to the building fronts on a 7 m half-width street
  citySetbackPerWidth: 0.6, // extra setback per metre of half-width above 7 m: wide roads feel more open
  cityHeightMin: 9, // m, street-front buildings (back row and skyline scale up from these)
  cityHeightMax: 55,
  windowBrightness: 0.92, // reflective sky-glass brightness on building facades
  facadeBrightness: 0.86, // overall sunlit cladding lightness
  facadeShade: 0.42, // shaded-face brightness fraction (controls sun-vs-shade speed contrast)
  interiorDepth: 0.85, // 0 = flat glass, 1 = full 3D parallax interior rooms behind windows
  facadeRelief: 0.92, // normal-map relief strength on panel seams, mullions & brise-soleil louvres
  facadeSpecular: 0.88, // Fresnel sky reflection & directional sun specular on glass and brushed metal
  buildingDetail: 1, // 0 = simple boxes, 1 = full Neo-Tokyo sculpted kit (cantilevers, trusses, fins)
  skytubes: true, // elevated enclosed transit skytubes spanning straightaways
  neonBrightness: 1.48, // HDR multiplier for daylight rooftop & facade neon accents
  signBrightness: 1.82, // HDR brightness for translucent Neo-Tokyo holographic street & blade signage
  gantrySignBrightness: 0.96, // green highway gantry sign brightness (sub-bloom so white text stays crisp)
  lampSpacing: 34, // m between street lamps along each side (staggered)
  lampBrightness: 0.68, // daytime lamp lens brightness (below bloom threshold)
  lampPoolStrength: 0.0, // lamp ground pools off in daylight (slider still available)
  gantrySpacing: 480, // m, minimum between sign gantries over straights and gentle bends

  // Road & car daytime material look (track/trackMesh.ts, car/carMesh.ts)
  roadBrightness: 0.96, // sunlit slate-asphalt lightness multiplier
  roadRoughness: 0.46, // satin asphalt sheen (lower = slicker reflection, higher = drier matte)
  wallNeonGlow: 1.32, // HDR intensity for thin wall & arch neon accents in daylight
  carPaintBoost: 0.88, // glossy car paint albedo multiplier
  carShadowOpacity: 0.88, // soft contact blob shadow darkness directly beneath each car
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
  brightness: 0.45, // linear colour; keep under the bloom threshold so they don't glow
  nitroBoost: 0.6, // extra length and strength while boosting
};
