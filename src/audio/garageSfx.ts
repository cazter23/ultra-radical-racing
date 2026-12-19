import { AUDIO } from './audioConfig';
import { voiceFor } from './roadSounds';

export type GarageCue =
  | 'paint'
  | 'wrench'
  | 'neon'
  | 'tune'
  | 'buyPart'
  | 'buyCar'
  | 'selectCar'
  | 'blip'
  | 'reject'
  | 'revert';

/** Maps a Garage customization slot key to its tactile SFX category. Node-safe. */
export function garageCueForSlot(slotKey: string): 'paint' | 'wrench' | 'neon' | 'tune' {
  if (slotKey === 'paint' || slotKey === 'finish' || slotKey === 'livery' || slotKey === 'liveryAccent') {
    return 'paint';
  }
  if (slotKey === 'headlights' || slotKey === 'underglow') {
    return 'neon';
  }
  if (slotKey === 'engine' || slotKey === 'turbo' || slotKey === 'tyres' || slotKey === 'drift') {
    return 'tune';
  }
  return 'wrench';
}

interface FoleyClip {
  buffer: AudioBuffer;
  offset: number;
}

type ClipKey = 'paint' | 'wrench' | 'tune' | 'car';

/** Finds the first (or last, for door close) active transient in an AudioBuffer so clips start with zero dead air. */
function findAttackOffset(buffer: AudioBuffer, pick: 'first' | 'last', tailPad = 0.08): number {
  const data = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-4) return 0;
  const thresh = peak * (pick === 'last' ? 0.35 : 0.18);
  if (pick === 'first') {
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) >= thresh) return Math.max(0, i / rate - 0.01);
    }
    return 0;
  }
  for (let i = data.length - 1; i >= 0; i--) {
    if (Math.abs(data[i]) >= thresh) {
      // Step back to catch the onset of the final slam rather than the tail.
      let onset = i;
      const windowEnd = Math.max(0, i - Math.floor(rate * 0.25));
      while (onset > windowEnd && Math.abs(data[onset]) >= peak * 0.08) onset--;
      return Math.max(0, Math.min(Math.max(0, buffer.duration - tailPad), onset / rate - 0.015));
    }
  }
  return 0;
}

/**
 * Bay 07 Garage & customization SFX: combines verified CC0 workshop foley (`paint`, `wrench`, `door`),
 * URR's recorded car WAVs (`shift`, `turbo`, `start`, `impact`, `on_low`), and 2-op FM-glass chimes
 * routed through a subtle concrete-bay room impulse.
 */
