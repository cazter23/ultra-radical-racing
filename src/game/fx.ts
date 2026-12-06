// The phase 1 A/B switch. F flips it. Node-safe.
// When `enabled` is false, every phase 1 effect (speed shake, acceleration lag, kicks, speed lines,
// audio) does nothing at all. Systems read it where they use it.

export const FX = { enabled: true };
