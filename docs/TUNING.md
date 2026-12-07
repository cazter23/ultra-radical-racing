# Handling tuning targets

The feel targets are what `test/handling.test.ts` enforces. Each **test limit** has headroom over the **measured** value. If you change the feel on purpose, update the measurements here, adjust the test limits, and say so.

## Ground controller

| CAR setting | Default | Effect |
| --- | ---: | --- |
| `gravity` | 16 m/s² | Downward acceleration during flight. Also enters the ballistic look-ahead. |
| `crestStick` | 4 m/s² | Additional downward acceleration in the launch prediction. Higher values keep cars on tighter crests. |
| `coyoteTime` | 0.05 s | Six consecutive unsupported steps at 120 Hz before `airborne` is set. Touchdown clears it immediately. |

All three are inert for driving on the two flat routes. The Car tuning folder exposes gravity and crest stick. With these defaults the radius-20 m crest in decision 0011 stays grounded at 15 m/s and launches for 111 unsupported steps at 40 m/s. An abrupt two-plane join has a different threshold. Its 15 m/s look-ahead spans 0.75 m, where the two tangents can separate by 0.15 m against a 0.03 m launch allowance. The measured 15 and 40 m/s flights on that join last 40 and 114 steps.

## How it's measured

`test/harness.ts` puts a `CarPhysics` in its own Rapier world on an open copy of the track (walls pushed away, no wall colliders) at a held speed, then applies keyboard-style full right lock.

- **Path response:** time until the *direction of travel* (not the nose) reaches 90% of its final turn rate. This is what "weighty" feels like.
- **Steady slide:** the angle between the nose and the direction of travel in a normal turn (no Shift).
- **Settle:** time after releasing steering until the path's turn rate drops below 10%.
- **Tap:** total heading change from a 100 ms key tap. This guards against twitchiness.

## Current values (commit c7dbaf5)

| Metric | 120 km/h | 200 km/h | 250 km/h | Test limit |
|---|---|---|---|---|
| Path response (90%) | 0.23 s | 0.25 s | 0.28 s | ≤ 0.35 s |
| Steady slide, normal turn | 4.4° | 3.5° | 3.0° | ≤ 6° |
| Settle after release | 0.18 s | 0.18 s | 0.18 s | ≤ 0.3 s |
| 100 ms tap heading change | 8.4° | 6.6° | 5.4° | ≤ 10° |
| Full-lock circle | 17 m | 34 m | 49 m | ≥ 28 m @200, ≥ 40 m @250 |
| Counts as drift or fills nitro | no | no | no | never |

**Shift drift at 200 km/h** (Shift + right for 0.8 s, keep steering to 1.4 s, then let go):

| Metric | Measured | Test limit |
|---|---|---|
| Slip at 0.8 s | 34° | ≥ 25° |
| Speed at 1.4 s | 185 km/h | ≥ 170 km/h |
| Nitro gained | 0.26 | ≥ 0.15 |
| Straight after release | 0.30 s | ≤ 0.6 s |
| Max slip | ≤ cap (35°) | never above `maxSlip` |

**AI** (90 s headless race, 6 AI cars, seeded randomness): about 1.8 laps each, minimum 204–211 km/h after the start, with zero wall hits and zero stuck resets. Test limits are ≥ 1.6 laps, ≥ 170 km/h, 0 walls and 0 resets.

## What the main knobs do (per-car stats in `src/car/cars.ts`)

| Knob | Effect |
|---|---|
| `steerResponse` / `steerReturn` | How fast the steering ramps in and recentres. Lower values feel heavier. |
| `yawResponse` | How fast rotation follows steering. Lower values feel laggy. |
| `grip` | How fast the direction of travel snaps to the nose. Lower values crab and slide. |
| `steerRateLow` / `steerRateHigh` | Turn rate at low speed and top speed. This is the right knob for wide or tight turns, not the lags. |
| `handbrakeGrip`, `driftSteerBoost`, `maxSlip` | Shift drift: how loose it gets, extra rotation, and the angle cap (prevents spins). |
| `driftHoldGrip` | How long a drift holds after Shift is released. |
| `bodyRoll`, `bodyRollMax` | Visual lean only. |

## AI racing (`AI` in `src/ai/aiConfig.ts`)

