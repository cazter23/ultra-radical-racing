import { amber, ice, ink, red, silver, steel, type Kit } from './meetKit';
import { seeded } from './city';
import * as T from 'three';

export function club(kit:Kit){
  const {box,tube,rod,ball,pool,node}=kit.frame(kit.root,-8.88,0,6.91,Math.PI/2);
  for(let i=-1;i<=1;i++){
    box(i,.27,.48,.99,.49,.924,0x714334);
    box(i,.753,.14,.981,.744,.273,0x854e39,0,.107);
    box(i,.526,.61,.942,.1,.75,0x92593e);
    for(const s of [-1,1])ball(i+s*.22,.79,.278,.046,.046,.045,ink);
  }
  for(const x of [-1.55,1.55])box(x,.431,.45,.15,.81,.929,0x643e31);
  box(0,.426,1.51,1.39,.065,.533,0x956542);
  for(const s of [-1,1]){
    box(.55*s,.2,1.51,.07,.4,.44,ink);
    tube(.41*s,.57,1.51,.104,.214,.104,s===1?red:steel);
    tube(.41*s,.682,1.51,.105,.013,.105,silver);
  }
  tube(0,.554,1.54,.192,.19,.192,0xeee1b8);
  tube(0,.627,1.54,.2,.042,.2,red);
  for(const x of [-.029,.029])rod([x,.55,1.53],[x+.14,.86,1.54],.009,0xce9a63);
  for(const s of [-1,1]){
    const x=s*2.04;
    box(x,.569,.94,.69,.086,.51,steel);
    box(x,1,.71,.661,.354,.067,steel);
    for(const d of [-1,1]){
      rod([x+d*.319,0,1.29],[x+d*.319,1.18,.727],.042,ink);
      rod([x+d*.319,0,.63],[x+d*.319,.58,1.13],.042,ink);
    }
  }
  pool(0,.8,6.81,3.36);
  const v=kit.frame(node,-.81,0,0);
  v.box(0,1.54,.12,2.72,.078,.43,steel);
  for(let j=0;j<3;j++){
    const x=-.8+j*.59;
    v.box(x,1.632,.18,.286,.095,.224,ink);
    v.tube(x,1.762,.18,.063,.26,.063,amber);
    v.ball(x,1.936,.18,.309,.254,.239,amber);
  }
  v.box(.92,1.735,.2,.572,.309,.234,ink);
  for(const x of [.76,1.08])v.tube(x,1.74,.329,.179,.056,.179,steel,0,Math.PI/2);
  v.rod([1,1.86,.169],[1.24,2.196,.178],.015,silver);
  const a=kit.frame(kit.root,6.78,0,8.93,Math.PI);
  for(let j=0;j<3;j++){
    const x=j*.715-1.36;
    a.box(x,1.1,.14,.701,2.2,.57,0x344e59);
    for(let k=0;k<6;k++)a.box(x,1.71+k*.056,.435,.49,.023,.03,ink);
    a.box(x+.227,1.068,.449,.044,.23,.05,silver);
    a.label(['REDSHIFT','APEX 01','PIXEL RIOT'][j],x,1.56,.452,.559,.142,['#9e3027','#1b2635','#561966'][j]);
    a.label('新海  330    '+(771+j),x,.64,.45,.478,.16,'#e7dcb7','#1a381b');
    a.ball(x,2.46,.19,.56,.533,.555,j===1?red:silver);
    a.box(x,2.478,.406,.435,.138,.11,ink);
  }
  a.box(-.648,1.24,.509,.477,.824,.143,0x993829);
  for(const s of [-1,1])a.box(-.648+s*.319,1.243,.56,.178,.769,.145,0xa4432e,0,0,0,s*.249);
  a.label('KORU',-.648,1.4,.596,.414,.112);
  a.box(1.367,1.173,.269,1.348,2.346,.803,0xa22c29);
  a.label('NAMI    自動販売機',1.367,2.104,.688,1.25,.29,'#f0efdc','#9e3321');
  a.box(1.367,1.419,.684,1.19,.962,.04,ice,1.1);
  for(let j=0;j<3;j++)for(let i=0;i<8;i++){
    const x=.88+i*.14,y=1.137+j*.294;
    a.tube(x,y,.749,.102,.217,.106,[red,amber,steel,0x287783][(i+j)%4]);
    a.tube(x,y,.749,.107,.074,.107,silver);
  }
  a.box(1.367,.395,.688,.814,.289,.058,ink);
  a.pool(1.37,.84,2.1,2,ice);
  const ticker=kit.frame(a.node,1,.797,.701,0,true);
  ticker.box(0,0,0,.227,.052,.027,ice,1);
  if(!kit.low)kit.ticks.push(t=>ticker.node.position.x=1.36+.45*Math.sin(t*.64));
  const rear=kit.frame(kit.root,4.65,0,-13.09);
  rear.label('KORU    /    新海自動車整備',0,3.57,.24,7.36,.945,'#6f281d','#f1e3c7');
  for(let j=-2;j<=2;j++){
    rear.ring(j*1.29,2.28,.24,.64,.64,.46,ink);
    for(let k=0;k<3;k++)rear.box(j*1.29+.14*Math.sin(k*2.094),2.28+.14*Math.cos(k*2.094),.24,.042,.319,.04,steel,0,0,0,-k*2.094);
    rear.box(j*1.29,1.13,.28,1.197,.544,.234,j%2?red:steel,0,0,0,j*.084);
  }
  if(kit.low)return;
  const r=seeded(134),coords=[];
  for(let j=0;j<83;j++)coords.push(-8+r()*6,1.07+r()*1.02,-8.6+r()*.87);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  const dust=new T.Points(geo,new T.PointsMaterial({color:0xffeab6,size:.018,transparent:true,opacity:.24,depthWrite:false}));
  kit.root.add(dust);
  kit.ticks.push(t=>{dust.position.x=.156*Math.sin(t*.26);dust.position.y=.065*Math.sin(t*.81);});
}
