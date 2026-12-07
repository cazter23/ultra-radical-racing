# 0013: Per-car stats and a car registry

Date: 2026-12-06. Status: accepted (G2).

## Context

A global handling and boost configuration made every entrant and civilian the same car. G2 needs different cars while retaining the default simulation bit for bit, live tuning, Node-safe modules and allocation-free fixed steps. Car classes and the real roster remain undecided.

## Decision

`src/car/carStats.ts` defines the plain mutable `CarStats` shape. `src/car/cars.ts` is the Node-safe registry: `CarDef { id, name, stats, model, paints }`, `CARS`, `DEFAULT_CAR`, `CIVILIAN_CAR` and `getCar(id)`. Unknown ids fall back to `default`. All definitions currently use model id `arcade-coupe`; model dispatch waits for G4. Quick and Fast are explicitly temporary test placeholders, with no class system.

| Per instance (`CarPhysics.stats`) | Shared rules |
|---|---|
| `maxSpeed`, `accel`, `brake`, `reverseMax`, `drag` | `CAR.gravity`, `crestStick`, `coyoteTime`, `landingMinAir`, `gradeFactor` |
| `steerRateLow`, `steerRateHigh`, `steerResponse`, `steerReturn`, `yawResponse`, `grip` | `CAR.airYawRate`, `airPitchFollow`: keep the common flight policy and flight-path presentation |
| `handbrakeGrip`, `handbrakeDrag`, `driftHoldGrip`, `driftSteerBoost`, `driftDrag`, `driftSlipAngle`, `maxSlip`, `slideScrub` | All `NITRO` refill rates, near-miss distances, vertical separation limit and minimum fill speed |
| `wallBounce`, `wallScrub`, `bodyRoll`, `bodyRollMax` | Meter capacity stays the existing normalized 0-1 rule; refill eligibility constants stay common |
| `drainRate`, `speedMult`, `extraAccel`, `startingNitro` | Capsule size, mass/restitution and car-contact policy stay shared in `carBody.ts` (0009/0012); the unused legacy `CAR.radius` stays shared |

The uncertain boundaries stay shared: flight yaw/pitch policy, meter capacity, refill rules and collider dimensions. AI skill/behaviour (`AI`), traffic IDM policy (`TRAFFIC`), race rules, drivetrain/audio curve design and visual response constants also remain shared. G2 changes their car reference where needed, not their tuning.

`new CarPhysics(track, physics, stats = DEFAULT_CAR.stats, opts?)` copies the supplied stats once at construction. Each instance, including two cars with the same definition, owns an independent mutable object. Registry stats are templates with exactly the old default values, including the old `0.35` initial nitro. Civilians get the `civilian` template, initially equal in values to default. `reset()` retains the stats object and restores its current `startingNitro`; pooled traffic activation still starts with zero nitro under the existing traffic policy.

Handling, wall response and nitro functions require `stats` on their narrow state interfaces. All car-side reads use that object directly at the point of use. Ground rules remain global. AI uses the car passed to `drive`; civilian pedal inversion receives `phys.stats`. The race teleport-distance guard uses each entrant's speed and boost stats. No new fixed-step objects are allocated.

## Live tuning and dev selection

The existing Car and Nitro folders bind car-side sliders to `world.player.phys.stats`. World and refill sliders still bind `CAR` and `NITRO`. Tuning one car affects only that instance, including when rivals use the same definition. Starting-nitro tuning applies on restart. Registry templates are not changed by the panel.

`?car=<id>` resolves a definition in `main.ts` and passes one optional final constructor argument to `Game`; only the player receives it. Rivals remain default. `Game` also passes the player's stats to dev tools. This keeps the overlap with G1's RaceSetup work small: its entrant car id can replace this argument later. `Car` retains its definition for model/paint metadata and passes the stats template to physics. No model pipeline or menu is added.

## Presentation reference

Camera speed ratio uses the player car's live `maxSpeed`. Cosmetic gearbox and audio speed curves use the same player reference: `presentationSpeed(v, playerStats) = v * (DRIVETRAIN.referenceMaxSpeed / playerStats.maxSpeed)`. The shared authored reference is 70 m/s, the unchanged default maximum. The ratio is evaluated before multiplication, so default speeds remain exactly unchanged. The gear system uses this player reference for all entrant cosmetic gearboxes; these values never feed physics. Audio is player-only and receives this scaled speed for its existing electric/wind/tyre curves. Shared curve shapes and RPM limits remain in their area configs. Body roll uses each car's own stats. Physical speed shown by the HUD is unchanged.

## Verification and consequences

Default values and handling thresholds are unchanged. The branch-owned parity hit fixture now pins its original input to `70 * 1.35` so the same harness can load against both the pre-registry base and G2; the measured fields and golden hashes are unchanged. The default comparison is 24/24 IDENTICAL against `ultra-radical-racing-base`, including both 90-second AI races, with `test/flatGolden.json` unchanged.

Per-car tests measure full-throttle terminal speed (including the existing drag and thrust roll-off), 0-100 time and turn radius; check normal-turn response, drift caps/settling and wall bounce/scrub; verify live instance isolation, reset, civilian inversion and presentation scaling. A seeded six-car mixed field completes two laps in 117.3 seconds with no stuck resets. Targets are in TUNING.md. No dependency, physics model, input or track format changes.

## Browser check

Opened `?autopilot&mute`, `?car=test-quick&autopilot&mute` and `?car=test-fast&autopilot&mute` in local Chrome. All resolved the correct player definition, stayed muted and produced no runtime exceptions. At about 20 simulation seconds the HUD showed approximately 222, 204 and 234 km/h respectively: Quick had reached its lower cruising speed and fallen behind; Fast was faster and still close to the pack. All three captures showed the same coupe rendering correctly on the road, with the chase camera and HUD intact. The actual acceleration slider changed 34->35, 42->43 and 28->29 respectively while every rival retained its own value; each edit was restored afterwards.

Software WebGL advanced real time too slowly for a useful continuous playtest. The browser check therefore advanced the actual game's fixed-step systems to 20 seconds, rendered the frame systems and inspected saved screenshots. Real-time hand-driven feel and audible playback were not checked (all agent runs stay muted). The handling/race assertions run headlessly. Final build and all 351 tests (33 files) pass. Local captures and telemetry are retained under ignored `node_modules/.cache/g2-browser/`.
