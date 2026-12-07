# Roadmap

Each phase should end with something you can drive and judge. Status values are ⬜ not started, 🟨 in progress and ✅ done. Update this file as part of finishing any task.

## ✅ Phase 0: Prototype

- Neon 3 km loop track
- Arcade car with drift and nitro
- 5 AI opponents
- Chase camera and bloom
- Handling retune for snappy turn-in ([decision 0002](decisions/0002-arcade-grip-model.md))
- Headless test suite and agent docs

## ✅ Prep: architecture for parallel work

These three changes go in before phase 1, which is the first phase to need them. They should be **pure refactors**: the game plays exactly the same.

1. **`Game` with systems.**
   - Move setup, car spawning and the frame loop out of `main.ts` into a `Game` that owns a world (cars, track) and an ordered list of systems, each with an `update`/`step` (AI, physics, collisions, camera, visuals, post-fx, debug).
   - `main.ts` only creates and starts the `Game`.
   - New features (audio, particles, traffic, race logic) should add a system rather than editing the loop.
2. **Event bus.**
   - A small typed emitter. Physics and gameplay announce events instead of only setting polled flags: `wallHit {car, impact}`, `nearMiss {car, kind: wall|car}`, `driftStart/driftEnd {car}`, `nitroStart/nitroEnd {car}`, `carHit {a, b, impulse}`.
   - Camera shake moves to a subscriber as the first consumer.
   - Events are emitted from the fixed physics step, so they stay deterministic and testable.
   - The existing flags (`wallImpact`, `nearMissWall`, …) can stay for the HUD and tests, or be replaced. Note which in the architecture doc.
3. **Split `src/config.ts`** into one config per area (car, nitro, AI, camera, render, track), next to the code it tunes. Every task touches the single file today, so parallel agents would conflict.

**Done when:**
- The build and `npm test` pass, with tests added for the event bus (e.g. a wall hit in a headless sim emits `wallHit` once).
- The game plays identically: the grid, handling and AI results match docs/TUNING.md.
- The lil-gui panel still works.
- [ARCHITECTURE.md](ARCHITECTURE.md) is updated: frame loop, systems list, event catalogue.
- AGENTS.md is updated, so its layout and "tuning lives in config.ts" convention point at the new config files.

## ✅ Phase 1: Speed-feel quick wins

**Status:** done. In the play-through it felt faster with F on than off. The effects are first versions to refine later (the speed lines in phase 3, see there).

**Audio is a placeholder.** It works, but it's not the sound the game should end up with, and it's parked until the sound pass under Later. Sound covers the player car only. The engine voice is a synthesised electric motor that follows road speed ([decision 0008](decisions/0008-electric-motor-voice.md)). E cycles to recorded CC0 petrol loops crossfaded by rpm ([decision 0007](decisions/0007-engine-samples.md)) and a synth placeholder. Wind, screech, whooshes, crunches and nitro are procedural ([decision 0006](decisions/0006-procedural-audio.md)).

**Scope**
- Web Audio sound:
  - engine pitch tracking speed: an electric motor whine by default (0008); recorded petrol loops with simulated gear shifts on E (0007)
  - wind roar that grows with speed: a darker rush, a low buffet and a faint whistle above ~90 km/h, all moved by slow random gusts
  - tyre screech while drifting
  - whoosh when passing close to walls or cars
- Camera:
  - subtle high-speed shake
  - a little lag on acceleration and braking
  - a kick on gear shifts and nitro
- Speed lines or streak particles at high speed. First version read as a neon starburst; reworked into faint world-space wind streaks.

**Done when**
- At 200+ km/h the game feels noticeably faster in a side-by-side comparison.
- Handling tests are unchanged.
- Audio starts only after user input (browser autoplay rules).

## ✅ Phase 2: Rapier port

**Status:** done. In the play-through it felt the same as before the port. All tests pass with only their setup changed. The measured before/after (handling identical, free paths within 0.7 mm, wall and bump results within a few per cent, a clean AI race) is in [decision 0009](decisions/0009-rapier-car-bodies.md).

**Scope**
- ✅ **First, as a refactor before any Rapier code:** split `CarPhysics` into
  - **handling:** steering, grip and drift ([decision 0002](decisions/0002-arcade-grip-model.md))
  - **integrate:** position from velocity
  - **collision:** walls and car-vs-car response only
  - **nitro:** the meter, plus fills that stay per-step and continuous (not driven by events). Near-miss sensing (`proximity.ts`) is kept outside collision, because Rapier gives contacts, not near-misses.

  Done: a pure refactor, with every test unchanged and a step-by-step state dump identical to before. Integrate and the collision response were then replaced by Rapier (below).
- ✅ Move car physics onto Rapier rigid bodies, keeping the current arcade feel: custom handling on top, not a sim vehicle. Handling sets heading and velocity; Rapier moves the body ([decision 0009](decisions/0009-rapier-car-bodies.md)).
- ✅ Static colliders for track walls: one closed triangle-mesh band per wall, with our glance-off response on top.
- ✅ Car-to-car contact through Rapier: capsule colliders, restitution 0.3.

