import { afterEach, describe, expect, it, vi } from 'vitest';
import { menuSound } from '../src/audio/menuSound';
import { menuInput, type Action } from '../src/input/menu';
import {
  createIdlePowerController,
  createShowroomPauseLatch,
  IDLE_POWER_TIMINGS,
  IDLE_SLEEP_MS,
  IDLE_THROTTLE_MS,
  RACE_AFK_PAUSE_MS,
  type IdleContext,
  type IdlePowerOptions,
  type PowerMode,
} from '../src/ui/idlePower';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function harness(options: IdlePowerOptions = {}, context: IdleContext = 'menu') {
  let t = 0;
  let afks = 0;
  const modes: PowerMode[] = [];
  const controller = createIdlePowerController({
    context,
    now: () => t,
    onModeChange: (mode) => modes.push(mode),
    onRaceAfk: () => { afks++; },
    ...options,
  });
  return {
    controller,
    modes,
    get afks() { return afks; },
    get t() { return t; },
    advance(ms: number) {
      t += ms;
      vi.advanceTimersByTime(ms);
    },
    advanceWithoutTimer(ms: number) {
      t += ms;
    },
  };
}

describe('idle power state machine', () => {
  it('throttles on blur and at 45 s AFK, then sleeps at 180 s AFK or when hidden', () => {
    vi.useFakeTimers();
    const h = harness();
    expect(h.controller.mode).toBe('active');

    h.controller.blur();
    expect(h.controller.mode).toBe('throttled');
    h.controller.focus();
    expect(h.controller.mode).toBe('active');
    expect(h.modes).toEqual(['throttled', 'active']);

    h.advance(IDLE_THROTTLE_MS - 1);
    expect(h.controller.mode).toBe('active');
    h.advance(1);
    expect(h.controller.mode).toBe('throttled');

    h.advance(IDLE_SLEEP_MS - IDLE_THROTTLE_MS);
    expect(h.controller.mode).toBe('sleep');
    expect(h.modes).toEqual(['throttled', 'active', 'throttled', 'sleep']);

    const hidden = harness();
    hidden.controller.setHidden(true);
    expect(hidden.controller.mode).toBe('sleep');
    hidden.controller.setHidden(false);
    expect(hidden.controller.mode).toBe('active');
  });

  it('wakes instantly on key/pointer/wheel/gamepad/focus and ignores pointer jitter under 4 px', () => {
    vi.useFakeTimers();
    const h = harness();
    h.controller.blur();
    expect(h.controller.mode).toBe('throttled');
    expect(h.controller.pointerMove(1, 2)).toBe(false); // 3 px jitter
    expect(h.controller.mode).toBe('throttled');
    expect(h.controller.pointerMove(2, 2)).toBe(true); // 4 px threshold
    expect(h.controller.mode).toBe('active');

    // Smooth cursor sweep with small steps and movementX=0 still wakes standby once cumulative travel >= 4 px.
    h.advance(IDLE_SLEEP_MS);
    expect(h.controller.mode).toBe('sleep');
    expect(h.controller.pointerPosition(100, 100, 0, 0)).toBe(false); // seed anchor
    expect(h.controller.pointerPosition(101, 101, 0, 0)).toBe(false); // 2 px total
    expect(h.controller.mode).toBe('sleep');
    expect(h.controller.pointerPosition(103, 101, 0, 0)).toBe(true); // 4 px total
    expect(h.controller.mode).toBe('active');

    h.controller.blur();
    h.controller.activity(); // keydown / pointerdown / wheel / gamepad edge
    expect(h.controller.mode).toBe('active');

    h.controller.blur();
    h.advance(IDLE_THROTTLE_MS);
    expect(h.controller.mode).toBe('throttled');
    h.controller.focus();
    expect(h.controller.mode).toBe('active');

    h.advance(IDLE_SLEEP_MS);
    expect(h.controller.mode).toBe('sleep');
    h.controller.setHidden(true);
    expect(h.controller.mode).toBe('sleep');
    h.controller.setHidden(false);
    expect(h.controller.mode).toBe('active');
  });

  it('throttles the online MP lobby on blur/AFK but never sleeps there', () => {
    vi.useFakeTimers();
    const h = harness({}, 'online-lobby');
    h.controller.blur();
    expect(h.controller.mode).toBe('throttled');
    h.controller.focus();
    h.advance(IDLE_THROTTLE_MS);
    expect(h.controller.mode).toBe('throttled');
    h.advance(IDLE_SLEEP_MS * 2);
    expect(h.controller.mode).toBe('throttled');
    h.controller.setHidden(true);
    expect(h.controller.mode).toBe('throttled');
    expect(h.controller.mode).not.toBe('sleep');
    h.controller.setHidden(false);
    expect(h.controller.mode).toBe('active');
  });

  it('never auto-pauses or sleeps an online MP race or an autopilot race', () => {
    vi.useFakeTimers();
    const online = harness({}, 'race-online');
    online.controller.blur();
    expect(online.controller.mode).toBe('active');
    online.controller.setHidden(true);
    expect(online.controller.mode).toBe('active');
    online.advance(RACE_AFK_PAUSE_MS * 4);
    expect(online.controller.mode).toBe('active');
    expect(online.afks).toBe(0);

    const autopilot = harness({}, 'race-autopilot');
    autopilot.controller.blur();
    expect(autopilot.controller.mode).toBe('throttled');
    autopilot.controller.setHidden(true);
    expect(autopilot.controller.mode).toBe('throttled');
    autopilot.advance(IDLE_SLEEP_MS * 2);
    expect(autopilot.controller.mode).not.toBe('sleep');
    expect(autopilot.afks).toBe(0);
  });

  it('auto-pauses an offline solo race after 90 s of zero driving input and resets on drive input', () => {
    vi.useFakeTimers();
    let driveAt = 0;
    const h = harness({ getLastDriveInputAt: () => driveAt }, 'race-offline');
    h.advance(RACE_AFK_PAUSE_MS - 1000);
    expect(h.afks).toBe(0);
    driveAt = h.t;
    h.advance(50_000);
    expect(h.afks).toBe(0);
    h.advance(RACE_AFK_PAUSE_MS - 50_000);
    expect(h.afks).toBe(1);
    h.advance(RACE_AFK_PAUSE_MS);
    expect(h.afks).toBe(1);

    const fallback = harness({}, 'race-offline');
    fallback.advance(50_000);
    fallback.controller.driveActivity();
    fallback.advance(50_000);
    expect(fallback.afks).toBe(0);
    fallback.advance(RACE_AFK_PAUSE_MS - 50_000);
    expect(fallback.afks).toBe(1);

    // Toggling autopilot off mid-race (e.g. via dev console) re-enables AFK auto-pause with a fresh 90 s grace window.
    let ap = true;
    const toggled = harness({ isAutopilot: () => ap, getLastDriveInputAt: () => 0 }, 'race-autopilot');
    toggled.advance(RACE_AFK_PAUSE_MS * 3);
    expect(toggled.afks).toBe(0);
    ap = false;
    toggled.advance(1_000);
    expect(toggled.afks).toBe(0);
    toggled.advance(RACE_AFK_PAUSE_MS - 1_000);
    expect(toggled.afks).toBe(0);
    toggled.advance(1_000);
    expect(toggled.afks).toBe(1);
  });

  it('restores active immediately when disabled and suppresses all transitions', () => {
    vi.useFakeTimers();
    const h = harness();
    h.controller.blur();
    expect(h.controller.mode).toBe('throttled');
    h.controller.setEnabled(false);
    expect(h.controller.mode).toBe('active');
    h.controller.blur();
    expect(h.controller.mode).toBe('active');
    h.controller.setHidden(true);
    expect(h.controller.mode).toBe('active');
    h.advance(IDLE_SLEEP_MS * 2);
    expect(h.controller.mode).toBe('active');

    h.controller.setHidden(false);
    h.controller.setEnabled(true);
    expect(h.controller.mode).toBe('active');
    h.advance(IDLE_THROTTLE_MS);
    expect(h.controller.mode).toBe('throttled');
  });

  it('applies selectable timing presets (off, 1m, 3m, 5m, 10m) and switches live', () => {
    vi.useFakeTimers();
    const quick = harness({ preset: '1m' });
    expect(quick.controller.preset).toBe('1m');
    quick.advance(IDLE_POWER_TIMINGS['1m'].throttleMs - 1);
    expect(quick.controller.mode).toBe('active');
    quick.advance(1);
    expect(quick.controller.mode).toBe('throttled');
    quick.advance(IDLE_POWER_TIMINGS['1m'].sleepMs - IDLE_POWER_TIMINGS['1m'].throttleMs);
    expect(quick.controller.mode).toBe('sleep');

    quick.controller.setPreset('off');
    expect(quick.controller.enabled).toBe(false);
    expect(quick.controller.mode).toBe('active');

    quick.controller.setPreset('10m');
    expect(quick.controller.enabled).toBe(true);
    quick.advance(IDLE_POWER_TIMINGS['3m'].sleepMs);
    expect(quick.controller.mode).toBe('throttled'); // 180 s hits 10m throttle (180 s) but not sleep (600 s)
    quick.advance(IDLE_POWER_TIMINGS['10m'].sleepMs - IDLE_POWER_TIMINGS['3m'].sleepMs);
    expect(quick.controller.mode).toBe('sleep');

    const raceLong = harness({ preset: '5m' }, 'race-offline');
    raceLong.advance(IDLE_POWER_TIMINGS['5m'].raceAfkMs - 1_000);
    expect(raceLong.afks).toBe(0);
    raceLong.advance(1_000);
    expect(raceLong.afks).toBe(1);
  });

  it('keeps an opaque screen paused when idle power switches back to active', () => {
    const latch = createShowroomPauseLatch();
    expect(latch.paused).toBe(false);
    expect(latch.setOpaquePaused(true)).toBe(true);
    expect(latch.paused).toBe(true);
    latch.setPowerMode('sleep');
    expect(latch.paused).toBe(true);
    latch.setPowerMode('active');
    expect(latch.opaquePaused).toBe(true);
    expect(latch.paused).toBe(true);
    latch.setOpaquePaused(false);
    expect(latch.paused).toBe(false);
    latch.setPowerMode('sleep');
    expect(latch.paused).toBe(true);
    latch.setPowerMode('active');
    expect(latch.paused).toBe(false);
  });
});

