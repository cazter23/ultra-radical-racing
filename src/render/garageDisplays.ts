import * as T from 'three';
import type { CarStats } from '../car/carStats';
import { ROSTER, getCar, carRatings, type CarClassId } from '../car/cars';
import { seeded } from './city';
import { CREWS } from '../car/crews';
import { TUNE_SLOTS, type resolveLoadout } from '../car/customization';
import { SHINKAI_BAY_TRACK } from '../track/shinkaiBayDef';
import { canvasMap, ink, steel, ice, type Kit } from './meetKit';

type Preview=ReturnType<typeof resolveLoadout>;
type Pen=CanvasRenderingContext2D;
const half=Math.PI/2;
const PROFILE_BY_CAR: Readonly<Record<string, { roof: number; h: number }>> = {
  'shinkai-rs': { roof: 19, h: 29 },
  'kanjo-r': { roof: 11, h: 36 },
  'breaker-gt': { roof: 24, h: 30 },
  'strada-evo': { roof: 17, h: 33 },
  'vector-s': { roof: 31, h: 26 },
  'solstice-lm': { roof: 35, h: 25 },
};
const PROFILE_BY_CLASS: Record<CarClassId, { roof: number; h: number }> = {
  street: { roof: 19, h: 29 },
  tuner: { roof: 24, h: 30 },
  super: { roof: 31, h: 26 },
};
export function silhouetteFor(id: string): { roof: number; h: number } {
  if (Object.hasOwn(PROFILE_BY_CAR, id)) return PROFILE_BY_CAR[id];
  return PROFILE_BY_CLASS[getCar(id).class] ?? PROFILE_BY_CLASS.street;
}
type Shape = {
  tail: 'hatch'|'sedan'|'fastback'|'open'|'mid';
  pillar: number;
  hood: number;
  nose: number;
  wing: number;
};
const shapes: Record<string,Shape> = {
  'shinkai-rs':      {tail:'sedan',    pillar:62, hood:82, nose:11, wing:3},
  'kanjo-r':         {tail:'hatch',    pillar:64, hood:88, nose:14, wing:3},
  'breaker-gt':      {tail:'fastback', pillar:53, hood:71, nose:14, wing:4},
  'strada-evo':      {tail:'sedan',    pillar:65, hood:85, nose:13, wing:10},
  'vector-s':        {tail:'mid',      pillar:69, hood:94, nose:6,  wing:3},
  'solstice-lm':     {tail:'mid',      pillar:64, hood:92, nose:7,  wing:12},
  'kitsune':         {tail:'fastback', pillar:64, hood:81, nose:9,  wing:5},
  'sora-spyder':     {tail:'open',     pillar:69, hood:85, nose:10, wing:0},
  'bayside-280':     {tail:'fastback', pillar:50, hood:65, nose:12, wing:0},
  'ronin-rx':        {tail:'fastback', pillar:60, hood:78, nose:8,  wing:8},
  'kurogane-tourer': {tail:'hatch',    pillar:72, hood:89, nose:13, wing:2},
  'koru-spec-v':     {tail:'sedan',    pillar:58, hood:77, nose:12, wing:7},
  'sirocco':         {tail:'fastback', pillar:53, hood:72, nose:7,  wing:0},
  'velune-45':       {tail:'fastback', pillar:66, hood:87, nose:8,  wing:2},
  'helios-9':        {tail:'mid',      pillar:74, hood:96, nose:5,  wing:7},
};

const ivory='#fff1d5', mint='#65e5b1', orange='#ff7138';
function line(c:Pen,x:number,y:number,u:number,v:number){
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke();
}
function topSpeedKmh(stats: CarStats): number {
  const a = stats.accel / (stats.maxSpeed * stats.maxSpeed);
  const b = stats.drag;
  const topMs = (-b + Math.sqrt(b * b + 4 * a * stats.accel)) / (2 * a);
  return Math.round(topMs * 3.6);
}

