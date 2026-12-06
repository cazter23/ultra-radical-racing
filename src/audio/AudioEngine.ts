// The Web Audio graph. Browser-only. The numbers that shape the sound (pitch, gain, filter and
// crossfade curves) live in audioCurves.ts and engineMix.ts so tests can pin them.
//
// The engine is recorded loops (decision 0007): one looping AudioBufferSourceNode per loop, all
// running, crossfaded and pitched by rpm. Until they are decoded, or if loading fails, a plain synth
// placeholder plays instead. Everything else is synthesised (decision 0006). Persistent layers are
// built once and only have their params nudged each frame. One-shots (whoosh, crunch, nitro burst)
// make short-lived nodes per event.
import { AUDIO } from './audioConfig';
import {
  engineGain,
  enginePitchHz,
  screechFilterHz,
  screechGain,
  windFilterHz,
  windGain,
} from './audioCurves';
import { crossfadeWeights, loadWeights, playbackRate, type RateResult } from './engineMix';
import {
  ENGINE_SAMPLE_DIR,
  ENGINE_SAMPLE_STATE,
  ENGINE_SAMPLES_OFF,
  ENGINE_SAMPLES_ON,
  type EngineSample,
} from './engineSamples';

/** One set of loops (on-load or off-load): a running source and a gain per loop. */
interface SampleSet {
  rpms: number[];
  srcs: AudioBufferSourceNode[];
  gains: GainNode[];
  weights: number[];
}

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

  // Synth placeholder engine: a saw + a triangle sub -> drive -> fixed lowpass.
  private saw: OscillatorNode;
  private sub: OscillatorNode;
  private preDrive: GainNode;
  private synthFilter: BiquadFilterNode;
  private synthOut: GainNode;

  // Sampled engine: built once the loops are decoded.
  private sampleOut: GainNode;
  private onSet: SampleSet | null = null;
  private offSet: SampleSet | null = null;
  private readonly rateTmp: RateResult = { rate: 1, clamped: false };
  private readonly loadTmp = { on: 1, off: 0 };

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

    // --- Engine: synth placeholder ------------------------------------------
    this.saw = ctx.createOscillator();
    this.saw.type = 'sawtooth';
    this.sub = ctx.createOscillator();
    this.sub.type = 'triangle';
    const gSaw = ctx.createGain();
    gSaw.gain.value = 0.6;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.55;
    this.preDrive = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    this.synthFilter = ctx.createBiquadFilter();
    this.synthFilter.type = 'lowpass';
    this.synthFilter.Q.value = 0.7;
    this.synthOut = ctx.createGain();
    this.synthOut.gain.value = 0;
    this.saw.connect(gSaw).connect(this.preDrive);
    this.sub.connect(gSub).connect(this.preDrive);
    this.preDrive.connect(shaper).connect(this.synthFilter).connect(this.synthOut).connect(this.master);
    this.saw.start();
    this.sub.start();

    // --- Engine: recorded loops (wired up once decoded) ------------------------
    this.sampleOut = ctx.createGain();
    this.sampleOut.gain.value = 0;
    this.sampleOut.connect(this.master);
    void this.loadSamples();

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

  /** Fetch and decode every loop, then start them all. On any failure, stay on the synth. */
  private async loadSamples() {
    ENGINE_SAMPLE_STATE.status = 'loading';
    const decode = async (s: EngineSample) => {
      const url = new URL(ENGINE_SAMPLE_DIR + s.file, document.baseURI);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url.pathname}: HTTP ${res.status}`);
      return this.ctx.decodeAudioData(await res.arrayBuffer());
    };
    try {
      const [on, off] = await Promise.all([
        Promise.all(ENGINE_SAMPLES_ON.map(decode)),
        Promise.all(ENGINE_SAMPLES_OFF.map(decode)),
      ]);
      this.onSet = this.buildSet(ENGINE_SAMPLES_ON, on);
      this.offSet = this.buildSet(ENGINE_SAMPLES_OFF, off);
      ENGINE_SAMPLE_STATE.status = 'ready';
    } catch (err) {
      ENGINE_SAMPLE_STATE.status = 'failed';
      console.warn('Engine samples failed to load; using the synth engine instead.', err);
    }
  }

  private buildSet(samples: readonly EngineSample[], buffers: AudioBuffer[]): SampleSet {
    const set: SampleSet = { rpms: samples.map((s) => s.rpm), srcs: [], gains: [], weights: samples.map(() => 0) };
    buffers.forEach((buffer) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.sampleOut);
      src.start(0, Math.random() * buffer.duration); // random phase, so the loops don't line up
      set.srcs.push(src);
      set.gains.push(g);
    });
    return set;
  }

  /** Crossfade one set by rpm and pitch each loop to it; `level` scales the whole set. */
  private updateSet(set: SampleSet, rpm: number, level: number) {
    crossfadeWeights(rpm, set.rpms, AUDIO.sampleCrossfade, set.weights);
    for (let i = 0; i < set.srcs.length; i++) {
      playbackRate(rpm, set.rpms[i], AUDIO.sampleMaxPitchUp, AUDIO.sampleMaxPitchDown, this.rateTmp);
      this.set(set.srcs[i].playbackRate, this.rateTmp.rate, 0.015);
      this.set(set.gains[i].gain, set.weights[i] * level, 0.02);
    }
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

    // Engine: the recorded loops when loaded and selected (E), else the synth placeholder.
    const useSamples = AUDIO.engineSamples && this.onSet !== null && this.offSet !== null;
    const engineLevel = f.engineDip * AUDIO.engine;
    if (useSamples) {
      const load = loadWeights(f.throttle, this.loadTmp);
      this.updateSet(this.onSet!, f.rpm, load.on);
      this.updateSet(this.offSet!, f.rpm, load.off * AUDIO.sampleOffLoadGain);
    }
    this.set(this.sampleOut.gain, useSamples ? engineLevel * AUDIO.sampleLevel : 0, 0.02);

    const hz = enginePitchHz(f.rpm);
    this.set(this.saw.frequency, hz, 0.02);
    this.set(this.sub.frequency, hz * 0.5, 0.02);
    this.set(this.preDrive.gain, AUDIO.engineDrive, 0.1);
    this.set(this.synthFilter.frequency, AUDIO.synthFilterHz, 0.1);
    this.set(this.synthOut.gain, useSamples ? 0 : engineGain(f.rpm, f.throttle) * engineLevel * 0.4, 0.02);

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
