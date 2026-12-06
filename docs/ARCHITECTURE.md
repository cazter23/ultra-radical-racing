# Architecture

## Frame loop (`src/main.ts`)

```
requestAnimationFrame
 ├─ Keyboard.read()                       → player DriveInput
 ├─ while (accumulator ≥ 1/120 s):        fixed physics step
 │   ├─ for each car:
 │   │    input = AIDriver.drive(...)  or  player input
 │   │    CarPhysics.step(input, dt)      steering, grip, nitro, walls, nitro fill
 │   ├─ collideCars(all)                  car-vs-car bumps + car near-miss nitro
 │   └─ wall impact → ChaseCamera.addShake
 ├─ Car.syncVisual(alpha)                 interpolate prev→current, roll/pitch, wheels, nitro glow
 ├─ ChaseCamera.update                    car-relative smoothing, FOV with speed and nitro
 ├─ bloom strength += nitro kick
 ├─ devTools.update                       HUD
 └─ composer.render()                     RenderPass → UnrealBloomPass → OutputPass
```

`main.ts` is the only place that wires modules together. Modules don't import each other's runtime state.

## Modules

| Module | Responsibility | Depends on |
|---|---|---|
| `config.ts` | All tunables, as mutable objects | none |
| `track/Track.ts` | Centreline sampled at uniform arc length (`px, pz, tx, tz, curvature`); `sampleAt(s)`, `nearestIndex`, `project(x,z)` → `{s, lateral, tangent}` | three (curve maths only) |
| `track/trackMesh.ts` | Road, lane lines, walls, neon tubes, posts, arches (DOM canvas textures) | Track |
| `car/CarPhysics.ts` | Arcade model (see [decision 0002](decisions/0002-arcade-grip-model.md)); walls via `Track.project`; nitro meter; `collideCars` | Track, config |
| `car/Car.ts`, `carMesh.ts` | Visuals and interpolation; no physics | CarPhysics |
| `ai/AIDriver.ts` | Pure-pursuit lane following, curvature-based target speed, traffic avoidance, stuck reset | Track, CarPhysics (read) |
| `camera/ChaseCamera.ts` | Follows the car's interpolated transform | Car |
| `render/` | Sky, floor, towers, lights; post-fx composer | Track (for placement) |
| `debug/devTools.ts` | HUD, lil-gui (edits config live), key toggles | config |
| `game/grid.ts` | Starting grid slots | config |

## Key data shapes

- **`DriveInput`** `{throttle, brake, steer, nitro, handbrake}`: the one interface between drivers (keyboard, AI, future replay or network) and physics.
- **`TrackProjection`** `{index, s, lateral, tx, tz}`: everything physics and AI need to know about where a car is on the track.

## Testing

`test/` runs headless in Node through Vitest. Tests import only the Node-safe modules (`Track`, `CarPhysics`, `AIDriver`, `config`, `game/`):

- `test/harness.ts` simulates a car at a held speed and measures turn response.
- `test/handling.test.ts` guards the feel targets in [TUNING.md](TUNING.md).
- `test/ai.test.ts` runs a 90 s, 6-car race with seeded randomness.
- `test/track.test.ts` checks geometry and projection.

## Extension points (planned)

- **Rapier (phase 2).**
  - `CarPhysics` becomes a controller that applies arcade forces to a Rapier body.
  - `step(input, dt)`, `placeAt`, `proj`, `speed` and `fwdSpeed` keep their meaning, so AI, camera, visuals and tests don't change.
  - Walls become static colliders. `collideCars` goes away in favour of Rapier contacts, plus a near-miss query.
- **City tracks (phase 3).**
  - `Track` generalises from one closed centreline to a road network or a closed route through it.
  - AI keeps using `sampleAt`, `curvatureAt` and `project` on its current route.
  - Elevation adds `py` to samples.
- **Traffic (phase 4).**
  - Traffic cars are lighter-weight drivers: a lane follower producing `DriveInput`, or kinematic until they're hit.
