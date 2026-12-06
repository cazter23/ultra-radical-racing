// AI tuning. Objects are mutable so the lil-gui panel can tweak them live.

export const AI = {
  count: 5,
  lateralGrip: 42, // m/s² — how hard they'll corner
  lookAheadBase: 14,
  lookAheadPerSpeed: 0.5,
  steerGain: 2.6,
};