export function profile(c:Pen,id:string,x:number,y:number,w:number,color:string){
  const dims=silhouetteFor(id);
  const {tail,pillar,hood,nose,wing}=shapes[id] ?? shapes['shinkai-rs'];
  const wagon=id==='kurogane-tourer', hatch=tail==='hatch';
  const roof=wagon ? 8 : dims.roof, h=wagon ? 34 : dims.h;
  const belt=tail==='mid' ? 14 : 16;
  c.save(); c.translate(x,y); c.scale(w/124,w/124);
  c.fillStyle=color; c.strokeStyle='#bcdaef'; c.lineWidth=.65;
  c.beginPath(); c.moveTo(1,1); c.lineTo(0,-belt);
  if(tail==='open'){
    c.lineTo(30,-18); c.lineTo(39,-25); c.lineTo(43,-25);
    c.lineTo(46,-16); c.lineTo(hood-5,-16); c.lineTo(pillar-3,-h);
  }else{
    if(tail==='sedan') c.lineTo(roof-6,-belt-2);
    else if(hatch) c.lineTo(2,-h+5);
    c.quadraticCurveTo(roof+2,-h,roof+9,-h);
    c.bezierCurveTo(pillar,-h-1,pillar,-h,hood,-belt);
  }
  c.quadraticCurveTo(107,-belt,122,-nose);
  c.lineTo(124,1); c.lineTo(112,1);
  c.arc(99,1,13,0,-Math.PI,true);
  c.lineTo(37,1); c.arc(24,1,13,0,-Math.PI,true);
  c.closePath(); c.fill(); c.stroke();
  if(wing){
    const top=hatch ? -h : -belt;
    c.fillRect(6,top-wing,2,wing+1);
    c.fillRect(-1,top-wing-1,15,2);
  }
  if(id==='solstice-lm') c.fillRect(47,-h-3,14,4);
  if(tail!=='open'){
    c.fillStyle='#162533'; c.beginPath();
    c.moveTo(hatch ? 8 : roof-2,-belt);
    c.lineTo(roof+6,-h+3);
    c.quadraticCurveTo(pillar,-h+1,hood-6,-belt);
    c.fill();
    c.strokeStyle=color; c.lineWidth=2;
    line(c,pillar-15,-h+1,pillar-18,-belt+1);
    if(wagon) line(c,29,-h+2,28,-belt);
  }
  c.lineWidth=1; c.strokeStyle='#ffffff99';
  line(c,8,-belt+2,108,-12);
  c.strokeStyle='#141b29aa'; line(c,39,-2,84,-3);
  if(tail==='mid'){
    c.fillStyle='#152434';
    c.beginPath(); c.moveTo(37,-12); c.lineTo(53,-11); c.lineTo(40,-4); c.fill();
  }
  c.fillStyle=orange; c.fillRect(1,-belt+2,8,3);
  c.fillStyle=ivory; c.fillRect(114,-nose,8,2);
  for(const px of [24,99]){
    for(const [r,fill] of [[11,'#080d15'],[7,'#bed1de'],[5,'#354453'],[2,ivory]] as const){
      c.fillStyle=fill; c.beginPath(); c.arc(px,1,r,0,Math.PI*2); c.fill();
    }
  }
  c.restore();
}

function map(c:Pen){
  const rand=seeded(71);
  c.fillStyle='#906343';c.fillRect(0,0,1024,512);
  for(let i=0;i<2400;i++){
    c.fillStyle=i%2 ? '#4b261948' : '#ffd6a536';
    c.fillRect(rand()*1024,rand()*512,3+rand()*6,2+rand()*2);
  }
  c.fillStyle='#d8ccac';c.fillRect(12,12,490,488);
  c.fillStyle='#283841';c.font='bold 20px monospace';c.fillText('N',64,415);
  c.beginPath();c.moveTo(70,421);c.lineTo(86,470);c.lineTo(70,459);c.lineTo(54,470);c.fill();
  c.fillStyle='#b43528';c.fillRect(122,449,28,6);
  c.fillStyle='#342f32';c.font='bold 34px sans-serif';c.fillText('新海湾   NIGHT RUN    /    07',31,54);
  c.save();c.translate(226,238);c.scale(.55,.55);c.lineWidth=11;
  SHINKAI_BAY_TRACK.route.forEach(({edgeId},i)=>{
    const edge=SHINKAI_BAY_TRACK.edges.find(e=>e.id===edgeId)!;
    c.strokeStyle=['#b43528','#265672','#242832'][Math.floor(i/6)%3];
    for(const p of edge.plan){
      c.beginPath();
      if(p.kind==='line'){c.moveTo(...p.from);c.lineTo(...p.to);}
      else if(p.kind==='arc')c.arc(...p.center,p.radius,p.startAngle,p.startAngle+p.sweep,p.sweep<0);
      else {const [a,b,d,e]=p.controls;c.moveTo(...a);c.bezierCurveTo(...b,...d,...e);}
      c.stroke();
    }
  });
  c.restore();
  for(let i=0;i<6;i++){
    const crew=CREWS[i%3],x=518+i%2*243,y=21+Math.floor(i/2)*161;
    c.save();c.translate(x,y);c.rotate(i%2?.042:-.024);
    c.fillStyle='#f4efda';c.fillRect(0,0,225,149);
    c.fillStyle='#'+crew.ink.toString(16).padStart(6,'0');c.fillRect(6,6,213,116);
    c.fillStyle='#fff';c.font='italic bold 21px sans-serif';c.fillText(crew.name,15,33);
    profile(c,ROSTER[i],19,95,181,'#'+crew.primary.toString(16).padStart(6,'0'));
    c.fillStyle='#141820';c.font='bold 19px sans-serif';c.fillText(getCar(ROSTER[i]).name,11,142);
    c.fillStyle='#ead7aabf';
    for(const x of [14,210]){
      c.save();c.translate(x,10);c.rotate(x<100 ? -.64 : .64);
      c.fillRect(-27,-7,54,14);c.restore();
    }
    c.fillStyle='#b43c2a';c.beginPath();c.arc(111,7,6,0,7);c.fill();c.restore();
  }
  c.font='italic 22px cursive';c.fillStyle='#a12427';
  c.fillText('S1   →    S2    →    S3     23:40',164,461);
}

