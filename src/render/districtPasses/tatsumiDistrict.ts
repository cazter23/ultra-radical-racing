import { CREWS } from '../../car/crews';
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import type { Harbour } from '../harbourArt';
import type { CityBatches } from '../cityKit';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { edgeFrame } from '../cityPlanning';
import { glow } from '../../track/trackMesh';
import { emitRoadsideStrip, isClearOfRouteEnvelope } from '../roadsideKit';
import { BrandAllocator } from './brandRoster';
import { SceneryLots } from './sceneryLots';
import { block, elevations, placePlots, plotSeed, visitor } from './districtBuildings';
import { emitAuthoredBlock, type BuildingMassingArchetype } from './storefrontKit';
import { headingOf, isClearOfTatsumiRoads, tatsumiPaDeckAnchor } from './tatsumiCommon';

const steel=0x415365, rust=0xc84b2a, white=0xe1e4e0;

function refinery(h:Harbour,w:number,d:number,seed:number,close:boolean) {
  const radius=Math.min(w/5,d*0.34);
  const height=9+seed%11;
  // Concrete containment bund wall around tank farm apron
  h.box(0,0,0,w+2.4,0.55,d+2.4,0x757d83);
  for (const side of [-1,1]) {
    h.box(0,0.75,side*(d/2+1.0),w+2.2,1.0,0.36,0x858d94);
    h.box(side*(w/2+1.0),0.75,0,0.36,1.0,d+2.2,0x858d94);
  }
  for (const side of [-1,1]) {
    const x=side*w*0.26;
    const stripeCol = seed%2 ? rust : 0x1e7b92;
    h.cylinder(x,height/2,0,radius*2,height,white);
    h.cylinder(x,height-2,0,radius*2+0.18,1.35,stripeCol);
    h.cylinder(x,height,0,radius*2+0.44,0.44,steel);
    // Conical dome roof + top pressure relief dome + ring walkway
    h.cone(x,height+0.85,0,radius*2+0.3,1.5,0xcfd6dc);
    h.box(x,height+1.65,0,0.94,1.2,0.94,steel);
    // Vertical service ladder cage & circumferential handrail ring
    if (close) {
      h.box(x,height*0.5,radius+0.22,0.48,height,0.22,steel);
      h.cylinder(x,height*0.52,0,radius*2+0.55,0.22,0xdf9428);
      h.cylinder(x,height+0.42,0,radius*2+0.48,0.16,steel);
    }
    h.box(x,3.5,side*(d/2-0.6),w*0.46,0.5,1.3,steel);
    for (const i of [-1,1]) h.box(x+i*w*0.18,1.9,side*(d/2-0.6),0.45,3.8,0.55,steel);
  }
  h.box(0,height+1.85,0,w*0.64,0.5,1.6,0xdf9428);
  if (close) for (const i of [-1,1]) {
    h.horizontalTank(0,4,i*(d/2-0.6),0.65,w,0xc4ccd1);
    h.box(0,height/2,i*0.55,0.4,height,0.4,steel);
  }
  if (w>20 && seed%3===0) {
    const top=28+seed%18;
    h.cylinder(0,top/2,d*0.29,2.7,top,white);
    for (let y=top-10;y<top;y+=4) h.cylinder(0,y,d*0.29,2.8,2,rust);
  }
}

const SERVICE_HALL_TENANTS = [
  'WANGAN COFFEE', 'TOYOSU MARINE', 'ARIAKE MOTORS', 'SHIOBAKI DINER',
  'PORT LOGISTICS', 'KAIGAN BAKERY', 'BAYSIDE LAB', 'DAIBA PRESS',
  'SUMIDA CYCLES', 'OCEAN ROAST', 'CANAL GALLERY', 'HARBOR TAILOR',
] as const;

