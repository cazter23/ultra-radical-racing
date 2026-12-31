import {
  ARROW_KEY_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  KEY_ACTIONS,
  type GamepadLayout,
  type KeyAction,
  type KeyBindings,
} from '../input/inputConfig';
import { formatKeyCode } from '../input/Keyboard';
import { setMenuInputPaused } from '../input/menu';
import { PLAYER_ACCENTS, SPLIT_PLAYER_PRESETS } from '../input/splitBindings';
import { exportGarage, importGarage, replaceGarageState, resetGarageState } from '../meta/garage';
import {
  cameraShakeLevels,
  defaultSettings,
  difficulties,
  distances,
  engineVoices,
  fovs,
  gamepadLayouts,
  hudLayouts,
  levels,
  motionBlurLevels,
  speedFovLevels,
  speedUnits,
  steerCurves,
  stickDeadzones,
  triggerDeadzones,
  type Settings,
} from '../meta/settings';
import type { Context, Screen } from './stack';
import { button, el, list, option, screen, tabs, wrap } from './widgets';

export type SettingsTabId = 'graphics' | 'audio' | 'camera' | 'controls' | 'gameplay';
type KeyPreset = 'wasd' | 'arrows' | 'custom';

interface TabMeta {
  id: SettingsTabId;
  label: string;
  summary: string;
  keys: readonly (keyof Settings)[];
}

const TABS: readonly TabMeta[] = [
  {
    id: 'graphics',
    label: 'Graphics',
    summary: 'Visual quality, fullscreen, shadows, post-processing, and driving effects.',
    keys: ['gfx', 'shadows', 'bloom', 'vignette', 'motionBlur', 'drivingFx', 'speedFx'],
  },
  {
    id: 'audio',
    label: 'Audio',
    summary: 'Channel mix levels, mute toggle, and player engine voice.',
    keys: ['muted', 'master', 'music', 'engine', 'opponents', 'ambience', 'sfx', 'engineVoice'],
  },
  {
    id: 'camera',
    label: 'Camera & HUD',
    summary: 'Chase camera framing, field of view, shake, speed units, and HUD layout.',
    keys: ['distance', 'fov', 'speedFov', 'cameraShake', 'driftCamera', 'speedUnit', 'hudLayout', 'fpsCounter'],
  },
  {
    id: 'controls',
    label: 'Controls',
    summary: 'Gamepad layout, vibration, deadzones, steering response, and keyboard bindings.',
    keys: ['gamepadLayout', 'rumble', 'rumbleStrength', 'stickDeadzone', 'steerCurve', 'triggerDeadzone', 'keyBindings'],
  },
  {
    id: 'gameplay',
    label: 'Gameplay',
    summary: 'Comfort options, default Quick Race preferences, multiplayer relay, and save data.',
    keys: ['reducedMotion', 'defaultDifficulty', 'playerName', 'relayUrl'],
  },
];

const ACTION_LABELS: Record<KeyAction, string> = {
  throttle: 'Accelerate',
  brake: 'Brake / Reverse',
  steerLeft: 'Steer left',
  steerRight: 'Steer right',
  handbrake: 'Drift',
  nitro: 'Nitro',
  reset: 'Reset car',
  fx: 'Effects',
  mute: 'Mute audio',
  engineVoice: 'Engine sound',
};

const PAD_LABELS: Record<GamepadLayout, Record<KeyAction, string>> = {
  standard: {
    throttle: 'RT', brake: 'LT', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'B / RB', nitro: 'A', reset: 'View', fx: 'Y', mute: '—', engineVoice: '—',
  },
  classic: {
    throttle: 'A', brake: 'X', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'B / LB', nitro: 'RB', reset: 'View', fx: 'Y', mute: '—', engineVoice: '—',
  },
  bumperNitro: {
    throttle: 'RT', brake: 'LT', steerLeft: 'Left stick', steerRight: 'Left stick',
    handbrake: 'RB / B', nitro: 'LB', reset: 'View', fx: 'Y', mute: '—', engineVoice: '—',
  },
};

