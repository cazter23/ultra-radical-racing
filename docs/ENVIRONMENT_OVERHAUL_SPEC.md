# Environment, Storefront & District Overhaul Spec

> **Status:** ✅ Complete (Phases 1–5 verified; all 8 circuits pass `scripts/scenery-audit.mjs --strict`)  
> **Scope / Lane:** Lane 2 (Rendering, district art, shared environmental kits, and scenery QA gates only — **zero** simulation, physics, AI, or flat-route parity changes)  
> **Companion Docs:** [AGENTS.md](../AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md)

---

## 1. Goal & Anti-Slop Pillars

Eliminate the "procedural slop" look across *Ultra Radical Racing*'s 8 circuits (`c1-shinkai-bay` through `c8-kazan-steelworks`) — specifically **repetitive storefronts**, **box-with-a-sticker filler districts**, **bare non-hero road stretches**, and **token living-world counts** — and enforce automated quality gates so future agents cannot cut corners.

### Core Visual Pillars
1. **No 4-Sided Front-Door Cloning:** A real building has street frontage(s) and back/side service alleys. Never stamp the same `LOBBY_*` or `FRONT_*` storefront tile on all 4 sides of a block. Side and rear elevations get Japanese urban back-alley craft: weathered masonry/concrete party walls, steel fire-escape stairs, stacked AC compressor cages, galvanized vent ducts, utility meters, rolled-down service shutters, and occasional murals.
2. **Multi-Tenant Street Rhythm:** Wide urban footprints (`>= 16 m`) split at street level into **2–3 distinct narrow shop bays** with independent signage families, recess depths, awnings/*noren*/shutters, interior warmth, and sidewalk clutter — never one 26 m-wide `HARBOR BOOKS` stretched across an entire block.
3. **Grounded District Brand Identity (Zero Gibberish):** Replace random syllable generators (`KUNRU`, `ZANMO`, `KOLU` in C1 Akiba) and the same 12–16 recycled generic names across C3/C5/C6/C7/C8 with curated, district-authentic Japanese/English rosters (120+ distinct brands across 6 district cultures). Zero adjacent duplicate names.
4. **Non-Box Architectural Silhouettes:** Replace spaced-out rectangular Monopoly cubes on flat grey ground with 10+ varied urban/industrial silhouettes (L-shaped corner blocks, chamfered corner entries, Tokyo "pencil buildings", stepped setbacks with rooftop terraces, cantilevered brutalist bays, twin-bay *machiya* with overhanging tiled eaves, glazed atriums, sawtooth halls) sitting on varied paving/curb/planter aprons.
5. **Speed-Feel 0–15 m Foreground Density:** At 250 km/h, peripheral speed comes from close roadside furniture, retaining detail, poles/wires, acoustic barriers, rockfall nets, pipes, trees, vending clusters, parked cars, and spectators — not distant low-poly terrain triangles 80 m away. Every stretch of track (including both split branches, viaduct climbs, hairpins, and jump approaches) must feel authored.
6. **Performance & WebGL Discipline Preserved:**
   - All new static geometry stays batched inside `Harbour` meshes or `CityBatches` instanced arrays, which are automatically 240 m XZ-chunked by `src/render/spatialChunk.ts` for camera + 180 m sun-shadow frustum culling.
   - **Hard `4096 px` Texture Cap:** Never let a `Harbour` canvas atlas exceed `2048×4096` (64 tiles at `512×256`). Any circuit needing `> 64` tiles splits cleanly into two `<= 2048×2048` sheets (e.g. `*-landmarks` + `*-districts`) to stay 100% safe under WebGL's guaranteed `MAX_TEXTURE_SIZE = 4096` (this also fixes the existing `2048×4352` atlases on C5 Yotsuba and C7 Sakuragi).
   - Gate micro-fittings behind `if (!low)` so `?gfx=low` stays fast; zero per-frame `THREE` allocations; full cleanup via `Game.dispose()`.

---

## 2. Measured Baseline Audit (2026-12-25)

Every circuit was audited at 20 m intervals along **every compiled edge (main loop + legal split branches)**, separating non-terrain 3D structures from terrain/water/ground planes, and counting 0–25 m foreground props, living-world entities, and bespoke atlas tiles.

