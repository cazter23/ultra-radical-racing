import { amber, ice, ink, red, silver, steel, warm, type Frame, type Kit, type Point } from './meetKit';
import { tyre } from './meetWorkshop';

type Pose='shoot'|'phone'|'talk'|'lean'|'work'|'seat'|'eat'|'wipe'|'watch';
type Guest=[number,number,number,Pose];
const guests:Guest[]=[
  [-2.65,-3.04,.76,'shoot'],[-2.92,-4.84,.94,'phone'],[-4.72,-2.43,1.68,'talk'],
  [2.03,-3.9,-1.02,'watch'],[2.66,-5.26,-.62,'phone'],[4.52,-2.74,-1.55,'lean'],
  [-3.48,-7.12,2.84,'work'],[-2.32,-7.5,-2.54,'watch'],[-4.5,-7.31,2.44,'talk'],
  [.61,-6.49,2.5,'phone'],[1.88,-6.27,-2.82,'watch'],[2.85,-6.9,-1.4,'talk'],
  [-7.54,-16.28,-1.64,'work'],[-1.46,-15.2,-1.86,'watch'],[7.72,-12.86,3.1,'phone'],
  [-7.42,-6.74,1.2,'seat'],[-6.05,-6.96,-1.46,'eat'],[6.14,-8.25,1.14,'talk'],
  [-.56,-10.8,.05,'talk'],[-.36,-9.44,3.14,'phone'],
  [-8.2,-7.74,.26,'talk'],[-7.37,-8.25,-.53,'watch'],[-10,-7.93,1.45,'phone'],
  [9.42,-12.96,3.06,'watch'],[10.25,-12.27,-2.35,'talk'],[7.3,-7.62,-1.85,'phone'],
  [5.41,-6.97,1.73,'seat'],[6.85,-7.18,-1.75,'eat'],[-12,-8.53,1.45,'talk'],
  [-11.25,-8.31,-1.9,'watch'],[-11.46,-4.39,.24,'wipe'],[9.07,-6.29,-.82,'shoot'],
  [-1.61,-12.46,.72,'watch'],[.28,-11.42,-1.54,'talk'],[-5.84,-9.01,1.45,'watch'],
  [5.68,-8.97,-.39,'phone'],
];
export const attendance=(low:boolean)=>guests.slice(0,low?20:36);

type Outfit='bomber'|'hoodie'|'varsity'|'tech'|'crew';
const styles:Outfit[]=['bomber','hoodie','varsity','tech'];
const sides=[-1,1];
function between(a:Point,b:Point,t:number):Point {
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
}

function legs(kit:Kit,f:Frame,pose:Pose,hip:number,shift:number,style:Outfit,pants:number,trim:number,i:number){
  const seated=pose==='seat'||pose==='eat', kneeling=pose==='work'||pose==='shoot';
  const cargo=style==='varsity'||style==='crew', loose=style==='hoodie';
  if(seated){
    f.box(0,.43,0,.52,.052,.44,ink);
    f.box(0,.73,-.22,.49,.31,.05,steel,0,-.12);
    for(const s of sides){
      f.rod([s*.24,.41,-.19],[s*.24,.9,-.24],.026,silver);
      for(const d of sides) f.rod([s*.23,0,d*.19],[s*.23,.43,-d*.19],.03,steel);
    }
  }
  for(const s of sides){
    const back=kneeling&&s<0;
    const ankle:Point=[s*(seated?.2:.16+i%3*.018),back?.124:.115,
      back?-.37:seated||kneeling?.41:s*(.06+i%4*.018)];
    const knee:Point=[s*.153+shift*.5,back?.092:kneeling?.49:seated?.54:hip*.53,
      back?.032:kneeling||seated?.405:ankle[2]+(shift*s<0?.105:.051)];
    const thigh:Point=[shift+s*.094,hip,0];
    const r=loose?.098:cargo?.09:.079;
    f.taper(thigh,between(thigh,knee,1.07),r+.028,r,pants,.91,1);
    f.taper(between(knee,ankle,-.07),between(knee,ankle,.94),r,cargo?.084:.064,pants);
    if(kneeling||seated) f.ball(...knee,r*1.98,r*2.09,r*2.09,pants);
    f.taper(between(knee,ankle,.85),ankle,cargo?.086:.066,cargo?.084:.058,loose?ink:pants);
    if(cargo){
      const pocket=between(thigh,knee,.55);
      pocket[0]+=s*.088;
      f.box(...pocket,.044,.15,.135,pants);
      f.box(pocket[0]+s*.009,pocket[1]+.056,pocket[2],.049,.038,.142,ink);
    }
    // Back foot pivots onto its toe in the half-kneel.
    const shoe=kit.frame(f.node,ankle[0],back?.207:0,ankle[2],s*.15);
    if(back) shoe.node.rotation.set(Math.PI/2,s*.15,0,'YXZ');
    const upper=i%3===1?0xeee6d6:ink;
    shoe.box(0,.012,.058,.139,.024,.298,ink);
    shoe.box(0,.035,.058,.142,.025,.296,0xede7d9);
    shoe.wedge(0,.096,.087,.136,.101,.238,upper);
    shoe.taper([0,.046,-.023],[0,.148,-.023],.074,.064,upper,.91,1);
    shoe.box(0,.083,-.09,.112,.075,.022,trim);
    shoe.box(0,.115,.053,.079,.012,.063,steel,0,.31);
    for(const side of sides) shoe.box(side*.068,.077,.064,.008,.022,.104,trim,0,0,0,-.24);
  }
}

