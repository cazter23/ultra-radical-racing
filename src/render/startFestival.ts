import * as THREE from 'three';
import { CREWS } from '../car/crews';
import type { DrivingRoute } from '../track/DrivingRoute';
import { createSection, type StartArea } from '../track/route';
import type { RaceState } from '../game/systems/race';
import { Harbour } from './harbourArt';

const carbon = 0x101527, aluminium = 0xc4d3df;
const [apex, red] = CREWS;

export interface StartPose { x: number; y: number; z: number; yaw: number }

export function festivalPose(route: Pick<DrivingRoute, 'sampleAt' | 'startS'>): StartPose {
  const { position, tx, tz } = route.sampleAt(route.startS, createSection());
  return { x: position.x, y: position.y, z: position.z, yaw: Math.atan2(tx, tz) };
}

function resolvePose(start: StartPose | number): StartPose {
  return typeof start === 'number' ? { x: 0, y: 0, z: start, yaw: 0 } : start;
}

// Dress the existing steel portal on both faces. The original road mesh still
// owns the structure and checker strip when city detail is turned off.
function portal(h: Harbour, pose: StartPose) {
  h.at(pose.x, pose.z, pose.yaw);
  const box: Harbour['box'] = (x, y, z, ...args) => h.box(x, y + pose.y, z, ...args);
  const panel: Harbour['panel'] = (x, y, z, ...args) => h.panel(x, y + pose.y, z, ...args);
  const beam: Harbour['beam'] = ([x, y, z], [u, v, t], ...args) =>
    h.beam([x, y + pose.y, z], [u, v + pose.y, t], ...args);
  box(0,7.64,0,18.6,2.96,0.96,carbon);
  box(0,8.35,0,11.9,3.05,1.26,carbon);
  // Span beyond the original road portal to the outside of the full barriers.
  const column=12.05;
  for(const side of [-1,1]){
    box(side*10.8,8.64,0,3.2,0.32,0.79,aluminium);
    box(side*10.8,9.8,0,3.2,0.36,0.79,aluminium);
    beam([side*9.7,8.64,0],[side*column,9.8,0],0.16,aluminium);
  }
  for (const face of [-1,1]) {
    const yaw = face === 1 ? 0 : Math.PI;
    panel(0,8.4,face*0.65,11.7,2.75,'ULTRA RADICAL',0xffffff,yaw);
    for (const side of [-1,1]) {
      const x = side*column;
      const crew = side<0 ? apex : red;
      panel(side*7.53,7.83,face*0.51,2.94,1.72,side*face<0?'START':'FINISH',0xffffff,yaw);
      box(side*7.53,6.35,face*0.5,2.98,0.13,0.08,crew.accent);
      box(x,4.93,face*0.59,1.12,8.65,0.33,carbon);
      box(x+side*0.51,4.93,face*0.78,0.1,8.65,0.08,crew.accent);
      for (const y of [2.5,4.25,6]) panel(x,y,face*0.78,0.94,1.14,crew.id,0xffffff,yaw);
    }
  }
  for (const side of [-1,1]) {
    box(side*6.9,6.14,0,4.45,0.09,0.63,0xc2ffff);
    box(side*6.9,6.26,0,4.45,0.09,0.24,0xffbe5c);
    const x=column*side, top=side<0?12.4:10.9;
    for(const offset of [-0.45,0.45]) box(x+offset,top/2,0,0.15,top,0.84,aluminium);
    box(x,top,0,1.32,0.22,1.12,carbon);
    beam([x,top,0],[side*5.7,9.85,0],0.18,aluminium);
    for(let i=0;i<4;i++){
      const step=(column-5.7)/4;
      const u=x-side*i*step, v=top-(top-9.85)*i/4;
      beam([u,v,0],[u-side*step,9.88,0],0.1,aluminium);
    }
    // Catenary between the cable tray and the original portal.
    for(const u of [6,9.44]) box(side*u,6.57,0.44,0.16,0.18,0.36,aluminium);
    const sag=(i:number)=>6.57-0.48*Math.sin(Math.PI*i/8);
    for(let i=0;i<8;i++) beam([side*(6+i*0.43),sag(i),0.55],
      [side*(6+(i+1)*0.43),sag(i+1),0.55],0.055,carbon);
    box(x,1.12,0,1.16,1.1,1.65,aluminium);
    for(let i=0;i<5;i++) box(x,0.83+i*0.13,0.84,0.96,0.06,0.04,carbon);
  }
}

