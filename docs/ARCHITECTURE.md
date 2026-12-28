# Architecture

> **Reference, not reading material.** Search for the section your task needs (`## Traffic core`, `## Physics world`, `## Testing`, the golden/parity gate) instead of reading the whole file. Add or update one short row in the Modules table when a module is added or changes its job; put measurements and history in commit messages, not here.

## Frame loop & lifecycle (`src/game/Game.ts`)

`main.ts` creates one app-lifetime `WebGLRenderer`, resolves graphics settings and routes boot to the standalone `showroom` or `ui/app.ts:runApp()`. The app loads saved settings and Garage data, shows Title/Menu, or launches directly when race URL flags are present. `runApp()` prepares each race with `Game.prepare()` (which yields frames while building), then owns transitions between showroom, screen stack and `Game`. Each race parses URL flags into `RaceSetup`; `Game` looks up the track in `src/tracks/registry.ts`, builds the world (track, physics world, entrants, optional traffic), owns the event bus and ordered system lists, and runs the loop. Setup seeds deterministically derive AI phases/seeds and traffic RNG. `Game` syncs `RACE.laps = setup.laps` so the live slider stays connected.

**Race teardown (`Game.dispose()`).** Calling `game.dispose()` tears down a race without reloading: cancels the animation loop, removes listeners, disposes systems and GUI/DOM state, closes audio, frees physics and traffic, disposes post-fx targets and race-owned scene resources. Shared app-lifetime city and car caches survive transitions. The app shell adds `window.urr.newRace(setupOverrides?)` to dispose the current Game and launch another on the same renderer.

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

**Fixed-step systems** (`game/stepSystems.ts`, `game/systems/`), in order. All nine are Node-safe and run in tests:

| # | System | Does |
|---|---|---|
| 1 | `rivalAssistance` | Updates bounded catch-up modifiers for eligible rivals before they drive. |
| 2 | `driving` | Sends player or AI `DriveInput` through shared `CarPhysics`; holds entrants during countdown. |
| 3 | `physics` | The sole Rapier `world.step()` (`stepCars`) for all race entrants. |
| 4 | `nitro` | Fills drift, wall and rival car near-miss nitro. |
| 5 | `eventDetection` | Converts state transitions and entrant contacts into bus events. |
| 7 | `gears` | Updates cosmetic per-car gears and emits `gearShift`; never feeds physics. |
| 8 | `race` | Countdown, progress, checkpoints, laps, standings, finish, intervals and wrong-way state. Entrants only. |
| 9 | `dda` | Records clean player sector pace and updates race-local adaptive assistance telemetry. |

