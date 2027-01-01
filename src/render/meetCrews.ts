import { amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';
import { tyre } from './meetWorkshop';

// Keep the middle of the apron open for the featured car. Each stand has its
// own structure and footprint, baked into the meet's static batches.
function apex(kit: Kit) {
  const {box,rod,wordmark,pool,ring}=kit.frame(kit.root,-10.6,0,-5.95,.22);
  const carbon=0x102231, cyan=0x00d9fb;
  // A cantilevered paddock wing carried by two rear wishbones.
  for (const s of [-1,1]) {
    const x=s*1.5;
    box(x,.1,-.46,.32,.2,1.25,carbon);
    rod([x,.16,-.82],[x,2.97,-.98],.14,silver,0,true);
    rod([x,.76,-.85],[x,2.81,1.02],.11,silver,0,true);
    box(x,2.81,.05,.18,.24,2.55,carbon);
    box(x,2.72,.05,.19,.035,2.52,cyan,2);
  }
  box(0,2.97,.05,3.64,.14,2.62,0xe4eff4);
  box(0,2.91,1.36,3.66,.58,.12,carbon);
  wordmark('apex',0,2.91,1.426,3.52,.48);
  box(0,2.59,1.32,3.52,.035,.06,cyan,2);
  box(0,.48,.14,2.38,.96,.73,carbon);
  box(0,.97,.14,2.53,.08,.8,silver);
  box(0,.74,.52,2.36,.04,.04,cyan,1.6);
  wordmark('apex',0,.47,.52,1.65,.28);
  // Twin timing monitors and a wheel on a balancing stand.
  for (const s of [-1,1]) {
    const x=s*.56;
    box(x,1.43,-.2,.065,.88,.06,steel);
    box(x,1.74,-.13,1.05,.65,.12,ink);
    box(x,1.74,-.06,.96,.56,.03,0x113653,1);
    for(let i=0;i<5;i++) {
      box(x-.1,1.92-i*.09,-.04,.68-i*.09,.031,.018,i===0?cyan:ice,1);
      box(x+.32,1.92-i*.09,-.04,.16,.031,.018,cyan,2);
    }
  }
  ring(.69,1.35,.36,.64,.64,.84,ink);
  for (let i=0;i<3;i++) box(.69,1.35,.36,.045,.5,.04,silver,0,0,0,i*Math.PI/3);
  pool(0,.5,5,4,ice);
}

function redshift(kit:Kit) {
  const f=kit.frame(kit.root,5.34,0,-10.53,-.09);
  const {box,rod,tube,wordmark,pool}=f;
  const rust=0x842322, cream=0xffdda7;
  // Rolled canvas valance and raked fabric awning over a mobile tyre shop.
  for(const s of [-1,1]) {
    const x=s*1.5;
    tube(x,1.49,-1.08,.105,2.98,.105,steel);
    rod([x,1.78,-1.08],[x,2.42,1.15],.077,steel);
    rod([x,3.06,-1.08],[x,2.42,1.15],.08,ink);
    box(x,1.09,-1.08,.18,2.18,.18,rust);
  }
  for(let i=0;i<9;i++) {
    const x=(i-4)*.39;
    const fabric=i===1||i===7?cream:rust;
    box(x,2.78,0,.39,.08,2.46,fabric,0,.27);
    box(x,2.36,1.18,.39,.23,.08,fabric);
  }
  box(0,2.76,1.23,3.18,.68,.18,cream);
  wordmark('redshift',0,2.76,1.33,3.07,.58);
  for(const x of [-1.29,1.29]) {
    box(x,2.59,1.11,.09,.55,.09,steel);
    rod([x,2.97,1.13],[x,3.21,1.57],.047,steel);
    box(x,3.19,1.58,.39,.084,.23,ink);
    box(x,3.14,1.58,.33,.04,.2,warm,1.2);
  }
  // Tool chest, brass air tank, coiled hose and three tyre sizes.
  box(-.53,.48,.35,1.51,.88,.72,red);
  box(-.53,.96,.35,1.59,.09,.78,steel);
  for(let j=0;j<4;j++) box(-.53,.26+j*.18,.72,1.29,.045,.04,silver);
  tube(-1.2,1.49,-.49,.39,1.19,.39,amber);
  for(let j=0;j<3;j++) {
    tyre(f,.86,.15+j*.284,.55);
    f.ring(-1.46,1.43+j*.025,-.21,.52,.52,.28,ink);
  }
  box(0,2.16,-1.05,2.95,.14,.16,steel);
  box(0,2.11,-.96,2.82,.047,.063,amber,1.6);
  pool(0,.5,5,4,0xff4e27);
}

function pixel(kit:Kit) {
  const {box,wordmark,label,pool}=kit.frame(kit.root,-1.08,0,-12.01);
  const violet=0x371467, pink=0xff28de, lime=0xbaff19;
  // Arcade cabinet silhouette with stepped end plates and a pixel ghost.
  for (const s of [-1,1]) {
    box(s*1.46,1.12,-.48,.18,2.24,1.1,violet);
    box(s*1.46,2.31,.02,.21,.44,2.1,violet);
    box(s*1.46,2.74,.38,.23,.46,1.4,pink,.65);
    box(s*1.46,1.12,.09,.084,2.22,.06,pink,1.7);
    for(let j=0;j<3;j++) box(s*(1.52+.087*j),2.49,.99,.062,.36-.086*j,.06,lime,1.1);
  }
  box(0,2.66,.29,2.92,.18,1.64,ink);
  box(0,2.62,1.11,3.05,.69,.17,violet);
  wordmark('pixel',0,2.63,1.202,2.92,.53);
  box(0,2.27,1.14,3.08,.04,.08,pink,1.5);
  box(0,3.07,.91,.66,.27,.18,pink,1.2);
  box(0,3.25,.91,.42,.12,.18,pink,1.2);
  for(const s of [-1,1]) {
    box(s*.135,3.1,1.01,.083,.13,.044,ink);
    box(s*.24,2.93,.91,.135,.15,.18,pink,1.2);
  }
  // CRT stack on the right, sticker and cartridge counter on the left.
  box(-.39,.46,.05,1.83,.86,.68,violet);
  box(-.39,.91,.05,1.91,.07,.74,ink);
  for(let i=0;i<3;i++){
    box(-.98+i*.59,.967,.07,.46,.05,.35,[pink,lime,ice][i]);
    label(['NAMI','404','夜走会'][i],-.98+i*.59,.998,.07,.41,.21,'#32184a','#ffeeff',0,-Math.PI/2,'street');
  }
  for(let i=0;i<3;i++) {
    const y=.39+i*.74;
    box(.95,y,.1,.78,.73,.68,0x241a34);
    box(.95,y,.45,.67,.51,.06,[0x5635cb,0xb63098,0x153567][i],1.5);
    for(let j=0;j<5;j++) box(.95,y-.17+j*.084,.485,.63,.022,.014,ink);
    box(1.22,y-.307,.45,.054,.03,.032,lime,2);
  }
  pool(0,.5,5,4,0xe666ff);
}

export function crewStands(kit:Kit) {
  apex(kit);
  redshift(kit);
  pixel(kit);
}
