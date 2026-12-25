# Track Identity Overhaul Spec (On-Road Surface, Borders & Race Furniture)

Master specification for making the **driving corridor itself** (road surface, kerbs, paint/markings, barriers/borders, bridge decks, start/finish portals, street lamps, overhead gantries, jump kickers, corner guidance, and kerbside props) unmistakably unique across all 8 circuits (`c1-shinkai-bay` .. `c8-kazan-steelworks`).

**Lane:** Lane 2 — strictly visual/shader/geometry/prop work. Zero changes to physics, Rapier colliders, road widths/elevations, `routeGround.ts`, `FlatRoute`/`trackMesh.ts`, AI, or `test/flatGolden.json` parity.

> Reference this file before starting each phase so requirements, edge IDs, and invariants stay intact across context compaction.

---

## Global Invariants (All Phases)

1. **Zero Simulation / Parity Impact:**
   - Never alter Rapier wall colliders, road widths, elevation profiles, `routeGround.ts`, `CarPhysics`, AI, or `test/flatGolden.json`.
   - Keep `src/track/trackMesh.ts` (flat `test` track) untouched so `test/testTrack.test.ts` remains green without loosening assertions.
2. **Node-Safety & Headless Canvas Stub Compatibility:**
   - Modules imported in Node tests (`src/track/route.ts`, `src/track/*Def.ts`, `src/render/networkDecor.ts`, `src/render/cityPlan.ts`) must never touch `window`, `document`, or WebGL at import time.
   - Procedural 2D canvas textures in `src/track/streetStyle.ts` must remain safe under `testTrack.test.ts`'s minimal canvas stub (`fillRect`, `beginPath`, `moveTo`, `lineTo`, `stroke`, guarded `fillText`).
3. **Live `RENDER` Tuning & Clean Disposal:**
   - `refreshTrackMaterials()` in `src/track/streetStyle.ts` must continue to drive road brightness/roughness/wetness, barrier brightness, marking brightness, reflector brightness, gantry brightness, and neon glow live without rebuilding geometry.
   - Every new `BufferGeometry`, `Material`, and `CanvasTexture`/`DataTexture` created per race must be disposed in `Game.dispose()`.
4. **Performance & Clearances:**
   - Keep total `network-city` street-layer draw calls compact (`<= 16`, ideally `10–14` via merged `GeoBuilder` buckets and `InstancedMesh`es).
   - Keep all procedural texture atlases `<= 4096 px` in both dimensions.
   - Allocate `THREE` objects once per build, never per frame.
   - Every barrier trim, start gantry, lamp, cat's-eye, gore attenuator, and roadside prop must clear the drivable road envelope (and jump edges keep `>= 10–12 m` overhead headroom).
5. **Verification After Each Phase:**
   - Run `npm run build` + affected Vitest suites (+ `node scripts/scenery-audit.mjs --strict` whenever props/signage/atlases change).
   - Add targeted unit tests verifying per-circuit theme dispatch, geometry/material creation, clearance, and disposal.
   - Run full `npm test` once at the end of Phase 5.

---

## Per-Circuit On-Track Identity Matrix

