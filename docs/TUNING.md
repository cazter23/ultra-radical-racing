# Handling tuning targets

The feel targets are what `test/handling.test.ts` enforces. Each **test limit** has headroom over the **measured** value. If you change the feel on purpose, update the measurements here, adjust the test limits, and say so.

## Ground controller

| CAR setting | Default | Effect |
| --- | ---: | --- |
| `gravity` | 16 m/s² | Downward acceleration during flight. Also enters the ballistic look-ahead. |
| `fallGravityMultiplier` | 1.2 | Multiplies gravity once vertical velocity is non-positive; descent uses 19.2 m/s². Launch prediction and rising gravity stay unchanged. |
| `crestStick` | 4 m/s² | Additional downward acceleration in the launch prediction. Higher values keep cars on tighter crests. |
| `coyoteTime` | 0.05 s | Six consecutive unsupported steps at 120 Hz before `airborne` is set. Touchdown clears it immediately. |

These controls are inert for driving on the two flat routes. The Car tuning folder exposes gravity, fall multiplier and crest stick. The radius-20 m crest in decision 0011 stays grounded at 15 m/s and launches for about 100 unsupported steps at 40 m/s with `fallGravityMultiplier = 1.2` (111 steps when the multiplier is 1). The abrupt two-plane join's 40 m/s flight now lasts about 103 steps (previously 114); timing assertions retain their original ±3-step tolerance. Launch locations remain identical. A 20 m drop uses `sqrt(2 × 19.2 × 20)`, about 27.7 m/s, within one 120 Hz gravity step. These are intentional descent targets, not relaxed safety limits.

## How it's measured

`test/harness.ts` puts a `CarPhysics` in its own Rapier world on an open copy of the track (walls pushed away, no wall colliders) at a held speed, then applies keyboard-style full right lock.

- **Path response:** time until the *direction of travel* (not the nose) reaches 90% of its final turn rate. This is what "weighty" feels like.
- **Steady slide:** the angle between the nose and the direction of travel in a normal turn (no Shift).
- **Settle:** time after releasing steering until the path's turn rate drops below 10%.
- **Tap:** total heading change from a 100 ms key tap. This guards against twitchiness.

## Current values (sharp drift and firmer descent)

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
| Slip at 0.8 s | 34.20° | ≥ 25° |
| Speed at 1.4 s | 183.70 km/h | ≥ 170 km/h |
| Nitro gained | 0.255 | ≥ 0.15 |
| Straight after release | 0.275 s | ≤ 0.4 s |
| Max slip | ≤ cap (35°) | never above `maxSlip` |

Deliberate handbrake drifts use quicker input response (28/s), return/countersteer response (40/s) and yaw response (42/s). `driftInputActive` retains these through recovery until slip falls below the drift threshold; flight and every reset/reuse path clear it. Ordinary steering and collision-induced slides retain their original response. Handbrake grip is 1.5 (previously 1.1) and drag is 0.16 (previously 0.12), giving more tyre bite and a little more speed scrub. Drift hold grip remains 4 and the full ~35° safety cap remains available; there is no progressive yaw resistance. At 200 km/h, yaw after 0.1 s rises from 1.429 to 1.738 rad/s, path rotation after 0.2 s from 0.218 to 0.361 rad/s, and countersteer yaw reversal takes 0.033 s instead of 0.050 s. Tests compare both directions at 120/200/250 km/h against original settings and retain spin/speed/normal-turn safeguards.

Flat handbrake/drift golden hashes are intentionally regenerated; ordinary hold/tap, wall-impact, continuous scrape and both flat AI race traces remain exact. DDA calibration is regenerated for the new car stats and descent; the stock reference totals about 44.05 s.

The descent pass exposed a post-finish elevation traffic queue being counted as a stuck car. All AI profiles now accumulate the existing three-second recovery timer only while applying throttle without braking. Deliberate traffic stops clear the timer; an immobilized car still trying to accelerate retains recovery. The seeded elevation traffic test and stop/resume cases cover both behaviors.

### Jump and landing presentation

`CAR.airPitchFollow = 0.8` (previously 0.5), with the existing ±0.35 rad clamp. Stronger falling gravity shortens a controlled 75 m/s Shinkai jump from 1.50 to 1.36 s (about 110 to 100 m travel); launch geometry and horizontal touchdown velocity are unchanged. The existing `landing` event excites a cosmetic chassis spring relative to stationary wheel pivots: frequency 22 rad/s, damping ratio 0.8, impulse scale 0.35, maximum impulse 4 m/s, minimum impact 3 m/s, compression limited to 0.10 m and rebound to 0.025 m. Exact damped-oscillator integration keeps common-time samples consistent at 30/60/144 FPS; a normal impact settles within 0.5 s. Existing camera shake is retained. Landing feedback remains active with F off, matching existing impact feedback. Takeoff, placement, restart and disposal clear state or event subscriptions. All values are live under Car / Landing suspension.