**Per-frame systems** (`Game.ts`, `game/systems/`), in order. Browser-only; traffic visuals and audio are conditional:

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
| 15 | `raceHud` | Race overlays and announcements. `raceInstruments` builds the SVG cluster and `racerIdentity` shares resolved badges with results. |
| 16 | `routeOverlay` | Dev-only route authoring overlay. |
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
World  { track, cars, physList, physics, player, time, contacts, inputs, drivetrains, race, dda, resetHooks }
CarEntity { phys: CarPhysics, role: 'player' | 'rival', driver: AIDriver | null }
```

The browser `Car` (`car/Car.ts`) is a `CarEntity` plus visuals (`vis`). `driver` is null when the keyboard drives the car. `world.cars` and `world.physList` stay strictly scoped to the six race entrants; when traffic is active, `world.traffic` (`TrafficRuntime | null`) holds the pooled civilian `CarPhysics` slots, `TrafficPool`, `TrafficSpawner` and the shared `VehicleLookup` (`id`, `slotId`, `role: 'player' | 'rival' | 'traffic'`, `generation`, `active`, `entrant`, `phys`, collider handle map). `world.physics` is the `PhysicsWorld` every car's body lives in; `createWorld` takes it from the cars and checks they share it. `world.time` is sim seconds, advanced once per fixed step. `world.inputs` holds the `DriveInput` each car used this step (set by `driving`), and `world.drivetrains` the cosmetic gear and rpm per car (owned by `gears`); audio reads both. `world.race` (`RaceState | null`, owned by `race`) holds `phase` (`'countdown' | 'racing' | 'finished'`), `countdownLeft`, `elapsed`, `gapAhead`/`gapBehind` (seconds or null), `wrongWay`, per-car `cars` map (`progress`, `lap`, `lapTimes`, `finishTime`, `position`), live `standings`, and final `results` once finished.

**Restarting a race (`game/restart.ts`).** `restartRace(world, { reroll })` (Node-safe; `reroll` defaults to `false`) restores the world bit-identically to a fresh start: zeroes `world.time`, clears `contacts`/`inputs`/`drivetrains`, rebuilds the Rapier `PhysicsWorld` (freeing the old WASM world and recreating the static wall colliders and independent ground index), resets every entrant `CarPhysics` first (starting nitro, flags, timers, new Rapier body) and places each on its `gridSlot`, resets every `AIDriver` (preserving its seed and wobble `phase` when `reroll` is `false`, or drawing fresh ones when `reroll` is `true`), then (when `world.traffic` is present) rebuilds the disabled civilian pool bodies in ascending slot order, rebuilds `VehicleLookup` handles, rewinds or rerolls the traffic Mulberry32 streams and re-seeds the initial population before step 0, and finally invokes `world.resetHooks` so stateful systems (`eventDetection`, `race`, `driving`, and browser-side `raceHud`, `audio`, `speedLines`) clear their closure state without emitting stray events. In the browser, Enter calls `restartRace(world, { reroll: true })`, zeroes the loop accumulator, resets car visuals, syncs traffic visuals and snaps `ChaseCamera` directly behind the player.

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
| `carHit` | `{ a, b, impulse }` | Two vehicles bump (`a, b: CarHitParticipant`, each carrying `role: 'player' \| 'rival' \| 'traffic'`; entrant endpoints are exact `CarEntity` references and traffic endpoints carry `{ phys, role: 'traffic', slotId, generation }`). Emitted in logical participant order for every positive impulse; crash responses (wreck start, racer yaw kick) fire once per touching episode. |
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
| `game/modeRuntime.ts`, `ui/modeUi.ts` | First-class game-mode plugins: Node-safe `ModeSimPlugin` registry for fixed-step systems (`race`) and browser-side `ModeUiPlugin` race-finish handlers. | stepSystems, economy, screens |
| `game/configGuard.ts` | Node-safe snapshot/restore guard for `RACE` and `RENDER` look/preset fields across `Game.prepare()` aborts and `Game.dispose()`. | raceConfig, renderConfig, lookPresets |
| `ui/` | Title/Menu, screen stack, consolidated circuit UI registry (`circuitMeta.ts`), track atlas (`atlas.ts`, `landscapes.ts`), illustrated grid posters (`circuit.ts`), modular Garage/setup (`garageBrowse.ts`, `garageWorkshop.ts`, `soloSetup.ts`), and modular CSS imported by `shell.css`. | Game, showroom, input, raceSetup |
| `render/circuitPlanRegistry.ts`, `render/circuitArtRegistry.ts` | Two-layer circuit plugin architecture: Node-safe `CircuitPlanPlugin` district/pruning registry and browser-only lazy-loaded `CircuitArtPlugin` registry (`render/circuits/*Plugin.ts`) preloaded in `Game.prepare()`. | cityPlan, networkCity, cityMotion |
| `render/racePresentation.ts` | Pure Node-safe shared race presentation timeline (`RacePresentation`) driving deterministic later-lap visual variations across all 8 circuit motion rigs while keeping Lap 1 full landmarks intact. | game/systems/race |
| `car/models/modelMeta.ts` | Pure-data visual manifest (`CAR_MODEL_META`) co-locating body-kit specs, crew-decal UV panels and plate codes, compile-time exhaustive over `CarModelId`. | none |
| `meta/garage.ts`, `meta/economy.ts` | `urr.garage.v3` (migrates v1/v2) builds, owned content, cash balance, purchases and race payouts. | car/customization, race events |
| `meta/catalog.ts`, `meta/settings.ts` | Modes, 3 classes, track/car choices and `urr.settings.v1` graphics/audio/camera preferences. | tracks/registry, car/cars, render |
| `input/menu.ts` | Keyboard/gamepad screen navigation and pause/back actions. | UI screen stack |
| `car/models/` | Procedural model builders (`shapes.ts`, `extraShapes.ts`, `streetShapes.ts`, `tunerShapes.ts`, `superShapes.ts`, `wheels.ts`, `bodyKits.ts`), PBR paint/chrome/glass shaders (`kit.ts`), crew graphics and 1024 px mixed-finish liveries. | Three.js, car customization |
| `render/carMeetStage.ts`, `render/meet*.ts` | Menu parking area, workshop, display cars, animated guests and wet pavement. Showroom owns visibility, quality swaps and release. | Three.js, car models |
| `render/garageBay.ts` | Coordinates the Bay 07 shell, lighting, tools, service lift, exterior, crew corner and loadout-driven displays for Garage and car selection. | Three.js, `garage*`, `meetKit`, `meetCars` |
| `render/fx/`, `render/districtPasses/` | Driving effects and authored district scenery including `minatoLogistics` freight compounds and `yotsubaShops` modular market fronts. | Three.js, render config |
| `render/waterShader.ts` | Unified Node-safe animated water shader (`bay`, `canal`, `alpine`, `slag`) with dual-scrolling normal octaves, Fresnel live-sky reflection, sun/neon glint paths & automatic texture disposal. | Three.js, renderConfig, surfaceShader |
| `render/districtPasses/sceneryLots.ts` | Maps occupied land and road clearance for C3–C8. The C6–C8 district modules share districtBuildings and streetFacades for plot placement and facade art; `{shinkai,sakuragi,kazan,kurogane,arashi,yotsuba,minato,tatsumi}Scenes.ts` and `{kurogane,sakuragi,arashi}Forest.ts` / `yotsubaFoliage.ts` stage each circuit's bespoke signature landmarks, ground continuity, and instanced biome foliage. | Harbour, NetworkCityPlan, NetworkRoute |
| `game/raceSetup.ts` | `RaceSetup` contract, `defaultRaceSetup()`, `raceSetupFromSearch()`, deterministic seed derivation and Node-safe `buildRaceWorld(setup)`. Node-safe. | tracks/registry, grid, CarPhysics, PhysicsWorld, AIDriver, TrafficRuntime |
| `tracks/registry.ts` | Track registry including `'legacy'`, `'test'`, `'two-way'`, `'elevation'`, `'junction'`, and `'c1-shinkai-bay'`; `getTrackDef()` / `findTrackDef()`. Node-safe. | Track, FlatRoute, NetworkRoute, track defs |
| `game/world.ts`, `events.ts`, `system.ts`, `stepSystems.ts`, `systems/` | World, bus, system interface, fixed-step systems and the per-frame ones | CarPhysics, PhysicsWorld, AIDriver, Track |
| `physics/groundIndex.ts`, `trackGround.ts` | Allocation-free f64 ground queries, sampled road ribbon and world floor (Node-safe) | Route barrier runs |
| `physics/rapier.ts` | Imports Rapier; `initPhysics()` compiles its WASM once (awaited by `main.ts` and `test/setup.ts`). Node-safe. | Rapier |
| `physics/PhysicsWorld.ts` | The Rapier world: zero gravity, the fixed timestep, the static wall colliders. `step(dt)`, `wallContact` (touching wall + normal at the current pose), `impulseBetween` and `touching` for a collider pair; independent `addGround`/`groundBelow` and ground-index rebuild on reset. Node-safe after init. | rapier, trackWalls, trackGround, groundIndex, Track |
| `physics/trackWalls.ts` | Local barrier clearance (`wallLine`) and collider bands from shared route barrier runs, retaining legacy vertex/index order. Node-safe. | Track, route |
| `game/grid.ts` | Starting grid slots | AI and track config |
| `track/Track.ts` | Structural route interface with legacy sampler access, and the `LegacyLoop` constructor export. Node-safe. | LegacyLoop, SampledRoute, route |
| `track/route.ts` | Road edge/profile, section, lane, barrier run/gap, junction/connector/blocked-arm, shortcut/edge metadata, hint and race-route contracts; reusable section/projection output factories. Node-safe. | none |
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
| `track/streetStyle.ts`, `roadSurfaceThemes.ts`, `startPortals.ts`, `networkCityMesh.ts` | Per-circuit 3D street look: 8 road/wet-reflection/kerb/marking themes, per-edge surface inlays & expansion joints, cat's-eyes, 8 visual barrier themes with per-edge overrides over 4 m colliders, sound walls, junction patches, and 8 bespoke start/finish portals. | NetworkRoute, trackMesh |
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
| `render/tunnelLighting.ts` | Node-safe Bay Tunnel spatial sampler driving smooth portal contrast, arch rib rhythm and elevation-local bodywork lighting. | cityPlanning, smartInfrastructure |
| `car/models/`, `car/customization.ts`, `car/showroom.ts` | Procedural models, wheel/body-kit/paint loadouts, standalone and menu previews, idle/orbit cameras and Bay 07 studio stage. | Three.js, RENDER |
| `ai/AIDriver.ts` | Pure-pursuit racing AI: per-driver cornering/braking/speed character, side-by-side overtaking with capsule clearance and hysteresis, wall-safe small mistakes, straight-line nitro, stuck reset, per-driver seeded RNG, and traffic/wreck avoidance (`TrafficObstacle`: closing-speed sight distance, rotated footprints, closing-gap prediction, narrow-street squeeze fallback, kinematic braking for both rivals and `?autopilot`; traffic-off paths stay bit-identical) | Track, CarPhysics (read), carBody |
| `game/systems/dda.ts`, `ai/dda.ts` | After race progress, measures clean sectors against a calibrated Shinkai/default-car reference; publishes per-race requests and diagnostics for bounded rival assistance. | world, events, AI config |
| `game/systems/rivalAssistance.ts` | Before driving, sends confirmed player-to-rival race gaps to bounded competitive catch-up; reset hooks clear intent. | world, AIDriver |
| `ai/racing.ts` | Pure corner/braking-runway planning, gradual pursuit intent and stable squeeze priority; registry `rivalPace` opts Shinkai into `COMPETITIVE_AI`; driving supplies confirmed gap to the next unfinished racer. | route, carStats, aiConfig |
| `traffic/` | Phase 4 civilian traffic (all Node-safe except visuals): `trafficConfig.ts`, `laneFollow.ts`, `networkLanes.ts` (lane chains on 3D routes), `idm.ts`, `pool.ts`, `spawn.ts`, `vehicleLookup.ts`, `TrafficRuntime.ts` (pooled bodies, driving, crashes, restart); `trafficVisuals.ts` (2-draw-call instanced renderer). See "Traffic core" below. | Track, CarPhysics, PhysicsWorld, route, AIDriver (type) |
| `camera/ChaseCamera.ts` | Follows the car's interpolated transform with smoothed elevation, slope look-ahead and read-only ground clearance (`PhysicsWorld.groundBelow`) | Car, PhysicsWorld |
| `render/cityGrid.ts`, `cityPlan.ts`, `networkCity.ts` | C1a-4 city on 3D `NetworkRoute`s with `presentation: 'city'`. `cityPlan.ts` (Node-safe) rasterises roads, junctions, stubs and decks into the `Occupancy` grid and plans landmarks, overheads, tunnels, lamps, buildings and streetscape; `networkCity.ts` emits the plan into the city kit, with `reserve`/`decorate` hooks. Flat routes keep `city.ts`. | NetworkRoute outputs, `RENDER`, city kit |
| `render/districtPasses/`, `cityPlanning.ts`, `harbourArt.ts`, `stationArt.ts` | Passes keyed by name share district tags. Akiba, boulevard, docks, waterfront and station replace lots. Skyway adds roof equipment and tunnel portals. | cityPlan, authored track areas |
| `render/districts.ts`, `buildingKit.ts` | Node-safe district rules guide cityPlan placement. The shop kit emits modular frontages, rooftop details, pavement furniture and wired utility poles into shared city batches. | cityPlan, cityKit, streetscape |
| `render/surfaceShader.ts`, `signTypography.ts`, `horizonBackdrop.ts` | Shared triplanar PBR surface/terrain/tunnel-liner shader injectors (+0 draw calls), multi-font storefront & circuit portal Canvas branding library, and single-draw-call distant horizon backdrop rings. | Harbour, circuit kits, environment, shopArt |
| `render/groundContinuityPlan.ts`, `render/groundMaterial.ts` | Reusable Node-safe 3D bank/mound/patch terrain builders with exact 2D cutout-polygon triangle exclusion (`GroundMeshBuilder`), plus opt-in two-scale world-space biome ground & per-circuit pavement shaders for all 8 playable circuits C1–C8 (legacy fallback unchanged for fixtures, flat routes & showroom). | environment, networkCity, circuit terrain passes |
| `render/spatialChunk.ts` | Node-safe XZ spatial chunking (`spatialChunkMesh`, `spatialChunkInstanced`, `spatialChunkRoadGroup`) splitting large static world/barrier/instanced batches into 240 m sectors for camera & 180 m shadow frustum culling. | cityKit, networkCity, Game |
| `render/roadsideKit.ts` | Reusable 0–15 m biome foreground roadside strip emitter (`canyon`, `industrial`, `expressway`, `urban`, `oldTown`) with strict 3D road-envelope clearance (`isClearOfRouteEnvelope`). | circuit kits |
| `render/districtPasses/brandRoster.ts` | Curated 140+ Japanese/English district brand roster across 6 regional pools + spatial non-repeating `BrandAllocator`. | storefrontKit, streetFacades, districts |
| `render/districtPasses/storefrontKit.ts` | Orientation-aware multi-tenant storefront (`emitStorefrontBay`), back-alley party walls (`emitBackAlleyFace`), and 10 non-box urban massing archetypes (`emitAuthoredBlock`). | districtBuildings, circuit kits |
| `render/networkDecor.ts` | C1a-5: places the Shinkai Bay kit (M1–M8: markings, barricades, viaduct, tunnel portals, jump dressing, signs, street props, waterfront) on every 'city' route from route data alone, through `networkCity.ts`'s hooks. | NetworkRoute outputs, cityPlan, city kit emitters |
| `render/instancedFoliage.ts`, `render/instancedTownFoliage.ts` | Reusable Node-safe GPU-instanced organic foliage & craft kit (asymmetric cedars, windswept black pines, fern/hydrangea clusters, bamboo groves, pampas grass, basalt outcrops, seawall tetrapods, plus arching/upright sakura, weeping willows, Japanese maples & azalea garden shrubs) with look-responsive shading, Low-preset thinning, and full disposal. | `RENDER`, `surfaceShader` |
| `render/sakuragiKit.ts`, `render/districtPasses/sakuragi*.ts` | C7 art kit & district passes (`sakuragiTerrain.ts` wooded Pagoda massif, canal parks, watertight building keepouts & spatial height sampler; `sakuragiForest.ts` 7 GPU-instanced Japanese foliage layers with 3D clearance & sightline oracle; `sakuragiDistrict.ts` roof-to-roof machiya & courtyard infill; `sakuragiStreets.ts`/`sakuragiScenes.ts`/`sakuragiCanal.ts` heritage streetlamps, Festival Market, Kura, Warren-truss overpass, bascule drawbridge & Tram Depot). | NetworkRoute, cityPlan, Harbour, cityKit, instancedFoliage |
| `render/kuroganeKit.ts`, `render/kuroganeMotion.ts` | C2 art kit & competitive-timed transit rig (`c2-kurogane-ridge`): terraced retaining walls, cliff colonnade, split divider/gantry, cable-stayed pylons/stays, 95 m Coastal Observatory Spire, causeway pits, wind turbines, Ridge Coastal Express, and bay ferries. | NetworkRoute outputs, Harbour, cityPlan, cityKit |
| `render/districtPasses/kurogane*.ts` | C2 area-by-area district passes (`kuroganeArea` whole-footprint zoning/height-caps, `kuroganeTerrain.ts` continuous volcanic ridges + outer horizon bowl + spatial height sampler, `kuroganeForest.ts` GPU-instanced cedar/pine forest, understory, basalt crags & seawall tetrapods, `kuroganeArt.ts` 32-tile canvas atlas, S0 paddock/grandstand/timing tower/cars, S1-S3 `norimen` crib retaining works/overlook PA/station/split core/skyline hero towers, S4 terraced village/Torii steps/drift rubber, S5-S6 plaza/marina/yachts/hotels/terraced coastal village) wired into `cityPlan`, `kuroganeKit`, `kuroganeMotion`, and `networkCity`. | NetworkRoute, cityPlan, Harbour, cityKit, instancedFoliage, meetCars, meetPeople |
| `render/` | Look and city art, all visual only. `environment.ts` (sky, lights, fog, ground; builds the city; player-following High sun shadows with texel snapping and race-lifetime cleanup), `lookPresets.ts` (time-of-day and biome presets), `buildingMaterials.ts` / `buildingGeometry.ts` / `buildingPrefabs.ts` (instanced building kit), `landmarks.ts`, `streetscape.ts`, `infrastructure.ts`, `cityProps.ts`, `junctionMarkings.ts`, `barricades.ts`, `viaduct.ts` (emitters), `cityKit.ts` (batching + zero-leak dispose), `city.ts` (flat-route placer), `postfx.ts` (RenderPass → bloom → one output pass doing tone map, sRGB and grade; MSAA depth resolve off; High/Low presets), `gpuClass.ts` (Node-safe GPU classifier and `?gfx` resolution). | Track, `RENDER` |
| `car/drivetrain.ts` | Cosmetic gear and rpm from speed and throttle. Node-safe. | drivetrainConfig |
| `audio/audioCurves.ts` | Pure pitch, gain and filter curves. Node-safe. | audioConfig, drivetrainConfig |
| `audio/evCurves.ts` | Pure electric-car curves: motor and gear whine pitch from road speed, inverter whistle, sport-sound layer, tyre roar, low-speed warning hum; gains from speed and throttle. Node-safe. | audioConfig |
| `audio/engineMix.ts` | Pure maths for the sampled engine: rpm crossfade weights, playback rate, on/off-load blend. Node-safe. | none |
| `audio/engineSamples.ts` | Manifest of the engine loops (file, rpm, on/off load) and their load status. Node-safe data. | none |
| `audio/raceStage.ts`, `raceMusic.ts`, `raceSfx.ts`, `garageSfx.ts`, `uiSfx.ts`, `roadSounds.ts`, `menuSound.ts`, `nitroSound.ts` | Car voices, spatial mix, reflections, Day/Night race playlist, gameplay SFX, Garage SFX, shell UI/Pause/Results SFX, recorded effects, showroom ambience and nitro envelopes. | Web Audio, audioConfig |
| `audio/landmarkAudioPlan.ts`, `audio/landmarkAudio.ts` | Node-safe localized landmark audio source definitions, indoor/outdoor enclosure crossfade math, and Web Audio spatial ambience/accent controller for all 8 circuits (owned by `RaceStage`). | DrivingRoute, renderConfig, audioConfig, Web Audio |
| `audio/AudioEngine.ts` | The Web Audio graph and one-shots: the three engine voices, loads the engine loops. Browser-only. | audioCurves, evCurves, engineMix, engineSamples |
| `camera/cameraFx.ts`, `render/speedLineCurves.ts` | Pure shake, lag and speed-line maths. Node-safe. | configs |
| `debug/devTools.ts` | HUD, lil-gui (edits config live), key toggles | the configs |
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
| `traffic/trafficConfig.ts` | `TRAFFIC` (`enabled` flag OFF by default / `?traffic`, cruise speeds, IDM parameters, pool/window/density caps, fixed simulation-side visibility bounds, wreck thresholds/damping/sleep timers, racer yaw kick inertia & clamp) |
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
- **Car body.** A dynamic body has free translation on slopes and in flight. Y locks while grounded exactly at the height of a level support. The actual lock changes only on transitions. All rotations stay locked and handling owns heading. The collider is a capsule 2.2 m wide and 3 m long, with unit mass, no friction, restitution 0.3, and 1 m of soft CCD so fast contacts are caught the step they happen. Only an attached oncoming traffic runtime raises every participating body (entrants and the whole disabled pool) to `max(2, 2 * fastestParticipantStatsSpeed / 120 + 0.4)` metres, where stats speed is `phys.stats.maxSpeed * phys.stats.speedMult`. Default cars use 2 m; the 80 m/s test car uses 2.2 m. Restart reinstalls this after all bodies are rebuilt. Traffic off and one-way routes retain exactly 1 m.
- **Ground geometry.** `PhysicsWorld.addGround(vertices, indices)` snapshots f32 mesh arrays and indexes them in the Node-safe `physics/groundIndex.ts`. `physics/trackGround.ts` builds the invisible road ribbon directly from the same sampled barrier runs used by the walls, from left face to right face, including a shared-vertex periodic seam. A widened `openTrack()` is captured at world construction too. A second mesh is a y = 0 world floor spanning XZ = +/-20 km, added after the road. `reset()` rebuilds the index from these saved road/floor/custom mesh snapshots, rather than resampling potentially changed track settings. Visible meshes are untouched.
- **Ground query.** `groundBelow(x, yTop, z, maxDrop, out)` returns a boolean and writes `{ y, nx, ny, nz }` into caller-owned `out` only on a hit. An 8 m uniform XZ grid holds triangle candidates; triangles spanning more than 16 cells use an always-check list. Setup copies vertex values and precomputes plane normals in f64 by cross product, normalization and an upward flip. Queries use f64 barycentric containment (inclusive edges with dimensionless epsilon 1e-10), solve the plane height, and select the highest surface in the exact closed interval `[yTop - maxDrop, yTop]`. Equal computed heights choose the lowest global triangle index. No height/normal tolerance or snapping is used: all-y=0 triangles return exactly `{ y: 0, nx: 0, ny: 1, nz: 0 }`, including the 20 km floor. Candidates are merged in index order without a temporary array; reaching the mesh's conservative height ceiling or `yTop` permits an exact early exit. Queries allocate nothing in our code and call no Rapier API, so there are no Rapier ray-result allocations either.
- **Collision groups.** Cars remain membership CAR/filter CAR|WALL; walls remain membership WALL/filter CAR. GROUND=4 and PROBE=8 stay reserved. Ground is entirely outside Rapier: it adds no collider, contact pair, impulse or `touching` entry, and changes no collider insertion order. Rays beside walls or through cars see only our ground mesh data.
- **Why our own ground query.** Rapier 0.21.0 ray hits on flat f32 trimeshes produced heights +/-1.1920928955078125e-7 and normal y = 0.9999999403953552. The attempted f64 reconstruction also lacked a usable triangle index: four disjoint triangles at heights 0, 1, 2 and 3, queried down from y = 5, returned distances 5, 4, 3 and 2 but **all returned featureId = 0, featureType = Face**, for both world and collider `castRayAndGetNormal`. Therefore E2 uses its own f64 mesh query rather than a Rapier ground collider/query. Decision 0011 records the E2 measurement and E3 contact amendments.
- **Probe cost.** `node scripts/ground-cost.mjs` times only `stepCars` + `senseCars` with `performance.now()` for six seeded AI cars on each route; AI/drive input work is outside the timer. Four fresh rigs run off/on/on/off, each with 2,000 warm-up steps then 10,000 measured steps (20,000 samples per mode/route). The benchmark disables the probe helper only on its own instances; production has no switch, and the baseline retains the helper's no-op call overhead. Final driving state is checked identical and enabled probes must have zero misses. Windows 10.0.26300, Intel Core i7-12700 (20 logical CPUs), 15.72 GiB RAM, Node v24.19.0:

  | Route | Off p50 / p95 (us) | On p50 / p95 (us) | p50 / p95 change |
  |---|---:|---:|---:|
  | Legacy | 21.4 / 27.4 | 22.8 / 25.9 | +6.5% / -5.5% |
  | Test | 44.2 / 63.0 | 55.5 / 86.1 | +25.6% / +36.7% |

  Both percentiles stay within the +50% budget. Timing tails vary with scheduling/JIT/GC; the negative legacy p95 is measurement variation, not a claimed speed-up. The initial full-scan version was reported before optimization: test p50 45.2 to 63.8 us (+41.2%), p95 91.1 to 146.4 us (+60.7%). Profiling found 3,202 always-check triangles on the widened handling track (legacy 2, test 18); the ordered, height-ceiling early exit removed unnecessary flat scans. Raw timing JSON is saved under `node_modules/.cache/e2-ground-cost.json`.
  E3 reran the same six-car benchmark. When every mesh vertex is at y = 0, the permanent floor guarantees the exact result within its XZ bounds. A query there checks the vertical interval directly. Adding any elevated vertex disables that path and all queries use the triangle index. Before this change the test-route p50/p95 overhead was +110.8%/+65.4%.

  | Route | Pre-E3 probes on, p50 / p95 (us) | E3 off, p50 / p95 (us) | E3 on, p50 / p95 (us) | E3 overhead, p50 / p95 |
  |---|---:|---:|---:|---:|
  | Legacy | 24.4 / 38.9 | 21.9 / 33.1 | 21.9 / 26.8 | 0.0% / -19.0% |
  | Test | 59.1 / 130.1 | 47.1 / 85.1 | 53.3 / 118.4 | +13.2% / +39.1% |

  Both percentiles on both routes meet the +50% budget. Negative deltas include timing variation.
- **Floats.** Rapier positions are f32, so `x, z` carry f32 rounding (61 µm at this track's ±650 m). Heading and velocity stay f64 in `CarPhysics`.

E2 verification: `npm run build` passes; `npm test` passes 206 tests in 23 files in 9.09 s (the unchanged current-main snapshot takes 9.24 s on this machine, so the older ~5 s timing is not reproduced). The full parity gate against main `4225b406` reports all 24 scenarios IDENTICAL, including both 90 s AI races, with exact support and zero probe misses every step. Goldens and existing thresholds are unchanged. Seeded 16 s Chrome captures at `?autopilot&mute` and `?autopilot&mute&track=test` are byte-identical to main on both routes; the road, cars, chase view, bloom and HUD look unchanged.

E3 verification used the requested main snapshot `06dfe50`. All 24 traces matched, including both 90 s AI races, and both routes kept positive zero for Y and vertical velocity. The full suite passed 235 tests in 12.34 s. Seeded Chrome captures after eight simulated seconds of muted autopilot matched the pre-E3 build (`6a908c1`) byte for byte on both routes.

## Car physics modules

`CarPhysics(track, physics, stats = DEFAULT_CAR.stats, opts?)` owns a per-instance stats copy and its Rapier body. Handling, collision, nitro and AI read those values in place; ground reads shared `CAR` world rules. `TrafficRuntime` constructs civilians from `CIVILIAN_CAR.stats` and passes `phys.stats` to pedal inversion. Race teleport guards use the entrant's own speed/boost stats. Restart retains the same stats object and restores its `startingNitro`. No new per-tick allocations. See [0013](decisions/0013-per-car-stats.md).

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
- The R reset (`Game.ts`) does nothing during the countdown. Otherwise it keeps the player's `s` and picks the lateral with `resetLateral` (`game/resetSpot.ts`, Node-safe): the centreline if no entrant, civilian or wreck on the same deck (|dy| <= 2.5 m) is within two car lengths plus 1 m, else the nearest clear spot across the road, else the spot farthest from them. It never changes `s`, so progress and checkpoints are unaffected.

## Flat route compatibility (decision 0010, B2)

`Track` remains the constructor and legacy API entry point. Its structural interface extends `RaceRoute` with the legacy sampler view, so another flat route can satisfy it without inheriting the adapter; AI depends directly on `RaceRoute`. Its implementation is now `LegacyLoop`, a `RaceRoute` with one periodic `RoadEdge`, one forward traversal and the unchanged control points from `trackDef.ts`. `route.ts` defines the Node-safe contracts. Multi-edge joins, junctions, height-aware searches and Y physics are deferred; height fields currently describe Y = 0 and bank = 0.

Each `RaceRoute` owns a readonly `startS` in route metres. `LegacyLoop` keeps its original 130 m front-straight start (`LEGACY_START_S`); `FlatRoute` reads `FlatRouteDefinition.startS`, validated as finite and in `[0, length)`. `TEST_TRACK` explicitly authors 130 m to preserve the grid and measured AI races. Start distance is no longer a `TRACK` tuning field. Grid spawning, restart and cool-down setup pass the route's start to `gridSlot(k, total, startS)`; race progress, the checker strip and arch placement use the same route value. The optional legacy default on `gridSlot` preserves the unchanged `flatScenarios.ts` API. The parity loader supplies each checkout's route start to that frozen harness in memory, without changing fixed-input placements.

The six-car grid occupies s = 86..116 m at lanes +/-4.5 m on both current routes. Grid-fit tests retain the existing capsule-width clearance assertions on both routes, and every curvature sample from the rear grid slot through 50 m past the line must remain below `AI.nitroMaxCurvature`. A trial test start at 80 m increased mean rival-contact steps from 20 to 70.33 across seeds 1234, 42 and 991122 (per-seed 49/9/2 became 15/61/135). It was rejected without changing AI or thresholds; investigate the lap-1 squeeze into the narrow street in a later AI task.

`LegacyLoop` and `FlatRoute` both extend the abstract `SampledRoute` (`track/SampledRoute.ts`), so elevation work builds on one query path. The base owns what the two routes share: nearest-sample search, `wrapIndex`, the two-form `project`, the section frame, the `sampleAt` interpolation and the barrier-run builder. Each route keeps its own sample construction (Catmull-Rom vs. Bézier spans, uniform vs. boundary samples), its cross-section profile and its curvature maths, and supplies four hooks. `wrapS` stays per route because the two forms round differently. `locate(s)` brackets a distance between samples. `distanceAlong(segment, u)` maps a segment fraction back to `s` (`(a + u) * ds` on the loop, `sampleS[a] + u * (sampleS[b] - sampleS[a])` on the flat route). `writeProfile` fills widths, lanes and barriers. A route's samples are compiled before `super()` and handed to the base as a `RouteSamples` bundle. Behaviour is bit-identical to the two separate classes: lazy barrier rebuilds on the loop, build-once on the flat route, raw Float32 `sectionAt` tangents. A later city route compiled through the 0010 format can extend the same base.

`sampleAt(s, out)` fills a reusable `Section`: `position`, `tangent`, `right`, `up`, positive `leftWidth`/`rightWidth`, bank, directed lanes and nullable left/right barrier profiles. It also retains `x/z/tx/tz` for flat callers. `createSection()` initializes the nested output objects; later queries reuse them. `sectionAt(index, out)` exposes raw sampled sections without renormalizing their Float32 tangents, so mesh coordinates keep their original rounding. Legacy widths derive from `halfWidth` on every query, including the open-ground harness's override. Three forward lane centres describe the painted thirds; the existing ±width/3 dashed markings and free AI offsets stay unchanged.

`length`, `wrapS`, `curvatureAt` and the original `project(x,z,numericHint,out)` remain available. The route overload `project(x,y,z,hint?,out?)` returns `{hint: {occurrence, edgeId, segment}, s, u, lateral, surfaceY}`; `createProjection()` supplies a reusable output. This adapter has one occurrence, `u = s` and `surfaceY = 0`. Y is reserved, not a deck-selection test. The original arrays, sample count, `ds`, index wrapping, projection search/tie order and arithmetic remain intact.

`barriers` exposes two continuous, closed side runs, in the original collider insertion order (right, then left). Their sampled inner faces stay f64 until mesh upload and carry signed offsets, outward normals, visible height and outward thickness. Collider construction uses these points with the original f32 writes and winding. The wall ribbons, tubes and marker posts use the same run data. The legacy cache refreshes when the width override or visible wall height changes.

Width-dependent readers use the local section: AI bounds consider both the current and pursuit sections; capsule/wall clearance samples both barriers at the car's projected distance (a missing barrier has infinite clearance); streaks use their projected section; towers use the nearest sampled section and its side; road markings, checker and arches use local left/right widths. The physics model, tuning, game loop, race and HUD code are unchanged.

B2 parity was checked against `main` and B1 on the same runtime: exact Float32 samples, seam/hinted/off-road query outputs, collider buffers and every step's full numeric car state, flags, contacts, nitro and events. Runs include 120/200/250 km/h hold-and-release/tap handling, Shift drift, a 90-second six-car AI race and a seeded 40-second six-car stress run with wall impacts and car bumps. The muted autopilot screenshots at four simulated seconds are byte-identical. Existing test expectations and thresholds are unchanged.

## Variable-width flat fixture (B3)

`?track=test` selects `new FlatRoute(TEST_TRACK)` through the small `main.ts` parameter and `Game` constructor argument. Omitted or unknown selections construct the unchanged `LegacyLoop`. There are no new systems or dependencies, and both routes keep the same grid, car physics and driver tuning.

`testTrackDef.ts` authors the fixture in the 0010 format: one named periodic physical edge, explicit XYZ cubic controls with matched entry/exit tangents, named `RoadProfile`s, overrides keyed by edge metres (`u`), and one forward route traversal. It has a wide starting straight, a 7 m left/right-width narrow section, a 40 m hairpin, a chicane, a wide 16 m sweeper and a taper from 10/10 m to 10/17 m with a fourth forward lane appearing at u = 1040. Lane IDs remain stable through profile changes. The chicane was given a smaller westward offset and a longer transition after an extra seed exposed wall contacts. AI and handling values are unchanged.

`FlatRoute` validates the start distance, closure and tangent continuity, zero height/bank and ordered profile keys. It compiles positions/tangents/curvature and interpolates widths, persistent lane centres and barriers between profile keys; lane count/direction changes happen at the key itself. Span and profile boundaries are inserted into the shared samples, including the lane-count boundary. Its `sampleS` array records the actual distances; `ds` is only the average spacing. Queries and road UVs use `sampleS`, so inserting a boundary does not shift progress or texture distance. Legacy sampling, wrap arithmetic, painted thirds and dash phase remain unchanged. Authored lane separators follow adjacent lane IDs and local lane centres.

The compiler currently accepts one forward flat edge with continuous barriers on both sides. It produces the same `BarrierRun` data consumed by the existing collider, wall mesh, tube and post builders. Local-width AI bounds, capsule clearance, speed-line placement and tower placement use the B2 section interface. Multi-edge joins, reverse traversal, gaps, junctions, bank and elevation remain future work under 0010/0011.

`test/testTrack.test.ts` verifies the 1.505 km fixture, authored/interpolated widths and lane boundaries, two-wide grid clearance, closed manifold barrier bands with no width steps or folded inner edges, exact visible road/wall alignment with collider vertices, real Rapier ray hits and signed projection round trips on both sides of the asymmetric taper. Three 90 s six-car races (seeds 1234, 42, 991122) finish 3.21-3.29 laps per car with zero wall-contact steps, impacts or stuck resets. The test limit remains at most five contact steps across the whole pack; a continuous scrape counts every touching step. Existing default-route tests and thresholds are untouched.

## Multi-edge 3D route and elevation fixture (E4a/E4b)

`NetworkRoute` (`src/track/NetworkRoute.ts`) compiles a `NetworkRouteDefinition` into a closed multi-edge 3D `RaceRoute`. Each edge defines plan geometry (`line`, `arc`, `cubic`), an optional parabolic vertical profile (`grade` + constant-`y''` sag/crest `curve` segments with exact apex sampling and 0.5 mm vertical chord tolerance), keyed `RoadProfile` overrides, slab thickness, optional pier metadata, and edge-local `jumps` ranges (`isJumpAt`, `verticalCurvatureAt`, `Section.jump`). Consecutive route traversals (forward or reverse) share exact seam vertices across the closed loop; `buildRouteGroundMesh` (`src/track/routeGround.ts`) triangulates the ribbon from left barrier face to right barrier face with upward (+Y) winding and shared seam vertex indices in the `{ vertices, indices }` format `GroundIndex.addGround` expects.

`routeValidator.ts` rejects bad definitions at compile time with explicit messages: barrier offsets intruding inside road widths, vertical grade/length mismatches, seam gaps or vertical steps above 1 mm (including unclosed routes and ribbon-width mismatches), and stacked-deck violations below 5 m surface-to-surface or 3 m underside headroom (via exact 2D quad clipping over an XZ spatial grid).

`NetworkRoute.project(x, y, z, hint?, out?)` uses `y` and a 16 m XZ spatial grid with zero per-call allocations when `out` is passed: a local `±20`-segment search around a valid hint succeeds when `y - surfaceY ∈ [-1, +2]` m (strictly under half the 5 m minimum deck spacing), and otherwise falls back in one call to the 3D spatial grid (rejecting decks more than 1 m above the query point and preferring the highest surface directly beneath an airborne point, so `y = 4` under the `y = 8` bridge resolves to the `y = 0` street). `elevationTrackDef.ts` defines the 2.252 km figure-eight fixture from decision 0011 §8 (`ELEVATION_START_S = 130` m on `street`). `test/elevationRoute.test.ts` verifies the validator, vertical profile numbers, grid fit/curvature, 0011 test 3 projection cases, and 0011 test 2 (`GroundIndex` vs `proj.surfaceY` every 0.5 m at lateral 0 and ±(width − 1.2), max measured error 0.0005 mm). E4b wires it into physics and the game with `?track=elevation&autopilot&mute`.

`DrivingRoute` (`track/DrivingRoute.ts`) is the game/car boundary union `Track | NetworkRoute`. The flat implementations retain their exact 2D projection calls, sampled ground/wall builders and collider insertion order. Section-only helpers (`wallLine`, `wallLimit`, `wallGap`) accept `RaceRoute`; AI already uses this interface and its behavior is unchanged. `CarPhysics` retains `proj` for handling, AI and race, and owns a reusable `routeProjection` with the last confirmed occurrence/edge/segment hint. On networks, support is refreshed after the Rapier step and a grounded car projects `(x, y, z)` with that hint. Airborne steps and projection misses retain confirmed `proj`/`s`; landing resumes projection. E5 still owns race distance catch-up, crest caps, air policy and the fall guard. `placeAt` uses section Y, sets `prevY = y`, `vy = 0`, `grounded = true`, `airTime = 0`, refreshes support and projects without a stale hint. Grid and restart use the route's `startS`.

For networks, `PhysicsWorld` adds `buildRouteGroundMesh` to the f64 ground index and retains the y = 0 floor. `track/networkGeometry.ts` builds barrier bands at each point's deck height (bottom deck - 2 m, top deck + authored height, 4 m on this fixture), a 1 m bridge slab, piers and the underside collider. Saved wall/ground snapshots rebuild through `reset()`; flat builders stay unchanged. The capsule extends 1.1 m below its support point, so a deck car must not collide with its own 1 m slab or pier tops. The fixture's level underside and piers filter out bodies whose support points are above the underside plane; bodies below still collide. Both Rapier contact-pair hooks and `wallContact` use this rule. Body heights are cached before the single step because querying WASM from a hook borrows an already borrowed set; Rapier 0.21 also needs an EventQueue to dispatch the hook. The queue is allocated only for such structures and freed with the world. The road top remains probe-only.

Vertical curves now sample at most every 0.25 m as well as satisfying the 0.5 mm chord tolerance. E4b's real nitro-speed test found that E4a's 1 m facets could quantize the support normal enough to falsely launch a car on the R = 500 m crest. Refining geometry resolves it without changing the E3 controller or handling values.

`track/networkMesh.ts` renders the shared 3D road ribbon, surface-following markings, deck-height barriers, slab and piers independently of `trackMesh.ts`. The environment uses its sky and plain ground and skips the flat city on networks. Speed-line respawns use player height and the confirmed occurrence hint; their flat branch remains the original call. The existing browser debug handle exposes the camera for inspection/captures.

`test/elevationPhysics.test.ts` exercises PhysicsWorld probe/projection agreement every 0.5 m at three lateral offsets, 40 m/s street/bridge traversals, both crossing placements, stale hint recovery, failed projection retention, a y = 4 fall with frozen race progress, the R = 500 crest at actual nitro top speed from three entry phases, walls/piers/underside collision, and the six-car game systems for 30 s followed by restart. Headless and muted browser runs confirm launches over the deliberate jump; E5 behavior is still pending.

Manual cost check: `node scripts/ground-cost.mjs --elevation` times the same `stepCars + senseCars` region as E2, with the ground controller enabled on both routes. On the i7-12700 / Windows 10.0.26300 / Node 24.19.0: 2,000 warm-up + 10,000 measured steps per run in legacy/elevation/elevation/legacy order, 20,000 samples per route. Legacy p50/p95 = 46.6/87.0 microseconds; elevation = 42.9/87.9 microseconds (0.92x/1.01x). Different route lengths and driving/contact states make this a whole-fixture comparison, not isolated probe overhead. Full machine data and final states are emitted to `node_modules/.cache/e4b-ground-cost.json`.

## Traffic core (T1–T4 on flat routes, T5 on 3D NetworkRoutes)

Node-safe Phase 4 building blocks under `src/traffic/` (decision 0012). `TrafficRuntime` owns civilians separately from entrants and participates in the ordered fixed-step systems. Traffic remains off by default (`?traffic`).

**T5: 3D NetworkRoutes.** On a `NetworkRoute`, `TrafficRuntime.network` holds a `NetworkLaneMap` (`traffic/networkLanes.ts`, built once at setup from NetworkRoute's public API) and every network-specific step takes its own branch; flat routes run the T1–T4 code unchanged (traffic-on traces match main tick for tick, `scripts/traffic-parity.mjs`).

- **Route-wide lanes.** A civilian's `slot.u` is route distance `s` along the race traversal (the coordinate racers use), not edge-local `u`, so it follows the race route across every edge seam and can never take an off-route branch. A *lane chain* carries each forward lane round the loop: the same lane id at a plain seam, else the junction's non-off-route connector (direct, or through its via edge). Chains that end or cannot close the loop get no civilians. `slot.edgeId` / `slot.laneId` are refreshed each step from the chain (no allocation).
- **Hot-path tables.** Per metre of route: exact lane-centre knots per chain (x, y, z, lateral, plan tangent; linear interpolation is within millimetres), max |plan curvature| for the bend scan, the occurrence id, a no-spawn mask, a launch-zone mask and the crest cap ahead. Pursuit, occupancy and bend checks make no `sampleAt` calls.
- **Levels.** Occupancy (IDM leaders) admits a vehicle into a lane only when its height is within `NITRO.carNearMissMaxDy` (2.5 m) of that lane's road at its route distance, and spawn overlap tests skip vehicles beyond that limit; near-miss already gated on it (`carsWithin`) and AI obstacles already did (`|obs.y - car.y| > 2.5`). Spawns call `CarPhysics.activateAt(..., hint)` with the occurrence/segment hint of the spawn's route distance and probe the support there; reacquisition reuses `routeProjection.hint` (hinted `project()` with height disambiguation). Rapier still makes real 3D contacts.
- **Probes and jumps.** Every civilian runs 0011's support probe; `CarPhysics.launchProbe` turns the launch look-ahead on only inside launch zones (flagged jump ranges and crests a civilian at twice the fastest cruise speed could launch from, ±12 m). Civilians never jump on purpose: their target speed is capped by `√(0.9·a_L/κ)` for any crest within 60 m (flagged or not), so a convoy rolls over the R=20 jump crest grounded and in lane; one carried over faster flies on the shared airborne path and lands back in lane. Wrecks use the ground controller for vertical motion on network routes (`prepareWreckStep` → `driveGround`; `afterStepWreck` re-projects with its hint), so a wreck pushed off a crest flies and lands once; the ground never makes a wall hit. A wreck takes the launch probe only in a launch zone or off the road.
- **Spawning.** Candidates are route distances on a chain; jump ranges (30 m approach, 120 m landing apron) and authored `noTrafficSpawn` ranges are excluded.
- **AI on network routes.** Two narrow-corner deadlocks surfaced with traffic on the 12 m deck and are fixed on network routes only (flat AI bit-identical): a wreck or a civilian slower than `AI.trafficFunnelStoppedSpeed` alongside no longer triggers the "narrow road ahead, yield" funnel cap, and in the racer-vs-racer funnel rule only the car strictly behind yields.

T5 checks live in `test/trafficDecks.test.ts` and `test/trafficTrace.ts`; `node scripts/traffic-t5.mjs --races | --cost` and `scripts/traffic-t5-browser.mjs` run the race, cost, and browser checks.

- `traffic/trafficConfig.ts`: mutable `TRAFFIC` tuning object (cruise speeds, IDM parameters, density/window/cap, and fixed simulation-side visibility bounds; never reads `CAMERA`).
- `traffic/laneFollow.ts`: allocation-free lane-centre pursuit targeting, seam wrapping, bend speed limits and persistent directed-lane discovery through `RaceRoute`/`Section` queries only.
- `traffic/idm.ts`: IDM desired gap and clamped acceleration, plus a separate longitudinal pedal inversion against each civilian's live stats with drag compensation and reverse-safe stopped hold.
- `traffic/pool.ts`: fixed-capacity `TrafficPool` with lowest-free slot activation, monotonic generation counters, explicit retirement, stable slot-order iteration and reusable typed-array lane-occupancy buffers with seam-aware nearest-leader queries.
- `traffic/spawn.ts`: deterministic `TrafficSpawner` with its own Mulberry32 streams (traffic seed + per-slot streams, zero `Math.random()`), fixed-order candidate offsets, overlap/braking-gap/roadblock/visibility guards (a wreck is judged by its read-back `slot.lateral` with its widest rotated footprint, not by the lane it spawned in), rounded-down density target and A7-style `reset({ reroll })`.

**T4 reverse lanes and closing speed.** `twoWayTrackDef.ts` compiles through `FlatRoute` and is registered only in `tracks/registry.ts`. Physical lane identity stays fixed while `direction = -1` reverses the travel tangent and reads decreasing canonical `u`, including seam wrap. The wide straight has two lanes in each direction; one in each direction persists through the narrow street. Civilians use only those persistent lanes, with no lane changes or overtaking. Occupancy remains indexed by physical lane ID; leader gaps use the querier's direction, and neighbour speeds are converted to that direction. Racers intruding into a reverse lane therefore appear as negative-speed IDM leaders.

Spawn candidates carry the authored direction through sampling, heading, activation and both follower/braking guards. The player-centred route window and geometry-based visibility test stay independent of civilian travel direction: a reverse-facing car is still visible in front of the player, and becomes recyclable only beyond the rear window when hidden and clear. The 20 m fade/draw margin exceeds one tick of 189 m/s closing travel. Roadblock exclusion counts usable forward lanes; the single forward lane on a two-way street may contain traffic, which racers must wait to pass.

T3's `TrafficObstacle.speedAlong` was already signed. T4 preserves that sign through opposing braking, extends sight past the one-way 145 m cap when needed, reserves the complete pass plus return against `vSelf - speedAlong`, and cancels an opposing-lane target in time to return toward an authored forward lane. Rivals and autopilot share these queries. One-way and traffic-off branches keep their prior decisions. Nitro uses the existing relative-speed eligibility and constant fill per qualifying tick; no nitro or handling tune changed.

`FlatRoute` reuses each caller's lane array and lane objects across layout changes, allocating records for all authored profiles on the output's first query. Two-way AI primes its three section outputs at construction/reset. Layout identity avoids repeated map lookups, and civilian bend scans resolve invariant edge/traversal metadata once per scan. These changes preserve the sampling arithmetic and prevent taper queries from allocating new lane arrays on the traffic hot path.

T4 checks and measurements live in `test/trafficOncoming.test.ts`, `test/t4Harness.ts`, and `scripts/traffic-t4.mjs`. Run `node scripts/traffic-t4.mjs --races` for seeded race metrics or `--cost` for all seven fixed-step systems at 20/40/80 civilians. Cost cases run in separate Node processes (each uses off/on/on/off order, 2,400 warm-up + 5,000 measured ticks per world), enforcing the unchanged 20-car ceilings. `scripts/traffic-t4-browser.mjs` captures three muted, deliberately staged browser scenes without keyboard/pointer input.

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
- `test/traffic.test.ts` exercises the unwired `src/traffic/` core headlessly: lane following and persistent-lane selection on both routes, 120 Hz 1D IDM following/stopping/resuming/brake clamping, pool reuse/generations/seam leader lookups/zero-allocation stress loop, and seeded/rerolled spawning with overlap, braking-gap, roadblock, density, cap and hairpin visibility checks.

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

## Elevation state (E1 to E3)

`CarPhysics` now owns `y, vy, prevY` (all 0), `grounded` (true), `airborne` (false), `airTime, landImpact` (0), and `support = { y: 0, nx: 0, ny: 1, nz: 0 }`, exactly as decision 0011 specifies. `reset()` and `placeAt()` restore these defaults; `drive()` copies `prevY` alongside `prevX`. E3 feeds the f64 probes into vertical motion. Rapier world gravity and body gravity scale stay zero. The two real routes keep exact positive zero for Y and vertical velocity. Misses preserve the last hit and increment per-car `supportMisses` / `lookAheadMisses`; reset and placement clear these counters and mutate support in place.

`Car.syncVisual()` interpolates root Y from `prevY` to `y`. `ChaseCamera` adds that already-interpolated root Y to its camera and look heights. Both remain exactly at their previous flat heights; height smoothing, slopes and clearance probes wait for E6.

`physics/collisionGroups.ts` reserves membership bits `CAR=1`, `WALL=2`, `GROUND=4`, `PROBE=8`. Rapier masks pack membership in the upper 16 bits and filters in the lower 16: cars use membership CAR/filter CAR|WALL; walls use membership WALL/filter CAR. GROUND and PROBE remain reserved in E2 too, because ground is not a Rapier collider. These masks are set in the shared car and wall collider factories, so the same masks are reapplied when `restartRace` rebuilds the world and cars. Collider insertion order and all other solver settings are unchanged.

Every fixed-input golden step also asserts y = vy = 0, grounded = true and airborne = false. Plumbing tests cover fresh/placed/reset state, copying prevY, masks before and after restart, and car/camera Y interpolation. The full parity gate proves that the new masks preserve all car contacts, impulses, touching sets, events and race state on both flat routes.

## Slopes and flight rules (E5)

The ground-handling path supplies `longitudinal` with gravity along the nose, skipping grades below 15% when stopped without throttle. `gradeAccel !== 0` guards the addition, preserving the flat instructions and values. After coyote time, `steerInAir` only turns the nose within `car.stats.maxSlip` of velocity; grip, throttle, brakes, drag and drift detection stop. Nitro drains normally and adds horizontal thrust along the nose up to the boosted top speed `vmax`, as on the ground ([decision 0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)); drift fill stops. Touchdown preserves horizontal velocity. `landedAirTime` retains the just-completed duration for exactly the landing step, since `airTime` immediately returns to zero. Reset and placement clear it.

`eventDetection` compares support/airborne transitions and emits the events above. `rumble` subscribes to `landing` for the player: peak `INPUT.rumbleLanding * clamp(impact / 18, 0, 1)`, duration 90-220 ms, strong/weak motors 1/0.6. Like crash rumble, it ignores `FX.enabled` but respects the input vibration switch and global strength. Takeoff itself has no vibration.

Network near-misses require a valid projection on the current road and a barrier overlapping vertically; a barrier top below the support point is excluded. Airborne wall and drift fills stop. Car proximity also requires vertical separation <= `NITRO.carNearMissMaxDy` (2.5 m). Ground never enters contact/event detection. `PhysicsWorld.lowestGroundY` is computed from owned ground meshes; more than 3 s unsupported or 20 m below that bound invokes `placeAt` at the last confirmed route position, without a landing event.

On networks, confirmed projection and race progress freeze whenever support is absent, including coyote time. The landing-step distance allowance is `landedAirTime * speed * 1.2 + 5`. Ordered checkpoints at edge joins plus start/finish sit along the route. A landing inside that allowance confirms every checkpoint the flight crossed ([decision 0014](decisions/0014-airborne-checkpoints-and-air-nitro.md); 0011 originally made the car rejoin behind it, which soft-locked fast jumps). A landing beyond the allowance earns nothing. Ordinary grounded crossings within the normal teleport bound confirm checkpoints. Flat races use the original teleport and progress path.

AI pursuit uses a separate road-level projection during flight; it never changes the car's confirmed route hint or progress. The braking horizon samples vertical curvature every metre, excluding authored jump ranges, with cap `sqrt(0.9 * (gravity + crestStick + 2*LAND_EPS/LAUNCH_LOOKAHEAD^2) / curvature)`. Crest braking has no corner overspeed margin. Network reference autopilots also use the existing rival inside-wall chord allowance on the fixture's R=50 corners. Grounded launch prediction uses the refreshed support tangent, while takeoff retains actual vertical velocity. Sharp vertical curves additionally bound the grade change per facet to 0.0025 (5 cm spacing at R=20); decision 0011 records the measured reasons.

`test/elevation.test.ts` covers acceptance tests 4, 5 and 7-11, events, fake-actuator rumble, boundary conditions, an unflagged sharp crest, checkpoint rejection, two independent 60 s seeded runs, and restart against a fresh world. `test/elevationPhysics.test.ts` and `groundController.test.ts` compensate grade in their fixed-speed inputs, keeping their original speed/airtime targets. No flat golden was regenerated.
