# City Circuit 1 Concept — Shinkai Bay Circuit (`c1-shinkai-bay`)

> **Status:** Design proposal (Phase 3 — City Track, C1b target). Companion files: [plan.svg](plan.svg), [C1A-DESIGN.md](C1A-DESIGN.md), [ASSET-REQUESTS.md](ASSET-REQUESTS.md). Generated and validated against the real `NetworkRoute` compiler and `routeValidator` via [`scripts/plan-city-circuit.mjs`](../../../scripts/plan-city-circuit.mjs).

---

## 1. Identity

- **Name:** **Shinkai Bay Circuit** (`TrackDef.id = 'c1-shinkai-bay'`, registered in `src/tracks/registry.ts` under `EXTENSIBILITY.md §2.1`).
- **Time of Day & Look:** **Mid-afternoon daytime** (`RENDER.lookPreset = 'daylight'`, `cityBiome = 'neoTokyo'`): vivid azure sky dome (`#247ee8 → #c8ecff`), sunlit warm key light (`#fff0cf`, 38° elevation, 228° azimuth cross-lighting both N–S and E–W street canyons), cool slate-blue shadows (`#525666`), luminous ice-blue atmospheric haze (`#bae4ff`), satin grey asphalt, brushed concrete/glass architecture, and tight high-threshold cyan/magenta neon accents (`bloomThreshold = 1.12`).
- **Districts (4 distinct visual chapters mapped directly to `buildingPrefabs.ts`'s `DistrictKind`):**
  1. **Civic Plaza (`downtown`):** Broad 4-lane grand boulevard framed by curtain-glass skyscrapers and the Start/Finish gantry, aiming directly under the elevated Shinkai Overpass.
  2. **Akiba Tech Alley (`commercial`):** Tight 12 m three-lane urban canyons, crisp 90° city-grid corners, overhanging holographic blade signs, curved corner billboards, monorail viaduct, and the open T6 fork junction.
  3. **Shuto Skyway & Bay Tunnel (`highway`):** Climbing 2-lane expressway on-ramp to `y = 9.0 m`, 160 m neon-ringed tunnel carved beneath the Mega Gate, and sunlit elevated viaduct crossing directly over the Start/Finish boulevard.
  4. **Kuroshio Docks & Waterfront Promenade (`industrial` → `waterfront`):** Dramatic viaduct drop-jump into sunlit shipping-container yards and harbour gantry cranes, braking hard into the 180° Pier 7 Hairpin beneath the Expo Dome, then sweeping home along a palm-lined coastal promenade.

### Why It Fits the Vision Pillars (`docs/VISION.md`)

1. **Speed felt from things close by:** Checking the running game muted showed how dramatically width transforms perceived speed: `legacy`'s 26 m road ([ref-legacy.png](refs/ref-legacy.png)) feels like an airfield, whereas `test`'s 14 m narrow street ([ref-test.png](refs/ref-test.png)) immediately fills the frame with walls, chevrons, and cars three-abreast. Shinkai Bay puts 70% of the lap on **12–15 m streets and a 13 m elevated expressway**, with 1.2 m precast concrete barriers, 10 m reflectors, roadside palms, transit shelters, and overhanging blade signs streaming inches outside the mirror line.
2. **"Friction" (things in the way, not tyre grip):** Two-way 2+1 and 2+2 street sections, narrow 3-lane highway merges, blocked cross-street barricades framing tight 90° turns, and dense roadside street furniture create continuous visual and spatial obstacles to thread through without softening arcade grip.
3. **Near-miss nitro:** Narrow 12 m two-way streets in Akiba Tech Alley, 13 m three-lane weaving inside the Bay Tunnel and across Shinkai Overpass, and the 15 m Waterfront S-bend give constant wall-scrape and civilian near-miss opportunities (`NITRO.carNearMissMaxDy = 2.5 m`) to charge boost for the highway straights and Harbour Jump.
4. **Drifting:** Four crisp 90° city corners (`R = 36–42 m`) and the wide **19 m Pier 7 Hairpin (`R = 40 m`, 180°)** invite deliberate Shift-drifts (up to `maxSlip = 35°`) that rotate the nose cleanly, fill the nitro bar, and slingshot out onto straights with zero tedious chicanes.

### Scale & Look Reference Check (Muted Game Inspection)

All three shipped routes were inspected muted in the running build (`http://localhost:5180/`):

- **`?autopilot&mute` (`legacy`, 3.00 km):** [refs/ref-legacy.png](refs/ref-legacy.png) — 26 m wide road, crisp Neo-Tokyo towers, skybridges, 1.2 m precast Jersey barriers. Confirms daytime look quality and demonstrates why city streets must be roughly half this width (`12–16 m`).
- **`?track=test&autopilot&mute` (`test`, 1.505 km):** [refs/ref-test.png](refs/ref-test.png) — 14 m narrow street & `R = 40 m` hairpin feel genuinely fast and busy; magenta `>>` corner chevrons read clearly at 140+ km/h; reveals occasional bare-ground gaps outside sharp bends that C1a's city placer should fill with back-row plots.
- **`?track=elevation&autopilot&mute` (`elevation`, 2.252 km):** [refs/ref-elevation-bridge.png](refs/ref-elevation-bridge.png) & [refs/ref-elevation-jump.png](refs/ref-elevation-jump.png) — Lap time `0:45.83` (`BEST`). Confirms 12–14 m deck widths drive cleanly at 220 km/h, AND exposes two crucial C1a requirements:
  1. `buildNetworkMesh()` currently renders the `4.0 m` physics barrier collider height directly as visible concrete, turning streets into featureless trenches — C1a must decouple visual barrier height (`1.2 m`) from collider height (`4.0 m`).
  2. Approaching a crest against blank sky hides the landing horizon; city towers, approach boards, and landmarks (Expo Dome dead ahead of the Harbour Jump) are essential for jump readability.

---

## 2. Layout & Pacing

### Lap Length & Target Lap Time

| Route | Lap length | Width range | Tightest corner | Measured / target lap | 3-lap race |
|---|---:|---:|---:|---:|---:|
| `legacy` (prototype loop) | 3,000 m | 26 m | Sweeping | ~50 s (AI) | ~2:30 |
| `test` (flat fixture) | 1,505 m | 14–32 m | R = 40 m hairpin | ~28 s (AI) | ~1:24 |
| `elevation` (3D figure-8) | 2,252 m | 12–14 m | R = 50 m × 6 | 45.8 s (measured) | ~2:18 |
| **Shinkai Bay (`c1-shinkai-bay`)** | **3,059.3 m** | **12–19 m** | **R = 36 m (90°), R = 40 m (180°)** | **~58–62 s** *(target)* | **~3:00–3:10** |

*Rationale:* At `3.059 km`, Shinkai Bay matches `legacy`'s footprint while packing far higher corner density (six 90° turns, one 180° hairpin, one climb, one jump). At an estimated average race pace of `50–53 m/s` (`180–191 km/h`, compared to `elevation`'s `49.2 m/s`), one lap takes **~58–62 s**, making `defaultLaps: 3` (`RACE.laps`) a punchy **3-minute street race**.

