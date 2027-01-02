# Architecture

> **Reference, not reading material.** Search for the section your task needs (`## Frame loop`, `## Events`, `## Modules`, `## Physics world`, `## Testing`, `## Flat golden traces`) instead of reading the whole file. Update one short row in `## Modules` only when a module is added or its job changes.

## Frame loop & lifecycle (`src/game/Game.ts`)

`main.ts` creates one app-lifetime `WebGLRenderer`, resolves graphics presets, and boots either `?showroom` or `ui/app.ts:runApp()`. `runApp()` loads settings/Garage saves, runs the menu screen stack, prepares races via `Game.prepare()` (yielding frames while building and preloading lazy circuit art plugins), and owns transitions between showroom, menus, and `Game`.

`Game` resolves `RaceSetup` against `src/tracks/registry.ts`, builds the world, owns the typed event bus and ordered system lists, syncs `RACE.laps` when `setup.laps >= 1`, and runs the loop:

```
requestAnimationFrame
 ├─ while (accumulator ≥ 1/120 s):        fixed step, 120 Hz
 │   ├─ for each fixed-step system, in order:  system.step(dt)
 │   └─ world.time += dt
 ├─ alpha = leftover accumulator / step
 └─ for each per-frame system, in order:  system.frame(dt, alpha, time)
```

**Race teardown (`Game.dispose()`):** Cancels RAF, removes listeners, disposes systems/DOM/audio/physics/post-fx/race-owned scene resources, and restores `configGuard` snapshots without reloading. Shared app-lifetime city and car caches survive transitions. `window.urr.newRace(overrides?)` disposes and launches a new race on the same renderer.

### Systems

A system is `{ step?(dt), frame?(dt, alpha, time), dispose?() }` ([`game/system.ts`](../src/game/system.ts)). Nothing outside `Game` invokes systems; modules do not import each other's runtime state.

**Fixed-step systems** (`game/stepSystems.ts`, `game/systems/`), in order (all Node-safe, deterministic, run in tests):

| # | System | Does |
|---|---|---|
| 1 | `rivalAssistance` | Updates bounded catch-up modifiers for eligible rivals before driving. |
| 2 | `driving` | Feeds player or AI `DriveInput` into `CarPhysics.drive()`; holds entrants during countdown. |
| 3 | `physics` | Sole Rapier `world.step()` (`stepCars`) for all race entrants. |
| 4 | `nitro` | Fills drift, wall, and rival near-miss nitro (`senseCars`). |
| 5 | `eventDetection` | Turns state transitions and entrant contacts into bus events. |
| 6 | `gears` | Updates cosmetic per-car gear/RPM and emits `gearShift`; never feeds physics. |
| 7 | `race` | Countdown, progress, checkpoints, laps, standings, intervals, wrong-way, and finish. |
| 8 | *(mode plugins)* | Optional fixed-step systems from `createModeStepSystems` (`game/modeRuntime.ts`). |
| 9 | `dda` | Tracks clean player sector pace and updates race-local adaptive assistance telemetry. |

**Per-frame systems** (`Game.ts:buildFrameSystems`), in order (browser-only; conditional entries noted):

| # | System | Does |
|---|---|---|
| 0 | *(netClient)* | Optional online guest state-sync system when `netSession.kind === 'client'`. |
| 1 | `visuals` | Interpolates car pose, slope/air pitch, landing spring, wheels, and nitro visuals. |
| 2 | `cityMotion` | Updates rail/transit, grid signals, tunnel lighting, and circuit motion rigs. |
| 3 | `crowd` | Updates player-following crowd shaders. |
| 4 | `camera` | Chase camera(s), ground clearance, FOV, speed feel, and impact shake. |
| 5 | `nitroFx` | Updates nitro bursts in shared `drivingFx` pools. |
| 6 | `windFx` | Spawns/updates wind debris and vapour in shared `drivingFx` pools. |
| 7 | `drivingFx` | Smoke, sparks, exhaust, trails, skids, and road/car lighting. |
| 8 | `speedLines` | World-space speed streaks (`SPEED_LINES.startKmh = 235`). |
| 9 | `screenFx` | Single-player motion blur and heat haze (omitted in splitscreen; blur off on Low). |
| 10 | `bloomKick` | Applies nitro bloom pulse. |
| 11 | `audio` | Optional Web Audio (`RaceStage`/engine/SFX/music); omitted with `?mute`. |
| 12 | `rumble` | Per-player gamepad vibration from impacts and driving events. |
| 13 | `hud` | Developer telemetry readout and lazy `?dev` tuning GUI. |
| 14 | `raceHud` | Solo or splitscreen HUD overlays (or mode override via `ModeGameUiHooks`). |
| 15 | `routeOverlay` | Lazy dev-only route authoring overlay (loaded on `O` or `?dev`). |
| 16 | *(modeFrame)* | Optional per-frame mode systems from `ModeGameUiHooks.createFrameSystems`. |
| 17 | `render` | Composer chain: `RenderPass → DeferredBloomPass → MotionBlur/GradeOutput → FxaaPass (Low)`. |