function jacket(f:Frame,style:Outfit,fabric:number,trim:number,pants:number){
  // Shoulder is the local origin. The entire outfit follows the spine.
  const {taper,box,wedge,rod}=f;
  const hood=style==='hoodie', crew=style==='crew', tech=style==='tech';
  const waist=hood?.211:.176, chest=hood?.252:.227;
  const hem=tech?-.338:hood?-.534:-.45;
  taper([0,-.588,0],[0,-.434,0],.18,.174,pants,1,.76);
  taper([0,-.49,0],[0,-.413,0],.185,.177,ink,1,.76);
  if(tech) taper([0,-.455,0],[0,-.301,0],.183,.17,warm,1,.75);
  taper([0,hem,0],[0,-.065,0],waist,chest,fabric,1,.69);
  taper([0,-.067,0],[0,.035,0],chest,.158,fabric,1,.69);
  taper([0,hem-.014,0],[0,hem+.038,0],waist+.003,waist+.009,crew?ink:fabric,1,.7);
  taper([0,.013,0],[0,.066,0],.116,.096,ink,1,.87);
  if(hood){
    taper([0,-.159,-.129],[0,.068,-.091],.084,.19,fabric,1,.69);
    f.ball(0,.057,-.06,.398,.124,.263,fabric);
    taper([0,-.447,.139],[0,-.288,.156],.142,.088,fabric,1,.31);
    for(const s of sides){
      rod([s*.05,.026,.112],[s*.057,-.066,.175],.009,warm);
      rod([s*.057,-.066,.175],[s*.062,-.191,.176],.009,warm);
      rod([s*.081,-.297,.165],[s*.126,-.418,.151],.012,ink);
    }
  } else if(style==='bomber'){
    taper([0,-.458,.111],[0,-.054,.126],.052,.104,warm,1,.32);
    wedge(0,-.03,.105,.156,.099,.062,warm);
    for(const s of sides){
      rod([s*.05,-.454,.13],[s*.103,-.049,.141],.014,silver,0,true);
      wedge(s*.094,-.02,.118,.066,.15,.042,fabric,0,-.35,s*.29,s*.32);
      box(s*.141,-.314,.092,.018,.119,.019,ink,0,0,s*.65,-s*.38);
    }
  } else {
    rod([0,hem,.128],[0,-.05,.16],.012,silver,0,true);
    if(style==='varsity'){
      for(const offset of [0,.023])
        taper([0,hem+offset,0],[0,hem+offset+.01,0],.185,.187,warm,1,.71);
      taper([0,.043,0],[0,.055,0],.11,.106,warm,1,.88);
      box(.097,-.114,.141,.065,.083,.014,warm,0,0,.34);
      box(.097,-.114,.15,.04,.056,.012,trim,0,0,.34);
    } else if(tech){
      box(-.108,-.13,.137,.108,.095,.028,ink,0,0,-.35);
      rod([-.153,.007,.096],[-.046,-.124,.164],.049,ink,0,true);
      rod([-.046,-.124,.164],[.144,-.342,.109],.049,ink,0,true);
      rod([-.155,.004,-.084],[.146,-.349,-.104],.048,ink,0,true);
      box(.046,-.225,.156,.262,.135,.093,ink,0,0,0,-.41);
      box(.055,-.204,.205,.218,.012,.009,silver,0,0,0,-.41);
      box(.119,-.26,.206,.038,.021,.01,trim);
    } else {
      for(const s of sides){
        box(s*.099,-.154,.137,.121,.117,.025,fabric,0,0,s*.34);
        box(s*.099,-.108,.154,.122,.026,.019,trim,0,0,s*.34);
        box(s*.159,-.466,.073,.078,.126,.101,ink);
      }
      box(0,-.461,.145,.079,.048,.016,silver);
      f.label('BAY 07',0,-.137,-.161,.242,.062,'#172535','#ffd780',Math.PI,0,'stencil');
    }
  }
}

