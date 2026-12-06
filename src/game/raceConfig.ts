// Race rules tuning. Objects are mutable so the lil-gui panel can tweak them live; read values at
// the point of use.

export const RACE = {
  laps: 3,
  countdownSeconds: 3,
  /** Seconds after the player finishes before results are finalised (unfinished cars ranked by distance). */
  finishGraceSeconds: 15,
  /** AI speed multiplier used for finished cars cruising on a cool-down lap. */
  cooldownSpeedMul: 0.6,
};
