# Architecture

> **Reference, not reading material.** Search for the section your task needs (`## Physics world`, `## Modules`, `## Testing`, the golden/parity gate) instead of reading the whole file. Add or update one short row in the Modules table when a module is added or changes its job; put measurements and history in commit messages, not here.

## Frame loop & lifecycle (`src/game/Game.ts`)

`main.ts` creates one app-lifetime `WebGLRenderer`, resolves graphics settings and routes boot to the standalone `showroom` or `ui/app.ts:runApp()`. The app loads saved settings and Garage data, shows Title/Menu, or launches directly when race URL flags are present. `runApp()` prepares each race with `Game.prepare()` (which yields frames while building and preloads lazy circuit art plugins), then owns transitions between showroom, screen stack and `Game`. Each race parses URL flags into `RaceSetup`; `Game` looks up the track in `src/tracks/registry.ts`, builds the world (track, physics world, entrants), owns the event bus and ordered system lists, and runs the loop. Setup seeds deterministically derive AI phases/seeds. `Game` syncs `RACE.laps = setup.laps` so the live slider stays connected.

**Race teardown (`Game.dispose()`).** Calling `game.dispose()` tears down a race without reloading: cancels the animation loop, removes listeners, disposes systems and GUI/DOM state, closes audio, frees physics, restores `configGuard` snapshots, and disposes post-fx targets and race-owned scene resources. Shared app-lifetime city and car caches survive transitions. The app shell adds `window.urr.newRace(setupOverrides?)` to dispose the current Game and launch another on the same renderer.

```
requestAnimationFrame
 ├─ while (accumulator ≥ 1/120 s):        fixed step, 120 Hz
 │   ├─ for each fixed-step system, in order:  system.step(dt)
 │   └─ world.time += dt
 ├─ alpha = leftover accumulator / step
 └─ for each per-frame system, in order:  system.frame(dt, alpha, time)
```

Nothing but `Game` calls systems. `Game.ts` is the only place that wires modules together, and modules don't import each other's runtime state.

### Systems

A system is `{ step?(dt), frame?(dt, alpha, time), dispose?() }` ([`game/system.ts`](../src/game/system.ts)). No framework: a system is a closure over the world and the bus.

**Fixed-step systems** (`game/stepSystems.ts`, `game/systems/`), in order. All are Node-safe and run in tests:

| # | System | Does |
|---|---|---|
| 1 | `rivalAssistance` | Updates bounded catch-up modifiers for eligible rivals before they drive. |
| 2 | `driving` | Sends player or AI `DriveInput` through shared `CarPhysics`; holds entrants during countdown. |
| 3 | `physics` | The sole Rapier `world.step()` (`stepCars`) for all race entrants. |
| 4 | `nitro` | Fills drift, wall and rival car near-miss nitro. |
| 5 | `eventDetection` | Converts state transitions and entrant contacts into bus events. |
| 6 | `gears` | Updates cosmetic per-car gears and emits `gearShift`; never feeds physics. |
| 7 | `race` | Countdown, progress, checkpoints, laps, standings, finish, intervals and wrong-way state. |
| 8 | *(mode plugins)* | Optional fixed-step systems from `createModeStepSystems(world, bus, raceOpts)` (`game/modeRuntime.ts`). |
| 9 | `dda` | Records clean player sector pace and updates race-local adaptive assistance telemetry. |

**Per-frame systems** (`Game.ts`, `game/systems/`), in order. Browser-only; audio and optional mode frame systems are conditional:

| # | System | Does |
|---|---|---|
| 1 | `visuals` | Interpolates car pose, slope/flight pitch, landing suspension, wheels and nitro visuals. |
| 2 | `cityMotion` | Updates rail/transit, grid signals, tunnel lighting and city animation. |
| 3 | `crowd` | Updates the player-following crowd shader. |
| 4 | `camera` | Chase camera, clearance, FOV, speed feel and impact response. |
| 6 | `nitroFx` | Updates nitro bursts in shared effect pools. |
| 7 | `windFx` | Spawns/updates wind debris and vapour in shared pools. |
| 8 | `drivingFx` | Smoke, sparks, exhaust, trails, skids and road/car lighting. |
| 9 | `speedLines` | Low world-space streaks; `SPEED_LINES.startKmh = 235`. |
| 10 | `screenFx` | Motion blur and exhaust heat haze; motion pass is disabled on Low. |
| 11 | `bloomKick` | Applies nitro bloom pulse. |
| 12 | `audio` | Optional player-car Web Audio; omitted when booted with `?mute`. |
| 13 | `rumble` | Gamepad vibration from impacts and driving events. |
| 14 | `hud` | Developer readout and tuning controls. |
| 15 | `raceHud` | Race overlays and announcements. `raceInstruments` builds the SVG cluster and `ui/racerBadge` renders the shared racer identities. |
| 16 | `routeOverlay` | Route authoring overlay loaded on first O press or during `?dev` initialization. |
| 17 | `render` | Composer chain: `RenderPass → UnrealBloomPass → MotionBlurPass → GradeOutputPass → FxaaPass (Low)`; FXAA is off on High. |

Order matters: visuals before camera (the camera follows the interpolated transform), speed lines after the camera (they face it and recycle once behind it), render last.

**The FX switch.** `game/fx.ts` exports `FX.enabled`; F toggles it. With it off, the speed shake, acceleration lag, kicks, speed lines and audio add exactly nothing (the camera takes the same path as before phase 1, the lines mesh is hidden, audio fades to silence). The wall-hit shake is not an FX effect and stays. New speed-feel effects must honour `FX.enabled`.

### How to add a system

1. Write `src/game/systems/<name>.ts` exporting a factory that returns `{ step }` and/or `{ frame }`, closing over what it needs (`world`, `bus`, ...).
2. Add it to the right list at the right position: `createStepSystems` in `game/stepSystems.ts` for sim work, or the `frameSystems` array in `Game.ts` for visuals, audio and the like.
3. Prefer reacting to **events** (`bus.on`) over polling `CarPhysics` flags. Audio, particles and scoring are subscribers.
4. Fixed-step systems must be deterministic: use only the `dt` they are given and `world.time`, never frame dt or wall-clock time. Keep them Node-safe and add a headless test.

## World

`game/world.ts` (Node-safe):

```ts
World  { track, cars, physList, physics, player, players, time, contacts, inputs, drivetrains, race, dda, resetHooks }
CarEntity { phys: CarPhysics, role: 'player' | 'rival', driver: AIDriver | null, playerIndex?, label?, rivalId? }
```

The browser `Car` (`car/Car.ts`) is a `CarEntity` plus visuals (`vis`). `driver` is null when a human player drives the car. `world.players` holds all human player cars ordered by `playerIndex` (1 in solo, 2–4 in splitscreen/online); `world.player` is the primary/local human player. `world.physics` is the `PhysicsWorld` every car's body lives in; `createWorld` takes it from the cars and checks they share it. `world.time` is sim seconds, advanced once per fixed step. `world.inputs` holds the `DriveInput` each car used this step (set by `driving`), and `world.drivetrains` the cosmetic gear and rpm per car (owned by `gears`); audio reads both. `world.race` (`RaceState | null`, owned by `race`) holds `phase` (`'countdown' | 'racing' | 'finished'`), `countdownLeft`, `elapsed`, `gapAhead`/`gapBehind` (seconds or null), `wrongWay`, per-car `cars` map (`progress`, `lap`, `lapTimes`, `finishTime`, `position`), live `standings`, and final `results` once finished.

**Restarting a race (`game/restart.ts`).** `restartRace(world, { reroll })` (Node-safe; `reroll` defaults to `false`) restores the world bit-identically to a fresh start: zeroes `world.time`, clears `contacts`/`inputs`/`drivetrains`, rebuilds the Rapier `PhysicsWorld` (freeing the old WASM world and recreating the static wall colliders and independent ground index), resets every entrant `CarPhysics` (starting nitro, flags, timers, new Rapier body) and places each on its `gridSlot`, resets every `AIDriver` (preserving its seed and wobble `phase` when `reroll` is `false`, or drawing fresh ones when `reroll` is `true`), and invokes `world.resetHooks` so stateful systems (`eventDetection`, `race`, `driving`, and browser-side `raceHud`, `audio`, `speedLines`) clear their closure state without emitting stray events. In the browser, restart zeroes the loop accumulator, resets car visuals and snaps `ChaseCamera` directly behind the player.

## Race intervals and wrong-way warning (A5)

The Node-safe race system owns both additions; the HUD only displays race state. Each car has a preallocated `Float64Array` of pass times for progress markers every `RACE.gapMarkerSpacing` metres (25 by default). Marker IDs use unwrapped race progress from the start line, including grid markers and all laps, so a start-line wrap or lapped car cannot reuse another lap's timestamp. Crossings are interpolated within the accepted fixed-step progress delta. Teleports do not record crossings, and reversing/re-crossing never replaces an original forward pass.

