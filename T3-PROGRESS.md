# Phase 4 T3 Progress — Traffic Racing, AI Avoidance & Near-Misses

Branch: `phase4/t3-traffic-racing` (baseline for parity: `C:\Users\User\Projects\ultra-radical-racing`, `main` at T2 `f36fb06`; `ultra-radical-racing-t2` worktree was already merged/removed)
Decision: [docs/decisions/0012-traffic-and-crashes.md](docs/decisions/0012-traffic-and-crashes.md) (§4, player-centred amendment, §8 T3 row, T1/T2 amendments)

## Design Plan

### 1. How the AI receives nearby civilians and wrecks
- `world.cars` and `world.physList` stay strictly scoped to the six race entrants (`player` + 5 `rival`s), so entrant-only systems (`gears`, `race`, `eventDetection` entrant loop, `visuals`, `hud`, `raceHud`, and `senseCars`'s entrant loop) never see civilians or wrecks.
- Export a lightweight, Node-safe `TrafficObstacle` interface from `src/ai/AIDriver.ts` (imported type-only by `TrafficRuntime.ts`, keeping module layering acyclic):
  - `phys: CarPhysics` — direct reference for identity/hysteresis (`alongsideCar`)
  - `s: number` — wrapped route distance along the shared flat edge (m)
  - `y: number` — world vertical position (m), ready for T5 2.5 m deck isolation (`|other.y - car.y| > 2.5` ignored)
  - `lateral: number` — signed lateral offset from route centreline (m, `+` = right)
  - `halfWidth: number` — effective lateral half-width on the track from the rotated capsule footprint (m)
  - `halfLength: number` — effective longitudinal half-length along the track from the rotated capsule footprint (m)
  - `speedAlong: number` — signed longitudinal velocity along the track tangent (`vx * tx + vz * tz`, m/s)
  - `latVel: number` — signed lateral velocity along the track normal (`vx * -tz + vz * tx`, m/s)
  - `wrecked: boolean` — true when the civilian is in the Rapier-owned wreck state
- `TrafficRuntime` preallocates `obstaclePool: TrafficObstacle[]` (size `capacity`, one per slot) and a pre-sized reusable `avoidanceObstacles: TrafficObstacle[]` buffer at setup (reallocated only if `capacity` changes on restart).
- Once per fixed step in `trafficSystem` (`TrafficRuntime.stepTraffic`, step 0 — before `drivingSystem`, step 1), right after `rebuildOccupancy(world)` (and also after `seedInitial`, `activateAtLane`, and `reset`), `TrafficRuntime.rebuildAvoidanceObstacles()` resets `avoidanceObstacles.length = 0`, updates each active slot's `TrafficObstacle` record in ascending slot order in place, and appends it to `avoidanceObstacles`. Zero per-tick allocations.
- `drivingSystem` passes `world.traffic ? world.traffic.avoidanceObstacles : undefined` as an optional sixth argument to `AIDriver.drive(car, others, time, dt, speedMul, traffic)`.

### 2. Longitudinal gap and rotated lateral footprint on the shared path
- Every active civilian or wreck has capsule radius `R = CAR_HALF_WIDTH = 1.1 m` and inner segment half-length `L_seg = CAR_HALF_LENGTH - CAR_HALF_WIDTH = 0.4 m` (tip-to-tip 3.0 m).
- From the vehicle's heading `h` (`f = (sin h, cos h)`) and track projection frame (`t = (tx, tz)`, right-hand normal `n = (-tz, tx)`):
  - `sinRel = |sin(h) * -tz + cos(h) * tx|` (exact projection of capsule axis onto track normal, identical to T2's `rebuildOccupancy`)
  - `cosRel = |sin(h) * tx + cos(h) * tz|` (exact projection of capsule axis onto track tangent)
  - `halfWidth = CAR_HALF_WIDTH + (CAR_HALF_LENGTH - CAR_HALF_WIDTH) * sinRel` (`1.1 m` aligned → `1.5 m` sideways)
  - `halfLength = CAR_HALF_WIDTH + (CAR_HALF_LENGTH - CAR_HALF_WIDTH) * cosRel` (`1.5 m` aligned → `1.1 m` sideways)
- On the shared AI path:
  - Longitudinal centre-to-centre gap is `ds = wrapDelta(s, obs.s, track.length)` and bumper gap is `ds - CAR_HALF_LENGTH - obs.halfLength` (so rotated/angled wrecks reserve their true longitudinal extent).
  - Lateral clearance against `obs` adds `extraHalfW = obs.halfWidth - CAR_HALF_WIDTH` (up to `+0.4 m` when sideways) to `passClear`, `sideClear`, `minBodyGap`, and blocker corridor width, so a sideways wreck expands the blocked lateral band accurately without touching entrant-entrant clearances.
  - Longitudinal speed uses `obs.speedAlong` (track-tangent speed, not nose `fwdSpeed`) so spinning or sideways wrecks report their true speed along the road.
  - Sight distance and braking horizon scale dynamically with closing speed `dv = max(0, v - obs.speedAlong)` (`stopDist = dv * dv / (2 * decel) + margin`), so high-speed rivals and autopilot detect stopped wrecks well beyond the 42 m rival-only `passLookAhead` and brake smoothly if neither passing side is clear.
  - Gap-closing check: when testing whether a passing corridor beside a blocker is free (`isLaneFree`), predict each traffic obstacle's lateral/longitudinal position over the time-to-pass (`ttc = clamp(blockGap / max(dv, 1), 0, 1.5)`), rejecting gaps that a sliding wreck or lane-following civilian is about to close or overlap.

### 3. Traffic-off bit-identical preservation
- When `world.traffic === null` (the default `TRAFFIC.enabled = false`), `trafficSystem` is a no-op, `drivingSystem` passes `undefined` for `traffic`, `physicsSystem` runs `stepCars` unchanged, and `nitroSystem` runs `senseCars` unchanged.
- Inside `AIDriver.driveRival` and `AIDriver.driveAutopilot`, all traffic scanning, dynamic closing-speed sight extensions, and traffic-specific braking/nitro checks are guarded by `if (traffic && traffic.length > 0)`. With `traffic === undefined`, both methods execute the exact T2 instruction sequence and floating-point operations with zero behavioral or numeric drift.

### 4. Traffic near-miss & events (Checkpoint 3 plan)
- In `nitroSystem`, immediately after `senseCars(world.physList, dt)`, call `world.traffic?.senseNearMiss(world, dt)`.
- `TrafficRuntime.senseNearMiss` iterates over `(entrant i, active slot s)` in ascending logical order:
  - Skips any pair where `pairTouchingNow[i * total + (entrantCount + s)] !== 0` (5 mm Rapier touching test, even with zero impulse).
  - Runs `carsWithin(racer, civ, NITRO.carNearMissDist)` (includes the 2.5 m `dy` check) and `relativeSpeed(racer, civ)`.
  - Applies `fillCarNearMiss(racer, rel, dt)` to the racer only (preserving pairwise contributions, `nearMissCar` edge transition for `eventDetection`'s `nearMiss(kind='car')`, and tank cap at `1.0`). Civilians have no nitro meter and emit no events.
- `gears`, `race` (checkpoints, laps, standings, gaps, finish grace, results) iterate `world.cars` only and stay entrant-only.

## Checkpoints
- [x] **Checkpoint 1:** Design plan + zero-alloc AI traffic obstacle plumbing (no behaviour change; 24/24 parity)
  - Files: `T3-PROGRESS.md`, `src/ai/AIDriver.ts`, `src/traffic/TrafficRuntime.ts`, `src/game/systems/driving.ts`
  - Verified: `npm run build` PASS, `npm test -- --maxWorkers=2` PASS (31/31 files, 331/331 tests), `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` PASS (24/24 IDENTICAL).
- [x] **Checkpoint 2:** Rival + autopilot traffic & wreck avoidance (sight distance, closing-gap check, brake when boxed, A10 preserved; 24/24 parity)
  - Files: `src/ai/aiConfig.ts`, `src/ai/AIDriver.ts`, `test/trafficCrashes.test.ts` (updated T2 pile-up restart rig to manual player launch into staged cluster because T3 AI dodges the old cluster cleanly)
  - Probe across both flat routes × seeds `[1234, 42, 991122]` (2-lap 6-AI): all 6 races finish in 69.7–115.1 s, 5/5 rivals finish, **0 stuck resets**, wrecks reduced to 1–7 per race (0–2 active at finish vs 52 wrecks / 15-of-20 in T2).
  - Verified: `npm run build` PASS, `npm test -- --maxWorkers=2` PASS (31/31 files, 331/331 tests), `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` PASS (24/24 IDENTICAL).
- [x] **Checkpoint 3:** Traffic near-miss nitro & events (touching skipped even at 0 impulse; entrant-only race/gears; 24/24 parity)
  - Files: `src/traffic/TrafficRuntime.ts` (`senseNearMiss`, `isPairTouching`, `isRacerTouchingSlot`), `src/game/systems/nitro.ts`, `test/trafficWiring.test.ts`
  - Verified: `npm run build` PASS, `npm test -- --maxWorkers=2` PASS (31/31 files, 331/331 tests), `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` PASS (24/24 IDENTICAL).
- [x] **Checkpoint 4:** Acceptance tests (2-lap 6-AI × 2 routes × 3 seeds zero stuck resets, close vs touching near-miss, mid-pile-up 30 s non-reroll tick-by-tick restart, reroll replay, parity)
  - Files: `test/trafficRacing.test.ts` (10 tests: 6 × 2-lap races on both flat routes × seeds `[1234, 42, 991122]`, close vs zero-impulse touching near-miss + pairwise + tank cap, sideways wreck avoidance, 30 s tick-by-tick mid-pile-up non-reroll restart & reroll replay, GC-forced 4,000-tick hot-path heap check with AI avoidance + near-miss)
  - Verified: `npm run build` PASS, `npm test -- --maxWorkers=2` PASS (32/32 files, 341/341 tests), `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` PASS (24/24 IDENTICAL).
- [ ] **Checkpoint 5:** Measurements (both routes × 3 seeds), player-centred asymmetry & default-on recommendation, fixed-step timing, muted browser check + 3 screenshots in `docs/screens/traffic-t3/`, docs update, delete `T3-PROGRESS.md`
