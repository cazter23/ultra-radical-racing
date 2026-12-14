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
  engine: number;
  opponents: number;
  ambience: number;
  distance: number;
}

export function loadSettings(gfx: GfxPreset, storage?: StorageAdapter): Settings {
  const settings: Settings = { gfx, master: 70, music: 100, sfx: 100, engine: 80, opponents: 80, ambience: 70, distance: 7.2 };
  try {
    const data = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '{}');
    if (data?.gfx === 'low' || data?.gfx === 'high') settings.gfx = data.gfx;
    for (const key of ['master', 'music', 'sfx', 'engine', 'opponents', 'ambience'] as const) {
      if (levels.includes(data?.[key])) settings[key] = data[key];
    }
    // Previously SFX controlled the whole mix. Respect the old attenuation on first load.
    if (data?.engine === undefined && levels.includes(data?.sfx)) {
      for (const key of ['engine','opponents','ambience'] as const)
        settings[key] = Math.round(settings[key] * settings.sfx / 1000) * 10;
    }
    if (distances.includes(data?.distance)) settings.distance = data.distance;
  } catch { /* Corrupt or unavailable storage uses defaults. */ }
  return settings;
}

export function saveSettings(settings: Settings, storage?: StorageAdapter) {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(settings)); }
  catch { /* Settings still apply for this session. */ }
}
