# Kurogane Ridge & Viaduct — District Pass Plan (`c2-kurogane-ridge`)

The area-by-area plan to bring **Kurogane Ridge & Viaduct** (`2.85 km`, flagship **Night** look, **NFS Heat × 2F2F × 2045 Futurism** coastal touge & viaduct identity) up to the authored district density of Shinkai Bay's Phase 7 passes, layered cleanly on top of Milestone 2 ([kuroganeKit.ts](../../../src/render/kuroganeKit.ts), [kuroganeMotion.ts](../../../src/render/kuroganeMotion.ts)).

Edge IDs, `s`-ranges, and sightlines follow [CONCEPT.md](CONCEPT.md), [plan.svg](plan.svg), and [kuroganeRidgeDef.ts](../../../src/track/kuroganeRidgeDef.ts).

---

## 1. What Looks Copy-Pasted Today (Post–Milestone 2 Gaps)

Milestone 2 delivered the core track-attached hero structures (`S2` Cliff Gallery ribs, `S3` split divider & `J1_SPLIT` gantry, `S5` cable-stayed pylons/cables, 95 m Coastal Observatory Spire, `S0` pit canopy, bay water/seawall, ferries, offshore wind turbines, and Ridge Coastal Express), plus the 1080p loading poster and `C2` wordmark. Outside those footprints, however, the city still falls back to generic procedural scatter (`emitNeoTokyoBuilding`):

1. **Undifferentiated tower scatter around mountain curves:** `S1` Viaduct Climb, `S2` Cliff Gallery bay-side arches, and `S4` Switchback curves are flanked by generic gridded high-rises instead of coastal volcanic basalt cliffs, mountain tuning workshops, and stepped hillside terraces.
2. **Crowded `S2` sea-side vista:** Tall procedural towers stand directly outside `s2CliffGallery`'s open southern colonnade arches (`z ~ -415`), blocking what should be an open bay & downtown skyline overlook.
3. **Understated `S0` Start Paddock:** Compared to Shinkai Boulevard + Civic Plaza, Kurogane Causeway lacks spectator grandstands, crew garages (`REDSHIFT`, `PIXEL RIOT`, `APEX//01`), a causeway gateway frame, and parked tuner car meetups.
4. **Bare rooftops on `S3` Ridge Expressway:** Driving `+14..+16 m` up `s3aRidgeClimb` and across `ridgeUpper`/`ridgeLower` looks across empty concrete boxes rather than expressway rooftop chillers, helipads, curved neon billboards, and a real Ridge Express station platform.
5. **Generic `S5b` / `S6` waterfront plots:** A plain tiled corner box sits beside the `S5b` landing turn, and `S6` Promenade mixes generic skyline towers right against the seawall instead of stepping down to low coastal hotels, cafés, and a small strait marina.
6. **Fallback Track Select card:** [atlas.ts](../../../src/ui/atlas.ts) shows Shinkai Bay's 3-photo Atlas view, sector map, elevation profile, and ratings, while Kurogane Ridge uses the basic fallback panel.

---

## 2. Principles, Skyline Composition & Budget

### Design Principles
1. **Coastal Volcanic Touge × 2045 Futurism:** Dark wet basalt (`0x19202a..0x384658`), brushed weathered concrete, smoked curtain glass, timber/masonry coastal terraces, and disciplined electric cyan / sodium amber / magenta edge accents — readable across `night`, `dusk`, `goldenHour`, and `daylight` on both `gfx=high` and `gfx=low`.
2. **Sightlines stay sacred:** Keep `S2`'s southern arches open toward the inner bay, keep the `S3a`–`S3` hillside open toward the `y = +23 m` Ridge Express, keep the `S4c` exit open onto the Kurogane Span, and keep the entire `S5` → Observatory Spire (`(-137.0, 427.5)`) cone clear.
3. **No Shinkai asset copy-paste:** Reuse the architecture (`districtPasses/`, `buildingKit`, `Harbour`, `CityBatches`, `smartInfrastructure` shaders) while authoring coastal/mountain geometry and Kurogane signage (never `Akiba`, `Shuto`, or `Pier 7` labels).
4. **Visual only:** Zero changes to road geometry, `legalSplits`, Rapier colliders, fixed-step simulation, `flatGolden.json`, parity, or Shinkai Bay's deterministic `cityPlan.ts` RNG streams.
5. **Frame-time budget (`<= 2 fps` per pass on High):** Batch into `CityBatches` or single-material `Harbour` meshes (`userData.disposeMaterial = true`), zero per-frame allocations, and gate heavy shaders/particle crowds off `gfx=low`.

