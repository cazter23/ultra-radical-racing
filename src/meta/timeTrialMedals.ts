// Calibrated Time Trial medal targets for all 8 playable circuits × 3 car classes.
// Targets calibrated deterministically by scripts/calibrateTimeTrial.mjs (stock vs radical tuned AI).
// Node-safe: no DOM, no Three.js.
import type { CarClassId } from '../car/cars';

export type TimeTrialMedal = 'bronze' | 'silver' | 'gold' | 'radical';

export const TIME_TRIAL_MEDAL_ORDER: readonly TimeTrialMedal[] = [
  'bronze',
  'silver',
  'gold',
  'radical',
] as const;

export type MedalTargets = Readonly<Record<TimeTrialMedal, number>>;

export const TIME_TRIAL_MEDALS: Readonly<Record<string, Readonly<Record<CarClassId, MedalTargets>>>> = {
  'c1-shinkai-bay': {
    street: { bronze: 45.9, silver: 42.3, gold: 38.7, radical: 36.5 },
    tuner: { bronze: 42.7, silver: 39.6, gold: 36.2, radical: 34.1 },
    super: { bronze: 42.0, silver: 39.0, gold: 35.3, radical: 32.9 },
  },
  'c2-kurogane-ridge': {
    street: { bronze: 50.8, silver: 46.6, gold: 42.3, radical: 39.7 },
    tuner: { bronze: 47.5, silver: 43.4, gold: 39.2, radical: 36.9 },
    super: { bronze: 46.0, silver: 42.6, gold: 38.2, radical: 35.6 },
  },
  'c3-minato-interchange': {
    street: { bronze: 52.1, silver: 47.3, gold: 43.6, radical: 41.8 },
    tuner: { bronze: 48.1, silver: 44.6, gold: 41.2, radical: 39.0 },
    super: { bronze: 47.6, silver: 44.2, gold: 40.4, radical: 37.9 },
  },
  'c4-arashi-dam': {
    street: { bronze: 48.3, silver: 44.5, gold: 40.2, radical: 37.6 },
    tuner: { bronze: 44.8, silver: 41.1, gold: 37.2, radical: 35.0 },
    super: { bronze: 43.4, silver: 40.1, gold: 36.0, radical: 33.5 },
  },
  'c5-yotsuba-metro': {
    street: { bronze: 41.7, silver: 37.9, gold: 34.3, radical: 32.4 },
    tuner: { bronze: 40.3, silver: 36.2, gold: 32.5, radical: 30.7 },
    super: { bronze: 38.9, silver: 35.6, gold: 31.8, radical: 29.7 },
  },
  'c6-tatsumi-wangan': {
    street: { bronze: 54.0, silver: 49.9, gold: 45.4, radical: 42.6 },
    tuner: { bronze: 49.8, silver: 46.1, gold: 41.8, radical: 39.2 },
    super: { bronze: 48.2, silver: 44.6, gold: 40.3, radical: 37.6 },
  },
  'c7-sakuragi-canal': {
    street: { bronze: 45.2, silver: 41.4, gold: 37.6, radical: 35.5 },
    tuner: { bronze: 42.1, silver: 38.8, gold: 35.3, radical: 33.2 },
    super: { bronze: 41.2, silver: 38.2, gold: 34.3, radical: 31.9 },
  },
  'c8-kazan-steelworks': {
    street: { bronze: 50.6, silver: 46.5, gold: 41.9, radical: 39.3 },
    tuner: { bronze: 46.7, silver: 42.8, gold: 38.7, radical: 36.4 },
    super: { bronze: 45.2, silver: 41.8, gold: 37.6, radical: 35.0 },
  },
};

export function isTimeTrialMedal(value: unknown): value is TimeTrialMedal {
  return value === 'bronze' || value === 'silver' || value === 'gold' || value === 'radical';
}

/** Returns calibrated medal target times for `(trackId, classId)`, or null for non-board tracks. */
export function getTimeTrialMedals(trackId: string, classId: CarClassId): MedalTargets | null {
  if (!Object.hasOwn(TIME_TRIAL_MEDALS, trackId)) return null;
  const byClass = TIME_TRIAL_MEDALS[trackId];
  return Object.hasOwn(byClass, classId) ? byClass[classId] : null;
}

/** Returns every medal tier beaten by `lapTime` (`lapTime <= target`), ordered bronze -> radical. */
export function evaluateTimeTrialMedals(
  trackId: string,
  classId: CarClassId,
  lapTime: number,
): TimeTrialMedal[] {
  if (typeof lapTime !== 'number' || !Number.isFinite(lapTime) || lapTime <= 0) return [];
  const targets = getTimeTrialMedals(trackId, classId);
  if (!targets) return [];
  const earned: TimeTrialMedal[] = [];
  for (const medal of TIME_TRIAL_MEDAL_ORDER) {
    if (lapTime <= targets[medal]) earned.push(medal);
  }
  return earned;
}

/** Returns the next un-earned medal tier and its target time, or null when all 4 tiers are unlocked. */
export function nextMedalTarget(
  trackId: string,
  classId: CarClassId,
  unlockedMedals: readonly TimeTrialMedal[],
): { medal: TimeTrialMedal; target: number } | null {
  const targets = getTimeTrialMedals(trackId, classId);
  if (!targets) return null;
  const owned = new Set(unlockedMedals);
  for (const medal of TIME_TRIAL_MEDAL_ORDER) {
    if (!owned.has(medal)) return { medal, target: targets[medal] };
  }
  return null;
}
