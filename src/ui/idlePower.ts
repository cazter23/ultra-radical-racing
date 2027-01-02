// Pure, Node-safe idle power state machine (`URR Eco / Standby`).
// The browser wiring lives in `ui/app.ts` so every transition can be tested with an injected clock.
export type PowerMode = 'active' | 'throttled' | 'sleep';
export type IdlePowerPreset = 'off' | '1m' | '3m' | '5m' | '10m';
export interface IdlePowerTimings {
  readonly throttleMs: number;
  readonly sleepMs: number;
  readonly raceAfkMs: number;
}
export const IDLE_POWER_TIMINGS: Readonly<Record<Exclude<IdlePowerPreset, 'off'>, IdlePowerTimings>> = {
  '1m':  { throttleMs:  20_000, sleepMs:  60_000, raceAfkMs:  60_000 },
  '3m':  { throttleMs:  45_000, sleepMs: 180_000, raceAfkMs:  90_000 },
  '5m':  { throttleMs:  90_000, sleepMs: 300_000, raceAfkMs: 180_000 },
  '10m': { throttleMs: 180_000, sleepMs: 600_000, raceAfkMs: 300_000 },
};
export type IdleContext =
  | 'menu'
  | 'online-lobby'
  | 'race-offline'
  | 'race-online'
  | 'race-autopilot'
  | 'paused'
  | 'loading';

export const IDLE_THROTTLE_MS = 45_000;
export const IDLE_SLEEP_MS = 180_000;
export const RACE_AFK_PAUSE_MS = 90_000;
export const POINTER_WAKE_PX = 4;

const EVAL_INTERVAL_MS = 1_000;

export interface ShowroomPauseLatch {
  readonly opaquePaused: boolean;
  readonly powerMode: PowerMode;
  /** Effective pause: opaque menus always win over power state changes. */
  readonly paused: boolean;
  /** Returns true when the opaque state changed. */
  setOpaquePaused(opaque: boolean): boolean;
  /** Returns true when the power mode changed. */
  setPowerMode(mode: PowerMode): boolean;
}

/** Small pure latch used by the showroom so idle wake cannot unpause an opaque screen. */
export function createShowroomPauseLatch(): ShowroomPauseLatch {
  let opaquePaused = false;
  let powerMode: PowerMode = 'active';
  return {
    get opaquePaused() { return opaquePaused; },
    get powerMode() { return powerMode; },
    get paused() { return opaquePaused || powerMode === 'sleep'; },
    setOpaquePaused(opaque: boolean) {
      if (opaquePaused === opaque) return false;
      opaquePaused = opaque;
      return true;
    },
    setPowerMode(mode: PowerMode) {
      if (powerMode === mode) return false;
      powerMode = mode;
      return true;
    },
  };
}

export interface IdlePowerOptions {
  enabled?: boolean;
  preset?: IdlePowerPreset;
  context?: IdleContext;
  hidden?: boolean;
  /** Injectable monotonic clock (ms). Defaults to `performance.now()`. */
  now?: () => number;
  /** Optional live autopilot check, used as a safety net if the context lags a toggle. */
  isAutopilot?: () => boolean;
  /** Timestamp (same clock as `now`) of the last non-zero driving input or racing action. */
  getLastDriveInputAt?: () => number;
  onModeChange?: (mode: PowerMode) => void;
  onRaceAfk?: () => void;
}

export interface IdlePowerController {
  readonly mode: PowerMode;
  readonly context: IdleContext;
  readonly enabled: boolean;
  readonly preset: IdlePowerPreset;
  setEnabled(enabled: boolean): void;
  setPreset(preset: IdlePowerPreset): void;
  setContext(context: IdleContext): void;
  /** Any keyboard/pointer/wheel/gamepad activity: resets the AFK timer and wakes immediately. */
  activity(): void;
  /** Pointer movement delta (single event): returns true when it woke/counted as activity. */
  pointerMove(dx: number, dy: number): boolean;
  /** Pointer client coordinates with cumulative anti-jitter threshold (handles smooth slow movement & movementX=0). */
  pointerPosition(x: number, y: number, movementX?: number, movementY?: number): boolean;
  /** Explicit driving-input activity (used when no `getLastDriveInputAt` getter is supplied). */
  driveActivity(): void;
  blur(): void;
  focus(): void;
  setHidden(hidden: boolean): void;
  evaluate(): PowerMode;
  dispose(): void;
}

