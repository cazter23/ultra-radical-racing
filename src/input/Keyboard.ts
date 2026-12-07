export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1 (also reverse when stopped)
  steer: number; // -1 (left) .. +1 (right)
  nitro: boolean;
  handbrake: boolean;
}

export const emptyInput = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });

const BLOCK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/** What fired a press handler: a real key, or a gamepad action button routed through `triggerPress`. */
export type PressSource = 'key' | 'pad';

export class Keyboard {
  private down = new Set<string>();
  private pressHandlers = new Map<string, (source: PressSource) => void>();
  private out = emptyInput();

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (!e.repeat) this.pressHandlers.get(e.code)?.('key');
    this.down.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };

  private readonly onBlur = () => {
    this.down.clear();
  };

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    // Releases are caught in the capture phase: lil-gui stops key events from its controls, so a key
    // held before clicking into a tuning field and released there would otherwise stay down forever.
    // Presses stay in the bubble phase so typing into a field never drives the car.
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.down.clear();
    this.pressHandlers.clear();
  }

  onPress(code: string, fn: (source: PressSource) => void) {
    this.pressHandlers.set(code, fn);
  }

  /** Fires a registered press handler (used by gamepad action buttons to share the same map). */
  triggerPress(code: string) {
    this.pressHandlers.get(code)?.('pad');
  }

  private any(...codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }

  read(): DriveInput {
    const o = this.out;
    o.throttle = this.any('KeyW', 'ArrowUp') ? 1 : 0;
    o.brake = this.any('KeyS', 'ArrowDown') ? 1 : 0;
    o.steer = (this.any('KeyD', 'ArrowRight') ? 1 : 0) - (this.any('KeyA', 'ArrowLeft') ? 1 : 0);
    o.nitro = this.any('Space');
    o.handbrake = this.any('ShiftLeft', 'ShiftRight');
    return o;
  }
}