function portrait(f:Frame,i:number,skin:number,fabric:number,trim:number){
  const {box,ball,wedge,taper}=f;
  const hair=[0x201d27,0x482c29,0x191827,0x995237,0x302332,0x171b24,0xb59b75][i%7];
  const cut=i%6;
  taper([0,.016,0],[0,.157,.017],.072,.061,skin);
  f.sculptedHead(0,.207,.022,.202,.256,.212,skin);
  for(const s of sides){
    ball(s*.098,.193,.014,.028,.054,.029,skin);
    // Angled brow and eyelid follow the cheek plane.
    box(s*.039,.226,.117,.049,.01,.011,hair,0,0,s*.37,s*.09);
    box(s*.04,.207,.115,.037,.006,.012,0x3b2526,0,0,s*.4);
    if(i%4===3||cut===2){
      wedge(s*.045,.209,.123,.092,.048,.023,0x182338,0,0,s*.35);
      box(s*.045,.224,.134,.076,.006,.006,steel,0,0,s*.35);
      box(s*.097,.217,.056,.012,.012,.119,ink,0,s*.09);
    }
  }
  wedge(0,.191,.127,.024,.043,.026,skin);
  box(0,.148,.112,.04,.005,.011,0x844c42);
  ball(0,.248,-.024,.222,.216,.173,hair);
  ball(0,.286,.019,.224,.14,.23,hair);
  if(cut===0){
    const d=i%12===0?1:-1;
    ball(0,.303,.012,.249,.149,.261,fabric);
    f.tube(0,.277,.012,.251,.037,.266,fabric);
    wedge(0,.27,.012+d*.159,.141,.022,.132,fabric,0,0,d===1?0:Math.PI);
    for(const s of sides)
      wedge(s*.081,.259,.012+d*.147,.055,.021,.109,fabric,0,0,d===1?0:Math.PI,-s*.31);
    box(0,.309,.012+d*.137,.05,.028,.011,trim);
  } else if(cut===1){
    ball(0,.298,.012,.245,.197,.261,fabric);
    f.tube(0,.268,.012,.256,.067,.272,fabric);
    for(let n=0;n<20;n++){
      const a=n*Math.PI/10;
      box(.127*Math.sin(a),.268,.012+.135*Math.cos(a),.012,.061,.009,fabric,0,0,a);
    }
    box(.042,.264,.143,.035,.047,.01,warm,0,0,.31);
  } else if(cut===2){
    taper([0,.236,.012],[0,.279,.012],.169,.128,fabric,1,1.06);
    taper([0,.275,.012],[0,.37,.012],.129,.111,fabric,1,1.06);
    f.tube(0,.298,.012,.255,.019,.269,ink);
  } else if(cut===3){
    for(let n=-2;n<=2;n++)
      wedge(n*.039,.329-Math.abs(n)*.011,.037,.069,.11,.18,hair,0,-.38,.23,-.33);
  } else if(cut===4){
    ball(0,.32,-.105,.126,.134,.141,hair);
    f.tube(0,.293,-.091,.128,.021,.118,trim);
    taper([0,.304,-.124],[0,.112,-.19],.053,.028,hair);
  } else {
    taper([0,.084,-.056],[0,.272,-.02],.137,.111,hair,1,.7);
    for(const s of sides) wedge(s*.096,.18,.029,.049,.207,.133,hair,0,0,s*.18,s*.12);
    wedge(-.025,.27,.115,.157,.071,.048,hair,0,0,-.24,.17);
  }
}

