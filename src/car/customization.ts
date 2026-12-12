import { getCar } from './cars';

export interface PaintSpec {
  base: number;
  finish: 'gloss' | 'metallic' | 'matte' | 'pearl';
  accent?: number;
}
export interface PaintOption { id: string; name: string; spec: PaintSpec }
export const PAINTS: PaintOption[] = [
  { id: 'paint:sunset-orange', name: 'Sunset Orange', spec: { base: 0xff6828, finish: 'gloss', accent: 0x202734 } },
  { id: 'paint:bay-blue', name: 'Bay Blue', spec: { base: 0x168bdf, finish: 'metallic', accent: 0xe8edf4 } },
  { id: 'paint:pearl-white', name: 'Pearl White', spec: { base: 0xece7da, finish: 'pearl', accent: 0x162235 } },
  { id: 'paint:graphite', name: 'Graphite', spec: { base: 0x414856, finish: 'matte', accent: 0xf55a25 } },
  { id: 'paint:cherry', name: 'Cherry', spec: { base: 0xb81c3c, finish: 'metallic', accent: 0x171d29 } },
  { id: 'paint:mint', name: 'Mint', spec: { base: 0x69dba6, finish: 'gloss', accent: 0x172d32 } },
  { id: 'paint:midnight', name: 'Midnight', spec: { base: 0x202d62, finish: 'pearl', accent: 0xb9c9da } },
  { id: 'paint:lemon', name: 'Lemon', spec: { base: 0xffce31, finish: 'gloss', accent: 0x242735 } },
  { id: 'paint:violet', name: 'Violet', spec: { base: 0x853ce5, finish: 'pearl', accent: 0xdddcea } },
  { id: 'paint:ice', name: 'Ice', spec: { base: 0x91c8db, finish: 'metallic', accent: 0x243440 } },
  { id: 'paint:sand', name: 'Sand', spec: { base: 0xb99a70, finish: 'matte', accent: 0x272b30 } },
  { id: 'paint:rose', name: 'Rose', spec: { base: 0xe87d9e, finish: 'matte', accent: 0x542638 } },
];

export interface CarLoadout { carId: string; slots: Record<string, string> }
interface SlotOption { id: string }
interface CustomSlot { options: readonly SlotOption[]; default: string }
export const CUSTOM_SLOTS: Record<string, CustomSlot> = {
  paint: { options: PAINTS, default: 'paint:sunset-orange' },
};

/** Resolve every registered slot independently; future/unknown saved ids are harmless. */
export function resolveLoadout(loadout: CarLoadout) {
  const slots: Record<string, string> = {};
  for (const [key, slot] of Object.entries(CUSTOM_SLOTS)) {
    slots[key] = slot.options.find(o => o.id === loadout.slots[key])?.id ?? slot.default;
  }
  const paint = PAINTS.find(p => p.id === slots.paint) ?? PAINTS[0];
  return { car: getCar(loadout.carId), slots, paint: { ...paint.spec } };
}
