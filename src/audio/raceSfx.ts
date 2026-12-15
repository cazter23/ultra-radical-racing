import { AUDIO } from './audioConfig';
import type { RaceStage } from './raceStage';

export const WRONG_WAY_INTERVAL = 0.85;
export const NITRO_FULL_THRESHOLD = 0.995;
export const NITRO_REARM_THRESHOLD = 0.88;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Normalized landing impact intensity (0..1); returns 0 for tiny bumps. */
export function landingStrength(impact: number, airTime: number): number {
  return clamp01(Math.max((impact - 1.5) / 14, (airTime - 0.12) / 0.85));
}

/**
 * Procedural in-race gameplay SFX: jump takeoff/landing, lap/final-lap chimes,
 * wrong-way radar pulse, layered countdown/go/finish stabs, nitro-full ping, and car reset.
 */
export class RaceSfx {
  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly stage: RaceStage,
    private readonly white: AudioBuffer,
    private readonly brown: AudioBuffer,
  ) {}

  private synth(
    type: OscillatorType,
    hz: number,
    endHz: number,
    level: number,
    duration: number,
    delay = 0,
    filterHz?: number,
  ) {
    if (level <= 0) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(10, hz), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(10, endHz), t + duration);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    const nodes: AudioNode[] = [amp];
    if (filterHz !== undefined) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(filterHz, t);
      osc.connect(lp).connect(amp).connect(this.out);
      nodes.push(lp);
    } else {
      osc.connect(amp).connect(this.out);
    }

    osc.onended = () => {
      try { osc.disconnect(); } catch { /* ignore */ }
      for (const n of nodes) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    osc.start(t);
    osc.stop(t + duration + 0.01);
  }

  private noise(
    buffer: AudioBuffer,
    filterType: BiquadFilterType,
    fromHz: number,
    toHz: number,
    q: number,
    level: number,
    duration: number,
    delay = 0,
  ) {
    if (level <= 0) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, fromHz), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), t + duration);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(amp).connect(this.out);
    src.onended = () => {
      try { src.disconnect(); } catch { /* ignore */ }
      try { filter.disconnect(); } catch { /* ignore */ }
      try { amp.disconnect(); } catch { /* ignore */ }
    };
    src.start(t, Math.random() * Math.max(0.1, buffer.duration - duration - 0.1));
    src.stop(t + duration + 0.01);
  }

  takeoff() {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    this.noise(this.white, 'bandpass', 550, 2200, 1.4, 0.18 * v, 0.24);
    this.synth('triangle', 140, 290, 0.07 * v, 0.16);
  }

  landing(impact: number, airTime: number) {
    const v = AUDIO.effects * 1.15;
    if (v <= 0) return;
    const s = landingStrength(impact, airTime);
    if (s <= 0) return;
    this.synth('sine', 115 + 35 * s, 34, 0.58 * s * v, 0.26);
    this.noise(this.brown, 'lowpass', 900 + 900 * s, 160, 0.7, 0.45 * s * v, 0.22);
    this.noise(this.white, 'bandpass', 1800, 1100, 4, 0.16 * s * v, 0.11);
    if (s > 0.35) this.stage.hit('impact', 0.25 * s * v, 0.72);
  }

  cue(event: 'countdown' | 'go' | 'finish') {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    if (event === 'countdown') {
      this.synth('sine', 110, 52, 0.22 * v, 0.12);
      this.synth('triangle', 440, 440, 0.13 * v, 0.18, 0, 2600);
      this.synth('sine', 659.25, 659.25, 0.07 * v, 0.18, 0, 2600);
      return;
    }
    if (event === 'go') {
      this.synth('sine', 160, 48, 0.28 * v, 0.24);
      this.synth('triangle', 587.33, 587.33, 0.12 * v, 0.42, 0, 4200);
      this.synth('triangle', 880, 880, 0.09 * v, 0.42, 0, 4200);
      this.synth('sine', 1174.66, 1174.66, 0.08 * v, 0.42, 0, 4200);
      this.noise(this.white, 'bandpass', 2600, 900, 1.2, 0.12 * v, 0.22);
      return;
    }
    const notes = [349.23, 415.3, 523.25, 622.25, 783.99];
    notes.forEach((hz, i) => {
      const delay = i * 0.065;
      this.synth('triangle', hz, hz, 0.095 * v, 0.62, delay, 3200);
      this.synth('sine', hz, hz, 0.055 * v, 0.62, delay, 3200);
    });
  }

  lap(finalLap: boolean) {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    if (!finalLap) {
      this.noise(this.white, 'bandpass', 1200, 3600, 1.6, 0.22 * v, 0.22);
      this.synth('sine', 135, 52, 0.28 * v, 0.16);
      this.synth('sawtooth', 523.25, 523.25, 0.08 * v, 0.26, 0, 3200);
      this.synth('triangle', 525.5, 525.5, 0.08 * v, 0.26, 0, 3200);
      this.synth('triangle', 622.25, 622.25, 0.11 * v, 0.38, 0.065, 4200);
      this.synth('triangle', 783.99, 783.99, 0.1 * v, 0.38, 0.065, 4200);
      this.synth('sine', 1046.5, 1046.5, 0.07 * v, 0.38, 0.065, 4200);
      return;
    }
    this.noise(this.white, 'bandpass', 1400, 4600, 1.5, 0.28 * v, 0.3);
    const notes = [698.46, 830.61, 1046.5, 1396.91];
    notes.forEach((hz, i) => {
      const delay = i * 0.06;
      const dur = i === notes.length - 1 ? 0.55 : 0.34;
      this.synth('sawtooth', hz, hz, 0.085 * v, dur, delay, 4400);
      this.synth('triangle', hz * 1.004, hz * 1.004, 0.095 * v, dur, delay, 4400);
    });
    this.synth('sine', 165, 48, 0.34 * v, 0.28, 0.18);
  }

  wrongWayPulse() {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    this.synth('square', 1046.5, 1046.5, 0.15 * v, 0.095, 0, 2600);
    this.synth('triangle', 1051, 1051, 0.12 * v, 0.095, 0, 2600);
    this.noise(this.white, 'bandpass', 2200, 1600, 3.5, 0.08 * v, 0.04, 0);
    this.synth('square', 783.99, 783.99, 0.17 * v, 0.11, 0.115, 2400);
    this.synth('triangle', 787, 787, 0.13 * v, 0.11, 0.115, 2400);
    this.noise(this.white, 'bandpass', 2200, 1600, 3.5, 0.08 * v, 0.04, 0.115);
  }

  nitroFull() {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    this.synth('sine', 1046.5, 1046.5, 0.085 * v, 0.24);
    this.synth('sine', 1567.98, 1567.98, 0.045 * v, 0.24);
  }

  resetCar() {
    const v = AUDIO.effects * 1.35;
    if (v <= 0) return;
    this.noise(this.white, 'bandpass', 2400, 500, 1.6, 0.18 * v, 0.16);
    this.synth('triangle', 520, 190, 0.11 * v, 0.12, 0, 2400);
  }
}
