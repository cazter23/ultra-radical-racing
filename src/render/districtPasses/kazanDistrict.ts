import { CREWS } from '../../car/crews';
import { edgeFrame, polygonSignedDistance } from '../cityPlanning';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import type { Harbour } from '../harbourArt';
import type { CityBatches } from '../cityKit';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { glow } from '../glow';
import { SceneryLots } from './sceneryLots';
import { elevations, placePlots } from './districtBuildings';
import { emitRoadsideStrip, isClearOfRouteEnvelope } from '../roadsideKit';
import { headingOf, isClearOfAllEdges, KAZAN_SLAG_CONVEYOR_PATH } from './kazanCommon';
import { emitHeroFaceShovelExcavator } from './kazanScenes';

const steel=0x495463, iron=0x283344, zinc=0xa3abba, orange=0xde5627, gold=0xffaf21;
const glass=0x294d63, rust=0x8a4834, basalt=0x383c44, oreDark=0x4c352d, coalDark=0x252830;

function mill(h:Harbour,w:number,d:number,height:number,seed:number,close:boolean) {
  const trim=[0x347989, 0x8c4232, orange, 0x5c6f7e, 0xc98a35][seed%5];
  const bodyCol=[0x525864, 0x7b4536, 0x455a66, 0x676b74, 0x5c534d][seed%5];
  const style = seed % 4; // 0: sawtooth foundry, 1: arched hangar, 2: stepped sinter hall, 3: brick turbine annex
  h.box(0,height/2,0,w,height,d,bodyCol);
  elevations(h,w,d,height-3.4,4.8,style===3 ? 'FACADE_brick_wide' : 'FACADE_office_wide');
  h.box(0,height-6,0,w+0.8,0.48,d+0.8,trim);
  h.box(0,height,0,w+1.2,0.55,d+1.2,iron);
  if (style === 0) {
    // Classic industrial sawtooth north-light roof bays
    for (const sign of [-1, 1]) {
      h.box(sign * w * 0.24, height + 1.3, 0, w * 0.36, 2.6, d * 0.88, zinc);
      h.box(sign * w * 0.24 - 0.8, height + 1.6, 0, 0.28, 2.1, d * 0.82, glass);
    }
  } else if (style === 1) {
    // Stepped curved corrugated hangar roof + twin ventilator stacks
    h.box(0, height + 1.1, 0, w * 0.86, 2.0, d * 0.92, steel);
    h.box(0, height + 2.5, 0, w * 0.56, 1.4, d * 0.86, zinc);
    for (const s of [-1, 1]) h.cylinder(0, height + 4.4, s * d * 0.26, 1.5, 3.6, iron);
  } else if (style === 2) {
    // Stepped sinter plant with overhead ducting & side cyclone separator
    h.box(-w * 0.14, height + 2.2, 0, w * 0.58, 4.4, d * 0.68, steel);
    h.cylinder(w * 0.32, height + 2.6, 0, 3.4, 5.4, rust);
    h.cone(w * 0.32, height + 5.9, 0, 3.5, 1.4, iron);
  } else {
    // Brick turbine annex with pitched clerestory monitor & twin steel chimneys
    h.box(0, height + 1.6, 0, w * 0.44, 2.9, d * 0.84, zinc);
    h.box(0, height + 1.8, 0, w * 0.48, 1.3, d * 0.78, glass);
    h.cylinder(w * 0.32, height + 4.5, -d * 0.28, 1.6, 9.0, iron);
    h.cylinder(w * 0.32, height + 8.0, -d * 0.28, 1.72, 1.2, trim);
  }
  for (const sign of [-1,1]) {
    h.box(0,3,sign*d/2,w*0.73,6,0.46,iron);
    h.box(0,6.2,sign*(d/2+0.45),w*0.87,0.4,1.75,trim);
    h.box(sign*w/2,3,0,0.34,5.8,d*0.76,steel);
    if (close) for (const k of [-1,0,1]) {
      h.box(k*w*0.45,height/2,sign*d/2,0.65,height,0.88,zinc);
      h.box(sign*w/2,height/2,k*d*0.45,0.86,height,0.65,zinc);
    }
  }
}

/** Twin hyperbolic-profile cooling towers breaking up boxy mill rooflines across Kazan. */
function coolingTowerPair(h:Harbour,w:number,d:number,height:number,seed:number) {
  const towerH = Math.max(16, height + 5 + (seed % 7));
  const baseDia = Math.min(w * 0.44, d * 0.84);
  const count = w >= 24 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const cx = count === 2 ? (i === 0 ? -w * 0.25 : w * 0.25) : 0;
    // Open intake louver base + stepped tapered hyperbolic concrete shell + flared steam rim
    h.cylinder(cx, 1.4, 0, baseDia * 0.94, 2.8, iron);
    h.cylinder(cx, towerH * 0.26, 0, baseDia, towerH * 0.36, 0x6c727c);
    h.cylinder(cx, towerH * 0.58, 0, baseDia * 0.78, towerH * 0.34, 0x5c626d);
    h.cylinder(cx, towerH * 0.86, 0, baseDia * 0.86, towerH * 0.26, 0x737982);
    h.cylinder(cx, towerH, 0, baseDia * 0.9, 0.55, iron);
    // Exterior riser water pipe & maintenance ladder
    h.cylinder(cx + baseDia * 0.48, towerH * 0.45, 0, 0.85, towerH * 0.88, rust);
  }
  // Low concrete pump control house beside the towers
  h.box(0, 2.2, d * 0.36, w * 0.46, 4.4, d * 0.22, basalt);
}

/** Open heavy steel-coil & plate stockyard with an overhead rail-mounted portal crane. */
function coilScrapYard(h:Harbour,w:number,d:number,seed:number,close:boolean) {
  const craneH = 12.5 + (seed % 4);
  const railZ = d * 0.42;
  // Twin crane rails along yard perimeter
  for (const s of [-1, 1]) {
    h.box(0, 0.35, s * railZ, w * 0.96, 0.45, 0.65, iron);
  }
  // Portal crane gantry positioned at varied X along the yard so adjacent yards never look identical
  const gx = ((seed % 5) - 2) * (w * 0.12);
  const craneCol = seed % 2 === 0 ? gold : 0x2f7d8f;
  for (const s of [-1, 1]) {
    h.box(gx, craneH * 0.5, s * railZ, 1.2, craneH, 1.2, craneCol);
    h.beam([gx - 2.6, 0.6, s * railZ], [gx, craneH - 1.2, s * railZ], 0.48, iron);
    h.beam([gx + 2.6, 0.6, s * railZ], [gx, craneH - 1.2, s * railZ], 0.48, iron);
  }
  h.box(gx, craneH, 0, 2.2, 1.5, d * 0.92, craneCol);
  h.box(gx, craneH - 1.4, ((seed % 3) - 1) * d * 0.2, 2.8, 1.8, 2.8, iron);
  // Rows of massive rolled steel coils & stacked steel slabs sitting cleanly on timber dunnage
  const coilCols = [zinc, steel, rust, 0x7c8692];
  const xStep = close ? 5.4 : 7.2;
  for (let cx = -w * 0.36; cx <= w * 0.36; cx += xStep) {
    for (const cz of [-d * 0.16, d * 0.16]) {
      const c = coilCols[Math.abs(Math.round(cx + cz + seed)) % coilCols.length];
      h.horizontalTank(cx, 1.75, cz, 3.1, 2.6, c, Math.PI * 0.5);
      h.horizontalTank(cx, 1.75, cz, 1.2, 2.75, iron, Math.PI * 0.5);
    }
  }
}

