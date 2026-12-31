import { presentationSpeed } from '../../car/drivetrain';
import { AUDIO, ENGINE_VOICES } from '../../audio/audioConfig';
import { carCrunchStrength, downshiftBlip, shiftDip, wallCrunchStrength, whooshStrength } from '../../audio/audioCurves';
import { AudioEngine, createAudioFrame } from '../../audio/AudioEngine';
import type { RaceMusicOptions } from '../../audio/raceMusic';
import { NITRO_FULL_THRESHOLD, NITRO_REARM_THRESHOLD, WRONG_WAY_INTERVAL } from '../../audio/raceSfx';
import { AUDIO_STATUS } from '../../audio/audioStatus';
import type { Car } from '../../car/Car';
import type { Keyboard } from '../../input/Keyboard';
import { FX } from '../fx';
import type { GameBus } from '../events';
import type { System } from '../system';
import type { World } from '../world';

/**
 * Per-frame system: audio for the player's car. Browser-only.
 *
 * The AudioContext is only created on the first key press or click (browser autoplay rules). A pad
 * press also tries to start it, but browsers don't count gamepad input as a user gesture, so while a pad
 * is connected and sound is off, `AUDIO_STATUS.needsGesture` makes the HUD ask for one click or key. One-shots come from bus events; the engine, wind, screech and nitro
 * roar layers are nudged every frame from the player's state. M mutes; F (effects off) silences it;
 * E cycles the engine voice: electric, recorded petrol loops, synth placeholder.
 */
/** The gamepad side of `PlayerInput` that the audio system needs. */
export interface PadGestureSource {
  readonly connected: boolean;
  pollPadGesture(): boolean;
}