### Skyline Composition
- **South Hero Anchor:** **95 m Coastal Observatory Spire** (`(-137.0, 427.5)`) on its headland surrounded by water on three sides, crowned with an animated sweep beacon.
- **Inner-Bay Downtown Cluster (`x ∈ [-165, -30], z ∈ [-295, -20]`):** Concentrate `16–30` storey illuminated glass/steel office and hotel towers north-west of `S0`/`S6` so `S6` Promenade and `S0` Causeway drive straight into a dense vertical wall of light.
- **Coastal & Ridge Step-Down:**
  - `S6` Waterfront frontage caps at **3–6 storeys** behind the promenade.
  - Under-deck zones along `S2` (south bay side) and `S3` (`s3aRidgeClimb`, `ridgeUpper`, `ridgeLower`, `s3bSplitExit`) cap at **`<= 12 m`** (`y < roadY - 2 m`) with sculpted rooftop mechanical detail.
  - Outer mountain flanks (`S1` north, `S2` north, `S4a`–`S4c` ridge slopes) replace skyline boxes with stepped basalt cliffs and 2–4 storey terraced hillside buildings.

---

## 3. Area-by-Area District Passes (Driving Order)

### Area 1 (`K1`): Kurogane Causeway & Midnight Start Paddock — `S0` (`s = 0..310 m`, `y = 0 m`)
*Wide coastal launch drag framed between a bustling midnight race paddock on the left and open seawall water on the right.*

- **Zone:** `s0Causeway` (`x = 0`, `z = 0..-310 m`), west frontage (`x ∈ [-52, -11]`), east seawall (`x ∈ [+11, +18]`), backed by the Inner-Bay Downtown Cluster (`x ∈ [-165, -35]`).
- **West Paddock (`x ∈ [-44, -12], z ∈ [-235, -30]`):**
  - Replace random street-row buildings along `z = -205..-55` with an authored **Midnight Start Paddock** terrace:
    - Three crew-branded tuning pit bays (`REDSHIFT`, `PIXEL RIOT`, `APEX//01`, matching existing crew liveries and `garageClub`/`tuningGarages` language) extending the Milestone 2 pit canopy (`z = -155..-75`).
    - Cantilevered concrete **Spectator Grandstand** overlooking the starting grid (`s = 110 m`, `z = -110`), tiered seating, dark glass press/timing booth, and lightweight crowd silhouettes on `gfx=high`.
    - Static parked tuner cars in angled paddock stalls + animated start-marshal flagger (`crowd.visible` gated / camera-safe distance).
- **Causeway Approach & East Seawall (`z = -295..0`):**
  - Restyle the east promenade strip (`x = +12..+17.5`) with timber/concrete seawall deck bays, race-event banner pylons along the lamp line, and continuous warm sodium / cyan under-rail wash.
  - Place a **Causeway Gateway Portal Frame** across `s0Causeway` near `z = -255` (well clear of the `s = 110 m` start gantry) marking the transition out of the city straight onto the Viaduct Climb.
- **Setback Skyline:** Step back `row 1`/`row 2` downtown towers west of `x = -48` (`z = -280..-20`) so they form a towering backdrop above the pit bays without crowding the 16 m causeway walls.

### Area 2 (`K2`): Basalt Escarpment & Viaduct Climb — `S1` (`s = 310..639 m`, `y = 0 → +14 m`)
*Carving away from the neon flatlands up onto volcanic coastal bedrock toward the cliff portal.*