`test/aiRacing.test.ts` runs 2-lap all-AI races across three canonical seeds (`1234`, `42`, `991122`) on both the default 3 km loop and the 1.505 km flat test route (`?track=test`) to keep the full test suite around ~5 s. The player autopilot (`skill >= 1`) keeps the reference behaviour so `?autopilot` tests remain comparable; **overtakes and car-to-car contacts below exclude the player slot and measure rivals only**. On 3-lap races over five seeds (`1234`, `42`, `991122`, `7`, `2024`), after the squeezed-side and tight-corner chord-cut fixes: rival-only overtakes after lap 1 are 3–10 (mean 5.0, default) and 2–9 (mean 6.2, test), rival-only contact steps are 0 on every seed on both routes, finish spread is 4.27–9.79 s (default) and 7.32–9.21 s (test), with zero rapid side flips, wall impacts/touches, post-nitro braking or stuck resets.

| Route (2 laps, 3 seeds) | Metric (rivals only where noted) | Measured (mean / range) | Test limit |
|---|---|---|---|
| Default loop (3 km) | Finish spread (1st–6th) | 3.56 s (2.70–4.81 s) | mean ≥ 3.0 s, min ≥ 2.5 s |
| Default loop (3 km) | Rival-only overtakes after lap 1 | 4.7 (3–8) | mean ≥ 3.5, min ≥ 2 |
| Default loop (3 km) | Rival-only contact steps | 0.0 (0–0) | ≤ 10 per race |
| Default loop (3 km) | Unforced early side switches / straight post-boost brake steps | 0 / 0 | 0 / 0 |
| Default loop (3 km) | Wall-impact steps / stuck resets | 0 / 0 | 0 / 0 |
| Flat test route (1.505 km) | Finish spread (1st–6th) | 5.00 s (4.45–5.51 s) | mean ≥ 4.0 s, min ≥ 3.5 s |
| Flat test route (1.505 km) | Rival-only overtakes after lap 1 | 4.3 (2–8) | mean ≥ 2.5, min ≥ 2 |
| Flat test route (1.505 km) | Rival-only contact steps | 0.0 (0–0) | mean ≤ 3, max ≤ 8 |
| Flat test route (1.505 km) | Unforced early side switches / straight post-boost brake steps | 0 / 0 | 0 / 0 |
| Flat test route (1.505 km) | Wall-touch steps / stuck resets | 0 / 0 | ≤ 5 / 0 |

| Knob | Effect |
|---|---|
| `wallMargin`, `tightCornerCurv`, `tightCornerGain`, `tightCornerMarginMax`, `tightCornerChordComp` | Road-edge buffer, extra inside-wall margin on tight bends (hairpins) to offset pure-pursuit chord cutting, and fraction of that margin subtracted from neighbour lateral offsets so passing and side-by-side separation stay accurate in tight corners. |
| `topSpeedBase`, `topSpeedSpread`, `speedJitter` | Straight-line cap anchored near drag-limited top speed, scaled by skill and traded against cornering via driver archetype. |
| `cornerSkillSpread`, `brakePointSpread`, `traitJitter` | Share of `lateralGrip`, braking-horizon scaling, and seeded corner/brake personality contrast. |
| `passLookAhead`, `passRoomAhead`, `passClearance`, `passMinGap` | Look-ahead for blockers and tapers, passing-lane offset, and minimum clearance before a committed side counts as closed. |
| `sideClearance`, `sideHysteresis`, `alongsideBehind`, `alongsideAhead` | Side-by-side separation (`> 2 × CAR_HALF_WIDTH = 2.2 m`), neighbour-side hysteresis, and longitudinal alongside window. |
| `passCrossGap` | Closer than this to a blocker, a rival never commits to the blocker's far side, so it can't cut across the blocker's line. |
| `passHysteresis`, `passHoldTime`, `passReopenDelay`, `laneChangeRate`, `followGap`, `yieldRange` | Passing-side switch damping, the wait after a committed side closes before picking any side again, lateral tracking rate, and gap-proportional following when unable to pass or squeezed. |
| `brakeMargin`, `yieldBrakeMargin`, `brakeRamp` | Brake onset thresholds (corners vs traffic yielding); straight-line speeds above cap lift and coast instead of braking. |
| `mistakeRate`, `mistakeStrength`, `wideLineMaxCurv`, `wideLineWallBuffer`, `wideLineOffset` | Frequency, magnitude and wall-safety clamps for small rival mistakes (`0` disables). |
| `nitroMinTank`, `nitroMinSpeed`, `nitroStraightAhead`, `nitroMaxCurvature`, `nitroClearAhead`, `nitroBurstMax`, `nitroCooldown` | Straight-line nitro conditions, burst cap and cooldown so rivals spread boosts across laps without overriding traffic/corner braking. |

