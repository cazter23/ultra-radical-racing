import { INPUT, type KeyBindings } from './inputConfig';
import { readKeyboardDrive, type DriveInput } from './Keyboard';

export interface SplitDriveBindings {
  throttle: readonly string[];
  brake: readonly string[];
  steerLeft: readonly string[];
  steerRight: readonly string[];
  handbrake: readonly string[];
  nitro: readonly string[];
  reset: string;
  label: string;
  summary: string;
}

/**
 * Conflict-free keyboard zones for 2-4 local splitscreen players on one PC. Node-safe.
 * P1 follows the user's configured primary bindings (WASD+LShift+Space+R by default);
 * P2 uses Arrow keys + RShift/RCtrl + Enter/Numpad0 + Backspace;
 * P3 uses I/K/J/L + U + O + P; P4 uses Numpad 8/5/4/6 + NumpadAdd + NumpadEnter + NumpadDivide.
 */
export const SPLIT_PLAYER_PRESETS: readonly SplitDriveBindings[] = [
  {
    throttle: ['KeyW'],
    brake: ['KeyS'],
    steerLeft: ['KeyA'],
    steerRight: ['KeyD'],
    handbrake: ['ShiftLeft'],
    nitro: ['Space'],
    reset: 'KeyR',
    label: 'P1',
    summary: 'W A S D · L-Shift Drift · Space Nitro · R Reset',
  },
  {
    throttle: ['ArrowUp'],
    brake: ['ArrowDown'],
    steerLeft: ['ArrowLeft'],
    steerRight: ['ArrowRight'],
    handbrake: ['ShiftRight', 'ControlRight'],
    nitro: ['Enter', 'Numpad0'],
    reset: 'Backspace',
    label: 'P2',
    summary: 'Arrows · R-Shift/Ctrl Drift · Enter/Num0 Nitro · Bksp Reset',
  },
  {
    throttle: ['KeyI'],
    brake: ['KeyK'],
    steerLeft: ['KeyJ'],
    steerRight: ['KeyL'],
    handbrake: ['KeyU'],
    nitro: ['KeyO'],
    reset: 'KeyP',
    label: 'P3',
    summary: 'I J K L · U Drift · O Nitro · P Reset (or Pad 3)',
  },
  {
    throttle: ['Numpad8'],
    brake: ['Numpad5'],
    steerLeft: ['Numpad4'],
    steerRight: ['Numpad6'],
    handbrake: ['NumpadAdd'],
    nitro: ['NumpadEnter'],
    reset: 'NumpadDivide',
    label: 'P4',
    summary: 'Numpad 8/4/5/6 · Num+ Drift · NumEnter Nitro · Num/ Reset (or Pad 4)',
  },
];

export const PLAYER_ACCENTS = ['#FFCF33', '#00E5FF', '#FF246A', '#7CFF4D'] as const;

function anyDown(down: ReadonlySet<string>, codes: readonly string[]): boolean {
  for (let i = 0; i < codes.length; i++) {
    if (down.has(codes[i])) return true;
  }
  return false;
}

/**
 * Pure key-set -> DriveInput mapper for local splitscreen players (`0..3`). Node-safe.
 * For `playerIndex === 0` with `playerCount > 1`, `SECONDARY_FALLBACK` (Arrows) is strictly disabled
 * so P2 Arrows never leak into P1.
 */
export function readSplitKeyboard(
  down: ReadonlySet<string>,
  playerIndex: number,
  out: DriveInput,
  p1Bindings: KeyBindings = INPUT.keyBindings,
  allowSinglePlayerFallback = false,
): DriveInput {
  if (playerIndex === 0) {
    if (allowSinglePlayerFallback) {
      return readKeyboardDrive(down, out, p1Bindings);
    }
    out.throttle = down.has(p1Bindings.throttle) ? 1 : 0;
    out.brake = down.has(p1Bindings.brake) ? 1 : 0;
    out.steer = (down.has(p1Bindings.steerRight) ? 1 : 0) - (down.has(p1Bindings.steerLeft) ? 1 : 0);
    out.nitro = down.has(p1Bindings.nitro);
    out.handbrake = down.has(p1Bindings.handbrake);
    return out;
  }
  const preset = SPLIT_PLAYER_PRESETS[playerIndex];
  if (!preset) {
    out.throttle = out.brake = out.steer = 0;
    out.nitro = out.handbrake = false;
    return out;
  }
  out.throttle = anyDown(down, preset.throttle) ? 1 : 0;
  out.brake = anyDown(down, preset.brake) ? 1 : 0;
  out.steer = (anyDown(down, preset.steerRight) ? 1 : 0) - (anyDown(down, preset.steerLeft) ? 1 : 0);
  out.nitro = anyDown(down, preset.nitro);
  out.handbrake = anyDown(down, preset.handbrake);
  return out;
}

/** Returns the reset key `KeyboardEvent.code` for player `playerIndex` (0..3). */
export function splitResetCode(playerIndex: number, p1Bindings: KeyBindings = INPUT.keyBindings): string {
  if (playerIndex === 0) return p1Bindings.reset;
  return SPLIT_PLAYER_PRESETS[playerIndex]?.reset ?? 'KeyR';
}