function serviceHall(h:Harbour,w:number,d:number,seed:number) {
  const accent=[0x118b87, 0xe4962e, 0xa84434, 0x2f5e88][seed%4];
  const wallCol=[white, 0xd8d0c2, 0xc3ccd4, 0xe2d6c4][seed%4];
  const hHall = 8.4 + (seed % 3) * 1.4;
  h.box(0,0,0,w+3,0.4,d+3,0x656870);
  h.box(0,hHall/2,0,w,hHall,d,wallCol);
  elevations(h,w,d,2.2,3.8,'LOBBY_'+SERVICE_HALL_TENANTS[seed%SERVICE_HALL_TENANTS.length]);
  elevations(h,w,d,hHall-2.2,Math.max(3.2,hHall-5.0),'FACADE_'+['office','store','brick','hotel'][seed%4]+'_wide');
  h.box(0,4.5,0,w+2.6,0.48,d+2.6,accent);
  h.box(0,hHall+0.2,0,w+0.9,0.46,d+0.9,steel);
  for (const side of [-1,1]) {
    h.box(side*w/4,hHall+1.1,0,w/5,1.6,d*0.52,0x929da4);
    for (const j of [-1,1]) h.box(side*(w/2+0.95),2,j*(d/2+0.95),0.35,4.4,0.35,steel);
  }
}

function parkingArea(h:Harbour,route:NetworkRoute,_low:boolean) {
  const pa=tatsumiPaDeckAnchor(route);
  h.at(pa.x,pa.z,pa.yaw);
  for (let i=-15;i<=15;i+=3) h.box(0.75,2.25,i,0.22,4.5,0.18,steel);
  for (const z of [-20,20]) {
    for (const s of [-1,1]) {
      h.box(0,1.25,z+s*0.75,1.1,2.3,1.35,s===1 ? rust : 0x24589b);
      h.box(-0.57,1.68,z+s*0.75,0.07,0.9,1.18,0xc5f2f4);
      h.box(-0.57,0.62,z+s*0.75,0.08,0.3,0.8,steel);
    }
  }
  // Fuel canopy at the end of the parking deck.
  h.box(-3.6,4.55,-23.5,7,0.55,5.8,white);
  h.box(-3.6,4.84,-23.5,7.1,0.3,5.9,rust);
  for (const x of [-5.7,-1.5]) {
    h.box(x,2.2,-23.5,0.34,4.4,0.34,steel);
    h.box(x,1.05,-23.5,1.15,1.95,1.3,white);
    h.box(x,1.45,-23.5,1.2,0.54,1.32,steel);
  }
  for (let z=-21;z<=21;z+=6) h.box(-4,0.12,z,5.6,0.03,0.14,white,Math.PI*0.14);
}

