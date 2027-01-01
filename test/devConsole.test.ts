import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI } from '../src/ai/aiConfig';
import { AUDIO } from '../src/audio/audioConfig';
import { CAMERA } from '../src/camera/cameraConfig';
import { CAR } from '../src/car/carConfig';
import { NITRO } from '../src/car/nitroConfig';
import {
  executeConsoleCommand,
  getAutocomplete,
  resolveCarId,
  resolveConfigPath,
  resolvePaintOption,
  resolveTrackAlias,
  tokenizeCommand,
  type ConsoleBridge,
} from '../src/debug/consoleCommands';
import { createDevConsole } from '../src/debug/devConsole';
import { FX } from '../src/game/fx';
import { RACE } from '../src/game/raceConfig';
import { TIME_TRIAL } from '../src/game/timeTrialConfig';
import { isKeyboardCaptured, Keyboard, setKeyboardCaptured } from '../src/input/Keyboard';
import { menuInput, type Action } from '../src/input/menu';
import { RENDER } from '../src/render/renderConfig';

function makeMockBridge(overrides: Partial<ConsoleBridge> = {}) {
  const calls: string[] = [];
  let inRace = true;
  let online = false;
  let cash = 12000;
  let fps = false;
  let autopilot = false;
  let timeScale = 1;
  let ghosts = 3;
  let playerS = 400;
  const stats: Record<string, unknown> = { maxSpeed: 70, accel: 34, grip: 22 };

  const bridge: ConsoleBridge = {
    getContextChips: () => (
      inRace
        ? [{ label: 'C1 SHINKAI BAY', tone: 'accent' }, { label: 'SHINKAI RS' }]
        : [{ label: 'CAR MEET', tone: 'accent' }]
    ),
    isInRace: () => inRace,
    isOnline: () => online,
    getPlayerTrackPos: () => (inRace ? { s: playerS, trackLength: 3200 } : null),
    getPlayerStats: () => (inRace ? stats : null),

    switchTrack: (id) => { calls.push(`track:${id}`); return `Loaded ${id}.`; },
    switchCar: (id) => { calls.push(`car:${id}`); return `Switched car to ${id}.`; },
    switchPaint: (id) => { calls.push(`paint:${id}`); return `Applied ${id}.`; },
    setLook: (look) => { calls.push(`look:${look}`); return `Look set to ${look}.`; },
    setMode: (mode) => { calls.push(`mode:${mode}`); return `Mode set to ${mode}.`; },
    setDifficulty: (diff) => { calls.push(`difficulty:${diff}`); return `Difficulty ${diff}.`; },
    setRivals: (count) => { calls.push(`rivals:${count}`); return `Rivals ${count}.`; },
    setLaps: (laps) => { calls.push(`laps:${laps}`); return `Laps ${laps}.`; },
    restartRace: () => { calls.push('restart'); return 'Restarted.'; },
    goMenu: () => { calls.push('menu'); inRace = false; return 'Menu.'; },

    teleport: (s, lat) => {
      playerS = ((s % 3200) + 3200) % 3200;
      calls.push(`tp:${playerS}:${lat}`);
      return { s: playerS, lateral: lat };
    },
    setSpeed: (kmh) => { calls.push(`speed:${kmh}`); return kmh; },
    setNitro: (frac) => { calls.push(`nitro:${frac}`); return frac; },
    setAutopilot: (enabled) => {
      autopilot = enabled ?? !autopilot;
      calls.push(`autopilot:${autopilot}`);
      return autopilot;
    },
    advanceLap: () => {
      calls.push('lap');
      return { lap: 2, completedLaps: 1, totalLaps: 3, finished: false };
    },
    finishRace: () => { calls.push('finish'); return true; },
    getTimeScale: () => timeScale,
    setTimeScale: (scale) => { timeScale = scale; calls.push(`timescale:${scale}`); return scale; },

    getCash: () => cash,
    setCash: (next) => { cash = next; calls.push(`cash:${next}`); return cash; },
    unlockAll: () => { calls.push('unlock:all'); return true; },
    getGhostCount: () => ghosts,
    clearGhosts: () => { const n = ghosts; ghosts = 0; calls.push('ghost:clear'); return n; },
    resetSave: () => { cash = 0; ghosts = 0; calls.push('reset:save'); },

    setGfx: (preset) => { calls.push(`gfx:${preset}`); return `GFX ${preset}`; },
    getFpsEnabled: () => fps,
    setFpsEnabled: (enabled) => { fps = enabled; calls.push(`fps:${enabled}`); return fps; },
    setOverlay: (enabled) => { const next = enabled ?? true; calls.push(`overlay:${next}`); return next; },
    setGui: (enabled) => { const next = enabled ?? true; calls.push(`gui:${next}`); return next; },
    setMute: (muted) => { AUDIO.muted = muted; calls.push(`mute:${muted}`); return muted; },
    onConfigMutated: (ns, key) => { calls.push(`mut:${ns}.${key}`); },
    ...overrides,
  };

  return {
    bridge,
    calls,
    stats,
    setInRace: (v: boolean) => { inRace = v; },
    setOnline: (v: boolean) => { online = v; },
  };
}

