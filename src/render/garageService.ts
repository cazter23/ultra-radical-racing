import * as T from 'three';
import { getCarModel } from '../car/models';
import { resolveLoadout } from '../car/customization';
import { CREWS } from '../car/crews';
import { meetCars } from './meetCars';
import { amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';

export function lift(kit:Kit){
  engineStand(kit);
  weldingCart(kit);
  extraction(kit);
  const {box,rod,tube,pool,label,node}=kit.frame(kit.root,4.4,0,-10.65,-.39);
  const models=['strada-evo','kanjo-r'].map(carId=>{
    const {car,mods,paint}=resolveLoadout({carId,slots:{paint:'paint:graphite'}});
    if(kit.low){
      const [mesh]=meetCars(undefined,[{modelId:car.model,x:0,y:1.14,z:0,yaw:0,
        crew:CREWS[0]}]);
      mesh.setColorAt(0,new T.Color(0x52606b));
      mesh.geometry.getAttribute('aAccent').setXYZ(0,.11,.15,.2);
      node.add(mesh);
      return mesh;
    }
    const v=getCarModel(car.model).build({...paint,base:0x4b5863},mods);
    v.root.position.y=1.14;
    node.add(v.root);
    v.root.traverse(o=>{
      if(o instanceof T.Mesh && (o.material.transparent || /^body_(head|tail|strip)/.test(o.name)))o.visible=false;
      o.castShadow=false;
    });
    const wheel=v.spinners[1];
    // The spare must switch visibility with its own project car.
    v.root.add(wheel);
    const radius=wheel.userData.wheelRadius as number;
    wheel.position.set(-1.62,radius-v.root.position.y,.44);
    wheel.rotation.z=-.18;
    return v.root;
  });
  models[0].name='Lift Strada';
  models[1].name='Lift Kanjo';
  models[1].visible=false;
  box(0,3.92,0,3.95,.21,.24,steel);
  box(0,3.78,0,3.35,.044,.18,warm,1.35);
  pool(0,0,5,6);
  for(const s of [-1,1]){
    const x=s*1.84;
    box(x,1.95,0,.33,3.9,.42,0x952e22);
    box(x,.061,0,.58,.122,.71,steel);
    tube(x,1.99,.229,.116,3.52,.116,silver);
    box(x,1.07,0,.42,.38,.52,ink);
    for(const d of [-1,1]){
      rod([x,1.04,d*.18],[s*.79,1.04,d*.97],.152,steel,0,true);
      tube(s*.79,1.16,d*.97,.21,.16,.21,ink);
    }
    for(let j=0;j<5;j++)box(x,.22+j*.14,.23,.31,.069,.023,amber,0,0,0,.24);
    box(.52*s,1.25,0,.33,.09,2.79,steel);
  }
  rod([.27,1.164,-1.94],[.27,1.164,1.46],.105,silver);
  tube(-.9,1.73,1.45,.079,.43,.079,silver);
  for(let j=0;j<6;j++)tube(-.9,1.61+j*.05,1.45,.154,.027,.154,amber);
  box(-1.84,1.58,.3,.375,.57,.163,steel);
  for(let i=0;i<3;i++)box(-1.84,1.4+i*.16,.405,.077,.077,.05,i?ink:red);
  label('整備中   07',-1.84,2.16,.31,.54,.164,'#f3ca59','#2a1f14');
  label('KORU    /    SERVICE',0,3.93,.14,2.7,.18);
  const tag=kit.frame(node,-1.7,1.51,.385,0,true);
  tag.box(0,-.18,.064,.164,.3,.015,0xe6d3a4);
  for(let j=0;j<4;j++)tag.box(0,-.1-j*.045,.074,.11,.01,.005,steel);
  if(!kit.low)kit.ticks.push(t=>tag.node.rotation.z=.09*Math.sin(t*1.3));
  box(.4,.13,1.48,.63,.12,1.27,red);
  box(.4,.21,1.94,.54,.106,.26,ink);
  tube(-.47,.1,.73,.62,.16,.62,ink);
  box(.92,.13,.16,.51,.11,.52,steel);
  tube(.92,.55,.16,.14,.86,.14,red);
  box(.92,1,.16,.47,.09,.36,steel);
  for(let j=0;j<4;j++)tube(2.09+j*.114,1.043,.77,.073,.103,.073,silver);
  for(const x of [2.04,2.52])for(const z of [.46,.88])tube(x,.069,z,.128,.067,.128,ink,0,0,0,Math.PI/2);
  box(2.28,.96,.67,.65,.07,.67,red);
  tube(2.28,.5,.67,.08,.9,.08,steel);
  box(2.28,.09,.67,.63,.12,.57,ink);
  for(const s of [-1,1]){
    tube(.4+.26*s,.078,1.86,.15,.061,.15,ink,0,0,0,Math.PI/2);
    tube(.4+.26*s,.078,1.09,.15,.061,.15,ink,0,0,0,Math.PI/2);
  }
  box(-.77,.18,2,.3,.36,.14,amber);
  box(-.77,.18,1.922,.26,.27,.021,warm,1.6);
  pool(-.77,1.4,1.6,2,amber);
  return (id:string)=>{
    models[0].visible=id!=='strada-evo';
    models[1].visible=!models[0].visible;
  };
}

export function electronics(kit:Kit){
  const {node,box,tube,ring,rod,label,pool}=kit.frame(kit.root,8.96,0,-1,-Math.PI/2);
  label('VOLTIDE    /    電装・加工',0,3.79,.15,5.62,.45,'#123238','#a4eae1');
  for(let i=0;i<3;i++){
    const x=-6.6+i*.91;
    box(x,1.29,.38,.88,2.58,.764,0x334255);
    box(x,1.28,.78,.77,2.38,.034,ink);
    for(let j=0;j<9;j++){
      box(x,.29+j*.251,.81,.69,.216,.049,steel);
      for(let k=0;k<3;k++)box(x-.08,.244+j*.251+k*.042,.84,.41,.019,.012,ink);
      box(x+.248,.29+j*.251,.842,.067,.038,.014,j%4?ice:amber,1.25);
    }
    label('V  /  0'+(i+1),x,2.48,.82,.61,.097);
  }
  box(0,.474,.42,8.25,.948,.826,0x253246);
  box(0,.957,.42,8.43,.074,.88,silver);
  for(let i=0;i<8;i++){
    const x=i-3.5;
    box(x,.48,.843,.936,.78,.034,steel);
    box(x,.788,.88,.53,.021,.038,ink);
  }
  // Enclosed additive workstation.
  box(-2.82,1.87,.04,2.15,1.75,.12,ink);
  for(const x of [-3.84,-1.8])box(x,1.878,.426,.13,1.77,.81,steel);
  box(-2.82,2.72,.43,2.22,.14,.86,steel);
  box(-2.82,2.64,.58,1.89,.05,.25,ice,1.26);
  // Safety glazing and a sloped frame on the fabrication cabinet.
  const glass=new T.Mesh(new T.PlaneGeometry(1.9,1.61),
    new T.MeshStandardMaterial({color:0x8bcacc,transparent:true,opacity:.15,metalness:.34,roughness:.2,depthWrite:false}));
  glass.position.set(-2.82,1.86,.851);node.add(glass);
  box(-2.82,1.29,.47,1.82,.12,.64,steel);
  tube(-2.82,1.46,.48,.446,.28,.446,0x4d9a9a);
  rod([-3.8,2.18,.41],[-1.84,2.18,.41],.093,silver);
  const head=kit.frame(node,-2.82,2.18,.48,0,true);
  head.box(0,0,0,.35,.31,.36,0x359591);
  head.tube(0,-.277,0,.089,.24,.09,silver);
  if(!kit.low)kit.ticks.push(t=>head.node.position.x=-2.82+.64*Math.sin(Math.min(t%14,6)*Math.PI));
  for(let i=0;i<4;i++){
    const x=1.89+i*.51;
    box(x,1.12,.5,.432,.23,.58,ink);
    box(x,1.37,.36,.352,.4,.35,0x1e615f);
    box(x,1.17,.797,.28,.043,.018,ice,.57);
    if(!kit.low){
      const led=kit.frame(node,x,1.17,.81,0,true);
      led.box(0,0,0,.27,.045,.02,ice,1.5);
      kit.ticks.push(t=>led.node.scale.x=.1+.89*((t*.24+i*.27)%1));
    }
    ring(x,2.19,.172,.417,.417,.32,ink);
    box(x,2.41,.1,.065,.145,.208,steel);
  }
  box(.06,1.18,.344,.76,.359,.4,steel);
  box(.06,1.18,.549,.649,.28,.023,0x0e414b,1);
  for(let j=0;j<24;j++)box(-.23+j*.025,1.18+.074*Math.sin(j*.51),.566,.024,.036,.019,ice,1);
  box(.22,1.026,.696,.5,.04,.26,0x238377);
  for(let j=0;j<5;j++)box(.048+j*.085,1.055,.68,.05,.031,.134,ink);
  rod([.66,1.03,.58],[1,1.41,.342],.05,amber);
  for(let j=0;j<3;j++){
    const y=.45+j*1.13;
    box(6.38,y,.37,3.3,.087,.73,steel);
    for(const x of [5.25,7.5])box(x,y+.09,.41,.25,.12,.58,0x4a535b);
    box(6.38,y+.21,.43,3.17,.094,.49,0x10151f,0,.226);
    for(const x of [4.8,7.96])box(x,y+.27,.43,.05,.38,.61,ink);
    for(let k=0;k<6;k++)box(5.53+k*.34,y+.38,.43,.036,.294,.41,steel,0,0,0,.15);
  }
  for(const x of [4.67,8.1])box(x,1.81,.093,.095,3.62,.13,steel);
  for(let j=0;j<6;j++){
    const x=-6.86+j*1.15;
    box(x,2.88,.336,1.055,.57,.61,0xa57650);
    box(x,2.88,.65,.128,.57,.021,0xc5986a);
    label(j%2?'KORU    /    86':'VOLTIDE',x,2.92,.67,.78,.157,'#e5d8bd','#242125');
  }
  box(-4,2.56,.34,7,.09,.7,steel);
  for(let j=0;j<3;j++)for(let i=0;i<9;i++){
    box(5.68+i*.168,.66+j*1.13,.683,.048,.075,.015,0x394252,0,0,0,-.44);
  }
  pool(0,.55,18,2.9);
}

function engineStand(kit:Kit){
  const {box,tube,rod,taper,ring,pool}=kit.frame(kit.root,1.56,0,-9.62,-.48);
  const half=Math.PI/2;
  for(const s of [-1,1]){
    box(.34*s,.154,0,.074,.086,1.02,red);
    for(const d of [-1,1]){
      tube(.34*s,.059,d*.44,.118,.061,.118,ink,0,0,0,half);
      box(.34*s,.112,d*.44,.072,.046,.095,steel);
    }
    rod([.34*s,.17,-.34],[0,.62,-.435],.051,red,0,true);
  }
  box(0,.15,-.36,.68,.09,.09,red);
  rod([0,.17,-.36],[0,.91,-.49],.099,red,0,true);
  tube(0,.896,-.415,.154,.37,.154,steel,0,half);
  rod([-.25,.895,-.608],[.25,.895,-.608],.032,silver);
  box(0,.904,-.289,.34,.32,.075,ink);
  box(0,.87,.07,.426,.388,.67,silver);
  box(0,.635,.09,.34,.092,.53,0x535964);
  box(0,1.061,.07,.47,.11,.71,0xd1d7da);
  for(const s of [-1,1]){
    box(.119*s,1.145,.07,.175,.078,.696,0x282a33);
    box(.119*s,1.187,.07,.044,.009,.642,0xff7138);
  }
  for(let i=0;i<4;i++){
    const z=-.177+i*.162;
    rod([.19,1.023,z],[.319,1.07,z],.086,silver);
    taper([.319,1.07,z],[.349,1.232,z],.04,.062,silver);
    tube(.349,1.233,z,.096,.005,.096,ink);
    rod([-.201,1.009,z],[-.327,.963,z],.059,0xb58754);
    rod([-.327,.963,z],[-.33,.74,z],.059,0xb58754);
    rod([-.33,.74,z],[-.261,.598,.16+z*.25],.058,steel);
    if(!kit.low){
      ring(.349,1.235,z,.132,.132,.05,silver,0,half);
      tube(0,1.144,z,.061,.09,.061,steel);
      box(.219,.854,z,.025,.297,.032,0x535964);
    }
  }
  rod([-.26,.599,.09],[-.26,.599,.37],.096,steel);
  for(const y of [.773,1.028]){
    tube(0,y,.432,.178,.066,.178,ink,0,half);
    tube(0,y,.472,.1,.029,.1,steel,0,half);
    tube(0,y,.492,.04,.02,.04,silver,0,half);
  }
  for(const s of [-1,1])box(s*.085,.9,.438,.018,.258,.039,ink);
  pool(0,0,1.6,1.92);
}

function weldingCart(kit:Kit){
  const {box,tube,rod,ring,ball,label,pool}=kit.frame(kit.root,7.45,0,-8.08,-.74);
  const half=Math.PI/2, brass=0xb58754;
  box(0,.153,0,.61,.07,1.02,steel);
  for(const s of [-1,1]){
    tube(s*.28,.1,-.36,.2,.06,.2,ink,0,0,0,half);
    tube(s*.22,.063,.404,.126,.054,.126,ink,0,0,0,half);
    rod([s*.26,.17,-.09],[s*.26,1,-.17],.037,steel);
  }
  rod([-.26,1,-.17],[.26,1,-.17],.04,ink);
  tube(0,.77,-.336,.266,1.17,.266,0x305b51);
  ball(0,1.353,-.336,.265,.2,.265,0x305b51);
  tube(0,1.46,-.336,.084,.118,.084,brass);
  tube(0,1.54,-.336,.14,.033,.14,red);
  rod([-.1,1.481,-.3],[.1,1.481,-.3],.05,brass);
  for(const s of [-1,1]){
    tube(.082*s,1.494,-.269,.116,.052,.116,brass,0,half);
    tube(.082*s,1.494,-.237,.094,.014,.094,warm,0,half);
    ring(.082*s,1.494,-.23,.126,.126,.038,brass);
    if(!kit.low)rod([.082*s,1.494,-.225],[.102*s,1.521,-.225],.008,ink);
  }
  tube(0,.92,-.336,.28,.056,.28,steel);
  box(0,.474,.163,.51,.56,.564,0x215682);
  box(0,.595,.453,.49,.267,.09,0x282a33,0,-.28);
  label('MIG  210',0,.361,.451,.364,.091);
  for(const x of [-.14,0,.14])tube(x,.59,.502,.082,.061,.082,silver,0,half);
  box(0,.789,.18,.269,.065,.273,ink);
  box(0,.897,.223,.305,.288,.224,0x282a33,0,-.17);
  box(0,.92,.337,.217,.098,.029,0x295b62,0,-.17);
  rod([-.222,.718,.114],[-.386,.718,.114],.038,steel);
  for(let i=0;i<(kit.low?1:4);i++)ring(-.293-.024*i,.491,.114,.551,.551,.105,ink,0,0,half);
  rod([-.345,.429,.322],[-.315,.294,.446],.026,ink);
  box(-.315,.289,.448,.051,.144,.045,silver,0,.38);
  pool(0,0,1.54,1.89);
}

function extraction(kit:Kit){
  const {rod,tube,box}=kit.frame(kit.root,8.92,0,-11.87);
  box(.115,3.42,0,.6,.82,.41,steel);
  rod([0,3.75,0],[-1.8,3.42,.43],.09,steel,0,true);
  rod([0,3.42,0],[-1.8,3.42,.43],.1,amber,0,true);
  const segments=kit.low?12:30;
  const path=(t:number):[number,number,number]=>[
    -1.8-.36*Math.sin(t*6)-.43*t,3.37-3.12*t,.43+1.54*t*t,
  ];
  rod([0,3.23,0],path(0),.195,ink);
  for(let i=0;i<segments;i++){
    rod(path(i/segments),path((i+1.03)/segments),.184,0x12141b);
    if(!kit.low)rod(path(i/segments),path((i+.24)/segments),.203,0x48515a);
  }
  const [x,y,z]=path(1);
  tube(x,y,z+.074,.244,.21,.244,red,0,Math.PI/2);
  tube(x,y,z+.181,.195,.012,.195,ink,0,Math.PI/2);
}
