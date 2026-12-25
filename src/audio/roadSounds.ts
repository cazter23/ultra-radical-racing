import { CARS, DEFAULT_CAR, ROSTER, type EngineVoiceSpec } from '../car/cars';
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
export type Voice = EngineVoiceSpec;

export const CAR_VOICE_IDS: readonly string[] = ROSTER;
export function hasVoice(id: string): boolean {
  return Object.hasOwn(CARS, id) && Boolean(CARS[id].voice);
}
export function voiceFor(id: string): EngineVoiceSpec {
  return Object.hasOwn(CARS, id) ? CARS[id].voice : DEFAULT_CAR.voice;
}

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
