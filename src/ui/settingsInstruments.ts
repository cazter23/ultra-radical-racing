import { graphics, blur } from './settingsArt/graphics';
import { audio, channels } from './settingsArt/audio';
import { camera } from './settingsArt/camera';
import { general, profileKeys } from './settingsArt/general';
import type { Settings } from '../meta/settings';

export type SettingsTabId = 'graphics' | 'audio' | 'camera' | 'controls' | 'gameplay';
export interface SettingsInstrumentState {
  settings: Settings;
  focusedKey: string;
  profile?: {
    cash: number; ownedCars: number; totalCars: number; activeCarName: string;
    fullscreen?: boolean; activeCarId?: string; paint?: number; confirmReset?: boolean;
  };
}

const on = (v: boolean) => v ? 'ON' : 'OFF';

export function renderTabInstrument(tab: Exclude<SettingsTabId, 'controls'>, state: SettingsInstrumentState):
  { tag: string; svg: string; cells: readonly { label: string; value: string; hot?: boolean }[] } {
  const { settings: s, focusedKey: k } = state;
  const cell = (label: string, value: string, ...keys: string[]) => ({ label, value, hot: keys.includes(k) });
  const instrument = (tag: string, body: string, ...cells: ReturnType<typeof cell>[]) => ({
    tag, cells, svg: `<svg class="${s.reducedMotion ? 'art-still' : 'art-scene'}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 265" aria-hidden="true" font-family="monospace" font-weight="bold" stroke-linejoin="round">${body}</svg>`,
  });
  switch (tab) {
    case 'graphics':
      return instrument(...graphics(state),
        cell('Preset', s.gfx, 'gfx', 'fullscreen', 'fpsCounter'),
        cell('Shadows', on(s.shadows && s.gfx === 'high'), 'shadows', 'gfx'),
        cell('Post-FX', [s.bloom, s.vignette, s.drivingFx].filter(Boolean).length + ' / 3', 'bloom', 'vignette', 'drivingFx'),
        cell('Blur', ['Off', 'Subtle', 'Full'][blur(s)], 'motionBlur', 'gfx'));
    case 'audio': {
      const mix = channels.slice(1).reduce((sum, key) => sum + s[key], 0) / 5;
      return instrument(...audio(state),
        cell('Output', s.muted ? 'Muted' : s.master + '%', 'master', 'muted'),
        cell('Mix', Math.round(mix) + '% avg', ...channels.slice(1)),
        cell('Engine', s.engine + '%', 'engine'), cell('Amb / FX', `${s.ambience}% / ${s.sfx}%`, 'ambience', 'sfx'));
    }
    case 'camera': {
      return instrument(...camera(state),
        cell('Rig dist', s.distance + ' m', 'distance', 'cameraShake'),
        cell('FOV', s.fov + '°', 'fov', 'speedFov', 'speedFx'),
        cell('Drift', on(s.driftCamera && !s.reducedMotion), 'driftCamera'),
        cell('HUD', s.hudLayout, 'speedUnit', 'hudLayout'));
    }
    case 'gameplay': {
      const [tag, body] = general(state);
      return instrument(tag, body, cell('Comfort', s.reducedMotion ? 'Reduced' : 'Dynamic', 'reducedMotion', 'idlePowerSaver'),
        cell('AI', s.defaultDifficulty, 'defaultDifficulty'), cell('Driver', s.playerName || 'DRIVER', ...profileKeys),
        cell('Relay', s.relayUrl ? 'Custom' : 'Auto', 'relayUrl'));
    }
  }
}