Order invariants: `visuals` before `camera`; `nitroFx`/`windFx` before `drivingFx` (shared pools); `speedLines` after `camera`; `render` last.

**The FX switch:** `FX.enabled` (`game/fx.ts`, toggled with `F`) cleanly gates all speed-feel effects (speed shake, accel lag, kicks, speed lines, audio fade); wall-hit shake remains active.

**Adding a system:** Export a factory in `src/game/systems/<name>.ts`, add it to `createStepSystems` (fixed-step, Node-safe, deterministic—use only `dt` and `world.time`) or `buildFrameSystems` (browser per-frame), prefer `bus.on` over polling flags, and add a headless test for fixed-step work.

## World

`game/world.ts` (Node-safe):

```ts
World     { track, cars, physList, physics, player, players, time, contacts, inputs, drivetrains, race, dda, modeState, resetHooks }
CarEntity { phys: CarPhysics, role: 'player' | 'rival', driver: AIDriver | null, playerIndex?, label?, rivalId? }
```

Browser `Car` (`car/Car.ts`) extends `CarEntity` with `vis`. `world.players` holds human entrants ordered by `playerIndex` (`world.player` is primary/local). `world.race` (`RaceState | null`) owns phase (`'countdown' | 'racing' | 'finished'`), countdown, elapsed time, `totalLaps`, `gapAhead`/`gapBehind`, `wrongWay`, per-car progress/laps/times, standings, and results.

- **Intervals & wrong-way (`race` system):** Each car keeps a preallocated `Float64Array` of unwrapped pass times every `RACE.gapMarkerSpacing` m (25 m default), interpolated within each step and held between markers (no per-step allocation; teleports/reversing never overwrite forward passes). Wrong-way triggers when route-tangent velocity `< -RACE.wrongWayMinSpeed` (5 m/s) for `RACE.wrongWaySeconds` (1.5 s) and clears after `RACE.wrongWayClearSeconds` (0.5 s) of forward travel.
- **Restart (`game/restart.ts`):** `restartRace(world, { reroll })` (Node-safe, `reroll = false` by default) restores bit-identical initial state: zeroes `world.time`, clears `contacts`/`inputs`/`drivetrains`/`modeState`, rebuilds `PhysicsWorld` and ground index from snapshots, resets every `CarPhysics` onto its `gridSlot`, resets `AIDriver` seeds/phases (or draws fresh ones if `reroll`), and invokes `world.resetHooks`. Browser restart also zeroes the loop accumulator, resets car visuals, and snaps chase cameras.

## Events

`game/events.ts`: typed emitter (`bus.on` returns unsubscribe). Emitted once per transition from fixed-step systems (`eventDetection`, `gears`, `race`):

