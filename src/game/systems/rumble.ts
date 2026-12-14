// Per-frame gamepad vibration system for the player car. Node-safe (no DOM/navigator at import
// time); takes a `getActuator` provider so tests can pass a fake actuator.
import { INPUT } from '../../input/inputConfig';
import type { RumbleActuator } from '../../input/PlayerInput';
import type { GameBus } from '../events';
import { FX } from '../fx';
import type { System } from '../system';
import type { World } from '../world';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Stops any effect still playing on `act`. Silent when there is no actuator or `reset` is unsupported. */
export function stopRumble(act: RumbleActuator | null | undefined) {
  try {
    const res = act?.reset?.();
    if (res && typeof (res as Promise<unknown>).catch === 'function') (res as Promise<unknown>).catch(() => {});
  } catch {
    // Fail silently where vibration isn't supported.
  }
}

/** Continuous rumble refresh interval (s) and effect duration (ms) to overlap slightly without chatter. */
const CONTINUOUS_INTERVAL = 0.05;
const CONTINUOUS_DURATION_MS = 75;

/**
 * Per-frame system: drives `vibrationActuator.playEffect('dual-rumble', ...)` for the player car
 * from bus events and continuous boost/drift state.
 *
 * Crash rumble (`wallHit`, `carHit`, `landing`) stays active when `FX.enabled` is false; speed-feel rumble
 * (`nearMiss`, `nitroStart`, boost, drift, `gearShift`) honours `FX.enabled`.
 * Fails silently when no actuator is present or `playEffect` is unsupported.
 */
export function rumbleSystem(
  world: World,
  bus: GameBus,
  getActuator: () => RumbleActuator | null,
  targetCar = world.player,
): System {
  let drifting = false;
  let boosting = false;
  let oneShotRemaining = 0;
  let continuousCooldown = 0;

  world.resetHooks.push(() => {
    drifting = false;
    boosting = false;
    oneShotRemaining = 0;
    continuousCooldown = 0;
    stopRumble(getActuator());
  });

  const play = (duration: number, strong: number, weak: number, isOneShot: boolean) => {
    if (!INPUT.rumbleEnabled) return;
    const act = getActuator();
    if (!act) return;
    const mult = Math.max(0, INPUT.rumbleStrength);
    const s = clamp01(strong * mult);
    const w = clamp01(weak * mult);
    if (s <= 0 && w <= 0) return;

    if (isOneShot) {
      oneShotRemaining = Math.max(oneShotRemaining, duration / 1000);
    }

    try {
      const res = act.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        strongMagnitude: s,
        weakMagnitude: w,
      });
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => {});
      }
    } catch {
      // Fail silently where vibration isn't supported.
    }
  };

  // Crash rumble: stays on even when FX.enabled is false.
  bus.on('wallHit', ({ car, impact }) => {
    if (car !== targetCar) return;
    if (impact < INPUT.rumbleWallMinImpact) return;
    const t = clamp01(impact / Math.max(INPUT.rumbleWallFullImpact, 1e-3));
    const peak = INPUT.rumbleWallHit * t;
    play(Math.round(90 + 130 * t), peak, peak * 0.6, true);
  });

  bus.on('landing', ({ car, impact }) => {
    if (car !== targetCar) return;
    const t = clamp01(impact / 18);
    const peak = INPUT.rumbleLanding * t;
    play(Math.round(90 + 130 * t), peak, peak * 0.6, true);
  });

  bus.on('carHit', ({ a, b, impulse }) => {
    if (a !== targetCar && b !== targetCar) return;
    if (impulse < INPUT.rumbleCarMinImpulse) return;
    const t = clamp01(impulse / Math.max(INPUT.rumbleCarFullImpulse, 1e-3));
    const peak = INPUT.rumbleCarHit * t;
    play(Math.round(80 + 120 * t), peak, peak * 0.7, true);
  });

  // Speed-feel rumble: honours FX.enabled.
  bus.on('nearMiss', ({ car }) => {
    if (car !== targetCar || !FX.enabled) return;
    play(45, 0, INPUT.rumbleNearMiss, true);
  });

  bus.on('nitroStart', ({ car }) => {
    if (car !== targetCar) return;
    boosting = true;
    if (FX.enabled) play(120, INPUT.rumbleNitroStart, INPUT.rumbleNitroStart * 0.5, true);
  });

  bus.on('nitroEnd', ({ car }) => {
    if (car === targetCar) boosting = false;
  });

  bus.on('driftStart', ({ car }) => {
    if (car === targetCar) drifting = true;
  });

  bus.on('driftEnd', ({ car }) => {
    if (car === targetCar) drifting = false;
  });

  bus.on('gearShift', ({ car }) => {
    if (car !== targetCar || !FX.enabled) return;
    play(35, INPUT.rumbleGearShift * 0.5, INPUT.rumbleGearShift, true);
  });

  return {
    dispose() {
      drifting = false;
      boosting = false;
      oneShotRemaining = 0;
      continuousCooldown = 0;
      stopRumble(getActuator());
    },
    frame(dt, _alpha, time) {
      const dt1 = Math.min(dt, 0.1);
      if (oneShotRemaining > 0) oneShotRemaining = Math.max(0, oneShotRemaining - dt1);
      if (continuousCooldown > 0) continuousCooldown = Math.max(0, continuousCooldown - dt1);

      if (!INPUT.rumbleEnabled || !FX.enabled || (!boosting && !drifting)) {
        continuousCooldown = 0;
        return;
      }
      if (oneShotRemaining > 0 || continuousCooldown > 0) return;

      let strong = 0;
      let weak = 0;
      if (boosting) {
        strong = Math.max(strong, INPUT.rumbleNitroBoost);
        weak = Math.max(weak, INPUT.rumbleNitroBoost * 0.25);
      }
      if (drifting) {
        // Subtle texture-like buzz on the high-frequency motor.
        const texture = 0.7 + 0.3 * Math.sin(time * 55);
        weak = Math.max(weak, INPUT.rumbleDrift * texture);
        strong = Math.max(strong, INPUT.rumbleDrift * 0.25);
      }

      if (strong > 0 || weak > 0) {
        play(CONTINUOUS_DURATION_MS, strong, weak, false);
        continuousCooldown = CONTINUOUS_INTERVAL;
      }
    },
  };
}
