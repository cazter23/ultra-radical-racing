// Node-safe rival planning: speed targets and deterministic right of way, not car physics.
import type { RaceRoute } from '../track/route';
import type { CarStats } from '../car/carStats';
import { AI, COMPETITIVE_AI } from './aiConfig';

/** Long constant-radius turns cannot rely on the transient yaw available in a short bend. */
function planningAllowance(route: Pick<RaceRoute, 'curvatureAt'>, s: number, curvature: number,
  budget: number, sustainedBudget: number): number {
  if (sustainedBudget >= budget || Math.abs(curvature) < 1e-4) return budget;
  const extent = COMPETITIVE_AI.sustainedTurnAngle / Math.abs(curvature);
  let span = 6;
  for (let direction = -1; direction <= 1; direction += 2) {
    for (let distance = 3; distance <= extent; distance += 6) {
      if (Math.abs(route.curvatureAt(s + direction * distance) - curvature) > 1e-4) break;
      span += 6;
      if (span * Math.abs(curvature) >= COMPETITIVE_AI.sustainedTurnAngle) return sustainedBudget;
    }
  }
  return budget;
}

/** Carry speed until the distance to each upcoming bend requires braking. */
export function cornerApproachSpeed(
  route: Pick<RaceRoute, 'curvatureAt'>, s: number, horizon: number, speed: number, brake: number, lateralAccel: number,
  sustainedAccel = lateralAccel,
): number {
  const decel = brake * AI.brakeDecelFraction;
  const buffer = AI.brakeBuffer + speed * AI.brakeReactionTime;
  let target = Infinity;
  for (let ahead = 0; ahead <= horizon; ahead += 6) {
    const signed = route.curvatureAt(s + ahead);
    const curvature = Math.abs(signed);
    const allowance = planningAllowance(route, s + ahead, signed, lateralAccel, sustainedAccel);
    const distance = Math.max(0, ahead - buffer);
    const permitted = Math.sqrt(allowance / Math.max(curvature, 1e-4) + 2 * decel * distance);
    target = Math.min(target, permitted);
  }
  return target;
}

/** A clear leader goes first; near-level entrants use their stable world order to break ties. */
export function yieldsToRacer<T>(car: T, other: T, entrants: readonly T[], gap: number): boolean {
  if (gap > AI.yieldTieDistance) return true;
  if (gap < -AI.yieldTieDistance) return false;
  return entrants.indexOf(car) > entrants.indexOf(other);
}

/** Boost time left before reserving the distance to brake for every sampled bend. */
export function nitroRunwayTime(route: Pick<RaceRoute, 'curvatureAt'>, s: number, speed: number, stats: CarStats, lateralAccel: number,
  sustainedAccel = lateralAccel): number {
  const peakSpeed = stats.maxSpeed * stats.speedMult;
  const decel = Math.max(1, stats.brake * AI.brakeDecelFraction);
  const buffer = AI.brakeBuffer + peakSpeed * AI.brakeReactionTime;
  let seconds = COMPETITIVE_AI.nitroPlanAhead / peakSpeed;
  for (let ahead = 0; ahead <= COMPETITIVE_AI.nitroPlanAhead; ahead += 6) {
    const signed = route.curvatureAt(s + ahead);
    const curvature = Math.abs(signed);
    if (curvature <= AI.nitroMaxCurvature) continue;
    const cornerSpeedSq = planningAllowance(route, s + ahead, signed, lateralAccel, sustainedAccel) / curvature;
    // Do not start on a bend, even if its speed budget happens to exceed today's speed.
    if (ahead === 0) return 0;
    const brakeDistance = Math.max(0, (peakSpeed * peakSpeed - cornerSpeedSq) / (2 * decel));
    seconds = Math.min(seconds, (ahead - buffer - brakeDistance) / Math.max(speed, peakSpeed));
  }
  return Math.max(0, seconds);
}

/** Slew-limited intent; a disappearing target fades out instead of switching the driver abruptly. */
export function advancePursuit(current: number, gapAhead: number, dt: number): number {
  const span = Math.max(1, COMPETITIVE_AI.pursuitFullGap - COMPETITIVE_AI.pursuitStartGap);
  const target = Math.max(0, Math.min(1, (gapAhead - COMPETITIVE_AI.pursuitStartGap) / span));
  const step = dt / Math.max(dt, COMPETITIVE_AI.pursuitResponseTime);
  return current + Math.max(-step, Math.min(step, target - current));
}
