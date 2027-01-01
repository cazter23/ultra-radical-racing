import { amber, ice, ink, red, silver, steel, type Kit } from './meetKit';
import { tyre } from './meetWorkshop';

const half=Math.PI/2, cone=0xff6a1a;

// Working clutter around the inspection pad. Anything taller than the jack stays outside the
// picker orbit (about 7.9 m) so dragging the camera never parks it inside a prop.
export function floor(kit:Kit){
  chest(kit);
  stool(kit);
  fluids(kit);
  cableRamp(kit);
  jack(kit);
  cones(kit);
  hose(kit);
  stands(kit);
  pennants(kit);
}

function chest(kit:Kit){
  const {box,tube,rod,pool}=kit.frame(kit.root,7.45,0,4.7,-2.2);
  box(0,.62,0,1.12,.96,.56,red);
  box(0,1.36,0,1.08,.46,.52,0x9b2224);
  box(0,1.6,-.03,1.1,.03,.58,ink);
  for(let j=0;j<5;j++){
    box(0,.28+j*.17,.285,1.02,.14,.02,j===4?0x9b2224:red);
    box(0,.33+j*.17,.3,.6,.02,.03,silver);
  }
  for(let j=0;j<3;j++){
    box(0,1.2+j*.12,.265,1.0,.1,.02,0x9b2224);
    box(0,1.23+j*.12,.28,.5,.016,.025,silver);
  }
  for(const x of [-.47,.47])for(const z of [-.2,.2])tube(x,.07,z,.13,.05,.13,ink,0,0,0,half);
  rod([-.62,1.02,-.2],[-.62,1.02,.2],.035,silver);
  for(const z of [-.2,.2])rod([-.56,1.02,z],[-.62,1.02,z],.03,silver);
  // Loose tools left on the lid.
  box(.18,1.635,.06,.42,.025,.07,silver,0,0,.35);
  box(-.25,1.64,-.08,.16,.04,.24,0x246196);
  tube(-.05,1.65,.12,.06,.06,.06,silver,0,0,0,half);
  pool(0,0,1.9,1.4);
}

function jack(kit:Kit){
  const {box,tube,rod,pool}=kit.frame(kit.root,-2.95,0,1.35,2.6);
  box(0,.13,0,.34,.15,.92,red);
  box(0,.2,-.18,.26,.06,.5,0x9b2224);
  rod([0,.2,.3],[0,.36,.48],.09,silver,0,true);
  tube(0,.39,.5,.16,.05,.16,ink);
  for(const s of [-1,1]){
    tube(s*.19,.07,-.36,.12,.05,.12,ink,0,0,0,half);
    tube(s*.12,.05,.36,.09,.04,.09,ink,0,0,0,half);
  }
  rod([0,.2,-.42],[0,.51,-1.35],.04,steel);
  box(0,.52,-1.36,.22,.05,.05,ink);
  pool(0,0,.8,1.4);
}

function cones(kit:Kit){
  const {box,tube,taper,ring,pool}=kit.frame(kit.root,-4.05,0,3.05,.3);
  const reflective=0xf0f2f4;
  // Smooth continuous tapered safety cones with weighted rubber bases, dual reflective collars and hollow apex.
  const drawCone=(x:number,z:number,lift=0)=>{
    const y0=lift;
    if(lift===0){
      box(x,.013,z,.36,.026,.36,ink);
      for(const sx of [-1,1]) for(const sz of [-1,1]){
        box(x+sx*.145,.004,z+sz*.145,.058,.008,.058,0x191d26);
      }
      taper([x,.026,z],[x,.052,z],.156,.132,ink);
    }
    const rAt=(y:number)=>0.132-(y-0.052)*0.175;
    const bands:[number,number,number][]=[
      [.052,.255,cone],
      [.255,.345,reflective],
      [.345,.405,cone],
      [.405,.475,reflective],
      [.475,.635,cone],
    ];
    for(const [a,b,col] of bands){
      taper([x,y0+a,z],[x,y0+b,z],rAt(a),rAt(b),col);
    }
    const rTop=rAt(.635);
    ring(x,y0+.635,z,rTop*1.75,rTop*1.75,.022,cone,0,half);
    tube(x,y0+.636,z,rTop*1.45,.006,rTop*1.45,ink);
  };
  drawCone(0,0);
  drawCone(.66,.38);
  drawCone(.36,.12);
  // Nested second cone stacked slightly higher on the middle one.
  drawCone(.36,.12,.085);
  pool(.32,.16,1.35,1.05);
  tube(-.44,.04,.28,.42,.07,.42,ink,0,0,0,half);
}

function hose(kit:Kit){
  const {ring,rod,tube,box}=kit.frame(kit.root,-7.7,0,-6.9);
  box(0,4.92,0,.16,.12,.5,steel);
  ring(0,4.66,0,.58,.58,.2,0x9a7424,0,0,half);
  tube(0,4.66,0,.18,.24,.18,steel,0,0,0,half);
  rod([0,4.36,.08],[.06,1.5,.2],.03,0x9a7424);
  rod([.06,1.5,.2],[.25,.05,.5],.03,0x9a7424);
  tube(.25,.12,.55,.05,.16,.05,silver);
  for(let j=0;j<4;j++)ring(.55+j*.03,.03+j*.022,.55,.86-j*.07,.86-j*.07,.04,0x9a7424,0,half);
}

