import * as T from 'three';
import { seeded } from './city';
import { distantCar } from './meetLineup';
import { amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';

const roadZ=(x:number)=>-29+.003*x*x;
function expressway(kit:Kit) {
  const {box,tube,rod,label}=kit.frame();
  for(let x=-60;x<=60;x+=6) {
    const angle=-Math.atan(.006*x);
    const f=kit.frame(kit.root,x,0,roadZ(x),angle);
    f.box(0,8.68,0,6.52,.62,9.4,0x777f88);
    for(const z of [-3.7,-1.5,1.5,3.7]) {
      f.box(0,7.93,z,6.46,.93,.27,0x42566a);
      f.box(0,7.5,z,6.5,.12,.76,steel);
    }
    f.box(0,9.24,4.68,6.46,.54,.25,steel);
    f.box(0,9.54,4.68,6.46,.08,.38,silver);
    f.box(0,8.52,4.75,6.46,.095,.07,amber,1.22);
    f.box(0,8.78,4.75,.07,1.25,.06,ink);
    f.rod([-3.24,8,4.55],[3.24,8,4.55],.2,steel);
    if(x%18===0) {
      f.box(0,3.64,0,2.26,7.28,2.42,0x848482);
      f.box(0,7,0,2.5,.87,9,steel);
      for(const s of [-1,1]) f.rod([0,4.65,0],[0,7,3.57*s],.8,steel,0,true);
      f.tube(1.25,3.6,1.1,.23,7.2,.23,steel);
      f.tube(0,11.56,4.48,.119,4.46,.119,steel);
      f.rod([0,13.78,4.48],[0,14.1,3.01],.114,silver);
      f.box(0,14.1,2.99,.49,.17,1.12,amber,4);
    }
    if(Math.abs(x)>20) for(let j=0;j<3;j++){
      f.box(j*2-2,10.53,4.59,1.94,2,.1,0x344756);
      f.box(j*2-3,10.53,4.6,.092,2.14,.19,silver);
    }
  }
  for(const x of [-17,4]) tube(x,5.43,-23,.19,10.86,.19,steel);
  for(const y of [10.14,10.84]) rod([-17,y,-23],[4,y,-23],.14,steel);
  for(let j=0;j<21;j++) rod([-17+j,10.14,-23],[-16+j,10.84,-23],.072,steel);
  for(const [x,text,sub] of [[-12,'↖  黒潮ふ頭','Kuroshio Pier   2 km'],[-4.7,'↑  新海環状線','C1   Shinkai Loop']] as const) {
    box(x,10.51,-22.81,6.8,2.4,.22,silver);
    label(text,x,10.93,-22.68,6.62,1.4,'#006245');
    label(sub,x,9.78,-22.68,6.62,.9,'#006245');
  }
  for(let i=0;i<(kit.low?2:6);i++){
    const dir=i%2?1:-1;
    const car=kit.frame(kit.root,0,9,0,0,true);
    distantCar(car,[steel,red,silver][i%3],i%3===0,ink);
    const sweep=kit.frame(kit.root,0,8.87,0,0,true);
    sweep.box(0,0,0,3.95,.047,.08,dir>0?warm:amber,.85);
    kit.ticks.push(t=>{
      const x=dir*((t*(9+i*.54)+i*21)%126-63);
      car.node.position.set(x,9,roadZ(x)+dir*2);
      car.node.rotation.y=dir*Math.PI/2-Math.atan(.006*x);
      sweep.node.position.set(x,8.87,roadZ(x)+4.77);
      sweep.node.rotation.y=-Math.atan(.006*x);
    });
  }
}

function skyline(kit:Kit) {
  const {box,rod,tube}=kit.frame();
  const rnd=seeded(1407);
  for(let i=0;i<32;i++){
    const x=(i%16-8)*11+rnd()*4,z=-49-Math.floor(i/16)*35-rnd()*15;
    const h=9+Math.floor(rnd()*(i<16?19:38)),w=6+rnd()*5;
    box(x,h/2,z,w,h,9,0x202e44);
    box(x,h+.66,z,3,1.32,4,steel);
    for(let level=1;level<h/2;level++) {
      if(level%3===0) box(x,level*2,z+4.52,w,.18,.09,steel);
      for(let j=0;j<5;j++) if(rnd()<.48)
        box(x+(j-2)*w*.18,level*2-.8,z+4.56,w*.117,.68,.045,rnd()<.54?ice:warm,.15+rnd()*.95);
    }
    if(i%3===0) {
      tube(x,h+3,z,.16,5,.16,steel);
      const beacon=kit.frame(kit.root,x,h+5.5,z,0,true);
      beacon.ball(0,0,0,.4,.4,.4,red,5);
      kit.ticks.push(t=>{beacon.node.visible=Math.sin(t*2+i)>.2;});
    }
  }
  for(const x of [-29,17,26]){
    const z=-42;
    box(x,9,z,1.04,18,1.04,red);
    rod([x-6,15,z],[x+11,21,z],.54,red,0,true);
    rod([x-5,15.42,z],[x,23,z],.117,silver);
    rod([x,23,z],[x+11,21,z],.117,silver);
    rod([x,18,z],[x,23,z],.32,red);
    box(x+11,21,z,.29,.25,.32,red,4);
  }
  // Pair of cable-stayed bridge towers on the port side.
  for(const x of [-46,-18]){
    for(const dz of [0,-3]){
      rod([x-2,0,-64+dz],[x,25,-64+dz],.71,silver,0,true);
      rod([x+2,0,-64+dz],[x,25,-64+dz],.71,silver,0,true);
      for(let j=1;j<8;j++) for(const side of [-1,1])
        rod([x,25-j*.72,-64+dz],[x+side*j*1.86,12,-64+dz],.072,ice,.72);
    }
    box(x,25,-64,.31,.32,.31,red,3);
  }
  box(-32,11.65,-65,61,.72,6,steel);
  for(const x of [-17,11]){
    tube(x,4.15,-19,2.68,8.3,2.68,steel);
    for(let i=0;i<5;i++) tube(x,4.62+i*.87,-19,2.78,.095,2.78,silver);
  }
}

export function venue(kit:Kit) {
  expressway(kit); skyline(kit);
  const {box,label,rod,tube,pool}=kit.frame();
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      const z=-23+3*i;
      box(side*21,.39,z,.54,.78,3,steel);
      tube(side*21,1.62,z,.09,2.3,.09,silver);
      for(let j=0;j<(kit.low?3:12);j++) {
        const p=z+j*.25;
        for(const s of [-1,1]) rod([21*side,.74,p],[21*side,2.8,p+s*1.24],.016,steel);
      }
      box(side*21,2.79,z,.06,.072,3,silver);
    }
    for(const z of [-12,1]) {
      const x=side*(z===1?9:15);
      tube(x,4.48,z,.16,8.96,.16,steel);
      tube(x,.59,z,.39,1.18,.39,ink);
      rod([x,8.9,z],[x-side*1.88,9.1,z],.14,steel);
      box(x-side*1.88,9.06,z,1.24,.14,.54,steel);
      box(x-side*1.88,8.97,z,1.21,.06,.5,warm,4);
      box(x,4.6,z+.32,.31,.27,.72,silver,0,.42);
      pool(x-side*1.88,z,8,9,amber);
    }
  }
  // ETC gate, parking sensors and shielded charging posts.
  box(-15.74,2.1,-16,6.1,4.2,2,ink);
  label('ETC   /   新海 PA',-15.74,3.41,-14.94,5.91,1.25,'#33265a','#d8d2ea');
  label('P    空   04 / 80',-15.74,2,-14.94,4.62,.92,'#101824','#ffb343');
  box(-13.3,.78,-14,.58,1.56,.61,amber);
  box(-13.3,1.18,-13.66,.36,.27,.09,ice,2);
  for(let i=0;i<11;i++) box(-13.4-i*.39,1.02,-13.64,.39,.15,.08,i%2?red:silver);
  for(const x of [-6.53,5.51,10.53]) {
    box(x,.95,-12.02,.48,1.9,.47,steel);
    box(x,1.52,-11.77,.38,.46,.04,ink);
    box(x,1.56,-11.74,.27,.09,.04,ice,3);
    label('VOLTIDE',x,1.1,-11.77,.44,.1);
    rod([x+.23,1.42,-12],[x+.51,.27,-12],.05,ink);
    rod([x+.51,.27,-12],[x+.21,.82,-12],.05,ink);
    box(x,1.94,-12,.47,.05,.45,0x80ffad,3);
  }
  for(let i=0;i<13;i++){
    const x=-19+i*3.07;
    box(x,.072,-13.18,1.62,.144,.2,steel);
    for(const s of [-1,1]) box(x+.48*s,.087,-13.07,.31,.09,.03,amber,1);
  }
  for(const x of [-6.7,5.9]) {
    box(x,.012,-3,.78,.025,.48,ink);
    for(let j=0;j<10;j++) box(x-.35+j*.078,.03,-3,.036,.018,.44,steel);
  }
  const light=new T.HemisphereLight(0xc7dfff,0x847381,.62);
  kit.root.add(light);
}