**Done when**
- ✅ `test/handling.test.ts` and `test/ai.test.ts` pass, with the harness adapted to Rapier and no loosened thresholds.
- ✅ The game feels the same (confirmed in a play-through).
- See [decision 0003](decisions/0003-rapier-for-crashes.md).

## 🟨 Phase 3: City track

**Status:** format accepted ([decision 0010](decisions/0010-city-track-format.md)): a road network with a closed race route. ✅ B2 is done: today's flat loop implements the route/profile interface, all width-dependent consumers read local sections, and physics and visuals share barrier lines. Sample/query/collider and per-step state/contact/event hashes match `main` and B1 exactly; the seeded four-second `?autopilot&mute` screenshots are byte-identical. ✅ B3 is done: `?track=test` selects a 1.505 km flat route with a 7 m half-width narrow street, 40 m hairpin, chicane, wide sweeper and asymmetric three-to-four-lane taper. The original loop remains the default. Elevation is decided ([decision 0011](decisions/0011-elevation-and-ground-contact.md)): ray-probe ground contact with flat driving kept exact. The race and AI work it waited for (A5, A7) has merged, so its migration can proceed, then city construction. ✅ E1 is done: fixed-input golden hashes and the full cross-checkout parity gate (including both 90 s AI races), inert elevation state, interpolated render/camera Y and explicit car/wall collision groups. Flat driving remains bit-identical with Y locked; muted, seeded 16 s gameplay captures on both routes are byte-identical before/after E1. E2 and E3 results follow below. ✅ A8: `LegacyLoop` and `FlatRoute` now share one `SampledRoute` base (`src/track/SampledRoute.ts`) for sampling queries, projection, section frames and barrier runs, ahead of the E2 ground colliders; sample, query, wall-collider and per-step car-state hashes match `main` bit for bit. ✅ S1: each route owns its start line; both the legacy loop and test fixture explicitly keep 130 m. Grid placement, race progress, checker strip and arches use the route start. Both grids fit and satisfy the AI straight-curvature bound; all 24 parity scenarios, including both 90 s AI races, remain identical. 🟨 U1, first city look prototype: render-only buildings (street front, back row, skyline) set back from both routes' barrier runs, street lamps, sign gantries, pavement, and ground replace the synthwave void (seeded placement, no colliders; screenshots in `docs/screens/urban-look/`). 🟨 Daytime look & high-detail procedural Neo-Tokyo architecture kit: switched the look layer from neon night to mid-afternoon arcade daylight (azure sky dome with clouds and sun halo, equirectangular sky reflection map, warm-sun / cool-shade lighting, luminous ice-blue haze, subtle high-threshold bloom + colour-grading pass, slate asphalt, brushed steel rails, glossy cars with cheap contact blob shadows, and live `RENDER` sliders) and built a zero-download, track-agnostic, elevation-ready (`y0`) Daytime Neo-Tokyo procedural building kit (`render/buildingMaterials.ts`: 8-style `4×2` `2048×1024` albedo + `2048×1024` linear height/glass/meta atlas with 3D interior-mapping window parallax, 2-tap normal relief, Fresnel sky/sun specular, and textured brushed-titanium trim; `render/buildingGeometry.ts`: 45° chamfered prisms, 16-sided cylindrical/oval drums, 8-sided tapered landmark spires, diagonal slanted-roof wedges, 3D open X-brace steel exoskeleton trusses, and slanted twin-blade crown fins; `render/buildingPrefabs.ts`: 10 Neo-Tokyo archetypes including cylindrical glass drums, tapered spires, twin-tower sky-gate portals, terraced sky-planter ziggurats, slanted pavilions, and windowless data-centre vaults + elevated diagrid transit skytubes; `render/cityProps.ts`: green highway gantry signboards and 8-variant holographic street/blade/corner-chevron + curved corner signage; `render/cityKit.ts`: reusable instanced batch assembler & full GPU disposer; `render/landmarks.ts`: 5 skyline/plaza hero landmarks (`broadcastSpire`, `helixTower`, `expoDome`, `megaGate`, `transitHub`); `render/streetscape.ts`: stylized boulevard palms, faceted street trees, cantilevered traffic signals, transit shelters, sidewalk guardrails & curvature-driven corner chevrons; `render/infrastructure.ts`: curved arched neon-ringed tunnel, elevated monorail viaduct + 3-car train, pedestrian skybridges & harbour container yards/cranes; `render/lookPresets.ts`: live time-of-day presets (`daylight`, `goldenHour`, `dusk`, `night` with glowing 3D interior rooms) and swappable biome themes (`neoTokyo`, `coastal`, `harbour`)); spec and screenshots in `docs/screens/day-look/`. Collidable props, real city tracks and final hero/district art passes remain. ✅ U2, daytime street-road pass: removed the repeating synthwave arches, rail tubes and marker posts; added one daylight emerald-green Start/Finish steel truss gantry with checker band and start lights at `track.startS` (matching `cityProps.ts` highway gantries), sunlit precast concrete Jersey barriers (collider-aligned inner faces + merged 3D top/outer concrete shell + single thin cyan/magenta accent line), light-concrete urban kerb/gutter aprons, sub-bloom amber-yellow left and white right/dashed lane markings, 10 m instanced amber/white barrier reflector delineators, updated `city.ts` exclusion to `track.startS` only (removing `TRACK.archSpacing`), and retuned `SPEED_LINES` for daylight top-speed/nitro readability (`F` still disables cleanly); screenshots in `docs/screens/street-road-day/`.