### Road Profiles (`scripts/plan-city-circuit.mjs`)

| Profile | Total width | Left / Right | Lanes (signed lateral centre, direction) | Direction | Barrier inner faces |
|---|---:|---:|---|---|---:|
| `boulevard4` | 16.0 m | 8.0 / 8.0 m | `(-6.0, +1), (-2.0, +1), (+2.0, +1), (+6.0, +1)` | One-way (4+0) | `±8.4 m` |
| `avenue4` | 15.0 m | 7.5 / 7.5 m | `(-5.625, -1), (-1.875, -1), (+1.875, +1), (+5.625, +1)` | Two-way (2+2) | `±7.9 m` |
| `street3` | 12.0 m | 6.0 / 6.0 m | `(-4.0, -1), (0.0, +1), (+4.0, +1)` | Two-way (1 onc + 2 fwd) | `±6.4 m` |
| `ramp2` | 12.0 m | 6.0 / 6.0 m | `(-3.0, +1), (+3.0, +1)` | One-way (2+0) | `±6.4 m` |
| `highway3` | 13.0 m | 6.5 / 6.5 m | `(-4.2, +1), (0.0, +1), (+4.2, +1)` | One-way (3+0) | `±6.9 m` |
| `hairpin4` | 19.0 m | 9.5 / 9.5 m | `(-7.125, -1), (-2.375, -1), (+2.375, +1), (+7.125, +1)` | Two-way (2+2 wide) | `±9.9 m` |

*Note on `street3`:* Mirrors decision 0010's `market` example (2 forward + 1 oncoming on a tight street) so one-way T1–T3 traffic always has two forward lanes without single-lane gridlock, while T4 adds oncoming friction in the left lane.

### Section-by-Section Walkthrough (Driving Order)

Coordinate convention: **Y up, North = `−Z`, East = `+X`** (un-mirrored top-down view from `+Y`, matching [plan.svg](plan.svg)). Start/Finish sits at **`startS = 140.0 m`** (`(0, 0, +100)` heading North `−Z`).