| Circuit | `CityDecorator` | Road Surface (`RoadSurfaceTheme`) | Kerbs & Paint (`KerbTheme` / `MarkingTheme`) | Primary Border (`BarrierTheme`) + Per-Edge Shifts | Start Portal & Street Lamps | On-Track Signature Details |
|---|---|---|---|---|---|---|
| **C1 Shinkai Bay** | `shinkai-bay` | `cyber`: Dark rain-slicked metro asphalt; cyan/magenta/amber neon puddle reflections | Crisp urban granite kerb; bright white/amber metro paint + cyan/magenta bay boulevard accents | `cyber` Jersey wall + LED strip; `soundwall` smoked glass on `shutoRamp`/`shinkaiOverpass`; `harbour` dock border on `pierHairpin`/`dockExit` | Iconic `ULTRA RADICAL` twin-crew cyber portal; sleek twin-arm cyber poles (cool cyan-white) | Luminous cyan/magenta cat's-eyes, holo corner chevrons |
| **C2 Kurogane Ridge** | `kurogane-ridge` | `touge`: Coarse dark-grey mountain tarmac; misty damp sheen (sky + warm sodium, low neon) | Red/white touge apex rumble kerbs + mossy cliff gutter; **double-amber centerlines** + **red optical slowdown bars** before hairpins | `touge` galvanized W-beam on I-posts; open steel bridge parapet on `s1ViaductClimb` & `s5BridgeJump` | Coastal steel + vermilion torii-inspired header arch; curved cobra-head sodium lamps (sparse on switchbacks) | Reflective yellow/black metal touge hairpin arrows, red/white delineators, mountain curve cat's-eyes |
| **C3 Minato Interchange** | `minato-interchange` | `harbour`: Sunlit pale concrete-aggregate highway slabs + worn freight tarmac; dry subtle sheen | Yellow/black painted freight apron + steel scupper drains; hatched freight zones & dock bay paint | **New `harbour`** heavy precast port bumper wall + galvanized marine pipe rail + yellow/black rub-bars; steel viaduct parapet on `portFlyover` | Safety-amber container-crane box-truss start bridge; tall twin-head galvanized port masts (crisp white) | Bridge expansion-joint steel plates on viaducts, embedded freight rails on `portRailYard`, maritime navy/amber gantries |
| **C4 Arashi Dam** | `arashi-dam` | `dam`: Dark damp mountain tarmac + **weathered hydro-concrete deck panels** on `s3DamCrest` | Heavy bevelled hydro-concrete drainage trough; weathered yellow spillway hazard hatching + optical corner bars | `dam` heavy chamfered concrete + dark riveted floodgate rail on dam/spillway; shifts to `touge` guardrail on `s1EastClimb`, `s2aIntakeHairpin`, `s2bRimClimb` | Massive hydro-concrete spillway intake arch + amber flood bars; low concrete-base sodium parapet lamps | Concrete expansion joints across `s3DamCrest`, amber/black bolted steel hazard chevrons, warm amber curve cat's-eyes |
| **C5 Yotsuba Metro** | `yotsuba-metro` | `metro`: Smooth warm-charcoal avenue asphalt + **recessed steel rail-trench grate strips** on `trenchLower` | Street-GP red/white/yellow apex kerbs; **golden-yellow transit-lane striping** & crisp urban crosswalks | **New `metro`** dark-slate transit parapet + warm gold accent rail + wire/steel catch-fencing along `trenchLower`/`arcadeUpper` | Curved steel-and-glass metro concourse arch; urban poles with gold/slate transit banners | Gold/slate transit gantry boards, street-GP red/white braking boards, cushioned apex trim on `s3StationHairpin` |
| **C6 Tatsumi Wangan** | `tatsumi-wangan` | `wangan`: Smooth fast dark expressway asphalt; golden-hour + warm sodium wet shimmer | Wide smooth expressway shoulder; **purple & green Japanese ETC toll-lane painted guide bands** into `J1_WANGAN_SPLIT` / `tollExpress` + merge chevrons | `shuto` ribbed concrete parapet + twin silver pipe rails + smoked acoustic soundwalls on elevated viaducts (`s1RainbowViaduct`, `s2BayHop`) | **Shuto Expressway ETC Toll-Plaza Arch** with illuminated purple/green gate bays; tall curved Wangan twin lamps | Continuous luminous cat's-eye lane studs, steel expansion joints every 25 m on viaducts, LED gore split nose |
| **C7 Sakuragi Canal** | `sakuragi-canal` | `heritage`: Sunlit weathered stone-grey tarmac + **granite cobblestone (`ishidatami`) inlays** & **embedded steel tram rails** on `s0TramAve` | Dressed warm-granite kerb blocks; softened off-white traditional paint + **terracotta-framed (`benigara`) crosswalks** | `heritage` dressed ashlar granite parapet + dark cast-iron bollards & brass caps; timber/stone parapet on `s5DrawbridgeJump` & `canalEmbankment` | Dark-cedar & brushed-brass historic canal arch with hanging warm festival lanterns (`chochin`); intimate 5.8 m cast-iron globe lamps | Zero cyberpunk holograms: enamel/timber directional boards, historic drawbridge bascule jump framing, brass/stone bollards |
| **C8 Kazan Steelworks** | `kazan-steelworks` | `industrial`: Dark basalt-grit foundry tarmac + rusty iron-ore shoulder dust; warm ember/sodium sheen | Slag-dark concrete + **steel checker-plate gutter strips**; worn safety-orange lane lines + diagonal yellow/black hazard hatches | `industrial` weathered rust-steel & hazard-striped crash beam + I-beam stanchions; heavy blast-wall curb on `s0FoundryStraight` & `slagTunnel` approaches | Riveted dark-iron & rust-red overhead foundry crane bridge with orange molten beacons; caged steel refinery flood-masts | Embedded industrial rail crossings, steel deck plates on `conveyorJump`, pulsing amber rotary-beacon chevrons & quarry crash barrels |