At a trailing car's marker crossing, the interval is its crossing time (now) minus the leading car's recorded time at that same marker. The displayed measurement is held until another marker is passed, keeping matched-speed intervals stable rather than making them sawtooth between markers. The player's `gapAhead` uses its own latest marker and the car ahead in the standings; `gapBehind` uses the trailing neighbour's latest marker and the player's time there. Values are null without a neighbour or shared recorded history. A finished player's final ahead interval is the difference between the two interpolated finish times; it stays fixed during cool-down, and the behind readout is hidden. No distance/speed estimate is used. Normal gap updates allocate no per-step history objects or arrays; spacing/lap-count tuning edits rebuild history once. Restart clears the history and readouts.

Wrong-way detection uses `vx * proj.tx + vz * proj.tz`, independently of car heading. Continuous negative travel while faster than `RACE.wrongWayMinSpeed` (5 m/s) sets `wrongWay` after `RACE.wrongWaySeconds` (1.5 s). A brief slide, sideways motion or slow reverse resets the pending timer. Positive route travel for `RACE.wrongWayClearSeconds` (0.5 s) clears the warning; stopping does not count as recovery. The flag and timers are cleared during countdown and when the player finishes, including the finish grace period. `wrongWay {car, on}` emits once per actual transition. Restart resets quietly, like the existing race events.

The race HUD shows cyan `▲ +0.84` and magenta `▼ −1.20` intervals beneath position, hiding unavailable values. A separate magenta WRONG WAY banner pulses while active and racing, with reduced-motion support. The four tunables have Race-folder sliders in `devTools.ts`.

## Events

`game/events.ts`: a typed emitter. `bus.on(type, fn)` returns an unsubscribe function, `bus.emit(type, payload)` notifies subscribers. `Game.bus` is the bus.

| Event | Payload | Emitted when |
|---|---|---|
| `wallHit` | `{ car, impact }` | The car hits a wall. `impact` is the speed into the wall (m/s). Hits less than 0.25 s apart count as one, so a scrape is one event, **except** that during a scrape a hit also emits when it is above 6 m/s and at least 1.5× the largest impact since the scrape began. |
| `nearMiss` | `{ car, kind: 'wall' \| 'car' }` | The car *enters* a near-miss with a wall or another car |
| `takeoff` | `{ car }` | `airborne` turns on after `CAR.coyoteTime` without support, once per transition. |
| `landing` | `{ car, impact, airTime }` | Touchdown after at least `CAR.landingMinAir` seconds, or normal impact >= 3 m/s. `airTime` is the completed flight duration; tiny seam hops and resets emit nothing. |
| `driftStart` / `driftEnd` | `{ car }` | `drifting` turns on or off |
| `nitroStart` / `nitroEnd` | `{ car }` | `boosting` turns on or off. Also fires when the tank runs dry. |
| `carHit` | `{ a, b, impulse }` | Two race cars bump (`a, b: CarEntity`). Emitted in logical participant order for every positive impulse. |
| `gearShift` | `{ car, gear, up }` | The cosmetic gearbox changed gear. `gear` is the new gear (1 to 6). Emitted for every car; players and rivals both get downshifts when slowing. |
| `countdown` | `{ secondsLeft }` | Start countdown tick, emitted once per whole second (e.g. `3`, `2`, `1`). |
| `raceStart` | *(none)* | Countdown reached zero; cars are released and the race clock starts. |
| `lapComplete` | `{ car, lap, lapTime }` | A car completed `lap` (1-based, up to `RACE.laps`). `lapTime` is seconds for that lap. Reversing and re-crossing does not re-emit. |
| `carFinished` | `{ car, position, time }` | A car reached `RACE.laps × track.length`. If `RACE.laps` is lowered mid-race to laps a car has already done, it finishes on the next step with `time` = the sum of its first `RACE.laps` lap times. `position` is 1-based; `time` is race seconds since `raceStart`. |
| `wrongWay` | `{ car, on }` | Player has travelled against the projection tangent above the minimum speed for the configured delay, or recovered for the clear delay. One event per on/off transition; suppressed during countdown and after player finish. |
| `raceFinish` | `{ results }` | The player has finished and either every car has finished or `RACE.finishGraceSeconds` has passed. `results` ranks finished cars by finish time, then unfinished cars by progress. |

Each is emitted once per transition, never every step. `car` is the `CarEntity`; compare with `world.player` for player-only effects.

**Physics stays unaware of the bus** ([decision 0005](decisions/0005-systems-and-events.md)). `CarPhysics` keeps its polled flags (`wallImpact`, `nearMissWall`, `nearMissCar`, `drifting`, `boosting`), and the HUD, the AI test and the handling tests still read them. The `eventDetection` system turns them into events. The physics step (`stepCars`) returns the car-vs-car contacts (`CarContact[]`).

## Modules

