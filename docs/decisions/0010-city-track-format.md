# 0010: City track format

- **Status:** accepted, with five amendments (four from review, one from C1a) (marked **Amended** below)
- **Date:** 2026-12-06

## In short

- The city is a **network of roads**: edges for streets, ramps and highways, joined at junctions. A **race route** is one closed path through it.
- The race, the AI and the lap logic keep using the same queries as today (`s`, `length`, `sampleAt`, `curvatureAt`, `project`), just answered by the route.
- Each point on a road knows its height, its left and right width, its lanes and directions, and whether there's a barrier on each side.
- At overpasses, a car is matched to the road it was on last, and is checked against that road's height. It is never snapped to the deck above or below.
- Barriers and the road surface are built once, as data, and used for both the visuals and the physics.
- Traffic (Phase 4) follows lanes along the network and picks a legal turn at each junction.
- Rollout keeps the game working throughout:
  - B2: today's loop moves onto the new interface, identical behaviour
  - B3: a flat test route with varying width
  - then elevation (with its own decision note), then the city

## The choice

**Author a road graph and select a closed race route through it.** A road edge owns one physical stretch of pavement. A route is an ordered list of oriented edge traversals, including the turns through junctions. A rival can ask “where is my target 25 m ahead?” even when traffic at the same junction can turn onto a different street. A highway crossing a boulevard at another height shares no junction with it. An on-ramp has an explicit connection.

| Design pressure | One closed route with scenic side streets | Road graph with a race route |
|---|---|---|
| Phase 4 traffic | Lane centres suffice for an oncoming car travelling the circuit. A civilian turning off it needs a second path and a rule for where the two meet. | Directed lanes and permitted turns give a civilian a continuous path from street to ramp to highway. Racers share the pavement. |
| Stacked roads | A climbing loop can cross itself. Projection still needs height and progress history. A visible ramp only works as a through road if it belongs to the loop. | Independent edges can overlap in plan. Only authored links permit transfers. Projection still needs height when locating a car on either deck. |
| Authoring cost | Cheapest first circuit. One spline, one seam, scenery placed by eye. Adding driveable branches later means revisiting walls, markings and path ownership. | More work at each working junction. Reusable road profiles and a one-edge loop keep the first stages small. Each physical road is meshed once, even if several paths use it. |
| AI and tests | Fits current pursuit, grid and lap tests directly. | The route supplies the same wrapped queries. Extra tests cover joins, lane links and repeated visits to an edge. Rival AI needs no graph search. |

The one-loop design would be a good fit if every vehicle stayed on the circuit. The first traffic turn at an open junction would introduce a second, independently authored description of the same pavement. Sharing that geometry and connectivity justifies the graph for the [city and traffic phases](../ROADMAP.md).

## What reads the loop today

`Track` samples a closed centripetal Catmull–Rom curve through `TRACK_POINTS`. It takes 1,600 equally spaced samples, omits the duplicate endpoint and stores `px/pz/tx/tz` and smoothed signed `curvature` in Float32 arrays. `n` is the sample count, `ds = length / n`, and `halfWidth` is 13 m. The right vector in XZ is `(-tz, tx)`. Positive `lateral` and positive curvature both mean right. [Track](../../src/track/Track.ts) · [Defaults](../../src/track/trackConfig.ts)

