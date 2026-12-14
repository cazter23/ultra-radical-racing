import type { Car } from '../car/Car';
import type { CarPhysics } from '../car/CarPhysics';
import { DRIVETRAIN } from '../car/drivetrainConfig';
import type { World } from '../game/world';
import type { AudioFrame } from './AudioEngine';
import { AUDIO } from './audioConfig';
import { screechGain } from './audioCurves';
import { doppler, engineOrder, loop, play, recording, spatialGain, tone, voiceFor, type Take } from './roadSounds';

const clamp = (x: number) => Math.max(0,Math.min(1,x));
function follow(param: AudioParam, value: number, t: number, lag=.04) {
  param.setTargetAtTime(value,t,lag);
}

function emitter(ctx: BaseAudioContext, output: AudioNode, id: string) {
  const pan = ctx.createStereoPanner();
  const voice = voiceFor(id);
  const motor = engineOrder(ctx,pan,voice);
  const filter = ctx.createBiquadFilter();
  filter.frequency.value = 1400;
  pan.connect(filter).connect(output);
  return { ...motor, pan, voice, filter, exhaust: undefined as ReturnType<typeof loop> | undefined };
}

function position(sound: ReturnType<typeof emitter>, p: CarPhysics, x:number, y:number, z:number,
  vx:number, vz:number, rpm:number, volume:number, t:number) {
  const dx=x-p.x, dz=z-p.z;
  const d=Math.max(1,Math.hypot(dx,y-p.y,dz));
  const closing=((p.vx-vx)*dx+(p.vz-vz)*dz)/d;
  const side=(-Math.cos(p.heading)*dx+Math.sin(p.heading)*dz)/d;
  follow(sound.pan.pan,side*.92,t);
  follow(sound.osc.frequency,Math.max(rpm,800)*sound.voice.cylinders/120*doppler(closing),t);
  follow(sound.filter.frequency,400+1800*spatialGain(d),t);
  const level = volume * spatialGain(d) * AUDIO.opponents;
  follow(sound.gain.gain, level * (sound.exhaust ? .33 : .6), t);
  if (sound.exhaust) {
    const rate = rpm * sound.voice.pitch * doppler(closing) / 2550;
    follow(sound.exhaust.src.playbackRate, Math.min(2.3, Math.max(.55, rate)), t);
    follow(sound.exhaust.gain.gain, level * 2, t);
  }
}

export class RaceStage {
  private readonly cancel = new AbortController();
  private readonly buffers: Partial<Record<Take,AudioBuffer>> = {};
  private readonly voice;
  private readonly induction;
  private readonly order;
  private readonly spool;
  private readonly tirePan;
  private readonly rivals;
  private readonly traffic;
  private readonly wet;
  private readonly feedback;
  private readonly reflection;
  private idle?: ReturnType<typeof loop>;
  private tires?: ReturnType<typeof loop>;
  private load=0;
  private lastRelease=-1;
  private nearSpan=false;
  private tunnel=false;
  private started=false;
  private releasing=false;

