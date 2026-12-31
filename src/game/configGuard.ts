// Node-safe snapshot/restore guard for mutable race/look runtime config.
// Prevents aborted Game.prepare() runs, disposed races, or disposed showrooms from leaking
// mutated race/look/FX/voice fields across races, menus, showrooms, or tests.
//
// Ownership boundary (audited against src/meta/settings.ts applySettingsConfig()):
// - Settings-owned (NEVER overwritten by restoreRuntimeConfig(), because the user may change
//   them mid-race via Pause -> Settings and expect those persisted choices to survive dispose):
//     * RENDER.gfxPreset, RENDER.bloomEnabled, RENDER.vignetteEnabled, RENDER.shadowEnabled
//     * AUDIO.muted, AUDIO.master, AUDIO.music, AUDIO.effects, AUDIO.engine,
//       AUDIO.opponents, AUDIO.ambience
// - Race/look-owned (snapshotted and restored; in the app shell `release()` re-applies
//   persisted `Settings` afterwards so Pause -> Settings edits to `speedFx`/`engineVoice` win
//   over live mid-race F/E toggles):
//     * RACE.* (e.g. RACE.laps)
//     * RENDER.lookPreset, RENDER.cityBiome, all LOOK_PRESETS keys, and all remaining
//       non-settings-owned RENDER fields (atmosphere, lighting, exposure, fog, city, road, car)
//     * FX.enabled (toggled live via F / gamepad Y during a race)
//     * AUDIO.engineVoice (cycled live via E during a race)
import { AUDIO, type EngineVoice } from '../audio/audioConfig';
import { LOOK_PRESETS, type BiomeThemeId, type LookPreset, type LookPresetId } from '../render/lookPresets';
import { RENDER } from '../render/renderConfig';
import { FX } from './fx';
import { RACE } from './raceConfig';

/** RENDER keys owned by user Settings (Pause -> Settings); excluded from race/look restore. */
export const SETTINGS_OWNED_RENDER_KEYS: ReadonlySet<keyof typeof RENDER> = new Set<keyof typeof RENDER>([
  'gfxPreset',
  'bloomEnabled',
  'vignetteEnabled',
  'shadowEnabled',
]);

const LOOK_KEYS = Object.keys(LOOK_PRESETS.night) as (keyof LookPreset)[];
const RACE_RENDER_KEYS = (Object.keys(RENDER) as (keyof typeof RENDER)[]).filter(
  (key) => !SETTINGS_OWNED_RENDER_KEYS.has(key),
);

export interface RuntimeConfigSnapshot {
  readonly race: typeof RACE;
  readonly lookPreset: LookPresetId;
  readonly cityBiome: BiomeThemeId;
  readonly lookFields: LookPreset;
  readonly renderFields: Partial<typeof RENDER>;
  readonly fxEnabled: boolean;
  readonly engineVoice: EngineVoice;
}

export interface RestoreRuntimeConfigOptions {
  /**
   * When true, restore only race/look-owned RENDER fields (used by Showroom, which only mutates
   * RENDER look presets and stays alive while the user may edit FX/audio settings in the menu).
   */
  readonly renderOnly?: boolean;
}

export function snapshotRuntimeConfig(): RuntimeConfigSnapshot {
  const lookFields = {} as Record<string, unknown>;
  for (const key of LOOK_KEYS) {
    lookFields[key] = RENDER[key];
  }
  const renderFields = {} as Record<string, unknown>;
  for (const key of RACE_RENDER_KEYS) {
    renderFields[key] = RENDER[key];
  }
  return {
    race: { ...RACE },
    lookPreset: RENDER.lookPreset,
    cityBiome: RENDER.cityBiome,
    lookFields: lookFields as unknown as LookPreset,
    renderFields: renderFields as Partial<typeof RENDER>,
    fxEnabled: FX.enabled,
    engineVoice: AUDIO.engineVoice,
  };
}

export function restoreRuntimeConfig(
  snapshot: RuntimeConfigSnapshot,
  options?: RestoreRuntimeConfigOptions,
): void {
  Object.assign(RENDER, snapshot.renderFields);
  RENDER.lookPreset = snapshot.lookPreset;
  RENDER.cityBiome = snapshot.cityBiome;
  Object.assign(RENDER, snapshot.lookFields);
  if (options?.renderOnly) return;
  Object.assign(RACE, snapshot.race);
  FX.enabled = snapshot.fxEnabled;
  AUDIO.engineVoice = snapshot.engineVoice;
}
