# 0002: Arcade grip model

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Two problems came out of playtesting:
- The first model decayed lateral velocity. In a Shift drift it spun the car out, dropping it from 199 to 36 km/h in about a second.
- After that was fixed, turning still felt **heavy, like GTA 4**. Three lags were stacked (input ramp → yaw ramp → velocity following the nose), and normal turns slid 11–15° because grip was low and an auto-slide kicked in at full keyboard lock above about 175 km/h. Normal turns also counted as drifts and filled nitro.

## Decision

- **Grip rotates the velocity direction toward the nose** (an exponential decay of the slip angle), instead of removing lateral velocity. Speed survives slides.
- **Slip is capped** at `maxSlip` (~35°), so a drift can never become a spin.
- **Sliding only starts from the handbrake (Shift).** There is no automatic slide from steering input, because keyboard steering is always at full lock.
- **Normal turns stay planted:** high `grip` (22) and fast `steerResponse` / `steerReturn` / `yawResponse`.
- **Drift steering boost applies only beyond `driftSlipAngle`**, so cornering doesn't feed back into itself or fill nitro.
- **`driftHoldGrip`** blends grip back in as slip shrinks, so releasing Shift eases out of a drift instead of snapping straight.
- **Turn width is controlled by `steerRateLow` / `steerRateHigh`, never by adding lag.**

## Consequences

- Feel targets are measurable and guarded by `test/handling.test.ts` (numbers in [TUNING.md](../TUNING.md)).
- Analog (gamepad) steering would work with the same model. If an auto-slide is ever wanted, it should key off analog input or a dedicated control, not keyboard full lock.
- The Rapier port (phase 2) must reproduce this behaviour by applying it as forces or velocity corrections on the body.
