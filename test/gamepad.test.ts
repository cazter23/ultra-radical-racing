// Headless tests for gamepad mapping, input merging, action press edges and rumble system.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { rumbleSystem } from '../src/game/systems/rumble';
import type { CarEntity, World } from '../src/game/world';
import {
  applyStickSteer,
  applyTrigger,
  GAMEPAD_BUTTON,
  GamepadActionTracker,
  mapGamepad,
  mergeDriveInputs,
  type GamepadButtonLike,
  type GamepadSnapshot,
} from '../src/input/gamepad';
import { INPUT } from '../src/input/inputConfig';
import { emptyInput } from '../src/input/Keyboard';
import type { DualRumbleParams, RumbleActuator } from '../src/input/PlayerInput';

function makePad(opts: {
  axes?: number[];
  buttons?: Record<number, Partial<GamepadButtonLike>>;
} = {}): GamepadSnapshot {
  const buttons: GamepadButtonLike[] = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  if (opts.buttons) {
    for (const [idx, patch] of Object.entries(opts.buttons)) {
      const i = Number(idx);
      const pressed = patch.pressed ?? (patch.value !== undefined && patch.value > 0);
      const value = patch.value ?? (pressed ? 1 : 0);
      buttons[i] = { pressed, value };
    }
  }
  return {
    axes: opts.axes ?? [0, 0, 0, 0],
    buttons,
  };
}

const savedInput = { ...INPUT };
const savedFx = FX.enabled;

afterEach(() => {
  Object.assign(INPUT, savedInput);
  FX.enabled = savedFx;
});

describe('stick deadzone and response curve', () => {
  it('returns exactly 0 at centre and inside the radial deadzone', () => {
    expect(applyStickSteer(0, 0)).toBe(0);
    expect(Object.is(applyStickSteer(-0, 0), 0)).toBe(true);
    expect(applyStickSteer(0.05, 0)).toBe(0);
    expect(applyStickSteer(-0.05, 0)).toBe(0);
    // Radial deadzone: hypot(0.08, 0.08) ≈ 0.113 < 0.12
    expect(applyStickSteer(0.08, 0.08)).toBe(0);
    // Outside radial deadzone: hypot(0.1, 0.1) ≈ 0.141 > 0.12
    expect(applyStickSteer(0.1, 0.1)).toBeGreaterThan(0);
  });

  it('returns ±1 at full deflection with stick right = +steer (right)', () => {
    expect(applyStickSteer(1, 0)).toBe(1);
    expect(applyStickSteer(-1, 0)).toBe(-1);
    expect(applyStickSteer(0.6, 0)).toBeGreaterThan(0);
    expect(applyStickSteer(-0.6, 0)).toBeLessThan(0);
  });

  it('is strictly monotonic from deadzone to full lock and symmetric', () => {
    let prev = 0;
    for (let i = 13; i <= 100; i++) {
      const x = i / 100;
      const right = applyStickSteer(x, 0);
      const left = applyStickSteer(-x, 0);
      expect(right).toBeGreaterThan(prev);
      expect(left).toBeCloseTo(-right, 10);
      prev = right;
    }
    expect(prev).toBe(1);
  });
});

describe('triggers and buttons mapping', () => {
  it('maps RT to throttle and LT to brake with trigger deadzone', () => {
    expect(applyTrigger({ pressed: false, value: 0.02 })).toBe(0);
    expect(applyTrigger({ pressed: true, value: 1 })).toBe(1);

    const out = emptyInput();
    const pad = makePad({
      axes: [0.5, 0],
      buttons: {
        [GAMEPAD_BUTTON.RT]: { pressed: true, value: 0.8 },
        [GAMEPAD_BUTTON.LT]: { pressed: true, value: 0.4 },
      },
    });
    mapGamepad(pad, out);
    expect(out.throttle).toBeGreaterThan(0.7);
    expect(out.throttle).toBeLessThan(0.85);
    expect(out.brake).toBeGreaterThan(0.3);
    expect(out.brake).toBeLessThan(0.45);
    expect(out.steer).toBeGreaterThan(0);
  });

  it('maps A/Cross to nitro and B/Circle or RB/R1 to handbrake', () => {
    const out = emptyInput();

    mapGamepad(makePad({ buttons: { [GAMEPAD_BUTTON.A]: { pressed: true } } }), out);
    expect(out.nitro).toBe(true);
    expect(out.handbrake).toBe(false);

    mapGamepad(makePad({ buttons: { [GAMEPAD_BUTTON.B]: { pressed: true } } }), out);
    expect(out.nitro).toBe(false);
    expect(out.handbrake).toBe(true);

    mapGamepad(makePad({ buttons: { [GAMEPAD_BUTTON.RB]: { pressed: true } } }), out);
    expect(out.handbrake).toBe(true);
  });
});

