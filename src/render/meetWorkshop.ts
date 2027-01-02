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

// The leaseholders share the original structural columns and shutter openings.
function bayFront(f:Frame,i:number) {
  const {box,rod,tube,wordmark,label}=f;
  if (i===0) {
    // Kurogane's timber lift bay, dark tiled eaves and paper lamps.
    for (const x of [-2.83,2.83]) {
      box(x,2,.37,.22,4,.28,0x67412b);
      box(x,.31,.38,.32,.62,.36,0x524b42);
      rod([x,3,.37],[x*.7,3.96,.37],.16,0x773e25,0,true);
      tube(x*.88,3.26,.85,.39,.72,.39,0xffac43,1.4);
      for (const y of [2.89,3.63]) tube(x*.88,y,.85,.31,.08,.31,ink);
      rod([x*.88,3.65,.85],[x*.88,4.23,.85],.035,ink);
    }
    box(0,4.19,.57,6.13,.17,1.36,0x292433,0,.19);
    for (let k=-9;k<=9;k++) box(k*.32,4.28,.57,.074,.09,1.35,steel,0,.19);
    box(0,3.86,.82,4.1,.71,.25,0x713a22);
    wordmark('kurogane',0,3.86,.954,3.93,.58);
    label('01   LIFT',-2.83,1.8,.52,.48,.16,'#4a2616','#ffdea6',0,0,'serif');
  } else if(i===1) {
    // A recessed blue portal for Wangan's dyno, with twin strips returning down the jambs.
    for(const s of [-1,1]) {
      box(s*2.77,2.1,.31,.44,4.2,.51,0x0c1d38);
      for (const x of [2.63,2.8]) {
        box(s*x,1.72,.58,.048,3.45,.04,0x5bceff,1.8);
        rod([s*x,3.44,.58],[s*(x-.4),3.84,.58],.055,0x60baff,1.8,true);
      }
    }
    box(0,4.14,.29,5.91,.73,.56,0x0c1d38);
    box(0,3.77,.59,4.86,.045,.038,0x78cfff,1.5);
    wordmark('wangan',0,4.15,.58,4.26,.55);
    label('02  DYNO',-2.75,1.87,.62,.58,.16,'#061323','#94d7ff',0,0,'led');
  } else {
    // VOLT's parts depot uses a ribbed container surround with corner castings.
    const green=0x9cff35;
    for(const s of [-1,1]) {
      box(s*2.76,2.19,.33,.48,4.38,.46,0x20403b);
      for (const y of [.24,4.28]) box(s*2.76,y,.35,.54,.42,.53,steel);
      for(let j=0;j<8;j++) box(s*2.76,.7+j*.43,.58,.41,.055,.07,0x446059);
      for(let j=0;j<3;j++) box(s*(2.01+j*.21),4.13,.68,.105,.43,.035,green,1,0,0,-.32);
    }
    box(0,4.13,.34,5.17,.76,.59,0x142622);
    wordmark('voltage',0,4.13,.65,3.31,.56);
    box(0,2.24,.06,5.29,.09,.11,green,1.18);
    // Broken stencil across the shutter slats, with a clipped job card below.
    for(let j=0;j<8;j++) {
      const dx=j<4?.24-j*.13:.16-(j-4)*.14;
      box(-1.43+dx,3.512-j*.143,.013,j===3||j===4?.78:.42,.133,.012,0x89ba4a,.54);
    }
    box(-.5,2.98,.045,.54,.69,.053,ink);
    label('SERVICE',-.5,3.15,.076,.46,.19,'#efe3bf','#332622',0,0,'serif');
    for(let j=0;j<3;j++) box(-.5,3-j*.088,.075,.39-j*.05,.028,.014,warm,.66);
    label('03   PARTS',1.67,2.61,.048,1.36,.28,'#172820','#baff45',0,0,'stencil');
    for(let j=0;j<3;j++) f.ring(2.68,1.88,.75,.63,.73,.39,j===1?green:ink);
  }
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
  bayFront(f,i);
  if(i!==1) label(i===0?'KORU':'TREAD 7',0,3.12,-6.84,3.4,.77,'#32171b','#ffdda0',0,0,i===0?'brand':'street');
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

// The older sawtooth workshop is visible behind the newer enamel fascia.
function roofline(kit:Kit) {
  const {box,rod,tube}=kit.frame();
  const frame=0x453438;
  // Continuous pitched clerestory with a warm wire-glass window band.
  box(-4.24,5.27,-17.95,12.9,1.08,3.92,frame);
  box(-4.24,6.45,-16.09,12.9,1.38,.22,ink);
  box(-4.24,6.36,-19,12.98,.22,6.24,0x443f42,0,-.29);
  for(let j=0;j<10;j++) {
    const x=-10+j*1.28;
    box(x,6.51,-15.964,1.16,1.03,.05,j===2||j===8?0x23313c:0xfaa766,j===2||j===8?0:.68);
    box(x,6.48,-15.91,1.18,.043,.056,frame);
    box(x,6.51,-15.91,.041,1.05,.056,frame);
    if(!kit.low) box(x,6.49,-19,.062,.1,6.25,steel,0,-.29);
  }
  box(-4.24,7.19,-16.02,13.45,.18,.5,0x704c43);
  // Exterior vent stacks with rain caps and bands on the older end.
  for(const [x,height] of [[-12.14,7.2],[-11.48,6.86]]) {
    tube(x,(4.74+height)/2,-17,.38,height-4.74,.38,steel);
    for(const y of [5.4,6.12,height-.35]) tube(x,y,-17,.422,.09,.422,silver);
    tube(x,height,-17,.58,.12,.58,ink);
  }

  // Extended office with a continuous sill, warm desks and half-drawn blinds.
  box(6.82,7.19,-18.5,6.7,2.38,4.2,0x394454);
  box(6.82,5.34,-18.5,6.7,1.36,4.2,0x273443);
  for(let i=0;i<5;i++) {
    const x=3.99+i*1.01;
    const light=[0xf2bb79,0xffd69b,0x192535,0x7cbece,0xe1b47a][i];
    box(x,7.21,-16.368,.92,1.52,.051,light,i===2?0:.85);
    for(let j=0;j<[3,1,5,2,4][i];j++) box(x,7.88-j*.125,-16.32,.94,.05,.038,steel);
    box(x,6.67,-16.31,.89,.34,.08,ink);
    if(i%2===0) box(x-.13,6.93,-16.24,.49,.31,.07,ink);
  }
  box(6.82,8.43,-18.5,7.03,.16,4.5,ink);
  box(6.82,6.39,-16.19,7.04,.14,.73,steel);
  tube(8.48,9,-18.37,.053,1.27,.053,silver);
  tube(8.48,9.62,-18.37,.087,.157,.087,red,3);
  // A fixed five-to-midnight face keeps the meet independent of the system clock.
  const cx=9.28,cy=7.38;
  tube(cx,cy,-16.31,1.42,.21,1.42,0x823d26,0,Math.PI/2);
  tube(cx,cy,-16.19,1.26,.045,1.26,warm,1.04,Math.PI/2);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    box(cx+Math.sin(a)*.52,cy+Math.cos(a)*.52,-16.15,.046,i%3?.092:.16,.023,ink,0,0,0,-a);
  }
  rod([cx,cy,-16.13],[cx-.25,cy+.43,-16.13],.052,ink,0,true);
  rod([cx,cy,-16.11],[cx-.014,cy+.31,-16.11],.072,ink,0,true);
  tube(cx,cy,-16.08,.11,.066,.11,red,0,Math.PI/2);

  // The mezzanine cantilevers over the shop on a pair of steel struts.
  for(const z of [-17,-20]) rod([6.87,4.46,z],[9.73,6.01,z],.24,steel,0,true);
}