function grid(c:Pen,h:number,pitch:number,base='#0b1420'){
  c.fillStyle=base; c.fillRect(0,0,1024,h);
  c.fillStyle='#abdcff14';
  for(let x=0;x<1024;x+=pitch)c.fillRect(x,0,1,h);
  for(let y=0;y<h;y+=pitch)c.fillRect(0,y,1024,1);
}

function identity(c:Pen,{car,stats,paint}:Preview){
  grid(c,249,5,'#0e1622');
  c.fillStyle=orange; c.fillRect(0,0,16,249);
  c.strokeStyle='#a6bece'; c.lineWidth=2;
  for(const x of [33,1004])for(const y of [19,229]){
    line(c,x-8,y,x+8,y); line(c,x,y-8,x,y+8);
  }
  c.font='bold 26px monospace';
  c.fillStyle=orange; c.fillText('BAY 07 WORKS',53,48);
  c.fillStyle=ivory; c.fillText(car.marque.name.toUpperCase(),284,48,345);
  c.font='italic 900 91px sans-serif';
  c.fillText(car.name.toUpperCase(),43,152,595);
  c.font='bold 25px monospace';
  c.fillStyle='#bcd5e7';
  c.fillText((car.class+'   /   '+car.model).toUpperCase(),51,213,578);
  c.fillStyle='#476176'; c.fillRect(662,29,2,191);
  profile(c,car.id,696,134,285,'#'+paint.base.toString(16).padStart(6,'0'));
  const stockTop=topSpeedKmh(car.stats), currentTop=topSpeedKmh(stats);
  c.font='bold 20px monospace'; c.fillStyle=ivory;
  c.fillText('STOCK     CURRENT   KM/H',696,191);
  c.font='bold 32px monospace';
  c.fillText(String(stockTop),696,226);
  c.fillStyle=currentTop>stockTop ? mint : ivory;
  c.fillText(String(currentTop),818,226);
}

// Illustrative wheel output, normalized to the roster. Power follows torque × rpm.
function dyno(c:Pen,{stats,car}:Preview){
  c.save(); c.translate(530,149);
  c.lineWidth=2; c.strokeStyle='#42576b';
  for(let i=0;i<=8;i++)line(c,i*57,0,i*57,190);
  for(let i=0;i<=5;i++)line(c,0,i*38,456,i*38);
  c.font='bold 23px monospace';
  c.fillStyle=mint; c.fillText('TORQUE',0,-14);
  c.fillStyle=orange; c.fillText('POWER',127,-14);
  c.fillStyle=ivory; c.fillText('RPM × 1K',338,-14);
  for(let i=0;i<=8;i+=2)c.fillText(String(i),i*57-6,216);
  const boost=stats.extraAccel/car.stats.extraAccel-1;
  const grip=stats.grip/car.stats.grip-1;
  const slip=stats.maxSlip-car.stats.maxSlip;
  const peak=Math.max(.32,Math.min(.68,.44+.16*(stats.maxSpeed/80-1)+.14*boost));
  const output=Math.min(.92,.58*(stats.accel/36)**.52+.20*boost+.14*grip-.24*slip);
  for(const power of [false,true]){
    c.strokeStyle=power ? orange : mint; c.lineWidth=6;
    c.beginPath();
    for(let i=0;i<=96;i++){
      const t=i/96;
      const torque=Math.max(0,output*(1-1.55*(t-peak)**2)*(1-.58*Math.exp(-9*t)));
      const level=power ? torque*1.38*t : torque;
      const normalized=level/(1+Math.max(0,level-.82)*1.6);
      const y=190-172*Math.min(.98,normalized);
      if(i===0)c.moveTo(0,y); else c.lineTo(456*t,y);
    }
    c.stroke();
  }
  c.restore();
}

