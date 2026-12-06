# Phase 4 / T1: Traffic Wiring Plan

Reference: [decision 0012](docs/decisions/0012-traffic-and-crashes.md) (§1–§4, §6, §8 T1 row) and [AGENTS.md](AGENTS.md).

## 1. Civilian Representation & Body Lifecycle

Each traffic pool slot (`0 .. capacity - 1`) owns a preallocated `CarPhysics` instance stored in `TrafficRuntime.vehicles[]` (never in `world.cars`), so player, rivals and civilians share one arcade handling and physics implementation (`src/car/CarPhysics.ts`, `src/car/handling.ts`, `src/car/collision.ts`) and drive through `DriveInput`.

- **Body creation at setup:** `createCarBody(physics, opts?)` gains optional `{ enabled?: boolean; lockYaw?: boolean }` (defaulting to `{ enabled: true, lockYaw: true }` so existing callers are unchanged). Civilian slots are created with `{ enabled: false, lockYaw: false }`:
  - horizontal capsule (1.1 m radius, 3 m tip-to-tip), unit mass, friction 0, restitution 0.3, 1 m soft CCD
  - `enabledTranslations(true, false, true)` on flat routes (Y locked)
  - `enabledRotations(false, true, false)` (pitch and roll locked, yaw enabled per 0012 §1)
  - both `body` and `collider` created disabled (`setEnabled(false)`) so inactive slots cost nothing in Rapier broad-phase/narrow-phase and generate no contacts.
- **Activation (`CarPhysics.activateAt`):** when `TrafficSpawner` activates a slot, the slot's `CarPhysics` resets pose, `prevX/prevY/prevZ/prevHeading`, velocity `(sin h * speed, 0, cos h * speed)`, handling/ground/wall flags, `touching`, and `proj`; enables both body and collider; sets locks, translation, rotation, linvel and zero angvel; wakes the body; and projects onto the route in place (zero allocations).
- **Ordinary driving:** `CarPhysics.drive(inp, dt)` runs shared `steerAndYaw` → `applyGrip` (with reusable `BodyFrame` scratch) → `drainNitro` (`nitro = 0`, `inp.nitro = false`) → `longitudinal` → `driveGround`, then writes rotation, linvel and zero `angvel` to the body before the Rapier solve.
- **Post-solve read-back:** after the single Rapier step, any civilian with a positive contact impulse reads its solved yaw/angvel before `afterStep` syncs handling back to the body, receives its normal impulse `dvx/dvz` (no double-counting), runs `wallResponse` if touching a wall, projects back to the route, and writes `x, y, z, heading, u, speed` back to its `TrafficSlot`. (T2 will add the wreck state, racer yaw kick and civilian `carHit` events.)
- **Retirement (`CarPhysics.deactivate`):** disables both body and collider and clears velocities/flags. Only happens on legal retirement (out of window, hidden by `TRAFFIC` visibility bounds, clear of racers and clear of contact pairs).

## 2. Fixed-Step Order

`createStepSystems` in `src/game/stepSystems.ts` runs:

1. `traffic` (`src/game/systems/traffic.ts`) — **before driving**: no-op when `world.traffic === null`. Updates preallocated `playerRef` and `externalVehicles` from start-of-step entrant states; runs `spawner.step(playerRef, externalVehicles, slotInContact)`; activates/deactivates any changed slot bodies and updates `VehicleLookup`; rebuilds and sorts lane occupancy in `TrafficPool` from all active civilians and all entrants whose lateral footprint overlaps each persistent forward lane (using negative IDs `-(k + 2)` so `-1` stays reserved for non-occupants).
2. `driving` (`src/game/systems/driving.ts`) — drives the 6 entrants exactly as today, then (if `world.traffic`) drives every active civilian in ascending slot order via `laneFollow` + `idm` → reusable `DriveInput` → `CarPhysics.drive(input, dt)`. Every civilian reads the start-of-step occupancy snapshot.
3. `physics` (`src/game/systems/physics.ts`) — **one Rapier `world.step()`**. When `world.traffic === null`, calls `stepCars(world.physics, world.physList, dt)` unchanged. When `world.traffic !== null`, steps the shared Rapier world once, collects contact pairs across all active participants (entrants `0..5`, then active traffic slots `6..6+cap-1`) in deterministic logical ID order using reusable typed arrays and allocation-free `PhysicsWorld.impulseBetweenInto`, applies `dvx/dvy/dvz` to all colliding bodies, records entrant-only bumps in `world.contacts`, records `slotInContact[slotId]` for any touching/colliding civilian (blocking premature retirement), and runs `afterStep` + slot sync.
4. `nitro` — entrants only in T1 (`senseCars(world.physList, dt)`).
5. `eventDetection` — entrants only in T1 (`carHit` and `nearMiss` unchanged; nothing emitted for traffic).
6. `gears` — entrants only.
7. `race` — entrants only.