export function audioSystem(
  world: World<Car>,
  bus: GameBus,
  kb: Keyboard,
  pad?: PadGestureSource,
  musicOptions?: RaceMusicOptions,
  localCars?: ReadonlySet<Car>,
): System & { pause(): void; resume(): void; resetCar(): void } {
  const isLocal = (car: Car) => localCars ? localCars.has(car) : car === world.player;
  let engine: AudioEngine | null = null;
  const frame = createAudioFrame();

  // Frame-to-frame state.
  let rpm = 0;
  let throttle = 0;
  let drifting = false;
  let boosting = false;
  let sinceShift = Infinity;
  let lastShiftUp = true;
  let wrongWay = false;
  let wrongWayTimer = 0;
  let nitroArmed = world.player.phys.nitro < NITRO_REARM_THRESHOLD;

  world.resetHooks.push(() => {
    engine?.stage.reset();
    engine?.nitro.reset();
    rpm = 0;
    throttle = 0;
    drifting = false;
    boosting = false;
    sinceShift = Infinity;
    lastShiftUp = true;
    wrongWay = false;
    wrongWayTimer = 0;
    nitroArmed = world.player.phys.nitro < NITRO_REARM_THRESHOLD;
  });

  let paused = false;
  const start = () => {
    if (paused) return;
    if (!engine) {
      try {
        engine = new AudioEngine(world, musicOptions);
      } catch {
        return; // no Web Audio: stay silent
      }
    }
    engine.resume();
  };
  // Any key or click is a user gesture. Stay subscribed until the context is really running.
  const gesture = () => {
    start();
    if (engine && engine.ctx.state === 'running') {
      window.removeEventListener('keydown', gesture);
      window.removeEventListener('pointerdown', gesture);
    }
  };
  window.addEventListener('keydown', gesture);
  window.addEventListener('pointerdown', gesture);

  // Menu confirmation is already a user gesture on browsers with sticky activation.
  if (navigator.userActivation?.hasBeenActive) start();

  kb.onPress('KeyM', () => {
    AUDIO.muted = !AUDIO.muted;
  });
  // Engine voice: electric -> recorded petrol loops -> synth placeholder -> electric.
  kb.onPress('KeyE', () => {
    AUDIO.engineVoice = ENGINE_VOICES[(ENGINE_VOICES.indexOf(AUDIO.engineVoice) + 1) % ENGINE_VOICES.length];
  });
  kb.onPress('KeyN', () => {
    engine?.music.next();
  });

  const live = () => engine !== null && FX.enabled && !AUDIO.muted && engine.ctx.state === 'running';

  bus.on('countdown', () => { if (live()) engine!.cue('countdown'); });
  bus.on('raceStart', () => { if (live()) engine!.cue('go'); });
  bus.on('carFinished', ({ car }) => { if (isLocal(car as Car) && live()) engine!.cue('finish'); });
  bus.on('gearShift', ({ car, up }) => {
    if (car !== world.player) return;
    if (live()) engine!.stage.shift(up);
    sinceShift = 0;
    lastShiftUp = up;
  });
  bus.on('driftStart', ({ car }) => void (car === world.player && (drifting = true)));
  bus.on('driftEnd', ({ car }) => void (car === world.player && (drifting = false)));
  bus.on('nitroStart', ({ car }) => {
    if (car !== world.player) return;
    boosting = true;
    if (live()) engine!.nitro.ignite();
  });
  bus.on('nitroEnd', ({ car }) => {
    if (car !== world.player) return;
    boosting = false;
    engine?.nitro.release(live());
  });
  bus.on('nearMiss', ({ car, kind }) => {
    if (car === world.player && live()) engine!.whoosh(whooshStrength(kind));
  });
  bus.on('wallHit', ({ car, impact }) => {
    if (!isLocal(car as Car) || !live()) return;
    engine!.crunch(wallCrunchStrength(impact) * (car === world.player ? 1 : 0.7));
  });
  bus.on('carHit', ({ a, b, impulse }) => {
    const involvesPrimary = a === world.player || b === world.player;
    const involvesLocal = involvesPrimary || isLocal(a as Car) || isLocal(b as Car);
    if (involvesLocal && live()) engine!.crunch(carCrunchStrength(impulse) * (involvesPrimary ? 1 : 0.7));
  });
  bus.on('takeoff', ({ car }) => {
    if (car === world.player && live()) engine!.sfx.takeoff();
  });
  bus.on('landing', ({ car, impact, airTime }) => {
    if (car === world.player && live()) engine!.sfx.landing(impact, airTime);
  });
  bus.on('lapComplete', ({ car, lap }) => {
    const totalLaps = world.race?.totalLaps ?? null;
    if (!isLocal(car as Car) || !live()) return;
    if (totalLaps === null) {
      engine!.sfx.lap(false);
    } else if (lap < totalLaps) {
      engine!.sfx.lap(lap + 1 === totalLaps);
    }
  });
  bus.on('wrongWay', ({ car, on }) => {
    if (car !== world.player) return;
    wrongWay = on;
    wrongWayTimer = 0;
    if (on && live()) engine!.sfx.wrongWayPulse();
  });

  return {
    pause() { paused = true; void engine?.ctx.suspend().catch(() => {}); },
    resume() { paused = false; engine?.resume(); },
    resetCar() { if (live()) engine!.sfx.resetCar(); },
    frame(dt) {
      if (pad) {
        const running = () => engine !== null && engine.ctx.state === 'running';
        if (pad.pollPadGesture() && !running()) start();
        AUDIO_STATUS.needsGesture = pad.connected && !running();
      }
      if (!engine) return;
      const p = world.player.phys;
      const dt1 = Math.min(dt, 0.1);
      sinceShift += dt1;
      if (wrongWay && live()) {
        wrongWayTimer += dt1;
        if (wrongWayTimer >= WRONG_WAY_INTERVAL) {
          wrongWayTimer -= WRONG_WAY_INTERVAL;
          engine.sfx.wrongWayPulse();
        }
      }
      if (p.nitro <= NITRO_REARM_THRESHOLD) nitroArmed = true;
      else if (nitroArmed && p.nitro >= NITRO_FULL_THRESHOLD) {
        nitroArmed = false;
        if (live()) engine.sfx.nitroFull();
      }

      const dr = world.drivetrains.get(world.player);
      const targetThrottle = world.inputs.get(world.player)?.throttle ?? 0;
      throttle += (targetThrottle - throttle) * (1 - Math.exp(-14 * dt1));
      // Audible rpm glides toward the model's rpm (so an upshift drop is a quick sweep, not a
      // jump), with a rev blip on downshifts.
      const target = (dr?.rpm ?? 0) + (lastShiftUp ? 0 : downshiftBlip(sinceShift));
      rpm += (target - rpm) * (1 - Math.exp(-AUDIO.rpmResponse * dt1));

      frame.rpm = rpm;
      frame.throttle = throttle;
      // The authored audio speed curves follow the player's live max-speed reference (0013).
      frame.speed = presentationSpeed(p.speed, p.stats);
      frame.slip = p.slip;
      frame.drifting = drifting;
      frame.boosting = boosting;
      frame.engineDip = shiftDip(sinceShift);
      frame.audible = FX.enabled;
      engine.update(frame);
    },
    dispose() {
      window.removeEventListener('keydown', gesture);
      window.removeEventListener('pointerdown', gesture);
      AUDIO_STATUS.needsGesture = false;
      engine?.dispose();
      engine = null;
    },
  };
}
