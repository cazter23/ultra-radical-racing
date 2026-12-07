# Ultra Radical Racing: agent guide

A 3D browser street racer in **Three.js + Vite + TypeScript**, with **Rapier** physics under arcade handling. It's at the prototype stage: a neon loop track, an arcade car with drift and nitro, 5 AI opponents, a chase camera and bloom. Next it heads toward **neon city street racing with traffic** (see [docs/VISION.md](docs/VISION.md) and [docs/ROADMAP.md](docs/ROADMAP.md)).

This file is the source of truth for every coding agent. `CLAUDE.md` imports it.

## Commands

```bash
npm install
npm run dev        # Vite dev server (http://localhost:5173)
npm run build      # tsc type-check + production build
npm test           # headless handling / AI / track / flat golden tests (Vitest, two workers; about 1 min on the reference PC)
npm run golden:update # explicitly regenerate fixed-input flat hashes; never run by tests
node scripts/parity.mjs --base <main-checkout> # full exact review gate, including AI races
```

- **Golden traces:** any change that regenerates `test/flatGolden.json` must call it out and explain why in its summary. See the golden/parity workflow in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

- **`?track=<id>`** selects a registered route from `src/tracks/registry.ts`: `'legacy'` (default loop), `'test'` (flat 1.505 km variable-width fixture), `'two-way'` (1.903 km flat oncoming-traffic fixture, e.g. `?track=two-way&traffic&autopilot&mute`), `'elevation'` (2.252 km figure-eight with ramp, y = 8 bridge and jump, e.g. `?track=elevation&autopilot&mute`), `'junction'` (C1a fork/off-route/blocked-street fixture, e.g. `?track=junction&autopilot&mute`), or `'c1-shinkai-bay'` (Shinkai Bay, the 2.650 km city circuit with junctions J1–J6, a strict shortcut, a y = 9 m skyway and the Harbour Jump; traffic off until T6, e.g. `?track=c1-shinkai-bay&autopilot&mute`).
- **`?traffic`** enables Phase 4 civilian traffic on routes with `traffic.allowed` (every registered track since T5, e.g. `?track=elevation&traffic&autopilot&mute`).
- **`?laps=N`** sets the race lap count in `RaceSetup`.
- **`?seed=N`** sets a deterministic u32 master seed in `RaceSetup` (derives AI driver seeds/phases and traffic seed).
- **`?car=<id>`** selects the player car from `src/car/cars.ts` (`default`, `test-quick`, `test-fast`; unknown ids use default). Test cars are temporary placeholders.
- **`?autopilot`** in the URL hands the player car to the AI, for hands-off checks.
- **`?mute`** starts the game with all audio muted (M still toggles).
- **`?gfx=low|high`** forces the graphics preset (`src/render/gpuClass.ts`). Without it, integrated GPUs (Intel except Arc, AMD Radeon(TM) Graphics / Vega / nnnM APUs) and software renderers (SwiftShader, llvmpipe) get Low (0.75 render scale with a ~1080p buffer cap, FXAA instead of 4× MSAA, half-res bloom); everything else gets High. The tuning panel (Render → graphics preset) switches it live; the H readout shows `GFX`. GPU timing and picture tools: `scripts/gpu-profile.mjs`, `scripts/pixcheck.mjs`, `scripts/pixdiff.mjs`.
- **Dev console hook:** `window.urr.newRace(setupOverrides?)` disposes the current `Game` and starts a new one on the same `WebGLRenderer` (e.g. `window.urr.newRace({ trackId: 'elevation' })`).
- **Adding a track:** register a new `TrackDef` entry in `src/tracks/registry.ts` (`id`, `name`, `build()`, `defaultLaps`, `traffic: { allowed }`, `tags`). Do not add `?track=` branches in `main.ts` or `Game.ts`; mesh selection stays keyed off the returned route type (`NetworkRoute` vs flat `Track`).
- **Agents always run the game muted:** open it with `?mute` (e.g. `?autopilot&mute`). Any key or pointer event, even a synthetic one, starts the audio, and the user hears it.
- **In-game keys:** WASD/arrows drive, Shift drift, Space nitro, R reset car (ignored in the countdown; picks a spot clear of other cars), Enter restart race, H readout, `` ` `` tuning panel, O route authoring overlay (off by default; synced with Debug → Route overlay), M mute, F phase 1 effects on/off (HUD shows FX ON/OFF), E engine voice: electric (default), recorded petrol loops, synth placeholder (HUD shows ENG).
- **Gamepad (standard layout, simultaneous with keyboard):** Left stick steer, RT/R2 throttle, LT/L2 brake/reverse, A/Cross nitro, B/Circle or RB/R1 handbrake/drift, View/Select/Share reset car, Start/Options restart race, Y/Triangle FX on/off.

## Layout

```
src/
  main.ts              creates the app-lifetime renderer, builds RaceSetup from URL flags, runs Game & window.urr.newRace
  game/Game.ts         builds the world from RaceSetup, owns event bus, system lists, loop and Game.dispose()
  game/raceSetup.ts    RaceSetup, defaultRaceSetup(), raceSetupFromSearch(), seed derivation, buildRaceWorld() [Node-safe]
  game/world.ts        World + CarEntity {phys, role, driver}                [Node-safe]
  game/events.ts       typed event bus + the event catalogue                 [Node-safe]
  game/system.ts       System { step?, frame?, dispose? }                    [Node-safe]
  game/stepSystems.ts  the fixed-step list: traffic → drive → physics → nitro → detect events → gears → race [Node-safe]
  game/systems/        one file per system (traffic, driving, physics, nitro, eventDetection, gears, race, rumble are Node-safe;
                       visuals, trafficVisuals, camera, speedLines, bloomKick, audio, hud, raceHud, render are per-frame, browser-only)
  game/restart.ts      restartRace(world): resets world, Rapier physics, cars, AI and system hooks [Node-safe]
  game/resetSpot.ts    resetLateral(): where the R reset puts the player across the road, clear of other vehicles [Node-safe]
  game/grid.ts         starting grid slots (shared by game and tests)       [Node-safe]
  game/fx.ts           FX.enabled, the F-key A/B switch for phase 1 effects   [Node-safe]
  input/               Keyboard.ts (DriveInput + shared press handlers), gamepad.ts (pure mapping, merge, edges [Node-safe]),
                       PlayerInput.ts (browser poller + combined keyboard/gamepad source), inputConfig.ts (INPUT [Node-safe])
  physics/rapier.ts    Rapier import + initPhysics() (async WASM init)    [Node-safe]
  physics/PhysicsWorld.ts  the Rapier world: wall colliders, step, contact queries  [Node-safe]
  physics/trackWalls.ts    collider bands from shared route barrier runs   [Node-safe]
  car/cars.ts, carStats.ts  Node-safe car registry/templates + CarStats; copied once per car
  car/CarPhysics.ts    owns car state + its Rapier body; drive() = handling, stepCars() = Rapier
                       step + walls + contacts, senseCars() = nitro + near-miss  [Node-safe]
  car/handling.ts, collision.ts, proximity.ts, nitro.ts, carBody.ts
                       steer/grip/drift, wall response, near-miss sensing, nitro meter,
                       capsule footprint + body                             [all Node-safe]
  car/Car.ts           physics + visuals glue, interpolation, nitro visuals
  car/carMesh.ts       procedural car model
  car/drivetrain.ts    cosmetic gear + rpm from speed and throttle           [Node-safe]
  audio/               Web Audio: audioCurves.ts, evCurves.ts, engineMix.ts (pure maths), engineSamples.ts (loop manifest),
                       audioStatus.ts (HUD sound-gesture flag) [all Node-safe]; AudioEngine.ts (browser-only graph)
  ai/AIDriver.ts       pure-pursuit driver → DriveInput                      [Node-safe]
  traffic/             Phase 4 traffic: laneFollow, networkLanes (3D route lane chains), idm, pool, spawn, vehicleLookup, TrafficRuntime, trafficConfig [all Node-safe];
                       trafficVisuals.ts (browser-only instanced low-poly hull + emissive lights)
  tracks/registry.ts   track registry (TrackDef lookup for legacy, test, elevation, junction, two-way) [Node-safe]
  track/Track.ts       compatibility entry point for the legacy route         [Node-safe]
  track/route.ts       edge/profile/route types and reusable query outputs     [Node-safe]
  track/SampledRoute.ts  shared base of the flat routes: sampling, projection, frames, barriers  [Node-safe]
  track/LegacyLoop.ts  one-edge route: sampled sections + shared barrier runs  [Node-safe]
  track/FlatRoute.ts   compiles a flat periodic edge with keyed road profiles  [Node-safe]
  track/testTrackDef.ts  authored variable-width fixture for ?track=test       [Node-safe]
  track/twoWayTrackDef.ts  flat four/two-lane oncoming fixture for ?track=two-way [Node-safe]
  track/trackDef.ts    track control points
  track/trackMesh.ts   road, walls, neon tubes, arches
  camera/ChaseCamera.ts
  render/              environment (night sky, ground), city.ts (seeded buildings, lamps, gantries; visual only)
                       and post-processing (bloom)
  debug/devTools.ts    HUD + lil-gui tuning panel
  debug/routeOverlay.ts  dev-only route authoring debug overlay (O key + Debug → Route overlay; Node-safe geometry builder)
  Tuning, one file per area next to the code it tunes:
    car/cars.ts (per-car stats templates)   car/carConfig.ts (CAR world/air rules, CAR_COLORS)
    car/nitroConfig.ts (NITRO shared refill rules)   ai/aiConfig.ts (AI)
    camera/cameraConfig.ts (CAMERA)   render/renderConfig.ts (RENDER, SPEED_LINES)   track/trackConfig.ts (TRACK)
    car/drivetrainConfig.ts (DRIVETRAIN)   audio/audioConfig.ts (AUDIO)   game/raceConfig.ts (RACE)
    traffic/trafficConfig.ts (TRAFFIC)   input/inputConfig.ts (INPUT)
