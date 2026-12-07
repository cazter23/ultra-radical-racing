# City Circuit 1 Concept — Shinkai Bay Circuit (`c1-shinkai-bay`)

> **Status:** Authored in C1b as [`src/track/shinkaiBayDef.ts`](../../../src/track/shinkaiBayDef.ts) (`SHINKAI_BAY_TRACK`, registered as `c1-shinkai-bay`). That file is the only copy of the layout: [`scripts/plan-city-circuit.mjs`](../../../scripts/plan-city-circuit.mjs) imports it, runs the checks below and regenerates [plan.svg](plan.svg). Companion files: [C1A-DESIGN.md](C1A-DESIGN.md), [ASSET-REQUESTS.md](ASSET-REQUESTS.md). Screenshots: [docs/screens/city-circuit-1/](../../screens/city-circuit-1/README.md).
>
> **C1b changes from the C1a proposal** (all numbers below are current): every junction is now a real `JunctionDefinition` with the race passing on a `via` edge inside the patch (the proposal had no junctions and failed the deck check at J2); J2, J5 and J6 patches hold only the first 53°/45°/45° of their turn so they stay star-shaped, and the outgoing edge starts mid-arc; J4 became a straight 31 m box on Station Approach with the branch merging from the west and the blocked arm on the east (`J4-E`, the proposal's `J4-S` continuation is now the race's own exit); the Akiba streets around J2 and J3 widen to 14 m (`street3w`, CONCEPT §4's lever) because two AI cars level on `s` yielded to each other to a standstill on 12 m before R = 36 m; all blocked-arm barricades sit 2.5 m past the mouth (the validator's flank-overlap rule); `rampApproach` drops its oncoming lanes before the ramp; the bay runs out to the fog. Lap length is unchanged at 2,649.6 m.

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
| **Shinkai Bay (`c1-shinkai-bay`)** | **2,649.6 m** | **12–19 m** | **R = 36 m (90°), R = 40 m (180°)** | **52.0 s solo AI; 52.1–56.4 s in a 6-car pack (measured, C1b)** | **~2:40** |

*Rationale:* At **`2.650 km`**, Shinkai Bay hits the middle-ground sweet spot between `elevation` (2.25 km, 45.8 s) and `legacy` (3.00 km, 50 s), trimming slack off the commercial-block straights so corners arrive in rapid, rhythmic succession. At an estimated average race pace of `49–53 m/s` (`176–191 km/h`, matching `elevation`'s `49.2 m/s` and `test`'s `53.8 m/s`), one lap takes **~50–54 s**, making `defaultLaps: 3` (`RACE.laps`) a punchy **~2:40 street race**.

### Road Profiles (`scripts/plan-city-circuit.mjs`)

| Profile | Total width | Left / Right | Lanes (signed lateral centre, direction) | Direction | Barrier inner faces |
|---|---:|---:|---|---|---:|
| `boulevard4` | 16.0 m | 8.0 / 8.0 m | `(-6.0, +1), (-2.0, +1), (+2.0, +1), (+6.0, +1)` | **One-way (4+0)** *(decided)* | `±8.4 m` |
| `avenue4` | 15.0 m | 7.5 / 7.5 m | `(-5.625, -1), (-1.875, -1), (+1.875, +1), (+5.625, +1)` | Two-way (2+2) | `±7.9 m` |
| `street3` | 12.0 m | 6.0 / 6.0 m | `(-4.0, -1), (0.0, +1), (+4.0, +1)` | Two-way (1 onc + 2 fwd) | `±6.4 m` |
| `street3w` | 14.0 m | 7.0 / 7.0 m | `(-4.5, -1), (0.0, +1), (+4.5, +1)` | Two-way (1 onc + 2 fwd) around J2/J3 | `±7.4 m` |
| `ramp2` | 12.0 m | 6.0 / 6.0 m | `(-3.0, +1), (+3.0, +1)` | One-way (2+0) | `±6.4 m` |
| `ramp2w` | 15.0 m | 7.5 / 7.5 m | `(-3.75, +1), (+3.75, +1)` | One-way (2+0), rampApproach lane drop | `±7.9 m` |
| `highway3` | 13.0 m | 6.5 / 6.5 m | `(-4.2, +1), (0.0, +1), (+4.2, +1)` | One-way (3+0) | `±6.9 m` |
| `hairpin4` | 19.0 m | 9.5 / 9.5 m | `(-7.125, -1), (-2.375, -1), (+2.375, +1), (+7.125, +1)` | Two-way (2+2 wide) | `±9.9 m` |

