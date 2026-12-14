import { AUDIO } from './audioConfig';
import { loop, recording, tone } from './roadSounds';

// Only exists while a showroom owns the canvas. Defer audio work until a user gesture.
export function menuSound() {
  let ctx: AudioContext | undefined;
  let output: GainNode, bed: GainNode, room: BiquadFilterNode;
  let inside=false;
  const cancel=new AbortController();
  function mix() {
    if(!ctx) return;
    const t=ctx.currentTime;
    output.gain.setTargetAtTime(AUDIO.muted || document.hidden ? 0 : AUDIO.master,t,.03);
    bed.gain.setTargetAtTime(AUDIO.ambience*(inside ? .52:1),t,.3);
    room.frequency.setTargetAtTime(inside?580:3700,t,.25);
  }
  function build(c: AudioContext) {
    output=c.createGain();
    output.gain.value=0;
    room=c.createBiquadFilter();
    bed=c.createGain();
    room.connect(bed).connect(output).connect(c.destination);
    mix();
    for(const name of ['rain','idle'] as const) {
      void recording(c,name,cancel.signal).then(buffer=>{
        if(cancel.signal.aborted) return;
        const layer=loop(c,room,buffer);
        layer.gain.gain.setTargetAtTime(name==='rain' ? .28:.092,c.currentTime,.6);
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
  const gesture=()=>{
    if(document.hidden || AUDIO.muted) return;
    if(!ctx) {
      try { ctx=new AudioContext(); build(ctx); } catch { return; }
    }
    if(ctx.state==='suspended') void ctx.resume().catch(()=>{});
  };
  const tick=(confirm:boolean)=>{
    if(!ctx || AUDIO.muted || document.hidden) return;
    const v=AUDIO.effects*.066;
    tone(ctx,output,confirm?586:920,v,.068,confirm?740:430);
    if(confirm) tone(ctx,output,880,v*.75,.12,880,.045);
  };
  const pointer=(e:PointerEvent)=>{
    gesture();
    if(e.target instanceof Element && e.target.closest('button:enabled')) tick(true);
  };
  const key=(e:KeyboardEvent)=>{
    gesture();
    if(!e.repeat && ['Enter','Space','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))
      tick(e.code==='Enter'||e.code==='Space');
  };
  window.addEventListener('pointerdown',pointer,{capture:true,signal:cancel.signal});
  window.addEventListener('keydown',key,{capture:true,signal:cancel.signal});
  document.addEventListener('visibilitychange',mix,{signal:cancel.signal});
  return {
    mix,
    workshop(value:boolean) { inside=value; mix(); },
    dispose() {
      cancel.abort();
      if(ctx) void ctx.close().catch(()=>{});
    },
  };
}
