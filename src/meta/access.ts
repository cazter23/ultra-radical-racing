import { carPrice, formatCash, itemPrice, STARTER_CARS, STARTER_PARTS, STARTER_TUNES } from './economy';
import type { GarageState } from './garage';

export type ContentKind = 'mode' | 'event' | 'track' | 'class' | 'car' | 'paint' | 'part' | 'tune';

export const RACE_UNLOCKS = [
  { kind: 'paint', id: 'paint:ice', name: 'Ice paint', condition: 'Finish a race' },
] as const satisfies readonly { kind: ContentKind; id: string; name: string; condition: string }[];

export function priceOf(kind: ContentKind, id: string): number | null {
  if (kind === 'car') return carPrice(id) || null;
  if (kind === 'paint' || kind === 'part') return itemPrice(kind, id) || null;
  if (kind === 'tune') return itemPrice('engine', id) || null;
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
