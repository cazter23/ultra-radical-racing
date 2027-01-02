// Browser-side combined player input: Keyboard + first connected standard-mapping Gamepad.
// Allocation-free per read; with no pad connected, returns Keyboard.read() directly.
import { GamepadActionTracker, mapGamepad, mergeDriveInputs } from './gamepad';
import { emptyInput, type DriveInput, type Keyboard } from './Keyboard';
import { readSplitKeyboard, splitResetCode } from './splitBindings';

export interface DualRumbleParams {
  startDelay?: number;
  duration: number;
  weakMagnitude: number;
  strongMagnitude: number;
}

export interface RumbleActuator {
  playEffect(type: 'dual-rumble', params: DualRumbleParams): Promise<unknown> | unknown;
  reset?(): Promise<unknown> | unknown;
}

/** Returns the first connected standard-mapping gamepad, or null if none / unsupported. */
export function findStandardGamepad(index?: number): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
  const pads = navigator.getGamepads();
  if (!pads) return null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && (index === undefined || p.index === index) && p.connected && p.mapping === 'standard') return p;
  }
  return null;
}

/** Extracts a `dual-rumble`-capable vibration actuator from a Gamepad, or null if unavailable. */
export function getRumbleActuator(pad: Gamepad | null): RumbleActuator | null {
  if (!pad) return null;
  const act = (pad as unknown as { vibrationActuator?: RumbleActuator | null }).vibrationActuator;
  if (!act || typeof act.playEffect !== 'function') return null;
  return act;
}

export class PlayerInput {
  private readonly kb: Keyboard;
  private readonly actions = new GamepadActionTracker();
  private readonly padOut = emptyInput();
  private readonly mergedOut = emptyInput();
  private readonly dispatchPress: (code: string) => void;
  private _connected = false;
  private padHeld = false;
  private onConnectionChange?: (connected: boolean) => void;
  private readonly onGamepadConnected = () => {
    this.setConnected(findStandardGamepad(this.index) !== null);
  };
  private readonly onGamepadDisconnected = () => {
    this.actions.reset();
    this.setConnected(findStandardGamepad(this.index) !== null);
  };

  constructor(kb: Keyboard, onConnectionChange?: (connected: boolean) => void, private readonly index?: number) {
    this.kb = kb;
    this.onConnectionChange = onConnectionChange;
    this.dispatchPress = (code: string) => this.kb.triggerPress(code);

    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this.onGamepadConnected);
      window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
      this.onGamepadConnected();
    }
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onGamepadConnected);
      window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    }
    this.actions.reset();
    this.onConnectionChange = undefined;
    this.kb.dispose();
  }

  get connected(): boolean {
    return this._connected;
  }

  /** Returns the active standard gamepad's vibration actuator, or null if none / unsupported. */
  getActuator(): RumbleActuator | null {
    return getRumbleActuator(findStandardGamepad(this.index));
  }

  /**
   * Dispatches pad action-button press edges (restart, reset, FX). Call once per rendered frame,
   * outside the fixed step, so actions land between steps exactly like a key press does.
   * Returns true when at least one pad action fired this frame.
   */
  pollActions(): boolean {
    const pad = findStandardGamepad(this.index);
    this.setConnected(pad !== null);
    let fired = false;
    this.actions.poll(pad, (code) => {
      fired = true;
      this.dispatchPress(code);
    });
    return fired;
  }

  /**
   * True once per press when any pad button (triggers included) goes from released to pressed. The audio
   * system uses it to try to start sound for gamepad-only players. Allocation-free.
   */
  pollPadGesture(): boolean {
    const pad = findStandardGamepad(this.index);
    let held = false;
    if (pad) {
      for (let i = 0; i < pad.buttons.length; i++) {
        if (pad.buttons[i]?.pressed) {
          held = true;
          break;
        }
      }
    }
    const edge = held && !this.padHeld;
    this.padHeld = held;
    return edge;
  }

  /** Reads keyboard and gamepad and merges per axis. Called from the fixed step; never fires actions. */
  read(): DriveInput {
    const kbInput = this.kb.read();
    const pad = findStandardGamepad(this.index);
    if (!pad) return kbInput;
    mapGamepad(pad, this.padOut);
    return mergeDriveInputs(kbInput, this.padOut, this.mergedOut);
  }

  private setConnected(next: boolean) {
    if (next === this._connected) return;
    this._connected = next;
    this.onConnectionChange?.(next);
  }
}

/**
 * Multi-player splitscreen input router: shares one `Keyboard` (split across P1..P4 non-overlapping
 * key zones with single-player arrow fallback disabled) and merges up to 4 connected gamepads.
 */
export class MultiPlayerInput {
  private readonly kbOuts: DriveInput[];
  private readonly padOuts: DriveInput[];
  private readonly mergedOuts: DriveInput[];
  private readonly padTrackers: GamepadActionTracker[];
  private readonly unsubRaw: () => void;

  constructor(
    private readonly kb: Keyboard,
    private readonly count: number,
    private readonly onResetPlayer: (playerIndex: number) => void,
    private readonly padIndices?: readonly (number | undefined)[],
  ) {
    this.kbOuts = Array.from({ length: count }, emptyInput);
    this.padOuts = Array.from({ length: count }, emptyInput);
    this.mergedOuts = Array.from({ length: count }, emptyInput);
    this.padTrackers = Array.from({ length: count }, () => new GamepadActionTracker());
    this.unsubRaw = kb.onRawKeyDown((code) => {
      for (let i = 0; i < this.count; i++) {
        if (code === splitResetCode(i)) this.onResetPlayer(i);
      }
    });
  }

  private padFor(playerIndex: number): Gamepad | null {
    const explicit = this.padIndices?.[playerIndex];
    return findStandardGamepad(explicit !== undefined ? explicit : playerIndex);
  }

  getActuator(playerIndex: number): RumbleActuator | null {
    return getRumbleActuator(this.padFor(playerIndex));
  }

  pollActions(): boolean {
    let fired = false;
    for (let i = 0; i < this.count; i++) {
      const pad = this.padFor(i);
      this.padTrackers[i].poll(pad, (code) => {
        fired = true;
        if (code === 'KeyR') this.onResetPlayer(i);
        else if (i === 0) this.kb.triggerPress(code);
      });
    }
    return fired;
  }

  read(playerIndex: number): DriveInput {
    const idx = playerIndex >= 0 && playerIndex < this.count ? playerIndex : 0;
    const kbInput = readSplitKeyboard(this.kb.heldKeys(), idx, this.kbOuts[idx], undefined, false);
    const pad = this.padFor(idx);
    if (!pad) return kbInput;
    mapGamepad(pad, this.padOuts[idx]);
    return mergeDriveInputs(kbInput, this.padOuts[idx], this.mergedOuts[idx]);
  }

  dispose(): void {
    this.unsubRaw();
    for (const t of this.padTrackers) t.reset();
    this.kb.dispose();
  }
}