function stands(kit:Kit){
  const f=kit.frame(kit.root,-6.85,0,-5.57,.4);
  for(let j=0;j<3;j++)tyre(f,0,.16+j*.29,0);
  const {box,rod,pool}=f;
  for(const x of [.95,1.4]){
    for(const s of [-1,1])for(const d of [-1,1])rod([x+s*.15,0,d*.15],[x,.42,0],.03,red);
    rod([x,.38,0],[x,.62,0],.05,silver);
    box(x,.64,0,.14,.04,.1,ink);
  }
  // Drain pan with a fresh drip under the lift side.
  box(-.15,.035,1.25,.8,.07,.55,ink);
  box(-.15,.068,1.25,.7,.01,.45,0x1c1a12);
  pool(.5,.2,2.6,2.6);
}

function pennants(kit:Kit){
  const colors=[red,amber,ice,silver];
  for(const z of [-4.6,4.4]){
    const {box,rod}=kit.frame(kit.root,0,0,z);
    let prev:[number,number,number]|null=null;
    for(let i=0;i<=34;i++){
      const x=-8.2+i*16.4/34, y=5.3-.42*(1-(x/8.2)**2);
      if(prev)rod(prev,[x,y,0],.008,ink);
      prev=[x,y,0];
      if(i%34)box(x,y-.11,0,.15,.15,.008,colors[i%4],0,0,0,Math.PI/4);
    }
  }
}

function stool(kit:Kit){
  const {rod,tube,ring,pool}=kit.frame(kit.root,-4.4,0,-7.48);
  tube(0,.101,0,.42,.047,.42,red);
  ring(0,.129,0,.462,.462,.055,ink,0,half);
  for(let i=0;i<5;i++){
    const x=.225*Math.sin(i*1.257), z=.225*Math.cos(i*1.257);
    rod([0,.113,0],[x,.083,z],.032,steel,0,true);
    tube(x,.043,z,.086,.042,.086,ink,0,0,0,half);
  }
  tube(0,.209,0,.085,.186,.085,ink);
  tube(0,.333,0,.053,.142,.053,silver);
  rod([0,.37,0],[.203,.343,0],.02,steel);
  tube(0,.416,0,.38,.088,.38,0x12141b);
  tube(0,.438,0,.384,.014,.384,red);
  pool(0,0,.94,.94);
}

function fluids(kit:Kit){
  // Under the diagnostic screen, clear of the bench drawers.
  const {box,tube,rod,label,pool}=kit.frame(kit.root,-1.32,0,-8.72);
  box(0,.058,0,1.82,.116,.783,steel);
  box(0,.122,0,1.76,.024,.73,ink);
  for(const s of [-1,1]){
    box(.884*s,.569,-.319,.052,1.136,.054,steel);
    box(.884*s,.384,0,.05,.052,.72,steel);
    const x=.354*s, color=s>0?0x285273:red;
    tube(x,.57,0,.59,.87,.59,color);
    for(const y of [.146,.43,.718,1])tube(x,y,0,.614,.026,.614,0x535964);
    tube(x,.568,0,.594,.202,.594,0xfff1d5);
    label(s>0?'ATF':'5W-30',x,.57,.302,.301,.108,'#fff1d5','#151b22');
    tube(x+.16,1.025,0,.081,.044,.081,steel);
  }
  box(0,1.11,-.319,1.76,.052,.054,steel);
  tube(-.39,1.109,0,.053,.218,.053,steel);
  tube(-.39,1.216,0,.164,.112,.164,red,0,half);
  rod([-.39,1.216,.069],[-.29,1.284,.069],.025,silver);
  tube(-.29,1.284,.117,.032,.098,.032,ink,0,half);
  rod([-.45,1.245,0],[-.718,1.245,0],.039,silver);
  tube(-.718,1.182,0,.039,.159,.039,silver);
  if(!kit.low)for(const x of [.28,.451]){
    box(x,1.115,.067,.143,.218,.174,0xede2ca);
    tube(x,1.242,.099,.066,.041,.066,red);
    box(x,1.11,.156,.12,.1,.012,0x25496b);
  }
  pool(0,0,2.5,1.37);
}

function cableRamp(kit:Kit){
  const {box,wedge,rod}=kit.frame(kit.root,6.85,0,-4.96,.19);
  box(0,.017,0,.199,.034,5.16,ink);
  for(const s of [-1,1])wedge(.157*s,.016,0,5.16,.032,.116,0x12141b,0,0,s*half);
  for(let i=0;i<24;i++){
    box(0,.036,-2.473+i*.215,.183,.006,.145,i%4?0xf0ae32:steel);
  }
  rod([0,.015,2.58],[.88,.015,2.95],.028,ink);
  rod([0,.015,-2.58],[1.2,.015,-2.84],.028,ink);
}
