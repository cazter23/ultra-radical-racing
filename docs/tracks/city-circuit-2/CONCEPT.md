# City Circuit 2 Concept — Kurogane Ridge & Viaduct (`c2-kurogane-ridge`)

> **Status:** Locked specification (2026-12-13). Implementation is gated into two milestones (Milestone 1: dual-branch split engine + planner + greybox telemetry gate; Milestone 2: `kurogane-ridge` art pass + High/Low visual review), sequenced *after* backporting the Shinkai Bay readability and timing fixes.
>
> **Aesthetic Direction:** **NFS Heat × 2F2F × 2045 Futurism** — coastal neon touge & expressway viaducts, wet reflective basalt/asphalt, illuminated rock-cut cliff galleries, illuminated cable-stayed suspension span, and a monumental Coastal Observatory Spire. Flagship look: **Night** (`defaultLook: 'night'`, `biome: 'coastal'`), verified across `night`, `dusk`, `goldenHour`, and `daylight` on both `gfx=high` and `gfx=low`.

---

## 1. Core Thesis & Lessons Carried from Shinkai Bay

> **Thesis:** *Kurogane Ridge should feel fast through narrow straightaways and vertical drops, passable through flared braking aprons and an official dual-branch split, and readable at 250+ km/h on a cold Lap 1 without memorizing a single blind turn.*

Every layout, width, signage, and timing choice maps directly to the 8 design rules derived from Shinkai Bay (`c1-shinkai-bay`):

| # | Rule from Shinkai Bay | Concrete Enforcement in Kurogane Ridge |
|---|---|---|
| **1** | **Honest forks, zero dead traps** | The Ridge Expressway fork (`S3`) is a **true dual-branch legal split** (`legalSplits[]`). Both `ridgeUpper` (short inner bank) and `ridgeLower` (wide outer slip) advance canonical lap progress, confirm checkpoints, allow `R` resets, and are driven by AI rivals. Zero open off-route branches silently stall a lap. |
| **2** | **Telegraph blind corners on the wall itself** | Every head-on T-wall/barrier mounts bold directional glowing LED chevrons (`>>>` / `<<<`), paired with roadside `150 m` and `75 m` braking distance boards ahead of every turn with `R <= 50 m`. Overhead gantries use junction-specific honest copy and steel-truss / corrugated backs (no black bars, no reused district names). |
| **3** | **Narrow straights for speed, wide corners for passes** | High-speed straights, cliff galleries, and bridge decks stay tight (`12.0–13.0 m`) for intense optical flow, then flare `25–30 m` ahead of major braking zones into `17.0–19.0 m` corner aprons (`>= 4` car widths) so two-wide passes survive without AI yield stalls. |
| **4** | **Alternate pressure and release** | Three escalating waves alternate enclosed high-speed confinement (climbing viaduct, cliff rock-cut gallery, cable-stayed span) with open coastal sightline valves (ridge overview, bay landing turn, open coastal promenade). |
| **5** | **Make jumps create a genuine braking gamble** | `bridgeJump` launches off the suspension span (`R = 22 m` crest) straight toward the **95 m Coastal Observatory Spire** behind the landing corner. Boosted landings (`~120 m` flight) leave `~95–110 m` before the flared `R = 32 m` coastal turn — forcing an active "boost-crest-and-drift" vs "land-clean-and-boost-exit" dilemma. |
| **6** | **Reward handbrake drift in at least two distinct corners** | The terraced Switchback Pair (`S4`: `R = 26 m` left, then `R = 30 m` right after a short `-4.5%` chute) sits immediately below the fast Ridge split so deliberate `Shift` drift rotation genuinely beats pure full-grip cornering on exit. |
| **7** | **Balance acceleration vs top speed across sectors** | Fast runs (`S1–S3` ridge blast, `S5` suspension span) and heavy low-speed exits (`< 120 km/h` switchback pair `S4` + coastal braking turn `S5b`) are interleaved across the lap so `Kanjo R` / `Breaker GT` / `Strada EVO` and `Vector S` / `Solstice LM` trade fastest sectors. |
| **8** | **Tie hero motion & district identity to competitive pace** | No cosmetic double-yellow oncoming paint when traffic runs forward-only: **all decks are one-way multi-lane** (`traffic.allowed = true`). Hero transit (`Ridge Coastal Express` at `t ~ 19–22 s`, illuminated bay ferries/drones at `t ~ 34–38 s`) is timed to competitive `~46–50 s` laps. |

