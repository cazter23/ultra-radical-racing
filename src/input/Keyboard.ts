import { INPUT, KEY_ACTIONS, type KeyAction, type KeyBindings } from './inputConfig';

export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1 (also reverse when stopped)
  steer: number; // -1 (left) .. +1 (right)
  nitro: boolean;
  handbrake: boolean;
}

export const emptyInput = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });

const BLOCK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace']);

const PRESS_CANONICAL: ReadonlyArray<readonly [KeyAction, string]> = [
  ['reset', 'KeyR'],
  ['fx', 'KeyF'],
  ['mute', 'KeyM'],
];

const SECONDARY_FALLBACK: Readonly<Partial<Record<KeyAction, readonly [string, string]>>> = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  steerLeft: ['KeyA', 'ArrowLeft'],
  steerRight: ['KeyD', 'ArrowRight'],
  handbrake: ['ShiftLeft', 'ShiftRight'],
};

/** Readable short label for a KeyboardEvent.code string. Node-safe. */
export function formatKeyCode(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  switch (code) {
    case 'ArrowUp': return '↑';
    case 'ArrowDown': return '↓';
    case 'ArrowLeft': return '←';
    case 'ArrowRight': return '→';
    case 'ShiftLeft': return 'L-Shift';
    case 'ShiftRight': return 'R-Shift';
    case 'ControlLeft': return 'L-Ctrl';
    case 'ControlRight': return 'R-Ctrl';
    case 'AltLeft': return 'L-Alt';
    case 'AltRight': return 'R-Alt';
    case 'Space': return 'Space';
    case 'Backspace': return 'Bksp';
    case 'Enter': return 'Enter';
    default: return code;
  }
}

/** Resolves a pressed `KeyboardEvent.code` to the canonical press-handler code. Node-safe. */
export function resolvePressCode(code: string, bindings: KeyBindings = INPUT.keyBindings): string | null {
  for (const [action, canonical] of PRESS_CANONICAL) {
    if (bindings[action] === code) return canonical;
  }
  for (const [, canonical] of PRESS_CANONICAL) {
    if (code === canonical) return null; // rebound away to another key
  }
  return code;
}

/** Pure keyboard state → DriveInput mapper using live `bindings`. Node-safe. */
export function readKeyboardDrive(
  down: ReadonlySet<string>,
  out: DriveInput,
  bindings: KeyBindings = INPUT.keyBindings,
): DriveInput {
  const isBoundElsewhere = (code: string, self: KeyAction) => {
    for (const a of KEY_ACTIONS) {
      if (a !== self && bindings[a] === code) return true;
    }
    return false;
  };
  const active = (action: KeyAction) => {
    const primary = bindings[action];
    if (down.has(primary)) return true;
    const fb = SECONDARY_FALLBACK[action];
    if (fb && primary === fb[0] && down.has(fb[1]) && !isBoundElsewhere(fb[1], action)) return true;
    return false;
  };
  out.throttle = active('throttle') ? 1 : 0;
  out.brake = active('brake') ? 1 : 0;
  out.steer = (active('steerRight') ? 1 : 0) - (active('steerLeft') ? 1 : 0);
  out.nitro = active('nitro');
  out.handbrake = active('handbrake');
  return out;
}

/** What fired a press handler: a real key, or a gamepad action button routed through `triggerPress`. */
export type PressSource = 'key' | 'pad';

let keyboardCaptured = false;
const activeKeyboards = new Set<Keyboard>();

/**
 * Captures keyboard input for modal overlays such as the developer console.
 * Enabling capture immediately clears held driving keys on every live `Keyboard` instance so
 * the car never gets stuck turning or accelerating while the user types.
 */
export function setKeyboardCaptured(captured: boolean): void {
  keyboardCaptured = captured;
  if (captured) {
    for (const kb of activeKeyboards) kb.clearHeld();
  }
}

/** True while an overlay (e.g. developer console) owns keyboard focus. */
export function isKeyboardCaptured(): boolean {
  return keyboardCaptured;
}

function isBlockedKeyboardTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName ?? '')) return true;
  return Boolean(el.closest?.('#urr-console, #shell'));
}

export class Keyboard {
  private down = new Set<string>();
  private pressHandlers = new Map<string, (source: PressSource) => void>();
  private rawPressHandlers = new Set<(code: string) => void>();
  private out = emptyInput();

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (keyboardCaptured || isBlockedKeyboardTarget(e.target)) return;
    const inLilGui = Boolean((e.target as Element | null)?.closest?.('.lil-gui'));
    if (inLilGui) {
      if (!e.repeat && e.code === 'F2') this.pressHandlers.get('F2')?.('key');
      return;
    }
    if (BLOCK.has(e.code)) e.preventDefault();
    if (!e.repeat) {
      const mapped = resolvePressCode(e.code, INPUT.keyBindings);
      if (mapped) this.pressHandlers.get(mapped)?.('key');
      for (const fn of this.rawPressHandlers) fn(e.code);
    }
    this.down.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };

  private readonly onBlur = () => {
    this.down.clear();
  };

  constructor() {
    activeKeyboards.add(this);
    window.addEventListener('keydown', this.onKeyDown);
    // Releases are caught in the capture phase: lil-gui stops key events from its controls, so a key
    // held before clicking into a tuning field and released there would otherwise stay down forever.
    // Presses stay in the bubble phase so typing into a field never drives the car.
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  dispose() {
    activeKeyboards.delete(this);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.down.clear();
    this.pressHandlers.clear();
    this.rawPressHandlers.clear();
  }

  /** Releases all currently held driving keys immediately. */
  clearHeld() {
    this.down.clear();
  }

  onPress(code: string, fn: (source: PressSource) => void) {
    this.pressHandlers.set(code, fn);
  }

  /** Subscribes to raw physical `KeyboardEvent.code` down edges outside UI/input fields. */
  onRawKeyDown(fn: (code: string) => void): () => void {
    this.rawPressHandlers.add(fn);
    return () => { this.rawPressHandlers.delete(fn); };
  }

  /** Fires a registered press handler (used by gamepad action buttons to share the same map). */
  triggerPress(code: string) {
    this.pressHandlers.get(code)?.('pad');
  }

  /** Read-only view of currently depressed `KeyboardEvent.code` keys. */
  heldKeys(): ReadonlySet<string> {
    return this.down;
  }

  read(): DriveInput {
    return readKeyboardDrive(this.down, this.out, INPUT.keyBindings);
  }
}