| Event | Payload | Emitted when |
|---|---|---|
| `wallHit` | `{ car, impact }` | Wall hit (`impact` = inward speed m/s). Debounced 0.25 s per scrape unless a new hit exceeds 6 m/s and 1.5× the scrape's max impact. |
| `nearMiss` | `{ car, kind: 'wall' \| 'car' }` | Car enters a wall or rival near-miss. |
| `takeoff` | `{ car }` | `airborne` turns on after `CAR.coyoteTime` without support. |
| `landing` | `{ car, impact, airTime }` | Touchdown after `>= CAR.landingMinAir` s or normal impact `>= 3` m/s. |
| `driftStart` / `driftEnd` | `{ car }` | `drifting` toggles. |
| `nitroStart` / `nitroEnd` | `{ car }` | `boosting` toggles (including tank empty). |
| `carHit` | `{ a, b, impulse }` | Positive impulse between two race cars (stable participant order). |
| `gearShift` | `{ car, gear, up }` | Cosmetic gearbox changes gear (`1..6`). |
| `countdown` | `{ secondsLeft }` | Whole-second start countdown tick (`3`, `2`, `1`). |
| `raceStart` | *(none)* | Countdown hits zero; cars released. |
| `lapComplete` | `{ car, lap, lapTime }` | Forward completion of 1-based `lap`. |
| `carFinished` | `{ car, position, time }` | Car reaches `totalLaps × track.length`. |
| `wrongWay` | `{ car, on }` | Player wrong-way state transitions (suppressed in countdown/post-finish). |
| `raceFinish` | `{ results }` | Player finished and either all cars finished or `RACE.finishGraceSeconds` elapsed. |

**Physics stays unaware of the bus** ([0005](decisions/0005-systems-and-events.md)): `CarPhysics` exposes polled state flags and `stepCars` returns `CarContact[]`; `eventDetection` turns them into events.

## Modules