---

## 2. Geometry Rules, Constraints & Target Metrics

- **Route length:** `~2,780–2,860 m` (target competitive lap `46–50 s`, 3-lap race `~2:25–2:35`).
- **Elevation range:** `y = 0.0 m` (Causeway / Coastal Promenade) to `y = +16.0 m` (Ridge Expressway), with exact `<= 1 mm` closed vertical profiles at every seam (`MAX_SEAM_GAP = 0.001 m`).
- **Engine invariants:**
  - `bank = 0` on all profiles (`routeValidator.ts` rejects non-zero bank).
  - Every non-jump crest keeps vertical curve radius `R >= 500 m` so top boosted car (`Solstice LM` at `102.7 m/s` cap) stays glued to the road without accidental airtime.
  - Only `bridgeJump` is flagged `jumps[]`, paired with `noTrafficSpawn[]` over its crest, flight, and landing braking apron.
  - All profiles share persistent forward lane ids (`fwd1`, `fwd2`) so civilian traffic lane chains carry seamlessly across every seam and width taper.
  - All decks are one-way (`direction: 1`) so lane paint cleanly matches live traffic flow.

---

## 3. Section-by-Section Layout (Driving Order)

| Sector | Approx. `s` | Width Profile | Plan & Corner Geometry | Elevation `y` | Player Decision, Sightlines & Class Role |
|---|---:|---|---|---|---|
| **S0. Kurogane Causeway** *(Start/Finish)* | `0–310 m` (`startS = 120`) | `boulevard4` (`16.0 m`, 4-lane one-way) → `15.0 m` taper | Dead-straight causeway (`maxCurvature = 0` across `-80..+190 m` around grid) | `0.0 m` | Clean 2-wide launch & pack sort (`2.8 m` min barrier clearance); crew pit bays & causeway neon pylons framing the climbing ridge ahead. |
| **S1. Viaduct Climb** | `310–540 m` | `15.0 m` → `12.5 m` taper | Climbing left sweeper `R = 110 m` (`~6.5%` grade, `R = 550 m` smooth crest transition) | `0 → +14.0 m` | Choose inside slipstream or wide carried momentum climbing out of the bay toward the illuminated cliff portal. |
| **S2. Cliff Gallery & Colonnade Chicane** | `540–890 m` | Tight `12.5 m` rock-cut canyon flaring over `30 m` to `16.0 m` apron | Straight colonnade gallery + fast right-left chicane (`R = 65 m` → `R = 55 m`) | `+14.0 m` | Close overhead rock/concrete ribs + open sea colonnade pillars create high optical speed; feather throttle or quick-tap drift to nail the left exit onto the Ridge. *(Favours `Shinkai RS`, `Solstice LM`.)* |
| **S3. Ridge Expressway & Official Split Fork** | `890–1,380 m` | `13.0 m` sprint flaring to `18.0 m`; **Dual Split:** Left `ridgeUpper` (`9.5 m`) vs Right `ridgeLower` (`12.0 m`), merging into `18.0 m` apron | Official 2-way split (`~230 m` split span) around central rail/observatory pier | `+14 → +16.0 m` | **Signature Passing Zone:** `ridgeUpper` offers a tight, shorter-arc inner line with high near-miss nitro charge; `ridgeLower` offers a wider `2-lane` outer slip road for two-wide late braking. Rejoin merges cleanly into the wide `18 m` switchback entry. |
| **S4. Terraced Switchback Pair** | `1,380–1,800 m` | `18.0–19.0 m` flared aprons, `14.0 m` short chute | Heavy braking from `250+ km/h` into Switchback 1 (`R = 26 m`, `160°` left) → `60 m` chute → Switchback 2 (`R = 30 m`, `150°` right), with `150 m / 75 m` boards & wall chevrons | `+16 → +10.0 m` (`-4.5%` terraced descent) | **True Drift-Beats-Grip Corners (`< 120 km/h` exits):** Wide flared entry accepts side-by-side dive-bombs, then tight apexes reward `Shift` handbrake rotation + early throttle launch. *(`Breaker GT`, `Kanjo R`, `Strada EVO` recover `1–2 s` here.)* |
| **S5. Kurogane Span & Drop Jump** | `1,800–2,290 m` | `12.0 m` narrow suspension span flaring to `18.0 m` landing apron | `240 m` cable-stayed straight bridge → `bridgeJump` crest (`R = 22 m`, `y: +10 → +12 → 0 m`) → `~95–110 m` boosted runout into flared `R = 32 m` coastal right turn | `+10 → +12 → 0.0 m` | **Signature Climax:** Twin bridge pylons & close suspender cables funnel speed toward the crest; tipping over the lip frames the **95 m Coastal Observatory Spire** directly behind the landing turn. Players choose between boosting the jump (big air + aggressive landing drift) or banking boost for the coastal exit. |
| **S6. Coastal Promenade & Finish Drag** | `2,290–2,820 m` | `16.0 m` open seawall deck → `16.0 m` `boulevard4` return | Increasing-radius `R = 65 → 120 m` seawall sweep onto `S0` straight | `0.0 m` | Open coastal vista release valve after the cliff/bridge pressure; packs re-compress for a flat-out slipstream/nitro drag to the finish gantry. |

