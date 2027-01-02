import { AUDIO } from './audioConfig';
import { GarageSfx, type GarageCue } from './garageSfx';
import { nextMenuPlaylist, PlaylistPlayer } from './raceMusic';
import { loop, recording } from './roadSounds';

// Only exists while a showroom owns the canvas. Defer audio work until a user gesture.
export function menuSound() {
  let ctx: AudioContext | undefined;
  let output: GainNode, bed: GainNode, room: BiquadFilterNode, musicGain: GainNode, musicFilter: BiquadFilterNode;
  let player: PlaylistPlayer | undefined;
  let shop: GarageSfx | undefined;
  let inside=false;
  let suspended=false;
  let suspendToken=0;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  const cancel=new AbortController();
  function mix() {
    if(!ctx) return;
    const t=ctx.currentTime;
    output.gain.setTargetAtTime(AUDIO.muted || document.hidden || suspended ? 0 : AUDIO.master,t,.03);
    bed.gain.setTargetAtTime(AUDIO.ambience*(inside ? .52:1),t,.3);
    room.frequency.setTargetAtTime(inside?580:3700,t,.25);
    musicGain.gain.setTargetAtTime(AUDIO.music * (inside ? 0.48 : 0.68), t, .3);
    musicFilter.frequency.setTargetAtTime(inside ? 2600 : 20000, t, .25);
  }
  function build(c: AudioContext) {
    output=c.createGain();
    output.gain.value=0;
    room=c.createBiquadFilter();
    bed=c.createGain();
    room.connect(bed).connect(output).connect(c.destination);
    musicFilter=c.createBiquadFilter();
    musicFilter.frequency.value=inside ? 2600 : 20000;
    musicGain=c.createGain();
    musicGain.gain.value=AUDIO.music * (inside ? 0.48 : 0.68);
    musicFilter.connect(musicGain).connect(output);
    mix();
    shop = new GarageSfx(c, output, cancel.signal);
    player = new PlaylistPlayer(c, musicFilter, nextMenuPlaylist(), cancel.signal);
    for(const name of ['rain','idle'] as const) {
      void recording(c,name,cancel.signal).then(buffer=>{
        if(cancel.signal.aborted) return;
        const layer=loop(c,room,buffer);
        layer.gain.gain.setTargetAtTime(name==='rain' ? .18:.092,c.currentTime,.6);
        if(name==='idle') {
          // A distant car blips its throttle behind the meet.
          const motion=c.createBuffer(1,8000*16,8000);
          const data=motion.getChannelData(0);
          for(let i=0;i<data.length;i++) {
            const s=i/motion.sampleRate;
            data[i]=.58*Math.exp(-((s-7.4)**2)/.26)+.32*Math.exp(-((s-8.55)**2)/.16);
          }
          const mod=c.createBufferSource();
          mod.buffer=motion;
          mod.loop=true;
          mod.connect(layer.src.playbackRate);
          mod.start();
        }
      }).catch(()=>{});
    }
  }
  const gesture=(fromInput=false)=>{
    if(document.hidden || AUDIO.muted || suspended) return;
    if(!ctx && !fromInput && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if(!ctx) {
      try { ctx=new AudioContext(); build(ctx); } catch { return; }
    }
    if(ctx.state==='suspended') void ctx.resume().catch(()=>{});
  };
  function setSuspended(next: boolean) {
    suspended = next;
    const token = ++suspendToken;
    if(suspendTimer !== undefined) { clearTimeout(suspendTimer); suspendTimer = undefined; }
    if(next) {
      if(!ctx || ctx.state === 'suspended') return;
      const t=ctx.currentTime;
      output.gain.cancelScheduledValues(t);
      output.gain.setValueAtTime(output.gain.value, t);
      output.gain.linearRampToValueAtTime(0, t + 0.08);
      suspendTimer = setTimeout(()=>{
        suspendTimer = undefined;
        if(token !== suspendToken) return;
        if(ctx && ctx.state !== 'suspended') void ctx.suspend().catch(()=>{});
      }, 95);
      return;
    }
    if(ctx && !AUDIO.muted && !document.hidden) {
      const t=ctx.currentTime;
      output.gain.cancelScheduledValues(t);
      output.gain.setValueAtTime(output.gain.value, t);
      void ctx.resume().catch(()=>{});
      mix();
    }
  }
  const pointer=()=>{
    gesture(true);
  };
  const key=(e:KeyboardEvent)=>{
    gesture(true);
    if(!e.repeat && e.code==='KeyN') player?.next();
  };
  window.addEventListener('pointerdown',pointer,{capture:true,signal:cancel.signal});
  window.addEventListener('keydown',key,{capture:true,signal:cancel.signal});
  document.addEventListener('visibilitychange',mix,{signal:cancel.signal});
  if (navigator.userActivation?.hasBeenActive) gesture();
  return {
    mix,
    wake: gesture,
    garage(cue: GarageCue, carId?: string) {
      if (!ctx || AUDIO.muted || document.hidden) return;
      shop?.play(cue, carId);
    },
    workshop(value:boolean) { inside=value; mix(); },
    setSuspended,
    dispose() {
      suspendToken++;
      if(suspendTimer !== undefined) { clearTimeout(suspendTimer); suspendTimer = undefined; }
      player?.dispose();
      cancel.abort();
      if(ctx) void ctx.close().catch(()=>{});
    },
  };
}