## 3. Shared Vehicle Lookup (0012 §4)

`world.cars` and `world.physList` remain strictly the 6 entrants. `TrafficRuntime` owns a preallocated `VehicleLookup` (`src/traffic/vehicleLookup.ts`) holding one `VehicleRecord` per logical participant:

- `id`: `0 .. cars.length - 1` for entrants, `cars.length .. cars.length + capacity - 1` for traffic slots
- `slotId`: `-1` for entrants, `0 .. capacity - 1` for traffic slots
- `role`: `'player' | 'rival' | 'traffic'`
- `generation`: `1` for entrants, mirrors `TrafficSlot.generation` for traffic slots
- `active`: `true` for entrants, mirrors `TrafficSlot.active` for traffic slots
- `entrant`: `CarEntity | null`
- `phys`: `CarPhysics` (giving direct access to `collider`, `body`, pose and velocity)

`VehicleLookup` maintains a `collider.handle → VehicleRecord` map built once at setup and rebuilt on restart (zero per-step map writes).

## 4. Exact Restart Order (0012 §3)

In `restartRace(world, { reroll })` (`src/game/restart.ts`):
1. Clear `world.time`, `world.contacts`, `world.inputs`, `world.drivetrains`.
2. `world.physics.reset()` (rebuilds static wall colliders and ground index).
3. Rebuild the **six entrant grid bodies first** (`k = 0..5`: `car.phys.reset()`, `car.phys.placeAt(...)`, `car.driver?.reset?.(reroll)`).
4. If `world.traffic`: call `world.traffic.reset(world, { reroll })`, which:
   - rebuilds the disabled civilian pool bodies in ascending slot order `0 .. capacity - 1` (matching fresh construction handle order)
   - updates the race cap from `TRAFFIC.maxActive` (frozen during a race, refreshed only on restart)
   - rebuilds `VehicleLookup` handle map
   - rewinds `TrafficSpawner` (`reroll ? reroll seed : rewind to initialSeed`, tick = 0, laneCursor = 0, pool reset with generations = 0)
   - clears contact flags and runs `seedInitial` against the placed grid cars, activating the seeded bodies before step 0.
5. Invoke `world.resetHooks`.

## 5. Exact Flat Parity When Traffic Is Off

- `TRAFFIC.enabled` defaults to `false`; `?traffic` enables it in `src/main.ts` (skipped on `NetworkRoute` / `?track=elevation` until T5).
- When `TRAFFIC.enabled === false`, `world.traffic` is `null`:
  - No civilian bodies or colliders are added to `PhysicsWorld`.
  - `trafficSystem` immediately returns on `if (!world.traffic) return;`.
  - `drivingSystem`, `physicsSystem`, `restartRace`, `nitroSystem`, `eventDetectionSystem`, `gearSystem` and `raceSystem` execute the exact pre-T1 code path with zero extra Rapier bodies, zero extra contacts, and zero RNG calls.
  - `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` stays 24/24 IDENTICAL and `test/flatGolden.json` is untouched.

## 6. Rendering, Switch & DevTools

- `src/traffic/trafficVisuals.ts`: instanced low-poly civilian sedan/coupe hull (1 `InstancedMesh` with vertex colours for glass/wheels + per-instance paint colour) and instanced emissive headlights/taillights (1 `InstancedMesh` with HDR vertex colours) — **2 draw calls total**. Interpolates `prev → current` pose with `lerpAngle`, packs only active slots into `0 .. activeCount - 1` (`mesh.count = activeCount`), zero per-frame allocations.
- `src/game/systems/trafficVisuals.ts`: thin frame system calling `trafficVisuals.sync(alpha)`.
- `src/debug/devTools.ts`: `Traffic` slider folder (`laneMetresPerCar`, `maxActive` on restart, `cruiseSpeedMin`, `cruiseSpeedMax`, `idmAccel`, `idmComfortDecel`).

## Progress Checklist
- [x] Design plan written in `T1-PROGRESS.md`
- [x] Core extensions (`carBody`, `handling`, `CarPhysics`, `PhysicsWorld`, `trafficConfig`, `spawn`, `vehicleLookup`, `TrafficRuntime`)
- [x] Game wiring (`world`, `stepSystems`, `systems/traffic`, `driving`, `physics`, `restart`, `trafficVisuals`, `Game`, `main`, `devTools`)
- [ ] T1 headless tests + zero-alloc check + build + 24/24 parity
- [ ] Performance & density benchmarks
- [ ] Muted browser verification + screenshots in `docs/screens/traffic-t1/`
- [ ] Docs update (`ROADMAP`, `ARCHITECTURE`, `AGENTS`, `0012`) & cleanup
