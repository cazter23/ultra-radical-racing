# Architecture

## Frame loop (`src/game/Game.ts`)

`main.ts` creates the renderer and scene, then `new Game(renderer, scene, autopilot).start()`. `Game` builds the world, owns the event bus and two ordered system lists, and runs the loop.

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
| 1 | `driving` | Each car: `AIDriver.drive` or player input → `CarPhysics.step`. The player keeps nitro control under `?autopilot`. |
| 2 | `collisions` | `collideCars`, plus the car near-miss nitro fill. Leaves the bumps in `world.contacts`. |
| 3 | `eventDetection` | Compares each car's physics state with the previous step and emits events. |
| 4 | `gears` | Cosmetic gearbox per car from speed and the step's throttle (`car/drivetrain.ts`). Emits `gearShift`. Never feeds physics. |

**Per-frame systems** (`Game.ts`, `game/systems/`), in order. Browser-only:

| # | System | Does |
|---|---|---|
| 1 | `visuals` | `Car.syncVisual(alpha, dt, time)`: interpolate prev→current, roll/pitch, wheels, nitro glow |
| 2 | `camera` | `ChaseCamera.update`: car-relative smoothing, FOV with speed and nitro, plus the phase 1 speed shake and acceleration lag. Subscribes to `wallHit` (shake), `gearShift` (upshifts) and `nitroStart` (kicks). |
| 3 | `speedLines` | Faint wind streaks from ~150 km/h. Still points of air in the world, to the sides of the car's path and low, each drawn as a motion-blur trail along the car's velocity, so they follow turns and drifts. One dynamic, depth-tested mesh in the scene, kept under the bloom threshold. |
| 4 | `bloomKick` | Bloom strength += nitro kick |
| 5 | `audio` | Procedural Web Audio for the player car ([decision 0006](decisions/0006-procedural-audio.md)). Creates the `AudioContext` on the first key press or click. Subscribes to `gearShift`, `driftStart/End`, `nitroStart/End`, `nearMiss`, `wallHit`, `carHit`. |
| 6 | `hud` | `devTools.update` (HUD readout, including FX ON/OFF) |
| 7 | `render` | `composer.render()`: RenderPass → UnrealBloomPass → OutputPass |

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
World  { track, cars, physList, player, time, contacts, inputs, drivetrains }
CarEntity { phys: CarPhysics, role: 'player' | 'rival', driver: AIDriver | null }
```

The browser `Car` (`car/Car.ts`) is a `CarEntity` plus visuals (`vis`). `driver` is null when the keyboard drives the car. `role` is where traffic joins later. `world.time` is sim seconds, advanced once per fixed step. `world.inputs` holds the `DriveInput` each car used this step (set by `driving`), and `world.drivetrains` the cosmetic gear and rpm per car (owned by `gears`); audio reads both.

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

Each is emitted once per transition, never every step. `car` is the `CarEntity`; compare with `world.player` for player-only effects.

**Physics stays unaware of the bus** ([decision 0005](decisions/0005-systems-and-events.md)). `CarPhysics` keeps its polled flags (`wallImpact`, `nearMissWall`, `nearMissCar`, `drifting`, `boosting`), and the HUD, the AI test and the handling tests still read them. The `eventDetection` system turns them into events. The one physics change: `collideCars` returns its contacts (`CarContact[]`).

## Modules

| Module | Responsibility | Depends on |
|---|---|---|
| `*/…Config.ts` | Tunables as mutable objects, one file per area, next to the code they tune (see below) | none |
| `game/Game.ts` | World setup, car spawning, bus, system lists, the loop. Browser-only. | everything |
| `game/world.ts`, `events.ts`, `system.ts`, `stepSystems.ts`, `systems/` | World, bus, system interface, fixed-step systems and the per-frame ones | CarPhysics, AIDriver, Track |
| `game/grid.ts` | Starting grid slots | AI and track config |
| `track/Track.ts` | Centreline sampled at uniform arc length (`px, pz, tx, tz, curvature`); `sampleAt(s)`, `nearestIndex`, `project(x,z)` → `{s, lateral, tangent}` | three (curve maths only) |
| `track/trackMesh.ts` | Road, lane lines, walls, neon tubes, posts, arches (DOM canvas textures) | Track |
| `car/CarPhysics.ts` | Arcade model (see [decision 0002](decisions/0002-arcade-grip-model.md)); walls via `Track.project`; nitro meter; `collideCars` | Track, car and nitro config |
| `car/Car.ts`, `carMesh.ts` | Visuals and interpolation; no physics | CarPhysics |
| `ai/AIDriver.ts` | Pure-pursuit lane following, curvature-based target speed, traffic avoidance, stuck reset | Track, CarPhysics (read) |
| `camera/ChaseCamera.ts` | Follows the car's interpolated transform | Car |
| `render/` | Sky, floor, towers, lights; post-fx composer | Track (for placement) |
| `car/drivetrain.ts` | Cosmetic gear and rpm from speed and throttle. Node-safe. | drivetrainConfig |
| `audio/audioCurves.ts` | Pure pitch, gain and filter curves. Node-safe. | audioConfig, drivetrainConfig |
| `audio/AudioEngine.ts` | The Web Audio graph and one-shots. Browser-only. | audioCurves |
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

The camera effects live in `CAMERA` and the speed lines in `SPEED_LINES` (in `render/renderConfig.ts`).

## Key data shapes

- **`DriveInput`** `{throttle, brake, steer, nitro, handbrake}`: the one interface between drivers (keyboard, AI, future replay or network) and physics.
- **`TrackProjection`** `{index, s, lateral, tx, tz}`: everything physics and AI need to know about where a car is on the track.
- **`CarContact`** `{a, b, impulse}`: a car-vs-car bump, returned by `collideCars`.

## Testing

`test/` runs headless in Node through Vitest. Tests import only the Node-safe modules: `Track`, `CarPhysics`, `AIDriver`, the configs, `game/world`, `game/events`, `game/stepSystems`, `game/fx`, `car/drivetrain`, `audio/audioCurves`, `camera/cameraFx`, `render/speedLineCurves` and `game/systems/{driving,collisions,eventDetection,gears,camera}`. Not `Game.ts`, which needs a renderer.

- `test/harness.ts` simulates a car at a held speed and measures turn response. `eventRig` runs one car through the real fixed-step systems and logs events.
- `test/handling.test.ts` guards the feel targets in [TUNING.md](TUNING.md).
- `test/ai.test.ts` runs a 90 s, 6-car race with seeded randomness.
- `test/track.test.ts` checks geometry and projection.
- `test/events.test.ts` checks events fire once per transition, and that unsubscribing works.
- `test/game.test.ts` checks the wiring: `?autopilot`, nitro under autopilot, the camera shake subscriber.
- `test/drivetrain.test.ts` checks the gearbox: gears 1 to 6 in order, one `gearShift` per shift, rpm range, downshifts when braking, no hunting, no effect on physics.
- `test/wallHitEscalation.test.ts` checks the scrape-plus-hard-hit rule with scripted impacts.
- `test/audioCurves.test.ts` pins the sound curves (pitch with rpm, wind roughly speed², screech silent unless drifting).
- `test/camera.test.ts` checks that with FX off the shake, lag and kicks add exactly nothing.

## Extension points (planned)

- **Rapier (phase 2).**
  - `CarPhysics` becomes a controller that applies arcade forces to a Rapier body.
  - `step(input, dt)`, `placeAt`, `proj`, `speed` and `fwdSpeed` keep their meaning, so AI, camera, visuals and tests don't change.
  - Walls become static colliders. `collideCars` goes away in favour of Rapier contacts, plus a near-miss query. Contacts still land in `world.contacts`, so `eventDetection` and its events don't change.
- **City tracks (phase 3).**
  - `Track` generalises from one closed centreline to a road network or a closed route through it.
  - AI keeps using `sampleAt`, `curvatureAt` and `project` on its current route.
  - Elevation adds `py` to samples.
- **Traffic (phase 4).**
  - Traffic cars are lighter-weight drivers: a lane follower producing `DriveInput`, or kinematic until they're hit. They join the world with a new `role`.
- **Particles, rival engine audio, race logic (phases 1 and 5).** New systems that subscribe to events. Audio so far is the player car only.
