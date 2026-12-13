import { Harbour, harbourMesh } from './harbourArt';
import type { NetworkCityPlan, PlannedPortal, RoofKit } from './cityPlanning';
import type { StationArea } from '../track/route';

const stone=0xe6e3d6, steel=0x354957, glass=0x245372, silver=0xbac7cf;
const teal=0x008379, gold=0xffba29, white=0xfffdf6, ink=0x172735;
const half=Math.PI/2;

function concourse(h:Harbour,a:StationArea) {
  h.at(...a.hall,half);
  h.box(0,0.1,0,82,0.2,26,0xc2c3bb);
  h.box(0,3,-3,78,6,14,glass);
  for(let i=-9;i<=9;i++) {
    const x=i*4;
    h.box(x,3,4.14,0.16,6,0.25,silver);
    h.box(x,1.7,4.17,3.75,3.1,0.2,i%3 ? 0x48839a : ink);
    if(i%2===0) {
      h.box(x,3.5,6.6,0.65,7,0.65,stone);
      h.box(x,6.3,3,1.1,0.6,10,stone);
    }
  }
  h.box(0,4,7,78,0.44,7,white);
  h.box(0,3.94,10.54,78,0.22,0.11,teal);
  h.box(0,7,0,81,1.1,17,stone);
  h.box(0,7.48,8.56,81,0.14,0.15,gold);
  for(const x of [-26,9,30]) {
    h.box(x,5.58,8.65,14,2.62,0.4,ink);
    h.panel(x,5.58,8.87,13.7,2.45,'NARU CENTRAL');
  }
  for(const x of [-38,-30,-22,-14,-6,2,10,18,26,34,38]) {
    h.box(x,10.5,-4,0.35,6,0.35,steel);
    h.box(x,13.1,0,0.34,0.46,15,steel);
  }
  h.box(0,13.55,0,81,0.48,16,silver);
  h.box(0,13.63,8.06,81,0.32,0.2,teal);
  for(const z of [1.2,2.8]) h.box(0,7.69,z,81,0.28,0.13,steel);
  // Open architectural portal collars framing the rail corridor at both station ends.
  for (const side of [-1,1]) {
    h.box(side*39.5,10.52,4.35,2.2,5.6,0.55,ink);
    h.box(side*39.5,10.52,-0.35,2.2,5.6,0.55,ink);
    h.box(side*39.5,12.75,2,2.2,1.2,5.2,steel);
    for(let i=0;i<3;i++) h.box(side*(36.5+i*1.35),10.5,4.66,0.35,5.65,0.18,silver);
  }
  // Platform-edge destination & platform boards visible along the concourse fascia.
  for (const [x,label] of [[-13,'P2 BAY EXPRESS'],[18,'SHINKAI BAY']] as const) {
    h.box(x,9.75,8.25,11.2,1.35,0.26,ink);
    h.panel(x,9.75,8.4,10.9,1.22,label);
  }
  // Platform screen door framing posts & glazed bulkheads (openings align with 4-car 18.5 m pitch).
  const doorCenters:number[]=[];
  for(const carX of [-27.75,-9.25,9.25,27.75]) for(const dx of [-5.8,0,5.8]) doorCenters.push(carX+dx);
  h.box(0,9.86,4.08,78,0.22,0.3,steel);
  h.box(0,9.86,4.24,78,0.08,0.08,teal);
  let cursor=-38.5;
  for(const dc of doorCenters) {
    const segW=dc-0.95-cursor;
    if(segW>0.2) {
      const cx=(cursor+dc-0.95)*0.5;
      h.box(cx,8.7,4.08,segW,2.1,0.1,glass);
      h.box(cx,7.9,4.08,segW,0.55,0.14,silver);
    }
    for(const side of [-1,1]) h.box(dc+side*0.92,8.7,4.08,0.1,2.2,0.18,steel);
    cursor=dc+0.95;
  }
  if(38.5-cursor>0.2) {
    const cx=(cursor+38.5)*0.5;
    h.box(cx,8.7,4.08,38.5-cursor,2.1,0.1,glass);
    h.box(cx,7.9,4.08,38.5-cursor,0.55,0.14,silver);
  }
  // Extended viaduct approaches + covered portal housings into neighbouring city blocks.
  const railSpan=(x0:number,x1:number)=>{
    const len=Math.abs(x1-x0), cx=(x0+x1)*0.5;
    h.box(cx,7.05,2,len,1.0,4.6,stone);
    h.box(cx,6.52,2,len,0.22,3.4,steel);
    for(const rz of [0.1,3.9]) {
      h.box(cx,7.92,rz,len,0.75,0.34,silver);
      h.box(cx,8.32,rz,len,0.1,0.38,teal);
    }
    for(const rz of [1.2,2.8]) h.box(cx,7.69,rz,len,0.28,0.13,steel);
  };
  const pierAt=(px:number)=>{
    h.box(px,3.27,2,1.6,6.54,1.9,stone);
    h.box(px,6.18,2,1.9,0.72,4.4,silver);
  };
  const coverBox=(x0:number,x1:number,capAt:number)=>{
    const len=Math.abs(x1-x0), cx=(x0+x1)*0.5;
    h.box(cx,10.2,4.2,len,5.2,0.45,ink);
    h.box(cx,10.2,-0.2,len,5.2,0.45,ink);
    h.box(cx,12.6,2,len,0.9,4.9,stone);
    h.box(cx,12.8,4.45,len,0.2,0.18,teal);
    h.box(capAt,10.2,2,0.6,4.8,4.2,ink);
  };
  // North approach over stationSouth curve into north station block (z = -286.5..-355)
  railSpan(40.5,109);
  for(const px of [49,89,107]) pierAt(px);
  coverBox(90,109,108.7);
  h.box(90,10.4,4.2,1.0,5.2,0.6,steel);
  h.box(90,10.4,-0.2,1.0,5.2,0.6,steel);
  h.box(90,12.65,2,1.1,0.95,5.1,steel);
  // South approach over terminal & midtownBranch into downtown block (z = -205.5..-82)
  railSpan(-40.5,-164);
  for(const px of [-85,-116,-144,-162]) pierAt(px);
  coverBox(-144,-164,-163.7);
  h.box(-144,10.4,4.2,1.0,5.2,0.6,steel);
  h.box(-144,10.4,-0.2,1.0,5.2,0.6,steel);
  h.box(-144,12.65,2,1.1,0.95,5.1,steel);
}

