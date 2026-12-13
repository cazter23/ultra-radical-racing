import * as THREE from 'three';
import { BRANDS, CREWS } from '../car/crews';
import type { StartArea } from '../track/route';
import type { NetworkCityPlan, PlannedBuilding } from './cityPlanning';
import { Harbour, harbourMesh } from './harbourArt';
import type { DisplayCar } from './meetCars';
import { festivalArt, startFestival, type StartPose } from './startFestival';
import { pixelShop } from './tuningGarages';
import { RENDER } from './renderConfig';
export { pixelShop };

const signs = [...CREWS,...BRANDS];
const [apex,,pixel] = CREWS;
const [tyres,parts,optics,power,,auto] = BRANDS;
const ink=0x131d2d, silver=0xd4dae3;
const css = (hex:number) => '#'+hex.toString(16).padStart(6,'0');

// All signs share one atlas. The bottom band and the line art on the right
// are reserved for animation so lettering stays readable at racing speed.
function sign(c:CanvasRenderingContext2D,label:string) {
  c.fillStyle='#fff';
  c.fillRect(0,0,512,256);
  if(!label) return;
  if(festivalArt(c,label)) return;
  if(label.endsWith(' m') || label==='NARU') {
    c.fillStyle='#08263a'; c.fillRect(0,0,512,256);
    c.fillStyle='#a8ffeb'; c.font='bold 54px monospace';
    c.fillText(label==='NARU'?'02   BAY EXPRESS':'AORA   /   EXIT',24,82,464);
    c.fillStyle='#ffe077'; c.font='bold 89px monospace';
    c.fillText(label==='NARU'?'14:05   P3':label,24,190,464);
    return;
  }
  const brand=signs.find(b=>b.name===label)!;
  c.save();
  c.beginPath(); c.rect(0,0,512,256); c.clip();
  c.fillStyle=css(brand.ink); c.fillRect(0,0,512,256);
  c.fillStyle=css(brand.accent);
  c.fillRect(23,25,46,7);
  c.font='bold 19px Arial';
  c.fillText(brand.trade,81,36,395);
  c.strokeStyle=c.fillStyle;
  c.lineWidth=4;
  for(let i=0;i<5;i++){
    c.beginPath(); c.arc(500,126,42+i*12,0,Math.PI*2); c.stroke();
  }
  c.fillStyle=css(brand.primary);
  c.font=brand===pixel ? '900 92px monospace' : brand===apex ? '900 114px Arial' : 'italic 900 110px Arial';
  c.fillText(label,112,165,317);
  c.translate(24,80);
  if(brand===pixel) {
    for(let i=0;i<16;i++) if(0xb7ed & (1<<i)) c.fillRect(i%4*20,Math.floor(i/4)*20,18,18);
  } else if(brand===apex) {
    c.beginPath(); c.moveTo(0,82); c.lineTo(40,0); c.lineTo(80,82);
    c.lineTo(56,82); c.lineTo(40,48); c.lineTo(24,82); c.fill();
  } else {
    c.transform(1,0,-0.24,1,18,0);
    for(let i=0;i<3;i++) c.fillRect(i*25,30-i*15,17,50+i*15);
  }
  c.restore();
  c.fillStyle=css(brand.accent);
  for(let i=0;i<16;i++) c.fillRect(12+31*i,214,25,19);
}

// Front plane at local Z=0. Workshops live in tuningGarages.ts.

function festival(h:Harbour,a:StartArea) {
  a.meet.tents.forEach(([x,z],i)=>{
    const crew=CREWS[i%3];
    h.at(x,z,-Math.sign(x)*Math.PI/2);
    h.box(0,2.81,1.98,4.64,0.65,0.14,crew.ink);
    h.panel(0,2.81,2.06,4.6,0.64,crew.name);
    h.box(-1.25,0.52,1.18,1.35,0.86,0.93,ink);
    for(const y of [0.16,0.84]) h.box(-1.25,y,1.18,1.38,0.08,0.96,silver);
    h.panel(-1.25,0.5,1.66,1.1,0.52,parts.name);
    h.cylinder(2,3,1,0.09,6,silver);
    h.panel(1.28,5.35,1,1.45,1.3,crew.name);
    // Keep the barricade behind the public road barrier.
    h.box(0,0.48,2.24,4,0.8,0.22,crew.ink);
    h.panel(0,0.5,2.36,3.94,0.7,tyres.name);
  });
  // Crew tags on the original abstract start-line murals.
  for(const [x,z,w,d] of a.lots.filter(l=>l[1]===142 || l[1]===121)) {
    h.at(x,z,-Math.sign(x)*Math.PI/2);
    const crew=z===121 ? apex : pixel;
    h.panel(-w*0.26,5.84,d/2+0.47,w*0.4,1.28,crew.name);
  }
  for(const [x,z,w,d] of a.lots.filter(l=>l[1]===180)) {
    h.at(x,z,-Math.sign(x)*Math.PI/2);
    h.box(0,13,d/2+0.5,w*0.8,7,1,ink);
    h.panel(0,13,d/2+1.02,w*0.79,6.8,x<0?auto.name:power.name);
  }
}

function shopScreen(h:Harbour,b:PlannedBuilding,label:string) {
  h.at(b.cx,b.cz,Math.atan2(-b.nx,-b.nz));
  h.box(0,b.h+1.8,0,b.w*0.96,3.8,0.5,ink);
  h.panel(0,b.h+1.8,0.27,b.w*0.94,3.6,label);
}