/** Terraced bulk iron-ore / coal bunker yard with retaining walls & diagonal feed conveyor. */
function oreStockpile(h:Harbour,w:number,d:number,seed:number) {
  const heapCol = seed % 2 === 0 ? oreDark : coalDark;
  // Concrete bunker retaining walls on three sides
  h.box(0, 1.8, -d * 0.42, w * 0.92, 3.6, 0.75, basalt);
  for (const s of [-1, 1]) {
    h.box(s * w * 0.44, 1.8, 0, 0.75, 3.6, d * 0.86, basalt);
  }
  // Stepped aggregate ore/coal mound
  h.box(0, 2.4, 0, w * 0.78, 4.4, d * 0.68, heapCol);
  h.box(0, 5.4, -d * 0.04, w * 0.54, 3.0, d * 0.46, heapCol);
  h.box(0, 7.6, -d * 0.06, w * 0.28, 2.0, d * 0.24, heapCol);
  // Elevated diagonal stacker conveyor truss feeding the crest
  h.beam([-w * 0.42, 1.2, d * 0.32], [0, 11.4, -d * 0.06], 0.9, steel, 1.35);
  h.box(0, 5.8, -d * 0.06, 1.1, 11.4, 1.1, iron);
  h.box(-w * 0.22, 3.4, d * 0.14, 0.85, 6.8, 0.85, iron);
}

/** High-voltage foundry electrical substation yard with transformer banks & steel H-frame gantries. */
function substationYard(h:Harbour,w:number,d:number,seed:number) {
  // Two heavy oil-cooled transformer units with cooling fins & ceramic insulator stacks
  const count = w >= 16 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const tx = count === 2 ? (i === 0 ? -w * 0.22 : w * 0.22) : 0;
    h.box(tx, 2.4, 0, 4.6, 4.4, 5.4, 0x52646c);
    h.box(tx, 4.8, 0, 3.6, 0.6, 4.4, steel);
    for (const bx of [-1.2, 0, 1.2]) {
      h.cylinder(tx + bx, 6.4, 0, 0.55, 2.8, 0xc7ccd0);
    }
  }
  // Open lattice steel H-frame busbar gantry rising above the switchyard
  const hGantry = 10.5 + (seed % 4);
  for (const s of [-1, 1]) {
    h.box(s * w * 0.36, hGantry * 0.5, -d * 0.28, 0.65, hGantry, 0.65, zinc);
    h.box(s * w * 0.36, hGantry * 0.5, d * 0.28, 0.65, hGantry, 0.65, zinc);
    h.box(0, hGantry - 0.6, s * d * 0.28, w * 0.78, 0.55, 0.55, zinc);
  }
  h.box(0, 1.2, -d * 0.44, w * 0.88, 2.2, 0.28, iron);
}

// Twin transfer silos, a service gantry and striped exhaust stack.
function processPlant(h:Harbour,w:number,d:number,height:number,close:boolean) {
  for (const side of [-1,1]) {
    const x=side*w/4;
    h.cylinder(x,height/2,0,w*0.4,height,steel);
    for (const t of [0.2,0.72,1]) h.cylinder(x,height*t,0,w*0.43,0.75,t===1 ? zinc : orange);
    h.box(x,height+1,0,2,2,2,iron);
    if (close) for (const s of [-1,1]) {
      h.cylinder(x+s*w*0.13,height*0.48,d*0.29,0.8,height,zinc);
      h.box(x+s*w*0.13,height*0.94,d*0.16,0.8,0.8,d*0.32,zinc);
    }
  }
  h.box(0,height+2.5,0,w*0.73,1.1,2.6,gold);
  h.cylinder(0,height*0.81,-d*0.33,2.6,height*1.62,zinc);
  for (const dy of [-7,-3,0]) h.cylinder(0,height*1.62+dy,-d*0.33,2.72,1.9,orange);
}

function haulTruck(h:Harbour) {
  // Heavy chassis rail & underbelly differential
  h.box(0,2.35,0,13.6,1.35,5.4,iron);
  h.box(0,1.65,0,9.5,0.9,2.8,steel);
  // Proper cylindrical 3.6 m mining tyres with recessed gold wheel hubs
  for (const s of [-1,1]) {
    for (const axle of [-4.0, 4.0]) {
      h.horizontalTank(axle, 1.85, s * 2.95, 3.65, 1.55, 0x161a24, Math.PI * 0.5);
      h.horizontalTank(axle, 1.85, s * 3.15, 2.05, 1.42, gold, Math.PI * 0.5);
      h.horizontalTank(axle, 1.85, s * 3.32, 0.95, 1.38, iron, Math.PI * 0.5);
    }
    // Sloped ribbed ore dump-body sidewalls & canopy brow
    h.beam([-7.2, 5.9, s * 3.35], [2.6, 4.4, s * 3.35], 2.35, gold, 0.52);
    for (const x of [-5.2, -3.1, -1.0, 1.1]) {
      h.box(x, 5.15 - x * 0.14, s * 3.62, 0.34, 2.35, 0.24, orange);
    }
    // Side access handrail & ladder along deck
    h.box(4.8, 4.55, s * 3.35, 3.8, 0.14, 0.14, zinc);
    h.box(6.5, 3.25, s * 2.1, 0.22, 2.6, 0.65, zinc);
  }
  // Dump bed floor, angled ore load mound & protective cab canopy overhang
  h.box(-1.2, 3.75, 0, 11.4, 1.4, 6.4, gold);
  h.box(-2.1, 5.05, 0, 7.6, 1.65, 5.4, 0x3b3538);
  h.box(4.6, 4.35, 0, 4.2, 2.7, 6.4, gold);
  // Offset ROPS operator cab with mullioned windscreen & roof beacon
  h.box(4.7, 6.25, 1.1, 3.5, 1.9, 3.2, iron);
  h.box(4.7, 6.25, 1.1, 3.62, 1.35, 2.85, glass);
  h.box(3.8, 7.45, 0, 7.2, 0.45, 7.2, gold);
  // Radiator grille, front bumper & twin work lamps
  h.box(6.85, 3.9, 0, 0.36, 2.1, 4.8, iron);
  for (const lz of [-1.7, 1.7]) h.box(7.04, 3.2, lz, 0.18, 0.48, 0.72, 0xfff0c4);
}

function conveyor(h:Harbour,w:number,d:number,height:number) {
  for (const side of [-1,1]) {
    const x=side*(w/2-1);
    h.box(x,height/2,0,1.4,height,3.8,steel);
    h.box(x,height,0,2,3.2,5.6,orange);
    h.beam([x,1,0],[0,height-2,0],0.55,zinc);
    for (const j of [-1,1]) h.box(0,height+j*1.1,side*2,w,0.28,0.31,gold);
    for (let i=0;i<8;i++) {
      const a=(i-4)*w/8, dy=i%2 ? 1.1 : -1.1;
      h.beam([a,height+dy,side*2],[a+w/8,height-dy,side*2],0.24,orange);
    }
  }
  h.box(0,height,0,w,1.15,3.6,iron);
  for (const x of [-w/4,0,w/4]) h.horizontalTank(x,2,0,3.8,w/4-0.5,zinc);
  h.box(0,0.5,0,w*0.82,0.8,d*0.4,steel);
}

