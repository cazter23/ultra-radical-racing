import type { GfxPreset } from '../render/gpuClass';

const KEY = 'urr.settings.v1';
type StorageAdapter = Pick<Storage, 'getItem' | 'setItem'>;
export const levels = Array.from({ length: 11 }, (_, i) => i * 10);
export const distances = [6, 7.2, 8.5];
export interface Settings {
  gfx: GfxPreset;
  master: number;
  music: number;
  sfx: number;
  distance: number;
}

export function loadSettings(gfx: GfxPreset, storage?: StorageAdapter): Settings {
  const settings: Settings = { gfx, master: 70, music: 100, sfx: 100, distance: 7.2 };
  try {
    const data = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '{}');
    if (data?.gfx === 'low' || data?.gfx === 'high') settings.gfx = data.gfx;
    for (const key of ['master', 'music', 'sfx'] as const) {
      if (levels.includes(data?.[key])) settings[key] = data[key];
    }
    if (distances.includes(data?.distance)) settings.distance = data.distance;
  } catch { /* Corrupt or unavailable storage uses defaults. */ }
  return settings;
}

export function saveSettings(settings: Settings, storage?: StorageAdapter) {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(settings)); }
  catch { /* Settings still apply for this session. */ }
}
