# 0011: Elevation and ground contact

- **Status:** accepted, with seven amendments (two from review, one from E2, one from E4a, one from E3, one from E4b and one from E5) (marked **Amended** below). Two E5 rules, airborne checkpoints and uncapped air nitro, are superseded by [0014](0014-airborne-checkpoints-and-air-nitro.md).
- **Date:** 2026-12-06
- **Builds on:** [0002](0002-arcade-grip-model.md) (grip, unchanged), [0003](0003-rapier-for-crashes.md) (Rapier), [0009](0009-rapier-car-bodies.md) (cars as Rapier bodies, kept whole), and [0010](0010-city-track-format.md) (city track format). 0010 says elevation needs its own decision before any code lifts the Y lock (its migration step 4). This is that decision.
- **Refines:** the last paragraph of 0010's "Physics owns the surface". That paragraph turns on Rapier's world gravity and lets the car rest on a solid road. This note uses the car's own gravity and a road the car body never collides with. If this note is accepted, it supersedes that paragraph on those two points. The rest of 0010 stands.

## In short

- **The road holds the car up with a probe, not a collision.** Each step, a short ray cast down finds the road under the car. A grounded car follows that surface. A car whose road drops away faster than gravity can pull it down takes off, and gravity brings it back. The road is a Rapier collider that only these rays can see, so it can never cause a wall hit, a bump or a near-miss.
- **Handling doesn't change.** Steering, grip, drift and nitro still work on the flat (XZ) velocity, exactly as today. On a slope, the vertical velocity follows from the surface. On a flat road it is exactly zero, so the flat game runs bit-for-bit as it does on main.
- **The capsule stays where it is.** Its centre sits on the road surface, as it does today at y = 0. The car mesh's root sits at the same point, so the wheels touch the road.
- **Jumps come from the road's shape.** A crest launches a car when speed² ÷ crest radius exceeds a threshold, about 24 m/s² with the proposed defaults. Highway crests are built too gentle to launch anyone. Jump crests and ramp lips are built sharp on purpose.
- **In the air:** no grip, throttle or brake. A little steering lets you line up the landing, and nitro still pushes. Landings keep your flat speed. A hard landing emits a new `landing` event for camera shake.
- **The Y lock comes off in one step, migration step E3, on flat roads only.** At that step, an exact per-step comparison against main on the flat loop must show every value unchanged. Only then does any road get height.

## Context

Today every car is a dynamic Rapier body with Y translation and all rotations locked, zero gravity, and a capsule of radius 1.1 m lying along the car with its centre at y = 0 ([0009](0009-rapier-car-bodies.md)). Handling owns `heading`, `yawRate` and `vx, vz` (f64) and writes them to the body before the single Rapier step. Rapier owns the position. With no contact, the body's velocity after the step is exactly what handling wrote. `Car.syncVisual` puts the mesh root at y = 0, and `ChaseCamera` uses an absolute camera height (2.9 m) and look height (1.1 m).

Every step today writes `y: 0`: `placeAt` sets the translation to y = 0, and `syncBody` sets the linear velocity's y to 0. The walls are 3 m thick trimesh bands from y = −2 to +2 (4 m tall), and Rapier treats them as frictionless and restitution-free. `wallContact` finds a touching wall and keeps only the XZ part of the contact normal. `impulseBetween` sums the solver's impulses for each car pair and normalises the XZ part of the normal. `carsWithin` measures centre distance in XZ only.

B2 and B3 (now on main) moved every width-dependent consumer onto route sections. Projections already carry `surfaceY` (always 0), and `?track=test` selects a flat route with varying width. Elevation must now add height without touching the handling targets in [TUNING.md](../TUNING.md).

## 1. The ground contact model

### The options

**(a) Solid road, real gravity.** The body gets gravity and unlocked Y, and the road is a static trimesh that the capsule rests on. Rapier's solver holds the car up.

**(b) Probe, on a road only probes can see.** The road is a static trimesh that collides with no body. Only ray casts see it. Each step, a ray cast down from just above the car finds the surface. While grounded, the car controller sets the vertical velocity that keeps the car on that surface. In the air, it adds its own gravity. The body is still dynamic, so walls and cars stay Rapier's.

**(c) Height from the route.** There is no ground collider. The car's support height is the `surfaceY` returned by the route projection (0010), which already picks a deck by height and progress history. Rapier only handles walls and car contacts.

### How they compare