// Parallel to the long descending sightline between the two elevated roads.
function transferLine(h:Harbour,b:CityBatches,route:NetworkRoute,lots:SceneryLots,low:boolean) {
  const edge=route.edgeById('s2bViaductClimb')!;
  const reserved:[number,number][]=[];
  let previous=false;
  for (let u=28;u<=270;u+=16) {
    const f=edgeFrame(edge,u,0,0);
    const offset=lots.free(f.x+f.rx*22,f.z+f.rz*22,3,3) ? 22 : 21;
    const x=f.x+f.rx*offset,z=f.z+f.rz*offset,yaw=Math.atan2(f.tx,f.tz);
    if (!lots.free(x,z,3,3)) { previous=false; continue; }
    const span=previous && [-4,-8,-12].every(d=>lots.free(x+d*f.tx,z+d*f.tz,2.4,2.4));
    if (span) for (const d of [-4,-8,-12]) reserved.push([x+d*f.tx,z+d*f.tz]);
    h.at(x,z,yaw);
    const top=17;
    h.box(0,0,0,8,0.7,8,0x91867b);
    for (const sign of [-1,1]) {
      h.box(sign*2,top/2,0,0.84,top,1.1,orange);
      h.beam([sign*2,1,0],[-sign*2,8,0],0.44,zinc);
      h.beam([sign*2,8,0],[-sign*2,15,0],0.44,zinc);
    }
    h.box(0,top-1.2,0,6,1.6,2.6,steel);
    if (span) {
      h.box(0,top,-8,4.6,1.1,16.3,iron);
      for (const sign of [-1,1]) {
        h.box(sign*2,top+1.7,-8,0.28,0.24,16.4,gold);
        h.box(sign*2,top-0.64,-8,0.34,0.34,16.4,orange);
        for (let j=0;j<4;j++) {
          const dy=j%2 ? -1.2 : 1.2;
          h.beam([sign*2,top+0.5+dy,-j*4],[sign*2,top+0.5-dy,-j*4-4],0.29,orange);
        }
      }
      if (!low) for (const dz of [-3,-7,-11,-15]) h.box(0,top+0.78,dz,3.2,0.72,2.9,0x6e4537);
    }
    if ((u-28)%64===0 && lots.free(x,z,5,5)) {
      h.box(0,top+2,0,8,6,7,0xc75529);
      h.box(0,top+3,0,8.14,1.64,7.14,glass);
      h.box(0,top+5.2,0,9,0.48,8,iron);
      h.box(0,top+6,0,3,1.5,4,zinc);
    }
    b.glow.push({x,y:top-2.1,z,yaw,sx:5,sy:0.38,sz:1.25,color:glow(0xffb055,2)});
    reserved.push([x,z]);
    previous=true;
  }
  for (const [x,z] of reserved) lots.block(x-6,z-6,x+6,z+6);
}

function hopper(h:Harbour,w:number,d:number,top:number) {
  for (const s of [-1,1]) {
    for (const end of [-1,1]) h.box(s*w*0.35,top/2,end*d*0.32,0.68,top,0.68,orange);
    h.beam([s*w*0.37,top*0.7,0],[s*1.5,4,0],1.4,zinc,d*0.7);
    h.box(0,top*0.52,s*d*0.32,w*0.74,0.56,0.58,gold);
  }
  h.box(0,top*0.84,0,w*0.85,top*0.35,d*0.78,0x874938);
  h.box(0,top,0,w*0.96,0.76,d*0.91,gold);
  h.box(0,top+0.5,0,w*0.75,0.42,d*0.66,iron);
  h.box(0,4,0,4,1.4,d*0.72,steel);
  for (let i=-2;i<=2;i++) h.box(i*w*0.17,top*0.83,0,0.25,top*0.34,d*0.82,zinc);
}

export function emitKazanDistrict(h:Harbour,b:CityBatches,route:NetworkRoute,low:boolean,plan:NetworkCityPlan|undefined,
  terrain:readonly number[]) {
  const lots=new SceneryLots(route,h,plan);
  // Project the existing terraces, tunnel mantle and excavated floor.
  for (let i=0;i<terrain.length;i+=9) {
    if (terrain[i+1]<-8 && terrain[i+4]<-8 && terrain[i+7]<-8) continue;
    const x=terrain[i],z=terrain[i+2],u=terrain[i+3],v=terrain[i+5],a=terrain[i+6],c=terrain[i+8];
    lots.blockTriangle(x,z,u,v,a,c);
  }
  lots.block(-228,-96,-108,18);
  // Reserve the actual East Harbour Basin & quay apron (keep the x = 165..256 backlands open for mills/yards!)
  lots.block(264,-42,690,468);
  lots.block(296,-244,690,-38);
  // Reserve the northern harbour fuel tank pad at x = 248..278, z = -222..-68
  lots.block(246,-222,278,-68);
  for (let i=1;i<KAZAN_SLAG_CONVEYOR_PATH.length;i++) {
    const [x,,z]=KAZAN_SLAG_CONVEYOR_PATH[i-1], [a,,c]=KAZAN_SLAG_CONVEYOR_PATH[i];
    for (let j=0;j<=32;j++) {
      const u=x+(a-x)*j/32,v=z+(c-z)*j/32;
      lots.block(u-5,v-5,u+5,v+5);
    }
  }
  transferLine(h,b,route,lots,low);
  const pitPoly=route.definition.groundCutouts![0];
  const xs=pitPoly.map(v=>v[0]), zs=pitPoly.map(v=>v[1]);

  // Visual Polish V2 Phase D: Replace the repetitive 34×29 pit checkerboard grid with authored,
  // angled hero quarry set-pieces (colossal Bucket-Wheel Excavators, winding haul convoy, primary crusher).
  emitQuarryHeroSetpieces(h, b, route, lots, xs, zs, low);

  // Fill both near-field steelworks alleys AND mid-to-far industrial backlands (up to 390 m from road)
  // so elevated viaduct vistas across the eastern harbour apron, NW basin & southern plains never look bare.
  placePlots(lots,[-620,-660,460,590],[[42,26,54,40,390],[24,18,34,28,265],[18,14,27,24,128],[10,8,14,12,78]],(x,z,w,d,dist,seed)=>{
    if (x<0 && z>180 && polygonSignedDistance(xs,zs,x,z)<Math.hypot(w/2+2,d/2+2)) return false;
    const yaw = (seed % 4) * (Math.PI * 0.5);
    h.at(x,z,yaw);
    const close=!low && dist<84;
    const pit=z>130 || z<-325;
    const height=w<14 ? 10+seed%4 : (w>20 ? 16 : 12)+seed%11;
    const padCol = seed % 3 === 0 ? 0x45484f : 0x525156;
    h.box(0,0,0,w+3,0.42,d+3,padCol);
    const kind = seed % 11;
    if (kind === 0 || (w===10 && seed%3===1)) {
      hopper(h,w,d,height);
    } else if (w>=18 && pit && kind === 1) {
      haulTruck(h);
    } else if (w>=18 && kind === 2) {
      processPlant(h,w,d,height,close);
      const szOff = yaw === 0 ? -d * 0.33 : d * 0.33;
      b.glow.push({x,y:height*1.62+1.35,z:z+szOff,yaw:0,sx:0.85,sy:0.8,sz:0.85,color:glow(0xff3012,3)});
    } else if (w>20 && kind === 3) {
      conveyor(h,w,d,height);
    } else if (w>=18 && kind === 4) {
      coolingTowerPair(h,w,d,height,seed);
    } else if (w>=18 && (kind === 5 || kind === 6)) {
      coilScrapYard(h,w,d,seed,close);
    } else if (w>=18 && kind === 7) {
      oreStockpile(h,w,d,seed);
    } else if (w<=18 && kind === 8) {
      substationYard(h,w,d,seed);
    } else if (w>=18 || seed%2) {
      mill(h,w,d,height,seed,close);
      if (seed % 3 !== 0) {
        const barCol = seed % 2 === 0 ? 0xff7d2a : 0x54d0ff;
        for (const s of [-1,1]) b.glow.push({x,y:5.3,z:z+s*(d/2+0.26),yaw:0,sx:w*0.62,sy:0.44,sz:0.15,color:glow(barCol,1.6)});
      }
    } else {
      const top=13+seed%13;
      h.box(0,top/2,0,0.85,top,0.85,zinc);
      h.box(0,top,0,6.4,1.9,1.2,iron);
      for (const s of [-1,1]) {
        h.beam([0,top-4,0],[s*2.8,top,0],0.25,steel);
        h.box(s*2,1.8,0,3.1,3.5,5,steel);
      }
      b.glow.push({x,y:top,z,yaw:0,sx:5.6,sy:1.24,sz:1.3,color:glow(0xffe4bc,2.4)});
    }
    return true;
  });
  // Compact service plots below the viaduct and along the pit return.
  placePlots(lots,[-460,-550,342,494],[[6,5,9,8,58]],(x,z,w,d,_dist,seed)=>{
    if (x<0 && z>180 && polygonSignedDistance(xs,zs,x,z)<8) return false;
    h.at(x,z,seed%2 ? Math.PI/2 : 0);
    h.box(0,0,0,w+1,0.5,d+1,0x787679);
    if (seed%3===0) {
      h.cylinder(0,4,0,4.4,8,0x93999e);
      h.cylinder(0,6,0,4.54,0.82,orange);
      h.cylinder(0,8,0,4.7,0.45,steel);
      h.box(0,8.6,0,1.2,0.8,1.2,gold);
    } else {
      for (const i of [-1,1]) {
        h.horizontalTank(0,1.36,i*1.23,2.21,5.6,zinc);
        h.horizontalTank(0,1.36,i*1.23,1.61,5.7,iron);
        h.box(i*2.2,0.62,0,0.48,1.2,5.1,orange);
      }
      h.horizontalTank(0,3.34,0,2.2,5.6,0xb87546);
      h.horizontalTank(0,3.34,0,1.6,5.7,iron);
    }
    return true;
  });

  // Phase 2 C8 Overhaul: illuminate & dress bare quarry hairpin, viaduct climb, and split approaches
  emitKazanRoadsideOverhaul(h, b, route, low);
}

