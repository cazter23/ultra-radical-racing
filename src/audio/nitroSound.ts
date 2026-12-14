import { AUDIO } from './audioConfig';
import { tone } from './roadSounds';
import type { RaceStage } from './raceStage';

const unit = (n: number) => Math.max(0, Math.min(1, n));

// Depth is strongest just after ignition. Keep the road audible throughout the boost.
export function roadLevel(seconds: number, amount: number) {
  return 1 - unit(amount) * (.09 + .34 * Math.exp(-Math.max(0, seconds) / .115));
}

export function boostPressure(seconds: number) {
  return 1 - Math.exp(-Math.max(0, seconds) / .39);
}

/** Separate paths let the ignition punch through without raising the master level. */
export class NitroSound {
  private readonly bus: GainNode;
  private transients: GainNode;
  private readonly sustain: GainNode;
  private readonly turbine: OscillatorNode;
  private readonly rumble: OscillatorNode;
  private readonly air: BiquadFilterNode;
  private readonly harmonic: OscillatorNode;
  private readonly accent: GainNode;
  private startTime: number | undefined;
  private lastHit = -Infinity;

  constructor(private ctx: AudioContext, private road: GainNode, output: GainNode,
    private stage: RaceStage, private white: AudioBuffer, brown: AudioBuffer) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(output);
    this.transients = ctx.createGain();
    this.transients.connect(this.bus);
    this.sustain = ctx.createGain();
    this.sustain.gain.value = 0;
    this.sustain.connect(this.bus);
    this.accent = ctx.createGain();
    this.accent.gain.value = 0;
    this.accent.connect(this.sustain);

    const oscillator = (type: OscillatorType, target: GainNode, level: number) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type;
      gain.gain.value = level;
      osc.connect(gain).connect(target);
      osc.start();
      return osc;
    };
    this.rumble = oscillator('triangle', this.sustain, .63);
    this.turbine = oscillator('sine', this.accent, .12);
    this.harmonic = oscillator('sine', this.accent, .042);
    const wind = ctx.createBufferSource();
    wind.buffer = brown;
    wind.loop = true;
    this.air = ctx.createBiquadFilter();
    this.air.type = 'lowpass';
    wind.connect(this.air).connect(this.sustain);
    wind.start();
  }

  private hiss(from: number, to: number, level: number, duration: number) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    src.buffer = this.white;
    filter.type = 'bandpass';
    filter.Q.value = .95;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(level, t + .02);
    amp.gain.exponentialRampToValueAtTime(.00001, t + duration);
    src.connect(filter).connect(amp).connect(this.transients);
    src.onended = () => { src.disconnect(); filter.disconnect(); amp.disconnect(); };
    src.start(t, Math.random());
    src.stop(t + duration);
  }

  ignite() {
    const t = this.ctx.currentTime;
    this.startTime = t;
    if (t - this.lastHit < .18 || AUDIO.effects * AUDIO.nitro <= 0) return;
    this.lastHit = t;
    const level = AUDIO.nitroBurstGain;
    this.stage.hit('shift', .56 * level, 2.2, this.transients);
    this.hiss(2700, 600, .69 * level, .29);
    tone(this.ctx, this.transients, 128, .76 * level, .32, 39, .016);
    tone(this.ctx, this.transients, 216, .25 * level, .19, 82, .018);
    this.road.gain.setTargetAtTime(roadLevel(0, AUDIO.effects * AUDIO.nitro), t, .007);
  }

  release(audible: boolean) {
    const start = this.startTime;
    this.startTime = undefined;
    const t = this.ctx.currentTime;
    this.road.gain.setTargetAtTime(1, t, .07);
    this.sustain.gain.setTargetAtTime(0, t, .035);
    if (!audible || start === undefined || t - start < .08 || AUDIO.effects * AUDIO.nitro <= 0) return;
    const pressure = boostPressure(t - start);
    this.stage.hit('turbo', .36 * pressure, 1.85 - .55 * pressure, this.transients);
    this.hiss(3200, 520, .39 * pressure, .37);
    for (let i = 0; i < 3; i++) {
      tone(this.ctx, this.transients, 310 - i*38, .096 * pressure * .65**i, .105, 135, i*.065);
    }
  }

  update(boosting: boolean, speed: number, audible: boolean) {
    const t = this.ctx.currentTime;
    const amount = AUDIO.nitro * AUDIO.effects;
    this.bus.gain.setTargetAtTime(audible ? amount : 0, t, .012);
    if (!boosting || !audible) {
      if (this.startTime !== undefined) this.release(false);
      return;
    }
    // Joining a boost mid-way (e.g. after unmuting) should not retrigger ignition.
    this.startTime ??= t - 1;
    const age = t - this.startTime;
    const pressure = boostPressure(age);
    const velocity = unit(speed / AUDIO.windRefSpeed);
    const pitch = 195 + 560 * pressure + 350 * velocity;
    this.road.gain.setTargetAtTime(roadLevel(age, amount), t, .035);
    this.rumble.frequency.setTargetAtTime(52 + 32 * velocity + 13 * pressure, t, .045);
    this.air.frequency.setTargetAtTime(520 + 1550 * velocity * pressure, t, .06);
    this.turbine.frequency.setTargetAtTime(pitch, t, .035);
    this.harmonic.frequency.setTargetAtTime(2.012 * pitch, t, .045);
    this.accent.gain.setTargetAtTime(.48 + .52 * Math.exp(-age / .8), t, .05);
    this.sustain.gain.setTargetAtTime(AUDIO.nitroRoarGain, t, .06);
  }

  reset() {
    this.startTime = undefined;
    this.lastHit = -Infinity;
    this.transients.disconnect();
    this.transients = this.ctx.createGain();
    this.transients.connect(this.bus);
    const t = this.ctx.currentTime;
    this.sustain.gain.setTargetAtTime(0, t, .01);
    this.road.gain.setTargetAtTime(1, t, .01);
    this.bus.gain.setTargetAtTime(0, t, .01);
  }
}
