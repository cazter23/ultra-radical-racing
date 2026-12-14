import { AUDIO } from './audioConfig';

export type UiCue =
  | 'move'
  | 'confirm'
  | 'back'
  | 'step'
  | 'bayEnter'
  | 'bayExit'
  | 'pause'
  | 'resume'
  | 'resultsWin'
  | 'resultsPodium'
  | 'resultsFinish'
  | 'payout'
  | 'record'
  | 'loadStart'
  | 'loadStage'
  | 'loadReady';

/** Maps a normalized `[0, 1]` option ratio to a musical F-minor fifth (`Bb4` → `F5`). Node-safe. */
export function stepPitch(ratio: number): number {
  const t = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0.5;
  return 466.16 * Math.pow(2, t * (7 / 12));
}

/** Maps a finishing position (`1..N`) to its post-race results sting cue. Node-safe. */
export function resultsTier(position: number): 'resultsWin' | 'resultsPodium' | 'resultsFinish' {
  if (position <= 1) return 'resultsWin';
  if (position <= 3) return 'resultsPodium';
  return 'resultsFinish';
}

interface FoleyClip {
  buffer: AudioBuffer;
  offset: number;
}

/** Finds the first active transient in an AudioBuffer so hardware clicks start with zero dead air. */
function findAttackOffset(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-4) return 0;
  const thresh = peak * 0.16;
  for (let i = 0; i < data.length; i++) {
    if (Math.abs(data[i]) >= thresh) return Math.max(0, i / rate - 0.006);
  }
  return 0;
}

/**
 * Shell-lifetime UI SFX engine for Menu navigation, Bay 07 transitions, Pause/Resume,
 * and Post-Race Results/Payout/Record cues.
 *
 * Combines verified CC0 JDM/hardware switchgear foley (`dial`, `toggle`, `shutter`, `bay`),
 * URR's recorded `turbo.wav`, and punchy F-minor 808 sub / detuned synth-chord + FM-glass stings
 * through a soft limiter and 0.30 s room impulse. Runs on its own lazy AudioContext so Pause
 * and Results cues play cleanly while the race AudioContext is suspended.
 */
