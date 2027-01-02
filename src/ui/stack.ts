import type { OnlineMeetPlayer, MeetProjection } from '../render/onlineMeet';
import type { GarageCue } from '../audio/garageSfx';
import type { UiCue } from '../audio/uiSfx';
import type { CarLoadout } from '../car/customization';
import type { GarageFocus, Shot } from '../car/showroom';
import type { RaceSetup } from '../game/raceSetup';
import type { ClientSession } from '../net/ClientSession';
import type { HostSession } from '../net/HostSession';
import type { Action, Device } from '../input/menu';
import type { Mode, ModeOptionValues } from '../meta/catalog';
import type { GarageState } from '../meta/garage';
import type { Settings } from '../meta/settings';
import type { LookPresetId } from '../render/lookPresets';

export interface Player { index: number; device: Device; loadout: CarLoadout }
export interface Context {
  nav: ScreenStack;
  players: Player[];
  device: Device;
  mode: Mode;
  trackId: string;
  options: Partial<ModeOptionValues>;
  dev: boolean;
  freeAll: boolean;
  settings: Settings;
  garage: GarageState;
  saveGarage(): void;
  reloadGarage?(): void;
  applySettings(): void;
  preview(loadout: CarLoadout, shot?: Shot): void;
  showMeet?(players: OnlineMeetPlayer[], project: MeetProjection): void;
  hideMeet?(): void;
  setFocus?(focus: GarageFocus): void;
  setLook?(look: LookPresetId): void;
  playGarageSfx?(cue: GarageCue, carId?: string): void;
  playUiSfx?(cue: UiCue, ratio?: number): void;
  start(setup: RaceSetup, netSession?: HostSession | ClientSession): void;
  home(target?: boolean | 'sp' | 'split' | 'garage' | 'online'): void;
  leaveOnlineRoom?(): void;
  resume(): void;
  retry(): void;
}
export interface Screen {
  readonly opaque?: boolean;
  mount(root: HTMLElement, ctx: Context): void;
  unmount(): void;
  onInput(action: Action): void;
  onSeatKey?(code: string, repeat: boolean): boolean;
  onStart?(ctx: Context): boolean | void;
}

export class ScreenStack {
  private screens: Screen[] = [];
  private root = document.createElement('main');
  constructor(
    private context: () => Context,
    private onScreenChange?: (style: string, screen?: Screen) => void,
    container: HTMLElement = document.body,
  ) {
    this.root.id = 'shell';
    container.append(this.root);
    this.root.hidden = true;
  }
  get top() { return this.screens.at(-1); }
  private change(remove: number, screen?: Screen) {
    this.top?.unmount();
    this.root.replaceChildren();
    this.root.classList.remove('idle');
    this.screens.splice(this.screens.length - remove, remove);
    if (screen) this.screens.push(screen);
    this.root.hidden = !this.top;
    if (!this.top) {
      this.root.className = '';
      delete this.root.dataset.screen;
    }
    this.top?.mount(this.root, this.context());
    this.onScreenChange?.(this.root.hidden ? '' : this.root.className, this.top);
  }
  push(screen: Screen) { this.change(0, screen); }
  pop() { if (this.screens.length > 1) this.change(1); }
  replace(screen: Screen) { this.change(this.top ? 1 : 0, screen); }
  clear() { this.change(this.screens.length); }
  dispose() { this.clear(); this.root.remove(); }
}