| Pressure | (a) Solid road | (b) Probe | (c) Route `surfaceY` |
|---|---|---|---|
| **Flat parity** | Unlikely to be exact. A resting ground contact enters every solve, and it is solved together with wall contacts, so the order and the error allowance move the XZ results. Wall-scrape numbers would shift. | Exact by construction (to be proven at E3). The ground is not in the solver, and on a flat road vy = 0 and y = 0. | Exact. `surfaceY` is 0. |
| **Crests at highway speed** | A car leaves the road once v²/R > g. At real g, a 400 m crest launches cars at 63 m/s (226 km/h). Keeping them down needs custom downforce, which is (b) with extra steps. | An explicit launch rule with a tunable stick term. Crests built with a radius above the launch radius never launch. | Clean, because vertical curvature is known analytically. |
| **Ramps** | The level capsule's round end strikes the bottom of a ramp, and the solver takes XZ speed away at every change of grade unless the velocity is projected first. Small bumps. | Follows the triangulated surface. The vertical velocity comes from the support normal. No solver bumps. | Fine on route roads. |
| **Landings** | Natural. Ground impulses must be kept apart from wall impulses. | Lands exactly on the surface (a velocity clamp, below). The impact is the closing speed along the normal. | Needs the projection to find a road under a falling car. A car can't land on the floor, prop ramps or junction patches the route doesn't cover. |
| **Overpass decks** | Natural (solid decks). | A ray cast down from just above the car only finds the deck it is on. Needs the probe lift to be well under the deck spacing (checked by the validator). | Depends entirely on the hint and capture logic. A projection bug drops the car through a deck, and the same failure also breaks lap progress. |
| **Determinism** | Yes. | Yes. Fixed-order queries, no wall-clock time. | Yes. |
| **Cost per step** | A capsule-vs-trimesh contact manifold per car, plus extra solver rows. | 1–2 ray casts per car (about 1–3 µs each in WASM). | Cheapest. The projection already runs every step. |
| **What survives of 0009** | Everything except the rule that with no contact the velocity is exactly what handling wrote, since the ground is now always a contact. | All of it. Y becomes owned by our controller, as heading already is. | All of it, but it contradicts 0010's "same paved surface for a static ground collider". |

### Recommendation: (b), the probe

It is the only option that keeps flat parity exact *and* handles any ground: route roads, junction patches, prop ramps and the floor. It keeps the ground out of the contact logic entirely, so ground contacts can't be mistaken for wall hits. From (c) it borrows the route's vertical curvature for the AI and the validator, which plan ahead. The car itself never relies on the projection for support.

```ts
// physics/PhysicsWorld.ts (additions)
interface GroundHit { y: number; nx: number; ny: number; nz: number } // normal flipped so ny > 0

class PhysicsWorld {
  /** Static ground trimesh. Collision groups: interacts with no body; visible only to ground probes. */
  addGround(vertices: Float32Array, indices: Uint32Array): void
  /** First ground surface straight down from (x, yTop, z), within maxDrop. Null if none. */
  groundBelow(x: number, yTop: number, z: number, maxDrop: number): GroundHit | null
}
```

Collision groups:

| Group | Is in | Collides with |
|---|---|---|
| Cars | `CAR` | `CAR \| WALL` |
| Walls | `WALL` | `CAR` |
| Ground | `GROUND` | `PROBE` only |

Probes query with membership `PROBE` and filter `GROUND`. Ground colliders are added after the walls, so the existing colliders keep their insertion order.

- **Amended (E2):** the ground is **not a Rapier collider**. E2 found that Rapier 0.21.0 ray hits on a flat f32 trimesh return heights of ±1.19e-7 and a normal y of 0.99999994, and that `castRayAndGetNormal` reports no usable triangle index (`featureId` was 0 for every triangle). Either would break the exact flat parity this note depends on from E3. So `addGround` stores our own triangles in a Node-safe XZ grid (`physics/groundIndex.ts`), and `groundBelow` finds the highest containing triangle in f64, writing into a caller-owned result: a flat triangle gives exactly y = 0 and normal (0, 1, 0). A y = 0 world floor sits under everything. The API, the probes, ride height, the launch rule and "the ground is never a wall" are unchanged, and the ground can't touch the solver at all. `GROUND` and `PROBE` stay reserved but unused. See ARCHITECTURE.md for the evidence and cost.

- **Amended (E3):** Lock body Y translation while grounded exactly on a level support and unlock it otherwise. With free Y, the solver displaced a flat wall-scraping car by -1.49e-9 m in its first step. For a pair of Y-locked cars, `stepCars` uses the original two-component normalization of the summed impulse normal. With either car free it uses all three components. A flat AI bump produced a manifold ny of -8.94e-8, enough for 3D normalization to change horizontal velocity by one ULP.

## 2. Ride height and the capsule

**The body's origin is the support point, and the capsule's centre stays on it.** On a road at height `surfaceY`, a grounded car's body sits at `y = surfaceY`, just as today's car sits at y = 0 on the y = 0 loop. The capsule's lower half is "inside" the road, which doesn't matter: the car body never collides with the ground. A probe holds the car up.

Why not lift the centre 1.1 m so the capsule rests on the road, as 0010 anticipated? Two reasons:
- Only option (a) needs the capsule to rest on the road.
- Moving every car and wall contact 1.1 m up in f32 is a real risk to bit-exact flat parity, and it would buy nothing.

The capsule stays level, with all rotations locked, on slopes too. Over 3 m at a 10 % grade, that tilt would change the XZ footprint by under 0.5 %. 0009's numbers hold: a centre 1.1 m from a wall, 3 m nose to tail, 2.2 m side by side.

**What this means for other geometry:**
- **Barrier colliders** span from 2 m below the surface to 2 m above it on the legacy loop (unchanged, for parity). City barriers go to 4 m above, so a jumping car's capsule (1.1 m below its support point) can't clear them.
- **Decks.** A car on the deck below occupies `y0 ± 1.1`. The probe starts `PROBE_LIFT = 1.5 m` above the car. The validator requires at least 5 m between stacked road surfaces, and an underside at least 3 m above the lower road. Then the lower car's probe origin is always below the upper deck, and two cars on different decks can never overlap.
- **Deck undersides and piers** are wall-group colliders. Piers are walls, so hitting one is a real `wallHit`. Undersides and barrier tops have near-vertical normals and are handled by the contact filter in section 5.