---

## 4. Technical Architecture: Dual-Branch Legal Splits

Designed as a reusable `NetworkRoute` feature (zero change to `FlatRoute`, `flatGolden.json`, or non-split circuits like `c1-shinkai-bay`):

1. **Definition (`src/track/route.ts` & `src/track/routeValidator.ts`):**
   - Optional `legalSplits?: readonly LegalSplitDefinition[]` on `NetworkRouteDefinition`:
     `{ id, splitJunctionId, rejoinJunctionId, mainEdgeIds, branchEdgeIds }`.
   - `route[]` stays the canonical primary loop (`length`, `sampleAt`, default grid/start stay unchanged).
   - `routeValidator.ts` validates split/rejoin junction matching, seam continuity (`<= 1 mm`), vertical clearance (`>= 5 m` surface / `>= 3 m` headroom), and ensures branch edges generate full road ground meshes and 4 m Rapier wall colliders.
2. **Projection & Canonical Progress (`src/track/NetworkRoute.ts`):**
   - When `legalSplits.length > 0`, precompute arc-length mapping `[0, branchTotalLen] -> [mainStartS, mainEndS]`.
   - `project()` projects any car on a legal branch edge onto its physical ribbon (`lateral`, `tx`, `tz`, `surfaceY`, `hint.edgeId = branchEdgeId`) while emitting normalized canonical `s` in `[mainStartS, mainEndS]` so live standings, gap intervals, wrong-way heading, and ground contact stay continuous.