// Finger piers along the starting straight and return. The nearest live
// ferry lane is at x=115. Reserve the berth and its boats together.
function marina(h:Harbour,lots:SceneryLots,low:boolean) {
  for (const [i,z] of [-161,-114,-67,-22,34,82,131,184].entries()) {
    if (!lots.free(40,z,16,20)) continue;
    lots.block(23,z-20,57,z+20);
    h.at(38,z);
    h.box(0,0.34,0,32,0.9,3.2,0x956847);
    h.box(15,0.34,0,3.2,0.9,36,0x916248);
    for (const x of [-14,-7,0,7,14]) {
      for (const s of [-1,1]) {
        h.cylinder(x,0.58,s*1.37,0.53,2.55,steel);
        h.cylinder(x,1.86,s*1.37,0.57,0.21,white);
      }
    }
    for (const s of [-1,1]) {
      for (const end of [6,15]) h.box(15,0.63,end*s,3.6,2.25,0.65,steel);
      if (i%3===1) {
        // Cantilevered passenger shelter with a slatted roof and glazed windbreak.
        for (const x of [-11,0,10]) {
          h.box(x,3,s*1.15,0.21,4.5,0.26,steel);
          h.beam([x,4,s*1.15],[x,5.6,s*2.6],0.15,steel);
        }
        h.box(0,5.56,s*1.35,24,0.34,2.9,0x256f82);
        h.box(0,5.61,s*2.8,24,0.5,0.18,white);
        if (!low) for (const x of [-7,5]) visitor(h,x,0.8,s*0.64,x<0 ? rust : white);
      }
      const ferry=i%3===1 && s===1;
      const count=ferry ? 1 : i%3===2 ? 2 : 3;
      for (let k=0;k<count;k++) {
        const x=ferry ? 41 : 28+k*8;
        h.at(x,z+s*10,s<0 ? Math.PI : 0);
        const w=ferry ? 7 : 4.3, len=ferry ? 14 : 10+k;
        const accent=[0x1c5677,rust,0x207878,0xd3a447][(k+i+(s>0 ? 1 : 0))%4];
        h.box(0,0.4,0,w,1.55,len,accent);
        h.box(0,1.2,0,w+0.14,0.33,len+0.1,white);
        for (const side of [-1,1]) h.box(side*w*0.245,0.7,len/2+0.4,w*0.52,1.1,1.9,white,side*0.4);
        h.box(0,1.94,-0.6,w-0.65,1.24,len*0.65,white);
        h.box(0,2.57,-0.6,w-0.6,0.81,len*0.66,0x23445c);
        h.box(0,3.07,-0.6,w-0.24,0.24,len*0.69,white);
        if (ferry) {
          h.box(0,3.88,1,w-1,1.47,6,steel);
          h.box(0,4.75,1,w,0.35,7,accent);
          h.cylinder(0,4.6,-3,1.35,3.4,accent);
          for (let j=-4;j<=4;j+=2) h.box(0,2.6,j,w-0.47,0.92,0.15,white);
        } else if ((k+i)%3===0) {
          h.cylinder(0,7,0,0.18,13.8,steel);
          h.sail(0);
          for (const end of [-1,1]) h.beam([0,13,0],[0,1.4,end*4.8],0.07,steel);
        } else h.box(0,3.67,0,0.17,1.2,0.17,steel);
      }
      h.at(38,z);
    }
  }
}

/** Reclaimed Tokyo Bay container wharf + red-and-white STS port gantry crane silhouette. */
function containerBerth(h:Harbour,b:CityBatches,x:number,z:number,yaw:number,seed:number,low:boolean) {
  h.at(x,z,yaw);
  // Concrete marine pier caisson & heavy timber fenders
  h.box(0,-0.25,0,34,2.5,58,0x737b84);
  h.box(0,1.08,0,34.4,0.28,58.4,0x949ba2);
  for (const dz of [-22,-11,0,11,22]) {
    h.box(-17.1,0.3,dz,0.7,2.2,1.6,steel);
  }
  // Stacked ISO container blocks in Tokyo Bay maritime colours
  const palette = [0x1c6b7e, rust, 0x264872, 0xd8962e, 0x3b6e52, 0xc7ced4];
  const rows = low ? [-14, 14] : [-16, 0, 16];
  for (let ri = 0; ri < rows.length; ri++) {
    const rz = rows[ri];
    for (let col = 0; col < 3; col++) {
      const rx = 2 + col * 4.4;
      const stacks = 2 + ((seed + ri + col) % 2);
      for (let st = 0; st < stacks; st++) {
        const cHex = palette[(seed + ri * 3 + col * 2 + st) % palette.length];
        h.box(rx, 2.35 + st * 2.55, rz, 3.6, 2.45, 11.4, cHex);
      }
    }
  }
  // Iconic Red-and-White Ship-to-Shore (STS) Port Gantry Crane rising 34 m over the bay!
  const craneH = 29;
  for (const sz of [-7.5, 7.5]) {
    for (const sx of [-13.5, -3.5]) {
      h.box(sx, craneH * 0.5 + 1.0, sz, 1.15, craneH, 1.15, rust);
    }
    h.beam([-13.5, 5, sz], [-3.5, 18, sz], 0.55, white);
    h.beam([-3.5, 5, sz], [-13.5, 18, sz], 0.55, white);
    h.box(-8.5, 15.5, sz, 11.5, 1.1, 1.0, white);
  }
  // Main horizontal gantry boom cantilevering out over the water (-X) + A-frame apex
  h.box(-11.5, craneH + 0.5, 0, 34, 1.5, 17.5, rust);
  h.box(-16.5, craneH + 1.6, 0, 22, 0.9, 5.2, white);
  h.box(-8.5, craneH + 5.2, 0, 10.5, 2.4, 15.8, white);
  h.beam([-13.5, craneH + 1.2, -7.5], [-8.5, craneH + 9.5, 0], 0.65, rust);
  h.beam([-13.5, craneH + 1.2, 7.5], [-8.5, craneH + 9.5, 0], 0.65, rust);
  h.beam([-3.5, craneH + 1.2, -7.5], [-8.5, craneH + 9.5, 0], 0.65, rust);
  h.beam([-3.5, craneH + 1.2, 7.5], [-8.5, craneH + 9.5, 0], 0.65, rust);
  h.beam([-8.5, craneH + 9.5, 0], [-27.5, craneH + 1.2, 0], 0.32, steel);
  // Operator trolley cab + aviation crown beacon
  h.box(-18, craneH - 1.2, 0, 3.6, 2.4, 3.4, 0xf2b940);
  b.glow.push({
    x: x - Math.cos(yaw) * 8.5,
    y: craneH + 10.4,
    z: z + Math.sin(yaw) * 8.5,
    yaw,
    sx: 1.3,
    sy: 0.9,
    sz: 1.3,
    color: glow(0xff422e, 2.2),
  });
}