function arms(f:Frame,pose:Pose,style:Outfit,skin:number,fabric:number,trim:number){
  const {taper}=f;
  const crew=style==='crew', hood=style==='hoodie';
  const sleeve=style==='varsity'?0xf0e4cf:fabric;
  for(const s of sides){
    const raised=pose==='shoot'||pose==='phone'||pose==='eat'&&s>0;
    const elbow:Point=[s*.287,raised?-.206:-.274,raised?.183:.082];
    let palm:Point;
    switch(pose){
      case 'shoot': palm=[s*.106,.093,.324]; break;
      case 'phone': palm=[s*.059,-.028,.366]; break;
      case 'wipe': palm=[s*.131,-.32,.392]; break;
      case 'work': palm=[s*.15,-.345,.377]; break;
      case 'eat': palm=s>0?[.203,-.082,.395]:[-.167,-.307,.354]; break;
      case 'seat': palm=[s*.176,-.35,.315]; break;
      case 'talk': palm=[s*.202,-.142+s*.073,.395]; break;
      case 'lean': palm=[s*.153,-.392,.155]; break;
      default: palm=[s*.232,-.554,.107+s*.047];
    }
    const r=hood?.098:.081;
    const shoulder:Point=[s*.184,-.03,0];
    taper(between(shoulder,elbow,-.12),between(shoulder,elbow,1.1),r,r*.83,sleeve);
    f.ball(...shoulder,r*1.93,r*1.71,r*1.96,sleeve);
    if(style==='bomber'||style==='varsity'||crew){
      for(const t of [.32,.48])
        taper(between(shoulder,elbow,t),between(shoulder,elbow,t+.094),r*1.01,r*.99,t===.32?trim:ink);
    }
    f.ball(...elbow,r*1.67,r*1.67,r*1.67,sleeve);
    const wrist=between(elbow,palm,.82);
    taper(between(elbow,palm,-.08),wrist,crew?.048:r*.84,crew?.031:.049,crew?skin:sleeve);
    if(crew) taper(between(shoulder,elbow,.82),elbow,.079,.074,steel);
    else taper(between(elbow,palm,.68),between(elbow,palm,.85),.057,.046,ink);
    // Thumbs face inward, with fingers extending past the grip.
    taper(wrist,palm,.034,.049,skin,.76,1);
    taper(palm,between(elbow,palm,1.135),.049,.023,skin,.76,1);
    taper([palm[0]-s*.023,palm[1]-.024,palm[2]],[palm[0]-s*.043,palm[1]+.025,palm[2]],.017,.013,skin);
  }
}

function accessories(kit:Kit,f:Frame,ground:Frame,pose:Pose,i:number){
  const {box,tube,taper}=f;
  if(pose==='shoot'){
    box(0,.106,.336,.185,.119,.082,ink);
    box(0,.113,.292,.119,.076,.009,steel);
    tube(0,.108,.425,.111,.142,.111,ink,0,Math.PI/2);
    tube(0,.108,.473,.116,.015,.116,red,0,Math.PI/2);
    tube(0,.108,.498,.088,.009,.088,0x273950,0,Math.PI/2);
    box(0,.193,.335,.092,.065,.061,ink);
    const flash=kit.frame(f.node,0,.198,.37,0,true);
    flash.box(0,0,0,.078,.038,.012,ice,10);
    kit.ticks.push(t=>{flash.node.visible=(t+i)%17>16.89;});
    ground.box(-.46,.119,.136,.381,.238,.271,ink);
    ground.box(-.46,.223,.136,.393,.042,.284,steel);
    ground.box(-.46,.249,.136,.183,.039,.049,ink);
    for(const s of sides) ground.box(-.46+s*.119,.182,.275,.035,.103,.014,silver);
  } else if(pose==='phone'){
    box(0,-.003,.369,.092,.171,.019,ink,0,.25);
    box(0,0,.358,.079,.146,.006,ice,1.8,.25);
  } else if(pose==='eat'){
    taper([.147,-.168,.395],[.147,.012,.395],.039,.054,red);
    tube(.147,.014,.395,.116,.014,.116,warm);
    tube(.147,.052,.395,.011,.082,.011,ice);
    box(-.087,-.317,.362,.147,.078,.123,warm);
    box(-.087,-.28,.362,.154,.016,.129,red);
  } else if(pose==='wipe'){
    box(0,-.367,.39,.374,.025,.237,ice);
    f.wedge(0,-.414,.503,.377,.119,.033,ice,0,-.15);
    box(0,-.371,.514,.37,.012,.016,steel);
  }
}