## Elevation handling (E5)

All flat steering, grip, drift, acceleration and drag values remain unchanged. These mutable knobs have sliders in the existing Car, Nitro and Input / Gamepad folders:

| Knob | Default | Effect |
|---|---|---|
| `CAR.gradeFactor` | 1 | Gravity along the nose on a slope; 0 disables grade exactly. No creep below 0.5 m/s, without throttle, on grades below 15%. |
| `CAR.airYawRate` | 1.2 rad/s | Full-steer nose rotation in flight, clamped to +/-`CAR.maxSlip` about horizontal velocity. No grip, throttle, braking or drag. |
| `CAR.coyoteTime` | 0.05 s | Six unsupported steps before air handling and takeoff event. Gravity starts immediately. |
| `CAR.landingMinAir` | 0.15 s | Minimum completed flight for landing feedback; impacts >= 3 m/s also qualify. |
| `NITRO.carNearMissMaxDy` | 2.5 m | Maximum vertical centre separation for a car near-miss. |
| `INPUT.rumbleLanding` | 0.9 | Landing rumble peak; scales linearly with normal impact up to 18 m/s. Works with FX off. |

Measured at 120 Hz on the elevation fixture: the 40 m/s crest launches at x=89.320 m, stays unsupported for **111 steps (0.925 s)**, and touches down at x=126.321 m with **6.766 m/s** normal impact (targets 111 +/-3, x=122-130 m, 6.7 +/-0.5 m/s). At 15 m/s it never leaves the ground. A 20 m drop gives **25.333 m/s** impact versus analytic 25.298 m/s (within one gravity step, 0.133 m/s). Coasting up 7% at 30 m/s adds **1.1173 m/s^2** deceleration versus flat (target 1.12 +/-0.06); `gradeFactor=0` is exact. An unflagged R=20 crest stays grounded under the specified AI cap with both reference and rival drivers.

Six seeded cars complete two laps in 92.15 s, each jumping twice, with zero wall impacts, resets or launches outside the jump range. The muted Chrome game check also completes two laps for all six cars, with 12 takeoffs and 12 landings, all in the designed jump, no wall hits or resets. E6 owns slope pitch/roll, camera changes and speed-line height.

## Per-car G2 targets

`test/carStats.test.ts` uses the same handling harness with each registry template. These are temporary test cars, not a decided roster or class scheme. Default handling assertions remain unchanged. Full-throttle top speed is measured after 60 s without nitro; it is below `maxSpeed` because the existing thrust roll-off and drag stay active. Each measured speed must also match the discrete model's equilibrium within 0.0001 m/s.

| Car | `maxSpeed` / accel / grip | Measured no-boost top | 0-100 km/h | Radius at 120 km/h | Targets |
|---|---|---|---|---|---|
| `test-quick` | 62 m/s / 42 m/s^2 / 22 | 204.29 km/h | 0.75 s | 16.03 m | Top 200-210 km/h and below default; 0-100 <0.85 s and quicker than default; radius 13-17 m and tighter than default |
| `test-fast` | 80 m/s / 28 m/s^2 / 19 | 242.79 km/h | 1.12 s | 18.62 m | Top 240-245 km/h and above default; 0-100 1.05-1.20 s and slower than default; radius 18-22 m and wider than default |

Both retain normal-turn response <=0.35 s, settle <=0.3 s, slip <=6 degrees and no normal-turn drift. Shift drift stays under each car's slip cap (+1 degree numerical headroom), keeps speed >100 km/h and settles below 3 degrees after release. Wall tests verify the car's own bounce and tangential scrub numerically. A seeded mixed six-car field (`1234`, two laps, legacy loop) finishes all entrants in 117.3 s with zero stuck resets; peak speeds stay within each car's boosted cap. Traffic's existing suite remains unchanged in behaviour, and an additional inversion check supplies distinct civilian stats. Live tuning isolation includes two instances of the same definition and restart.

## History

- **Prototype → c7dbaf5:** turning felt GTA 4-heavy. Path response went from 0.63–0.86 s to 0.23–0.28 s, normal-turn slide from 11–15° to 3–4°, and settle from 0.52 s to 0.18 s. See [decision 0002](decisions/0002-arcade-grip-model.md).
