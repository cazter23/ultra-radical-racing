import { expect, it } from 'vitest';
import { AUDIO } from '../src/audio/audioConfig';
import { CAMERA } from '../src/camera/cameraConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { HUD } from '../src/game/raceConfig';
import { convertSpeed } from '../src/game/systems/raceHudFormat';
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
import { LOOK_PRESET_IDS } from '../src/render/lookPresets';
import { TRACKS } from '../src/tracks/registry';
import { createKbdNavTracker, launchesRace, persistedSettings } from '../src/ui/app';
import { cachedLayout, circuitPrintSvg, layout, loading } from '../src/ui/circuit';
import { edition, panorama } from '../src/ui/courseArt';
import { MODE_UI_PLUGINS, createModeFrameSystems, getModeUiPlugin } from '../src/ui/modeUi';
import { mainMenu, pause, resolveResultsSummary, settings, title } from '../src/ui/screens';
import { buildRoomInviteUrl, closeActiveRelay, getActiveRelay, launchOnlineRace, mpLobbyScreen, normalizeRoomCode, onlineRoomScreen, roomCodeFromSearch } from '../src/ui/screens/mpLobby';
import { setRelay } from '../src/ui/screens/mpSession';
import {
  computeRisk,
  estimateFirstPlacePurse,
  estimatePodiumPurses,
  estimateRaceDurationSec,
  formatDurationApprox,
  riskDeltaForOption,
} from '../src/meta/economy';
import { applyFairPlayLoadout, carSpecSummary, connectedGamepadIndices, paintHex } from '../src/ui/screens/mpWidgets';
import { splitCarNameBadge, splitSetup } from '../src/ui/screens/splitSetup';
import { getSplitSetupDraft, resetSplitSetupDraft } from '../src/ui/screens/splitSetup';
import { DEFAULT_CAR } from '../src/car/cars';
import { CUSTOM_SLOTS, TUNE_SLOTS } from '../src/car/customization';
import { TUNE_SLOTS as ECONOMY_TUNE_SLOTS } from '../src/meta/economy';
import { garageBuildSummary, garageTelemetry, liveryUsesAccent } from '../src/ui/setup';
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

it('launches a race from race flags, including ?look= and ?mode=, unless ?menu is set', () => {
  const p = (q: string) => new URLSearchParams(q);
  expect(launchesRace(p('?look=night&mute'))).toBe(true);
  expect(launchesRace(p('?track=test'))).toBe(true);
  expect(launchesRace(p('?mode=race'))).toBe(true);
  expect(launchesRace(p('?mode=race&menu'))).toBe(false);
  expect(launchesRace(p('?look=night&menu'))).toBe(false);
  expect(launchesRace(p('?mute&gfx=low'))).toBe(false);
});

