// Time Trial medal payouts, PB bonuses, build-label summaries, and immediate lap persistence.
// Node-safe: no DOM, no Three.js.
import { getCar, ROSTER, type CarClassId } from '../car/cars';
import { resolveLoadout, TUNE_SLOTS } from '../car/customization';
import { saveGarage, type GarageState, type StorageAdapter } from './garage';
import {
  evaluateTimeTrialMedals,
  TIME_TRIAL_MEDAL_ORDER,
  type TimeTrialMedal,
} from './timeTrialMedals';

/** One-time cash bonus awarded per unlocked medal tier on each (Circuit × Class) board. */
export const TIME_TRIAL_MEDAL_CASH: Readonly<Record<CarClassId, Readonly<Record<TimeTrialMedal, number>>>> = {
  street: { bronze: 400, silver: 800, gold: 1500, radical: 2500 },
  tuner: { bronze: 700, silver: 1400, gold: 2600, radical: 4200 },
  super: { bronze: 1100, silver: 2200, gold: 4000, radical: 6500 },
};

/** Small improvement bonus awarded only when cleanly beating an existing Class PB. */
export const TIME_TRIAL_PB_CASH: Readonly<Record<CarClassId, number>> = {
  street: 150,
  tuner: 250,
  super: 400,
};

export interface RecordTimeTrialLapInput {
  readonly trackId: string;
  readonly carId: string;
  readonly lapTime: number;
  readonly sectors?: readonly [number, number, number];
  readonly slots?: Readonly<Record<string, string>>;
  readonly dirty?: boolean;
  readonly autopilot?: boolean;
}

export interface TimeTrialLapRewardResult {
  readonly isClassPb: boolean;
  readonly isCarPb: boolean;
  readonly previousClassPb: number | null;
  readonly newlyUnlockedMedals: TimeTrialMedal[];
  readonly medalCash: number;
  readonly pbCash: number;
  readonly totalCash: number;
  readonly buildLabel: string;
}

const TUNE_TIER_LABEL: Record<string, string> = {
  stock: 'Stock',
  street: 'Street',
  pro: 'Pro',
  radical: 'Radical',
};

const TUNE_SLOT_LABEL: Record<string, string> = {
  engine: 'Engine',
  turbo: 'Turbo',
  tyres: 'Tyres',
  drift: 'Drift',
};

const TUNE_SLOT_SHORT: Record<string, string> = {
  engine: 'Eng',
  turbo: 'Trb',
  tyres: 'Tyr',
  drift: 'Drf',
};

/** Produces a concise, deterministic human label describing a car's Bay 07 performance tune. */
export function summarizeBuildLabel(slots: Readonly<Record<string, string>>): string {
  const tiers = TUNE_SLOTS.map((slot) => {
    const rawSuffix = typeof slots[slot] === 'string' ? slots[slot].split(':')[1] : undefined;
    const suffix = rawSuffix && Object.hasOwn(TUNE_TIER_LABEL, rawSuffix) ? rawSuffix : 'stock';
    return { slot, suffix, label: TUNE_TIER_LABEL[suffix] };
  });
  const upgraded = tiers.filter((t) => t.suffix !== 'stock');
  if (upgraded.length === 0) return 'Stock';
  if (upgraded.length === TUNE_SLOTS.length && upgraded.every((t) => t.suffix === upgraded[0].suffix)) {
    return `Full ${upgraded[0].label}`;
  }
  if (upgraded.length <= 2) {
    return upgraded.map((t) => `${t.label} ${TUNE_SLOT_LABEL[t.slot]}`).join(' · ');
  }
  return upgraded.map((t) => `${TUNE_SLOT_SHORT[t.slot]} ${t.label}`).join(' · ');
}

function validSectors(sectors: readonly [number, number, number] | undefined): sectors is readonly [number, number, number] {
  return Boolean(
    sectors
    && sectors.length === 3
    && sectors.every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0),
  );
}