---

## Phase 1 — Per-Circuit Road Surfaces, Wet Reflection Palettes & Kerbs

**Status:** `✅ Complete` (build + 4 test suites / 34 tests green)

### Goals
Replace the single shared neutral asphalt texture, shared neon puddle tint, and single light-concrete kerb across all 8 circuits with bespoke per-circuit surfaces, kerbs, and optional per-edge surface inlays.

### Contracts & Files
- **`src/track/route.ts`**:
  - Add `RoadSurfaceTheme = 'cyber' | 'touge' | 'harbour' | 'dam' | 'metro' | 'wangan' | 'heritage' | 'industrial'`.
  - Add `EdgeSurfaceOverlay = 'cobble' | 'tramRails' | 'concreteDeck' | 'steelGrate' | 'freightRails' | 'expansionJoints'`.
  - Add helper `defaultRoadThemeFor(decorator?: CityDecorator): RoadSurfaceTheme`.
  - Add optional `surfaceOverlay?: EdgeSurfaceOverlay` on `NetworkEdgeDefinition`.
- **`src/track/streetStyle.ts`**:
  - Update `createRoadTexture(theme: RoadSurfaceTheme = 'cyber')` to generate 8 visually distinct 512×512 tileable road textures (stub-safe):
    - `cyber`: crisp dark charcoal urban asphalt + fine tar cracks.
    - `touge`: coarse speckled mountain aggregate + weathered dark shoulder grime.
    - `harbour`: pale concrete-aggregate highway slabs with subtle 6 m transverse panel joints + tyre rubber lanes.
    - `dam`: damp weathered slate-grey mountain concrete/tarmac with rain-wash streaks.
    - `metro`: smooth warm-charcoal city asphalt with fine recessed utility seams.
    - `wangan`: sleek low-grain dark high-speed expressway tarmac.
    - `heritage`: sunlit warm stone-grey aged tarmac with fine mineral grit.
    - `industrial`: dark basalt-grit tarmac dusted with subtle rust/iron-ore ochre near shoulders.
  - Parameterize the wet-road shader in `createStreetMaterials(..., surfaceTheme)` with per-theme wet reflection RGB palettes (`uWetColA`, `uWetColB`, `uWetColC`, plus per-theme roughness floor & neon scale) so:
    - `cyber`: cyan / magenta / amber neon pools (existing look).
    - `touge` / `dam`: muted warm sodium / cool moonlight / sky haze (no hot pink puddles).
    - `wangan` / `metro`: warm golden sodium / crisp white / soft sky.
    - `harbour` / `heritage`: dry-biased subtle sky-glint sheen (zero neon tint).
    - `industrial`: warm molten-orange / amber sodium / dark oil-sheen pools.
    - Ensure `customProgramCacheKey` includes `surfaceTheme` so shader programs never collide across circuits.
  - Update `createKerbTexture(theme: RoadSurfaceTheme = 'cyber')` to generate 8 distinct kerb/gutter aprons (granite urban, red/white touge apex rumble, yellow/black harbour freight apron, heavy hydro-concrete trough, Street-GP red/white/yellow metro kerb, wide smooth Wangan shoulder, dressed warm-granite `ishidatami` blocks, slag-dark steel checker-plate gutter).
  - Add procedural overlay textures for `EdgeSurfaceOverlay` (stub-safe): granite cobblestone inlay (`cobble`), dual recessed steel tram rails + granite sett strip (`tramRails`), ribbed concrete dam deck (`concreteDeck`), industrial steel grate (`steelGrate`), freight yard embedded rails (`freightRails`), and bridge steel expansion-joint strips (`expansionJoints`).
- **`src/track/networkCityMesh.ts`**:
  - Pass `surfaceTheme = defaultRoadThemeFor(route.definition.cityDecorator)` to `createStreetMaterials`.
  - Add `buildEdgeSurfaceOverlays(route, lanesByEdge)` emitting merged `polygonOffset` (`yLift = 0.012`) overlay meshes per active overlay kind (0 draw calls when unused, 1–2 merged draw calls on tracks using overlays).
  - Automatically emit transverse bridge **steel expansion-joint plates** every 24–28 m along elevated viaduct edges (`slabThickness > 0`) on `harbour`, `wangan`, `touge`, `dam`, and `industrial` circuits (1 merged draw call).