| Area / Module | Responsibility | Key Dependencies |
|---|---|---|
| `main.ts`, `ui/app.ts` | Renderer boot, URL routing, showroom/menu/race transitions, `Game.prepare()` | Game, showroom, ui/ |
| `game/Game.ts`, `world.ts`, `events.ts`, `system.ts`, `stepSystems.ts`, `systems/` | Race lifecycle, world state, bus, ordered fixed-step and per-frame systems (`raceHud.ts` split into `raceHudFormat.ts` + `raceHudWidgets.ts`) | car/, physics/, ai/, track/ |
| `game/raceSetup.ts`, `grid.ts`, `restart.ts`, `resetSpot.ts`, `rivals.ts`, `racerIdentity.ts`, `configGuard.ts` | `RaceSetup` + URL/MP builders, deterministic `buildRaceWorld`, grid/restart/reset, 20-rival roster, racer identity, and config snapshot/restore (all Node-safe) | tracks/registry, car/, physics/, ai/ |
| `game/modeRuntime.ts`, `ui/modeUi.ts`, `ui/modeUiHooks.ts` | Node-safe `ModeSimPlugin` registry + browser `ModeUiPlugin` dispatchers (HUD, pause/loading meta, fast restart, finish persistence) | stepSystems, meta/economy |
| `meta/` | `garage.ts` (`urr.garage.v4` + v1–v3 migration & corrupt backup), `access.ts` (predicate unlocks), `economy.ts` (cash/payouts/risk), `catalog.ts` (modes/classes), `settings.ts` (`urr.settings.v1`), `timeTrialMedals.ts`, `timeTrialRewards.ts`, `ghostStore.ts` (`urr.ghosts.v1`) | car/, tracks/registry |
| `ui/` | Declarative `ScreenStack` (`stack.ts`, `widgets.ts`), `circuitMeta.ts`, `atlas.ts`/`landscapes.ts`/`circuit.ts`, Garage (`garageBrowse.ts`, `garageWorkshop.ts`), `soloSetup.ts`, Settings (`settingsScreen.ts`, `controlsSchematics.ts`, `settingsInstruments.ts`, `settingsArt/` for reactive SVG illustrations), Local Battle (`screens/splitSetup.ts`, `battlePrint.ts`), Online MP (`mpSession.ts`, `mpLobbyScreen.ts`, `onlineRoomScreen.ts`, `onlineResultsFooter.ts`), modular CSS via `shell.css` | Game, showroom, input/, meta/, net/ |
| `ui/idlePower.ts` | Node-safe Idle Power-Saver state machine (`active`/`throttled`/`sleep`), showroom pause latch, and offline-race AFK rule | *(pure, no runtime deps)* |
| `car/CarPhysics.ts`, `carBody.ts`, `ground.ts`, `handling.ts`, `collision.ts`, `proximity.ts`, `nitro.ts`, `drivetrain.ts` | Node-safe car state, Rapier capsule body, f64 ground/flight controller, arcade grip/drift ([0002](decisions/0002-arcade-grip-model.md)), wall bounce, near-miss sensing, nitro, cosmetic gearbox | physics/, track/, configs |
| `car/cars.ts`, `carStats.ts`, `customization.ts`, `crews.ts`, `Car.ts`, `carMesh.ts`, `landingSpring.ts`, `showroom.ts`, `models/` | 15-car `ROSTER_DEFS`, per-car stats ([0013](decisions/0013-per-car-stats.md)), loadouts/liveries, `CAR_MODEL_META`, procedural model builders (`shapeHelpers.ts`, `kit.ts`, `crewDecals.ts`), car visuals/spring, showroom stage | Three.js, CarPhysics |
| `physics/` | `rapier.ts` (async WASM init), `PhysicsWorld.ts` (Rapier world + independent f64 `GroundIndex`), `groundIndex.ts`, `trackGround.ts`, `trackWalls.ts`, `collisionGroups.ts` (all Node-safe) | Rapier, track/ |
| `ai/` | `AIDriver.ts` (pure-pursuit, overtaking, legal splits, nitro, stuck reset, seeded RNG), `racing.ts` (corner/braking planning & squeeze), `personality.ts` (5 rival styles), `dda.ts` | track/, CarPhysics, configs |
| `tracks/registry.ts` | Authoritative list of 8 circuits (`c1-shinkai-bay`..`c8-kazan-steelworks`) + test fixtures (`test`, `elevation`, `junction`); `getTrackDef()` / `cityDecoratorFor()` (Node-safe) | track/ |
| `track/` | Route contracts (`route.ts`, `DrivingRoute.ts`), flat routes (`Track.ts`, `SampledRoute.ts`, `LegacyLoop.ts`, `FlatRoute.ts`), 3D `NetworkRoute.ts` + `routeValidator.ts` + `routeBuilder.ts` + `routeGround.ts`, track defs (`*Def.ts`), visual theme tables (`circuitVisualThemes.ts`, `circuitBarrierThemes.ts`), and 3D road meshes (`networkGeometry.ts`, `networkMesh.ts`, `roadTextures.ts` + `roadWear.ts` → `streetStyle.ts`, `networkMeshGeo.ts` → `networkBarrierMesh.ts`/`networkMarkingsMesh.ts` → `networkCityMesh.ts`, `startPortals.ts`, `trackMesh.ts`) | Three.js, configs |
| `render/` (core) | `environment.ts`, `lookPresets.ts` + `trackLookOverrides.ts`, `postfx.ts` (`DeferredBloomPass` + fused MotionBlur/Grade + FXAA), `gpuClass.ts`, `spatialChunk.ts` (240 m sector culling), `surfaceShader.ts`, `waterShader.ts`, `horizonBackdrop.ts`, `groundContinuityPlan.ts`/`groundBiomeSpecs.ts`/`groundMaterial.ts`/`terrainBuilder.ts`, `disposeScene.ts`, `glow.ts`, `racePresentation.ts` | Three.js, track/, RENDER |
| `render/` (city & circuits) | `circuitPlanRegistry.ts` (Node-safe planners) + lazy `circuitArtRegistry.ts` (browser `circuits/*Plugin.ts`), `cityPlan.ts`/`cityPlanTypes.ts`/`cityPlanning.ts`/`cityGrid.ts`/`networkCity.ts`/`city.ts`/`flatCity.ts`, building kit (`buildingKit.ts`, `buildingPrefabs.ts`/`buildingArchetypes.ts`, `buildingMaterials.ts`/`facadePainters.ts`, `buildingGeometry.ts`), `networkDecorTypes.ts`/`networkDecorPlan.ts`/`networkDecor.ts`, shared helpers (`circuitClearance.ts`, `circuitPlanHelpers.ts`, `circuitKitHelpers.ts`, `motionPath.ts`, `streetLamps.ts`, `tunnelLighting.ts`, `roadsideKit.ts`, `instancedFoliage.ts`, `instancedTownFoliage.ts`), `districtPasses/`, per-circuit `*Kit.ts`/`*Motion.ts`, `fx/`, `carMeetStage.ts`/`meet*.ts`, `garageBay.ts` | Three.js, NetworkRoute, cityKit |
| Car Meet artwork | `render/meetLettering.ts` paints crew and garage marks into the meet atlas. `meetCrews.ts` builds outdoor stands, `meetWorkshop.ts` builds the garage and shop, and `meetSupper.ts` shares cart positions with the cook and steam effects. | Canvas, meetKit |
| C2 and C7 roadside | `districtPasses/kuroganeRoadside.ts` fits rock cuts and drainage. `districtPasses/sakuragiRoadside.ts` fits shop thresholds and canal walks into the harbour batch. | Compiled road edges, terrain and Harbour builders |
| C1 and C6 roadside | `districtPasses/shinkaiRoadside.ts` builds pedestrian frontage and promenade shelters. `districtPasses/tatsumiRoadside.ts` builds expressway shoulders, service conduits and acoustic panels in the existing city batches. | Compiled road edges and Harbour builders |
| C3 and C8 roadside | `districtPasses/minatoRoadside.ts` fits loading courts and drydock access to the apron. `districtPasses/kazanRoadside.ts` builds foundry service walks and the outer quarry shoulder. | Compiled road edges and Harbour builders |
| C4 and C5 roadside | `districtPasses/arashiRoadside.ts` builds inspection works, slate cuts and penstocks. `districtPasses/yotsubaRoadside.ts` fits station paving, stairwells and viaduct fronts. | Compiled road edges and Harbour builders |
| `audio/` | Pure curves/manifests (`audioCurves.ts`, `engineMix.ts`, `engineSamples.ts`, `landmarkAudioPlan.ts` — Node-safe); browser Web Audio (`AudioEngine.ts`, `raceStage.ts`, `raceMusic.ts`, `raceSfx.ts`, `garageSfx.ts`, `uiSfx.ts`, `roadSounds.ts`, `menuSound.ts`, `nitroSound.ts`, `landmarkAudio.ts`) | Web Audio, configs |
| `camera/`, `input/` | `ChaseCamera.ts` + `cameraFx.ts`; `Keyboard.ts`, `gamepad.ts`, `PlayerInput.ts`, `splitBindings.ts`, `menu.ts` (`cameraFx`, `gamepad`, `splitBindings` Node-safe) | PhysicsWorld, configs |
| `render/onlineMeet.ts` | Online showroom lineup, parking slots, camera framing and driver label projection | Three.js, car models, meet stage |
| `net/`, `relay/`, `scripts/mp-relay.mjs` | Host-authoritative Multi-PC netcode (binary codecs, prediction/interpolation, `NET_PROTOCOL_VERSION`), Cloudflare Worker + Durable Object relay, local dev relay | world, CarPhysics, bus |
| `debug/` | Drop-down developer console (`devConsole.ts`, `devConsole.css`, Node-safe `consoleCommands.ts`), lazy `F2`/`?dev` `devTools.ts` (lil-gui + telemetry), and `routeOverlay.ts` (Node-safe geometry builder + lazy `O` overlay) | configs, NetworkRoute |