/**
 * Authored Quarry Pit Hero Set-Pieces (y = -8.45 m inside the open-pit cutout):
 * - 2 colossal Bucket-Wheel Excavators (26 m boom truss + spoked digging wheel + floodlit machinery house)
 * - Staggered winding haul-truck convoy at varied headings with glowing amber beacons & headlight cones
 * - Elevated primary rock crusher & angled ore-discharge hopper feeding out of the pit
 */
function emitQuarryHeroSetpieces(
  h: Harbour,
  b: CityBatches,
  route: NetworkRoute,
  lots: SceneryLots,
  xs: readonly number[],
  zs: readonly number[],
  low: boolean,
): void {
  const pitY = -8.45;
  const pitClear = (cx: number, cz: number, rad: number) =>
    lots.free(cx, cz, rad, rad) &&
    polygonSignedDistance(xs, zs, cx, cz) < -(rad + 4) &&
    isClearOfRouteEnvelope(route, cx, pitY + 4.0, cz, rad + 2.0, 26.0);

  // 1. Hero Giant Hydraulic Face-Shovel Excavator loading an awaiting 180-ton Haul Truck + distant Bucket-Wheel Excavator
  if (pitClear(-264, 342, 16)) {
    emitHeroFaceShovelExcavator(h, b, -264, 342, 0.72, pitY, low);
    lots.block(-284, 322, -244, 362);
  }
  // Awaiting 180-ton mining haul truck positioned right beneath the face-shovel bucket arc!
  if (pitClear(-248, 358, 9)) {
    h.at(-248, 358, -0.82, pitY);
    h.box(0, 0.16, 0, 16, 0.32, 11, 0x4d4742);
    haulTruck(h);
    b.glow.push(
      { x: -248, y: pitY + 6.9, z: 358, yaw: -0.82, sx: 0.55, sy: 0.45, sz: 0.55, color: glow(0xff8a20, 2.2) },
    );
    lots.block(-258, 348, -238, 368);
  }

  // Distant Bucket-Wheel Excavator chewing into the far south-west pit bench
  const excavators: readonly [number, number, number][] = [
    [-316, 396, 0.45],
  ];
  for (const [ex, ez, yaw] of excavators) {
    if (!pitClear(ex, ez, 18)) continue;
    h.at(ex, ez, yaw, pitY);
    // Heavy twin-track crawler base pad + rotating turntable collar
    h.box(0, 0.25, 0, 18, 0.5, 16, 0x484440);
    for (const sx of [-4.2, 4.2]) {
      h.box(sx, 1.3, 0, 2.8, 2.4, 13.5, iron);
    }
    h.cylinder(0, 3.1, 0, 7.6, 1.8, steel);
    // Floodlit yellow-and-slate upper machinery house & glazed operator cockpit
    h.box(0, 6.2, -1.2, 9.6, 4.8, 12.2, gold);
    h.box(0, 8.8, -1.2, 10.2, 0.65, 12.8, iron);
    h.box(3.4, 6.8, 4.6, 3.2, 2.6, 3.4, glass);
    // Towering 20 m central A-frame hoist mast
    for (const sx of [-3.2, 3.2]) {
      h.beam([sx, 8.6, 1.8], [sx * 0.45, 21.5, 0.4], 0.68, orange);
      h.beam([sx, 8.6, -4.5], [sx * 0.45, 21.5, 0.4], 0.58, zinc);
    }
    h.box(0, 21.6, 0.4, 4.4, 1.1, 1.8, iron);
    // 22 m forward digging truss boom & rear counterweight truss boom + stay cables
    h.beam([0, 7.4, 4.2], [0, 12.6, 22.0], 2.2, gold, 2.8);
    h.beam([0, 21.4, 0.4], [0, 13.4, 21.6], 0.32, zinc);
    h.beam([0, 7.2, -5.8], [0, 9.4, -17.5], 2.0, steel, 2.6);
    h.box(0, 8.4, -18.2, 5.2, 3.8, 3.6, rust);
    h.beam([0, 21.4, 0.4], [0, 10.2, -17.4], 0.30, zinc);
    // Giant 8.5 m spoked bucket digging wheel at boom tip
    h.horizontalTank(0, 12.6, 22.8, 8.4, 1.4, iron, 0);
    h.horizontalTank(0, 12.6, 22.8, 5.2, 1.55, orange, 0);
    if (!low) {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        h.box(0, 12.6 + Math.sin(a) * 4.3, 22.8 + Math.cos(a) * 4.3, 1.9, 1.1, 1.1, gold);
      }
    }
    // Warm halogen mast floodlights & fiery aircraft warning beacon at A-frame peak
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    b.glow.push(
      { x: ex + sy * 0.4, y: pitY + 22.5, z: ez + cy * 0.4, yaw, sx: 1.2, sy: 0.9, sz: 1.2, color: glow(0xff4218, 2.4) },
      { x: ex + sy * 16.0, y: pitY + 12.0, z: ez + cy * 16.0, yaw, sx: 3.8, sy: 0.75, sz: 0.75, color: glow(0xffdca8, 2.2) },
    );
    lots.block(ex - 20, ez - 20, ex + 20, ez + 20);
  }

  // 2. Staggered mining haul-truck convoy following an organic winding haul path across the quarry floor
  const trucks: readonly [number, number, number][] = [
    [-256, 304, 0.42],
    [-286, 384, 1.18],
    [-198, 336, -0.45],
    [-264, 424, 0.85],
    [-334, 408, 0.24],
  ];
  for (const [tx, tz, yaw] of trucks) {
    if (!pitClear(tx, tz, 10)) continue;
    h.at(tx, tz, yaw, pitY);
    h.box(0, 0.16, 0, 16, 0.32, 11, 0x4d4742);
    haulTruck(h);
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    b.glow.push(
      { x: tx + sy * 5.2, y: pitY + 2.2, z: tz + cy * 5.2, yaw, sx: 3.4, sy: 0.45, sz: 0.35, color: glow(0xffe6b8, 2.1) },
      { x: tx, y: pitY + 6.9, z: tz, yaw, sx: 0.55, sy: 0.45, sz: 0.55, color: glow(0xff8a20, 2.2) },
    );
    lots.block(tx - 10, tz - 10, tx + 10, tz + 10);
  }

  // 3. Elevated Primary Rock Crusher & Screener Tower inside the pit rim
  const crushers: readonly [number, number, number][] = [
    [-196, 286, 0.32],
    [-336, 288, -0.52],
  ];
  for (const [cx, cz, yaw] of crushers) {
    if (!pitClear(cx, cz, 12)) continue;
    h.at(cx, cz, yaw, pitY);
    hopper(h, 20, 14, 15);
    conveyor(h, 24, 12, 14);
    b.glow.push({ x: cx, y: pitY + 15.6, z: cz, yaw, sx: 6.2, sy: 0.8, sz: 1.4, color: glow(0xff9c38, 2.2) });
    lots.block(cx - 13, cz - 13, cx + 13, cz + 13);
  }
}