function diagnostics(c:Pen,preview:Preview){
  const {car,stats,slots}=preview;
  grid(c,633,32);
  c.fillStyle=orange; c.fillRect(0,0,15,86);
  c.fillStyle=ivory; c.font='bold 46px monospace';
  c.fillText('BAY 07   /   DYNO & SETUP',38,61);
  c.fillStyle=mint; c.font='bold 26px monospace'; c.fillText('● LIVE',875,55);
  c.fillStyle='#42576b'; c.fillRect(36,86,950,2); c.fillRect(485,112,2,478);
  const stock=carRatings(car), ratings=carRatings({...car,stats});
  (['speed','acceleration','handling','drift'] as const).forEach((key,i)=>{
    const y=166+i*119, value=ratings[key];
    c.font='bold 39px monospace'; c.fillStyle=ivory;
    c.fillText(key==='acceleration' ? 'ACCEL' : key.toUpperCase(),38,y);
    c.fillStyle=value>stock[key] ? mint : ivory;
    c.fillText(String(value).padStart(2,'0'),398,y);
    for(let j=0;j<10;j++){
      c.fillStyle=j>=value ? '#314152' : j>=stock[key] ? mint : '#efdfbf';
      c.fillRect(39+j*41,y+18,34,27);
    }
  });
  dyno(c,preview);
  TUNE_SLOTS.forEach((key,i)=>{
    const x=526+i%2*238, y=398+Math.floor(i/2)*103;
    const tier=(slots[key] ?? '').split(':')[1] || 'stock';
    c.fillStyle='#172639'; c.fillRect(x,y,222,91);
    c.fillStyle='#b1c8de'; c.font='bold 24px monospace';
    c.fillText(key.toUpperCase(),x+14,y+30);
    c.fillStyle=tier==='stock' ? ivory : mint; c.font='bold 36px monospace';
    c.fillText(tier.toUpperCase(),x+13,y+72);
  });
}

function instrument(c:Pen,title:string){
  grid(c,512,20);
  c.fillStyle=orange; c.fillRect(32,32,13,48);
  c.fillStyle=ivory; c.font='bold 54px monospace'; c.fillText(title,68,75);
  c.fillStyle='#56768b'; c.fillRect(32,99,960,2);
}

function alignment(c:Pen){
  instrument(c,'T7  /  CAMBER');
  c.save(); c.translate(287,304);
  c.strokeStyle='#85aac7'; c.lineWidth=4;
  c.strokeRect(-82,-153,164,306);
  c.strokeRect(-67,-75,134,154);
  line(c,-67,-75,67,79); line(c,67,-75,-67,79);
  c.setLineDash([10,8]); line(c,0,-182,0,182); c.setLineDash([]);
  for(const end of [-1,1]){
    line(c,-138,end*111,138,end*111);
    for(const s of [-1,1]){
      c.save(); c.translate(s*138,end*111);
      c.strokeStyle=mint;
      c.beginPath(); c.arc(0,0,63,-2.42,-.72); c.stroke();
      line(c,0,-70,0,-54);
      c.rotate(-s*(end<0 ? .19 : .11));
      c.fillStyle='#21394a'; c.fillRect(-23,-45,46,90); c.strokeRect(-23,-45,46,90);
      for(let j=-2;j<=2;j++)line(c,-17,j*15,17,j*15);
      c.restore();
    }
  }
  c.restore();
  for(const [i,label] of ['FRONT','REAR','TOE'].entries()){
    const y=202+105*i;
    c.font='bold 39px monospace'; c.fillStyle=ivory; c.fillText(label,559,y);
    c.fillStyle=mint; c.font='bold 54px monospace';
    c.fillText(['-2.4°','-1.8°','0.05°'][i],786,y);
  }
}

