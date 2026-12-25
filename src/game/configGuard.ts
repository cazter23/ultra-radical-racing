// Node-safe snapshot/restore guard for mutable global RACE and RENDER look/preset config.
// Prevents aborted Game.prepare() runs or disposed races from leaking mutated laps or look fields
// across races, menus, showrooms, or tests.
import { LOOK_PRESETS, type BiomeThemeId, type LookPreset, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { RACE } from './raceConfig';

export interface RuntimeConfigSnapshot {
  readonly race: typeof RACE;
  readonly lookPreset: LookPresetId;
  readonly cityBiome: BiomeThemeId;
  readonly lookFields: LookPreset;
}

const LOOK_KEYS = Object.keys(LOOK_PRESETS.night) as (keyof LookPreset)[];

export function snapshotRuntimeConfig(): RuntimeConfigSnapshot {
  const lookFields = {} as Record<string, unknown>;
  for (const key of LOOK_KEYS) {
    lookFields[key] = RENDER[key];
  }
  return {
    race: { ...RACE },
    lookPreset: RENDER.lookPreset,
    cityBiome: RENDER.cityBiome,
    lookFields: lookFields as unknown as LookPreset,
  };
}

export function restoreRuntimeConfig(snapshot: RuntimeConfigSnapshot): void {
  Object.assign(RACE, snapshot.race);
  RENDER.lookPreset = snapshot.lookPreset;
  RENDER.cityBiome = snapshot.cityBiome;
  Object.assign(RENDER, snapshot.lookFields);
}
