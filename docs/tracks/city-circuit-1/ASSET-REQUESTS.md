# City Pack Asset Requests — Shinkai Bay Circuit (`c1-shinkai-bay`)

> **Audience:** The **City Pack Agent** working exclusively inside `src/render/` (`cityKit.ts`, `buildingMaterials.ts`, `buildingGeometry.ts`, `buildingPrefabs.ts`, `landmarks.ts`, `streetscape.ts`, `infrastructure.ts`, `cityProps.ts`, `lookPresets.ts`, `renderConfig.ts`, and `docs/screens/day-look/LOOK-SPEC.md`). You do **not** need to read or touch track or physics code; every emitter here takes plain world-space coordinates `(x, y0, z, yaw, ...)` and appends to `CityBatches` (`src/render/cityKit.ts`).
>
> **Art Direction:** Mid-afternoon sunlit Neo-Tokyo (`daylight` preset in `lookPresets.ts`, `LOOK-SPEC.md`): crisp high-key precast concrete (`#c8ced8`), sunlit ceramic/titanium cladding (`#d4dfec`), reflective sky-blue glass (`#5a96c8`), highway emerald green (`#18755b`), and tight electric cyan (`#00e8ff`) / hot magenta (`#ff36c6`) / amber (`#ff9a28`) accents tuned for `bloomThreshold = 1.12`. Sunlit surfaces and painted road markings **must stay below 1.0 brightness** so they never bloom; only deliberate HDR neon strips/beacons exceed `1.12`.
>
> **Lifecycle & Collider Rule:**
> - **Colliders are NOT your job.** Any asset marked **`Needs C1a collider`** below means you build only the visual emitter in `src/render/`; the C1a engine agent builds matching static Rapier colliders separately.
> - Every new shared geometry/material/texture added to `CityKitResources` must be disposed in `CityKitResources.dispose()`, and any custom per-build mesh pushed to `batches.customMeshes` must set `mesh.userData.disposeMaterial = true` when it owns a per-build material so `disposeCityGroup()` stays leak-free (0 leaked GPU objects across races).

---

## 1. Already Covered by the Existing Kit — Do Not Rebuild

Shinkai Bay Circuit directly reuses the following modules already in `src/render/`. Do **not** duplicate them:

| Existing Module | Already Covered Assets Reused As-Is on Shinkai Bay |
|---|---|
| `buildingMaterials.ts` & `buildingGeometry.ts` | 8-style (`4×2`) 2K×1K facade albedo + detail atlases with 3D interior parallax, normal relief, Fresnel specular; chamfered, cylindrical, tapered, wedge, dome, truss-bay, and crown-fin geometries |
| `buildingPrefabs.ts` | All 10 architectural archetypes (`cantilever`, `exoskeleton`, `podium`, `twinBlade`, `monolith`, `cylinder`, `spire`, `skyGate`, `ziggurat`, `pavilion`, `dataVault`), all 4 district style profiles (`downtown`, `commercial`, `industrial`, `waterfront`), and `emitTransitSkytube()` (used for **D3: Civic Skytube**) |
| `landmarks.ts` | All 5 hero landmarks (`broadcastSpire` = **L1**, `transitHub` = **L2**, `helixTower` = **L3**, `megaGate` = **L4**, `expoDome` = **L5**) — already `y0`-aware and batched into `CityBatches` |
| `infrastructure.ts` | `emitMonorailViaduct()` (**D1** over Akiba West St), `emitPedestrianSkybridge()` (**D2** over Neon Arcade St), `emitHarbourIndustrialYard()` (container stacks + gantry cranes along **Kuroshio Docks**), and base arched vault in `emitNeonTunnel()` (**Megablock Bay Tunnel**, extended in **M4** below) |
| `streetscape.ts` | `emitPalmTree()`, `emitStreetTree()`, `emitTrafficSignal()`, `emitTransitShelter()`, `emitSidewalkGuardrail()`, `emitCornerChevron()` |
| `cityProps.ts` | Base 2×2 green highway gantry atlas (`gantrySigns`), 4×2 8-variant holographic sign/blade/corner-chevron atlas (`signs`), and `createCurvedBillboardGeometry()` (`curvedSigns`) |
| `lookPresets.ts` | `daylight`, `goldenHour`, `dusk`, `night` presets and `neoTokyo` / `coastal` / `harbour` biome palettes |

