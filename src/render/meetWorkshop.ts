import { amber, ice, ink, red, silver, steel, warm, type Frame, type Kit } from './meetKit';

export function tyre(f:Frame,x:number,y:number,z:number) {
  f.ring(x,y,z,.72,.72,1.24,0x12141b,0,Math.PI/2);
  f.tube(x,y,z,.55,.22,.55,steel);
  f.tube(x,y+.12,z,.41,.026,.41,ink);
  for(let i=0;i<3;i++) f.box(x,y+.14,z,.46,.025,.039,silver,0,0,i*Math.PI/3);
}

function bench(f:Frame,x:number,z:number) {
  const {box,tube}=f;
  box(x,.49,z,1.42,.9,.61,red);
  box(x,.96,z,1.5,.08,.68,steel);
  for(let i=0;i<6;i++) box(x,.2+.125*i,z+.31,1.31,.037,.025,silver);
  for(const side of [-.54,.54]) tube(x+side,.09,z,.18,.48,.18,ink,0,Math.PI/2);
  for(let i=0;i<4;i++) {
    tube(x-.54+.15*i,1.13,z,.106,.26,.106,i%2?amber:ice);
    tube(x-.54+.15*i,1.29,z,.06,.06,.06,ink);
  }
  box(x+.38,1.05,z,.38,.1,.27,ink);
}

function bay(kit:Kit,x:number,i:number) {
  const f=kit.frame(kit.root,x,0,-15);
  const {box,label,tube,rod,pool}=f;
  box(0,2.29,-7,6.4,4.58,.22,0x998270);
  box(0,.02,-3.5,6.4,.04,7,0x484956);
  // Suspended hose reels, parts bins and clipboards by the lift controls.
  f.ring(-2.29,3.34,-1,.58,.58,.66,red);
  rod([-2.29,3.66,-1],[-2.29,4.08,-1],.064,steel);
  rod([-2.14,3.24,-1],[-2.14,1.45,-1],.034,ink);
  box(-2.14,1.43,-1,.084,.217,.072,red);
  box(-2.99,2.07,.309,.32,.5,.079,ink);
  label('整備票',-2.99,2.22,.355,.274,.116,'#f7edcf','#2b302b',0,0,'serif');
  for(let j=0;j<4;j++) box(-2.99,2.09-j*.053,.355,.235,.026,.02,silver);
  box(0,1,-6.84,6.4,2,.1,0x363d49);
  for(const dx of [-3.1,3.1]){
    box(dx,2.23,-3.5,.2,4.46,7,steel);
    box(dx,2.27,0,.39,4.54,.52,0xb2afa2);
    box(dx,.68,.29,.39,1.36,.04,ink);
    for(let j=0;j<5;j++) box(dx,.15+j*.245,.33,.38,.12,.03,amber,1,0,0,.31);
    box(dx*.95,2.5,-.41,.05,3.99,.07,silver);
    for(let k=0;k<4;k++) box(dx*.82,1.55+k*.48,-4.5,.86,.065,3,steel);
    for(let j=0;j<14;j++) box(dx*.82,1.76+Math.floor(j/5)*.48,-5.65+j%5*.55,.54,.34,.46,[ink,red,0xb1895e,silver][j%4]);
  }
  for(const dz of [-1,-3.5,-6]){
    box(0,4.12,dz,6.15,.12,.2,ink);
    for(const dx of [-1.48,1.48]) {
      box(dx,4,dz,2.34,.12,.44,steel);
      for(const offset of [-.116,.116]) box(dx,3.92,dz+offset,2.22,.065,.078,warm,1.56);
      box(dx,3.98,dz+.23,2.18,.077,.02,warm,1.38);
    }
  }
  // Half shutter on the last bay.
  for(let j=0;j<(i===2?15:3);j++) box(0,4.37-j*.143,-.05,5.86,.136,.11,0x78818a);
  label(['01  /  LIFT','02  /  DYNO','03  /  PARTS'][i],-2.24,4.22,.27,1.35,.36,'#f3ae45','#171419',0,0,'stencil');
  label(['KORU','VOLTIDE','TREAD 7'][i],0,3.12,-6.84,3.4,.77,'#32171b','#ffdda0',0,0,(['brand','led','street'] as const)[i]);
  bench(f,-2.04,-1.22);
  for(let j=0;j<4;j++) tyre(f,2.12,.17+.27*j,-1.28);
  box(2.2,1.82,-2.21,1.12,.76,.11,ink);
  box(2.2,1.82,-2.12,1.05,.68,.04,0x063238,1);
  const meter=kit.frame(f.node,1.78,1.82,-2.08,0,true);
  for(let j=0;j<9;j++) meter.box(j*.1,0,0,.062,.1+(j*7%5)*.088,.02,j>6?amber:ice,2);
  kit.ticks.push(t=>{meter.node.scale.y=.76+.23*Math.sin(4*t+i);});
  rod([2.2,0,-2.22],[2.2,1.6,-2.22],.067,steel);
  pool(0,.45,7,9,i===1?ice:amber,.055);
  if(i===0) {
    for(const s of [-1,1]) {
      box(s*1.65,1.87,-3.15,.31,3.74,.46,red);
      box(s*1.65,1.9,-2.91,.1,3.42,.04,silver);
      for(const dz of [-2,-4]) rod([s*1.65,1.2,-3.15],[s*.66,1.2,dz],.17,red,0,true);
    }
    tyre(f,1.48,.19,-.46);
    tube(-1.78,.3,-.4,.46,1.1,.46,red,0,0,0,Math.PI/2);
  }
  if(i===1) {
    const fan=kit.frame(f.node,1.41,.68,-.2,0,true);
    f.ring(1.41,.68,-.2,1.32,1.32,.77,steel);
    for(let j=0;j<3;j++) fan.box(0,0,0,.15,1.07,.05,silver,0,0,0,j*Math.PI/3);
    kit.ticks.push(t=>{fan.node.rotation.z=t*5;});
    rod([1.42,.08,-.22],[2.21,.08,-2.22],.041,ink);
  }
}