export function streetCulture(plan:NetworkCityPlan,area:StartArea,clock:THREE.IUniform<number>,low:boolean,start: StartPose) {
  const h=new Harbour(), cars:DisplayCar[]=[];
  startFestival(h, area, start, true);
  const festivalTiles=h.tiles.length;
  festival(h,area);
  const b=pixelShop(plan);
  const shops=plan.buildings.filter(p=>p.shop && !p.corner && p!==b && p.w>8);
  if(shops.length) {
    shopScreen(h,shops[0],optics.name);
    shopScreen(h,shops[Math.floor(shops.length/2)],pixel.name);
  }
  for(const r of plan.roofs??[]) {
    h.at(r.x,r.z,r.yaw);
    if(r.brand==='VELUNE'||r.brand==='MAVORA') {
      const angle=Math.cos(r.yaw)*0.23;
      h.panel(0,r.y+5,0.26,9.86,4.1,r.brand==='VELUNE'?auto.name:apex.name,0xffffff,angle);
    } else if(r.wing && r.w>15) {
      for(let i=-2;i<=2;i++) {
        h.box(i*1.48,r.y+1.41,0,1.44,0.1,2.4,0x183f67);
        h.box(i*1.48,r.y+0.7,0,0.1,1.4,1,silver);
      }
      h.box(0,r.y+0.26,r.d/2-0.31,8,0.5,0.54,silver);
      h.box(0,r.y+0.66,r.d/2-0.31,7.9,0.38,0.5,0x429558);
    }
  }
  if(plan.station) {
    h.at(...plan.station.hall,Math.PI/2);
    h.box(-9,5.46,8.66,13,2.4,0.38,ink);
    h.panel(-9,5.46,8.87,12.8,2.25,'NARU');
    for(const u of [-14,15]) {
      h.box(u,1.38,10,0.9,2.5,0.58,silver);
      h.panel(u,1.74,10.31,0.84,1.16,power.name);
      h.box(u,0.93,10.32,0.6,0.25,0.18,ink);
    }
  }
  const atlas=h.finish();
  if(atlas.tiles.length>32) throw new Error('Street sign atlas is full');
  const tile=(name:string)=>{
    const i=atlas.tiles.indexOf(name);
    return new THREE.Vector2(i%4,7-Math.floor(i/4));
  };
  const mesh=harbourMesh(atlas,sign);
  // The luminous panels have their own artwork and don't need city shadow sampling.
  mesh.receiveShadow=false;
  mesh.name='Shinkai street culture';
  if(!low) mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.uClock=clock;
    shader.uniforms.uNight={value:RENDER.nightGlow};
    shader.uniforms.adA={value:tile(auto.name)};
    shader.uniforms.adB={value:tile(power.name)};
    shader.uniforms.cup={value:tile('BAY CUP')};
    shader.uniforms.gt={value:tile('GT45')};
    shader.uniforms.festivalTiles={value:festivalTiles};
    shader.fragmentShader='uniform float uClock,uNight,festivalTiles; uniform vec2 adA,adB,cup,gt;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 cell = vMapUv*vec2(4.,8.);
      vec2 p = fract(cell);
      if(all(equal(floor(cell),gt))) {
        float sweep=fract(uClock/14.+.52);
        diffuseColor.rgb*=1.2+.55*(1.-smoothstep(.01,.16,abs(p.x-sweep)));
      } else if(all(equal(floor(cell),cup))) {
        float sweep = fract(uClock/10. + .13);
        diffuseColor.rgb *= 1.35 + 1.6*(1.-smoothstep(.0,.12,abs(p.x-sweep)))*step(.65,p.x);
      } else if (floor(cell.x)+4.*(7.-floor(cell.y))>=festivalTiles) {
        float t = uClock + floor(cell.x)*1.7;
        if(all(equal(floor(cell),adA)) && adB.x>=0.) {
          vec3 ad = texture2D(map,(adB+p)/vec2(4.,8.)).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,ad,smoothstep(-.3,.3,sin(t*.55)));
        }
        float band = (1.-smoothstep(.13,.19,p.y))*smoothstep(.43,.5,cos(p.x*6.28-t*1.8));
        float scan = 0.;
        if(p.x>.83) {
          float ring = .5+.5*cos(32.*length(p-vec2(.97,.5))-t*2.);
          scan = smoothstep(.83,.88,p.x)*ring*ring*ring*ring;
        }
        diffuseColor.rgb *= 1.1 + band*1.6 + scan*1.8;
      }
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec2 eCell = floor(vMapUv * vec2(4., 8.));
      bool isBlank = eCell.x < 0.5 && eCell.y > 6.5;
      if (!isBlank) {
        float ePeak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        float eMask = smoothstep(0.18, 0.65, ePeak);
        totalEmissiveRadiance += diffuseColor.rgb * (0.28 + uNight * 0.44) * eMask;
      } else if (vColor.r > 0.90 && vColor.g > 0.45 && vColor.g < 0.62 && vColor.b > 0.06 && vColor.b < 0.16) {
        totalEmissiveRadiance += vec3(1.15, 0.72, 0.24) * uNight;
      }
    `);
  };
  return {mesh,cars};
}