function guest(kit:Kit,[x,z,yaw,pose]:Guest,i:number){
  const ground=kit.frame(kit.root,x,0,z,yaw);
  const seated=pose==='seat'||pose==='eat', kneeling=pose==='work'||pose==='shoot';
  const style=pose==='work'||pose==='wipe'?'crew':styles[i%4];
  const hip=seated?.554:kneeling?.476:.881+(i*7%11)*.009;
  const shift=seated||kneeling?0:i%2?.036:-.034;
  const skin=[0xa36242,0xedbd92,0xc88964,0xe0a37c,0x754936][i%5];
  const fabric=style==='crew'?0x294559:
    [0xb42b38,0x567592,0x20564f,0x52456a,0xe39437,0x423953,0x943b41,0x273b53,0xe3d9c4][i%9];
  const pants=style==='crew'?0x213449:[0x28354c,0x181820,0x55535c,0x665743,0x283d3c][i%5];
  const trim=style==='crew'?amber:x<-2?ice:x>2?0xff6041:0xcb68ff;
  ground.pool(0,0,1.28,1.1);
  legs(kit,ground,pose,hip,shift,style,pants,trim,i);
  const spine=kit.frame(ground.node,shift,hip,0);
  spine.node.rotation.x=pose==='lean'?-.195:pose==='work'||pose==='wipe'?.43:seated?.055:.085;
  spine.node.rotation.z=shift*1.22;
  const body=kit.frame(spine.node,0,.491,0);
  jacket(body,style,fabric,trim,pants);
  const live=!kit.low&&i<12;
  const head=kit.frame(body.node,0,0,0,0,live);
  const pitch=pose==='phone'?.37:pose==='watch'?.18:pose==='shoot'?-.1:0;
  head.node.rotation.x=pitch;
  portrait(head,i,skin,fabric,trim);
  if(live) kit.ticks.push(t=>{
    head.node.rotation.y=.17*Math.sin(i+t*.83);
    head.node.rotation.x=pitch+.048*Math.sin(t*1.5+i);
  });
  const gesture=pose==='talk'&&!kit.low;
  const sleeves=gesture?kit.frame(body.node,0,0,0,0,true):body;
  if(gesture) kit.ticks.push(t=>{sleeves.node.rotation.x=.16*Math.sin(t*2+i);});
  arms(sleeves,pose,style,skin,fabric,trim);
  accessories(kit,body,ground,pose,i);
}

function stall(kit:Kit,x:number,z:number,name:string,accent:number) {
  const f=kit.frame(kit.root,x,0,z);
  const {box,rod,label,tube,pool}=f;
  for(const s of [-1,1]) {
    box(0,2.68,s*.68,3.32,.083,1.48,ink,0,s*.31);
    for(const d of [-1,1]) {
      rod([s*1.51,0,d*1.27],[s*1.51,2.47,d*1.27],.052,silver);
      rod([s*1.51,2.19,d*1.27],[s*.87,2.55,d*1.27],.033,silver);
    }
  }
  box(0,2.36,1.36,3.34,.31,.06,accent,.48);
  label(name,0,2.38,1.402,2.29,.274,'#111426','#ffffff',0,0,'street');
  box(0,2.31,.89,2.62,.035,.082,accent,1.6);
  pool(0,.5,5,4,accent);
  box(0,.83,0,2.02,.076,.72,steel);
  for(const s of [-1,1]) for(const d of [-1,1]) rod([s*.84,0,d*.29],[s*.84,.82,-d*.29],.037,silver);
  if(x<0) {
    box(0,.89,0,.55,.04,.38,ink);
    box(0,1.1,-.19,.55,.41,.032,ink,0,-.2);
    box(0,1.11,-.168,.51,.36,.015,ice,1.4,-.2);
    for(let i=0;i<6;i++) box(.4+i*.08,.914,0,.042,.086,.26,silver);
  } else if(x>2) {
    for(let i=0;i<3;i++) tyre(f,.71,.15+i*.284,1.07);
    box(-.55,.31,.48,.72,.54,.62,red);
    box(-.55,.6,.48,.78,.085,.67,silver);
    rod([-.67,.88,.13],[.45,.88,.12],.074,silver);
  } else {
    for(let j=0;j<6;j++) box(j*.26-.8,.9,0,.23,.06,.31,[red,ice,amber][j%3]);
    for(let j=0;j<3;j++) label(['NAMI','404','夜走会'][j],-.52+j*.5,.946,0,.37,.21,'#32184a','#ffeeff',0,-Math.PI/2,'street');
  }
  for(const dx of [-.94,.94]) tube(dx,.98,.2,.083,.21,.083,amber);
  const flag=kit.frame(f.node,-1.49,2.17,1.25,0,true);
  flag.box(0,-.67,0,.34,1.34,.023,accent);
  for(let j=0;j<3;j++) flag.box(0,-.84-j*.13,.018,.31,.054,.01,ink,0,0,0,.34);
  kit.ticks.push(t=>{flag.node.rotation.x=.07*Math.sin(t*2+x);});
}

export function gathering(kit:Kit) {
  stall(kit,-10.6,-5.95,'APEX // 01',ice);
  stall(kit,5.34,-10.53,'REDSHIFT',0xff4e27);
  stall(kit,-1.08,-12.01,'PIXEL RIOT',0xe666ff);
  attendance(kit.low).forEach((g,i)=>guest(kit,g,i));
}