function forecourt(h:Harbour,a:StationArea) {
  h.at(...a.terminal,half);
  h.box(0,0.08,0,42,0.16,26,0x849099);
  for(const x of [-14,0,14]) {
    h.box(x,0.3,-6,11,0.28,5,stone);
    h.box(x,1.85,-7,9,2.9,0.15,glass);
    h.box(x,3.5,-6,10,0.42,4,white);
    h.panel(x,3.3,-3.95,2.6,1,'BUS');
    h.box(x,0.75,-6,7,0.48,0.68,0xaf7343);
    for(const side of [-4,4]) h.box(x+side,1.9,-5,0.14,3.2,0.14,steel);
  }
  h.box(0,3.62,4,42,0.36,4,teal);
  for(let x=-20;x<=20;x+=5) h.box(x,1.86,3,0.2,3.4,0.2,steel);
  h.panel(10,3.54,6.03,4,1.3,'TAXI');
  for(const x of [-13,-6,1,8]) {
    h.box(x,0.84,9,4.7,0.74,1.9,gold);
    h.box(x,1.5,9,2.85,0.7,1.8,ink);
    h.box(x,1.5,9,0.15,0.7,1.83,gold);
    h.box(x,1.88,9,2.86,0.12,1.82,gold);
    h.box(x,2.06,9,0.55,0.26,0.4,white);
    for(const u of [-1.44,1.44]) h.box(x+u,0.49,9,0.67,0.66,1.94,ink);
  }
  for(const x of [-18,16]) for(let i=0;i<11;i++) h.box(x,0.175,i-3,3,0.03,0.56,white);

  h.at(...a.plaza);
  h.box(0,0.11,0,20,0.22,20,stone);
  for(let i=-8;i<=8;i+=4) h.box(i,0.23,0,0.14,0.02,20,silver);
  for(const x of [-6,6]) for(const z of [-6,6]) {
    h.box(x,0.52,z,3,0.6,3,silver);
    h.cylinder(x,2.4,z,0.32,3.2,0x815238);
    h.cylinder(x,4.4,z,3.9,2.8,0x478252);
    h.cylinder(x,6,z,2.9,1.3,0x74a850);
    h.box(x,0.72,z/2,3,0.17,0.75,0xb07141);
    for(const u of [-1,1]) h.box(x+u,0.44,z/2,0.16,0.5,0.64,steel);
  }

  h.at(...a.store,-half);
  h.box(0,15,0,38,30,18,stone);
  h.box(0,2.6,9,37,5.2,0.5,glass);
  h.box(0,5.4,9,38,0.55,4,0xba4237);
  for(let i=1;i<=6;i++) h.box(0,5+3.6*i,9,37,1.6,0.35,glass);
  for(let x=-18;x<=18;x+=4) h.box(x,15,9.3,0.43,30,0.55,white);
  h.box(0,26,9.7,24,5,0.5,ink);
  h.panel(0,26,10,24,5,'MERIVA STORES');
}

function portal(h:Harbour,{frame:f,end,lanes,name}:PlannedPortal) {
  // Local +Z faces outwards. Even the rear face sits beyond the last vault section.
  h.at(f.x+end*f.tx*1.32,f.z+end*f.tz*1.32,Math.atan2(end*f.tx,end*f.tz));
  const y=f.y, span=f.leftOuter+f.rightOuter+6.6;
  for(const side of [-1,1]) {
    const x=side*(span/2-0.75);
    h.box(x,y/2,0,1.5,y,2.4,silver);
    h.box(x,y+5.6,0,1.5,11.2,2.4,stone);
    for(let i=0;i<11;i++) h.box(x,y+i+0.5,1.24,1.32,0.95,0.16,i<3?teal:white);
  }
  h.box(0,y+9.5,0,span-3,3.4,2.4,stone);
  h.box(0,y+11.3,0,span+0.4,0.25,2.5,steel);
  h.box(0,y+8.1,1.24,span-3,0.25,0.15,teal);
  h.panel(0,y+9.7,1.23,15,2.42,name);
  for(const lane of lanes) {
    const x=-end*lane;
    h.box(x,y+7.14,0.8,2.5,1.6,0.48,ink);
    h.panel(x,y+7.14,1.06,2.22,1.42,'arrow');
  }
}