| Course | Art LOC | Close Both (0–25 m) | Completely Bare (0–25 m) | `plan` Bldgs | Lamps | Parked Cars | Spectators | Atlas / Custom Tiles | Worst Failing Edges |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **C1 Shinkai Bay** | ~3,438 + full city kit | **91%** | **0%** | 369 | 113 | 19 | 120 | Full PBR parallax `buildingMaterials` + 6 districts | None (gibberish Akiba shop names) |
| **C2 Kurogane Ridge** | 5,194 | 46% | 24% | 31 | 15 | 4 | 45 | 32-tile `kuroganeArt` (23.7 KB) | `s3aRidgeClimb` (100% bare, 140 m gap), `jSplit*`/`jRejoin*` (67–100%) |
| **C5 Yotsuba Metro** | 2,730 | 84% | 0% | 130 | 62 | **2** | 44 | 26 custom market shops + flat `streetFacades` (`2048×4352`!) | S4/S5 Civic Plaza uniform blocks & bare paving, 2 parked cars |
| **C7 Sakuragi Canal** | 2,110 | 96% | 0% | 114 | 115 | **1** | **16** | 12 heritage tiles + flat `streetFacades` (`2048×4352`!) | Flat shutter rows, 4-door `townHouse`, bare canal ground, **leaked `J2 AKIBA NORTH` sign** |
| **C6 Tatsumi Wangan** | 2,125 | 87% | 2% | 76 | 73 | **2** | **16** | 10 highway boards + flat `streetFacades` (10 `block()` dumps) | `s1RainbowViaduct` (744 m, 180 m right gap), 2-tri flat water, 2-car Tatsumi PA |
| **C3 Minato Interchange** | 2,829 | 59% | **26%** | 48 | 37 | **2** | **17** | Portals + 4 container stencils (0 building facades) | `portFlyover` (94% bare / 300 m gap), `s2cUpperCollector` (57%), `portRailYard` (56%), `s2bHelicalClimb` (47%), `jSplit*` (100%) |
| **C8 Kazan Steelworks** | 2,516 | 51% | **19%** | 21 | 18 | **2** | **12** | **6 sign tiles** (`2048×768`) | `s5PitHairpin` (100% bare / 120 m dark void), `jSplit*` (100%), `conveyorJump` (37% / 200 m L gap), `s2bViaductClimb` (35% / 260 m L gap) |
| **C4 Arashi Dam** | 2,992 | 47% | **30%** | **0** | 18 | **2** | **12** | **6 sign tiles** (`arashiArt.ts`) | `s5SpillwayJump` (85% bare / 220 m gap), `s3bDamExit`/`jRejoin*` (100%), `s2bRimClimb` (67%), `s6bGorgeReturn` (55%) |

### Root Causes Diagnosed in Code
1. **`test/sceneryCoverage.ts` is gameable:** Checks only *one* side (`checkFlanks = false` on C3/C4/C5) for 6 `8 m` cells with *any* vertex `>= 4 m` within **100 m** — including bare mountain terrain (`arashi-terrain`) or identical filler cubes. Checks nothing about 0–20 m foreground props, atlas variety, tenant duplication, or parked cars/crowds.
2. **`src/render/districtPasses/districtBuildings.ts` (`elevations`, `block`):** Stamps identical `FACADE_*` and `LOBBY_*` on all 4 sides of every building; recycles 16 generic modern / 12 old-town lobby names across multiple courses.
3. **`src/render/districtPasses/streetFacades.ts`:** 129 lines of flat 2D `fillRect` window grids shared across C5–C8, with no depth, weathering variety, or district-specific architectural texture language.
4. **`src/render/districts.ts` (`shopName`):** Generates random 2-syllable gibberish (`KUNRU`, `ZANMO`, `KOLU`, `NORU`) for C1 Akiba.
5. **`src/render/networkDecor.ts` (`TURN_VARIANT`, line 717) + `src/render/cityProps.ts` (lines 125–126):** Defaults `J1`/`J2` cantilever signs to `J1 AKIBA WEST` and `J2 AKIBA NORTH` on any circuit (notably C7 Sakuragi) that omits `junctionSignVariants`.
6. **No reusable biome roadside strip kit:** Every course hand-codes 0–15 m roadside clutter inside `Harbour`, so connecting edges, viaducts, and split transitions get skipped.

---

## 3. Phase 1 — Anti-Slop Foundation (Shared Craft Systems & Hard Gates)

**Goal:** Build the reusable architectural, storefront, branding, and roadside-detail foundations AND lock down the automated QA gates so no course (existing or future) can regress into slop.

### 3.1 Strict Scenery & Anti-Repetition Gate
* **Create `scripts/scenery-audit.mjs`:**
  * Standalone Node + Vite SSR audit CLI (`node scripts/scenery-audit.mjs [--track=<id>] [--strict]`).
  * Measures every circuit across all compiled edges at 20 m intervals:
    * **Band 1 — Roadside Foreground (0–20 m):** prop/furniture/pole/tree/wall-detail count per 40 m window on left & right flanks.
    * **Band 2 — Close & Mid Non-Terrain Structures (0–25 m and 15–65 m):** excludes terrain/water/ground/apron meshes so cliffs can't disguise bare roadsides.
    * **Band 3 — Variety & Craft Metrics:** unique painted atlas tiles, max atlas height (`<= 4096 px`), `Harbour` `h.panel` usage, unique tenant/brand labels, adjacent-same-label count, parked car count, spectator count, and Shinkai/Akiba sign-leak detection.
  * Prints the **3 lowest-scoring `(edgeId, u, worldX, worldZ)` spots** per circuit.
