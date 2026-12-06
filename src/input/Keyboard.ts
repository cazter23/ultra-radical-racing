export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1 (also reverse when stopped)
  steer: number; // -1 (left) .. +1 (right)
  nitro: boolean;
  handbrake: boolean;
}

export const emptyInput = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });

const BLOCK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export class Keyboard {
  private down = new Set<string>();
  private pressHandlers = new Map<string, () => void>();
  private out = emptyInput();

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (BLOCK.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressHandlers.get(e.code)?.();
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  onPress(code: string, fn: () => void) {
    this.pressHandlers.set(code, fn);
  }

  /** Fires a registered press handler (used by gamepad action buttons to share the same map). */
  triggerPress(code: string) {
    this.pressHandlers.get(code)?.();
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