3. **Checkpoints & Resets (`src/game/systems/race.ts`, `src/game/resetSpot.ts`):**
   - `race.ts` recognizes legal-split branch edges as valid `onOwnRibbon()` ground and auto-confirms split-internal checkpoints when exiting cleanly via the rejoin junction (while keeping Shinkai's off-route `midtownBranch` strict-checkpoint behaviour untouched).
   - `resetSpot.ts` respawns cars cleanly on their current legal branch centreline (`branchEdgeId`) rather than warping into a central divider pier.
4. **AI Branch Selection (`src/ai/AIDriver.ts`):**
   - `~100 m` ahead of a split junction, each rival deterministically picks `main` vs `branch` using its seeded Mulberry32 state, archetype (`+1` charger prefers wider slip vs `-1` corner specialist prefers shorter inside bank), and blocking traffic ahead, tracking `sampleBranchAt()` through the fork. Reset cleanly in `AIDriver.reset()`.
5. **UI & Minimap (`src/ui/circuit.ts`, `src/game/systems/raceHud.ts`):**
   - Draw legal split branch arcs as a sleek secondary loop on both the loading telemetry SVG (`outline()` preserves `10..290` bounds) and the live in-race minimap.

---

## 5. Aesthetic, Visual Kit & Competitive Transit Timing

- **Decorator (`cityDecorator: 'kurogane-ridge'`, visual-only, zero colliders, batched draw calls):**
  - **Terraced Hillside Retaining Walls:** Stepped dark coastal basalt/concrete retaining terraces beneath viaduct curves (`S1`, `S4`) so elevated bends sit solidly on coastal mountain terrain rather than floating over empty `y = 0` ground.
  - **Cliff Gallery Colonnade:** Rock-cut overhang slab, sequential concrete portal ribs every `12 m`, and cyan/amber night strip fixtures that strobe past the chase camera and reflect across the wet night road.
  - **Kurogane Cable-Stayed Bridge:** Twin illuminated A-frame pylons, rhythmic closely-spaced suspender cables, and glowing deck-edge light rails over the bay channel.
  - **Hero Sightline Landmarks:** **95 m Coastal Observatory Spire** behind `S5b` landing turn (readable in both `gfx=high` and `gfx=low` from the moment the car crests `bridgeJump`), coastal wind turbines / harbour beacons, and glowing seawall promenade coping.
  - **Competitive-Paced Moving Transit:**
    - *Ridge Coastal Express* on a hillside viaduct visible across `S2/S3` at `t ~ 19–22 s` on Lap 1.
    - *Kurogane Bay Ferries / Harbour Drones* sweeping under the suspension bridge & promenade across `t ~ 34–38 s`.
- **Roster Balance Targets (3-Lap Telemetry, `seed=1234` & second seed):**
  - Test all 6 classes (`shinkai-rs`, `kanjo-r`, `breaker-gt`, `strada-evo`, `vector-s`, `solstice-lm`).
  - Gate requires: **>= 2 distinct car classes trade fastest sectors**, `1st–5th` pack spread stays `20–90 m` without `14 m` bottlenecks, switchback drift beats full grip, boosted jump creates real braking pressure, and both split branches finish within `< 0.5 s` pace delta.

---

## 6. Two-Milestone Gated Delivery Plan & Checklist

### Milestone 1 — Dual-Branch Split Engine, Paper Validator & Untextured Greybox Gate
1. Implement `legalSplits` across `route.ts`, `routeValidator.ts`, `NetworkRoute.ts`, `race.ts`, `AIDriver.ts`, `resetSpot.ts`, plus dedicated unit/sim tests (`test/legalSplits.test.ts`).
2. Author `scripts/plan-course-2.mjs` + generate `docs/tracks/city-circuit-2/plan.svg`; verify closure (`<= 1 mm`), clearances (`>= 5 m` / `>= 3 m`), crests (`R >= 500 m` except `bridgeJump`), and ballistic jump runout.
3. Build `src/track/kuroganeRidgeDef.ts` in **untextured greybox** (`c2-kurogane-ridge` in `src/tracks/registry.ts`).
4. **Greybox Telemetry & Sightline Gate (STOP & TUNE BEFORE ART):**
   - Solo Lap 1 (`gfx=low` / greybox, no rivals, zero debug overlays): verify every blind crest/turn reads clearly from chevrons, `150 m / 75 m` boards, and the temporary/proxy Observatory Spire.
   - Verify **drift beats grip** on `S4` switchbacks (`R = 26 m / 30 m`) and **boost-over-jump** forces active late braking into `S5b`.
   - Verify both `ridgeUpper` and `ridgeLower` legal split lines count laps cleanly, support `R` resets, and produce `< 0.5 s` sector balance.
   - Verify 6-car pack races across 2 seeds show sector trading across classes and clean forward traffic flow (`traffic: { allowed: true }`).
   - Run `npm run build`, `npm run test:full`, and `node scripts/parity.mjs`.

### Milestone 2 — `kurogane-ridge` Art Pass, Poster & High/Low Sign-Off
5. Author `src/render/kuroganeKit.ts` + district styling (terraced hillside walls, cliff gallery colonnade, cable-stayed span, Observatory Spire, coastal bay water, competitive-timed transit).
6. Capture fresh 1080p night loading poster (`public/circuits/kurogane-ridge.webp`).
7. Inspect continuous Lap 1 on `?track=c2-kurogane-ridge&gfx=high&mute`, `?gfx=low&mute`, plus `dusk` / `daylight` spot checks, `F` FX toggle, and `R` reset checks.
8. Update `docs/ROADMAP.md` and `docs/ARCHITECTURE.md` cleanly.

---

## 7. Next Human Playtest Script (Post-Greybox)

Launch with `?mute&track=c2-kurogane-ridge&seed=1234` (~6 minutes):
1. **Cold Solo Lap 1:** Note any corner where you hesitate or misjudge braking despite `150 m / 75 m` boards and T-wall chevrons.
2. **Split Fork A/B:** Take `ridgeUpper` (left) on Lap 1 and `ridgeLower` (right) on Lap 2; confirm `WRONG WAY` never fires and pack battles feel viable on both lines.
3. **Jump & Switchback Feel (`breaker-gt` vs `vector-s`):** Boost across the Kurogane Span crest into `S5b` and flick `Shift`-drifts through the `S4` Switchback Pair; check whether drifting clearly beats gripping tight corners and whether both cars feel competitive over 3 laps.