* **Upgrade `test/sceneryCoverage.ts`:**
  * Support explicit per-circuit `SceneryProfile` options:
    * `openViewRanges?: readonly { edge: string; side: -1 | 1; fromU: number; toU: number }[]` — only explicitly declared ocean/bay/canyon overlooks may have an open flank; every other stretch is checked on **both** flanks.
    * `minAtlasTiles: number` (default `16` for upgraded circuits; strictly enforced as each phase completes).
    * `maxAtlasHeight: number` (`4096` hard ceiling across all circuits).
    * `minParkedCars: number` & `minSpectators: number` (scaled by circuit type, see §4).
    * `forbidShinkaiSigns?: boolean` — asserts zero `GantryVariant` `4`/`5` (`J1 AKIBA WEST` / `J2 AKIBA NORTH`) on non-Shinkai circuits.
    * `checkForeground?: boolean` — asserts no `>= 100 m` non-tunnel stretch with zero roadside foreground props/furniture.
* **Update `AGENTS.md` (1 concise bullet under visual verification):** When modifying course scenery, run `node scripts/scenery-audit.mjs --track=<id>` and inspect screenshots at the reported worst-3 spots in addition to hero angles.

### 3.2 Curated Multi-District Brand & Signage Roster (`src/render/districtPasses/brandRoster.ts`)
* Node-safe catalog of **120+ grounded, non-gibberish Japanese/English storefront, commercial, heritage, maritime, and industrial brands**, organized into 6 distinct regional pools:
  1. **`akiba` (40+ brands for C1 Shinkai Bay):** Electronics, retro gaming, vinyl/audio, tuner parts, ramen, coffee roasters, camera labs, manga/books, capsule arcades, fashion, bakeries, convenience stores, laundromats, bike shops — replaces `shopName()` gibberish in `src/render/districts.ts` while preserving `BLOCKLIST` compliance and `SIGN_CAPACITY` (`128`).
  2. **`metro` (26+ brands for C5 Yotsuba):** Integrates with & extends `yotsubaShops.ts` (design studios, stationery, bakeries, jazz kissaten, opticians, bookshops, bicycle ateliers, soba/gyoza bars, record stores, commuter cafés).
  3. **`oldTown` (28+ brands for C7 Sakuragi):** Traditional tea merchants, ceramic/pottery kilns, wagashi sweets, antiquarian books, kimono/indigo dyers, soba/udon counters, kissaten roasters, paper/calligraphy shops, canal-side galleries, heritage ryokan, flower stalls, brass hardware, neighborhood grocers — with matching Japanese kanji/kana sub-lines.
  4. **`wangan` (24+ brands for C6 Tatsumi):** Midnight tuning garages, marine supply, bayfront roasteries, express logistics, coastal diners, architectural studios, yacht chandlery, auto-parts wholesalers, bay hotels, container brokers.
  5. **`port` (20+ facility/commercial identities for C3 Minato):** Customs halls, cold-storage terminals, stevedore depots, marine diesel works, freight forwarders, harbor pilotage, berth dispatchers, container repair shops, truck stops, port canteens.
  6. **`industrial` (20+ hydro & heavy-industry identities for C4 Arashi & C8 Kazan):** Hydro turbine bays, spillway control rooms, substation switchyards, geological survey stations, tunnel rescue alcoves, mountain road depots (C4); sinter plants, rolling mills, refractory bays, ore assay labs, crusher control rooms, slag pits, quarry dispatch, heavy-equipment workshops (C8).
* Deterministic **non-repeating allocator (`pickUniqueBrand(pool, seed, usedNear)`)** that tracks recently placed brands within 90 m so the same tenant name never appears twice on the same block or across the street.