function roof(h:Harbour,r:RoofKit) {
  const {x,y,z,yaw,w,d,brand}=r;
  h.at(x,z,yaw);
  if(r.wing) {
    h.box(0,y/2,0,w,y,d,stone);
    h.box(0,y-1,d/2,w-0.3,1.18,0.12,glass);
    h.box(0,y+0.12,d/2-0.1,w,0.24,0.2,silver);
  }
  // Seat the kit on a utility plinth even on older stepped and sloping roof styles.
  if(!r.wing) h.box(0,y-1,0,w*0.9,2,Math.min(4,d),silver);
  const u=w*0.31;
  h.box(-u,y+1.2,0,2.3,2.4,2.4,silver);
  h.box(-u,y+1.1,1.23,1.1,2.2,0.08,steel);
  h.box(-u,y+2.48,0,2.6,0.16,2.7,white);
  if(w<8) return;
  h.cylinder(u,y+0.45,0,1.5,0.9,steel);
  h.cylinder(u,y+2,0,2.3,2.35,white);
  for(const v of [1,2.9]) h.cylinder(u,y+v,0,2.37,0.12,steel);
  if(brand) {
    const angle=Math.cos(yaw)*0.23;
    for(const side of [-1,1]) {
      h.box(3*side,y+2.1,-side*3*Math.tan(angle),0.2,4.2,0.2,steel);
    }
    h.box(0,y+5,0,10,4.3,0.34,steel,angle);
    h.panel(0,y+5,0.2,9.8,4.08,brand,0xffffff,angle);
  } else if(w>10) {
    for(const v of [-0.88,0.88]) {
      h.box(v,y+0.62,0,1.55,1.24,1.42,silver);
      h.cylinder(v,y+1.28,0,1.13,0.1,ink);
      for(let k=0;k<5;k++) h.box(v,y+0.2+k*0.2,0.73,1.3,0.08,0.06,steel);
    }
  }
}

export function stationGeometry(plan:NetworkCityPlan) {
  const h=new Harbour();
  if(plan.station) {
    concourse(h,plan.station);
    forecourt(h,plan.station);
  }
  for(const p of plan.portals ?? []) portal(h,p);
  for(const r of plan.roofs ?? []) roof(h,r);
  return h.finish();
}

export function stationMesh(plan:NetworkCityPlan) {
  const mesh=harbourMesh(stationGeometry(plan),(c,label)=>{
    c.fillStyle='#fff';
    c.fillRect(0,0,512,256);
    if(!label) return;
    const colors:Record<string,string>={VELUNE:'#b83330',SORAVA:'#1765b3',KIRUNO:'#e36924',
      MAVORA:'#553780',PONDEL:'#c03149','MERIVA STORES':'#ad302c'};
    c.fillStyle=colors[label] ?? '#006961';
    c.fillRect(0,0,512,256);
    c.fillStyle='#fff';
    if(label==='arrow') {
      c.beginPath();
      c.moveTo(220,32); c.lineTo(292,32); c.lineTo(292,124); c.lineTo(385,98);
      c.lineTo(256,233); c.lineTo(127,98); c.lineTo(220,124); c.fill();
      return;
    }
    if(label==='P2 BAY EXPRESS' || label==='SHINKAI BAY') {
      c.fillStyle='#08263a'; c.fillRect(0,0,512,256);
      c.fillStyle='#00d9be'; c.fillRect(0,220,512,18);
      c.fillStyle='#ffe17a'; c.font='900 54px monospace'; c.textAlign='left';
      c.fillText(label==='P2 BAY EXPRESS'?'P2  //  BAY EXPRESS':'NEXT  //  SHINKAI BAY',24,90,464);
      c.fillStyle='#fffdf6'; c.font='italic 900 78px Arial';
      c.fillText(label==='P2 BAY EXPRESS'?'NARU CENTRAL':'PLATFORM 2  •  LOCAL',24,186,464);
      return;
    }
    const station=label==='NARU CENTRAL';
    if(station) {
      c.fillRect(20,48,79,135);
      c.fillStyle='#006961';
      c.fillRect(29,68,61,58);
      c.fillRect(30,143,13,18); c.fillRect(75,143,13,18);
      c.fillStyle='#fff';
    }
    c.font='italic 900 162px Arial';
    c.textAlign='center';
    c.fillText(label,station?301:256,181,station?370:465);
    c.fillStyle='#ffc444'; c.fillRect(0,222,512,14);
  });
  mesh.name='station and skyway';
  return mesh;
}