export class UiSfx {
  private ctx?: AudioContext;
  private output?: GainNode;
  private bus?: DynamicsCompressorNode;
  private reverb?: GainNode;
  private dial?: FoleyClip;
  private toggle?: FoleyClip;
  private shutter?: FoleyClip;
  private bay?: FoleyClip;
  private turbo?: AudioBuffer;
  private lastMoveAt = -1;
  private disposed = false;
  private readonly cancel = new AbortController();

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.mix(), { signal: this.cancel.signal });
    }
  }

  private ensureContext(): AudioContext | undefined {
    if (this.disposed || AUDIO.muted || (typeof document !== 'undefined' && document.hidden)) return undefined;
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return undefined;
      try {
        const c = new AudioContext();
        const out = c.createGain();
        out.gain.value = AUDIO.muted ? 0 : AUDIO.master;
        out.connect(c.destination);

        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -8;
        comp.knee.value = 10;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;
        comp.connect(out);

        // Subtle 0.30 s damped studio room impulse for midnight-tuner space.
        const rate = c.sampleRate;
        const irLen = Math.floor(rate * 0.3);
        const ir = c.createBuffer(2, irLen, rate);
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < irLen; i++) {
            const decay = Math.exp(-i / (rate * 0.085));
            lp = lp * 0.68 + (Math.random() * 2 - 1) * 0.32;
            d[i] = lp * decay;
          }
        }
        const conv = c.createConvolver();
        conv.buffer = ir;
        const rev = c.createGain();
        rev.gain.value = 0.24;
        rev.connect(conv).connect(comp);

        this.ctx = c;
        this.output = out;
        this.bus = comp;
        this.reverb = rev;
        this.loadClips(c);
      } catch {
        return undefined;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private loadClips(c: AudioContext) {
    const signal = this.cancel.signal;
    const load = async (rel: string) => {
      const res = await fetch(new URL(rel, document.baseURI), { signal });
      if (!res.ok) throw new Error(rel + ': ' + res.status);
      return c.decodeAudioData(await res.arrayBuffer());
    };
    const ok = () => !signal.aborted && !this.disposed;
    void load('audio/ui/dial.mp3').then(b => { if (ok()) this.dial = { buffer: b, offset: findAttackOffset(b) }; }).catch(() => {});
    void load('audio/ui/toggle.mp3').then(b => { if (ok()) this.toggle = { buffer: b, offset: findAttackOffset(b) }; }).catch(() => {});
    void load('audio/ui/shutter.mp3').then(b => { if (ok()) this.shutter = { buffer: b, offset: findAttackOffset(b) }; }).catch(() => {});
    void load('audio/ui/bay.mp3').then(b => { if (ok()) this.bay = { buffer: b, offset: findAttackOffset(b) }; }).catch(() => {});
    void load('audio/road/turbo.wav').then(b => { if (ok()) this.turbo = b; }).catch(() => {});
  }

  wake() {
    if (this.disposed || AUDIO.muted || (typeof document !== 'undefined' && document.hidden)) return;
    if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return;
    }
    this.ensureContext();
  }

  mix() {
    if (!this.ctx || !this.output) return;
    const silent = AUDIO.muted || (typeof document !== 'undefined' && document.hidden);
    this.output.gain.setTargetAtTime(silent ? 0 : AUDIO.master, this.ctx.currentTime, 0.02);
  }

  /** Plays a trimmed, enveloped slice of a decoded foley buffer. */
  private clip(
    buffer: AudioBuffer,
    level: number,
    rate: number,
    offset: number,
    duration: number,
    delay = 0,
    filter?: { type: BiquadFilterType; hz: number },
    fadeOut = 0.02,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || level <= 0) return;
    const t = ctx.currentTime + delay;
    const safeOffset = Math.min(offset, Math.max(0, buffer.duration - 0.02));
    const avail = Math.max(0.02, buffer.duration - safeOffset);
    const dur = Math.min(duration, avail / Math.max(0.25, rate));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, t);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + Math.min(0.004, dur * 0.25));
    const relStart = Math.max(t + 0.004, t + dur - fadeOut);
    amp.gain.setValueAtTime(level, relStart);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const nodes: AudioNode[] = [amp];
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type;
      f.frequency.setValueAtTime(filter.hz, t);
      src.connect(f).connect(amp).connect(this.bus);
      nodes.push(f);
    } else {
      src.connect(amp).connect(this.bus);
    }

    src.onended = () => {
      try { src.disconnect(); } catch { /* ignore */ }
      for (const n of nodes) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    src.start(t, safeOffset, dur * Math.max(0.25, rate) + 0.02);
    src.stop(t + dur + 0.02);
  }

  /** Deep 808-style pitch-dropping sub bass hit matching URR's F-minor OST. */
  private sub808(startHz: number, endHz: number, level: number, duration: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || level <= 0) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const amp = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, endHz), t + Math.min(0.11, duration * 0.4));

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, t);
    lp.frequency.exponentialRampToValueAtTime(95, t + duration);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(lp).connect(amp).connect(this.bus);
    osc.onended = () => {
      for (const n of [osc, lp, amp]) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Warm detuned analog synth-chord voice with sweeping lowpass filter. */
  private synthVoice(hz: number, level: number, duration: number, filterStart: number, filterEnd: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || !this.reverb || level <= 0) return;
    const t = ctx.currentTime + delay;
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const amp = ctx.createGain();

    a.type = 'sawtooth';
    b.type = 'sawtooth';
    a.frequency.setValueAtTime(hz * 0.996, t);
    b.frequency.setValueAtTime(hz * 1.004, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.4, t);
    lp.frequency.setValueAtTime(filterStart, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, filterEnd), t + duration);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    a.connect(lp);
    b.connect(lp);
    lp.connect(amp);
    amp.connect(this.bus);
    amp.connect(this.reverb);

    a.onended = () => {
      try { b.stop(); } catch { /* ignore */ }
      for (const n of [a, b, lp, amp]) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    a.start(t);
    b.start(t);
    a.stop(t + duration + 0.02);
    b.stop(t + duration + 0.02);
  }

  /** 2-op FM-glass harmonic accent routed through the studio room impulse. */
  private fmGlass(
    carrierHz: number,
    modRatio: number,
    modIndex: number,
    level: number,
    duration: number,
    delay = 0,
    pitchEndHz?: number,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || !this.reverb || level <= 0) return;
    const t = ctx.currentTime + delay;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const amp = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(carrierHz, t);
    if (pitchEndHz !== undefined) {
      carrier.frequency.exponentialRampToValueAtTime(Math.max(40, pitchEndHz), t + duration);
    }
    mod.type = 'sine';
    mod.frequency.setValueAtTime(carrierHz * modRatio, t);
    if (pitchEndHz !== undefined) {
      mod.frequency.exponentialRampToValueAtTime(Math.max(40, pitchEndHz * modRatio), t + duration);
    }

    modGain.gain.setValueAtTime(carrierHz * modIndex, t);
    modGain.gain.exponentialRampToValueAtTime(0.5, t + duration * 0.6);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + Math.min(0.005, duration * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    mod.connect(modGain).connect(carrier.frequency);
    carrier.connect(amp);
    amp.connect(this.bus);
    amp.connect(this.reverb);

    carrier.onended = () => {
      try { mod.stop(); } catch { /* ignore */ }
      for (const n of [carrier, mod, modGain, amp]) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    mod.start(t);
    carrier.start(t);
    mod.stop(t + duration + 0.02);
    carrier.stop(t + duration + 0.02);
  }

  play(cue: UiCue, ratio?: number) {
    const v = AUDIO.effects * 1.25;
    if (this.disposed || v <= 0 || AUDIO.master <= 0 || AUDIO.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (cue === 'move') {
      const now = ctx.currentTime;
      if (this.lastMoveAt >= 0 && now - this.lastMoveAt < 0.035) return;
      this.lastMoveAt = now;
      if (this.dial) {
        this.clip(this.dial.buffer, 0.36 * v, 1.05 + Math.random() * 0.08, this.dial.offset, 0.055, 0, { type: 'highpass', hz: 400 }, 0.014);
      } else {
        this.fmGlass(980, 2.5, 0.9, 0.08 * v, 0.03, 0);
      }
      return;
    }

    if (cue === 'step') {
      const hz = stepPitch(ratio ?? 0.5);
      const rate = 0.88 + (hz - 466.16) / (698.46 - 466.16) * 0.58;
      if (this.dial) {
        this.clip(this.dial.buffer, 0.44 * v, rate, this.dial.offset, 0.07, 0, undefined, 0.016);
      }
      this.fmGlass(hz, 2.0, 0.95, 0.095 * v, 0.07, 0);
      return;
    }

    if (cue === 'confirm') {
      if (this.toggle) {
        this.clip(this.toggle.buffer, 0.48 * v, 1.04, this.toggle.offset, 0.14, 0, undefined, 0.025);
      }
      this.fmGlass(698.46, 2.0, 1.15, 0.12 * v, 0.13, 0.005);
      this.fmGlass(1046.5, 2.0, 0.9, 0.085 * v, 0.15, 0.02);
      return;
    }

    if (cue === 'back') {
      if (this.toggle) {
        this.clip(this.toggle.buffer, 0.42 * v, 0.78, this.toggle.offset, 0.14, 0, { type: 'lowpass', hz: 2200 }, 0.03);
      }
      this.fmGlass(622.25, 1.5, 0.9, 0.1 * v, 0.11, 0.005, 466.16);
      return;
    }

    if (cue === 'bayEnter') {
      if (this.bay) {
        this.clip(this.bay.buffer, 0.48 * v, 0.96, this.bay.offset, 0.52, 0, { type: 'lowpass', hz: 3200 }, 0.12);
      }
      this.sub808(116.54, 58.27, 0.24 * v, 0.3, 0.01);
      this.fmGlass(261.63, 1.5, 0.85, 0.085 * v, 0.24, 0.03);
      return;
    }

    if (cue === 'bayExit') {
      if (this.bay) {
        this.clip(this.bay.buffer, 0.42 * v, 1.24, this.bay.offset, 0.4, 0, { type: 'highpass', hz: 450 }, 0.1);
      }
      if (this.toggle) {
        this.clip(this.toggle.buffer, 0.3 * v, 1.15, this.toggle.offset, 0.11, 0.02, undefined, 0.02);
      }
      this.fmGlass(349.23, 2.0, 0.85, 0.085 * v, 0.2, 0.02);
      return;
    }

    if (cue === 'pause') {
      if (this.shutter) {
        this.clip(this.shutter.buffer, 0.52 * v, 0.96, this.shutter.offset, 0.18, 0, undefined, 0.03);
      }
      this.sub808(174.61, 65.41, 0.22 * v, 0.2, 0.01);
      this.fmGlass(622.25, 2.0, 1.0, 0.12 * v, 0.16, 0.01, 349.23);
      return;
    }

    if (cue === 'resume') {
      if (this.shutter) {
        this.clip(this.shutter.buffer, 0.48 * v, 1.18, this.shutter.offset, 0.16, 0, undefined, 0.025);
      }
      if (this.turbo) {
        this.clip(this.turbo, 0.28 * v, 1.38, 0.02, 0.22, 0.015, { type: 'highpass', hz: 600 }, 0.06);
      }
      this.fmGlass(523.25, 2.0, 1.0, 0.11 * v, 0.12, 0.01);
      this.fmGlass(1046.5, 2.0, 1.0, 0.11 * v, 0.16, 0.045);
      return;
    }

    if (cue === 'resultsWin') {
      // Punchy 808 drop + warm detuned Ab-maj9/Fm9 synth stab + glossy highlight.
      this.sub808(116.54, 43.65, 0.36 * v, 0.78, 0);
      [261.63, 311.13, 392.0, 415.3, 523.25].forEach((hz, i) => {
        this.synthVoice(hz, 0.14 * v, 0.75, 3800, 850, i * 0.028);
      });
      this.fmGlass(1046.5, 2.0, 1.25, 0.14 * v, 0.58, 0.06);
      this.fmGlass(1396.91, 2.0, 1.25, 0.12 * v, 0.65, 0.12);
      return;
    }

    if (cue === 'resultsPodium') {
      // Warm 808 drop + Fm9 synth stab.
      this.sub808(110.0, 43.65, 0.3 * v, 0.62, 0);
      [233.08, 261.63, 311.13, 415.3].forEach((hz, i) => {
        this.synthVoice(hz, 0.13 * v, 0.62, 2900, 720, i * 0.032);
      });
      this.fmGlass(830.61, 2.0, 1.15, 0.12 * v, 0.5, 0.07);
      return;
    }

    if (cue === 'resultsFinish') {
      // Cool dark F-minor resolve.
      this.sub808(98.0, 55.0, 0.24 * v, 0.48, 0);
      [174.61, 261.63, 311.13].forEach((hz, i) => {
        this.synthVoice(hz, 0.12 * v, 0.52, 1900, 520, i * 0.035);
      });
      return;
    }

    if (cue === 'payout') {
      // Rapid rotary counter ticks settling into a crisp switch lock + sub-pop + glass triad.
      if (this.dial) {
        for (let i = 0; i < 4; i++) {
          this.clip(this.dial.buffer, 0.32 * v, 1.12 + i * 0.14, this.dial.offset, 0.045, i * 0.032, { type: 'highpass', hz: 500 }, 0.01);
        }
      }
      if (this.toggle) {
        this.clip(this.toggle.buffer, 0.44 * v, 1.12, this.toggle.offset, 0.12, 0.125, undefined, 0.02);
      }
      this.sub808(130.81, 65.41, 0.22 * v, 0.24, 0.125);
      [830.61, 1046.5, 1396.91].forEach((hz, i) => {
        this.fmGlass(hz, 3.0, 1.15, 0.13 * v, 0.3, 0.125 + i * 0.04);
      });
      return;
    }

    if (cue === 'loadStart') {
      // Poster drop: pneumatic seal + clear midrange-present rising F-minor power-up swell.
      if (this.bay) {
        this.clip(this.bay.buffer, 0.55 * v, 1.05, this.bay.offset, 0.65, 0.03, { type: 'lowpass', hz: 3600 }, 0.14);
      }
      this.sub808(116.54, 58.27, 0.34 * v, 0.75, 0.04);
      this.synthVoice(174.61, 0.22 * v, 1.05, 420, 2400, 0.04);
      this.synthVoice(261.63, 0.18 * v, 1.05, 520, 2800, 0.06);
      this.synthVoice(349.23, 0.14 * v, 1.0, 600, 3200, 0.08);
      return;
    }

    if (cue === 'loadStage') {
      // Rising telemetry lock-in tick as each track-prep stage completes.
      const hz = stepPitch(ratio ?? 0.5);
      const rate = 1.0 + (hz - 466.16) / (698.46 - 466.16) * 0.55;
      if (this.dial) {
        this.clip(this.dial.buffer, 0.58 * v, rate, this.dial.offset, 0.08, 0, undefined, 0.015);
      }
      if (this.toggle) {
        this.clip(this.toggle.buffer, 0.45 * v, rate, this.toggle.offset, 0.1, 0.01, undefined, 0.02);
      }
      this.fmGlass(hz * 1.5, 2.0, 1.2, 0.22 * v, 0.15, 0.006);
      return;
    }

    if (cue === 'loadReady') {
      // Grid ready / poster reveal: unmistakable shutter slam + turbo spool + 808 hit + F-minor stab.
      if (this.shutter) {
        this.clip(this.shutter.buffer, 0.65 * v, 1.12, this.shutter.offset, 0.2, 0, undefined, 0.03);
      }
      if (this.turbo) {
        this.clip(this.turbo, 0.65 * v, 1.25, 0.02, 0.5, 0.01, undefined, 0.12);
      }
      this.sub808(130.81, 55.0, 0.45 * v, 0.55, 0);
      this.fmGlass(698.46, 2.0, 1.25, 0.24 * v, 0.3, 0.01);
      this.fmGlass(1046.5, 2.0, 1.15, 0.22 * v, 0.34, 0.04);
      this.fmGlass(1396.91, 2.0, 1.1, 0.18 * v, 0.38, 0.075);
      return;
    }

    // 'record' — shutter snap + bright stacked synth/glass shimmer arpeggio.
    if (this.shutter) {
      this.clip(this.shutter.buffer, 0.42 * v, 1.24, this.shutter.offset, 0.15, 0, undefined, 0.025);
    }
    [698.46, 830.61, 1046.5, 1396.91, 1567.98].forEach((hz, i) => {
      this.fmGlass(hz, 2.5, 1.35, (0.14 - i * 0.01) * v, 0.46, 0.02 + i * 0.045);
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel.abort();
    if (this.ctx) void this.ctx.close().catch(() => {});
    this.ctx = undefined;
  }
}