**E2 done:** independent f64 ground grid with road ribbons and a +/-20 km floor, two observe-only probes per step, exact flat support and zero misses; all 24 parity scenarios are IDENTICAL without golden regeneration. Six-car physics cost: legacy p50/p95 +6.5%/-5.5%, test +25.6%/+36.7% (within +50%; machine/method in ARCHITECTURE.md); both routes checked muted over seeded 16 s runs with byte-identical screenshots against main. Build passes; 206 tests pass in 9.09 s (main snapshot: 9.24 s on this machine). E4-E6 follow E3.

**E3 done.** Cars follow the ground in Y, launch and fall under controller gravity, and land with measured normal impact. The level-support lock and lock-aware pair normalization preserve all 24 flat traces against main at `06dfe50`. Open-ground fixtures exercise ramps, crests, drops, wall tops and mixed car contacts. Both flat routes remain within the six-car probe budget. The two measured compatibility rules are recorded in [decision 0011](decisions/0011-elevation-and-ground-contact.md).

**E4a done (headless track side):** multi-edge 3D `NetworkRoute` compiler (`src/track/NetworkRoute.ts`), authoring validator (`src/track/routeValidator.ts`), track-side ground triangle generator (`src/track/routeGround.ts`), and the 2.252 km figure-eight elevation fixture (`src/track/elevationTrackDef.ts`, `startS = 130 m`), with 3D hinted projection, jump flags, shared seam vertices, and 0011 tests 2 & 3 (projection part) passing in `test/elevationRoute.test.ts` (max probe-vs-projection error 0.0005 mm). Track-side acceptance completed before E4b connected physics/game/meshes. All 24 parity scenarios remain IDENTICAL without golden regeneration.

**E4b done:** `?track=elevation&autopilot&mute` drives the figure-eight with the E3 ground controller, occurrence-hinted 3D car projection, deck-height walls, bridge slab/underside/piers and a separate fixture mesh; city placement is skipped. Flat routes keep their original builders and projection calls: all 24 parity scenarios are IDENTICAL and golden hashes are unchanged. Acceptance covers whole-ribbon PhysicsWorld probes, both decks at 40 m/s, crossing placement/reset/stale hints, a fall from y = 4 with frozen progress, zero launches on the R = 500 crest at nitro top speed, and six seeded AI cars for 30 s. Finer vertical-curve facets fix false crest launches without handling changes. Six-car physics p50/p95: elevation 42.9/87.9 microseconds versus legacy 46.6/87.0 on this machine. Muted browser screenshots are in `docs/screens/elevation/`. Rivals can launch at the jump; AI air rules, race landing catch-up and the fall guard remain E5, and car/camera slope presentation remains E6.

**E5 done:** grade/no-creep handling, bounded air yaw with nitro thrust and frozen drift, takeoff/landing events and impact-scaled landing rumble, 3D near-misses, frozen airborne race progress with bounded/checkpoint-capped landing catch-up, AI crest caps and flight guidance, and the fall guard. Fixture acceptance tests 4, 5 and 7-11 include deterministic restart, fake-actuator feedback, deck isolation and two laps for six seeded cars without wall hits/resets/unflagged launches. At 40 m/s: 111 unsupported steps (0.925 s), landing x=126.321 m, impact 6.766 m/s. Extra 7% grade deceleration: 1.1173 m/s^2. Sharp-crest sampling, refreshed-tangent prediction, network checkpoints and autopilot corner safety are recorded as **Amended (E5)** in decision 0011. Muted Chrome check: six cars complete two laps, 12 jump takeoffs/landings, zero wall hits/resets/browser exceptions; [jump screenshot](screens/elevation/e5-jump.png). Validation: build passes, 303 tests pass with `npm test -- --maxWorkers=2`, and all 24 parity scenarios are IDENTICAL. The default worker count hit 5 s timeouts in existing long-running tests on this machine; no timeout or gameplay threshold was relaxed. Flat golden hashes remain unchanged. Car/camera/speed-line presentation remains E6.