| Reader | Dependency today | City contract |
|---|---|---|
| Car placement and progress | `placeAt(s, lateral)` calls `sampleAt(s, out)`, offsets its `x/z` along the right vector and takes heading from `atan2(tx,tz)`. It calls `project(x,z,-1,out)` after teleport. Each physics step projects again with the last `index`. The result is `{index,s,lateral,tx,tz}`. `car.s` reads that within-lap distance. | Keep route placement, signed offset, heading and distance. Add surface height and a hint that identifies the route occurrence and segment. Spawn and recovery know their intended route location. |
| Rival AI | `s` and `length` give the wrap-aware gap to another car. `proj.lateral` locates a blocker. `halfWidth - 3` bounds avoidance and lane wander. `sampleAt(s + lookAhead)` gives `x/z/tx/tz` for the pursuit target. The maximum absolute `curvatureAt` ahead sets braking speed. A stuck car calls `placeAt(s,lane)`. | Keep pursuit, route distance and signed bend curvature. Bound lateral targets by the widths at the target as well as the car. Compare progress for blockers on a shared path and check for traffic on the same physical road ahead. |
| Physics walls and car footprint | `trackWalls.wallLine = halfWidth + 0.4`. `wallMesh` reads `n, px, pz, tx, tz` and closes the last segment onto the first. `PhysicsWorld` installs both side meshes. Rapier contact supplies the wall-response normal. `carBody.wallLimit` subtracts the 1.1 m capsule radius from the wall line. | Build a collider per continuous barrier run using its sampled inner face. Keep the capsule clearance and contact-based response. |
| Proximity and nitro | `wallGap = wallLimit(track) - abs(proj.lateral)`. `senseCars` supplies that gap and time since wall contact to continuous per-step nitro fill. Car near-misses use XZ centre distance and relative XZ velocity, skipping touching pairs. Drift fill and nitro drain have no track query. | Measure clearance to actual nearby barrier faces on this road, including ends. A missing barrier contributes infinite clearance. Use physical 3D proximity and surface context so cars passing on different decks earn no fill. Keep fixed-step fill and transition events. |
| Speed lines | On respawn, `project(x,z,player.proj.index,out)` locates a streak. `lateral, tx, tz` pull it inside `halfWidth - 0.6`. Its height is absolute. | Use the player's road hint, local widths and surface-relative height. Preserve the F switch. |
| Environment | Averages `px/pz` over `n` for the sky and floor centre. Tower placement calls unhinted `nearestIndex(x,z)` and rejects centres within `halfWidth + 45` of that sample. The floor is scenery. | Use network bounds and an XZ footprint query across all physical roads for building placement. Driving projection serves a different question. |
| Track mesh | Ribbons, tubes and posts read `n, px/pz/tx/tz` and wrap their indices. UVs, dash and post spacing use `ds`. Road edges, lane stripes at `±halfWidth/3`, walls, arches and checker width assume symmetry. Arches use `length`, `TRACK.archSpacing` and `sampleAt`; the start stripe uses `TRACK.startS`. Wall visuals use `TRACK.wallHeight`. | Iterate physical edge sections and junction pavement. Build markings from lane profiles, walls from barrier runs, and route furniture from local sections at route distances. |
| Starting grid | `gridSlot` produces unwrapped `s` behind `TRACK.startS` and lateral offsets of ±4.5 m. `Game` and test setups call `wrapS(slot.s)` then `placeAt`. Rivals' preferred offsets are scaled grid offsets. | Keep wrapped route placement. Select slots that fit the start street and capsule clearance when authoring a narrower grid. |

Keep `length`, `wrapS`, `sampleAt`, `curvatureAt` and route `s` on the closed route. Individual open edges have bounded distances. Today `nearestIndex` tries ±40 wrapped samples about an integer hint, then searches globally if the best local distance reaches three half-widths. `project` selects an adjacent segment, interpolates its tangent and computes signed lateral offset. Keep that exact path for the legacy loop. In the city, raw arrays, `ds`, `n`, `wrapIndex` and sample indices belong to the sampler. A single `halfWidth` or XZ nearest index cannot identify a city cross-section.

## Cross-section and route queries

Interface sketch, with metres for distances and radians for angles. A physical edge has a canonical from-to direction. Its local distance `u` increases in that direction. Route `s` measures 3D centreline arc length from the route origin. A route occurrence maps its interval of `s` onto an edge's `u` in either direction.