const defaultNow = () =>
  (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createIdlePowerController(options: IdlePowerOptions = {}): IdlePowerController {
  const now = options.now ?? defaultNow;
  let preset: IdlePowerPreset = options.preset ?? (options.enabled === false ? 'off' : '3m');
  let timings: IdlePowerTimings = preset === 'off' ? IDLE_POWER_TIMINGS['3m'] : IDLE_POWER_TIMINGS[preset];
  let enabled = options.preset !== undefined ? options.preset !== 'off' : (options.enabled ?? true);
  let context: IdleContext = options.context ?? 'menu';
  let hidden = options.hidden ?? false;
  let blurred = false;
  let mode: PowerMode = 'active';
  let disposed = false;

  let lastActivityAt = now();
  let lastDriveAt = lastActivityAt;
  let raceEnteredAt = -Infinity;
  let lastEffectiveCtx: IdleContext = context;
  let lastAfkDrive = Number.NaN;
  let afkFired = false;
  let pointerAnchor: [number, number] | null = null;

  let timer: ReturnType<typeof setInterval> | undefined;
  let evaluating = false;
  let pendingEval = false;

  const effectiveContext = (): IdleContext => {
    if (!options.isAutopilot) return context;
    if (context === 'race-offline' && options.isAutopilot()) return 'race-autopilot';
    if (context === 'race-autopilot' && !options.isAutopilot()) return 'race-offline';
    return context;
  };

  const canSleep = (ctx: IdleContext) =>
    ctx === 'menu' || ctx === 'paused' || ctx === 'race-offline';
  const canThrottleOnAfk = (ctx: IdleContext) =>
    ctx === 'menu' || ctx === 'online-lobby' || ctx === 'paused';
  const canSleepOnAfk = (ctx: IdleContext) =>
    ctx === 'menu' || ctx === 'paused';

  function stopTimer() {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  function startTimer() {
    if (disposed || timer !== undefined || !enabled || mode === 'sleep') return;
    timer = setInterval(() => { evaluate(); }, EVAL_INTERVAL_MS);
  }

  function setMode(next: PowerMode) {
    if (next === mode) return;
    mode = next;
    if (mode === 'sleep') stopTimer();
    else startTimer();
    options.onModeChange?.(mode);
  }

  function evaluateOnce() {
    if (!enabled) {
      stopTimer();
      setMode('active');
      return;
    }
    const t = now();
    let ctx = effectiveContext();
    if (ctx !== lastEffectiveCtx) {
      if (ctx === 'race-offline') {
        raceEnteredAt = t;
        afkFired = false;
        lastAfkDrive = Number.NaN;
        if (!options.getLastDriveInputAt) lastDriveAt = t;
      }
      lastEffectiveCtx = ctx;
    }
    if (ctx === 'race-online' || ctx === 'loading') {
      setMode('active');
      return;
    }
    if (ctx === 'race-offline') {
      const rawDrive = options.getLastDriveInputAt ? options.getLastDriveInputAt() : lastDriveAt;
      const lastDrive = Math.max(rawDrive, raceEnteredAt);
      if (lastDrive !== lastAfkDrive) {
        lastAfkDrive = lastDrive;
        afkFired = false;
      }
      if (!afkFired && t - lastDrive >= timings.raceAfkMs) {
        afkFired = true;
        options.onRaceAfk?.();
        ctx = effectiveContext();
      }
    }
    if (ctx === 'race-online' || ctx === 'loading') {
      setMode('active');
      return;
    }
    if (hidden) {
      setMode(canSleep(ctx) ? 'sleep' : 'throttled');
      return;
    }
    const idle = t - lastActivityAt;
    if (canSleepOnAfk(ctx) && idle >= timings.sleepMs) {
      setMode('sleep');
      return;
    }
    if (blurred || (canThrottleOnAfk(ctx) && idle >= timings.throttleMs)) {
      setMode('throttled');
      return;
    }
    setMode('active');
  }

  function evaluate(): PowerMode {
    if (disposed) return mode;
    if (evaluating) {
      pendingEval = true;
      return mode;
    }
    evaluating = true;
    try {
      do {
        pendingEval = false;
        evaluateOnce();
      } while (pendingEval && !disposed);
    } finally {
      evaluating = false;
    }
    return mode;
  }

  function activity() {
    if (disposed) return;
    lastActivityAt = now();
    blurred = false;
    evaluate();
  }

  function pointerMove(dx: number, dy: number): boolean {
    if (Math.abs(dx) + Math.abs(dy) >= POINTER_WAKE_PX) {
      activity();
      return true;
    }
    return false;
  }

  function pointerPosition(x: number, y: number, movementX = 0, movementY = 0): boolean {
    if (disposed) return false;
    if (pointerAnchor === null) {
      pointerAnchor = [x, y];
      if (Math.abs(movementX) + Math.abs(movementY) >= POINTER_WAKE_PX) {
        activity();
        return true;
      }
      return false;
    }
    const dist = Math.abs(x - pointerAnchor[0]) + Math.abs(y - pointerAnchor[1]);
    if (dist >= POINTER_WAKE_PX) {
      pointerAnchor = [x, y];
      activity();
      return true;
    }
    return false;
  }

  function driveActivity() {
    if (disposed) return;
    lastDriveAt = now();
    lastAfkDrive = Number.NaN;
    afkFired = false;
  }

  function setEnabled(next: boolean) {
    if (disposed) return;
    if (next && preset === 'off') preset = '3m';
    if (!next) preset = 'off';
    if (enabled === next) {
      if (!enabled) {
        stopTimer();
        setMode('active');
      }
      return;
    }
    enabled = next;
    if (!enabled) {
      stopTimer();
      setMode('active');
      return;
    }
    const t = now();
    lastActivityAt = t;
    if (context === 'race-offline') raceEnteredAt = t;
    afkFired = false;
    lastAfkDrive = Number.NaN;
    evaluate();
    startTimer();
  }

  function setPreset(next: IdlePowerPreset) {
    if (disposed) return;
    if (next === 'off') {
      setEnabled(false);
      return;
    }
    preset = next;
    timings = IDLE_POWER_TIMINGS[next];
    if (!enabled) {
      setEnabled(true);
      return;
    }
    evaluate();
  }

  function setContext(next: IdleContext) {
    if (disposed) return;
    if (context !== next) {
      context = next;
      const t = now();
      lastActivityAt = t;
      if (next === 'race-offline') {
        raceEnteredAt = t;
        afkFired = false;
        lastAfkDrive = Number.NaN;
        if (!options.getLastDriveInputAt) lastDriveAt = t;
      }
    }
    evaluate();
  }

  function blur() {
    if (disposed) return;
    blurred = true;
    pointerAnchor = null;
    evaluate();
  }

  function focus() {
    if (disposed) return;
    blurred = false;
    pointerAnchor = null;
    lastActivityAt = now();
    evaluate();
  }

  function setHidden(next: boolean) {
    if (disposed) return;
    const value = Boolean(next);
    pointerAnchor = null;
    if (!value) {
      hidden = false;
      blurred = false;
      lastActivityAt = now();
      evaluate();
      return;
    }
    if (hidden) return;
    hidden = true;
    evaluate();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopTimer();
  }

  if (enabled) startTimer();

  return {
    get mode() { return mode; },
    get context() { return context; },
    get enabled() { return enabled; },
    get preset() { return preset; },
    setEnabled,
    setPreset,
    setContext,
    activity,
    pointerMove,
    pointerPosition,
    driveActivity,
    blur,
    focus,
    setHidden,
    evaluate,
    dispose,
  };
}
