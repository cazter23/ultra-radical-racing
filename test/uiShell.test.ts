import { expect, it } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import { CAMERA } from '../src/camera/cameraConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { HUD } from '../src/game/raceConfig';
import { convertSpeed } from '../src/game/systems/raceHud';
import { rumbleSystem, stopRumble } from '../src/game/systems/rumble';
import type { World } from '../src/game/world';
import { GAMEPAD_BUTTON, mapGamepad } from '../src/input/gamepad';
import { ARROW_KEY_BINDINGS, DEFAULT_KEY_BINDINGS, INPUT } from '../src/input/inputConfig';
import { emptyInput, formatKeyCode, readKeyboardDrive, resolvePressCode } from '../src/input/Keyboard';
import type { RumbleActuator } from '../src/input/PlayerInput';
import { exportGarage, importGarage, loadGarage, resetGarageState } from '../src/meta/garage';
import { applySettingsConfig, defaultSettings, loadSettings, saveSettings } from '../src/meta/settings';
import { DRIVING_FX } from '../src/render/fx/drivingFxConfig';
import { MOTION_BLUR, RENDER } from '../src/render/renderConfig';
import { launchesRace, persistedSettings } from '../src/ui/app';
import { wrap } from '../src/ui/widgets';

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

it('keeps the saved graphics preset when ?gfx= overrides it for the session', () => {
  const storage = memoryStorage();
  saveSettings({ ...loadSettings('high', storage), gfx: 'high', master: 50 }, storage);

  // Session launched with ?gfx=low: the live settings show low, storage keeps high.
  const settings = loadSettings('high', storage);
  const savedGfx = settings.gfx;
  settings.gfx = 'low';
  settings.master = 30;
  saveSettings(persistedSettings(settings, savedGfx), storage);
  expect(settings.gfx).toBe('low');
  expect(loadSettings('high', storage)).toMatchObject({ gfx: 'high', master: 30 });

  // Without an override the chosen preset is stored, and the live object is never aliased.
  const plain = persistedSettings(settings);
  expect(plain).toEqual(settings);
  expect(plain).not.toBe(settings);
});

it('launches a race from race flags, including ?look=, unless ?menu is set', () => {
  const p = (q: string) => new URLSearchParams(q);
  expect(launchesRace(p('?look=night&mute'))).toBe(true);
  expect(launchesRace(p('?track=test'))).toBe(true);
  expect(launchesRace(p('?look=night&menu'))).toBe(false);
  expect(launchesRace(p('?mute&gfx=low'))).toBe(false);
});

it('wraps focus indices in both directions', () => {
  expect(wrap(-1, 4)).toBe(3);
  expect(wrap(4, 4)).toBe(0);
  expect(wrap(-5, 4)).toBe(3);
  expect(wrap(2, 4)).toBe(2);
});

it('stops pad rumble on dispose and race reset, and tolerates actuators without reset', () => {
  let resets = 0;
  const actuator: RumbleActuator = { playEffect: () => undefined, reset: () => { resets++; return Promise.reject(new Error('x')); } };
  const world = { player: {}, resetHooks: [] as (() => void)[] } as unknown as World;
  const system = rumbleSystem(world, new EventBus<GameEvents>(), () => actuator);
  for (const hook of world.resetHooks) hook();
  expect(resets).toBe(1);
  system.dispose!();
  expect(resets).toBe(2);

  expect(() => stopRumble(null)).not.toThrow();
  expect(() => stopRumble({ playEffect: () => undefined })).not.toThrow();
  expect(() => stopRumble({ playEffect: () => undefined, reset: () => { throw new Error('unsupported'); } })).not.toThrow();
});