```ts
type Lane = { id: string, centre: number, direction: 1 | -1 }
type Barrier = { offset: number, height: number, thickness: number }
type Section = {
  position: Vec3, tangent: Vec3, right: Vec3, up: Vec3
  leftWidth: number, rightWidth: number, bank: number
  lanes: readonly Lane[]                  // lane count = lanes.length
  leftBarrier: Barrier | null, rightBarrier: Barrier | null
}
type Hint = { occurrence: number, edgeId: string, segment: number }
type Projection = {
  hint: Hint, s: number, u: number, lateral: number, surfaceY: number
}
interface RaceRoute {
  length: number
  wrapS(s: number): number
  sampleAt(s: number, out: Section): Section
  curvatureAt(s: number): number
  project(x: number, y: number, z: number, hint?: Hint): Projection | undefined
}
```

Widths are positive distances to the left and right road edges. Lane centres and barrier inner-face offsets are signed along `right`. For a level road heading +Z, right points toward −X. For a grade, derive horizontal right from the normalized XZ heading, then rotate the cross-section about the 3D tangent by the bank angle (positive raises the right edge). A lateral point is `position + right * lateral`. Start with zero bank. The pursuit controller still uses horizontal heading and signed plan-view bend curvature, so a straight crest alone cannot command corner braking.

A reverse traversal swaps left and right, flips tangent and right, and reverses signs for lateral offsets, bank, curvature and lane directions. Lane IDs identify the same physical lanes in either view. Interpolate widths, grade, bank and persistent lane centres between profile keys. Lane counts, directions and barrier presence change at explicit boundaries. Put a section vertex at each boundary so a gap or merge begins at the same metre in the mesh, collider and driver data.

## Authoring a street and a turn

Hand-place named nodes and 3D curve controls in a TypeScript data definition. Use straight sections and tangent-controlled bends for city corners, and long grade transitions for ramps. A profile supplies widths and directed lanes. Place overrides by edge distance. The compiler samples these definitions for both rendering and physics. This example is one excerpt from a circuit, in canonical edge coordinates.

```text
profiles.market = { leftWidth: 5.25, rightWidth: 5.25,
  lanes: [(west, -3.5, -1), (east1, 0, +1), (east2, +3.5, +1)], bank: 0 }
edges.market = { from: square, to: junctionEntry, profile: market,
  controlsXYZ: [(0,0,0), (0,0,40), (0,0,80)],
  barriers: { left: rail, right: [rail until u=64, open to end] } }
junction.turn = { from: market.east2, via: rightTurnCurve, to: ramp.up }
junction.straight = { from: market.east2, via: straightCurve, to: boulevard.outer }
edges.ramp = { from: rampMouth, to: highwayMerge, profile: oneWayRamp,
  controlsXYZ: [(-12,0,92), (-45,1,92), (-115,7,96)] }
raceRoute = [market forward, rightTurnCurve forward, ramp forward, …back to square]
```

Junction curves are short connecting edges with actual length. Their lane links specify legal incoming and outgoing lanes. Their shared paved area has one surface bounded by the approach mouths, with matched endpoint heights and tangents. A crossing visible in XZ creates a junction only when the author supplies one.

The current loop maps to one periodic edge, one forward traversal and the original `TRACK_POINTS` in their original order at Y = 0. Its symmetric widths are 13 m. Three forward lane centres at −2/3, 0 and +2/3 of the half-width describe today's painted thirds. The rivals keep their existing free offsets. Both barriers run through the seam at offsets ±13.4 m. The route origin stays at sample zero and the grid uses the start line at `s = 130`.

## Projection at an overpass

1. Start with the last valid occurrence and segment. Search a distance window on that edge and its permitted continuations. At a junction a racer follows the next route occurrence and a civilian follows its selected lane link. A crossing with no link supplies no local candidate.
2. For each candidate segment, find the closest point on its 3D road ribbon. Evaluate the lateral offset and surface height there, allowing for width and bank. Compare the car's support height (body centre minus its contact clearance) with that surface. Reject candidates beyond a vertical capture tolerance smaller than half the minimum deck separation. Among plausible candidates prefer continuous progress, then geometric distance, with stable ID/order for ties.
3. After a teleport or a lost hint, search nearby segment bounds in 3D with the same height test. A known spawn seeds the exact edge and occurrence. An ambiguous or airborne car can return no match. Retain its last confirmed progress until it reacquires a surface. A racer physically on an off-route street can have a network location while its lap progress stays at the last confirmed occurrence.

