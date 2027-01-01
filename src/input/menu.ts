import { isKeyboardCaptured } from './Keyboard';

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

/** Capture before the racing keyboard. A held button cannot activate the following screen. */
export function menuInput(active: () => boolean, send: (action: Action, device: Device) => void,
  seatKey?: (code: string, repeat: boolean) => boolean) {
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
  let raf = 0;
  const poll = () => {
    if (menuPaused || isKeyboardCaptured()) {
      raf = requestAnimationFrame(poll);
      return;
    }
    const pads = navigator.getGamepads?.() ?? [];
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad?.connected || pad.mapping !== 'standard') { held.delete(i); continue; }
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
    raf = requestAnimationFrame(poll);
  };
  window.addEventListener('keydown', key, true);
  raf = requestAnimationFrame(poll);
  return () => {
    menuPaused = false;
    window.removeEventListener('keydown', key, true);
    cancelAnimationFrame(raf);
    held.clear();
  };
}
