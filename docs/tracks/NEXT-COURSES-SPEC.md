# Next Three Courses Specification (Courses 3, 4 & 5)

> **Status:** Design & engineering specification (2026-12-14).
> **Goal:** Expand Ultra Radical Racing from 2 playable circuits (`c1-shinkai-bay`, `c2-kurogane-ridge`) to a 5-course street-racing roster where every time-of-day look preset (`night`, `daylight`, `dusk`, `goldenHour`), every biome (`neoTokyo`, `coastal`, `harbour`), and every car class (`street`, `tuner`, `super`) has flagship showcase courses.

---

## 1. Five-Course Roster Overview

| # | Track ID & Name | Flagship Look & Biome | Length | Elevation | Sharp Turns (`R <= 85 m`) | L / R Balance | Legal Split Archetype | Target Lap (`shinkai-rs` / `solstice-lm`) | Signature Roster Fit |
|---|---|---|---:|---:|---:|---|---|---|---|
| **C1** | `c1-shinkai-bay` — Shinkai Bay | `night` · `neoTokyo` | `2.65 km` | `0 → 10.5 m` | `8` (`R 36–70 m`) | `50% L / 50% R` | None *(legacy off-route)* | `42 s / 38 s` | Balanced street speed |
| **C2** | `c2-kurogane-ridge` — Kurogane Ridge | `night` · `coastal` | `2.85 km` | `0 → 16.0 m` | `5` (`R 26–65 m`) | `72% L / 28% R` | Same-level parallel split (`10.5 m` vs `12.5 m`) | `46 s / 42 s` | High-speed ridge + drift switchbacks |
| **C3** | **`c3-minato-interchange`** — Minato Freight & Interchange | **`daylight` · `harbour`** | **`2.90 km`** | **`0 → 18.0 m`** *(3-tier stack)* | **`8`** (`R 34–85 m`) | **`48% L / 52% R`** | **Asymmetric Dockyard Rail vs Elevated Flyover** | **`46 s / 41 s`** | Top speed (`Vector S`, `Solstice LM`) vs mid-corner stability (`Strada EVO`) |
| **C4** | **`c4-arashi-dam`** — Arashi Dam & Canyon | **`dusk` · `coastal`** | **`2.70 km`** | **`0 → 24.0 m`** | **`9`** (`R 26–75 m`) | **`52% L / 48% R`** | **Twin Split Tunnels** (fast dark bore vs wide cliff gallery) | **`45 s / 40 s`** | Elevation torque (`Breaker GT`, `Strada EVO`) & aero sweepers |
| **C5** | **`c5-yotsuba-metro`** — Yotsuba Metro Circuit | **`goldenHour` · `neoTokyo`** | **`2.25 km`** | **`-6.0 → +8.0 m`** *(sunken trench)* | **`10`** (`R 26–52 m`) | **`49% L / 51% R`** | **3D Stacked Split** (Sunken Express Trench vs Upper Arcade Deck) | **`39 s / 36 s`** | Agility, braking & drift (`Kanjo R`, `Breaker GT`, `Strada EVO`) |

---

## 2. Shared Engineering & Track-Design Rules (Codified from C1 & C2)

Every new course MUST pass these hard gates during **Milestone 1 (Untextured Greybox)** before any art pass starts:

### 2.1 Geometry & Validator Invariants (`routeValidator.ts`)
- **Exact analytic closure:** Use Kurogane's `Cursor` + `chainPlan()` + `verticalTransition()` helpers so `maxSeamGap <= 0.001 m` and `maxSeamVerticalStep <= 0.001 m` (`< 1e-9 m` target).
- **Zero banking:** `bank: 0` on every `RoadProfile` until banked physics are explicitly engineered.
- **Deck clearance:** Every stacked crossing keeps `>= 5.0 m` surface-to-surface separation and `>= 3.0 m` headroom (`>= 6.5 m` target for visual comfort and camera probe clearance).
- **Non-launching normal crests:** Every unflagged vertical crest keeps `R >= 550 m` (`v_launch >= 114.9 m/s`), safely clearing `Solstice LM`'s boosted speed cap (`102.7 m/s`) and Radical tune upgrades.
- **One-way profiles everywhere:** Every lane has `direction: 1` with persistent `fwd1` / `fwd2` lane IDs across all tapers so paint matches driving flow and AI/player lines stay honest.