type KazanLandmarkKind = 'rollingMill' | 'cowperStoves' | 'sphericalGasHolder' | 'railOreYard' | 'controlTower';

/**
 * Visual Polish V2 Phase D: Replaces repetitive single-box `FOUNDRY_WALL_STEEL` annexes with
 * 5 dramatically different industrial cathedral silhouettes + continuous industrial roadside strips
 * across every previously bare Kazan sector (`slagTunnel` approaches, `jSplitBranch`, `conveyorJump`,
 * `s1QuarryClimb`, `s2aCrusherHairpin`, `s2bViaductClimb`, `s4QuarryPlunge`, `s5PitHairpin`, `s6PitExitReturn`).
 */
function emitKazanRoadsideOverhaul(h: Harbour, b: CityBatches, route: NetworkRoute, low: boolean): void {
  const placeIndustrialLandmark = (
    edgeId: string,
    u: number,
    side: -1 | 1,
    latExtra: number,
    w: number,
    d: number,
    height: number,
    kind: KazanLandmarkKind,
    signLabel: string,
    glowHex: number,
  ) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 4, Math.max(4, u)), 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + latExtra + w * 0.5);
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    // Full 9-point footprint clearance against all roads & elevated jump envelopes
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = cx + f.rx * (sx * (w * 0.5 + 0.9)) + f.tx * (sz * (d * 0.5 + 0.9));
        const pz = cz + f.rz * (sx * (w * 0.5 + 0.9)) + f.tz * (sz * (d * 0.5 + 0.9));
        if (!isClearOfRouteEnvelope(route, px, f.y + 1.5, pz, 1.3, 7.2)) return;
      }
    }

    h.at(cx, cz, yaw, f.y);
    const faceSign = side < 0 ? 1 : -1;
    const faceX = faceSign * (w * 0.5 + 0.08);
    const faceYaw = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    // Deep foundation skirt extending below viaducts & quarry benches so nothing floats
    h.box(0, -4.5, 0, w + 1.2, 9.2, d + 1.2, iron);

    if (kind === 'rollingMill') {
      // Open-sided incandescent Rolling Mill & Ingot Casting Hall: glowing molten steel visible inside dark truss bays!
      h.box(-faceSign * w * 0.28, height * 0.5, 0, w * 0.44, height, d, steel);
      h.box(0, height + 0.45, 0, w + 0.8, 0.85, d + 0.8, iron);
      // Clerestory roof monitor + twin vent stacks
      h.box(0, height + 1.75, 0, w * 0.48, 1.9, d * 0.86, rust);
      for (const sz of [-d * 0.28, d * 0.28]) {
        h.cylinder(-faceSign * w * 0.24, height + 4.4, sz, 1.45, 5.2, iron);
      }
      // Open roadside steel portal columns exposing incandescent orange glowing ingot hearth inside
      for (const sz of [-d * 0.44, -d * 0.14, d * 0.14, d * 0.44]) {
        h.box(faceSign * (w * 0.44), height * 0.5, sz, 0.72, height, 0.72, iron);
      }
      h.box(faceSign * (w * 0.44), height - 1.2, 0, 0.76, 1.6, d, rust);
      h.panel(faceX + faceSign * 0.06, height - 1.2, 0, Math.min(d - 1.2, 9.4), 1.55, signLabel, 0xffffff, faceYaw);
      // Incandescent molten steel slab roller bed glowing brightly inside the open bay!
      h.box(faceSign * 0.4, 1.4, 0, w * 0.48, 1.6, d * 0.78, iron);
      b.glow.push(
        {
          x: cx + f.rx * (-side * (w * 0.14)), y: f.y + 2.6, z: cz + f.rz * (-side * (w * 0.14)),
          yaw, sx: w * 0.34, sy: 1.15, sz: d * 0.68, color: glow(0xff6b14, 2.05),
        },
        {
          x: cx + f.rx * (-side * (w * 0.42)), y: f.y + height - 2.3, z: cz + f.rz * (-side * (w * 0.42)),
          yaw: yaw + faceYaw, sx: Math.min(d - 1.8, 10.5), sy: 0.28, sz: 0.28, color: glow(0xffa838, 1.75),
        },
      );
    } else if (kind === 'cowperStoves') {
      // Trio of tall riveted rust-red Cowper Hot-Blast Stoves + overhead bustle pipe + glowing gas flare stack!
      const stoveR = Math.min(w * 0.42, d * 0.26);
      const stoveH = height + 5.2;
      for (const sz of [-d * 0.3, 0, d * 0.3]) {
        h.cylinder(0, stoveH * 0.5, sz, stoveR * 2, stoveH, rust);
        h.cylinder(0, stoveH - 0.6, sz, stoveR * 2.15, 0.9, iron);
        h.cone(0, stoveH + 1.0, sz, stoveR * 1.9, 2.2, steel);
      }
      // Heavy overhead hot-air bustle main tying the 3 stoves together + elevated maintenance catwalk
      h.box(faceSign * (stoveR * 0.85), stoveH * 0.62, 0, 1.5, 1.6, d * 0.88, zinc);
      h.box(faceSign * (stoveR * 0.6), height * 0.48, 0, 0.5, 1.8, Math.min(d * 0.78, 9.6), iron);
      h.panel(faceSign * (stoveR * 0.6 + 0.32), height * 0.48, 0, Math.min(d * 0.74, 9.0), 1.65, signLabel, 0xffffff, faceYaw);
      // Tall bleeder flare stack tipped with a glowing HDR orange gas flame!
      const flareH = stoveH + 5.5;
      h.cylinder(-faceSign * w * 0.26, flareH * 0.5, d * 0.32, 1.15, flareH, iron);
      b.glow.push(
        {
          x: cx + f.rx * (side * w * 0.26) + f.tx * (d * 0.32), y: f.y + flareH + 1.1, z: cz + f.rz * (side * w * 0.26) + f.tz * (d * 0.32),
          yaw, sx: 1.65, sy: 2.2, sz: 1.65, color: glow(0xff6210, 2.45),
        },
        {
          x: cx + f.rx * (-side * (stoveR + 0.3)), y: f.y + stoveH * 0.62, z: cz + f.rz * (-side * (stoveR + 0.3)),
          yaw: yaw + faceYaw, sx: d * 0.65, sy: 0.26, sz: 0.26, color: glow(glowHex, 1.65),
        },
      );
    } else if (kind === 'sphericalGasHolder') {
      // Industrial Horton-Sphere pressurized gas storage cluster on radial steel pipe legs
      const count = d >= 14 ? 2 : 1;
      const rad = Math.min(w * 0.44, d * (count === 2 ? 0.23 : 0.40));
      const sphereY = rad + 3.2;
      for (let i = 0; i < count; i++) {
        const sz = count === 2 ? (i === 0 ? -d * 0.25 : d * 0.25) : 0;
        const tankCol = i % 2 === 0 ? 0x3b7a8a : 0xc98a35;
        // Stepped faceted pressure sphere silhouette (octagonal drum + tapered top/bottom crowns)
        h.cylinder(0, sphereY, sz, rad * 2.0, rad * 0.85, tankCol);
        h.cylinder(0, sphereY + rad * 0.56, sz, rad * 1.56, rad * 0.48, tankCol);
        h.cylinder(0, sphereY - rad * 0.56, sz, rad * 1.56, rad * 0.48, tankCol);
        h.cylinder(0, sphereY, sz, rad * 2.08, 0.45, gold);
        // Radial support stanchion legs
        for (const a of [0.4, 1.9, 3.5, 5.0]) {
          h.cylinder(Math.cos(a) * rad * 0.82, sphereY * 0.5, sz + Math.sin(a) * rad * 0.82, 0.55, sphereY, iron);
        }
      }
      // Illuminated safety valve status sign & crown beacons
      h.box(faceSign * (w * 0.42), 2.4, 0, 0.45, 2.2, Math.min(d * 0.72, 8.8), iron);
      h.panel(faceSign * (w * 0.42 + 0.28), 2.4, 0, Math.min(d * 0.68, 8.4), 1.85, signLabel, 0xffffff, faceYaw);
      b.glow.push({
        x: cx, y: f.y + sphereY + rad + 0.45, z: cz, yaw,
        sx: 1.1, sy: 0.55, sz: count === 2 ? d * 0.55 : 1.1, color: glow(glowHex, 1.85),
      });
    } else if (kind === 'railOreYard') {
      // Steelworks Rail Ore-Car Siding with weathered iron-ore gondola cars & yellow overhead gantry crane!
      const railSpan = d * 0.92;
      for (const rx of [-1.4, 1.4]) h.box(rx, 0.25, 0, 0.24, 0.3, railSpan, zinc);
      // Two rusted iron-ore gondola cars heaped with dark red-brown iron ore
      for (const sz of [-d * 0.24, d * 0.24]) {
        h.box(0, 1.65, sz, 3.2, 2.2, d * 0.40, rust);
        h.box(0, 2.85, sz, 2.7, 0.85, d * 0.34, oreDark);
        h.box(0, 0.55, sz, 3.0, 0.55, d * 0.36, iron);
      }
      // Yellow overhead portal magnet crane straddling the rail siding
      const craneH = height + 1.5;
      for (const sz of [-d * 0.38, d * 0.38]) {
        for (const sx of [-w * 0.40, w * 0.40]) {
          h.box(sx, craneH * 0.5, sz, 0.85, craneH, 0.85, gold);
        }
        h.box(0, craneH, sz, w * 0.92, 1.1, 1.1, gold);
      }
      h.box(0, craneH, 0, 1.6, 1.2, d * 0.84, orange);
      h.panel(faceSign * (w * 0.44 + 0.16), craneH - 0.1, 0, Math.min(d * 0.72, 9.2), 1.55, signLabel, 0xffffff, faceYaw);
      b.glow.push({
        x: cx + f.rx * (-side * (w * 0.32)), y: f.y + craneH - 1.2, z: cz + f.rz * (-side * (w * 0.32)),
        yaw: yaw + faceYaw, sx: d * 0.68, sy: 0.28, sz: 0.28, color: glow(0xffc048, 1.85),
      });
    } else {
      // 'controlTower': Cantilevered glass foundry control pulpit glowing warmly above concrete pier
      h.box(0, height * 0.42, 0, w * 0.62, height * 0.84, d * 0.66, basalt);
      // Projecting glazed control cabin perched near top
      h.box(faceSign * 0.8, height * 0.82, 0, w * 0.88, 3.4, d * 0.84, steel);
      h.box(faceSign * 1.15, height * 0.84, 0, w * 0.82, 1.85, d * 0.76, glass);
      h.box(faceSign * 0.8, height + 0.5, 0, w * 0.96, 0.55, d * 0.92, iron);
      // Twin high-pressure steam silencers on roof
      for (const sz of [-d * 0.24, d * 0.24]) h.cylinder(-faceSign * 1.4, height + 2.6, sz, 1.2, 4.2, zinc);
      h.panel(faceX + faceSign * 0.12, height * 0.42, 0, Math.min(d - 1.2, 9.4), 1.85, signLabel, 0xffffff, faceYaw);
      b.glow.push(
        {
          x: cx + f.rx * (-side * (w * 0.48)), y: f.y + height * 0.84, z: cz + f.rz * (-side * (w * 0.48)),
          yaw: yaw + faceYaw, sx: d * 0.68, sy: 1.15, sz: 0.18, color: glow(glowHex, 1.65),
        },
        {
          x: cx, y: f.y + height + 5.0, z: cz, yaw, sx: 0.75, sy: 0.55, sz: 0.75, color: glow(0xff3c18, 2.2),
        },
      );
    }
  };

  // 0. S0 Foundry Straight (outside the z = -124..-206 Furnace Hall!), S1 Quarry Climb & S2a Crusher Hairpin
  const s0 = route.edgeById('s0FoundryStraight');
  if (s0) {
    emitRoadsideStrip(h, b, { route, edge: s0, fromU: 14, toU: 112, side: -1, theme: 'industrial', low, spacing: low ? 28 : 20, seed: 71 });
    emitRoadsideStrip(h, b, { route, edge: s0, fromU: 14, toU: 112, side: 1, theme: 'industrial', low, spacing: low ? 28 : 20, seed: 72 });
    emitRoadsideStrip(h, b, { route, edge: s0, fromU: 214, toU: s0.length - 14, side: -1, theme: 'industrial', low, spacing: 22, seed: 71 });
    emitRoadsideStrip(h, b, { route, edge: s0, fromU: 214, toU: s0.length - 14, side: 1, theme: 'industrial', low, spacing: 22, seed: 72 });
  }
  for (const [edgeId, seedBase] of [
    ['s1QuarryClimb', 73],
    ['s2aCrusherHairpin', 75],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    emitRoadsideStrip(h, b, { route, edge: e, fromU: 14, toU: e.length - 14, side: -1, theme: 'industrial', low, spacing: low ? 28 : 20, seed: seedBase });
    emitRoadsideStrip(h, b, { route, edge: e, fromU: 14, toU: e.length - 14, side: 1, theme: 'industrial', low, spacing: low ? 28 : 20, seed: seedBase + 1 });
  }
  placeIndustrialLandmark('s1QuarryClimb', 58, 1, 2.6, 11.0, 16.0, 9.4, 'rollingMill', 'ROLLING_MILL_04', 0xff7b24);
  placeIndustrialLandmark('s2aCrusherHairpin', 44, 1, 2.6, 11.0, 16.0, 9.0, 'railOreYard', 'ORE CRUSHER', 0xffba38);

  // 1. S5 Pit Hairpin: keep outer side focused on close fractured basalt crags & inner side on Sump Pump station!
  const s5 = route.edgeById('s5PitHairpin');
  if (s5) {
    emitRoadsideStrip(h, b, { route, edge: s5, fromU: 8, toU: s5.length - 8, side: -1, theme: 'industrial', low, spacing: 22, seed: 81 });
    placeIndustrialLandmark('s5PitHairpin', 34, -1, 2.5, 10.0, 14.0, 8.8, 'controlTower', 'SUMP_PUMP_STATION', 0xff9428);
  }

  // 2. S2b Viaduct Climb: overhead hot-blast pipe bridges + 4 distinct steelworks cathedral halls
  const s2b = route.edgeById('s2bViaductClimb');
  if (s2b) {
    emitRoadsideStrip(h, b, { route, edge: s2b, fromU: 14, toU: s2b.length - 14, side: -1, theme: 'industrial', low, spacing: low ? 26 : 18, overheadPipes: true, seed: 83 });
    emitRoadsideStrip(h, b, { route, edge: s2b, fromU: 14, toU: s2b.length - 14, side: 1, theme: 'industrial', low, spacing: low ? 26 : 18, seed: 84 });
    placeIndustrialLandmark('s2bViaductClimb', 72, -1, 2.6, 11.0, 18.0, 9.6, 'rollingMill', 'ROLLING_MILL_04', 0xff7b24);
    placeIndustrialLandmark('s2bViaductClimb', 178, 1, 2.6, 11.0, 18.0, 9.4, 'cowperStoves', 'SINTER_BAY', 0xffaa38);
    placeIndustrialLandmark('s2bViaductClimb', 284, -1, 2.6, 10.5, 16.0, 9.0, 'controlTower', 'FOUNDRY_GATE_S2', 0x38e4ff);
    placeIndustrialLandmark('s2bViaductClimb', 362, 1, 2.6, 10.0, 16.0, 8.8, 'sphericalGasHolder', 'SAFETY_HARDHAT', 0xff6a1a);
  }

  // 3. J1 Split / J2 Rejoin + Slag Tunnel open approaches + Conveyor Jump (all previously bare/sparse!)
  for (const [edgeId, kindA, kindB, label, col] of [
    ['jSplitMain', 'controlTower', 'cowperStoves', 'SMELTER_CTRL', 0xff7b24],
    ['jSplitBranch', 'rollingMill', 'sphericalGasHolder', 'REFRACTORY_ZONE', 0xff8a3d],
    ['jRejoinMain', 'cowperStoves', 'railOreYard', 'TAP_FLOOR_01', 0xff6a1a],
    ['jRejoinBranch', 'controlTower', 'rollingMill', 'CRANE_MAX_80T', 0xffba38],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    emitRoadsideStrip(h, b, { route, edge: e, fromU: 6, toU: e.length - 6, side: -1, theme: 'industrial', low, spacing: 16, seed: 85 });
    emitRoadsideStrip(h, b, { route, edge: e, fromU: 6, toU: e.length - 6, side: 1, theme: 'industrial', low, spacing: 16, seed: 86 });
    placeIndustrialLandmark(edgeId, e.length * 0.5, 1, 2.5, 9.5, 12.5, 8.6, kindA, label, col);
    placeIndustrialLandmark(edgeId, e.length * 0.5, -1, 2.5, 9.5, 12.5, 8.6, kindB, label, col);
  }

  // Dress open approach & exit stretches of `slagTunnel` (outside the covered u = 107..297 bore!)
  const slag = route.edgeById('slagTunnel');
  if (slag) {
    const tDef = slag.definition.tunnels?.[0];
    const tunStart = tDef ? tDef.startU : 107;
    const tunEnd = tDef ? tDef.endU : 297;
    if (tunStart > 22) {
      emitRoadsideStrip(h, b, { route, edge: slag, fromU: 8, toU: tunStart - 10, side: -1, theme: 'industrial', low, spacing: 16, seed: 91 });
      emitRoadsideStrip(h, b, { route, edge: slag, fromU: 8, toU: tunStart - 10, side: 1, theme: 'industrial', low, spacing: 16, seed: 92 });
      placeIndustrialLandmark('slagTunnel', Math.round(tunStart * 0.52), 1, 2.6, 10.5, 16.0, 9.4, 'cowperStoves', 'SLAG TUNNEL', 0xff6b1c);
      placeIndustrialLandmark('slagTunnel', Math.round(tunStart * 0.62), -1, 2.6, 10.5, 16.0, 9.4, 'rollingMill', 'TAP_FLOOR_01', 0xff8a24);
    }
    if (slag.length - tunEnd > 22) {
      emitRoadsideStrip(h, b, { route, edge: slag, fromU: tunEnd + 10, toU: slag.length - 8, side: -1, theme: 'industrial', low, spacing: 16, seed: 93 });
      emitRoadsideStrip(h, b, { route, edge: slag, fromU: tunEnd + 10, toU: slag.length - 8, side: 1, theme: 'industrial', low, spacing: 16, seed: 94 });
      placeIndustrialLandmark('slagTunnel', Math.round((tunEnd + slag.length) * 0.5), 1, 2.6, 10.5, 16.0, 9.2, 'controlTower', 'SMELTER_CTRL', 0xff9a38);
      placeIndustrialLandmark('slagTunnel', Math.round((tunEnd + slag.length) * 0.5), -1, 2.6, 10.5, 16.0, 9.2, 'sphericalGasHolder', 'REFRACTORY_ZONE', 0x38e4ff);
    }
  }

  const cj = route.edgeById('conveyorJump');
  if (cj) {
    emitRoadsideStrip(h, b, { route, edge: cj, fromU: 12, toU: cj.length - 10, side: -1, theme: 'industrial', low, spacing: low ? 24 : 16, overheadPipes: true, seed: 87 });
    emitRoadsideStrip(h, b, { route, edge: cj, fromU: 12, toU: cj.length - 10, side: 1, theme: 'industrial', low, spacing: low ? 24 : 16, seed: 88 });
    placeIndustrialLandmark('conveyorJump', 84, -1, 2.6, 10.5, 16.0, 9.2, 'rollingMill', 'MOLTEN_CAUTION', 0xff6a1a);
    placeIndustrialLandmark('conveyorJump', 214, 1, 2.6, 10.5, 16.0, 9.0, 'cowperStoves', 'SLAG_CANAL_HEAT', 0xff8024);
    placeIndustrialLandmark('conveyorJump', 318, -1, 2.6, 10.0, 16.0, 8.8, 'controlTower', 'CONVEYOR_07', 0x38e4ff);
    placeIndustrialLandmark('conveyorJump', 364, 1, 2.6, 10.0, 15.0, 8.8, 'railOreYard', 'CRANE_MAX_80T', 0xffba38);
  }

  // 4. S4 Quarry Plunge (keep left pit-side wide open so the mill disappears behind the rim!) & S6 Pit Exit Return
  const s4 = route.edgeById('s4QuarryPlunge');
  if (s4) {
    emitRoadsideStrip(h, b, { route, edge: s4, fromU: 14, toU: s4.length - 14, side: 1, theme: 'industrial', low, spacing: 26, seed: 90 });
  }
  const s6 = route.edgeById('s6PitExitReturn');
  if (s6) {
    emitRoadsideStrip(h, b, { route, edge: s6, fromU: 16, toU: s6.length - 16, side: -1, theme: 'industrial', low, spacing: low ? 28 : 20, overheadPipes: true, seed: 95 });
    emitRoadsideStrip(h, b, { route, edge: s6, fromU: 16, toU: s6.length - 16, side: 1, theme: 'industrial', low, spacing: low ? 28 : 20, seed: 96 });
    placeIndustrialLandmark('s6PitExitReturn', 110, 1, 2.8, 11.5, 18.0, 9.6, 'rollingMill', 'KAZAN STEEL', 0xff6b14);
    placeIndustrialLandmark('s6PitExitReturn', 225, -1, 2.8, 11.5, 18.0, 9.6, 'cowperStoves', 'SINTER_BAY', 0xff9428);
    placeIndustrialLandmark('s6PitExitReturn', 340, 1, 2.8, 11.0, 18.0, 9.4, 'sphericalGasHolder', 'FOUNDRY_GATE_S2', 0x38e4ff);
    placeIndustrialLandmark('s6PitExitReturn', 460, -1, 2.8, 12.0, 20.0, 9.4, 'railOreYard', 'STEEL_COIL_YARD', 0xff9a38);
  }

  // 5. High-mast warm sodium dusk stadium floodlight towers (skipped inside the z=-124..-206 Furnace Hall!)
  const mastStep = low ? 48 : 30;
  for (const edgeId of ['s0FoundryStraight', 's1QuarryClimb', 's2aCrusherHairpin', 's4QuarryPlunge', 's5PitHairpin', 's6PitExitReturn'] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let u = 18; u <= e.length - 14; u += mastStep) {
      if (edgeId === 's0FoundryStraight' && u >= 116 && u <= 214) continue;
      const f = edgeFrame(e, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const mx = f.x + f.rx * side * (outer + 2.6);
        const mz = f.z + f.rz * side * (outer + 2.6);
        if (!isClearOfRouteEnvelope(route, mx, f.y + 4.0, mz, 1.1, 12.0)) continue;
        const mastH = 11.2;
        b.dark.push({ x: mx, y: f.y + mastH * 0.5, z: mz, yaw, sx: 0.34, sy: mastH, sz: 0.34 });
        b.dark.push({ x: mx - f.rx * side * 0.55, y: f.y + mastH + 0.15, z: mz - f.rz * side * 0.55, yaw, sx: 1.5, sy: 0.42, sz: 2.2 });
        b.glow.push({
          x: mx - f.rx * side * 0.9, y: f.y + mastH - 0.06, z: mz - f.rz * side * 0.9, yaw,
          sx: 0.35, sy: 0.36, sz: 1.9, color: glow(0xffdca2, 1.85),
        });
      }
    }
  }
}