| # | Edge ID & Name | Type | Route `s` (m) | Length | Width / Lanes / Dir | Radius / Grade / Height | Walls & Barriers | Roadside Environment, Props & Landmarks |
|---:|---|---|---:|---:|---|---|---|---|
| 1 | `shinkaiBlvd` — **Shinkai Boulevard** *(Start/Finish)* | Boulevard | `0.0–360.0` | 360.0 m | `16.0 → 15.0 m` (`boulevard4`, tapers `u=320..360` to `avenue4`), 4 lanes one-way | Straight (`R = ∞`), flat `0%`, `y = 0.0 m` | 1.2 m precast Jersey barriers both sides (`±8.4 m`, collider 4 m); left/right mouths open at J1 (`u=345..360`) | **Start/Finish steel truss gantry** & checker at `s=140 m`; 6-car grid (`s=96..126 m`); **Civic Skytube (D3)** overhead at `z=+18`; passes directly **under Shinkai Overpass (`y = 9.0 m`)** at `z=−40` (`s=260 m`) between piers at `x=±14 m`; sunlit curtain-glass `downtown` towers, transit shelters, sidewalk guardrails |
| 2 | `civicTurn` — **J1 Civic Cross** | Junction (90° R) | `360.0–416.5` | 56.6 m | `15.0 m` (`avenue4`), 4 lanes two-way (2+2) | `90° R`, `R = 36 m`, flat `0%`, `y = 0.0 m` | Left barrier opens across blocked North & West mouths (`J1-N`, `J1-W`); recessed barricade colliders (`2.5 m` into stubs); inside right kerb + Jersey barrier | 4-way urban intersection pavement with crosswalks & stop bars; roadworks gantry + water barriers block North, concrete Jersey blocks + bollards block West; **Shinkai Broadcast Spire (L1, 165 m)** towers dead ahead on approach at `(-72, -185)`; magenta `>>` corner chevrons |
| 3 | `akibaWest` — **Akiba West Street** | Street | `416.5–636.5` | 220.0 m | `15.0 → 12.0 m` (tapers `u=0..40` to `street3`), 3 lanes two-way (2+1) | Straight, flat `0%`, `y = 0.0 m` | Continuous 1.2 m Jersey barriers (`±6.4 m`), opening on right/ahead at J2 mouth (`u=205..220`) | Dense `commercial` canyon: Akihabara vertical blade signs, cantilevered traffic lights, storefront awnings; **Monorail Viaduct + 3-car train (D1)** spans overhead at `x=+146` (`12.2 m` clearance); tight street-front setback (`~2.0 m`) maximizes speed feel |
| 4 | `akibaNorth` — **J2 Akiba Cross & Neon Arcade St** | Junction + Street (90° L) | `636.5–853.1` | 216.6 m | `12.0 m` (`street3`), 3 lanes two-way (2+1) | `90° L`, `R = 36 m` (`56.6 m`) + `160.0 m` straight, `0%`, `y = 0.0 m` | **Open mouth at J2** (`u=0..25`, no right barrier where `midtownBranch` continues East); continuous `±6.4 m` barriers along Neon Arcade St; opens into J3 at end | **Open T6 Fork (J2)** with overhead route-arrow gantry pointing racers left while civilians split straight toward Transit Hub; curved holographic corner billboards; **Akiba Pedestrian Skybridge (D2)** spans overhead at `z=−272` (`9.8 m` clearance); cyan `<<` corner chevrons |
| 5 | `metroNorth` — **J3 North Tech & Metro North Ave** | Junction + Street (90° R) | `853.1–1102.8` | 249.7 m | `12.0 → 15.0 m` (tapers `u=190..250` to `avenue4`), 3 → 4 lanes two-way | `90° R`, `R = 38 m` (`59.7 m`) + `190.0 m` straight, `0%`, `y = 0.0 m` | Left barrier opens across blocked stubs `J3-N` (parked box truck + cones) and `J3-W` (LED chevron barricade + bollards); continuous barriers down Metro North | Bright sunlit commercial mid-rises, cantilevered signals, sidewalk guardrails; **Helix Tower (L3, 115 m)** rises directly north-east (`(+445, -455)`) as a twisting glass sightline framing the straightaway |
| 6 | `stationSouth` — **Station Approach Avenue** | Boulevard | `1102.8–1402.5` | 299.7 m | `15.0 m` (`avenue4`), 4 lanes two-way (2+2) | Fast `90° R`, `R = 52 m` (`81.7 m`) + `218.0 m` straight, `0%`, `y = 0.0 m` | Continuous `±7.9 m` barriers; right barrier opens at **J4 Skyway Plaza** (`u=280..300`) where `midtownBranch` merges in | Sweeping commercial-to-downtown connector; **Akiba Transit Hub (L2, 44 m)** visible on the right plaza across the Midtown block; green highway overhead gantry announces "SHUTO EXPY — RAMP AHEAD" |
| 7 | `rampApproach` — **J4 Skyway Plaza & On-Ramp Sweeper** | Junction + Ramp | `1402.5–1528.1` | 125.7 m | `15.0 → 12.0 m` (tapers `u=60..125.7` to `ramp2`), 4 → 2 lanes one-way | Sweeping `90° R`, `R = 80 m`, `0%`, `y = 0.0 m` | **Open right merge at J4** (`midtownBranch` rejoin); left barrier opens across blocked South stub (`J4-S`, highway maintenance barriers + arrow board); transitions to continuous `±6.4 m` ramp parapets | Transitions from downtown plaza onto dedicated expressway on-ramp; curved corner chevrons and green highway route shields guide cars cleanly onto the climb |
| 8 | `shutoRamp` — **Shuto Skyway On-Ramp** | Ramp | `1528.1–1708.4` | 180.3 m *(3D)* | `12.0 → 13.0 m` (`ramp2`, tapers `u=140..180` to `highway3`), 2 → 3 lanes one-way | Straight, `y = 0.0 → 9.0 m`: `13.9 m` level, sag `R=350`, **`+6.5%`** (`110.8 m`), crest **`R=500`** | Continuous `±6.4 → ±6.9 m` highway concrete parapets (`1.2 m` visible / `4 m` collider) + retaining-wall abutments transitioning to box-girder piers | Climbing out of street-level concrete into open sunlit skyway; flanking `downtown` towers drop past the parapet; **Shuto Mega Gate (L4, 102 m)** looms dead ahead framing the Bay Tunnel entrance |
| 9 | `bayTunnel` — **Megablock Bay Tunnel** | Tunnel | `1708.4–1908.4` | 200.0 m | `13.0 m` (`highway3`), 3 lanes one-way | Straight, level `0%`, `y = 9.0 m`, `slabThickness = 1.2 m` | Continuous `±6.9 m` highway barriers inside concrete tunnel walls (`u=20..180`, 160 m covered) | **160 m arched neon-ringed tunnel** (`emitNeonTunnel` + architectural concrete portals & overhead lane-status boards) passing beneath **Shuto Mega Gate (L4)**; alternating cyan/magenta ceiling light rings create an explosive light-to-dark-to-light contrast burst |
| 10 | `shinkaiOverpass` — **Shinkai Overpass** | Overpass | `1908.4–2128.4` | 220.0 m | `13.0 m` (`highway3`), 3 lanes one-way | Straight, level `0%`, **`y = 9.0 m`**, `slabThickness = 1.2 m` | Continuous `±6.9 m` low viaduct parapets + transparent acoustic sound walls along outer deck edge (keeps downtown vistas open!) | **Signature self-crossing at `(0, 9.0, -40)` directly over Shinkai Boulevard (`y = 0.0 m`)** (`9.0 m` surface gap, `7.8 m` headroom); fluted concrete piers at `x = ±14, ±56 m`; panoramic skyline view left and right at 250–340 km/h |
| 11 | `skywaySweeper` — **West Bay Skyway Sweeper** | Highway | `2128.4–2301.2` | 172.8 m | `13.0 m` (`highway3`), 3 lanes one-way | Flat-out `90° L`, **`R = 110 m`**, `0%`, `y = 9.0 m`, `slabThickness = 1.2 m` | Continuous `±6.9 m` viaduct parapets + reflector delineators | High-speed elevated coastal curve overlooking Kuroshio Docks and Shinkai Bay; full-throttle 245+ km/h arc setting up the Harbour Jump straight; green overhead highway gantry |
| 12 | `harbourJump` — **Harbour Viaduct Jump & Dock Straight** | Jump + Highway | `2301.2–2651.7` | 350.5 m *(3D)* | `13.0 → 19.0 m` (`highway3`, tapers `u=290..350` to `hairpin4`), 3 → 4 lanes | Straight, `y = 9.0 → 10.52 → 0.0 m`: `20 m` level, sag `R=200` to `+8%` (`10 m`), **crest `R=24 m`** (jump `u∈[30,60]`), **`-9%`** landing (`100.0 m`), sag `R=350`, `168.4 m` flat `y=0` runout | Continuous `±6.9 → ±9.9 m` barriers (`4 m` collider catches any crooked air trajectory!) | Launch-lip chevron pylons + `100m / 50m / JUMP` boards; **Shinkai Expo Dome (L5)** sits dead ahead on the horizon as the visual landing aim-point; drops into `industrial` **Kuroshio Docks** lined with colourful shipping-container yards & steel gantry cranes (`emitHarbourIndustrialYard`) |
| 13 | `pierHairpin` — **Pier 7 Hairpin** | Hairpin (180° L) | `2651.7–2777.4` | 125.7 m | `19.0 m` (`hairpin4`), 4 lanes two-way (2+2 wide apron) | **`180° L`, `R = 40 m`**, flat `0%`, `y = 0.0 m` | Continuous `±9.9 m` precast Jersey barriers + dense outside `<<` cyan corner chevrons | Wide bayfront turning plaza overlooking Shinkai Bay seawall and **Shinkai Expo Dome (L5, 54 m)** directly behind the apex at `(-178, +515)`; huge Shift-drift showcase corner |
| 14 | `dockExit` — **Kuroshio Dock Exit** | Street | `2777.4–2827.4` | 50.0 m | `19.0 → 15.0 m` (tapers `u=0..45` to `avenue4`), 4 lanes two-way | Straight, flat `0%`, `y = 0.0 m` | Continuous `±9.9 → ±7.9 m` barriers; opens into J5 mouth at end | Short acceleration chute exiting the docks past container stacks and port floodlight towers into Harbour Gate |
| 15 | `waterfrontS` — **J5 Harbour Gate, Waterfront Promenade & J6 Bayview Turn** | Junctions + Boulevard | `2827.4–3059.3` | 232.0 m | `15.0 → 16.0 m` (`avenue4`, tapers last `40 m` to `boulevard4`), 4 lanes | `90° R` (`R=42 m`, `66.0 m`) + `54.0 m` straight + `90° L` (`R=42 m`, `66.0 m`) + `46.0 m` straight, `0%`, `y = 0.0 m` | Left barrier opens at **J5** (`J5-N` port gate + containers); right barrier opens at **J6** (`J6-E` bollards + parked van); closes seamlessly onto `shinkaiBlvd` | Palm-lined sunlit **Waterfront Promenade** (`waterfront` district: terraced sky-planter buildings, boulevard palms, seaside promenade canopies); rhythmic right-left S-bend launching full-throttle onto the Start/Finish straight |