it('round trips expanded settings and applies them to live config objects', () => {
  const storage = memoryStorage();
  const custom = {
    ...defaultSettings('high'),
    shadows: false,
    bloom: false,
    vignette: false,
    motionBlur: 'subtle' as const,
    drivingFx: false,
    speedFx: false,
    muted: false,
    master: 40,
    music: 20,
    sfx: 50,
    engine: 60,
    opponents: 30,
    ambience: 10,
    engineVoice: 'electric' as const,
    distance: 8.5,
    fov: 76,
    speedFov: 'off' as const,
    cameraShake: 'low' as const,
    driftCamera: false,
    rumble: false,
    rumbleStrength: 40,
    stickDeadzone: 20,
    steerCurve: 2.2,
    triggerDeadzone: 15,
  };
  saveSettings(custom, storage);
  expect(loadSettings('low', storage)).toEqual(custom);

  // Invalid values for new fields fall back cleanly to defaults.
  storage.setItem('urr.settings.v1', JSON.stringify({
    shadows: 'yes', motionBlur: 'ultra', engineVoice: 'diesel', fov: 120, stickDeadzone: 99, steerCurve: 9,
  }));
  expect(loadSettings('high', storage)).toEqual(defaultSettings('high'));

  const snap = {
    render: { shadowEnabled: RENDER.shadowEnabled, bloomEnabled: RENDER.bloomEnabled, vignetteEnabled: RENDER.vignetteEnabled },
    blur: { enabled: MOTION_BLUR.enabled, strength: MOTION_BLUR.strength },
    drivingFx: DRIVING_FX.enabled,
    fx: FX.enabled,
    audio: {
      muted: AUDIO.muted, master: AUDIO.master, music: AUDIO.music, effects: AUDIO.effects,
      engine: AUDIO.engine, opponents: AUDIO.opponents, ambience: AUDIO.ambience, engineVoice: AUDIO.engineVoice,
    },
    camera: {
      distance: CAMERA.distance, baseFov: CAMERA.baseFov, speedFov: CAMERA.speedFov, nitroFov: CAMERA.nitroFov,
      shakeAmount: CAMERA.shakeAmount, shakeBoost: CAMERA.shakeBoost, driftSwing: CAMERA.driftSwing, driftRoll: CAMERA.driftRoll,
    },
    input: {
      rumbleEnabled: INPUT.rumbleEnabled, rumbleStrength: INPUT.rumbleStrength,
      stickDeadzone: INPUT.stickDeadzone, steerCurve: INPUT.steerCurve, triggerDeadzone: INPUT.triggerDeadzone,
    },
  };
  try {
    applySettingsConfig(custom, true);
    expect(RENDER.shadowEnabled).toBe(false);
    expect(RENDER.bloomEnabled).toBe(false);
    expect(RENDER.vignetteEnabled).toBe(false);
    expect(MOTION_BLUR.enabled).toBe(true);
    expect(MOTION_BLUR.strength).toBe(0.02);
    expect(DRIVING_FX.enabled).toBe(false);
    expect(FX.enabled).toBe(false);
    expect(AUDIO.muted).toBe(true); // muteLocked overrides settings.muted = false
    expect(AUDIO.engineVoice).toBe('electric');
    expect(AUDIO.master).toBeCloseTo(0.4);
    expect(CAMERA.distance).toBe(8.5);
    expect(CAMERA.baseFov).toBe(76);
    expect(CAMERA.speedFov).toBe(0);
    expect(CAMERA.shakeAmount).toBe(0.025);
    expect(CAMERA.driftSwing).toBe(0);
    expect(INPUT.rumbleEnabled).toBe(false);
    expect(INPUT.rumbleStrength).toBeCloseTo(0.4);
    expect(INPUT.stickDeadzone).toBeCloseTo(0.2);
    expect(INPUT.steerCurve).toBe(2.2);
    expect(INPUT.triggerDeadzone).toBeCloseTo(0.15);
  } finally {
    Object.assign(RENDER, snap.render);
    Object.assign(MOTION_BLUR, snap.blur);
    DRIVING_FX.enabled = snap.drivingFx;
    FX.enabled = snap.fx;
    Object.assign(AUDIO, snap.audio);
    Object.assign(CAMERA, snap.camera);
    Object.assign(INPUT, snap.input);
  }
});