function vending(kit:Kit,x:number,color:number) {
  const {box,label,pool,tube}=kit.frame(kit.root,x,0,-13.82);
  box(0,1.16,0,1.32,2.32,.82,color);
  box(0,1.56,.421,1.18,1.08,.045,ice,2);
  for(let i=0;i<3;i++){
    box(0,1.04+i*.35,.48,1.14,.084,.06,ink);
    for(let j=0;j<8;j++){
      const dx=-.5+j*.14;
      tube(dx,1.22+i*.35,.48,.103,.251,.103,[red,amber,steel,0x3976d2,0x3ab87b][(j+i*3)%5],.95);
      tube(dx,1.23+i*.35,.48,.107,.069,.107,silver,1);
      box(dx,1.04+i*.35,.521,.067,.022,.02,ice,2);
    }
  }
  box(.32,.79,.43,.41,.28,.04,ink);
  box(.32,.79,.46,.28,.1,.03,ice,2);
  box(0,.32,.44,.93,.27,.06,ink);
  label('NAMI   自動販売機',0,2.2,.427,1.21,.18,'#122134','#ffffff',0,0,'store');
  pool(0,1,3,4,ice);
}

export function workshop(kit:Kit) {
  const {box,label,rod,tube,pool}=kit.frame();
  [-9,-2.6,3.8].forEach((x,i)=>bay(kit,x,i));
  box(-2.6,4.59,-18,19.7,.32,8.9,ink);
  box(-2.6,5.34,-14.6,19.62,1.48,.72,0x252833);
  for(let j=0;j<99;j++) box(-12.3+j*.197,5.34,-14.22,.056,1.46,.085,steel);
  box(-2.6,4.66,-13.51,19.88,.051,.083,warm,1.38);
  box(-2.6,6.12,-14.58,19.82,.13,.99,steel);
  box(-2.6,5.35,-14.04,11.2,1.36,.24,ink);
  label('MIDNIGHT  GARAGE',-2.6,5.39,-13.9,10.9,1.04,'#121829','#d6ccb8',0,0,'brand');
  label('新海  自動車整備',-10.25,5.39,-14.12,3.8,.76,'#8a2316','#e6dccb',0,0,'serif');
  label('BAY  07',5.1,5.39,-14.12,3.28,.76,'#c98a30','#201817',0,0,'stencil');
  for(let j=0;j<5;j++) {
    const x=-11+j*4.2;
    rod([x,6,-14.4],[x,6.46,-13.38],.052,steel);
    box(x,6.45,-13.36,.67,.12,.32,ink);
    box(x,6.37,-13.36,.59,.05,.28,warm,1.38);
  }
  for(const x of [-10,2,4]){
    box(x,6.65,-17,1.73,1.14,1.21,steel);
    for(let i=0;i<9;i++) box(x,6.26+i*.095,-16.38,1.52,.05,.035,ink);
  }
  // Upper office and ducts over the parts counter.
  box(6.82,7.19,-18.5,6.7,2.38,4.2,steel);
  for(let i=0;i<6;i++) {
    box(4.16+i*1.055,7.21,-16.368,.96,1.45,.051,i===4?ink:warm,i===4?0:.72);
    for(let j=0;j<5;j++) box(4.16+i*1.055,7.8-j*.128,-16.32,.96,.044,.031,steel);
  }
  box(6.82,8.43,-18.5,7.03,.16,4.5,ink);
  tube(8.48,9,-18.37,.053,1.27,.053,silver);
  tube(8.48,9.62,-18.37,.087,.157,.087,red,3);
  for(const x of [-12.3,6.97]){
    tube(x,2.99,-14.73,.14,5.98,.14,steel);
    for(let j=0;j<6;j++) tube(x,.42+j*.94,-14.73,.176,.083,.176,silver);
    for(let j=0;j<4;j++) label(['NAMI','T7','2045','KORU'][j],x,1.3+j*.19,-14.642,.157,.094,j%2?'#ca3533':'#243133','#ffffff',0,0,'street');
  }
  // Convenience counter and vending alcove.
  box(10.45,2.01,-17.7,6.9,4.02,6.1,0x293446);
  box(10.45,3.78,-14.38,7.29,.35,1.5,steel);
  label('夜間売店    24 H    STORE',10.45,3.44,-14.59,6.75,.59,'#004a45','#d9e6e2',0,0,'store');
  for(const x of [8,9,10,11,12,13]) box(x,1.87,-14.59,.91,2.23,.048,warm,1.15);
  for(let j=0;j<4;j++) box(10.4,1+j*.48,-14.54,6.2,.12,.06,steel);
  vending(kit,7.82,red); vending(kit,9.23,silver);
  for(const x of [10.5,11.25]) {
    tube(x,.5,-14,.61,1,.61,steel); tube(x,1,-14,.63,.13,.63,ice);
    tube(x,1.07,-14,.27,.03,.27,ink);
  }
  label('営 業 中    OPEN',6.88,2.88,-14.43,1.68,.52,'#b02524','#ffffff',0,0,'serif');
  pool(10,-13,8,5,warm);
}
