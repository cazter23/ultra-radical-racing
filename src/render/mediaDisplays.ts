import * as THREE from 'three';
import { BRANDS } from '../car/crews';
import type { Harbour } from './harbourArt';
import type { Site } from './futureArchitecture';

const campaigns=['lens','corner','civic','express','wheel','luxury'] as const;
export type Campaign=typeof campaigns[number];
const steel=0x182333, silver=0xc6d5de;
const trim=[0xff49be,0xcaff38,0x53ffe3,0xffbc25,0x81deff,0xf6cc76];

// Each strip has its own chassis, but the artwork uses continuous distance along the return.
export function display(h:Harbour,s:Site,id:Campaign) {
  const index=campaigns.indexOf(id);
  const corner=id==='corner', roof=id==='wheel', clear=id==='civic';
  const height=[5.4,13,7.7,8,5.5,5.2][index];
  const y=roof?s.height-3.2:corner?13:clear?10.5:id==='luxury'?7.45:10;
  const front=s.d/2+(id==='lens'?2.15:id==='luxury'?-.12:-.28);
  const half=s.w*(id==='luxury'?.36:corner?.49:.46);
  const points:[number,number][]=[];
  if(corner) {
    points.push([-half,-5]);
    const radius=2.55;
    for(let i=0;i<=10;i++){
      const a=i*Math.PI/20;
      points.push([-half+radius*(1-Math.cos(a)),front-radius*(1-Math.sin(a))]);
    }
    points.push([half,front]);
  } else {
    const curve=id==='lens'?1.34:id==='luxury'?.58:roof?.95:0;
    for(let i=-6;i<=6;i++) points.push([half*i/6,front-curve*(i/6)**2]);
  }
  const pos:number[]=[], uv:number[]=[], indices:number[]=[];
  const lengths=[0];
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i], [u,v]=points[i-1];
    lengths.push(lengths[i-1]+Math.hypot(x-u,z-v));
  }
  for(let i=0;i<points.length;i++){
    const [x,z]=points[i];
    for(const side of [-1,1]){
      pos.push(x,y+side*height/2,z);
      uv.push(lengths[i]/lengths.at(-1)!,side<0?0:1);
    }
    if(i===0) continue;
    const j=i*2;
    indices.push(j-2,j,j-1,j-1,j,j+1);
    const [u,v]=points[i-1], a=Math.atan2(v-z,x-u), len=lengths[i]-lengths[i-1];
    const piece=(at:number,offset:number,H:number,d:number,c:number)=>{
      h.box((x+u)/2+offset*Math.sin(a),at,(z+v)/2+offset*Math.cos(a),len+.012,H,d,c,a);
    };
    if(!clear) piece(y,-.26,height+.24,.46,steel);
    for(const side of [-1,1]){
      piece(y+side*(height/2+.13),-.19,.26,.54,silver);
      piece(y+side*(height/2+.12),.09,.09,.05,trim[index]);
    }
    if(i%3===0 || i===points.length-1) h.box(x,y,z,.043,height,.052,steel,a);
  }
  const walk=y-height/2-.43;
  h.box(0,walk,front-1,half*2,.26,2.23,silver);
  for(const side of [-1,1]){
    const x=side*half*.74;
    h.box(x,walk+.53,front-.56,1.24,.99,.74,steel);
    for(let j=0;j<5;j++) h.box(x,walk+.28+j*.14,front-.18,1,.043,.06,silver);
    h.box(x,y-.3,front-1.56,.26,height+1.4,.32,steel);
    h.beam([x,walk-1.23,front-2.1],[x,walk,front-.14],.17,silver);
    h.box(x,y+height/2,front-.86,.26,.25,1.8,steel);
  }
  if(corner) h.box(-half+1,walk,-1,2.25,.26,8.1,silver);
  if(roof) for(const side of [-1,1]) {
    const x=side*half*.74;
    h.beam([x,s.height-7,0],[x,y,front-1.56],.34,silver);
    h.box(x,s.height-6.57,front-2.86,.6,1,1.5,steel);
    h.box(x,walk,front-2,.44,.26,2.7,silver);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('campaign',new THREE.Float32BufferAttribute(new Array(pos.length/3).fill(index),1));
  g.setIndex(indices);
  g.rotateY(s.yaw).translate(s.x,0,s.z);
  return g;
}

