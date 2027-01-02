import { isKeyboardCaptured } from './Keyboard';
import type { PowerMode } from '../ui/idlePower';

export type Device = 'keyboard' | number;
export type Action = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'start' | 'tabPrev' | 'tabNext';
const keys: Record<string, Action> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  KeyQ: 'tabPrev', KeyE: 'tabNext',
  Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm', Escape: 'back', Backspace: 'back',
};
const bindings = { confirm: 0, back: 1, tabPrev: 4, tabNext: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };
const actions = Object.keys(bindings) as Action[];
let menuPaused = false;

/** Temporarily yields keyboard/gamepad menu capture (e.g. while listening for a key rebind). */
export function setMenuInputPaused(paused: boolean) {
  menuPaused = paused;
}

export type MenuInputHandle = (() => void) & { setPowerMode(mode: PowerMode): void };

const LOW_POWER_POLL_MS = 250;
const STICK_ACTIVITY = 0.6;

/** Capture before the racing keyboard. A held button cannot activate the following screen. */
export function menuInput(active: () => boolean, send: (action: Action, device: Device) => void,
  seatKey?: (code: string, repeat: boolean) => boolean, onActivity?: () => void): MenuInputHandle {
  const key = (e: KeyboardEvent) => {
    if (menuPaused || isKeyboardCaptured()) return;
    const target = e.target as Element | null;
    if (target?.closest?.('#urr-console')) return;
    if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || (target as HTMLElement).isContentEditable)) {
      if (e.code === 'Escape') {
        e.preventDefault();
        (target as HTMLElement).blur();
      }
      return;
    }
    if (!active() && e.code !== 'Escape') return;
    e.stopImmediatePropagation();
    if (seatKey?.(e.code, e.repeat)) {
      e.preventDefault();
      return;
    }
    const action = keys[e.code];
    if (!action) return;
    e.preventDefault();
    if (!e.repeat || ['up', 'down', 'left', 'right'].includes(action)) send(action, 'keyboard');
  };
  const held = new Map<number, number>();
  const padActive = new Map<number, boolean>();
  let raf = 0;
  let timer = 0;
  let cadence: PowerMode = 'active';
  let disposed = false;
  const lowPower = () => cadence !== 'active';
  const padList = () => navigator.getGamepads?.() ?? [];
  const hasStandardPad = () => {
    const pads = padList();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (pad?.connected && pad.mapping === 'standard') return true;
    }
    return false;
  };
  const anyPadActivity = (pad: Gamepad) => {
    for (let i = 0; i < pad.buttons.length; i++) {
      if (pad.buttons[i]?.pressed) return true;
    }
    for (let i = 0; i < pad.axes.length; i++) {
      if (Math.abs(pad.axes[i] ?? 0) >= STICK_ACTIVITY) return true;
    }
    return false;
  };
  const pollPads = (wakeOnActivity: boolean) => {
    const pads = padList();
    const seen = new Set<number>();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad?.connected || pad.mapping !== 'standard') {
        held.delete(i);
        padActive.delete(i);
        continue;
      }
      seen.add(i);
      const activeNow = anyPadActivity(pad);
      const wasActive = padActive.get(i) ?? false;
      padActive.set(i, activeNow);
      if (wakeOnActivity && activeNow && !wasActive) onActivity?.();
      const [x, y] = pad.axes;
      let mask = 0;
      for (const a of actions) {
        const bit = 1 << bindings[a];
        if (pad.buttons[bindings[a]]?.pressed || (a === 'left' && x < -0.6) || (a === 'right' && x > 0.6)
          || (a === 'up' && y < -0.6) || (a === 'down' && y > 0.6)) {
          mask |= bit;
          if (!((held.get(i) ?? 0) & bit) && (active() || a === 'start')) send(a, pad.index);
        }
      }
      held.set(i, mask);
    }
    for (const idx of [...padActive.keys()]) if (!seen.has(idx)) padActive.delete(idx);
  };
  const stopPolling = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (timer) { clearTimeout(timer); timer = 0; }
  };
  const syncPolling = () => {
    if (disposed) return;
    if (!lowPower()) {
      if (timer) { clearTimeout(timer); timer = 0; }
      if (!raf) raf = requestAnimationFrame(pollRaf);
      return;
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (timer && !hasStandardPad()) { clearTimeout(timer); timer = 0; }
    if (!timer && hasStandardPad()) timer = setTimeout(pollTimer, LOW_POWER_POLL_MS);
  };
  const pollRaf = () => {
    raf = 0;
    if (disposed) return;
    if (lowPower()) { syncPolling(); return; }
    if (!(menuPaused || isKeyboardCaptured())) pollPads(false);
    if (!disposed && !lowPower()) raf = requestAnimationFrame(pollRaf);
    else syncPolling();
  };
  const pollTimer = () => {
    timer = 0;
    if (disposed) return;
    if (!lowPower()) { syncPolling(); return; }
    if (!(menuPaused || isKeyboardCaptured())) pollPads(true);
    if (disposed) return;
    if (lowPower()) {
      if (hasStandardPad()) timer = setTimeout(pollTimer, LOW_POWER_POLL_MS);
    } else syncPolling();
  };
  const onGamepadChange = () => {
    if (lowPower()) syncPolling();
  };
  const setPowerMode = (mode: PowerMode) => {
    if (disposed) return;
    const wasLow = lowPower();
    cadence = mode;
    if (lowPower() === wasLow) return;
    syncPolling();
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('gamepadconnected', onGamepadChange);
  window.addEventListener('gamepaddisconnected', onGamepadChange);
  syncPolling();
  const stop = (() => {
    if (disposed) return;
    disposed = true;
    menuPaused = false;
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('gamepadconnected', onGamepadChange);
    window.removeEventListener('gamepaddisconnected', onGamepadChange);
    stopPolling();
    held.clear();
    padActive.clear();
  }) as MenuInputHandle;
  stop.setPowerMode = setPowerMode;
  return stop;
}