class FakeParam {
  value = 0;
  setTargetAtTime = vi.fn();
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}

class FakeAudioNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  playbackRate = new FakeParam();
  type = '';
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  connect<T>(this: T) { return this; }
  disconnect() {}
  start = vi.fn();
  stop = vi.fn();
}

function installFakeAudioDom() {
  const contexts: FakeAudioContext[] = [];
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 8000;
    destination = new FakeAudioNode();
    gains: FakeAudioNode[] = [];
    suspend = vi.fn(async () => { this.state = 'suspended'; });
    resume = vi.fn(async () => { this.state = 'running'; });
    close = vi.fn(async () => { this.state = 'closed'; });
    createGain() {
      const node = new FakeAudioNode();
      this.gains.push(node);
      return node;
    }
    createBiquadFilter() { return new FakeAudioNode(); }
    createConvolver() { return new FakeAudioNode(); }
    createBufferSource() { return new FakeAudioNode(); }
    createOscillator() { return new FakeAudioNode(); }
    createPeriodicWave() { return {}; }
    createBuffer(_channels: number, length: number, rate: number) {
      return { sampleRate: rate, duration: length / rate, getChannelData: () => new Float32Array(length) };
    }
    decodeAudioData = vi.fn(async () => { throw new Error('offline'); });
    constructor() { contexts.push(this); }
  }
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    visibilityState: 'visible',
    baseURI: 'http://localhost/',
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
  vi.stubGlobal('AudioContext', FakeAudioContext as unknown as typeof AudioContext);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  return { contexts, doc };
}