### Registration & Start/Finish Grid Fit

- **Registry entry (`src/tracks/registry.ts`):** `{ id: 'c1-shinkai-bay', name: 'Shinkai Bay Circuit', build: () => new NetworkRoute(SHINKAI_BAY_TRACK), defaultLaps: 3, traffic: { allowed: false /* true after T5/T6 */ }, tags: ['city'] }`.
- **Start/Finish Street (`shinkaiBlvd`, `startS = 140 m`):** 360 m dead-straight `16.0 m` boulevard (`±8.0 m`, barriers `±8.4 m`). All six `gridSlot(k, 6, 140)` positions sit on `s = 96..126 m` at `lateral = ±4.5 m`, with **`2.80 m` clearance** between each car's `1.1 m` capsule side and the barrier face, **`+0.50 m` inside `AI.wallMargin`**, and **`0.0` curvature** for 100 m behind and 220 m ahead.

---

## 3. Junctions, Open Branch & Shortcut Protection

### Junction Catalogue

| ID | Name & Position `(x, z)` | Type | Incident Roads | Treatment / Blockers |
|---|---|---|---|---|
| **J1** | **Civic Cross** `(0, -120)` | **Visible blocked 4-way** | `shinkaiBlvd` (S), `civicTurn` (E), `J1-N` (blocked N), `J1-W` (blocked W) | Open junction asphalt patch with crosswalks; North blocked 22 m past mouth by roadworks gantry + water barriers; West blocked 24 m past mouth by concrete Jersey blocks + bollards |
| **J2** | **Akiba Cross** `(256, -156)` | **Open T6 Fork (3-way)** | `akibaWest` (W), `akibaNorth` (N, race route), `midtownBranch` (E, open off-route branch) | **First usable T6 fork (decision 0010).** Open right barrier mouth; full junction patch; lane connectors link `akibaWest.fwd1/fwd2` both left onto `akibaNorth` AND straight onto `midtownBranch` (and reverse oncoming lanes); overhead directional sign gantry points racers left |
| **J3** | **North Tech Cross** `(292, -352)` | **Visible blocked 4-way** | `akibaNorth` (S), `metroNorth` (E), `J3-N` (blocked N), `J3-W` (blocked W) | Open junction asphalt patch; North blocked 20 m in by parked box truck + cones; West blocked 20 m in by LED chevron barricade + bollards |
| **J4** | **Skyway Plaza** `(572, -120)` | **Open T6 Rejoin (4-way, 1 blocked)** | `stationSouth` (N, race route), `midtownBranch` (W, open branch), `rampApproach` (S, race route), `J4-S` (blocked continuation S) | **Open T6 rejoin.** `midtownBranch` merges smoothly from West into South-bound `rampApproach` via a `R = 36 m` right turn (`0.000 mm` seam); straight South continuation blocked 24 m in by highway maintenance barriers + arrow board |
| **J5** | **Harbour Gate** `(-138, 370)` | **Visible blocked T-junction** | `dockExit` (S), `waterfrontS` (E), `J5-N` (blocked N) | Open junction patch; North dock access road blocked 22 m in by port security gate + stacked shipping containers |
| **J6** | **Bayview Turn** `(-42, 328)` | **Visible blocked T-junction** | `waterfrontS` (W→N), `J6-E` (blocked E) | Open junction patch; East coastal continuation blocked 24 m in by illuminated bollards + parked service van |
| **D1** | **Monorail Viaduct** `(146, -156)` | **Decorative overhead** | Crosses `akibaWest` at `y = 12.2 m` | Existing `emitMonorailViaduct` (no road junction, piers outside barriers) |
| **D2** | **Akiba Skybridge** `(292, -272)` | **Decorative overhead** | Crosses `akibaNorth` at `y = 9.8 m` | Existing `emitPedestrianSkybridge` (visual only) |
| **D3** | **Civic Skytube** `(0, +18)` | **Decorative overhead** | Crosses `shinkaiBlvd` at `y = 15.6 m` | Existing `emitTransitSkytube` (visual only) |

