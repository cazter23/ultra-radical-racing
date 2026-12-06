# Daytime Look Spec

Target look synthesized from `Reference 1.webp` (downtown street canyon) and `Reference 2.png` (coastal highway & skyline) in `C:\Users\User\Projects\ultra-radical-racing-refs`. No `notes.txt` was present in that folder.

The target is **bright, punchy arcade daylight with crisp neon accents** — clean sunlit glass-and-concrete architecture and mid-grey asphalt under a vivid azure sky, so saturated glossy cars and electric cyan/magenta accents pop in full daylight.

---

## 1. Sun, Lighting & Shadows

- **Sun height & direction:** Mid-afternoon elevation **~38–42°** above the horizon, angled diagonally across the route (front-left / cross-lighting the street canyon so one side of the street catches direct sunlight while the opposite facade and barrier face drop into shade for strong speed contrast).
- **Direct light colour:** Clean, softly warm daylight `#fff3dc` (strong key intensity, bright enough to separate lit roofs/hoods/facades from shaded planes cleanly without turning the scene orange).
- **Sky / ground fill (hemisphere light):** Bright azure sky fill `#86ccff` above, cool slate-grey asphalt bounce `#5a647a` below.
- **Shadow darkness & tint:** Medium-soft, **never pitch black or muddy brown**. Shaded facades and undersides sit around **45–55% of lit brightness** with a cool blue-violet/slate tint (`#4d5a80`). Cars need a **tight, dark-cool contact shadow** (`#2a3248` blob directly beneath the chassis) so they sit firmly planted on bright asphalt rather than floating.

## 2. Sky, Haze & Fog

- **Sky gradient:**
  - Zenith / upper sky: rich cerulean azure `#429cf2`
  - Mid-sky: bright luminous sky blue `#78c8ff`
  - Horizon band: glowing pale cyan-white `#cbeeff` (with a faint warm sun-glow bloom around the sun azimuth)
- **Clouds (subtle sky-dome layer):** Soft, sunlit white cumulus wisps (`#f6fbff` lit, `#b8d8f5` underside) high in the sky dome so the sky reads as an open daytime sky rather than a flat gradient.
- **Haze / fog colour & distance:** Pale luminous ice-blue `#bce8ff` matching the horizon band. Atmospheric perspective begins visibly around **~120–160 m** and softly washes the distant skyline (`300–700 m`) into pastel powder-blue silhouettes (`#9ac8ec`–`#c2e4f8`), separating foreground street action from distant towers without obscuring the road ahead.

## 3. Core Palette (10 Key Colours)

| Swatch | Role | Where it appears |
|---|---|---|
| `#429cf2` | Cerulean zenith | Upper daytime sky, strong glass roof reflections |
| `#bce8ff` | Luminous horizon haze | Lower sky gradient, distance fog, far skyline wash |
| `#6d7484` | Sunlit slate asphalt | Road surface base (with lighter tyre-polished highlights `#848b9c` and darker shaded seams `#505666`) |
| `#c8ced8` | Light urban concrete | Pavements, kerbs, barrier walls (drops to `#6d7890` in shade) |
| `#d4dfec` | Sunlit architectural cladding | Street-front & mid-rise building facades, concrete columns/beams |
| `#5a96c8` | Reflective curtain glass | Building windows & skyscraper glass towers (lightens to `#9cd8f4` on sunlit planes, deepens to `#385578` in shade) |
| `#1e6b58` | Highway signage green | Overhead gantry sign boards with crisp `#f4f8fc` white lettering/chevrons |
| `#00e8ff` | Electric cyan neon | Accent strips, holographic roadside signage, car trim/underglow, nitro flame core |
| `#ff36c6` | Hot magenta neon | Secondary signage, gantry accents, car trim/underglow, nitro exhaust plumes |
| `#b8ee1c` | Punchy arcade car paint | Hero/rival gloss liveries alongside tangerine `#ff7818`, iridescent violet `#8a44ff`, and pearl silver `#dce4ef` |

## 4. Materials

- **Building facades:** High-key matte-to-satin architectural concrete, painted panels, and brushed silver aluminium (`roughness ~0.72–0.85`, low metalness). Clean bright tones rather than dark night silhouettes; subtle dark mullion grids and warm/cool daytime window blinds instead of glowing yellow night windows.
- **Architectural glass:** Clean, reflective sky-blue/teal curtain-wall glass (`roughness ~0.18–0.28`, `metalness ~0.55–0.7`) that reads lighter and bluer than concrete in daylight, catching directional sun highlights and sky tint.
- **Road asphalt:** Sunlit medium-grey satin asphalt (`roughness ~0.46–0.55`, `metalness ~0.18–0.24`) — fine aggregate speckle and subtle longitudinal wear/sheen that streams past at speed, catching a controlled sky highlight without looking flooded. Crisp high-contrast painted white lane dashes (`#f2f6fb`) and amber-yellow edge accent (`#f5c038`).
- **Pavements & barriers:** Brighter, drier light-grey concrete (`roughness ~0.82–0.9`) than the road so the tarmac edge reads sharply at 250 km/h. Barrier walls keep neutral concrete faces with at most a thin, crisp neon accent line rather than bright night tubes.
- **Cars:** Glossy, high-saturation metallic/clearcoat paint (`roughness ~0.22–0.28`, `metalness ~0.65–0.75`, much higher albedo than the dark night-mode `0.22` multiplier so colours read vividly in sun), dark glossy sky-reflecting windscreens (`#1b2a40`), crisp red LED tail bars, subtle daylight underglow, and bright cyan/magenta nitro flames.