it('registers MODE_UI_PLUGINS for race and returns no extra frame systems for race', () => {
  expect(MODE_UI_PLUGINS.race.id).toBe('race');
  expect(getModeUiPlugin('race')).toBe(MODE_UI_PLUGINS.race);
  expect(getModeUiPlugin('toString' as never)).toBe(MODE_UI_PLUGINS.race);
  expect(createModeFrameSystems({
    setup: { trackId: 'c1-shinkai-bay', mode: 'race', laps: 3, entrants: [] },
    world: {} as never,
    bus: {} as never,
    scene: {} as never,
    camera: {} as never,
  })).toEqual([]);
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
      engine: AUDIO.engine, opponents: AUDIO.opponents, ambience: AUDIO.ambience,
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

it('resolves results podium summary accurately for SP, online MP, and local splitscreen', () => {
  // Single-player uses local player's position
  expect(resolveResultsSummary({
    isMp: false, isOnline: false, localPosition: 1, winnerPosition: 1, winnerIsHuman: true, winnerName: 'YOU', bestHumanPosition: 1,
  })).toEqual({ place: 1, label: 'Victory', isWin: true, sfxPlace: 1 });
  expect(resolveResultsSummary({
    isMp: false, isOnline: false, localPosition: 3, winnerPosition: 1, winnerIsHuman: false, winnerName: 'REN', bestHumanPosition: 3,
  })).toEqual({ place: 3, label: 'Finish', isWin: false, sfxPlace: 3 });

  // Online MP shows each player's own finishing place & SFX tier instead of always 1st
  expect(resolveResultsSummary({
    isMp: true, isOnline: true, localPosition: 4, winnerPosition: 1, winnerIsHuman: true, winnerName: 'HOST', bestHumanPosition: 1,
  })).toEqual({ place: 4, label: 'Finish', isWin: false, sfxPlace: 4 });
  expect(resolveResultsSummary({
    isMp: true, isOnline: true, localPosition: 1, winnerPosition: 1, winnerIsHuman: true, winnerName: 'GUEST', bestHumanPosition: 1,
  })).toEqual({ place: 1, label: 'Victory', isWin: true, sfxPlace: 1 });

  // Local splitscreen celebrates a human winner, or reports AI Victory without win burst
  expect(resolveResultsSummary({
    isMp: true, isOnline: false, localPosition: 2, winnerPosition: 1, winnerIsHuman: true, winnerName: 'P2', bestHumanPosition: 1,
  })).toEqual({ place: 1, label: 'P2 Victory', isWin: true, sfxPlace: 1 });
  expect(resolveResultsSummary({
    isMp: true, isOnline: false, localPosition: 3, winnerPosition: 1, winnerIsHuman: false, winnerName: 'REN', bestHumanPosition: 2,
  })).toEqual({ place: 2, label: 'AI Victory', isWin: false, sfxPlace: 2 });
});

it('normalizes room codes and preserves/resets splitscreen setup draft cleanly', () => {
  expect(normalizeRoomCode(' k9-tx! ')).toBe('K9TX');
  expect(normalizeRoomCode('ab12cd')).toBe('AB12');
  expect(normalizeRoomCode('---')).toBe('');

  resetSplitSetupDraft();
  const draft = getSplitSetupDraft();
  expect(draft.playerCount).toBe(2);
  draft.playerCount = 3;
  draft.trackId = 'c2-kurogane-ridge';
  draft.playerChoices[1].carId = 'vector-s';
  expect(getSplitSetupDraft().playerCount).toBe(3);
  expect(getSplitSetupDraft().trackId).toBe('c2-kurogane-ridge');
  expect(getSplitSetupDraft().playerChoices[1].carId).toBe('vector-s');

  resetSplitSetupDraft();
  expect(getSplitSetupDraft().playerCount).toBe(2);
  expect(getSplitSetupDraft().trackId).toBeUndefined();
});

it('builds and parses room invite links and guards host online race/rematch launch', () => {
  expect(roomCodeFromSearch('?room=k9tx&mute')).toBe('K9TX');
  expect(roomCodeFromSearch('?join=ab-12')).toBe('AB12');
  expect(roomCodeFromSearch('?room=ab')).toBe('');
  expect(roomCodeFromSearch('?mute')).toBe('');

  expect(buildRoomInviteUrl('https://user.github.io/ultra-radical-racing/?track=test#old', 'k9tx'))
    .toBe('https://user.github.io/ultra-radical-racing/?room=K9TX');
  expect(buildRoomInviteUrl('https://urr.example.com/', 'k9tx', 'wss://relay.example.com'))
    .toBe('https://urr.example.com/?room=K9TX&relay=wss%3A%2F%2Frelay.example.com');

  const sent: unknown[] = [];
  const started: unknown[] = [];
  const makeRelay = (isHost: boolean, peerCount: number) => ({
    isHost,
    peerId: 1,
    roomState: {
      code: 'K9TX',
      hostId: 1,
      phase: 'racing' as const,
      config: {
        trackId: 'c1-shinkai-bay', laps: 3, difficulty: 'normal' as const,
        look: 'night' as const, aiCount: 2, mpCatchup: false,
      },
      peers: Array.from({ length: peerCount }, (_, i) => ({
        peerId: i + 1, name: `P${i + 1}`, ready: true, rttMs: 12,
        loadout: { carId: 'shinkai-rs', slots: { paint: 'paint:sunset-orange' } },
      })),
    },
    sendJson: (msg: unknown) => { sent.push(msg); },
    onJson: () => () => {},
    onBinary: () => () => {},
  });
  const ctx = { start: (setup: unknown, net: unknown) => { started.push({ setup, net }); } };

  // Rejects non-host or < 2 peers
  expect(launchOnlineRace(makeRelay(false, 2) as never, ctx as never)).toBe(false);
  expect(launchOnlineRace(makeRelay(true, 1) as never, ctx as never)).toBe(false);
  expect(sent).toHaveLength(0);

  // Launches rematch with race:load + HostSession when host has >= 2 peers
  expect(launchOnlineRace(makeRelay(true, 2) as never, ctx as never)).toBe(true);
  expect(sent).toHaveLength(1);
  expect((sent[0] as { type: string }).type).toBe('race:load');
  expect(started).toHaveLength(1);
});

it('equalizes performance tunes in Stock Equal mode while preserving cosmetics and reporting class/stats', () => {
  const tunedLoadout = {
    carId: 'shinkai-rs',
    slots: {
      paint: 'paint:bay-blue',
      wing: 'wing:gt',
      engine: 'engine:radical',
      turbo: 'turbo:pro',
      tyres: 'tyres:street',
      drift: 'drift:pro',
    },
  };

  const stock = applyFairPlayLoadout(tunedLoadout, true);
  expect(stock.slots.paint).toBe('paint:bay-blue');
  expect(stock.slots.wing).toBe('wing:gt');
  expect(stock.slots.engine).toBe('engine:stock');
  expect(stock.slots.turbo).toBe('turbo:stock');
  expect(stock.slots.tyres).toBe('tyres:stock');
  expect(stock.slots.drift).toBe('drift:stock');

  const garage = applyFairPlayLoadout(tunedLoadout, false);
  expect(garage.slots.engine).toBe('engine:radical');
  expect(garage.slots.turbo).toBe('turbo:pro');

  expect(ECONOMY_TUNE_SLOTS).toBe(TUNE_SLOTS);
  const allTuned: { carId: string; slots: Record<string, string> } = {
    carId: 'shinkai-rs',
    slots: { ...tunedLoadout.slots, paint: 'paint:bay-blue' },
  };
  for (const key of TUNE_SLOTS) {
    allTuned.slots[key] = `${key}:radical`;
    expect(CUSTOM_SLOTS[key].default).toBe(`${key}:stock`);
  }
  const stockAll = applyFairPlayLoadout(allTuned, true);
  const garageAll = applyFairPlayLoadout(allTuned, false);
  for (const key of TUNE_SLOTS) {
    expect(stockAll.slots[key]).toBe(CUSTOM_SLOTS[key].default);
    expect(garageAll.slots[key]).toBe(`${key}:radical`);
  }

  const stockSpec = carSpecSummary(tunedLoadout, true);
  const tunedSpec = carSpecSummary(tunedLoadout, false);
  expect(stockSpec.className).toBe('Street');
  expect(stockSpec.tuneLabel).toBe('Stock');
  expect(stockSpec.tuned).toBe(false);
  expect(tunedSpec.tuneLabel).toBe('Tuned');
  expect(tunedSpec.tuned).toBe(true);
  expect(tunedSpec.ratings.speed).toBeGreaterThan(stockSpec.ratings.speed);
  expect(connectedGamepadIndices()).toEqual([]);

  // Single-word, hyphenated, two-word, and 3+ word car names split cleanly for splitscreen badges
  expect(splitCarNameBadge('Kitsune')).toEqual({ prefix: 'Kitsune', badge: null });
  expect(splitCarNameBadge('Helios-9')).toEqual({ prefix: 'Helios-9', badge: null });
  expect(splitCarNameBadge('Koru Spec-V')).toEqual({ prefix: 'Koru', badge: 'Spec-V' });
  expect(splitCarNameBadge('Aomi Shinkai RS')).toEqual({ prefix: 'Aomi Shinkai', badge: 'RS' });
  expect(splitCarNameBadge('  Sirocco  ')).toEqual({ prefix: 'Sirocco', badge: null });

  // Online launch enforces Stock Equal by default unless stockFairPlay is false
  const sent: { setup: { entrants: { driver: unknown; loadout?: { slots: Record<string, string> } }[] } }[] = [];
  const makeRelay = (stockFairPlay: boolean) => ({
    isHost: true,
    peerId: 1,
    roomState: {
      code: 'K9TX',
      hostId: 1,
      phase: 'lobby' as const,
      config: {
        trackId: 'c1-shinkai-bay', laps: 3, difficulty: 'normal' as const,
        look: 'night' as const, aiCount: 0, mpCatchup: false, stockFairPlay,
      },
      peers: [
        { peerId: 1, name: 'HOST', ready: true, rttMs: 10, loadout: tunedLoadout },
        { peerId: 2, name: 'GUEST', ready: true, rttMs: 14, loadout: tunedLoadout },
      ],
    },
    sendJson: (msg: unknown) => { sent.push(msg as never); },
    onJson: () => () => {},
    onBinary: () => () => {},
  });
  const ctx = { start: () => {} };
  expect(launchOnlineRace(makeRelay(true) as never, ctx as never)).toBe(true);
  expect(sent[0].setup.entrants[0].loadout?.slots.engine).toBe('engine:stock');
  expect(sent[0].setup.entrants[0].loadout?.slots.wing).toBe('wing:gt');

  expect(launchOnlineRace(makeRelay(false) as never, ctx as never)).toBe(true);
  expect(sent[1].setup.entrants[0].loadout?.slots.engine).toBe('engine:radical');
});

it('detaches global relay handlers on unexpected relay close and on closeActiveRelay', () => {
  let jsonDetached = 0;
  let closeDetached = 0;
  let closeCb: (() => void) | null = null;
  let closedCount = 0;
  const fakeRelay = {
    isHost: false,
    roomState: null,
    onJson: () => () => { jsonDetached++; },
    onClose: (cb: () => void) => { closeCb = cb; return () => { closeDetached++; }; },
    close: () => { closedCount++; },
  };
  const notices: string[] = [];
  let homeCalls = 0;
  const pushed: unknown[] = [];
  const ctx = {
    home: () => { homeCalls++; },
    nav: { push: (s: unknown) => { pushed.push(s); }, replace: () => {} },
    start: () => {},
  };
  setRelay(fakeRelay as never, ctx as never, {
    openLobby: () => ({}) as never,
    openRoom: (notice) => { notices.push(notice); return { notice } as never; },
  });
  expect(getActiveRelay()).toBe(fakeRelay);
  closeCb!();
  expect(getActiveRelay()).toBeNull();
  expect(jsonDetached).toBe(1);
  expect(closeDetached).toBe(1);
  expect(homeCalls).toBe(1);
  expect(notices).toEqual(['Connection to room relay lost.']);
  expect(pushed).toHaveLength(1);
  // Subsequent closeActiveRelay is a clean no-op (no double detach).
  closeActiveRelay();
  expect(jsonDetached).toBe(1);
  expect(closeDetached).toBe(1);
  expect(closedCount).toBe(0);
});

it('computes pre-race podium purses, inline risk deltas, race duration strings, and paint hex colors', () => {
  expect(riskDeltaForOption('difficulty', 'easy')).toBe(-0.3);
  expect(riskDeltaForOption('difficulty', 'normal')).toBe(0);
  expect(riskDeltaForOption('difficulty', 'hard')).toBe(0.5);
  expect(riskDeltaForOption('look', 'night')).toBe(0.15);
  expect(riskDeltaForOption('look', 'daylight')).toBe(0);
  expect(riskDeltaForOption('rivals', 0)).toBe(-0.4);
  expect(riskDeltaForOption('rivals', 2)).toBe(-0.15);
  expect(riskDeltaForOption('rivals', 5)).toBe(0.1);

  const opts = { laps: 3, difficulty: 'hard' as const, look: 'night' as const, rivals: 5 };
  const purses = estimatePodiumPurses(opts);
  expect(purses.first).toBe(estimateFirstPlacePurse(opts));
  expect(purses.first).toBeGreaterThan(purses.second);
  expect(purses.second).toBeGreaterThan(purses.third);
  expect(purses.multiplier).toBe(computeRisk(opts).multiplier);
  expect(estimatePodiumPurses({ ...opts, rivals: 0 })).toMatchObject({ second: 0, third: 0 });

  expect(formatDurationApprox(estimateRaceDurationSec(2650, 3, 70))).toMatch(/^~\d+:\d{2}$/);
  expect(formatDurationApprox(65)).toBe('~1:05');
  expect(paintHex('paint:sunset-orange')).toMatch(/^#[0-9a-f]{6}$/i);
  expect(paintHex('paint:missing')).toBe('#8899aa');
});

it('declares opaque 2D menu screens via screen.opaque and caches track length in layout', () => {
  const def = TRACKS.find((t) => t.id === 'c1-shinkai-bay')!;
  expect(loading(def, { trackId: def.id, mode: 'race', laps: 3, entrants: [] }).opaque).toBe(true);
  expect(splitSetup().opaque).toBe(true);
  expect(onlineRoomScreen().opaque).toBe(true);
  expect(mpLobbyScreen({ onJson: () => () => {} } as never).opaque).toBe(false);
  expect(Boolean(title().opaque)).toBe(false);
  expect(Boolean(mainMenu().opaque)).toBe(false);
  expect(Boolean(pause().opaque)).toBe(false);
  expect(Boolean(settings().opaque)).toBe(false);

  const built = layout(def);
  expect(cachedLayout(def)).toBe(built);
  expect(built.length).toBeGreaterThan(2000);
});

it('provides 4-look loading prints, panoramas, and editions for every selectable circuit', () => {
  const selectable = TRACKS.filter((t) => t.selectable);
  expect(selectable.length).toBeGreaterThanOrEqual(5);
  for (const def of selectable) {
    expect(edition(def).kana.length).toBeGreaterThan(0);
    const posters = new Set<string>();
    const landscapes = new Set<string>();
    for (const look of LOOK_PRESET_IDS) {
      const print = circuitPrintSvg(def.id, look);
      expect(print, `${def.id} (${look}) loading print`).toContain('class="race-print"');
      expect(print).toContain('</svg>');
      const pano = panorama(def, look);
      expect(pano, `${def.id} (${look}) panorama`).toContain('class="landscape"');
      expect(pano + print).not.toMatch(/NaN|undefined|Infinity/);
      posters.add(print!);
      landscapes.add(pano);
    }
    expect(posters.size).toBe(LOOK_PRESET_IDS.length);
    expect(landscapes.size).toBe(LOOK_PRESET_IDS.length);
  }
});

it('computes Garage telemetry in km/h or mph and identifies liveries that use Vinyl Color', () => {
  const kmh = garageTelemetry(DEFAULT_CAR.stats, 'kmh');
  expect(kmh.topSpeed).toMatch(/^22[23] km\/h$/);
  expect(kmh.boostSpeed).toBe('340 km/h');
  expect(kmh.boostSec).toBe('3.0s');

  const mph = garageTelemetry(DEFAULT_CAR.stats, 'mph');
  expect(mph.topSpeed).toMatch(/^13[89] mph$/);
  expect(mph.boostSpeed).toBe('211 mph');
  expect(mph.boostSec).toBe('3.0s');

  expect(liveryUsesAccent('clean')).toBe(false);
  expect(liveryUsesAccent('apex')).toBe(false);
  expect(liveryUsesAccent('full-carbon')).toBe(false);
  expect(liveryUsesAccent('stripes')).toBe(true);
  expect(liveryUsesAccent('skyline-twin')).toBe(true);
  expect(liveryUsesAccent('akiba-drift')).toBe(true);

  expect(garageBuildSummary({})).toBe('Stock build');
  expect(garageBuildSummary({ engine: 'engine:pro', bodyKit: 'kit:widebody', wing: 'wing:gt' })).toBe('Pro (1/4) · Widebody · GT Wing');
  expect(garageBuildSummary({
    engine: 'engine:radical', turbo: 'turbo:radical', tyres: 'tyres:radical', drift: 'drift:radical',
    livery: 'livery:kanjo',
  })).toBe('Radical Tune · Kanjo Slash');
});


it('suppresses hover until meaningful pointer movement or a click', () => {
  const tracker = createKbdNavTracker();
  expect(tracker.isKbdNav).toBe(false);
  tracker.onPointerMove(10, 10);
  expect(tracker.onNavInput()).toBe(true);
  expect(tracker.onPointerMove(10, 10)).toBe(true);
  expect(tracker.onPointerMove(12, 10)).toBe(true);
  expect(tracker.onPointerMove(13, 10)).toBe(true);
  expect(tracker.onPointerMove(14, 10)).toBe(false);
  tracker.onNavInput();
  expect(tracker.onPointerDown(14, 10)).toBe(false);
});

it('requires real movement on the first pointer event after navigation', () => {
  const tracker = createKbdNavTracker();
  tracker.onNavInput();
  expect(tracker.onPointerMove(100, 100)).toBe(true);
  expect(tracker.onPointerMove(104, 100)).toBe(false);
  const fresh = createKbdNavTracker();
  fresh.onNavInput();
  expect(fresh.onPointerMove(100, 100, 4, 0)).toBe(false);
});
