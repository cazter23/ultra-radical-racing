// Race rules tuning. Objects are mutable so the lil-gui panel can tweak them live; read values at
// the point of use.

export const RACE = {
  laps: 3,
  /** Progress interval for pass-time measurements (m), measured from the start line across all laps. */
  gapMarkerSpacing: 25,
  wrongWaySeconds: 1.5,
  wrongWayMinSpeed: 5,
  wrongWayClearSeconds: 0.5,
  countdownSeconds: 3,
  /** Seconds after the player finishes before results are finalised (unfinished cars ranked by distance). */
  finishGraceSeconds: 15,
  /** Seconds after the first human finishes in multiplayer before unfinished humans/AI are ranked by distance. */
  mpFinishGraceSeconds: 20,
  /** AI speed multiplier used for finished cars cruising on a cool-down lap. */
  cooldownSpeedMul: 0.6,
};

/** Ace duel rules (docs/TRACK_ACES_SPEC.md §4). Mutable and read at the point of use. */
export const ACE_DUEL = {
  /** Gap Battle arms once the leading car is this far past the start line, so launch jitter can't decide it. */
  armDistanceM: 150,
  /** Clean Line: wall impacts (m/s) below this scuff the paint but don't drain nitro. */
  wallImpactMin: 3,
  /** Used when an `AceDuelConfig` omits them. */
  defaultGapTargetM: 75,
  defaultWallNitroPenalty: 0.35,
};

export type SpeedUnit = 'kmh' | 'mph';
export type HudLayout = 'full' | 'minimal' | 'off';

/** Live race HUD preferences. Mutable; read at point of use in raceHud.ts. Node-safe. */
export const HUD = {
  speedUnit: 'kmh' as SpeedUnit,
  layout: 'full' as HudLayout,
  fpsCounter: false,
};