const GFX_VALUES = ['low', 'high'] as const;
const BOOL_VALUES = [false, true] as const;
const KEY_PRESET_VALUES: readonly KeyPreset[] = ['wasd', 'arrows'];

const ratio = (arr: readonly unknown[], v: unknown) =>
  arr.length > 1 ? Math.max(0, arr.indexOf(v)) / (arr.length - 1) : 0.5;

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pct = (v: number) => `${v}%`;
const distanceLabel = (v: number) => (v <= 6 ? `Close · ${v} m` : v >= 8.5 ? `Far · ${v} m` : `Standard · ${v} m`);
const curveLabel = (v: number) => (v <= 1.05 ? `${v.toFixed(1)} · Linear` : v >= 2.1 ? `${v.toFixed(1)} · Smooth` : v.toFixed(1));
const padLayoutLabel = (v: GamepadLayout) => (v === 'bumperNitro' ? 'Bumper Nitro' : titleCase(v));
const unitLabel = (v: 'kmh' | 'mph') => (v === 'mph' ? 'MPH' : 'KM/H');

function detectKeyPreset(b: KeyBindings): KeyPreset {
  if (KEY_ACTIONS.every(k => b[k] === DEFAULT_KEY_BINDINGS[k])) return 'wasd';
  if (KEY_ACTIONS.every(k => b[k] === ARROW_KEY_BINDINGS[k])) return 'arrows';
  return 'custom';
}

function instrument(tab: SettingsTabId) {
  const drawings = {
    graphics: '<path d="M20 12H280V85H20ZM119 94H181M150 85V94M20 70L108 28L162 62L204 39L280 69M85 85L145 52M224 85L159 56"/><circle cx="239" cy="31" r="11"/>',
    audio: Array.from({ length: 30 }, (_, i) => {
      const h = 10 + 54 * Math.abs(Math.sin(i * .37) * Math.cos(i * .71));
      return `<path stroke-width="6" stroke-dasharray="4 3" d="M${20 + i * 9} 84v-${h}"/>`;
    }).join(''),
    camera: '<path d="M15 17H51V42H15ZM51 24L64 17V42L51 35M65 31L211 66M65 31L212 10M165 79V61L195 55L213 36H248L263 56L286 64V79H268M234 79H202M205 55H256"/><circle cx="188" cy="78" r="12"/><circle cx="253" cy="78" r="12"/>',
    controls: '<path d="M8 24H151V82H8ZM15 36H142M15 52H142M15 68H142" stroke-dasharray="11 3"/><path d="M190 29Q198 12 218 25H252Q272 12 280 29L291 75Q289 96 265 72L257 62H213L203 75Q179 96 180 73ZM199 42H221M210 31V53"/><circle cx="256" cy="48" r="4"/><circle cx="268" cy="37" r="4"/>',
    gameplay: '<path d="M19 87A78 78 0 0 1 175 87M97 87L149 41M31 85H45M97 21V36M48 39L60 51M153 85H163M201 19V91M201 20H278L264 38L278 55H201M220 20V55M242 20V55M201 38H264"/>',
  };
  return `<svg viewBox="0 0 300 100" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">${drawings[tab]}</svg>`;
}