public/audio/          static audio assets, served as-is: engine/ holds the engine loops + CREDITS.md (CC0 only)
scripts/               one-off asset tools (prepare-engine-loops.mjs builds the engine loops)
test/                  Vitest: handling feel, AI race, track geometry, events, game wiring
docs/                  vision, roadmap, architecture, tuning targets, decision records
```

## Conventions you must follow

- **Coordinates.** Y is up and the world is the flat XZ plane.
  - Heading `h` → forward `(sin h, cos h)`, right `(-cos h, sin h)`.
  - **Positive steer = right = heading decreases.**
  - Track tangent `t = (tx, tz)`, right-hand normal `n = (-tz, tx)`. Positive `lateral` means right of the travel direction.
  - Car meshes face +Z and `rotation.y = heading`.
  - A sign slip here mirrors the steering. Test it.
- **Fixed timestep.**
  - Physics steps at 120 Hz in `Game.ts` (the fixed-step systems), and rendering interpolates using `prevX/prevZ/prevHeading`.
  - One Rapier `world.step()` per fixed step for every car, in the `physics` system. Never step the Rapier world anywhere else.
  - Physics must never use frame `dt` or wall-clock time.
- **Systems and events.**
  - New behaviour (audio, particles, traffic, race logic) is a **system** added to `Game`'s ordered lists, not an edit to the loop. See "How to add a system" in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
  - Gameplay moments (`wallHit`, `nearMiss`, `driftStart/End`, `nitroStart/End`, `carHit`, `gearShift`) are **events** on the bus. React with `bus.on`; don't poll `CarPhysics` flags from new code.
  - `CarPhysics` stays unaware of the bus; the `eventDetection` system emits from the fixed step. Fixed-step systems use only the `dt` they're given, never frame time.
- **Tuning lives in per-car `src/car/cars.ts` stats templates and the per-area config files** (`carConfig.ts`, `nitroConfig.ts`, `aiConfig.ts`, `cameraConfig.ts`, `renderConfig.ts`, `trackConfig.ts`; paths in Layout above).
  - The config objects are mutable because the lil-gui panel edits them live.
  - `CarPhysics.stats` is a mutable per-instance copy made at construction. Read `car.stats.x` at the point of use; Car/Nitro sliders edit only the player instance. Shared world/air rules remain in `CAR`, shared nitro refill rules in `NITRO`. Never cache these values in module-level constants.
  - New per-car values go in `CarStats` and `cars.ts`; shared tunables go in the config file of the area they tune, plus a slider in `devTools.ts` if they affect feel. Don't make a new catch-all config file.
- **One input shape.** Player and AI both produce a `DriveInput` and share `CarPhysics`. Don't fork physics per driver.
- **Physics init is async.** Rapier's WASM must be compiled before any `PhysicsWorld` exists: `main.ts` awaits `initPhysics()` before `new Game`, and tests get it from `test/setup.ts`. A car needs a world (`new CarPhysics(track, physics)`); move it only with `placeAt` ([decision 0009](docs/decisions/0009-rapier-car-bodies.md)).
- **Node-safe modules** (`Track`, `CarPhysics`, `physics/`, `AIDriver`, the config files, and the files marked in Layout under `game/`) are imported by tests.
  - They must not touch `window`/`document`/WebGL at import time.
  - Keep DOM and Three.js scene code in the mesh, render, camera and debug modules, and in `Game.ts` and the per-frame systems.
- **Speed-feel effects honour `FX.enabled`.** Any new camera, screen or audio effect that is part of the speed feel must do exactly nothing when it is false, so F gives a true A/B.
- **Glow.**
  - Bloom threshold is ~0.55, so things glow by using HDR colours: `glow(hex, k)` with `k > 1` on `MeshBasicMaterial`.
  - Always render through the post-fx composer (HalfFloat target), not `renderer.render`.
- **Handling feel is protected.** `test/handling.test.ts` guards it, with targets in [docs/TUNING.md](docs/TUNING.md).
  - Don't change steering, grip or drift values unless the task asks.
  - If you change them on purpose, update the test thresholds and TUNING.md together, and call it out.

## Definition of done

1. `npm run build` passes (no type errors).
2. `npm test` passes. Don't loosen a threshold just to make it pass; explain any intentional change.
3. Visual changes are checked in the running game, and the screenshots are actually *looked at* (see "Self-review before you finish" below). If you couldn't check, say so.
4. Docs are updated:
   - Roadmap status in [docs/ROADMAP.md](docs/ROADMAP.md).
   - [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) if module structure or data flow changed.
   - A new note in [docs/decisions/](docs/decisions/) for any significant or hard-to-reverse choice (new dependency, physics model, track format).

## Working rules

- **Stay in scope.** Touch only the files your task needs. If you must change a shared file (a config file, `Game.ts`, `main.ts`), keep the edit small and list it in your summary.
- **One branch per task.** Commit or push only when the user asks.
- **New dependencies** need a one-line reason in your summary (and a decision note if they're structural, like Rapier).
- **Don't reopen settled decisions** in [docs/decisions/](docs/decisions/) without new evidence. Propose a superseding note instead.
- **Report honestly:** what you verified, what you couldn't, and any test output if something fails.

## How much to test

A full `npm test` plus parity takes several minutes, and repeated runs are the biggest time sink in a task. Test in proportion:

- **While working:** run only the test files your change touches (`npx vitest run test/<file>.test.ts`), plus `npm run build` for types.
- **Full `npm test` and `scripts/parity.mjs`: once, at the end,** after your final rebase onto main. Run them again only if that run fails and you fix something, or if main moves again before you finish.
- **Browser screenshots and the 20-race leak check:** only when your change touches rendering, scene setup or `dispose` code. Take each screenshot set once, near the end.
- **Measurements** (timings, draw calls, race stats): once, on the final code. Don't re-measure after doc-only or unrelated changes.
- If a brief asks for more checks than this, do what the brief asks, but still don't repeat a full run that already passed on the same code.

## Self-review before you finish

Passing tests is not the same as done. These are the misses review keeps finding, so check each one that applies before you write your summary.

- **Look at every screenshot you take, and describe it.** For each one, write one line in your summary saying what is in the frame and anything wrong with it. Check:
  - **Scale against the car.** The car is about 3 m long and 2.2 m wide (`carBody.ts`). A lamp, mast or kiosk that dwarfs it, or a crowd of props smaller than it, is wrong.
  - **Direction.** Arrows, signs and chevrons point the way traffic actually drives on that lane.
  - **It reads as the thing.** View it from the chase camera at speed *and* up close. A parked car must look like a car, not stacked boxes; water must look like water.
  - **It sits right.** Nothing floats, sinks into the road, z-fights, or blocks the driving line.

  If something looks off and you leave it, say so in the summary. Don't take a screenshot just to tick the box.
- **Every new piece of mutable state has a reset.** When you add a field to a slot, car, driver or system, clear it in *every* path that reuses the object (`reset`, `retire`, restart and pool reuse), and make sure an exact-restart test covers it. A value that survives a restart breaks determinism.
- **Watch test cost.** Report `npm test` wall time before and after your change. If your new tests add more than about 5 s, say why, and trim the simulation length first rather than raising timeouts.
- **Keep files and functions small.**
  - Aim for new files under about 800 lines and functions under about 150. Split by concern rather than growing one file.
  - Don't split existing large files unless your task asks for it.
  - Replace long `if/else` chains of hand-picked thresholds with a named table or config entry.
  - Allocate `THREE.Color`/`Vector3` once per build, never per frame.
- **Read your own diff once as a reviewer** before you commit: leftover debug code, unused exports, dead branches, comments that no longer match the code.
- **Split the summary into "verified" and "assumed".** Say what you ran or looked at, and what you're inferring.

## Docs index

- [docs/VISION.md](docs/VISION.md): what the game is going for
- [docs/ROADMAP.md](docs/ROADMAP.md): phases, scope, status
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): frame loop, modules, extension points
- [docs/TUNING.md](docs/TUNING.md): handling targets and how they're measured
- [docs/EXTENSIBILITY.md](docs/EXTENSIBILITY.md): plan for tracks, cars, modes and progression, plus rules new work follows now
- [docs/decisions/](docs/decisions/): why things are the way they are