// Two mirrored banks, one lamp per remaining second. Zero is green at
// release, then dark for subsequent laps. Use the same tick as the HUD.
export function gridSignal(race: Pick<RaceState,'phase'|'elapsed'> | null | undefined, tick:number) {
  if (race?.phase==='countdown') return Math.min(3,tick);
  return race?.phase==='racing' && race.elapsed<1.05 ? 0 : -1;
}

export function gridLights(start: StartPose | number) {
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(0.86,0.46,1.14),
    new THREE.MeshBasicMaterial(),6);
  mesh.name='Grid timing lights';
  mesh.userData.disposeMaterial=true;
  const pose = resolvePose(start);
  mesh.position.set(pose.x, pose.y, pose.z);
  mesh.rotation.y = pose.yaw;
  const transform=new THREE.Matrix4(), color=new THREE.Color();
  for(let i=0;i<6;i++) mesh.setMatrixAt(i,transform.makeTranslation((i<3?-1:1)*(1.2+i%3*1.1),6.51,0));
  mesh.computeBoundingSphere();
  let last=NaN;
  function set(signal:number) {
    if(signal===last) return;
    last=signal;
    for(let i=0;i<6;i++) {
      if(signal===0) color.setRGB(0.02,4,0.44);
      // Rec.709 Y = 0.2126 R + ...: red needs R > 6.1 to clear the 1.3 bloom threshold (4 gave Y 0.86).
      else if(i%3<signal) color.setRGB(7,0.02,0.06);
      else color.setRGB(0.07,0.09,0.11);
      mesh.setColorAt(i,color);
    }
    mesh.instanceColor!.needsUpdate=true;
  }
  set(-1);
  return {mesh,set};
}

function frontage(h:Harbour,x:number,z:number,w:number,d:number) {
  const side=Math.sign(x), crew=side<0?apex:red;
  const face=d/2;
  h.at(x,z,-side*Math.PI/2);
  // Recessed curtain wall, service walk, shading fins and planted terrace.
  h.box(0,14.1,face-1,w,17.2,3,0x163553);
  for(let i=-5;i<=5;i++) {
    const u=i*(w-0.4)/10;
    const rise=(5+side*i)*0.46;
    h.box(u,14.1+rise/2,face+0.84,0.23,17.6+rise,1.1,aluminium);
    h.box(u,22.85+rise,face+0.78,2.68,0.19,2.68,0x18426a);
    if(i>0) h.beam([u,22.7+rise,face+0.84],[u,21.7,face-3.4],0.19,aluminium);
  }
  h.box(0,15.95,face+1.35,w,0.55,3.6,aluminium);
  h.box(0,16.5,face+2.77,w,0.65,0.52,carbon);
  for(let i=-4;i<=4;i++) h.box(i*w/10,17,face+2.76,w/10-0.1,0.73,0.5,0x449465);
  for(let i=-2;i<=2;i++) {
    h.box(i*3.1,20.1,face+1.92,3,0.17,1.95,0x213e59);
    h.beam([i*3.1,20.1,face+2.8],[i*3.1,21.6,face+0.8],0.09,aluminium);
  }
  // The returns turn towards approaching drivers on the +Z end of each lot.
  const y=10.64, front=face+1.7;
  h.box(0,y,front,w+0.6,9.22,0.52,carbon);
  h.panel(0,y,front+0.28,w,8.87,side<0?'GT45':'BAY CUP');
  h.box(0,6.03,front,w+0.6,0.13,0.6,crew.accent);
  h.box(side*(w/2+0.16),y,0.93,0.32,9.22,d+1.95,carbon);
  h.panel(side*(w/2+0.34),y,0.93,d+1.74,8.87,crew.name,0xffffff,side*Math.PI/2);
  for(let i=-2;i<=2;i++) h.box(i*w/5,y,front+.301,.036,8.87,.025,carbon);
  h.box(0,5.87,front-.18,w,.18,1.06,aluminium);
  for(const s of [-1,1]) {
    h.box(s*(w/2-0.23),y,front+0.32,0.21,9.2,0.16,crew.accent);
    h.box(s*(w/2-1),15.56,front,1.6,0.61,0.7,carbon);
    for(let i=0;i<4;i++) h.box(s*(w/2-1),15.34+i*0.13,front+0.37,1.34,0.05,0.06,aluminium);
  }
}

