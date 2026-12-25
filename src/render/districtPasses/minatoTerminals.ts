import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import type { Harbour } from '../harbourArt';
import { CARGO_TILES } from './minatoFreight';
import { SceneryLots } from './sceneryLots';
import { CARGO_COLORS, MINATO_PALETTE as P, minatoHash, minatoWaterClearance } from './minatoCommon';

function depot(h: Harbour, height: number, stripe: number, detailed: boolean) {
  h.box(0,0,0,34,0.42,26,P.concreteWet);
  h.box(0,height/2,0,29,height,18,P.galvanized);
  h.box(0,height-2,0,29.3,2.2,18.3,stripe);
  h.box(0,height,0,29.6,0.5,18.6,P.steelMid);
  for (const x of [-10,0,10]) {
    h.box(x,height+0.8,0,4,1.5,15,P.steelLight);
    h.box(x,height+1.45,0,3.6,0.35,14,P.glassDark);
  }
  for (const side of [-1,1]) {
    h.box(0,6.3,side*10,29,0.5,3,P.steelDark);
    h.box(14.55*side,height-2,0,0.25,1.4,16,P.glassDark);
    for (const x of [-10,-5,0,5,10]) {
      h.box(x,3,side*9.1,4,5.6,0.3,P.steelMid);
      if (!detailed) continue;
      h.box(x,3.5,side*9.3,3.8,0.74,0.14,P.glassDark);
      h.box(x,0.24,side*11,0.14,0.1,3,P.safetyYellow);
    }
  }
}

function siloBank(h: Harbour, height: number, stripe: number) {
  // Concrete containment bund wall around tank farm apron
  h.box(0,0,0,33,0.6,25,P.concreteDark);
  for (const side of [-1,1]) {
    h.box(0,0.85,side*12.2,33,1.1,0.4,P.concreteMid);
    h.box(side*16.2,0.85,0,0.4,1.1,25,P.concreteMid);
  }
  for (const x of [-10,0,10]) for (const z of [-5,5]) {
    h.cylinder(x,height/2,z,9.4,height,P.concreteBright);
    h.cylinder(x,height-3,z,9.52,2,stripe);
    h.cylinder(x,height,z,9.7,0.55,P.steelMid);
    // Conical roof cap, pressure dome, catwalk ring & vertical ladder spine
    h.cone(x,height+0.95,z,9.4,1.6,P.galvanized);
    h.box(x,height+1.7,z,1.1,1.3,1.1,P.steelDark);
    h.cylinder(x,height*0.56,z,9.85,0.22,P.safetyYellow);
    h.box(x,height*0.5,z+(z<0?-4.85:4.85),0.5,height,0.24,P.steelDark);
  }
  for (const z of [-5,5]) h.box(0,height+2.2,z,25,1.2,2.1,P.concreteDark);
  h.box(0,height+2.2,0,2.4,1.5,12,P.craneOrange);
}

function transferCrane(h: Harbour, detailed: boolean) {
  h.box(0,0,0,34,0.5,26,P.concreteDark);
  for (const side of [-1,1]) {
    const x=side*14;
    h.box(x,0.6,0,1,0.8,26,P.steelDark);
    for (const z of [-8,8]) {
      h.box(x,2,z,2.8,2.4,6,P.safetyYellow);
      h.beam([x,3,z],[x,23,z/3],1.6,P.craneRed);
      if (side===1) h.box(0,24,z/3,33,2.6,2,P.craneOrange);
      if (side===1 && detailed) h.box(0,25.6,z/3,33,0.3,2.4,P.safetyYellow);
    }
    h.box(x,11,0,1,1,12,P.craneRed);
  }
  h.box(6,22,0,6,2,9,P.steelMid);
  h.box(6,20,3,4,2.6,3,P.glassDark);
  for (const x of [2,10]) h.box(x,17,0,0.18,9,0.18,P.steelDark);
  h.box(6,12.5,0,12,1,3,P.safetyYellow);
  for (const z of [-8,-4,0,4,8]) for (let i=0;i<3;i++)
    h.box(-5,1.56+2.68*i,z,12.2,2.6,2.48,CARGO_COLORS[(z+8+i)%CARGO_COLORS.length]);
}