- **Per-Edge Overlay Assignments (`src/track/*Def.ts`)**:
  - `sakuragiCanalDef.ts`: `s0TramAve` (`tramRails`), `s1OldTownEast` / `marketArcade` / `canalEmbankment` / `s5DrawbridgeJump` (`cobble`).
  - `arashiDamDef.ts`: `s3DamCrest` (`concreteDeck`).
  - `yotsubaMetroDef.ts`: `trenchLower` (`steelGrate`).
  - `minatoInterchangeDef.ts`: `portRailYard` (`freightRails`).
  - `kazanSteelworksDef.ts`: `conveyorJump` (`steelGrate`), `s0FoundryStraight` (`freightRails`).

### Verification
- `npm run build`
- Add `test/trackIdentityPhase1.test.ts`: verify all 8 `RoadSurfaceTheme` values produce distinct textures/kerbs, valid `customProgramCacheKey`, clean `buildNetworkCityMesh` across all 8 circuits, overlay meshes present on tagged edges, and zero disposal leaks.
- Run `test/testTrack.test.ts`, `test/networkCityMesh.test.ts`, `test/visualPolishPhaseA.test.ts`, `test/trackIdentityPhase1.test.ts`.

---

## Phase 2 — Distinct Road Paint Language, Cat's-Eyes & Split-Gore Framing

**Status:** `✅ Complete` (build + 4 test suites / 27 tests green)

### Goals
Give each circuit its own road-marking dialect, add glowing recessed cat's-eye road studs on night/dusk/expressway tracks, paint launch chevrons on jump ramps, and place unmistakable split-gore crash attenuators at legal fork junctions.

### Contracts & Files
- **`src/track/streetStyle.ts` & `src/track/networkCityMesh.ts`**:
  - Per-theme marking palette (`edgeLeftHex`, `edgeRightHex`, `dashHex`, `dashPeriod`, `dashFillRatio`, `paintAlphaScale`) respected by `refreshTrackMaterials()`:
    - `touge` (`c2`): bold double-amber center divider + crisp white outer lines + **transverse red anti-skid optical slowdown bars** painted 60–15 m before tight hairpins (`s4aSwitchback1`, `s4cSwitchback2`, `s2CliffGallery`).
    - `wangan` (`c6`): **Japanese ETC purple (`#6e42d8`) & emerald (`#1ca86e`) painted lane-guide bands** on the approach to `J1_WANGAN_SPLIT` and through `tollExpress` / `paBypass`, plus crisp white expressway dashes (`12 m` cadence).
    - `metro` (`c5`): **golden-amber transit lane stripes** flanking `s0Concourse` & `s1ArcadeEsses`, crisp racing-grid start markings.
    - `harbour` (`c3`): bold safety-amber edge lines + **yellow diagonal freight-zone hatch strips** along `s0CustomsStraight` & `portRailYard`.
    - `dam` (`c4`): weathered high-vis yellow edge stripes + diagonal hazard hatching along `s3DamCrest` + optical corner slowdown bars before `s2aIntakeHairpin` & `s6aGorgeHairpin`.
    - `heritage` (`c7`): softened weathered warm-cream street lines (`#e4dfd2`) + terracotta (`#b5503c`) crosswalk framing borders on Old Town junctions.
    - `industrial` (`c8`): worn safety-orange (`#e87828`) edge stripes + **diagonal yellow/black hazard hatch zones** approaching `slagTunnel` & `conveyorJump`.
    - `cyber` (`c1`): crisp high-contrast white/amber metropolitan expressway paint (existing baseline).
  - **Painted Jump Launch Chevrons**: on every edge with `jumps[]`, paint 3–4 bold road-surface upward launch chevrons (`yLift = 0.020`) leading into `jump.startU` in the circuit's accent colour (merged into existing marking draw calls or a single accent-marking batch).
  - **Recessed Cat's-Eye Road Studs** (`network-catseyes`, 1 `InstancedMesh` draw call):
    - Placed every `12–16 m` along curved segments and lane dividers on night/dusk/expressway circuits (`c1`, `c2`, `c4`, `c6`, `c8`), with low-profile `0.18 × 0.035 × 0.18 m` housings and theme-appropriate glowing amber/white/cyan/red reflector studs (driven by `RENDER.reflectorBrightness`).