*(Road asphalt, kerbs, 1.2 m precast concrete Jersey barriers, barrier accent lines, 10 m barrier reflector delineators, and the Start/Finish steel truss gantry live in the track mesh module and are handled by C1a.)*

---

## 2. Priority Tier 1 — Must-Have for First Drivable Circuit

Target total budget across all Tier 1 assets: **≤ 7 new draw calls** and **≤ 26,000 new triangles** across the entire 3.06 km circuit (integrated-GPU friendly at 1080p).

---

### M1. Junction Pavement Markings Kit (Crosswalks, Stop Bars & Turn Arrows)

- **Purpose:** Make the six ground-level city intersections (`J1–J6`) read immediately as real Tokyo urban intersections rather than blank grey asphalt slabs, and cue turning lanes cleanly in daylight.
- **Where used & instance count:** Ground intersections `J1` (Civic Cross), `J2` (Akiba Cross — open fork), `J3` (North Tech), `J4` (Skyway Plaza — open rejoin), `J5` (Harbour Gate), `J6` (Bayview Turn).
  - **~18** zebra crosswalk strips (2–4 per intersection mouth)
  - **~14** solid white stop bars (`0.45 m` thick across approaching lanes)
  - **~16** painted white lane turn arrows (straight, left-turn, right-turn, straight+left split at J2)
- **Dimensions & elevation contract:**
  - Zebra crosswalk: `width = roadWidth (12–16 m)`, `depth = 3.2 m` (painted bars `0.5 m` wide on `1.0 m` pitch); sits flat on ground `y0 + 0.022 m` (just above asphalt `y0`, matching road marking height without z-fighting).
  - Stop bar: `width = approachingLanesWidth (6–8 m)`, `depth = 0.45 m`, flat at `y0 + 0.022 m`.
  - Turn arrow decal quad: `1.8 m × 3.8 m`, flat at `y0 + 0.022 m`.
  - All flat (`y0 = 0` on Shinkai Bay, accepts arbitrary `y0` + `yaw`).
- **Extends existing kit:** New small module `src/render/junctionMarkings.ts` (or added to `cityProps.ts`) exporting `emitCrosswalk()`, `emitStopBar()`, `emitLaneArrow()`. Uses a single `512×256` sub-bloom alpha-cutout or alpha-blended `CanvasTexture` atlas (`#f2f6fb` off-white paint multiplied by `RENDER.markingBrightness` so it stays strictly below `bloomThreshold = 1.12` and updates inside `updateCityKitMaterials()`).
- **Collider status:** **Visual only** (no collider).
- **Budget & batching:** **1 new instanced draw call** (`batches.roadDecals` in `cityKit.ts` using a unit XZ plane geometry + `aVariant` 4-tile atlas attribute, `polygonOffset` enabled). **2 tris/instance → ~100 tris total.**

---

### M2. Blocked-Street Barricade Sets (Roadworks, Bollards, Parked Trucks, Port Gate)

- **Purpose:** Visually close off the 7 visible side-street stubs (`J1-N`, `J1-W`, `J3-N`, `J3-W`, `J4-S`, `J5-N`, `J6-E`) so players instantly know the street is blocked for the race while seeing authentic urban street depth continuing behind the closure.
- **Where used & instance count:** **7 blocked side-street mouths** (`width = 12–15 m`), placed at `barricadeSetback = 2.5 m` inside each mouth:
  - **2× Roadworks set** (`J1-N`, `J4-S`): red/white striped interlocking water-filled barriers + steel A-frame sign gantry + flashing amber LED directional arrow board + traffic cones.
  - **2× Concrete + Bollard set** (`J1-W`, `J3-W`): staggered precast concrete Jersey blocks + 6–8 illuminated brushed-steel bollards with amber/cyan ring caps + floating magenta chevron sign.
  - **2× Parked Box Truck / Service Van set** (`J3-N`, `J6-E`): angled low-poly Neo-Tokyo cab-over delivery truck (`6.2 m × 2.3 m × 3.0 m`, pearl white + cyan/orange logistics livery) or municipal service van (`4.8 m × 2.0 m × 2.2 m`) parked across the street flanked by cones and bollards.
  - **1× Port Security Gate set** (`J5-N`): industrial striped boom gate + guard booth + stacked shipping containers (reusing `batches.containers` from `infrastructure.ts`!).
