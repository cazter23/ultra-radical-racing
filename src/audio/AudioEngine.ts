// The Web Audio graph: every sound is synthesised, no audio files. Browser-only. The numbers that
// shape the sound (pitch, gain and filter curves) live in audioCurves.ts so tests can pin them.
//
// Persistent layers (engine, wind, screech, nitro roar) are built once and only have their params
// nudged each frame. One-shots (whoosh, crunch, nitro burst) make short-lived nodes per event.
import { AUDIO } from './audioConfig';
import {
  engineFilterHz,
  engineGain,
  enginePitchHz,
  rpmNorm,
  screechFilterHz,
  screechGain,
  windFilterHz,
  windGain,
} from './audioCurves';

/** What the engine needs each frame. The caller reuses one object, so nothing allocates. */
export interface AudioFrame {
  rpm: number;
  throttle: number;
  speed: number; // m/s
  slip: number; // rad
  drifting: boolean;
  boosting: boolean;
  /** Multiplier on engine volume from the gear-shift dip (1 = none). */
  engineDip: number;
  /** False when muted or effects are off: everything fades to silence. */
  audible: boolean;
}

export function createAudioFrame(): AudioFrame {
  return { rpm: 0, throttle: 0, speed: 0, slip: 0, drifting: false, boosting: false, engineDip: 1, audible: true };
}

export class AudioEngine {
  readonly ctx: AudioContext;
  private master: GainNode;
  private white: AudioBuffer;
  private brown: AudioBuffer;

  // Engine: two detuned saws + a triangle sub -> drive -> resonant lowpass, plus a hiss of rasp.
  private saw1: OscillatorNode;
  private saw2: OscillatorNode;
  private sub: OscillatorNode;
  private preDrive: GainNode;
  private engineFilter: BiquadFilterNode;
  private engineOut: GainNode;
  private raspFilter: BiquadFilterNode;
  private raspGain: GainNode;

  private windFilter: BiquadFilterNode;
  private windOut: GainNode;
  private screechFilter: BiquadFilterNode;
  private screechOut: GainNode;
  private roarOsc: OscillatorNode;
  private roarOut: GainNode;

  // One-shot buses (their volumes follow the sliders).
  private whooshBus: GainNode;
  private crunchBus: GainNode;
  private nitroBus: GainNode;

  private wasAudible = true;

  constructor() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (this.ctx = new Ctor());
    const rate = ctx.sampleRate;