*Note on `street3`:* Mirrors decision 0010's `market` example (2 forward + 1 oncoming on a tight street) so one-way T1–T3 traffic always has two forward lanes without single-lane gridlock, while T4 adds oncoming friction in the left lane.

### Section-by-Section Walkthrough (Driving Order)

Coordinate convention: **Y up, North = `−Z`, East = `+X`** (un-mirrored top-down view from `+Y`, matching [plan.svg](plan.svg)). Start/Finish sits at **`startS = 120.0 m`** (`(0, 0, +80)` heading North `−Z`). Route `s` below is from the start of `shinkaiBlvd`; checkpoint `Cn` is the start of race edge `n` (race.ts puts one at every edge join). Edges marked *via* lie inside their junction patch.

| C | Edge | `s` (m) | Length | Profile / width | Geometry & height | Walls & notes |
|---:|---|---:|---:|---|---|---|
| C0 | `shinkaiBlvd` — Shinkai Boulevard *(Start/Finish)* | 0.0–310.0 | 310.00 | `boulevard4` 16 m one-way → `avenue4` (u 270–310) | Straight, y = 0 | Jersey barriers ±8.4 m; grid s = 76–106; passes under the overpass at z = −40; D3 skytube at z = +18 |
| C1 | `civicTurn` — **J1 via** | 310.0–366.5 | 56.55 | `avenue4` 15 m | 90° R, R = 36 m | Inner (right) barrier kept; outer side open onto the J1 patch, blocked arms J1-N / J1-W |
| C2 | `akibaWest` — Akiba West Street | 366.5–516.5 | 150.00 | `avenue4` → `street3` (u 0–40) → `street3w` (u 90–130) | Straight | D1 monorail at x = 112 |
| C3 | `j2Turn` — **J2 via** | 516.5–549.8 | 33.30 | `street3w` 14 m | First 53° of the 90° L, R = 36 m | Inner (left) barrier kept; outer side open to the midtownBranch fork |
| C4 | `akibaNorth` — Neon Arcade Street | 549.8–673.1 | 123.25 | `street3w` | Last 37° of the R = 36 m left, then 100 m straight north | D2 skybridge at z = −232 |
| C5 | `j3Turn` — **J3 via** | 673.1–732.8 | 59.69 | `street3w` | 90° R, R = 38 m | Outer (left) side open onto J3-N / J3-W |
| C6 | `metroNorth` — Metro North Ave | 732.8–852.8 | 120.00 | `street3w` → `street3` (u 20–50) → `avenue4` (u 70–120) | Straight east | Helix Tower (L3) to the north-east |
| C7 | `stationSouth` — Station Approach | 852.8–1,038.7 | 185.90 | `avenue4` | 90° R, R = 48 m, then 110.5 m south | Transit Hub (L2) across the Midtown block |
| C8 | `j4Thru` — **J4 via** | 1,038.7–1,069.7 | 31.00 | `avenue4` | Straight 31 m box | Both sides open: midtownBranch merges from the west, J4-E blocked on the east |
| C9 | `rampApproach` — Skyway Plaza & On-Ramp Sweeper | 1,069.7–1,200.1 | 130.46 | `avenue4` → `ramp2w` (lane drop at u 51) → `ramp2` | 20.5 m straight + 90° R, R = 70 m | — |
| C10 | `shutoRamp` — Shuto Skyway On-Ramp | 1,200.1–1,380.4 | 180.27 (3D) | `ramp2` → `highway3` | y 0 → 9 m, +6.5 %, crest R = 500 (unflagged, launch 109.5 m/s) | Parapets + retaining walls |
| C11 | `bayTunnel` — Megablock Bay Tunnel | 1,380.4–1,520.4 | 140.00 | `highway3` 13 m | y = 9, slab 1.2 m | `tunnels: [{ 10, 130 }]` (120 m covered) |
| C12 | `shinkaiOverpass` — Shinkai Overpass | 1,520.4–1,690.4 | 170.00 | `highway3` | y = 9, crosses Shinkai Blvd at (0, −40) with 7.8 m headroom | `soundwall`; visual piers at x = ±14, −56, −98 |
| C13 | `skywaySweeper` — West Bay Skyway Sweeper | 1,690.4–1,847.5 | 157.08 | `highway3` | 90° L, R = 100 m, y = 9 | `soundwall` |
| C14 | `harbourJump` — Harbour Viaduct Jump & Dock Straight | 1,847.5–2,198.0 | 350.50 (3D) | `highway3` → `hairpin4` (u 290–350) | y 9 → 10.52 → 0; crest R = 24 m flagged `jumps: [{ 30, 60 }]` | `noTrafficSpawn: [{ 20, 300 }]` |
| C15 | `pierHairpin` — Pier 7 Hairpin | 2,198.0–2,323.7 | 125.66 | `hairpin4` 19 m | 180° L, R = 40 m | Expo Dome (L5) on the peninsula behind the apex |
| C16 | `dockExit` — Kuroshio Dock Exit | 2,323.7–2,383.7 | 60.00 | `hairpin4` → `avenue4` | Straight north | — |
| C17 | `j5Turn` — **J5 via** | 2,383.7–2,416.6 | 32.99 | `avenue4` | First 45° of the 90° R, R = 42 m | Outer (left) side open onto J5-N |
| C18 | `waterfrontS` — Waterfront Promenade | 2,416.6–2,517.6 | 100.99 | `avenue4` | Last 45° of the R = 42 m right, then 68 m straight east | Seawall and open bay on the right |
| C19 | `j6Turn` — **J6 via** | 2,517.6–2,550.6 | 32.99 | `avenue4` | First 45° of the 90° L, R = 42 m | Outer (right) side open onto J6-E |
| C20 | `bayviewReturn` — Bayview Return | 2,550.6–2,649.6 | 98.99 | `avenue4` → `boulevard4` (last 40 m) | Last 45° of the R = 42 m left, then 66 m north | Closes onto `shinkaiBlvd` |

