import * as T from 'three';
import { meetCars, type DisplayCar } from './meetCars';
import { CREWS } from '../car/crews';
import { resolveLoadout } from '../car/customization';
import { getCarModel } from '../car/models';
import { amber, ice, ink, red, silver, steel, type Frame, type Kit } from './meetKit';

function build(x:number,z:number,yaw:number,carId:string,paint:string,livery:string,wheel:string,rim:string,
  glow='off',wing='stock',stance='lowered',head='xenon',bodyKit='stock',tyreWall='stock') {
  return { x,z,yaw,carId,slots:{
    paint:'paint:'+paint,livery:'livery:'+livery,wheels:'wheel:'+wheel,rimFinish:'rim:'+rim,
    underglow:'glow:'+glow,wing:'wing:'+wing,stance:'stance:'+stance,headlights:'head:'+head,
    bodyKit:'kit:'+bodyKit,tyreWall:'tyre:'+tyreWall,
  }};
}

// First ten anchor both presets. Back row sits under the flyover, outside the hero sightline.
export const parking = [
  build(-5.4,-4.6,1.04,'breaker-gt','midnight-purple','akiba-drift','dish','gold-lip','cyan','ducktail','lowered','xenon','widebody','tread7'),
  build(4.9,-4.8,-1.02,'vector-s','bayside-blue','skyline-twin','cyber','bronze-lip','amber','gt','track','yellow','cyber','neon-cyan'),
  build(-3.6,-10,.22,'shinkai-rs','cherry','redshift','te37','white','off','gt'),
  build(1.5,-9.6,2.95,'kanjo-r','violet','pixel','dish','chrome','purple','stock','slammed'),
  build(-9,-18,0,'strada-evo','pearl-white','stripes','te37','bronze'),
  build(-2.6,-18,0,'solstice-lm','lemon','carbon-hood','turbine','matte-black'),
  build(3.8,-18,0,'breaker-gt','graphite','clean','dish','chrome'),
  build(-10.1,-10.73,.52,'solstice-lm','ice','apex','turbine','white','blue','gt','track','ice'),
  build(8.83,-9.94,-.41,'kanjo-r','mint','pixel','te37','gold','lime'),
  build(-11,-2.8,1.24,'strada-evo','midnight','kanjo','te37','bronze'),
  build(-14,-10.5,.24,'vector-s','bay-blue','apex','dish','white'),
  build(-17.4,-10.5,.12,'breaker-gt','sunset-orange','redshift','te37','gunmetal'),
  build(12,-10.9,-.23,'shinkai-rs','rose','pixel','turbine','chrome'),
  build(15.7,-10.5,0,'strada-evo','midnight-teal','clean','te37','gold'),
  build(10.7,-4.9,-1.2,'solstice-lm','pearl-white','clean','dish','gunmetal'),
  build(-16.8,-4.1,1.3,'kanjo-r','gold-rush','kanjo','te37','white'),
];
export const lineup = (low:boolean)=>parking.slice(0,low?10:16);

function motor(f:Frame) {
  const {box,rod,tube}=f;
  // A tilted dark insert follows the closed shell beneath this display-only motor.
  box(0,.786,1.44,1.51,.085,1.23,ink,0,.18);
  box(0,.94,1.46,.57,.22,.8,red);
  box(0,1.06,1.46,.42,.035,.73,steel);
  for(const x of [-.61,.61]) {
    tube(x,.94,1.1,.22,.09,.22,silver);
    rod([x,.91,1],[x,1.74,1.28],.022,silver);
    for(let i=0;i<5;i++) tube(x*.61,.955,1.2+i*.13,.088,.34,.088,silver,0,0,0,1.35);
  }
  rod([-.61,1,1.1],[.61,1,1.1],.052,red);
  box(0,.777,1.96,1.28,.14,.12,silver);
  box(0,1.38,1.13,1.62,1.22,.07,red,0,.36);
  box(0,1.38,1.175,1.48,1.11,.025,ink,0,.36);
  for(const side of [-1,1]) rod([0,1.05,1.1],[side*.64,1.85,1.39],.037,steel,0,true);
}

function stereo({box,ring,rod}:Frame) {
  box(0,1.51,-2.7,1.66,.075,1.4,0x612395,0,.16);
  box(0,1.55,-2.7,1.41,.032,1.05,ink,0,.16);
  box(0,.91,-2.275,1.64,.93,.14,ink);
  for(const x of [-.42,.42]) {
    rod([x*1.75,.94,-2.28],[x*1.75,1.55,-2.88],.026,silver);
    ring(x,.88,-2.36,.68,.68,.35,steel);
    ring(x,.88,-2.387,.49,.49,.16,0xf359ff,2);
    ring(x,1.25,-2.369,.18,.18,.19,silver);
  }
  box(0,1.36,-2.36,1.6,.025,.02,ice,2);
}

