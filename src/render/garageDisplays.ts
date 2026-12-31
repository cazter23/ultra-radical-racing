import * as T from 'three';
import { ROSTER, getCar, carRatings, type CarClassId } from '../car/cars';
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
export function profile(c:Pen,id:string,x:number,y:number,w:number,color:string){
  const { roof, h } = silhouetteFor(id);
  c.save();c.translate(x,y);c.scale(w/124,w/124);
  c.fillStyle=color;c.beginPath();
  c.moveTo(2,0);c.lineTo(0,-15);c.lineTo(roof,-h);
  c.lineTo(64,-h);c.lineTo(88,-17);c.lineTo(121,-11);c.lineTo(124,0);c.fill();
  c.fillStyle='#0c1823';c.beginPath();c.moveTo(roof+2,-h+3);c.lineTo(63,-h+3);
  c.lineTo(81,-17);c.lineTo(roof-5,-17);c.fill();
  for(const px of [24,99]){
    c.fillStyle='#101823';c.beginPath();c.arc(px,0,12,0,7);c.fill();
    c.fillStyle='#afbecb';c.beginPath();c.arc(px,0,6,0,7);c.fill();
  }
  c.restore();
}

function map(c:Pen){
  c.fillStyle='#d8ccac';c.fillRect(0,0,1024,512);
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
    c.fillStyle='#b43c2a';c.fillRect(106,2,10,10);c.restore();
  }
  c.font='italic 22px cursive';c.fillStyle='#a12427';
  c.fillText('S1   →    S2    →    S3     23:40',164,461);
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
  function diagram(c:Pen,title:string,wheel:boolean){
    c.fillStyle='#09202b';c.fillRect(0,0,1024,512);
    c.fillStyle='#b3f3ed';c.font='bold 58px monospace';c.fillText(title,34,74);
    c.strokeStyle='#69b4c8';c.lineWidth=5;
    for(let i=0;i<12;i++){
      c.beginPath();c.ellipse(290+i*11,288,118,163,wheel?0:i*.19,0,7);c.stroke();
    }
    for(let i=0;i<4;i++)c.strokeRect(627,144+i*73,103+i*64,37);
    c.fillStyle='#f1b652';c.fillRect(41,109,14,339);
  }
  panel('Alignment',-8.71,2.65,3.42,half,1.84,.92,c=>diagram(c,'T7  /  CAMBER',true));
  panel('Fabrication',8.61,2.36,-1,-half,2.22,1.11,c=>diagram(c,'VOLTIDE   /   PRINT',false));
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
    const nextBoard=car.id+':'+paint.base;
    if(boardKey!==nextBoard){
      boardKey=nextBoard;
      const c=(board.image as HTMLCanvasElement).getContext('2d')!;
      c.fillStyle='#101a26';c.fillRect(0,0,1024,256);c.fillStyle='#eda34e';c.fillRect(0,0,18,256);
      c.font='bold 34px monospace';c.fillText('BAY 07    /    '+car.class.toUpperCase()+'    /    新海',46,58);
      c.fillStyle='#e5eef3';c.font='italic 900 98px sans-serif';c.fillText(car.name.toUpperCase(),38,188,625);
      profile(c,car.id,695,172,300,'#'+paint.base.toString(16).padStart(6,'0'));
      board.needsUpdate=true;
    }
    const nextDiag=`${car.id}:${TUNE_SLOTS.map(k=>slots[k] ?? '').join(':')}`;
    if(diagKey!==nextDiag){
      diagKey=nextDiag;
      const d=(diag.image as HTMLCanvasElement).getContext('2d')!;
      d.fillStyle='#0b1b25';d.fillRect(0,0,1024,640);
      d.font='bold 72px monospace';d.fillStyle='#ffd293';d.fillText('07    /    SETUP',45,98);
      const ratings=Object.entries(carRatings({...car,stats}));
      ratings.forEach(([label,rating],i)=>{
        const y=187+i*109;
        d.fillStyle='#bee5ed';d.font='bold 45px monospace';
        d.fillText(label.toUpperCase(),44,y);
        d.fillStyle='#59bacc';d.fillRect(44,y+19,rating*39,21);
      });
      const tuneStep=Math.min(109,Math.floor(436/Math.max(1,TUNE_SLOTS.length)));
      const tuneFont=TUNE_SLOTS.length>4?36:45;
      d.fillStyle='#bee5ed';d.font=`bold ${tuneFont}px monospace`;
      TUNE_SLOTS.forEach((slotKey,i)=>{
        const y=187+i*tuneStep;
        d.fillText(String(slots[slotKey] ?? '').replace(':',' / ').toUpperCase(),524,y,467);
      });
      diag.needsUpdate=true;
    }
  };
}
