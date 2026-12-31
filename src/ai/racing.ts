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
  brakeDecelFraction = AI.brakeDecelFraction, brakeBuffer = AI.brakeBuffer,
  stats?: CarStats, yawReserve = COMPETITIVE_AI.cornerYawReserve,
): number {
  const decel = brake * brakeDecelFraction;
  const buffer = brakeBuffer + speed * AI.brakeReactionTime;
  let target = Infinity;
  for (let ahead = 0; ahead <= horizon; ahead += 6) {
    const signed = route.curvatureAt(s + ahead);
    const curvature = Math.abs(signed);
    const allowance = planningAllowance(route, s + ahead, signed, lateralAccel, sustainedAccel);
    const distance = Math.max(0, ahead - buffer);
    const reserve = allowance > sustainedAccel ? yawReserve * COMPETITIVE_AI.shortBendYawScale : yawReserve;
    const permitted = Math.sqrt(cornerSpeedSquared(curvature, allowance, stats, reserve) + 2 * decel * distance);
    target = Math.min(target, permitted);
  }
  return target;
}

/** Reserve ordinary yaw authority to correct the line, especially late in long bends. */
function cornerSpeedSquared(curvature: number, allowance: number, stats: CarStats | undefined, reserve: number): number {
  const gripLimitSq = allowance / Math.max(curvature, 1e-4);
  if (!stats || curvature < 1e-4) return gripLimitSq;
  const yaw = Math.max(reserve * stats.steerRateHigh / curvature, reserve * stats.steerRateLow /
    (curvature + reserve * (stats.steerRateLow - stats.steerRateHigh) / stats.maxSpeed));
  return Math.min(gripLimitSq, yaw * yaw);
}

/** A clear leader goes first; near-level entrants use their stable world order to break ties. */
export function yieldsToRacer<T>(car: T, other: T, entrants: readonly T[], gap: number): boolean {
  if (gap > AI.yieldTieDistance) return true;
  if (gap < -AI.yieldTieDistance) return false;
  return entrants.indexOf(car) > entrants.indexOf(other);
}

/** Boost time left before reserving the distance to brake for every sampled bend. */
export function nitroRunwayTime(route: Pick<RaceRoute, 'curvatureAt'>, s: number, speed: number, stats: CarStats, lateralAccel: number,
  sustainedAccel = lateralAccel, brakeDecelFraction = AI.brakeDecelFraction, brakeBuffer = AI.brakeBuffer,
  yawReserve?: number): number {
  const peakSpeed = stats.maxSpeed * stats.speedMult;
  const decel = Math.max(1, stats.brake * brakeDecelFraction);
  const buffer = brakeBuffer + peakSpeed * AI.brakeReactionTime;
  // The boost window is recomputed each step. At lower speeds the car has time
  // to accelerate and then brake before it could ever reach the boosted cap.
  const speedSq = speed * speed;
  const accel = Math.max(1, stats.extraAccel + stats.accel * Math.max(0, 1 - speedSq / (peakSpeed * peakSpeed))
    - stats.drag * speed);
  let seconds = COMPETITIVE_AI.nitroPlanAhead / peakSpeed;
  const entryCurvature = yawReserve === undefined ? 0 : route.curvatureAt(s);
  const entry = Math.abs(entryCurvature);
  let clearingExit = yawReserve !== undefined && entry <= COMPETITIVE_AI.nitroExitCurvature
    && Math.abs(route.curvatureAt(s + 24)) < entry * 0.65
    && speed + 4 < Math.sqrt(cornerSpeedSquared(entry, sustainedAccel, stats, yawReserve));
  for (let ahead = 0; ahead <= COMPETITIVE_AI.nitroPlanAhead; ahead += 6) {
    const signed = route.curvatureAt(s + ahead);
    const curvature = Math.abs(signed);
    if (clearingExit && ahead <= 24 && curvature <= entry && curvature > AI.nitroMaxCurvature
        && signed * entryCurvature > 0) continue;
    clearingExit = false;
    if (curvature <= AI.nitroMaxCurvature) continue;
    const allowance = planningAllowance(route, s + ahead, signed, lateralAccel, sustainedAccel);
    const reserve = (yawReserve ?? 1) * (allowance > sustainedAccel ? COMPETITIVE_AI.shortBendYawScale : 1);
    const cornerSpeedSq = cornerSpeedSquared(curvature, allowance, yawReserve === undefined ? undefined : stats, reserve);
    // Do not start on a bend, even if its speed budget happens to exceed today's speed.
    if (ahead === 0) return 0;
    if (yawReserve === undefined) {
      const brakeDistance = Math.max(0, (peakSpeed * peakSpeed - cornerSpeedSq) / (2 * decel));
      seconds = Math.min(seconds, (ahead - buffer - brakeDistance) / Math.max(speed, peakSpeed));
    } else {
      const distance = ahead - buffer;
      const travelSpeedSq = speedSq + 2 * accel * distance;
      const brakingSpeedSq = (travelSpeedSq * decel + cornerSpeedSq * accel) / (decel + accel);
      const cap = Math.sqrt(Math.max(0, Math.min(travelSpeedSq, brakingSpeedSq)));
      // Once at the speed cap any additional runway is spent at that speed.
      const beforeCap = (Math.min(peakSpeed, cap) - speed) / accel;
      const atCap = cap > peakSpeed
        ? Math.max(0, distance - (peakSpeed * peakSpeed - speedSq) / (2 * accel)
          - Math.max(0, (peakSpeed * peakSpeed - cornerSpeedSq) / (2 * decel))) / peakSpeed
        : 0;
      seconds = Math.min(seconds, beforeCap + atCap);
    }
  }
  return Math.max(0, seconds);
}

/** Slew-limited intent; a disappearing target fades out instead of switching the driver abruptly. */
export function advancePursuit(current: number, gapAhead: number, dt: number, responseScale = 1): number {
  const span = Math.max(1, COMPETITIVE_AI.pursuitFullGap - COMPETITIVE_AI.pursuitStartGap);
  const target = Math.max(0, Math.min(1, (gapAhead - COMPETITIVE_AI.pursuitStartGap) / span));
  const step = dt / Math.max(dt, COMPETITIVE_AI.pursuitResponseTime * responseScale);
  return current + Math.max(-step, Math.min(step, target - current));
}
