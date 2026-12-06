// The recorded engine loops: which file, at what rpm, on or off load. Node-safe data (tests read it).
// Files live in public/audio/engine/ (served at audio/engine/); sources and licences are in
// public/audio/engine/CREDITS.md. Built from the raw recordings by scripts/prepare-engine-loops.mjs.
//
// All four are one engine (Mercedes-Benz 190E 2.3-16V, inline four) on a dyno, one mic behind the
// exhaust. The rpm values are measured, not the recordist's labels ("2500" and "6500"): the strongest
// spectral line of an inline-four four-stroke is its firing frequency, rpm / 60 × 4 / 2 = rpm / 30,
// and its sub-harmonics at rpm / 120 (one engine cycle) line up with it in every clip.

export interface EngineSample {
  /** File name under public/audio/engine/. */
  file: string;
  /** Engine rpm the loop was recorded at (measured). Playback rate = rpm / this. */
  rpm: number;
}

export const ENGINE_SAMPLE_DIR = 'audio/engine/';

/** Recorded under full load (throttle open). Sorted by rpm. */
export const ENGINE_SAMPLES_ON: readonly EngineSample[] = [
  { file: 'on_low.wav', rpm: 2550 }, // firing 85.0 Hz
  { file: 'on_high.wav', rpm: 6210 }, // firing 207 Hz
];

/** Recorded at zero load (in neutral, throttle lifted). Sorted by rpm. */
export const ENGINE_SAMPLES_OFF: readonly EngineSample[] = [
  { file: 'off_low.wav', rpm: 2430 }, // firing 81.0 Hz
  { file: 'off_high.wav', rpm: 6290 }, // firing 209.7 Hz
];

export type EngineSampleStatus = 'idle' | 'loading' | 'ready' | 'failed';

/** Loading state of the sample engine, for the HUD. Written by AudioEngine. */
export const ENGINE_SAMPLE_STATE: { status: EngineSampleStatus } = { status: 'idle' };