### 3.3 Orientation-Aware Multi-Tenant Architecture (`src/render/districtPasses/districtBuildings.ts` + `storefrontKit.ts`)
* **Eliminate `elevations()` 4-sided lobby cloning:**
  * `SceneryLots` gains `nearestRoadVector(x, z): { dx: number; dz: number; dist: number; yaw: number }` (using the existing `samples[]` road points!) so every placed building automatically knows which face(s) point toward the road (`frontMask`) vs. perpendicular alley/side walls vs. rear service wall.
  * **Street-facing ground floor:** Splits footprints `>= 16 m` wide into **2–3 distinct narrow shop bays** (`5.5–9.5 m` each), each receiving its own:
    * Unique brand & typography family (`handcraftedScript`, `traditionalCjk`, `editorialSerif`, `retailBand`, `cyberArcade`, `garageStencil`, `minimalGallery`, `showaRetro`),
    * Independent architectural frontage archetype from `storefrontKit.ts` (8 distinct 3D ground-floor frontages: `norenTimber`, `stripedAwningCafe`, `recessedGlassGallery`, `halfOpenShutter`, `neonArcadeBay`, `brickArchShop`, `cornerChamferEntry`, `industrialLoadingBay`),
    * Varied awning color/slope, blade sign placement/height, warm vs. cool interior glow, and ground-level sidewalk clutter (vending machines, stacked crates, potted trees/planters, parked bicycles, A-frame menu boards, bench/café table).
  * **Side & rear elevations:** Rendered with dedicated back-alley / party-wall treatments (weathered concrete/brick/corrugated cladding without front doors, external steel fire-escape zig-zag stairs on tall blocks, stacked AC outdoor units, vertical stainless exhaust ducts, small high stairwell windows, service roll-up doors, and occasional painted street-art/brand murals on large blank side walls).
* **10+ Distinct Non-Box Massing Archetypes:**
  1. `pencilTower` — Narrow 6–9 m × 18–34 m Tokyo infill tower with external stairwell core, stacked vertical blade signs, rooftop water tank.
  2. `steppedSetback` — 2-tier or 3-tier setback block with mid-level parapet terrace, railings, and rooftop greenery/pergola.
  3. `lCornerBlock` — L-shaped footprint forming a recessed corner pocket plaza with bench/tree/kiosk.
  4. `chamferCorner` — Cut-45° corner entrance tower with curved/angled canopy and upper vertical corner glazing.
  5. `cantileverBrutalist` — Recessed shadowed ground-floor arcade supporting a wider overhanging ribbed concrete upper volume.
  6. `machiyaRow` — 2–3 narrow staggered Japanese shophouses sharing one plot with varied eave heights, pitched kawara-tile roofs, overhanging lattice *koushi* second-floor screens, and hanging lanterns.
  7. `brickWarehouse` — Arched masonry bays, stepped gable parapet, iron tie-plates, clerestory roof monitor, and loading dock.
  8. `glassAtrium` — Curtain-wall commercial podium + glazed corner atrium + illuminated penthouse crown.
  9. `residentialFlats` — Deep recessed cantilevered apartment balconies with varied privacy dividers, frosted glass rails, and exterior corridor stairs.
  10. `courtyardLowrise` — U-shaped 2–3 storey commercial court with central paved alley and hanging string-lights/banners.
* **Varied Ground Aprons:** Each building plot emits a district-appropriate ground apron (warm granite pavers, dark asphalt yard, herringbone brick, timber deck, or raised curbed planter border) instead of exposing raw uniform grey ground between lots.

### 3.4 Upgraded Architectural Facade & Storefront Renderer (`src/render/districtPasses/streetFacades.ts` + `signTypography.ts`)
* Replace the flat 2D `fillRect` window grids in `streetFacades.ts` with rich multi-layered procedural architectural textures:
  * **6 District Cladding Families:** `curtainGlass` (reflective anodized mullions + dark spandrels + interior ceiling light strips), `precastFluted` (textured concrete panels + expansion joints + deep shadow reveals), `agedTile` (Japanese mosaic wall tiles + rain-streak weathering under sills), `brickHeritage` (varied running-bond masonry + stone lintels + arched tops), `showaPlaster` (warm stucco/timber *machiya* + shoji lattice + sliding shutters), `industrialCorrugated` (ribbed galvanized steel + clerestory ribbon glass + rust-streaked seams).
  * **Window Realism:** Multi-depth recessed reveals, varied interior room lighting (warm amber desk/living glow, cool office fluorescent ceilings, dark reflective sky-gradient glass with diagonal specular streaks, staggered blinds/curtains/shelving silhouettes).
  * **Back-Alley / Party-Wall Tiles (`ALLEY_concrete`, `ALLEY_brick`, `ALLEY_metal`, `ALLEY_mural_*`):** Dedicated non-frontage wall tiles with service vents, pipe shadows, small frosted stairwell windows, weathered stains, and occasional tasteful district murals.
  * **Varied Storefront Ground Tiles (`SHOP_*`):** Rich window displays (café silhouettes, hanging garments, bookcases, glowing arcade cabinets, ramen noren, bakery shelves, half-drawn corrugated shutters with painted logos) instead of single-color flat bars.