| Module | Responsibility | Depends on |
|---|---|---|
| `*/…Config.ts` | Tunables as mutable objects, one file per area, next to the code they tune (see below) | none |
| `game/Game.ts` | Builds the race from `RaceSetup`, owns bus, shared `buildFrameSystems`, loop, `configGuard` restore and `dispose()`. Browser-only. | everything |
| `game/modeRuntime.ts`, `ui/modeUi.ts`, `ui/modeUiHooks.ts` | Node-safe simulation plugins, browser-side race-finish dispatch, and shared registration and metadata hooks for loading and pause screens. | stepSystems, economy, screens |
| `game/configGuard.ts` | Node-safe snapshot/restore guard for `RACE` and `RENDER` look/preset fields across `Game.prepare()` aborts and `Game.dispose()`. | raceConfig, renderConfig, lookPresets |
| `ui/` | Title/Menu, declarative screen stack (`stack.ts`, `widgets.ts`), consolidated circuit UI registry (`circuitMeta.ts`), track atlas (`atlas.ts`, `landscapes.ts`), illustrated grid posters (`circuit.ts`), modular Garage/setup (`garageBrowse.ts`, `garageWorkshop.ts`, `soloSetup.ts`), multiplayer screens (`mpSession.ts`, `mpLobbyScreen.ts`, `onlineRoomScreen.ts`, re-exported via `mpLobby.ts`), online results footer (`onlineResultsFooter.ts`), and modular CSS imported by `shell.css`. | Game, showroom, input, raceSetup, net |
| `render/circuitPlanRegistry.ts`, `render/circuitArtRegistry.ts` | Node-safe district planning and pruning, including the six-pass pipeline in `districtPasses/shinkaiPlan.ts`, and browser-only circuit art plugins loaded in `Game.prepare()`. | cityPlan, networkCity, cityMotion |
| `render/circuitClearance.ts`, `render/circuitPlanHelpers.ts`, `render/circuitKitHelpers.ts`, `render/motionPath.ts`, `render/streetLamps.ts`, `render/terrainBuilder.ts` | Shared Node-safe circuit-art helpers: road-envelope clearance oracles (`circuitClearance.ts`), Node-safe plan footprint/polygon/skyline helpers (`circuitPlanHelpers.ts`), browser atlas/finish/braking-board helpers (`circuitKitHelpers.ts`), spline/arc motion paths (`motionPath.ts`), unified street-lamp emitter (`streetLamps.ts`), and shared terrain surface/viaduct clamping & mesh builders (`terrainBuilder.ts`). | NetworkRoute, cityKit, groundContinuityPlan, Three.js |
| `render/racePresentation.ts` | Pure Node-safe shared race presentation timeline (`RacePresentation`) driving deterministic later-lap visual variations across all 8 circuit motion rigs while keeping Lap 1 full landmarks intact. | game/systems/race |
| `car/models/modelMeta.ts` | Pure-data visual manifest (`CAR_MODEL_META`) co-locating body-kit specs, crew-decal UV panels and plate codes, compile-time exhaustive over `CarModelId`. | none |
| `meta/garage.ts`, `meta/access.ts`, `meta/economy.ts` | `urr.garage.v3` (migrates v1/v2; backs up corrupt/future saves to `urr.garage.backup`), validated builds/owned content, predicate-driven race unlocks, cash balance, purchases and race payouts. | car/customization, race events |
| `meta/catalog.ts`, `meta/settings.ts` | Modes, 3 classes, track/car choices and `urr.settings.v1` graphics/audio/camera preferences. | tracks/registry, car/cars, render |
| `input/menu.ts` | Keyboard/gamepad screen navigation and pause/back actions. | UI screen stack |
| `car/models/` | Procedural model builders and body kits use shared geometry primitives in `shapeHelpers.ts`. `kit.ts` provides PBR paint, chrome and glass shaders. | Three.js, car customization |
| `render/disposeScene.ts`, `render/glow.ts` | Shared scene resource disposal and HDR colour construction. | Three.js |
| `game/racerIdentity.ts`, `ui/racerBadge.ts` | Node-safe racer identity resolution and browser-side badge rendering for HUD and results. | car metadata, DOM |
| `render/carMeetStage.ts`, `render/meet*.ts` | Menu parking area, workshop, display cars, animated guests and wet pavement. Showroom owns visibility, quality swaps and release. | Three.js, car models |
| `render/garageBay.ts` | Coordinates the Bay 07 shell, lighting, tools, service lift, exterior, crew corner and loadout-driven displays for Garage and car selection. | Three.js, `garage*`, `meetKit`, `meetCars` |
| `render/fx/`, `render/districtPasses/` | Driving effects and authored district scenery including `minatoLogistics` freight compounds and `yotsubaShops` modular market fronts. | Three.js, render config |
| `render/waterShader.ts` | Unified Node-safe animated water shader (`bay`, `canal`, `alpine`, `slag`) with dual-scrolling normal octaves, Fresnel live-sky reflection, sun/neon glint paths & automatic texture disposal. | Three.js, renderConfig, surfaceShader |
| `render/districtPasses/sceneryLots.ts` | Maps occupied land and road clearance for C3–C8. The C6–C8 district modules share districtBuildings and streetFacades for plot placement and facade art; `{shinkai,sakuragi,kazan,kurogane,arashi,yotsuba,minato,tatsumi}Scenes.ts` and `{kurogane,sakuragi,arashi}Forest.ts` / `yotsubaFoliage.ts` stage each circuit's bespoke signature landmarks, ground continuity, and instanced biome foliage. | Harbour, NetworkCityPlan, NetworkRoute |
| `game/raceSetup.ts` | `RaceSetup` contract, `defaultRaceSetup()`, `raceSetupFromSearch()`, `buildMultiplayerSetup()`, deterministic seed derivation and Node-safe `buildRaceWorld(setup)`. Node-safe. | tracks/registry, grid, CarPhysics, PhysicsWorld, AIDriver |
| `tracks/registry.ts` | Track registry for all 8 playable circuits (`c1-shinkai-bay`..`c8-kazan-steelworks`) plus test fixtures (`test`, `elevation`, `junction`); `getTrackDef()` / `findTrackDef()` / `cityDecoratorFor()`. Node-safe. | Track, FlatRoute, NetworkRoute, track defs |
| `game/world.ts`, `events.ts`, `system.ts`, `stepSystems.ts`, `systems/` | World, bus, system interface, fixed-step systems and per-frame systems (with `raceHud.ts` decomposed into Node-safe `raceHudFormat.ts` + DOM `raceHudWidgets.ts`). | CarPhysics, PhysicsWorld, AIDriver, Track |
| `physics/groundIndex.ts`, `trackGround.ts` | Allocation-free f64 ground queries, sampled road ribbon and world floor (Node-safe) | Route barrier runs |
| `physics/rapier.ts` | Imports Rapier; `initPhysics()` compiles its WASM once (awaited by `main.ts` and `test/setup.ts`). Node-safe. | Rapier |
| `physics/PhysicsWorld.ts` | The Rapier world: zero gravity, the fixed timestep, the static wall colliders. `step(dt)`, `wallContact` (touching wall + normal at the current pose), `impulseBetween` and `touching` for a collider pair; independent `addGround`/`groundBelow` and ground-index rebuild on reset. Node-safe after init. | rapier, trackWalls, trackGround, groundIndex, Track |
| `physics/trackWalls.ts` | Local barrier clearance (`wallLine`) and collider bands from shared route barrier runs, retaining legacy vertex/index order. Node-safe. | Track, route |
| `game/grid.ts` | Starting grid slots | AI and track config |
| `track/Track.ts` | Structural route interface with legacy sampler access, and the `LegacyLoop` constructor export. Node-safe. | LegacyLoop, SampledRoute, route |
| `track/route.ts` | Road edge/profile, section, lane, barrier run/gap, junction/connector/blocked-arm, shortcut/edge metadata, hint and race-route contracts; reusable section/projection output factories. Node-safe. | none |
| `track/routeBuilder.ts` | Shared Node-safe analytical plan/vertical chain helpers (`Cursor`, `addLine`, `addArc`, `chainPlan`, `verticalTransition`, `verticalDip`, cutouts, chain sampling) used by C2–C8 `*Def.ts`. | route |
| `test/circuitTestHelpers.ts`, `scripts/plan-course.mjs` | Shared circuit road-clearance/invariant/pack helpers and unified `--track=<id>` NetworkRoute planner/validator CLI. | NetworkRoute, tracks/registry |
| `track/SampledRoute.ts` | Abstract base of the two flat routes: the sampled-centreline machinery they used to copy. `nearestIndex`, `wrapIndex`, both `project` forms, the section frame (`position`, `tangent`, `right`, `up`), `sampleAt`/`sectionAt`/`curvatureAt` lookups and `buildBarriers()`. Four hooks stay per route: `wrapS`, `locate(s)`, `distanceAlong(segment, u)`, `writeProfile`. Also owns `TrackProjection`. Node-safe. | route |
| `track/LegacyLoop.ts` | `SampledRoute` for one periodic edge and forward traversal of `TRACK_POINTS`: the Catmull-Rom uniform sampler and curvature, the fixed `halfWidth` profile read at query time, and lazily rebuilt barrier runs. Node-safe. | three (curve maths only), track config, route, SampledRoute |
| `track/FlatRoute.ts` | `SampledRoute` that compiles a flat periodic cubic edge and metre-based profile keys: Bézier sampler with boundary samples, keyed interpolated profiles, barrier runs built once. Retains explicit boundary distances in `sampleS`. Node-safe. | three (curve maths), route, track config, SampledRoute |
| `track/testTrackDef.ts` | Named cubic spans, profiles, lane IDs and width/lane overrides for the optional test fixture. Node-safe. | route types |
| `track/NetworkRoute.ts` | Multi-edge 3D `RaceRoute` compiler and runtime: compiles all physical edges (route + off-route) and authored junctions (`compiledEdges`, `junctions`), plan curves (`line`/`arc`/`cubic`), parabolic vertical profiles, keyed profiles, jump flags, barrier-gap boundary samples, reverse traversals, shared seam vertices, open/joined barrier runs with kerb-return corners, and 3D spatial-grid hinted projection on `route[]`. Node-safe. | route, routeValidator |
| `track/routeValidator.ts` | Authoring validator for `NetworkRoute`: profile/barrier bounds, vertical continuity, 1 mm seam & closure checks, 9 C1a network/junction rules (approach plane/grade, patch seam & star-shapedness, lane connector geometry/direction/non-folding radius, barrier gap ownership & `>= 0.25 m` barricade overlap, all-network stacked-deck clearance over off-route edges/patches/aprons, T6 off-route reachability, jump overshoot warning, blind-crest braking warning, shortcut tag validity) and crest launch-speed reporting. Node-safe. | route types |
| `track/elevationTrackDef.ts` | Authored 2.252 km figure-eight elevation fixture from decision 0011 §8 (`startS = 130 m`, street y=0, bridge y=8, jump crest top 10.10 m). Drivable with `?track=elevation`. Node-safe. | route types |
| `track/shinkaiBayDef.ts` | Shinkai Bay Circuit (`?track=c1-shinkai-bay`, C1b): 2.650 km, 21 race edges + off-route `midtownBranch` (`shortcut: { rejoinsAt: 'rampApproach' }`), junctions J1–J6 (each race pass is a `via` edge inside its patch; J2/J5/J6 patches hold only the first 45–53° of the turn so they stay star-shaped), 7 blocked arms, districts, authored tunnel, soundwalls, `noTrafficSpawn` on the jump, 5 landmarks, 3 overheads and the bay. The only copy of the layout: `scripts/plan-city-circuit.mjs` imports it to validate and draw `plan.svg`. Node-safe. | route types |
| `track/junctionTrackDef.ts` | Authored 1.208 km junction fixture (`?track=junction`): open 3-way fork (`J1`), off-route `shortcutBranch` (`shortcut: { rejoinsAt: 'southStraight' }`), rejoin junction (`J2`), and `2.5 m` recessed blocked side street (`J1-east`). Node-safe. | route types |
| `track/routeGround.ts` | Track-side `buildRouteGroundMesh(route)` producing shared-vertex `{ vertices, indices }` road-surface triangles across all physical edges, star-fan junction patches (reusing exact f64 `(L, R)` mouth vertices, skipping covered internal via-edges) and blocked-street aprons (`barricadeSetback + 2 m`) in `GroundIndex` format. Node-safe. | NetworkRoute |
| `track/DrivingRoute.ts`, `networkGeometry.ts`, `networkMesh.ts` | Runtime flat/network union; Node-safe capped barrier-run colliders, recessed blocked-street barricade boxes, and optional slab/pier structures (visual-only on junction/city routes); Three.js network dispatcher (`presentation: 'fixture' \| 'city'`, routing `'city'` tracks (`junction`, and `elevation` since C1a-4) to `networkCityMesh.ts`) | Track, NetworkRoute, routeGround, networkCityMesh, streetStyle |
| `track/circuitVisualThemes.ts`, `circuitBarrierThemes.ts` | Node-safe lookup tables consolidating all 8 road/circuit visual themes (`circuitVisualThemes.ts`) and 8 barrier visual themes (`circuitBarrierThemes.ts`: soundwalls, delineators, guardrails/solid barriers, trim/accent specs). | `route.ts` (types) |
| `track/streetStyle.ts`, `roadTextures.ts`, `roadSurfaceThemes.ts`, `startPortals.ts`, `networkCityMesh.ts` | Per-circuit 3D street look split into acyclic layers (`roadTextures.ts` → `streetStyle.ts`; `networkMeshGeo.ts` → `networkBarrierMesh.ts` & `networkMarkingsMesh.ts` → `networkCityMesh.ts`): 8 road/wet-reflection/kerb/marking themes, per-edge surface inlays & expansion joints, cat's-eyes, 8 visual barrier themes with per-edge overrides over 4 m colliders, sound walls, junction patches, and 8 bespoke start/finish portals, driven by `circuitVisualThemes.ts`. | NetworkRoute, circuitVisualThemes, trackMesh |
| `track/trackMesh.ts` | Sunlit slate asphalt, light-concrete urban kerbs, sub-bloom amber-yellow/white lane markings, precast concrete Jersey barriers (collider-aligned inner faces + merged 3D top/outer concrete body + single thin cyan/magenta accent line), 10 m instanced amber/white reflector delineators, single emerald-green Start/Finish steel truss gantry at `track.startS`, and asphalt checker strip (DOM canvas textures, per-sample elevation ready, live `refreshTrackMaterials()`) | Track, RENDER |
| `car/carStats.ts`, `cars.ts` | Node-safe `CarStats` + `CarDef` manifest (15-car roster stats, prices, marque crests, and engine voice specs); `getCar` safely resolves dev ids. | carConfig (palette) |
| `car/CarPhysics.ts` | Owns independent mutable `stats` (copied once at construction), the car state, its Rapier body and the public surface (`drive`, `placeAt`, `speed`, `s`, `CarContact`), plus `stepCars` and `senseCars`, which run the physics and sensing halves of the step for all cars (see "Car physics modules") | the car modules, PhysicsWorld, Track |
| `car/ground.ts` | Grounded vertical velocity, takeoff prediction, airborne gravity, landing clamp and coyote timer. Node-safe. | car config, carBody, PhysicsWorld |
| `car/handling.ts` | Steering ramp and yaw, the grip model ([decision 0002](decisions/0002-arcade-grip-model.md)), longitudinal accel/brake/drag, drift detection. Produces the new velocity; takes `boosting` and `vmax` from nitro. Node-safe. | car and nitro config |
| `car/collision.ts` | The wall response, given Rapier's contact normal: bounce, scrub, nose nudge along the wall, `wallImpact`. Car-vs-car bumps are Rapier's. No nitro or near-miss logic. Node-safe. | car config |
| `car/proximity.ts` | Near-miss sensing: wall gap, car-in-range, relative speed. Node-safe. | carBody, Track |
| `car/nitro.ts` | Meter, drain, `boosting`/`vmax`, drift + wall near-miss fill, car near-miss fill. Node-safe. | car and nitro config |
| `car/carBody.ts` | The car footprint and body: capsule size (`CAR_HALF_WIDTH` 1.1, `CAR_HALF_LENGTH` 1.5), car restitution, CCD prediction, `wallLimit(track)`, `createCarBody`. Node-safe after init. | rapier, trackWalls, Track |
| `car/Car.ts`, `carMesh.ts`, `landingSpring.ts` | Visuals, paint/glass, shadows, interpolation and root slope/airborne attitude; event-driven damped chassis compression relative to wheels, cleared on takeoff/placement/restart. `visualsSystem` owns landing/takeoff subscriptions and disposal; no physics changes. | CarPhysics, CAR, RENDER, bus |
| `car/crews.ts`, `render/streetCulture.ts`, `render/cityMotion.ts` | Shared crew palettes and vinyl patterns, Shinkai workshops and sign atlas, race-clock transit, activity rigs and tunnel effects. | Three.js, NetworkCityPlan, World |
| `render/transit.ts`, `render/transitArt.ts` | Node-safe elevated transit route compiler/sampler (`Naru`, `Akiba`, `Shuto`) and viaducts, portals, articulated carriages and Naru platform doors/signals. | Harbour, cityPlan, Three.js |
| `render/cityActivity.ts` | High-preset environmental motion: 4 distinct drones with spinning rotors/nav lights, downtown cloth flags and broadcast cameras, harbour crane trolleys, rocking boats and upright wheel gondolas. | Harbour, crews, RaceState, Three.js |
| `render/startFestival.ts` | Shinkai grid structures, façade artwork and start lights driven by the HUD countdown events through cityMotion. | Harbour, StartArea, RaceState |
| `car/models/crewDecals.ts` | Builds shared crew texture atlases, maps graphics onto each model's panels and adds stock plate lettering. | Three.js, crews, model kit |
| `render/futureArchitecture.ts`, `render/mediaDisplays.ts` | Fit district towers and curved displays to occupied lots and animate shared campaign artwork on the city clock. | Harbour, city plan, crews, Three.js |
| `render/tuningGarages.ts` | Crew headquarters (`REDSHIFT`, `PIXEL RIOT`, `APEX//01`), dedicated workshop atlas, shader-animated Akiba shutter/signage and drift-corner rubber buildup. | Harbour, city plan, crews, meetCars, Three.js |
| `render/smartInfrastructure.ts` | Shinkai street technology, Shuto Skyway fittings, barrier delineators, overhead sun/shade portals and Bay Tunnel engineered interior with shader-driven fan rotors and travel-direction sequential lights. | Harbour, city plan, networkDecor, Three.js |
| `render/tunnelLighting.ts` | Node-safe Bay Tunnel spatial sampler and `tunnelSequenceIntensity` driving smooth portal contrast, arch rib rhythm and elevation-local bodywork lighting. | cityPlanning |
| `car/models/`, `car/customization.ts`, `car/showroom.ts` | Procedural models, wheel/body-kit/paint loadouts, standalone and menu previews, idle/orbit cameras and Bay 07 studio stage. | Three.js, RENDER |
| `ai/AIDriver.ts` | Pure-pursuit racing AI: per-driver cornering/braking/speed character, side-by-side overtaking with capsule clearance and hysteresis, wall-safe small mistakes, legal-split selection, straight-line nitro, stuck reset, and per-driver seeded RNG. | Track, CarPhysics (read), carBody |
| `game/systems/dda.ts`, `ai/dda.ts` | After race progress, measures clean sectors against a calibrated Shinkai/default-car reference; publishes per-race requests and diagnostics for bounded rival assistance. | world, events, AI config |
| `game/systems/rivalAssistance.ts` | Before driving, sends confirmed player-to-rival race gaps to bounded competitive catch-up; reset hooks clear intent. | world, AIDriver |
| `ai/racing.ts` | Pure corner/braking-runway planning, gradual pursuit intent and stable squeeze priority; registry `rivalPace` opts competitive circuits into `COMPETITIVE_AI`; driving supplies confirmed gap to the next unfinished racer. | route, carStats, aiConfig |
| `camera/ChaseCamera.ts` | Follows the car's interpolated transform with smoothed elevation, slope look-ahead and read-only ground clearance (`PhysicsWorld.groundBelow`) | Car, PhysicsWorld |
| `render/cityGrid.ts`, `cityPlan.ts`, `networkCity.ts` | C1a-4 city on 3D `NetworkRoute`s with `presentation: 'city'`. `cityPlan.ts` (Node-safe) rasterises roads, junctions, stubs and decks into the `Occupancy` grid and plans landmarks, overheads, tunnels, lamps, buildings and streetscape; `networkCity.ts` emits the plan into the city kit, with `reserve`/`decorate` hooks. Flat routes keep `city.ts`. | NetworkRoute outputs, `RENDER`, city kit |
| `render/districtPasses/`, `cityPlanning.ts`, `cityPlanTypes.ts`, `harbourArt.ts`, `stationArt.ts` | Passes keyed by name share district tags. `cityPlanTypes.ts` holds Node-safe plan types/tunables/PRNG; `cityPlanning.ts` holds `RoadLookup`, `RunWalker` and rasterisers. Akiba, boulevard, docks, waterfront and station replace lots; Skyway adds roof equipment and tunnel portals. | cityPlan, authored track areas |
| `render/districts.ts`, `buildingKit.ts` | Node-safe district rules guide cityPlan placement. The shop kit emits modular frontages, rooftop details, pavement furniture and wired utility poles into shared city batches. | cityPlan, cityKit, streetscape |
| `render/surfaceShader.ts`, `signTypography.ts`, `horizonBackdrop.ts` | Shared triplanar PBR surface/terrain/tunnel-liner shader injectors (+0 draw calls), multi-font storefront & circuit portal Canvas branding library, and single-draw-call distant horizon backdrop rings. | Harbour, circuit kits, environment, shopArt |
| `render/groundContinuityPlan.ts`, `render/groundBiomeSpecs.ts`, `render/groundMaterial.ts` | Reusable Node-safe 3D bank/mound/patch terrain builders with exact 2D cutout-polygon triangle exclusion (`GroundMeshBuilder`), per-circuit biome data specs (`groundBiomeSpecs.ts`), plus opt-in two-scale world-space biome ground & per-circuit pavement shaders for all 8 playable circuits C1–C8 (legacy fallback unchanged for fixtures, flat routes & showroom). | environment, networkCity, circuit terrain passes |
| `render/spatialChunk.ts` | Node-safe XZ spatial chunking (`spatialChunkMesh`, `spatialChunkInstanced`, `spatialChunkRoadGroup`) splitting large static world/barrier/instanced batches into 240 m sectors for camera & 180 m shadow frustum culling. | cityKit, networkCity, Game |
| `render/roadsideKit.ts` | Reusable 0–15 m biome foreground roadside strip emitter (`canyon`, `industrial`, `expressway`, `urban`, `oldTown`) with strict 3D road-envelope clearance (`isClearOfRouteEnvelope`). | circuit kits |
| `render/districtPasses/brandRoster.ts` | Curated 140+ Japanese/English district brand roster across 6 regional pools + spatial non-repeating `BrandAllocator`. | storefrontKit, streetFacades, districts |
| `render/districtPasses/storefrontKit.ts` | Orientation-aware multi-tenant storefront (`emitStorefrontBay`), back-alley party walls (`emitBackAlleyFace`), and 10 non-box urban massing archetypes (`emitAuthoredBlock`). | districtBuildings, circuit kits |
| `render/networkDecor.ts`, `networkDecorPlan.ts`, `networkDecorTypes.ts` | C1a-5 decor split into Node-safe types (`networkDecorTypes.ts`), Node-safe planner (`networkDecorPlan.ts`), and Three.js emitter (`networkDecor.ts`): places markings, barricades, viaducts, tunnel portals, jump dressing, signs, street props and waterfront on `'city'` routes via `networkCity.ts` hooks. | NetworkRoute outputs, cityPlan, city kit emitters |
| `render/instancedFoliage.ts`, `render/instancedTownFoliage.ts` | Reusable Node-safe GPU-instanced organic foliage & craft kit (asymmetric cedars, windswept black pines, fern/hydrangea clusters, bamboo groves, pampas grass, basalt outcrops, seawall tetrapods, plus arching/upright sakura, weeping willows, Japanese maples & azalea garden shrubs) with look-responsive shading, Low-preset thinning, and full disposal. | `RENDER`, `surfaceShader` |
| `render/sakuragiKit.ts`, `render/districtPasses/sakuragi*.ts` | C7 art kit & district passes (`sakuragiTerrain.ts` wooded Pagoda massif, canal parks, watertight building keepouts & spatial height sampler; `sakuragiForest.ts` 7 GPU-instanced Japanese foliage layers with 3D clearance & sightline oracle; `sakuragiDistrict.ts` roof-to-roof machiya & courtyard infill; `sakuragiStreets.ts`/`sakuragiScenes.ts`/`sakuragiCanal.ts` heritage streetlamps, Festival Market, Kura, Warren-truss overpass, bascule drawbridge & Tram Depot). | NetworkRoute, cityPlan, Harbour, cityKit, instancedFoliage |
| `render/kuroganeKit.ts`, `render/kuroganeMotion.ts` | C2 art kit & competitive-timed transit rig (`c2-kurogane-ridge`): terraced retaining walls, cliff colonnade, split divider/gantry, cable-stayed pylons/stays, 95 m Coastal Observatory Spire, causeway pits, wind turbines, Ridge Coastal Express, and bay ferries. | NetworkRoute outputs, Harbour, cityPlan, cityKit |
| `render/districtPasses/kurogane*.ts` | C2 area-by-area district passes (`kuroganeArea` whole-footprint zoning/height-caps, `kuroganeTerrain.ts` continuous volcanic ridges + outer horizon bowl + spatial height sampler, `kuroganeForest.ts` GPU-instanced cedar/pine forest, understory, basalt crags & seawall tetrapods, `kuroganeArt.ts` 32-tile canvas atlas, S0 paddock/grandstand/timing tower/cars, S1-S3 `norimen` crib retaining works/overlook PA/station/split core/skyline hero towers, S4 terraced village/Torii steps/drift rubber, S5-S6 plaza/marina/yachts/hotels/terraced coastal village) wired into `cityPlan`, `kuroganeKit`, `kuroganeMotion`, and `networkCity`. | NetworkRoute, cityPlan, Harbour, cityKit, instancedFoliage, meetCars, meetPeople |
| `render/` | Look and city art, all visual only. `environment.ts` (sky, lights, fog, ground; builds the city; player-following High sun shadows with texel snapping and race-lifetime cleanup), `lookPresets.ts` + `trackLookOverrides.ts` (time-of-day, biome presets, and per-circuit atmosphere overrides), `buildingMaterials.ts` + `facadePainters.ts` / `buildingGeometry.ts` / `buildingPrefabs.ts` + `buildingArchetypes.ts` (instanced building kit), `landmarks.ts`, `streetscape.ts` + `streetProps.ts`, `infrastructure.ts` + `tunnelEmitter.ts`, `cityProps.ts`, `junctionMarkings.ts`, `barricades.ts`, `viaduct.ts` (emitters), `cityKit.ts` (batching + zero-leak dispose), `city.ts` (router/lifecycle) + `flatCity.ts` (legacy flat-route placer), `postfx.ts` (RenderPass → bloom → one output pass doing tone map, sRGB and grade; MSAA depth resolve off; High/Low presets), `gpuClass.ts` (Node-safe GPU classifier and `?gfx` resolution). | Track, `RENDER` |
| `car/drivetrain.ts` | Cosmetic gear and rpm from speed and throttle. Node-safe. | drivetrainConfig |
| `audio/audioCurves.ts` | Pure pitch, gain and filter curves. Node-safe. | audioConfig, drivetrainConfig |
| `audio/evCurves.ts` | Pure electric-car curves: motor and gear whine pitch from road speed, inverter whistle, sport-sound layer, tyre roar, low-speed warning hum; gains from speed and throttle. Node-safe. | audioConfig |
| `audio/engineMix.ts` | Pure maths for the sampled engine: rpm crossfade weights, playback rate, on/off-load blend. Node-safe. | none |
| `audio/engineSamples.ts` | Manifest of the engine loops (file, rpm, on/off load) and their load status. Node-safe data. | none |
| `audio/raceStage.ts`, `raceMusic.ts`, `raceSfx.ts`, `garageSfx.ts`, `uiSfx.ts`, `roadSounds.ts`, `menuSound.ts`, `nitroSound.ts` | Car voices, spatial mix, reflections, Day/Night race playlist, gameplay SFX, Garage SFX, shell UI/Pause/Results SFX, recorded effects, showroom ambience and nitro envelopes. | Web Audio, audioConfig |
| `audio/landmarkAudioPlan.ts`, `audio/landmarkAudio.ts` | Node-safe localized landmark audio source definitions, indoor/outdoor enclosure crossfade math, and Web Audio spatial ambience/accent controller for all 8 circuits (owned by `RaceStage`). | DrivingRoute, renderConfig, audioConfig, Web Audio |
| `audio/AudioEngine.ts` | The Web Audio graph and one-shots: the three engine voices, loads the engine loops. Browser-only. | audioCurves, evCurves, engineMix, engineSamples |
| `camera/cameraFx.ts`, `render/speedLineCurves.ts` | Pure shake, lag and speed-line maths. Node-safe. | configs |
| `debug/devTools.ts` | Tuning GUI and telemetry loaded with `?dev`. Its console showcase loads on demand. | the configs, lil-gui |
| `debug/routeOverlay.ts` | Dev-only route authoring overlay (`O` key + `Debug → Route overlay (O)`): Node-safe static geometry builder (`buildRouteOverlayStatic`) + lazy browser-only per-frame system (`routeOverlaySystem`) | NetworkRoute, route, world |
| `input/Keyboard.ts`, `gamepad.ts`, `PlayerInput.ts`, `splitBindings.ts` | Keyboard, splitscreen P1–P4 key zones, and gamepad into `DriveInput` (`gamepad.ts` and `splitBindings.ts` are pure and Node-safe); shared press handlers for reset, restart, FX, mute. | inputConfig |
| `net/`, `relay/`, `scripts/mp-relay.mjs` | Host-authoritative Multi-PC netcode: binary codecs, prediction/interpolation, bounded WebSocket connections and room lifecycle; Cloudflare Worker serves the game assets and Durable Object relay at one address, with a separate Node relay for development. | world, CarPhysics, GameBus |