function shopWindow(kit:Kit) {
  const {box,label}=kit.frame();
  // Cooler bays and stacked packaged goods, behind the two vending cabinets.
  for(const x of [8,9,10,11,12,13]) {
    box(x,1.72,-14.59,.93,2.62,.048,0xffe6b8,.78);
    box(x,2.94,-14.53,.94,.06,.06,ice,1.7);
    if(x===11 || x===12) {
      box(x,1.42,-14.52,.98,.15,.055,0x007c69,.77);
      box(x+(x===11?.37:-.37),1.25,-14.44,.048,.68,.075,silver);
      box(x,.36,-14.55,.99,.36,.08,steel);
      continue;
    }
    for(let j=0;j<4;j++) {
      const y=.66+j*.47;
      box(x,y,-14.53,.94,.063,.088,steel);
      if(kit.low || x<10) continue;
      for(let k=0;k<5;k++) {
        const shade=[0xe55c36,0x7dba9c,0xffbb46,0x435071,0xf6e8cd][(k+j*2+x)%5];
        const h=.22+.042*((k+j)%3);
        box(x+(k-2)*.17,y+h/2,-14.55,.145,h,.061,shade,.69);
      }
    }
  }
  // A coffee poster and a boxed meal special above the shelves.
  for(const [x,text,bg] of [[10,'珈琲','#642d25'],[13,'弁当','#005951']] as const) {
    box(x,2.54,-14.48,.76,.69,.04,warm);
    label(text,x,2.62,-14.45,.69,.42,bg,'#ffeab9',0,0,'serif');
    label(x===10?'¥120':'¥480',x,2.31,-14.45,.6,.16,'#fffbe8','#8f301e',0,0,'plate');
  }
}

