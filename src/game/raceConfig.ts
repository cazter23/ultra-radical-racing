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

export type SpeedUnit = 'kmh' | 'mph';
export type HudLayout = 'full' | 'minimal' | 'off';

/** Live race HUD preferences. Mutable; read at point of use in raceHud.ts. Node-safe. */
export const HUD = {
  speedUnit: 'kmh' as SpeedUnit,
  layout: 'full' as HudLayout,
  fpsCounter: false,
};