it('supports speed units, HUD layout, reduced motion, custom key bindings, gamepad layouts, and save export/import/reset', () => {
  expect(Math.round(convertSpeed(27.7778, 'kmh'))).toBe(100);
  expect(Math.round(convertSpeed(27.7778, 'mph'))).toBe(62);

  // Reduced motion clamps motion blur, speed FOV, shake, and drift swing.
  const prevHud = { ...HUD };
  const prevCam = { speedFov: CAMERA.speedFov, nitroFov: CAMERA.nitroFov, shakeAmount: CAMERA.shakeAmount, shakeBoost: CAMERA.shakeBoost, driftSwing: CAMERA.driftSwing, driftRoll: CAMERA.driftRoll };
  const prevBlur = { enabled: MOTION_BLUR.enabled, strength: MOTION_BLUR.strength };
  const prevPadLayout = INPUT.gamepadLayout;
  const prevKeys = { ...INPUT.keyBindings };
  try {
    const s = {
      ...defaultSettings('high'),
      speedUnit: 'mph' as const,
      hudLayout: 'minimal' as const,
      fpsCounter: true,
      reducedMotion: true,
      gamepadLayout: 'classic' as const,
      keyBindings: { ...ARROW_KEY_BINDINGS, nitro: 'KeyN', reset: 'KeyT' },
    };
    const storage = memoryStorage();
    saveSettings(s, storage);
    expect(loadSettings('low', storage)).toEqual(s);

    applySettingsConfig(s);
    expect(HUD.speedUnit).toBe('mph');
    expect(HUD.layout).toBe('minimal');
    expect(HUD.fpsCounter).toBe(true);
    expect(MOTION_BLUR.enabled).toBe(false);
    expect(MOTION_BLUR.strength).toBe(0);
    expect(CAMERA.speedFov).toBe(0);
    expect(CAMERA.shakeAmount).toBe(0);
    expect(CAMERA.driftSwing).toBe(0);
    expect(INPUT.gamepadLayout).toBe('classic');
    expect(INPUT.keyBindings.nitro).toBe('KeyN');
  } finally {
    Object.assign(HUD, prevHud);
    Object.assign(CAMERA, prevCam);
    Object.assign(MOTION_BLUR, prevBlur);
    INPUT.gamepadLayout = prevPadLayout;
    Object.assign(INPUT.keyBindings, prevKeys);
  }

  // Keyboard rebinding + fallback behavior
  const out = emptyInput();
  readKeyboardDrive(new Set(['ArrowUp', 'ArrowRight']), out, { ...DEFAULT_KEY_BINDINGS });
  expect(out.throttle).toBe(1);
  expect(out.steer).toBe(1);

  const rebound = { ...DEFAULT_KEY_BINDINGS, nitro: 'ArrowUp', reset: 'KeyT' };
  readKeyboardDrive(new Set(['ArrowUp']), out, rebound);
  expect(out.throttle).toBe(0);
  expect(out.nitro).toBe(true);
  expect(resolvePressCode('KeyT', rebound)).toBe('KeyR');
  expect(resolvePressCode('KeyR', rebound)).toBeNull();
  expect(formatKeyCode('ShiftLeft')).toBe('L-Shift');
  expect(formatKeyCode('KeyW')).toBe('W');

  // Gamepad layout presets
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[GAMEPAD_BUTTON.A] = { pressed: true, value: 1 };
  buttons[GAMEPAD_BUTTON.RB] = { pressed: true, value: 1 };
  mapGamepad({ axes: [0, 0], buttons }, out, { stickDeadzone: 0.12, steerCurve: 1.6, triggerDeadzone: 0.05, gamepadLayout: 'classic' });
  expect(out.throttle).toBe(1);
  expect(out.nitro).toBe(true);

  const buttons2 = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons2[GAMEPAD_BUTTON.RT] = { pressed: true, value: 1 };
  buttons2[GAMEPAD_BUTTON.LB] = { pressed: true, value: 1 };
  mapGamepad({ axes: [0, 0], buttons: buttons2 }, out, { stickDeadzone: 0.12, steerCurve: 1.6, triggerDeadzone: 0.05, gamepadLayout: 'bumperNitro' });
  expect(out.throttle).toBe(1);
  expect(out.nitro).toBe(true);

  // Garage export / import / reset
  const g = loadGarage(memoryStorage());
  g.cash = 42000;
  const exported = exportGarage(g);
  const imported = importGarage(exported);
  expect(imported?.cash).toBe(42000);
  expect(importGarage('{bad')).toBeNull();
  resetGarageState(g);
  expect(g.cash).not.toBe(42000);
});