### Config files

One per area; the lil-gui panel edits them live, so read values at the point of use.

| File | Exports |
|---|---|
| `car/cars.ts` | Per-car stats templates; live sliders edit only `world.player.phys.stats` |
| `car/carConfig.ts` | `CAR` shared world/air rules, legacy radius, `CAR_COLORS` |
| `car/nitroConfig.ts` | `NITRO` shared refill rules and sensing distances |
| `ai/aiConfig.ts` | `AI` |
| `camera/cameraConfig.ts` | `CAMERA` |
| `render/renderConfig.ts` | `RENDER` |
| `track/trackConfig.ts` | `TRACK` (width, sampling and wall height; start distance belongs to each route) |
| `car/drivetrainConfig.ts` | `DRIVETRAIN` (gear ratios, shift points; cosmetic) |
| `audio/audioConfig.ts` | `AUDIO` (volumes, mute, sound-design curve parameters) |
| `game/raceConfig.ts` | `RACE` (`laps`, `countdownSeconds`, `finishGraceSeconds`, `cooldownSpeedMul`, `gapMarkerSpacing`, `wrongWaySeconds`, `wrongWayMinSpeed`, `wrongWayClearSeconds`; `?laps=N` overrides `laps`) |
| `input/inputConfig.ts` | `INPUT` (stick radial deadzone, steer curve exponent, trigger deadzone, rumble on/off, global strength and per-event rumble strengths) |