Districts: `edge.district` only knows `downtown`, `commercial`, `industrial` and `waterfront`, so the CONCEPT's "highway" chapter maps to `downtown` (ramp, tunnel, overpass, J4) and `industrial` (sweeper, jump).

### Registration & Start/Finish Grid Fit

- **Registry entry (`src/tracks/registry.ts`):** `{ id: 'c1-shinkai-bay', name: 'Shinkai Bay', build: () => new NetworkRoute(SHINKAI_BAY_TRACK), defaultLaps: 3, traffic: { allowed: false /* until T6 */ }, tags: ['city'] }`.
- **Start/Finish Street (`shinkaiBlvd`, `startS = 120 m`, one-way 4-lane — decided):** 310 m dead-straight `16.0 m` boulevard (`±8.0 m`, barriers `±8.4 m`). All six `gridSlot(k, 6, 120)` positions sit on `s = 76..106 m` at `lateral = ±4.5 m`, with **`2.80 m` clearance** between each car's `1.1 m` capsule side and the barrier face, **`+0.50 m` inside `AI.wallMargin`**, and **`0.0` curvature** for 76 m behind the last row and 190 m ahead to J1.

---

## 3. Junctions, Open Branch & Shortcut Policy

### Junction Catalogue

Positions are the patch centroids the compiler reports. Every blocked arm's barricade collider sits **2.5 m** past its mouth (`barricadeSetback`, the validator needs it inside the 3 m flank barriers); the arm's visual stub runs on behind it.