**E6 done:** elevation presentation on `?track=elevation` while keeping flat routes unchanged. Cars now align root pitch and roll to the support normal (`'YXZ'` order, `k = 14`, nose-up = negative `rotation.x`), ease airborne pitch toward `−atan2(vy, speed) × CAR.airPitchFollow` (`0.5`, clamped `±0.35 rad`, roll → `0`), and snap back at `k = 20` on landing while keeping cosmetic `body` lean on top. `ChaseCamera` follows smoothed car height (`CAMERA.heightSharpness = 6/s`), adds `lookAhead · grade · CAMERA.slopeLook` (`0.5`) to the look point, enforces `cam.y ≥ ground + CAMERA.groundClearance` (`1.2 m`) via one read-only `groundBelow` probe per frame (starting below upper decks, never firing on flat routes), and keeps the horizon level without copying car pitch/roll. Speed lines project onto the player's deck at `section.position.y + spot.height` and stay at road level while airborne (`F` switch unchanged). Landing camera shake subscribes to E5's `landing` event (impact feedback, scaled by `impact` like `wallHit`, ignores `FX.enabled`). Build, 293 tests (extended `test/camera.test.ts`), and 24/24 parity pass with unchanged goldens; muted before/after legacy loop captures are byte-identical, and muted elevation captures + crest telemetry are in `docs/screens/elevation/`.

**Bug-fix pass (2026-12-06):** fixes from a verified audit.
- A nitro jump that landed past the elevation fixture's `jump → southLoop` join (x = 209) froze race progress for good. Landings inside the flight bound now confirm the checkpoints they cross ([decision 0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)).
- Air nitro now stops at the boosted top speed (it used to reach 115-118 m/s against 94.5).
- R does nothing during the countdown and never lands the car on a rival, civilian or wreck.
- `placeAt` clears stale drift, boost and motion readouts.
- The traffic spawner judges a wreck by where it slid. It used to accept a 22 m/s spawn 1 m behind a stopped wreck that had moved lanes.
- A key released inside a tuning field no longer sticks down.
- Keyboard Enter on a tuning-panel control no longer also restarts the race.
- Lowering `RACE.laps` below laps already done finishes those cars instead of running forever.
- A gamepad press now tries to start sound, and the HUD asks a pad-only player for one click or key.

All 24 parity scenarios are IDENTICAL, and the flat goldens are unchanged.

**C1 concept (design proposal):** first real city circuit ([Shinkai Bay Circuit](tracks/city-circuit-1/CONCEPT.md), [top-down plan](tracks/city-circuit-1/plan.svg)), C1a engine design for junctions, 3D city look & authoring tools ([C1A-DESIGN.md](tracks/city-circuit-1/C1A-DESIGN.md)), and city-pack asset requests ([ASSET-REQUESTS.md](tracks/city-circuit-1/ASSET-REQUESTS.md)).

**C1a-1 done:** network junctions, off-route physical edges, barrier gaps, recessed blocked-street barricades, visual-only city structure colliders, and the 9-rule extended validator (`src/track/route.ts`, `NetworkRoute.ts`, `routeGround.ts`, `networkGeometry.ts`, `routeValidator.ts`, `networkMesh.ts`, `junctionTrackDef.ts`; registered as `?track=junction` in `src/tracks/registry.ts`; schema amended in [decision 0010](decisions/0010-city-track-format.md)). `NetworkRoute` compiles all physical edges and junctions with exact gap boundary vertices, `wallLine === Infinity` inside gaps, shared-vertex junction ground patches (0.000 mm seams, zero T-junctions, blocked-arm aprons `barricadeSetback + 2 m`), open-run capped wall colliders + junction corner barriers + `2.5 m` recessed barricade boxes, and all 9 validator rules (Rule 7 jump overshoot as a warning, firing on `elevation`). Headless suite (`test/junctions.test.ts`, 18 tests) verifies 10,000+ standalone `GroundIndex` mouth/patch/branch/apron probes with zero misses, 20 m/s barricade stop with `wallHit`, zero open-mouth wall near-miss, off-route driving with strict checkpoint freeze (unchanged by `shortcut` tag), passing/failing cases for all 9 rules, and 6 seeded AI cars completing 2 laps with zero stuck resets or open-mouth contacts. Build, 392 tests (37 files), and 24/24 flat parity pass with unchanged `test/flatGolden.json`; all existing elevation tests pass untouched. Six-car physics p50/p95 (`stepCars + senseCars`, 20,000 ABBA samples, i7-12700, Node v24.19.0): `junction` 34.3/59.1 µs, `elevation` 39.9/70.9 µs (main: 39.8/62.7 µs), `legacy` 23.3/42.8 µs (main: 23.4/40.9 µs). Muted browser screenshots of `?track=junction&autopilot&mute` and `?track=elevation&autopilot&mute` are in `docs/screens/junctions/`.