### 3.5 Reusable Biome Roadside Micro-Detail Kit (`src/render/roadsideKit.ts`)
* Node-safe helper emitting 0–15 m foreground strips into `Harbour` + `CityBatches` along any `CompiledEdge` range `(edge, fromU, toU, side, theme, opts)` while respecting `isClearOfRoad` / `SceneryLots`:
  * **`canyon` theme (C2, C4):** Rockfall steel catch-fences, concrete avalanche half-galleries (open-sided colonnade roofs over cliff roads), sloped steel penstock conduits, roadside orange/white reflector delineator posts, emergency turnout bays with safety cones & parked maintenance trucks, layered multi-height conifers + mossy basalt boulders + drainage culverts.
  * **`industrial` theme (C3, C8):** Overhead pipe & cable-tray bridges, galvanized steel floodlight trusses (casting real warm sodium/amber glow strips for dark dusk sections), stacked steel coils/pallets/drums behind low jersey barriers, rail-siding signal posts, parked semi-trailers/forklifts/haul trucks, hazard-striped safety bollards & electrical cabinets.
  * **`urban` / `oldTown` / `expressway` themes (C5, C6, C7):** Expressway sound-barrier acoustic walls (tinted glass + steel posts along elevated viaducts), overhead highway directional gantries, Japanese timber/concrete utility poles with crossarms + sagging catenary wires, sidewalk clusters (glowing vending machines, bicycle racks, curbed tree planters, bus shelters, street banners, café umbrellas), and street-parked cars.