The camera effects live in `CAMERA` and the speed lines in `SPEED_LINES` (in `render/renderConfig.ts`).

## Audio assets and loading

The default electric voice is pure synthesis and needs no assets. The rest of this section is about the recorded petrol loops (the `samples` voice).

- **Where.** Static audio lives in `public/audio/`, which Vite serves as-is (no import, no hashing). The engine loops are `public/audio/engine/{on,off}_{low,high}.wav` (one engine, ~2500 and ~6250 rpm, full load and zero load): 16-bit mono 48 kHz WAV (not MP3, whose encoder padding makes loops click). `CREDITS.md` next to them gives source, author, licence and edits for each. Only CC0 or public-domain files, because the repo is public.
- **Manifest.** `audio/engineSamples.ts` lists each loop's file, its measured rpm and whether it is on-load or off-load. Adding or swapping a loop means editing the manifest and CREDITS.md; the test checks they match the files.
- **Preparing loops.** `scripts/prepare-engine-loops.mjs` (plain Node) turns the raw recordings into loops: high-pass, resample to 48 kHz, pick an in-phase loop point, crossfade the seam, one common gain. `analyze` prints spectrum peaks for measuring rpm. The raw files are not committed.
- **Loading.** `AudioEngine`'s constructor (the first key press or click) fetches and decodes every loop with `decodeAudioData`, then starts one looping `AudioBufferSourceNode` per loop, each with its own gain; they run for the whole session. Until decoding finishes, or if any file fails, the synth placeholder plays and one `console.warn` is logged. `ENGINE_SAMPLE_STATE.status` (`idle`, `loading`, `ready`, `failed`) feeds the HUD's ENG tag.
- **Per frame.** Each set (on, off) is crossfaded by rpm with equal-power weights over the two nearest loops, every loop's `playbackRate` is `rpm / loopRpm` (clamped by `sampleMaxPitchUp/Down`), and the two sets are blended by smoothed throttle. Only `AudioParam`s are nudged; no nodes are created per frame.