// Reclaimed piers sit beyond the bend or inside the viaduct loop. Leave both
// moving vessels a continuous channel and preserve long views over the bay.
function bay(h:Harbour,b:CityBatches,lots:SceneryLots,low:boolean) {
  lots.block(103,-175,127,390);
  lots.block(323,-600,357,465);
  for (const [x0,z0,x1,z1] of [[380,-680,545,380],[40,-665,370,-535],[60,-416,208,-288]]) {
    placePlots(lots,[x0,z0,x1,z1],[[36,32,43,39,480]],(x,z,w,d,dist,seed)=>{
      if (dist<30 || seed%9===0) return false;
      h.at(x,z);
      h.box(0,-1,0,w+4,2.2,d+4,0x666d77);
      if (x<300 && z>-500) {
        if (seed%2) refinery(h,w-4,d-4,seed,false);
        else serviceHall(h,w-4,d-4,seed);
      } else if (seed%5===1) refinery(h,w-5,d-5,seed,false);
      else {
        const height=dist<210 ? 22+seed%38 : 34+seed%64;
        block(h,w-6-seed%8,d-6-seed%7,height,seed,false);
      }
      return true;
    });
  }
  // Mid-bay container wharves with STS port cranes filling open bay water pockets around the viaduct
  const berths: readonly [number, number, number, number][] = [
    [262, -458, 0, 11],
    [262, -372, 0, 23],
    [252, -118, Math.PI, 37],
    [252, 8, Math.PI, 49],
    [72, -356, Math.PI * 0.5, 61],
    [164, -225, 0, 73],
    [248, -245, Math.PI, 89],
  ];
  for (const [bx, bz, byaw, bseed] of berths) {
    if (!lots.free(bx, bz, 20, 31)) continue;
    lots.block(bx - 20, bz - 31, bx + 20, bz + 31);
    containerBerth(h, b, bx, bz, byaw, bseed, low);
  }
  // Closer Tokyo Bay reclaimed piers, waterfront halls, docked workboats & compact container quays
  // framing BOTH flanks of the S1 Rainbow Viaduct bay loop while keeping the two live ferry lanes open!
  placePlots(
    lots,
    [28, -530, 315, -240],
    [[24, 20, 29, 25, 220], [14, 12, 19, 17, 130]],
    (x, z, w, d, dist, seed) => {
      if (dist < 18) return false;
      h.at(x, z, seed % 2 === 0 ? 0 : Math.PI);
      if (w >= 20) {
        // Reclaimed pier island caisson with stone coping
        h.box(0, -0.5, 0, w + 3.4, 2.2, d + 3.4, 0x6c747e);
        h.box(0, 0.72, 0, w + 3.8, 0.28, d + 3.8, 0x959ca3);
        const mod = seed % 4;
        if (mod === 0) {
          serviceHall(h, w - 3, d - 3, seed);
        } else if (mod === 1) {
          // Compact active container quay with stacked colourful ISO boxes & small red pier crane
          const cols = [0x1c6b7e, rust, 0x264872, 0xd8962e, 0x3b6e52];
          for (let ci = -1; ci <= 1; ci++) {
            for (let st = 0; st < 2 + ((seed + ci + 2) % 2); st++) {
              h.box(ci * 5.2, 2.0 + st * 2.5, 0, 3.8, 2.4, d * 0.72, cols[(seed + ci + st + 4) % cols.length]);
            }
          }
          h.box(-w * 0.36, 9.0, -d * 0.34, 1.4, 16.0, 1.4, rust);
          h.beam([-w * 0.36, 16.5, -d * 0.34], [w * 0.38, 19.5, d * 0.2], 0.75, white);
          b.glow.push({ x, y: 17.5, z, yaw: 0, sx: 1.0, sy: 0.7, sz: 1.0, color: glow(0xff6b35, 1.8) });
        } else if (mod === 2) {
          refinery(h, w - 4, d - 4, seed, false);
        } else {
          block(h, w - 4, d - 4, 14 + (seed % 22), seed, false);
        }
      } else {
        // Moored harbour tugboat / pilot cutter floating right on the deep-blue bay water!
        const hullCol = [0x1b3c58, rust, 0x206868, 0x32465a][seed % 4];
        const len = Math.min(d + 2, 14);
        const bw = Math.min(w * 0.48, 5.4);
        h.box(0, 0.35, 0, bw, 1.4, len, hullCol);
        h.box(0, 1.15, 0, bw + 0.16, 0.28, len + 0.15, white);
        h.box(0, 2.1, -len * 0.14, bw * 0.78, 1.6, len * 0.42, white);
        h.box(0, 2.55, -len * 0.14, bw * 0.82, 0.65, len * 0.44, 0x1d3f58);
        h.cylinder(0, 3.8, -len * 0.26, 0.9, 2.4, seed % 2 === 0 ? rust : 0xd8962e);
        if (!low) {
          h.cylinder(0, 4.6, len * 0.18, 0.16, 5.2, steel);
          b.glow.push({ x, y: 6.8, z, yaw: 0, sx: 0.45, sy: 0.45, sz: 0.45, color: glow(0xffd275, 1.8) });
        }
      }
      return true;
    },
  );
  // Entrance light on the outside of the viaduct turn, west of the barge lane.
  for (const [x,z] of [[289,-287],[215,-190]]) {
    if (!lots.free(x,z,12,20)) continue;
    h.at(x,z);
    h.box(0,0,0,22,2.4,38,0x737d89);
    h.box(0,4,7,15,6,13,white);
    h.box(0,7.1,7,16,0.6,14,steel);
    h.cylinder(0,10,-6,7,20,white);
    for (const y of [6,14]) h.cylinder(0,y,-6,7.1,3.5,rust);
    h.cylinder(0,20,-6,9.5,0.8,steel);
    h.cylinder(0,22,-6,5.8,3.6,0xc78d46);
    h.cylinder(0,24,-6,7,0.75,rust);
    b.glow.push({x,y:22,z:z-6,yaw:0,sx:6,sy:1,sz:6,color:glow(0xffc85d,2)});
    lots.block(x-12,z-20,x+12,z+20);
  }
  // Sail repair sheds and boat lifts across the channel.
  for (const [i,z] of [-143,-44,43,165,259,350].entries()) {
    if (!lots.free(156,z,24,31)) continue;
    lots.block(132,z-31,180,z+31);
    h.at(156,z);
    h.box(0,-0.6,0,46,3,60,0x737980);
    if (i%3===1) {
      h.at(156,z,0,0.9);
      serviceHall(h,33,42,i);
      for (const end of [-1,1]) {
        h.box(-19,3,end*15,1,6,1,steel);
        h.box(-19,6,end*15,5,0.46,5,0x1a6e86);
      }
      continue;
    }
    if (i%3===2) {
      h.at(156,z,0,0.9);
      refinery(h,34,34,i, !low);
      h.box(0,3,-23,36,6,9,0x637485);
      for (const x of [-12,0,12]) h.box(x,7,-23,4,3,6,white);
      continue;
    }
    for (const side of [-1,1]) {
      h.box(-22.8,0.25,side*21,1.6,3.8,3,steel);
      h.box(0,4,side*13,18,8,18,white);
      h.beam([-10,8,side*13],[0,12,side*13],0.58,0x27596e,19);
      h.beam([0,12,side*13],[10,8,side*13],0.58,0x27596e,19);
      for (let k=0;k<4;k++) h.box(0,8.5+k,side*13,16-k*4,1,18,white);
      h.box(-9,4,side*13,0.5,6.8,14,steel);
      h.box(-16,10,side*22,2,20,2,rust);
      h.beam([-16,6,side*22],[-9,18,side*22],1,rust);
    }
    h.box(-16,20,0,3,2,49,rust);
    h.box(-16,18,i%2 ? -8 : 8,4,3,5,0xf8b940);
  }
  // Low breakwaters, mooring dolphins and paired channel markers.
  for (let z=-540;z<420;z+=36) for (const x of [81,194,298]) {
    if (!lots.free(x,z,5,13)) continue;
    h.at(x,z);
    lots.block(x-4,z-12,x+4,z+12);
    const pier=plotSeed(x,z)%3===0;
    if (pier) {
      h.box(0,0,0,7,2.4,24,0x737f87);
      for (const s of [-1,1]) for (const j of [-8,0,8]) h.box(s*3.45,0.4,j,0.7,2.5,1.5,steel);
    }
    const top=pier ? 10 : 5;
    h.cylinder(0,0.36,0,4,1.8,steel);
    h.cylinder(0,top/2,0,1.55,top,x===81 ? rust : 0x00887e);
    h.cylinder(0,top-1.7,0,1.62,1.1,white);
    h.cylinder(0,top,0,2.2,0.35,steel);
    b.glow.push({x,y:top+0.5,z,yaw:0,sx:0.8,sy:0.8,sz:0.8,color:glow(x===81 ? 0xff492e : 0x59ffca,2)});
  }
  for (const [x,z] of [[216,32],[268,204],[54,320],[264,-90],[270,-504],[151,101],[155,-99],[235,280]]) {
    if (!lots.free(x,z,9,32)) continue;
    h.at(x,z);
    h.box(0,0.65,0,13,2.6,58,0x23394b);
    h.box(0,2,0,13.2,0.48,57,rust);
    h.box(0,4,-19,11,5,12,white);
    h.box(0,6,-19,11.2,1.2,12.2,steel);
    h.cylinder(0,8,-22,2,6,rust);
    for (let j=-8;j<=22;j+=10) h.box(0,3.6,j,10,3,9,0xb6c0c6);
  }
}