### Config files

Mutable objects edited live by `?dev` lil-gui — always read at the point of use, never cache in module constants:

| File | Exports |
|---|---|
| `car/cars.ts` | `ROSTER_DEFS` per-car stat templates (live sliders edit `world.player.phys.stats`) |
| `car/carConfig.ts` | `CAR` (shared world/air rules, `CAR_COLORS`) |
| `car/nitroConfig.ts` | `NITRO` (refill rates, near-miss distances) |
| `car/drivetrainConfig.ts` | `DRIVETRAIN` (cosmetic gear ratios, shift points) |
| `ai/aiConfig.ts` | `AI`, `COMPETITIVE_AI` |
| `camera/cameraConfig.ts` | `CAMERA` (chase + camera FX) |
| `render/renderConfig.ts` | `RENDER`, `SPEED_LINES` |
| `render/fx/drivingFxConfig.ts` | `DRIVING_FX` |
| `track/trackConfig.ts` | `TRACK` |
| `game/raceConfig.ts` | `RACE` |
| `input/inputConfig.ts` | `INPUT` (deadzones, steering curve, rumble, key bindings) |
| `audio/audioConfig.ts` | `AUDIO` |

## Audio assets and loading

Recorded petrol loops live in `public/audio/engine/{on,off}_{low,high}.wav` (16-bit mono 48 kHz WAV, CC0/public-domain, documented in `public/audio/engine/CREDITS.md`, listed in `audio/engineSamples.ts`, prepared via `scripts/prepare-engine-loops.mjs`). `AudioEngine` decodes loops asynchronously on first user gesture and runs persistent looping `AudioBufferSourceNode`s modulated only via `AudioParam`s (zero per-frame node allocation), paired with per-car `RaceStage` voice/exhaust shaping.

