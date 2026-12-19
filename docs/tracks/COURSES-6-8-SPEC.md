# Next Three Courses Specification (Courses 6, 7 & 8 — Parallel Wave)

> **Status:** Design & engineering specification (2026-12-19).
> **Goal:** Expand Ultra Radical Racing from 5 playable circuits (`c1`–`c5`) to an 8-course roster with a balanced **2 / 2 / 2 / 2** spread across all four time-of-day look presets (`night`, `daylight`, `dusk`, `goldenHour`), while breaking the C1–C5 structural habits (wide-apron creep, single hairpin-plus-spire-jump template, zero `blockedArms` after C1) and enabling **all three courses to be built in parallel** on isolated branches/worktrees with zero engine conflicts.

---

## 1. Eight-Course Roster Matrix

| # | Track ID & Name | Flagship Look & Biome | Length (Laps) | Elevation | Min R / Sharp (`R <= 85 m`) / L–R | Legal Splits | Signature Identity |
|---|---|---|---:|---:|---|---|---|
| C1 | `c1-shinkai-bay` — Shinkai Bay | `night` · `neoTokyo` | `2.65 km` × 3 | `0 → +10.5 m` | `36 m` / `11` / `44% L` | None *(9 `blockedArms`)* | Living midnight street grid & skyway |
| C2 | `c2-kurogane-ridge` — Kurogane Ridge | `night` · `coastal` | `2.85 km` × 3 | `0 → +16.0 m` | `26 m` / `5` / `68% L` | 1 parallel (`+0.9 m`) | Coastal touge, cliff gallery & bay span |
| C3 | `c3-minato-interchange` — Minato Freight | `daylight` · `harbour` | `2.94 km` × 3 | `0 → +18.0 m` | `34 m` / `12` / `56% L` | 1 asymmetric (`+9.6 m`) | 3-tier daylight interchange & quay jump |
| C4 | `c4-arashi-dam` — Arashi Dam & Canyon | `dusk` · `coastal` | `2.72 km` × 3 | `0 → +24.0 m` | `26 m` / `9` / `52% L` | 1 twin-tunnel (`+9.6 m`) | Hydro-dam crest, canyon climb & plunge jump |
| C5 | `c5-yotsuba-metro` — Yotsuba Metro | `goldenHour` · `neoTokyo` | `2.22 km` × 4 | `-6.0 → +8.0 m` | `26 m` / `10` / `50% L` | 1 3D-stacked (`-11.6 m`) | Compact technical streets & sunken rail trench |
| **C6** | **`c6-tatsumi-wangan`** — **Tatsumi Wangan Loop** | **`goldenHour` · `coastal`** | **`3.15 km` × 3** | **`-7.0 → +14.0 m`** | **`52 m` / `6–7` / `50% L`** *(zero hairpins)* | **1 late-lap finish split** (`tollExpress` vs `paBypass`) | **Pure high-speed flowing bay expressway, 300 m curved immersed tube, double-crest hop into sweeper** |
| **C7** | **`c7-sakuragi-canal`** — **Sakuragi Old Town & Canal** | **`daylight` · `neoTokyo`** | **`2.55 km` × 3** | **`-4.5 → +9.0 m`** | **`30 m` / `8–9` / `50% L`** | **2 splits in one lap** (`marketSplit` + `canalSplit`) | **Grounded sunlit street race with ≥ 6 `blockedArms`, tram avenue, canal underpass & drawbridge hop** |
| **C8** | **`c8-kazan-steelworks`** — **Kazan Steelworks & Quarry** | **`dusk` · `harbour`** | **`2.80 km` × 3** | **`-8.0 → +20.0 m`** *(28 m range)* | **`28 m` / `8–9` / `50% L`** | **1 Jump-vs-Tunnel split** (`conveyorJump` vs `slagTunnel`) | **Brutalist twilight blast furnaces, deep open-pit basalt quarry & airborne-vs-tunnel fork** |

**Roster balance after C6–C8:**
- **Looks:** `night` (C1, C2), `daylight` (C3, C7), `dusk` (C4, C8), `goldenHour` (C5, C6) — **exact 2 / 2 / 2 / 2 split**.
- **Biomes:** `neoTokyo` (C1, C5, C7), `coastal` (C2, C4, C6), `harbour` (C3, C8) — all existing `BiomeThemeId` values, zero new biome shaders required.
- **Car-class showcase:** C6 lets `Vector S` and `Solstice LM` stretch their legs at full top speed; C7 rewards agile street/tuner cars (`Kanjo R`, `Shinkai RS`, `Strada EVO`); C8 showcases torque, drift rotation, and split strategy (`Breaker GT`, `Strada EVO`, `Solstice LM`).

---

## 2. Shared Engineering Rules & Anti-Formula Guardrails

Every course MUST pass **Milestone 1 (Untextured Greybox + Telemetry Gate)** before any Milestone 2 art work begins.