export function emitTatsumiDistrict(
  h: Harbour,
  b: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
  hDistrict: Harbour = h,
) {
  parkingArea(h, route, low);
  const lots = new SceneryLots(route, h, plan);
  marina(h, lots, low);
  bay(h, b, lots, low);

  // Shuto-style overhead expressway gantries & acoustic barriers along the 744 m Rainbow Viaduct & Bay Hop
  const s1 = route.edgeById('s1RainbowViaduct');
  if (s1) {
    emitRoadsideStrip(h, b, {
      route, edge: s1, fromU: 40, toU: s1.length - 75, side: -1,
      theme: 'expressway', low, acousticWall: true, overheadGantries: true, spacing: low ? 52 : 34, seed: 61,
    });
    emitRoadsideStrip(h, b, {
      route, edge: s1, fromU: 60, toU: s1.length - 85, side: 1,
      theme: 'expressway', low, spacing: low ? 54 : 36, seed: 62,
    });
  }
  const s2 = route.edgeById('s2BayHop');
  if (s2) {
    emitRoadsideStrip(h, b, {
      route, edge: s2, fromU: 30, toU: s2.length - 30, side: -1,
      theme: 'expressway', low, acousticWall: true, spacing: low ? 48 : 32, seed: 63,
    });
  }

  // Three distinct Tokyo Bay neighborhoods (Ariake Waterfront Commercial, Toyosu Marine Warehouses,
  // Tatsumi PA & Refinery Zone) using orientation-aware multi-tenant architecture — zero 4-door cloning!
  const allocator = new BrandAllocator();
  const ariakeArch: readonly BuildingMassingArchetype[] = ['glassAtrium', 'steppedSetback', 'chamferCorner', 'lCornerBlock', 'pencilTower', 'residentialFlats'];
  const toyosuArch: readonly BuildingMassingArchetype[] = ['brickWarehouse', 'cantileverBrutalist', 'steppedSetback', 'lCornerBlock'];

  placePlots(lots, [-960, -600, -1, 472], [[30, 24, 42, 35, 205], [16, 12, 23, 20, 100], [9, 8, 11, 11, 48]], (x, z, w, d, dist, seed, frontMask) => {
    const close = !low && dist < 74;
    if (z < 10 && x < -92 && x > -525 && z > -260 && seed % 4 !== 0) {
      h.at(x, z);
      refinery(h, w, d, seed, close);
      return true;
    }
    if (z > 140 && x < -175 && x > -510 && dist < 59 && seed % 3 === 1) {
      h.at(x, z);
      serviceHall(h, w, d, seed);
      return true;
    }
    let height = dist > 105 ? 27 + (seed % 48) : 12 + (seed % 19);
    for (const cap of route.definition.tatsumiArea!.heightCaps) {
      if (x + w / 2 >= cap.minX && x - w / 2 <= cap.maxX && z + d / 2 >= cap.minZ && z - d / 2 <= cap.maxZ) {
        height = Math.min(height, cap.maxH - 2);
      }
    }
    const isToyosu = z < -180 || x < -525;
    const isAriake = z > 60;
    const archetype = isToyosu
      ? toyosuArch[seed % toyosuArch.length]
      : isAriake
        ? ariakeArch[seed % ariakeArch.length]
        : (['steppedSetback', 'cantileverBrutalist', 'chamferCorner', 'residentialFlats'] as const)[seed % 4];
    emitAuthoredBlock(hDistrict, {
      x,
      z,
      w,
      d,
      height,
      seed,
      detailed: close,
      pool: 'wangan',
      allocator,
      frontMask,
      archetype,
    });
    return true;
  });
}

