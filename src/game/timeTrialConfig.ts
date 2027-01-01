// Time Trial simulation tuning. Mutable so dev tools/tests can tweak live; read at point of use.
// Node-safe: no DOM, no Three.js.

export const TIME_TRIAL = {
  /** Rolling flying-start lead-in behind `world.track.startS` (m), clamped for short tracks. */
  rollingLeadInMeters: 90,
  /** Initial rolling speed as a fraction of `car.phys.stats.maxSpeed`. */
  rollingSpeedRatio: 0.78,
  /** Nitro tank fraction assigned at rolling start and on every start/finish crossing. */
  lapStartNitro: 0.5,
  /** Number of equal-distance sectors per lap. */
  sectorCount: 3,
  /** Ghost sample recording frequency (Hz) used in Phase 2+. */
  ghostSampleHz: 20,
  /** Show Personal Best / session-best ghost during Time Trial. */
  ghostEnabled: true,
};