  constructor(private ctx: AudioContext, private world: World<Car>, private out: AudioNode, exhaust: GainNode) {
    this.voice=voiceFor(world.player.definition.id);
    this.induction=ctx.createBiquadFilter();
    exhaust.connect(this.induction).connect(out);
    this.order=engineOrder(ctx,this.induction,this.voice);
    const osc=ctx.createOscillator(), gain=ctx.createGain();
    gain.gain.value=0;
    osc.connect(gain).connect(out);
    osc.start();
    this.spool={osc,gain};
    this.tirePan=ctx.createStereoPanner();
    this.tirePan.connect(out);
    this.rivals=world.cars.filter(c=>c!==world.player).map(car=>({car,sound:emitter(ctx,out,car.definition.id)}));
    this.traffic=world.traffic ? emitter(ctx,out,'shinkai-rs') : null;

    // Two staggered wall returns. Filtering on every round trip keeps the tail dark.
    this.wet=ctx.createGain();
    this.wet.gain.value=0;
    this.feedback=ctx.createGain();
    this.feedback.gain.value=0;
    this.reflection=ctx.createBiquadFilter();
    this.induction.connect(this.reflection);
    this.tirePan.connect(this.reflection);
    for(const side of [-1,1]) {
      const delay=ctx.createDelay(.2), pan=ctx.createStereoPanner();
      delay.delayTime.value=side<0 ? .048:.077;
      pan.pan.value=side*.72;
      this.reflection.connect(delay).connect(pan).connect(this.wet);
      delay.connect(this.feedback);
    }
    this.feedback.connect(this.reflection);
    this.wet.connect(out);
    for(const name of ['idle','tires','turbo','shift','impact','start'] as const) {
      void recording(ctx,name,this.cancel.signal).then(buffer=>{
        if(this.cancel.signal.aborted) return;
        this.buffers[name]=buffer;
        if(name==='idle') this.idle=loop(ctx,this.induction,buffer);
        if(name==='tires') this.tires=loop(ctx,this.tirePan,buffer);
      }).catch(()=>{}); // Missing optional sounds leave the procedural layers intact.
    }
  }

  // Share the decoded low-RPM recording. Each nearby engine has its own phase and pitch.
  setExhaust(buffer: AudioBuffer) {
    this.rivals.forEach(({sound},i) => {
      sound.exhaust = loop(this.ctx, sound.pan, buffer, buffer.duration * (i + 1) / (this.rivals.length + 1));
    });
    if (this.traffic) this.traffic.exhaust = loop(this.ctx, this.traffic.pan, buffer);
  }

  reset() {
    this.load=0;
    this.nearSpan=this.tunnel=this.started=this.releasing=false;
    this.lastRelease=-1;
    this.feedback.gain.setValueAtTime(0,this.ctx.currentTime);
    this.wet.gain.setValueAtTime(0,this.ctx.currentTime);
  }
  dispose() {
    this.cancel.abort();
    this.feedback.disconnect();
  }
  hit(name: Take, volume:number, rate=1, output=this.out) {
    const b=this.buffers[name];
    if(b) play(this.ctx,output,b,volume,rate);
  }
  private release() {
    const t=this.ctx.currentTime;
    if(t-this.lastRelease<.5) return;
    this.lastRelease=t;
    this.hit('turbo',.28*this.voice.turbo*AUDIO.engine,1.65);
  }
  shift(up:boolean) {
    if(AUDIO.engineVoice!=='samples') return;
    this.hit('shift',.32*AUDIO.engine,up?1.58:1.25);
    if(up && this.load>.52) this.release();
    if(!up || this.world.player.definition.id==='strada-evo') {
      tone(this.ctx,this.induction,149,.13*AUDIO.engine,.11,42,.035);
      this.hit('impact',.07*AUDIO.engine,2.6);
    }
  }