/** Iconic Tatsumi PA golden-hour JDM car meet + bayside promenade parked cars (16+ vehicles). */
export function tatsumiPaCars(route: NetworkRoute): DisplayCar[] {
  const pa = tatsumiPaDeckAnchor(route);
  const [apex, redshift, pixel] = CREWS;
  const models = ['shinkai-rs', 'breaker-gt', 'kanjo-r', 'solstice-lm', 'velox-gt', 'apex-v8'] as const;
  const crews = [apex, redshift, pixel] as const;
  const cars: DisplayCar[] = [];
  const cs = Math.cos(pa.yaw);
  const sn = Math.sin(pa.yaw);

  // Double-row JDM meet parked across Tatsumi PA deck bays (up to 12 cars)
  for (let i = 0; i < 8; i++) {
    const lz = -21 + i * 5.8;
    const lx = -4.2;
    const wx = pa.x + lx * cs + lz * sn;
    const wz = pa.z - lx * sn + lz * cs;
    if (!isClearOfTatsumiRoads(route, wx, 0.2, wz, 2.2)) continue;
    cars.push({
      x: wx,
      y: 0.14,
      z: wz,
      yaw: pa.yaw + Math.PI * 0.5 + 0.35,
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: 'tatsumi-pa',
    });
  }
  for (let i = 0; i < 4; i++) {
    const lz = -14 + i * 8.5;
    const lx = -10.8;
    const wx = pa.x + lx * cs + lz * sn;
    const wz = pa.z - lx * sn + lz * cs;
    if (!isClearOfTatsumiRoads(route, wx, 0.2, wz, 2.2)) continue;
    cars.push({
      x: wx,
      y: 0.14,
      z: wz,
      yaw: pa.yaw + Math.PI * 0.5 - 0.28,
      crew: crews[(i + 1) % crews.length],
      modelId: models[(i + 2) % models.length],
      wing: 'gt',
      groupKey: 'tatsumi-pa-outer',
    });
  }

  // Waterfront street-meet cars lining S0 Bay Straight & S6 Wangan Return west promenade aprons
  const promenadeAnchors: readonly [string, number, -1 | 1][] = [
    ['s0BayStraight', 64, -1],
    ['s0BayStraight', 82, -1],
    ['s0BayStraight', 100, -1],
    ['s0BayStraight', 118, -1],
    ['s6WanganReturn', 110, -1],
    ['s6WanganReturn', 128, -1],
    ['s6WanganReturn', 260, -1],
    ['s6WanganReturn', 278, -1],
  ];
  promenadeAnchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 8, u), 0.56, 0.56);
    if (f.y > 1.0) return;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.4);
    const wx = f.x + f.rx * lat;
    const wz = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, wx, 0.4, wz, 2.0, 5.0)) return;
    cars.push({
      x: wx,
      y: 0.12,
      z: wz,
      yaw: headingOf(f.tx, f.tz) + 0.35,
      crew: crews[(i + 2) % crews.length],
      modelId: models[(i + 1) % models.length],
      wing: i % 2 === 0 ? 'gt' : 'ducktail',
      groupKey: `tatsumi-bay-${i % 2}`,
    });
  });

  return cars;
}