**AI** (90 s headless race, 6 AI cars, seeded randomness): about 1.8 laps each, minimum 204–211 km/h after the start, with zero wall hits and zero stuck resets. Test limits are ≥ 1.6 laps, ≥ 170 km/h, 0 walls and 0 resets.

## What the main knobs do (per-car stats in `src/car/cars.ts`)

| Knob | Effect |
|---|---|
| `steerResponse` / `steerReturn` | How fast the steering ramps in and recentres. Lower values feel heavier. |
| `yawResponse` | How fast rotation follows steering. Lower values feel laggy. |
| `driftSteerResponse` / `driftSteerReturn` / `driftYawResponse` | Faster controls during deliberate handbrake slides and recovery; leave normal steering and crash-slide recovery unchanged. |
| `grip` | How fast the direction of travel snaps to the nose. Lower values crab and slide. |
| `steerRateLow` / `steerRateHigh` | Turn rate at low speed and top speed. This is the right knob for wide or tight turns, not the lags. |
| `handbrakeGrip`, `driftSteerBoost`, `maxSlip` | Shift drift: how loose it gets, extra rotation, and the angle cap (prevents spins). |
| `driftHoldGrip` | How long a drift holds after Shift is released. |
| `bodyRoll`, `bodyRollMax` | Visual lean only. |

## AI racing (`AI` in `src/ai/aiConfig.ts`)

Shinkai opts into `COMPETITIVE_AI` for stronger sustained rival planning (target: leading settled laps around 44-46 s), distance-aware braking, braking-runway-aware nitro and attack/defence bursts. Pursuit builds/fades over `pursuitResponseTime` as the confirmed gap to the next unfinished racer grows from `pursuitStartGap` to `pursuitFullGap`; it reduces deliberate mistake frequency and boost cooldown, without adding speed, grip or fuel. Nitro cooldown counts every driving step, including braking. Physical car stats, player nitro and reference autopilot remain unchanged. Tune it under AI / Competitive rivals; shared braking margins and `yieldTieDistance` are in the AI folder. The historical flat-route measurements below describe the standard profile.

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
| `CAR.airYawRate` | 1.2 rad/s | Full-steer nose rotation in flight, clamped to +/-`car.stats.maxSlip` about horizontal velocity. No grip, throttle, braking or drag. |
| `CAR.coyoteTime` | 0.05 s | Six unsupported steps before air handling and takeoff event. Gravity starts immediately. |
| `CAR.landingMinAir` | 0.15 s | Minimum completed flight for landing feedback; impacts >= 3 m/s also qualify. |
| `NITRO.carNearMissMaxDy` | 2.5 m | Maximum vertical centre separation for a car near-miss. |
| `INPUT.rumbleLanding` | 0.9 | Landing rumble peak; scales linearly with normal impact up to 18 m/s. Works with FX off. |

At 120 Hz on the elevation fixture, the 40 m/s crest test expects 100 ±3 unsupported steps (about 0.833 s), launch between x=88–90 m and touchdown between x=122–130 m with 6.7 ±0.5 m/s impact. At 15 m/s the car stays grounded. A 20 m drop lands at about **27.7 m/s**, matching `sqrt(2 × 19.2 × 20)` within one gravity step. Coasting up 7% at 30 m/s adds **1.1173 m/s²** deceleration versus flat (test target 1.12 ±0.06); `gradeFactor = 0` is exact. An unflagged R=20 crest stays grounded under the specified AI cap with both reference and rival drivers.

Six seeded cars complete two laps in 92.15 s, each jumping twice, with zero wall impacts, resets or launches outside the jump range. The muted Chrome game check also completes two laps for all six cars, with 12 takeoffs and 12 landings, all in the designed jump, no wall hits or resets. E6 owns slope pitch/roll, camera changes and speed-line height.

## Per-car G2 targets

`test/carStats.test.ts` runs each street car through the same handling harness. Full-throttle top speed is measured after 60 s without nitro, including thrust roll-off and drag. The variant speeds must match the discrete model's equilibrium within 0.0001 m/s. Drift slip is the peak absolute slip angle in a 200 km/h handbrake turn.

| Car | `maxSpeed` / accel / grip | No-boost top | 0–100 km/h | Radius at 120 km/h | Peak drift slip | Targets |
|---|---|---|---|---|---|---|
| Shinkai RS | 70 m/s / 34 m/s² / 22 | 222.76 km/h | 0.92 s | 17.11 m | 34.37° | Balanced reference in `test/handling.test.ts` |
| Breaker GT | 71.2 m/s / 41.5 m/s² / 19 | 231.27 km/h | 0.74 s | 15.75 m | 38.36° | Top 230–233 km/h, 0–100 under 0.85 s, radius 13–17 m, more drift slip than Shinkai RS |
| Vector S | 78.6 m/s / 37 m/s² / 23 | 250.47 km/h | 0.83 s | 17.98 m | 28.66° | Top 248–252 km/h, 0–100 in 0.70–0.90 s, radius 16–20 m, drift slip above 25° but below Shinkai RS |
| Kanjo R | 66 m/s / 37.5 m/s² / 25 | test bound 212–215 km/h | test bound 0.65–0.90 s | test bound 12–16 m | cap 32.1° | `test/carStats.test.ts` checks response/settle/normal slip, drift cap, wall response and mixed-field completion |
| Strada EVO | 74 m/s / 43.5 m/s² / 24.5 | test bound 240–243 km/h | test bound 0.55–0.80 s | test bound 13–17 m | cap 35.5° | Same per-car response, drift, wall and mixed-field checks |
| Solstice LM | 79 m/s / 40.5 m/s² / 25.5 | test bound 253–256 km/h | test bound 0.60–0.85 s | test bound 13–17 m | cap 30.9° | Same per-car response, drift, wall and mixed-field checks |