describe('input merging', () => {
  it('picks the larger magnitude per axis and ORs buttons', () => {
    const kb = { throttle: 0, brake: 1, steer: 0.5, nitro: false, handbrake: true };
    const pad = { throttle: 0.7, brake: 0.2, steer: -0.8, nitro: true, handbrake: false };
    const out = emptyInput();
    mergeDriveInputs(kb, pad, out);
    expect(out).toEqual({
      throttle: 0.7,
      brake: 1,
      steer: -0.8,
      nitro: true,
      handbrake: true,
    });
  });

  it('produces the exact keyboard output when the pad is neutral', () => {
    const kb = { throttle: 1, brake: 0, steer: -1, nitro: true, handbrake: false };
    const neutralPad = emptyInput();
    const out = emptyInput();
    mergeDriveInputs(kb, neutralPad, out);
    expect(out).toEqual(kb);
  });
});

describe('press-edge action tracking', () => {
  it('fires each bound action once per press, not per frame held', () => {
    const tracker = new GamepadActionTracker();
    const fired: string[] = [];
    const onTrigger = (code: string) => fired.push(code);

    const heldStart = makePad({ buttons: { [GAMEPAD_BUTTON.MENU]: { pressed: true } } });
    tracker.poll(heldStart, onTrigger);
    tracker.poll(heldStart, onTrigger);
    tracker.poll(heldStart, onTrigger);
    expect(fired).toEqual(['Enter']);

    // Release and press again -> fires a second time.
    tracker.poll(makePad(), onTrigger);
    tracker.poll(heldStart, onTrigger);
    expect(fired).toEqual(['Enter', 'Enter']);

    // View -> KeyR, Y -> KeyF.
    const viewAndY = makePad({
      buttons: {
        [GAMEPAD_BUTTON.VIEW]: { pressed: true },
        [GAMEPAD_BUTTON.Y]: { pressed: true },
      },
    });
    tracker.poll(viewAndY, onTrigger);
    tracker.poll(viewAndY, onTrigger);
    expect(fired).toEqual(['Enter', 'Enter', 'KeyR', 'KeyF']);
  });

  it('resets held state on disconnect so reconnecting detects new presses', () => {
    const tracker = new GamepadActionTracker();
    const fired: string[] = [];
    const heldY = makePad({ buttons: { [GAMEPAD_BUTTON.Y]: { pressed: true } } });

    tracker.poll(heldY, (c) => fired.push(c));
    tracker.poll(null, (c) => fired.push(c)); // disconnect while held
    tracker.poll(heldY, (c) => fired.push(c)); // reconnect pressed
    expect(fired).toEqual(['KeyF', 'KeyF']);
  });
});

