# 0006: Procedural Web Audio instead of samples

- **Status:** accepted; partly superseded by [0007](0007-engine-samples.md) for the engine layer only (wind, screech, whoosh, crunch and nitro stay procedural)
- **Date:** 2026-12-05

## Context

Phase 1 needs engine, wind, tyre, whoosh, crunch and nitro sound so that 200+ km/h feels fast. The project has no audio assets, no licensed samples, and no sound designer. It also wants fast iteration: the feel is judged by playing, and every pitch and gain curve is meant to be a slider.

## Decision

- **Everything is synthesised with plain Web Audio**, with no audio files and no new dependency.
  - Engine: two detuned sawtooth oscillators and a triangle sub, through a waveshaper and a resonant lowpass, plus a bandpassed noise rasp.
  - Wind, tyre screech and the nitro roar: looped filtered noise (and a low saw for the roar).
  - Whoosh, crunch and nitro ignition: short-lived one-shot nodes built per event.
- **Engine sound is driven by a cosmetic gearbox** (`car/drivetrain.ts`) that derives gear and rpm only from speed and throttle. It never feeds back into physics.
- **The sound-design maths are pure Node-safe functions** (`audio/audioCurves.ts`), so tests pin the curves. The Web Audio graph (`AudioEngine.ts`) is browser-only and thin.
- **Player car only** for now. The `AudioContext` is created on the first key press or click.

## Why

- Procedural sound has no asset pipeline or licence question, and every parameter becomes a slider in the tuning panel.
- It reacts to continuous state (rpm, speed, slip) with no loop points or crossfading.
- The graph is small and cheap: persistent layers are built once and only have params nudged per frame.

## Consequences

- **It won't sound like a real car.** Oscillators plus filters give an aggressive synthetic tuner tone, not a recorded engine. That is acceptable for a neon arcade racer, but quality is a taste call that needs ears on it.
- Rival cars would need one engine voice each. That is affordable for a few oscillators, but not for dozens of traffic cars, so traffic audio would need a cheaper trick (shared pass-by sounds).
- Only the player car sounds right now.

## What would make us switch

- Playtesters consistently call the engine sound the weakest part of the game, and tuning the synthesis does not fix it.
- We need many simultaneous voices (traffic, spatial audio) and the procedural graph gets too expensive.
- We get proper recordings or a licensed pack. Then move to sampled, rpm-crossfaded loops, keeping `audioCurves.ts` and the event wiring, and replace only `AudioEngine.ts`.
