import * as T from 'three';
import { canvasMap, amber, ice, ink, red, silver, steel, warm, type Kit } from './meetKit';
import { distantCar } from './meetLineup';
import { meetCars } from './meetCars';
import { CREWS } from '../car/crews';
import { seeded } from './city';

function harbour(day:boolean){
  return canvasMap(1024,256,c=>{
    const rand=seeded(709);
    const sky=c.createLinearGradient(0,0,0,256);
    sky.addColorStop(0,day?'#699cc9':'#080f23');
    sky.addColorStop(.59,day?'#bddbf0':'#223f60');
    sky.addColorStop(.86,day?'#ffeed3':'#866060');
    sky.addColorStop(1,day?'#a3c0d0':'#293b54');
    c.fillStyle=sky;
    c.fillRect(0,0,1024,256);
    for(let i=0;i<48;i++){
      const x=rand()*1024,y=52+rand()*171;
      c.save(); c.translate(x,y); c.scale(1,.115);
      const cloud=c.createRadialGradient(0,0,0,0,0,64+rand()*89);
      cloud.addColorStop(0,day?'#ffffff70':'#ffb49722');
      cloud.addColorStop(1,'#ffffff00');
      c.fillStyle=cloud;
      c.fillRect(-160,-160,320,320);
      c.restore();
    }
    for(let layer=0;layer<3;layer++){
      const tint=(day?['#a5bac6','#8095a7','#576f82']:['#444763','#2c354f','#17273b'])[layer];
      for(let x=0;x<1024;){
        const w=6+Math.floor(rand()*25);
        const h=7+Math.floor(rand()*(58-layer*15)*(x>540&&x<802?.42:1));
        c.fillStyle=tint;
        c.fillRect(x,245-h,w,h);
        c.fillRect(x+3,242-h,w*.4,4);
        for(let u=x+2;u<x+w-2;u+=4)for(let v=248-h;v<241;v+=5){
          if(rand()>.32)continue;
          c.fillStyle=day?'#d9f0ff77':rand()>.34?'#ffc889':'#8ef2cf';
          c.fillRect(u,v,2,2);
        }
        x+=w+1+Math.floor(rand()*4);
      }
    }
    c.fillStyle=day?'#8daec2':'#192d43';
    c.fillRect(0,244,1024,12);
    for(let i=0;i<210;i++){
      c.fillStyle=i%3?'#bfe4ff39':'#ffb05a69';
      c.fillRect(rand()*1024,244+rand()*12,2+rand()*10,1);
    }
    // Keep the deck and both tower heads in the narrow view below the expressway.
    const bridge=day?'#415b73':'#101b2b';
    c.fillStyle=bridge; c.fillRect(436,233,483,4);
    for(const x of [594,755]){
      for(const s of [-1,1]){
        c.fillStyle=bridge; c.fillRect(x+5*s-2,208,4,39);
        c.fillStyle=day?'#c42622':'#ff3628';
        c.shadowColor='#ff2516'; c.shadowBlur=day?0:6;
        c.fillRect(x+5*s-1.5,205,3,3);
        c.shadowBlur=0;
      }
      c.fillStyle=bridge;
      for(const y of [210,219,228])c.fillRect(x-6,y,12,3);
    }
    c.strokeStyle=day?'#4e6674':'#ffe6b3';
    for(const x of [433,594,755]){
      c.lineWidth=1.6;
      c.beginPath(); c.moveTo(x,210);
      c.quadraticCurveTo(x+80.5,248,x+161,210); c.stroke();
      for(let j=1;j<20;j++){
        const t=j/20,u=x+161*t;
        c.fillStyle=day?'#445e75':'#f6dcc683';
        c.fillRect(u,210+76*t*(1-t),1,23-76*t*(1-t));
        if(!day){
          c.fillStyle=j%3?'#ffe4a1':'#ff7138';
          c.fillRect(u,232,2,2);
        }
      }
    }
  });
}

function curtains(kit:Kit){
  const material=new T.MeshStandardMaterial({
    transparent:true, opacity:.18, roughness:.25, depthWrite:false,
    color:0xbcdbdf, side:T.DoubleSide, forceSinglePass:true,
  });
  const strip=new T.PlaneGeometry(.341,.49).translate(0,-.245,0);
  const strips=new T.InstancedMesh(strip,material,21);
  const pose=new T.Object3D();
  const sway=(t:number)=>{
    for(let i=0;i<strips.count;i++){
      pose.position.set(-7.8+i*.318,2.695,9.52+(i%2)*.019);
      pose.rotation.set(.087+.074*Math.sin(t*1.37+i*.38),.046*Math.sin(i*2),0);
      pose.scale.y=.95+.05*Math.sin(i*3.7);
      pose.updateMatrix();
      strips.setMatrixAt(i,pose.matrix);
    }
    strips.instanceMatrix.needsUpdate=true;
  };
  sway(0);
  strips.frustumCulled=false;
  kit.root.add(strips);
  kit.ticks.push(sway);
}