- **`src/render/networkDecor.ts` & `src/render/streetscape.ts`**:
  - **Split-Gore Crash Attenuators**: At every `legalSplits` fork junction (`J1_SPLIT`, `J1_PORT_SPLIT`, `J1_TUNNEL_SPLIT`, `J1_METRO_SPLIT`, `J1_WANGAN_SPLIT`, `J3_MARKET_SPLIT`, `J6_CANAL_SPLIT`, `J1_FURNACE_SPLIT`), compute the safe non-drivable V-gore nose strictly outside both branch ribbons (`drivable.clearance >= 0.8 m`) and place a themed crash-attenuator cluster:
    - `cyber`/`wangan`/`metro`: angled illuminated chevron gore wedge + amber/cyan pulsing LED nose.
    - `harbour`/`industrial`/`dam`: tapered triangle of yellow-and-black sand/water crash barrels + steel split-arrow sign.
    - `touge`: red/white reflective barrel cluster + double-sided yellow/black metal split arrow.
    - `heritage`: stone/iron split bollard island + clean enamel split direction post.
    - Uses existing `CityBatches` (**+0 draw calls**) and reserves footprints in `planNetworkDecor`.

### Verification
- `npm run build`
- Add `test/trackIdentityPhase2.test.ts`: verify cat's-eye instanced meshes, ETC/optical/hazard markings, jump launch chevrons, and split-gore attenuator road-envelope clearance (`>= 0.8 m` from all drivable lanes on all 8 circuits).
- Run `test/networkCityMesh.test.ts`, `test/networkDecor.test.ts`, `test/trackIdentityPhase2.test.ts`.

---

## Phase 3 — 8 Unique Border Silhouettes + Per-Edge Border Switching

**Status:** `✅ Complete` (build + 4 test suites / 16 tests green)

### Goals
Eliminate border theme sharing across circuits (`c1` vs `c5`, `c3` vs `c6`), enable **per-edge `barrierTheme` overrides** so road borders transition naturally mid-lap (bridges vs switchbacks vs rail trenches vs docks vs old-town alleys), and theme delineators & soundwalls per circuit.

### Contracts & Files
- **`src/track/route.ts`**:
  - Expand `BarrierTheme` from 6 → **8 distinct themes**:
    `'cyber' | 'touge' | 'harbour' | 'dam' | 'metro' | 'shuto' | 'heritage' | 'industrial'`.
  - Update `defaultBarrierThemeFor(decorator)`:
    - `shinkai-bay` → `'cyber'`
    - `kurogane-ridge` → `'touge'`
    - `minato-interchange` → `'harbour'`
    - `arashi-dam` → `'dam'`
    - `yotsuba-metro` → `'metro'`
    - `tatsumi-wangan` → `'shuto'`
    - `sakuragi-canal` → `'heritage'`
    - `kazan-steelworks` → `'industrial'`
  - Add optional `barrierTheme?: BarrierTheme` on `NetworkEdgeDefinition` for per-edge overrides.
- **`src/track/streetStyle.ts`**:
  - Add distinct barrier textures & trim materials for the 2 new primary themes:
    - `metro`: dark charcoal-slate architectural transit parapet, horizontal brushed-aluminium louver recesses, warm golden-amber accent channel (`#f2b830`).
    - `harbour`: heavy weathered precast marine concrete bumper wall with horizontal yellow/black rubber dock rub-rail bands and bolted splice plates.
  - Theme soundwall glass colour & post metal finish per `BarrierTheme` (smoked cyan-blue on `cyber`, slate-tinted expressway glass on `shuto`, warm bronze-tinted acoustic panels on `metro`, galvanized louver baffles on `harbour`/`industrial`).