describe('rumbleSystem', () => {
  interface RecordedCall {
    type: string;
    params: DualRumbleParams;
  }

  function makeFakeWorld() {
    const player = { role: 'player', driver: null } as unknown as CarEntity;
    const rival = { role: 'rival', driver: null } as unknown as CarEntity;
    const resetHooks: Array<() => void> = [];
    const world = { player, cars: [player, rival], resetHooks } as unknown as World;
    return { world, player, rival, resetHooks };
  }

  function makeFakeActuator() {
    const calls: RecordedCall[] = [];
    const actuator: RumbleActuator = {
      playEffect(type, params) {
        calls.push({ type, params: { ...params } });
        return Promise.resolve('complete');
      },
    };
    return { actuator, calls };
  }

  it('scales wallHit and carHit by impact/impulse, ignores rivals, and stays active with FX off', () => {
    const { world, player, rival } = makeFakeWorld();
    const bus = new EventBus<GameEvents>();
    const { actuator, calls } = makeFakeActuator();
    rumbleSystem(world, bus, () => actuator);

    // Rival events produce no calls.
    bus.emit('wallHit', { car: rival, impact: 15 });
    bus.emit('carHit', { a: rival, b: rival, impulse: 10 });
    expect(calls).toHaveLength(0);

    // Below threshold is silent.
    bus.emit('wallHit', { car: player, impact: 0.5 });
    expect(calls).toHaveLength(0);

    // Soft vs hard wallHit scales magnitude and duration.
    FX.enabled = false; // crash rumble stays on with FX off
    bus.emit('wallHit', { car: player, impact: 6 });
    bus.emit('wallHit', { car: player, impact: 18 });
    expect(calls).toHaveLength(2);
    expect(calls[0].type).toBe('dual-rumble');
    expect(calls[1].params.strongMagnitude).toBeGreaterThan(calls[0].params.strongMagnitude);
    expect(calls[1].params.duration).toBeGreaterThan(calls[0].params.duration);

    // carHit works whether player is a or b.
    bus.emit('carHit', { a: rival, b: player, impulse: 8 });
    expect(calls).toHaveLength(3);
    expect(calls[2].params.strongMagnitude).toBeGreaterThan(0);
  });

  it('triggers nearMiss, nitroStart/boost, drift and gearShift only when FX is enabled', () => {
    const { world, player, rival } = makeFakeWorld();
    const bus = new EventBus<GameEvents>();
    const { actuator, calls } = makeFakeActuator();
    const sys = rumbleSystem(world, bus, () => actuator);

    // With FX off, speed-feel events are silent.
    FX.enabled = false;
    bus.emit('nearMiss', { car: player, kind: 'car' });
    bus.emit('gearShift', { car: player, gear: 3, up: true });
    bus.emit('nitroStart', { car: player });
    sys.frame!(0.05, 0, 1);
    bus.emit('nitroEnd', { car: player });
    bus.emit('driftStart', { car: player });
    sys.frame!(0.05, 0, 2);
    bus.emit('driftEnd', { car: player });
    expect(calls).toHaveLength(0);

    // With FX on, player events fire; rival events are ignored.
    FX.enabled = true;
    bus.emit('nearMiss', { car: rival, kind: 'wall' });
    bus.emit('gearShift', { car: rival, gear: 2, up: true });
    expect(calls).toHaveLength(0);

    bus.emit('nearMiss', { car: player, kind: 'wall' });
    expect(calls).toHaveLength(1);
    expect(calls[0].params.strongMagnitude).toBe(0);
    expect(calls[0].params.weakMagnitude).toBeCloseTo(INPUT.rumbleNearMiss, 5);

    bus.emit('gearShift', { car: player, gear: 4, up: true });
    expect(calls).toHaveLength(2);
    expect(calls[1].params.weakMagnitude).toBeCloseTo(INPUT.rumbleGearShift, 5);

    // nitroStart fires light pulse, then continuous boost rumble after pulse finishes.
    bus.emit('nitroStart', { car: player });
    expect(calls).toHaveLength(3);
    expect(calls[2].params.strongMagnitude).toBeCloseTo(INPUT.rumbleNitroStart, 5);
    // Advance past the 120 ms one-shot duration.
    sys.frame!(0.1, 0, 3.0);
    sys.frame!(0.05, 0, 3.05);
    expect(calls).toHaveLength(4);
    expect(calls[3].params.strongMagnitude).toBeCloseTo(INPUT.rumbleNitroBoost, 5);
    bus.emit('nitroEnd', { car: player });

    // Drift produces continuous texture buzz on weak motor.
    bus.emit('driftStart', { car: player });
    sys.frame!(0.06, 0, 4.0);
    expect(calls).toHaveLength(5);
    expect(calls[4].params.weakMagnitude).toBeGreaterThan(0);
    bus.emit('driftEnd', { car: player });

    // No further calls once both boost and drift ended.
    sys.frame!(0.1, 0, 4.2);
    expect(calls).toHaveLength(5);
  });

  it('respects rumbleEnabled, rumbleStrength, missing actuator, and rejected playEffect', () => {
    const { world, player } = makeFakeWorld();
    const bus = new EventBus<GameEvents>();
    let currentActuator: RumbleActuator | null = null;
    rumbleSystem(world, bus, () => currentActuator);

    // No actuator -> no throw, no calls.
    expect(() => bus.emit('wallHit', { car: player, impact: 15 })).not.toThrow();

    // Global disable silences even crash rumble.
    const { actuator, calls } = makeFakeActuator();
    currentActuator = actuator;
    INPUT.rumbleEnabled = false;
    bus.emit('wallHit', { car: player, impact: 15 });
    expect(calls).toHaveLength(0);

    // Strength multiplier scales output.
    INPUT.rumbleEnabled = true;
    INPUT.rumbleStrength = 0.5;
    bus.emit('nearMiss', { car: player, kind: 'car' });
    expect(calls).toHaveLength(1);
    expect(calls[0].params.weakMagnitude).toBeCloseTo(INPUT.rumbleNearMiss * 0.5, 5);

    // Throwing or rejecting actuator fails silently.
    currentActuator = {
      playEffect() {
        throw new Error('unsupported');
      },
    };
    expect(() => bus.emit('wallHit', { car: player, impact: 15 })).not.toThrow();

    currentActuator = {
      playEffect() {
        return Promise.reject(new Error('disconnected'));
      },
    };
    expect(() => bus.emit('wallHit', { car: player, impact: 15 })).not.toThrow();
  });
});

describe('pad gesture for starting audio', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports one edge per press of any pad button, and nothing without a pad', async () => {
    const { PlayerInput } = await import('../src/input/PlayerInput');
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    const pad = { axes: [0, 0, 0, 0], buttons, connected: true, mapping: 'standard' };
    let pads: unknown[] = [];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new PlayerInput({} as never);
    expect(input.pollPadGesture()).toBe(false);
    pads = [pad];
    expect(input.pollPadGesture()).toBe(false); // connected, nothing pressed
    buttons[GAMEPAD_BUTTON.RT].pressed = true;
    expect(input.pollPadGesture()).toBe(true);
    expect(input.pollPadGesture()).toBe(false); // held
    buttons[GAMEPAD_BUTTON.RT].pressed = false;
    expect(input.pollPadGesture()).toBe(false);
    buttons[GAMEPAD_BUTTON.A].pressed = true;
    expect(input.pollPadGesture()).toBe(true);
  });
});