export function workshop(kit:Kit) {
  const {box,label,rod,tube,pool,wordmark}=kit.frame();
  [-9,-2.6,3.8].forEach((x,i)=>bay(kit,x,i));
  box(-2.6,4.59,-18,19.7,.32,8.9,ink);
  box(-2.6,5.34,-14.6,19.62,1.48,.72,0x252833);
  for(let j=0;j<99;j++) box(-12.3+j*.197,5.34,-14.22,.056,1.46,.085,steel);
  box(-2.6,4.66,-13.51,19.88,.051,.083,warm,1.38);
  box(-2.6,6.12,-14.58,19.82,.13,.99,steel);
  box(-2.6,5.35,-14.04,10.6,1.36,.24,ink);
  wordmark('garage',-2.6,5.35,-13.9,10.3,1.22);
  for (const s of [-1,1]) {
    box(-2.6,5.35+s*.68,-13.96,10.62,.055,.13,0xb58652);
    for(let j=-1;j<=1;j++) {
      const w=.52-.13*Math.abs(j);
      box(-2.6+s*(5.36+w/2),5.35+j*.21,-14.1,w,.064,.16,amber,1.3);
    }
  }
  label('新海  自動車整備',-10.42,5.35,-14.12,3.36,.76,'#8a2316','#e6dccb',0,0,'serif');
  label('BAY  07',5.16,5.35,-14.12,3.16,.76,'#c98a30','#201817',0,0,'stencil');
  for(let j=0;j<5;j++) {
    const x=-11+j*4.2;
    rod([x,6,-14.4],[x,6.46,-13.38],.052,steel);
    box(x,6.45,-13.36,.67,.12,.32,ink);
    box(x,6.37,-13.36,.59,.05,.28,warm,1.38);
  }
  roofline(kit);
  for(const x of [-12.3,6.97]){
    tube(x,2.99,-14.73,.14,5.98,.14,steel);
    for(let j=0;j<6;j++) tube(x,.42+j*.94,-14.73,.176,.083,.176,silver);
    for(let j=0;j<4;j++) label(['NAMI','T7','2045','KORU'][j],x,1.3+j*.19,-14.642,.157,.094,j%2?'#ca3533':'#243133','#ffffff',0,0,'street');
  }
  // Convenience counter and vending alcove.
  box(10.45,2.01,-17.7,6.9,4.02,6.1,0x293446);
  box(10.45,3.78,-14.38,7.29,.35,1.5,steel);
  // The konbini wraps the corner in striped enamel and a projecting lightbox.
  for(const [y,h,c] of [[3.98,.1,0x16a184],[3.83,.2,0xfff5ce],[3.66,.105,0xff722a]]) {
    box(10.45,y,-13.61,7.33,h,.09,c,1.04);
    box(14.09,y,-16.97,.09,h,6.69,c,1.04);
  }
  label('夜間売店   •   MART',10.45,3.34,-14.59,6.75,.49,'#004a45','#d9e6e2',0,0,'store');
  box(13.32,4.63,-14.46,1.38,1.35,.46,0x00715e);
  label('24',13.32,4.67,-14.214,1.21,1.1,'#fff4da','#dd4c13',0,0,'brand');
  shopWindow(kit);
  vending(kit,7.82,red); vending(kit,9.23,silver);
  for(const x of [10.5,11.25]) {
    tube(x,.5,-14,.61,1,.61,steel); tube(x,1,-14,.63,.13,.63,ice);
    tube(x,1.07,-14,.27,.03,.27,ink);
  }
  label('営 業 中    OPEN',6.88,2.88,-14.43,1.68,.52,'#b02524','#ffffff',0,0,'serif');
  pool(10,-13,8,5,warm);
}