### Open Off-Route Branch (`midtownBranch`)

- **Geometry:** Leaves **J2** at `(+256, 0, -156)` heading East (`+X`) for `280.0 m` straight (`street3`, 12 m two-way, tapering over `u = 220..280 m` to `avenue4`, 15 m), passing directly past the **Akiba Transit Hub (L2)** plaza, then curves `90° R` (`R = 36 m`, `56.55 m`) to rejoin **J4** at `(+572, 0, -120)` heading South (`+Z`). Total branch length: **`336.55 m`**.
- **Validated closure:** Compiling the alternate closed loop (`shinkaiBlvd → civicTurn → akibaWest → midtownBranch → rampApproach → ...`) through `NetworkRoute` produces **`0.0000 mm` seam gap** and `7.800 m` overpass headroom.
- **Traffic flow (T6):** Civilians travelling East on `akibaWest` choose between turning left onto `akibaNorth` (following the race loop) or continuing straight onto `midtownBranch`, yielding at J4 before merging back onto `rampApproach` (or flowing in reverse along `midtownBranch`'s oncoming lane into `akibaWest`). Civilians that leave the player's window down `midtownBranch` retire cleanly once hidden and clear (`0012 §3`).

### Shortcut Risk & Checkpoint Guard

- **Primary shortcut risk (`J2 → midtownBranch → J4`):** Because `midtownBranch` cuts directly across the bottom of the Akiba Commercial Block, it is **`336.55 m`** versus **`765.92 m`** around the main circuit (`akibaNorth + metroNorth + stationSouth`) — a **`429.4 m` (~8 s) shortcut** if unguarded!
- **How checkpoints prevent it (`0010` Q&A + `race.ts` lines 93–95, 322–334):** `raceSystem` places ordered checkpoints at every `NetworkRoute` edge-occurrence join (`C1`–`C14` on [plan.svg](plan.svg)), including **`C3` (entry to `akibaNorth`)**, **`C4` (J3 North Tech)**, and **`C5` (Station Approach)**. Under decision 0010's default rule, progress **never advances past the next unpassed checkpoint** (`C3`/`C4`): a racer who drives straight through J2 onto `midtownBranch` keeps their confirmed progress frozen at J2, earns zero distance upon rejoining at J4, and cannot complete the lap unless they return to pass `C3`–`C5` in order (or press `R` to reset to their last confirmed route `s`).
- **Secondary shortcut risk (blocked side streets):** All seven side-street stubs (`J1-N/W`, `J3-N/W`, `J4-S`, `J5-N`, `J6-E`) carry solid static barricade colliders (`WALL_GROUPS`) recessed `2.5 m` past the mouth, so racers physically cannot cut through alleys or out-of-bounds blocks.

---

## 4. Checks Against the Code

Every tight spot was verified directly against the current codebase constants and compiled through `NetworkRoute` + `routeValidator` via `scripts/plan-city-circuit.mjs`.

| Check | Circuit value | Code limit / reference | Source file & constant | Margin & status |
|---|---|---|---|---|
| **Closure & seam gaps** | `0.0000 mm` (main & T6 branch) | `≤ 1.000 mm` (`0.001 m`) | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** (exact analytic closure) |
| **Seam vertical step** | `0.0000 mm` | `≤ 1.000 mm` | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** |
| **Overpass surface clearance** | `9.000 m` at `(0, -40)` | `≥ 5.0 m` | `routeValidator.ts`: `MIN_DECK_SURFACE_CLEARANCE` | **PASS** (`+4.0 m` margin) |
| **Overpass headroom** | `7.800 m` (`slabThickness = 1.2 m`) | `≥ 3.0 m` | `routeValidator.ts`: `MIN_DECK_HEADROOM` | **PASS** (`+4.8 m` margin; clears 1.2 m camera probe & 6 m gantries) |
| **Overpass pier clearance** | Piers at `x = ±14 m` (`radius = 1.2 m`, inner face `±12.8 m`) | Street barriers at `±8.4 m` (+0.56 m outer shell = `±8.96 m`) | `shinkaiBlvd` profile + `trackMesh.ts` `BASE_W` | **PASS** (`3.84 m` behind outer barrier face) |
| **Tightest 90° turn (J1, J2)** | `R = 36 m` (`street3` `±6.0 m` at J2; `avenue4` `±7.5 m` at J1) | `v_AI = √(42 × 36) = 38.9 m/s`; `tightExtra = 3.8 m`; look-ahead `L = 33.4 m`; pure-pursuit chord cut `c = 36 − √(36² − 16.7²) = 4.11 m`; inner `wallLimit = 5.3 m` (`street3`) / `6.8 m` (`avenue4`); non-fold `R > 7.9 m` | `aiConfig.ts`: `lateralGrip = 42`, `wallMargin = 3.0`, `tightCornerCurv = 0.012`, `tightCornerGain = 280`, `tightCornerMarginMax = 3.8`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1` | **PASS analytically** (`+1.19 m` chord margin on `street3` even from centreline, `+2.69 m` on `avenue4`). **Must verify by headless 6-AI race in C1b**; safe fallback if J2 sees scrapes: widen J2 turn apron to `±7.0 m` or bump `R = 36 → 40 m` |
| **Hairpin (Pier 7)** | `R = 40 m`, 180° on `19.0 m` apron (`±9.5 m`) | Proven in `testTrackDef.ts` (`R = 40 m` on `20 m` width → **0 wall hits** across 3 seeds); `v_AI = 41.0 m/s`, `c = 3.96 m` vs `wallLimit = 8.8 m` | `testTrackDef.ts` (`R = 40`); `TUNING.md` (B3 AI results) | **PASS** (`+4.84 m` chord margin; matches proven fixture) |
| **Narrowest street width** | `12.0 m` (`±6.0 m`, `street3` & `ramp2`) | Proven on `elevationTrackDef.ts` (`deck = ±6.0 m`, 0 wall hits); normal AI corridor `±3.0 m` (`6.0 m > sideClearance 3.5 m`); traffic squeeze corridor `±4.0 m` (`8.0 m > 2×2.2 + 0.55 = 4.95 m`) | `aiConfig.ts`: `wallMargin = 3.0`, `sideClearance = 3.5`, `trafficTightWallMargin = 2.0`; `elevationTrackDef.ts` | **PASS** (traffic squeeze on 2-lane+oncoming must be re-verified in T4/T6) |
| **Steepest normal grade** | `+6.5%` (`shutoRamp`), `-9.0%` (`harbourJump` landing) | `< 15%` no-creep limit; `elevation` proven at `+7%` / `±10%`; `+6.5%` adds `1.04 m/s²` drag vs `34 m/s²` accel | `0011 §4`; `carConfig.ts`: `CAR.gradeFactor = 1`, `gravity = 16`; `cars.ts`: `accel = 34` | **PASS** |
| **Highway crest (non-launching)** | `shutoRamp` crest `R = 500 m` → `v_launch = 109.54 m/s` | Must exceed default nitro (`70 × 1.35 = 94.5 m/s`) and `test-fast` nitro (`80 × 1.35 = 108.0 m/s`) | `0011 §3` (`a_L = 24 m/s²`); `cars.ts` | **PASS** (`+15.0 m/s` over default nitro, `+1.5 m/s` over `test-fast` nitro; zero accidental launches) |
| **Jump crest & landing zone** | `harbourJump` crest `R = 24 m` (`v_launch = 24.0 m/s`, `flaggedJump = true`); `350.5 m` edge (`304.5 m` past crest) | `40 m/s`: air `0.80 s`, lands `d = 78.0 m` (`272 m` left); `65 m/s`: air `1.35 s`, lands `d = 133.8 m` (`216 m` left); `94.5 m/s` nitro: air `1.72 s`, lands `d = 208.2 m` (`141.8 m` left); `108 m/s` (`test-fast` nitro): air `1.81 s`, lands `d = 241.3 m` (`108.7 m` left). All `< 3.0 s` fall guard and all land well BEFORE checkpoint `C12` (`d = 350 m`) | `0011 §7` (3 s fall guard, E5 airborne checkpoint rule); `race.ts` lines 322–334; `cars.ts` (`brake = 55 m/s²`: stopping from `94.5 → 41 m/s` for hairpin takes `(94.5² − 41²)/(2×55) = 65.9 m < 141.8 m`) | **PASS** (full-nitro braking margin `+75.9 m` before Pier 7 Hairpin; never overshoots checkpoint `C12`; exact AI braking & landing stability must be verified in C1b headless race) |
| **Starting grid fit** | `s = 96..126 m`, `lat = ±4.5 m` on `16.0 m` straight (`±8.0 m`, barriers `±8.4 m`) | Capsule edge at `±5.6 m` → **`2.80 m`** to barrier; `+0.50 m` inside `AI.wallMargin`; curvature `0.000` | `grid.ts`: `gridSlot`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1`; `aiConfig.ts`: `wallMargin = 3.0` | **PASS** |

*Driving-only limits to confirm in C1b:* While pure-pursuit chord math and grid margins pass cleanly, multi-car pack behaviour entering J2 (`R = 36 m` on `12 m` width) and high-speed AI braking into Pier 7 Hairpin after a full-speed Harbour Jump landing can only be proven by running the seeded 6-AI race suite (`seeds 1234, 42, 991122`). Safe tuning levers if needed during C1b: widening `akibaNorth`'s initial 56 m arc to `±7.0 m` (zero layout change) or easing `R_AKIBA` from `36 m` to `40 m`.

---

## 5. Traffic Plan (Phase 4: T4, T5, T6)

### Lane Directions by Section

- **One-way forward (`+1` only):**
  - `shinkaiBlvd` (4 lanes), `rampApproach` (2 lanes at exit), `shutoRamp` (2 → 3 lanes), `bayTunnel` (3 lanes), `shinkaiOverpass` (3 lanes), `skywaySweeper` (3 lanes), `harbourJump` (3 lanes on viaduct).
- **Two-way asymmetric (2 forward `+1`, 1 oncoming `-1`):**
  - `akibaWest`, `akibaNorth`, `metroNorth` (west half), `midtownBranch` (west 220 m).
- **Two-way symmetric (2 forward `+1`, 2 oncoming `-1`):**
  - `civicTurn`, `metroNorth` (east taper), `stationSouth`, `midtownBranch` (east taper), `pierHairpin`, `dockExit`, `waterfrontS`.

### Rollout Gating (Which Stretches Stay Traffic-Free Until T4 / T5 / T6)

1. **Before T5 (elevation & decks in `TrafficRuntime`):** The entire `c1-shinkai-bay` track keeps `traffic: { allowed: false }` in `src/tracks/registry.ts` (matching `elevation`), because T1–T3 traffic assumes a flat `y = 0` single periodic edge.
2. **After T4 (opposing lanes + 2 m soft CCD) + T5 (3D ground probes & deck isolation), before T6 (junction turns):**
   - Traffic can be enabled on all **circuit main-loop edges** (`shinkaiBlvd` through `waterfrontS`) in both forward and oncoming directions — **excluding `harbourJump` crest/landing** (optional `noTrafficSpawn` flag on jump ranges so slow civilians don't park mid-landing-zone, though cruising civilians at `14–22 m/s` stay grounded over the `R = 24 m` crest!) and keeping **`midtownBranch` traffic-free** until T6 lands.
   - At the `shinkaiOverpass` / `shinkaiBlvd` crossing (`9.0 m` separation), T5's `2.5 m` vertical filter isolates deck avoidance, contact, and near-misses cleanly.
3. **After T6 (authored connectors, junction yielding & branch despawn):**
   - Full traffic activates across **J2 (`Akiba Cross`)**, **`midtownBranch`**, and **J4 (`Skyway Plaza`)**: Eastbound civilians on `akibaWest` split stochastically (seeded Mulberry32) between turning left onto `akibaNorth` and continuing straight down `midtownBranch` to yield and merge at J4.

### Near-Miss Hotspots

1. **Akiba Tech Alley (`akibaWest` → `akibaNorth`, 12 m 2+1):** Cutting into the single oncoming lane to pass two forward civilians produces huge closing-speed (`~80–90 m/s`) near-misses for rapid nitro fill.
2. **Bay Tunnel & Shinkai Overpass (13 m 3-lane one-way):** At `230–340 km/h`, slaloming between 3 lanes of `14–22 m/s` expressway traffic inside the neon-ringed tunnel and across the sunlit bridge delivers nonstop high-speed `nearMiss(kind='car')` chains right before the Harbour Jump.
3. **Waterfront Promenade S-bend (`waterfrontS`, 15 m 2+2):** Threading oncoming traffic through the palm-lined right-left sweep while building nitro for the Start/Finish dash.

---

## 6. Assumptions & Open Questions for the Owner

1. **Assumed lap length (`3.06 km`, ~60 s/lap, 3 laps = ~3 min):** Longer than `test` (28 s) and `elevation` (46 s) to fit all four districts, a 160 m tunnel, a 9 m overpass, and a 350 m jump straight without cramping. *Question:* Do you prefer a ~60 s hero lap (3 laps ≈ 3 min) or a tighter ~45 s lap (2.2–2.4 km)?
2. **Assumed Start/Finish boulevard is one-way (`4+0`) while Akiba/Waterfront are two-way (`2+1` / `2+2`):** Keeps the 6-car race launch clean and avoids spawning oncoming civilians facing the left grid column. *Question:* Should Start/Finish stay one-way or switch to `2+2` two-way (with traffic spawn excluded past the first braking horizon)?
3. **Assumed `midtownBranch` is a true shortcut (`429 m` shorter) blocked by checkpoints (decision 0010 default):** Proves checkpoint anti-shortcut enforcement immediately on the first city circuit. *Question:* Keep checkpoints strict (no shortcuts), or would you ever want sanctioned risk-reward alley shortcuts in a later mode?
4. **Assumed Harbour Jump stays clear of civilian traffic spawns (`noSpawn` on `harbourJump` crest/landing):** Avoids blind mid-air collisions with a slow civilian right on the landing touchdown point. *Question:* Keep the landing apron traffic-free, or allow sparse civilians on the `-9%` ramp for Burnout-style chaos?
5. **Assumed highway parapet height = `1.2 m` concrete + translucent acoustic glass panels (not opaque 2.5 m concrete walls):** Preserves the sunlit skyline views across Shinkai Overpass while keeping the `4 m` invisible physics collider. *Question:* Prefer open low parapets + glass sound walls, or bare low concrete Jersey barriers everywhere on the skyway?
6. **Assumed `c1-shinkai-bay` is daytime (`daylight` preset) by default:** Matches the prompt and `LOOK-SPEC.md`; live preset switching (`goldenHour`, `dusk`, `night`) continues to work via `devTools`.