function fabrication(c:Pen){
  instrument(c,'VOLTIDE  /  PRINT');
  // Loft an intake bell into a narrow duct, with longitudinal tool paths.
  function section(t:number,a:number){
    const flare=(1-t)**3;
    return [154+390*t+(42+43*flare)*Math.cos(a),
      274-64*t+(55+73*flare)*Math.sin(a)] as const;
  }
  c.lineWidth=2;
  for(let i=0;i<=16;i++){
    c.strokeStyle=i%4 ? '#578aad' : '#bfe4ff';
    c.beginPath();
    for(let j=0;j<=48;j++){
      const [px,py]=section(i/16,j*Math.PI/24);
      if(j===0)c.moveTo(px,py); else c.lineTo(px,py);
    }
    c.stroke();
  }
  c.strokeStyle=mint;
  for(let i=0;i<12;i++){
    c.beginPath();
    for(let j=0;j<=32;j++){
      const [px,py]=section(j/32,i*Math.PI/6);
      if(j===0)c.moveTo(px,py); else c.lineTo(px,py);
    }
    c.stroke();
  }
  c.fillStyle=ivory; c.font='bold 33px monospace'; c.fillText('NOZZLE',688,176);
  c.font='bold 63px monospace'; c.fillStyle=orange; c.fillText('265°C',684,251);
  c.fillStyle=ivory; c.font='bold 31px monospace';
  c.fillText('INTAKE / A07',687,328); c.fillText('LAYER 184/256',687,388);
  c.fillStyle='#33485c'; c.fillRect(42,437,940,24);
  c.fillStyle=mint; c.fillRect(42,437,940*184/256,24);
}

export function displays(kit:Kit){
  function panel(name:string,x:number,y:number,z:number,yaw:number,w:number,h:number,draw:(c:Pen)=>void,paper=false){
    const f=kit.frame(kit.root,x,y,z,yaw);
    f.box(0,0,-.086,w+.112,h+.117,.15,ink);
    f.box(0,0,-.24,.176,h,.24,steel);
    if(!paper){
      f.rod([0,-h*.45,-.17],[.22,-h*.74,-.17],.03,ink);
      f.box(w*.45,-h*.5-.029,.002,.077,.019,.024,ice,1.36);
    }
    const tex=canvasMap(1024,Math.round(1024*h/w),draw);
    const plane=new T.Mesh(new T.PlaneGeometry(w,h),paper?new T.MeshStandardMaterial({map:tex}):new T.MeshBasicMaterial({map:tex}));
    plane.name=name;f.node.add(plane);
    return tex;
  }
  const board=panel('Bay identity',-5.65,3.04,-8.93,0,6.08,1.48,()=>{});
  const diag=panel('Bay diagnostics',-1.2,2.03,-8.88,0,2.04,1.26,()=>{});
  panel('Club board',-8.83,2.98,6.89,half,3.34,1.67,map,true);
  panel('Alignment',-8.71,2.65,3.42,half,1.84,.92,alignment);
  panel('Fabrication',8.61,2.36,-1,-half,2.22,1.11,fabrication);
  const sweep=kit.frame(kit.root,8.57,2.33,-1,-half,true);
  sweep.box(0,0,0,1.87,.018,.016,ice,1);
  const pulse=kit.frame(kit.root,-1.2,1.48,-8.86,0,true);
  pulse.box(0,0,0,1.81,.021,.01,ice,1);
  const clock=panel('Night desk',1.56,2.26,9.31,Math.PI,2.38,.64,()=>{});
  let minute=-1;
  kit.ticks.push(t=>{
    sweep.node.position.y=2.27+Math.sin(t*.67)*.29;
    pulse.node.scale.x=.68+.25*Math.sin(t*2.64);
    const m=Math.floor(t/60)%60;
    if(m===minute)return;
    minute=m;
    const c=(clock.image as HTMLCanvasElement).getContext('2d')!;
    c.fillStyle='#191e28';c.fillRect(0,0,1024,280);
    c.fillStyle='#ffc57d';c.font='bold 118px monospace';c.fillText('23:'+String(m).padStart(2,'0')+'  雨',37,137);
    c.font='bold 64px monospace';c.fillText('CLOSED   /   夜間受付',45,228);clock.needsUpdate=true;
  });
  let boardKey='';
  let diagKey='';
  return (preview:Preview)=>{
    const {car,stats,slots,paint}=preview;
    const nextBoard=`${car.id}:${paint.base}:${topSpeedKmh(stats)}`;
    if(boardKey!==nextBoard){
      boardKey=nextBoard;
      const c=(board.image as HTMLCanvasElement).getContext('2d')!;
      identity(c,preview);
      board.needsUpdate=true;
    }
    const nextDiag=`${car.id}:${TUNE_SLOTS.map(k=>slots[k] ?? '').join(':')}`;
    if(diagKey!==nextDiag){
      diagKey=nextDiag;
      const d=(diag.image as HTMLCanvasElement).getContext('2d')!;
      diagnostics(d,preview);
      diag.needsUpdate=true;
    }
  };
}