**C1a-2 done:** dev-only route authoring debug overlay (`src/debug/routeOverlay.ts`, decision 0010 migration step 4, [C1A-DESIGN.md §3.1](tracks/city-circuit-1/C1A-DESIGN.md)). OFF by default; toggled via `KeyO` and synced with `Debug → Route overlay (O)` in `devTools.ts`, with lazy geometry build on first enable, zero per-frame work/allocations when off, zero per-frame allocations in the live car/traffic pin layer when on, and full resource + DOM disposal in `Game.dispose()`. Draws 5 merged layers (+0.15 m lift): forward/oncoming lanes with 20 m V-chevrons across all physical edges; active barrier runs, open-run end caps, dashed barrier gaps, and red blocked-street barricade boxes; translucent yellow junction patches, emerald race-route and violet off-route lane connectors with arrows, and magenta shortcut-branch markers; gold checkpoints, pink jump ranges, and orange `noTrafficSpawn` ranges; and live entrant/traffic pins with active segment highlight + player projection HUD readout (`occ`, `edge`, `seg`, `u`, `lat`, `y`). Works cleanly on flat routes (`legacy`, `test`), `elevation`, and `junction`. Build, 396 tests (38 files, including `test/routeOverlay.test.ts`), and 24/24 flat parity pass with unchanged `test/flatGolden.json`. 20-race `window.urr.newRace()` leak check across all 4 tracks with overlay toggled on in 10 races: `geometries 110 → 110`, `textures 27 → 27`, `netListeners 0 (176 added / 176 removed)`, `overlayHudCount 0 → 0`, zero console errors. Muted browser screenshots (on/off on `junction` and `elevation`, plus J1 overhead) are in `docs/screens/route-overlay/`. Next: C1a-3 (street road style on `NetworkRoute`).

**C1a-3 done:** daytime street-road look on 3D `NetworkRoute` tracks (`src/track/streetStyle.ts`, `src/track/networkCityMesh.ts`, `src/track/networkMesh.ts`, `src/track/trackMesh.ts`, `NetworkRouteDefinition.presentation?: 'fixture' | 'city'` in `src/track/route.ts`, `'city'` enabled on `junctionTrackDef.ts`, `'elevation'` unchanged on `'fixture'`). Extracted shared U2 textures, materials, Start/Finish gantry, checker strip, and live `refreshTrackMaterials()` into `streetStyle.ts` while keeping flat routes byte-identical. `buildNetworkCityMesh` renders world-space-UV asphalt sharing exact `routeGround` vertices (1 draw call), 1.2 m precast concrete Jersey barriers with open end-caps and corner fillets (4 m physics colliders untouched), kerb aprons, sub-bloom yellow/white markings with junction mouth breaks, 4 m dash setback, approach stop bars, and double solid yellow dividers for opposing lanes, 10 m instanced delineators stopping `>= 2 m` before open ends, translucent glass + steel H-post soundwalls (`visualBarrierStyle: 'soundwall'`), sunlit concrete viaduct slabs/piers, and opt-out placeholder concrete barricades (`getBlockedBarricadePlacements` hook for C1a-5) within `<= 10` street-layer draw calls (`8` on `junction`, `14` total track meshes / `43,692` track tris). Verified with `npm run build`, full test suite (`test/networkCityMesh.test.ts`), 24/24 flat parity, byte-identical seeded SwiftShader captures on `legacy`, `test`, and `elevation`, live `lil-gui` slider checks, a 20-race `newRace()` leak check (`0` net geometries/textures/programs), and muted screenshots in `docs/screens/street-network/`. Next: C1a-4 (3D city placement).

**Shinkai Bay Tier 1 asset emitters (M1–M8) done:** added reusable, track-agnostic, elevation-ready (`y0`) emitters in `src/render/` (`junctionMarkings.ts`, `barricades.ts`, `viaduct.ts`, `infrastructure.ts`, `streetscape.ts`, `cityProps.ts` 4×2 gantry atlas preserving legacy 0–3 tiles, `cityKit.ts` `roadDecals` & `parkedCars` batches, plus dev-only `shinkaiShowcase.ts` exposed via `window.urr.showShinkaiShowcase`). Total Tier 1 budget: `+7` new draw calls (within `<= 8` limit) and well inside the `<= 26,000` circuit triangle ceiling. Verified with `npm run build`, 431/431 Vitest tests (`test/shinkaiAssets.test.ts`), 24/24 flat parity, 20-race `newRace()` GPU leak check (`geometries 126 → 125`, `textures 32 → 32`), and muted daytime showcase screenshots in `docs/screens/shinkai-assets/`. Ready for C1a-4/C1a-5 wiring.