- **`src/track/networkCityMesh.ts`**:
  - Resolve each `BarrierRun` segment's effective `BarrierTheme` by matching its parent edge's optional `barrierTheme` (falling back to circuit default), bucketing geometry by active theme (typically 1–2 material groups per circuit = at most +1–2 draw calls).
  - Enhance 3D border silhouettes per theme (strictly outside road edge; Rapier collider unchanged):
    - `metro`: transit parapet + warm gold top trim + **tall open steel-frame catch-fence posts & horizontal wire rails** (`y = 1.0..2.2 m`) along rail-trench / elevated edges (`trenchLower`, `arcadeUpper`, `s4OverpassJump`).
    - `harbour`: heavy precast dock wall + galvanized marine twin-pipe guardrail & chunky bolt stanchions.
    - `cyber` / `metro` tight-hairpin apexes: optional red-and-white Tecpro-style cushioned barrier fascia trim on tight corners.
    - Per-theme delineator geometry/colour: sleek slim cyber blades (`cyber`), red/white chevron posts (`touge`), chunky amber industrial beacons (`industrial`/`harbour`), low brass-tinted stone reflectors (`heritage`), wide highway cat's-eye paddles (`shuto`/`metro`/`dam`).
- **Per-Edge Border Overrides (`src/track/*Def.ts`)**:
  - `shinkaiBayDef.ts`: `pierHairpin`, `dockExit` → `'harbour'`.
  - `kuroganeRidgeDef.ts`: `s1ViaductClimb`, `s5BridgeJump` → `'shuto'` (open bridge parapet contrasting with `touge` W-beam on mountain switchbacks).
  - `arashiDamDef.ts`: `s1EastClimb`, `s2aIntakeHairpin`, `s2bRimClimb` → `'touge'` (mountain guardrail climbing up to the heavy `'dam'` concrete crest).
  - `minatoInterchangeDef.ts`: `portFlyover`, `s2cUpperCollector` → `'shuto'` (expressway flyover contrasting with `'harbour'` dock walls below).
  - `sakuragiCanalDef.ts`: `s3WarehouseIn`, `s3WarehouseLink` → `'harbour'` or dock-stone contrast while `s0TramAve`..`canalEmbankment` keep `'heritage'`.
  - `kazanSteelworksDef.ts`: `s2bViaductClimb`, `conveyorJump` → `'industrial'` heavy crash-beam; `s1QuarryClimb`, `s4QuarryPlunge` → `'touge'` rugged quarry haul guardrail.

### Verification
- `npm run build`
- Add `test/trackIdentityPhase3.test.ts`: verify all 8 circuits resolve unique default `BarrierTheme`s, per-edge theme overrides split cleanly without gaps or missing end-caps, draw-call count stays within budget, and all barrier geometry stays strictly outside the road surface.
- Run `test/visualPolishPhaseA.test.ts`, `test/networkCityMesh.test.ts`, `test/trackIdentityPhase3.test.ts`.

---

## Phase 4 — Bespoke Start/Finish Portals, Street Lamps & Overhead Signboards

**Status:** `✅ Complete` (build + 3 test suites / 25 tests + strict scenery audit across all 8 circuits green)

### Goals
Make the starting grid, street lighting rhythm, overhead signboards, and viaduct structures unmistakably distinct on every circuit—all while keeping the animated 6-lamp `gridLights` countdown rig working on all 8 circuits.

### Contracts & Files
- **`src/track/streetStyle.ts` & `src/render/startFestival.ts`**:
  - Add `StartPortalTheme` (keyed off `CityDecorator`) to `buildStartGantry(sp, theme)` and `startFestival(...)`:
    - `c1-shinkai-bay`: keeps the iconic `ULTRA RADICAL` twin-crew cyber-festival carbon gantry.
    - `c2-kurogane-ridge`: coastal mountain steel portal + **vermilion torii-inspired twin top crossbeams** & warm halogen timing lamps.
    - `c3-minato-interchange`: **safety-amber harbour container-crane box-truss bridge** with industrial diagonal bracing & roof strobes.
    - `c4-arashi-dam`: **monolithic chamfered hydro-concrete intake portal** with dark riveted steel bridge & amber sodium floodlights.
    - `c5-yotsuba-metro`: **sleek arched steel-and-glass metro concourse canopy** with warm gold/slate transit header board.
    - `c6-tatsumi-wangan`: **Japanese Shuto ETC Toll-Plaza Arch** spanning the full deck with illuminated purple (`ETC`) & emerald (`EXPRESS`) overhead gate bays!
    - `c7-sakuragi-canal`: **dark-cedar & brushed-brass historic canal street arch** with hanging warm festival lanterns (`chochin`) & cream/vermilion cloth header.
    - `c8-kazan-steelworks`: **heavy riveted dark-iron & rust-red blast-furnace crane gantry** with hazard chevron fascia & orange molten beacons.
  - Ensure all 8 start portals align cleanly with the existing `gridLights(start)` 6-lamp countdown bar at `y = 6.51 m` and keep `>= 6.0 m` unobstructed road clearance.
  - Give each circuit its own start signboard header copy/palette (instead of identical emerald `START / FINISH` on all 8).
