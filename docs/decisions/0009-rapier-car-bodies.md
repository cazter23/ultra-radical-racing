# 0009: Cars as Rapier bodies, handling on top

- **Status:** accepted, implemented (phase 2). Implements [0003](0003-rapier-for-crashes.md); [0002](0002-arcade-grip-model.md) is unchanged.
- **Date:** 2026-12-06

## Context

[0003](0003-rapier-for-crashes.md) chose Rapier for crashes, elevation and traffic, with our arcade handling kept on top. Phase 2 does the port on today's flat loop, and the game must feel the same. Before the port, `CarPhysics` integrated position itself (`integrate`), pushed cars out of the walls with track maths (`collideWalls`), and bumped cars as 1.5 m circles (`bumpCars`). Those three go to Rapier. Handling, nitro and near-miss sensing stay ours.

## Decision

**Package.** `@dimforge/rapier3d-compat`, pinned at exactly `0.21.0`. The WASM is inlined as base64, so it runs in Node for the tests with no loader setup. `initPhysics()` (`physics/rapier.ts`) compiles it once:
- `main.ts` awaits it before building the `Game`
- the tests await it in `test/setup.ts`, which Vitest runs before each test file (`vite.config.ts → test.setupFiles`)

Vite puts Rapier in its own chunk, so it is preloaded in parallel and stays cached when game code changes.

**One world, one step.** `PhysicsWorld` (`physics/PhysicsWorld.ts`) owns the Rapier world, with zero gravity and `timestep` = the fixed step (1/120 s). Every car's body lives in it. There is one `world.step()` per fixed step for all cars, inside the fixed-step systems:
1. `driving`: per car, AI or player input, then `CarPhysics.drive`, which runs handling and writes the body's heading and velocity.
2. `physics`: `stepCars` runs the Rapier step, then the car-vs-car impulses, then per car the read-back, `Track.project` and the wall response. The bumps go to `world.contacts`.
3. `nitro`: `senseCars` does the drift and wall near-miss fills, then car near-misses.
4. `eventDetection`, then `gears`, unchanged.

**Body.** A dynamic body:
- Y translation is locked (flat track; phase 3 lifts the lock).
- **All three rotations are locked**, not just X and Z.
- Unit mass, no gravity, never sleeps.

Heading belongs to handling. `drive` turns the car (heading += yawRate·dt, *before* grip, as before) and writes the rotation with `setRotation`. Rapier never integrates rotation, so nothing is double-integrated, and free driving is unchanged by construction. Locking yaw also keeps two things as they were: bumps don't spin cars, and the wall's nose nudge is the only yaw response to a wall. Freeing yaw is a phase 4 crash decision. The plan then: free Y rotation and add the contact's angular velocity to `yawRate`, so handling's yaw response damps it.

**What passes between handling and the body.**
- `x, z` are read back from the body after every step. They are f32.
- `heading`, `yawRate` and the velocity stay in `CarPhysics` as f64, and are written to the body before the step.
- After the step, the velocity is updated from the contacts: plus the car-vs-car impulses (unit mass, so impulse = Δv), then the wall response.

With no contact, that is exactly the velocity the body holds, without its f32 rounding. So handling sees the same numbers it saw before the port.

**Collider.** A capsule lying along the car: radius 1.1 m, 3.0 m tip to tip (`car/carBody.ts`). It keeps the two old numbers that matter:
- the centre stops 1.1 m from a wall the car runs along
- two cars nose to tail bump at 3 m between centres

Side by side, cars now bump at 2.2 m instead of 3 m, which is closer to the car's real width. Angled into a wall, the tip touches when the centre is 1.1 + 0.4·|sin angle| m away (up to 1.5 m head-on). The capsule's round ends glance off walls and cars smoothly.

**Walls.** Each wall is one static **closed triangle mesh**:
- a band along the whole loop, 3 m thick, 4 m tall
- its inner face sits on the wall line, `halfWidth + 0.4` (`physics/trackWalls.ts`), built from the `Track` samples
- built with Rapier's `FIX_INTERNAL_EDGES`

It is one mesh rather than one box per segment because separate boxes snag a scraping car at their joins. Speculative contacts see the next box's edge as an obstacle, and in a test scrape along the big sweeper, separate boxes gave false impacts at joins that cost 1–15 m/s each. The single trimesh had none.