**B3 validation:** the three seeded 90 s six-car races (1234, 42, 991122) all complete 3.21-3.29 laps per car, with **zero wall-contact steps, zero wall impacts and zero stuck resets**. An early chicane produced 42 contact steps with seed 42; reducing its westward offset and lengthening its tangent transition resolved that without AI/handling tuning or weaker test limits. Geometry tests cover keyed widths, lane boundaries, grid fit, continuous/non-folding wall bands, actual visible-mesh/collider alignment, Rapier ray hits and signed projections on both sides of the taper. Checked in muted autopilot gameplay.

**Scope**
- **First, generalise the `Track` interface** with a decision note. Today it assumes one closed loop with a fixed `halfWidth`, and walls live in the physics maths. The new interface needs:
  - a road network, or a race route through one
  - per-sample width and lane count
  - elevation
  - walls and barriers as collider data, not assumptions

  AI keeps working against the same route queries (`sampleAt`, `curvatureAt`, `project`).
- New track system:
  - narrower 3–4 lane streets
  - real turns
  - highway sections with on-ramps and overpasses
  - elevation
- Buildings, lamp posts, barriers and props close to the road.
- The urban neon look replaces the synthwave void.
- **Revisit the speed lines** once the props are in. The phase 1 wind streaks stand in for objects passing close to the car. With a real street around the road, turn them down to a light extra layer (very high speed or nitro only) or drop them. Judge it with F.

**Done when**
- One full city circuit is drivable, and the AI can lap it.
- The track format is documented in a decision note.

## 🟨 Phase 4: Traffic and crashes

**Status:** design accepted ([decision 0012](decisions/0012-traffic-and-crashes.md)): a pooled, player-centred population of dynamic civilian capsules with simple lane following, wrecks that stay on the road, and an impulse-based crash for racers that keeps handling in control. ✅ T0: traffic core in new files, unwired (`src/traffic/` + `test/traffic.test.ts`). ✅ **T1 done:** wired pooled dynamic civilian traffic onto both flat routes behind `TRAFFIC.enabled` (OFF by default; `?traffic` enables it; `?track=elevation` stays traffic-free until T5). Each pool slot owns a disabled-at-setup `CarPhysics` body (yaw unlocked, Y locked) rebuilt in ascending slot order after the six grid bodies on `restartRace`, backed by a shared `VehicleLookup` (`src/traffic/vehicleLookup.ts`) while `world.cars` remains strictly the six entrants. Fixed-step order is `traffic` → `driving` (entrants + active civilians via `laneFollow`/`idm`/`DriveInput`) → `physics` (one Rapier step, deterministic logical-ID contact loop, contact-pair retirement guard) → `nitro` → `eventDetection` → `gears` → `race`. Instanced low-poly civilian hulls + emissive lights (`src/traffic/trafficVisuals.ts`) add exactly +2 draw calls (173 → 175 at 1080p, +3,120 tris for 20 active civilians; RTX 3060 matched-pose GPU frame time +0.38 ms p50 / +0.43 ms p95; iGPU unchecked). ✅ **T2 done:** civilian wrecks, impulse-based racer speed loss + signed clamped yaw kick, role-tagged `carHit` events, and wreck visuals on both flat routes. Vehicle contact impulse ≥ 2 m/s or barrier inward speed ≥ 2 m/s turns a civilian into a Rapier-owned wreck (drops throttle/lane targeting, ground drag 1.5/s, angular damping 3/s, zeroes residual motion and sleeps after 0.5 s below 0.3 m/s & 0.15 rad/s, wakes on re-hit, occupies lanes by rotated footprint, retires only once hidden and clear). Racers keep rotation locks, take the normal impulse speed loss once with no extra penalty, and receive a once-per-touching-episode clamped `(r × J).y` yaw kick tuned to `racerYawInertia = 0.75`, `racerYawKickMax = 3.5 rad/s` (4.85° chase-camera kick vs 2.77° at 2.0 rad/s, with 50 ms next-tick countersteer turnaround). `carHit` now carries `CarHitParticipant` (`CarEntity | TrafficParticipant` with `role: 'player' | 'rival' | 'traffic'`), preserving exact entrant-entrant payloads while routing player traffic hits to camera shake, rumble and audio. Wrecks read as battered/darkened hulls with 2.5 Hz HDR amber hazard flashers inside the same +2 instanced draw calls (`173 → 175`). Fixed-step cost (all 7 systems, i7-12700, Node v24.19.0, 20,000 ABBA steps): legacy steady `173.0 / 328.6 µs` vs `79.7 / 143.8 µs` off (`+93.3 / +184.8 µs`); test steady `274.7 / 461.3 µs` vs `114.5 / 181.3 µs` off (`+160.2 / +280.0 µs`); repeatable legacy pile-up (avg 19.92 civs, 1,564 hits) `262.3 / 528.3 µs` vs `90.9 / 175.7 µs` off (`+171.4 / +352.6 µs`), all well inside 0012 §6's ≤1.0 ms total / ≤0.5 ms added gate. Build, 331 tests (including `test/trafficCrashes.test.ts` and `test/trafficWiring.test.ts`) and 24/24 flat parity pass with unchanged `test/flatGolden.json`; muted 1080p screenshots are in `docs/screens/traffic-t2/`. ✅ **T3 done:** rivals and `?autopilot` now treat civilians and rotated wrecks as blockers via preallocated `TrafficObstacle` records (`TrafficRuntime.avoidanceObstacles`, built once per fixed step with zero allocations), with closing-speed sight distance (up to 145 m), closing-gap pass checks (`tPass` / `latVel`), kinematic braking when boxed, narrow-street squeeze fallback preserving A10 chord-cut protection, and extended traffic nitro clearance while keeping traffic-off AI bit-identical. `nitroSystem` scores racer–civilian near-misses (`TrafficRuntime.senseNearMiss`) using `carsWithin` (with 2.5 m `dy`) and `relativeSpeed`, skipping touching pairs even with zero impulse, preserving pairwise contributions and the tank cap, and emitting standard `nearMiss(kind='car')` for racers only while keeping gears, checkpoints, laps, gaps, finish grace and results strictly entrant-only. Across both flat routes and seeds `[1234, 42, 991122]` (2-lap 6-AI races): all 6 races finish in 69.7–115.1 s (all 5 rivals finish, **0 stuck resets**, 0 civilian race/gear/nearMiss events), wrecks drop from T2's 52 in 60 s (15/20 active) to **1–7 per race** (1–2 active at finish, **0.00%** ticks with wrecks blocking all forward lanes), player near-misses reach **23.5–33.5/lap** (legacy) and **7.5–14.0/lap** (test), and player-to-leader gap increases by `+1.48–5.34 s` (leaders stay inside the 350 m window in 5/6 runs). Fixed-step cost with AI avoidance + near-miss active (all 7 systems, i7-12700, Node v24.19.0, 20,000 ABBA steps): legacy steady (19.83 awake civs) `352.5 / 600.1 µs` vs `91.0 / 159.2 µs` off (`+261.5 / +440.9 µs`); test steady (14.75 civs) `314.8 / 544.0 µs` vs `107.5 / 186.9 µs` off (`+207.3 / +357.1 µs`), both inside 0012 §6's ≤1.0 ms total / ≤0.5 ms added gate. `TRAFFIC.enabled` remains `false` by default pending hand-driven playtest. Build, 341 tests (including `test/trafficRacing.test.ts` with 30 s tick-by-tick mid-pile-up restart and zero-alloc heap check) and 24/24 flat parity pass with unchanged `test/flatGolden.json`; muted 1080p screenshots are in `docs/screens/traffic-t3/`. Next: T5 (elevation/deck traffic).