/**
 * Evaluates a completed Time Trial lap against `garage.timeTrial`, awards one-time medal cash
 * and existing-PB improvement cash, and immediately persists via `saveGarage`.
 * Dirty laps, autopilot runs, invalid times, and unknown car IDs are ignored with zero payout.
 */
export function recordTimeTrialLap(
  garage: GarageState,
  input: RecordTimeTrialLapInput,
  storage?: StorageAdapter,
): TimeTrialLapRewardResult {
  const resolvedSlots = ROSTER.includes(input.carId)
    ? resolveLoadout({ carId: input.carId, slots: { ...(input.slots ?? {}) } }).slots
    : {};
  const buildLabel = summarizeBuildLabel(resolvedSlots);

  const trackId = typeof input.trackId === 'string' ? input.trackId.trim() : '';
  if (
    input.dirty
    || input.autopilot
    || trackId.length === 0
    || typeof input.lapTime !== 'number'
    || !Number.isFinite(input.lapTime)
    || input.lapTime <= 0
    || !ROSTER.includes(input.carId)
  ) {
    const fallbackClass = ROSTER.includes(input.carId) ? getCar(input.carId).class : null;
    const existing = fallbackClass && trackId.length > 0 ? garage.timeTrial.classRecords[trackId]?.[fallbackClass] : undefined;
    return {
      isClassPb: false,
      isCarPb: false,
      previousClassPb: existing?.bestLap ?? null,
      newlyUnlockedMedals: [],
      medalCash: 0,
      pbCash: 0,
      totalCash: 0,
      buildLabel,
    };
  }

  const car = getCar(input.carId);
  const classId = car.class;
  const trackRecords = garage.timeTrial.classRecords[trackId] ??= Object.create(null);
  const existingRecord = trackRecords[classId];
  const previousClassPb = existingRecord?.bestLap ?? null;
  const isClassPb = previousClassPb === null || input.lapTime < previousClassPb;

  const earned = evaluateTimeTrialMedals(trackId, classId, input.lapTime);
  const ownedMedals = new Set<TimeTrialMedal>(existingRecord?.medals ?? []);
  const newlyUnlockedMedals = earned.filter((m) => !ownedMedals.has(m));
  for (const m of newlyUnlockedMedals) ownedMedals.add(m);
  const mergedMedals = TIME_TRIAL_MEDAL_ORDER.filter((m) => ownedMedals.has(m));

  const medalCash = newlyUnlockedMedals.reduce(
    (sum, m) => sum + TIME_TRIAL_MEDAL_CASH[classId][m],
    0,
  );
  // Anti-farming: PB bonus applies only when cleanly beating an already-established Class PB.
  const pbCash = previousClassPb !== null && isClassPb ? TIME_TRIAL_PB_CASH[classId] : 0;
  const totalCash = medalCash + pbCash;

  if (!existingRecord || isClassPb) {
    trackRecords[classId] = {
      bestLap: input.lapTime,
      ...(validSectors(input.sectors) ? { bestSectors: [input.sectors[0], input.sectors[1], input.sectors[2]] } : {}),
      carId: car.id,
      buildLabel,
      slots: { ...resolvedSlots },
      medals: mergedMedals,
    };
  } else if (newlyUnlockedMedals.length > 0) {
    existingRecord.medals = mergedMedals;
  }

  const trackCarPbs = garage.timeTrial.carBestLaps[trackId] ??= Object.create(null);
  const prevCarPb = trackCarPbs[car.id] ?? null;
  const isCarPb = prevCarPb === null || input.lapTime < prevCarPb;
  if (isCarPb) trackCarPbs[car.id] = input.lapTime;

  if (totalCash > 0) {
    garage.cash += totalCash;
    garage.totalEarned += totalCash;
  }

  if (isClassPb || isCarPb || newlyUnlockedMedals.length > 0 || totalCash > 0) {
    saveGarage(garage, storage);
  }

  return {
    isClassPb,
    isCarPb,
    previousClassPb,
    newlyUnlockedMedals,
    medalCash,
    pbCash,
    totalCash,
    buildLabel,
  };
}
