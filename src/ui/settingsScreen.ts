import { resolveLoadout } from '../car/customization';
import { getCar, ROSTER } from '../car/cars';
import {
  ARROW_KEY_BINDINGS, DEFAULT_KEY_BINDINGS, KEY_ACTIONS, type GamepadLayout, type KeyAction, type KeyBindings,
} from '../input/inputConfig';
import { formatKeyCode } from '../input/Keyboard';
import { setMenuInputPaused } from '../input/menu';
import { PLAYER_ACCENTS, SPLIT_PLAYER_PRESETS } from '../input/splitBindings';
import { clearAllGhosts } from '../meta/ghostStore';
import { exportGarage, importGarage, replaceGarageState, resetGarageState } from '../meta/garage';
import {
  cameraShakeLevels, defaultSettings, difficulties, distances, fovs, gamepadLayouts, hudLayouts,
  idlePowerSettings, levels, motionBlurLevels, speedFovLevels, speedUnits, steerCurves, stickDeadzones,
  triggerDeadzones, type IdlePowerSetting, type Settings,
} from '../meta/settings';
import {
  ACTION_LABELS, PAD_LABELS, renderGamepadSchematic, renderKeyboardHighlight, renderKeyboardSchematic,
  renderSplitKeyboardSchematic,
} from './controlsSchematics';
import { renderTabInstrument, type SettingsTabId } from './settingsInstruments';
import type { Screen } from './stack';
import { button, el, option, screen, tabs, wrap } from './widgets';

export type { SettingsTabId } from './settingsInstruments';
type KeyPreset = 'wasd' | 'arrows' | 'custom';

interface TabMeta {
  id: SettingsTabId;
  label: string;
  summary: string;
  keys: readonly (keyof Settings)[];
}

const TABS: readonly TabMeta[] = [
  {
    id: 'graphics', label: 'Graphics',
    summary: 'Visual quality, fullscreen, shadows, post-processing, and driving effects.',
    keys: ['gfx', 'shadows', 'bloom', 'vignette', 'motionBlur', 'drivingFx', 'fpsCounter'],
  },
  {
    id: 'audio', label: 'Audio',
    summary: 'Channel mix levels and master mute toggle.',
    keys: ['muted', 'master', 'music', 'engine', 'opponents', 'ambience', 'sfx'],
  },
  {
    id: 'camera', label: 'Camera & HUD',
    summary: 'Chase camera framing, field of view, shake, speed units, and HUD layout.',
    keys: ['distance', 'fov', 'speedFov', 'cameraShake', 'driftCamera', 'speedFx', 'speedUnit', 'hudLayout'],
  },
  {
    id: 'controls', label: 'Controls',
    summary: 'Gamepad layout, vibration, deadzones, steering response, and keyboard bindings.',
    keys: ['gamepadLayout', 'rumble', 'rumbleStrength', 'stickDeadzone', 'steerCurve', 'triggerDeadzone', 'keyBindings'],
  },
  {
    id: 'gameplay', label: 'General',
    summary: 'Comfort options, default Solo Race preferences, multiplayer server, and save data.',
    keys: ['reducedMotion', 'idlePowerSaver', 'defaultDifficulty', 'playerName', 'relayUrl'],
  },
];

const GFX_VALUES = ['low', 'high'] as const;
const BOOL_VALUES = [false, true] as const;
const KEY_PRESET_VALUES: readonly KeyPreset[] = ['wasd', 'arrows'];

function withoutMeter<T extends HTMLButtonElement>(row: T): T {
  row.classList.add('no-meter');
  return row;
}

function group(label: string, ...rows: HTMLButtonElement[]) {
  const section = el('section', 'settings-group');
  section.append(el('div', 'settings-group-label', label), ...rows);
  return section;
}

const ratio = (arr: readonly unknown[], v: unknown) =>
  arr.length > 1 ? Math.max(0, arr.indexOf(v)) / (arr.length - 1) : 0.5;

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const presetLabel = (v: KeyPreset) => v === 'wasd' ? 'WASD' : titleCase(v);
const pct = (v: number) => `${v}%`;
const distanceLabel = (v: number) => (v <= 6 ? `Close · ${v} m` : v >= 8.5 ? `Far · ${v} m` : `Standard · ${v} m`);
const curveLabel = (v: number) => (v <= 1.05 ? `${v.toFixed(1)} · Linear` : v >= 2.1 ? `${v.toFixed(1)} · Smooth` : v.toFixed(1));
const padLayoutLabel = (v: GamepadLayout) => (v === 'bumperNitro' ? 'Bumper Nitro' : titleCase(v));
const unitLabel = (v: 'kmh' | 'mph') => (v === 'mph' ? 'MPH' : 'KM/H');
const idleLabel = (v: IdlePowerSetting) => (v === 'off' ? 'Off' : `${v.slice(0, -1)} min`);