| ID | Name & centroid `(x, z)` | Type | Approaches (race via) | Treatment / blockers |
|---|---|---|---|---|
| **J1** | **Civic Cross** `(5.5, −140.5)` | Blocked 4-way | `shinkaiBlvd` end → (`civicTurn`) → `akibaWest` start | `J1-N` (roadworks, 15.8 m, origin `(0, −159.9)`), `J1-W` (bollards, origin `(−13.9, −146)`); 6 m kerb return between the two arms |
| **J2** | **Akiba Cross** `(212.3, −150.8)` | Open T6 fork | `akibaWest` end → (`j2Turn`) → `akibaNorth` start; `midtownBranch` start (east) | Fork connectors `akibaWest.fwd1/fwd2` → `midtownBranch` (straight, off-route); fork gantry + straight/left arrows |
| **J3** | **North Tech Cross** `(227.7, −314.4)` | Blocked 4-way | `akibaNorth` end → (`j3Turn`) → `metroNorth` start | `J3-N` (truck, origin `(222, −335.4)`), `J3-W` (bollards, origin `(206.6, −320)`); 8 m kerb return |
| **J4** | **Skyway Plaza** `(428, −146)` | Open T6 rejoin (4-way box) | `stationSouth` end → (`j4Thru`) → `rampApproach` start; `midtownBranch` end (west) | Right-turn merge connectors `midtownBranch.fwd1/fwd2` → `rampApproach` (R = 13.6 / 9.9 m); `J4-E` (roadworks, origin `(443.5, −146)`) |
| **J5** | **Harbour Gate** `(−147.9, 323.5)` | Blocked T | `dockExit` end → (`j5Turn`) → `waterfrontS` start | `J5-N` (port gate, origin `(−152, 300.1)`) |
| **J6** | **Bayview Turn** `(−15.5, 303.9)` | Blocked T | `waterfrontS` end → (`j6Turn`) → `bayviewReturn` start | `J6-E` (bollards, origin `(7.9, 308)`) |
| **D1** | **Monorail Viaduct** `(112, −146)` | Decorative overhead | Crosses `akibaWest`, piers ±12 m | `overheads[]`, `monorail` |
| **D2** | **Akiba Skybridge** `(222, −232)` | Decorative overhead | Crosses `akibaNorth`, piers ±13 m | `overheads[]`, `skybridge` |
| **D3** | **Civic Skytube** `(0, +18)` | Decorative overhead | Crosses `shinkaiBlvd`, piers ±14 m | `overheads[]`, `skytube` |

Hero landmarks (`landmarks[]`): Broadcast Spire `(−78, −190)`, Transit Hub `(325, −206)`, Helix Tower `(330, −380)`, Mega Gate `(108, −82)` (beside the tunnel: a landmark footprint may not sit on a deck), Expo Dome `(−192, 505)` on the Pier 7 peninsula. All are placed without a planner warning.

### Open Off-Route Branch (`midtownBranch`)

- **Geometry:** Leaves the J2 patch at `(236, 0, −146)` heading East and runs **176.5 m** straight along z = −146 (`street3w` → `street3` → `avenue4`) past the Akiba Transit Hub (L2) into the J4 box's west mouth at `(412.5, −146)`, where right-turn connectors merge it onto `rampApproach`. The driven path (fork connector 50 m + branch 176.5 m + merge arc 21.4 m) is **247.9 m**.
- **Shortcut tag:** `shortcut: { rejoinsAt: 'rampApproach' }`.
- **Validated:** the junction validator checks every connector end to the lane centre (0 mm) and the branch is reachable and returns to the race (Rule 6); deck headroom over the whole network is 7.8 m.
- **Traffic flow (T6):** unchanged from the proposal; the connectors exist for the forward lanes only. Oncoming-lane connectors are T6's to add.

### Shortcut Policy & Checkpoint Guard *(Decided: strict default, adaptable for G5 modes)*

- **Shortcut delta (`J2 → midtownBranch → J4`):** the branch path is **247.9 m** against **553.1 m** of race edges from `j2Turn` to `j4Thru`: **305.2 m (~6 s) shorter**, so the guard matters.
- **Default strict policy (`0010` + `race.ts`):** By default (`allowShortcuts: false`), `raceSystem` places ordered checkpoints at every `NetworkRoute` edge-occurrence join (`C1`–`C20` on [plan.svg](plan.svg)). Driving straight through J2 onto `midtownBranch` holds progress at **`C4` (start of `akibaNorth`)**; nothing after the rejoin at J4, including the Harbour Jump flight, moves it on. Verified headlessly in C1b (`test/shinkaiBay.test.ts`): a car that takes the branch and drives on round to the line gains no lap. C1b had to fix two leaks in `race.ts` for this: the branch projects onto `j2Turn`/`akibaNorth` (the nearest race ribbon), which used to confirm `C4`, and a later landing used to confirm every join up to `progress + flight distance`. A grounded join now needs the car on the road (projected lateral within the ribbon + 3 m), and a landing confirms only the joins between take-off and touchdown.
- **Adaptable hook for future modes (G5):** Because `midtownBranch` carries `shortcut: { rejoinsAt: 'rampApproach' }`, a future G5 mode or `RaceSetup` toggle (`allowShortcuts: true`) can permit tagged branches to advance skipped checkpoints (`C4`–`C8`) upon clean grounded rejoin at `rampApproach` — with zero race-logic edits in C1a itself.
- **Blocked side streets:** All seven side-street stubs (`J1-N/W`, `J3-N/W`, `J4-S`, `J5-N`, `J6-E`) (`J4-S` became `J4-E` in C1b) carry solid static barricade colliders (`WALL_GROUPS`) recessed `2.5 m` past the mouth, so racers physically cannot cut through out-of-bounds alleys.