export class GarageSfx {
  private readonly reverb: GainNode;
  private readonly active = new Map<ClipKey, { src: AudioBufferSourceNode; gain: GainNode }>();
  private paint?: FoleyClip;
  private wrench?: FoleyClip;
  private door?: FoleyClip;
  private shift?: AudioBuffer;
  private turbo?: AudioBuffer;
  private start?: AudioBuffer;
  private impact?: AudioBuffer;
  private rev?: AudioBuffer;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, signal?: AbortSignal) {
    // Subtle Bay 07 concrete-bay room impulse (~0.42s).
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 0.42);
    const ir = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const decay = Math.exp(-i / (rate * 0.11));
        lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28;
        d[i] = lp * decay;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.reverb = ctx.createGain();
    this.reverb.gain.value = 0.24;
    this.reverb.connect(conv).connect(out);

    const load = async (rel: string) => {
      const res = await fetch(new URL(rel, document.baseURI), { signal });
      if (!res.ok) throw new Error(rel + ': ' + res.status);
      return ctx.decodeAudioData(await res.arrayBuffer());
    };
    const abortOk = () => signal?.aborted;

    void load('audio/garage/paint.mp3').then(b => { if (!abortOk()) this.paint = { buffer: b, offset: findAttackOffset(b, 'first') }; }).catch(() => {});
    void load('audio/garage/wrench.mp3').then(b => { if (!abortOk()) this.wrench = { buffer: b, offset: findAttackOffset(b, 'first') }; }).catch(() => {});
    void load('audio/garage/door.mp3').then(b => { if (!abortOk()) this.door = { buffer: b, offset: findAttackOffset(b, 'last', 0.4) }; }).catch(() => {});
    void load('audio/road/shift.wav').then(b => { if (!abortOk()) this.shift = b; }).catch(() => {});
    void load('audio/road/turbo.wav').then(b => { if (!abortOk()) this.turbo = b; }).catch(() => {});
    void load('audio/road/start.wav').then(b => { if (!abortOk()) this.start = b; }).catch(() => {});
    void load('audio/road/impact.wav').then(b => { if (!abortOk()) this.impact = b; }).catch(() => {});
    void load('audio/engine/on_low.wav').then(b => { if (!abortOk()) this.rev = b; }).catch(() => {});
  }

  private clip(
    buffer: AudioBuffer,
    level: number,
    rate: number,
    offset: number,
    duration: number,
    fadeIn = 0.006,
    fadeOut = 0.04,
    key?: ClipKey,
    delay = 0,
    filterHz?: number,
  ) {
    if (level <= 0) return null;
    if (key) {
      const prev = this.active.get(key);
      if (prev) {
        try {
          prev.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
          prev.src.stop(this.ctx.currentTime + 0.05);
        } catch { /* ignore */ }
        this.active.delete(key);
      }
    }
    const t = this.ctx.currentTime + delay;
    const avail = Math.max(0.03, buffer.duration - Math.min(offset, buffer.duration - 0.03));
    const dur = Math.min(duration, avail * rate);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate, t);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + Math.min(fadeIn, dur * 0.3));
    const releaseStart = Math.max(t + fadeIn, t + dur - fadeOut);
    amp.gain.setValueAtTime(level, releaseStart);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const nodes: AudioNode[] = [amp];
    if (filterHz !== undefined) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(filterHz, t);
      src.connect(lp).connect(amp).connect(this.out);
      nodes.push(lp);
    } else {
      src.connect(amp).connect(this.out);
    }

    const entry = { src, gain: amp };
    if (key) this.active.set(key, entry);
    src.onended = () => {
      if (key && this.active.get(key) === entry) this.active.delete(key);
      try { src.disconnect(); } catch { /* ignore */ }
      for (const n of nodes) {
        try { n.disconnect(); } catch { /* ignore */ }
      }
    };
    src.start(t, Math.min(offset, Math.max(0, buffer.duration - 0.03)), dur / Math.max(0.25, rate) + 0.02);
    src.stop(t + dur + 0.02);
    return src;
  }

  /** Sleek 2-op FM bell/glass voice routed through the Bay 07 room convolver. */
  private fmGlass(carrierHz: number, modRatio: number, modIndex: number, level: number, duration: number, delay = 0) {
    if (level <= 0) return;
    const t = this.ctx.currentTime + delay;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const amp = this.ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(carrierHz, t);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(carrierHz * modRatio, t);
    modGain.gain.setValueAtTime(carrierHz * modIndex, t);
    modGain.gain.exponentialRampToValueAtTime(0.5, t + duration * 0.65);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    mod.connect(modGain).connect(carrier.frequency);
    carrier.connect(amp);
    amp.connect(this.out);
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

  play(cue: GarageCue, carId?: string) {
    const v = AUDIO.effects;
    if (v <= 0) return;
    const pitch = voiceFor(carId ?? 'shinkai-rs').pitch;

    if (cue === 'paint') {
      if (this.paint) {
        this.clip(this.paint.buffer, 0.42 * v, 0.96 + Math.random() * 0.08, this.paint.offset, 0.28, 0.01, 0.06, 'paint');
      }
      return;
    }

    if (cue === 'wrench') {
      if (this.wrench) {
        this.clip(this.wrench.buffer, 0.48 * v, 0.95 + Math.random() * 0.12, this.wrench.offset, 0.34, 0.005, 0.05, 'wrench');
      }
      if (this.shift) {
        this.clip(this.shift, 0.16 * v, 1.65, 0.01, 0.12, 0.004, 0.03);
      }
      return;
    }

    if (cue === 'tune') {
      if (this.turbo) {
        this.clip(this.turbo, 0.42 * v, 1.45 + Math.random() * 0.15, 0.02, 0.38, 0.008, 0.08, 'tune');
      }
      if (this.shift) {
        this.clip(this.shift, 0.22 * v, 1.35, 0.01, 0.14, 0.004, 0.03);
      }
      if (this.rev) {
        this.clip(this.rev, 0.2 * v, 1.15, 0.1, 0.22, 0.015, 0.08);
      }
      return;
    }

    if (cue === 'blip' && this.rev) {
      const src = this.clip(this.rev, 0.25 * v, pitch, 0.05, 0.36, 0.015, 0.1, 'car');
      src?.playbackRate.linearRampToValueAtTime(pitch * 1.42, this.ctx.currentTime + 0.15);
      src?.playbackRate.linearRampToValueAtTime(pitch * 0.92, this.ctx.currentTime + 0.35);
      return;
    }
    if (cue === 'selectCar' || cue === 'blip') {
      if (this.door) {
        this.clip(this.door.buffer, 0.36 * v, 0.92 + 0.14 * pitch, this.door.offset, 0.42, 0.006, 0.07, 'car');
      } else if (this.impact) {
        this.clip(this.impact, 0.2 * v, 0.72, 0.01, 0.2, 0.005, 0.06, 'car', 0, 900);
      }
      return;
    }

    if (cue === 'buyCar') {
      if (this.start) {
        this.clip(this.start, 0.38 * v, 1.15 * pitch, 0.04, 0.55, 0.01, 0.12);
      }
      if (this.rev) {
        const src = this.clip(this.rev, 0.34 * v, 0.85 * pitch, 0.05, 0.42, 0.02, 0.12, 'car', 0.05);
        if (src) {
          const t = this.ctx.currentTime + 0.05;
          src.playbackRate.linearRampToValueAtTime(1.45 * pitch, t + 0.18);
          src.playbackRate.linearRampToValueAtTime(0.9 * pitch, t + 0.4);
        }
      }
      [698.46, 830.61, 1046.5, 1396.91].forEach((hz, i) => {
        this.fmGlass(hz, 2.0, 1.3, 0.095 * v, 0.42, i * 0.055);
      });
      return;
    }

    if (cue === 'buyPart') {
      if (this.shift) {
        this.clip(this.shift, 0.26 * v, 1.5, 0.01, 0.14, 0.004, 0.04);
      }
      [698.46, 830.61, 1046.5].forEach((hz, i) => {
        this.fmGlass(hz, 2.0, 1.2, 0.09 * v, 0.32, i * 0.055);
      });
      return;
    }

    if (cue === 'neon') {
      if (this.shift) {
        this.clip(this.shift, 0.12 * v, 2.2, 0.01, 0.08, 0.003, 0.02);
      }
      this.fmGlass(640, 2.0, 1.4, 0.09 * v, 0.24, 0.01);
      return;
    }

    if (cue === 'reject') {
      if (this.impact) {
        this.clip(this.impact, 0.18 * v, 0.55, 0.01, 0.11, 0.004, 0.04, undefined, 0, 520);
        this.clip(this.impact, 0.16 * v, 0.5, 0.01, 0.11, 0.004, 0.04, undefined, 0.09, 480);
      } else {
        this.fmGlass(170, 1.5, 0.8, 0.08 * v, 0.08, 0);
        this.fmGlass(150, 1.5, 0.8, 0.08 * v, 0.08, 0.09);
      }
      return;
    }

    if (this.shift) {
      this.clip(this.shift, 0.2 * v, 0.9, 0.01, 0.12, 0.004, 0.04);
    }
    this.fmGlass(440, 2.0, 0.9, 0.07 * v, 0.15, 0);
  }
}
