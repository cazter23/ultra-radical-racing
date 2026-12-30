// Browser-only Web Audio localized landmark ambience & indoor/outdoor crossfade controller.
// Owned by RaceStage (created once per race, reset on restart, cleanly disposed on race exit).
// Keeps every landmark subtle so engine, tyres, shifts and rivals remain primary in the mix.
import type { Car } from '../car/Car';
import type { World } from '../game/world';
import { RENDER } from '../render/renderConfig';
import { resolvedCityDecorator } from '../track/route';
import { AUDIO } from './audioConfig';
import {
  ALL_BED_KINDS,
  computeEnclosure,
  createLandmarkMixState,
  evaluateLandmarkMix,
  landmarksForCircuit,
  requiredBedKinds,
  type AccentKind,
  type BedKind,
  type LandmarkAudioSource,
  type ListenerPose,
} from './landmarkAudioPlan';
import { recording } from './roadSounds';

interface BedChain {
  readonly kind: BedKind;
  readonly filter: BiquadFilterNode;
  readonly pan: StereoPannerNode;
  readonly gain: GainNode;
  readonly outdoorSend: GainNode;
  readonly indoorSend: GainNode;
  readonly sources: AudioScheduledSourceNode[];
  readonly extraNodes: AudioNode[];
  rainRecordedGain?: GainNode;
  rainFallbackGain?: GainNode;
}

function follow(param: AudioParam, value: number, t: number, lag = 0.08) {
  param.setTargetAtTime(value, t, lag);
}

/**
 * Quiet localized landmark ambience for all 8 circuits + smooth indoor/outdoor crossfade.
 * Allocates zero Web Audio nodes per frame for persistent beds; one-shot accents self-disconnect.
 */