- **`src/render/networkCity.ts`** (street lamp emitter, **+0 draw calls** via existing `dark`/`containers`/`glow`/`pools`):
  - Replace the single hardcoded `8.5 m` straight grey box pole with a `emitThemedLamp(batches, lamp, decorator)` dispatcher:
    - `c1-shinkai-bay`: sleek angled cyber-cantilever poles (cool cyan-white).
    - `c2-kurogane-ridge`: galvanized curved cobra-head mountain highway poles (warm sodium amber).
    - `c3-minato-interchange`: tall `10.5 m` twin-head galvanized industrial harbour masts (crisp white metal-halide).
    - `c4-arashi-dam`: rugged concrete-pedestal dam parapet lamps with angled steel hoods (deep amber-orange).
    - `c5-yotsuba-metro`: dark-slate metro avenue poles with hanging golden-yellow transit banner arms (warm golden-white).
    - `c6-tatsumi-wangan`: iconic tall `10 m` curved-neck twin-arm Wangan expressway high-masts (alternating warm gold + cool white).
    - `c7-sakuragi-canal`: intimate `5.8 m` ornamental cast-iron heritage lantern poles with warm glowing glass globes & brass finials.
    - `c8-kazan-steelworks`: chunky dark-steel I-beam caged refinery flood-masts with rust-red top warning beacons & warm sodium pools.
- **`src/render/cityProps.ts` & `src/render/viaduct.ts`**:
  - Extend `gantrySign` material/atlas support with per-circuit signboard colour themes (via per-circuit canvas tint/palette parameterization of `createPropMaterials(decorator)`—keeping the exact same `2048×1024` atlas size, well under `4096 px`, and zero extra draw calls):
    - `shinkai-bay` / `tatsumi-wangan`: classic Japanese Shuto emerald green (`#18755b`).
    - `kurogane-ridge`: Japanese national mountain-route deep cobalt blue (`#164886`) with crisp white route shields.
    - `minato-interchange`: maritime harbour navy (`#1b3452`) with safety-amber headers (`#f5a623`).
    - `arashi-dam`: hydro-utility slate (`#2b3844`) with high-vis amber-yellow headers.
    - `yotsuba-metro`: modern charcoal-slate (`#242c38`) with golden transit-line bands (`#eab308`).
    - `sakuragi-canal`: heritage cream/dark-cedar (`#f0e6d2` / `#3a2b22`) with vermilion accent borders.
    - `kazan-steelworks`: industrial dark iron (`#22262c`) with hazard-yellow/orange headers (`#f29f24`).
  - Pass per-circuit concrete/steel colour palette into `viaduct.ts` / `networkDecor.ts` (`viaduct-concrete` mesh & pier colour) so Kazan/Minato viaducts read as dark weathered steel-concrete, Sakuragi bridges read as warm dressed stone, Arashi reads as dark hydro-concrete, and Tatsumi reads as painted Wangan steel-blue/slate.

### Verification
- `npm run build`
- Add `test/trackIdentityPhase4.test.ts`: verify all 8 start portals build cleanly with `>= 6.0 m` clearance, lamp emitter produces distinct profiles per decorator with zero extra draw calls, and gantry atlas stays `<= 4096 px` with zero Shinkai sign leaks on C2–C8.
- Run `node scripts/scenery-audit.mjs --strict` across all 8 circuits.

---

## Phase 5 — Themed On-Track Race Guidance & Kerbside Props

**Status:** `✅ Complete` (build + `trackIdentityPhase5.test.ts` + `networkDecor.test.ts` + strict scenery audit across all 8 circuits green)

### Goals
Eliminate Neo-Tokyo cyber prop/hologram leaks on non-cyber tracks by theming jumps, corner chevrons, braking boards, blocked-street barricades, and kerbside friction props per circuit.