## Physics world

Cars are Rapier rigid bodies with our arcade handling on top ([decision 0009](decisions/0009-rapier-car-bodies.md); Rapier chosen in [0003](decisions/0003-rapier-for-crashes.md)).

- **Init.** Rapier is `@dimforge/rapier3d-compat` (WASM inlined as base64). `initPhysics()` compiles it once and is async. `main.ts` awaits it before `new Game(...)`, and the tests await it in `test/setup.ts` (Vitest `setupFiles`). Nothing may create a `PhysicsWorld` before that.
- **One world.** `Game` creates one `PhysicsWorld(track)`: zero gravity, the fixed timestep, the two walls, and an independent f64 ground index. Every `CarPhysics` gets it in its constructor and adds a body to it. `world.physics` is that world.
- **Walls.** Each wall is one static, closed triangle-mesh band built by `physics/trackWalls.ts` from the route's shared barrier run. The legacy inner faces remain at ±13.4 m, with 3 m outward thickness and collider bounds Y = ±2 m (independent of the 1.2 m visible wall). It has no friction and no restitution in Rapier: Rapier only stops the car, and the wall feel is ours.
- **Car body.** A dynamic body has free translation on slopes and in flight. Y locks while grounded exactly at the height of a level support. The actual lock changes only on transitions. All rotations stay locked and handling owns heading. The collider is a capsule 2.2 m wide and 3 m long, with unit mass, no friction, restitution 0.3, and 1 m of soft CCD so fast contacts are caught the step they happen.
- **Ground geometry.** `PhysicsWorld.addGround(vertices, indices)` snapshots f32 mesh arrays and indexes them in the Node-safe `physics/groundIndex.ts`. `physics/trackGround.ts` builds the invisible road ribbon directly from the same sampled barrier runs used by the walls, from left face to right face, including a shared-vertex periodic seam. A widened `openTrack()` is captured at world construction too. A second mesh is a y = 0 world floor spanning XZ = +/-20 km, added after the road. `reset()` rebuilds the index from these saved road/floor/custom mesh snapshots, rather than resampling potentially changed track settings. Visible meshes are untouched.
- **Ground query.** `groundBelow(x, yTop, z, maxDrop, out)` returns a boolean and writes `{ y, nx, ny, nz }` into caller-owned `out` only on a hit. An 8 m uniform XZ grid holds triangle candidates; triangles spanning more than 16 cells use an always-check list. Setup copies vertex values and precomputes plane normals in f64 by cross product, normalization and an upward flip. Queries use f64 barycentric containment (inclusive edges with dimensionless epsilon 1e-10), solve the plane height, and select the highest surface in the exact closed interval `[yTop - maxDrop, yTop]`. Equal computed heights choose the lowest global triangle index. No height/normal tolerance or snapping is used: all-y=0 triangles return exactly `{ y: 0, nx: 0, ny: 1, nz: 0 }`, including the 20 km floor. Candidates are merged in index order without a temporary array; reaching the mesh's conservative height ceiling or `yTop` permits an exact early exit. Queries allocate nothing in our code and call no Rapier API, so there are no Rapier ray-result allocations either.
- **Collision groups.** Cars remain membership CAR/filter CAR|WALL; walls remain membership WALL/filter CAR. GROUND=4 and PROBE=8 stay reserved. Ground is entirely outside Rapier: it adds no collider, contact pair, impulse or `touching` entry, and changes no collider insertion order. Rays beside walls or through cars see only our ground mesh data.
- **Why our own ground query.** Rapier 0.21.0 ray hits on flat f32 trimeshes introduced ~1e-7 height drift and returned `featureId = 0` for stacked disjoint faces, so ground probing uses our own f64 `GroundIndex` (decision 0011). When every mesh vertex is at `y = 0`, the permanent floor handles flat queries directly without scanning triangles.
- **Floats.** Rapier positions are f32, so `x, z` carry f32 rounding (61 µm at ±650 m). Heading and velocity stay f64 in `CarPhysics`.

## Car physics modules

`CarPhysics(track, physics, stats = DEFAULT_CAR.stats, opts?)` owns a per-instance stats copy and its Rapier body. Handling, collision, nitro and AI read those values in place; ground reads shared `CAR` world rules. Race teleport guards use the entrant's own speed/boost stats. Restart retains the same stats object and restores its `startingNitro`. No new per-tick allocations. See [0013](decisions/0013-per-car-stats.md).