describe('consoleCommands (Node-safe)', () => {
  const saved = {
    exposure: RENDER.exposure,
    gfxPreset: RENDER.gfxPreset,
    fxEnabled: FX.enabled,
    gravity: CAR.gravity,
    driftFill: NITRO.driftFill,
    wallMargin: AI.wallMargin,
    ghostEnabled: TIME_TRIAL.ghostEnabled,
    muted: AUDIO.muted,
    baseFov: CAMERA.baseFov,
    laps: RACE.laps,
  };

  afterEach(() => {
    RENDER.exposure = saved.exposure;
    RENDER.gfxPreset = saved.gfxPreset;
    FX.enabled = saved.fxEnabled;
    CAR.gravity = saved.gravity;
    NITRO.driftFill = saved.driftFill;
    AI.wallMargin = saved.wallMargin;
    TIME_TRIAL.ghostEnabled = saved.ghostEnabled;
    AUDIO.muted = saved.muted;
    CAMERA.baseFov = saved.baseFov;
    RACE.laps = saved.laps;
  });

  it('tokenizes plain args, quotes, escapes, and rejects unterminated quotes', () => {
    expect(tokenizeCommand('track c1')).toEqual({ tokens: ['track', 'c1'] });
    expect(tokenizeCommand('paint "Bay Blue"')).toEqual({ tokens: ['paint', 'Bay Blue'] });
    expect(tokenizeCommand("set RENDER.shadowTint '#112233'")).toEqual({
      tokens: ['set', 'RENDER.shadowTint', '#112233'],
    });
    expect(tokenizeCommand('echo "a \\"b\\" c"')).toEqual({ tokens: ['echo', 'a "b" c'] });
    expect(tokenizeCommand('paint "unterminated').error).toMatch(/Unterminated/);
  });

  it('resolves track aliases c1..c8, car ids, and paint ids', () => {
    expect(resolveTrackAlias('c1')).toBe('c1-shinkai-bay');
    expect(resolveTrackAlias('C8')).toBe('c8-kazan-steelworks');
    expect(resolveTrackAlias('test')).toBe('test');
    expect(resolveTrackAlias('nope')).toBeUndefined();

    expect(resolveCarId('VECTOR-S')).toBe('vector-s');
    expect(resolveCarId('default')).toBe('shinkai-rs');
    expect(resolveCarId('missing')).toBeUndefined();

    expect(resolvePaintOption('bay-blue')?.id).toBe('paint:bay-blue');
    expect(resolvePaintOption('paint:candy-red')?.id).toBe('paint:candy-red');
    expect(resolvePaintOption('Bay Blue')?.id).toBe('paint:bay-blue');
    expect(resolvePaintOption('not-a-paint')).toBeUndefined();
  });

  it('executes scene & race switching commands', async () => {
    const { bridge, calls } = makeMockBridge();
    expect((await executeConsoleCommand('track c5', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('car vector-s', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('paint bay-blue', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('look goldenhour', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('mode tt', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('difficulty hard', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('rivals 4', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('laps 5', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('restart', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('menu', bridge)).lines[0].kind).toBe('ok');

    expect(calls).toEqual([
      'track:c5-yotsuba-metro',
      'car:vector-s',
      'paint:paint:bay-blue',
      'look:goldenHour',
      'mode:time-trial',
      'difficulty:hard',
      'rivals:4',
      'laps:5',
      'restart',
      'menu',
    ]);
  });

  it('handles relative tp, speed, nitro, autopilot, lap, finish, and timescale', async () => {
    const { bridge, calls } = makeMockBridge();
    await executeConsoleCommand('tp +200', bridge);
    await executeConsoleCommand('tp -150 2.5', bridge);
    await executeConsoleCommand('tp 100', bridge);
    await executeConsoleCommand('speed 220', bridge);
    await executeConsoleCommand('nitro full', bridge);
    await executeConsoleCommand('nitro 50', bridge);
    await executeConsoleCommand('autopilot on', bridge);
    await executeConsoleCommand('autopilot', bridge);
    await executeConsoleCommand('lap', bridge);
    await executeConsoleCommand('finish', bridge);
    await executeConsoleCommand('timescale 0.25', bridge);

    expect(calls).toEqual([
      'tp:600:0',
      'tp:450:2.5',
      'tp:100:0',
      'speed:220',
      'nitro:1',
      'nitro:0.5',
      'autopilot:true',
      'autopilot:false',
      'lap',
      'finish',
      'timescale:0.25',
    ]);

    expect((await executeConsoleCommand('timescale 5', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('timescale 0.05', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('speed -10', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('nitro 150', bridge)).lines[0].kind).toBe('err');
  });

  it('guards race-only and online-MP cheat shortcuts cleanly', async () => {
    const { bridge, setInRace, setOnline } = makeMockBridge();
    setOnline(true);
    for (const cmd of ['track c2', 'tp 100', 'speed 200', 'nitro full', 'autopilot on', 'lap', 'finish', 'timescale 0.5', 'restart', 'car vector-s']) {
      const res = await executeConsoleCommand(cmd, bridge);
      expect(res.lines[0].kind, cmd).toBe('err');
      expect(res.lines[0].text, cmd).toMatch(/online/i);
    }

    setOnline(false);
    setInRace(false);
    for (const cmd of ['tp 100', 'speed 200', 'nitro 50', 'autopilot on', 'lap', 'finish', 'timescale 0.5', 'overlay on', 'gui on']) {
      const res = await executeConsoleCommand(cmd, bridge);
      expect(res.lines[0].kind, cmd).toBe('err');
    }
  });

  it('handles cash, unlock all, ghost, and reset save confirmation guard', async () => {
    const { bridge, calls } = makeMockBridge();
    expect((await executeConsoleCommand('cash +5000', bridge)).lines[0].text).toContain('$17,000');
    expect((await executeConsoleCommand('cash 100000', bridge)).lines[0].text).toContain('$100,000');
    expect((await executeConsoleCommand('unlock all', bridge)).lines[0].kind).toBe('ok');

    expect((await executeConsoleCommand('ghost off', bridge)).lines[0].kind).toBe('ok');
    expect(TIME_TRIAL.ghostEnabled).toBe(false);
    expect((await executeConsoleCommand('ghost on', bridge)).lines[0].kind).toBe('ok');
    expect(TIME_TRIAL.ghostEnabled).toBe(true);
    expect((await executeConsoleCommand('ghost clear', bridge)).lines[0].text).toContain('3 stored PB ghosts');

    // Confirmation guard: without "confirm", must warn and NOT wipe
    const warnRes = await executeConsoleCommand('reset save', bridge);
    expect(warnRes.lines[0].kind).toBe('warn');
    expect(calls).not.toContain('reset:save');

    const okRes = await executeConsoleCommand('reset save confirm', bridge);
    expect(okRes.lines[0].kind).toBe('ok');
    expect(calls).toContain('reset:save');
  });

  it('validates get/set paths, blocks prototype keys, rejects NaN and wrong types', async () => {
    const { bridge, calls, stats } = makeMockBridge();

    // Prototype traversal blocked
    for (const bad of ['RENDER.__proto__', 'CAR.constructor', 'AI.prototype', '__proto__.polluted', 'player.stats.__proto__']) {
      const r = resolveConfigPath(bad, bridge);
      expect(r.ok, bad).toBe(false);
      const res = await executeConsoleCommand(`set ${bad} 1`, bridge);
      expect(res.lines[0].kind, bad).toBe('err');
    }

    // Valid live config mutations
    const expRes = await executeConsoleCommand('set RENDER.exposure 1.35', bridge);
    expect(expRes.lines[0].kind).toBe('ok');
    expect(RENDER.exposure).toBe(1.35);
    expect(calls).toContain('mut:RENDER.exposure');

    const statRes = await executeConsoleCommand('set player.stats.maxSpeed 92', bridge);
    expect(statRes.lines[0].kind).toBe('ok');
    expect(stats.maxSpeed).toBe(92);

    const fxRes = await executeConsoleCommand('set FX.enabled false', bridge);
    expect(fxRes.lines[0].kind).toBe('ok');
    expect(FX.enabled).toBe(false);

    const getRes = await executeConsoleCommand('get RENDER.exposure', bridge);
    expect(getRes.lines[0].text).toContain('1.35');

    // Rejects NaN, Infinity, invalid booleans, unknown keys, invalid enums, invalid hex colors
    expect((await executeConsoleCommand('set RENDER.exposure NaN', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('set RENDER.exposure Infinity', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('set FX.enabled maybe', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('set RENDER.gfxPreset ultra', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('set RENDER.cityBiome mars', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('set RENDER.fogColor banana', bridge)).lines[0].kind).toBe('err');
    const savedFog = RENDER.fogColor;
    expect((await executeConsoleCommand('set RENDER.fogColor #123456', bridge)).lines[0].kind).toBe('ok');
    expect(RENDER.fogColor).toBe('#123456');
    RENDER.fogColor = savedFog;
    expect((await executeConsoleCommand('set RENDER.doesNotExist 5', bridge)).lines[0].kind).toBe('err');
    expect((await executeConsoleCommand('get UNKNOWN.key', bridge)).lines[0].kind).toBe('err');
  });

  it('handles visual/audio toggles, clear, help, and unknown command errors', async () => {
    const { bridge, calls } = makeMockBridge();
    expect((await executeConsoleCommand('gfx low', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('fps on', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('overlay on', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('fx off', bridge)).lines[0].kind).toBe('ok');
    expect(FX.enabled).toBe(false);
    expect((await executeConsoleCommand('gui on', bridge)).lines[0].kind).toBe('ok');
    expect((await executeConsoleCommand('mute on', bridge)).lines[0].kind).toBe('ok');
    expect(AUDIO.muted).toBe(true);
    expect((await executeConsoleCommand('clear', bridge)).clear).toBe(true);
    expect((await executeConsoleCommand('help', bridge)).lines.length).toBeGreaterThanOrEqual(4);
    expect((await executeConsoleCommand('help tp', bridge)).lines[0].text).toContain('tp <s|+delta|-delta>');

    const unknown = await executeConsoleCommand('trck', bridge);
    expect(unknown.lines[0].kind).toBe('err');
    expect(unknown.lines[0].text).toContain('track');
    expect(calls).toContain('gui:true');
  });

  it('provides prefix/fuzzy autocomplete and config key completions', () => {
    const { bridge } = makeMockBridge();
    const cmdPrefix = getAutocomplete('tra', bridge);
    expect(cmdPrefix.matches).toEqual(['track']);
    expect(cmdPrefix.inlineSuffix).toBe('ck');

    const trackArg = getAutocomplete('track c', bridge);
    expect(trackArg.matches.slice(0, 8)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']);

    const carArg = getAutocomplete('car vec', bridge);
    expect(carArg.matches).toEqual(['vector-s']);
    expect(carArg.inlineSuffix).toBe('tor-s');

    const cfgArg = getAutocomplete('set RENDER.exp', bridge);
    expect(cfgArg.matches).toEqual(['RENDER.exposure']);

    const statsArg = getAutocomplete('get player.stats.maxSp', bridge);
    expect(statsArg.matches).toEqual(['player.stats.maxSpeed']);

    const resetArg = getAutocomplete('reset save ', bridge);
    expect(resetArg.matches).toEqual(['confirm']);

    // Unterminated quote returns empty completion without corrupting input
    const badQuote = getAutocomplete('paint "bay', bridge);
    expect(badQuote.matches).toEqual([]);
    expect(badQuote.inlineSuffix).toBe('');

    const biomeArg = getAutocomplete('set RENDER.cityBiome ', bridge);
    expect(biomeArg.matches.length).toBeGreaterThanOrEqual(1);
  });
});

// --- Lightweight DOM fixture for UI & Keyboard/Menu isolation tests (Node-safe, zero jsdom) ---

type ListenerEntry = { fn: (ev: FakeEvent) => void; capture: boolean };

class FakeEvent {
  defaultPrevented = false;
  propagationStopped = false;
  immediateStopped = false;
  target: FakeElement | null = null;
  code: string;
  key: string;
  repeat: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  constructor(
    readonly type: string,
    init: {
      code?: string;
      key?: string;
      repeat?: boolean;
      shiftKey?: boolean;
      ctrlKey?: boolean;
      altKey?: boolean;
      metaKey?: boolean;
    } = {},
  ) {
    this.code = init.code ?? '';
    this.key = init.key ?? '';
    this.repeat = Boolean(init.repeat);
    this.shiftKey = Boolean(init.shiftKey);
    this.ctrlKey = Boolean(init.ctrlKey);
    this.altKey = Boolean(init.altKey);
    this.metaKey = Boolean(init.metaKey);
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.propagationStopped = true; }
  stopImmediatePropagation() { this.immediateStopped = true; this.propagationStopped = true; }
}

class FakeElement {
  id = '';
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  tagName: string;
  type = '';
  value = '';
  hidden = false;
  spellcheck = false;
  autocomplete = '';
  placeholder = '';
  isContentEditable = false;
  scrollTop = 0;
  scrollHeight = 100;
  private text = '';
  private attrs = new Map<string, string>();
  private classes = new Set<string>();
  private listeners = new Map<string, ListenerEntry[]>();
  classList = {
    add: (...c: string[]) => c.forEach((x) => this.classes.add(x)),
    remove: (...c: string[]) => c.forEach((x) => this.classes.delete(x)),
    contains: (c: string) => this.classes.has(c),
    toggle: (c: string, force?: boolean) => {
      const next = force ?? !this.classes.has(c);
      if (next) this.classes.add(c);
      else this.classes.delete(c);
      return next;
    },
  };

  constructor(tag: string, private readonly env: FakeDomEnv) {
    this.tagName = tag.toUpperCase();
  }

  set className(val: string) { this.classes = new Set(val.split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classes].join(' '); }
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(); this.text = v; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  setSelectionRange() { /* noop */ }
  focus() { this.env.activeElement = this; }
  blur() { if (this.env.activeElement === this) this.env.activeElement = this.env.body; }
  append(...items: FakeElement[]) {
    for (const item of items) {
      item.parent = this;
      this.children.push(item);
    }
  }
  replaceChildren(...items: FakeElement[]) {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.text = '';
    this.append(...items);
  }
  remove() {
    if (!this.parent) return;
    const idx = this.parent.children.indexOf(this);
    if (idx >= 0) this.parent.children.splice(idx, 1);
    this.parent = null;
  }
  matchesSelector(sel: string): boolean {
    for (const part of sel.split(',').map((s) => s.trim())) {
      if (part.startsWith('#') && this.id === part.slice(1)) return true;
      if (part.startsWith('.') && this.classes.has(part.slice(1))) return true;
      if (part.toUpperCase() === this.tagName) return true;
    }
    return false;
  }
  closest(sel: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur.matchesSelector(sel)) return cur;
      cur = cur.parent;
    }
    return null;
  }
  querySelector(sel: string): FakeElement | null {
    for (const c of this.children) {
      if (c.matchesSelector(sel)) return c;
      const found = c.querySelector(sel);
      if (found) return found;
    }
    return null;
  }
  querySelectorAll(sel: string): FakeElement[] {
    const out: FakeElement[] = [];
    for (const c of this.children) {
      if (c.matchesSelector(sel)) out.push(c);
      out.push(...c.querySelectorAll(sel));
    }
    return out;
  }
  addEventListener(type: string, fn: (ev: FakeEvent) => void, capture = false) {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture: Boolean(capture) });
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: (ev: FakeEvent) => void, capture = false) {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.findIndex((e) => e.fn === fn && e.capture === Boolean(capture));
    if (idx >= 0) list.splice(idx, 1);
  }
  getListeners(type: string, capture: boolean) {
    return (this.listeners.get(type) ?? []).filter((e) => e.capture === capture).map((e) => e.fn);
  }
}

class FakeDomEnv {
  body: FakeElement;
  activeElement: FakeElement;
  private winListeners = new Map<string, ListenerEntry[]>();
  private storage = new Map<string, string>();
  readonly windowObj: Record<string, unknown>;
  readonly documentObj: Record<string, unknown>;
  readonly sessionStorageObj: Storage;

  constructor() {
    this.body = new FakeElement('body', this);
    this.activeElement = this.body;
    this.windowObj = {
      addEventListener: (type: string, fn: (ev: FakeEvent) => void, capture = false) => {
        const list = this.winListeners.get(type) ?? [];
        list.push({ fn, capture: Boolean(capture) });
        this.winListeners.set(type, list);
      },
      removeEventListener: (type: string, fn: (ev: FakeEvent) => void, capture = false) => {
        const list = this.winListeners.get(type);
        if (!list) return;
        const idx = list.findIndex((e) => e.fn === fn && e.capture === Boolean(capture));
        if (idx >= 0) list.splice(idx, 1);
      },
    };
    this.documentObj = {
      body: this.body,
      get activeElement() { return envSelf.activeElement; },
      createElement: (tag: string) => new FakeElement(tag, this),
      getElementById: (id: string) => this.body.querySelector(`#${id}`),
    };
    const envSelf = this;
    this.sessionStorageObj = {
      get length() { return envSelf.storage.size; },
      clear: () => this.storage.clear(),
      getItem: (k: string) => this.storage.get(k) ?? null,
      key: (i: number) => [...this.storage.keys()][i] ?? null,
      removeItem: (k: string) => { this.storage.delete(k); },
      setItem: (k: string, v: string) => { this.storage.set(k, v); },
    };
  }

  dispatchKey(type: 'keydown' | 'keyup', init: ConstructorParameters<typeof FakeEvent>[1], target?: FakeElement) {
    const ev = new FakeEvent(type, init);
    const actualTarget = target ?? this.activeElement ?? this.body;
    ev.target = actualTarget;

    // 1. Window capture
    for (const fn of [...(this.winListeners.get(type) ?? [])].filter((e) => e.capture).map((e) => e.fn)) {
      fn(ev);
      if (ev.immediateStopped) return ev;
    }
    if (ev.propagationStopped) return ev;

    // 2. Target bubble path (target -> ancestors)
    let cur: FakeElement | null = actualTarget;
    while (cur) {
      for (const fn of cur.getListeners(type, false)) {
        fn(ev);
        if (ev.immediateStopped) return ev;
      }
      if (ev.propagationStopped) return ev;
      cur = cur.parent;
    }

    // 3. Window bubble
    for (const fn of [...(this.winListeners.get(type) ?? [])].filter((e) => !e.capture).map((e) => e.fn)) {
      fn(ev);
      if (ev.immediateStopped) return ev;
    }
    return ev;
  }

  dispatchInput(el: FakeElement) {
    const ev = new FakeEvent('input');
    ev.target = el;
    for (const fn of el.getListeners('input', false)) fn(ev);
  }
}

describe('devConsole UI & input isolation', () => {
  let domEnv: FakeDomEnv;

  beforeEach(() => {
    domEnv = new FakeDomEnv();
    vi.stubGlobal('window', domEnv.windowObj);
    vi.stubGlobal('document', domEnv.documentObj);
    vi.stubGlobal('sessionStorage', domEnv.sessionStorageObj);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    setKeyboardCaptured(false);
  });

  afterEach(() => {
    setKeyboardCaptured(false);
    vi.unstubAllGlobals();
  });

  it('opens/closes with Backquote, ignores Backquote in external text fields, and closes with Escape without leaking to menuInput', () => {
    const { bridge } = makeMockBridge();
    const consoleUi = createDevConsole(bridge);
    const menuActions: Action[] = [];
    const stopMenu = menuInput(() => false, (action) => menuActions.push(action));

    // Lazy DOM: not mounted until first open
    expect(domEnv.body.querySelector('#urr-console')).toBeNull();

    // Ignored when focused in an external <input> or .lil-gui
    const externalInput = new FakeElement('input', domEnv);
    domEnv.body.append(externalInput);
    externalInput.focus();
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, externalInput);
    expect(consoleUi.isOpen()).toBe(false);

    const guiWrap = new FakeElement('div', domEnv);
    guiWrap.className = 'lil-gui';
    const guiBtn = new FakeElement('button', domEnv);
    guiWrap.append(guiBtn);
    domEnv.body.append(guiWrap);
    guiBtn.focus();
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, guiBtn);
    expect(consoleUi.isOpen()).toBe(false);

    // Backquote from body opens console and captures keyboard
    domEnv.body.focus();
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, domEnv.body);
    expect(consoleUi.isOpen()).toBe(true);
    expect(isKeyboardCaptured()).toBe(true);
    expect(domEnv.body.querySelector('#urr-console')?.classList.contains('open')).toBe(true);

    // Escape closes console cleanly WITHOUT triggering menuInput 'back' / pause
    domEnv.dispatchKey('keydown', { code: 'Escape', key: 'Escape' });
    expect(consoleUi.isOpen()).toBe(false);
    expect(isKeyboardCaptured()).toBe(false);
    expect(menuActions).toEqual([]);

    // Once closed, Escape reaches menuInput normally
    domEnv.dispatchKey('keydown', { code: 'Escape', key: 'Escape' }, domEnv.body);
    expect(menuActions).toEqual(['back']);

    stopMenu();
    consoleUi.dispose();
  });

  it('clears held driving keys on open and isolates Keyboard & pressHandlers while typing', () => {
    const { bridge } = makeMockBridge();
    const kb = new Keyboard();
    const pressed: string[] = [];
    const rawPressed: string[] = [];
    kb.onPress('KeyR', () => pressed.push('KeyR'));
    kb.onPress('KeyF', () => pressed.push('KeyF'));
    kb.onPress('KeyM', () => pressed.push('KeyM'));
    kb.onPress('KeyO', () => pressed.push('KeyO'));
    kb.onPress('Enter', () => pressed.push('Enter'));
    kb.onRawKeyDown((c) => rawPressed.push(c));

    const consoleUi = createDevConsole(bridge);

    // Drive forward + steer right before opening console
    domEnv.dispatchKey('keydown', { code: 'KeyW', key: 'w' }, domEnv.body);
    domEnv.dispatchKey('keydown', { code: 'KeyD', key: 'd' }, domEnv.body);
    expect(kb.read().throttle).toBe(1);
    expect(kb.read().steer).toBe(1);

    // Opening console clears held keys immediately so car doesn't get stuck
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, domEnv.body);
    expect(consoleUi.isOpen()).toBe(true);
    expect(kb.read()).toEqual({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });

    // Typing driving / shortcut keys while open never leaks to Keyboard
    rawPressed.length = 0;
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyR', 'KeyF', 'KeyM', 'KeyO', 'Enter']) {
      domEnv.dispatchKey('keydown', { code, key: code.slice(-1) });
    }
    expect(kb.read()).toEqual({ throttle: 0, brake: 0, steer: 0, nitro: false, handbrake: false });
    expect(pressed).toEqual([]);
    expect(rawPressed).toEqual([]);

    // Closing console restores normal driving
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' });
    expect(consoleUi.isOpen()).toBe(false);
    domEnv.dispatchKey('keydown', { code: 'KeyW', key: 'w' }, domEnv.body);
    expect(kb.read().throttle).toBe(1);

    consoleUi.dispose();
    kb.dispose();
  });

  it('supports Tab completion, Up/Down persisted history, Enter execution, and dispose cleanup', async () => {
    const { bridge, calls } = makeMockBridge();
    const consoleUi = createDevConsole(bridge);
    consoleUi.open();

    const root = domEnv.body.querySelector('#urr-console')!;
    const input = root.querySelector('.dc-input')!;

    // Tab completion: "tra" -> "track "
    input.value = 'tra';
    domEnv.dispatchInput(input);
    expect(root.querySelector('.dc-ghost-suffix')?.textContent).toBe('ck');
    domEnv.dispatchKey('keydown', { code: 'Tab', key: 'Tab' }, input);
    expect(input.value).toBe('track ');

    // Execute two commands via Enter
    input.value = 'track c2';
    domEnv.dispatchKey('keydown', { code: 'Enter', key: 'Enter' }, input);
    await Promise.resolve();
    expect(calls).toContain('track:c2-kurogane-ridge');
    expect(input.value).toBe('');

    input.value = 'nitro full';
    domEnv.dispatchKey('keydown', { code: 'Enter', key: 'Enter' }, input);
    await Promise.resolve();
    expect(calls).toContain('nitro:1');

    // History persisted to sessionStorage
    expect(JSON.parse(domEnv.sessionStorageObj.getItem('urr.console.history.v1') ?? '[]')).toEqual([
      'track c2',
      'nitro full',
    ]);

    // Up/Down history navigation preserves draft input
    input.value = 'draft';
    domEnv.dispatchKey('keydown', { code: 'ArrowUp', key: 'ArrowUp' }, input);
    expect(input.value).toBe('nitro full');
    domEnv.dispatchKey('keydown', { code: 'ArrowUp', key: 'ArrowUp' }, input);
    expect(input.value).toBe('track c2');
    domEnv.dispatchKey('keydown', { code: 'ArrowDown', key: 'ArrowDown' }, input);
    expect(input.value).toBe('nitro full');
    domEnv.dispatchKey('keydown', { code: 'ArrowDown', key: 'ArrowDown' }, input);
    expect(input.value).toBe('draft');

    // Dispose cleans up DOM, capture flag, and listeners
    consoleUi.dispose();
    expect(consoleUi.isOpen()).toBe(false);
    expect(isKeyboardCaptured()).toBe(false);
    expect(domEnv.body.querySelector('#urr-console')).toBeNull();
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, domEnv.body);
    expect(consoleUi.isOpen()).toBe(false);
  });

  it('cycles multiple Tab completions, handles pill clicks, and ignores Backquote in contentEditable', () => {
    const { bridge } = makeMockBridge();
    const consoleUi = createDevConsole(bridge);

    const editable = new FakeElement('div', domEnv);
    editable.isContentEditable = true;
    domEnv.body.append(editable);
    editable.focus();
    domEnv.dispatchKey('keydown', { code: 'Backquote', key: '`' }, editable);
    expect(consoleUi.isOpen()).toBe(false);

    consoleUi.open();
    const root = domEnv.body.querySelector('#urr-console')!;
    const input = root.querySelector('.dc-input')!;

    input.value = 'track c';
    domEnv.dispatchInput(input);
    const pills = root.querySelectorAll('.dc-pill');
    expect(pills.length).toBeGreaterThanOrEqual(8);

    // Tab cycles c1 -> c2, Shift+Tab cycles back to c1
    domEnv.dispatchKey('keydown', { code: 'Tab', key: 'Tab' }, input);
    expect(input.value).toBe('track c1');
    domEnv.dispatchKey('keydown', { code: 'Tab', key: 'Tab' }, input);
    expect(input.value).toBe('track c2');
    domEnv.dispatchKey('keydown', { code: 'Tab', key: 'Tab', shiftKey: true }, input);
    expect(input.value).toBe('track c1');

    // Clicking a pill applies that match with trailing space
    const c3Pill = root.querySelectorAll('.dc-pill').find((p) => p.textContent === 'c3')!;
    const md = new FakeEvent('mousedown');
    md.target = c3Pill;
    for (const fn of c3Pill.getListeners('mousedown', false)) fn(md);
    expect(input.value).toBe('track c3 ');

    // Focus drifted onto log container: Tab still completes inside console instead of escaping
    const logEl = root.querySelector('.dc-log')!;
    input.value = 'tra';
    domEnv.dispatchInput(input);
    logEl.focus();
    const tabEv = domEnv.dispatchKey('keydown', { code: 'Tab', key: 'Tab' }, logEl);
    expect(tabEv.defaultPrevented).toBe(true);
    expect(input.value).toBe('track ');
    expect(domEnv.activeElement).toBe(input);

    consoleUi.dispose();
  });

  it('allows F2 inside non-input .lil-gui controls while blocking driving keys and input boxes', () => {
    const kb = new Keyboard();
    let f2Count = 0;
    kb.onPress('F2', () => f2Count++);

    const guiWrap = new FakeElement('div', domEnv);
    guiWrap.className = 'lil-gui';
    const guiFolderBtn = new FakeElement('button', domEnv);
    const guiTextInput = new FakeElement('input', domEnv);
    guiWrap.append(guiFolderBtn, guiTextInput);
    domEnv.body.append(guiWrap);

    // Non-input .lil-gui button: F2 works, WASD driving does not leak
    domEnv.dispatchKey('keydown', { code: 'F2', key: 'F2' }, guiFolderBtn);
    domEnv.dispatchKey('keydown', { code: 'KeyW', key: 'w' }, guiFolderBtn);
    expect(f2Count).toBe(1);
    expect(kb.read().throttle).toBe(0);

    // Numeric <input> inside .lil-gui: both F2 and WASD are ignored
    domEnv.dispatchKey('keydown', { code: 'F2', key: 'F2' }, guiTextInput);
    expect(f2Count).toBe(1);

    kb.dispose();
  });
});