export class LandmarkAudio {
  private readonly cancel = new AbortController();
  private readonly sources: readonly LandmarkAudioSource[];
  private readonly decorator;
  private readonly outdoorBus: GainNode | null = null;
  private readonly outdoorFilter: BiquadFilterNode | null = null;
  private readonly indoorBus: GainNode | null = null;
  private readonly tunnelAirGain: GainNode | null = null;
  private readonly tunnelAirSrc: AudioBufferSourceNode | null = null;
  private readonly beds = new Map<BedKind, BedChain>();
  private readonly cooldowns = new Map<string, number>();
  private readonly listener: ListenerPose = { x: 0, y: 0, z: 0, heading: 0, speed: 0 };
  private readonly mix = createLandmarkMixState();
  private disposed = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly world: World<Car>,
    out: AudioNode,
    private readonly white: AudioBuffer,
    private readonly brown: AudioBuffer,
    private readonly pink: AudioBuffer,
  ) {
    this.decorator = 'definition' in world.track ? resolvedCityDecorator(world.track.definition) : undefined;
    this.sources = landmarksForCircuit(this.decorator);
    if (!this.sources.length) return;

    this.outdoorFilter = ctx.createBiquadFilter();
    this.outdoorFilter.type = 'lowpass';
    this.outdoorFilter.frequency.value = 8000;
    this.outdoorFilter.Q.value = 0.5;

    this.outdoorBus = ctx.createGain();
    this.outdoorBus.gain.value = 0;
    this.outdoorBus.connect(this.outdoorFilter).connect(out);

    this.indoorBus = ctx.createGain();
    this.indoorBus.gain.value = 0;
    this.indoorBus.connect(out);

    // Subtle enclosed tunnel/hall air-circulation floor routed to indoorBus
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 165;
    airFilter.Q.value = 1.2;
    this.tunnelAirGain = ctx.createGain();
    this.tunnelAirGain.gain.value = 0;
    this.tunnelAirSrc = this.loopNoise(brown);
    this.tunnelAirSrc.connect(airFilter).connect(this.tunnelAirGain).connect(this.indoorBus);

    for (const kind of requiredBedKinds(this.sources)) {
      this.beds.set(kind, this.buildBed(kind));
    }

    if (this.beds.has('rain')) {
      void recording(ctx, 'rain', this.cancel.signal)
        .then(buf => {
          if (this.disposed || this.cancel.signal.aborted) return;
          const chain = this.beds.get('rain');
          if (!chain || !chain.rainRecordedGain || !chain.rainFallbackGain) return;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.connect(chain.rainRecordedGain);
          src.start(0, Math.random() * buf.duration);
          chain.sources.push(src);
          const t = ctx.currentTime;
          follow(chain.rainRecordedGain.gain, 1.0, t, 0.25);
          follow(chain.rainFallbackGain.gain, 0.0, t, 0.25);
        })
        .catch(() => {}); // Keep procedural rain fallback seamlessly
    }
  }

  private loopNoise(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, Math.random() * Math.max(0.1, buffer.duration - 0.1));
    return src;
  }

  private buildBed(kind: BedKind): BedChain {
    const { ctx } = this;
    const filter = ctx.createBiquadFilter();
    const pan = ctx.createStereoPanner();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const outdoorSend = ctx.createGain();
    outdoorSend.gain.value = 1;
    const indoorSend = ctx.createGain();
    indoorSend.gain.value = 0;

    filter.connect(gain).connect(pan);
    pan.connect(outdoorSend).connect(this.outdoorBus!);
    pan.connect(indoorSend).connect(this.indoorBus!);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [];
    let rainRecordedGain: GainNode | undefined;
    let rainFallbackGain: GainNode | undefined;

    if (kind === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 2200;
      filter.Q.value = 0.55;
      rainRecordedGain = ctx.createGain();
      rainRecordedGain.gain.value = 0;
      rainRecordedGain.connect(filter);
      rainFallbackGain = ctx.createGain();
      rainFallbackGain.gain.value = 0.65;
      rainFallbackGain.connect(filter);
      const src = this.loopNoise(this.pink);
      src.connect(rainFallbackGain);
      sources.push(src);
      extraNodes.push(rainRecordedGain, rainFallbackGain);
    } else if (kind === 'crowd') {
      // Warm distant crowd murmur: pink noise shaped around speech formants
      filter.type = 'bandpass';
      filter.frequency.value = 720;
      filter.Q.value = 1.6;
      const src = this.loopNoise(this.pink);
      src.connect(filter);
      sources.push(src);
    } else if (kind === 'wind') {
      filter.type = 'bandpass';
      filter.frequency.value = 440;
      filter.Q.value = 1.1;
      const src = this.loopNoise(this.pink);
      src.connect(filter);
      sources.push(src);
    } else if (kind === 'water') {
      // Layered rushing waterfall/spillway roar: foam hiss (pink) + plunge rumble (brown)
      filter.type = 'lowpass';
      filter.frequency.value = 1900;
      filter.Q.value = 0.5;
      const foamGain = ctx.createGain();
      foamGain.gain.value = 0.62;
      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.72;
      const sPink = this.loopNoise(this.pink);
      const sBrown = this.loopNoise(this.brown);
      sPink.connect(foamGain).connect(filter);
      sBrown.connect(rumbleGain).connect(filter);
      sources.push(sPink, sBrown);
      extraNodes.push(foamGain, rumbleGain);
    } else if (kind === 'machinery') {
      // Industrial rolling mill / port loader rumble + gentle steam/hydraulic texture
      filter.type = 'lowpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.9;
      const sBrown = this.loopNoise(this.brown);
      const hum = ctx.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 54;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.14;
      sBrown.connect(filter);
      hum.connect(humGain).connect(filter);
      hum.start();
      sources.push(sBrown, hum);
      extraNodes.push(humGain);
    } else if (kind === 'railBed') {
      // Commuter train wheel-on-rail rhythm: bandpass noise + subtle metallic rolling drone
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 1.3;
      const sBrown = this.loopNoise(this.brown);
      const sPink = this.loopNoise(this.pink);
      const pinkG = ctx.createGain();
      pinkG.gain.value = 0.35;
      sBrown.connect(filter);
      sPink.connect(pinkG).connect(filter);
      sources.push(sBrown, sPink);
      extraNodes.push(pinkG);
    } else if (kind === 'aircraft') {
      // Distant widebody approach jet wash: airy filtered pink/brown turbine sweep
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.85;
      const sPink = this.loopNoise(this.pink);
      const sBrown = this.loopNoise(this.brown);
      const brownG = ctx.createGain();
      brownG.gain.value = 0.55;
      sPink.connect(filter);
      sBrown.connect(brownG).connect(filter);
      sources.push(sPink, sBrown);
      extraNodes.push(brownG);
    }

    return {
      kind,
      filter,
      pan,
      gain,
      outdoorSend,
      indoorSend,
      sources,
      extraNodes,
      rainRecordedGain,
      rainFallbackGain,
    };
  }

  update(audible: boolean, speed: number): void {
    if (this.disposed || !this.outdoorBus || !this.indoorBus || !this.outdoorFilter || !this.tunnelAirGain) return;
    const t = this.ctx.currentTime;
    const amb = audible && !AUDIO.muted ? AUDIO.ambience : 0;

    if (amb <= 0.0001) {
      follow(this.outdoorBus.gain, 0, t, 0.05);
      follow(this.indoorBus.gain, 0, t, 0.05);
      follow(this.tunnelAirGain.gain, 0, t, 0.05);
      return;
    }

    const p = this.world.player.phys;
    this.listener.x = p.x;
    this.listener.y = p.y;
    this.listener.z = p.z;
    this.listener.heading = p.heading;
    this.listener.speed = speed;

    const proj = 'compiledEdges' in this.world.track ? p.routeProjection : null;
    const enclosure = computeEnclosure(
      this.world.track,
      this.decorator,
      p.x,
      p.y,
      p.z,
      proj?.hint.edgeId,
      proj?.u,
    );

    const lap = this.world.race?.standings[0]?.lap ?? 1;
    const time = this.world.time;
    const m = evaluateLandmarkMix(
      this.listener,
      this.sources,
      enclosure,
      time,
      lap,
      RENDER.nightGlow,
      this.mix,
    );

    follow(this.outdoorBus.gain, m.outdoorGain * amb, t, 0.09);
    follow(this.outdoorFilter.frequency, m.outdoorCutoffHz, t, 0.09);
    follow(this.indoorBus.gain, m.indoorGain * amb, t, 0.09);
    follow(this.tunnelAirGain.gain, m.tunnelAirGain, t, 0.12);

    for (const kind of ALL_BED_KINDS) {
      const chain = this.beds.get(kind);
      if (!chain) continue;
      const slot = m.beds[kind];
      follow(chain.gain.gain, slot.gain, t, 0.10);
      follow(chain.pan.pan, slot.pan, t, 0.07);
      follow(chain.indoorSend.gain, slot.indoorWeight, t, 0.10);
      follow(chain.outdoorSend.gain, 1 - slot.indoorWeight, t, 0.10);

      // Subtle proximity-driven spectral breath for realism
      if (kind === 'wind') {
        follow(chain.filter.frequency, 320 + slot.closeness * 340 + Math.sin(time * 0.7) * 55, t, 0.14);
      } else if (kind === 'water') {
        follow(chain.filter.frequency, 1150 + slot.closeness * 1650, t, 0.12);
      } else if (kind === 'aircraft') {
        follow(chain.filter.frequency, 380 + slot.closeness * 780, t, 0.10);
      } else if (kind === 'railBed') {
        follow(chain.filter.frequency, 260 + slot.closeness * 420 + Math.sin(time * 6.5) * 45, t, 0.08);
      }
    }

    // Localized proximity accent one-shots (only when context is running & audible)
    if (m.accent && this.ctx.state === 'running') {
      const last = this.cooldowns.get(m.accent.id) ?? -Infinity;
      if (time - last >= m.accent.cooldown) {
        this.cooldowns.set(m.accent.id, time);
        const bus = m.accent.space === 'indoor' ? this.indoorBus : this.outdoorBus;
        this.triggerAccent(m.accent.kind, bus, m.accent.gain, m.accent.pan);
      }
    }
  }

  private triggerAccent(kind: AccentKind, dest: AudioNode, level: number, panValue: number): void {
    const { ctx } = this;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(panValue, t);
    pan.connect(dest);

    const scheduleCleanup = (src: AudioScheduledSourceNode, stopAt: number, nodes: AudioNode[]) => {
      src.stop(stopAt);
      src.onended = () => {
        try {
          src.disconnect();
          for (const n of nodes) n.disconnect();
        } catch {
          // ignore already-disconnected nodes during disposal
        }
      };
    };

    if (kind === 'railHorn') {
      // Warm dual-tone Japanese coastal express horn (D#4 + G4)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level * 0.55, t + 0.08);
      g.gain.setValueAtTime(level * 0.5, t + 0.65);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
      lp.connect(g).connect(pan);
      const freqs = [311.1, 392.0];
      freqs.forEach((hz, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hz, t);
        osc.connect(lp);
        osc.start(t);
        scheduleCleanup(osc, t + 1.1, idx === 0 ? [lp, g, pan] : []);
      });
    } else if (kind === 'shipHorn') {
      // Deep brass marine harbour foghorn (A2 + E3)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level * 0.72, t + 0.18);
      g.gain.setValueAtTime(level * 0.65, t + 1.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.95);
      lp.connect(g).connect(pan);
      [110.0, 164.8].forEach((hz, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(hz, t);
        osc.connect(lp);
        osc.start(t);
        scheduleCleanup(osc, t + 2.0, idx === 0 ? [lp, g, pan] : []);
      });
    } else if (kind === 'loaderClang') {
      // Metallic container twist-lock thump + short hydraulic exhaust hiss
      const thump = ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(165, t);
      thump.frequency.exponentialRampToValueAtTime(52, t + 0.16);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(level * 0.8, t);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      thump.connect(tg).connect(pan);
      thump.start(t);
      scheduleCleanup(thump, t + 0.25, [tg]);

      const hiss = ctx.createBufferSource();
      hiss.buffer = this.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1600;
      bp.Q.value = 2.0;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, t + 0.04);
      hg.gain.linearRampToValueAtTime(level * 0.35, t + 0.12);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      hiss.connect(bp).connect(hg).connect(pan);
      hiss.start(t + 0.04, Math.random() * 1.2);
      scheduleCleanup(hiss, t + 0.52, [bp, hg, pan]);
    } else if (kind === 'stationChime') {
      // Delicate 4-note Japanese station departure melody (E5-G#5-B5-E6)
      const notes = [659.25, 830.6, 987.77, 1318.5];
      notes.forEach((hz, idx) => {
        const start = t + idx * 0.16;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(level * 0.52, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
        osc.connect(g).connect(pan);
        osc.start(start);
        scheduleCleanup(osc, start + 0.58, idx === notes.length - 1 ? [g, pan] : [g]);
      });
    } else if (kind === 'tramBell') {
      // Vintage double-strike brass streetcar ding-ding
      const strikes = [0, 0.19];
      strikes.forEach((dt, sIdx) => {
        const start = t + dt;
        [1180, 2910].forEach((hz, pIdx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(hz, start);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(level * (pIdx === 0 ? 0.55 : 0.24), start + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
          osc.connect(g).connect(pan);
          osc.start(start);
          const isLast = sIdx === strikes.length - 1 && pIdx === 1;
          scheduleCleanup(osc, start + 0.38, isLast ? [g, pan] : [g]);
        });
      });
    } else if (kind === 'steamHiss') {
      // Pressurized blast-furnace / quench steam release hiss
      const src = ctx.createBufferSource();
      src.buffer = this.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(2400, t);
      bp.frequency.exponentialRampToValueAtTime(860, t + 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level * 0.65, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.92);
      src.connect(bp).connect(g).connect(pan);
      src.start(t, Math.random() * 1.1);
      scheduleCleanup(src, t + 0.96, [bp, g, pan]);
    }
  }

  reset(): void {
    this.cooldowns.clear();
    if (this.disposed) return;
    const t = this.ctx.currentTime;
    if (this.outdoorBus) this.outdoorBus.gain.setValueAtTime(0, t);
    if (this.indoorBus) this.indoorBus.gain.setValueAtTime(0, t);
    if (this.tunnelAirGain) this.tunnelAirGain.gain.setValueAtTime(0, t);
    for (const chain of this.beds.values()) {
      chain.gain.gain.setValueAtTime(0, t);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel.abort();
    this.cooldowns.clear();
    const stopSafe = (src: AudioScheduledSourceNode | null) => {
      if (!src) return;
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore stopped/disconnected nodes
      }
    };
    const disconnectSafe = (node: AudioNode | null) => {
      if (!node) return;
      try {
        node.disconnect();
      } catch {
        // ignore already-disconnected nodes
      }
    };
    stopSafe(this.tunnelAirSrc);
    for (const chain of this.beds.values()) {
      for (const s of chain.sources) stopSafe(s);
      for (const n of chain.extraNodes) disconnectSafe(n);
      disconnectSafe(chain.filter);
      disconnectSafe(chain.gain);
      disconnectSafe(chain.pan);
      disconnectSafe(chain.outdoorSend);
      disconnectSafe(chain.indoorSend);
    }
    this.beds.clear();
    disconnectSafe(this.tunnelAirGain);
    disconnectSafe(this.outdoorBus);
    disconnectSafe(this.outdoorFilter);
    disconnectSafe(this.indoorBus);
  }
}