`?car=<id>` resolves the player definition in `main.ts`; `Game` passes it only to the player and binds tuning to that instance. Camera uses player `maxSpeed`; cosmetic gearboxes and player audio use `presentationSpeed`, scaling speed by `DRIVETRAIN.referenceMaxSpeed / player.stats.maxSpeed` (authored reference 70 m/s). Body roll uses each car's own stats; HUD speed stays physical.

`CarPhysics` owns the state and its Rapier body; each part is plain functions over it, typed with a narrow interface (or `Pick<>`) that shows what it reads and writes. One fixed step runs in three parts, because all cars share one Rapier step:

**`CarPhysics.drive(input, dt)`** (driving system, per car):

1. **steer/yaw** (`handling.steerAndYaw`), turns the heading and returns the step's grip
2. **grip** (`handling.applyGrip`), returns the body frame and forward/lateral speed
3. **nitro drain** (`nitro.drainNitro`), sets `boosting`, returns `vmax`
4. **longitudinal** (`handling.longitudinal`), sets `slip`, `drifting`, `fwdSpeed`, the new velocity
5. **vertical motion** (`ground.driveGround`) follows the support tangent plus the one-step ride-height correction while grounded. In flight it applies `CAR.gravity` and tests for crossing the surface under the car. A crossing clamps the step to the road height at its destination and records the unclamped closing speed along the normal. The f64 velocity remains authoritative. If rounding the command through Rapier's f32 substeps would undershoot touchdown, the body receives a conservatively rounded command.
6. **write the body** with heading and all three velocity components

**`stepCars(physics, cars, dt)`** (physics system, all cars):

1. **Rapier step**: `world.step()` moves every body and resolves walls and car contacts
2. **car contacts**: per live pair (in car order), the solver's normal impulse; above 0 it is a `CarContact`, and the pair is marked as touching (`touching` also catches resting contact within 5 mm)
3. per car, **`afterStep`**:
   - read all three position components from the body
   - apply the pair impulse. `PhysicsWorld.impulseBetween` returns the summed impulse and raw impulse-weighted normal. `stepCars` uses the original XZ normalization for two Y-locked cars and the full XYZ normal whenever either is free. Only an unsupported car adds the vertical impulse
   - project onto the track and apply wall response for side contacts. A wall normal with `|ny| > 0.5` identifies a top or underside. Rapier stops vertical movement there, and the filter suppresses the wall hit, impact and last-wall timestamp
   - query support from 1.5 m above the body and query 0.05 s ahead on a ballistic trajectory using gravity plus crest stick. Missing support or a prediction more than 5 mm above the road releases the car. Touchdown within 5 mm ends flight and preserves horizontal velocity
   - update raw `grounded` and `airTime`. Six unsupported steps at 120 Hz set `airborne` with the default coyote time. Then synchronize the body lock, heading and velocity

**`senseCars(cars, dt)`** (nitro system, all cars):

1. **nitro fill** (`nitro.fillNitro`) per car, from `proximity.wallGap` and the time since the last wall touch
2. one pair loop for car near-misses: range check (the near-miss radius), skip pairs that touched this step, then `proximity.relativeSpeed` + `nitro.fillCarNearMiss`

Nitro fills stay per-step and continuous, read from the state. They are not driven by bus events: events are edges, so the fill amounts would change.

**Who owns what.**
- Handling owns `heading`, `yawRate` and XZ velocity in f64. The ground controller owns `vy` and the support state.
- Rapier owns the position and the contact geometry.
- The wall's glance-off (bounce, scrub, nose nudge) is ours: it is applied once, to the velocity the car hit with, after Rapier has stopped the car at the wall.
- Car-vs-car bounce is Rapier's restitution.
- **Proximity** stays ours, because Rapier reports contacts, not near-misses.
- Move a car only with `placeAt`. It sets the body's pose, zeroes its velocity and wakes it, and sets `prev*` so interpolation doesn't smear. It also clears the per-step readouts (`fwdSpeed`, `latSpeed`, `slip`, `longAccel`, `drifting`, `handbraking`, `boosting`, near-miss flags, `wallImpact`) so a frame drawn before the next fixed step sees a car at rest; the nitro meter is kept.
- The R reset (`Game.ts`) does nothing during the countdown. Otherwise it keeps the player's `s` and picks the lateral with `resetLateral` (`game/resetSpot.ts`, Node-safe): the centreline if no other car on the same deck (|dy| <= 2.5 m) is within two car lengths plus 1 m, else the nearest clear spot across the road, else the spot farthest from them. It never changes `s`, so progress and checkpoints are unaffected.

## Flat route compatibility (decision 0010)

`Track` remains the structural flat-route interface extending `RaceRoute`; AI depends directly on `RaceRoute`. `LegacyLoop` (test-only handling/parity baseline) and `FlatRoute` (`?track=test`) both extend the abstract `SampledRoute` (`track/SampledRoute.ts`), sharing nearest-sample search, `wrapIndex`, two-form `project`, section frame, `sampleAt` interpolation, and `buildBarriers()`. Each route owns a readonly `startS` (130 m on both legacy and `TEST_TRACK`) and supplies `wrapS`, `locate(s)`, `distanceAlong(segment, u)`, and `writeProfile`.

`sampleAt(s, out)` / `createSection()` and `project(x, y, z, hint?, out?)` / `createProjection()` reuse caller-owned outputs without per-step allocation. `barriers` exposes continuous side runs in the original collider insertion order (right, then left) so flat-route colliders and simulation stay bit-exact against `test/flatGolden.json`.

## Multi-edge 3D routes (`NetworkRoute`)

`NetworkRoute` (`src/track/NetworkRoute.ts`) compiles a `NetworkRouteDefinition` into a closed multi-edge 3D `RaceRoute` supporting plan curves (`line`, `arc`, `cubic`), parabolic vertical profiles (0.5 mm chord tolerance, ≤0.25 m vertical-curve spacing), keyed `RoadProfile` overrides, legal splits (`legalSplits[]`), junctions/blocked arms, tunnels, and jump ranges. `routeValidator.ts` rejects bad definitions at compile time (barrier intrusion, >1 mm seam/closure steps, stacked-deck headroom violations, invalid junctions/splits). `buildRouteGroundMesh` (`src/track/routeGround.ts`) triangulates all road surfaces, star-fan junction patches, and blocked-street aprons with shared seam vertices for `GroundIndex`.

`NetworkRoute.project(x, y, z, hint?, out?)` uses `y` and a 16 m XZ spatial grid with zero per-call allocations: a local `±20`-segment search around a valid hint succeeds when `y - surfaceY ∈ [-1, +2]` m, otherwise falling back to the 3D spatial grid (rejecting decks >1 m above the query point and preferring the highest surface beneath an airborne point).

`DrivingRoute` (`track/DrivingRoute.ts`) is the game/car boundary union `Track | NetworkRoute`. For networks, `PhysicsWorld` indexes `buildRouteGroundMesh` plus the `y = 0` floor; `track/networkGeometry.ts` builds deck-height barrier bands, slabs, piers, and underside colliders (filtering out cars whose support point is above a deck underside via cached pre-step heights + Rapier `EventQueue`). `track/networkMesh.ts` routes `'city'` tracks to `networkCityMesh.ts`.

## Key data shapes

- **`DriveInput`** `{throttle, brake, steer, nitro, handbrake}`: the one interface between drivers (keyboard, AI, future replay or network) and physics.
- **`TrackProjection`** `{index, s, lateral, tx, tz}`: everything physics and AI need to know about where a car is on the track.
- **`CarContact`** `{a, b, impulse}`: a car-vs-car bump that exchanged momentum this step, returned by `stepCars`. `impulse` is the velocity change per car along the contact normal (m/s).

## Testing

`test/` runs headless in Node through Vitest. `test/setup.ts` awaits `initPhysics()` before each test file. Tests import only the Node-safe modules: `Track`, `CarPhysics` (and the car modules it calls), `physics/*`, `AIDriver`, the configs, `game/world`, `game/events`, `game/stepSystems`, `game/restart`, `game/fx`, `car/drivetrain`, `audio/audioCurves`, `audio/evCurves`, `audio/engineMix`, `audio/engineSamples`, `camera/cameraFx`, `render/speedLineCurves` and `game/systems/{driving,physics,nitro,eventDetection,gears,race,camera}`. Not `Game.ts`, which needs a renderer.

- `test/harness.ts` simulates a car at a held speed and measures turn response.
  - `newPhysics(track)` gives a fresh `PhysicsWorld`. An `openTrack()` gets no wall colliders.
  - `stepBare` runs one fixed step for bare cars: `drive`, `stepCars`, `senseCars`.
  - `eventRig` runs one car through the real fixed-step systems and logs events.