    // Master -> compressor (keeps a hard crunch + engine + wind from clipping) -> speakers.
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);

    this.white = ctx.createBuffer(1, rate * 2, rate);
    this.brown = ctx.createBuffer(1, rate * 2, rate);
    const w = this.white.getChannelData(0);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < w.length; i++) {
      const r = Math.random() * 2 - 1;
      w[i] = r;
      last = (last + 0.02 * r) / 1.02; // leaky integrator -> brown noise
      b[i] = last * 3.5;
    }

    // --- Engine ----------------------------------------------------------
    this.saw1 = ctx.createOscillator();
    this.saw1.type = 'sawtooth';
    this.saw2 = ctx.createOscillator();
    this.saw2.type = 'sawtooth';
    this.saw2.detune.value = 14;
    this.sub = ctx.createOscillator();
    this.sub.type = 'triangle';
    const g1 = ctx.createGain();
    g1.gain.value = 0.5;
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    const gs = ctx.createGain();
    gs.gain.value = 0.55;
    this.preDrive = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 2.5;
    this.engineOut = ctx.createGain();
    this.engineOut.gain.value = 0;
    this.saw1.connect(g1).connect(this.preDrive);
    this.saw2.connect(g2).connect(this.preDrive);
    this.sub.connect(gs).connect(this.preDrive);
    this.preDrive.connect(shaper).connect(this.engineFilter).connect(this.engineOut).connect(this.master);
    this.saw1.start();
    this.saw2.start();
    this.sub.start();

    // Mechanical rasp: bandpassed noise riding on the throttle.
    this.raspFilter = ctx.createBiquadFilter();
    this.raspFilter.type = 'bandpass';
    this.raspFilter.Q.value = 1.2;
    this.raspGain = ctx.createGain();
    this.raspGain.gain.value = 0;
    this.loopNoise(this.white).connect(this.raspFilter).connect(this.raspGain).connect(this.master);

    // --- Wind ------------------------------------------------------------
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.Q.value = 0.6;
    this.windOut = ctx.createGain();
    this.windOut.gain.value = 0;
    this.loopNoise(this.white).connect(this.windFilter).connect(this.windOut).connect(this.master);

    // --- Tyre screech ----------------------------------------------------
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.Q.value = 7;
    this.screechOut = ctx.createGain();
    this.screechOut.gain.value = 0;
    this.loopNoise(this.white).connect(this.screechFilter).connect(this.screechOut).connect(this.master);

    // --- Nitro roar (sustained layer) --------------------------------------
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 900;
    this.roarOsc = ctx.createOscillator();
    this.roarOsc.type = 'sawtooth';
    this.roarOsc.frequency.value = 58;
    const roarOscFilter = ctx.createBiquadFilter();
    roarOscFilter.type = 'lowpass';
    roarOscFilter.frequency.value = 420;
    this.roarOut = ctx.createGain();
    this.roarOut.gain.value = 0;
    this.loopNoise(this.brown).connect(roarFilter).connect(this.roarOut);
    this.roarOsc.connect(roarOscFilter).connect(this.roarOut);
    this.roarOsc.start();
    this.roarOut.connect(this.master);

    // --- One-shot buses ------------------------------------------------------
    this.whooshBus = ctx.createGain();
    this.crunchBus = ctx.createGain();
    this.nitroBus = ctx.createGain();
    this.whooshBus.connect(this.master);
    this.crunchBus.connect(this.master);
    this.nitroBus.connect(this.master);
  }

  /** Browsers start the context suspended until a user gesture; call this from one. */
  resume() {
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }

  private loopNoise(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, Math.random() * 1.5);
    return src;
  }

  private set(param: AudioParam, value: number, timeConstant = 0.03) {
    param.setTargetAtTime(value, this.ctx.currentTime, timeConstant);
  }

  /** Per-frame: nudge the persistent layers toward the current state. Allocates nothing. */
  update(f: AudioFrame) {
    const audible = f.audible && !AUDIO.muted;
    this.set(this.master.gain, audible ? AUDIO.master : 0, 0.04);
    if (!audible && !this.wasAudible) return; // already silent: nothing else to do
    this.wasAudible = audible;

    // Engine
    const hz = enginePitchHz(f.rpm);
    this.set(this.saw1.frequency, hz, 0.02);
    this.set(this.saw2.frequency, hz, 0.02);
    this.set(this.sub.frequency, hz * 0.5, 0.02);
    this.set(this.preDrive.gain, AUDIO.engineDrive, 0.1);
    this.set(this.engineFilter.frequency, engineFilterHz(f.rpm, f.throttle), 0.03);
    this.set(this.engineOut.gain, engineGain(f.rpm, f.throttle) * f.engineDip * AUDIO.engine * 0.4, 0.02);
    this.set(this.raspFilter.frequency, Math.min(4200, Math.max(700, hz * 3)), 0.05);
    this.set(this.raspGain.gain, f.throttle * rpmNorm(f.rpm) * f.engineDip * AUDIO.engine * 0.12, 0.05);

    // Wind and screech
    this.set(this.windFilter.frequency, windFilterHz(f.speed), 0.08);
    this.set(this.windOut.gain, windGain(f.speed) * AUDIO.wind, 0.08);
    this.set(this.screechFilter.frequency, screechFilterHz(f.slip), 0.05);
    this.set(this.screechOut.gain, screechGain(f.drifting, f.slip, f.speed) * AUDIO.screech, 0.06);

    // Nitro roar
    this.set(this.roarOut.gain, f.boosting ? AUDIO.nitroRoarGain * AUDIO.nitro : 0, 0.08);
    this.set(this.roarOsc.frequency, 55 + f.speed * 0.35, 0.1);

    // One-shot buses follow their sliders.
    this.set(this.whooshBus.gain, AUDIO.whoosh, 0.05);
    this.set(this.crunchBus.gain, AUDIO.crunch, 0.05);
    this.set(this.nitroBus.gain, AUDIO.nitro, 0.05);
  }

  /** Run a short sound: wire `src -> ...nodes -> out`, schedule its stop, then free it. */
  private finish(src: AudioScheduledSourceNode, stopAt: number, nodes: AudioNode[]) {
    src.stop(stopAt);
    src.onended = () => {
      src.disconnect();
      for (const n of nodes) n.disconnect();
    };
  }

  private noiseBurst(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.start(0, Math.random() * 1.4);
    return src;
  }

  /** Air rushing past a close wall or car. Strength 0..1. */
  whoosh(strength: number) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = this.noiseBurst(this.white);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(3400, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9 * strength, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(bp).connect(g).connect(this.whooshBus);
    this.finish(src, t + 0.65, [bp, g]);
  }

  /** Metal and glass: a noise crunch, a bright click and a low thump. Strength 0..1. */
  crunch(strength: number) {
    if (strength <= 0) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = 0.25 + 0.55 * strength;

    const body = this.noiseBurst(this.brown);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + len);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(1.3 * (0.3 + 0.7 * strength), t);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    body.connect(lp).connect(bodyGain).connect(this.crunchBus);
    this.finish(body, t + len + 0.05, [lp, bodyGain]);

    const click = this.noiseBurst(this.white);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3000;
    bp.Q.value = 0.8;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.5 * strength, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    click.connect(bp).connect(clickGain).connect(this.crunchBus);
    this.finish(click, t + 0.12, [bp, clickGain]);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(120, t);
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(1.1 * strength, t);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    thump.connect(thumpGain).connect(this.crunchBus);
    thump.start(t);
    this.finish(thump, t + 0.32, [thumpGain]);
  }

  /** Nitro ignition: a rising roar and a punch. */
  nitroBurst() {
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const src = this.noiseBurst(this.white);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(3200, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(AUDIO.nitroBurstGain, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(bp).connect(g).connect(this.nitroBus);
    this.finish(src, t + 0.95, [bp, g]);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.35);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.35 * AUDIO.nitroBurstGain, t + 0.05);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(lp).connect(og).connect(this.nitroBus);
    osc.start(t);
    this.finish(osc, t + 0.75, [lp, og]);
  }
}