export function startFestival(h: Harbour, area: StartArea | undefined, start: StartPose | number, shinkai = typeof start === 'number') {
  const pose = resolvePose(start);
  portal(h, pose);
  if (!area) return;
  for(const [x,z,w,d] of shinkai ? area.lots : []) {
    if(z===78 || z===106) frontage(h,x,z,w,d);
  }
  area.meet.tents.forEach(([x,z],i)=>{
    const side = Math.sign((x - pose.x) * Math.cos(pose.yaw) - (z - pose.z) * Math.sin(pose.yaw));
    const crew = CREWS[i % 3];
    h.at(x, z, pose.yaw - side * Math.PI / 2);
    // Raised camera riser underneath the existing photographer.
    h.box(-side*2.78,0.38,1.42,1.19,0.58,1.26,carbon);
    h.box(-side*2.78,0.71,1.42,1.22,0.08,1.3,crew.accent);
    h.box(0,0.12,0,4.55,0.028,4.86,crew.ink);
    for(let j=0;j<7;j++) h.box(-1.8+j*0.6,0.14,-1.4,0.32,0.012,1.94,crew.accent,0.32);
    h.box(1.3,1.29,0.79,0.08,2.4,0.08,aluminium);
    h.box(1.3,2.01,0.9,0.21,0.14,0.26,aluminium);
    h.box(1.3,2.01,1.1,1.23,0.71,0.14,carbon);
    h.panel(1.3,2.01,1.19,1.16,0.64,'TIMING');
    h.box(0,3.17,2,4.74,0.11,0.21,crew.accent);
    h.box(0,2.98,1.65,4.1,0.09,0.14,0xffbe5c);
    for (const s of [-1, 1]) h.box(s * 2.22, 1.65, 1.98, 0.09, 2.9, 0.09, crew.accent);
  });
}

export function festivalArt(c:CanvasRenderingContext2D,label:string) {
  const crew=CREWS.find(b=>b.id===label);
  if(!crew && !['GT45','BAY CUP','ULTRA RADICAL','START','FINISH','TIMING'].includes(label)) return false;
  c.save();
  c.beginPath(); c.rect(0,0,512,256); c.clip();
  const fill=(color:string)=>{c.fillStyle=color; c.fillRect(0,0,512,256);};
  const type=(s:string,x:number,y:number,w:number,size:number,color:string)=>{
    c.fillStyle=color;
    c.font='italic 1000 '+size+'px Arial';
    c.fillText(s,x,y,w);
  };
  fill('#080e1d');
  if(crew) {
    c.scale(2,1);
    c.fillStyle=crew===apex?'#00eeff':'#ff413c';
    if(crew===apex) {
      c.fill(new Path2D('M14 221 L128 24 L242 221 L172 221 L128 135 L84 221Z'));
    } else {
      c.transform(1,0,-0.25,1,38,0);
      for(let i=0;i<3;i++) c.fillRect(25+i*70,102-i*35,53,112+i*35);
    }
  } else if(label==='ULTRA RADICAL') {
    c.scale(1,1.87);
    type('ULTRA',12,102,191,90,'#ffffff');
    type('RADICAL',204,102,294,90,'#35f7ff');
    c.fillStyle='#ff3155'; c.fillRect(15,117,481,6);
  } else if(label==='GT45') {
    const sky=c.createLinearGradient(0,0,512,170);
    sky.addColorStop(0,'#011a41'); sky.addColorStop(1,'#00d6ff');
    c.fillStyle=sky; c.fillRect(0,0,512,256);
    type('APEX//01',14,104,251,100,'#fff');
    type('VELUNE    /    GT 45',17,156,185,34,'#6dffff');
    c.fillStyle='#d9ffff';
    c.fill(new Path2D('M208 167 L224 126 L273 118 Q342 31 413 105 L488 139 L505 172 L488 181 L213 181Z'));
    c.fillStyle='#072841';
    c.fill(new Path2D('M290 118 Q346 53 403 108Z'));
    for(const u of [264,449]){
      c.beginPath(); c.arc(u,173,30,0,Math.PI*2); c.fill();
      c.strokeStyle='#44faff'; c.lineWidth=4; c.stroke();
    }
  } else if(label==='BAY CUP') {
    fill('#46071f');
    c.transform(1,0,-0.29,1,34,0);
    for(let i=0;i<3;i++){
      c.fillStyle=['#ff1d49','#ff5816','#ffab0e'][i];
      c.fillRect(354+i*53,-1,44,260);
    }
    c.fillStyle='#160d23'; c.fillRect(0,48,478,116);
    type('REDSHIFT',7,158,330,86,'#ffffff');
    type('SHINKAI    /    BAY CUP     45',10,202,336,42,'#ffb324');
  } else if(label==='TIMING') {
    type('LIVE   /   S1',24,73,452,64,'#42fff3');
    type('00.000',17,210,470,144,'#ffe566');
  } else {
    type(label,12,163,477,149,'#fff');
    for(let i=0;i<16;i++) {
      c.fillStyle=i%2?'#ffffff':'#16d4ef';
      c.fillRect(15+i*30,194,26,35);
    }
  }
  c.restore();
  return true;
}