- `test/handling.test.ts` guards the feel targets in [TUNING.md](TUNING.md).
- `test/ai.test.ts` runs a 90 s, 6-car race with seeded randomness, in one physics world, in the game's step order.
- `test/groundIndex.test.ts` checks exact flat results in both windings, sloped planes, stacked decks and probe range, insertion-order ties across the grid/large-triangle lists, shared edges/vertices, grid boundaries, copied source data and the 20 km floor.
- `test/ground.test.ts` checks road-only coverage every 0.5 m on both routes (lanes, both wall limits and actual f32 barrier edges/seam), probes through cars and next to walls, no Rapier ground contacts/touching, restart coverage, captured widened/custom meshes, persistent per-car outputs, support loss and coplanar-floor query invalidation. `test/groundController.test.ts` covers slopes, crest geometry, open lips, drops, coyote time, barrier tops and mixed car contacts. Fixed-input goldens and the full parity script also require exact flat support and zero support/look-ahead misses at every step.
- `test/physics.test.ts` guards the Rapier seam: free driving moves the body by exactly velocity × dt (to f32), the wall bounce is applied once, no tunnelling at nitro top speed at 15°, 45° and 90°, and bit-identical results from the same inputs.
- `test/track.test.ts` checks legacy geometry and projection.
- `test/testTrack.test.ts` checks the authored variable-width route, rendering/collider alignment and three seeded AI races (see B3 above).
- `test/events.test.ts` checks events fire once per transition, and that unsubscribing works.
- `test/game.test.ts` checks the wiring: `?autopilot`, nitro under autopilot, the camera shake subscriber.
- `test/drivetrain.test.ts` checks the gearbox: gears 1 to 6 in order, one `gearShift` per shift, rpm range, downshifts when braking, no hunting, no effect on physics.
- `test/wallHitEscalation.test.ts` checks the scrape-plus-hard-hit rule with scripted impacts.
- `test/audioCurves.test.ts` pins the sound curves (pitch with rpm, wind roughly speed², screech silent unless drifting).
- `test/wind.test.ts` pins the wind's buffet and whistle curves and the gust envelope (seamless loop, within ±1, slow enough not to wobble).
- `test/evCurves.test.ts` pins the electric voice: whine proportional to speed in a real EV range, gear whine at a non-integer ratio, falling inverter whistle, whine following torque with regen when lifted, tyre roar growing with speed, warning hum gone by ~30 km/h.
- `test/engineMix.test.ts` pins the sampled engine maths: equal-power crossfade, only the two nearest loops active, playback rate and its clamp.
- `test/engineSamples.test.ts` checks the loop manifest: sorted by rpm, every file exists under `public/` and is a WAV, the set is under 1.5 MB, every file has a CC0 entry in `CREDITS.md`.
- `test/camera.test.ts` checks that with FX off the shake, lag and kicks add exactly nothing.
- `test/race.test.ts` checks the race rules and restart flow: countdown hold and release, unwrapped progress and lap counting, reversing over the line, `placeAt` teleport clamping, stable positions for level cars, finish-grace finalisation, a full 2-lap all-AI race, bit-identical 30 s restart vs fresh world, zero stray events on mid-countdown/mid-race/post-finish restarts, and post-finish cool-down AI.
- `test/raceGaps.test.ts` checks prescribed-speed intervals, stable matching speeds, recorded history with a stopped leader, non-divisible lap lengths/lapping, missing history, teleports/reversing, final gaps, tuning/restart resets, curved-tangent wrong-way delay/clear behavior, spin/slow/countdown exclusions and exactly-once events.
- `test/aiRacing.test.ts` runs 2-lap all-AI races over 3 canonical seeds on both the default loop and flat test route (checking finish spread, rival-only overtakes after lap 1, rival-only contact steps, zero unforced early side switches, zero post-boost straight-line braking, AI nitro usage, zero stuck resets, and route wall limits), plus low-speed obstacle passing, `restartRace({ reroll })` and zero `Math.random()` calls while driving.
- `test/extensibilityContracts.test.ts` guards cross-registry completeness across all 8 circuits (`registry`, `circuitPlanRegistry`, `circuitArtRegistry`, `circuitMeta`, `landmarkAudioPlan`), all 15 cars (`ROSTER_DEFS`, `CAR_MODEL_META`, audio voices), and game-mode plugins (`modeRuntime`, `modeUi`).

## Flat golden traces and the parity review gate (E1)

`test/flatScenarios.ts` is the branch-owned scenario harness. It runs the real fixed-step systems at 120 Hz and records only fields present on the E1 starting main, `33af1b3`. Fixed inputs cover the TUNING.md hold/release, tap and Shift-drift runs at their documented speeds on both routes, 3 s free runs, a legacy sweeper scrape, a narrow-street scrape, and nitro-speed wall hits (legacy 15/45/90 degrees, test route 45 degrees). Handling/free runs omit walls, as in the handling tests. Scrapes and hits use the actual route walls. Fixed-input runs exclude the race system by factory identity to prevent post-finish AI from entering the golden baseline. The harness uses the real factories in the production fixed-step order; identity works against E1 main without requiring names on its system descriptors.

Every step records all specified car fields (`x, z, heading, vx, vz, yawRate, steer, fwdSpeed, latSpeed, slip, longAccel, drifting, handbraking, nitro, boosting, nearMissWall, nearMissCar, wallImpact, proj.s, proj.lateral`), touching sets with stable car indices, car contacts, and every bus emission (including gear/race events). Race snapshots include phase, clock, progress, laps, positions, standings, results, intervals and wrong-way state.

`test/flatParity.test.ts` checks one committed FNV-1a/32 hash per fixed-input scenario in `test/flatGolden.json`. `test/flatTrace.ts` hashes normalized little-endian Float64 bits: either zero becomes +0 and every NaN becomes one canonical quiet NaN. Typed structural markers, lengths and sorted keys also protect event/contact shape and ordering. **AI races are excluded from npm test's goldens.** `npm run golden:update` is the only regeneration command and is never run by tests. Any change regenerating this file must explicitly say so and explain why in its summary. E1 records the initial baseline before changing src; subsequent plumbing changes must pass it without regeneration.

For the review gate, prepare a main checkout with the same installed dependencies (PowerShell example; choose a new path):

```powershell
git worktree add --detach C:/path/to/parity-main main
Copy-Item -Recurse node_modules C:/path/to/parity-main/node_modules
node scripts/parity.mjs --base C:/path/to/parity-main
```

The script loads this branch's harness through Vite, redirecting its source imports to each checkout's own `src/`. It writes full per-step JSONL dumps under `node_modules/.cache/e1-parity/{base,branch}` and compares them exactly, reporting the first differing scenario, step (1-based), car index and field. Signed zeros compare equal, and NaNs compare equal (non-finite numbers have lossless tagged JSON representations). It also runs a seeded six-car 90 s AI race on each route, with real race systems and events; **only this gate compares AI races**. A fresh local clone of main is equivalent to a detached worktree when work must stay inside one checkout.

## Elevation, slopes & flight rules

`CarPhysics` owns `y, vy, prevY`, `grounded`, `airborne`, `airTime, landImpact`, and `support = { y, nx, ny, nz }` (decision 0011); `reset()` and `placeAt()` restore defaults. `physics/collisionGroups.ts` reserves membership bits `CAR=1`, `WALL=2`, `GROUND=4`, `PROBE=8` (cars filter `CAR|WALL`; walls filter `CAR`).

The ground-handling path supplies `longitudinal` with gravity along the nose, skipping grades below 15% when stopped without throttle. After coyote time, `steerInAir` only turns the nose within `car.stats.maxSlip` of velocity; grip, throttle, brakes, drag and drift detection stop. Nitro drains normally and adds horizontal thrust along the nose up to `vmax` ([decision 0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)); drift fill stops. Touchdown preserves horizontal velocity, and `landedAirTime` retains the completed duration for the landing step so `eventDetection` can emit `landing`.

Network near-misses require a valid projection on the current road and a barrier overlapping vertically; car proximity requires vertical separation `<= NITRO.carNearMissMaxDy` (2.5 m). `PhysicsWorld.lowestGroundY` bounds fall recovery: more than 3 s unsupported or 20 m below that bound invokes `placeAt` at the last confirmed route position without a landing event. On networks, confirmed projection and race progress freeze while airborne; landing within `landedAirTime * speed * 1.2 + 5` confirms every checkpoint crossed in flight ([decision 0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)). AI pursuit projects separately at road level during flight and enforces crest speed caps outside authored jump ranges.