// Local X runs along the 14 m plots. Narrow strips have only 4 m of depth.
function cargoRack(h: Harbour, seed: number, narrow: boolean, detailed: boolean, cold: boolean) {
  const rows = narrow ? 1 : 4;
  h.box(0,0,0,14,0.4,rows*2.8+1,P.railBallast);
  for (let i=0;i<rows;i++) {
    const z = (i-(rows-1)/2)*2.8;
    const levels = 2+(seed+i)%3;
    for (let j=0;j<levels;j++) {
      const y = 1.5+j*2.62;
      const tone = (seed + (i===2 || j===3 ? 1 : 0))%4;
      const outside = i===0 || i===rows-1;
      if (j===levels-1 && outside && seed%5===1) {
        // A pair of framed 20-foot tank containers.
        for (const x of [-3.05,3.05]) {
          h.horizontalTank(x,y,z,2.24,5.8,P.shipWhite);
          for (const side of [-1,1]) {
            h.box(x,y-1.18,z+side*1.1,6,0.24,0.22,P.cargoCobalt);
            h.box(x,y+1.18,z+side*1.1,6,0.24,0.22,P.cargoCobalt);
            for (const end of [-1,1]) h.box(x+end*2.9,y,z+side*1.1,0.2,2.4,0.2,P.cargoCobalt);
          }
        }
        continue;
      }
      if (j===levels-1 && outside && seed%5===2) {
        h.box(0,y-1,z,12.2,0.6,2.48,P.cargoRust);
        for (const side of [-1,1]) {
          h.box(0,y-0.4,z+side*1.16,12.2,1,0.16,P.cargoRust);
          h.box(side*6,y-0.4,z,0.2,1,2.3,P.cargoRust);
          h.horizontalTank(0,y-0.15,z+side*0.54,1.08,11.5,P.steelMid);
        }
        continue;
      }
      const split = !cold && (seed+j)%4===0;
      if (split) {
        for (const sign of [-1,1]) h.box(sign*3.08,y,z,5.98,2.6,2.48,sign<0 ? P.cargoCream : CARGO_COLORS[tone]);
      } else h.box(0,y,z,12.2,2.6,2.48,cold ? P.shipWhite : CARGO_COLORS[tone]);
      for (const sign of [-1,1]) {
        if (cold) {
          h.box(sign*6.18,y,z,0.2,2,1.8,P.steelMid);
          if (detailed) for (const dy of [-0.55,0,0.55]) h.box(sign*6.32,y+dy,z,0.1,0.18,1.6,P.galvanized);
        } else if (detailed) {
          for (const dz of [-0.7,0.7]) h.box(sign*6.13,y,z+dz,0.09,2.54,0.1,P.steelLight);
        }
        if (i!==(sign<0 ? 0 : rows-1)) continue;
        if (cold) h.box(0,y-0.5,z+sign*1.25,12,0.44,0.04,P.cargoTeal);
        else if (!split) h.panel(0,y,z+sign*1.27,12,2.53,CARGO_TILES[tone],0xffffff,sign<0 ? Math.PI : 0);
      }
    }
  }
}

function pumpingStation(h: Harbour, narrow: boolean, seed: number) {
  const diameter=narrow ? 3 : 5.6;
  h.box(0,0,0,14,0.6,narrow ? 4 : 12,P.concreteDark);
  for (const x of [-4,4]) {
    const height=6+(seed+(x>0 ? 1 : 0))%4;
    h.cylinder(x,height/2,0,diameter,height,P.shipWhite);
    h.cylinder(x,height-1.4,0,diameter+0.08,0.8,P.craneRed);
    h.cylinder(x,height,0,diameter+0.2,0.32,P.steelMid);
    h.box(x,height+0.5,0,0.8,0.8,0.8,P.steelDark);
  }
  for (const s of [-1,1]) {
    const z=s*(narrow ? 1.64 : 3.5);
    h.horizontalTank(0,4.6,z,0.46,13,P.safetyYellow);
    for (const x of [-6,0,6]) h.box(x,2.3,z,0.36,4.5,0.36,P.steelMid);
    if (!narrow) h.box(0,1.1,s*4.6,7,2,1.6,P.cargoTeal);
  }
}