describe('menuInput low-power gamepad polling', () => {
  it('uses zero timers without a pad, polls at 4 Hz with one, and reports pad activity edges', () => {
    vi.useFakeTimers();
    const win = new EventTarget();
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    const pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0], buttons };
    let pads: (typeof pad)[] = [];
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const activity = vi.fn();
    const actions: Action[] = [];
    const stop = menuInput(() => true, (action) => actions.push(action), undefined, activity);

    stop.setPowerMode('throttled');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(activity).not.toHaveBeenCalled();

    pads = [pad];
    win.dispatchEvent(new Event('gamepadconnected'));
    expect(vi.getTimerCount()).toBe(1);
    buttons[0].pressed = true;
    vi.advanceTimersByTime(250);
    expect(activity).toHaveBeenCalledTimes(1);
    expect(actions).toEqual(['confirm']);

    buttons[0].pressed = false;
    vi.advanceTimersByTime(250);
    pad.axes[0] = 0.8;
    vi.advanceTimersByTime(250);
    expect(activity).toHaveBeenCalledTimes(2);

    pads = [];
    win.dispatchEvent(new Event('gamepaddisconnected'));
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });
});

describe('menuSound power suspend', () => {
  it('cancels a pending suspend timer when resumed within 95 ms', () => {
    vi.useFakeTimers();
    const { contexts } = installFakeAudioDom();
    const ambience = menuSound();
    expect(contexts).toHaveLength(1);
    const ctx = contexts[0];

    ambience.setSuspended(true);
    vi.advanceTimersByTime(50);
    ambience.setSuspended(false);
    vi.advanceTimersByTime(200);

    expect(ctx.suspend).not.toHaveBeenCalled();
    expect(ctx.resume).toHaveBeenCalled();
    // Cancels the in-flight linear fade-out ramp before ramping output back up so audio cannot stick at 0.
    expect(ctx.gains[0].gain.cancelScheduledValues).toHaveBeenCalledTimes(2);
    ambience.dispose();
  });

  it('ramps output down and suspends the context after 95 ms', () => {
    vi.useFakeTimers();
    const { contexts } = installFakeAudioDom();
    const ambience = menuSound();
    const ctx = contexts[0];

    ambience.setSuspended(true);
    expect(ctx.suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(95);
    expect(ctx.suspend).toHaveBeenCalledOnce();
    expect(ctx.state).toBe('suspended');
    ambience.dispose();
  });
});
