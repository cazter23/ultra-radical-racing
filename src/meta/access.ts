import type { CarClassId } from '../car/cars';
import type { RaceResult } from '../game/systems/race';
import { carPrice, formatCash, itemPrice, STARTER_CARS, STARTER_PARTS, STARTER_TUNES, TUNE_SLOTS } from './economy';
import type { GarageState } from './garage';

export const CONTENT_KINDS = ['mode', 'event', 'track', 'class', 'car', 'paint', 'part', 'tune'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export interface UnlockContext {
  readonly trackId: string;
  readonly carId: string;
  readonly carClass: CarClassId;
  readonly result: Pick<RaceResult, 'lapTimes' | 'finishTime'> & { readonly position?: number };
  readonly state: GarageState;
}

export interface UnlockRule {
  readonly kind: ContentKind;
  readonly id: string;
  readonly name: string;
  readonly condition: string;
  check(ctx: UnlockContext): boolean;
}

export const RACE_UNLOCKS: readonly UnlockRule[] = [
  {
    kind: 'paint',
    id: 'paint:ice',
    name: 'Ice paint',
    condition: 'Finish a race',
    check: ({ result }) => typeof result.finishTime === 'number'
      && Number.isFinite(result.finishTime)
      && result.finishTime > 0,
  },
];

export function priceOf(kind: ContentKind, id: string): number | null {
  if (kind === 'car') return carPrice(id) || null;
  if (kind === 'paint' || kind === 'part') return itemPrice(kind, id) || null;
  if (kind === 'tune') return itemPrice(TUNE_SLOTS[0], id) || null;
  return null;
}

export function unlockKey(kind: ContentKind, id: string): string {
  return `${kind}/${id}`;
}

export function unlockRequirement(kind: ContentKind, id: string): string | undefined {
  return RACE_UNLOCKS.find(reward => reward.kind === kind && reward.id === id)?.condition;
}

export function unlockLabel(kind: ContentKind, id: string): string {
  const price = priceOf(kind, id);
  return unlockRequirement(kind, id) ?? (price === null ? 'Locked' : formatCash(price));
}

export function isUnlocked(kind: ContentKind, id: string, profile: GarageState, freeAll = false): boolean {
  if (freeAll || profile.unlockedIds.includes(unlockKey(kind, id))) return true;
  switch (kind) {
    case 'car':
      return STARTER_CARS.some(starter => starter === id) || profile.ownedCars.includes(id);
    case 'paint':
    case 'part':
      return STARTER_PARTS.some(starter => starter === id) || profile.ownedParts.includes(id);
    case 'tune':
      // Paid tunes are equipped per car. The Garage checks ownedTunes for the selected car.
      return STARTER_TUNES.some(starter => starter === id);
    default:
      return unlockRequirement(kind, id) === undefined;
  }
}