function detectKeyPreset(b: KeyBindings): KeyPreset {
  if (KEY_ACTIONS.every(k => b[k] === DEFAULT_KEY_BINDINGS[k])) return 'wasd';
  if (KEY_ACTIONS.every(k => b[k] === ARROW_KEY_BINDINGS[k])) return 'arrows';
  return 'custom';
}

export function settings(): Screen {
  let activeTab: SettingsTabId = 'graphics';
  let cancelListen: (() => void) | null = null;
  let unsubFs: (() => void) | null = null;
  let hwMode: 'keyboard' | 'gamepad' = 'keyboard';
  let activeAction: KeyAction | null = null;
  let highlightSplitPlayer: number | null = null;
  const resetSchematics = () => {
    hwMode = 'keyboard';
    activeAction = null;
    highlightSplitPlayer = null;
  };
  const stopListening = () => {
    cancelListen?.();
    cancelListen = null;
  };

  const base = screen('board settings', 'Settings', (body, ctx) => {
    const s = ctx.settings;
    let confirmResetProgress = false;
    let confirmResetAll = false;
    let bindingsView: 'solo' | 'split' = 'solo';
    let syncFullscreen: (() => void) | undefined;
    let syncKeyboardPreset: (() => void) | undefined;
    const overrides = new Map<HTMLElement, { tag: () => string; badge: HTMLElement }>();
    const refreshOverrides = () => {
      for (const [row, { tag, badge }] of overrides) {
        const value = tag();
        badge.textContent = value;
        badge.hidden = !value;
        if (value) row.dataset.overridden = value;
        else delete row.dataset.overridden;
      }
    };
    const reduced = () => s.reducedMotion ? 'REDUCED MOTION' : '';
    const highOnly = () => s.gfx === 'low' ? 'HIGH ONLY' : '';

    const tabButtons = new Map<SettingsTabId, HTMLButtonElement>();
    const tabBar = tabs(...TABS.map(tab => {
      const btn = button(tab.label, () => {
        if (activeTab === tab.id) return;
        stopListening();
        activeTab = tab.id;
        confirmResetProgress = false;
        bindingsView = 'solo';
        setResetAllConfirmation(false);
        ctx.playUiSfx?.('move');
        renderTab();
      });
      btn.dataset.noUiConfirm = '1';
      tabButtons.set(tab.id, btn);
      return btn;
    }));
    tabBar.classList.add('settings-tabs');
    const tabHint = el('span', 'settings-tab-hint');
    tabHint.append(el('kbd', 'key', 'Q / E'), el('kbd', 'pad', 'LB / RB'));
    tabBar.append(tabHint);

    const layout = el('div', 'settings-layout');
    const leftCol = el('div', 'settings-main');
    const panel = el('div', 'settings-panel');
    const detail = el('aside', 'settings-detail');
    const actions = el('div', 'settings-actions');

    const detailTitle = el('h2', '', '');
    const detailDesc = el('p', 'settings-desc', '');
    const detailNote = el('p', 'settings-note', '');
    const controlsWrap = el('div', 'settings-controls-ref');
    const diagram = el('span', 'instrument');
    const readout = el('div', 'settings-readout');
    readout.setAttribute('aria-live', 'polite');
    readout.append(detailTitle, detailDesc, detailNote);
    const preview = el('section', 'settings-stage');
    const header = el('header', 'settings-stage-header');
    const tag = el('b');
    const focusTag = el('span');
    header.append(tag, focusTag);
    preview.append(header, diagram);
    const telemetry = el('section', 'settings-telemetry');
    detail.append(preview, readout, telemetry, controlsWrap);
    let focusedKey = '';
    const renderInstrument = () => {
      if (activeTab === 'controls') {
        if (hwMode === 'gamepad') refreshSchematic();
        return;
      }
      const g = ctx.garage;
      const result = renderTabInstrument(activeTab, {
        settings: s, focusedKey,
        profile: {
          cash: g?.cash ?? 0, ownedCars: g?.ownedCars?.length ?? 0, totalCars: ROSTER.length,
          activeCarName: g?.activeCarId ? getCar(g.activeCarId).name : '—',
          activeCarId: g?.activeCarId, confirmReset: confirmResetProgress,
          paint: focusedKey === 'playerName' && g?.activeCarId
            ? resolveLoadout({ carId: g.activeCarId, slots: g.builds[g.activeCarId] ?? {} }).paint.base : undefined,
          fullscreen: Boolean(document.fullscreenElement),
        },
      });
      tag.textContent = result.tag;
      diagram.innerHTML = result.svg;
      telemetry.replaceChildren(...result.cells.map(cell => {
        const item = el('span', cell.hot ? 'hot' : '');
        item.append(el('small', '', cell.label), el('b', '', cell.value));
        return item;
      }));
    };

    const setDetail = (title: string, desc: string, note = '') => {
      detailTitle.textContent = title;
      detailDesc.textContent = desc;
      detailNote.textContent = note;
      detailNote.hidden = !note;
    };

    const focusInstrument = (key: string, title: string, keepKey = false) => {
      if (!keepKey) focusedKey = key;
      focusTag.textContent = 'Focus · ' + title;
      renderInstrument();
    };
    const bindDetail = (target: HTMLElement, describe: () => void, key?: string, keepKey = false) => {
      const activate = () => {
        describe();
        if (key) focusInstrument(key, detailTitle.textContent, keepKey);
      };
      target.addEventListener('focus', activate);
      target.addEventListener('pointerenter', () => {
        if (!document.body.classList.contains('kbd-nav')) activate();
      });
      return activate;
    };

    const row = <K extends keyof Settings>(
      name: string, values: readonly NoInfer<Settings[K] & (string | number | boolean)>[], key: K,
      desc: string, label?: (v: Settings[K]) => string, note = '', overridden?: () => string, onChange?: () => void,
    ) => {
      const current = s[key] as Settings[K] & (string | number | boolean);
      const opt = option(name, values, current, v => {
        if (typeof v === 'boolean') opt.dataset.toggle = String(v);
        s[key] = v;
        onChange?.();
        ctx.applySettings();
        refreshOverrides();
        ctx.playUiSfx?.('step', ratio(values, v));
        activate();
      }, label);
      if (overridden) {
        const badge = el('small', 'settings-override');
        opt.querySelector('b')?.append(badge);
        overrides.set(opt, { tag: overridden, badge });
      }
      if (typeof current === 'boolean') opt.dataset.toggle = String(current);
      const activate = bindDetail(opt, () => setDetail(name, desc, note), key);
      return opt;
    };
    const actionRow = (key: string, name: string, value: string, run: () => void, detail: string | (() => void)) => {
      const row = button('', () => {
        describe();
        run();
        focusInstrument(key, name);
      }, 'action-row');
      const badge = el('strong', 'settings-badge', value);
      row.append(el('b', '', name), badge);
      const describe = typeof detail === 'string' ? () => setDetail(name, detail) : detail;
      bindDetail(row, describe, key);
      return { row, badge };
    };

    const showBinding = (action: KeyAction) =>
      setDetail(ACTION_LABELS[action], `Bound to ${formatKeyCode(s.keyBindings[action])}. Select to rebind.`);
    const startRebind = (action: KeyAction, btn: HTMLButtonElement) => {
      stopListening();
      btn.focus();
      showHardware('keyboard', action);
      setMenuInputPaused(true);
      btn.textContent = 'Press key…';
      btn.classList.add('listening');
      setDetail(`Rebind ${ACTION_LABELS[action]}`, 'Press a key to bind it, or Esc to cancel.');
      const onKey = (e: KeyboardEvent) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === 'Escape') {
          stopListening();
          showBinding(action);
          return;
        }
        if (!/^[A-Za-z0-9]+$/.test(e.code)) return;
        const other = KEY_ACTIONS.find(key => key !== action && s.keyBindings[key] === e.code);
        if (other) s.keyBindings[other] = s.keyBindings[action];
        s.keyBindings[action] = e.code;
        stopListening();
        ctx.applySettings();
        ctx.playUiSfx?.('confirm');
        syncKeyboardPreset?.();
        refreshBindings();
        btn.focus();
        showBinding(action);
      };
      window.addEventListener('keydown', onKey, true);
      cancelListen = () => {
        setMenuInputPaused(false);
        window.removeEventListener('keydown', onKey, true);
        btn.textContent = formatKeyCode(s.keyBindings[action]);
        btn.classList.remove('listening');
      };
    };

    const soloBindings = el('div', 'settings-bindings');
    const stage = el('div', 'controls-stage');
    const status = el('span', 'controls-status');
    const svgHost = el('div', 'controls-svg');
    const flip = button('', () => {
      showHardware(hwMode === 'keyboard' ? 'gamepad' : 'keyboard', activeAction);
      ctx.playUiSfx?.('move');
    }, 'controls-hw-flip');
    flip.tabIndex = -1;
    flip.onpointerdown = event => event.preventDefault();
    flip.dataset.noUiConfirm = '1';
    stage.append(status, flip, svgHost);
    const bindingGrid = el('div', 'settings-binding-grid');
    soloBindings.append(stage, bindingGrid);
    const splitStage = el('div', 'controls-stage');
    const splitSvg = el('div', 'controls-svg');
    const splitGrid = el('div', 'settings-split-grid');
    const splitBindings = el('div', 'settings-split');
    splitStage.append(el('span', 'controls-status', 'Keyboard · P1–P4'), splitSvg);
    splitBindings.append(splitStage, splitGrid);
    const viewToggle = el('div', 'settings-view-toggle');
    const soloHelp = 'Select a keyboard binding to change it.';
    const splitHelp = 'Four keyboard zones for local play.';
    const selectView = (view: typeof bindingsView, playSfx = false) => {
      const changed = bindingsView !== view;
      stopListening();
      bindingsView = view;
      if (view === 'split') isolatePlayer(null);
      soloBindings.hidden = view !== 'solo';
      splitBindings.hidden = view !== 'split';
      soloView.setAttribute('aria-pressed', String(view === 'solo'));
      splitView.setAttribute('aria-pressed', String(view === 'split'));
      if (playSfx && changed) ctx.playUiSfx?.('move');
      setDetail(view === 'solo' ? 'Solo / Online' : 'Splitscreen', view === 'solo' ? soloHelp : splitHelp);
    };
    const soloView = button('Solo / Online', () => selectView('solo', true), 'settings-view');
    const splitView = button('Splitscreen', () => selectView('split', true), 'settings-view');
    for (const [view, help] of [[soloView, soloHelp], [splitView, splitHelp]] as const) {
      view.dataset.noUiConfirm = '1';
      bindDetail(view, () => setDetail(view.textContent, help));
    }
    viewToggle.append(soloView, splitView);
    controlsWrap.append(viewToggle, soloBindings, splitBindings);
    const bindings = KEY_ACTIONS.map(action => {
      const line = el('div', 'settings-binding');
      const keyBtn = button('', () => startRebind(action, keyBtn), 'keybind-btn');
      keyBtn.dataset.action = action;
      keyBtn.dataset.noUiConfirm = '1';
      bindDetail(keyBtn, () => describeBinding(action));
      keyBtn.addEventListener('blur', () => {
        if (keyBtn.classList.contains('listening')) stopListening();
      });
      const pad = el('span');
      line.append(el('b', '', ACTION_LABELS[action]), keyBtn, pad);
      bindingGrid.append(line);
      return { action, keyBtn, pad, line };
    });
    const refreshSchematic = () => {
      stage.dataset.hw = hwMode;
      const keyboard = hwMode === 'keyboard';
      status.textContent = keyboard ? `Keyboard · ${presetLabel(detectKeyPreset(s.keyBindings))}`
        : `Gamepad · ${padLayoutLabel(s.gamepadLayout)}`;
      const other = keyboard ? 'Gamepad' : 'Keyboard';
      flip.textContent = `↔ ${other}`;
      flip.setAttribute('aria-label', `Show ${other.toLowerCase()} schematic`);
      svgHost.innerHTML = keyboard ? renderKeyboardSchematic(s.keyBindings, activeAction)
        : renderGamepadSchematic(s.gamepadLayout, { stickDeadzone: s.stickDeadzone, steerCurve: s.steerCurve, activeAction,
          focusedKey, rumble: s.rumble, strength: s.rumbleStrength, trigger: s.triggerDeadzone });
    };
    const showHardware = (mode: typeof hwMode, action: KeyAction | null = null) => {
      if (hwMode === mode && activeAction === action) return;
      activeAction = action;
      const highlight = hwMode === mode && mode === 'keyboard' && svgHost.querySelector('.controls-key-highlight');
      if (highlight) highlight.innerHTML = renderKeyboardHighlight(s.keyBindings, action);
      hwMode = mode;
      if (!highlight) refreshSchematic();
      syncActiveBinding();
    };
    const syncActiveBinding = () =>
      bindings.forEach(({ line, action }) => line.classList.toggle('is-active', action === activeAction));
    const describeBinding = (action: KeyAction) => {
      showHardware('keyboard', action);
      showBinding(action);
    };
    const keycapBinding = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const action = target.closest('[data-key-action]')?.getAttribute('data-key-action');
      return action ? bindings.find(binding => binding.action === action) : undefined;
    };
    svgHost.addEventListener('pointerover', e => {
      if (document.body.classList.contains('kbd-nav')) return;
      const binding = keycapBinding(e.target);
      if (binding) describeBinding(binding.action);
    });
    svgHost.addEventListener('click', e => {
      const binding = keycapBinding(e.target);
      if (binding) startRebind(binding.action, binding.keyBtn);
    });
    const refreshBindings = () => {
      for (const { action, keyBtn, pad } of bindings) {
        const key = formatKeyCode(s.keyBindings[action]);
        keyBtn.textContent = key;
        keyBtn.title = key;
        keyBtn.setAttribute('aria-label', `${ACTION_LABELS[action]}: ${key}`);
        pad.textContent = PAD_LABELS[s.gamepadLayout][action];
      }
      refreshSchematic();
      syncActiveBinding();
    };
    const isolatePlayer = (player: number | null) => {
      highlightSplitPlayer = player;
      splitSvg.innerHTML = renderSplitKeyboardSchematic(highlightSplitPlayer);
    };
    SPLIT_PLAYER_PRESETS.forEach((preset, player) => {
      const card = el('div', 'settings-split-row');
      const badge = el('b', '', preset.label);
      badge.style.color = PLAYER_ACCENTS[player];
      card.append(badge, el('span', '', preset.summary));
      card.addEventListener('pointerenter', () => {
        if (!document.body.classList.contains('kbd-nav')) isolatePlayer(player);
      });
      card.addEventListener('pointerleave', () => {
        if (highlightSplitPlayer !== null) isolatePlayer(null);
      });
      splitGrid.append(card);
    });

    const buildRows = (tab: SettingsTabId): HTMLElement[] => {
      if (tab === 'graphics') {
        const fsSupported = typeof document.fullscreenEnabled === 'boolean' && document.fullscreenEnabled;
        const fsRow = option('Fullscreen', BOOL_VALUES, Boolean(document.fullscreenElement), on => {
          if (!fsSupported) return;
          activateFullscreen();
          syncFullscreen?.();
          const request = on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.();
          request?.catch(() => {}).finally(() => syncFullscreen?.());
          ctx.playUiSfx?.('step', on ? 1 : 0);
        });
        syncFullscreen = () => {
          const on = Boolean(document.fullscreenElement);
          fsRow.set(on);
          fsRow.dataset.toggle = String(on);
        };
        syncFullscreen();
        fsRow.disabled = !fsSupported;
        const activateFullscreen = bindDetail(fsRow, () => setDetail('Fullscreen', 'Toggle full-screen browser display mode.'), 'fullscreen');
        return [
          group('Display',
            row('Quality preset', GFX_VALUES, 'gfx', 'Controls render resolution, anti-aliasing and bloom resolution.',
              titleCase, 'High enables dynamic sun shadows and screen-edge motion blur.'),
            fsRow,
            row('FPS counter', BOOL_VALUES, 'fpsCounter', 'Shows a lightweight frame-rate readout in the top-right corner.'),
          ),
          group('Effects',
            row('Sun shadows', BOOL_VALUES, 'shadows', 'Dynamic directional shadows cast by cars and track structures.',
              undefined, 'Active when Quality Preset is set to High.', highOnly),
            row('Bloom', BOOL_VALUES, 'bloom', 'HDR glow around headlights, neon signage, sparks, and nitro exhaust flames.'),
            row('Vignette', BOOL_VALUES, 'vignette', 'Subtle edge framing around the screen perimeter.'),
            row('Motion blur', motionBlurLevels, 'motionBlur', 'High-speed radial edge blur and nitro punch.',
              titleCase, 'Requires High quality and Reduced motion off.', () => reduced() || highOnly()),
            row('Driving particles', BOOL_VALUES, 'drivingFx',
              'Tyre smoke, skid marks, sparks, wall scuffs, wake debris, and nitro trails.'),
          ),
        ];
      }
      if (tab === 'audio') {
        type Volume = 'master' | 'music' | 'engine' | 'opponents' | 'ambience' | 'sfx';
        const vol = (name: string, key: Volume, desc: string) =>
          row(name, levels, key, desc, pct, '', () => s.muted ? 'MUTED' : '');
        return [
          group('Output',
            row('Mute all', BOOL_VALUES, 'muted', 'Silence all game audio immediately (toggleable in race).'),
            vol('Master', 'master', 'Overall volume across every audio channel.'),
          ),
          group('Mix',
            vol('Music', 'music', 'Menu and race soundtrack volume.'),
            vol('Engine', 'engine', 'Player car engine and gear-shift volume.'),
            vol('Opponents', 'opponents', 'Nearby rival racer engine volume.'),
            vol('Ambience', 'ambience', 'City atmosphere, wind rush, and garage bay ambience.'),
            vol('Effects', 'sfx', 'Collisions, tyre screech, nitro burst, and menu UI sounds.'),
          ),
        ];
      }
      if (tab === 'camera') {
        return [
          group('Chase Camera',
            row('Camera distance', distances, 'distance', 'How far behind the car the chase camera sits.', distanceLabel),
            row('Base FOV', fovs, 'fov',
              'Base field of view at low speed. Higher values show more road and increase sense of speed.', v => `${v}°`),
            row('Speed & nitro FOV', speedFovLevels, 'speedFov',
              'How much the field of view widens at top speed and during nitro boost.', titleCase, '', reduced),
            row('Camera shake', cameraShakeLevels, 'cameraShake',
              'Intensity of high-speed and nitro camera vibration. Set to Off for a steady view.', titleCase, '', reduced),
            row('Drift camera', BOOL_VALUES, 'driftCamera',
              'Swings and slightly rolls the camera into slides so you can read the corner exit.', undefined, '', reduced),
            row('Speed-feel effects', BOOL_VALUES, 'speedFx',
              'Master switch for high-speed shake, launch kick, shift jolt, and wind streaks (toggleable in race).'),
          ),
          group('HUD',
            row('Speed units', speedUnits, 'speedUnit',
              'Switch the race speedometer between kilometres per hour (KM/H) and miles per hour (MPH).', unitLabel),
            withoutMeter(row('HUD layout', hudLayouts, 'hudLayout',
              'Full shows all race telemetry; Minimal hides timing tower and callouts; Off hides the HUD.',
              titleCase)),
          ),
        ];
      }
      if (tab === 'controls') {
        const presetRow = withoutMeter(option('Keyboard preset', KEY_PRESET_VALUES, detectKeyPreset(s.keyBindings), v => {
          s.keyBindings = { ...(v === 'wasd' ? DEFAULT_KEY_BINDINGS : ARROW_KEY_BINDINGS) };
          hwMode = 'keyboard';
          syncKeyboardPreset?.();
          ctx.applySettings();
          ctx.playUiSfx?.('step', ratio(KEY_PRESET_VALUES, v));
          refreshBindings();
        }, presetLabel));
        bindDetail(presetRow, () => {
          showHardware('keyboard');
          setDetail('Keyboard preset', 'Choose WASD or Arrows. Rebind individual keys to create a custom layout.');
        });
        const jump = actionRow('keyBindings', 'Key bindings', '', () => {
          selectView('solo');
          bindings[0]?.keyBtn.focus();
        }, () => {
          showHardware('keyboard');
          setDetail('Key bindings', 'Select to move to the keyboard binding grid.');
        });
        jump.row.classList.add('settings-bindings-jump');
        syncKeyboardPreset = () => {
          const preset = detectKeyPreset(s.keyBindings);
          presetRow.set(preset);
          jump.badge.textContent = `${presetLabel(preset)} · ${KEY_ACTIONS.length} KEYS ›`;
        };
        syncKeyboardPreset();
        const refreshGamepad = () => { hwMode = 'gamepad'; refreshSchematic(); };
        const padRows = [
          withoutMeter(row('Gamepad layout', gamepadLayouts, 'gamepadLayout',
            'Choose controller button layout for throttle, brake, nitro, and drift.', padLayoutLabel, '', undefined, () => {
              hwMode = 'gamepad';
              refreshBindings();
            })),
          row('Gamepad rumble', BOOL_VALUES, 'rumble',
            'Controller vibration on wall hits, car bumps, drifts, landings, and nitro.'),
          row('Rumble strength', levels, 'rumbleStrength',
            'Global intensity multiplier for all gamepad vibration effects.', pct, '', () => s.rumble ? '' : 'RUMBLE OFF'),
          row('Stick deadzone', stickDeadzones, 'stickDeadzone',
            'Inner left-stick zone ignored to prevent accidental steering drift.', pct, '', undefined, refreshGamepad),
          row('Steering curve', steerCurves, 'steerCurve',
            'Left-stick steering sensitivity curve. Higher values feel gentler near centre.',
            curveLabel, '', undefined, refreshGamepad),
          row('Trigger deadzone', triggerDeadzones, 'triggerDeadzone',
            'Inner LT/RT trigger travel ignored before brake or throttle registers.', pct),
        ];
        for (const padRow of padRows) bindDetail(padRow, () => showHardware('gamepad'));
        return [group('Keyboard', presetRow, jump.row), group('Gamepad', ...padRows)];
      }
      return buildGeneral();
    };
    const buildGeneral = () => {
      const exportBtn = actionRow('exportSave', 'Export save data', 'COPY CODE', () => {
        const json = exportGarage(ctx.garage);
        const showCopyPrompt = () => {
          window.prompt('Copy your garage backup code:', json);
          setDetail('Save exported', 'Backup code shown in prompt for manual copy.', 'Paste this code in Import save data to restore.');
        };
        if (!navigator.clipboard?.writeText) return showCopyPrompt();
        navigator.clipboard.writeText(json)
          .then(() => setDetail('Save exported', 'Garage backup code copied to your clipboard.', 'Paste this code in Import save data to restore.'))
          .catch(showCopyPrompt);
      }, 'Copies your garage cash, owned cars, parts, builds, and personal bests as a backup code.');

      const importBtn = actionRow('importSave', 'Import save data', 'PASTE CODE', () => {
        const raw = window.prompt('Paste garage backup code:');
        if (!raw) return;
        const parsed = importGarage(raw);
        if (!parsed) return setDetail('Import failed', 'The pasted text is not a valid URR garage save.',
          'No existing progress was changed.');
        replaceGarageState(ctx.garage, parsed);
        ctx.reloadGarage?.();
        setDetail('Save imported', 'Garage progress restored successfully.', `Cash: $${ctx.garage.cash.toLocaleString()}`);
      }, 'Restore a previously exported garage backup code.');

      const describeResetProgress = () => setDetail(
        'Reset garage progress',
        confirmResetProgress
          ? 'Select again to erase cash, cars, parts, builds, and personal bests.'
          : 'Restore a fresh starter garage. Requires two selections.',
        confirmResetProgress ? 'Export a backup if you want to restore this save later.' : '',
      );
      const resetProg = actionRow('resetProg', 'Reset garage progress', 'WIPE', () => {
        confirmResetProgress = !confirmResetProgress;
        resetProg.badge.textContent = confirmResetProgress ? 'CONFIRM?' : 'WIPE';
        resetProg.row.classList.toggle('danger', confirmResetProgress);
        if (confirmResetProgress) return describeResetProgress();
        resetGarageState(ctx.garage);
        clearAllGhosts();
        ctx.reloadGarage?.();
        setDetail('Progress reset', 'Garage restored to fresh starter state.');
      }, describeResetProgress);

      resetProg.row.classList.add('wipe');
      const driver = actionRow('playerName', 'Driver name', s.playerName || 'DRIVER', () => {
        const next = window.prompt('Driver name', s.playerName || 'DRIVER');
        if (next === null) return;
        s.playerName = next.trim().slice(0, 16);
        driver.badge.textContent = s.playerName || 'DRIVER';
        ctx.applySettings();
      }, 'Name shown to other players in online rooms.');

      const relayBtn = actionRow('relayUrl', 'Multiplayer relay', s.relayUrl || 'DEFAULT', () => {
        const next = window.prompt('Custom server URL (ws:// or wss://, leave blank for default):', s.relayUrl);
        if (next === null) return;
        const trimmed = next.trim().slice(0, 160);
        if (trimmed !== '' && !/^wss?:\/\//i.test(trimmed)) {
          setDetail('Invalid server URL', 'Server URL must start with ws:// or wss:// (or leave blank for default).');
          return;
        }
        s.relayUrl = trimmed;
        relayBtn.badge.textContent = s.relayUrl || 'DEFAULT';
        ctx.applySettings();
        setDetail('Server updated', `Multiplayer server set to: ${s.relayUrl || 'Default'}`);
      }, () => setDetail(
        'Multiplayer server', 'Connect to a custom online multiplayer server (leave blank for default).',
      ));

      return [
        group('Comfort & Defaults',
          row('Reduced motion', BOOL_VALUES, 'reducedMotion',
            'Overrides motion blur, speed FOV, camera shake, drift roll, and menu transitions.'),
          row('Idle power saver', idlePowerSettings, 'idlePowerSaver',
            'Throttles unfocused menus, enters low-power standby after the chosen delay (or when hidden), and auto-pauses idle solo races.', idleLabel),
          withoutMeter(row('Default difficulty', difficulties, 'defaultDifficulty',
            'Default rival AI pace pre-selected in Solo Race options.', titleCase)),
        ),
        group('Profile & Save Data', driver.row, exportBtn.row, importBtn.row, resetProg.row),
        group('Network', relayBtn.row),
      ];
    };
    const resetTab = () => {
      setResetAllConfirmation(false);
      confirmResetProgress = false;
      stopListening();
      const meta = TABS.find(t => t.id === activeTab)!;
      const defaults = defaultSettings(s.gfx);
      const restore = <K extends keyof Settings>(key: K) => { s[key] = defaults[key]; };
      for (const key of meta.keys) if (key !== 'gfx') restore(key);
      ctx.applySettings();
      renderTab('resetTab');
      setDetail('Tab reset', `Defaults restored for ${meta.label}.`, activeTab === 'graphics' ? 'Quality preset was preserved.' : '');
    };
    const describeResetAll = () => {
      const message = confirmResetAll ? 'Select again to restore settings across all five tabs.'
        : 'Restore defaults across all five tabs.';
      setDetail('Reset all', message, 'Quality preset is preserved.');
    };
    const resetTabBtn = button('Reset tab', resetTab, 'secondary');
    const resetAllBtn = button('Reset all', () => {
      if (!confirmResetAll) {
        setResetAllConfirmation(true);
        focusInstrument('resetAll', 'Reset all', true);
        return describeResetAll();
      }
      setResetAllConfirmation(false);
      confirmResetProgress = false;
      stopListening();
      Object.assign(s, defaultSettings(s.gfx));
      ctx.applySettings();
      renderTab('resetAll');
      setDetail('Settings reset', 'Defaults restored across all five tabs.', 'Quality preset was preserved.');
    }, 'secondary');
    const setResetAllConfirmation = (confirm: boolean) => {
      confirmResetAll = confirm;
      resetAllBtn.textContent = confirm ? 'Confirm reset all?' : 'Reset all';
      resetAllBtn.classList.toggle('danger', confirm);
    };
    const doneBtn = button('Done', () => ctx.nav.pop(), 'primary');
    bindDetail(resetTabBtn, () => setDetail(
      'Reset tab', 'Restore options in the current category to their defaults.',
      activeTab === 'graphics' ? 'Quality preset is preserved.' : '',
    ), 'resetTab', true);
    bindDetail(resetAllBtn, describeResetAll, 'resetAll', true);
    bindDetail(doneBtn, () => setDetail('Done', 'Close Settings and return to the previous screen.'), 'done', true);
    actions.append(resetTabBtn, resetAllBtn, doneBtn);

    const renderTab = (reset?: 'resetTab' | 'resetAll') => {
      resetSchematics();
      const meta = TABS.find(t => t.id === activeTab)!;
      for (const [id, btn] of tabButtons) {
        const isActive = id === activeTab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
      const showControls = meta.id === 'controls';
      preview.hidden = telemetry.hidden = showControls;
      if (showControls) diagram.innerHTML = '';
      else svgHost.innerHTML = '';
      syncFullscreen = undefined;
      syncKeyboardPreset = undefined;
      overrides.clear();
      panel.replaceChildren(...buildRows(activeTab));
      refreshOverrides();
      controlsWrap.hidden = !showControls;
      detail.classList.toggle('show-controls', showControls);
      if (showControls) {
        selectView(bindingsView);
        refreshBindings();
      }
      setDetail(meta.label, meta.summary);
      if (reset) focusInstrument(meta.keys[0], reset === 'resetTab' ? 'Reset tab' : 'Reset all');
      else {
        const firstLabel = panel.querySelector('b')?.firstChild?.textContent?.trim();
        focusInstrument(meta.keys[0], firstLabel || meta.label);
      }
    };
    const onFsChange = () => { syncFullscreen?.(); renderInstrument(); };
    document.addEventListener('fullscreenchange', onFsChange);
    unsubFs = () => document.removeEventListener('fullscreenchange', onFsChange);
    leftCol.append(panel, actions);
    layout.append(leftCol, detail);
    body.append(tabBar, layout);
    renderTab();
  }, undefined, {
    onNavigate(action, { all, active, cycle }) {
      const tabButtons = all.filter(b => b.closest('.tabs'));
      const panelBtns = all.filter(b => b.closest('.settings-panel'));
      const actionBtns = all.filter(b => b.closest('.settings-actions'));
      const viewBtns = all.filter(b => b.classList.contains('settings-view'));
      const keyBtns = all.filter(b => b.classList.contains('keybind-btn'));
      const jump = panelBtns.find(b => b.classList.contains('settings-bindings-jump'));
      const focus = (button: typeof active | undefined) => {
        button?.focus();
        return true;
      };
      const activeTabBtn = tabButtons.find(b => b.classList.contains('active'));
      const direction = action === 'left' ? -1 : 1;
      const horizontal = action === 'left' || action === 'right';
      const vIdx = viewBtns.indexOf(active);
      if (vIdx >= 0) {
        if (horizontal) {
          const next = viewBtns[vIdx + direction];
          next?.click();
          return focus(next ?? (action === 'left' ? jump : undefined));
        }
        if (action === 'down') return focus(keyBtns[0] ?? actionBtns[0]);
        if (action === 'up') return focus(jump ?? activeTabBtn ?? tabButtons[0]);
      }
      const activeView = viewBtns.find(b => b.getAttribute('aria-pressed') === 'true');
      const kIdx = keyBtns.indexOf(active);
      if (kIdx >= 0) {
        if (action === 'up') return focus(keyBtns[kIdx - 2] ?? activeView ?? jump);
        if (action === 'down') return focus(keyBtns[kIdx + 2] ?? actionBtns[0]);
        if (action === 'left') return focus(kIdx % 2 ? keyBtns[kIdx - 1] : jump);
        if (action === 'right') return focus(kIdx % 2 ? undefined : keyBtns[kIdx + 1]);
      }
      if (tabButtons.includes(active)) {
        if (horizontal) {
          const nextTab = tabButtons[wrap(tabButtons.indexOf(active) + direction, tabButtons.length)];
          nextTab.click();
          return focus(nextTab);
        }
        if (action === 'down') return focus(panelBtns[0] ?? actionBtns[0]);
        if (action === 'up') return focus(actionBtns[0] ?? panelBtns.at(-1));
      }
      const panelIdx = panelBtns.indexOf(active);
      if (panelIdx >= 0) {
        if (active === jump && action === 'right') return focus(viewBtns[0]);
        if (horizontal && cycle(active, direction)) return true;
        if (action === 'up') return focus(panelBtns[panelIdx - 1] ?? activeTabBtn ?? tabButtons[0]);
        if (action === 'down') return focus(panelBtns[panelIdx + 1] ?? actionBtns[0]);
      }
      if (actionBtns.includes(active)) {
        if (horizontal) return focus(actionBtns[wrap(actionBtns.indexOf(active) + direction, actionBtns.length)]);
        if (action === 'up') return focus(panelBtns.at(-1) ?? activeTabBtn);
        if (action === 'down') return focus(activeTabBtn ?? tabButtons[0]);
      }
      return false;
    },
  });

  return {
    mount: base.mount,
    onInput: action => { if (!cancelListen) base.onInput?.(action); },
    unmount() {
      stopListening();
      resetSchematics();
      unsubFs?.();
      unsubFs = null;
      base.unmount();
    },
  };
}