**Visuals line up with no offset.** The mesh root goes at the interpolated body position `(x, y, z)`. The mesh is built with its wheels at local y = 0, so they sit on the road. Pitch and roll turn the root about that support point (section 6), which keeps the wheels on a sloped road.

```ts
// car/carBody.ts (additions)
export const PROBE_LIFT = 1.5     // m above the support point where ground rays start
export const LAND_EPS = 0.005     // m: launch-rule tolerance (section 3)
export const LAUNCH_LOOKAHEAD = 0.05  // s
// createCarBody: enabledTranslations(true, true, true) from E3; rotations stay locked; gravity scale stays 0
```

## 3. Grounded vs airborne

### State

```ts
// car/CarPhysics.ts (additions)
y = 0; vy = 0; prevY = 0
grounded = true          // physics: supported by a surface this step
airborne = false         // handling and events: not grounded for ≥ CAR.coyoteTime
airTime = 0              // s since grounded was last true
landImpact = 0           // closing speed along the normal at touchdown this step, like wallImpact
support = { y: 0, nx: 0, ny: 1, nz: 0 }   // last ground hit
```

The ground controller is a new Node-safe module, `car/ground.ts`, with plain functions over that state, like `handling.ts`. Gravity is applied by the controller, not by Rapier's world gravity, which stays zero. That keeps 0009's rule: the velocity after the Rapier step is exactly what we wrote. The tests rely on it ("free driving moves the body by exactly velocity × dt").

### Grounded

In `drive`, after handling has produced `vx, vz`:

```ts
// velocity lies in the support plane, plus a correction back onto the surface
vy = planeVy(support, vx, vz) + (support.y - y) / dt
function planeVy(n, vx, vz) { return -(n.nx * vx + n.nz * vz) / n.ny }   // n · v = 0
```

On a flat road, the normal is exactly (0, 1, 0), because a triangle with all three vertices at the same height gives an exact normal. So `planeVy` is −0 and the correction is 0, which makes vy = +0. Rapier moves the car to the new height. There is no `setTranslation` in the step, so Rapier still owns the position.

In `afterStep`, two probes:
1. **Support:** `groundBelow(x, y + PROBE_LIFT, z, PROBE_LIFT + 0.25)`. This refreshes `support`.
2. **Launch test:** project the car `τ = LAUNCH_LOOKAHEAD` ahead on a ballistic path pulled down by `CAR.gravity + CAR.crestStick`, and probe the road below that point. If the path would be more than `LAND_EPS` above the road, or there is no road (a ramp lip), the car takes off. It keeps its current velocity, including the vy from the slope it was on.

```ts
const yPred = y + vy * τ - 0.5 * (CAR.gravity + CAR.crestStick) * τ * τ
const ahead = groundBelow(x + vx * τ, yPred + PROBE_LIFT, z + vz * τ, PROBE_LIFT + 0.5)
if (!ahead || yPred - ahead.y > LAND_EPS) takeOff()
```

On a crest of constant radius R, this launches when

$$\frac{v^2}{R} > a_L = g + \text{stick} + \frac{2\,\varepsilon}{\tau^2}$$

With the proposed defaults (g = 16, stick = 4, ε = 5 mm, τ = 0.05 s), that gives a_L = 24 m/s². Looking ahead over τ spans several triangles of the mesh, so the facets of a sampled curve don't set off false launches.

- **Amended (E4b):** that held only once vertical curves were sampled finely enough. With E4a's 1 m spacing, the facet slope on the R = 500 m ramp crest differs from the true tangent by up to 0.001, which over the ~4.7 m nitro-speed look-ahead eats most of the launch margin, and E4b's nitro-speed test saw false launches. Vertical curves now sample at most every 0.25 m (`MAX_VERTICAL_SAMPLE_SPACING` in `NetworkRoute.ts`), on top of the 0.5 mm chord tolerance. Test 6 passes from three start points. Future city authoring inherits this spacing; revisit it only if ground-index cost on large maps says so.

### Airborne

In `drive`: `vy -= CAR.gravity * dt`. Then a **landing clamp**: probe down from `y + PROBE_LIFT`. If `y + vy·dt` would pass below the surface, set `vy = (surface − y)/dt` so the body ends the step exactly on the road. Record the impact from the unclamped velocity. That is the car-vs-ground equivalent of CCD, with no teleport and no sinking into the road. In `afterStep`, a support probe within `LAND_EPS` of the road marks the car grounded:

```ts
landImpact = max(0, -(vx * n.nx + vyBefore * n.ny + vz * n.nz))   // closing speed along the normal
// vx, vz are kept exactly; vy is re-derived from the plane on the next drive
```

### What handling does in the air

| | Grounded | Airborne |
|---|---|---|
| Steering | Unchanged ([0002](0002-arcade-grip-model.md)) | Turns the nose at up to `CAR.airYawRate` (1.2 rad/s at full steer), held within ±`CAR.maxSlip` of the flat velocity direction |
| Grip | Unchanged | None. The velocity keeps its direction. |
| Throttle, brake, drag, top-speed bleed | Unchanged | None. Flat speed is frozen, so jumps are predictable. |
| Nitro | Unchanged | Drains while held and still pushes along the flat heading (it is a rocket, and the flames show) |
| Drift | Unchanged | `drifting` keeps its take-off value until landing. No drift fill in the air. |

