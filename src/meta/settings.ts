import { AUDIO } from '../audio/audioConfig';
import { CAMERA } from '../camera/cameraConfig';
import { FX } from '../game/fx';
import { HUD, type HudLayout, type SpeedUnit } from '../game/raceConfig';
import {
  DEFAULT_KEY_BINDINGS,
  GAMEPAD_LAYOUTS,
  INPUT,
  KEY_ACTIONS,
  type GamepadLayout,
  type KeyBindings,
} from '../input/inputConfig';
import { DRIVING_FX } from '../render/fx/drivingFxConfig';
import type { GfxPreset } from '../render/gpuClass';
import { MOTION_BLUR, RENDER } from '../render/renderConfig';

const KEY = 'urr.settings.v1';
type StorageAdapter = Pick<Storage, 'getItem' | 'setItem'>;

export type MotionBlurLevel = 'off' | 'subtle' | 'full';
export type SpeedFovLevel = 'off' | 'subtle' | 'full';
export type CameraShakeLevel = 'off' | 'low' | 'normal' | 'high';
export type DifficultySetting = 'easy' | 'normal' | 'hard';
export type IdlePowerSetting = 'off' | '1m' | '3m' | '5m' | '10m';

export const levels = Array.from({ length: 11 }, (_, i) => i * 10);
export const distances = [6, 7.2, 8.5] as const;
export const fovs = [60, 64, 68, 72, 76, 80] as const;
export const motionBlurLevels: readonly MotionBlurLevel[] = ['off', 'subtle', 'full'];
export const speedFovLevels: readonly SpeedFovLevel[] = ['off', 'subtle', 'full'];
export const cameraShakeLevels: readonly CameraShakeLevel[] = ['off', 'low', 'normal', 'high'];
export const stickDeadzones = [5, 8, 12, 16, 20, 25] as const;
export const triggerDeadzones = [0, 5, 10, 15, 20] as const;
export const steerCurves = [1.0, 1.3, 1.6, 1.9, 2.2] as const;
export const speedUnits: readonly SpeedUnit[] = ['kmh', 'mph'];
export const hudLayouts: readonly HudLayout[] = ['full', 'minimal', 'off'];
export const difficulties: readonly DifficultySetting[] = ['easy', 'normal', 'hard'];
export const idlePowerSettings: readonly IdlePowerSetting[] = ['off', '1m', '3m', '5m', '10m'];
export const gamepadLayouts: readonly GamepadLayout[] = GAMEPAD_LAYOUTS;

export interface Settings {
  // Graphics
  gfx: GfxPreset;
  shadows: boolean;
  bloom: boolean;
  vignette: boolean;
  motionBlur: MotionBlurLevel;
  drivingFx: boolean;
  speedFx: boolean;
  // Audio
  muted: boolean;
  master: number;
  music: number;
  sfx: number;
  engine: number;
  opponents: number;
  ambience: number;
  // Camera & HUD
  distance: number;
  fov: number;
  speedFov: SpeedFovLevel;
  cameraShake: CameraShakeLevel;
  driftCamera: boolean;
  speedUnit: SpeedUnit;
  hudLayout: HudLayout;
  fpsCounter: boolean;
  // Controls
  rumble: boolean;
  rumbleStrength: number;
  stickDeadzone: number;
  steerCurve: number;
  triggerDeadzone: number;
  gamepadLayout: GamepadLayout;
  keyBindings: KeyBindings;
  // Gameplay & Comfort
  reducedMotion: boolean;
  idlePowerSaver: IdlePowerSetting;
  defaultDifficulty: DifficultySetting;
  // Multiplayer
  playerName: string;
  relayUrl: string;
}

export function defaultSettings(gfx: GfxPreset): Settings {
  return {
    gfx,
    shadows: true,
    bloom: true,
    vignette: true,
    motionBlur: 'full',
    drivingFx: true,
    speedFx: true,
    muted: false,
    master: 70,
    music: 100,
    sfx: 100,
    engine: 80,
    opponents: 80,
    ambience: 70,
    distance: 7.2,
    fov: 68,
    speedFov: 'full',
    cameraShake: 'normal',
    driftCamera: true,
    speedUnit: 'kmh',
    hudLayout: 'full',
    fpsCounter: false,
    rumble: true,
    rumbleStrength: 100,
    stickDeadzone: 12,
    steerCurve: 1.6,
    triggerDeadzone: 5,
    gamepadLayout: 'standard',
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
    reducedMotion: false,
    idlePowerSaver: '3m',
    defaultDifficulty: 'normal',
    playerName: '',
    relayUrl: '',
  };
}

function includes<T>(arr: readonly T[], value: unknown): value is T {
  return (arr as readonly unknown[]).includes(value);
}

function isValidKeyCode(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 24 && /^[A-Za-z0-9]+$/.test(v);
}