## 5. Overall Contrast, Saturation, Exposure & Grading

- **Exposure & key:** High-key, open daylight (`ACESFilmic` tone mapping, exposure tuned around `~1.05–1.15` so white markings and sunlit facades feel crisp without clipping into chalk).
- **Contrast:** Punchy arcade contrast — bright sunlit horizontal planes and light facades against cool blue-slate shadows, dark car tyres/undercarriages, and deep glossy windscreens.
- **Saturation:** Selectively vibrant — **medium-low saturation** on asphalt, concrete, and neutral building trim; **medium-high** on sky and reflective glass; **high saturation** reserved for cars, signage, and cyan/magenta neon accents so gameplay targets pop immediately.
- **Colour grading:** Clean, slightly **warm-highlight / cool-shadow** arcade grade (no sepia/filmic muddiness, no dark cyberpunk crush).
- **Bloom:** Subtle and high-threshold (`bloomThreshold ~1.05–1.15`, `bloomStrength ~0.32–0.42`) so sunlit concrete, sky, clouds, and white paint **never bloom**, while HDR neon accents, taillights, and nitro flames keep a tight, energetic arcade halo.

## 6. Where the Two References Disagree (and Choices Made)

1. **Sun height & warmth:** *Reference 1* has a higher, cooler midday sun (~50°, crisp pale street-canyon bounce); *Reference 2* has a lower, warmer afternoon sun (~35°, deeper violet-blue shadows and stronger contrast). **Choice:** Mid-afternoon compromise (~40°, softly warm `#fff3dc` key light with cool slate-violet shadows) to preserve Reference 1's clean daytime readability while gaining Reference 2's sun-vs-shade speed contrast.
2. **Asphalt finish:** *Reference 1* shows drier satin-matte sunlit grey asphalt; *Reference 2* shows slicker, glossier wet-sheen asphalt reflecting sky and neon streaks. **Choice:** Satin dry-to-sheen slate asphalt (`roughness ~0.48`) — clearly daytime road, with enough sky specular sheen to feel sleek and fast without looking rain-soaked.
3. **Setting & biome:** *Reference 1* is a dense enclosed downtown street canyon; *Reference 2* is an open coastal cliffside highway beside an ocean. **Choice:** Match *Reference 1*'s urban street-canyon lighting and aerial perspective (fitting the existing `city.ts` building layout) while borrowing *Reference 2*'s richer contrast, green highway gantry sign colour, and yellow/white road markings.
4. **Neon intensity:** *Reference 1* keeps holographic signs slightly flatter and cleaner; *Reference 2* pushes richer magenta/cyan glow along barriers, tunnel rings, and distant towers. **Choice:** Keep neon clearly present as crisp cyan/magenta accents on signage, gantry trim, and cars (not deleted), with tight bloom so it enhances rather than overpowers daylight.

## 7. Follow-Ups Beyond the Look Layer (Out of Scope Here)

The references depict structural, geometric, and gameplay elements that cannot be matched by lighting/materials/post-fx alone and should be tracked separately:

- **Foliage & streetscape:** Palm trees lining avenues/medians, cliffside vegetation, coastal terrain, beaches, ocean water, and waterfalls.
- **Multi-level city infrastructure:** Elevated monorail/train viaducts with moving trains, pedestrian skybridges, curved highway overpasses, and neon-ringed tunnels.
- **Roadside street furniture & life:** Pedestrian guardrails, traffic lights on cantilever poles, sidewalk cafe umbrellas/awnings, crosswalks at intersections, floating holographic corner-warning chevrons, and sidewalk crowds.
- **Architectural variety:** Stepped glass skyscrapers with spires/balconies/setbacks, rooftop rings, ground-floor shopfronts, and curved/sculptural building silhouettes (current `city.ts` uses simple rectangular boxes).
- **Road geometry & markings (✅ U2 street-road pass done):** Replaced the legacy repeating road arches, rail tubes, and marker posts with a single emerald-green Start/Finish highway gantry, precast concrete Jersey barriers with a single thin accent line, light-concrete kerb edges, sub-bloom amber/white street markings, and 10 m barrier reflector delineators (`docs/screens/street-road-day/`). Multi-lane urban intersections remain for future city circuits.
- **Vehicle models & VFX:** Detailed JDM/supercar body kits, multi-tone iridescent livery wraps, dynamic real-time road reflections (SSR/planar reflections), tyre smoke trails, multi-stage cyan-to-magenta nitro exhaust plumes, and civilian traffic buses/cars.
- **HUD & sky props:** Stylized neon arcade HUD (curved tachometer, minimap, nitro bar) and airborne drones/distant boats.
