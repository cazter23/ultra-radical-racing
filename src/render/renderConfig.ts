// Rendering tuning: daytime sky, sun, fog, grading, bloom, city, road and car look.
// Objects are mutable so the lil-gui panel can tweak them live. Node-safe (no Three.js / DOM).
import type { GfxPreset } from './gpuClass';
import type { BiomeThemeId, LookPresetId } from './lookPresets';

export const RENDER = {
  // Active look preset & swappable biome theme (live-switchable in devTools)
  lookPreset: 'daylight' as LookPresetId,
  cityBiome: 'neoTokyo' as BiomeThemeId,

  // Graphics preset (postfx.ts): main.ts resolves it at startup from ?gfx=, else the GPU class
  // (gpuClass.ts). 'low' = 0.75 render scale, FXAA instead of 4x MSAA, half-res bloom. Live in devTools.
  gfxPreset: 'high' as GfxPreset,

  // Bloom & tone mapping (daytime: threshold > 1 so sunlit surfaces never bloom, HDR accents do)
  bloomStrength: 0.34,
  bloomRadius: 0.32,
  bloomThreshold: 1.3,
  bloomNitroAdd: 0.28,
  exposure: 0.98,

  // Daylight colour grade (post-tonemap pass in postfx.ts)
  saturation: 1.13,
  contrast: 1.06,
  shadowCool: 0.08, // cool blue-violet lift in shadows
  highlightWarm: 0.14, // soft warm sunlight kiss in highlights

  // Sky dome, sun & atmospheric haze (render/environment.ts)
  skyTop: '#0648bd',
  skyMid: '#198df9',
  skyHorizon: '#afe3ff',
  cloudAmount: 0.52, // 0 = clear sky, 1 = dense sunlit cumulus wisps
  fogColor: '#abd9fa',
  fogDensity: 0.00028,

  sunAzimuth: 24, // degrees around Y (cross-lights the street canyon)
  sunElevation: 30, // degrees above horizon (late afternoon)
  sunColor: '#ffebc8',
  sunIntensity: 4,
  sunGlow: 0.46, // atmospheric sun disc + Mie halo on sky dome
  hemiSkyColor: '#fff4e6',
  hemiGroundColor: '#847768',
  hemiIntensity: 0.48,
  envIntensity: 0.62, // procedural sky reflection strength on glossy cars & glass

  // Player-centred sun map (High only); world metres, light-space texel snapping.
  shadowEnabled: true,
  shadowMapSize: 2048,
  shadowExtent: 90, // half width; 180 m across around the player
  shadowBias: -0.00015,
  shadowNormalBias: 0.12,
  shadowRadius: 2,
  carUnderglowOpacity: 0.035,

  // Daytime city look & placement (render/city.ts). Placement is seeded, so every load looks the same.
  // Layout values take effect on a rebuild (the tuning panel rebuilds on release).
  citySeed: 20261206,
  cityDensity: 0.85, // share of street-front plots that get a building; the rest are gaps
  cityLayers: 3, // 1 = street front only, 2 = + a taller back row, 3 = + distant skyline
  citySetback: 2, // m from a wall's outer face to the building fronts on a 7 m half-width street
  citySetbackPerWidth: 0.6, // extra setback per metre of half-width above 7 m: wide roads feel more open
  cityHeightMin: 9, // m, street-front buildings (back row and skyline scale up from these)
  cityHeightMax: 55,
  windowBrightness: 1.14, // reflective sky-glass brightness on building facades
  facadeBrightness: 1.12, // overall sunlit cladding lightness
  facadeShade: 0.55, // shaded-face brightness fraction (controls sun-vs-shade speed contrast)
  interiorDepth: 0.85, // 0 = flat glass, 1 = full 3D parallax interior rooms behind windows
  facadeRelief: 0.92, // normal-map relief strength on panel seams, mullions & brise-soleil louvres
  facadeSpecular: 0.88, // Fresnel sky reflection & directional sun specular on glass and brushed metal
  nightGlow: 0.0, // 0 = daylight shaded rooms, 1 = glowing dusk/night 3D office interiors
  buildingDetail: 1, // 0 = simple boxes, 1 = full Neo-Tokyo sculpted kit (cantilevers, trusses, fins)
  cityDistricts: true, // arc-length district zoning (downtown, commercial, waterfront, industrial)
  landmarks: true, // iconic skyline/mid-row hero landmarks (spire, helix, dome, mega-gate, transit hub)
  streetscape: true, // eye-level palms, street trees, traffic lights, transit shelters & corner chevrons
  skytubes: true, // elevated enclosed transit skytubes spanning straightaways
  monorail: true, // elevated monorail viaduct & streamlined train spanning street canyons
  tunnels: true, // showcase neon-ringed arched highway tunnel section
  neonBrightness: 0.85, // architectural accents (daylight paint is capped below bloom)
  signBrightness: 0.94, // HDR brightness for translucent Neo-Tokyo holographic street & blade signage
  gantrySignBrightness: 0.96, // green highway gantry sign brightness (sub-bloom so white text stays crisp)
  lampSpacing: 34, // m between street lamps along each side (staggered)
  lampBrightness: 0.68, // daytime lamp lens brightness (below bloom threshold)
  lampPoolStrength: 0.0, // lamp ground pools off in daylight (slider still available)
  gantrySpacing: 480, // m, minimum between sign gantries over straights and gentle bends

  // Road & car daytime material look (track/trackMesh.ts, car/carMesh.ts)
  streetEnvIntensity: 0.68,
  roadBrightness: 1.2, // sunlit asphalt lightness multiplier
  roadRoughness: 0.82, // satin asphalt sheen (lower = slicker reflection, higher = drier matte)
  markingBrightness: 1, // painted street lines & checker strip (stay below 1.12 bloom threshold)
  barrierBrightness: 1.3, // sunlit precast concrete Jersey barrier & kerb lightness
  wallNeonGlow: 0, // HDR intensity for thin barrier & start-gantry accent lines (0 hides)
  reflectorBrightness: 1.05, // brightness of 10 m barrier reflector delineators
  carPaintBoost: 0.88, // glossy car paint albedo multiplier
  carShadowOpacity: 0.88, // soft contact blob shadow darkness directly beneath each car
};