// Low-poly traffic above the noise barrier.
export function distantCar(f:Frame,paint:number,compact:boolean,accent:number) {
  const {box,ball,tube}=f;
  box(0,.52,0,2,.54,4.22,paint);
  ball(0,.73,0,2.04,.5,4.35,paint);
  box(0,1,-.32,1.62,.49,compact?2.75:2.18,ink);
  box(0,1.28,-.32,1.64,.09,compact?2.78:2.2,paint);
  box(0,.39,2.12,1.47,.22,.06,ink);
  for(const s of [-1,1]) {
    for(const z of [-1.43,1.43]) {
      tube(s*.94,.35,z,.7,.26,.7,ink,0,0,0,Math.PI/2);
      tube(s*1.08,.35,z,.48,.04,.48,steel,0,0,0,Math.PI/2);
    }
    box(.73*s,.66,2.12,.45,.08,.03,ice,2);
    box(.7*s,.64,-2.12,.56,.12,.03,red,3);
    box(s*1.01,.52,0,.04,.11,2,accent);
  }
}

export function parkCars(kit:Kit) {
  const baked: DisplayCar[]=[];
  const neighbors: {id:string, base:number, material:T.MeshPhysicalMaterial, normal:T.Color}[]=[];
  const glow: {material:T.MeshBasicMaterial, boost:number}[]=[];
  lineup(kit.low).forEach((spec,i)=>{
    const {x,z,yaw}=spec;
    const {car,paint,mods}=resolveLoadout(spec);
    const lift = i===4?1.05:0;
    const f=kit.frame(kit.root,x,lift,z,yaw);
    if(i>=5) {
      const crew=CREWS.find(c=>c.id===mods.livery);
      baked.push({x,y:0,z,yaw,modelId:car.model,wing:mods.wing,groupKey:'parking',
        crew:{...(crew ?? CREWS[0]), primary:paint.base, accent:crew?.accent ?? paint.accent ?? silver} as DisplayCar['crew']});
      f.pool(0,0,3.6,6.5);
      if (mods.underglowColor) f.pool(0, 0, 2.7, 5.1, mods.underglowColor, .016);
    } else {
      const v=getCarModel(car.model).build(paint,mods);
      f.node.add(v.root);
      glow.push({material:v.underglowMat,boost:mods.underglowBoost});
      if(i<2 && v.paintMat) neighbors.push({id:car.id,base:paint.base,material:v.paintMat,normal:v.paintMat.color.clone()});
      if(i===4) {
        v.spinners[0].visible=false;
        v.root.children.forEach(o=>{if(o instanceof T.Mesh && o.material.transparent) o.visible=false;});
        f.pool(0,0,4,7,0,.017-lift);
      }
      if(i>=2 && i<=6) {
        for(const name of ['body_head','body_tail','body_strip']) {
          const m=v.root.getObjectByName(name);
          if(m instanceof T.Mesh) m.visible=false;
        }
      }
      if(i===2) motor(f);
      if(i===3) stereo(f);
      if(i<2) {
        f.pool(0,3.2,2.2,3,i===0?ice:amber);
        // Shielded registration strip and inspection sticker.
        f.box(0,.42,2.224,.55,.18,.2,ink);
        f.label(i?'相模  86':'品川  01',0,.42,2.326,.52,.15,'#e4edde','#16362f',0,0,'plate');
        if(i===1) f.box(-.44,1.025,.963,.1,.074,.022,amber,1,-.78);
        for(const pivot of v.frontPivots) {
          const {x,y,z}=pivot.position;
          const side=Math.sign(x);
          f.label('TREAD 7',x+side*.157,1.86*y,z,.191,.046,'#18191b','#e2dfcb',side*Math.PI/2,0,'street');
        }
      }
    }
    if(i>=2 && i!==3) {
      f.box(0,.43,2.20,.57,.16,.23,ink);
      f.label('新海  '+(21+i)+'-'+(42+i),0,.43,2.32,.54,.14,'#dfe7e6','#1c3534',0,0,'plate');
    }
  });
  for(const car of meetCars(undefined,baked)) {
    car.layers.set(1);
    kit.root.add(car);
  }
  return (heroId:string,heroPaint:number,nightK=1)=>{
    const glowScale = 0.08 + 0.92 * T.MathUtils.clamp(nightK, 0, 1);
    for(const {material,boost} of glow) material.opacity=Math.min(.32,.11*boost)*glowScale;
    for(const car of neighbors) {
      car.material.color.copy(car.normal);
      if (car.id===heroId && car.base===heroPaint) car.material.color.setHex(0x214367);
    }
  };
}