export function settings(): Screen {
  let activeTab: SettingsTabId = 'graphics';
  let cancelListen: (() => void) | null = null;
  let unsubFs: (() => void) | null = null;

  const stopListening = () => {
    cancelListen?.();
    cancelListen = null;
  };

  const base = screen('board settings', 'Settings', (body, ctx) => {
    const s = ctx.settings;
    let confirmResetProgress = false;

    const tabButtons = new Map<SettingsTabId, HTMLButtonElement>();
    const tabBar = tabs(
      ...TABS.map(tab => {
        const btn = button(tab.label, () => {});
        btn.dataset.noUiConfirm = '1';
        btn.onclick = () => {
          if (activeTab === tab.id) return;
          stopListening();
          activeTab = tab.id;
          confirmResetProgress = false;
          ctx.playUiSfx?.('move');
          renderTab();
        };
        tabButtons.set(tab.id, btn);
        return btn;
      }),
    );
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
    detail.append(diagram, detailTitle, detailDesc, detailNote, controlsWrap);

    const setDetail = (title: string, desc: string, note = '') => {
      detailTitle.textContent = title;
      detailDesc.textContent = desc;
      detailNote.textContent = note;
      detailNote.hidden = !note;
    };

    const row = <T extends string | number | boolean>(
      name: string,
      values: readonly T[],
      current: T,
      applyValue: (v: T) => void,
      desc: string,
      label?: (v: T) => string,
      note = '',
    ) => {
      const opt = option(name, values, current, v => {
        if (typeof v === 'boolean') opt.dataset.toggle = String(v);
        applyValue(v);
        ctx.applySettings();
        ctx.playUiSfx?.('step', ratio(values, v));
        setDetail(name, desc, note);
      }, label);
      if (typeof current === 'boolean') opt.dataset.toggle = String(current);
      opt.addEventListener('focus', () => setDetail(name, desc, note));
      opt.addEventListener('pointerenter', () => { if (!document.body.classList.contains('kbd-nav')) setDetail(name, desc, note); });
      return opt;
    };

    const startRebind = (action: KeyAction, btn: HTMLButtonElement) => {
      stopListening();
      setMenuInputPaused(true);
      btn.textContent = 'Press key…';
      btn.classList.add('listening');
      setDetail(
        `Rebind ${ACTION_LABELS[action]}`,
        'Press any key to assign it to this action, or press Escape to cancel.',
        'If another action uses that key, the two bindings will swap automatically.',
      );
      const onKey = (e: KeyboardEvent) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === 'Escape') {
          stopListening();
          renderControlsRef();
          controlsWrap.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus();
          return;
        }
        if (/^[A-Za-z0-9]+$/.test(e.code)) {
          const prev = s.keyBindings[action];
          for (const other of KEY_ACTIONS) {
            if (other !== action && s.keyBindings[other] === e.code) {
              s.keyBindings[other] = prev;
            }
          }
          s.keyBindings[action] = e.code;
          ctx.applySettings();
          ctx.playUiSfx?.('confirm');
          stopListening();
          renderTab();
          controlsWrap.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus();
        }
      };
      window.addEventListener('keydown', onKey, true);
      cancelListen = () => {
        setMenuInputPaused(false);
        window.removeEventListener('keydown', onKey, true);
        btn.classList.remove('listening');
      };
    };

    const renderControlsRef = () => {
      controlsWrap.replaceChildren();
      const head = el('div', 'settings-ref-head');
      head.append(el('h3', '', 'Bindings'), el('small', '', 'Click a key to rebind'));
      controlsWrap.append(head);
      const padMap = PAD_LABELS[s.gamepadLayout];
      for (const action of KEY_ACTIONS) {
        const line = el('div');
        const keyBtn = button(formatKeyCode(s.keyBindings[action]), () => startRebind(action, keyBtn), 'keybind-btn');
        keyBtn.dataset.action = action;
        keyBtn.dataset.noUiConfirm = '1';
        keyBtn.addEventListener('focus', () => setDetail(
          ACTION_LABELS[action],
          `Currently bound to ${formatKeyCode(s.keyBindings[action])}. Click or press Enter to rebind.`,
        ));
        line.append(el('b', '', ACTION_LABELS[action]), keyBtn, el('span', '', padMap[action]));
        controlsWrap.append(line);
      }

      const splitHead = el('div', 'settings-ref-head settings-split-head');
      splitHead.append(el('h3', '', 'Local Splitscreen'), el('small', '', 'Fixed keyboard zones · Solo/Online uses bindings above'));
      controlsWrap.append(splitHead);
      SPLIT_PLAYER_PRESETS.forEach((preset, idx) => {
        const rowEl = el('div', 'settings-split-row');
        const badge = el('b', '', `P${idx + 1}`);
        badge.style.color = PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length];
        rowEl.append(badge, el('span', '', preset.summary));
        controlsWrap.append(rowEl);
      });
    };

    const buildRows = (tab: SettingsTabId): HTMLButtonElement[] => {
      if (tab === 'graphics') {
        const fsSupported = typeof document.fullscreenEnabled === 'boolean' && document.fullscreenEnabled;
        const fsRow = option('Fullscreen', BOOL_VALUES, Boolean(document.fullscreenElement), on => {
          if (!fsSupported) return;
          if (on && !document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          } else if (!on && document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
          ctx.playUiSfx?.('step', on ? 1 : 0);
        });
        fsRow.disabled = !fsSupported;
        fsRow.addEventListener('focus', () => setDetail('Fullscreen', 'Toggle full-screen browser display mode.'));
        fsRow.addEventListener('pointerenter', () => { if (!document.body.classList.contains('kbd-nav')) setDetail('Fullscreen', 'Toggle full-screen browser display mode.'); });
        return [
          row('Quality preset', GFX_VALUES, s.gfx, v => { s.gfx = v; },
            'Controls render resolution scale, anti-aliasing (4× MSAA vs FXAA), and bloom resolution.',
            titleCase, 'High enables dynamic sun shadows and screen-edge motion blur.'),
          fsRow,
          row('Sun shadows', BOOL_VALUES, s.shadows, v => { s.shadows = v; },
            'Dynamic directional shadows cast by cars and track structures.',
            undefined, 'Active when Quality Preset is set to High.'),
          row('Bloom', BOOL_VALUES, s.bloom, v => { s.bloom = v; },
            'HDR glow around headlights, neon signage, sparks, and nitro exhaust flames.'),
          row('Vignette', BOOL_VALUES, s.vignette, v => { s.vignette = v; },
            'Subtle edge framing around the screen perimeter.'),
          row('Motion blur', motionBlurLevels, s.motionBlur, v => { s.motionBlur = v; },
            'High-speed radial edge blur and nitro punch.',
            titleCase, 'Active when Quality Preset is set to High.'),
          row('Driving particles', BOOL_VALUES, s.drivingFx, v => { s.drivingFx = v; },
            'Tyre smoke, skid marks, sparks, wall scuffs, wake debris, and nitro trails.'),
          row('Speed-feel effects', BOOL_VALUES, s.speedFx, v => { s.speedFx = v; },
            'Master switch for speed shake, acceleration lag, shift kicks, and wind streaks (F in race).'),
        ];
      }
      if (tab === 'audio') {
        const vol = (
          name: string,
          key: 'master' | 'music' | 'engine' | 'opponents' | 'ambience' | 'sfx',
          desc: string,
        ) => row(name, levels, s[key], v => { s[key] = v; }, desc, pct);
        return [
          row('Mute all', BOOL_VALUES, s.muted, v => { s.muted = v; },
            'Silence all game audio immediately (M in race).'),
          vol('Master', 'master', 'Overall volume across every audio channel.'),
          vol('Music', 'music', 'Menu and race soundtrack volume.'),
          vol('Engine', 'engine', 'Player car engine, electric motor, and gear-shift volume.'),
          vol('Opponents', 'opponents', 'Nearby rival racer engine volume.'),
          vol('Ambience', 'ambience', 'City atmosphere, wind rush, and garage bay ambience.'),
          vol('Effects', 'sfx', 'Collisions, tyre screech, nitro burst, and menu UI sounds.'),
          row('Engine sound', engineVoices, s.engineVoice, v => { s.engineVoice = v; },
            'Player engine synthesis mode: recorded petrol samples, EV motor, or synth (E in race).',
            titleCase),
        ];
      }
      if (tab === 'camera') {
        return [
          row('Camera distance', distances, s.distance, v => { s.distance = v; },
            'How far behind the car the chase camera sits.', distanceLabel),
          row('Base FOV', fovs, s.fov, v => { s.fov = v; },
            'Base field of view at low speed. Higher values show more road and increase sense of speed.',
            v => `${v}°`),
          row('Speed & nitro FOV', speedFovLevels, s.speedFov, v => { s.speedFov = v; },
            'How much the field of view widens at top speed and during nitro boost.', titleCase),
          row('Camera shake', cameraShakeLevels, s.cameraShake, v => { s.cameraShake = v; },
            'Intensity of high-speed and nitro camera vibration. Set to Off for a steady view.', titleCase),
          row('Drift camera', BOOL_VALUES, s.driftCamera, v => { s.driftCamera = v; },
            'Swings and slightly rolls the camera into slides so you can read the corner exit.'),
          row('Speed units', speedUnits, s.speedUnit, v => { s.speedUnit = v; },
            'Switch the race speedometer between kilometres per hour (KM/H) and miles per hour (MPH).',
            unitLabel),
          row('HUD layout', hudLayouts, s.hudLayout, v => { s.hudLayout = v; },
            'Full shows all race telemetry; Minimal hides timing tower and callouts; Off hides the HUD.',
            titleCase),
          row('FPS counter', BOOL_VALUES, s.fpsCounter, v => { s.fpsCounter = v; },
            'Shows a lightweight frame-rate readout in the top-right corner.'),
        ];
      }
      if (tab === 'controls') {
        const curPreset = detectKeyPreset(s.keyBindings);
        const presetValues: readonly KeyPreset[] = curPreset === 'custom' ? ['custom', 'wasd', 'arrows'] : KEY_PRESET_VALUES;
        const presetRow = option('Keyboard preset', presetValues, curPreset, v => {
          if (v === 'wasd') s.keyBindings = { ...DEFAULT_KEY_BINDINGS };
          else if (v === 'arrows') s.keyBindings = { ...ARROW_KEY_BINDINGS };
          ctx.applySettings();
          ctx.playUiSfx?.('step', ratio(presetValues, v));
          renderControlsRef();
        }, v => (v === 'wasd' ? 'WASD' : titleCase(v)));
        presetRow.addEventListener('focus', () => setDetail(
          'Keyboard preset',
          'Quick-switch between WASD and Arrow keys, or click any key on the right to rebind individually.',
        ));
        return [
          row('Gamepad layout', gamepadLayouts, s.gamepadLayout, v => {
            s.gamepadLayout = v;
            renderControlsRef();
          }, 'Choose controller button layout for throttle, brake, nitro, and drift.', padLayoutLabel),
          presetRow,
          row('Gamepad rumble', BOOL_VALUES, s.rumble, v => { s.rumble = v; },
            'Controller vibration on wall hits, car bumps, drifts, landings, and nitro.'),
          row('Rumble strength', levels, s.rumbleStrength, v => { s.rumbleStrength = v; },
            'Global intensity multiplier for all gamepad vibration effects.', pct),
          row('Stick deadzone', stickDeadzones, s.stickDeadzone, v => { s.stickDeadzone = v; },
            'Inner left-stick zone ignored to prevent accidental steering drift.', pct),
          row('Steering curve', steerCurves, s.steerCurve, v => { s.steerCurve = v; },
            'Response curve exponent for left-stick steering. Higher values are gentler near centre.',
            curveLabel),
          row('Trigger deadzone', triggerDeadzones, s.triggerDeadzone, v => { s.triggerDeadzone = v; },
            'Inner LT/RT trigger travel ignored before brake or throttle registers.', pct),
        ];
      }
      // Gameplay & Save Data tab
      const exportBtn = button('Export save data', () => {
        const json = exportGarage(ctx.garage);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(json)
            .then(() => setDetail('Save exported', 'Garage save JSON copied to your clipboard.', `${json.length} bytes`))
            .catch(() => {
              window.prompt('Copy your garage save JSON:', json);
              setDetail('Save exported', 'Save JSON shown in prompt for manual copy.');
            });
        } else {
          window.prompt('Copy your garage save JSON:', json);
          setDetail('Save exported', 'Save JSON shown in prompt for manual copy.');
        }
      }, 'action-row');
      exportBtn.addEventListener('focus', () => setDetail(
        'Export save data',
        'Copies your garage cash, owned cars, parts, builds, and personal bests as JSON.',
      ));

      const importBtn = button('Import save data', () => {
        const raw = window.prompt('Paste garage save JSON:');
        if (!raw) return;
        const parsed = importGarage(raw);
        if (!parsed) {
          setDetail('Import failed', 'The pasted text is not a valid URR garage save.', 'No existing progress was changed.');
          return;
        }
        replaceGarageState(ctx.garage, parsed);
        ctx.reloadGarage?.();
        setDetail('Save imported', 'Garage progress restored successfully.', `Cash: $${ctx.garage.cash.toLocaleString()}`);
      }, 'action-row');
      importBtn.addEventListener('focus', () => setDetail(
        'Import save data',
        'Restore a previously exported garage JSON backup.',
      ));

      const resetProgBtn = button(confirmResetProgress ? 'Confirm reset progress?' : 'Reset garage progress', () => {
        if (!confirmResetProgress) {
          confirmResetProgress = true;
          resetProgBtn.textContent = 'Confirm reset progress?';
          resetProgBtn.classList.add('danger');
          setDetail(
            'Confirm reset',
            'Click again to erase all cash, unlocked cars, parts, builds, and personal bests.',
            'This cannot be undone unless you exported a backup first.',
          );
          return;
        }
        confirmResetProgress = false;
        resetGarageState(ctx.garage);
        ctx.reloadGarage?.();
        renderTab();
        setDetail('Progress reset', 'Garage restored to fresh starter state.');
      }, confirmResetProgress ? 'action-row danger' : 'action-row');
      resetProgBtn.addEventListener('focus', () => setDetail(
        'Reset garage progress',
        'Wipes cash, owned cars, parts, builds, and personal bests back to a fresh save (requires two clicks).',
      ));

      const relayBtn = button(`Multiplayer relay: ${s.relayUrl || 'Auto'}`, () => {
        const next = window.prompt('Multiplayer Relay URL (ws:// or wss://, leave blank for auto):', s.relayUrl);
        if (next === null) return;
        const trimmed = next.trim().slice(0, 160);
        if (trimmed !== '' && !/^wss?:\/\//i.test(trimmed)) {
          setDetail('Invalid relay URL', 'Relay URL must start with ws:// or wss:// (or leave blank for Auto).');
          return;
        }
        s.relayUrl = trimmed;
        ctx.applySettings();
        renderTab();
        setDetail('Relay updated', `Multiplayer relay set to: ${s.relayUrl || 'Auto'}`);
      }, 'action-row');
      relayBtn.addEventListener('focus', () => setDetail(
        'Multiplayer relay URL',
        'Override the Multi-PC WebSocket room relay URL (can also pass ?relay=wss://... in the URL).',
      ));

      return [
        row('Reduced motion', BOOL_VALUES, s.reducedMotion, v => { s.reducedMotion = v; },
          'Disables camera shake, drift roll, speed FOV, motion blur, and menu transitions for comfort.'),
        row('Default difficulty', difficulties, s.defaultDifficulty, v => { s.defaultDifficulty = v; },
          'Default rival AI pace pre-selected in Quick Race options.', titleCase),
        relayBtn,
        exportBtn,
        importBtn,
        resetProgBtn,
      ];
    };

    const resetTab = (ctxRef: Context) => {
      stopListening();
      const meta = TABS.find(t => t.id === activeTab)!;
      const defaults = defaultSettings(s.gfx);
      const mutable = s as unknown as Record<string, unknown>;
      const src = defaults as unknown as Record<string, unknown>;
      for (const key of meta.keys) {
        if (key === 'gfx') continue;
        mutable[key] = key === 'keyBindings' ? { ...DEFAULT_KEY_BINDINGS } : src[key];
      }
      ctxRef.applySettings();
      renderTab();
    };

    const resetAll = (ctxRef: Context) => {
      stopListening();
      Object.assign(s, defaultSettings(s.gfx));
      ctxRef.applySettings();
      renderTab();
    };

    const resetTabBtn = button('Reset tab', () => resetTab(ctx), 'secondary');
    const resetAllBtn = button('Reset all', () => resetAll(ctx), 'secondary');
    const doneBtn = button('Done', () => ctx.nav.pop(), 'primary');
    resetTabBtn.addEventListener('focus', () => setDetail('Reset tab', 'Restore options in the current category to their defaults.'));
    resetAllBtn.addEventListener('focus', () => setDetail('Reset all', 'Restore every setting across all categories to its default value.'));
    doneBtn.addEventListener('focus', () => setDetail('Done', 'Close Settings and return to the previous screen.'));
    actions.append(resetTabBtn, resetAllBtn, doneBtn);

    const renderTab = () => {
      const meta = TABS.find(t => t.id === activeTab)!;
      for (const [id, btn] of tabButtons) {
        const isActive = id === activeTab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
      diagram.innerHTML = instrument(activeTab);
      panel.replaceChildren(list(...buildRows(activeTab)));
      controlsWrap.hidden = activeTab !== 'controls';
      if (activeTab === 'controls') renderControlsRef();
      setDetail(meta.label, meta.summary);
    };

    const onFsChange = () => { if (activeTab === 'graphics') renderTab(); };
    document.addEventListener('fullscreenchange', onFsChange);
    unsubFs = () => document.removeEventListener('fullscreenchange', onFsChange);

    leftCol.append(panel, actions);
    layout.append(leftCol, detail);
    body.append(tabBar, layout);
    renderTab();
  }, undefined, {
    onNavigate(action, { all, active, cycle }) {
      if (action === 'tabPrev' || action === 'tabNext') return false;
      const tabButtons = all.filter(b => b.closest('.tabs'));
      const panelBtns = all.filter(b => b.closest('.settings-panel'));
      const actionBtns = all.filter(b => b.closest('.settings-actions'));
      if (tabButtons.includes(active)) {
        if (action === 'left' || action === 'right') {
          const nextTab = tabButtons[wrap(tabButtons.indexOf(active) + (action === 'left' ? -1 : 1), tabButtons.length)];
          nextTab.click();
          nextTab.focus();
          return true;
        }
        if (action === 'down') {
          (panelBtns[0] ?? actionBtns[0])?.focus();
          return true;
        }
        if (action === 'up') {
          (actionBtns[0] ?? panelBtns.at(-1))?.focus();
          return true;
        }
      }
      if (panelBtns.includes(active)) {
        if ((action === 'left' || action === 'right') && cycle(active, action === 'left' ? -1 : 1)) {
          return true;
        }
        const idx = panelBtns.indexOf(active);
        if (action === 'up') {
          (panelBtns[idx - 1] ?? tabButtons.find(b => b.classList.contains('active')) ?? tabButtons[0])?.focus();
          return true;
        }
        if (action === 'down') {
          (panelBtns[idx + 1] ?? actionBtns[0])?.focus();
          return true;
        }
      }
      if (actionBtns.includes(active)) {
        if (action === 'left' || action === 'right') {
          actionBtns[wrap(actionBtns.indexOf(active) + (action === 'left' ? -1 : 1), actionBtns.length)].focus();
          return true;
        }
        if (action === 'up') {
          (panelBtns.at(-1) ?? tabButtons.find(b => b.classList.contains('active')))?.focus();
          return true;
        }
        if (action === 'down') {
          (tabButtons.find(b => b.classList.contains('active')) ?? tabButtons[0])?.focus();
          return true;
        }
      }
      return false;
    },
  });

  return {
    mount: base.mount,
    onInput: base.onInput,
    unmount() {
      stopListening();
      unsubFs?.();
      unsubFs = null;
      base.unmount();
    },
  };
}
