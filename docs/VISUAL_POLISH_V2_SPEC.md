# Visual Polish V2 Spec

Master specification for the 4-phase Visual Polish V2 pass (Lane 2 — visual/shader/geometry only; zero physics, collider, AI, or simulation parity changes).

Reference this file before starting each phase so requirements stay intact across context compaction.

---

## Global Invariants (All Phases)
- **Lane 2:** Never alter physics, Rapier wall colliders, road geometry/elevation, AI, or fixed-step simulation.
- **Performance:** Reuse geometries/materials/uniforms; allocate `THREE` objects at build time, never per frame; keep custom meshes `<= 4` per circuit kit and atlases `<= 4096 px`.
- **Clearance:** Every new roadside/overhead/tunnel element must clear the 3D road envelope (jump edges require `+10 m` to `+12 m` overhead clearance).
- **Disposal:** Every material, texture, and geometry created in a race must be cleanly disposed in `Game.dispose()`.
- **Verification after each phase:** `npm run build` + touched Vitest files + `node scripts/scenery-audit.mjs --strict` (where scenery is modified); full `npm test` at end of Phase D.

---

## Phase A — Rendering Foundation: Flicker Elimination & Unified Animated Water
**Status:** `✅ Complete` (build + 7 test suites / 42 tests green)

### A1. Kill Building Flickering (Shinkai Bay & Shared Neo-Tokyo Buildings)
1. **Camera depth-buffer precision (`src/game/Game.ts`, `src/camera/ChaseCamera.ts`):**
   - Raise race camera `near` from `0.1` → `0.5` and tighten `far` from `7000` → `3800` (verifying hood/bumper cam never clips the car body). This increases 24-bit Z-buffer precision by **~5×** at 100–600 m.
2. **Shader anti-aliasing & LOD fading (`src/render/buildingMaterials.ts`):**
   - Compute per-fragment screen-space window-cell footprint `cellFoot = max(length(dFdx(vTileUv * 4.0)), length(dFdy(vTileUv * 4.0)))` (and `tileFoot` for downtown tiles).
   - Smoothly attenuate `uRelief` normal perturbation (`reliefFade = 1.0 - smoothstep(0.18, 0.72, cellFoot)`) so distant/grazing walls don't generate high-frequency normal spikes.
   - Smoothly fade `sampleInteriorRoom()` high-frequency interior contrast (blinds, bright ceiling lamps, per-cell random contrast) into a pre-integrated average room luminance as `cellFoot` goes from `0.20` → `0.85`, replacing hard `step()` cutoffs with derivative-aware `smoothstep()`.
   - Soften glass specular exponent (`mix(110.0, 24.0, specFade)`) and attenuate peak intensity at distance/grazing angles so `UnrealBloomPass` never receives 1-pixel specular fireflies.
   - Attenuate razor-thin `emissiveSeam` HDR bloom spikes and distant `winHash` office pops using `smoothstep()` + footprint fade.
   - Ensure `ntDdx/ntDdy` clamping still prevents atlas tile bleed while allowing smooth mip selection at grazing distances (`±0.08` or distance-attenuated detail blend).
3. **Coplanar / near-flush geometry clearance (`src/render/buildingPrefabs.ts`, `src/render/buildingKit.ts`):**
   - Audit and push near-flush facade accents, glow panels, glass doors, and awning sign strips (`0.018–0.08 m`) to safe `>= 0.14 m` offsets (or non-overlapping depths) so zero surfaces Z-fight even at 500 m.

### A2. Unified Next-Gen Animated Water Shader (`src/render/waterShader.ts`)
- Create `src/render/waterShader.ts` exporting `createWaterMaterial(preset, opts)` and `WaterPreset`:
  - `'bay'` (C1 Shinkai, C2 Kurogane, C3 Minato, C6 Tatsumi)
  - `'canal'` (C7 Sakuragi — sunlit translucent turquoise with gentle current & subtle simulated caustic bed shimmer)
  - `'alpine'` (C4 Arashi — upper calm reservoir + lower fast-flowing gorge tailrace with spillway whitewater foam driven by elevation/world-Y split)
  - `'slag'` (C8 Kazan — slowly advecting viscous dark basalt crust cracking open to pulsing incandescent magma veins in the slag canal + dark oily industrial harbour water with warm foundry reflection shimmer)