### 2.1 Engine & Validator Invariants (`routeValidator.ts`)
- **Zero banking (`bank: 0`):** `routeValidator.ts` enforces `p.bank === 0`. Banked physics is explicitly out of scope for this parallel wave; do not modify `CarPhysics`, `routeValidator.ts`, or `NetworkRoute.ts`.
- **Analytic closure:** Build all plan and vertical chains with the `Cursor` + `chainPlan()` + `verticalTransition()` / `verticalDip()` + analytical S6 closure helpers (pattern from `kuroganeRidgeDef.ts` / `yotsubaMetroDef.ts`). Target `maxSeamGap < 1e-9 m` and `maxSeamVerticalStep < 1e-9 m` (validator limit `0.001 m`).
- **Deck clearance:** Every stacked crossing keeps `>= 5.0 m` surface-to-surface separation and `>= 3.0 m` headroom (`>= 7.0 m` target; set `slabThickness: 1.0` on all elevated decks).
- **Non-launching normal crests:** Every unflagged vertical crest keeps `R >= 550 m` (`v_launch >= 114.9 m/s`), safely clearing `Solstice LM` boosted top speed (`102.7 m/s`) and Radical tunes.
- **One-way profiles:** `direction: 1` on every lane, keeping persistent `fwd1` / `fwd2` lane IDs across every `profileKeys` taper.
- **Sunken road cutouts:** Any road dipping below `y = 0` (`C6` immersed tube, `C7` canal underpass, `C8` open-pit quarry) MUST define clean `groundCutouts` polygons wrapping the depressed corridor so neither the visual ground plane nor the `y = 0` fallback plane clips through the road.
- **Honest `legalSplits`:** Zero open `WRONG WAY` traps; `startS` must never lie inside a split; every split leg pairs a distinct tactical trade-off (width / length / elevation / curvature) with `< 0.5 s` solo AI pace delta between main and branch legs and clean `R` resets on both legs.

### 2.2 Breaking the C1–C5 Habits
- **Curb wide-apron creep:** C4 (46% wide) and C5 (50% wide) flared too much of the lap to `18–19 m`. Keep `widePct` (`>= 17.5 m`) bounded per course: **`<= 18%`** on C6, **`<= 28%`** on C7, **`<= 32%`** on C8. Only flare `25–30 m` ahead of tight corners (`R <= 40 m`) and split mouths.
- **No copy-paste `broadcastSpire` behind jumps:** C2–C5 all placed a scaled `broadcastSpire` `62–74 m` straight down the jump landing axis. On C6–C8, anchor sightlines with **bespoke structural landmarks** (Bay Refinery Gate & Twin Suspension Pylons on C6; Red-Brick Tram Depot & Clock Archway on C7; Twin Blast-Furnace Gantry & Ore Crusher Tower on C8). Do not use `kind: 'broadcastSpire'` as a proxy jump target.
- **Balanced L/R turning:** Keep sharp-corner (`R <= 85 m`) cumulative left/right turning within **45/55 to 55/45**.