**Tunnelling.** Each car body has soft CCD (`setSoftCcdPrediction(1 m)`), more than a car moves in one step even with nitro (0.79 m). Rapier therefore catches a wall or car contact in the step it happens and stops the body at the surface, instead of letting it sink in and pushing it out over later steps. The 3 m wall thickness is a second line of defence: a car shoved in is pushed back toward the road. A test drives into the wall at 15°, 45° and 90° at nitro top speed and checks that the centre never passes the wall limit.

**Wall feel.** Walls have zero friction and restitution in Rapier (combine rule `Min`, so the car's own restitution never applies to a wall). Rapier only stops the car at the face. Then:
1. `PhysicsWorld.wallContact` asks Rapier for the touching wall at the car's post-step pose (`contactCollider`, within 5 mm) and its normal.
2. `collision.wallResponse` applies today's maths to the velocity the car hit with: bounce (`CAR.wallBounce`), scrub (`CAR.wallScrub`), and the nose nudged along the wall, now along the wall's own tangent from the contact normal rather than the track tangent.

The response replaces Rapier's velocity rather than adding to it, so it is applied once. Wall contacts come from a geometry query, not manifold impulses: Rapier's JS API reports no per-contact impulses for triangle-mesh contacts.

**Car contacts.** Rapier resolves them with restitution 0.3 and no friction. With equal unit masses, a speculative contact gives exactly the old impulse, 1.3·v_rel/2 per car. For each pair whose contact pair is live (sorted by car index), `stepCars` sums the manifold's normal impulses. If the sum is > 0, it becomes a `CarContact {a, b, impulse}`, with `impulse` still the velocity change per car (m/s), so `carHit` is unchanged. Pairs that touch (impulse, or within 5 mm) are skipped by car near-miss sensing, as overlapping circles were before.

**Events.** `wallImpact` keeps its meaning: the speed into the wall, from the velocity the car hit with and the contact normal. So `wallHit` and its escalation are untouched.

**Teleports.** `placeAt` (spawn, R, AI stuck reset) sets the body's translation and rotation, zeroes its velocity and wakes it. `prevX/prevZ/prevHeading` are set too, so render interpolation doesn't smear.

**Floats.** Rapier positions are f32. This track spans about ±650 m, where an f32 step is 61 µm. A free run (no contacts) drifts under 0.7 mm from the f64 model over 3–6 s, and the per-step error is under 0.2 mm (tested). Heading and velocity stay f64, so handling is unaffected. Phase 3 city maps several km across would still be at mm precision (a 4 km coordinate has a 0.5 mm f32 step). Re-centring the origin isn't needed until maps reach tens of km.

**Determinism.** The same inputs give bit-identical results, bumps included (tested). This holds for one build on one machine. Cross-platform lockstep would need Rapier's enhanced-determinism build, which nothing needs yet.

## Consequences

- Measured against the old model on the same scenarios:
  - the handling metrics behind [TUNING.md](../TUNING.md) are identical to 4 decimals
  - a free run's path agrees within 0.7 mm
  - wall impact speeds are within 1%
  - straight rear-end bumps are identical
  - the 90 s AI race still has no wall hits or resets, and laps within 0.2%

  Every existing test passes with only its setup changed.
- Differences, all from the capsule shape:
  - glancing wall hits register about the same impact speed
  - steep hits re-touch the wall less often (a 60° hit at 120 km/h touches on 2 steps instead of 7) and leave with the nose about 4° more into the wall, because the capsule's reach shrinks as the nudge turns it parallel
  - offset bumps get a slightly more sideways normal
- `CarPhysics.step` is gone. `drive` + `stepCars` + `senseCars` replace it, because all cars must share one Rapier step. Bare-car tests use `stepBare` in `test/harness.ts`.
- Every car needs a `PhysicsWorld` (`new CarPhysics(track, physics)`), and a `World` takes its physics from its cars.
- Bundle: the game chunk is about the same (681 kB), plus a 4.3 MB Rapier chunk (1.7 MB gzip), almost all of it inlined WASM.
- The physics step costs about 50 µs for 6 cars in the browser.
- Phase 3 replaces `trackWalls` with walls from the new track format and lifts the Y lock. Phase 4 frees yaw for crashes, and should raise the CCD prediction for oncoming traffic, which closes at twice a car's speed.
