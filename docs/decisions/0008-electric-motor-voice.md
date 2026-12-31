# 0008: Synthesised electric motor as the default engine voice

- **Status:** retired (2026-12-31). Both the synthesised electric motor and the synth placeholder were removed; [0007](0007-engine-samples.md)'s recorded petrol loops are now the sole engine voice.
- **Date:** 2026-12-06

## Context

The game is a neon future street racer. After hearing about the recorded petrol loops from 0007, the user asked for an electric car sound instead ("it's the future"), synthesised. The old petrol synth (0006) was disliked because it sounded like a synth pretending to be an engine: chorus wobble from detuned saws and a wah-like resonant filter sweep. An electric motor is naturally tonal, so synthesis suits it, as long as it avoids those two tells.

## Decision

- **The engine layer has three voices**, held in `AUDIO.engineVoice` and cycled with E: `electric` (the default), `samples` (0007's recorded loops) and `synth` (the plain petrol placeholder, also the stand-in while the loops load).
- **The electric voice follows road speed, not gearbox rpm.** An EV has one fixed gear, so the motor turns in proportion to speed. It ignores the cosmetic gearbox (`car/drivetrain.ts`): no shift dip, no downshift blip.
- **Modelled on a real electric sports car** (Taycan, Model S Plaid, Nevera), not a generic synth. All layers are persistent nodes built once, with only frequency and gain nudged per frame:
  - **Motor whine:** a clean sine proportional to speed, 0 at rest, ~780 Hz at 100 km/h and ~1.7 kHz at top speed, plus its octave. It follows torque: full on throttle, `evRegenLoad` (0.3) when lifted, which is the regen whine.
  - **Reduction-gear whine:** a sine at 0.625× the motor whine (non-integer, as on a real gearbox), heard driving and lifted. Its amplitude ripples at shaft rate, which is roughness at speed rather than a slow wobble.
  - **Inverter whistle:** a faint high tone that *falls* from 4.2 kHz as the car pulls away, as a switching sideband does. It's only there under throttle below ~70 km/h.
  - **Sport sound:** a low tone and its octave (36–210 Hz, tied to the motor pitch) through a fixed lowpass. It gives the weight that cars like the Taycan add with their optional sound, and mostly follows throttle.
  - **Tyre roar:** brown noise through a fixed low-mid band, rising with speed. With no engine, this is most of what a real EV sounds like at speed.
  - **Low-speed warning hum,** like a real EV's pedestrian alert: a sine and its fifth (exact 3:2, so no beating), full at a standstill and gone by ~30 km/h.
- **History:** the first version was a whine with integer harmonics faded in by throttle, a hum and the warning hum. The user said it "sounds more like a hair dryer": a buzzy fan-motor timbre, steady pitch and nothing grounding it under the wind's hiss. The version above replaced it the same day.
- **No detune and no filter sweeps** anywhere in the voice.
- **The maths is pure and Node-safe** (`audio/evCurves.ts`, tested in `test/evCurves.test.ts`). The tuning lives in `AUDIO.ev*`, with sliders for the main knobs.

## Consequences

- **The camera still kicks on gear shifts.** The `gearShift` events and the camera's upshift kick come from the cosmetic gearbox, which still runs. With the electric voice there's a kick and no shift sound. If that feels wrong, the camera kick could follow the engine voice. That's a camera change, left out of this one.
- The recorded petrol loops still download (about 310 KB) at the first key press, so E can switch to them straight away.
- Taste is the risk. A pure tone near 1 kHz can get piercing at speed. `evLevel`, `evWhineHzPerMps`, `evBodyGain` and `evRoadGain` are the first knobs to turn.
- Rival and traffic cars could use the same voice cheaply. It's a handful of oscillators per car, or a shared pass-by sound.

## What would make us revisit

- Players find the whine tiring over a long race. Options then: a lower pitch range, more power hum, or recorded EV loops.
- The game moves to petrol-era cars or a mix of both. Per-car voices would then follow the car.
