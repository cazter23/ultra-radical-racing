import * as T from 'three';
import { amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';
import { distantCar } from './meetLineup';
import { meetCars } from './meetCars';
import { CREWS } from '../car/crews';
import { seeded } from './city';

export function exit(kit:Kit){
  const {box,rod,ring,tube,label,pool}=kit.frame();
  const rand=seeded(7071);
  box(0,5,9.6,19,1.8,.25,0x293643);
  box(-8.8,2.06,9.6,1.3,4.12,.24,steel);
  box(6.84,2.06,9.6,5.35,4.12,.24,0x303a48);
  for(const x of [-8.14,-1.08,4.2]){
    box(x,2.17,9.37,.28,4.34,.34,steel);
    box(x,2.06,9.176,.126,4.12,.06,ink);
    for(let j=0;j<6;j++)box(x,.18+j*.214,9.131,.226,.104,.04,amber,0,0,0,.27);
    box(x,1.56,9.13,.25,.39,.105,ink);
    for(const s of [-1,1])box(x,1.56+s*.08,9.062,.089,.087,.04,s===1?red:ice,1);
  }
  for(const [x,w,n] of [[-4.61,7,7],[1.56,5.24,20]]){
    const y=4.1-n*.205;
    box(x,4.13,9.24,w,.41,.54,ink);
    tube(x,4.12,9.02,.34,w-.12,.34,steel,0,0,0,Math.PI/2);
    box(x+w/2-.37,4.12,8.86,.56,.42,.28,0x98543e);
    for(let j=0;j<n;j++){
      box(x,4-j*.205,9.54,w,.208,.146,0x354352);
      box(x,3.917-j*.205,9.45,w,.033,.065,0x52606c);
    }
    box(x,y+.048,9.46,w,.11,.27,ink);
    for(const d of [0,.065])rod([x+w/2-.41+d,4,8.94],[x+w/2-.41+d,1.66,8.94],.016,silver);
    label(x<0?'新海湾   ↗    SHINKAI   P.A.':'搬入口    /    SERVICE',x,4.76,9.435,w*.8,.64,x<0?'#126052':'#232732','#f0edcf',Math.PI);
  }
  box(-4.6,.01,9.18,6.86,.015,.41,ink);
  for(let i=0;i<78;i++)box(-7.94+.086*i,.023,9.18,.034,.018,.38,steel);
  pool(-4.64,8.28,7,4,amber);
  box(6.94,3.28,9.43,2.08,2.03,.17,ink);
  const fan=kit.frame(kit.root,6.94,3.28,9.247,0,true);
  for(let j=0;j<3;j++)fan.box(0,0,0,.182,1.71,.082,steel,0,0,0,j*Math.PI/3);
  for(let j=0;j<6;j++)ring(6.94,3.28,9.13,.32+j*.3,.32+j*.3,.16,steel);
  for(let j=-4;j<=4;j++)box(6.94+j*.21,3.28,9.08,.029,1.87,.03,steel);
  kit.ticks.push(t=>fan.node.rotation.z=t*1.48);
  // A shallow exterior set, separate from the menu stage.
  box(-5,-.115,25,87,.216,31,0x162333);
  const sky=new T.MeshBasicMaterial({color:0x182639});
  const horizon=new T.Mesh(new T.BoxGeometry(142,26,.4),sky);
  horizon.position.set(-5,12,38);kit.root.add(horizon);
  for(let j=-4;j<=4;j++){
    const x=j*3.48;
    box(x,.011,14,.086,.013,5.8,0xa6b2ad);
    tube(x, .48,10.64,.15,.96,.15,0xb35d26);
    tube(x,.78,10.64,.161,.1,.161,warm,1);
    pool(x,11,.41,3.9,amber);
  }
  for(let i=0;i<28;i++){
    const x=rand()*19-15,z=10+rand()*6;
    pool(x,z,.22+rand(),1+rand()*4,i%3?ice:red,.019);
  }
  const cars=[[-10,14,2.27],[-2,14,-2.88]];
  if(kit.low)cars.forEach(([x,z,a],i)=>distantCar(kit.frame(kit.root,x,0,z,a),CREWS[i].primary,!!i,CREWS[i].accent));
  else kit.root.add(...meetCars(undefined,cars.map(([x,z,yaw],i)=>({x,z,y:0,yaw,crew:CREWS[i]}))));
  for(const [x,z] of cars)pool(x,z,4,6);
  box(-5,3.96,25,89,.86,5,0x354254);
  box(-5,4.6,22.48,89,.42,.24,steel);
  box(-5,4.31,22.34,89,.061,.085,amber,1.32);
  for(let i=-3;i<=3;i++){
    const x=i*12;
    box(x,1.8,24,1.37,3.6,2,steel);
    box(x,3.247,24,4.2,.591,2.8,steel);
    box(x,1,21,12,.153,.16,steel);
    box(x,.61,21,.17,1.22,.137,steel);
    label('E7   首都線   ↑',x,3.61,22.18,4.34,1.08,'#116855','#ebffe4',Math.PI);
  }
  for(let i=0;i<24;i++){
    const x=-43+i*3.5,h=6+rand()*12;
    box(x,h/2,34,3.46,h,4,0x374961);
    for(let j=0;j<13;j++)box(x+2*rand()-1,rand()*(h-.3),31.94,1,.21,.049,j%2?warm:ice,.3+rand());
  }
  // A low ribbon of moving road lights is visible through the opening at eye height.
  for(let j=0;j<3;j++){
    const m=kit.frame(kit.root,0,4.97,23+j*.61,0,true);
    m.box(0,0,0,3.6,.56,1.43,ink);
    m.box(1.78,0,-.66,.22,.22,.26,ice,2);
    m.box(-1.78,0,-.66,.21,.17,.25,red,1.9);
    if(!kit.low)m.box(1.5,-4.95,-10,.07,.006,2.38,ice,.25);
    kit.ticks.push(t=>m.node.position.x=((t*(8+j)+j*26)%78)-39);
  }
  if(!kit.low)for(let j=0;j<6;j++){
    const drop=kit.frame(kit.root,-7.48+j*1.12,0,9.81,0,true);
    drop.box(0,0,0,.009,.128,.009,ice,.82);
    const ripple=kit.frame(kit.root,drop.node.position.x,.026,9.81,0,true);
    ripple.ring(0,0,0,.37,.37,.038,ice,.43,Math.PI/2);
    kit.ticks.push(t=>{
      const phase=(t*(.41+j*.024)+j*.39)%1;
      drop.node.position.y=2.57-5.4*phase*phase;
      drop.node.visible=phase<.69;
      ripple.node.visible=phase>=.69;
      ripple.node.scale.setScalar(Math.max(.01,(phase-.68)*3));
    });
  }
  return (day:boolean)=>sky.color.setHex(day?0xadcbdc:0x203652);
}
