# Handling tuning targets

The feel targets are what `test/handling.test.ts` enforces. Each **test limit** has headroom over the **measured** value. If you change the feel on purpose, update the measurements here, adjust the test limits, and say so.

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

## What the main knobs do (`CAR` in `src/car/carConfig.ts`)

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

`test/aiRacing.test.ts` runs 3-lap all-AI races across five seeds (`1234`, `42`, `991122`, `7`, `2025`) on both the default 3 km loop and the 1.505 km flat test route (`?track=test`). The player autopilot (`skill >= 1`) keeps the reference behaviour so `?autopilot` tests remain comparable; rivals (`skill < 1`) use per-driver pace/character, side-by-side overtaking, wall-safe small mistakes, straight-line nitro and a per-driver seeded RNG.

| Route (3 laps, 5 seeds) | Metric | Measured (mean / range) | Test limit |
|---|---|---|---|
| Default loop (3 km) | Finish spread (1st–6th) | 9.09 s (7.02–10.32 s) | mean ≥ 5.5 s, min ≥ 4.5 s |
| Default loop (3 km) | Overtakes after lap 1 | 5.0 (3–8) | mean ≥ 3.5, min ≥ 2 |
| Default loop (3 km) | Wall-impact steps / stuck resets | 0 / 0 | 0 / 0 |
| Flat test route (1.505 km) | Finish spread (1st–6th) | 8.15 s (6.74–10.33 s) | mean ≥ 5.0 s, min ≥ 4.0 s |
| Flat test route (1.505 km) | Overtakes after lap 1 | 6.0 (1–13) | mean ≥ 3.5 |
| Flat test route (1.505 km) | Wall-touch steps / stuck resets | 0 / 0 | ≤ 5 / 0 |

| Knob | Effect |
|---|---|
| `topSpeedSpread` / `cornerSkillSpread` / `brakePointSpread` | Per-driver straight cap, share of `lateralGrip`, and braking-horizon scaling from `(1 - skill)`. |
| `traitJitter` | Seeded per-driver cornering/braking personality contrast so rivals differ beyond a single skill scalar. |
| `passLookAhead`, `passClearance`, `sideClearance` | Look-ahead distance to initiate a pass, passing-lane offset, and minimum centre-to-centre separation kept from cars alongside (`> 2 × CAR_HALF_WIDTH = 2.2 m`). |
| `passHysteresis`, `passHoldTime`, `laneChangeRate` | Room advantage and hold duration before switching passing sides, plus lateral tracking rate while overtaking. |
| `mistakeRate`, `mistakeStrength` | Average small mistakes per minute per rival (early brake, mid-corner lift, or wall-clamped wide line); `0` disables. |
| `nitroMinTank`, `nitroMinSpeed`, `nitroStraightAhead`, `nitroMaxCurvature`, `nitroClearAhead` | Conditions for rivals to fire nitro on clear straights and shut it off before corners or traffic. |

## History

- **Prototype → c7dbaf5:** turning felt GTA 4-heavy. Path response went from 0.63–0.86 s to 0.23–0.28 s, normal-turn slide from 11–15° to 3–4°, and settle from 0.52 s to 0.18 s. See [decision 0002](decisions/0002-arcade-grip-model.md).