No-boost top speed is ordered by class with at least 5 km/h between classes: Street (Kanjo R 213.8, Shinkai RS 222.8) < Tuner (Breaker GT 231.3, Strada EVO 241.6) < Super (Vector S 250.5, Solstice LM 254.3). Every car is also checked for a 100 ms tap of at most 10° and a calm full-lock turn at 120 and 200 km/h, with no drift or nitro.

All six cars retain normal-turn response ≤0.35 s, settle ≤0.3 s, slip ≤6° and zero normal-turn drift. Shift drift stays within each car's slip cap plus 1° of numerical headroom, keeps speed above 100 km/h and settles below 3° after release. Wall tests verify per-car bounce and tangential scrub. A seeded mixed field (`1234`, two laps, legacy loop) checks that all six entrants finish without stuck resets and stay within their boosted caps. The tests also cover civilian pedal inversion, live tuning isolation and restart.

### Upgrade top-speed ceiling and ratings

A car holding speed over Shinkai Bay's unflagged shutoRamp crest launches from about **105.75 m/s** in every lane. The validator's 109.54 m/s figure assumes 24 m/s² launch acceleration. Engine and Turbo upgrades therefore ease the boosted cap (`maxSpeed × speedMult`) toward `UPGRADE_BOOST_CEILING = 103 m/s` above a 95 m/s knee (`customization.ts`), and never drop below the stock cap. Engine keeps its full no-boost cap gain, and nitro keeps at least ×1.1. Radical builds top out at 101–102.8 m/s boosted, down from 127.4 m/s on Solstice LM. At 120 Hz that is at most 0.86 m a step, inside `CAR_CCD_PREDICTION` (1 m). Solstice LM's stock `speedMult` drops 1.34 → 1.30 (105.86 → 102.7 m/s) so it also stays below the crest. `test/shinkaiRoster.test.ts` holds every stock and Radical build at its boosted cap over the crest in two lanes (no launch; 107 m/s does launch). It also races all six cars stock and Radical (zero resets or bad launches, every jump landed). Wall touches there are logged, not asserted, because competitive AI plans corners around the reference grip.

`carRatings` bars share one scale for every build:
- **Speed:** real no-boost top plus a quarter of the boosted cap.
- **Acceleration:** launch thrust plus nitro punch (`extraAccel / drainRate`), on a log scale, so every Turbo tier adds at least one bar.
- **Handling:** log scale, so every Tyre tier adds one bar.
- **Drift:** range widened to 0–0.42.

No stock car or all-Street build reaches 10.

### Drift nitro speed gate

Drift fill gates on horizontal road speed `> NITRO.driftFillMinSpeed` (20 m/s), not on speed along the nose. At 35° slip the nose carries only 82% of road speed, so the old 28 m/s nose gate earned nothing below 123 km/h in hairpins. The fill amount still scales with the nose component. Wall and car near-misses keep the 28 m/s nose gate. Flat parity is unchanged.

## Competitive AI pace and assistance

`COMPETITIVE_PACES` selects planning settings on competitive tracks: Easy uses an 82 corner budget (85 cap), Normal 110 (113 cap), and Hard 126 (129 cap); sustained-turn budgets are 76, 82 and 82. These are planning targets, not changes to physical grip. Bounded `CATCHUP` ramps over a 60–240 m gap with 4 s rise / 2 s fall; strength defaults to 0.35 (live 0–2). Its nominal 8% speed and 20% acceleration caps share DDA's final ±3% speed and ±6% acceleration budget.

`DDA` is race-local clean-sector pace adaptation for the supported manual default-car Shinkai setup. It uses a 2% deadband, full request at 8% pace difference, rises at 0.05/s and falls at 0.025/s, and adds at most 3 corner-planning points. It freezes increases within 60 m of the player and in the final quarter; impacts and unsupported setups suspend learning. Catch-up and DDA remain subject to grounded-straight, braking, jump, collision and nitro safety gates. Human fairness testing remains the acceptance check.

## History

- **Prototype → c7dbaf5:** turning felt GTA 4-heavy. Path response went from 0.63–0.86 s to 0.23–0.28 s, normal-turn slide from 11–15° to 3–4°, and settle from 0.52 s to 0.18 s. See [decision 0002](decisions/0002-arcade-grip-model.md).