An acceptance case is a bridge at Y = 8 directly above a street at Y = 0. Drive under it, drive across it, reset on each deck and supply a stale hint from the opposite deck. Each supported car should resolve to its own deck in all four cases. A car halfway between decks should gain no checkpoint. A connected ramp should advance normally across its merge and a valid final-to-first transition should wrap once.

## Physics owns the surface

Derive per-side 3D polylines from successive barrier inner faces. Split at gaps, cap exposed ends and join compatible runs through edge boundaries. Close a run only when its endpoints actually meet. Use one thick, consistently wound static trimesh per run with Rapier's internal-edge fix, preserving the scrape behaviour established in [0009](0009-rapier-car-bodies.md). Render the barrier from the same inner face. The legacy collider extends 2 m above and below Y = 0 and 3 m outward, independently of the 1.2 m visible wall.

For elevation, triangulate the road ribbon and junction patches once with shared seam vertices. Use the same paved surface for a static ground collider and the visible road. Keep ground and barrier collider identities distinct so landing does not trigger a wall glance or a near-miss fill. Each deck can support a car independently. Open pavement at a junction remains solid ground through the wall gap.

Unlock body **Y translation**, enable downward world gravity and restore the body's gravity scale. Keep arcade yaw under handling control. While grounded, drive along the support plane and preserve the solver's normal velocity. In the air, preserve vertical momentum and let gravity act. Both velocity writes in the fixed step currently force Y to zero and must change together. Read back body Y and vertical velocity after the shared Rapier step, interpolate `prevY` for visuals and camera, and place a reset capsule at its supported height above the selected surface. Ground contact, grade transitions and visual pitch need a driving check before city construction. This extends the arcade controller chosen in [0003](0003-rapier-for-crashes.md) and keeps the single 120 Hz world step from [0009](0009-rapier-car-bodies.md).

## Traffic in Phase 4

A civilian stores its edge, lane ID, direction and local distance. It samples the lane centre ahead, advancing or decreasing `u` according to direction, and emits the existing `DriveInput`. At the exit it chooses from that lane's legal connectors, follows the turn and acquires the destination lane. The straight and right-turn choices in the example can therefore serve different cars at the same junction. One-way traffic uses the same lookup as oncoming traffic. Lane occupancy and shared connector paths give a driver a way to find the next car even when their edge IDs differ. Yield rules and traffic density belong to the traffic system.

## Migration and acceptance