function apron(kit:Kit){
  const {pool,box}=kit.frame();
  const rand=seeded(708);
  for(const x of [-7.57,-4.57,-1.57]){
    box(x,3.08,9.75,.79,.18,.31,steel);
    box(x,2.98,9.78,.69,.044,.24,amber,1.64);
    pool(x,11.44,3.4,5.8,amber,.016);
    if(!kit.low)for(let i=0;i<13;i++){
      pool(x+rand()*1.18-.59,10.2+rand()*4.5,.046+rand()*.096,.48+rand()*2.75,amber,.018);
    }
  }
  for(let i=-5;i<=3;i++){
    box(i*8,4.49,22.31,4.67,.052,.054,i%3?warm:red,1.54);
    pool(i*8,17.3,.32,5.72,i%3?amber:red,.018);
  }
  if(kit.low)return;
  // A single emissive strip pulses under the soffit without a dynamic point light.
  const glow=kit.frame(kit.root,-4.6,2.717,9.31,0,true);
  glow.box(0,0,0,6.58,.034,.036,amber,1.33);
  kit.ticks.push(t=>{
    glow.node.scale.y=.97+.033*Math.sin(t*15)-.27*Math.max(0,Math.cos(t*2.2))**64;
  });
}

export function exit(kit:Kit){
  const {box,rod,ring,tube,label,pool}=kit.frame();
  const rand=seeded(7071);
  box(0,5,9.6,19,1.8,.25,0x293643);
  box(-8.8,2.06,9.6,1.3,4.12,.24,steel);
  box(6.84,2.06,9.6,5.35,4.12,.24,0x303a48);
  for(const x of [-8.14,-1.08,4.2]){
    box(x,2.17,9.37,.28,4.34,.34,steel);
    box(x,2.06,9.176,.126,4.12,.06,ink);
    for(let j=0;j<6;j++)box(x,.18+j*.214,9.131,.226,.104,.04,amber,0,0,0,.27);
    box(x,1.56,9.13,.25,.39,.105,ink);
    for(const s of [-1,1])box(x,1.56+s*.08,9.062,.089,.087,.04,s===1?red:ice,1);
  }
  for(const [x,w,n] of [[-4.61,7,7],[1.56,5.24,20]]){
    const y=4.1-n*.205;
    box(x,4.13,9.24,w,.41,.54,ink);
    tube(x,4.12,9.02,.34,w-.12,.34,steel,0,0,0,Math.PI/2);
    box(x+w/2-.37,4.12,8.86,.56,.42,.28,0x98543e);
    for(let j=0;j<n;j++){
      box(x,4-j*.205,9.54,w,.208,.146,0x354352);
      box(x,3.917-j*.205,9.45,w,.033,.065,0x52606c);
    }
    box(x,y+.048,9.46,w,.11,.27,ink);
    for(const d of [0,.065])rod([x+w/2-.41+d,4,8.94],[x+w/2-.41+d,1.66,8.94],.016,silver);
    label(x<0?'新海湾   ↗    SHINKAI   P.A.':'搬入口    /    SERVICE',x,4.76,9.435,w*.8,.64,x<0?'#126052':'#232732','#f0edcf',Math.PI);
  }
  box(-4.6,.01,9.18,6.86,.015,.41,ink);
  for(let i=0;i<78;i++)box(-7.94+.086*i,.023,9.18,.034,.018,.38,steel);
  pool(-4.64,8.28,7,4,amber);
  box(6.94,3.28,9.43,2.08,2.03,.17,ink);
  const fan=kit.frame(kit.root,6.94,3.28,9.247,0,true);
  for(let j=0;j<3;j++)fan.box(0,0,0,.182,1.71,.082,steel,0,0,0,j*Math.PI/3);
  for(let j=0;j<6;j++)ring(6.94,3.28,9.13,.32+j*.3,.32+j*.3,.16,steel);
  for(let j=-4;j<=4;j++)box(6.94+j*.21,3.28,9.08,.029,1.87,.03,steel);
  kit.ticks.push(t=>fan.node.rotation.z=t*1.48);
  // A shallow exterior set, separate from the menu stage.
  box(-5,-.115,25,87,.216,31,0x162333);
  const nightSky=harbour(false),daySky=harbour(true);
  const sky=new T.MeshBasicMaterial({map:nightSky});
  const horizon=new T.Mesh(new T.PlaneGeometry(96,24),sky);
  horizon.name='Shinkai horizon';
  horizon.rotation.y=Math.PI;
  horizon.position.set(-5,11,38);
  kit.root.add(horizon);
  if(!kit.low)curtains(kit);
  apron(kit);
  for(let j=-4;j<=4;j++){
    const x=j*3.48;
    box(x,.011,14,.086,.013,5.8,0xa6b2ad);
    tube(x, .48,10.64,.15,.96,.15,0xb35d26);
    tube(x,.78,10.64,.161,.1,.161,warm,1);
    pool(x,11,.41,3.9,amber);
  }
  for(let i=0;i<28;i++){
    const x=rand()*19-15,z=10+rand()*6;
    pool(x,z,.22+rand(),1+rand()*4,i%3?ice:red,.019);
  }
  const cars=[[-10,14,2.27],[-2,14,-2.88]];
  if(kit.low)cars.forEach(([x,z,a],i)=>distantCar(kit.frame(kit.root,x,0,z,a),CREWS[i].primary,!!i,CREWS[i].accent));
  else kit.root.add(...meetCars(undefined,cars.map(([x,z,yaw],i)=>({x,z,y:0,yaw,crew:CREWS[i]}))));
  for(const [x,z] of cars)pool(x,z,4,6);
  box(-5,3.96,25,89,.86,5,0x354254);
  box(-5,4.6,22.48,89,.42,.24,steel);
  box(-5,4.31,22.34,89,.061,.085,amber,1.32);
  for(let i=-3;i<=3;i++){
    const x=i*12;
    box(x,1.8,24,1.37,3.6,2,steel);
    box(x,3.247,24,4.2,.591,2.8,steel);
    box(x,1,21,12,.153,.16,steel);
    box(x,.61,21,.17,1.22,.137,steel);
    label('E7   首都線   ↑',x,3.61,22.18,4.34,1.08,'#116855','#ebffe4',Math.PI);
  }
  for(let i=0;i<24;i++){
    const x=-43+i*3.5,h=6+rand()*12;
    if(x>-30 && x<1)continue;
    box(x,h/2,34,3.46,h,4,0x374961);
    for(let j=0;j<13;j++)box(x+2*rand()-1,rand()*(h-.3),31.94,1,.21,.049,j%2?warm:ice,.3+rand());
  }
  // A low ribbon of moving road lights is visible through the opening at eye height.
  for(let j=0;j<3;j++){
    const m=kit.frame(kit.root,0,4.97,23+j*.61,0,true);
    m.box(0,0,0,3.6,.56,1.43,ink);
    m.box(1.78,0,-.66,.22,.22,.26,ice,2);
    m.box(-1.78,0,-.66,.21,.17,.25,red,1.9);
    if(!kit.low)m.box(1.5,-4.95,-10,.07,.006,2.38,ice,.25);
    kit.ticks.push(t=>m.node.position.x=((t*(8+j)+j*26)%78)-39);
  }
  if(!kit.low)for(let j=0;j<6;j++){
    const drop=kit.frame(kit.root,-7.48+j*1.12,0,9.81,0,true);
    drop.box(0,0,0,.009,.128,.009,ice,.82);
    const ripple=kit.frame(kit.root,drop.node.position.x,.026,9.81,0,true);
    ripple.ring(0,0,0,.37,.37,.038,ice,.43,Math.PI/2);
    kit.ticks.push(t=>{
      const phase=(t*(.41+j*.024)+j*.39)%1;
      drop.node.position.y=2.57-5.4*phase*phase;
      drop.node.visible=phase<.69;
      ripple.node.visible=phase>=.69;
      ripple.node.scale.setScalar(Math.max(.01,(phase-.68)*3));
    });
  }
  return {
    daylight(day:boolean){
      const next=day?daySky:nightSky;
      if(sky.map===next)return;
      sky.map=next;
      sky.needsUpdate=true;
    },
    dispose(){
      // Both maps belong to the exit. Unbind first so disposeScene only frees the material.
      sky.map=null;
      nightSky.dispose();
      daySky.dispose();
    },
  };
}