- **Dimensions & elevation contract:**
  - Spans `width = 12.0–15.0 m` across the street mouth, depth `2.0–4.5 m`, height `1.1–3.8 m` (up to `4.5 m` for roadworks arrow gantry).
  - Sits on flat ground (`y0 = 0`, accepts arbitrary `y0` and `yaw`).
- **Extends existing kit:** New emitter set `emitBlockedStreetBarricade(batches, spec)` in `streetscape.ts` (or new `src/render/barricades.ts`). Reuses `batches.dark` (steel frames, bollards, truck chassis/cab), `batches.glow` (amber arrow-board LEDs, bollard light rings, truck hazard lights), `batches.signs` (Variant 4 corner chevron), and `batches.containers` (painted water barriers, truck cargo box, port gate containers — tinted per instance via `b.color`!).
- **Collider status:** **Needs C1a collider** — C1a places a single static `WALL_GROUPS` barrier trimesh across the stub width aligned with the front face of this barricade set (`barricadeSetback = 2.5 m`). City pack builds visuals only.
- **Budget & batching:** **0 new draw calls** (100% composed into existing `dark`, `glow`, `signs`, `containers` batches, or at most **+1 draw call** if adding a striped hazard-panel `CanvasTexture` material). **~450 tris/mouth → ~3,150 tris total.**

---

### M3. Elevated Viaduct & On-Ramp Architectural Kit (Piers, Undersides, Retaining Walls & Sound Walls)

- **Purpose:** Turn the elevated Shuto Skyway (`shutoRamp` → `bayTunnel` → `shinkaiOverpass` → `skywaySweeper` → `harbourJump`) from bare grey fixture boxes into a believable sunlit Tokyo elevated expressway.
- **Where used & instance count:**
  - **Fluted Hammerhead T-Piers (`emitViaductPier`):** **~18 piers** supporting `shutoRamp` (upper half), `bayTunnel`, `shinkaiOverpass` (including the 2 hero piers at `x = ±14 m` framing Shinkai Boulevard!), `skywaySweeper`, and `harbourJump` (upper approach).
  - **Coffered Box-Girder Deck Underside & Fascia Trim:** **~620 m** of elevated viaduct (`bayTunnel`, `shinkaiOverpass`, `skywaySweeper`) + upper ramp/jump spans.
  - **Stepped Concrete Retaining Walls (Abutments):** **2 sloped ramp sections** — `shutoRamp` (`120 m`, rising `y = 0 → 5.5 m` before transitioning to open piers) and `harbourJump` landing descent (`110 m`, dropping `y = 5.5 → 0 m`), both sides = **4 retaining-wall runs**.
  - **Translucent Acoustic Highway Sound Walls:** **~400 m** along outer edges of `shinkaiOverpass` and `skywaySweeper` (`220 m + 173 m`, both sides) — low concrete parapet (`1.2 m`) topped with sleek brushed-steel posts and tinted sky-blue transparent acrylic sound panels (`y = 1.2..2.5 m`) so downtown vistas remain unobstructed!
- **Dimensions & elevation contract:**
  - **Pier:** ground `y0 = 0` up to `deckUndersideY = 7.8 m` (variable `height` parameter `3.5–8.5 m`); shaft `2.2 m × 2.2 m` chamfered concrete column with recessed vertical flutes, concrete plinth `2.8 m × 0.8 m × 2.8 m`, tapered hammerhead cap `9.5 m` wide × `1.1 m` tall × `2.6 m` deep, optional thin cyan/magenta vertical accent strip on hero piers framing Shinkai Boulevard.
  - **Box-girder fascia/ribs:** `slabThickness = 1.2 m` below `deckSurfaceY`, with cross-bracing underside ribs every `12 m` and chamfered outer deck edge lip.
  - **Retaining wall:** sits on ground `y0 = 0`, top follows per-sample ramp slope `y(u)` (`0 → 5.5 m`), sloped precast concrete panels with vertical expansion joints every `6 m` and shadow-line recessed pilasters.
  - **Sound wall:** sits on **elevated deck (`y0 = deckY = 9.0 m`)** right behind the `1.2 m` barrier outer edge; steel H-posts every `4 m`, translucent tinted glass panes (`height = 1.3 m`, `opacity ~ 0.34`, subtle sky specular).