// A parked tractor and short trailer, or a counterweighted container handler.
// The lift boom stays inside the lot even when viewed from the upper flyover.
function yardVehicle(h: Harbour, handler: boolean, detailed: boolean, stripe: number) {
  const paint=handler ? P.safetyYellow : stripe;
  h.box(0,0,0,14,0.36,4,P.apronGrey);
  h.box(0,1.24,0,12,0.52,2.44,P.steelDark);
  for (const sign of [-1,1]) {
    h.box(0,0.2,sign*1.74,13,0.04,0.12,P.shipWhite);
    for (const axle of [-4.8,-3.4,2.2,4.9]) {
      const z=sign*1.15;
      for (let i=0;i<(detailed ? 4 : 2);i++) {
        const a=i*Math.PI/(detailed ? 4 : 2);
        const dx=0.51*Math.cos(a), dy=0.51*Math.sin(a);
        h.beam([axle-dx,0.8-dy,z],[axle+dx,0.8+dy,z],0.48,0x202329,0.46);
      }
      if (detailed) h.box(axle,0.8,sign*1.39,0.46,0.46,0.08,P.steelLight);
    }
  }
  const cab=handler ? 1 : 4.65;
  h.box(cab,2,0,2.76,1.5,2.6,paint);
  h.box(cab,3.1,0,2.58,1.1,2.52,P.vtsGlass);
  h.box(cab,3.77,0,2.8,0.25,2.65,paint);
  for (const sign of [-1,1]) h.box(cab+1.24,3.12,sign*1.23,0.15,1.2,0.15,paint);
  if (handler) {
    h.box(-3.2,2.05,0,5.4,1.6,2.8,paint);
    h.beam([-4.8,2.6,0],[5.6,8.4,0],0.9,P.craneOrange,0.9);
    h.beam([3,1.5,0],[2.6,6.6,0],0.46,P.galvanized);
    h.box(5.52,7.65,0,0.65,1.6,0.65,P.steelMid);
    h.box(5.52,6.95,0,2,0.54,3.5,P.steelDark);
  } else {
    h.box(-1.5,2.94,0,9,2.86,2.56,P.shipWhite);
    h.box(-1.5,1.9,0,9.1,0.45,2.62,paint);
    h.box(6.06,1.9,0,0.14,0.72,1.9,P.steelDark);
    for (const side of [-1,1]) h.box(6.1,1.55,side,0.12,0.3,0.38,P.warmLit);
  }
}

function serviceBuilding(h: Harbour, narrow: boolean, office: boolean, seed: number, detailed: boolean) {
  const depth=narrow ? 3 : 9;
  const height=office ? 10+3*(seed%3) : 7;
  const stripe=office ? P.cargoCobalt : P.craneOrange;
  h.box(0,0,0,14,0.4,narrow ? 4 : 12,P.concreteMid);
  h.box(0,height/2,0,12,height,depth,office ? P.concreteBright : P.galvanized);
  h.box(0,height-0.5,0,12.3,0.8,depth+0.2,stripe);
  h.box(0,height,0,12.6,0.3,depth+0.5,P.steelDark);
  if (office) {
    for (let y=4.7;y<height-1;y+=3) h.box(0,y,0,12.16,1.84,depth+0.16,P.vtsGlass);
    h.box(-2,height+0.9,0,4,1.6,2,P.steelLight);
    for (const x of [-5,-2,2,5]) h.box(x,height/2,0,0.24,height,depth+0.38,P.concreteLight);
  } else {
    for (const x of [-3,3]) {
      h.beam([x-3,height,0],[x+2.8,height+2,0],0.3,P.steelMid,depth);
      h.box(x+2.7,height+1,0,0.2,2,depth,P.vtsGlass);
      for (const sign of [-1,1]) h.box(x+1.3,height+0.55,sign*(depth/2-0.1),2.6,1,0.2,P.steelLight);
    }
  }
  for (const sign of [-1,1]) {
    const z=sign*depth/2;
    h.box(0,office ? 3 : 5.5,z+sign*0.25,12,0.26,narrow ? 0.48 : 2.35,P.steelMid);
    if (office) h.box(0,1.5,z,3.4,2.8,0.3,P.glassDark);
    else for (const x of [-3,3]) {
      h.panel(x,2.7,z+sign*0.05,4.8,4.9,'SHUTTER_PORT',0xffffff,sign<0 ? Math.PI : 0);
      if (detailed) h.box(x-2.5,1.2,z+sign*0.2,0.22,2,0.22,P.safetyYellow);
    }
  }
}