The yaw clamp means a car lands at most 35° off its velocity. Grip then brings it straight the way a drift recovers. A crooked landing becomes a short drift, rather than the instant 0002 slip cap snapping the velocity round.

### When a car counts as airborne, and avoiding flicker

- `grounded` is the raw physics state. It goes false only through the launch rule, or if no surface is within the snap range.
- `airborne` turns on only after `grounded` has been false for `CAR.coyoteTime` (0.05 s, 6 steps). Until then handling stays on ground rules, while gravity already acts. A one-step seam hop never changes handling.
- Landing ends `airborne` at once. `landing` fires only if `airTime ≥ CAR.landingMinAir` (0.15 s) or `landImpact ≥ 3 m/s`, so tiny hops never shake the camera.
- Seams can't make small steps in the first place. Road ribbons and junction patches share vertices (0010), and the validator rejects any vertical gap above 1 mm between adjacent ground triangles.

### Should crests launch cars?

**Yes, by the road's shape, with one tuning knob.** Jumps are part of the vision (GTA-style), but a highway that throws you off at every rise is not. With a_L = 24 m/s², the launch speed is √(24·R):

| Crest radius R | Launch speed | Use |
|---|---|---|
| 20 m | 22 m/s (79 km/h) | jump crest |
| 60 m | 38 m/s (137 km/h) | street hump, jumps at speed |
| 150 m | 60 m/s (216 km/h) | jumps near top speed |
| 250 m | 77 m/s (279 km/h) | nitro only |
| ≥ 400 m | ≥ 98 m/s | never (nitro tops out at 94.5 m/s) |

Authoring rules: highway and on-ramp crests use R ≥ 400 m. Jumps are deliberate, either a sharp crest or a ramp lip that ends in open air, and are flagged `jump` in the section data (for the AI, section 7). The validator prints every crest's launch speed. `CAR.crestStick` raises or lowers every launch speed at once. `CAR.gravity` sets how long jumps hang in the air.

## 4. Slopes

### Does grade affect speed?

**Recommendation: yes, at the arcade gravity, and it's small by design.** While grounded, along the nose:

```ts
// handling.longitudinal gets one more input, 0 on a flat road
const slopeFwd = -(n.nx * fx + n.nz * fz) / n.ny            // rise per flat metre along the nose
const gradeAccel = -CAR.gravity * CAR.gradeFactor * slopeFwd / Math.sqrt(1 + slopeFwd * slopeFwd)
if (gradeAccel !== 0) fwd += gradeAccel * dt                // the branch keeps flat bits identical
```

At 7 % that is 1.1 m/s², against 34 m/s² of acceleration and 8.4 m/s² of drag at top speed. Climbing feels like climbing, a run down a hill is a bit quicker, and top speed and AI lap times move by a few per cent at most. `CAR.gradeFactor = 0` gives the "ignore grade" arcade option if play-testing wants it. A stopped car does not creep down a ramp: with `|fwd| < 0.5`, no throttle and a grade under 15 %, the grade term is skipped.

### How XZ velocity maps onto a slope

Handling stays in the flat plane. `heading`, `vx, vz`, grip, drift and `speed` (`hypot(vx, vz)`) are untouched, and vy is derived from the support plane (`planeVy` above). True 3D speed is `speed·√(1 + slope²)`, 0.25 % more at 7 %. The speedometer, audio, AI and race logic keep reading flat speed. On a flat road the normal is exactly up, so vy = 0 and handling runs the same instructions on the same numbers as today.

Banked roads (0010 reserves a signed `bank`, authored as 0 for now) would need handling in the surface's own frame. That is a later decision, taken after the first stacked fixture drives well.

## 5. Landings and contacts

### The ground is never a wall

- **Solver.** The car body and the ground never interact, because of the collision groups. A landing makes no contact pair, no impulse and no `touching` entry.
- **`wallContact`** checks only wall colliders, as now, and it now **ignores contacts whose normal has `|ny| > 0.5`**: barrier tops, deck undersides and the tops of piers. Rapier still stops the car on those surfaces. They don't call `wallResponse`, don't set `wallImpact` (so no `wallHit`), and don't stamp the last-wall time that the nitro fill reads. On the flat loop, every wall normal has ny = 0, so the filter never applies.
- **Wall near-miss fill** reads the gap to barrier faces on the car's current road. Airborne cars get no wall fill, and neither does a side whose barrier top is below the car's support point.
- A car that lands *against* a barrier gets a normal `wallHit`. That one is a real wall hit.

### Car contacts in 3D

`impulseBetween` returns `ny` too, and normalises over 3D only when `ny !== 0`. On flat roads it keeps the current two-argument `Math.hypot`, which protects parity. A grounded car drops the vertical part of a bump, since the ground controller owns vy. An airborne car adds it, so landing on a rival's roof bounces you off sideways. The capsules are round and frictionless, so a car slides off a roof instead of riding it.

**Cars on different decks can't touch.** Deck spacing is at least 5 m and the capsules are 2.2 m tall. **They can't earn a near-miss from each other either**: `carsWithin` adds `|dy| ≤ NITRO.carNearMissMaxDy` (2.5 m) to the XZ radius test. On flat roads dy = 0, so the result is identical.

