import { AUDIO } from './audioConfig';

export type Take = 'idle' | 'start' | 'turbo' | 'tires' | 'shift' | 'impact' | 'rain';

export async function recording(ctx: BaseAudioContext, name: Take, signal: AbortSignal) {
  const response = await fetch(new URL('audio/road/' + name + '.wav', document.baseURI), { signal });
  if (!response.ok) throw new Error(name + ': ' + response.status);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

export function play(ctx: BaseAudioContext, output: AudioNode, buffer: AudioBuffer, level: number, rate=1) {
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  gain.gain.value = level;
  source.connect(gain).connect(output);
  source.onended = () => { source.disconnect(); gain.disconnect(); };
  source.start();
}

export function tone(ctx: BaseAudioContext, output: AudioNode, hz: number, level: number, length: number, end=hz, delay=0) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.frequency.setValueAtTime(hz,t);
  osc.frequency.exponentialRampToValueAtTime(end,t+length);
  amp.gain.setValueAtTime(0,t);
  amp.gain.linearRampToValueAtTime(level,t+.005);
  amp.gain.exponentialRampToValueAtTime(.00001,t+length);
  osc.connect(amp).connect(output);
  osc.onended = () => { osc.disconnect(); amp.disconnect(); };
  osc.start(t);
  osc.stop(t+length);
}

export function loop(ctx: BaseAudioContext, output: AudioNode, buffer: AudioBuffer, offset=0) {
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  gain.gain.value = 0;
  src.buffer = buffer;
  src.loop = true;
  src.connect(gain).connect(output);
  src.start(0,offset);
  return { src, gain };
}

// The recordings share a dyno session. Shape the intake, cylinder orders and induction separately.
interface Voice {
  pitch: number; cylinders: number; cutoff: number; turbo: number; hybrid: number;
  harmonics: number[];
}
const voices: Record<string, Voice> = {
  'shinkai-rs': { pitch: 1, cylinders: 4, cutoff: 3900, turbo: .8, hybrid: 0, harmonics: [1,.48,.27,.44,.12,.18] },
  'kanjo-r': { pitch: 1.14, cylinders: 4, cutoff: 5400, turbo: 0, hybrid: 0, harmonics: [.7,1,.58,.24,.4,.34,.2] },
  'kitsune': { pitch: .97, cylinders: 4, cutoff: 4100, turbo: .85, hybrid: 0, harmonics: [.95,.44,.32,.38,.22,.16,.09] },
  'sora-spyder': { pitch: 1.19, cylinders: 4, cutoff: 5100, turbo: .25, hybrid: 0, harmonics: [.78,.92,.52,.3,.36,.28,.18] },
  'bayside-280': { pitch: .88, cylinders: 6, cutoff: 3200, turbo: 0, hybrid: 0, harmonics: [1,.42,.62,.2,.14,.18,.06] },
  'breaker-gt': { pitch: .8, cylinders: 6, cutoff: 2350, turbo: 1, hybrid: 0, harmonics: [1,.24,.1,.08,.03] },
  'strada-evo': { pitch: .93, cylinders: 4, cutoff: 4300, turbo: .95, hybrid: 0, harmonics: [.85,.23,.72,.18,.29,.24,.17,.1] },
  'ronin-rx': { pitch: 1.24, cylinders: 6, cutoff: 5800, turbo: .7, hybrid: 0, harmonics: [.35,.52,1,.68,.55,.48,.36,.28] },
  'kurogane-tourer': { pitch: .84, cylinders: 6, cutoff: 2900, turbo: .9, hybrid: 0, harmonics: [1,.34,.46,.16,.08,.06] },
  'koru-spec-v': { pitch: 1.03, cylinders: 6, cutoff: 4600, turbo: 1, hybrid: 0, harmonics: [.92,.36,.82,.28,.34,.24,.12] },
  'vector-s': { pitch: 1.08, cylinders: 10, cutoff: 4900, turbo: 0, hybrid: .55, harmonics: [1,.54,.35,.15,.16] },
  'solstice-lm': { pitch: 1.16, cylinders: 8, cutoff: 5200, turbo: .32, hybrid: 1, harmonics: [1,.36,.49,.24,.05,.14] },
  'sirocco': { pitch: 1.11, cylinders: 12, cutoff: 5500, turbo: 0, hybrid: 0, harmonics: [.65,.38,.76,.48,.28,.66,.34,.22,.16] },
  'velune-45': { pitch: 1.28, cylinders: 2, cutoff: 6000, turbo: 0, hybrid: 1.6, harmonics: [.18,.06,.04,.02] },
  'helios-9': { pitch: 1.06, cylinders: 8, cutoff: 5300, turbo: .45, hybrid: .7, harmonics: [.9,.45,.32,.68,.24,.32,.18,.14] },
};
export function voiceFor(id: string) { return voices[id] ?? voices['shinkai-rs']; }

export function spatialGain(distance: number) {
  const fade = Math.max(0,1-distance/72);
  return fade*fade / (1+distance*.065);
}

export function doppler(closingSpeed: number) {
  return 343 / (343 - Math.max(-80, Math.min(80,closingSpeed)));
}

export function engineOrder(ctx: BaseAudioContext, output: AudioNode, voice: Voice) {
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(voice.harmonics.length+1),
    new Float32Array([0,...voice.harmonics])));
  gain.gain.value = 0;
  osc.connect(gain).connect(output);
  osc.start();
  return { osc, gain };
}

export function cue(ctx: BaseAudioContext, output: AudioNode, event: 'countdown'|'go'|'finish') {
  const v = AUDIO.effects * .13;
  if (event === 'countdown') tone(ctx,output,554,v,.19);
  if (event === 'go') tone(ctx,output,1108,v,.42);
  if (event === 'finish') [554,659,831,1108].forEach((hz,i)=>tone(ctx,output,hz,v,.52,hz,i*.095));
}