// Keep the quay canyon. Cluster fuel at the terminal, offices around customs,
// workshops at the drydock and refrigerated freight on the north berth.
export function terminalUse(x:number,z:number,seed:number) {
  if (z>345 && x>=-160 && x<245) return 'cargo';
  if (seed%10<4) return z < -205 ? 'cold' : 'cargo';
  if (x>155 && z>205) return 'fuel';
  if (x<0 && z>200) return seed%3 ? 'workshop' : 'fuel';
  if (z<0 && z>=-205 && Math.abs(x)<100) return seed%3 ? 'office' : 'workshop';
  return (['workshop','office','fuel','workshop'] as const)[seed%4];
}

export function emitMinatoTerminals(h: Harbour, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan) {
  const lots = new SceneryLots(route,h,plan);
  lots.block(98,-158,120,179);
  lots.block(98,172,140,218);
  lots.block(244,330,345,362);
  // A second working shoreline beyond the shipping lanes. Keep the tug's route open.
  for (const [x,z,yaw] of [[340,-70,0],[385,106,0],[245,505,Math.PI/2],[-218,500,Math.PI/2]]) {
    const w = yaw ? 83 : 32, d = yaw ? 32 : 83;
    if (!lots.free(x,z,w,d)) continue;
    h.at(x,z,yaw);
    h.box(0,-2,0,62,5,164,P.concreteWet);
    for (const side of [-1,1]) {
      h.box(side*30,0.8,0,1,0.7,164,P.concreteLight);
      for (let i=-75;i<=75;i+=10) h.box(side*31,-1,i,1.2,4,2,P.steelDark);
    }
    for (let i=-2;i<=2;i++) {
      h.at(x+Math.sin(yaw)*i*31,z+Math.cos(yaw)*i*31,yaw);
      if (i===1 || i===2) siloBank(h,21+i*5,P.cargoRust);
      else depot(h,14+i*2,P.cargoCobalt,false);
    }
    h.at(x,z,yaw);
    for (const i of [-1,1]) {
      h.cylinder(23,22,i*43,3,46,P.concreteBright);
      for (const y of [34,40,45]) h.cylinder(23,y,i*43,3.1,2,P.craneRed);
    }
    lots.block(x-w,z-d,x+w,z+d);
  }

  // Leave lanes between rows, then fit service plots into the irregular ramp islands.
  for (const [w,d,stepX,stepZ,range] of [[17,13,42,34,245],[7,6,18,16,125],[7,2,8,6,60]]) {
    for (let z=-436;z<=425;z+=stepZ) for (let x=-390;x<395;x+=stepX) {
      if (!lots.free(x,z,w+1,d+1)) continue;
      const dist = lots.distance(x,z);
      if (dist>range || minatoWaterClearance(route,x,z)<Math.hypot(w,d)+1) continue;
      const seed = Math.floor(minatoHash(x,z,7)*1000);
      const stripe = [P.craneOrange,P.cargoCobalt,P.cargoTeal][seed%3];
      h.at(x,z);
      if (w===17) {
        if (dist<110 && seed%4===0) transferCrane(h,!low);
        else if (dist>72 && seed%5===0) siloBank(h,16+seed%12,stripe);
        else depot(h,10+seed%7,stripe,!low && dist<90);
      } else {
        const use=terminalUse(x,z,seed);
        const narrow=d===2, detailed=!low && dist<65;
        if (narrow && (use==='office' || (use==='workshop' && seed%2===0)))
          yardVehicle(h,use==='workshop',detailed,stripe);
        else if (use==='fuel') pumpingStation(h,narrow,seed);
        else if (use==='office' || use==='workshop') serviceBuilding(h,narrow,use==='office',seed,detailed);
        else cargoRack(h,seed,narrow,detailed,use==='cold');
      }
      lots.block(x-w,z-d,x+w,z+d);
    }
  }
}