## Physics world

Cars are Rapier rigid bodies (`@dimforge/rapier3d-compat`, WASM inlined) with arcade handling on top ([0009](decisions/0009-rapier-car-bodies.md), [0003](decisions/0003-rapier-for-crashes.md)).

- **Init:** `initPhysics()` compiles WASM once (`main.ts` and `test/setup.ts`); nothing may construct `PhysicsWorld` before it resolves.
- **One world:** `PhysicsWorld(track)` owns zero gravity, the 120 Hz fixed step, static wall trimesh colliders (friction 0, restitution 0; legacy inner faces at ±13.4 m, ±2 m Y), and an independent f64 `GroundIndex`.
- **Car body:** Dynamic horizontal capsule (2.2 m wide × 3 m long, mass 1, friction 0, restitution 0.3, 1 m soft CCD), rotations locked (handling owns heading). Y translation locks only when grounded on level support and unlocks on slopes/flight. Rapier positions are f32; heading and velocity stay f64 in `CarPhysics`.
- **Ground index (`physics/groundIndex.ts`):** Outside Rapier (avoids Rapier 0.21.0 f32 ray drift and `featureId = 0` on stacked faces; see [0011](decisions/0011-elevation-and-ground-contact.md)). Snapshots road/floor/custom trimesh triangles into an 8 m XZ grid (plus a `y = 0` ±20 km floor) and answers `groundBelow(x, yTop, z, maxDrop, out)` in f64 with zero allocations and deterministic lowest-index ties. `GROUND = 4` and `PROBE = 8` collision bits stay reserved (`CAR = 1`, `WALL = 2`).

## Car physics modules

`CarPhysics(track, physics, stats = DEFAULT_CAR.stats, opts?)` copies its own mutable `stats` and runs each fixed step in three shared phases:

1. **`CarPhysics.drive(input, dt)`** (`driving` system): `handling.steerAndYaw` → `handling.applyGrip` → `nitro.drainNitro` → `handling.longitudinal` → `ground.driveGround` (support-tangent follow, flight gravity, swept landing clamp) → write body heading and velocity.
2. **`stepCars(physics, cars, dt)`** (`physics` system): one `world.step()`, collect `CarContact[]` (positive normal impulse + 5 mm resting `touching`), then per-car `afterStep`: read XYZ, apply pair impulse (XZ for two Y-locked cars, XYZ otherwise), project onto track and apply wall glance-off (filtering `|ny| > 0.5` barrier tops/undersides), run support + 0.05 s ballistic crest probe, update `grounded`/`airTime`/`airborne` (6 unsupported steps at 120 Hz = `CAR.coyoteTime`), sync body Y-lock/velocity.
3. **`senseCars(cars, dt)`** (`nitro` system): continuous per-step wall and rival near-miss nitro fills (`proximity` + `nitro`).

**Ownership rules:** Handling owns `heading`, `yawRate`, XZ velocity (f64); ground owns `vy`/support; Rapier owns position and car-vs-car restitution; wall bounce and near-miss proximity are ours. Always teleport via `placeAt` (zeros velocity, syncs `prev*`, clears per-step flags, keeps nitro). `R` reset uses `resetLateral` (`game/resetSpot.ts`) without changing `s`.

## Flat route compatibility (decision 0010)

`Track` extends `RaceRoute`; `LegacyLoop` (test-only handling/parity baseline) and `FlatRoute` (`?track=test`) share `SampledRoute` (`sampleAt`, `project`, `buildBarriers`, caller-owned reusable outputs, zero per-step allocation). Barrier runs keep original right-then-left collider insertion order so flat-route simulation stays bit-exact against `test/flatGolden.json`.

## Multi-edge 3D routes (`NetworkRoute`)

