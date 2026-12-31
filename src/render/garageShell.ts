import { type Kit, type Frame, steel, ink, silver, amber, warm, red, canvasMap } from './meetKit';
import { padX, padZ } from './garageLighting';
import { seeded } from './city';

function wall(f:Frame,width:number,height:number,window=false){
  const {box,rod}=f;
  box(0,.86,0,width,1.72,.2,0x48515a);
  box(0, .14,.11,width,.28,.06,0x222934);
  box(0,1.66,.12,width,.082,.06,0xff7138);
  box(0,1.74,.14,width,.022,.035,0xfff1d5);
  box(0,(height+1.72)/2,0,width,height-1.72,.17,0x263340);
  if(window)box(0,5.5,0,width,.6,.24,ink);
  for(let i=.16;i<width;i+=.31)box(i-width/2,(height+1.72)/2,.1,.045,height-1.72,.055,0x344151);
  for(let i=.18;i<width;i+=3.12){
    const x=i-width/2;
    box(x,2.9,.16,.13,5.8,.24,steel);
    box(x,2.9,.29,.24,5.8,.045,0x384351);
    box(x,.22,.32,.32,.44,.07,steel);
    for(const s of [-1,1])box(x+s*.09,.29,.37,.04,.04,.04,silver);
    box(x,4.3,.327,.36,.29,.03,0x535964);
    for(const s of [-1,1])for(const y of [4.22,4.39])f.tube(x+s*.134,y,.351,.034,.02,.034,silver,0,Math.PI/2);
    rod([x,4.24,.3],[x,5.54,1.45],.13,steel,0,true);
    if(window)box(x+.78,4.86,.12,.045,.76,.05,ink);
  }
  for(const y of [4.45,5.25])box(0,y,.24,width,.065,.16,steel);
  for(const y of [4.07,4.16])rod([-width/2,y,.38],[width/2,y,.38],.043,steel);
  f.pool(0,.4,width*1.55,2.5);
}

export function shell(kit:Kit) {
  const f=kit.frame(),{box,rod,tube}=f;
  wall(kit.frame(kit.root,-4.6,0,-9.6),9.6,5.8);
  wall(kit.frame(kit.root,4.8,0,-13.6),9.6,5.8);
  wall(kit.frame(kit.root,.1,0,-11.6,Math.PI/2),4,5.8);
  wall(kit.frame(kit.root,-9.4,0,0,Math.PI/2),19.2,4.5,true);
  wall(kit.frame(kit.root,9.4,0,-2,-Math.PI/2),23.2,4.5,true);
  box(4.8,-.08,-11.6,9.6,.16,4.05,0x242935);
  box(0,5.9,-2,19.1,.2,23.4,ink);
  for(let z=-12;z<=9;z+=3){
    box(0,5.77,z,18.8,.06,.18,steel);
    const count=kit.low ? 14 : 26;
    for(let j=0;j<count;j++){
      const x=18.8*j/count-9.4;
      rod([x,j%2?5.77:5.43,z],[x+18.8/count,j%2?5.43:5.77,z],.058,steel,0,true);
    }
    box(0,5.43,z,18.8,.08,.24,0x354354);
  }
  if(!kit.low)for(let j=-30;j<=30;j++){
    box(j*.31,5.765,-2,j%5?.04:.104,j%5?.072:.12,23.2,j%5?0x202c39:0x354354);
  }
  rigging(kit);
  for(const s of [-1,1]){
    tube(6.9*s,5,-2,.52,22,.52,0x607080,0,Math.PI/2);
    for(let z=-12;z<=9;z+=1.5)tube(6.9*s,5,z,.56,.058,.56,ink,0,Math.PI/2);
    for(let i=0;i<4;i++)box(s*(4.2+i*.09),5.08,0,.075,.085,18,i===1?0xa95432:steel);
    for(let z=-8;z<=8;z++)box(s*4.34,4.99,z,.58,.075,.08,ink);
    const p=kit.frame(kit.root,s*8.89,0,5,-s*Math.PI/2);
    p.box(0,1.52,0,.73,1,.21,steel);
    p.box(0,1.52,.11,.64,.9,.03,ink);
    p.label('高電圧  400V',0,1.77,.14,.55,.13,'#efbf4c','#13161d');
    for(let i=-2;i<=2;i++)p.box(i*.098,1.44,.15,.07,.18,.07,silver);
    p.rod([0,2,0],[0,4.16,0],.07,steel);
    p.tube(.64,.61,.12,.22,.7,.22,red);
    p.tube(.64,.62,.12,.225,.26,.225,silver);
    p.box(.64,1,.12,.23,.07,.08,ink);
    p.label('消火器',.64,1.25,.07,.4,.14,'#bc2319');
  }
  for(const x of [-5.8,-2.1,0,2.1,5.8]){
    for(const z of [-3,3]){
      for(const dx of [-.14,.14])rod([x+dx,5.45,z],[x+dx,4.94,z],.026,steel);
      box(x,4.99,z,.51,.08,.08,steel);
    }
    box(x,4.89,0,.48,.15,6.8,0x343e4b);
    box(x,4.8,0,.38,.04,6.62,warm,1.28);
    for(const s of [-1,1]){
      box(x+s*.249,4.81,0,.024,.195,6.72,silver,0,0,0,s*.55);
      box(x,4.86,s*3.36,.59,.215,.102,steel);
      box(x+.1,4.99,s*3.31,.19,.116,.18,0x535964);
    }
    if(!kit.low)for(let i=-5;i<=5;i++)box(x,4.758,i*.58,.53,.047,.019,0x535964);
    rod([x+.1,5.04,3.31],[x+.1,5.29,3.31],.038,ink);
    rod([x+.1,5.29,3.31],[x+.37,5.43,3],.038,ink);
  }
  const lamp=kit.frame(kit.root,-6.8,3.56,9.05,Math.PI);
  lamp.box(0,0,0,1.23,.366,.155,ink);
  lamp.label('非常口   →',0,0,.09,1.154,.306,'#098463');
  pad(f,kit.low);
}