### A landing event

```ts
// game/events.ts (additions)
takeoff: { car: CarEntity }                                   // airborne turned on
landing: { car: CarEntity; impact: number; airTime: number }  // impact: m/s along the normal
```

`eventDetection` emits both from `airborne` and `landImpact`, once per transition, following the existing pattern. `CarPhysics` stays unaware of the bus ([0005](0005-systems-and-events.md)). The camera shakes in proportion to `impact`, and audio can thump. Like `wallHit` shake, landing shake is impact feedback, not a speed-feel effect, so it ignores `FX.enabled`. Landings keep flat speed exactly, with no scrub. That keeps them forgiving, and the closing speed only feeds the event.

## 6. Camera and visuals

### The car

- `root.position.y` interpolates `prevY → y` with `alpha`, like x and z.
- **Grounded:** the root takes pitch and roll from the support normal, smoothed at the existing rate (k = 14). The cosmetic longAccel pitch and yaw roll on `body` stay on top, unchanged. For a mesh facing +Z, nose-up is **negative** `rotation.x`, so a climb at slope `m` is `rotation.x = −atan(m)`. A test pins the sign. The rotation order is `'YXZ'`: yaw, then pitch, then roll.
- **Airborne:** pitch eases toward `−atan2(vy, speed) × CAR.airPitchFollow` (0.5, clamped to ±0.35 rad) and roll toward 0. On landing the target snaps back to the surface with a quicker k = 20, which gives a small nose-slap.
- On a flat road both targets are 0, so the visuals match today's exactly.

### The chase camera