/** Crew, service & staging cars parked across S0 Foundry apron, S1 Climb & S6 Return yard. */
export function kazanYardCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const crews = [redshift, apex, pixel] as const;
  const models = ['bay-muscle', 'arcade-coupe', 'kanjo-hatch', 'helios-lt', 'sirocco-gt', 'solstice-gt'] as const;
  const spots: DisplayCar[] = [
    { x: -19.5, y: 0.12, z: -174, yaw: 1.12, crew: redshift, modelId: 'bay-muscle', wing: 'gt', groupKey: 'kazan-yard' },
    { x: -19.5, y: 0.12, z: -158, yaw: 1.18, crew: apex, modelId: 'arcade-coupe', wing: 'ducktail', groupKey: 'kazan-yard' },
    { x: -19.5, y: 0.12, z: -142, yaw: 1.22, crew: pixel, modelId: 'kanjo-hatch', wing: 'gt', groupKey: 'kazan-yard' },
    { x: -19.5, y: 0.12, z: -126, yaw: 1.15, crew: redshift, modelId: 'helios-lt', wing: 'gt', groupKey: 'kazan-yard' },
    { x: -19.5, y: 0.12, z: -110, yaw: 1.20, crew: apex, modelId: 'sirocco-gt', wing: 'ducktail', groupKey: 'kazan-yard' },
  ];
  const extraAnchors: readonly [string, number, -1 | 1][] = [
    ['s0FoundryStraight', 80, 1],
    ['s0FoundryStraight', 98, 1],
    ['s0FoundryStraight', 116, 1],
    ['s1QuarryClimb', 68, 1],
    ['s1QuarryClimb', 86, 1],
    ['s6PitExitReturn', 440, -1],
    ['s6PitExitReturn', 458, -1],
    ['s6PitExitReturn', 476, -1],
    ['s6PitExitReturn', 515, 1],
    ['s6PitExitReturn', 533, 1],
  ];
  extraAnchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 6, u), 0.56, 0.56);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.4);
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, x, f.y + 0.5, z, 2.0, 5.0)) return;
    spots.push({
      x,
      y: f.y + 0.12,
      z,
      yaw: headingOf(f.tx, f.tz) + (side > 0 ? -0.38 : 0.38),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: `kazan-staging-${i % 3}`,
    });
  });
  return spots.filter(c => isClearOfRouteEnvelope(route, c.x, c.y + 0.4, c.z, 1.8, 5.0));
}