function rigging(kit:Kit){
  const {box,rod,tube,ring,label}=kit.frame(kit.root,4.46,0,-9.48);
  const yellow=0xe79a26;
  // Travelling beam on two suspended longitudinal tracks.
  for(const s of [-1,1]){
    const x=s*2.2;
    box(x,5.24,0,.21,.16,3.18,steel);
    for(const z of [-1.31,1.31])box(x,5.54,z,.12,.52,.13,steel);
    box(x,5.12,0,.39,.19,.51,ink);
  }
  box(0,4.9,0,5.1,.344,.08,yellow);
  if(!kit.low)for(const x of [-2.47,-1.69,.31,.96,2.47])box(x,4.9,0,.028,.32,.298,yellow);
  for(const y of [4.72,5.08])box(0,y,0,5.14,.058,.32,amber);
  label('KORU   1.5T',-.68,4.9,.046,1.75,.26,'#efa629','#191e26');
  box(1.52,4.685,0,.64,.22,.49,0x282a33);
  tube(1.52,4.48,0,.29,.49,.29,red,0,0,0,Math.PI/2);
  for(const s of [-1,1]){
    tube(1.52+s*.24,4.48,0,.32,.05,.32,steel,0,0,0,Math.PI/2);
    rod([1.52+s*.09,4.45,0],[1.52+s*.05,3.38,0],.024,ink);
    if(!kit.low)for(let i=0;i<18;i++){
      ring(1.52+s*(.09-i*.0023),4.351-i*.055,0,.047,.084,.056,silver,0,0,i%2?1.18:0);
    }
  }
  box(1.52,3.34,0,.211,.2,.17,yellow);
  rod([1.52,3.24,0],[1.45,3.12,0],.052,silver);
  rod([1.45,3.12,0],[1.52,3.034,0],.048,silver);
  rod([1.52,3.034,0],[1.61,3.067,0],.045,silver);
  rod([1.61,3.067,0],[1.63,3.15,0],.032,silver);
  for(const s of [-1,1]){
    const f=kit.frame(kit.root,4.57*s,0,s*2.86);
    f.box(0,4.99,0,.13,.82,.16,steel);
    f.tube(0,4.54,0,.37,.22,.37,ink,0,Math.PI/2);
    for(const d of [-1,1]){
      f.tube(0,4.54,d*.122,.462,.038,.462,s>0?amber:red,0,Math.PI/2);
      f.tube(0,4.54,d*.15,.13,.037,.13,silver,0,Math.PI/2);
    }
    f.rod([.17,4.54,0],[.2,4.06,.04],.026,ink);
    f.rod([.2,4.06,.04],[.16,3.88,.055],.027,ink);
    f.tube(.16,3.82,.055,.046,.125,.046,silver);
  }
  const rear=kit.frame(kit.root,-1.38,3.56,-9.21);
  rear.box(0,0,0,2.14,.59,.08,ink);
  rear.label('BAY 07   /   新海',0,0,.044,2.07,.48,'#ff7138','#141b26');
}