- **Height follows a smoothed car height**, not the absolute value: `cam.y = carYs + CAMERA.height − speedRatio·0.3`, where `carYs` follows the interpolated `y` at `CAMERA.heightSharpness` (6/s). The speed term is not smoothed (it isn't today either). On a flat road `carYs` stays exactly 0.
- **The look point** is `carYs + 1.1 + lookAhead·m·CAMERA.slopeLook` (0.5), where `m` is the smoothed grade along the heading. You see up a ramp and over a crest without the view tipping with the car.
- **No road clipping:** `cam.y ≥ groundBelow(camera) + CAMERA.groundClearance` (1.2 m). It is one probe per frame from just above the camera. The probe is a read-only query, not a physics step, and it starts below any deck above, so it never sees an overpass. Today's camera sits at least 2.6 m up, so on flat roads the clamp never applies.
- **Against motion sickness:**
  - the horizon never rolls with the car
  - the camera never copies the car's pitch, in the air or on the ground
  - its vertical speed is smoothed, so a crest at 250 km/h is a gentle rise rather than a jolt
  - in the air the camera lags the car slightly, which reads as hang time

## 7. What other systems need

| System | Change | Flat behaviour |
|---|---|---|
| **Race progress** | 0010: an airborne car's projection may return no match, so keep the last confirmed `proj` and `car.s`. The race's teleport clamp (1.8 × nitro top speed per step) would reject the catch-up on touchdown. So on the landing step, allow up to `airTime × speed × 1.2 + 5 m`, still capped at the next unpassed checkpoint (0010). Teleports stay rejected. | Never airborne, so identical |
| **Wall near-miss** | Gap to barrier faces on the current road, only for sides whose barrier vertically overlaps the car. No fill when airborne or with no projection. | Identical |
| **Car near-miss** | XZ radius plus `|dy| ≤ 2.5 m` | dy = 0, identical |
| **Speed lines** | A streak's height is `section.position.y` at its projected `s` + the existing height, projected with the player's hint, so streaks stay on the player's deck. While the player is airborne they stay at road level ("still air near the road"). The F switch is unchanged. | Surface y = 0, identical |
| **AI braking for crests** | The AI reads the route, so it never "can't see" a crest. Blind crests are a player problem: the validator warns when a bend that needs braking starts within the landing distance after a crest that can launch. Physically, add `route.verticalCurvatureAt(s)` (positive = crest). Within the braking horizon, a crest outside a `jump` range caps the target speed at `√(0.9·a_L/κ)`, so rivals never launch by accident. Inside `jump` ranges rivals hold speed, because the landing is designed. Highway crests (R ≥ 400 m) cap above top speed, so they change nothing. | No crests, identical |
| **AI stuck reset, `placeAt`** | Places at `section.position.y`, with grounded = true, airTime = 0 and prevY = y. Add a fall guard: airborne for more than 3 s, or more than 20 m below the lowest ground, means a reset to the last confirmed route position. | y = 0, identical |
| **Restart** | `CarPhysics.reset()` clears the new fields. `restartRace` re-adds the ground colliders with the walls. | Identical |

- **Amended (E5):** fixture validation required these implementation clarifications; defaults and the grade, ballistic and AI-cap formulas remain as specified:
  1. The launch predictor uses `planeVy` from the refreshed support while grounded within `LAND_EPS`, as it already did at touchdown. The incoming vertical command describes the preceding step, overstating the outgoing tangent at a crest by about `curvature * speed^2 * dt / 2`. At the unflagged R=20 crest this caused launches at 20.8-21.0 m/s, below the specified 20.785 m/s AI target plus one throttle step. Takeoff still retains actual velocity. To keep facet normal error within the 10% AI margin too, vertical sampling also limits grade change per facet to 0.0025: `min(0.25 m, 0.0025 * radius, sagitta limit)`, giving 5 cm spacing at R=20. With these changes reference and rival AI stay grounded over the unflagged sharp crest; the flagged 40 m/s fixture jump still lasts 111 steps. Crest braking uses zero overspeed allowance; the existing 4 m/s corner allowance exceeded the R=20 launch threshold even with the specified cap.
  2. Frozen confirmed progress cannot be the flying AI's pursuit target: it fell behind the car and produced a wall hit at x=175.93 m after touchdown. AI now projects onto the road below solely for guidance, without mutating confirmed `proj`, `s` or race progress. Network reference autopilots also receive the rival driver's existing inside-wall chord allowance: a two-lap fixture run otherwise hit the R=50 corner's inside wall at s=407.36 m. Both changes are confined to network routes; flat AI remains bit-identical.
  3. The existing race system had no checkpoint tracker. For network routes, checkpoints are edge-occurrence joins plus start/finish, in traversal order. Airborne catch-up may reach the next checkpoint but cannot confirm or pass it; the car must rejoin behind it to confirm a grounded crossing. Flat race behavior is unchanged. `landedAirTime` retains the completed flight duration for the touchdown step, because `airTime` resets immediately; reset/placement clear it and cannot synthesize a landing event. Tiny hops retain the specified landing filter. Landing rumble is impact feedback, scaled to full strength at 18 m/s, and ignores FX; takeoff has no rumble.

## 8. Acceptance fixture

### The route, in 0010's format

A figure-eight of about 2.25 km. A street at y = 0 runs north, and the route climbs a ramp, crosses over that street on a bridge at y = 8, goes over a jump crest and drops back to y = 0. It is selected with `?track=elevation`. Plan coordinates are (x, y, z) in metres. Bank is 0 throughout.

```text
profiles.street = { leftWidth: 7, rightWidth: 7, lanes: [(a,-3.5,+1), (b,+3.5,+1)], bank: 0,
  barriers: rail both sides, offset ±7.4, collider top 4 m }
profiles.deck   = { leftWidth: 6, rightWidth: 6, lanes: [(a,-3,+1), (b,+3,+1)], bank: 0,
  barriers: rail both sides, offset ±6.4, collider top 4 m }

edges.street    = { profile: street, controlsXYZ: [(0,0,-250), (0,0,150)] }   // passes under the bridge at z = 0
edges.northLoop = { profile: street, flat, (0,0,150) → (-50,0,200) → (-250,0,200)
                    → (-300,0,150) → (-300,0,50) → (-250,0,0), quarter turns r = 50 }
edges.ramp      = { profile: deck, (-250,0,0) → (-100,8,0), vertical profile:
                    7.7 m level, sag R = 300 to +7 %, +7 % for 86.3 m, crest R = 500 to 0 % }
edges.bridge    = { profile: deck, (-100,8,0) → (60,8,0), level; slab 1 m;
                    piers at x = ±12 behind the street barriers }
edges.jump      = { profile: deck, (60,8,0) → (209,0,0), vertical profile by x:
                    60–80 sag R = 200, 0 → +10 % (y 8 → 9); 80–90 +10 % (→ 10);
                    90–94 crest R = 20, +10 → −10 % (top 10.10); 94–179 −10 % (→ 1.5);
                    179–209 sag R = 300 → 0 % (y 0); jump flag u ∈ [70, 100] }
edges.southLoop = { profile: street, flat, (209,0,0) → (340,0,0) → (390,0,-50) → (390,0,-250)
                    → (340,0,-300) → (50,0,-300) → (0,0,-250), quarter turns r = 50 }
raceRoute = [street, northLoop, ramp, bridge, jump, southLoop]   // forward; closes at (0,0,-250)
```

The 131 m straight after the drop is long enough that even a nitro-speed jump (landing near x = 260) comes down before the next turn.

**Worked numbers** for the defaults (g = 16 m/s², a_L = 24 m/s²):
- **Jump crest** (R = 20 m): launches above 22 m/s.
- **At 40 m/s flat speed:** the launch test fires about 0.9 m before the crest arc, on the +10 % slope, with vy = 4 m/s. The ballistic path `y = 0.1x − 0.005x²` meets the −10 % slope about 36.9 m later, at x ≈ 126: **airborne ≈ 0.92 s (111 steps)**, with a landing closing speed of **≈ 6.7 m/s**.
- **Ramp crest** (R = 500 m): launch speed 110 m/s, so it never launches.
- **Decks:** 8 m surface to surface, 7 m headroom.

- **Amended (E4a):** three authoring clarifications applied when compiling §8 into `src/track/elevationTrackDef.ts`:
  1. `edges.ramp` uses exact unrounded horizontal lengths `54/7 ≈ 7.714 m` (level) and `604/7 ≈ 86.286 m` (+7 %) — which round to the listed `7.7 m` and `86.3 m` — so the ramp ends at exact `y = 8.000 m` (0 mm seam step instead of +1.0 mm against `bridge`).
  2. `edges.jump` flags `u ∈ [10, 40]` in edge-local metres (corresponding to `x ∈ [70, 100]` since the edge starts at `x = 60`), covering the approach and the entire `R = 20` crest at `u ≈ [30.08, 34.09]`; the draft's `u ∈ [70, 100]` used `x`-coordinates alongside the `by x` profile.
  3. `northLoop` (final 40 m) and `southLoop` (first 40 m) use keyed `street` (7 m) ↔ `deck` (6 m) width tapers so every edge join shares exact left/right ribbon vertices and continuous barriers without a 1 m step. Start line is `startS = 130 m` on `street` (grid `86..116 m`, bridge at `250 m`).

### Headless tests

`test/flatParity.test.ts` and `test/elevation.test.ts`. All of them are Node-safe and seeded, at dt = 1/120 s.

1. **Flat parity.**
   - **Legacy loop:** the seeded six-car 90 s race, the handling scenarios behind TUNING.md, a 3 s free run, a wall scrape along the sweeper, and 15°, 45° and 90° nitro-speed wall hits.
   - **Every step, every car:** `x, z, heading, vx, vz, yawRate, steer, fwdSpeed, latSpeed, slip, longAccel, drifting, handbraking, nitro, boosting, nearMissWall, nearMissCar, wallImpact, proj.s, proj.lateral`, the `touching` sets, `CarContact`s, events and race state must equal main's golden trace exactly. Numbers compare with `===`, so −0 equals 0.
   - **Also every step:** `y === 0`, `vy === 0`, `grounded`, and never `airborne`.
   - **B3 route:** the same check against B3's golden trace.
2. **Probe matches the projection.** Every 0.5 m along the fixture, at lateral 0 and ±(width − 1.2): `|groundBelow − proj.surfaceY| < 5 mm`.
3. **Deck selection, both ways.**
   - **Under:** a car at 40 m/s on the street from z = −60 to +60 stays grounded, has `y === 0` and resolves to the `street` occurrence every step, with no `takeoff`.
   - **Over:** a car on the bridge from x = −90 to 50 has `y = 8` (to f32), stays grounded and resolves to `bridge`.
   - **Reset:** `placeAt` at the crossing for each occurrence gives y = 0 and y = 8 at the same XZ.
   - **Stale hint:** a street car handed the bridge hint resolves to the street within one step, and the reverse also holds.
   - **Halfway:** a car released at rest at y = 4 under the bridge falls to the street, lands, and gains no progress while airborne.
4. **No wall hits from landing.** During the 40 m/s jump, and when a car is dropped at rest from 20 m above the street (impact ≈ 25 m/s):
   - `wallImpact === 0` every step, with zero `wallHit` and zero `nearMiss`
   - the last-wall time is never stamped
   - nitro changes only by drain
   - exactly one `takeoff` and one `landing`
   - after touchdown, never more than 1 cm below the surface
5. **Airborne time over the crest.** At 40 m/s held flat speed and no nitro: takeoff within the last 2 m before the crest arc, airborne for **111 ± 3 steps**, touchdown at x ∈ [122, 130], and `landing.impact` = 6.7 ± 0.5 m/s. At 15 m/s: zero airborne steps.
6. **Highway crest never launches.** At nitro top speed over the ramp crest: zero steps with `grounded` false.
7. **Grade.** Coasting up the 7 % ramp at 30 m/s slows the car by 1.12 ± 0.06 m/s² more than coasting on the flat. With `gradeFactor = 0` it matches the flat exactly.
8. **Different decks don't interact.** A car on the bridge and a car on the street pass the same XZ in the same step at 40 m/s: no `CarContact`, no `touching`, no car near-miss fill.
9. **Determinism.** Six AI cars for 60 s on the fixture, jumps included, run twice: per-step state including `y, vy, grounded, airborne` and events is bit-identical. A `restartRace` mid-race, then 30 s, is bit-identical to a fresh world.
10. **AI lap.** Six cars complete two laps with no wall hits, resets or launches outside the `jump` range.
11. **Progress over the jump.** A jump lap's progress agrees with the route distance to within 1 m. Progress is frozen while airborne and never passes the next checkpoint.

## 9. Migration steps

All steps start from B3, with `?track=test` and the legacy loop both flat. Each step keeps the game playable.

**Exact per-step comparison against main.** At the start of E1, record **golden traces** on the main of that moment: every field in test 1, every step, on the legacy loop and B3's test route. Two checks use them:
- A dev script (`scripts/parity.mjs`) runs the scenarios on a `main` worktree and on the branch and diffs full dumps. That is the review gate at every step, and the only place **AI races** are compared.
- **Amended:** a committed per-step hash file (FNV-1a over the normalised Float64 bits) keeps the guarantee in `npm test` afterwards, but **only for fixed-input scenarios**: the TUNING.md handling runs, the free run, the sweeper scrape and the set-angle wall hits. AI races stay out of it, so that intentional AI changes don't break the build. Regenerating the file goes through its own script (`npm run golden:update`). Any change that regenerates it must say so, and why, in its summary, because it means flat driving changed.
- **Amended:** record the goldens only once the AI and race work in flight when this note was accepted (A5 race gaps, A7 AI racing) has merged, so the baseline is the main that E1 actually starts from.

| Step | What changes | Y lock | What proves flat is unchanged |
|---|---|---|---|
| **E1: plumbing** | Add the `y, vy, prevY, grounded, airborne, airTime, landImpact, support` fields. `Car` and `ChaseCamera` read the interpolated y (always 0). Explicit collision groups on cars and walls. | locked | Exact trace against main, plus B3 |
| **E2: ground, observe only** | `addGround` and `groundBelow`. Ground trimeshes built from the B2 road ribbons (legacy loop, B3) out to the barrier faces, added after the walls. Probes run every step, and tests assert `y = 0` and normal = up, but nothing feeds back. Measure the cost (budget: physics step +50 % for six cars at most). | locked | Exact trace. This proves the extra colliders and queries don't disturb the solver. |
| **E3: lift the Y lock** | `enabledTranslations(true, true, true)`. The `car/ground.ts` controller goes live: grounded vy, own gravity, launch rule, landing clamp, the air branch in `drive`. `impulseBetween` gets `ny`. The `wallContact` normal filter. Launches and landings are unit-tested on an open-ground ramp quad, while the real routes stay flat. | **lifted here** | Exact trace against main on the legacy loop and B3, with `y === 0`, `vy === 0` and grounded every step. Handling, physics and AI tests unchanged. If bits differ, stop (risk 1). |
| **E4: stacked fixture** | Multi-edge 3D route, vertical profiles, 0010's 3D projection with height capture, ground from the fixture ribbon, `?track=elevation`. Tests 2, 3 and 6. | — | Golden hashes in `npm test` |
| **E5: rules on slopes and in the air** | Grade term, air handling, `takeoff`/`landing`, 3D near-miss, race catch-up on landing, AI crest caps and the `jump` flag, fall guard. Tests 4, 5 and 7–11. | — | Golden hashes |
| **E6: presentation** | Car pitch and roll, camera height, look and clearance, landing shake, speed lines on the surface. Browser check with `?track=elevation&autopilot&mute`. The legacy loop and B3 must look unchanged. | — | Golden hashes, `test/camera.test.ts` |

After E6, 0010's step 4 carries on: the authoring overlay and validator (adding this note's deck-spacing, seam and crest-radius rules), then the city.

