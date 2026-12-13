import { carPrice, itemPrice } from './economy';

export type ContentKind = 'mode' | 'event' | 'track' | 'class' | 'car' | 'paint' | 'part' | 'tune';

export function priceOf(kind: ContentKind, id: string): number | null {
  if (kind === 'car') {
    const p = carPrice(id);
    return p > 0 ? p : null;
  }
  if (kind === 'paint') {
    const p = itemPrice('paint', id);
    return p > 0 ? p : null;
  }
  if (kind === 'part') {
    const p = itemPrice('part', id);
    return p > 0 ? p : null;
  }
  if (kind === 'tune') {
    const p = itemPrice('engine', id);
    return p > 0 ? p : null;
  }
  return null;
}

export function isUnlocked(kind: ContentKind, id: string): boolean {
  return priceOf(kind, id) === null;
}