### 3.6 Cross-Circuit Sign Leak Fix (Part of Phase 1)
* Fix [src/track/sakuragiCanalDef.ts](file:///home/aathiran23/Projects/ultra-radical-racing/src/track/sakuragiCanalDef.ts) and [src/render/networkDecor.ts](file:///home/aathiran23/Projects/ultra-radical-racing/src/render/networkDecor.ts) so non-Shinkai circuits never inherit `GantryVariant` `4`/`5` (`J1 AKIBA WEST` / `J2 AKIBA NORTH`) by default — add clean generic route-direction gantry variants (`TURN LEFT`, `TURN RIGHT`, `KEEP LEFT`, `KEEP RIGHT`, `FORK AHEAD`) to `cityProps.ts` for non-Shinkai defaults, and add an automated test asserting zero `AKIBA`/`SHINKAI` strings on C2–C8.

---

## 4. Phased Course Overhaul Specifications (Phases 2–5)

Each phase ships as a complete, verified milestone (all tests + `scenery-audit.mjs` passing, atlas heights `<= 4096 px`).

### Phase 2 — C4 Arashi Dam & C8 Kazan Steelworks (Worst Dead Zones & 6-Tile Atlases)

#### C4 — Arashi Dam & Canyon (`c4-arashi-dam`)
* **Files:** `arashiArt.ts`, `arashiDamStructures.ts`, `arashiTunnels.ts`, `arashiTerrain.ts`, `arashiKit.ts`, `test/arashiKit.test.ts`
* **Targets:**
  * Bare (0–25 m) stretches: `30% → <= 6%` (only declared reservoir/gorge overlook windows in `openViewRanges`).
  * Bespoke atlas tiles: `6 → >= 22` (hydro sector markers, spillway flow gauges, tunnel emergency signs, penstock pressure plates, mountain road warning boards, maintenance depot signage, avalanche-gallery placards, alpine tourist overlook map boards).
  * Living world: parked vehicles `2 → >= 10` (hydro utility pickups, service vans, parked touge spectators at overlooks/Powerhouse), spectators `12 → >= 36`.
* **Edge-by-Edge Deliverables:**
  * **`s5SpillwayJump` (409 m, currently 85% bare / 220 m gap):** Add canyon-side spillway chute retaining buttresses, hydro discharge monitoring house + lit catwalk on right flank, overhead steel telemetry/penstock pipe-bridge framing the jump takeoff, dense multi-tier alpine conifers & rockfall nets on left embankment, and roadside sodium reflector masts.
  * **`s2bRimClimb` (192 m, currently 67% bare) & `s2aIntakeHairpin`:** Build a Japanese mountain **concrete avalanche half-gallery** (open-sided sunlit/dusk-lit pillars on the canyon edge, bolted rock-cut wall on the inside), rockfall catch-fences, and a hairpinned observation turnout with parked cars & spectators.
  * **`s3bDamExit` (93 m, 100% bare), `jSplit*` / `jRejoin*` (67–100% bare):** Add hydro gatehouse control buildings, transformer switchyard bays, overhead warning gantries, tunnel emergency lay-bys, and illuminated portal aprons.
  * **`s6bGorgeReturn` (223 m, 55% bare):** Add tailrace maintenance yard (corrugated service sheds, spare turbine runners, cranes, parked hydro trucks), riverside rock-rip-rap walls, and gorge floodlight towers leading back into S0 Powerhouse.

#### C8 — Kazan Steelworks & Quarry (`c8-kazan-steelworks`)
* **Files:** `kazanArt.ts`, `kazanStructures.ts`, `kazanDistrict.ts`, `kazanTerrain.ts`, `kazanKit.ts`, `test/kazanKit.test.ts`
* **Targets:**
  * Bare (0–25 m) stretches: `19% → <= 5%`.
  * Bespoke atlas tiles: `6 → >= 22` (furnace tap-floor boards, molten-slag caution plaques, crane load-limit plates, conveyor bay numbers, quarry bench elevation boards, haul-road yield signs, sinter/rolling-mill banners, industrial corrugated/brick facade panels).
  * Living world: parked vehicles `2 → >= 12` (mining haul trucks, industrial flatbeds, crew service pickups, parked worker cars at foundry gates), spectators `12 → >= 32`.
  * **Dusk Readability Fix:** Add warm sodium/molten-amber floodlight masts, glowing slag channels, illuminated rolling-mill clerestory windows, and safety strip lighting along every dark quarry/viaduct edge so dusk silhouette reads dramatically instead of turning pitch black.
* **Edge-by-Edge Deliverables:**
  * **`s5PitHairpin` (122 m, currently 100% bare dark void):** Build a dramatic lit quarry floor staging complex around the hairpin — terraced basalt benches with steel rock-bolts, towering floodlight rigs, parked massive yellow haul trucks & excavator shovel, sump pump-house with glowing status panels, and safety hazard railings.
  * **`s2bViaductClimb` (412 m, currently 35% bare / 260 m L gap):** Span the viaduct with overhead hot-blast pipe bridges, side steel conveyor galleries, rolling-mill facade walls close to the deck, and warm viaduct light poles every 32 m.
  * **`conveyorJump` (389 m, 37% bare) & `jSplit*` (100% bare):** Enclose the fork with smelter transfer towers, overhead slag-ladle crane trusses, glowing molten-trough grates below the jump, and foundry control cabins flanking both split lanes.

---

### Phase 3 — C3 Minato Freight & Interchange (Sterile Concrete Desert → Living Port)

* **Files:** `minatoArt.ts`, `minatoInterchange.ts`, `minatoFreight.ts`, `minatoHarbour.ts`, `minatoTerminals.ts`, `minatoLogistics.ts`, `minatoKit.ts`, `test/minatoKit.test.ts`
* **Targets:**
  * Bare (0–25 m) stretches: `26% → <= 6%` (only declared harbour water overlooks in `openViewRanges`).
  * Bespoke atlas tiles: expand `minatoArt.ts` with **12+ port architectural/commercial facade & signage tiles** (customs offices, cold-storage bays, stevedore depots, marine supply shops, berth dispatch boards, highway interchange directional signs), splitting cleanly into two `<= 2048×2048` sheets if `> 32` tiles.
  * Living world: parked vehicles `2 → >= 16` (tractor-trailers, customs vans, port patrol/tuner cars at terminal gates), spectators `17 → >= 50`, plus coastal windbreak pine strips & median planters (currently `0` trees!).
* **Edge-by-Edge Deliverables:**
  * **`portFlyover` (318 m, currently 94% bare / 300 m gap) & `s2cUpperCollector` (57% bare):** Add elevated expressway acoustic barriers, overhead steel port-authority gantry arches, tall dockside floodlight towers rising beside deck height, adjacent multi-storey port logistics buildings/silos flanking the deck at close range, and viaduct underside structural trusswork.
  * **`portRailYard` (328 m, currently 56% bare) & `jSplit*` (100% bare):** Build dense rail-freight intermodal corridor: overhead rail-transfer gantry cranes straddling the siding, stacked stenciled container walls, rail signal bridges, corrugated freight sheds with open loading bays, parked flatbed semi-trucks, and customs inspection booths right at the split/rejoin.
  * **`s2bHelicalClimb` (382 m, currently 47% bare / 360 m R gap):** Dress the interior & exterior of the interchange helix with tiered port headquarters buildings (using the new multi-tenant architectural kit — no more generic black/white cubes!), painted asphalt truck-marshalling lanes & landscaped median islands on the ground below so looking down from the ramp reveals a bustling working port instead of an empty grey slab.

---

### Phase 4 — C6 Tatsumi Wangan & C7 Sakuragi Old Town (Repetitive Filler → Authored Neighborhoods)

#### C6 — Tatsumi Wangan Loop (`c6-tatsumi-wangan`)
* **Files:** `tatsumiArt.ts`, `tatsumiLandmarks.ts`, `tatsumiDistrict.ts`, `tatsumiKit.ts`, `tatsumiMotion.ts`, `test/tatsumiKit.test.ts`
* **Targets:**
  * Eliminate the 10 identical `block()` filler calls in `tatsumiDistrict.ts` — replace with 3 visually distinct sub-districts using the new multi-tenant architectural kit: **Ariake Waterfront Commercial** (glazed coastal towers + terraced cafés), **Toyosu Marine Warehouses** (corrugated logistics halls, crane wharves, cold-storage docks), and **Tatsumi PA & Refinery Zone**.
  * **Tatsumi PA Overhaul:** Expand from 2 parked cars to a genuine **14–18 car golden-hour/midnight JDM car meet** (angled parking stalls with varied builds/underglows, vending pavilion, illuminated PA lounge building, elevated viewing rail overlooking the bay, 40+ car-meet spectators, crew flags).
  * **`s1RainbowViaduct` (744 m) & Bay Foreground:** Add Shuto-style overhead green/gold highway gantries every 140 m, glass/steel expressway sound walls along inner segments, bay shipping-channel marker buoys, timber/concrete pier pilings, anchored coastal freighters, and multi-layered bayfront breakwaters to break up the flat water plane.
  * Atlas tiles: expand from 10 highway boards to **24+ bespoke Wangan/Odaiba/marine tiles** (keeping each sheet `<= 2048×4096`).

#### C7 — Sakuragi Old Town & Canal (`c7-sakuragi-canal`)
* **Files:** `sakuragiArt.ts`, `sakuragiStreets.ts`, `sakuragiCanal.ts`, `sakuragiDistrict.ts`, `sakuragiCanalDef.ts`, `sakuragiKit.ts`, `test/sakuragiKit.test.ts`
* **Targets:**
  * **Fix `J1/J2 AKIBA` sign leak** (verified via automated test).
  * **Split `2048×4352` atlas** into two `<= 2048×2048` sheets (`sakuragi-landmarks` + `sakuragi-town`) so it never exceeds WebGL's `4096` max texture size.
  * **True Heritage Street Craft (Kill Flat Shutter Boxes & 4-Door `townHouse()` Clones):**
    * Replace `addTramAvenue` & `addOldTownAlley` uniform box rows with the new multi-tenant `machiyaRow` + `brickWarehouse` + `courtyardLowrise` builders featuring **28+ distinct named old-town shops** (`brandRoster.ts` `oldTown` pool), staggered roof heights, pitched *kawara* tile eaves, second-floor *koushi* wooden latticework, recessed shop windows, cloth *noren*, hanging paper lanterns, vintage enamel ads, parked bicycles, and potted pines.
    * **Rebuild `marketArcade`:** Replace the flat dark rectangles on brown stick posts with a proper Japanese *shotengai* arched glass-and-iron skylight roof, truss ribs, bustling produce/tea/craft stalls on both flanks, hanging festival pennants, and warm overhead pendant lanterns.
    * **Dress Canal & Drawbridge Aprons:** Replace exposed grey ground around `s5DrawbridgeJump` and `canalEmbankment` with cobbled quay promenades, weeping willow & cherry trees, stone canal balustrades, waterside café terraces with umbrellas, moored wooden canal boats, and vintage iron streetlamps.
  * Living world: parked cars `1 → >= 12` (street-parked kei vans/classic coupes/delivery trucks along wide aprons & Tram Depot), spectators `16 → >= 64` (market shoppers, canal strollers, tram stop commuters).

---

### Phase 5 — C5 Yotsuba Metro, C2 Kurogane Ridge & C1 Shinkai Bay Finishing Pass

#### C5 — Yotsuba Metro Circuit (`c5-yotsuba-metro`)
* **Files:** `yotsubaArt.ts`, `yotsubaHorizon.ts`, `yotsubaConcourse.ts`, `yotsubaKit.ts`, `test/yotsubaKit.test.ts`
* **Deliverables:**
  * Split `2048×4352` atlas into two `<= 2048×2048` sheets (`<= 4096` WebGL safe).
  * Upgrade `emitYotsubaBlocks()` in `yotsubaHorizon.ts` to use the new orientation-aware multi-tenant architectural kit (breaking up uniform S4/S5 Civic Plaza outer blocks and replacing flat grey plaza paving around the Clock Tower with terraced stone steps, sunken fountain plaza, metro entrance pavilions, café kiosks, and street trees).
  * Raise parked cars from `2 → >= 12` and spectators `44 → >= 60`.

#### C2 — Kurogane Ridge (`c2-kurogane-ridge`)
* **Files:** `kuroganeRidge.ts`, `kuroganeHeadland.ts`, `kuroganeKit.ts`, `test/kuroganeKit.test.ts`
* **Deliverables:**
  * Dress `s3aRidgeClimb` (currently 100% bare / 140 m gap) and `jSplit*`/`jRejoin*` transitions with `roadsideKit.ts` `canyon` avalanche half-gallery, rockfall nets, touge turnout bay with parked tuner cars & glowing vending machines, and mountain reflector posts.
  * Raise parked cars from `4 → >= 12` (adding touge meet cars at S2 PA and S3 turnout).

#### C1 — Shinkai Bay (`c1-shinkai-bay`)
* **Files:** `src/render/districts.ts`, `src/render/shopArt.ts`, `src/render/buildingKit.ts`
* **Deliverables:**
  * Replace random 2-syllable `shopName()` gibberish (`KUNRU`, `ZANMO`, `KOLU`…) with the curated 40+ `akiba` brand pool from `brandRoster.ts` (zero adjacent repeats, authentic Neo-Tokyo electronics/arcade/tuner/dining names) while preserving C1's deterministic layout and `test/shinkaiAssets.test.ts` contracts.
  * Add extra upper-floor architectural accent variation in `buildingKit.ts` (`middle`/`roof`) so long Akiba stretches don't repeat identical balcony/bay rhythms.

---

## 5. Verification, Contracts & Acceptance Criteria

Every phase follows **Lane 2** verification rules from [AGENTS.md](../AGENTS.md):
1. **Build & Tests:** `npm run build` + touched `*Kit.test.ts` while iterating; full `npm test` once at the end of each phase. (Zero simulation/physics files touched, so parity remains bit-exact.)
2. **Audit Gate:** `node scripts/scenery-audit.mjs --strict` must pass with **0 violations** for every completed phase's circuits:
   - `<= 6%` bare 0–25 m stretches outside declared `openViewRanges`,
   - `>= 16–22` unique bespoke atlas tiles per circuit,
   - `<= 4096 px` max texture dimension across every canvas atlas,
   - `0` adjacent duplicate tenant names,
   - `0` leaked Shinkai/Akiba signs on C2–C8,
   - Meets parked-car and spectator minimums.
3. **Worst-Edge Visual Sign-Off:** On any machine with a browser, capture and inspect screenshots at the **3 worst-scoring edges** reported by `scripts/scenery-audit.mjs` (plus `?gfx=low` check) and verify no floating props, no z-fighting, no road-envelope intrusion, and clean disposal on restart.
4. **Docs Hygiene:** Update the Progress Tracker below after each phase and add one concise line in `docs/ROADMAP.md` (plus `docs/ARCHITECTURE.md` rows for new shared modules `brandRoster.ts`, `storefrontKit.ts`, `roadsideKit.ts`).

---

## 6. Progress Tracker

| Phase | Scope | Status | Notes |
|---|---|---|---|
| **Phase 1** | Anti-Slop Foundation (`scripts/scenery-audit.mjs`, upgraded `test/sceneryCoverage.ts`, `brandRoster.ts`, orientation-aware multi-tenant `districtBuildings.ts` + `storefrontKit.ts`, upgraded `streetFacades.ts`, `roadsideKit.ts`, C7 `AKIBA` sign-leak fix) | ✅ Done | Verified (`npm run build`, `environmentFoundation.test.ts`, all kit tests, `scenery-audit.mjs` = 0 sign leaks across C2–C8) |
| **Phase 2** | C4 Arashi Dam & C8 Kazan Steelworks overhaul | ✅ Done | C4 bare `30%→2%` (both `47%→86%`, 15 cars, 50 crowd, 20+ tiles); C8 bare `19%→3%` (both `51%→77%`, 15 cars, 44 crowd, 22+ tiles); both pass `--strict` |
| **Phase 3** | C3 Minato Freight & Interchange overhaul | ✅ Done | Bare `26%→1%` (both `59%→90%`, 20 cars, 73 crowd, 2048 px atlas w/ 24+ tiles, coastal pines); passes `--strict` |
| **Phase 4** | C6 Tatsumi Wangan & C7 Sakuragi Old Town overhaul | ✅ Done | C6 both `87%→92%`, 20 cars, 58 crowd, `3072 px` split sheets; C7 both `96%→99%`, 14 cars, 74 crowd, `4608→3328 px` split sheets, vaulted Shotengai arcade; both pass `--strict` |
| **Phase 5** | C5 Yotsuba Metro, C2 Kurogane Ridge & C1 Shinkai Bay finishing pass | ✅ Done | C5 `4352→4096 px` split sheets, orientation-aware blocks, 15 cars, 67 crowd; C2 bare `24%→9%` (both `46%→63%`, 14 cars); C1 curated 144-brand Akiba roster; all 8 courses pass `--strict` |