// Screen-edge motion blur, nitro punch and heat haze (post-fx pass in postfx.ts, driven by
// game/systems/screenFx.ts). Off on ?gfx=low and with F. The blur is a radial smear: the centre stays
// sharp, the edges streak. Node-safe; read at the point of use.
export const MOTION_BLUR = {
  enabled: true,
  startKmh: 150, // wind blur begins
  fullKmh: 270, // full wind blur, about top speed
  strength: 0.04, // share of the way to the centre that an edge pixel smears at full speed
  nitroAdd: 0.35, // extra strength share while boosting (boostVis)
  punch: 0.35, // extra strength share on nitroStart, decaying over punchTime
  punchTime: 0.45, // s
  flash: 0, // HDR warm-white add at the screen edges on nitroStart (off: disorienting; slider kept)
  flashTime: 0.2, // s
  innerRadius: 0.3, // 0..1 of the half-diagonal that stays fully sharp
  outerRadius: 0.95, // distance where the blur reaches full strength
  centreY: 0.54, // screen height of the sharp centre (0 bottom, 1 top)
  samples: 8, // taps along each smear (4..12); each costs a few percent of the pass, the full-screen read and write is most of it
  hazeStrength: 0.0015, // screen-height share the air behind the exhausts wobbles by
  hazeRadius: 0.6, // m: half-width of the distorted band around each flame
  hazeSpeed: 11, // wobble rate
};

// Speed lines: subtle wind streaks around the car at top speed and on nitro in daylight.
// Buildings, lamps, kerbs and 10 m barrier delineators carry normal-speed cues; streaks stay
// a crisp high-speed / boost extra layer. Switched off completely by F.
export const SPEED_LINES = {
  startKmh: 235, // a light top-speed accent: edge blur and wake debris carry the lower speeds
  fullKmh: 310, // full strength deep into nitro
  density: 0.24, // about a third of the old layer (~29 streaks max out of 120)
  sideMin: 2.3, // m either side of the car's path that stays clear
  sideMax: 11, // m out to the side at most (also kept inside the walls)
  heightMin: 0.15, // m above the road
  heightMax: 2.8, // m; stay low against sunlit asphalt and barriers where white streaks read best
  aheadMax: 90, // m ahead where streaks appear (fading in)
  trailTime: 0.13, // s of motion blur: streak length = speed × this
  width: 0.042, // m half-width (readable in bright daylight without feeling chunky)
  brightness: 0.52, // linear colour; readable over sunlit asphalt while strictly under 0.55 / bloom threshold
  nitroBoost: 1.05, // strong boost kick in length and strength while on nitro
};