/** Spectators gathered along the Tatsumi PA car meet & S0/S6 bayside promenade (empty on gfx=low). */
export function tatsumiSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const pa = tatsumiPaDeckAnchor(route);
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];
  const cs = Math.cos(pa.yaw);
  const sn = Math.sin(pa.yaw);
  for (let i = 0; i < 24; i++) {
    const lz = -22 + i * 1.95;
    const lx = -1.2 - (i % 3) * 0.85;
    const wx = pa.x + lx * cs + lz * sn;
    const wz = pa.z - lx * sn + lz * cs;
    if (!isClearOfTatsumiRoads(route, wx, 0.2, wz, 1.8)) continue;
    list.push({
      x: wx,
      y: 0.16,
      z: wz,
      yaw: pa.yaw - Math.PI * 0.5 + ((i % 3) - 1) * 0.22,
      pose: poses[i % poses.length],
    });
  }
  const bayClusters: readonly [string, number, number, -1 | 1, number][] = [
    ['s0BayStraight', 56, 134, -1, 14],
    ['s6WanganReturn', 98, 162, -1, 10],
    ['s6WanganReturn', 248, 302, -1, 10],
  ];
  let idx = 0;
  for (const [edgeId, u0, u1, side, count] of bayClusters) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let k = 0; k < count; k++) {
      const u = u0 + ((u1 - u0) * k) / Math.max(1, count - 1);
      const f = edgeFrame(e, Math.min(e.length - 4, u), 0.56, 0.56);
      if (f.y > 1.0) continue;
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.2 + (k % 2) * 0.9);
      const wx = f.x + f.rx * lat;
      const wz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, wx, 0.4, wz, 1.4, 4.0)) continue;
      list.push({
        x: wx,
        y: 0.14,
        z: wz,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
        pose: poses[idx++ % poses.length],
      });
    }
  }
  return list;
}
