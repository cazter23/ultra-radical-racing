import { amber, ice, ink, red, silver, steel, type Kit } from './meetKit';
import { tyre } from './meetWorkshop';

const half=Math.PI/2, cone=0xff6a1a;

// Working clutter around the inspection pad. Anything taller than the jack stays outside the
// picker orbit (about 7.9 m) so dragging the camera never parks it inside a prop.
export function floor(kit:Kit){
  chest(kit);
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
  rod([0,.2,-.42],[0,.95,-1.12],.04,steel);
  box(0,.96,-1.13,.22,.05,.05,ink);
  pool(0,0,.8,1.4);
}

function cones(kit:Kit){
  const {box,tube}=kit.frame(kit.root,-4.05,0,3.05,.3);
  for(const [x,z] of [[0,0],[.62,.36],[.34,.12]] as const){
    const stacked=x===.34;
    box(x,.015,z,.38,.03,.38,ink);
    for(let j=0;j<6;j++){
      const w=.27-j*.038,y=.06+j*.085+(stacked?.05:0);
      tube(x,y,z,w,.09,w,j===2||j===3?0xeeeeea:cone);
    }
  }
  tube(-.42,.04,.28,.42,.07,.42,ink,0,0,0,half);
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
  const f=kit.frame(kit.root,-6.2,0,-4.9,.4);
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