- **Extends existing kit:** New module `src/render/viaduct.ts` (or extended `infrastructure.ts`).
  - Piers & cross-ribs compose into `batches.dark` + `batches.chamfered` (using a light concrete tint) or a shared precast concrete material (`res.concreteMat`, matching `LOOK-SPEC.md` `#c8ced8`).
  - Retaining walls & box-girder undersides emit 1 merged per-build concrete `BufferGeometry` into `batches.customMeshes`.
  - Acoustic sound wall glass panes emit into **1 new instanced/merged transparent glass batch** (or custom mesh with `MeshPhysicalMaterial`/`MeshStandardMaterial`, `transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0.4, depthWrite: false`).
- **Collider status:** **Needs C1a collider** on **piers** (solid `WALL_GROUPS` columns), **deck undersides** (`undersideY` filtered `WALL_GROUPS` slabs), and **retaining wall outer faces** (if reachable); **Visual only** on upper acoustic glass panes (already covered by C1a's `4 m` invisible barrier collider!).
- **Budget & batching:** **+2 to +3 draw calls** (1 merged viaduct concrete underside/retaining mesh, 1 translucent sound-wall glass mesh, 0 extra for pier/post boxes batched into `dark`/`chamfered`/`glow`). **~11,000 tris total.**

---

### M4. Upgraded Architectural Tunnel Portals & Interior Lane-Status Boards

- **Purpose:** Elevate `emitNeonTunnel()` (`src/render/infrastructure.ts`) from a simple concrete arch + boxes into a showcase Neo-Tokyo highway megablock tunnel entrance/exit on `bayTunnel` (`y = 9.0 m`, `160 m` long).
- **Where used & instance count:** **2 portals** (entrance at `x = +292, y = 9, z = -40` and exit at `x = +132, y = 9, z = -40`) + **8 interior ceiling rings** + **2 overhead LED lane-status boards** (showing 3 green downward lane arrows `↓ ↓ ↓` matching `highway3`'s 3 one-way lanes) + **4 recessed wall emergency-refuge light bays** along the 160 m interior.
- **Dimensions & elevation contract:**
  - Portal headwall: `width = 18.5 m` (spanning `13 m` road + barriers + outer buttresses), `height = 11.2 m` above **elevated deck `y0 = 9.0 m`**, depth `4.5 m`.
  - Overhead lane-status board: `7.5 m × 1.1 m`, hung at `y0 + 6.4 m` (plenty of clearance above cars and chase camera!).
  - Accepts full 3D `RouteFrame` (`fr.y = 9.0 m`, works on flat or sloped decks).
- **Extends existing kit:** Directly extends `emitNeonTunnel()` in `src/render/infrastructure.ts` (keeping existing call signature backwards-compatible with optional `options?: { portalStyle?: 'architectural'; laneCount?: number }`). Reuses `batches.dark`, `batches.glow`, `batches.trusses`, `batches.fins` (angled sunlit portal wing walls!), and `batches.customMeshes` (existing 1 vault mesh).
- **Collider status:** **Visual only** (road barriers inside the tunnel are C1a's existing `WALL_GROUPS` runs; portal columns sit strictly outside `leftOuter + 0.85 m`).
- **Budget & batching:** **0 new draw calls** (reuses existing tunnel vault custom mesh + `dark` / `glow` / `fins` / `trusses` batches). **~1,800 extra tris total.**

---

### M5. Jump Kicker Framing & Landing-Zone Dressing

- **Purpose:** Make the **Harbour Viaduct Jump** (`harbourJump`, `y = 9.0 → 10.52 → 0 m`) unmistakably readable from 200 m away — solving the blank-sky horizon problem observed on `?track=elevation` ([ref-elevation-jump.png](refs/ref-elevation-jump.png)) — and heighten the rush of launching off the crest.
- **Where used & instance count:** **1 jump zone** on `harbourJump`:
  - **6× Approach distance marker boards** (paired left/right at `100 m`, `50 m`, and `JUMP` / `0 m` lip, placed on elevated deck `y0 = 9.0..10.44 m`).
  - **2× Angled launch-lip chevron pylons** framing the crest at `u = 46 m, y0 = 10.44 m` (slanted `35°` upward fin pylons with HDR cyan/magenta upward chevron strips).
  - **12× Landing-zone runway edge strobes / pylons** (6 pairs every `20 m` down the `-9%` landing ramp from `u = 70..170 m`, stepping down `y0 = 8.6 → 0.5 m`, framing the touchdown corridor).
- **Dimensions & elevation contract:**
  - Approach boards: `1.6 m × 2.4 m` on steel posts behind outer barriers; sits on **elevated deck & $+8\%$ kicker slope** (explicit `y0` per post!).
  - Launch-lip pylons: `1.0 m × 5.2 m × 2.2 m` angled fin + holo sign, sits on **kicker crest `y0 = 10.44 m`** outside barriers (`offset ±7.5 m`).
  - Landing runway pylons: `0.6 m × 2.2 m` low concrete-and-neon marker bollards along outer barrier tops on the **`-9%` landing slope** (`y0` supplied per instance).
- **Extends existing kit:** New emitter `emitJumpDressing(batches, frames)` in `streetscape.ts` (or `infrastructure.ts`), extending `cityProps.ts` holo sign Variant 2 (upward chevrons) + `batches.fins`, `batches.dark`, `batches.glow`, `batches.signs`.
- **Collider status:** **Visual only** (placed strictly outside C1a's barrier lines).
- **Budget & batching:** **0 new draw calls** (100% batched into existing `fins`, `dark`, `glow`, `signs`). **~1,400 tris total.**

---

### M6. Junction Route-Guidance Signage (Turn Arrows & Open-Fork Gantries)

- **Purpose:** Ensure players at 180–250 km/h read every 90° city turn (`J1`, `J2`, `J3`, `J5`, `J6`) and the **J2 Open T6 Fork** split (`Akiba Cross`: race turns left onto Neon Arcade St, open branch continues straight) without needing a minimap!
- **Where used & instance count:**
  - **6× High-visibility directional junction overhead gantries / cantilever signboards** (`1` ahead of each junction `J1–J6`, `40–60 m` before the turn; especially hero overhead gantry at `J2` showing **LEFT: CIRCUIT / AKIBA NORTH** in crisp high-contrast emerald/cyan and **STRAIGHT: MIDTOWN TRANSIT HUB** in muted secondary green!).
  - **14× Corner holographic turn-gate chevrons** (upgrading/augmenting `emitCornerChevron` at `J1`, `J2`, `J3`, `J5`, `J6`, and `Pier 7 Hairpin` with stacked double-height `>>` / `<<` arrays on tight `R = 36–40 m` corners).
- **Dimensions & elevation contract:**
  - Cantilever junction sign arm: pole `H = 7.4 m`, overhanging arm `5.5–8.0 m`, signboard `4.6 m × 1.8 m` at `y0 + 6.0 m` clearance. Sits on flat ground (`y0 = 0`, accepts arbitrary `y0`).
  - Full-span overhead fork gantry at `J2` & `J4`: spans `15–18 m`, clearance `6.2 m`, two emerald highway signboards.
- **Extends existing kit:** Extends `cityProps.ts` green highway gantry atlas from **`2×2` (4 tiles) to `4×2` (8 tiles, `2048×512`)** adding 4 directional junction tiles:
  - Variant 4: **SHARP RIGHT `↱` + `AKIBA WEST / CIVIC`**
  - Variant 5: **SHARP LEFT `↰` + `CIRCUIT / AKIBA NORTH`** (paired with straight secondary `MIDTOWN BYPASS` for J2!)
  - Variant 6: **HIGHWAY ON-RAMP `↗` + `SHUTO SKYWAY / BAY TUNNEL`**
  - Variant 7: **HAIRPIN / WATERFRONT `↩` + `PIER 7 / SHINKAI BLVD`**
  - Keeps existing Variants 0–3 identical so flat routes (`legacy`, `test`) are unchanged!
- **Collider status:** **Visual only** (poles placed strictly behind outer barriers, verified clear of overhead decks).
- **Budget & batching:** **0 new draw calls** (reuses existing `gantrySigns`, `dark`, `glow`, `signs` batches; only widens the existing `gantrySignAtlasTexture` canvas from `1024×512` to `2048×512`!). **~2,200 tris total.**

---

### M7. Dense Close-to-Road "Friction" Street Props (Sidewalk Life & Harbour Edge)

- **Purpose:** Deliver the vision's #1 and #2 pillars — **speed felt from things close by** and **"friction"** — by populating the `2–4 m` sidewalk zone right behind the 1.2 m barriers with varied human-scale Neo-Tokyo urban clutter that whips past the chase camera.
- **Where used & instance count:** Along ground streets (`shinkaiBlvd`, `akibaWest`, `akibaNorth`, `metroNorth`, `stationSouth`, `midtownBranch`, `dockExit`, `waterfrontS`) — total **~140–180 lightweight prop instances**:
  - **~35× Neo-Tokyo Vending Kiosks / Ticket Totems** (`downtown` & `commercial` sidewalks): `1.4 m × 2.3 m × 0.85 m`, sunlit titanium body + subtle backlit display band.
  - **~40× Sidewalk Bollard Clusters & Utility Transformer Boxes** (street corners & mid-block): `0.2 m × 1.0 m` brushed steel bollards (3-packs) and `1.5 m × 1.6 m × 1.0 m` concrete/steel utility cabinets.
  - **~25× Commercial Sidewalk Cafe Canopies / Awnings & Info Kiosks** (`commercial` & `waterfront` wide sidewalks `setback >= 3.0 m`): `4.2 m × 2.8 m × 2.2 m` angled sunlit canopy + slim posts.
  - **~20× Dockside Mooring Bollards, Floodlight Masts & Hazard Guardrails** (`Kuroshio Docks` & `Pier 7 Hairpin`): `12 m` steel harbour floodlight masts (`4` units) + heavy yellow/grey steel mooring cleats & chain posts (`16` units).
  - **~24× Parked Kerbside Static Vehicles** (tucked into recessed sidewalk laybys / behind barriers along `akibaWest`, `metroNorth`, `midtownBranch`, `waterfrontS`, never on the drivable road!): low-poly box/wedge silhouettes (`4.2 m × 1.45 m × 1.85 m`, glossy muted urban paints).
- **Dimensions & elevation contract:** All ground-level (`y0 = 0`, accepts arbitrary `y0` and `yaw`), footprints `<= 2.5 m` deep so they fit inside narrow sidewalks without touching buildings or overhanging barriers.
- **Extends existing kit:** New emitters in `src/render/streetscape.ts`: `emitVendingKiosk()`, `emitUtilityCluster()`, `emitSidewalkCanopy()`, `emitHarbourFloodlight()`, `emitParkedCar()`.
  - Kiosks, cabinets, bollards, canopies, floodlight masts compose **100% into existing `batches.dark`, `batches.glow`, `batches.signs`, `batches.trusses`** (**0 new draw calls!**).
  - Parked kerbside cars share **1 new instanced draw call** (`batches.parkedCars` using a single ~60-tri merged sedan/kei-van `BufferGeometry` + glossy car paint `MeshStandardMaterial` tinted per instance via `b.color`!).
- **Collider status:** **Visual only** (all sit strictly behind C1a's barrier colliders on sidewalks/plazas). *Flag for future:* if the owner later wants destructible roadside bollards or collidable parked cars inside the road edge, C1a would add physics colliders separately.
- **Budget & batching:** **+1 new draw call** (`parkedCars`), **~6,800 tris total**.

---

## 3. Priority Tier 2 — Nice-to-Have / Visual Polish

These elevate Shinkai Bay from "great drivable city circuit" to "flagship showcase track" and can land in a second pass after Tier 1 is integrated. Budget: **≤ 3 new draw calls**, **≤ 12,000 triangles**.

### N1. Start/Finish Ceremonial Plaza Dressing (`shinkaiBlvd`)

- **Purpose:** Give the Start/Finish straight a memorable race-event identity without cluttering the track.
- **Where used & count:** `shinkaiBlvd` (`s = 80..180 m`, both sides behind barriers): **2× low stepped spectator concourse canopies** (`45 m × 6 m × 5.5 m`), **12× tall race-banner light standards** (`H = 9.5 m`, slender vertical cyan/magenta banner blades), and **6× painted starting-grid U-box decals** (`3.6 m × 5.2 m` white paint at `s = 96..126 m, lat = ±4.5 m`).
- **Elevation:** Flat ground `y0 = 0`.
- **Extends kit:** Reuses `batches.dark`, `batches.trusses`, `batches.signs`, `batches.glow`, and **M1** `batches.roadDecals` (adds 1 grid-box tile to M1's decal atlas).
- **Collider status:** **Visual only** (behind barriers; grid paint is flat decal).
- **Budget & batching:** **0 new draw calls**, **~2,400 tris total**.

### N2. Shinkai Bay Waterfront Seawall & Open-Water Horizon Plane

- **Purpose:** Make **Waterfront Promenade** (`waterfrontS`) and **Pier 7 Hairpin** (`pierHairpin`, `z = +420..+560`) genuinely read as a sunlit coastal bay (matching `Reference 2.png` in `LOOK-SPEC.md`!) rather than endless concrete ground extending south.
- **Where used & count:** **1× coastal bay water sheet** spanning south and west of the docks (`z > +470` and `x < -270`, `y = -1.8 m`) + **~350 m concrete stepped seawall promenade embankment** (`y = -1.8 → 0.0 m`) wrapping Pier 7 Hairpin and Kuroshio Docks.
- **Dimensions & elevation:** Water plane `2,400 m × 1,200 m` at `y = -1.8 m`; seawall `350 m` continuous concrete lip + tubular railing at `y = 0.0 m`.
- **Extends kit:** New `emitWaterfrontBay(batches, spec)` in `infrastructure.ts`: 1 custom sunlit azure water `MeshStandardMaterial` (low roughness `0.14`, subtle animated/procedural wave normal or clean sky-reflecting sheen using `scene.environment`) + 1 merged concrete seawall mesh.
- **Collider status:** **Visual only** (strictly outside road barriers).
- **Budget & batching:** **+2 new draw calls** (1 water plane + 1 seawall mesh), **~1,200 tris total**.

### N3. Distant Bay Skyline Silhouettes (Harbour Suspension Bridge & Cargo Ships)

- **Purpose:** Give breathtaking long-range sightlines as you sweep around **West Bay Skyway Sweeper** (`y = 9.0 m`) and launch off the **Harbour Jump** toward Shinkai Bay!
- **Where used & count:** Placed `450–900 m` offshore in the southern/western bay (pure horizon scenery, washed softly by `fogColor = #bae4ff`):
  - **1× Distant Tokyo Rainbow-style Suspension Bridge** (`520 m` span, `95 m` twin A-frame towers, deck at `y = 32 m`, far south at `z = +850`).
  - **3× Distant Container Cargo Ships** (`110 m × 22 m × 18 m`, parked offshore at `y = -1.8 m`, reusing `batches.containers` for deck cargo!).
- **Extends kit:** New emitters in `landmarks.ts` (`emitBaySuspensionBridge`, `emitCargoShip`) composing into `batches.dark`, `batches.trusses`, `batches.containers`, `batches.glow` (aviation beacons).
- **Collider status:** **Visual only**.
- **Budget & batching:** **0 new draw calls**, **~3,600 tris total**.

### N4. Curved Akiba Alley Overhead Neon Arch Signage (Non-Road-Blocking Street-Front Canopies)

- **Purpose:** Intensify the dense Akihabara canyon rhythm on `akibaNorth` (Neon Arcade St) and `akibaWest` with glowing translucent horizontal street banners spanning between opposing building facades at `y = 10–14 m`.
- **Where used & count:** **6× overhead neon alley banners** (`width = 16 m`, `height = 2.2 m`, mounted at `y0 + 11.5 m` across `akibaWest` & `akibaNorth`, checked clear of D1 Monorail & D2 Skybridge).
- **Extends kit:** Reuses `batches.dark` (cable/truss hangers) + `batches.signs` (Variants 0, 5, 6, 7).
- **Collider status:** **Visual only**.
- **Budget & batching:** **0 new draw calls**, **~600 tris total**.

---

## 4. Consolidated Draw-Call & Triangle Budget Summary

| Tier & ID | Asset | New Draw Calls | Est. Triangles (Circuit Total) | `cityKit.ts` Batching Path | Collider Owner |
|---|---|---:|---:|---|---|
| **M1** | Junction Pavement Markings | **+1** | ~100 | New `batches.roadDecals` (instanced unit plane + 4-tile atlas) | Visual only |
| **M2** | Blocked-Street Barricades (7 mouths) | **0** *(or +1)* | ~3,150 | Existing `dark`, `glow`, `signs`, `containers` | **C1a static wall collider** |
| **M3** | Viaduct Piers, Soffits, Retaining & Sound Walls | **+2–3** | ~11,000 | Existing `dark`/`chamfered` + 1 merged concrete mesh + 1 glass sound-wall mesh | **C1a pier/underside/wall colliders** |
| **M4** | Upgraded Tunnel Portals & Lane Boards | **0** | ~1,800 | Existing tunnel custom mesh + `dark`, `glow`, `fins`, `trusses` | Visual only |
| **M5** | Jump Kicker Framing & Landing Pylons | **0** | ~1,400 | Existing `fins`, `dark`, `glow`, `signs` | Visual only |
| **M6** | Junction Route-Guidance Signage | **0** | ~2,200 | Extended 4×2 `gantrySigns` atlas + existing `dark`, `glow`, `signs` | Visual only |
| **M7** | Close-to-Road "Friction" Props (~160×) | **+1** | ~6,800 | Existing `dark`, `glow`, `signs`, `trusses` + new `batches.parkedCars` | Visual only |
| **Tier 1 Subtotal** | **All Must-Haves** | **+4 to +6** | **~26,450** | — | — |
| **N1** | Start/Finish Plaza Dressing | **0** | ~2,400 | Existing `dark`, `trusses`, `signs`, `glow`, M1 `roadDecals` | Visual only |
| **N2** | Bay Water Plane & Seawall | **+2** | ~1,200 | `batches.customMeshes` (1 water mesh + 1 seawall mesh) | Visual only |
| **N3** | Distant Bay Bridge & Cargo Ships | **0** | ~3,600 | Existing `dark`, `trusses`, `containers`, `glow` | Visual only |
| **N4** | Akiba Overhead Neon Banners | **0** | ~600 | Existing `dark`, `signs` | Visual only |
| **Total (Tier 1 + 2)** | **Full Shinkai Bay Art Pack** | **+6 to +8** | **~34,250** | Well inside C1a's **≤ 195 total draw calls / ≤ 420k tris** iGPU ceiling | — |

---

## 5. Assumptions & Open Questions for the Owner / City Pack Agent

1. **Assumed `gantrySignAtlasTexture` expands from `2×2` to `4×2` (`2048×512`):** Keeps existing Variants `0–3` unchanged on `legacy`/`test` while adding 4 real directional junction boards (`M6`) with zero extra draw calls. *Question:* Acceptable texture memory (`+2 MB` VRAM), or prefer keeping `1024×512`?
2. **Assumed parked kerbside cars (`M7`) sit behind barriers and are visual-only:** Adds huge street-level density with zero gameplay risk. *Question:* Should parked cars stay visual-only for C1, or do you want collidable kerbside parked cars inside the road shoulder later?
3. **Assumed bay water plane (`N2`) is static reflective daylight water (no animated vertex shader):** Keeps iGPU cost negligible while transforming Pier 7 Hairpin and West Bay Skyway vistas. *Question:* Worth promoting `N2` (bay water + seawall) from Nice-to-Have into Must-Have so "Shinkai Bay" reads as a bay on day one?