export function loadSettings(gfx: GfxPreset, storage?: StorageAdapter): Settings {
  const settings = defaultSettings(gfx);
  try {
    const data = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '{}');
    if (data?.gfx === 'low' || data?.gfx === 'high') settings.gfx = data.gfx;
    for (const key of [
      'shadows', 'bloom', 'vignette', 'drivingFx', 'speedFx', 'muted',
      'driftCamera', 'fpsCounter', 'rumble', 'reducedMotion',
    ] as const) {
      if (typeof data?.[key] === 'boolean') settings[key] = data[key];
    }
    if (includes(idlePowerSettings, data?.idlePowerSaver)) settings.idlePowerSaver = data.idlePowerSaver;
    else if (typeof data?.idlePowerSaver === 'boolean') settings.idlePowerSaver = data.idlePowerSaver ? '3m' : 'off';
    if (includes(motionBlurLevels, data?.motionBlur)) settings.motionBlur = data.motionBlur;
    if (includes(speedFovLevels, data?.speedFov)) settings.speedFov = data.speedFov;
    if (includes(cameraShakeLevels, data?.cameraShake)) settings.cameraShake = data.cameraShake;
    if (includes(speedUnits, data?.speedUnit)) settings.speedUnit = data.speedUnit;
    if (includes(hudLayouts, data?.hudLayout)) settings.hudLayout = data.hudLayout;
    if (includes(difficulties, data?.defaultDifficulty)) settings.defaultDifficulty = data.defaultDifficulty;
    if (includes(gamepadLayouts, data?.gamepadLayout)) settings.gamepadLayout = data.gamepadLayout;
    for (const key of ['master', 'music', 'sfx', 'engine', 'opponents', 'ambience', 'rumbleStrength'] as const) {
      if (includes(levels, data?.[key])) settings[key] = data[key];
    }
    // Previously SFX controlled the whole mix. Respect the old attenuation on first load.
    if (data?.engine === undefined && includes(levels, data?.sfx)) {
      for (const key of ['engine', 'opponents', 'ambience'] as const)
        settings[key] = Math.round(settings[key] * settings.sfx / 1000) * 10;
    }
    if (includes(distances, data?.distance)) settings.distance = data.distance;
    if (includes(fovs, data?.fov)) settings.fov = data.fov;
    if (includes(stickDeadzones, data?.stickDeadzone)) settings.stickDeadzone = data.stickDeadzone;
    if (includes(triggerDeadzones, data?.triggerDeadzone)) settings.triggerDeadzone = data.triggerDeadzone;
    if (includes(steerCurves, data?.steerCurve)) settings.steerCurve = data.steerCurve;
    if (data?.keyBindings && typeof data.keyBindings === 'object') {
      const next = { ...DEFAULT_KEY_BINDINGS };
      for (const action of KEY_ACTIONS) {
        const code = (data.keyBindings as Record<string, unknown>)[action];
        if (isValidKeyCode(code)) next[action] = code;
      }
      settings.keyBindings = next;
    }
    if (typeof data?.playerName === 'string') {
      settings.playerName = data.playerName.trim().slice(0, 16);
    }
    if (typeof data?.relayUrl === 'string') {
      const trimmed = data.relayUrl.trim().slice(0, 160);
      if (trimmed === '' || /^wss?:\/\//i.test(trimmed)) settings.relayUrl = trimmed;
    }
  } catch { /* Corrupt or unavailable storage uses defaults. */ }
  return settings;
}

export function saveSettings(settings: Settings, storage?: StorageAdapter) {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(settings)); }
  catch { /* Settings still apply for this session. */ }
}

const MOTION_BLUR_STRENGTH: Record<MotionBlurLevel, number> = { off: 0, subtle: 0.02, full: 0.04 };
const SPEED_FOV_VALUES: Record<SpeedFovLevel, readonly [number, number]> = {
  off: [0, 0],
  subtle: [7, 5],
  full: [14, 10],
};
const CAMERA_SHAKE_VALUES: Record<CameraShakeLevel, readonly [number, number]> = {
  off: [0, 0],
  low: [0.025, 0.02],
  normal: [0.05, 0.04],
  high: [0.08, 0.065],
};

/** Pushes persisted settings onto the live mutable config objects. Node-safe. */
export function applySettingsConfig(settings: Settings, muteLocked = false) {
  const reduced = settings.reducedMotion;
  RENDER.shadowEnabled = settings.shadows;
  RENDER.bloomEnabled = settings.bloom;
  RENDER.vignetteEnabled = settings.vignette;
  MOTION_BLUR.enabled = !reduced && settings.motionBlur !== 'off';
  MOTION_BLUR.strength = reduced ? 0 : MOTION_BLUR_STRENGTH[settings.motionBlur];
  DRIVING_FX.enabled = settings.drivingFx;
  FX.enabled = settings.speedFx;

  AUDIO.muted = muteLocked || settings.muted;
  AUDIO.master = settings.master / 100;
  AUDIO.music = settings.music / 100;
  AUDIO.effects = (settings.sfx / 100) * 1.35;
  AUDIO.engine = settings.engine / 100;
  AUDIO.opponents = settings.opponents / 100;
  AUDIO.ambience = settings.ambience / 100;

  CAMERA.distance = settings.distance;
  CAMERA.baseFov = settings.fov;
  const [speedFov, nitroFov] = reduced ? ([0, 0] as const) : SPEED_FOV_VALUES[settings.speedFov];
  CAMERA.speedFov = speedFov;
  CAMERA.nitroFov = nitroFov;
  const [shakeAmount, shakeBoost] = reduced ? ([0, 0] as const) : CAMERA_SHAKE_VALUES[settings.cameraShake];
  CAMERA.shakeAmount = shakeAmount;
  CAMERA.shakeBoost = shakeBoost;
  CAMERA.driftSwing = !reduced && settings.driftCamera ? 0.3 : 0;
  CAMERA.driftRoll = !reduced && settings.driftCamera ? 0.03 : 0;

  HUD.speedUnit = settings.speedUnit;
  HUD.layout = settings.hudLayout;
  HUD.fpsCounter = settings.fpsCounter;

  INPUT.rumbleEnabled = settings.rumble;
  INPUT.rumbleStrength = settings.rumbleStrength / 100;
  INPUT.stickDeadzone = settings.stickDeadzone / 100;
  INPUT.steerCurve = settings.steerCurve;
  INPUT.triggerDeadzone = settings.triggerDeadzone / 100;
  INPUT.gamepadLayout = settings.gamepadLayout;
  Object.assign(INPUT.keyBindings, settings.keyBindings);
}
