import { amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';
import { tyre } from './meetWorkshop';

const half=Math.PI/2;
export function tread(kit:Kit){
  const f=kit.frame(kit.root,-8.96,0,0,half);
  const {box,tube,ring,label,rod}=f;
  box(0,2,0,4.86,3.68,.18,0x09111e);
  label('TREAD 7    /    鍛造ホイール',0,3.56,.11,4.36,.36,'#dd9a38','#161c27');
  for(let row=0;row<3;row++){
    const y=.74+row*1;
    box(0,y-.417,.2,4.65,.065,.42,steel);
    box(0,y+.45,.35,4.56,.026,.055,row===2?warm:ice,1.12);
    for(let i=0;i<4;i++){
      const k=row*4+i,x=(i-1.5)*1.14,n=[5,6,12,10,5,7][k%6];
      const finish=[0xb58754,0xd1d7da,0x535964,0xfaf8eb,0x282a33][k%5];
      box(x,y,.15,.25,.44,.2,steel);
      tube(x,y,.19,.705,.154,.705,0x11141c,0,half);
      ring(x,y,.392,.741,.741,.41,finish);
      if(!kit.low){
        ring(x,y,.311,.731,.731,.43,0x282a33);
        ring(x,y,.43,.728,.728,.124,silver);
        ring(x,y,.416,.685,.685,.124,finish);
      }
      for(let j=0;j<n;j++){
        const a=j*2*Math.PI/n;
        const spoke=(sweep:number,width:number)=>rod(
          [x+.052*Math.sin(a),y+.052*Math.cos(a),.312],
          [x+.316*Math.sin(a+sweep),y+.316*Math.cos(a+sweep),.399],
          width,finish,0,true);
        spoke(k%6===3?.33:0,k%6===4?.077:.042);
        if(!kit.low&&(k%6===2||k%6===5))spoke(-.23,.023);
      }
      tube(x,y,.313,.165,.087,.165,finish,0,half);
      tube(x,y,.36,.084,.019,.084,ink,0,half);
      if(!kit.low){
        for(let j=0;j<5;j++)tube(x+.061*Math.sin(j*1.257),y+.061*Math.cos(j*1.257),.36,.022,.02,.022,silver,0,half);
        box(x+.21,y-.23,.436,.02,.042,.036,ink);
      }
      label('T7   /   '+(101+k)+'   R'+(18+row),x,y-.406,.423,.46,.095,'#ebdfce','#231c19');
    }
  }
  for(const s of [-1,1]){
    const x=s*3.45;
    box(x,.52,.45,1.32,1.04,.84,s===1?0xb6422b:0x24506c);
    box(x,.27,.887,.96,.26,.06,ink);
    for(let j=-1;j<=1;j++)box(x+j*.24,.17,.98,.15,.07,.25,steel,0,.33);
    box(x,1.56,.13,.15,1.12,.18,steel);
    if(s===1){
      tube(x,1.11,.58,.72,.105,.72,silver);
      rod([x,2.1,.15],[x+.26,2.1,.69],.12,red,0,true);
      tube(x+.26,1.86,.69,.086,.6,.086,silver);
    }else{
      tube(x,1.31,.6,.12,.88,.12,silver,0,half);
      box(x,1.78,.5,1,.085,.9,ink,0,.2);
    }
  }
  for(let i=0;i<4;i++){
    const x=4.53+i*.49;
    box(x,2.1,.043,.446,1.84,.19,0x222833);
    box(x,2.87,.22,.32,.09,.34,steel);
    tube(x,2.37,.24,.083,1,.083,silver);
    for(let j=0;j<7;j++)tube(x,2.11+j*.086,.24,.215,.041,.215,i%2?red:amber);
    tube(x,1.38,.21,.421,.08,.421,steel,0,half);
    box(x+.139,1.38,.28,.121,.26,.104,red);
  }
  label('KORU    /    COILOVER',5.27,3.19,.184,2.04,.26,'#9b2825');
  brakes(kit);
  for(const [side,z,y,text,bg] of [
    [-1,-5.42,3.72,'TREAD 7    /    AOMI','#7a3223'],
    [1,-6.71,3.72,'VOLTIDE   電装','#174353'],
    [1,5.98,3.9,'KORU WORKS','#903829'],
  ] as const){
    const banner=kit.frame(kit.root,side*8.93,y,z,-side*half);
    banner.box(0,0,0,2.94,.526,.043,ink);
    banner.label(text,0,0,.026,2.84,.456,bg,'#fff1d5');
  }
  inventory(kit);
  for(let j=0;j<4;j++)tyre(f,5.5,.16+j*.29,.63);
  f.pool(0,0,17,3);
}

function brakes(kit:Kit){
  const {tube,box,ring,label}=kit.frame(kit.root,-8.958,0,-7.23,half);
  box(0,2.24,0,1.76,1.95,.156,ink);
  label('KORU / BRAKE SPEC',0,3.047,.084,1.62,.233,'#962e22');
  for(let i=0;i<4;i++){
    const x=i%2?.412:-.412,y=i<2?2.52:1.73;
    const color=[0xff7138,amber,red,silver][i];
    tube(x,y,.15,.655,.118,.655,0x535964,0,half);
    tube(x,y,.22,.638,.026,.638,silver,0,half);
    tube(x,y,.245,.308,.066,.308,0x282a33,0,half);
    ring(x,y,.282,.217,.217,.068,steel);
    if(!kit.low)for(let j=0;j<16;j++){
      const a=j*Math.PI/8;
      box(x+.237*Math.sin(a),y+.237*Math.cos(a),.235,.012,.125,.006,ink,0,0,0,-a+.39);
      tube(x+.27*Math.sin(a+.15),y+.27*Math.cos(a+.15),.236,.019,.007,.019,ink,0,half);
    }
    box(x+.235,y,.272,.165,.343,.097,color);
    for(const s of [-1,1])for(const d of [-1,1]){
      tube(x+.235+s*.042,y+d*.078,.328,.076,.043,.076,color,0,half);
    }
  }
}

function inventory(kit:Kit){
  const {box,tube,label}=kit.frame(kit.root,8.91,0,-10.71,-half);
  for(const x of [-1.14,0,1.14]){
    for(const y of [.13,1.08]) {
      box(x,y,.39,1.14,.075,.84,steel);
      for(let j=0;j<3;j++){
        const z=.43;
        tube(x+j*.35-.35,y+.414,z,.74,.25+j*.022,.74,0x11141c,0,0,0,half);
        if(!kit.low)for(const d of [-.065,.065])tube(x+j*.35-.35+d,y+.414,z,.744,.016,.744,0x292e38,0,0,0,half);
      }
      label('検品済    /    245 - R19',x,y,.82,.65,.115,'#efe6cb','#252731');
    }
    box(x-.55,1.04,.8,.055,2.08,.055,steel);
  }
  box(1.7,1.04,.8,.055,2.08,.055,steel);
}

export function bench(kit:Kit){
  const f=kit.frame(kit.root,-5.65,0,-9.07);
  const {box,rod,ring,tube,label}=f;
  box(0,1.57,0,6.26,1.23,.09,0x835735);
  box(0,1.62,.054,5.91,1.05,.04,0x35363e);
  box(0,2.17,.23,6.3,.12,.51,ink);
  box(0,2.098,.45,6,.037,.06,warm,1.6);
  box(0,.96,.38,6.33,.112,.86,0x92969a);
  for(const x of [-2.98,-.92,1.1,2.97])for(const z of [.1,.69])box(x,.46,z,.085,.92,.085,steel);
  for(let i=-2;i<=2;i++){
    const x=i*1.14;
    box(x,.48,.34,1.08,.75,.68,i===2?red:0x263242);
    for(let j=0;j<4;j++){
      const z=.704+(j===3&&i===2?.34:0);
      box(x,.22+j*.173,z-.155,1.02,.142,.32,i===2?red:steel);
      box(x,.245+j*.173,z+.016,.65,.025,.04,silver);
      if(z>1)for(let k=-5;k<=5;k++)tube(x+k*.078,.84,.88,.052,.085,.052,silver);
    }
    label(['KORU','M8   M10','Ø  63','TURBO','VOLTIDE'][i+2],x,.36,.728,.38,.084);
    box(x,1.93,.099,1.01,.074,.043,ink);
    for(let j=-3;j<=3;j++){
      const px=x+j*.13,y=1.55+j*.023;
      rod([px,1.93,.154],[px,y,.154],.032,silver);
      if(i<0){
        ring(px,1.93,.154,.1,.1,.15,silver);
        for(const s of [-1,1])box(px+s*.032,y,.158,.022,.078,.033,silver,0,0,0,s*.39);
      }else if(i===0){
        for(const s of [-1,1])rod([px,1.67,.168],[px+s*.045,y-.036,.168],.033,red);
      }else tube(px,y,.15,.065,.165,.066,j%2?red:amber);
    }
  }
  if(!kit.low){
    for(let i=0;i<61;i++)for(let j=0;j<7;j++)box(-2.86+i*.095,1.23+j*.113,.076,.017,.017,.005,ink);
    for(let j=0;j<19;j++)box(-2.4+j*.187,1.018,.65,.16,.003,.005,steel,0,0,j*.63);
  }
  // Charge pipe, detached compressor and manifold runners.
  ring(-.31,1.244,.51,.45,.45,.94,silver);
  tube(-.31,1.244,.6,.228,.18,.228,steel,0,half);
  tube(-.31,1.244,.699,.16,.021,.16,ink,0,half);
  rod([-.31,1.43,.51],[.08,1.43,.51],.117,silver);
  for(let i=0;i<4;i++){
    const x=.33+i*.146;
    rod([x,1.09,.7],[x,1.29,.4],.11,steel);
  }
  rod([.23,1.29,.4],[.91,1.29,.4],.145,silver);
  box(-1.38,1.218,.34,1.14,.413,.23,steel);
  for(let j=0;j<11;j++)box(-1.38,1.046+j*.033,.47,1.05,.015,.022,silver);
  for(let j=0;j<3;j++)tube(-1.4,.17+j*.21,.84,.153,1.24,.153,steel,0,0,0,half);
  box(-2.78,1.14,.56,.29,.26,.42,0x225791);
  for(const x of [-2.92,-2.64])box(x,1.25,.56,.075,.159,.34,steel);
  rod([-2.79,1.12,.78],[-2.79,1.12,.96],.043,silver);
  box(1.52,1.035,.53,.54,.034,.36,ink);
  box(1.52,1.207,.31,.54,.35,.036,ink,0,-.26);
  box(1.52,1.207,.335,.485,.301,.015,0x296487,1,-.26);
  label('整備票   #07   /  KORU',2.03,1.022,.62,.39,.24,'#e9dfce','#263a43',0,-half);
  tube(1.93,1.128,.31,.108,.22,.108,0x975737);
  tube(1.93,1.242,.31,.102,.008,.102,silver);
  box(2.64,1.105,.51,.111,.18,.1,ink);
  box(2.64,1.223,.51,.28,.144,.12,red);
  box(2.45,1.223,.51,.11,.065,.065,silver);
  for(const x of [2.31,2.63])box(x,1.075,.71,.18,.12,.115,ink);
  for(let j=0;j<4;j++)box(-2.17,1.044+j*.039,.48,.35,.041,.35,j===3?0xb8bab2:0x54768a,0,0,j*.075);
  for(let i=0;i<8;i++)ring(.11+i*.12,1.03,.79,i===0?.15:.047,i===0?.15:.047,.12,i?steel:amber,0,half);
  if(!kit.low){
    // The inspection lamp, gloves and cable ties sit beside the compressor.
    box(-.794,1.106,.687,.221,.165,.085,amber);
    box(-.794,1.106,.736,.167,.12,.017,warm,1.53);
    for(let j=0;j<2;j++){
      box(-2.21+j*.144,1.15,.484,.121,.028,.165,ink);
      for(let i=0;i<4;i++)box(-2.254+j*.144+i*.029,1.15,.602,.024,.024,.092,ink);
    }
    for(let i=0;i<6;i++)box(-1.73+i*.022,1.025,.657,.008,.012,.21,ink,0,0,.22);
    box(-1.19,1.029,.584,.321,.015,.021,silver);
    for(const x of [-1.321,-1.25])box(x,1.033,.609,.019,.019,.096,silver);
    for(let i=0;i<3;i++){
      const x=-2.78+i*.38;
      box(x,1.303,.157,.34,.114,.146,0x246196);
      label(['M6','M8','M10'][i],x,1.31,.236,.147,.065);
    }
  }
  f.pool(0,.38,8,2.8);
}
