# Architecture

## Frame loop (`src/game/Game.ts`)

`main.ts` creates the renderer and scene, awaits `initPhysics()` (Rapier's WASM, see "Physics world"), then `new Game(renderer, scene, autopilot).start()`. `Game` builds the world (track, physics world, cars), owns the event bus and two ordered system lists, and runs the loop.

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

A system is `{ step?(dt), frame?(dt, alpha, time) }` ([`game/system.ts`](../src/game/system.ts)). No framework: a system is a closure over the world and the bus.

**Fixed-step systems** (`game/stepSystems.ts`, `game/systems/`), in order. Node-safe, so tests run the same list:

| # | System | Does |
|---|---|---|
| 1 | `driving` | Each car: `AIDriver.drive` or player input → `CarPhysics.drive` (handling: sets heading and velocity on the body). Holds every car (zero throttle, full brake while rolling) during `world.race.phase === 'countdown'`. After a car finishes (or once `world.race.phase === 'finished'`), hands it to cool-down AI cruising at `RACE.cooldownSpeedMul` with nitro off (including the manual player). During the race, the player keeps nitro control under `?autopilot`. |
| 2 | `physics` | `stepCars`: one Rapier `world.step()` for all cars, then car-vs-car impulses, then per car the read-back, `Track.project` and the wall response. Leaves the bumps in `world.contacts`. |
| 3 | `nitro` | `senseCars`: drift and wall near-miss fills per car, then car near-miss sensing and fill. |
| 4 | `eventDetection` | Compares each car's physics state with the previous step and emits events. |
| 5 | `gears` | Cosmetic gearbox per car from speed and the step's throttle (`car/drivetrain.ts`). Emits `gearShift`. Never feeds physics. |
| 6 | `race` | Race rules (`game/systems/race.ts`): countdown, unwrapped progress from `TRACK.startS` (teleport-clamped), laps and lap times, stable standings, finish and grace period. Runs after `physics` because it needs this step's projected `phys.s`; when countdown hits zero, `driving` releases all cars on the next step. Owns `world.race` and emits the race events. |

**Per-frame systems** (`Game.ts`, `game/systems/`), in order. Browser-only:

| # | System | Does |
|---|---|---|
| 1 | `visuals` | `Car.syncVisual(alpha, dt, time)`: interpolate prev→current, roll/pitch, wheels, nitro glow |
| 2 | `camera` | `ChaseCamera.update`: car-relative smoothing, FOV with speed and nitro, plus the phase 1 speed shake and acceleration lag. Subscribes to `wallHit` (shake), `gearShift` (upshifts) and `nitroStart` (kicks). |
| 3 | `speedLines` | Faint wind streaks from ~150 km/h. Still points of air in the world, to the sides of the car's path and low, each drawn as a motion-blur trail along the car's velocity, so they follow turns and drifts. One dynamic, depth-tested mesh in the scene, kept under the bloom threshold. |
| 4 | `bloomKick` | Bloom strength += nitro kick |
| 5 | `audio` | Web Audio for the player car. The engine voice is a synthesised electric motor by default ([decision 0008](decisions/0008-electric-motor-voice.md)); E cycles it to recorded petrol loops ([decision 0007](decisions/0007-engine-samples.md)) and a synth placeholder. Everything else is synthesised ([decision 0006](decisions/0006-procedural-audio.md)). Creates the `AudioContext` on the first key press or click. Subscribes to `gearShift`, `driftStart/End`, `nitroStart/End`, `nearMiss`, `wallHit`, `carHit`. |
| 6 | `hud` | `devTools.update` (HUD readout, including FX ON/OFF) |
| 7 | `raceHud` | Neon race HUD DOM overlay (`game/systems/raceHud.ts`): centred countdown (`3, 2, 1, GO`), live position, lap, current/best lap timers, `LAP N` / `FINAL LAP` flash, player finish banner and post-race results table. Subscribes to `countdown`, `raceStart`, `lapComplete`, `carFinished`, `raceFinish` and reads `world.race` (read-only). |
| 8 | `render` | `composer.render()`: RenderPass → UnrealBloomPass → OutputPass |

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
World  { track, cars, physList, physics, player, time, contacts, inputs, drivetrains, race, resetHooks }
CarEntity { phys: CarPhysics, role: 'player' | 'rival', driver: AIDriver | null }
```

The browser `Car` (`car/Car.ts`) is a `CarEntity` plus visuals (`vis`). `driver` is null when the keyboard drives the car. `role` is where traffic joins later. `world.physics` is the `PhysicsWorld` every car's body lives in; `createWorld` takes it from the cars and checks they share it. `world.time` is sim seconds, advanced once per fixed step. `world.inputs` holds the `DriveInput` each car used this step (set by `driving`), and `world.drivetrains` the cosmetic gear and rpm per car (owned by `gears`); audio reads both. `world.race` (`RaceState | null`, owned by `race`) holds `phase` (`'countdown' | 'racing' | 'finished'`), `countdownLeft`, `elapsed`, per-car `cars` map (`progress`, `lap`, `lapTimes`, `finishTime`, `position`), live `standings`, and final `results` once finished.

**Restarting a race (`game/restart.ts`).** `restartRace(world)` (Node-safe) restores the world bit-identically to a fresh start: zeroes `world.time`, clears `contacts`/`inputs`/`drivetrains`, rebuilds the Rapier `PhysicsWorld` (freeing the old WASM world and recreating the static wall colliders), resets every `CarPhysics` (starting nitro, flags, timers, new Rapier body) and places each car on its `gridSlot`, resets every `AIDriver`, and invokes `world.resetHooks` so stateful systems (`eventDetection`, `race`, `driving`, and browser-side `raceHud`, `audio`, `speedLines`) clear their closure state without emitting stray events. In the browser, Enter calls `restartRace(world)`, zeroes the loop accumulator, resets car visuals and snaps `ChaseCamera` directly behind the player.

## Events

`game/events.ts`: a typed emitter. `bus.on(type, fn)` returns an unsubscribe function, `bus.emit(type, payload)` notifies subscribers. `Game.bus` is the bus.

| Event | Payload | Emitted when |
|---|---|---|
| `wallHit` | `{ car, impact }` | The car hits a wall. `impact` is the speed into the wall (m/s). Hits less than 0.25 s apart count as one, so a scrape is one event, **except** that during a scrape a hit also emits when it is above 6 m/s and at least 1.5× the largest impact since the scrape began. |
| `nearMiss` | `{ car, kind: 'wall' \| 'car' }` | The car *enters* a near-miss with a wall or another car |
| `driftStart` / `driftEnd` | `{ car }` | `drifting` turns on or off |
| `nitroStart` / `nitroEnd` | `{ car }` | `boosting` turns on or off. Also fires when the tank runs dry. |
| `carHit` | `{ a, b, impulse }` | Two cars bump. `impulse` is the velocity change each car received (m/s). |
| `gearShift` | `{ car, gear, up }` | The cosmetic gearbox changed gear. `gear` is the new gear (1 to 6). Emitted for every car; players and rivals both get downshifts when slowing. |
| `countdown` | `{ secondsLeft }` | Start countdown tick, emitted once per whole second (e.g. `3`, `2`, `1`). |
| `raceStart` | *(none)* | Countdown reached zero; cars are released and the race clock starts. |
| `lapComplete` | `{ car, lap, lapTime }` | A car completed `lap` (1-based, up to `RACE.laps`). `lapTime` is seconds for that lap. Reversing and re-crossing does not re-emit. |
| `carFinished` | `{ car, position, time }` | A car reached `RACE.laps × track.length`. `position` is 1-based; `time` is race seconds since `raceStart`. |
| `raceFinish` | `{ results }` | The player has finished and either every car has finished or `RACE.finishGraceSeconds` has passed. `results` ranks finished cars by finish time, then unfinished cars by progress. |

Each is emitted once per transition, never every step. `car` is the `CarEntity`; compare with `world.player` for player-only effects.

**Physics stays unaware of the bus** ([decision 0005](decisions/0005-systems-and-events.md)). `CarPhysics` keeps its polled flags (`wallImpact`, `nearMissWall`, `nearMissCar`, `drifting`, `boosting`), and the HUD, the AI test and the handling tests still read them. The `eventDetection` system turns them into events. The physics step (`stepCars`) returns the car-vs-car contacts (`CarContact[]`).

## Modules

| Module | Responsibility | Depends on |
|---|---|---|
| `*/…Config.ts` | Tunables as mutable objects, one file per area, next to the code they tune (see below) | none |
| `game/Game.ts` | World setup, car spawning, bus, system lists, the loop. Browser-only. | everything |
| `game/world.ts`, `events.ts`, `system.ts`, `stepSystems.ts`, `systems/` | World, bus, system interface, fixed-step systems and the per-frame ones | CarPhysics, PhysicsWorld, AIDriver, Track |
| `physics/rapier.ts` | Imports Rapier; `initPhysics()` compiles its WASM once (awaited by `main.ts` and `test/setup.ts`). Node-safe. | Rapier |
| `physics/PhysicsWorld.ts` | The Rapier world: zero gravity, the fixed timestep, the static wall colliders. `step(dt)`, `wallContact` (touching wall + normal at the current pose), `impulseBetween` and `touching` for a collider pair. Node-safe after init. | rapier, trackWalls, Track |
| `physics/trackWalls.ts` | Wall geometry from the `Track` samples: `wallLine` (`halfWidth + 0.4`) and one closed, 3 m thick triangle-mesh band per wall. Node-safe. | Track |
| `game/grid.ts` | Starting grid slots | AI and track config |
| `track/Track.ts` | Centreline sampled at uniform arc length (`px, pz, tx, tz, curvature`); `sampleAt(s)`, `nearestIndex`, `project(x,z)` → `{s, lateral, tangent}` | three (curve maths only) |
| `track/trackMesh.ts` | Road, lane lines, walls, neon tubes, posts, arches (DOM canvas textures) | Track |
| `car/CarPhysics.ts` | Owns the car state, its Rapier body and the public surface (`drive`, `placeAt`, `speed`, `s`, `CarContact`), plus `stepCars` and `senseCars`, which run the physics and sensing halves of the step for all cars (see "Car physics modules") | the car modules, PhysicsWorld, Track |
| `car/handling.ts` | Steering ramp and yaw, the grip model ([decision 0002](decisions/0002-arcade-grip-model.md)), longitudinal accel/brake/drag, drift detection. Produces the new velocity; takes `boosting` and `vmax` from nitro. Node-safe. | car and nitro config |
| `car/collision.ts` | The wall response, given Rapier's contact normal: bounce, scrub, nose nudge along the wall, `wallImpact`. Car-vs-car bumps are Rapier's. No nitro or near-miss logic. Node-safe. | car config |
| `car/proximity.ts` | Near-miss sensing: wall gap, car-in-range, relative speed. Node-safe. | carBody, Track |
| `car/nitro.ts` | Meter, drain, `boosting`/`vmax`, drift + wall near-miss fill, car near-miss fill. Node-safe. | car and nitro config |
| `car/carBody.ts` | The car footprint and body: capsule size (`CAR_HALF_WIDTH` 1.1, `CAR_HALF_LENGTH` 1.5), car restitution, CCD prediction, `wallLimit(track)`, `createCarBody`. Node-safe after init. | rapier, trackWalls, Track |
| `car/Car.ts`, `carMesh.ts` | Visuals and interpolation; no physics | CarPhysics |
| `ai/AIDriver.ts` | Pure-pursuit lane following, curvature-based target speed, traffic avoidance, stuck reset | Track, CarPhysics (read) |
| `camera/ChaseCamera.ts` | Follows the car's interpolated transform | Car |
| `render/` | Sky, floor, towers, lights; post-fx composer | Track (for placement) |
| `car/drivetrain.ts` | Cosmetic gear and rpm from speed and throttle. Node-safe. | drivetrainConfig |
| `audio/audioCurves.ts` | Pure pitch, gain and filter curves. Node-safe. | audioConfig, drivetrainConfig |
| `audio/evCurves.ts` | Pure electric-car curves: motor and gear whine pitch from road speed, inverter whistle, sport-sound layer, tyre roar, low-speed warning hum; gains from speed and throttle. Node-safe. | audioConfig |
| `audio/engineMix.ts` | Pure maths for the sampled engine: rpm crossfade weights, playback rate, on/off-load blend. Node-safe. | none |
| `audio/engineSamples.ts` | Manifest of the engine loops (file, rpm, on/off load) and their load status. Node-safe data. | none |
| `audio/AudioEngine.ts` | The Web Audio graph and one-shots: the three engine voices, loads the engine loops. Browser-only. | audioCurves, evCurves, engineMix, engineSamples |
| `camera/cameraFx.ts`, `render/speedLineCurves.ts` | Pure shake, lag and speed-line maths. Node-safe. | configs |
| `debug/devTools.ts` | HUD, lil-gui (edits config live), key toggles | the configs |

### Config files

One per area; the lil-gui panel edits them live, so read values at the point of use.

| File | Exports |
|---|---|
| `car/carConfig.ts` | `CAR`, `CAR_COLORS` |
| `car/nitroConfig.ts` | `NITRO` |
| `ai/aiConfig.ts` | `AI` |
| `camera/cameraConfig.ts` | `CAMERA` |
| `render/renderConfig.ts` | `RENDER` |
| `track/trackConfig.ts` | `TRACK` |
| `car/drivetrainConfig.ts` | `DRIVETRAIN` (gear ratios, shift points; cosmetic) |
| `audio/audioConfig.ts` | `AUDIO` (volumes, mute, sound-design curve parameters) |
| `game/raceConfig.ts` | `RACE` (`laps`, `countdownSeconds`, `finishGraceSeconds`, `cooldownSpeedMul`; `?laps=N` overrides `laps`) |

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
- **One world.** `Game` creates one `PhysicsWorld(track)`: zero gravity, the fixed timestep, and the two walls. Every `CarPhysics` gets it in its constructor and adds a body to it. `world.physics` is that world.
- **Walls.** Each wall is one static, closed triangle-mesh band built from the `Track` samples (`physics/trackWalls.ts`): its inner face is on the wall line `halfWidth + 0.4`, and it is 3 m thick. It has no friction and no restitution in Rapier: Rapier only stops the car, and the wall feel is ours.
- **Car body.** A dynamic body with Y translation locked (flat track) and every rotation locked: heading belongs to handling. The collider is a capsule 2.2 m wide and 3 m long, with unit mass, no friction, restitution 0.3, and 1 m of soft CCD so fast contacts are caught the step they happen.
- **Floats.** Rapier positions are f32, so `x, z` carry f32 rounding (61 µm at this track's ±650 m). Heading and velocity stay f64 in `CarPhysics`.

## Car physics modules

`CarPhysics` owns the state and its Rapier body; each part is plain functions over it, typed with a narrow interface (or `Pick<>`) that shows what it reads and writes. One fixed step runs in three parts, because all cars share one Rapier step:

**`CarPhysics.drive(input, dt)`** (driving system, per car):

1. **steer/yaw** (`handling.steerAndYaw`), turns the heading and returns the step's grip
2. **grip** (`handling.applyGrip`), returns the body frame and forward/lateral speed
3. **nitro drain** (`nitro.drainNitro`), sets `boosting`, returns `vmax`
4. **longitudinal** (`handling.longitudinal`), sets `slip`, `drifting`, `fwdSpeed`, the new velocity
5. **write the body**: rotation = heading, linear velocity = (vx, vz)

**`stepCars(physics, cars, dt)`** (physics system, all cars):

1. **Rapier step**: `world.step()` moves every body and resolves walls and car contacts
2. **car contacts**: per live pair (in car order), the solver's normal impulse; above 0 it is a `CarContact`, and the pair is marked as touching (`touching` also catches resting contact within 5 mm)
3. per car, **`afterStep`**:
   - read `x, z` back from the body
   - add the car-contact Δv (unit mass, so impulse = Δv)
   - `Track.project` into `proj`
   - if Rapier reports a wall touching the car, `collision.wallResponse` from the contact normal, and the touch stamps the last-wall time
   - write the velocity and heading back to the body

**`senseCars(cars, dt)`** (nitro system, all cars):

1. **nitro fill** (`nitro.fillNitro`) per car, from `proximity.wallGap` and the time since the last wall touch
2. one pair loop for car near-misses: range check (the near-miss radius), skip pairs that touched this step, then `proximity.relativeSpeed` + `nitro.fillCarNearMiss`

Nitro fills stay per-step and continuous, read from the state. They are not driven by bus events: events are edges, so the fill amounts would change.

**Who owns what.**
- Handling owns `heading`, `yawRate` and the velocity (f64) and writes them to the body.
- Rapier owns the position and the contact geometry.
- The wall's glance-off (bounce, scrub, nose nudge) is ours: it is applied once, to the velocity the car hit with, after Rapier has stopped the car at the wall.
- Car-vs-car bounce is Rapier's restitution.
- **Proximity** stays ours, because Rapier reports contacts, not near-misses.
- Move a car only with `placeAt`. It sets the body's pose, zeroes its velocity and wakes it, and sets `prev*` so interpolation doesn't smear.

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
- `test/physics.test.ts` guards the Rapier seam: free driving moves the body by exactly velocity × dt (to f32), the wall bounce is applied once, no tunnelling at nitro top speed at 15°, 45° and 90°, and bit-identical results from the same inputs.
- `test/track.test.ts` checks geometry and projection.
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

## Extension points (planned)

- **City tracks (phase 3).**
  - `Track` generalises from one closed centreline to a road network or a closed route through it.
  - AI keeps using `sampleAt`, `curvatureAt` and `project` on its current route.
  - Elevation adds `py` to samples. The physics world lifts the cars' Y lock, and walls come from the new track format instead of `physics/trackWalls.ts`.
- **Traffic (phase 4).**
  - Traffic cars are lighter-weight drivers: a lane follower producing `DriveInput`, or kinematic until they're hit. They join the world with a new `role`.
  - Crashes free the cars' yaw lock (the contact's spin feeds `yawRate`) and raise the CCD prediction for oncoming traffic (decision 0009).
- **Particles, rival engine audio, race logic (phases 1 and 5).** New systems that subscribe to events. Audio so far is the player car only.
