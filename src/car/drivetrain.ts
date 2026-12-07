// Cosmetic gearbox + RPM model, derived only from road speed and throttle. Node-safe. It never
// feeds back into physics: acceleration stays exactly what CarPhysics says it is.
import type { CarStats } from './carStats';
import { DRIVETRAIN } from './drivetrainConfig';

export interface DrivetrainState {
  /** 1-based. */
  gear: number;
  rpm: number;
  /** Sim seconds since the last shift. */
  sinceShift: number;
  initialised: boolean;
}

export function createDrivetrain(): DrivetrainState {
  return { gear: 1, rpm: DRIVETRAIN.idleRpm, sinceShift: Infinity, initialised: false };
}

export const gearCount = () => DRIVETRAIN.gearSpeedPerKrpm.length;

/** Engine rpm if the wheels are locked to the engine in `gear` at `speed` (m/s). Unclamped. */
export function wheelRpm(gear: number, speed: number): number {
  return (Math.max(0, speed) / DRIVETRAIN.gearSpeedPerKrpm[gear - 1]) * 1000;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Upshift threshold: lifting off the throttle shifts up early. */
export function upshiftRpm(throttle: number): number {
  const t = clamp01(throttle);
  return DRIVETRAIN.shiftUpLiftRpm + (DRIVETRAIN.shiftUpRpm - DRIVETRAIN.shiftUpLiftRpm) * t;
}

/** Downshift threshold: on the throttle it kicks down sooner. */
export function downshiftRpm(throttle: number): number {
  const t = clamp01(throttle);
  return DRIVETRAIN.shiftDownLiftRpm + (DRIVETRAIN.shiftDownRpm - DRIVETRAIN.shiftDownLiftRpm) * t;
}

/** The rpm shown for the current gear, speed and throttle, always within [idle, redline]. */
export function displayRpm(gear: number, speed: number, throttle: number): number {
  let rpm = wheelRpm(gear, speed);
  if (gear === 1) {
    // Standing start: the clutch slips and the engine revs with the throttle.
    const launch =
      DRIVETRAIN.idleRpm +
      clamp01(throttle) * (DRIVETRAIN.launchRpm - DRIVETRAIN.idleRpm) * clamp01(1 - speed / DRIVETRAIN.launchSpeed);
    rpm = Math.max(rpm, launch);
  }
  return Math.min(DRIVETRAIN.redlineRpm, Math.max(DRIVETRAIN.idleRpm, rpm));
}

/**
 * Advance the gearbox by one fixed step. Returns +1 for an upshift, -1 for a downshift, else 0.
 * One shift at most per `minShiftTime`, so a hard stop cascades down one gear at a time.
 */
export function stepDrivetrain(s: DrivetrainState, speed: number, throttle: number, dt: number): -1 | 0 | 1 {
  const top = gearCount();
  if (!s.initialised) {
    // Spawned at speed (or reset mid-race): start in the gear that fits, without a shift event.
    s.initialised = true;
    let g = 1;
    while (g < top && wheelRpm(g, speed) > upshiftRpm(1)) g++;
    s.gear = g;
  }
  s.sinceShift += dt;

  let shift: -1 | 0 | 1 = 0;
  if (s.sinceShift >= DRIVETRAIN.minShiftTime) {
    const rpm = wheelRpm(s.gear, speed);
    if (s.gear < top && rpm > upshiftRpm(throttle)) shift = 1;
    else if (s.gear > 1 && rpm < downshiftRpm(throttle)) shift = -1;
  }
  if (shift) {
    s.gear += shift;
    s.sinceShift = 0;
  }
  s.rpm = displayRpm(s.gear, speed, throttle);
  return shift;
}

/** Convert road speed to the authored presentation scale using the player's live stats. */
export function presentationSpeed(speed: number, playerStats: CarStats): number {
  return speed * (DRIVETRAIN.referenceMaxSpeed / playerStats.maxSpeed);
}