/** Foundry marshals & dusk race spectators across S0 straight, S2a Crusher & S6 Return (empty on gfx=low). */
export function kazanSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];
  for (let i = 0; i < 18; i++) {
    const x = -15.6 - (i % 2) * 1.1;
    const z = -176 + i * 4.1;
    if (!isClearOfAllEdges(route, x, z, 2.2)) continue;
    list.push({
      x,
      y: 0.16,
      z,
      yaw: Math.PI * 0.5 + ((i % 3) - 1) * 0.18,
      pose: poses[i % poses.length],
    });
  }
  const clusters: readonly [string, number, number, -1 | 1, number][] = [
    ['s0FoundryStraight', 72, 126, 1, 8],
    ['s2aCrusherHairpin', 26, 94, 1, 8],
    ['s6PitExitReturn', 436, 504, -1, 10],
  ];
  let idx = 0;
  for (const [edgeId, u0, u1, side, count] of clusters) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let k = 0; k < count; k++) {
      const u = u0 + ((u1 - u0) * k) / Math.max(1, count - 1);
      const f = edgeFrame(e, Math.min(e.length - 4, u), 0.56, 0.56);
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.2 + (k % 2) * 0.9);
      const x = f.x + f.rx * lat;
      const z = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, x, f.y + 0.5, z, 1.4, 4.0)) continue;
      list.push({
        x,
        y: f.y + 0.14,
        z,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
        pose: poses[idx++ % poses.length],
      });
    }
  }
  return list;
}
