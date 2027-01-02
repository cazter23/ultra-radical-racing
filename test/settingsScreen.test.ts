import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARROW_KEY_BINDINGS, DEFAULT_KEY_BINDINGS, KEY_ACTIONS } from '../src/input/inputConfig';
import { PLAYER_ACCENTS } from '../src/input/splitBindings';
import { exportGarage, loadGarage } from '../src/meta/garage';
import { defaultSettings } from '../src/meta/settings';
import { renderGamepadSchematic, renderKeyboardSchematic, renderSplitKeyboardSchematic } from '../src/ui/controlsSchematics';
import { renderTabInstrument } from '../src/ui/settingsInstruments';
import { settings } from '../src/ui/settingsScreen';
import type { Context } from '../src/ui/stack';

// The suite runs in Node. This DOM fixture covers the widget operations used by Settings.
class TestElement extends EventTarget {
  children: TestElement[] = [];
  parent?: TestElement;
  data = '';
  innerHTML = '';
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  classes = new Set<string>();
  hidden = false;
  disabled = false;
  tabIndex = 0;
  style = { color: '', setProperty: vi.fn() };
  onclick?: (event: { target: TestElement }) => void;

  constructor(readonly tag: string) { super(); }

  get textContent(): string { return this.data + this.children.map(child => child.textContent).join(''); }
  set textContent(value: string) { this.replaceChildren(); this.data = value; }
  set className(value: string) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, on = !this.classes.has(name)) => on ? this.classes.add(name) : this.classes.delete(name),
  };

  append(...items: (TestElement | string)[]) {
    for (const item of items) {
      const child = typeof item === 'string' ? doc.createTextNode(item) : item;
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...items: TestElement[]) {
    for (const child of this.children) child.parent = undefined;
    this.children = [];
    this.data = '';
    this.append(...items);
  }
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  hasAttribute(key: string) { return this.attributes.has(key); }
  matches(selector: string): boolean {
    const match = selector.trim();
    if (match === '[data-key-action]') return this.attributes.has('data-key-action');
    if (match === '[hidden]') return this.hidden;
    if (match.startsWith('.')) return this.classList.contains(match.slice(1));
    if (match.includes(':enabled')) return this.tag === match.split(':')[0] && !this.disabled && this.tabIndex !== -1;
    return this.tag === match;
  }
  closest(selector: string): TestElement | undefined {
    return this.matches(selector) ? this : this.parent?.closest(selector);
  }
  querySelectorAll(selector: string): TestElement[] {
    const selectors = selector.split(',');
    return this.children.flatMap(child => [
      ...(selectors.some(part => child.matches(part)) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0]; }
  focus() { doc.activeElement = this; this.dispatchEvent(new Event('focus')); }
  click() { if (!this.disabled) this.onclick?.({ target: this }); }
}

class TestButton extends TestElement {
  constructor() { super('button'); }
}

const doc = Object.assign(new EventTarget(), {
  body: new TestElement('body'),
  activeElement: undefined as TestElement | undefined,
  fullscreenEnabled: true,
  fullscreenElement: null as TestElement | null,
  createElement: (tag: string) => tag === 'button' ? new TestButton() : new TestElement(tag),
  createTextNode(data: string) {
    const node = new TestElement('#text');
    node.data = data;
    return node;
  },
});
const win = Object.assign(new EventTarget(), { prompt: vi.fn() });

const markupFor = (svg: string, attribute: string, value: string) =>
  svg.match(new RegExp(`<[^<>]+ ${attribute}="${value}"[^<>]*>`))?.[0];

describe('Controls schematics', () => {
  it('marks all bound keys, highlights the active one, and escapes codes outside the drawing', () => {
    const svg = renderKeyboardSchematic(DEFAULT_KEY_BINDINGS, 'throttle');
    expect(svg.match(/data-key-action=/g)).toHaveLength(9);
    expect(markupFor(svg, 'data-active', 'true')).toContain('stroke="#ff396b"');
    expect(markupFor(svg, 'data-key-action', 'steerLeft')).toContain('stroke="#2ce6ff"');
    expect(markupFor(svg, 'data-key-action', 'reset')).toContain('stroke="#4f9bb5"');
    expect(svg).toContain('ACCELERATE · W');
    expect(renderKeyboardSchematic(ARROW_KEY_BINDINGS, 'throttle')).toContain('ACCELERATE · ↑');
    const custom = renderKeyboardSchematic({ ...DEFAULT_KEY_BINDINGS, throttle: 'F12' }, 'throttle');
    expect(markupFor(custom, 'data-key-action', 'throttle')).toBeUndefined();
    expect(custom).toContain('ACCELERATE · F12');
    expect(renderKeyboardSchematic({ ...DEFAULT_KEY_BINDINGS, throttle: '<&>' }, 'throttle'))
      .toContain('ACCELERATE · &lt;&amp;&gt;');
  });

  it.each([
    ['standard', 'RT', 'A', 'RB'],
    ['classic', 'A', 'RB', 'LB'],
    ['bumperNitro', 'RT', 'LB', 'RB'],
  ] as const)('draws %s mappings with live steering settings', (layout, throttle, nitro, drift) => {
    const svg = renderGamepadSchematic(layout, { stickDeadzone: 20, steerCurve: 1.9, activeAction: 'handbrake' });
    const callout = (control: string) => svg.split(`data-pad-callout="${control}"`)[1].split('</g>')[0];
    expect(callout(throttle)).toContain('ACCELERATE');
    expect(callout(nitro)).toContain('NITRO');
    expect(callout(drift)).toContain('DRIFT');
    expect(callout(drift)).toContain('#ff396b');
    expect(callout('B')).toContain('#ff396b');
    expect(callout('Menu')).toContain('PAUSE');
    expect(svg).toContain('DZ 20% · CURVE 1.9');
    expect(svg).toMatch(/data-deadzone[^>]*r="3.6"/);
  });

  it('color-codes all four zones and dims the other zones on isolation', () => {
    const normal = renderSplitKeyboardSchematic();
    const isolated = renderSplitKeyboardSchematic(2);
    PLAYER_ACCENTS.forEach((color, player) => {
      const zone = `P${player + 1}`;
      expect(markupFor(normal, 'data-player', zone)).toContain(color);
      const cap = markupFor(isolated, 'data-player', zone)!;
      expect(isolated).toContain(`<g opacity="${player === 2 ? 1 : 0.28}">
    ${cap}`);
    });
  });
});

describe('Settings instruments', () => {
  it('gives each preview a distinct composition with resolved SVG references', () => {
    const settings = defaultSettings('high');
    const scenes = new Set<string>();
    const keys = {
      graphics: ['gfx', 'fullscreen', 'fpsCounter', 'shadows', 'bloom', 'vignette', 'motionBlur', 'drivingFx'],
      audio: ['muted', 'master', 'music', 'engine', 'opponents', 'ambience', 'sfx'],
      camera: ['distance', 'fov', 'speedFov', 'cameraShake', 'driftCamera', 'speedFx', 'speedUnit', 'hudLayout'],
      gameplay: ['reducedMotion', 'idlePowerSaver', 'defaultDifficulty', 'playerName', 'exportSave', 'importSave', 'resetProg', 'relayUrl'],
    };
    for (const tab of Object.keys(keys) as (keyof typeof keys)[]) {
      for (const focusedKey of keys[tab]) {
        const { svg, cells } = renderTabInstrument(tab, { settings, focusedKey });
        expect(cells).toHaveLength(4);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
        expect(new Set(ids).size).toBe(ids.length);
        for (const match of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(match[1]);
        scenes.add(svg.replace(/<text.*?<\/text>/g, ''));
      }
    }
    expect(scenes.size).toBe(30);
  });

  it('freezes decorative movement and keeps the driver portrait tied to garage paint', () => {
    const settings = defaultSettings('high');
    settings.reducedMotion = true;
    const profile = { activeCarName: 'Breaker GT', activeCarId: 'breaker-gt', paint: 0x00aa88,
      cash: 42, ownedCars: 1, totalCars: 15 };
    const { svg } = renderTabInstrument('gameplay', { settings, focusedKey: 'playerName', profile });
    expect(svg).toContain('class="art-still"');
    expect(svg).toContain('#00aa88');
    expect(svg).toContain('Breaker GT');
  });

  it('balances SVG elements, escapes profile text and always supplies four cells', () => {
    const s = defaultSettings('high');
    s.playerName = '<>&"';
    s.relayUrl = 'wss://<>&"';
    for (const tab of ['graphics', 'audio', 'camera', 'gameplay'] as const) {
      for (const focusedKey of ['playerName', 'relayUrl', 'hudLayout', 'defaultDifficulty', 'reducedMotion']) {
        const { svg, cells } = renderTabInstrument(tab, { settings: s, focusedKey });
        expect(cells).toHaveLength(4);
        expect(svg).toContain('viewBox="0 0 600 265"');
        const stack: string[] = [];
        for (const [tag, close, name] of svg.matchAll(/<(\/?)(\w+)[^>]*>/g)) {
          if (close) expect(stack.pop()).toBe(name);
          else if (!tag.endsWith('/>')) stack.push(name);
        }
        expect(stack).toEqual([]);
        if (tab === 'gameplay' && ['playerName', 'relayUrl'].includes(focusedKey)) {
          expect(svg).toContain('&lt;&gt;&amp;&quot;');
        }
      }
    }
  });

  it('applies graphics overrides and reflects each independent effect', () => {
    const s = defaultSettings('high');
    s.motionBlur = 'full';
    s.shadows = true;
    s.reducedMotion = false;
    const preview = () => renderTabInstrument('graphics', { settings: s, focusedKey: 'gfx' }).svg;
    const initial = preview();
    for (const key of ['shadows', 'bloom', 'fpsCounter', 'reducedMotion', 'drivingFx', 'vignette'] as const) {
      s[key] = !s[key];
      expect(preview()).not.toBe(initial);
      s[key] = !s[key];
    }
    s.gfx = 'low';
    const low = preview();
    expect(low).toContain('LOW · FAST');
    s.shadows = false;
    s.motionBlur = 'off';
    expect(preview()).toBe(low);
  });

  it('reads channel levels, scales the master bus trace, and displays the muted banner', () => {
    const s = defaultSettings('high');
    s.music = 30;
    const preview = () => renderTabInstrument('audio', { settings: s, focusedKey: 'music' });
    expect(preview().svg).toContain('30%');
    expect(preview().cells[1].hot).toBe(true);
    const loud = preview().svg.match(/<path d="M0,[^"]+"/)?.[0];
    s.master = 20;
    const quiet = preview().svg.match(/<path d="M0,[^"]+"/)?.[0];
    expect(quiet).not.toBe(loud);
    expect(preview().svg).toContain('20% OUT');
    s.muted = true;
    expect(preview().svg).toContain('AUDIO MUTED');
  });

  it('suppresses chase camera motion while retaining the configured distance and FOV', () => {
    const s = defaultSettings('high');
    Object.assign(s, { cameraShake: 'high', speedFov: 'full', driftCamera: true, reducedMotion: false });
    const rig = () => renderTabInstrument('camera', { settings: s, focusedKey: 'distance' }).svg;
    expect(rig()).toContain('DRIFT ROLL');
    expect(rig()).toContain('stroke-dasharray');
    s.reducedMotion = true;
    expect(rig()).not.toContain('DRIFT ROLL');
    expect(rig()).not.toContain('stroke-dasharray');
    expect(rig()).toContain(s.distance + ' m');
    expect(rig()).toContain(s.fov + '°');
  });

  it('renders HUD layouts with unit switches, clean-view badge, and exact motion-blur telemetry labels', () => {
    const s = defaultSettings('high');
    s.motionBlur = 'subtle';
    expect(renderTabInstrument('graphics', { settings: s, focusedKey: 'motionBlur' }).cells[3].value).toBe('Subtle');
    s.motionBlur = 'full';
    expect(renderTabInstrument('graphics', { settings: s, focusedKey: 'motionBlur' }).cells[3].value).toBe('Full');

    s.hudLayout = 'full';
    s.speedUnit = 'kmh';
    expect(renderTabInstrument('camera', { settings: s, focusedKey: 'hudLayout' }).svg).toContain('248 KM/H');
    s.speedUnit = 'mph';
    expect(renderTabInstrument('camera', { settings: s, focusedKey: 'speedUnit' }).svg).toContain('154 MPH');
    s.hudLayout = 'off';
    expect(renderTabInstrument('camera', { settings: s, focusedKey: 'hudLayout' }).svg).toContain('HUD OFF');
  });

  it('renders hot-pink danger styling on Reset garage progress manifest and preserves active instrument on footer focus', () => {
    const s = defaultSettings('high');
    const manifest = renderTabInstrument('gameplay', {
      settings: s, focusedKey: 'resetProg',
      profile: { cash: 42000, ownedCars: 4, totalCars: 15, activeCarName: 'Shinkai RS' },
    });
    expect(manifest.tag).toBe('Garage manifest');
    expect(manifest.svg).toContain('#ff396b');
    expect(manifest.svg).toContain('$42,000');
    expect(manifest.svg).toContain('4 / 15');
    expect(manifest.svg).toContain('Shinkai RS');
  });
});

describe('Settings screen', () => {
  let root: TestElement;
  let screen: ReturnType<typeof settings>;
  let ctx: Context;

  const select = (name: string) => root.querySelectorAll('.settings-tabs')[0]
    .querySelectorAll('button').find(btn => btn.textContent === name)!.click();
  const row = (name: string) => root.querySelector('.settings-panel')!
    .querySelectorAll('button').find(btn => btn.querySelector('b')?.data === name)!;
  const action = (name: string) => root.querySelector('.settings-actions')!
    .querySelectorAll('button').find(btn => btn.textContent === name)!;
  const keydown = (code: string) => win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code }));

  beforeEach(() => {
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', win);
    vi.stubGlobal('Element', TestElement);
    vi.stubGlobal('HTMLButtonElement', TestButton);
    vi.stubGlobal('HTMLInputElement', class {});
    doc.fullscreenElement = null;
    doc.body.className = '';
    win.prompt.mockReset();
    root = new TestElement('div');
    ctx = {
      settings: defaultSettings('high'),
      garage: loadGarage(),
      applySettings: vi.fn(),
      nav: { pop: vi.fn() } as unknown as Context['nav'],
      players: [],
      device: 'keyboard',
      mode: {} as Context['mode'],
      trackId: 'test',
      options: {},
      dev: false,
      freeAll: false,
      saveGarage: vi.fn(),
      preview: vi.fn(),
      start: vi.fn(),
      home: vi.fn(),
      resume: vi.fn(),
      retry: vi.fn(),
    };
    screen = settings();
    screen.mount(root as unknown as HTMLElement, ctx);
  });

  afterEach(() => {
    screen.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['Graphics', [['Display', 'Quality preset', 'Fullscreen', 'FPS counter'],
      ['Effects', 'Sun shadows', 'Bloom', 'Vignette', 'Motion blur', 'Driving particles']], [], ['Motion blur']],
    ['Audio', [['Output', 'Mute all', 'Master'], ['Mix', 'Music', 'Engine', 'Opponents', 'Ambience', 'Effects']],
      [], ['Master', 'Music', 'Engine', 'Opponents', 'Ambience', 'Effects']],
    ['Camera & HUD', [['Chase Camera', 'Camera distance', 'Base FOV', 'Speed & nitro FOV', 'Camera shake',
      'Drift camera', 'Speed-feel effects'], ['HUD', 'Speed units', 'HUD layout']], ['HUD layout'],
      ['Camera distance', 'Base FOV', 'Speed & nitro FOV', 'Camera shake']],
    ['Controls', [['Keyboard', 'Keyboard preset', 'Key bindings'], ['Gamepad', 'Gamepad layout', 'Gamepad rumble',
      'Rumble strength', 'Stick deadzone', 'Steering curve', 'Trigger deadzone']], ['Keyboard preset', 'Gamepad layout'],
      ['Rumble strength', 'Stick deadzone', 'Steering curve', 'Trigger deadzone']],
    ['General', [['Comfort & Defaults', 'Reduced motion', 'Idle power saver', 'Default difficulty'], ['Profile & Save Data', 'Driver name',
      'Export save data', 'Import save data', 'Reset garage progress'], ['Network', 'Multiplayer relay']],
      ['Default difficulty'], []],
  ] as const)('groups %s and meters only scalar options', (tab, groups, categories, scalars) => {
    select(tab);
    expect(root.querySelectorAll('.settings-group').map(group => [
      group.querySelector('.settings-group-label')?.textContent,
      ...group.querySelectorAll('button').map(btn => btn.querySelector('b')?.data),
    ])).toEqual(groups);
    for (const name of categories) {
      const option = row(name);
      option.click();
      expect(option.classList.contains('no-meter')).toBe(true);
    }
    for (const name of scalars) {
      expect(row(name).classList.contains('no-meter')).toBe(false);
      expect(row(name).classList.contains('metered')).toBe(true);
    }
  });

  const preview = () => root.querySelector('.instrument')!.innerHTML;
  it('updates the stage and telemetry on focus, pointer input, changes and reset', () => {
    const initial = preview();
    row('Sun shadows').click();
    expect(preview()).not.toBe(initial);
    expect(root.querySelector('.hot')?.textContent).toContain('Shadows');
    row('FPS counter').click();
    expect(preview().includes('120 FPS')).toBe(ctx.settings.fpsCounter);
    row('Bloom').dispatchEvent(new Event('pointerenter'));
    expect(root.querySelector('.hot')?.textContent).toContain('Post-FX');
    doc.body.className = 'kbd-nav';
    row('Sun shadows').dispatchEvent(new Event('pointerenter'));
    expect(root.querySelector('.hot')?.textContent).toContain('Post-FX');
    action('Reset tab').click();
    row('Quality preset').focus();
    expect(preview()).toBe(initial);
    select('Audio');
    row('Mute all').click();
    expect(preview()).toContain('AUDIO MUTED');
    select('Controls');
    expect(root.querySelector('.settings-telemetry')?.hidden).toBe(true);
  });

  it('switches camera modes, HUD density and speed units live', () => {
    ctx.settings.hudLayout = 'full';
    ctx.settings.speedUnit = 'kmh';
    select('Camera & HUD');
    expect(preview()).toContain(ctx.settings.distance + ' m');
    row('Speed units').focus();
    expect(preview()).toContain('248 KM/H');
    row('Speed units').click();
    expect(preview()).toContain('154 MPH');
    row('HUD layout').focus();
    expect(preview()).toContain('NEAR MISS');
    row('HUD layout').click();
    expect(preview()).not.toContain('NEAR MISS');
    expect(preview()).toContain('154 MPH');
    row('HUD layout').click();
    expect(preview()).not.toContain('154 MPH');
    expect(preview()).not.toContain('POS');
  });

  it('switches General diagrams and refreshes the garage after actions', () => {
    select('General');
    expect(preview()).toContain('DYNAMIC');
    row('Reduced motion').click();
    expect(preview()).toContain('DAMPED');
    row('Default difficulty').focus();
    expect(preview()).toContain('AI PACK');
    const pack = preview();
    row('Default difficulty').click();
    expect(preview()).not.toBe(pack);
    row('Multiplayer relay').focus();
    expect(preview()).toContain('DEFAULT SERVER');
    win.prompt.mockReturnValueOnce('wss://relay.test');
    row('Multiplayer relay').click();
    expect(preview()).toContain('wss://relay.test');
    ctx.garage.cash = 123456;
    win.prompt.mockReturnValueOnce('KAI');
    row('Driver name').click();
    expect(preview()).toContain('KAI');
    expect(preview()).toContain('$123,456');
    expect(preview()).toContain(ctx.garage.ownedCars.length + ' / ');
    expect(preview()).not.toContain('#ff396b');
    row('Reset garage progress').focus();
    expect(preview()).toContain('#ff396b');
    row('Reset garage progress').click();
    row('Reset garage progress').click();
    expect(preview()).not.toContain('$123,456');
    win.prompt.mockReturnValueOnce(exportGarage({ ...ctx.garage, cash: 98765 }));
    row('Import save data').click();
    expect(preview()).toContain('$98,765');
  });

  it('updates fullscreen in place', () => {
    const fullscreen = row('Fullscreen');
    fullscreen.focus();
    expect(fullscreen.dataset.toggle).toBe('false');
    const before = preview();
    doc.fullscreenElement = root;
    doc.dispatchEvent(new Event('fullscreenchange'));
    expect(fullscreen.dataset.toggle).toBe('true');
    expect(preview()).not.toBe(before);
    expect(row('Fullscreen')).toBe(fullscreen);
    expect(doc.activeElement).toBe(fullscreen);
  });

  it('updates override badges while keeping the controlling row focused', () => {
    const toggle = (name: string) => {
      const btn = row(name);
      btn.focus();
      screen.onInput?.('right');
      expect(row(name)).toBe(btn);
      expect(doc.activeElement).toBe(btn);
    };
    toggle('Quality preset');
    expect(row('Sun shadows').dataset.overridden).toBe('HIGH ONLY');
    expect(row('Motion blur').dataset.overridden).toBe('HIGH ONLY');
    toggle('Quality preset');
    expect(row('Sun shadows').dataset.overridden).toBeUndefined();
    toggle('Quality preset');
    select('Audio');
    toggle('Mute all');
    for (const name of ['Master', 'Music', 'Engine', 'Opponents', 'Ambience', 'Effects']) {
      expect(row(name).dataset.overridden).toBe('MUTED');
    }
    toggle('Mute all');
    expect(row('Master').dataset.overridden).toBeUndefined();
    select('Controls');
    toggle('Gamepad rumble');
    expect(row('Rumble strength').dataset.overridden).toBe('RUMBLE OFF');
    toggle('Gamepad rumble');
    expect(row('Rumble strength').dataset.overridden).toBeUndefined();
    select('General');
    toggle('Reduced motion');
    select('Graphics');
    expect(row('Motion blur').dataset.overridden).toBe('REDUCED MOTION');
    select('Camera & HUD');
    for (const name of ['Speed & nitro FOV', 'Camera shake', 'Drift camera']) {
      expect(row(name).dataset.overridden).toBe('REDUCED MOTION');
    }
    select('General');
    toggle('Reduced motion');
    select('Graphics');
    expect(row('Motion blur').dataset.overridden).toBe('HIGH ONLY');
  });

  it('updates trigger calibration and rumble intensity on the focused pad', () => {
    select('Controls');
    const host = root.querySelector('.controls-svg')!;
    row('Trigger deadzone').focus();
    row('Trigger deadzone').click();
    expect(host.innerHTML).toContain('LT / RT   ' + ctx.settings.triggerDeadzone + '%');
    ctx.settings.rumble = true;
    row('Rumble strength').focus();
    row('Rumble strength').click();
    expect(host.innerHTML).toContain('RUMBLE ' + ctx.settings.rumbleStrength + '%');
    row('Gamepad rumble').click();
    expect(host.innerHTML).toContain('RUMBLE OFF');
  });

  it('switches hardware on focus and pointer hover and updates the diagram in place', () => {
    select('Controls');
    const pane = root.querySelector('.settings-bindings')!;
    const stage = pane.querySelector('.controls-stage')!;
    const host = stage.querySelector('.controls-svg')!;
    const flip = stage.querySelector('.controls-hw-flip')!;
    const layout = row('Gamepad layout');
    expect(stage.dataset.hw).toBe('keyboard');
    for (const name of ['Gamepad layout', 'Gamepad rumble', 'Rumble strength',
      'Stick deadzone', 'Steering curve', 'Trigger deadzone']) {
      row('Keyboard preset').focus();
      doc.body.classList.add('kbd-nav');
      row(name).dispatchEvent(new Event('pointerenter'));
      expect(stage.dataset.hw).toBe('keyboard');
      row(name).focus();
      expect(stage.dataset.hw).toBe('gamepad');
    }
    doc.body.classList.remove('kbd-nav');
    layout.focus();
    screen.onInput?.('right');
    expect(host.innerHTML).toContain('data-pad-callout="RB"');
    expect(stage.textContent).toContain('Gamepad · Classic');
    expect(doc.activeElement).toBe(layout);
    row('Stick deadzone').focus();
    screen.onInput?.('right');
    row('Steering curve').focus();
    screen.onInput?.('right');
    expect(host.innerHTML).toContain('DZ 16% · CURVE 1.9');
    row('Keyboard preset').dispatchEvent(new Event('pointerenter'));
    expect(stage.dataset.hw).toBe('keyboard');
    row('Keyboard preset').focus();
    screen.onInput?.('right');
    expect(stage.textContent).toContain('Keyboard · Arrows');
    expect(doc.activeElement).toBe(row('Keyboard preset'));
    flip.click();
    expect(stage.dataset.hw).toBe('gamepad');
    row('Key bindings').focus();
    expect(stage.dataset.hw).toBe('keyboard');
    flip.click();
    const key = pane.querySelector('.keybind-btn')!;
    key.focus();
    expect(stage.dataset.hw).toBe('keyboard');
    expect(host.innerHTML).toContain('ACCELERATE · ↑');
    expect(key.closest('.settings-binding')?.classList.contains('is-active')).toBe(true);
    expect(flip.tabIndex).toBe(-1);
    flip.click();
    expect(stage.dataset.hw).toBe('gamepad');
    flip.click();
    expect(stage.dataset.hw).toBe('keyboard');
    select('Audio');
    select('Controls');
    expect(stage.dataset.hw).toBe('keyboard');
    expect(host.innerHTML).not.toContain('data-active="true"');
  });

  it('delegates keycap hover and click to the corresponding rebind action', () => {
    select('Controls');
    const host = root.querySelector('.controls-svg')!;
    const cap = new TestElement('rect');
    cap.setAttribute('data-key-action', 'brake');
    const event = (name: string) => Object.defineProperty(new Event(name), 'target', { value: cap });
    doc.body.classList.add('kbd-nav');
    host.dispatchEvent(event('pointerover'));
    expect(host.innerHTML).not.toContain('BRAKE / REVERSE · S');
    doc.body.classList.remove('kbd-nav');
    host.dispatchEvent(event('pointerover'));
    expect(host.innerHTML).toContain('BRAKE / REVERSE · S');
    host.dispatchEvent(event('click'));
    const brake = root.querySelectorAll('.keybind-btn').find(key => key.dataset.action === 'brake')!;
    expect(brake.textContent).toBe('Press key…');
    keydown('F12');
    expect(brake.textContent).toBe('F12');
    expect(host.innerHTML).toContain('BRAKE / REVERSE · F12');
  });

  it('moves through the two-column binding grid with directional input', () => {
    select('Controls');
    const jump = row('Key bindings');
    const [solo] = root.querySelectorAll('.settings-view');
    const keys = root.querySelector('.settings-binding-grid')!.querySelectorAll('.keybind-btn');
    expect(keys).toHaveLength(9);
    keys[0].focus();
    const move = (direction: 'left' | 'right' | 'up' | 'down', target: TestElement) => {
      screen.onInput?.(direction);
      expect(doc.activeElement).toBe(target);
    };
    move('right', keys[1]);
    move('right', keys[1]);
    move('up', solo);
    keys[1].focus();
    move('left', keys[0]);
    move('left', jump);
    keys[0].focus();
    move('down', keys[2]);
    keys[8].focus();
    move('down', action('Reset tab'));
  });

  it('shows the four-player map and isolates the hovered legend zone', () => {
    select('Controls');
    root.querySelectorAll('.settings-view')[1].click();
    const split = root.querySelector('.settings-split')!;
    const svg = split.querySelector('.controls-svg')!;
    const cards = split.querySelector('.settings-split-grid')!.querySelectorAll('.settings-split-row');
    expect(split.hidden).toBe(false);
    expect(cards.map(card => card.querySelector('b')?.textContent)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(svg.innerHTML).toBe(renderSplitKeyboardSchematic());
    cards[2].dispatchEvent(new Event('pointerenter'));
    expect(svg.innerHTML).toBe(renderSplitKeyboardSchematic(2));
    cards[2].dispatchEvent(new Event('pointerleave'));
    expect(svg.innerHTML).toBe(renderSplitKeyboardSchematic());
  });

  it('navigates the bindings views, swaps keys, and cancels listening with Escape', () => {
    select('Controls');
    const jump = row('Key bindings');
    jump.focus();
    screen.onInput?.('confirm');
    const keys = root.querySelectorAll('.keybind-btn');
    const [solo, split] = root.querySelectorAll('.settings-view');
    expect(keys).toHaveLength(9);
    expect(doc.activeElement).toBe(keys[0]);
    screen.onInput?.('up');
    expect(doc.activeElement).toBe(solo);
    screen.onInput?.('down');
    expect(doc.activeElement).toBe(keys[0]);
    screen.onInput?.('up');
    expect(doc.activeElement).toBe(solo);
    screen.onInput?.('right');
    expect(doc.activeElement).toBe(split);
    expect(root.querySelector('.settings-bindings')?.hidden).toBe(true);
    expect(root.querySelector('.settings-split')?.hidden).toBe(false);
    expect(root.querySelectorAll('.settings-split-row')).toHaveLength(4);
    screen.onInput?.('down');
    expect(doc.activeElement).toBe(action('Reset tab'));
    split.focus();
    screen.onInput?.('left');
    expect(doc.activeElement).toBe(solo);
    expect(root.querySelector('.settings-bindings')?.hidden).toBe(false);
    screen.onInput?.('left');
    expect(doc.activeElement).toBe(jump);
    screen.onInput?.('right');
    expect(doc.activeElement).toBe(solo);
    split.click();
    jump.click();
    expect(doc.activeElement).toBe(keys[0]);
    screen.onInput?.('left');
    expect(doc.activeElement).toBe(jump);
    jump.click();
    screen.onInput?.('confirm');
    expect(keys[0].textContent).toBe('Press key…');
    keydown('Escape');
    expect(doc.activeElement).toBe(keys[0]);
    expect(keys[0].classList.contains('listening')).toBe(false);
    expect(ctx.nav.pop).not.toHaveBeenCalled();
    screen.onInput?.('confirm');
    const [first, second] = KEY_ACTIONS;
    const original = ctx.settings.keyBindings[first];
    const swap = ctx.settings.keyBindings[second];
    keydown(swap);
    expect(ctx.settings.keyBindings).toMatchObject({ [first]: swap, [second]: original });
    expect(jump.textContent).toContain('Custom · 9 KEYS');
    expect(doc.activeElement).toBe(keys[0]);
    keys.at(-1)?.focus();
    screen.onInput?.('down');
    expect(doc.activeElement).toBe(action('Reset tab'));
    screen.onInput?.('back');
    expect(ctx.nav.pop).toHaveBeenCalledOnce();
  });

  it('edits the driver name, resets General defaults, and confirms destructive actions twice', () => {
    Object.assign(ctx.settings, { playerName: 'KAI', defaultDifficulty: 'hard', reducedMotion: true, relayUrl: 'wss://relay.test' });
    select('General');
    expect(row('Driver name').textContent).toContain('KAI');
    win.prompt.mockReturnValue('  LONG DRIVER NAME HERE  ');
    row('Driver name').click();
    expect(ctx.settings.playerName).toBe('LONG DRIVER NAME');
    expect(ctx.applySettings).toHaveBeenCalledOnce();
    action('Reset tab').click();
    expect(ctx.settings).toMatchObject({ playerName: '', defaultDifficulty: 'normal', reducedMotion: false, relayUrl: '' });
    expect(row('Driver name').textContent).toContain('DRIVER');

    ctx.garage.cash = 123456;
    ctx.settings.master = 5;
    row('Reset garage progress').click();
    expect(root.querySelector('.settings-stage-header')?.querySelector('b')?.textContent).toBe('Garage manifest');
    action('Done').focus();
    expect(root.querySelector('.settings-stage-header')?.querySelector('b')?.textContent).toBe('Garage manifest');
    action('Reset all').click();
    expect(row('Reset garage progress').textContent).toContain('CONFIRM?');
    expect(row('Reset garage progress').classList.contains('danger')).toBe(true);
    expect(action('Confirm reset all?').classList.contains('danger')).toBe(true);
    expect(ctx.garage.cash).toBe(123456);
    expect(ctx.settings.master).toBe(5);
    select('Audio');
    select('General');
    expect(row('Reset garage progress').textContent).toContain('WIPE');
    row('Reset garage progress').click();
    expect(ctx.garage.cash).toBe(123456);
    row('Reset garage progress').click();
    expect(ctx.garage.cash).toBe(loadGarage().cash);
    action('Reset all').click();
    expect(ctx.settings.master).toBe(5);
    action('Confirm reset all?').click();
    expect(ctx.settings.master).toBe(defaultSettings('high').master);
    expect(action('Reset all').classList.contains('danger')).toBe(false);
  });

  it('removes fullscreen and rebind listeners on unmount', () => {
    const removeFs = vi.spyOn(doc, 'removeEventListener');
    const removeKey = vi.spyOn(win, 'removeEventListener');
    select('Controls');
    row('Key bindings').click();
    screen.onInput?.('confirm');
    expect(() => screen.unmount()).not.toThrow();
    expect(removeFs).toHaveBeenCalledWith('fullscreenchange', expect.any(Function));
    expect(removeKey).toHaveBeenCalledWith('keydown', expect.any(Function), true);
    expect(keydown('Escape')).toBe(true);
  });
});
