import { amber, ice, ink, red, silver, steel, warm, type Kit, type Point } from './meetKit';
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

function guest(kit:Kit,[x,z,yaw,pose]:Guest,i:number) {
  const f=kit.frame(kit.root,x,0,z,yaw);
  const {ball,box,rod,tube,pool}=f;
  const sitting=pose==='seat'||pose==='eat', bent=pose==='work'||pose==='shoot';
  const height=(i*7%11)*.013;
  const hip=sitting ? .55:bent ? .43:.91+height;
  const lean=pose==='lean'?-.12:bent ? .21:pose==='wipe' ? .25:.045;
  const shoulder=hip+.49+height*.3;
  const skin=[0xa36242,0xedbd92,0xc88964,0xe0a37c,0x754936][i%5];
  const jacket=[ink,0x38536c,0xe3d9c4,0xb93135,0x37323e,0x161a2a,0x384434,0x524471][i%8];
  const jeans=[0x28354c,0x181820,0x55535c,0x665743][i%4];
  const trim=x<-2?ice:x>2?0xff6041:0xcb68ff;
  pool(0,0,1.28,1.1);
  if(sitting) {
    box(0,.43,0,.55,.064,.46,steel);
    box(0,.68,-.21,.54,.4,.05,steel);
    for(const s of [-1,1]) for(const d of [-1,1]) rod([s*.22,0,d*.18],[s*.22,.42,-d*.18],.035,silver);
  }
  // Weight rests on the planted foot. Kneeling figures have one knee on the pavement.
  for(const s of [-1,1]){
    const back=bent && s<0;
    const foot:Point=[s*.17,.081,back?-.39:sitting||bent ? .38:s*.083];
    const knee:Point=[s*.148,back ? .077:bent ? .49:sitting ? .51:hip*.52,back ? .044:sitting||bent ? .426:.076+s*.057];
    rod([s*.101,hip,0],knee,.183,jeans);
    ball(...knee,.173,.19,.173,jeans);
    rod(knee,foot,.148,jeans);
    box(foot[0],.084,foot[2]+.05,.159,.135,.301,i%3?ink:silver);
    box(foot[0],.025,foot[2]+.05,.165,.043,.31,silver);
  }
  ball(0,hip,0,.395,.28,.299,jeans);
  rod([0,hip,0],[0,shoulder,lean],.376,jacket);
  ball(0,shoulder-.064,lean,.466,.26,.351,jacket);
  tube(0,hip,.002,.391,.073,.391,ink);
  rod([0,hip,.189],[0,shoulder,lean+.184],.013,silver);
  box(.09,shoulder-.066,lean+.167,.071,.04,.019,trim,1);
  if(i%2) ball(0,shoulder,lean-.124,.389,.211,.215,jacket);
  const live=!kit.low && i<12;
  const head=live?kit.frame(f.node,0,shoulder,lean,0,true):f;
  const hy=live?0:shoulder,hz=live?0:lean;
  head.tube(0,hy+.077,hz,.134,.18,.134,skin);
  head.ball(0,hy+.223,hz+.026,.223,.294,.242,skin);
  head.ball(0,hy+.297,hz,.253,.192,.269,i%5?ink:0x724230);
  if(i%3===0) {
    head.tube(0,hy+.32,hz,.262,.091,.273,jacket);
    head.ball(0,hy+.288,hz+.159,.23,.024,.196,jacket);
  } else if(i%3===1) head.ball(0,hy+.161,hz-.082,.266,.332,.139,ink);
  if (i < 15) {
    for (const side of [-1,1]) {
      head.ball(side*.107,hy+.211,hz+.016,.036,.062,.031,skin);
      head.box(side*.043,hy+.233,hz+.132,.024,.012,.014,ink);
      head.box(side*.045,hy+.255,hz+.132,.047,.009,.009,ink);
    }
    head.ball(0,hy+.204,hz+.146,.029,.046,.032,skin);
    head.box(0,hy+.168,hz+.139,.052,.009,.009,0x82483f);
    if (i%3===0) head.box(0,hy+.324,hz+.132,.056,.029,.008,trim);
    if (i%3===2) {
      rod([-.15,shoulder,lean+.11],[.145,hip+.12,.181],.043,ink,0,true);
      box(.06,hip+.22,.19,.27,.142,.096,ink,0,0,0,-.23);
      box(.054,hip+.24,.244,.214,.013,.01,silver,0,0,0,-.23);
    }
    f.label(x< -2?'APEX':x>2?'RS / 86':'RIOT',0,shoulder-.14,lean-.2,.257,.077,'#131523','#f8edd9',Math.PI);
  }
  if(i%4===0) head.box(0,hy+.223,hz+.132,.21,.051,.032,ink);
  if(live) kit.ticks.push(t=>{
    head.node.rotation.y=.2*Math.sin(i+t*.83);
    head.node.rotation.x=(pose==='watch' ? .28:0)+.059*Math.sin(t*1.5+i);
  });
  const camera=pose==='shoot'||pose==='phone';
  const hands=pose==='talk'&&!kit.low?kit.frame(f.node,0,shoulder,lean,0,true):null;
  if(hands) kit.ticks.push(t=>{hands.node.rotation.x=.16*Math.sin(t*2+i);});
  for(const s of [-1,1]) {
    const arm=hands ?? f;
    const a=hands?0:shoulder,b=hands?0:lean;
    const wrist:Point=camera?[s*.091,a+.103,b+.33]:
      pose==='work'||pose==='wipe'?[s*.14,a-.26,b+.457]:
      pose==='talk'||s===1&&pose==='eat'?[s*.19,a-.122,b+.414]:
      [s*.214,a-.54,b+(sitting ? .28:.098)];
    const elbow:Point=[s*.281,a-.271,b+(camera ? .174:.094)];
    arm.rod([s*.18,a,b],elbow,.144,jacket);
    arm.ball(...elbow,.141,.141,.141,jacket);
    arm.rod(elbow,wrist,.111,i%4?jacket:skin);
    arm.ball(...wrist,.101,.121,.103,skin);
  }
  if(camera){
    box(0,shoulder+.12,lean+.34,.185,.116,.045,ink);
    box(0,shoulder+.12,lean+.315,.149,.089,.008,ice,2);
    if(pose==='shoot'){
      tube(0,shoulder+.12,lean+.412,.118,.155,.118,steel,0,Math.PI/2);
      const flash=kit.frame(f.node,0,shoulder+.227,lean+.36,0,true);
      flash.box(0,0,0,.11,.06,.045,ice,10);
      kit.ticks.push(t=>{flash.node.visible=(t+i)%17>16.89;});
    }
  }
  if (pose==='shoot') {
    box(-.41,.14,.13,.46,.264,.31,ink);
    box(-.41,.24,.13,.47,.03,.32,steel);
    rod([-.59,.27,.13],[-.22,.27,.13],.04,ink);
    tube(-.34,.103,.46,.138,.206,.138,ink);
    tube(-.34,.18,.46,.14,.017,.14,silver);
  }
  if(pose==='eat') box(.19,shoulder-.098,lean+.414,.135,.15,.12,warm);
  if(pose==='wipe') box(0,shoulder-.31,lean+.46,.48,.024,.35,ice);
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
  label(name,0,2.38,1.402,2.29,.274,'#111426');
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
    for(let j=0;j<3;j++) label(['NAMI','404','夜走会'][j],-.52+j*.5,.946,0,.37,.21,'#32184a','#ffeeff',0,-Math.PI/2);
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
