# City Circuit 1 Concept — Shinkai Bay Circuit (`c1-shinkai-bay`)

> **Status:** Revised design proposal (Phase 3 — City Track, C1b target; incorporates owner review decisions). Companion files: [plan.svg](plan.svg), [C1A-DESIGN.md](C1A-DESIGN.md), [ASSET-REQUESTS.md](ASSET-REQUESTS.md). Generated and validated against the real `NetworkRoute` compiler and `routeValidator` via [`scripts/plan-city-circuit.mjs`](../../../scripts/plan-city-circuit.mjs).

---

## 1. Identity

- **Name:** **Shinkai Bay Circuit** (`TrackDef.id = 'c1-shinkai-bay'`, registered in `src/tracks/registry.ts` under `EXTENSIBILITY.md §2.1`).
- **Time of Day & Look:** **Mid-afternoon daytime** (`RENDER.lookPreset = 'daylight'`, `cityBiome = 'neoTokyo'`): vivid azure sky dome (`#247ee8 → #c8ecff`), sunlit warm key light (`#fff0cf`, 38° elevation, 228° azimuth cross-lighting both N–S and E–W street canyons), cool slate-blue shadows (`#525666`), luminous ice-blue atmospheric haze (`#bae4ff`), satin grey asphalt, brushed concrete/glass architecture, and tight high-threshold cyan/magenta neon accents (`bloomThreshold = 1.12`).
- **Districts (4 distinct visual chapters mapped directly to `buildingPrefabs.ts`'s `DistrictKind`):**
  1. **Civic Plaza (`downtown`):** Broad 4-lane one-way grand boulevard framed by curtain-glass skyscrapers and the Start/Finish gantry, aiming directly under the elevated Shinkai Overpass.
  2. **Akiba Tech Alley (`commercial`):** Tight 12 m three-lane urban canyons, crisp 90° city-grid corners, overhanging holographic blade signs, curved corner billboards, monorail viaduct, and the open T6 fork junction.
  3. **Shuto Skyway & Bay Tunnel (`highway`):** Climbing 2-lane expressway on-ramp to `y = 9.0 m`, 120 m neon-ringed tunnel carved beneath the Mega Gate, and sunlit elevated viaduct with low 1.2 m concrete parapets + translucent glass sound walls crossing directly over the Start/Finish boulevard.
  4. **Kuroshio Docks & Waterfront Promenade (`industrial` → `waterfront`):** Dramatic viaduct drop-jump into sunlit shipping-container yards and harbour gantry cranes, braking hard into the 180° Pier 7 Hairpin overlooking the sunlit bay seawall and Expo Dome, then sweeping home along a palm-lined coastal promenade.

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
  2. Approaching a crest against blank sky hides the landing horizon; city towers, approach boards, bay water, and landmarks (Expo Dome dead ahead of the Harbour Jump) are essential for jump readability.

---

## 2. Layout & Pacing

### Lap Length & Target Lap Time *(Decided)*

| Route | Lap length | Width range | Tightest corner | Measured / target lap | 3-lap race |
|---|---:|---:|---:|---:|---:|
| `legacy` (prototype loop) | 3,000 m | 26 m | Sweeping | ~50 s (AI) | ~2:30 |
| `test` (flat fixture) | 1,505 m | 14–32 m | R = 40 m hairpin | ~28 s (AI) | ~1:24 |
| `elevation` (3D figure-8) | 2,252 m | 12–14 m | R = 50 m × 6 | 45.8 s (measured) | ~2:18 |
| **Shinkai Bay (`c1-shinkai-bay`)** | **2,649.6 m** | **12–19 m** | **R = 36 m (90°), R = 40 m (180°)** | **~50–54 s** *(target)* | **~2:35–2:42 (~2:40)** |

*Rationale:* At **`2.650 km`**, Shinkai Bay hits the middle-ground sweet spot between `elevation` (2.25 km, 45.8 s) and `legacy` (3.00 km, 50 s), trimming slack off the commercial-block straights so corners arrive in rapid, rhythmic succession. At an estimated average race pace of `49–53 m/s` (`176–191 km/h`, matching `elevation`'s `49.2 m/s` and `test`'s `53.8 m/s`), one lap takes **~50–54 s**, making `defaultLaps: 3` (`RACE.laps`) a punchy **~2:40 street race**.

### Road Profiles (`scripts/plan-city-circuit.mjs`)

| Profile | Total width | Left / Right | Lanes (signed lateral centre, direction) | Direction | Barrier inner faces |
|---|---:|---:|---|---|---:|
| `boulevard4` | 16.0 m | 8.0 / 8.0 m | `(-6.0, +1), (-2.0, +1), (+2.0, +1), (+6.0, +1)` | **One-way (4+0)** *(decided)* | `±8.4 m` |
| `avenue4` | 15.0 m | 7.5 / 7.5 m | `(-5.625, -1), (-1.875, -1), (+1.875, +1), (+5.625, +1)` | Two-way (2+2) | `±7.9 m` |
| `street3` | 12.0 m | 6.0 / 6.0 m | `(-4.0, -1), (0.0, +1), (+4.0, +1)` | Two-way (1 onc + 2 fwd) | `±6.4 m` |
| `ramp2` | 12.0 m | 6.0 / 6.0 m | `(-3.0, +1), (+3.0, +1)` | One-way (2+0) | `±6.4 m` |
| `highway3` | 13.0 m | 6.5 / 6.5 m | `(-4.2, +1), (0.0, +1), (+4.2, +1)` | One-way (3+0) | `±6.9 m` |
| `hairpin4` | 19.0 m | 9.5 / 9.5 m | `(-7.125, -1), (-2.375, -1), (+2.375, +1), (+7.125, +1)` | Two-way (2+2 wide) | `±9.9 m` |

*Note on `street3`:* Mirrors decision 0010's `market` example (2 forward + 1 oncoming on a tight street) so one-way T1–T3 traffic always has two forward lanes without single-lane gridlock, while T4 adds oncoming friction in the left lane.

### Section-by-Section Walkthrough (Driving Order)

Coordinate convention: **Y up, North = `−Z`, East = `+X`** (un-mirrored top-down view from `+Y`, matching [plan.svg](plan.svg)). Start/Finish sits at **`startS = 120.0 m`** (`(0, 0, +80)` heading North `−Z`).

| # | Edge ID & Name | Type | Route `s` (m) | Length | Width / Lanes / Dir | Radius / Grade / Height | Walls & Barriers | Roadside Environment, Props & Landmarks |
|---:|---|---|---:|---:|---|---|---|---|
| 1 | `shinkaiBlvd` — **Shinkai Boulevard** *(Start/Finish)* | Boulevard | `0.0–310.0` | 310.0 m | `16.0 → 15.0 m` (`boulevard4`, tapers `u=270..310` to `avenue4`), **4 lanes one-way** *(decided)* | Straight (`R = ∞`), flat `0%`, `y = 0.0 m` | 1.2 m precast Jersey barriers both sides (`±8.4 m`, collider 4 m); left/right mouths open at J1 (`u=295..310`) | **Start/Finish steel truss gantry** & checker at `s=120 m`; 6-car grid (`s=76..106 m`); **Civic Skytube (D3)** overhead at `z=+18`; passes directly **under Shinkai Overpass (`y = 9.0 m`)** at `z=−40` (`s=240 m`) between visual piers at `x=±14 m`; sunlit curtain-glass `downtown` towers, transit shelters, sidewalk guardrails |
| 2 | `civicTurn` — **J1 Civic Cross** | Junction (90° R) | `310.0–366.5` | 56.6 m | `15.0 m` (`avenue4`), 4 lanes two-way (2+2) | `90° R`, `R = 36 m`, flat `0%`, `y = 0.0 m` | Left barrier opens across blocked North & West mouths (`J1-N`, `J1-W`); recessed barricade colliders (`2.5 m` into stubs); inside right kerb + Jersey barrier | 4-way urban intersection pavement with crosswalks & stop bars; roadworks gantry + water barriers block North, concrete Jersey blocks + bollards block West; **Shinkai Broadcast Spire (L1, 165 m)** towers dead ahead on approach at `(-72, -175)`; magenta `>>` corner chevrons |
| 3 | `akibaWest` — **Akiba West Street** | Street | `366.5–516.5` | 150.0 m | `15.0 → 12.0 m` (tapers `u=0..40` to `street3`), 3 lanes two-way (2+1) | Straight, flat `0%`, `y = 0.0 m` | Continuous 1.2 m Jersey barriers (`±6.4 m`), opening on right/ahead at J2 mouth (`u=135..150`) | Dense `commercial` canyon: Akihabara vertical blade signs, cantilevered traffic lights, storefront awnings; **Monorail Viaduct + 3-car train (D1)** spans overhead at `x=+112` (`12.2 m` clearance); tight street-front setback (`~2.0 m`) maximizes speed feel |
| 4 | `akibaNorth` — **J2 Akiba Cross & Neon Arcade St** | Junction + Street (90° L) | `516.5–673.1` | 156.6 m | `12.0 m` (`street3`), 3 lanes two-way (2+1) | `90° L`, `R = 36 m` (`56.6 m`) + `100.0 m` straight, `0%`, `y = 0.0 m` | **Open mouth at J2** (`u=0..25`, no right barrier where `midtownBranch` continues East); continuous `±6.4 m` barriers along Neon Arcade St; opens into J3 at end | **Open T6 Fork (J2)** with overhead route-arrow gantry pointing racers left while civilians split straight toward Transit Hub; curved holographic corner billboards; **Akiba Pedestrian Skybridge (D2)** spans overhead at `z=−232` (`9.8 m` clearance); cyan `<<` corner chevrons |
| 5 | `metroNorth` — **J3 North Tech & Metro North Ave** | Junction + Street (90° R) | `673.1–852.8` | 179.7 m | `12.0 → 15.0 m` (tapers `u=130..180` to `avenue4`), 3 → 4 lanes two-way | `90° R`, `R = 38 m` (`59.7 m`) + `120.0 m` straight, `0%`, `y = 0.0 m` | Left barrier opens across blocked stubs `J3-N` (parked box truck + cones) and `J3-W` (LED chevron barricade + bollards); continuous barriers down Metro North | Bright sunlit commercial mid-rises, cantilevered signals, sidewalk guardrails; **Helix Tower (L3, 115 m)** rises directly north-east (`(+330, -380)`) as a twisting glass sightline framing the straightaway |
| 6 | `stationSouth` — **Station Approach Avenue** | Boulevard | `852.8–1,090.2` | 237.4 m | `15.0 m` (`avenue4`), 4 lanes two-way (2+2) | Fast `90° R`, `R = 48 m` (`75.4 m`) + `162.0 m` straight, `0%`, `y = 0.0 m` | Continuous `±7.9 m` barriers; right barrier opens at **J4 Skyway Plaza** (`u=218..237`) where `midtownBranch` merges in | Sweeping commercial-to-downtown connector; **Akiba Transit Hub (L2, 44 m)** visible on the right plaza across the Midtown block; green highway overhead gantry announces "SHUTO EXPY — RAMP AHEAD" |
| 7 | `rampApproach` — **J4 Skyway Plaza & On-Ramp Sweeper** | Junction + Ramp | `1,090.2–1,200.1` | 110.0 m | `15.0 → 12.0 m` (tapers `u=50..110` to `ramp2`), 4 → 2 lanes one-way | Sweeping `90° R`, `R = 70 m`, `0%`, `y = 0.0 m` | **Open right merge at J4** (`midtownBranch` rejoin); left barrier opens across blocked South stub (`J4-S`, highway maintenance barriers + arrow board); transitions to continuous `±6.4 m` ramp parapets | Transitions from downtown plaza onto dedicated expressway on-ramp; curved corner chevrons and green highway route shields guide cars cleanly onto the climb |
| 8 | `shutoRamp` — **Shuto Skyway On-Ramp** | Ramp | `1,200.1–1,380.4` | 180.3 m *(3D)* | `12.0 → 13.0 m` (`ramp2`, tapers `u=140..180` to `highway3`), 2 → 3 lanes one-way | Straight, `y = 0.0 → 9.0 m`: `13.9 m` level, sag `R=350`, **`+6.5%`** (`110.8 m`), crest **`R=500`** | Continuous `±6.4 → ±6.9 m` highway concrete parapets (`1.2 m` visible / `4 m` collider) + visual retaining-wall abutments transitioning to open visual piers | Climbing out of street-level concrete into open sunlit skyway; flanking `downtown` towers drop past the parapet; **Shuto Mega Gate (L4, 102 m)** looms dead ahead framing the Bay Tunnel entrance |
| 9 | `bayTunnel` — **Megablock Bay Tunnel** | Tunnel | `1,380.4–1,520.4` | 140.0 m | `13.0 m` (`highway3`), 3 lanes one-way | Straight, level `0%`, `y = 9.0 m`, `slabThickness = 1.2 m` | Continuous `±6.9 m` highway barriers inside concrete tunnel walls (`u=10..130`, 120 m covered) | **120 m arched neon-ringed tunnel** (`emitNeonTunnel` + architectural concrete portals & overhead lane-status boards) passing beneath **Shuto Mega Gate (L4)**; alternating cyan/magenta ceiling light rings create an explosive light-to-dark-to-light burst exiting `38 m` before Shinkai Boulevard |
| 10 | `shinkaiOverpass` — **Shinkai Overpass** | Overpass | `1,520.4–1,690.4` | 170.0 m | `13.0 m` (`highway3`), 3 lanes one-way | Straight, level `0%`, **`y = 9.0 m`**, `slabThickness = 1.2 m` | **Low `1.2 m` concrete parapets + translucent glass sound panels (`y = 1.2..2.5 m`)** *(decided)*; `4 m` invisible barrier collider | **Signature self-crossing at `(0, 9.0, -40)` directly over Shinkai Boulevard (`y = 0.0 m`)** (`9.0 m` surface gap, `7.8 m` headroom); visual fluted concrete piers at `x = +14, -14, -56, -98 m`; panoramic skyline view left and right at 250–340 km/h |
| 11 | `skywaySweeper` — **West Bay Skyway Sweeper** | Highway | `1,690.4–1,847.5` | 157.1 m | `13.0 m` (`highway3`), 3 lanes one-way | Flat-out `90° L`, **`R = 100 m`**, `0%`, `y = 9.0 m`, `slabThickness = 1.2 m` | **Low `1.2 m` concrete parapets + translucent glass sound panels** *(decided)* + reflector delineators | High-speed elevated coastal curve overlooking Kuroshio Docks and Shinkai Bay; full-throttle 235+ km/h arc setting up the Harbour Jump straight; green overhead highway gantry |
| 12 | `harbourJump` — **Harbour Viaduct Jump & Dock Straight** | Jump + Highway | `1,847.5–2,198.0` | 350.5 m *(3D)* | `13.0 → 19.0 m` (`highway3`, tapers `u=290..350` to `hairpin4`), 3 → 4 lanes | Straight, `y = 9.0 → 10.52 → 0.0 m`: `20 m` level, sag `R=200` to `+8%` (`10 m`), **crest `R=24 m`** (jump `u∈[30,60]`), **`-9%`** landing (`100.0 m`), sag `R=350`, `168.4 m` flat `y=0` runout | Continuous `±6.9 → ±9.9 m` barriers (`4 m` collider catches any crooked air trajectory); **`noTrafficSpawn`** across crest & landing *(decided)* | Launch-lip chevron pylons + `100m / 50m / JUMP` boards; **Shinkai Expo Dome (L5)** and **Shinkai Bay water** sit dead ahead on the horizon as the visual landing aim-point; drops into `industrial` **Kuroshio Docks** lined with colourful shipping-container yards & steel gantry cranes (`emitHarbourIndustrialYard`) |
| 13 | `pierHairpin` — **Pier 7 Hairpin** | Hairpin (180° L) | `2,198.0–2,323.7` | 125.7 m | `19.0 m` (`hairpin4`), 4 lanes two-way (2+2 wide apron) | **`180° L`, `R = 40 m`**, flat `0%`, `y = 0.0 m` | Continuous `±9.9 m` precast Jersey barriers + dense outside `<<` cyan corner chevrons | Wide bayfront turning plaza overlooking the **Shinkai Bay seawall & sunlit water** and **Shinkai Expo Dome (L5, 54 m)** directly behind the apex at `(-192, +505)`; huge Shift-drift showcase corner |
| 14 | `dockExit` — **Kuroshio Dock Exit** | Street | `2,323.7–2,383.7` | 60.0 m | `19.0 → 15.0 m` (tapers `u=0..45` to `avenue4`), 4 lanes two-way | Straight, flat `0%`, `y = 0.0 m` | Continuous `±9.9 → ±7.9 m` barriers; opens into J5 mouth at end | Short acceleration chute exiting the docks past container stacks and port floodlight towers into Harbour Gate |
| 15 | `waterfrontS` — **J5 Harbour Gate, Waterfront Promenade & J6 Bayview Turn** | Junctions + Boulevard | `2,383.7–2,649.6` | 266.0 m | `15.0 → 16.0 m` (`avenue4`, tapers last `40 m` to `boulevard4`), 4 lanes | `90° R` (`R=42 m`, `66.0 m`) + `68.0 m` straight + `90° L` (`R=42 m`, `66.0 m`) + `66.0 m` straight, `0%`, `y = 0.0 m` | Left barrier opens at **J5** (`J5-N` port gate + containers); right barrier opens at **J6** (`J6-E` bollards + parked van); closes seamlessly onto `shinkaiBlvd` | Palm-lined sunlit **Waterfront Promenade** (`waterfront` district: terraced sky-planter buildings, boulevard palms, seaside promenade canopies); rhythmic right-left S-bend launching full-throttle onto the Start/Finish straight |

### Registration & Start/Finish Grid Fit

- **Registry entry (`src/tracks/registry.ts`):** `{ id: 'c1-shinkai-bay', name: 'Shinkai Bay Circuit', build: () => new NetworkRoute(SHINKAI_BAY_TRACK), defaultLaps: 3, traffic: { allowed: false /* true after T5/T6 */ }, tags: ['city'] }`.
- **Start/Finish Street (`shinkaiBlvd`, `startS = 120 m`, one-way 4-lane — decided):** 310 m dead-straight `16.0 m` boulevard (`±8.0 m`, barriers `±8.4 m`). All six `gridSlot(k, 6, 120)` positions sit on `s = 76..106 m` at `lateral = ±4.5 m`, with **`2.80 m` clearance** between each car's `1.1 m` capsule side and the barrier face, **`+0.50 m` inside `AI.wallMargin`**, and **`0.0` curvature** for 76 m behind the last row and 190 m ahead to J1.

---

## 3. Junctions, Open Branch & Shortcut Policy

### Junction Catalogue

| ID | Name & Position `(x, z)` | Type | Incident Roads | Treatment / Blockers |
|---|---|---|---|---|
| **J1** | **Civic Cross** `(0, -110)` | **Visible blocked 4-way** | `shinkaiBlvd` (S), `civicTurn` (E), `J1-N` (blocked N), `J1-W` (blocked W) | Open junction asphalt patch with crosswalks; North blocked 22 m past mouth by roadworks gantry + water barriers; West blocked 24 m past mouth by concrete Jersey blocks + bollards |
| **J2** | **Akiba Cross** `(186, -146)` | **Open T6 Fork (3-way)** | `akibaWest` (W), `akibaNorth` (N, race route), `midtownBranch` (E, open off-route branch / tagged shortcut) | **First usable T6 fork (decision 0010).** Open right barrier mouth; full junction patch; lane connectors link `akibaWest.fwd1/fwd2` both left onto `akibaNorth` AND straight onto `midtownBranch` (and reverse oncoming lanes); overhead directional sign gantry points racers left |
| **J3** | **North Tech Cross** `(222, -282)` | **Visible blocked 4-way** | `akibaNorth` (S), `metroNorth` (E), `J3-N` (blocked N), `J3-W` (blocked W) | Open junction asphalt patch; North blocked 20 m in by parked box truck + cones; West blocked 20 m in by LED chevron barricade + bollards |
| **J4** | **Skyway Plaza** `(428, -110)` | **Open T6 Rejoin (4-way, 1 blocked)** | `stationSouth` (N, race route), `midtownBranch` (W, open branch), `rampApproach` (S, race route), `J4-S` (blocked continuation S) | **Open T6 rejoin.** `midtownBranch` merges smoothly from West into South-bound `rampApproach` via a `R = 36 m` right turn (`0.000 mm` seam); straight South continuation blocked 24 m in by highway maintenance barriers + arrow board |
| **J5** | **Harbour Gate** `(-152, 350)` | **Visible blocked T-junction** | `dockExit` (S), `waterfrontS` (E), `J5-N` (blocked N) | Open junction patch; North dock access road blocked 22 m in by port security gate + stacked shipping containers |
| **J6** | **Bayview Turn** `(-42, 308)` | **Visible blocked T-junction** | `waterfrontS` (W→N), `J6-E` (blocked E) | Open junction patch; East coastal continuation blocked 24 m in by illuminated bollards + parked service van |
| **D1** | **Monorail Viaduct** `(112, -146)` | **Decorative overhead** | Crosses `akibaWest` at `y = 12.2 m` | Existing `emitMonorailViaduct` (no road junction, piers outside barriers) |
| **D2** | **Akiba Skybridge** `(222, -232)` | **Decorative overhead** | Crosses `akibaNorth` at `y = 9.8 m` | Existing `emitPedestrianSkybridge` (visual only) |
| **D3** | **Civic Skytube** `(0, +18)` | **Decorative overhead** | Crosses `shinkaiBlvd` at `y = 15.6 m` | Existing `emitTransitSkytube` (visual only) |

### Open Off-Route Branch (`midtownBranch`)

- **Geometry:** Leaves **J2** at `(+186, 0, -146)` heading East (`+X`) for `206.0 m` straight (`street3`, 12 m two-way, tapering over `u = 150..206 m` to `avenue4`, 15 m), passing directly past the **Akiba Transit Hub (L2)** plaza, then curves `90° R` (`R = 36 m`, `56.55 m`) to rejoin **J4** at `(+428, 0, -110)` heading South (`+Z`). Total branch length: **`262.55 m`**.
- **Shortcut tag:** Tagged `shortcut: { rejoinsAt: 'rampApproach' }` in the edge definition (see [C1A-DESIGN.md §1.1 & §3.2](C1A-DESIGN.md)).
- **Validated closure:** Compiling the alternate closed loop (`shinkaiBlvd → civicTurn → akibaWest → midtownBranch → rampApproach → ...`, total `2,338.52 m`) through `NetworkRoute` produces **`0.0000 mm` seam gap** and `7.800 m` overpass headroom.
- **Traffic flow (T6):** Civilians travelling East on `akibaWest` choose between turning left onto `akibaNorth` (following the race loop) or continuing straight onto `midtownBranch`, yielding at J4 before merging back onto `rampApproach` (or flowing in reverse along `midtownBranch`'s oncoming lane into `akibaWest`). Civilians that leave the player's window down `midtownBranch` retire cleanly once hidden and clear (`0012 §3`).

### Shortcut Policy & Checkpoint Guard *(Decided: strict default, adaptable for G5 modes)*

- **Shortcut delta (`J2 → midtownBranch → J4`):** `midtownBranch` is **`262.55 m`** versus **`573.64 m`** around the main Akiba Commercial Block (`akibaNorth + metroNorth + stationSouth`) — **`311.09 m` (~6 s) shorter**, keeping the shortcut guard meaningfully exercised!
- **Default strict policy (`0010` + `race.ts`):** By default (`allowShortcuts: false`), `raceSystem` places ordered checkpoints at every `NetworkRoute` edge-occurrence join (`C1`–`C14` on [plan.svg](plan.svg)), including **`C3` (entry to `akibaNorth`)**, **`C4` (J3 North Tech)**, and **`C5` (Station Approach)**. Progress **never advances past the next unpassed checkpoint** (`C3`/`C4`): driving straight through J2 onto `midtownBranch` freezes progress at J2 and earns zero distance upon rejoining at J4 until the car returns behind `C3` (or presses `R`).
- **Adaptable hook for future modes (G5):** Because `midtownBranch` carries `shortcut: { rejoinsAt: 'rampApproach' }`, a future G5 mode or `RaceSetup` toggle (`allowShortcuts: true`) can permit tagged branches to advance skipped checkpoints (`C3`–`C5`) upon clean grounded rejoin at `rampApproach` — with zero race-logic edits in C1a itself.
- **Blocked side streets:** All seven side-street stubs (`J1-N/W`, `J3-N/W`, `J4-S`, `J5-N`, `J6-E`) carry solid static barricade colliders (`WALL_GROUPS`) recessed `2.5 m` past the mouth, so racers physically cannot cut through out-of-bounds alleys.

---

## 4. Checks Against the Code

Every tight spot was re-verified against the current codebase constants and compiled through `NetworkRoute` + `routeValidator` via `scripts/plan-city-circuit.mjs`.

| Check | Circuit value | Code limit / reference | Source file & constant | Margin & status |
|---|---|---|---|---|
| **Closure & seam gaps** | `0.0000 mm` (main `2,649.6 m` & T6 branch loop `2,338.5 m`) | `≤ 1.000 mm` (`0.001 m`) | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** (exact analytic closure) |
| **Seam vertical step** | `0.0000 mm` | `≤ 1.000 mm` | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** |
| **Overpass surface clearance** | `9.000 m` at `(0, -40)` | `≥ 5.0 m` | `routeValidator.ts`: `MIN_DECK_SURFACE_CLEARANCE` | **PASS** (`+4.0 m` margin) |
| **Overpass headroom** | `7.800 m` (`slabThickness = 1.2 m`) | `≥ 3.0 m` | `routeValidator.ts`: `MIN_DECK_HEADROOM` | **PASS** (`+4.8 m` margin; clears 1.2 m camera probe & 6 m gantries) |
| **Overpass pier setback** | Visual piers at `x = ±14 m` (`radius = 1.2 m`, inner face `±12.8 m`) | Street barriers at `±8.4 m` (+0.56 m outer shell = `±8.96 m`) | `shinkaiBlvd` profile + `trackMesh.ts` `BASE_W` | **PASS** (`3.84 m` behind outer barrier face; unreachable → visual only) |
| **Tightest 90° turn (J1, J2)** | `R = 36 m` (`street3` `±6.0 m` at J2; `avenue4` `±7.5 m` at J1) | `v_AI = √(42 × 36) = 38.9 m/s`; `tightExtra = 3.8 m`; look-ahead `L = 33.4 m`; pure-pursuit chord cut `c = 36 − √(36² − 16.7²) = 4.11 m`; inner `wallLimit = 5.3 m` (`street3`) / `6.8 m` (`avenue4`); non-fold `R > 7.9 m` | `aiConfig.ts`: `lateralGrip = 42`, `wallMargin = 3.0`, `tightCornerCurv = 0.012`, `tightCornerGain = 280`, `tightCornerMarginMax = 3.8`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1` | **PASS analytically** (`+1.19 m` chord margin on `street3` from centreline, `+2.69 m` on `avenue4`). **Must verify by headless 6-AI race in C1b**; safe fallback: widen J2 turn apron to `±7.0 m` or ease `R = 36 → 40 m` |
| **Hairpin (Pier 7)** | `R = 40 m`, 180° on `19.0 m` apron (`±9.5 m`) | Proven in `testTrackDef.ts` (`R = 40 m` on `20 m` width → **0 wall hits** across 3 seeds); `v_AI = 41.0 m/s`, `c = 3.96 m` vs `wallLimit = 8.8 m` | `testTrackDef.ts` (`R = 40`); `TUNING.md` (B3 AI results) | **PASS** (`+4.84 m` chord margin; matches proven fixture) |
| **Ramp approach & sweeper** | `R = 70 m` (`rampApproach`, `v_AI = 54.2 m/s`); `R = 100 m` (`skywaySweeper`, `v_AI = 64.8 m/s`) | Well above `R = 50 m` proven on `elevationTrackDef.ts` (`12 m` width, 0 wall hits) | `elevationTrackDef.ts`; `aiConfig.ts` | **PASS** |
| **Narrowest street width** | `12.0 m` (`±6.0 m`, `street3` & `ramp2`) | Proven on `elevationTrackDef.ts` (`deck = ±6.0 m`, 0 wall hits); normal AI corridor `±3.0 m` (`6.0 m > sideClearance 3.5 m`); traffic squeeze corridor `±4.0 m` (`8.0 m > 4.95 m`) | `aiConfig.ts`: `wallMargin = 3.0`, `sideClearance = 3.5`, `trafficTightWallMargin = 2.0`; `elevationTrackDef.ts` | **PASS** (traffic squeeze on 2-lane+oncoming re-verified in T4/T6) |
| **Steepest normal grade** | `+6.5%` (`shutoRamp`), `-9.0%` (`harbourJump` landing) | `< 15%` no-creep limit; `elevation` proven at `+7%` / `±10%`; `+6.5%` adds `1.04 m/s²` drag vs `34 m/s²` accel | `0011 §4`; `carConfig.ts`: `CAR.gradeFactor = 1`, `gravity = 16`; `cars.ts`: `accel = 34` | **PASS** |
| **Highway crest (non-launching)** | `shutoRamp` crest `R = 500 m` → `v_launch = 109.54 m/s` | Must exceed default nitro (`94.5 m/s`) and `test-fast` nitro (`108.0 m/s`) | `0011 §3` (`a_L = 24 m/s²`); `cars.ts` | **PASS** (`+15.0 m/s` over default nitro, `+1.5 m/s` over `test-fast` nitro) |
| **Jump crest & landing zone** | `harbourJump` crest `R = 24 m` (`v_launch = 24.0 m/s`, `flaggedJump = true`); `350.5 m` edge (`304.5 m` past crest) | `40 m/s`: air `0.80 s`, lands `d = 78.0 m` (`272.0 m` rem); `65 m/s`: air `1.35 s`, lands `d = 133.8 m` (`216.3 m` rem); `94.5 m/s` nitro: air `1.72 s`, lands `d = 208.2 m` (`141.8 m` rem); `108 m/s` nitro: air `1.81 s`, lands `d = 241.3 m` (`108.7 m` rem). All `< 3.0 s` fall guard and all land well BEFORE checkpoint `C12` (`d = 350 m`) | `0011 §7`; `race.ts` lines 322–334; `cars.ts` (`brake = 55 m/s²`: braking `94.5 → 41 m/s` takes `65.9 m` vs `141.8 m` available) | **PASS** (`+75.9 m` full-nitro braking margin before Pier 7 Hairpin; never overshoots `C12`; exact AI landing/braking confirmed in C1b) |
| **Starting grid fit** | `s = 76..106 m`, `lat = ±4.5 m` on `16.0 m` straight (`±8.0 m`, barriers `±8.4 m`) | Capsule edge at `±5.6 m` → **`2.80 m`** to barrier; `+0.50 m` inside `AI.wallMargin`; curvature `0.000` | `grid.ts`: `gridSlot`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1`; `aiConfig.ts`: `wallMargin = 3.0` | **PASS** |
| **Shortcut delta (`midtownBranch`)** | `262.55 m` branch vs `573.64 m` main Akiba loop | Branch must remain shorter than skipped path so shortcut guard is exercised | `scripts/plan-city-circuit.mjs` | **PASS** (`311.09 m` shorter) |

*Driving-only limits to confirm in C1b:* Multi-car pack behaviour entering J2 (`R = 36 m` on `12 m` width) and high-speed AI braking into Pier 7 Hairpin after a full-speed Harbour Jump landing must be verified in the seeded 6-AI race suite (`seeds 1234, 42, 991122`). Safe tuning levers if needed during C1b: widening `akibaNorth`'s initial 56 m arc to `±7.0 m` (zero layout change) or easing `R_AKIBA` from `36 m` to `40 m`.

---

## 5. Traffic Plan (Phase 4: T4, T5, T6)

### Lane Directions by Section

- **One-way forward (`+1` only):**
  - `shinkaiBlvd` (4 lanes — decided), `rampApproach` (2 lanes at exit), `shutoRamp` (2 → 3 lanes), `bayTunnel` (3 lanes), `shinkaiOverpass` (3 lanes), `skywaySweeper` (3 lanes), `harbourJump` (3 lanes on viaduct; `noTrafficSpawn` — decided).
- **Two-way asymmetric (2 forward `+1`, 1 oncoming `-1`):**
  - `akibaWest`, `akibaNorth`, `metroNorth` (west half), `midtownBranch` (west 150 m).
- **Two-way symmetric (2 forward `+1`, 2 oncoming `-1`):**
  - `civicTurn`, `metroNorth` (east taper), `stationSouth`, `midtownBranch` (east taper), `pierHairpin`, `dockExit`, `waterfrontS`.

### Rollout Gating (Which Stretches Stay Traffic-Free Until T4 / T5 / T6)

1. **Before T5 (elevation & decks in `TrafficRuntime`):** The entire `c1-shinkai-bay` track keeps `traffic: { allowed: false }` in `src/tracks/registry.ts` (matching `elevation`), because T1–T3 traffic assumes a flat `y = 0` single periodic edge.
2. **After T4 (opposing lanes + 2 m soft CCD) + T5 (3D ground probes & deck isolation), before T6 (junction turns):**
   - Traffic activates on all **circuit main-loop edges** (`shinkaiBlvd` through `waterfrontS`) in both forward and oncoming directions — **excluding `harbourJump` (`noTrafficSpawn` across crest & landing — decided)** and keeping **`midtownBranch` traffic-free** until T6 lands.
   - At the `shinkaiOverpass` / `shinkaiBlvd` crossing (`9.0 m` separation), T5's `2.5 m` vertical filter isolates deck avoidance, contact, and near-misses cleanly.
3. **After T6 (authored connectors, junction yielding & branch despawn):**
   - Full traffic activates across **J2 (`Akiba Cross`)**, **`midtownBranch`**, and **J4 (`Skyway Plaza`)**: Eastbound civilians on `akibaWest` split stochastically (seeded Mulberry32) between turning left onto `akibaNorth` and continuing straight down `midtownBranch` to yield and merge at J4.

### Near-Miss Hotspots

1. **Akiba Tech Alley (`akibaWest` → `akibaNorth`, 12 m 2+1):** Cutting into the single oncoming lane to pass two forward civilians produces huge closing-speed (`~80–90 m/s`) near-misses for rapid nitro fill.
2. **Bay Tunnel & Shinkai Overpass (13 m 3-lane one-way):** At `230–340 km/h`, slaloming between 3 lanes of `14–22 m/s` expressway traffic inside the 120 m neon-ringed tunnel and across the sunlit overpass delivers nonstop high-speed `nearMiss(kind='car')` chains right before the Harbour Jump.
3. **Waterfront Promenade S-bend (`waterfrontS`, 15 m 2+2):** Threading oncoming traffic through the palm-lined right-left sweep while building nitro for the Start/Finish dash.

---

## 6. Decisions Locked & Remaining Open Questions

### Locked by Owner Review
- **Lap length & pacing:** `2.650 km` (~50–54 s/lap, 3 laps ≈ 2:40).
- **Start/Finish straight (`shinkaiBlvd`):** 4 lanes one-way (`4+0`).
- **Shortcut policy:** Strict checkpoint rule by default (decision 0010), adaptable via optional `shortcut` tag on `midtownBranch` and a future G5 mode / `RaceSetup` toggle (off by default).
- **Harbour Jump landing:** Traffic-free (`noTrafficSpawn`).
- **Highway walls (`shinkaiOverpass` & `skywaySweeper`):** Low `1.2 m` concrete parapet + translucent glass sound panels.
- **Bay water & seawall (`M8`):** Promoted to Tier 1 Must-Have.
- **Overpass colliders:** Bridge piers and deck undersides are **visual only** (blocked-street barricades keep their C1a collider).

### Still Open
- None specific to the circuit layout itself — remaining engine/art preference items (`2.5 m` vs flush barricade recess, `'elevation'` fixture look flag, `KeyO` debug overlay key, `2048×512` expanded gantry atlas, future collidable kerbside parked cars) are tracked in [C1A-DESIGN.md §5](C1A-DESIGN.md#5-remaining-open-questions) and [ASSET-REQUESTS.md §5](ASSET-REQUESTS.md#5-remaining-open-questions).