- **Zone:** `s1ViaductClimb` (`(0, -310)` sweep left to `(-260, -430)`).
- **Mountain & Terrain Massing:**
  - Replace procedural high-rises on the outer north/east flank (`R > 120 m` outside the sweeper, `z ∈ [-475, -325]`) with multi-tiered **Volcanic Basalt Cliff Outcrops** rising from `y = -0.3 m` up to `y = 32..42 m`, terraced with concrete shotcrete rock-bolted ribs and diagonal drainage chutes.
  - On the inner concave curve (`x ∈ [-240, -55], z ∈ [-405, -325]`), place a low (`<= 8 m`), wide **Coastal Tunnel Ventilation & Power Substation** yard (cooling towers, chain-link yard, amber warning beacons, power transformers) sitting below viaduct deck level (`y = 6..12 m`) so drivers look *down* across industrial rooftops onto the downtown cluster.
- **Hero Set Piece — S2 Gallery Mouth (`(-260, -430)`):**
  - Monumental cantilevered rock-cut concrete headwall anchoring the cliff mountainside into the `u = 0` entry of `s2CliffGallery`, accented with vertical amber/cyan hazard chevrons and recessed floodlights washing the dark rock face.

### Area 3 (`K3`): Kurogane Cliff Gallery & Touge Overlook PA — `S2` (`s = 639..979 m`, `y = +14 m`)
*High-speed rock-cut optical strobe giving way to an elevated coastal parking area overlooking the bay.*

- **Zone:** `s2CliffGallery` (`(-260, -430) → (-527.5, -410.8)`).
- **South Bay Vista Cleanup (`z ∈ [-415, -365], x ∈ [-420, -260]`):**
  - Cap or replace `streetRow` buildings immediately south of `s2CliffGallery`'s open colonnade arches (`u = 0..112 m`) to **`<= 11.5 m`** (`y_top < 14 m` deck), dressed with industrial cooling fans and flat coastal roofs so looking left out the colonnade frames open water and the distant downtown towers cleanly.
- **Gallery Interior Upgrade (`u = 0..112 m`):**
  - Add rotating recessed ceiling exhaust fans (reusing the `smartInfrastructure.ts` spinning rotor/shader technique) and wire `tunnelLighting` sampling along `s2CliffGallery`'s covered gallery interval (`u = 0..112 m`) so cars sweeping under the cyan/amber colonnade ribs catch synchronized specular light waves across their bodywork.
  - Add layered basalt overhang crags rising to `y = +38 m` above the north cliff roof (`z = -445..-505`) so the gallery visibly tunnels through a mountain shoulder rather than freestanding slabs.
- **Hero Set Piece — Touge Overlook Parking Area (`(-435, -482)`, outer north bend of chicane `u ~ 155..235 m`):**
  - Dedicated coastal rest-deck terrace built flush at `y = +14 m` behind the chicane's outer north barrier: glazed cantilevered **Coastal Vending & Timing Kiosk**, string-lit timber overlook deck looking north-west, 4 parked touge tuner cars, tower floodlights, and a tall braced **Mountain Radio Relay Mast** silhouette on the ridge crest behind (`y = +48 m`).

### Area 4 (`K4`): Ridge Expressway, Dual Split & Rail Interchange — `S3` (`s = 979..1484 m`, `y = +14 → +16 m`)
*Elevated rooftop canyon leading into the signature 2-way split with the Ridge Coastal Express sweeping alongside.*

- **Zone:** `s3aRidgeClimb`, `jSplitMain`, `ridgeUpper`, `jRejoinMain`, `jSplitBranch`, `ridgeLower`, `jRejoinBranch`, `s3bSplitExit` (`x ∈ [-610, -475], z ∈ [-415, +90]`).
- **Under-Deck Rooftop Expressway Layer:**
  - Cap buildings adjacent to the `y = +14..+16 m` elevated corridor at **`<= 12.5 m`** (`row 0`) and `18–26 m` setback (`row 1`) with expressway-oriented rooftop furniture (reusing `skyway.ts` / `stationArt.ts` roof kits): glowing rooftop billboards facing the viaduct, cylindrical water tanks, HVAC banks, and illuminated concrete helipad decks.
  - Keep the entire `x ∈ [-606, -536], z ∈ [-420, -240]` hillside clear so the `y = +23 m` viaduct stays 100% visible.