1. **B2, after review — flat compatibility.** Add the Node-safe edge/profile/route types, a one-edge adapter for the current definition, and access to sampled sections and continuous side barriers. Expose route queries through the existing `Track` entry points and reusable outputs. Keep the flat 2D projection overload and numeric hint. Supply the new height and profile fields with legacy defaults. Retain the existing Float32 writes, curve sampling, interpolation order, nine-sample curvature smoothing, hint search/tie order and wrap arithmetic. Keep legacy array and scalar accessors for existing callers, including the open-ground harness that overrides `halfWidth`. Derive the legacy section widths from that value. Preserve collider vertex/index buffers and insertion order, grid slots and painted markings. **Amended:** B2 also moves every width-dependent consumer in the table onto section data: wall lines and colliders, `wallLimit`/`wallGap`, AI lateral bounds, speed-line placement, tower placement and the road mesh. On the legacy loop every section has the same 13 m widths, so the parity check below proves each move exact. B3 has no such check, which is why the moves belong here. Leave multi-edge joins, 3D searches, gravity and traffic to the stages below.
2. **Prove B2 parity before changing geometry.** Compare against the parent revision on the same runtime and seed. Require exact sample arrays, query outputs (including seams, hints and off-road points), wall buffers and per-step car state, contacts, nitro and events in the seeded six-car run. Keep existing handling and AI thresholds. Run the build and tests and drive the original loop with `?autopilot&mute`.
3. **B3 — a second, flat test route.** Keep the old loop selectable. The consumers already read section data after B2, so B3 exercises them with widths that vary: a narrow section, a wide sweeper, a hairpin, a chicane, and one side of a street tapering between three and four lanes. Check grid fit on the start street. Test both sides of the taper, collider/mesh alignment, signed projection round trips and an AI lap. Flat Y-locked physics still works on both routes.
4. **Elevation, then the city and junctions.** **Amended:** elevation gets its own decision note (0011) before any Y unlock. It should settle:
   - how the car rests on the road (today's capsule centre would sit 1.1 m above it)
   - grounded versus airborne handling, crests and landings
   - keeping ground contacts apart from wall glances and near-miss fills
   - camera and visual pitch
   
   Then prove ground contact, Y unlock, deck selection and ramp transitions on a small stacked-road fixture first. Retest flat handling and high-speed wall contact. **Amended:** the first city step also builds the authoring tools, because hand-writing a city as data is this format's biggest cost risk:
   - a debug overlay, behind a dev toggle, drawing lanes and their directions, barrier runs and gaps, junction connectors and each car's current hint
   - a validator, run in the tests, that checks route closure, every connector's lanes and endpoints, barrier continuity and deck clearance

   Build a drivable city circuit from streets, turns and highway edges. Add the first working fork with an open barrier and lane connectors, then test rival laps through it and civilian turns in both permitted directions as traffic arrives.

## Questions and answers

Accepted with the recommended answers below.

| Question and risk | Recommended answer |
|---|---|
| How much of the city needs working junctions? Every connected turn costs pavement and lane-link authoring. | Start with the circuit and one usable off-route branch. Decorative alleys can stay scenery. Validate route closure and every allowed connector's lane, direction and endpoint. |
| How tight can a real turn be? The prototype's 80 m warning and geometry test describe a sweeping loop. | Keep that test on the legacy fixture. Give city corners explicit entry/exit tangents, check that the inside road edge does not fold over, and judge radius by whether rivals brake and complete clean laps. |
| Should the first elevated highway be banked? Camber affects lane height, capsule support and camera roll at once. | Reserve signed bank in the section and author zero for the first stacked-road test. Try camber only after grades and crests drive well. |
| How should progress recover after a fall or shortcut? Nearest-XZ recovery could award most of a lap. | Keep the last confirmed route occurrence and reset to it when a supported continuation cannot be established. Validate deck clearance against capsule size and projection tolerance during authoring. |
| **Amended.** Can a racer gain by cutting through an off-route street? Rejoining the route further ahead would otherwise look like progress. Clamping large one-step jumps (the race logic's teleport rule) doesn't stop a real drive through a side street. | Race logic owns this, with checkpoints at route distances. A lap counts only once every checkpoint has been passed in order, and progress never moves past the next unpassed checkpoint. Off-route driving earns nothing until the car rejoins behind that checkpoint. This is the default until the user decides whether shortcuts are part of the game. |
| Is hand-authoring a whole city sustainable? | Start hand-authored with the overlay and validator (Migration step 4). Revisit a procedural block-grid helper once the first circuit shows where the effort goes. |
| Will graph queries fit the fixed step with traffic? A global segment or wall scan per car scales with the whole city. | Compile geometry once, use local hints in normal driving, and index road segments and barrier runs for fallback queries. Measure the first populated junction before choosing a larger traffic budget. |

## Amended (C1a)

Concrete schema, geometry and validator choices locked when implementing C1a (`src/track/route.ts`, `NetworkRoute.ts`, `routeGround.ts`, `networkGeometry.ts`, `routeValidator.ts`; full design in [C1A-DESIGN.md](../tracks/city-circuit-1/C1A-DESIGN.md)):

- **Optional network-graph schema (`route.ts`):** `NetworkRouteDefinition` adds optional `junctions?: readonly JunctionDefinition[]` (`JunctionApproach`, `LaneConnector`, `BlockedSideStreet`, `cornerRadius`) and `visualOnlyStructures?: boolean`; `NetworkEdgeDefinition` adds optional `barrierGaps?: readonly BarrierGap[]`, `shortcut?: ShortcutTag`, `deadEnd?: boolean`, and visual/traffic metadata (`visualBarrierStyle`, `district`, `tunnels`, `noTrafficSpawn`). Existing routes without junctions (`elevationTrackDef.ts`) remain valid with zero edits.
- **Shared `(L, R)` mouth vertices with zero T-junctions:** Every junction patch sits on a single elevation plane `y = junction.y` and reuses each incident edge's exact f64 `(L, R)` ribbon seam vertices (without midpoint subdivision), ordered CCW viewed from `+Y`, connected by kerb-return fillets, and star-fan triangulated from the centroid. Internal `viaEdgeId` ribbons completely covered by a patch are omitted from the ground mesh to avoid coplanar overlap and z-fighting. Blocked-street ground aprons extend `barricadeSetback + 2.0 m` sharing the mouth's exact vertices.
- **Open barrier runs & `2.5 m` recessed barricades:** `compileEdge()` inserts exact samples at `barrierGaps` boundaries; `writeEdgeProfile()` nulls barriers inside gaps (so `wallLine()` returns `Infinity` and open mouths award zero wall near-miss) while ribbon extents keep the underlying profile offset so pavement never pinches. Barrier runs compile per physical edge (route and off-route) plus junction kerb-return corners, join across plain seams, and cap cleanly at open mouths. Each `BlockedSideStreet` installs a `3 m` thick, `4 m` tall `WALL_GROUPS` barricade box recessed `barricadeSetback` (`2.5 m` recommended) behind the mouth, overlapping flanking corner barriers by `0.5 m` on each side (validated `>= 0.25 m`).
- **Decoupled visual barrier height & visual-only city structures:** Physics wall colliders stay `4.0 m` tall per 0011 §2 while C1a-3 city visuals render `1.2 m` concrete Jersey barriers/parapets. On city/junction routes (`visualOnlyStructures ?? junctions.length > 0`), bridge piers and deck undersides are visual-only (no Rapier structure colliders or per-step `undersideHooks`), while the elevation fixture retains its existing colliders.
- **Shortcut tag policy (strict 0010 default unchanged):** Off-route branches may carry `shortcut: { rejoinsAt }`, stored and structurally validated by C1a without changing `race.ts` checkpoint enforcement; G5 modes can later opt in via `RaceSetup`.
- **Extended validator (9 rules in `routeValidator.ts`):** (1) junction approach attachment (`<= 1 mm` plane step, `|grade| <= 1e-4`), (2) junction patch seam match (`<= 1 mm`), simplicity & star-shapedness, (3) `LaneConnector` edge attachment, lane IDs, travel directions, `<= 1 mm` endpoints, `>= 0.999` tangent dot, and non-folding `R_min > maxHalfWidth`, (4) `BarrierGap` ownership/bounds, `>= 2`-point runs, and `>= 0.25 m` blocked-arm barricade overlap, (5) all-network deck clearance including off-route edges, junction patches, and blocked aprons (`>= 5 m` surface, `>= 3 m` headroom), (6) off-route branch reachability (no T6 dead-ends unless `deadEnd: true`), (7) flagged jump ballistic overshoot vs next checkpoint at `94.5 m/s` nitro — **warning** in `ValidationReport.warnings[]` (not error, since `elevation` intentionally overshoots at full nitro and 0014 handles airborne checkpoints), (8) blind-crest braking warning (`v_corner < launchSpeed` within `landingDist + brakingDist`), and (9) `shortcut` tag validity (off-route, `rejoinsAt` in `route[]`, legal connector entering `rejoinsAt`).

