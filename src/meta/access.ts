export type ContentKind = 'mode' | 'event' | 'track' | 'class' | 'car' | 'paint';

export function isUnlocked(_kind: ContentKind, _id: string): boolean { return true; }
export function priceOf(_kind: ContentKind, _id: string): number | null { return null; }