const css=(v:number)=>'#'+v.toString(16).padStart(6,'0');
function draw(c:CanvasRenderingContext2D,id:Campaign,alt:boolean) {
  const brand=BRANDS[({lens:2,corner:alt?3:1,civic:3,express:4,wheel:0,luxury:5})[id]];
  const ink=css(brand.ink), light=css(brand.primary), accent=css(brand.accent);
  const rect=(x:number,y:number,w:number,h:number,col:string)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const text=(str:string,x:number,y:number,w:number,size:number,col:string)=>{
    c.font='italic 1000 '+size+'px Arial'; c.fillStyle=col; c.fillText(str,x,y,w);
  };
  const ring=(x:number,y:number,r:number,width:number,col:string,ratio=1)=>{
    c.beginPath(); c.ellipse(x,y,r*ratio,r,0,0,Math.PI*2); c.strokeStyle=col; c.lineWidth=width; c.stroke();
  };
  const grad=c.createLinearGradient(0,0,510,100);
  grad.addColorStop(0,ink); grad.addColorStop(.55,ink); grad.addColorStop(1,accent);
  c.fillStyle=grad; c.fillRect(0,0,512,256);
  for(let i=0;i<19;i++) rect(20+i*25,225,19,10,i%4?light:accent);
  if(id==='civic'){
    c.clearRect(0,0,512,256);
    rect(0,0,512,256,'#00394566');
    rect(12,29,353,144,'#013c49df');
    text('CIVIC PLAZA',23,98,332,72,'white');
    text('市民広場   /   SHINKAI',25,150,310,37,accent);
    text(alt?'VOLTIDE    •    4.2 MW':'VOLTIDE    •    SOLAR   96%',20,225,327,31,light);
    for(let i=0;i<3;i++) ring(429,119,26+i*13,6,i===1?light:accent);
    return;
  }
  if(id==='corner'){
    // Repeat the masthead so each approach sees an entire name.
    for(const x of [13,285]){
      text(brand.name,x,68,212,62,light);
      text(brand.trade,x,96,210,17,'white');
      for(let j=0;j<5;j++){
        if(alt) {
          rect(x+j*40,118,32,83,light);
          rect(x+j*40+8,110,16,6,'white');
          rect(x+j*40+4,122,24,j*9,ink);
        } else {
          ring(x+36+j*34,158,23+j*7,9,ink,.48);
          ring(x+33+j*34,158,23+j*7,5,j%2?light:accent,.48);
        }
      }
    }
    return;
  }
  text(brand.name,16,107,274,91,light);
  text(brand.trade,19,148,267,29,'white');
  text(({lens:'光学   /   EYE 09',express:'鳴中央   /   NARU CENTRAL',wheel:'RS   •   SHUTO LAB',luxury:'海   /   PRIVATE EDITION'})[id],
    20,196,265,29,accent);
  if(id==='lens'||id==='wheel'){
    const wheel=id==='wheel';
    ring(399,119,74,51,'#0c1626');
    for(const r of [38,56,87]) ring(399,119,r,4,light);
    for(let i=0;i<12;i++){
      c.save(); c.translate(399,119); c.rotate(i*Math.PI/6+(alt?.24:0));
      rect(-4,13,8,wheel?46:17,wheel?'white':accent);
      if(wheel) rect(-7,72,14,6,'#657383');
      c.restore();
    }
    ring(399,119,12,8,accent);
    if(!wheel) ring(382,105,11,13,'white');
  } else if(id==='express'){
    rect(306,31,186,170,'#032d3d');
    text('02',321,130,142,108,'#ffbe38');
    text('BAY   EXPRESS',319,177,155,23,'white');
    for(let i=0;i<5;i++) ring(327+35*i,191,5,4,i===1?accent:'white');
  } else {
    c.fillStyle='#fff3db';
    c.fill(new Path2D('M280 155 L308 119 L349 107 Q400 45 449 105 L489 129 L509 165 L280 165Z'));
    c.fillStyle=ink;
    c.fill(new Path2D('M363 104 Q406 62 439 103Z'));
    for(const x of [332,460]) { ring(x,160,16,18,ink); ring(x,160,15,4,'#ffcf81'); }
  }
}

export function displayMaterial(clock:THREE.IUniform<number>,low:boolean) {
  const canvas=document.createElement('canvas');
  canvas.width=2048; canvas.height=1024;
  const c=canvas.getContext('2d')!;
  campaigns.forEach((id,i)=>{
    for(let j=0;j<2;j++){
      const tile=i+8*j;
      c.save(); c.translate(tile%4*512,Math.floor(tile/4)*256);
      c.beginPath(); c.rect(0,0,512,256); c.clip();
      draw(c,id,!!j);
      c.restore();
    }
  });
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  mat.addEventListener('dispose',()=>map.dispose());
  mat.onBeforeCompile=shader=>{
    shader.uniforms.adTime=low?{value:0}:clock;
    shader.vertexShader='attribute float campaign; varying float ad;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n ad=campaign;');
    shader.fragmentShader='varying float ad; uniform float adTime;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 p=vMapUv;
      // Interpolation can round tile 4 just below the atlas row boundary.
      float tile=floor(ad+.5);
      vec2 cell=vec2(mod(tile,4.),3.-floor(tile/4.));
      vec2 uv=(cell+.014+p*.972)*.25;
      vec4 artwork=texture2D(map,uv);
      #ifndef STATIC_MEDIA
        float t=fract(adTime/(11.+ad)+ad*.217);
        vec2 pixel=floor(p*vec2(48.,24.));
        float jitter=fract(dot(pixel,vec2(.317,.681)));
        float dissolve=smoothstep(.35,.54,t-.06*jitter)*(1.-smoothstep(.78,.94,t-.06*jitter));
        artwork=mix(artwork,texture2D(map,uv-vec2(0.,.5)),dissolve);
        float band=(1.-smoothstep(.09,.15,p.y))*smoothstep(.1,.8,cos(31.416*(p.x-t)));
        float scan=1.-smoothstep(.03,.19,abs(floor(p.x*12.)/12.-t*1.5+.25));
        float diagram=sin(39.*length((p-vec2(.78,.53))*vec2(2.,1.))-t*12.566);
        artwork.rgb*=1.+band*.42+scan*.36+max(diagram,0.)*.22*step(.59,p.x);
      #endif
      diffuseColor*=artwork;
    `);
  };
  if(low) mat.defines={STATIC_MEDIA:1};
  return mat;
}