## 10. Risks and open questions

| Question or risk | Recommended answer |
|---|---|
| **1. Unlocking Y might change Rapier's f32 results on flat roads** even with vy = 0, since locked axes may take a different path inside the solver. | Don't loosen the gate. First fallback: lock Y while a car is grounded on a support that is exactly level, and unlock it otherwise. That toggles only on a change of state. If that still differs, bring the measured deltas to you before accepting 0009-style tolerances (free path within f32, wall impacts within 1 %). |
| **2. Probe (b) or a solid road (a)?** | (b). It is the only option with exact flat parity and ground that is never a contact. |
| **3. Capsule centre on the road, or resting 1.1 m above it?** | On the road (support point = body origin), as today. Lifting it buys nothing under (b) and puts parity at risk. |
| **4. Gravity.** Real 9.81 makes jumps floaty at this scale. Rapier's world gravity would break "velocity after the step = what we wrote". | The car's own `CAR.gravity`, starting at 16 m/s², to be tuned by feel on the fixture. Rapier's world gravity stays 0, and phase 4 debris decides for itself. |
| **5. Does grade affect speed?** | Yes, at `CAR.gravity × gradeFactor` (1), with no creep when stopped. Set it to 0 if play-testing prefers grade-blind. |
| **6. Should crests launch cars?** | Yes, set by the road's shape, with `crestStick` = 4 (a_L ≈ 24 m/s²). Highways are built with R ≥ 400 m so they never launch, and jumps are deliberate and flagged. |
| **7. Air control and nitro in the air.** | Yaw up to 1.2 rad/s, held within the slip cap. No throttle or brake. Nitro keeps pushing. Revisit after the first play-through. |
| **8. Should hard landings cost speed?** | No. Landings keep flat speed exactly, and the impact only drives `landing`. Add a `landingScrub` later if landings feel weightless. |
| **9. Should rivals jump?** | Only on flagged `jump` ranges. Elsewhere they cap their speed below launch. |
| **10. Should airtime fill nitro**, as a risk-reward on top of drifts and near-misses? | Not yet. Judge it once the fixture drives. It would be a continuous fill in `nitro`, not driven by events. |
| **11. A car stuck "airborne"** on a barrier top or another car's roof. | Barrier colliders 4 m tall, round frictionless capsules (cars slide off), and the 3 s airborne reset to the last confirmed position. |
| **12. Gaps in the ground.** A probe that misses through a seam or a deck joint drops the car. | Shared seam vertices (0010), and a validator check for gaps and vertical steps over 1 mm. Test 2 samples the whole fixture. |
| **13. Cost with traffic.** Two probes per car per step. | About 25 µs for six cars, measured at E2. Phase 4 traffic can use the support probe only, and run the launch probe only where the route marks a crest. |
| **14. Minimum deck spacing.** | 5 m surface to surface, with the underside at least 3 m above the lower road, enforced by the validator. The fixture uses 8 m. |

## Consequences

- Elevation is possible without touching handling. The flat game stays bit-identical, and 0009's model survives whole, with Y now owned by the controller.
- Two new events (`takeoff`, `landing`), one new Node-safe module (`car/ground.ts`), new tunables in `carConfig`, `nitroConfig` and `cameraConfig`, each with a lil-gui slider, and a ground-collider builder next to the barrier builder.
- Jump design becomes geometry: crest radius and lips, plus one global knob. The validator has to report launch speeds and deck clearances.
- Banked roads, airtime nitro and freeing pitch and roll for crashes stay open, for later notes.