  update(f:AudioFrame, samples:boolean) {
    const {world,voice,ctx}=this, p=world.player.phys, t=ctx.currentTime;
    const rpm=Math.max(DRIVETRAIN.idleRpm,f.rpm);
    const level=samples ? AUDIO.engine*f.engineDip : 0;
    const load=clamp(rpm/6200)*f.throttle;
    if(!this.started && this.buffers.start) {
      this.started=true;
      if(f.audible && !AUDIO.muted && level && world.race?.phase==='countdown' && world.race.countdownLeft>1.7)
        this.hit('start',.37*level,1.62);
    }
    if(load>.65) this.releasing=true;
    if(this.releasing && f.throttle<.55) {
      if(level && f.audible && !AUDIO.muted) this.release();
      this.releasing=false;
    }
    this.load=load;
    const cam=world.player.definition.id==='kanjo-r'?clamp((rpm-5300)/400):0;
    follow(this.induction.frequency,650+voice.cutoff*(.23+.77*load)+cam*1350,t);
    follow(this.order.osc.frequency,rpm*voice.cylinders/120,t,.018);
    follow(this.order.gain.gain,level*(.015+.062*load+.024*cam),t,.016);
    follow(this.spool.osc.frequency,voice.hybrid?260+f.speed*13:740+load*1470,t,.12);
    follow(this.spool.gain.gain,level*load*(voice.hybrid*.024+voice.turbo*.012),t,.1);
    const idle=this.idle?clamp((1820-rpm)/720):0;
    if(this.idle) {
      follow(this.idle.src.playbackRate,voice.pitch*(.94+.18*f.throttle),t);
      follow(this.idle.gain.gain,idle*level*.36,t);
    }
    if(this.tires) {
      follow(this.tires.src.playbackRate,.77+clamp(f.slip)*.36+f.speed*.002+.025*Math.sin(t*13),t);
      follow(this.tires.gain.gain,screechGain(f.drifting,f.slip,f.speed)*AUDIO.screech*AUDIO.effects,t);
      follow(this.tirePan.pan,Math.tanh(p.yawRate)*.55,t);
    }
    this.space(t);
    this.passers(t);
    const limiter=rpm>=DRIVETRAIN.redlineRpm-60 && Math.sin(t*95)>0 ? .55 : 1;
    return (1-idle*.9)*limiter;
  }
  get pitch() { return this.voice.pitch; }
  get scrub() { return this.tires ? .18:1; }
  get inTunnel() { return this.tunnel; }

  private space(t:number) {
    const {track,player}=this.world,p=player.phys;
    let echo=0, span=false, tunnel=false;
    if('compiledEdges' in track) {
      const {hint,u}=p.routeProjection;
      const edge=track.compiledEdges.find(e=>e.id===hint.edgeId)?.definition;
      tunnel=edge?.tunnels?.some(v=>u>=v.startU && u<=v.endU) ?? false;
      for(const item of track.definition.overheads ?? []) {
        if(Math.hypot(p.x-item.x,p.z-item.z)<9) span=true;
      }
      if (tunnel) echo = .29;
      else if (span) echo = .19;
      else if (edge?.district === 'waterfront' || p.y > 6) echo = .018;
      else echo = edge?.district === 'industrial' ? .09 : .06;
    }
    this.tunnel=tunnel;
    if(span && !this.nearSpan && p.speed>20)
      tone(this.ctx,this.out,116,.19*AUDIO.ambience*clamp(p.speed/55),.26,34);
    this.nearSpan=span;
    follow(this.wet.gain,echo*AUDIO.ambience,t,.065);
    follow(this.feedback.gain,tunnel ? .34:.08,t,.09);
    follow(this.reflection.frequency,tunnel?2300:1400,t);
  }
  private passers(t:number) {
    const w=this.world, p=w.player.phys;
    for(const {car,sound} of this.rivals) {
      const q=car.phys;
      position(sound,p,q.x,q.y,q.z,q.vx,q.vz,w.drivetrains.get(car)?.rpm??900,
        .06+.085*(w.inputs.get(car)?.throttle??0),t);
    }
    if(!this.traffic || !w.traffic) return;
    let closest, dist=50;
    for(const s of w.traffic.pool.slots) {
      if(!s.active || s.wreckSleeping) continue;
      const d=Math.hypot(s.x-p.x,s.z-p.z,s.y-p.y);
      if(d<dist) { dist=d; closest=s; }
    }
    if (!closest) {
      follow(this.traffic.gain.gain, 0, t);
      if (this.traffic.exhaust) follow(this.traffic.exhaust.gain.gain, 0, t);
      return;
    }
    const s=closest;
    position(this.traffic,p,s.x,s.y,s.z,s.speed*Math.sin(s.heading),s.speed*Math.cos(s.heading),
      950+s.speed*85,.12,t);
  }
}