- Shader features:
  - Dual-scrolling rotated normal-map octaves + slow domain-warped macro swell driven by `uTime` (zero repeating sine-grid artifacts, hardware-mipmapped so horizon never shimmers).
  - Live `RENDER` sync in `onBeforeRender` (`uTime`, `uSunDir`, `uSunColor`, `uSkyHorizon`, `uSkyTop`, `uSkyMid`, `uNightGlow`).
  - Schlick Fresnel sky/horizon reflections + deep-to-shallow absorption color + subtle backlit subsurface crest turquoise scatter.
  - Dual-lobe sun/moon specular glint path (distance-stabilized so no firefly flicker) + dusk/night vertical city-neon/foundry reflection shimmer.
  - Optional flow vector + shoreline/seawall foam edge.
- Wire into all 5 water emitters (`infrastructure.ts`, `tatsumiLandmarks.ts`, `sakuragiCanal.ts`, `arashiTerrain.ts`, `kazanTerrain.ts`), preserving mesh names (`bay-water`, `tatsumi-bay-water`, `sakuragi-canal-water`, `arashi-water`, `kazan-slag-water`) and disposal flags.

---

## Phase B — Unique Per-Circuit Road Borders & Bespoke Tunnel Architecture
**Status:** `✅ Complete` (build + 7 test suites / 45 tests green)

### B1. Per-Circuit Road Border Styles (`src/track/route.ts`, `src/track/networkCityMesh.ts`, `src/track/*Def.ts`)
Add optional `barrierTheme?: BarrierTheme` on `TrackDef` (and optional per-edge override) with **6 visually distinct barrier profiles** (visual geometry only; Rapier wall colliders untouched):
1. `cyber` (`c1-shinkai-bay`, `c5-yotsuba-metro`): Sleek Neo-Tokyo Jersey wall + recessed LED chase strip + dark brushed-steel top rail.
2. `touge` (`c2-kurogane-ridge`): Galvanized steel W-beam guardrail on I-beam posts, low stone/concrete mountain curb, red/white chevron curve delineators on bends.
3. `shuto` (`c3-minato-interchange`, `c6-tatsumi-wangan`): Ribbed Shuto expressway concrete parapet + twin silver-steel pipe top rails + white/amber cat's-eye reflectors + smoked acoustic glass panels on viaducts.
4. `dam` (`c4-arashi-dam`): Heavy chamfered hydro-concrete parapet + dark riveted steel floodgate rail + warm sodium delineator bollards (switching to `touge` guardrail on canyon switchbacks if appropriate).
5. `heritage` (`c7-sakuragi-canal`): Dressed ashlar granite curb + weathered stone parapet wall + dark cast-iron bollards & warm brass caps (zero neon plastic strips!).
6. `industrial` (`c8-kazan-steelworks`): Heavy weathered rust-steel & yellow/black hazard-striped crash beam, bolted I-beam stanchions, concrete industrial kerb, chunky amber safety beacons.

### B2. Bespoke Tunnel Themes (`src/render/infrastructure.ts`, `src/render/surfaceShader.ts`, `src/render/districtPasses/arashiTunnels.ts`, `src/render/districtPasses/kazanStructures.ts`)
Add `tunnelTheme?: 'cyber' | 'immersed' | 'masonry' | 'hydro' | 'furnace'` to tunnel specs and upgrade geometry + interior liner shaders:
1. `cyber` (`c1-shinkai-bay`): Chamfered dark acoustic panels, angled vault ribs, continuous recessed edge guide strips, green/amber overhead lane-matrix signs, emergency SOS alcoves, ceiling jet fans.
2. `immersed` (`c6-tatsumi-wangan` `s3ImmersedTube`): **Rectangular flat-ceiling immersed bay box tunnel** (Tokyo Port Tunnel style) with cream ceramic tiled lower walls, side inspection catwalk, linear warm-sodium + cool-white ceiling troffer bays, overhead ventilation louver baffles, exit distance boards.
3. `masonry` (`c7-sakuragi-canal`): **Historic red-brick & dressed-granite vaulted underpass** with stone voussoir portal arches, riveted dark-iron cross girders, warm antique amber wall sconces.
4. `hydro` (`c4-arashi-dam` `damTunnelWest` / `damTunnelEast`): Upgrade West bore walls with rough volcanic shotcrete rock shader + water-seepage specular streaks + warm sodium light boxes; enhance East open gallery pillars & rock overhang.
5. `furnace` (`c8-kazan-steelworks` `slagTunnel`): Upgrade steel-ribbed refractory tunnel with glowing orange recessed slag-grate floor/side channels, overhead exhaust ducting, and heat-lit soot-stained steel portals.