### 2.2 Pacing, Width & Corner Balance
- **Corner count & symmetry:** `7–10` distinct sharp corners per lap (`R <= 85 m`), keeping Left vs Right cumulative turning within **45/55 to 55/45** (preventing C2's `72%` left skew).
- **Narrow straights, flared corners:** Keep **`25–35%`** of lap distance at `11.0–12.5 m` width for high optical speed, then flare `25–30 m` ahead of every corner with `R <= 40 m` into **`17.0–19.0 m`** aprons (`>= 4` car widths) so two-wide overtaking never causes AI yield stalls.
- **Jump ballistics:** Flagged jumps (`jumps[]`) must follow at least **`260–320 m`** of fast approach (`v >= 65 m/s` stock), use a `+7.5%` to `+8.5%` launch lip with `R = 20–24 m` crest (`>= 1.0 s` unboosted air), land with `>= 95 m` braking runout into a flared corner, and aim straight at a tall horizon landmark (`>= 65 m` tall).
- **Honest `legalSplits`:** Zero open `WRONG WAY` off-route traps. Every split is a `LegalSplitDefinition` with `< 0.6 s` solo pace delta between main and branch legs, clean `R` resets on both legs, and distinct driving character (e.g., narrow/tight/shorter vs wide/fast/longer).

### 2.3 Visual, Signage & GPU Guardrails
- **No leaked Shinkai copy:** Set `guessedGantries: false` (or supply course-specific `GantryVariant` tiles); author junction-specific signage, `150 m` / `75 m` braking boards ahead of every `R <= 45 m` corner, and backed single-sided directional `>>>` / `<<<` corner chevrons.
- **GPU budget (RTX 3060 @ 1080p High via `scripts/gpu-profile.mjs`):** `<= 400` draw calls, `<= 1.4M` triangles, `<= 3.8 ms` median / `<= 5.0 ms` p95. Use Kurogane's `Harbour` batched mesh + procedural shader pattern (`<= 4` custom meshes per course, `userData.disposeMaterial = true`, zero per-frame allocations).
- **4-look & Low parity:** Every course must read cleanly in all 4 `LookPresetId`s (`daylight`, `goldenHour`, `dusk`, `night`) and on `gfx=low` (retain terrain silhouettes, landmarks, braking boards, and split gantries on Low; strip foliage/micro-props first).

### 2.4 Required Registration & Integration Touchpoints (Per Course)
1. **Route & planner:** `src/track/<course>Def.ts`, `scripts/plan-course-<N>.mjs`, `docs/tracks/city-circuit-<N>/plan.svg`.
2. **Registry & types:** Register `TrackDef` in `src/tracks/registry.ts`; extend `CityDecorator` union and optional area metadata in `src/track/route.ts`.
3. **Art & motion:** `src/render/<course>Kit.ts`, `src/render/<course>Motion.ts`, `src/render/districtPasses/<course>*.ts`, wired cleanly into `src/render/networkCity.ts` and `src/render/cityMotion.ts`.
4. **UI & Atlas:** Add `ATLAS_CONFIG` entry in `src/ui/atlas.ts`, procedural/illustrated loading print helper if needed, plus 1080p poster and 3 location shots in `public/circuits/`.
5. **Tests:** `test/<course>Route.test.ts` (fast invariants, seams, split pace, jump ballistics, drift vs grip), `test/<course>.test.ts` (slow 6-car pack races across 2+ seeds), `test/<course>Kit.test.ts` (clearances, water bounds, disposal, Low/High parity).

---

## 3. Course 3 — Minato Freight & Interchange (`c3-minato-interchange`)

### 3.1 Identity & Aesthetic Direction
- **Flagship Look:** **Daylight** (`defaultLook: 'daylight'`, `biome: 'harbour'`). Bright sunlit concrete, turquoise harbour water, rust-red/cobalt/ochre container stacks, weathered steel truss bridges, white highway markings, crisp shadows, and high-visibility painted race signage (minimal neon; daytime racing spectacle inspired by *Ridge Racer Type 4* / *OutRun 2* / *Burnout* harbour expressways).
- **Core Thesis:** *High-speed sunlit spectacle built around a monumental 3-tier concrete harbour interchange, an asymmetric rail-yard vs elevated-flyover split, and a full-throttle container-quay jump.*
- **Length & Pace:** `2,900 m` (`±40 m`), target solo AI lap `46 s` (`shinkai-rs`) / `41 s` (`solstice-lm`), `defaultLaps: 3` (`~2:20` race).
- **Elevation:** `y = 0.0 m` (Port Apron) → `+9.0 m` (Mid-Deck Collector) → **`+18.0 m`** (Upper Interchange Flyover) — featuring a true **3-level vertical stack** at the Central Interchange hub (`0 m`, `+9 m`, `+18 m`, each separated by `9.0 m` surface-to-surface / `7.8 m` headroom).

### 3.2 Road Profiles (`direction: 1` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `portGrid4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Start/Finish Freight Boulevard & Quay Return |
| `freight12` | `12.0 m` | 2 (`-3.0, +3.0`) | Narrow container-canyon straights & rail yard |
| `interchange13` | `13.0 m` | 3 (`-4.1, 0, +4.1`) | Climbing helical ramps & upper concrete decks |
| `flyover11` | `11.0 m` | 2 (`-2.7, +2.7`) | Narrow upper split leg (high-speed optical rush) |
| `dockApron18` | `18.0 m` | 4 (`-6.2, -2.1, +2.1, +6.2`) | Flared braking aprons & split merge zones |
| `terminalHairpin19` | `19.0 m` | 4 (`-6.5, -2.2, +2.2, +6.5`) | Heavy braking hairpins (`R = 34–38 m`) |

### 3.3 Section-by-Section Walkthrough (`2,900 m`, `8` Sharp Corners, `48% L / 52% R`)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Minato Customs Straight** *(Start/Finish)* | `0–330 m` (`startS = 120`) | `16.0 m` → `13.0 m` | Dead straight (`0` curvature across grid) passing beneath the `y = +9 m` and `y = +18 m` stacked interchange decks | `0.0 m` | Dramatic double-deck overhead frame right off the line; customs inspection bays & sun-lit container gantry yard left, open ship basin right. |
| **S1. East Berth Sweeper & Ramp** | `330–690 m` | `13.0 m` → `18.0 m` → `13.0 m` | Fast right sweeper `R = 85 m` (`90° R`) → climbing concrete viaduct (`+6.0%` grade, crest `R = 600 m`) → `R = 46 m` (`90° R`) | `0 → +9.0 m` | High-speed weight transfer climbing over moored bulk freighters; favors planted high-speed cars (`Vector S`, `Solstice LM`). |
| **S2. Central Interchange Helical Climb** | `690–1,060 m` | `13.0 m` → `18.0 m` | Sweeping `R = 62 m` (`135° L`) crossing directly over `S0` at `y = +9 m`, climbing via `+6.2%` ramp (`R_crest = 600 m`) up to the `+18 m` top deck | `+9.0 → +18.0 m` | Panoramic sunlit view of the entire harbour & lower road decks below; flares to `18 m` at `J1_PORT_SPLIT`. |
| **S3. Asymmetric Split: Rail Yard vs Sky Flyover** | `1,060–1,540 m` | `18 m` → **Split:** `portFlyover` (`11.0 m`, `y = +18 → +9 m`) vs `portRailYard` (`14.0 m`, descends `+18 → +0 → +9 m` through rail arches) → `18 m` rejoin | **Official `legalSplit` (`~380 m`):** Upper `portFlyover` is tighter (`11 m`), curves `R = 48 m` right-left with exposed sea views; Lower `portRailYard` plunges faster (`-7.5%`), threads wide `14 m` gantry bays (`R = 68 m`), and climbs back into `J2_PORT_REJOIN`. | `+18 → +9.0 m` (upper) / `+18 → 0 → +9.0 m` (lower) | **Signature Asymmetric Choice:** Upper leg is `~18 m` shorter but demands crisp braking & narrow precision; lower leg carries more speed through the plunge and allows two-wide drafting. Tuned to `< 0.5 s` solo delta. |
| **S4. Drydock S-Chicane** | `1,540–1,910 m` | `18.0 m` → `12.0 m` → `18.0 m` | Descent `+9.0 → 0.0 m` (`-6.0%`) into tight `R = 36 m` (`95° L`) → `55 m` drydock straight (`12 m`) → `R = 38 m` (`95° R`) | `+9.0 → 0.0 m` | Heavy braking off the descent; walls close in between drydock hull frames before opening onto the quay drag. (`Strada EVO`, `Kanjo R` claw back time here.) |
| **S5. Container Quay Drag & Harbour Jump** | `1,910–2,390 m` | `12.0 m` → `18.0 m` landing | `300 m` narrow `12 m` container-stack canyon building `260–340 km/h` → ramp `+8.0%` up to `y = +7.5 m`, flagged crest `R = 22 m` → `-8.5%` landing ramp down to `y = 0 m` (`125 m` runout past touchdown) | `0 → +7.5 → 0.0 m` | **Climax Jump:** `~1.15–1.35 s` airtime flying over a recessed barge slip straight toward the **75 m Port Control Tower** behind the Terminal Hairpin. |
| **S6. Terminal Hairpin & Causeway Sprint** | `2,390–2,900 m` | `19.0 m` hairpin → `16.0 m` straight | Flared `R = 34 m` (`165° L`) drift hairpin around the Port Control Tower → fast `R = 78 m` (`75° R`) onto `S0` finish straight | `0.0 m` | Drift-beats-grip exit onto the longest sunlit drag home; pack slipstream battles to the checkered gantry. |

### 3.4 Hero Assets, Motion Rig & District Passes (`M0`–`M6`)
- **Landmarks:** 75 m **Minato Port Control Tower** (white concrete + radar dome behind `S6` hairpin), 3-level **Central Concrete Interchange** with sculpted box girders and flared T-piers, moored **210 m Container Cargo Ship** along the east seawall (`Harbour` mesh, zero colliders).
- **Motion (`minatoMotion.ts`):** Sliding quay gantry crane trolleys, slow harbour tugboat crossing the barge slip below `S5` jump (`t ~ 34–39 s`), rotating port radar dish, freight loco creeping along the parallel `S3` rail siding (`t ~ 20–24 s`).
- **Atlas (`src/ui/atlas.ts`):** Code `C3 / 2.90 km`, ratings `Speed 5, Technicality 4, Elevation 5, Tightness 3`, 3 photos (`minato-interchange.webp`, `minato-split.webp`, `minato-quay-jump.webp`).

---

## 4. Course 4 — Arashi Dam & Canyon (`c4-arashi-dam`)

### 4.1 Identity & Aesthetic Direction
- **Flagship Look:** **Dusk** (`defaultLook: 'dusk'`, `biome: 'coastal'`). Deep violet-indigo twilight sky, warm amber horizon band, massive illuminated concrete hydro-dam wall, volcanic gorge rock faces, warm sodium tunnel lighting, steel spillway gates, and glowing cyan hazard beacons reflecting off damp canyon asphalt.
- **Core Thesis:** *Peak vertical drama (`24 m` elevation range) — climbing a mountain gorge to race across a narrow hydroelectric dam crest, splitting into twin rock-bored tunnels, and plunging down terraced canyon sweepers.*
- **Length & Pace:** `2,700 m` (`±40 m`), target solo AI lap `45 s` (`shinkai-rs`) / `40 s` (`solstice-lm`), `defaultLaps: 3` (`~2:15` race).
- **Elevation:** `y = 0.0 m` (Gorge Floor / Powerhouse) → **`+24.0 m`** (Dam Crest & Reservoir Rim) — highest elevation swing in the game.

### 4.2 Road Profiles (`direction: 1` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `gorgeStart4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Powerhouse Valley Start/Finish |
| `damCrest11` | `11.5 m` | 2 (`-2.8, +2.8`) | Exposed narrow hydro-dam crest straight (max optical speed) |
| `tunnelBore10` | `10.5 m` | 2 (`-2.5, +2.5`) | Narrow inner rock-bored split tunnel |
| `gallery13` | `13.0 m` | 3 (`-4.0, 0, +4.0`) | Outer open-balcony reservoir tunnel & canyon straights |
| `canyonApron18` | `18.0 m` | 4 (`-6.2, -2.0, +2.0, +6.2`) | Flared canyon braking & split entry aprons |
| `hairpin19` | `19.0 m` | 4 (`-6.5, -2.2, +2.2, +6.5`) | Steep terraced switchback hairpins (`R = 26–30 m`) |

### 4.3 Section-by-Section Walkthrough (`2,700 m`, `9` Sharp Corners, `52% L / 48% R`)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Powerhouse Tailrace Straight** *(Start/Finish)* | `0–290 m` (`startS = 110`) | `16.0 m` → `13.0 m` | Dead straight aiming straight up at the illuminated **Arashi Concrete Arch Dam** towering `+24 m` ahead across the gorge | `0.0 m` | Immediate visual hook on the starting grid: you see the dam crest road you will drive across 20 seconds later. |
| **S1. East Canyon Climb** | `290–720 m` | `13.0 m` → `18.0 m` → `13.0 m` | Fast right-left climbing esses (`R = 72 m` `70° R` → `R = 64 m` `80° L`, steady `+6.8%` grade) climbing halfway up the gorge wall | `0 → +14.0 m` | High-torque uphill climb where `Strada EVO` and `Breaker GT` shine off the line; terraced concrete rock-bolt walls on right, deep gorge river below on left. |
| **S2. Intake Switchback & Rim Climb** | `720–1,060 m` | `19.0 m` hairpin → `13.0 m` climb | Flared `R = 28 m` (`145° R`) drift hairpin carved into the cliff buttress → `+6.5%` climb (`R_crest = 580 m`) up to reservoir level | `+14.0 → +24.0 m` | First drift-beats-grip hairpin (`right-handed`, contrasting with Kurogane's left-heavy bias); exits straight onto the dam apron. |
| **S3. Arashi Dam Crest Drag** | `1,060–1,350 m` | `11.5 m` → `18.0 m` flare | `290 m` narrow `11.5 m` road running directly atop the curved concrete dam crest (`R = 320 m` subtle curve) — open reservoir water on right, sheer `24 m` drop down the spillway on left | `+24.0 m` | Signature optical-speed rush: close intake gate towers, amber dusk lamps strobing past, flaring to `18 m` at `J1_TUNNEL_SPLIT`. |
| **S4. Twin Rock-Bored Split Tunnels** | `1,350–1,760 m` | **Split:** `damTunnelWest` (`10.5 m` dark rock bore) vs `damTunnelEast` (`13.0 m` open-arch reservoir gallery) | **Official `legalSplit` (`~340 m`):** `damTunnelWest` cuts straighter inside the mountain (`R = 110 m`, `10.5 m` tight walls, rhythmic sodium light rings + `tunnelLighting` bodywork sweep); `damTunnelEast` swings wider outside (`R = 62 m` → `R = 70 m`, `13 m` wide) with panoramic open rock arches overlooking the dusk reservoir. | `+24.0 → +18.0 m` (`-2.5%` descent inside tunnels) | Clean pace parity (`< 0.4 s` delta); West rewards clean solitary lines and tight wall-skimming, East gives two-wide overtaking room and clear exit sightlines into `J2_TUNNEL_REJOIN`. |
| **S5. Spillway Plunge & Canyon Jump** | `1,760–2,150 m` | `13.0 m` → `18.0 m` landing | Fast `-6.5%` approach (`190 m` straight out of tunnel rejoin) → short `+7.5%` spillway bridge lip (`R_crest = 22 m`, flagged jump at `y = +14.5 m`) plunging down to `y = +4.0 m` gorge terrace (`135 m` landing runout) | `+18.0 → +14.5 → +4.0 m` | **Climax Jump:** `~1.10–1.30 s` airtime leaping across the illuminated spillway chute straight toward the **68 m Gorge Relay Mast & Substation** on the far bluff. |
| **S6. Gorge Terraces & Return Sweep** | `2,150–2,700 m` | `19.0 m` hairpin → `13.0 m` → `16.0 m` | Flared `R = 26 m` (`140° L`) lower gorge drift hairpin → `-5.0%` descent (`+4 → 0 m`) through rapid `R = 52 m` (`65° R`) → `R = 68 m` (`55° L`) canyon exit onto `S0` | `+4.0 → 0.0 m` | Second drift-beats-grip hairpin (`left-handed`), balancing S2's right hairpin, flowing into a flat-out dusk canyon sprint to the finish. |

### 4.4 Hero Assets, Motion Rig & District Passes (`A0`–`A6`)
- **Landmarks:** **Arashi Concrete Arch Dam** (curved stepped concrete face with 4 illuminated spillway bays & crest intake towers), **Gorge Suspension Footbridge** spanning overhead at `S1`, **68 m Canyon Hydro Relay Mast** behind `S6` hairpin, **Powerhouse Turbine Hall** flanking `S0`.
- **Motion (`arashiMotion.ts`):** Dusk aerial cable-car gliding across the gorge above `S0`/`S1` (`t ~ 16–22 s`), animated intake warning beacons, rotating ventilation fans inside `damTunnelWest`, subtle animated spillway water-foam ribbons (`MeshBasicMaterial` UV scroll, zero heavy particles) down the dam face.
- **Atlas (`src/ui/atlas.ts`):** Code `C4 / 2.70 km`, ratings `Speed 4, Technicality 5, Elevation 5, Tightness 5`, 3 photos (`arashi-dam-crest.webp`, `arashi-split-tunnels.webp`, `arashi-spillway-jump.webp`).

---

## 5. Course 5 — Yotsuba Metro Circuit (`c5-yotsuba-metro`)

### 5.1 Identity & Aesthetic Direction
- **Flagship Look:** **Golden Hour** (`defaultLook: 'goldenHour'`, `biome: 'neoTokyo'`). Low warm amber late-afternoon sun slicing across terraced commuter rail trenches, long slate-blue building shadows, early-evening storefront signs lighting up, glazed pedestrian skybridges, and damp gold-tinted street reflections.
- **Core Thesis:** *A tight, relentless technical street & transit-trench circuit (`2.25 km`, `10` corners) featuring the game's first **3D vertically stacked `legalSplit`** — designed explicitly so nimble/drift cars (`Kanjo R`, `Breaker GT`, `Strada EVO`) can genuinely challenge and beat hypercars (`Vector S`, `Solstice LM`) over a lap.*
- **Length & Pace:** `2,250 m` (`±40 m`), target solo AI lap `39 s` (`shinkai-rs`) / `36 s` (`solstice-lm`), `defaultLaps: 4` (`~2:35` race — fast lap turnover amplifies overtaking and split mind-games).
- **Elevation:** `y = -6.0 m` (Sunken Metro Trench) → `0.0 m` (Street Grid) → `+8.0 m` (Elevated Station Overpass) (`14.0 m` vertical range).

### 5.2 Road Profiles (`direction: 1` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `metroBlvd4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Start/Finish Concourse & Plaza Return |
| `alley12` | `12.0 m` | 2 (`-3.0, +3.0`) | Tight shopping alleys & sunken rail trench |
| `deck11` | `11.5 m` | 2 (`-2.8, +2.8`) | Narrow upper split arcade deck |
| `plaza17` | `17.5 m` | 4 (`-6.0, -2.0, +2.0, +6.0`) | Flared double-apex chicane & corner aprons |
| `hairpin19` | `19.0 m` | 4 (`-6.5, -2.2, +2.2, +6.5`) | Station Turnaround & Trench Exit hairpins |

### 5.3 Section-by-Section Walkthrough (`2,250 m`, `10` Sharp Corners, `49% L / 51% R`)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Yotsuba Concourse** *(Start/Finish)* | `0–250 m` (`startS = 100`) | `16.0 m` → `17.5 m` | Crisp urban launch straight under a vaulted golden-glass transit concourse into an early braking zone | `0.0 m` | Fast pack launch straight into Turn 1 (`150 m` / `75 m` boards right after the concourse) so grid order reshuffles immediately. |
| **S1. Arcade Grid Esses** | `250–610 m` | `17.5 m` → `12.0 m` → `17.5 m` | Tight `R = 34 m` (`90° R`) → `90 m` narrow `12 m` sunlit market alley → `R = 32 m` (`90° L`) → `85 m` cross-street → `R = 36 m` (`90° R`) | `0.0 m` | Classic dense urban canyon rhythm with Akiba-level peripheral speed, but with **flared `17.5 m` corner mouths** so two-wide passes stick cleanly. |
| **S2. 3D Stacked Split: Sunken Trench vs Upper Arcade** | `610–1,060 m` | `17.5 m` → **Split:** `trenchLower` (`12.0 m`, dives `0 → -6.0 → 0 m`) vs `arcadeUpper` (`11.5 m`, climbs `0 → +4.5 → 0 m` directly offset/stacked) → `18 m` rejoin | **Official 3D-Stacked `legalSplit` (`~360 m`):** `trenchLower` plunges `-7.0%` into an open-top sunken metro cutting alongside moving commuter trains (`R = 52 m` gentle sweep); `arcadeUpper` climbs `+5.5%` onto a tight elevated glass-sided sky-deck (`R = 40 m` + `R = 42 m` technical chicane) crossing partially above the trench (`>= 7.5 m` vertical clearance where footprints overlap!). | `0 → -6.0 → 0 m` (lower) / `0 → +4.5 → 0 m` (upper) | **Signature Innovation:** First vertically separated split in the game. Lower trench is slightly longer (`+15 m`) with faster sweeping speed and moving trains beside the barrier; upper deck is shorter with tighter golden-hour skyline sightlines. |
| **S3. Central Station Hairpin** | `1,060–1,310 m` | `19.0 m` hairpin → `12.0 m` | Heavy braking straight out of `J2_METRO_REJOIN` into `R = 26 m` (`170° L`) drift hairpin wrapping the Yotsuba Clock Plaza | `0.0 m` | Deepest braking zone on the track (`< 100 km/h` apex); huge drift-beats-grip advantage (`Kanjo R` & `Breaker GT` gain `0.5–0.8 s` here). |
| **S4. Golden Overpass & Transit Hop** | `1,310–1,680 m` | `12.0 m` → `17.5 m` landing | `+6.5%` climb up to `y = +8.0 m` spanning the main metro rail yard → `240 m` straight viaduct → flagged `R = 24 m` crest hop (`+7.5%` lip → `-8.0%` landing ramp, `~1.0 s` air) back down to `y = 0 m` (`105 m` runout) | `0 → +8.0 → 0.0 m` | Shorter, punchier urban jump flying past the **Yotsuba Clock Tower** and golden-hour commuter rail canopy straight into the Plaza Chicane. |
| **S5. Plaza Double-Apex Chicane** | `1,680–1,990 m` | `17.5 m` → `19.0 m` | Technical `R = 34 m` (`85° R`) → `40 m` link → `R = 28 m` (`115° L`) → `R = 38 m` (`75° R`) plaza complex | `0.0 m` | Rapid left-right-left weight transfer that rewards short-wheelbase turn-in and brake-drift chaining; prevents pure top-speed cars from running away. |
| **S6. Twilight Boulevard Sprint** | `1,990–2,250 m` | `16.0 m` | `R = 55 m` (`45° L`) sweeping onto the `S0` concourse straight (`260 m` drag to the line) | `0.0 m` | Short sprint to the line so any exit-speed advantage out of `S5` decides photo finishes. |

### 5.4 Engine Pre-Requisite for Course 5's 3D-Stacked `legalSplit`
Before starting C5 Milestone 1, verify two `NetworkRoute` invariants with a unit test in `test/legalSplits.test.ts`:
1. **`NetworkRoute.project()` vertical disambiguation:** Confirm that when `trenchLower` (`y = -6 m`) and `arcadeUpper` (`y = +4.5 m`) share nearby XZ coordinates (`>= 10.5 m` vertical separation), `project()`'s vertical penalty cleanly locks each car to its own vertical level and never snaps a trench car onto the upper split edge.
2. **`routeValidator.ts` deck-clearance on legal branches:** Confirm that `CompiledRibbonSegment` clearance checks run between `mainEdgeIds` and `branchEdgeIds` (excluding only the shared `J1`/`J2` mouth triangles), enforcing `MIN_DECK_SURFACE_CLEARANCE >= 5.0 m` and `MIN_DECK_HEADROOM >= 3.0 m` where the two split legs cross or overlap in XZ.

### 5.5 Hero Assets, Motion Rig & District Passes (`Y0`–`Y6`)
- **Landmarks:** **Yotsuba Central Glass Concourse** (vaulted arched steel-and-glass shed over `S0`), **Yotsuba Clock Tower** (`62 m` warm limestone & gold-lit dial behind `S4` jump), **Sunken Metro Yard** with concrete retaining cantilevers and overhead catenary gantries.
- **Motion (`yotsubaMotion.ts`):** Dual-direction commuter trains running inside the `S2` sunken trench alongside `trenchLower` (`t ~ 13–17 s` on Lap 1), animated golden-hour station departure tickers, gentle concourse banner sway.
- **Atlas (`src/ui/atlas.ts`):** Code `C5 / 2.25 km`, ratings `Speed 3, Technicality 5, Elevation 4, Tightness 5`, 3 photos (`yotsuba-concourse.webp`, `yotsuba-trench-split.webp`, `yotsuba-plaza.webp`).

---

## 6. Phased Delivery Plan & Acceptance Gates

Build courses sequentially using the two-milestone gated model proven on Kurogane Ridge (never build art before greybox gameplay passes telemetry!):

| Phase | Deliverable | Lane | Exit Gate |
|---|---|---|---|
| **Pre-Req** | Complete [C1-C2-POLISH-SPEC.md](C1-C2-POLISH-SPEC.md) Part A (`A1` backed chevrons, `A2` `guessedGantries` hook) & Part B (`B1` car-aware AI cornering, `B2` AI hairpin drift) | Lane 2 → Lane 3 | `npm run test:full` + `parity.mjs` green; `0` wall hits across all 6 `ROSTER` cars on C1 & C2. |
| **C3-M1** | `c3-minato-interchange` greybox (`minatoInterchangeDef.ts`, `plan-course-3.mjs`, `plan.svg`, `minatoInterchangeRoute.test.ts`, `minatoInterchange.test.ts`) | Lane 3 | 0 mm seams, `>= 7.8 m` 3-tier headroom, asymmetric split `< 0.5 s` delta, jump air `>= 1.1 s`, 6-car pack `0` walls/contacts/resets, `parity.mjs` green. |
| **C3-M2** | `minato-interchange` daylight harbour art pass (`minatoKit.ts`, `minatoMotion.ts`, `M0`–`M6`, `atlas.ts`, 4 `.webp` shots) | Lane 2 | Cold Lap 1 chase-cam review (`daylight` flagship + `night`/`dusk`/`goldenHour` + `gfx=low`); GPU `<= 3.8 ms` med / `<= 1.4M` tris. |
| **C4-M1** | `c4-arashi-dam` greybox (`arashiDamDef.ts`, `plan-course-4.mjs`, `plan.svg`, tests) | Lane 3 | `24 m` vertical profile validated, twin tunnel split `< 0.4 s` delta, S2 & S6 drift beats grip, spillway jump `>= 1.1 s` air, `test:full` + `parity.mjs` green. |
| **C4-M2** | `arashi-dam` dusk dam & canyon art pass (`arashiKit.ts`, `arashiMotion.ts`, `A0`–`A6`, `atlas.ts`, 4 `.webp` shots) | Lane 2 | Cold Lap 1 chase-cam review (`dusk` flagship + 3 other looks + Low); `tunnelLighting` works cleanly in `damTunnelWest`; GPU within budget. |
| **C5-M1** | 3D-stacked `legalSplits` verification in `test/legalSplits.test.ts` + `c5-yotsuba-metro` greybox (`yotsubaMetroDef.ts`, `plan-course-5.mjs`, tests) | Lane 3 | Stacked split `project()` + headroom validated, `Kanjo R`/`Strada EVO`/`Breaker GT` within `< 1.8 s` of `Solstice LM` on `2.25 km` loop, `test:full` + `parity.mjs` green. |
| **C5-M2** | `yotsuba-metro` golden-hour art pass (`yotsubaKit.ts`, `yotsubaMotion.ts`, `Y0`–`Y6`, `atlas.ts`, 4 `.webp` shots) | Lane 2 | Cold Lap 1 chase-cam review (`goldenHour` flagship + 3 other looks + Low); GPU `<= 3.8 ms` med (strictly avoid Shinkai's `2.25M`-tri bloat by using modular `Harbour` blocks + distance-capped skyline). |

---

## 7. Standard Cold-Lap Human Playtest Protocol (All New Courses)

Run `?mute&track=<id>&seed=1234` (plus one run in `breaker-gt` and one in `solstice-lm`):
1. **Cold Lap 1 Readability:** Can every corner with `R <= 45 m` be braked cleanly on sight using only `150 m` / `75 m` boards, backed chevrons, and horizon landmarks (zero HUD/minimap memorization)?
2. **Split Fork A/B:** Drive main leg on Lap 1 and branch leg on Lap 2; confirm `WRONG WAY` never triggers, `R` resets stay on the active branch, and both routes feel tactically distinct yet competitive.
3. **Drift & Jump Payoff:** Confirm `Shift` handbrake drifts noticeably reward tight hairpins (`R <= 34 m`) and boosting across the flagged jump creates a genuine landing-braking dilemma into the following corner.
4. **Look & Quality Parity:** Spot-check flagship look, `daylight`, and `night` on both `gfx=high` and `gfx=low` for floating geometry, z-fighting, dark unlit portals, or leaked gantry text.
