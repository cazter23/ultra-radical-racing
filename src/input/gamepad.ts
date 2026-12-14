// Pure, Node-safe gamepad mapping, input merging and button press-edge tracking.
// Uses the W3C Gamepad API "standard" layout (Xbox / PlayStation controllers).
import { INPUT, type GamepadLayout } from './inputConfig';
import type { DriveInput } from './Keyboard';

export interface GamepadButtonLike {
  readonly pressed: boolean;
  readonly value: number;
}

export interface GamepadSnapshot {
  readonly axes: readonly number[];
  readonly buttons: readonly GamepadButtonLike[];
}

/** Standard Gamepad API button indices (Xbox / PlayStation). */
export const GAMEPAD_BUTTON = {
  A: 0, // A / Cross → nitro
  B: 1, // B / Circle → handbrake
  X: 2, // X / Square
  Y: 3, // Y / Triangle → FX toggle (KeyF)
  LB: 4, // LB / L1
  RB: 5, // RB / R1 → handbrake (alternate, lets thumb stay on A/Cross)
  LT: 6, // LT / L2 → brake / reverse
  RT: 7, // RT / R2 → throttle
  VIEW: 8, // View / Select / Share → reset car (KeyR)
  MENU: 9, // Menu / Start / Options → restart race (Enter)
} as const;

/** Action button bindings routed into Keyboard's press-handler map. */
export const GAMEPAD_ACTIONS: ReadonlyArray<readonly [button: number, code: string]> = [
  [GAMEPAD_BUTTON.MENU, 'Enter'],
  [GAMEPAD_BUTTON.VIEW, 'KeyR'],
  [GAMEPAD_BUTTON.Y, 'KeyF'],
];

export type StickTriggerConfig = Pick<typeof INPUT, 'stickDeadzone' | 'steerCurve' | 'triggerDeadzone'> & {
  gamepadLayout?: GamepadLayout;
};

/**
 * Left-stick steering with a radial deadzone and power response curve.
 * Stick right (+X) → +steer (right), matching DriveInput and CarPhysics conventions.
 */
export function applyStickSteer(
  x: number,
  y: number,
  deadzone: number = INPUT.stickDeadzone,
  curve: number = INPUT.steerCurve,
): number {
  const dz = deadzone < 0 ? 0 : deadzone > 0.99 ? 0.99 : deadzone;
  const r = Math.hypot(x, y);
  if (r <= dz || r === 0) return 0;
  const norm = Math.min(1, (r - dz) / (1 - dz));
  const curved = Math.pow(norm, Math.max(curve, 0.01));
  const steer = (x / r) * curved;
  if (steer === 0) return 0; // avoid -0
  return steer < -1 ? -1 : steer > 1 ? 1 : steer;
}

/** Trigger value 0..1 with deadzone rescaling. */
export function applyTrigger(btn: GamepadButtonLike | undefined, deadzone: number = INPUT.triggerDeadzone): number {
  if (!btn) return 0;
  const raw = Number.isFinite(btn.value) ? btn.value : btn.pressed ? 1 : 0;
  const dz = deadzone < 0 ? 0 : deadzone > 0.99 ? 0.99 : deadzone;
  if (raw <= dz) return 0;
  const v = (raw - dz) / (1 - dz);
  return v > 1 ? 1 : v;
}

/**
 * Maps a standard-layout gamepad snapshot into a caller-owned `DriveInput` (allocation-free).
 * Bindings: Left stick X = steer; RT = throttle; LT = brake/reverse; A/Cross = nitro;
 * B/Circle or RB/R1 = handbrake.
 */
export function mapGamepad(pad: GamepadSnapshot, out: DriveInput, config: StickTriggerConfig = INPUT): DriveInput {
  const x = pad.axes[0] ?? 0;
  const y = pad.axes[1] ?? 0;
  const layout = config.gamepadLayout ?? INPUT.gamepadLayout;
  out.steer = applyStickSteer(x, y, config.stickDeadzone, config.steerCurve);
  if (layout === 'classic') {
    out.throttle = pad.buttons[GAMEPAD_BUTTON.A]?.pressed ? 1 : 0;
    out.brake = pad.buttons[GAMEPAD_BUTTON.X]?.pressed ? 1 : 0;
    out.nitro = Boolean(pad.buttons[GAMEPAD_BUTTON.RB]?.pressed);
    out.handbrake = Boolean(pad.buttons[GAMEPAD_BUTTON.B]?.pressed || pad.buttons[GAMEPAD_BUTTON.LB]?.pressed);
  } else if (layout === 'bumperNitro') {
    out.throttle = applyTrigger(pad.buttons[GAMEPAD_BUTTON.RT], config.triggerDeadzone);
    out.brake = applyTrigger(pad.buttons[GAMEPAD_BUTTON.LT], config.triggerDeadzone);
    out.nitro = Boolean(pad.buttons[GAMEPAD_BUTTON.LB]?.pressed);
    out.handbrake = Boolean(pad.buttons[GAMEPAD_BUTTON.RB]?.pressed || pad.buttons[GAMEPAD_BUTTON.B]?.pressed);
  } else {
    out.throttle = applyTrigger(pad.buttons[GAMEPAD_BUTTON.RT], config.triggerDeadzone);
    out.brake = applyTrigger(pad.buttons[GAMEPAD_BUTTON.LT], config.triggerDeadzone);
    out.nitro = Boolean(pad.buttons[GAMEPAD_BUTTON.A]?.pressed);
    out.handbrake = Boolean(pad.buttons[GAMEPAD_BUTTON.B]?.pressed || pad.buttons[GAMEPAD_BUTTON.RB]?.pressed);
  }
  return out;
}

/**
 * Merges two `DriveInput`s into `out` (allocation-free). Per analogue axis, whichever device
 * gives the larger magnitude wins (`a` wins ties so keyboard-only stays identical).
 */
export function mergeDriveInputs(a: DriveInput, b: DriveInput, out: DriveInput): DriveInput {
  out.throttle = Math.abs(b.throttle) > Math.abs(a.throttle) ? b.throttle : a.throttle;
  out.brake = Math.abs(b.brake) > Math.abs(a.brake) ? b.brake : a.brake;
  out.steer = Math.abs(b.steer) > Math.abs(a.steer) ? b.steer : a.steer;
  out.nitro = a.nitro || b.nitro;
  out.handbrake = a.handbrake || b.handbrake;
  return out;
}

/** Tracks button press edges (false → true) so held buttons fire actions once per press. */
export class GamepadActionTracker {
  private prev: boolean[];
  private readonly bindings: ReadonlyArray<readonly [number, string]>;

  constructor(bindings: ReadonlyArray<readonly [number, string]> = GAMEPAD_ACTIONS) {
    this.bindings = bindings;
    this.prev = new Array<boolean>(bindings.length).fill(false);
  }

  /** Clears held state (e.g. on disconnect). */
  reset(): void {
    for (let i = 0; i < this.prev.length; i++) this.prev[i] = false;
  }

  /** Fires `onTrigger(code)` on rising edges only. Allocation-free. */
  poll(pad: GamepadSnapshot | null, onTrigger: (code: string) => void): void {
    if (!pad) {
      this.reset();
      return;
    }
    for (let i = 0; i < this.bindings.length; i++) {
      const [btnIndex, code] = this.bindings[i];
      const pressed = Boolean(pad.buttons[btnIndex]?.pressed);
      if (pressed && !this.prev[i]) onTrigger(code);
      this.prev[i] = pressed;
    }
  }
}