- **Hero Set Piece — Kurogane Ridge Interchange Station (`x = -605, z = -345..-255, y = +23 m`):**
  - Upgrade the Milestone 2 hillside rail viaduct beside `s3aRidgeClimb` with a sleek cantilevered glass-and-steel **Elevated Commuter Station** (`Kurogane Ridge Stn`): glazed barrel roof, illuminated cyan/amber platform edge strip lights, pedestrian stair tower grounded to `y = 0`, and rhythmic departure status bars synced to the `t ~ 19–22 s` passing sweep of the *Ridge Coastal Express*.
- **Split Island Telemetry Core (`x = -527.5, z = -188..-38`):**
  - Enrich the central divider pier between `ridgeUpper` and `ridgeLower` with recessed illuminated split-route telemetry monoliths, glass bridge walkways spanning the concrete core at `y = +12 m`, and an overhead **`J2_REJOIN` Transition Arch** on `s3bSplitExit` warning merged traffic of the tight `S4a` braking zone ahead.

### Area 5 (`K5`): Terraced Switchback Village & Drift Terraces — `S4` (`s = 1484..1905 m`, `y = +16 → +10 m`)
*Stepped coastal hillside neighbourhood hugging the retaining walls around two tight drift hairpins.*

- **Zone:** `s4aSwitchback1` (`R = 26 m` left hairpin), `s4bChute` (`-4.5%` terraced descent), `s4cSwitchback2` (`R = 29 m` right hairpin), spanning `x ∈ [-545, -340], z ∈ [-60, +160]`.
- **Stepped Hillside Buildings & Retaining Terraces:**
  - Suppress tall `emitNeoTokyoBuilding` towers inside the `S4` footprint (`TAKEN` apron expanded cleanly across the terraced hillside bends) and emit authored **2–4 storey Coastal Hillside Structures** seated directly on stepped basalt plinths at `y = 0 m`, `y = +6 m`, and `y = +10 m`: dark-slate coastal townhouses, small neon corner ramen/tuner shops, rock-cut retaining arches, and warm sodium lantern staircases climbing between tiers.
- **Drift Hairpin Surface & Wall Upgrades:**
  - Add layered **drift-corner tyre rubber & apex kerbing decals** (`tuningGarages.ts` radial/arc decal pattern) on the flared aprons of `S4a` (`u = 45..100 m`) and `S4c` (`u = 28..88 m`).
  - Upgrade outer-parapet single chevrons on both `R = 26 m` and `R = 29 m` hairpins to stacked **double-height holographic corner chevrons** (`emitDoubleCornerChevron`) in amber/cyan so the full sweep angles read at 250 km/h from `s3bSplitExit`.
- **Bridge Reveal Gate:** Keep plots immediately south-east of `s4cSwitchback2` (`x ∈ [-360, -295], z ∈ [-45, +20]`) low (`<= 6 m`) so exiting the final switchback blasts straight onto the `S5` cable-stayed deck with full sightline to both 45 m A-frame pylons.

### Area 6 (`K6`): Kurogane Span, Observatory Headland & Coastal Promenade — `S5–S6` (`s = 1905..2847 m`, `y = +10 → 0 m`)
*Climax flight off the suspension span toward the Observatory Spire, diving past a harbour marina and rushing home along the illuminated seawall.*

- **Zone:** `s5BridgeJump`, `s5bCoastalTurn` (`(-163, 371)`), and `s6Promenade` (`→ (0, 0)`).
- **Observatory Headland & Plaza (`(-137.0, 427.5)`):**
  - Dress the basalt headland around the 95 m Coastal Observatory Spire with a circular coastal plaza apron (`y = +0.1 m`), radiating walkway lighting bollards, coastal cypress/palm cluster, and a **rotating lighthouse sweep beam** atop the Spire (`y = 74 m`, animated in `kuroganeMotion.ts` on `gfx=high`) that skims across the bay mist.