✅ **T4 done (automated acceptance):** `?track=two-way&traffic&autopilot&mute` selects a new 1.903 km flat fixture with a 700 m straight, four/two authored lanes and reverse-lane civilians. Direction-aware spawning, visibility/braking guards and IDM preserve physical lane identity. Rivals/autopilot reserve closing-speed passes and returns; default oncoming participants get 2 m soft CCD (faster G2 placeholder 2.2 m), while existing one-way/off paths keep 1 m. **165/165** maximum-speed CCD sweeps pass; the centred 70 vs −20 m/s hit leaves exactly **11.5 m/s**. All six AI entrants finish two laps for seeds 1234/42/991122 with **0 stuck resets**; 30 s no-reroll restart matches a fresh world tick for tick. Full suite **386/386**, build and **24/24 IDENTICAL** parity pass, goldens unchanged. At 20 civilians all seven systems pass the original timing gates: two-way steady **0.178 / 0.578 ms** p50/p95 (+0.423 ms p95), pile-up **0.169 / 0.555 ms** (+0.403 ms); legacy steady **0.143 / 0.421 ms**, pile-up **0.132 / 0.338 ms**. Cap stays 20; 40/80 stress numbers, oncoming fill, crash/wreck counts and staged muted screenshots are in [the T4 report](screens/traffic-t4/README.md). Outer lanes end at the narrowing and remain racer-only; default persistent-lane density targets 15 civilians. Hand-driven feel and iGPU rendering remain unchecked. Seed 42's 63.60 s finish spread warrants traffic-window fairness review before shipping.


**Scope**
- Civilian cars that follow lanes and react to traffic ahead: one-way first, then oncoming lanes.
- Near-misses with traffic fill nitro.
- Rapier crash physics: traffic gets knocked around, and you lose speed but keep racing.

**Done when**
- Traffic density makes the road feel busy without tanking frame rate.
- Crashes look dramatic.
- AI rivals still finish laps.

## ✅ Phase 5: Racing

**Status:** done. Headless race rules (`game/systems/race.ts`, `game/raceConfig.ts`, `?laps=N`), the neon race HUD (`game/systems/raceHud.ts`), repeatable in-place restart (`game/restart.ts`, Enter key with instant camera snap) and post-finish cool-down AI driving are in and verified both headlessly (`test/race.test.ts`, including bit-identical restart) and end-to-end in muted browser runs.

