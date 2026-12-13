import { type Kit, type Frame, steel, ink, silver, amber, ice, warm, red, canvasMap } from './meetKit';
import { seeded } from './city';

function wall(f:Frame,width:number,height:number,window=false){
  const {box,rod}=f;
  box(0,.86,0,width,1.72,.2,0x48515a);
  box(0, .14,.11,width,.28,.06,0x222934);
  box(0,1.68,.12,width,.07,.06,0xb58140);
  box(0,(height+1.72)/2,0,width,height-1.72,.17,0x263340);
  if(window)box(0,5.5,0,width,.6,.24,ink);
  for(let i=.16;i<width;i+=.31)box(i-width/2,(height+1.72)/2,.1,.045,height-1.72,.055,0x344151);
  for(let i=.18;i<width;i+=3.12){
    const x=i-width/2;
    box(x,2.9,.16,.13,5.8,.24,steel);
    box(x,2.9,.29,.24,5.8,.045,0x384351);
    box(x,.22,.32,.32,.44,.07,steel);
    for(const s of [-1,1])box(x+s*.09,.29,.37,.04,.04,.04,silver);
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
    box(0,5.62,z,18.8,.32,.1,steel);
    box(0,5.43,z,18.8,.08,.24,0x354354);
  }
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
    for(const s of [-1,1])box(x+s*.21,4.8,0,.025,.06,6.72,silver);
    rod([x,5,3],[x+.37,5.6,3],.038,ink);
  }
  const lamp=kit.frame(kit.root,-6.8,3.56,9.05,Math.PI);
  lamp.box(0,0,0,1.23,.366,.155,ink);
  lamp.label('非常口   →',0,0,.09,1.154,.306,'#098463');
  pad(f,kit.low);
}

function pad({box,tube,pool}:Frame,low:boolean){
  for(const s of [-1,1]){
    box(2.05*s,.009,0,.095,.016,6.54,steel);
    box(2.102*s,.006,0,.02,.012,6.54,ink,0,0,0,-s*.43);
    box(0,.009,3.22*s,4.08,.015,.09,steel);
    for(let j=-4;j<=4;j++){
      box(s*1.98,.013,.69*j,.032,.015,.59,ice,1.14);
      tube(s*2.05,.02,.69*j,.03,.008,.03,silver);
      if(Math.abs(j)<3)box(.79*j,.01,s*3.15,.65,.014,.025,amber,1.1);
    }
    for(let j=-30;j<=30;j++)box(s*1.87,.008,j*.1,j%5?.039:.108,.006,.012,silver);
    for(const z of [-1.45,1.45]){
      box(.89*s,.002,z,.65,.004,.89,0x38414d);
      for(const d of [-1,1])box(.89*s+.3*d,.006,z,.022,.005,.86,steel);
    }
    box(3.89*s,.004,3.67,1.054,.007,.721,steel);
    box(3.89*s,.009,3.67,.994,.004,.655,ink);
    for(let j=-6;j<=6;j++)box(3.89*s+.072*j,.014,3.67,.041,.008,.552,steel);
    box(5.6*s,.005,0,.29,.009,16,ink);
    for(let i=-63;i<=63;i++)box(5.6*s,.012,i*.125,.31,.01,.051,steel);
    if(low)pool(1.95*s,0,.46,8,ice,.022);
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