- **Kurogane Strait Marina (`x ∈ [-245, -95], z ∈ [+195, +375]`):**
  - Replace the generic box near `s5bCoastalTurn` with a bespoke 2-storey **Timber & Glass Harbour Marina Clubhouse**, stepped boat slips extending from the north-west strait quay (`(-240, 198)..(-186, 404)`), moored rocking night yachts (reusing `harbourArt.ts` hull kit without exceeding draw budget), and warm pier lanterns reflecting in the strait beside the `s5BridgeJump` landing runout.
- **Promenade Hotels & Cafés (`S6` west frontage, `x ∈ [-90, -11], z ∈ [-5, +350]`):**
  - Follow Shinkai's `waterfrontArea` model with nocturnal coastal flair: replace generic office towers immediately west of `s6Promenade` with **3–6 storey boutique coastal hotels, terrace cafés, and late-night car clubs** featuring backlit glazed lobbies, cantilevered canopies, and timber boardwalk railings. Keep `row 1` taller towers stepped back north of `z = -20` so the open south-west coast breathes.
- **Headland Beacon (`S6` `R = 95 m` bend):** Place a slim architectural **Coastal Point Light** (`16 m` concrete/cyan beacon column) on the outer seawall point at `(18, 285)` framing the transition from the bay sweep onto the flat-out finish drag.

---

## 4. Landmarks & Moving Activity Upgrade Matrix

| Element | Milestone 2 Baseline | District Pass Target |
|---|---|---|
| **95 m Coastal Observatory Spire** (`(-137, 427.5)`) | Obsidian/silver shaft, double cyan/magenta halo rings, basalt plinth | Add landscaped Observatory Plaza, coastal palms, plaza bollards & animated sweep beacon (`gfx=high`) |
| **Kurogane Span** (`s5BridgeJump`) | Twin 45 m A-frame pylons, stay cables, deck edge rails, caissons | Add water-level pylon wash floods, under-span navigation marker lights, and north/south shore abutments |
| **Ridge Coastal Express** (`y = +23 m`) | 3-car express sweeping portal-to-portal at `t ~ 19–22 s` | Add cantilevered **Kurogane Ridge Interchange Station** at `x = -605` with departure indicator lights |
| **Kurogane Bay Ferries** (`y = -1.8 m`) | 2 twin-hull ferries passing beneath `S5` at `t ~ 34–38 s` | Retain timed crossing + pair with moored strait marina yachts near `S5b` |
| **Wind Turbines & Drones** | 3 East bay turbines + 1–3 patrol drones | Add `K3` Touge PA floodlit terrace & `S2` Gallery rotating exhaust fans + dynamic tunnel lighting wave |
| **Crew Pit Bays & Paddock** (`S0`) | Single dark canopy west of `s0Causeway` | Full crew-branded pit terrace (`REDSHIFT`, `PIXEL RIOT`, `APEX//01`), grandstand, parked tuner cars & gateway arch |

---

## 5. Pass `K7` — C2 Track Select Atlas, Photography & Profiling Sign-Off

### Full C2 Track Select Atlas (`src/ui/atlas.ts`)
Mirror `feature()` for `c2-kurogane-ridge` (`C2 / 2.85 km`) instead of falling back to the minimal track card:
- **Wordmark & Ratings:** Reuse the `C2` (`黒鉄峠　湾岸高架線`) badge; add art-directed course meters (`Speed 4`, `Technicality 5`, `Elevation 5`, `Tightness 4`) and personal-best lap readout.
- **Sector Map & Elevation SVG:** Color-code 3 distinct race sectors (`Causeway & Cliff Gallery` cyan, `Ridge Split & Switchbacks` amber, `Kurogane Span & Promenade` magenta), render the `ridgeSplit` dual-branch arc explicitly, dash the `S2` cliff gallery covered interval, plot direction arrows, place 3 sector icons, and render the `0–16 m` vertical elevation profile chart.
- **Three Location Photographs (`public/circuits/`):**
  1. `kurogane-gallery.webp` — `S2` Cliff Gallery colonnade looking out toward the bay & `K3` Touge Overlook PA.
  2. `kurogane-ridge-split.webp` — `S3` `J1_SPLIT` gantry, central telemetry pier & *Ridge Coastal Express* sweeping past Kurogane Ridge Station.
  3. `kurogane-span.webp` — `S5` Cable-Stayed Span framing the Observatory Spire & strait marina.