`NetworkRoute` (`track/NetworkRoute.ts`) compiles `NetworkRouteDefinition`s into closed 3D `RaceRoute`s with plan curves (`line`/`arc`/`cubic`), parabolic vertical profiles, keyed `RoadProfile`s, `legalSplits[]`, junctions/blocked arms, tunnels, and jump ranges. `routeValidator.ts` enforces compile-time invariants (1 mm seam/closure, barrier clearance, stacked-deck headroom, valid junctions/splits). `buildRouteGroundMesh` (`track/routeGround.ts`) builds shared-vertex road/junction/apron ground triangles for `GroundIndex`.

`NetworkRoute.project(x, y, z, hint?, out?)` uses a zero-allocation `±20`-segment local hint search (`y - surfaceY ∈ [-1, +2]` m), falling back to a 16 m 3D XZ spatial grid that rejects decks >1 m above the query and prefers the highest deck below an airborne car. `DrivingRoute` (`Track | NetworkRoute`) is the runtime boundary; `networkGeometry.ts` adds barrier colliders and deck underside filtering.

## Elevation, slopes & flight rules

`CarPhysics` tracks `y, vy, prevY`, `grounded`, `airborne`, `airTime`, `landImpact`, and `support` ([0011](decisions/0011-elevation-and-ground-contact.md)). Grounded driving applies longitudinal slope gravity (ignoring grades <15% when stopped without throttle). After coyote time, `steerInAir` turns only within `maxSlip` of velocity; grip/throttle/brake/drag/drift stop while nitro still thrusts along the nose up to `vmax` ([0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)). Touchdown preserves horizontal velocity and exposes `landedAirTime` for `landing` events.

On 3D networks, near-misses require vertical overlap (`<= NITRO.carNearMissMaxDy`, 2.5 m for cars), and falling >3 s unsupported or >20 m below `PhysicsWorld.lowestGroundY` invokes `placeAt` at the last confirmed road point. Confirmed progress freezes in flight and confirms crossed checkpoints on valid landing ([0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)).

## Key data shapes

- **`DriveInput`** `{ throttle, brake, steer, nitro, handbrake }` — single driver interface for keyboard, gamepad, AI, and netcode.
- **`TrackProjection`** `{ index, s, lateral, tx, tz }` — route projection consumed by physics and AI.
- **`CarContact`** `{ a, b, impulse }` — car-vs-car momentum exchange returned by `stepCars`.

## Testing

Vitest (`vite.config.ts`) runs headless in Node across three projects (sequential `groupOrder`, `maxWorkers: 2` for WASM projects):

- **`unit`** (`npm run test:unit`): Pure JS/TS tests (no Rapier WASM) — UI screens/stack, Garage persistence & economy, audio curves/manifests, circuit plans/scenery/clearance, import-graph acyclicity (`test/importGraph.test.ts`), and cross-registry contracts (`test/extensibilityContracts.test.ts`).
- **`sim-fast`** (`npm test` runs `unit` + `sim-fast`): Physics, Rapier seam, `GroundIndex`, elevation/flight, handling feel gates (`test/handling.test.ts` ↔ [TUNING.md](TUNING.md)), race rules/gaps/restarts, `modeRuntime`, AI tactics/racing, multiplayer sim/net, per-circuit route validation, and flat-route golden hashes (`test/flatParity.test.ts`).
- **`slow`** (`npm run test:full` adds `slow`): Long seeded multi-car race simulations across C1–C8 plus competitive pace and rubber-banding suites.
- **`test/harness.ts`**: Shared headless helpers (`newPhysics`, `openTrack`, `stepBare`, `eventRig`). Browser-only `Game.ts` is excluded from Node tests.

## Flat golden traces and the parity review gate (E1)

`test/flatScenarios.ts` runs fixed-input handling, scrape, and wall-hit scenarios at 120 Hz through the real fixed-step systems; `test/flatParity.test.ts` verifies FNV-1a/32 hashes of normalized Float64 bits and bus events against `test/flatGolden.json`. Only `npm run golden:update` regenerates the file (never automatic; must be explained).

For the full exact gate (including seeded 90 s 6-car AI races on both flat routes), compare against a clean `main` worktree/clone with matching `node_modules`:

```bash
git worktree add --detach /tmp/parity-main main
node scripts/parity.mjs --base /tmp/parity-main
```

The script writes per-step JSONL traces to `node_modules/.cache/e1-parity/{base,branch}` and reports the first differing scenario, step, car, and field.
