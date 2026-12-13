import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Harbour } from './harbourArt';
import { FLOOR } from './districts';
import type { NetworkCityPlan, PlannedBuilding } from './cityPlanning';
import { display, displayMaterial, type Campaign } from './mediaDisplays';

const white=0xf2f6f6, steel=0x24374b, glass=0x226581, ice=0x8bdafa;
const accents={ crown:0x1decfa, garden:0x10c7af, media:0xff2789, transit:0xffaa17, aero:ice };
type Tower=keyof typeof accents;
export interface Site {
  x:number; z:number; yaw:number; w:number; d:number; height:number;
  tower?:Tower;
  campaign?:Campaign;
}
export function futureSites(plan:NetworkCityPlan) {
  const sites:Site[]=[];
  const replaced=new Set<PlannedBuilding>();
  const add=(b:PlannedBuilding|undefined,tower?:Tower,campaign?:Campaign)=>{
    if(!b) return;
    if(tower) replaced.add(b);
    sites.push({x:b.cx,z:b.cz,yaw:Math.atan2(-b.nx,-b.nz),w:b.w,d:b.d,height:b.h,tower,campaign});
  };
  if(plan.boulevard) {
    const lots=plan.buildings;
    add(lots.find(b=>b.tower && b.cx===24 && b.cz===-87),'crown');
    add(lots.find(b=>b.tower && b.cx===23 && b.cz===-182),'garden','civic');
    add(lots.find(b=>b.corner==='billboard'),'media','corner');
    add(lots.find(b=>b.shop==='balcony' && b.cx>35 && b.cx<95 && b.cz<-155 && b.w>=8 && b.h>=13),
      undefined,'lens');
    add(plan.offices?.find(b=>b.cx===451 && b.cz===-280),'transit','express');
    // Select an existing zoned roof behind the narrow wings. The cap includes the screen.
    const roofs=lots.filter(b=>b.tower && b.plainRoof && b.cx>155 && b.cx<330 && b.cz<-54 && b.cz>-90 &&
      b.w>=16 && b.d>=12 && b.h>=16 && b.nz<-.9);
    add(roofs.sort((a,b)=>b.w-a.w)[0],'aero','wheel');
    const hotel=plan.promenade?.lots.find(([x,,,,,,use])=>x===-50 && use==='hotel');
    if(hotel) {
      const [x,z,w,d,yaw,f]=hotel;
      sites.push({x,z,w,d,yaw,height:f*FLOOR,campaign:'luxury'});
    }
  }
  return {sites,replaced};
}

// A curtain wall with tangent returns at both front corners.
function curtain(h:Harbour,w:number,d:number,y:number,height:number,colour:number) {
  const r=Math.min(w,d)*.21;
  h.box(0,y,-r/2,w,height,d-r,colour);
  h.box(0,y,d/2-r/2,w-2*r,height,r,colour);
  for(const side of [-1,1]) {
    h.cylinder(side*(w/2-r),y,d/2-r,2*r,height,colour);
  }
}

function terrace(h:Harbour,w:number,y:number,z:number) {
  h.box(0,y,z-1,w,.36,2,white);
  h.box(0,y+.56,z-.14,w-.2,.76,.14,0x78b5bd);
  h.box(0,y+1,z-.14,w,.09,.18,white);
  for(let i=-3;i<=3;i++){
    h.beam([i*w/8,y-1.5,z-1.86],[i*w/8,y,z-.3],.15,steel);
    h.box(i*w/8,y+.91,z-.54,w/8-.04,1.45+.42*Math.cos(i+y),.75,
      i%2?0x3f955d:0x7fb845);
  }
}

function plant(h:Harbour,w:number,d:number,y:number) {
  h.box(0,y,0,w-.8,2,d-.8,steel);
  for(let i=-3;i<=3;i++) h.box(0,y+i*.26,d/2-.26,w-.6,.09,.31,0x90a3ad);
  h.box(0,y+1,0,w,.18,d,white);
}

