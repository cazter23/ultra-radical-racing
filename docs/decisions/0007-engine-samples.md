# 0007: Recorded engine loops, crossfaded by rpm

- **Status:** accepted. Partly supersedes [0006](0006-procedural-audio.md), for the engine layer only. Since [0008](0008-electric-motor-voice.md) the loops are no longer the default voice: the electric motor is, and E cycles to the loops.
- **Date:** 2026-12-06

## Context

The synthesised engine from 0006 (two detuned saws, a triangle sub, distortion and a resonant lowpass swept by throttle) sounded like a synth, not an engine. It had chorus wobble, a wah-like sweep and perfectly regular cycles. The user disliked it. The other layers (wind, screech, whooshes, crunches, nitro) were fine. 0006 itself named this as the trigger to switch: "move to sampled, rpm-crossfaded loops, keeping `audioCurves.ts` and the event wiring".

## Decision

- **The engine layer plays recorded loops.** Everything else stays procedural, as in 0006.
- **Licence:** only CC0 or public domain, because the repo is public and the files get redistributed. Each file is listed in `public/audio/engine/CREDITS.md` with its source, author, licence and edits.
- **Source:** Chippy569's "The Dyno Sessions: 190E" on Freesound, CC0. It's one engine (a Mercedes 190E 2.3-16V, inline four) on a dyno, with one mic behind the exhaust. It gives full-load and zero-load takes at two usable rpm points (~2500 and ~6250, measured from the firing frequency). This was the only coherent CC0 set of steady-rpm engine takes found. No CC0 six-cylinder or V8 set turned up.
- **Format:** 16-bit mono 48 kHz WAV, 0.6–1.0 s seamless loops, about 310 KB for all four. Not MP3, whose encoder padding breaks loops. Assets live in `public/audio/` and are fetched at runtime, not bundled.
- **Playback:**
  - One looping `AudioBufferSourceNode` per loop, each with its own gain, started once and left running. No nodes are created per frame.
  - Within a set, the two loops either side of the rpm get equal-power weights (`cos`/`sin`), faded in log rpm over the middle `sampleCrossfade` share of the gap.
  - Each loop's `playbackRate` is `rpm / loopRpm`, clamped to `[1 − sampleMaxPitchDown, 1 + sampleMaxPitchUp]`.
  - The on-load and off-load sets are blended with equal power by the smoothed throttle.
  - The gear-shift dip, downshift blip, rpm smoothing and the engine volume slider apply as before.
- **The maths is pure and Node-safe** (`audio/engineMix.ts`), and the manifest is data (`audio/engineSamples.ts`). Tests pin both.
- **Fallback:** the loops are fetched and decoded when the `AudioContext` is created (first key press). Until then, or if loading fails, a plain synth placeholder plays: one saw and a sub through a fixed lowpass, with the detune chorus and the sweep removed. A failure logs one console warning. E switches between the two engines for A/B.

## Consequences

- **The gap between the two rpm points is wide.** A ratio of about 2.5 means each loop is pitched up to +80% or down to −45% (the `sampleMaxPitchUp/Down` defaults) before the crossfade hands over. That's a lot more than the ±30% that usually keeps loops natural. The default `sampleCrossfade` of 0.35 fades over the middle of the gap (about 3,300–4,700 rpm), where neither loop is clamped while it still carries much weight; a clamped loop holding its pitch would sound like the revs stalling. If mid-range sounds stretched, the fix is more recordings, not more tuning. A ~4000 rpm loop would split the gap.
- **No idle recording.** Below ~2500 rpm (mostly idle, launches and 1st gear; from 2nd gear up the gearbox downshifts at 2,800–3,800 rpm) the low loop is slowed to at most −45%, so idle sounds like ~1400 rpm.
- **It's a four-cylinder,** so it rasps rather than rumbles. It's a different character from a V8, but a real one.
- Adding or replacing loops means editing `engineSamples.ts` and `CREDITS.md`, and running `scripts/prepare-engine-loops.mjs` on the raw files. The manifest test catches a missing file or credit.
- Rival or traffic engines can reuse the same decoded buffers with their own source nodes, which is cheaper than one synth voice per car.

## What would make us revisit

- A CC0 multi-rpm set with an idle and 4–5 rpm points, ideally six-cylinder or V8, or our own recordings.
- Players finding the mid-range pitch stretch or the four-cylinder character wrong for the game.