- Refresh `public/circuits/kurogane-ridge.webp` (1920×1080 loading poster) after `K6` completes so it showcases the finished plaza, marina yachts, and downtown cluster.

### Profiling & Multi-Look Gate
- Measure High and Low frame times via `scripts/gpu-profile.mjs` / `gpu-harness.mjs` before and after each pass (confirming `<= 2 fps` delta per pass on High and zero new shader/pool bloat on Low).
- Spot-check `night` (flagship), `dusk`, `goldenHour`, and `daylight` on both `gfx=high` and `gfx=low`, verifying `R` resets on both split branches and `F` FX toggle cleanliness.

---

## 6. Phased Build Order (One Lane 2 Brief Each)

Every pass is **Lane 2 (Feature, visual only)**, leaving physics, AI, parity, and Shinkai Bay untouched:

| Phase | Scope | Primary Files | Verification |
|---|---|---|---|
| **K0** | Kurogane district plumbing: add `kuroganeArea` zoning metadata, `cityPlan.ts` Kurogane height-cap / terrain replacement hook, and split downtown skyline bounds (`test/cityPlan.test.ts` clean) | `src/track/route.ts`, `src/track/kuroganeRidgeDef.ts`, `src/render/cityPlan.ts`, `src/render/districtPasses/kurogane*.ts` | `npm run build`, `test/cityPlan.test.ts`, `test/kuroganeKit.test.ts` |
| **K1** | **Causeway & Midnight Paddock (`S0`):** crew pit garages, grandstand, parked tuner cars, start banners, causeway arch, downtown skyline cluster | `src/render/districtPasses/kuroganePaddock.ts`, `src/render/networkCity.ts` | `npm run build`, `npm test`, 3 High/Low screenshots (`S0` grid, `S6->S0` skyline) |
| **K2 + K3** | **Basalt Escarpment, Cliff Gallery & Touge Overlook (`S1–S2`):** cliff outcrops, substation, gallery portal + ceiling exhaust fans / `tunnelLighting`, Touge PA overlook & radio mast, low bay-side caps | `src/render/districtPasses/kuroganeRidge.ts`, `src/render/kuroganeKit.ts`, `src/render/cityMotion.ts` | `npm run build`, `npm test`, 3 screenshots (`S1` climb, `S2` colonnade, `S2` PA) |
| **K4** | **Ridge Expressway, Dual Split & Station (`S3`):** capped rooftop furniture & highway billboards, **Kurogane Ridge Station** on `y = +23 m` viaduct, split pier walkways & `J2_REJOIN` portal | `src/render/districtPasses/kuroganeRidge.ts`, `src/render/kuroganeMotion.ts` | `npm run build`, `npm test`, 3 screenshots (`S3a` station reveal, `J1_SPLIT`, `S3b`) |
| **K5** | **Terraced Switchback Village (`S4`):** stepped 2–4 storey hillside houses/garages, lantern stairs, corner apex rubber decals, double-height outer chevrons, clean `S4c` exit reveal | `src/render/districtPasses/kuroganeVillage.ts`, `src/render/kuroganeKit.ts` | `npm run build`, `npm test`, 3 screenshots (`S4a`, `S4b` chute, `S4c` exit) |
| **K6** | **Kurogane Span, Marina & Promenade (`S5–S6`):** Observatory Plaza & animated lighthouse sweep, strait marina clubhouse & yachts, low coastal hotels/cafés, headland beacon | `src/render/districtPasses/kuroganeCoast.ts`, `src/render/kuroganeMotion.ts` | `npm run build`, `npm test`, 3 screenshots (`S5` span, `S5b` marina, `S6` hotels) |
| **K7** | **C2 Atlas, Photography & Profiling:** full `C2` Atlas feature view + 3 location photos + refreshed `kurogane-ridge.webp` + High/Low FPS profile + 4-look & cold-lap sign-off | `src/ui/atlas.ts`, `public/circuits/kurogane-*.webp`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` | `npm run build`, `npm test`, `gpu-profile.mjs`, High/Low + Night/Dusk/Daylight check |