function towerBody(h:Harbour,s:Site,kind:Tower) {
  const {height:H,w,d}=s, accent=accents[kind];
  const crown=kind==='crown', garden=kind==='garden', aero=kind==='aero', media=kind==='media';
  const top=crown?H*.7:aero?H-7:H-3.4;
  const depth=d-4, width=w-2, face=depth/2;
  const tint=media?0x392b54:garden?0x1f797f:aero?0x538fbc:glass;
  // Successive glazed storeys taper backwards on the wind-facing research campus.
  const count=Math.max(2,Math.round(top/FLOOR));
  const rise=top/count;
  for(let i=0;i<count;i++){
    const cut=aero?i*.55:0;
    if(!aero && i>3 && i%7===0) {
      plant(h,width,depth,i*rise+rise-1.1);
      h.box(0,i*rise+(rise-2.1)/2,0,width-.8,rise-2.1,depth-.8,steel);
    } else {
      curtain(h,width-cut,depth-cut,i*rise+rise/2,rise,tint);
      h.box(0,i*rise+.42,0,width-cut+.04,.84,depth-cut-2,steel);
      for(let j=-2;j<=2;j++) {
        const x=j*(width-cut)*.12;
        h.box(x,(i+.5)*rise,face-cut/2,.11,rise,.18,0xafd0da);
      }
      curtain(h,width+.24-cut,depth+.24-cut,(i+1)*rise-.15,.29,aero?ice:white);
    }
    if((garden && i%3===1 && i!==4)||(crown && i%6===1)) terrace(h,width*.76,i*rise,d/2-.1);
  }
  if(aero){
    for(let j=-4;j<=4;j++) {
      h.box(j*width/11,top+.15,0,width/11-.08,.29,depth*.65,0x173b68);
      h.box(j*width/11,top+.3,0,.05,.04,depth*.65,ice);
    }
    for(const side of [-1,1]) h.beam([side*(w/2-.6),0,0],[side*(w/2-2),top,0],.62,white,depth*.7);
    return;
  }
  // External elevator spine with paired guide rails and enclosed landings.
  const lift=width*.39;
  h.box(lift,top/2,face-.36,1.8,top,1.94,0x193452);
  for(const side of [-1,1]) h.box(lift+side*.91,top/2,face+.54,.17,top,.3,white);
  for(let i=1;i<count;i+=2) h.box(lift,i*rise,face+.65,1.65,.19,.15,accent);
  for(const side of [-1,1]){
    const x=side*(w/2-(media?1.22:.55));
    for(let j=0;j<4;j++) {
      const z=(j-1.5)*depth/5;
      h.box(x,top/2,z,1.04,top,depth/5-.14,media?(j%2?accent:0xc6ff39):0x183c68);
    }
    for(let i=0;i<count;i+=3) {
      h.beam([x,i*rise,-depth*.42],[x,Math.min(top,(i+3)*rise),depth*.42],.32,white,.35);
    }
  }
  if(crown) {
    for(const side of [-1,1]){
      const y=H-top-(side<0?0:8);
      h.at(s.x+side*w*.27*Math.cos(s.yaw),s.z-side*w*.27*Math.sin(s.yaw),s.yaw);
      curtain(h,w*.4,depth,top+y/2,y,tint);
      for(let k=1;k<y/3;k++) h.box(0,top+k*3,0,w*.41,.16,depth+.15,white);
      h.box(0,top+y-.65,0,w*.42,1.1,depth+.3,accent);
    }
    h.at(s.x,s.z,s.yaw);
    h.box(0,top+7,0,w*.3,3,depth*.65,steel);
  } else {
    plant(h,width,depth,top+1);
    h.box(0,H-.84,0,width*.72,1.68,depth*.65,tint);
    h.box(0,H-1.55,depth*.37,5,.25,depth*.2,steel);
    for(let i=-1;i<=1;i++) {
      h.cylinder(i*2,H-.81,depth*.38,.19,1.62,steel);
      h.box(i*2,H-.52,depth*.38,.44,.91,.32,accent);
    }
  }
  if(garden) {
    for(let i=0;i<6;i++){
      const x=(i-2.5)*width/6;
      h.beam([x,0,face+.3],[x*.54,12,face+.34],.64,white);
    }
    for(let i=5;i<count;i+=3) {
      for(let j=0;j<6;j++) h.box(-width*.26+(j%2)*.43,i*rise+j-.5,face+.48,2.44,1.1,1.15,j%2?0x458045:0x74a94b);
    }
  }
  if(kind==='transit'||media) {
    for(let i=0;i<3;i++) {
      const y=3.8+i*.45;
      h.box(0,y,face+i*.51,width,.23,1.8,white);
      h.box(0,y,face+i*.51+.92,width,.16,.09,accent);
    }
    for(let i=-2;i<=2;i++) h.box(i*width/6,2,face+.1,.38,4,.8,white);
    if(!media) for(let i=0;i<5;i++) h.box(0,17+i*3.7,face+.2,width*.77,.67,.67,i%2?accent:0x09bfae);
  }
}

export function siteGeometry(site:Site) {
  const h=new Harbour();
  h.at(site.x,site.z,site.yaw);
  if(site.tower) towerBody(h,site,site.tower);
  const screen=site.campaign && display(h,site,site.campaign);
  return {structure:h.finish().geometry,screen};
}

/** All landmark structure shares one vertex-coloured draw, all screens one atlas draw (13 -> 2). */
export function futureArchitecture(sites:Site[],clock:THREE.IUniform<number>,low:boolean) {
  const group=new THREE.Group();
  const structures:THREE.BufferGeometry[]=[], screens:THREE.BufferGeometry[]=[];
  for(const site of sites) {
    const {structure,screen}=siteGeometry(site);
    structures.push(structure);
    if(screen) screens.push(screen);
  }
  const add=(parts:THREE.BufferGeometry[],material:THREE.Material,name:string)=>{
    if(!parts.length) { material.dispose(); return; }
    const mesh=new THREE.Mesh(parts.length===1?parts[0]:mergeGeometries(parts),material);
    if(parts.length>1) parts.forEach(g=>g.dispose());
    mesh.userData.disposeMaterial=true;
    mesh.name=name;
    group.add(mesh);
  };
  add(structures,new THREE.MeshLambertMaterial({vertexColors:true}),'Shinkai / landmarks');
  if(screens.length) add(screens,displayMaterial(clock,low),'Shinkai / screens');
  return group;
}