---

## 4. Checks Against the Code

Every tight spot was re-verified against the current codebase constants and compiled through `NetworkRoute` + `routeValidator` via `scripts/plan-city-circuit.mjs`.

| Check | Circuit value | Code limit / reference | Source file & constant | Margin & status |
|---|---|---|---|---|
| **Closure & seam gaps** | `0.0000 mm` (2,649.6 m loop, all 6 junction mouths and lane connectors) | `≤ 1.000 mm` (`0.001 m`) | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** (exact analytic closure) |
| **Seam vertical step** | `0.0000 mm` | `≤ 1.000 mm` | `routeValidator.ts`: `MAX_SEAM_GAP` | **PASS** |
| **Overpass surface clearance** | `9.000 m` at `(0, -40)` | `≥ 5.0 m` | `routeValidator.ts`: `MIN_DECK_SURFACE_CLEARANCE` | **PASS** (`+4.0 m` margin) |
| **Overpass headroom** | `7.800 m` (`slabThickness = 1.2 m`) | `≥ 3.0 m` | `routeValidator.ts`: `MIN_DECK_HEADROOM` | **PASS** (`+4.8 m` margin; clears 1.2 m camera probe & 6 m gantries) |
| **Overpass pier setback** | Visual piers at `x = ±14 m` (`radius = 1.2 m`, inner face `±12.8 m`) | Street barriers at `±8.4 m` (+0.56 m outer shell = `±8.96 m`) | `shinkaiBlvd` profile + `trackMesh.ts` `BASE_W` | **PASS** (`3.84 m` behind outer barrier face; unreachable → visual only) |
| **Tightest 90° turn (J1, J2)** | `R = 36 m` (`street3` `±6.0 m` at J2; `avenue4` `±7.5 m` at J1) | `v_AI = √(42 × 36) = 38.9 m/s`; `tightExtra = 3.8 m`; look-ahead `L = 33.4 m`; pure-pursuit chord cut `c = 36 − √(36² − 16.7²) = 4.11 m`; inner `wallLimit = 5.3 m` (`street3`) / `6.8 m` (`avenue4`); non-fold `R > 7.9 m` | `aiConfig.ts`: `lateralGrip = 42`, `wallMargin = 3.0`, `tightCornerCurv = 0.012`, `tightCornerGain = 280`, `tightCornerMarginMax = 3.8`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1` | **PASS by race (C1b)** after widening the J2/J3 streets to `±7.0 m` (`street3w`): 3 seeds × 6 cars × 2 laps, 0 wall-touch steps, 0 resets. On `±6.0 m` the inside-corner margin (`tightExtra` 3.8 m) left two cars side by side less than `sideClearance` 3.5 m, and a pair level on `s` yielded to each other to a standstill (16 stuck resets on seed 991122) |
| **Hairpin (Pier 7)** | `R = 40 m`, 180° on `19.0 m` apron (`±9.5 m`) | Proven in `testTrackDef.ts` (`R = 40 m` on `20 m` width → **0 wall hits** across 3 seeds); `v_AI = 41.0 m/s`, `c = 3.96 m` vs `wallLimit = 8.8 m` | `testTrackDef.ts` (`R = 40`); `TUNING.md` (B3 AI results) | **PASS** (`+4.84 m` chord margin; matches proven fixture) |
| **Ramp approach & sweeper** | `R = 70 m` (`rampApproach`, `v_AI = 54.2 m/s`); `R = 100 m` (`skywaySweeper`, `v_AI = 64.8 m/s`) | Well above `R = 50 m` proven on `elevationTrackDef.ts` (`12 m` width, 0 wall hits) | `elevationTrackDef.ts`; `aiConfig.ts` | **PASS** |
| **Narrowest street width** | `12.0 m` (`±6.0 m`, `street3` & `ramp2`) | Proven on `elevationTrackDef.ts` (`deck = ±6.0 m`, 0 wall hits); normal AI corridor `±3.0 m` (`6.0 m > sideClearance 3.5 m`); traffic squeeze corridor `±4.0 m` (`8.0 m > 4.95 m`) | `aiConfig.ts`: `wallMargin = 3.0`, `sideClearance = 3.5`, `trafficTightWallMargin = 2.0`; `elevationTrackDef.ts` | **PASS** (traffic squeeze on 2-lane+oncoming re-verified in T4/T6) |
| **Steepest normal grade** | `+6.5%` (`shutoRamp`), `-9.0%` (`harbourJump` landing) | `< 15%` no-creep limit; `elevation` proven at `+7%` / `±10%`; `+6.5%` adds `1.04 m/s²` drag vs `34 m/s²` accel | `0011 §4`; `carConfig.ts`: `CAR.gradeFactor = 1`, `gravity = 16`; `cars.ts`: `accel = 34` | **PASS** |
| **Highway crest (non-launching)** | `shutoRamp` crest `R = 500 m` → `v_launch = 109.54 m/s` | Must exceed default nitro (`94.5 m/s`) and `test-fast` nitro (`108.0 m/s`) | `0011 §3` (`a_L = 24 m/s²`); `cars.ts` | **PASS** (`+15.0 m/s` over default nitro, `+1.5 m/s` over `test-fast` nitro) |
| **Jump crest & landing zone** | `harbourJump` crest `R = 24 m` (`v_launch = 24.0 m/s`, `flaggedJump = true`); `350.5 m` edge (`304.5 m` past crest) | `40 m/s`: air `0.80 s`, lands `d = 78.0 m` (`272.0 m` rem); `65 m/s`: air `1.35 s`, lands `d = 133.8 m` (`216.3 m` rem); `94.5 m/s` nitro: air `1.72 s`, lands `d = 208.2 m` (`141.8 m` rem); `108 m/s` nitro: air `1.81 s`, lands `d = 241.3 m` (`108.7 m` rem). All `< 3.0 s` fall guard and all land well BEFORE checkpoint `C15` (start of `pierHairpin`, `d = 350 m`) | `0011 §7`; `race.ts` lines 322–334; `cars.ts` (`brake = 55 m/s²`: braking `94.5 → 41 m/s` takes `65.9 m` vs `141.8 m` available) | **PASS** (`+75.9 m` full-nitro braking margin before Pier 7 Hairpin; never overshoots `C15`; exact AI landing/braking confirmed in C1b) |
| **Starting grid fit** | `s = 76..106 m`, `lat = ±4.5 m` on `16.0 m` straight (`±8.0 m`, barriers `±8.4 m`) | Capsule edge at `±5.6 m` → **`2.80 m`** to barrier; `+0.50 m` inside `AI.wallMargin`; curvature `0.000` | `grid.ts`: `gridSlot`; `carBody.ts`: `CAR_HALF_WIDTH = 1.1`; `aiConfig.ts`: `wallMargin = 3.0` | **PASS** |
| **Shortcut delta (`midtownBranch`)** | `247.9 m` branch path vs `553.1 m` of race edges | Branch must remain shorter than skipped path so shortcut guard is exercised | `scripts/plan-city-circuit.mjs` | **PASS** (`305.2 m` shorter; guard verified by `test/shinkaiBay.test.ts`) |

*Driving-only limits confirmed in C1b (see the J1/J2 row and [ROADMAP](../../ROADMAP.md)): every car lands the Harbour Jump on `harbourJump` and brakes for Pier 7 cleanly on all three seeds.* Original note: Multi-car pack behaviour entering J2 (`R = 36 m` on `12 m` width) and high-speed AI braking into Pier 7 Hairpin after a full-speed Harbour Jump landing must be verified in the seeded 6-AI race suite (`seeds 1234, 42, 991122`). Safe tuning levers if needed during C1b: widening `akibaNorth`'s initial 56 m arc to `±7.0 m` (zero layout change) or easing `R_AKIBA` from `36 m` to `40 m`.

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
