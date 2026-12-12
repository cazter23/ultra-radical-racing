// Browser-side combined player input: Keyboard + first connected standard-mapping Gamepad.
// Allocation-free per read; with no pad connected, returns Keyboard.read() directly.
import { GamepadActionTracker, mapGamepad, mergeDriveInputs } from './gamepad';
import { emptyInput, type DriveInput, type Keyboard } from './Keyboard';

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
   */
  pollActions(): void {
    const pad = findStandardGamepad(this.index);
    this.setConnected(pad !== null);
    this.actions.poll(pad, this.dispatchPress);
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