function pad({box,tube,wedge,pool}:Frame,low:boolean){
  const dark=0x12141b, brushed=0x535964;
  for(const s of [-1,1]){
    // Rolled outer lip, machined rail and inset inspection channel.
    box(s*padX,.009,0,.11,.018,2*padZ,brushed);
    box(s*(padX+.064),.009,0,.036,.006,2*padZ,silver,0,0,0,-s*.46);
    box(0,.009,s*padZ,2*padX-.11,.018,.11,brushed);
    box(0,.009,s*(padZ+.064),2*padX,.006,.036,silver,0,s*.46);
    box(s*1.91,.007,0,.17,.014,6.28,dark);
    box(s*1.83,.012,0,.018,.017,6.24,silver);
    for(let j=-4;j<=4;j++){
      const z=.67*j;
      box(s*1.91,.015,z,.097,.004,.61,j%3 ? 0xfff3db : 0xd5ffef,1.08);
      tube(s*padX,.021,z,.032,.006,.032,silver);
      for(let k=-2;k<=2;k+=low?2:1){
        box(s*1.91,.02,z+k*.12,.15,.006,.014,brushed);
      }
    }
    for(const end of [-1,1]){
      const z=end*1.45, x=s*.89;
      box(s*1.99,.021,end*3.14,.238,.006,.24,brushed);
      box(s*1.99,.027,end*3.235,.24,.01,.05,amber);
      for(const d of [-1,1]){
        tube(s*1.99+d*.075,.027,end*3.105,.039,.006,.039,silver);
      }

      // Load cell surround, floating tread and optical head.
      // Keep the pad surface cleanly below carMeetStage's contact shadows (y=0.016 / 0.018) to avoid z-fighting.
      box(x,.00375,z,.71,.0075,.98,dark);
      box(x,.00875,z,.65,.0025,.91,brushed);
      for(const d of [-1,1]){
        box(x+d*.307,.0115,z,.018,.003,.88,silver);
        box(x,.0115,z+d*.431,.58,.003,.018,silver);
      }
      const maxRib=end>0 ? 4 : 6;
      for(let j=-6;j<=maxRib;j+=low?2:1){
        box(x,.01125,z+j*.062,.51,.0025,.022,0x282a33);
      }
      if(end>0)wedge(x,.019,z+.37,.5,.018,.092,amber,0,0,Math.PI);
      box(s*1.5,.009,z+.23*end,.22,.018,.125,brushed);
      box(s*1.5,.019,z+.23*end,.18,.004,.087,dark);
      box(s*1.5,.022,z+.23*end,.11,.003,.021,0xff7138,1.12);
    }
    box(3.89*s,.004,3.67,1.054,.007,.721,steel);
    box(3.89*s,.009,3.67,.994,.004,.655,ink);
    for(let j=-6;j<=6;j++)box(3.89*s+.072*j,.014,3.67,.041,.008,.552,steel);
    box(5.6*s,.005,0,.29,.009,16,ink);
    for(let i=-63;i<=63;i++)box(5.6*s,.012,i*.125,.31,.01,.051,steel);
    if(low)pool(1.91*s,0,.46,8,amber,.024);
    pool(7.8*s,-2,3.2,16);
  }
}

export function streaks(){
  const random=seeded(731);
  return canvasMap(512,128,c=>{
    const sky=c.createLinearGradient(0,0,0,128);
    sky.addColorStop(0,'#485567');sky.addColorStop(.7,'#dae3e8');sky.addColorStop(1,'#798590');
    c.fillStyle=sky;c.fillRect(0,0,512,128);
    for(let i=0;i<550;i++){
      c.fillStyle=i%3?'#ffffff35':'#12293b33';
      c.fillRect(random()*512,random()*128,1+random(),random()**5*100+2);
    }
  });
}