---

## Phase C — Kurogane Ridge (`c2-kurogane-ridge`) Density & Coastal Framing Pass
**Status:** `✅ Complete` (`BOTH% 63%→91%`, `BARE% 9%→1%`, `PROP% 72%→86%`, build + `kuroganeKit.test.ts` + strict audit green)
- Target: raise `BOTH%` from `63%` → `>= 85%`, cut `BARE%` from `9%` → `<= 2%`, keep `ATLAS_H <= 4096`, `customMeshes <= 4`, zero clearance violations, and preserve existing test counts (`kuroganePaddockCars` = 6, `kuroganeOverlookCars` = 4).
- Dress every bare touge switchback (`s4a`, `s4b`, `s4cSwitchback2`): multi-tier dry-stone retaining walls, dense layered Japanese black-pine & cedar groves down outer slopes, reflective touge hairpin chevron boards, hillside torii/shrine lookout, terraced coastal village houses down the valley.
- Frame `s5BridgeJump` & bay vistas (`s1ViaductClimb` inner cove, `s2CliffGallery` outer water): sculpted basalt sea stacks with foam rings, concrete tetrapod breakwaters, working coastal fishing wharf & harbour crane, moored trawlers/sailboats.
- Close remaining bare left/right flanks on `s1ViaductClimb`, `s3bSplitExit`, `ridgeUpper`, `ridgeLower` with rock buttresses, hillside drainage flumes, utility poles, tea stalls, and pine windbreaks.

---

## Phase D — Kazan Steelworks & Quarry (`c8-kazan-steelworks`) Artistic Rework
**Status:** `✅ Complete` (`BOTH% 77%→91%+`, hero bucket-wheel excavators, 5 industrial cathedral silhouettes, stratified iron-ore quarry benches, high-mast dusk floodlights)
- Target: raise `BOTH%` from `77%` → `>= 88%`, `BARE%` `<= 1%`, `PROP% >= 82%`, zero visual checkerboard repetition, rich warm-molten vs cool-slate dusk contrast.
- Replace the rigid `34 m × 29 m` pit checkerboard grid in `kazanDistrict.ts` with authored hero set-pieces:
  - 1–2 colossal **Bucket-Wheel / Rope-Shovel Quarry Excavators** (30–40 m floodlit yellow steel boom, rotating cab, counterweight) cutting into the quarry benches.
  - Winding quarry haul road with staggered varied-heading dump trucks + warm headlight cones, primary rock crusher & vibrating screener tower.
- Replace repetitive `FOUNDRY_WALL_STEEL` annex boxes with distinct industrial cathedral silhouettes across bare flanks (`jSplitBranch`, `slagTunnel` outer flanks, `conveyorJump`, `s4QuarryPlunge`, `s6PitExitReturn`):
  - **Blast Furnace & Cowper Hot-Blast Stoves** with curved bustle pipes & glowing gas flare stacks.
  - **Open-sided Rolling Mill / Ingot Casting Hall** revealing glowing incandescent orange steel slabs through dark steel trusses.
  - **Rail Ore-Car Marshaling Yard** (diagonal tracks, rows of rusted iron-ore gondola cars, overhead gantry cranes, yellow shunting loco).
  - **Spherical Gas Holders & Overhead Pipe-Rack Bridges** (strictly clearing jump headroom `>= 11.4 m`).
- Enrich quarry rock benches in `kazanTerrain.ts` with stratified rust/ochre/basalt iron-ore geological banding + high-mast warm sodium stadium floodlights so silhouettes pop cleanly at dusk.