### Contracts & Files
- **`src/render/infrastructure.ts` (`emitJumpDressing`)**:
  - Accept `theme: RoadSurfaceTheme` (or `CityDecorator`) and tailor launch-lip pylons, approach boards, and landing markers (all using existing `CityBatches`, **+0 draw calls**):
    - `cyber` (`c1`): cyan/magenta angled neon fins & holo chevrons (existing).
    - `touge` (`c2`): coastal steel/vermilion bridge pylons + reflective red/white ramp chevrons & warm halogen markers.
    - `harbour` (`c3`): yellow/navy steel port-crane launch posts + flashing amber marine beacons.
    - `dam` (`c4`): heavy chamfered hydro-concrete sluice piers + amber sodium spillway beacons.
    - `metro` (`c5`): golden-slate curved transit bridge pylons + crisp white/gold runway bars.
    - `wangan` (`c6`): sleek silver expressway suspension pylons + amber/white runway strobes.
    - `heritage` (`c7`): dark-iron & dressed-stone **historic canal drawbridge bascule towers** + warm brass lantern beacons (zero neon fins!).
    - `industrial` (`c8`): riveted rust-steel **ore-conveyor truss frame posts** + hazard yellow/black launch markers & orange furnace beacons.
- **`src/render/streetscape.ts` (`emitCornerChevron`, `emitDoubleCornerChevron`, `emitBrakingBoard`)**:
  - Replace one-size-fits-all Neo-Tokyo translucent holo panels with per-theme guidance furniture (**+0 draw calls**):
    - `cyber` / `metro`: illuminated neon/gold holo chevron boards & lit countdown towers.
    - `touge`: **reflective yellow-and-black galvanized steel Japanese touge hairpin boards** (`>>>`) + classic red/white mountain distance boards.
    - `harbour` / `wangan`: expressway dark-backed high-contrast amber/white chevron boards & blue/white distance markers.
    - `dam`: rugged concrete-footed amber/black hazard chevron stanchions.
    - `heritage`: clean dark-cedar & cream/vermilion enamel turn boards + timber-post classic distance markers (zero cyberpunk holograms).
    - `industrial`: weathered yellow/black hazard steel chevron frames topped with chunky orange/amber refinery beacons.
- **`src/render/barricades.ts` (`emitBlockedStreetBarricade`)**:
  - Accept optional `theme` so blocked cross-streets match the circuit instead of placing glowing magenta holo signs everywhere:
    - `heritage` (`c7`): dressed-stone bollards + dark-wood festival sawhorses + warm lantern posts (no magenta holo signs).
    - `industrial` (`c8`): rusted steel swing-gates + yellow/black ore drums + amber flashing beacons.
    - `touge` / `dam` (`c2`, `c4`): galvanized A-frame road-closed barriers + amber hazard flashers.
    - `cyber` / `metro` / `harbour` / `wangan`: tailored roadworks / bollards / delivery truck / port gate sets with matching accent palettes.
- **`src/render/networkDecor.ts` (`planProps` / `emitNetworkDecor`)**:
  - Gate and theme kerbside friction props per circuit so `c7` Sakuragi, `c8` Kazan, `c4` Arashi, and `c2` Kurogane stop spawning blue Neo-Tokyo cafe canopies and glowing cyan vending kiosks:
    - `c1` / `c5`: urban vending kiosks, transit canopies, utility clusters, parked cars (gold/slate accents on `c5`).
    - `c2` (`touge`): roadside curve mirrors / reflective delineator posts, emergency fire-sand boxes, mountain guard utilities, sparse parked touge cars at pullouts.
    - `c3` (`harbour`): harbour floodlights, yellow mooring bollards, container-yard utility boxes, cargo pallets.
    - `c4` (`dam`): hydro telemetry cabinets, rugged floodlight posts, concrete cable bollards.
    - `c7` (`heritage`): stone lanterns / traditional wooden notice boards, warm striped market awnings (terracotta/indigo), cast-iron bollards (no neon kiosks!).
    - `c8` (`industrial`): caged refinery floodlights, steel hose/valve cabinets, yellow/black safety bollards, slag drums.

### Verification
- `npm run build`
- Add `test/trackIdentityPhase5.test.ts`: verify non-cyber circuits (`c2`, `c4`, `c7`, `c8`) emit zero cyan/magenta cyber holo chevrons or Neo-Tokyo vending kiosks, and verify all themed jump/barricade/prop placements stay clear of drivable lanes.
- Run `node scripts/scenery-audit.mjs --strict` across all 8 circuits.
- Run full `npm test` once on final Phase 5 code.
- Update `docs/ROADMAP.md` with 1 concise status line once all phases complete.