**Scope**
- ✅ Laps, positions, start countdown, finish, results (headless fixed-step system).
- ✅ Basic HUD (speed, nitro, position, lap, countdown, results).
- ✅ Restart (Enter / `restartRace`) and post-finish cool-down drive.
- ✅ A5: marker-based intervals ahead/behind and final finish gap; debounced velocity-based wrong-way warning, transition event and HUD. Covered in `test/raceGaps.test.ts`.
- ✅ A7: rivals race. Per-driver pace and character, overtaking with side clearance and hysteresis, small wall-safe mistakes, straight-line nitro, a seeded RNG per driver, and `restartRace(world, { reroll })` (Enter rerolls). Rival-only overtakes, contact, side flips and post-nitro braking are measured in `test/aiRacing.test.ts`; numbers in [TUNING.md](TUNING.md). No rubber-banding.
- ✅ A10: narrow-road and tight-corner rival contact fix (`AIDriver.ts` squeezed-wall hold + `tightCornerChordComp` chord-cut compensation for neighbour offsets); 3-lap test-route rival contact drops from 21.8 (max 49) to 0 across all 5 seeds while keeping overtakes at 2–9 (mean 6.2) and default-loop contact at 0.

**Done when**
- ✅ A full race can be started, run, finished and restarted cleanly.

## 🟨 Phase 6: Game shell (tracks, cars, modes, progression)

**Status:** in progress. The full plan is in [EXTENSIBILITY.md](EXTENSIBILITY.md), including rules that apply to work starting now. ✅ **G1 done:** Node-safe track registry (`src/tracks/registry.ts`: `'legacy'`, `'test'`, `'elevation'`) and `RaceSetup` (`src/game/raceSetup.ts` with `defaultRaceSetup()`, `raceSetupFromSearch()`, deterministic `seed` derivation and `buildRaceWorld()`); `main.ts` parses URL flags into a `RaceSetup` and `Game` builds everything from it. ✅ **G3 done:** `Game.dispose()` cancels `requestAnimationFrame`, removes all window listeners (`resize`, keyboard, gamepad, audio gesture), destroys lil-gui and DOM overlays, closes Web Audio, frees `PhysicsWorld` and traffic, and disposes post-fx targets and race-lifetime scene GPU resources (preserving app-lifetime caches in `city.ts` and `carMesh.ts`); `window.urr.newRace(setupOverrides?)` switches races without reloading. Verified with build, 348 tests (`test/raceSetup.test.ts`), 24/24 parity (goldens unchanged), and a 20-race browser dispose loop across all three tracks (`geometries: 122 → 122`, `textures: 32 → 32`, `programs: 33 → 33`, `0` net window listeners).

**Scope**
- ✅ G1: track registry and a single `RaceSetup` input to `Game` (URL flags become a dev shortcut).
- ✅ **G2 done:** Node-safe `CarStats` and `car/cars.ts` registry (`default`, `civilian`, temporary `test-quick`/`test-fast`). Each physics instance owns mutable stats; handling, walls, nitro, AI, traffic inversion and race guards read them in place. World/air rules and nitro refill rules remain shared. Car/Nitro tuning edits only the player; `?car=<id>` selects its template. Camera, cosmetic gearboxes and audio use the player speed reference. [Decision 0013](decisions/0013-per-car-stats.md) records the split. Default handling thresholds/values and goldens unchanged; 24/24 parity against the separate base. New per-car handling, live-edit isolation, civilian inversion and seeded mixed-field tests pass; all six mixed entrants finish two laps in 117.3 s with zero stuck resets. Build and 351 tests pass. All three muted dev URLs were rendered and inspected in Chrome with fixed-step advancement under slow software WebGL; player-only slider edits were confirmed.
- ✅ G3: `Game.dispose()`, so races start and end without reloading the page.
- ⬜ G4: car model registry and paint.
- ⬜ G5: modes as system sets; time trial with a ghost.
- ⬜ G6: versioned profile, saves and unlock rules.
- ⬜ G7: menus and graphics presets.
- ⬜ G8: challenges (event-driven objectives).

**Done when**
- A player can pick a track, car and mode from a menu, race, and keep unlocks and best times between sessions.

## Later

- **Gamepad input & rumble (done):** standard-layout controller support (`src/input/gamepad.ts`, `src/input/PlayerInput.ts`, `src/input/inputConfig.ts`) working simultaneously with keyboard (largest magnitude wins per axis), press-edge action routing, and event-driven `dual-rumble` feedback (`src/game/systems/rumble.ts`, respecting `FX.enabled` for speed-feel effects).
- **Sound pass.** The phase 1 audio is a placeholder. Don't spend time on it until this pass. Then rethink the engine voice, wind and effects together, ideally once traffic and the city exist, so the mix can be judged in context. Start from decisions 0006–0008.