### 2.3 Visual, Signage & GPU Budgets
- **No leaked Shinkai copy:** Set `guessedGantries: false`; author course-specific start/split portals, `150 m` / `75 m` braking boards ahead of every heavy braking corner (`R <= 45 m`, or `R <= 60 m` on C6), and backed single-sided directional chevrons.
- **GPU budget (`scripts/gpu-profile.mjs` @ 1080p High):** `<= 400` draw calls, `<= 1.4M` triangles (target `<= 950k` tris like C5's `753k`), `<= 4.0 ms` median / `<= 5.0 ms` p95. Use the `Harbour` batched mesh + procedural canvas atlas pattern (`<= 4` custom meshes per course, `userData.disposeMaterial = true`, zero per-frame allocations).
- **4-look & `gfx=low` parity:** Every course must read cleanly in `daylight`, `goldenHour`, `dusk`, and `night`, plus `gfx=low` (retain terrain silhouettes, landmarks, braking boards, and split portals on Low; trim foliage/micro-props first).
- **Always open the browser with `?mute`** (AGENTS.md rule).

---

## 3. Parallel Development & Zero-Conflict Architecture

All three courses are designed to be developed **simultaneously in three independent chats**. Follow these rules strictly so merges stay trivial.

### 3.1 Workspace & Dev-Server Isolation
Create three separate git worktrees from the same `main` commit (after committing this spec):

```powershell
git worktree add ../urr-c6 -b feat/c6-tatsumi-wangan
git worktree add ../urr-c7 -b feat/c7-sakuragi-canal
git worktree add ../urr-c8 -b feat/c8-kazan-steelworks
```

Assign each chat a dedicated Vite port so concurrent browser QA sessions never collide:
- **C6 (`feat/c6-tatsumi-wangan`):** `npm run dev -- --port 5176`
- **C7 (`feat/c7-sakuragi-canal`):** `npm run dev -- --port 5177`
- **C8 (`feat/c8-kazan-steelworks`):** `npm run dev -- --port 5178`

### 3.2 Frozen Core Files (DO NOT MODIFY in C6 / C7 / C8 Branches)
To keep all three branches parallel-safe and guarantee bit-exact `scripts/parity.mjs`:
- **Never edit:** `src/car/*`, `src/physics/*`, `src/ai/*`, `src/game/*`, `src/track/NetworkRoute.ts`, `src/track/routeValidator.ts`, `src/render/lookPresets.ts`, `src/ui/coursePrints.ts`, or any existing C1–C5 track/kit/pass/test file.
- **If an agent hits a genuine engine bug** (e.g., an edge case with two `legalSplits` or branch jump validation), stop and report it rather than patching shared simulation code inside a course branch.

### 3.3 File Ownership Map

| Scope | C6 (`c6-tatsumi-wangan`) | C7 (`c7-sakuragi-canal`) | C8 (`c8-kazan-steelworks`) |
|---|---|---|---|
| **Track def** *(100% owned)* | `src/track/tatsumiWanganDef.ts` | `src/track/sakuragiCanalDef.ts` | `src/track/kazanSteelworksDef.ts` |
| **Planner & SVG** *(100% owned)* | `scripts/plan-course-6.mjs`<br>`docs/tracks/city-circuit-6/plan.svg` | `scripts/plan-course-7.mjs`<br>`docs/tracks/city-circuit-7/plan.svg` | `scripts/plan-course-8.mjs`<br>`docs/tracks/city-circuit-8/plan.svg` |
| **Kit & motion** *(100% owned)* | `src/render/tatsumiKit.ts`<br>`src/render/tatsumiMotion.ts` | `src/render/sakuragiKit.ts`<br>`src/render/sakuragiMotion.ts` | `src/render/kazanKit.ts`<br>`src/render/kazanMotion.ts` |
| **District passes** *(100% owned)* | `src/render/districtPasses/tatsumi*.ts` | `src/render/districtPasses/sakuragi*.ts` | `src/render/districtPasses/kazan*.ts` |
| **UI print** *(100% owned)* | `src/ui/tatsumiPrint.ts` | `src/ui/sakuragiPrint.ts` | `src/ui/kazanPrint.ts` |
| **Posters / shots** *(100% owned)* | `public/circuits/tatsumi-*.webp` (4 files) | `public/circuits/sakuragi-*.webp` (4 files) | `public/circuits/kazan-*.webp` (4 files) |
| **Tests** *(100% owned)* | `test/tatsumiWanganRoute.test.ts`<br>`test/tatsumiWangan.test.ts`<br>`test/tatsumiKit.test.ts` | `test/sakuragiCanalRoute.test.ts`<br>`test/sakuragiCanal.test.ts`<br>`test/sakuragiKit.test.ts` | `test/kazanSteelworksRoute.test.ts`<br>`test/kazanSteelworks.test.ts`<br>`test/kazanKit.test.ts` |
| **`CityDecorator` ID** | `'tatsumi-wangan'` | `'sakuragi-canal'` | `'kazan-steelworks'` |
| **Area field in `route.ts`** | `tatsumiArea?: TatsumiArea` | `sakuragiArea?: SakuragiArea` | `kazanArea?: KazanArea` |
| **`ATLAS_CONFIG` code** | `'C6'` | `'C7'` | `'C8'` |

### 3.4 Shared Append-Only Touchpoints (Keep Diffs Minimal!)
Each branch adds **only its own entries at the bottom of existing lists/switches** (never reformatting or refactoring C1–C5 lines) in these 11 shared files:
1. `src/track/route.ts` — add decorator literal to `CityDecorator`, optional `<course>Area` field on `NetworkRouteDefinition`, and `<Course>Area` interface at bottom.
2. `src/tracks/registry.ts` — import track def and append 1 `TrackDef` entry at the end of `trackDefs`.
3. `src/render/cityPlan.ts` — add decorator check + `apply<Course>DistrictPass(ctx)` + `prune<Course>Props(ctx)` lines right after Yotsuba's lines.
4. `src/render/networkCity.ts` — add `reserve<Course>` + `build<Course>Kit` hook right after Yotsuba's lines.
5. `src/render/cityMotion.ts` — add `else if (decorator === '<id>' && route)` branch right after Yotsuba's branch.
6. `src/ui/atlas.ts` — add `<id>` to `ATLAS_CONFIG` union type and append config object at end.
7. `src/ui/circuit.ts` — import `<course>Print` from `./<course>Print`, add `circuitPrintSvg` branch and course advice/card entry at end.
8. `src/ui/courseArt.ts` — append `prints['<id>']` entry and accent rail branch.
9. `src/ui/screens.ts` — append finish headline entry in `titles`.
10. `vite.config.ts` — append `'test/<course>.test.ts'` at end of `SLOW_TESTS`.
11. `docs/ROADMAP.md` — add one Phase section (`Phase 11` for C6, `Phase 12` for C7, `Phase 13` for C8) with one-line M1/M2 status entries.

### 3.5 Merge Order & Final Integration Gate
Merge branches sequentially into `main` in order **`C6 → C7 → C8`** (resolving only the 1-line adjacent additions in the shared files above). After merging C8, run once on `main`:
```bash
npm run build
npm run test:full
node scripts/parity.mjs --base <prev-main>
```

---

## 4. Course 6 — Tatsumi Wangan Loop (`c6-tatsumi-wangan`)

### 4.1 Identity & Aesthetic Direction
- **Flagship Look:** **Golden Hour** (`defaultLook: 'goldenHour'`, `biome: 'coastal'`). Low blazing amber sun across Tokyo Bay, shimmering bay water, elevated twin-deck concrete soundwalls, glowing early-neon Tatsumi PA car-meet deck, crisp teal-and-gold highway portals, and a long curved immersed bay tunnel with pulsing ceiling light strips.
- **Core Thesis:** *Pure Wangan high-speed flow (`3.15 km`, **zero sub-50 m hairpins**, `min R = 52 m`, `<= 18%` wide aprons) — sustained 220–340 km/h sweeping bends, a 300 m curved under-bay tunnel, a fast double-crest island hop landing straight into a sweeper, and a **late-lap finish split** at 73% lap distance.*
- **Length & Pace:** `3,150 m` (`±50 m`), `defaultLaps: 3` (`~9.45 km`, target solo AI lap `43 s` `shinkai-rs` / `38 s` `solstice-lm`, `~2:05–2:15` race).
- **Elevation:** `y = -7.0 m` (Immersed Bay Tube) → `0.0 m` (Bay Island / Toll / PA) → `+14.0 m` (Upper Wangan Viaduct). (`21.0 m` range.)

### 4.2 Road Profiles (`direction: 1`, `bank: 0` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `wanganGrid4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Start/Finish Bay Straight & Final Drag |
| `tollExpress11` | `11.5 m` | 2 (`-2.8, +2.8`) | Narrow inner ETC Toll Plaza split leg (short, high optical speed) |
| `bayTube12` | `12.0 m` | 2 (`-3.0, +3.0`) | Curved immersed bay tunnel & high-speed hop viaduct |
| `viaduct13` | `13.5 m` | 3 (`-4.2, 0, +4.2`) | Main sweeping elevated expressway |
| `paBypass14` | `14.0 m` | 3 (`-4.5, 0, +4.5`) | Outer Tatsumi PA sweeping split leg (2-wide slipstream) |
| `splitMouth17` | `17.5 m` | 4 (`-6.0, -2.0, +2.0, +6.0`) | `J1_WANGAN_SPLIT` / `J2_WANGAN_REJOIN` mouths only (`<= 18%` total lap) |

### 4.3 Section-by-Section Walkthrough (`3,150 m`, `6–7` Fast Bends `R = 52–140 m`, `48–52%` L/R)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Tatsumi Bay Straight** *(Start/Finish)* | `0–320 m` (`startS = 110`) | `16.0 m` → `13.5 m` | Dead straight (`0` curvature across grid) along the bay embankment, passing beneath the elevated `+14 m` Wangan Viaduct crossing ahead | `0.0 m` | Wide sunset sea to the right, golden-lit downtown bay skyline far left; twin cable-stayed viaduct towers frame the opening sprint. |
| **S1. Rainbow Viaduct Climb** | `320–780 m` | `13.5 m` → `12.0 m` | Sweeping `R = 115 m` (`85° R`) → straight `+5.8%` viaduct climb (`R_crest = 600 m`) → `R = 90 m` (`65° L`) | `0 → +14.0 m` | Full-throttle expressway climb with soundwalls on the inland edge and open sunset ocean vista on the bay side; supercars build huge momentum. |
| **S2. Bay-Island Hop & Sweeper Landing** | `780–1,260 m` | `12.0 m` → `13.5 m` | `220 m` straight narrow viaduct (`+14.0 m`) → **medium-air flagged crest** (`R_crest = 26 m`, `+6.5%` lip → `-7.5%` landing ramp, `~0.85–1.05 s` air) down to `y = 0.0 m` (`>= 110 m` straight landing runout) → sweeping `R = 95 m` (`75° R`) | `+14.0 → +15.0 → 0.0 m` | Breaks the "jump into hairpin" habit: cars land near 280+ km/h and pitch directly into a fast committing right-hander framed by **Bay LNG Spheres & Twin Refinery Gate** (no `broadcastSpire`). |
| **S3. Immersed Bay Tube** | `1,260–1,860 m` | `12.0 m` | Smooth `-6.2%` plunge (`groundCutouts`) into a **~300 m curved tunnel** (`R = 135 m`, `115° L`, authored `tunnels[]`, `visualBarrierStyle: 'tunnel'`) at `y = -7.0 m`, then `+6.0%` climb back to `y = 0.0 m` | `0 → -7.0 → 0.0 m` | Longest curved tunnel in the game: rhythmic blue-gold `tunnelWave` light rings sweep across the hood at peak speed, emerging into blazing golden-hour glare. |
| **S4. Reclaimed-Island S-Bends** | `1,860–2,300 m` | `13.5 m` → `15.0 m` → `17.5 m` | Fast rhythmic esses: `R = 64 m` (`70° R`) → `50 m` link → `R = 52 m` (`85° L`, tightest corner on track!) → `R = 68 m` (`60° R`) flaring into `J1_WANGAN_SPLIT` | `0.0 m` | Highest technical demand on the course without ever killing flow below ~140 km/h; brief lift/trail-brake or tap-drift sets up entry into the decisive split. |
| **S5. Late-Lap Split: Toll Express vs Tatsumi PA** | `2,300–2,760 m` | `17.5 m` → **Split:** `tollExpress` (`11.5 m`) vs `paBypass` (`14.0 m`) → `17.5 m` | **Official `legalSplit` (`~380 m`, late-lap!):** `tollExpress` (main, `11.5 m`) threads narrow illuminated ETC toll-booth islands on a straighter `R = 105 m` arc (`~14 m` shorter); `paBypass` (branch, `14.0 m`) sweeps wider (`R = 72 m`) past the glowing Tatsumi PA parking deck & meet cars. | `0.0 m` | **Photo-Finish Decision at 73% Lap:** Narrow direct lane for clean solo speed vs wide outer sweep for late-lap two-wide slipstreaming & overtaking. Tuned `< 0.4 s` delta. |
| **S6. Wangan Return Drag** | `2,760–3,150 m` | `16.0 m` | Fast `R = 110 m` sweep closing analytically back to `(0, 0)` heading `-pi/2` onto `S0` | `0.0 m` | Long flat-out golden-hour slipstream sprint to the checkered gantry; nitro timing out of `J2_WANGAN_REJOIN` decides the win. |

### 4.4 Hero Assets, Motion Rig & UI (`T0`–`T6`)
- **Landmarks:** **Twin-Pylon Cable-Stayed Bay Gate** spanning above S0/S1, **Bay LNG Terminal Spheres & Refinery Truss Gate** behind S2, **Immersed Tube Ventilation Towers** at both S3 portals, **Tatsumi Parking Area** deck along `paBypass` (parked display cars, warm sodium canopies, overhead PA steel fascia), illuminated **ETC Toll Canopy** over `tollExpress`.
- **Motion (`tatsumiMotion.ts`):** Golden-hour bay hydrofoil/barge gliding across the bay channel beneath S2, animated ETC lane-open chevron bars on `tollExpress`, pulsing `tunnelWave` light sweep in S3 (`tunnels[]`), rotating PA rooftop floodlight beacon.
- **UI & Atlas:**
  - `src/ui/atlas.ts`: Code `C6`, ratings `Speed 5, Technicality 3, Elevation 4, Tightness 3`, 3 stops (`tatsumi-viaduct`, `tatsumi-tube`, `tatsumi-pa-split`).
  - `src/ui/tatsumiPrint.ts`: 4-look screen-printed SVG loading illustration (sunset viaduct silhouette + twin pylons + bay reflection).
  - `src/ui/courseArt.ts`: `['TATSUMI', 'WANGAN LOOP']`, kana `'辰巳湾岸　高速環状線'`, ink `'#ffbe46'`, spot `'#32e8f4'`, type `'Bay expressway'`.
  - `public/circuits/`: `tatsumi-wangan.webp`, `tatsumi-viaduct.webp`, `tatsumi-tube.webp`, `tatsumi-pa-split.webp`.

---

## 5. Course 7 — Sakuragi Old Town & Canal (`c7-sakuragi-canal`)

### 5.1 Identity & Aesthetic Direction
- **Flagship Look:** **Daylight** (`defaultLook: 'daylight'`, `biome: 'neoTokyo'`). Crisp sunlit commercial streets, warm cream/terracotta masonry, red-brick canal warehouses, turquoise stone-lined canals, overhead tram catenary wires, vibrant sunlit street banners, and authentic barricaded cross-streets — the game's first sunlit living-city street race.
- **Core Thesis:** *Brings back Shinkai Bay's grounded **`blockedArms` street-grid DNA** (6+ barricaded real cross-streets) in bright daylight and pioneers **TWO distinct `legalSplits` in a single lap** — a street-level Market vs Canal fork and a 3D Canal Underpass vs Truss Overpass fork.*
- **Length & Pace:** `2,550 m` (`±40 m`), `defaultLaps: 3` (`~7.65 km`, target solo AI lap `43 s` `shinkai-rs` / `39 s` `solstice-lm`, `~2:05–2:15` race).
- **Elevation:** `y = -4.5 m` (Canal Underpass cutting via `groundCutouts`) → `0.0 m` (Old-Town Street Grid) → `+9.0 m` (Canal Truss Overpass). (`13.5 m` range.)

### 5.2 Road Profiles (`direction: 1`, `bank: 0` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `tramBlvd4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Start/Finish Tram Avenue & Return |
| `market11` | `11.5 m` | 2 (`-2.8, +2.8`) | Covered-awning Market Arcade split & Truss Overpass |
| `street12` | `12.0 m` | 2 (`-3.0, +3.0`) | Old-Town grid streets, Canal Underpass & Drawbridge run-up |
| `canal14` | `14.0 m` | 3 (`-4.5, 0, +4.5`) | Open Canal Embankment split & Warehouse avenues |
| `plaza17` | `17.5 m` | 4 (`-6.0, -2.0, +2.0, +6.0`) | Flared split mouths, junction aprons & Drawbridge landing |
| `depotHairpin19` | `19.0 m` | 4 (`-6.5, -2.2, +2.2, +6.5`) | Tram Depot turnaround hairpin (`R = 30 m`) |

### 5.3 Section-by-Section Walkthrough (`2,550 m`, `8–9` Sharp Corners `R = 30–70 m`, `48–52%` L/R)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Sakuragi Tram Avenue** *(Start/Finish)* | `0–260 m` (`startS = 100`) | `16.0 m` → `14.0 m` | Sunlit dead-straight boulevard lined with tram poles & shopfronts entering **J1** (`y = 0`, 2 `blockedArms`: N `roadworks` + W `bollards`) | `0.0 m` | Immediate daylight neighborhood feel; overhead tram gantry wires frame Turn 1 braking boards. |
| **S1. Old-Town Street Grid** | `260–540 m` | `14.0 m` → `12.0 m` → `17.5 m` | **J1** `R = 36 m` (`90° R`) → `100 m` sunlit `12 m` shop alley → **J2** `R = 34 m` (`90° L`, blocked E arm `roadworks`) → `80 m` approach flaring into `J3_MARKET_SPLIT` | `0.0 m` | Authentic barricaded city corners (just like Shinkai's J1–J3, but crisp daylight & one-way lanes); tight peripheral facades give intense speed sense. |
| **S2. Legal Split #1 — `marketSplit`** | `540–940 m` | `17.5 m` → **Split:** `marketArcade` (`11.5 m`) vs `canalEmbankment` (`14.0 m`) → `17.5 m` | **First `legalSplit` (`~320 m` at `y = 0`):** `marketArcade` (main, `11.5 m`) threads a narrow sunlit covered-awning shopping street (`R = 44 m` tight bend, `~12 m` shorter); `canalEmbankment` (branch, `14.0 m`) runs open along the turquoise canal seawall (`R = 72 m` fast sweep). | `0.0 m` | Early pack splitter: aggressive tight line through sunlit arcade canopies vs wide, clean visibility along the canal bank. Tuned `< 0.45 s` delta. |
| **S3. Brick Warehouse Link** | `940–1,240 m` | `14.0 m` → `17.5 m` | Passes **J5** (straight/turning junction with `truck` + `bollards` `blockedArms`) through red-brick warehouse esses (`R = 42 m` L → `R = 46 m` R) flaring into `J6_CANAL_SPLIT` | `0.0 m` | Rapid weight-transfer chicane between warm brick facades setting up the second route decision. |
| **S4. Legal Split #2 — `canalSplit`** | `1,240–1,680 m` | `17.5 m` → **Split:** `canalUnderpass` (`12.0 m`) vs `canalOverpass` (`11.5 m`) → `17.5 m` | **Second `legalSplit` (`~360 m`, 3D vertical fork!):** `canalUnderpass` (main, `12.0 m`) dives `0 → -4.5 → 0 m` (`groundCutouts` + short 90 m covered underpass tunnel beneath the canal lock, smooth `R = 65 m`); `canalOverpass` (branch, `11.5 m`, `slabThickness: 1.0`) climbs `0 → +9.0 → 0 m` across a painted steel-truss bridge directly over the lock (`>= 8.5 m` clearance if overlapping, `~10 m` shorter). | `0 → -4.5 → 0 m` vs `0 → +9.0 → 0 m` | Second tactical split in one lap: smooth sunken underpass grip vs high panoramic truss bridge with tight railings. Tuned `< 0.45 s` delta. |
| **S5. Drawbridge Straight & Canal Hop** | `1,680–2,080 m` | `12.0 m` → `17.5 m` landing | `220 m` narrow `12 m` brick-lined canal approach onto the raised bascule **Sakuragi Drawbridge** (`+7.8%` lip, flagged `R = 23 m` crest at `y = +5.2 m`, `~1.0–1.15 s` air, `-8.2%` landing ramp, `>= 105 m` runout) | `0 → +5.2 → 0.0 m` | Sunlit leap across the main canal basin straight toward the **Sakuragi Red-Brick Tram Depot & Clock Archway** (wide masonry portal landmark — no `broadcastSpire`). |
| **S6. Tram Depot Hairpin & Return** | `2,080–2,550 m` | `19.0 m` → `16.0 m` | Flared `R = 30 m` (`160° L`) drift hairpin wrapping the sunlit Tram Depot plaza → passes **J8** (blocked side street `portGate`/`bollards`) → `R = 62 m` analytical closure onto `S0` | `0.0 m` | Heavy braking + drift exit onto Tram Avenue; `Kanjo R` and `Strada EVO` excel here while `Solstice LM` chases down the avenue. |

### 5.4 Multi-Split Pre-Check (M1 Gate)
In `test/sakuragiCanalRoute.test.ts` (Milestone 1), explicitly assert:
1. Both `marketSplit` and `canalSplit` validate cleanly through `routeValidator.ts` with zero warnings and `< 0.45 s` solo delta each.
2. In 6-car seeded races, AI rivals use both legs of **both** splits, `WRONG WAY` never triggers on any branch, and mid-branch `R` resets stay on the active leg for both Split #1 and Split #2.
3. All `>= 6` `blockedArms` pass star-shaped junction patch validation (`routeValidator` Rule 2) and keep `0` wall hits / `0` contacts in pack races.

### 5.5 Hero Assets, Motion Rig & UI (`S0`–`S6`)
- **Landmarks:** **Sakuragi Red-Brick Tram Depot & Clock Archway** behind S5/S6, painted steel-truss **Canal Overpass Bridge** (S4 branch), twin bascule **Sakuragi Drawbridge Towers** (S5), covered **Market Arcade Sun-Canopy** (`marketArcade`), turquoise **Sakuragi Canal** seawalls & stone pedestrian footbridges.
- **Motion (`sakuragiMotion.ts`):** Vintage cream-and-sage streetcar gliding along a parallel tramway beside S0/S6, sunlit canal waterbus passing beneath S5 Drawbridge, gentle breeze sway on Market Arcade banners, animated crossing bells/lamps at tram intersections.
- **UI & Atlas:**
  - `src/ui/atlas.ts`: Code `C7`, ratings `Speed 3, Technicality 5, Elevation 3, Tightness 4`, 3 stops (`sakuragi-market`, `sakuragi-canal-split`, `sakuragi-drawbridge`).
  - `src/ui/sakuragiPrint.ts`: 4-look screen-printed SVG loading illustration (red-brick tram depot arch + drawbridge silhouette + canal reflection).
  - `src/ui/courseArt.ts`: `['SAKURAGI', 'OLD TOWN & CANAL']`, kana `'桜木旧市街　運河通り'`, ink `'#ff785a'`, spot `'#22c9b8'`, type `'Street & canal'`.
  - `public/circuits/`: `sakuragi-canal.webp`, `sakuragi-market.webp`, `sakuragi-canal-split.webp`, `sakuragi-drawbridge.webp`.

---

## 6. Course 8 — Kazan Steelworks & Quarry (`c8-kazan-steelworks`)

### 6.1 Identity & Aesthetic Direction
- **Flagship Look:** **Dusk** (`defaultLook: 'dusk'`, `biome: 'harbour'`). Deep violet-indigo twilight sky over a coastal heavy-industrial steelworks and terraced basalt open-pit quarry — glowing furnace-orange hazard beacons, warm sodium floodlights, damp reflective asphalt (`roadWetness: 0.55`), monumental steel blast-furnace stacks, overhead ore-conveyor trusses, and sculpted dark-basalt pit benches.
- **Core Thesis:** *Biggest vertical range in the game (**`28.0 m`**, from **`-8.0 m`** open-pit quarry floor to **`+20.0 m`** ore-conveyor viaduct) and the game's first **Jump-vs-Tunnel asymmetric `legalSplit`** — forcing players to choose between an airborne leap over the slag canal or a high-grip curved furnace tunnel.*
- **Length & Pace:** `2,800 m` (`±45 m`), `defaultLaps: 3` (`~8.40 km`, target solo AI lap `46 s` `shinkai-rs` / `41 s` `solstice-lm`, `~2:15–2:25` race).
- **Elevation:** `y = -8.0 m` (Open-Pit Basalt Quarry Floor via `groundCutouts`) → `0.0 m` (Foundry Yard) → `+20.0 m` (Upper Ore-Conveyor Viaduct). (`28.0 m` range.)

### 6.2 Road Profiles (`direction: 1`, `bank: 0` throughout)
| Profile | Width | Lanes | Use |
|---|---:|---|---|
| `foundryGrid4` | `16.0 m` | 4 (`-6, -2, +2, +6`) | Start/Finish Foundry Yard Straight & Return |
| `conveyor11` | `11.5 m` | 2 (`-2.8, +2.8`) | Elevated Ore-Conveyor Jump split leg (narrow approach) |
| `quarry12` | `12.0 m` | 2 (`-3.0, +3.0`) | Narrow quarry rim straights & pit plunge |
| `slagTunnel13` | `13.5 m` | 3 (`-4.2, 0, +4.2`) | Lower Blast-Furnace Tunnel split leg (planted 2-wide) |
| `foundryApron18` | `18.0 m` | 4 (`-6.2, -2.0, +2.0, +6.2`) | Split mouths & Conveyor Jump landing zone |
| `quarryHairpin19` | `19.0 m` | 4 (`-6.5, -2.2, +2.2, +6.5`) | Opposing Upper Crusher & Pit-Floor drift hairpins (`R = 28 m`) |

### 6.3 Section-by-Section Walkthrough (`2,800 m`, `8–9` Sharp Corners `R = 28–78 m`, `48–52%` L/R)
| Sector | Approx. `s` | Width | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Visual Landmarks |
|---|---:|---|---|---|---|
| **S0. Foundry Yard Straight** *(Start/Finish)* | `0–280 m` (`startS = 105`) | `16.0 m` → `12.5 m` | Dead straight between monumental **Blast Furnace Towers #1 & #2** and steel overhead pipe-bridges, aiming at the terraced basalt quarry wall ahead | `0.0 m` | Immediate industrial twilight atmosphere: molten-amber furnace beacons, steel truss portals, wet asphalt reflections. |
| **S1. Quarry Rim Climb** | `280–680 m` | `12.5 m` → `18.0 m` | Fast `R = 78 m` (`80° R`) → straight `+7.5%` climb (`0 → +12.0 m`, `R_crest = 560 m`) along basalt quarry benches → `R = 66 m` (`60° L`) | `0 → +12.0 m` | High-torque uphill sprint alongside stepped volcanic rock cuts and quarry floodlight towers. |
| **S2. Crusher Switchback & Viaduct Climb** | `680–1,060 m` | `19.0 m` → `12.0 m` → `18.0 m` | Flared `R = 28 m` (`145° R`) drift hairpin wrapping the **Ore Crusher House** → straight `+7.2%` steel-viaduct climb (`+12.0 → +20.0 m`, crossing cleanly over lower foundry road with `>= 8.0 m` headroom) flaring into `J1_FURNACE_SPLIT` | `+12.0 → +20.0 m` | First drift-beats-grip hairpin (`right-handed`); climbs to the highest deck on the circuit with panoramic dusk steelworks & harbour views. |
| **S3. Signature Split — `furnaceSplit` (Jump vs Tunnel)** | `1,060–1,640 m` | `18.0 m` → **Split:** `conveyorJump` (`11.5 m → 18.0 m`) vs `slagTunnel` (`13.5 m`) → `18.0 m` | **Official Asymmetric `legalSplit` (`~510 m`, `+20.0 → +4.0 m`):**<br>• **Main (`conveyorJump`, `~505 m`):** Straight elevated ore-conveyor deck plunging `-6.0%` into a flagged **`R = 22 m` jump crest** (`+7.0%` lip → `-9.0%` landing ramp, `~1.15–1.30 s` air) leaping across the glowing Slag Canal down to `y = +4.0 m` with `>= 110 m` straight runout inside the edge before `J2_FURNACE_REJOIN` (zero Rule 7 overshoot).<br>• **Branch (`slagTunnel`, `~518 m`):** Non-launching `-6.2%` sweep (`R_crest >= 560 m`) curving through a **~190 m dark Blast-Furnace Tunnel** (`tunnels[]`, `R = 82 m`, warm molten-orange light rings & ceiling fans) around the furnace base to `y = +4.0 m`. | `+20.0 → +16.0 → +4.0 m` (jump) / `+20.0 → +4.0 m` (tunnel) | **Signature Risk/Reward Fork:** Airborne shortcut (`~13 m` shorter, high nitro payoff, narrow takeoff) vs planted curved tunnel (wider `13.5 m` for two-wide battles, zero airborne instability). Tuned `< 0.5 s` solo pace delta. |
| **S4. Open-Pit Quarry Plunge** | `1,640–2,040 m` | `12.0 m` → `18.0 m` | Steep `-7.2%` descent (`+4.0 → -8.0 m`, `groundCutouts`) down into the excavated open-pit basalt quarry through fast `R = 58 m` (`75° L`) → `R = 52 m` (`65° R`) bench esses | `+4.0 → -8.0 m` | Dramatic drop below sea level into a floodlit volcanic amphitheatre of stepped quarry rock walls. |
| **S5. Pit-Floor Hairpin** | `2,040–2,320 m` | `19.0 m` | Flared `R = 28 m` (`150° L`) drift hairpin at `y = -8.0 m` (balancing S2's right hairpin) around the quarry sump pump & floodlight tower | `-8.0 m` | Second drift-beats-grip hairpin (`left-handed`); clean rotation launches directly onto the uphill pit-exit climb. |
| **S6. Pit-Exit Climb & Foundry Sprint** | `2,320–2,800 m` | `13.5 m` → `16.0 m` | Full-throttle `+6.8%` climb out of the quarry (`-8.0 → 0.0 m`, `R_crest = 580 m`) through a sweeping `R = 80 m` (`55° R`) analytical closure back to `(0, 0)` onto `S0` | `-8.0 → 0.0 m` | Uphill power climb framed by the **Twin Blast-Furnace Gantry & Glowing Cooling Stack** (no `broadcastSpire`) into a fast twilight finish. |

### 6.4 Hero Assets, Motion Rig & UI (`K0`–`K6`)
- **Landmarks:** **Twin Blast Furnace Towers & Pipe-Bridge Gantry** flanking S0/S6, **Ore Crusher House** inside S2 hairpin, **Slag Canal & Ore-Conveyor Steel Truss Bridge** (`conveyorJump`), sculpted **Terraced Basalt Open-Pit Quarry Amphitheatre** (`kazanTerrain.ts` around S1/S4/S5), **Harbour Ore Pier & Unloader Cranes** on the distant coastal edge.
- **Motion (`kazanMotion.ts`):** Animated overhead ore-conveyor hopper buckets gliding along trusses above S0/S3, pulsing molten-orange blast-furnace flare beacons, rotating ceiling exhaust fans + warm amber `tunnelWave` (`tunnelWarm: true`) inside `slagTunnel`, subtle steam/heat vents (lightweight scrolling translucent strips, zero heavy particle emitters).
- **UI & Atlas:**
  - `src/ui/atlas.ts`: Code `C8`, ratings `Speed 4, Technicality 5, Elevation 5, Tightness 4`, 3 stops (`kazan-foundry`, `kazan-furnace-split`, `kazan-quarry`).
  - `src/ui/kazanPrint.ts`: 4-look screen-printed SVG loading illustration (twin blast furnaces + glowing truss viaduct + stepped quarry pit).
  - `src/ui/courseArt.ts`: `['KAZAN', 'STEELWORKS & QUARRY']`, kana `'火山製鉄所　採石場環状'`, ink `'#ff8a3d'`, spot `'#58e0ff'`, type `'Steelworks & quarry'`.
  - `public/circuits/`: `kazan-steelworks.webp`, `kazan-foundry.webp`, `kazan-furnace-split.webp`, `kazan-quarry.webp`.

---

## 7. Two-Milestone Acceptance Gates (Identical Per Parallel Branch)

Never start Milestone 2 until Milestone 1 passes every gate below!

### Milestone 1 — Untextured Greybox & Telemetry (Lane 3)
1. **Files:** `src/track/<course>Def.ts`, `scripts/plan-course-<N>.mjs`, `docs/tracks/city-circuit-<N>/plan.svg`, `test/<course>Route.test.ts`, `test/<course>.test.ts`, minimal registry/route/vite wiring.
2. **Checks:**
   - `node scripts/plan-course-<N>.mjs` passes 100% (`0` errors, `0` Rule 7/8 warnings, `< 1e-6 m` seam closure, `>= 7.0 m` stacked headroom, L/R balance 45–55%, width shares within spec).
   - Split solo pace delta `< 0.5 s` across every `legalSplit` (`C7` checks both splits!).
   - Jump ballistics: `C6` `0.85–1.05 s` air into sweeping exit; `C7` `1.00–1.15 s` air; `C8` `1.15–1.30 s` air landing cleanly inside `conveyorJump` before `J2_FURNACE_REJOIN`.
   - 6-car seeded pack races (`test/<course>.test.ts`, >= 2 seeds): `0` wall hits, `0` rival contacts, `0` stuck cars, `0` wrong-way resets across all 6 stock `ROSTER` cars.
   - `npm run build`, `npm run test:full`, and `node scripts/parity.mjs --base <main>` all pass.

### Milestone 2 — District Art Pass, Motion, UI & Visual QA (Lane 2)
1. **Files:** `src/render/<course>Kit.ts`, `src/render/<course>Motion.ts`, `src/render/districtPasses/<course>*.ts`, `src/ui/<course>Print.ts`, shared wiring (`cityPlan.ts`, `networkCity.ts`, `cityMotion.ts`, `atlas.ts`, `circuit.ts`, `courseArt.ts`, `screens.ts`, `ROADMAP.md`), `test/<course>Kit.test.ts`, and 4 car-free/HUD-free 1080p `.webp` shots in `public/circuits/`.
2. **Visual & GPU Checks (open with `?mute` on branch's dedicated port):**
   - Cold-lap chase-cam screenshot review in flagship look + spot-check remaining 3 looks (`daylight`, `goldenHour`, `dusk`, `night`) + `gfx=low`. Verify scale against car (~3 m × 2.2 m), directional chevrons, zero floating/z-fighting meshes, zero leaked Shinkai copy, clean `groundCutouts` rims.
   - `scripts/gpu-profile.mjs`: `<= 400` draw calls, `<= 1.4M` tris (target `<= 950k`), `<= 4.0 ms` median.
   - `npm run build` and `npm test` (plus `test/<course>Kit.test.ts` and `test/<course>Route.test.ts`) green.

---

## 8. Cold-Lap Human Playtest Checklist (Post-Merge)
Run `?mute&track=<id>&seed=1234` in `shinkai-rs`, `breaker-gt`, and `solstice-lm`:
1. **Sightline Braking:** Every corner with `R <= 55 m` reads on sight via `150 m` / `75 m` boards, backed chevrons, and bespoke landmarks without minimap reliance.
2. **Split Clarity & Fairness:** Take main leg(s) on Lap 1 and branch leg(s) on Lap 2; confirm zero `WRONG WAY` flashes, honest `R` resets on every leg, and genuinely distinct feel (especially C6's late-lap fork, C7's two splits, and C8's jump-vs-tunnel fork).
3. **4-Look & Low Parity:** Verify flagship look, `daylight`, and `night` on High and Low for clean lighting, crisp portals, and zero ground-plane clipping inside cutouts.
