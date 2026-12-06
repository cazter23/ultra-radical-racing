# Roadmap

Each phase should end with something you can drive and judge. Status values are ⬜ not started, 🟨 in progress and ✅ done. Update this file as part of finishing any task.

## ✅ Phase 0: Prototype

- Neon 3 km loop track
- Arcade car with drift and nitro
- 5 AI opponents
- Chase camera and bloom
- Handling retune for snappy turn-in ([decision 0002](decisions/0002-arcade-grip-model.md))
- Headless test suite and agent docs

## ⬜ Prep: parallel-work readiness

- **Split `src/config.ts` into one config per area** (car, nitro, AI, camera, render, track). Every task touches it today, so parallel agents would conflict.
- **Done when:** each area's tunables live in its own module, the lil-gui panel still works, and the tests pass.

## ⬜ Phase 1: Speed-feel quick wins

**Scope**
- Procedural Web Audio sound:
  - engine pitch tracking speed, with simulated gear shifts
  - wind roar that grows with speed
  - tyre screech while drifting
  - whoosh when passing close to walls or cars
- Camera:
  - subtle high-speed shake
  - a little lag on acceleration and braking
  - a kick on gear shifts and nitro
- Speed lines or streak particles at high speed.

**Done when**
- At 200+ km/h the game feels noticeably faster in a side-by-side comparison.
- Handling tests are unchanged.
- Audio starts only after user input (browser autoplay rules).

## ⬜ Phase 2: Rapier port

**Scope**
- Move car physics onto Rapier rigid bodies, keeping the current arcade feel: custom handling forces on top, not a sim vehicle.
- Static colliders for track walls.
- Car-to-car contact through Rapier.

**Done when**
- `test/handling.test.ts` and `test/ai.test.ts` pass, with the harness adapted to Rapier and no loosened thresholds.
- The game feels the same.
- See [decision 0003](decisions/0003-rapier-for-crashes.md).

## ⬜ Phase 3: City track

**Scope**
- New track system:
  - narrower 3–4 lane streets
  - real turns
  - highway sections with on-ramps and overpasses
  - elevation
- Buildings, lamp posts, barriers and props close to the road.
- The urban neon look replaces the synthwave void.

**Done when**
- One full city circuit is drivable, and the AI can lap it.
- The track format is documented in a decision note.

## ⬜ Phase 4: Traffic and crashes

**Scope**
- Civilian cars that follow lanes and react to traffic ahead: one-way first, then oncoming lanes.
- Near-misses with traffic fill nitro.
- Rapier crash physics: traffic gets knocked around, and you lose speed but keep racing.

**Done when**
- Traffic density makes the road feel busy without tanking frame rate.
- Crashes look dramatic.
- AI rivals still finish laps.

## ⬜ Phase 5: Racing

**Scope**
- Laps, positions, start countdown, finish, results.
- Basic HUD (speed, nitro, position, lap).

**Done when**
- A full race can be started, run and finished.
