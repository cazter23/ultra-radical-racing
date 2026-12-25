import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import type { Harbour } from '../harbourArt';
import type { CityBatches } from '../cityKit';
import { BrandAllocator } from './brandRoster';
import { SceneryLots } from './sceneryLots';
import { elevations, placePlots, visitor } from './districtBuildings';
import { emitAuthoredBlock } from './storefrontKit';

const timber=0x593933, tile=0x344150, ivory=0xf3e0bc;
const shades=[0xb54132,0x207d78,0x354672,0xb27a32];

// The existing street-front kit uses local X for depth. Keep all displays
// within its awning and use the same frontage on each approach to the market.
export function shop(h:Harbour,x:number,dir:number,w:number,height:number,index:number,low:boolean,market=false) {
  const yaw=dir*Math.PI/2, shade=shades[index%4];
  const face=(depth:number)=>x+dir*depth;
  const tenant=(index+(market ? 4 : 0))%12;
  h.panel(face(0.19),1.94,0,w-1,3.38,'FRONT_'+tenant,0xffffff,yaw);
  h.panel(face(0.1),height/2+2.85,0,w-1,height-5.9,'UPPER_'+(index%4),0xffffff,yaw);
  const signW=Math.min(w-2,[5.4,9.5,4.8,7.6][tenant%4]);
  const signZ=tenant%2 ? 0 : (w-signW)*0.28;
  h.box(face(0.27),4.83,signZ,0.32,1.83,signW+0.32,timber);
  h.panel(face(0.46),4.83,signZ,signW,1.67,'BOARD_'+tenant,0xffffff,yaw);
  if (index%3!==1) {
    h.beam([face(-2.7),height+2.35,0],[face(0.79),height+0.32,0],0.38,tile,w+0.58);
    h.beam([face(-2.7),height+2.35,0],[face(-5.55),height+0.32,0],0.38,tile,w+0.58);
    h.box(face(-2.7),height+2.46,0,0.56,0.5,w+0.8,tile);
    for (let i=0;i<5;i++) h.box(face(-2.56),height+0.27+i*0.4,0,5.6-i,0.44,w-0.1,ivory);
  } else {
    for (const end of [-1,1]) h.box(face(0.38),height-0.65,end*(w/2-0.5),0.64,2.9,0.55,ivory);
  }
  h.box(face(0.39),height-0.16,0,1,0.27,w,tile);
  h.box(face(0.46),3.68,0,1.08,0.28,w-0.3,shade);
  for (const sign of [-1,1]) {
    h.box(face(0.25),height/2,sign*(w/2-0.42),0.36,height,0.32,timber);
    if (index%3===1 || (index%2 && sign<0)) continue;
    h.cylinder(face(0.82),3,sign*(w/2-1.3),0.57,1.14,0xef552d);
    h.cylinder(face(0.82),3.54,sign*(w/2-1.3),0.62,0.14,timber);
  }
  if (!low) {
    for (let z=-w/2+1.3;z<w/2-0.7;z+=1.3) h.box(face(0.23),1.92,z,0.13,3.3,0.09,timber);
    h.box(face(0.55),height-1.2,w*0.29,0.8,0.84,1.14,ivory);
    for (let y=height-1.46;y<height-1;y+=0.13) h.box(face(0.97),y,w*0.29,0.05,0.05,0.87,tile);
  }
  if (market) {

    h.box(face(0.77),0.65,0,0.98,1.38,w*0.55,timber);
    for (let i=-2;i<=2;i++) {
      const z=i*w/10;
      h.box(face(0.78),1.35,z,1,0.26,w/10-0.08,0xcb965d);
      for (const s of [-1,1]) h.box(face(0.78),1.54,z+s*w/45,0.78,0.27,w/26,[0xe44b33,0x79a850,0xffaf38][(i+index+2)%3]);
    }
    visitor(h,face(1.58),0,w*0.32,shade);
  }
}

function townHouse(
  h: Harbour,
  w: number,
  d: number,
  seed: number,
  close: boolean,
  frontMask: readonly [boolean, boolean, boolean, boolean] = [true, false, false, false],
) {
  const height = 7 + (seed % 6);
  const alleyMask: [boolean, boolean, boolean, boolean] = [!frontMask[0], !frontMask[1], !frontMask[2], !frontMask[3]];
  h.box(0, 0, 0, w + 3.2, 0.35, d + 3.2, 0xb8ab99);
  h.box(0, height / 2, 0, w, height, d, [0xe3c9a4, 0xa56343, 0xd8d6c4, 0x59726f][seed % 4]);
  // Only road-facing elevations receive heritage shopfronts & upper wooden balconies; side/rear get plaster party walls!
  elevations(h, w, d, 2.1, 3.7, 'FRONT_' + (seed % 12), 0.07, frontMask);
  elevations(h, w, d, height / 2 + 2.15, height - 4.6, 'UPPER_' + (seed % 4), 0.07, frontMask);
  elevations(h, w, d, height / 2, height - 0.3, seed % 3 === 0 ? 'ALLEY_brick' : 'ALLEY_plaster', 0.07, alleyMask);
  if (close && seed % 3 === 0) {
    if (frontMask[0]) {
      h.box(0, 4.98, d / 2 + 0.21, w * 0.56, 1.28, 0.35, timber);
      h.panel(0, 4.98, d / 2 + 0.43, w * 0.54, 1.15, 'BOARD_' + (seed % 12), 0xffffff, 0);
    }
    if (frontMask[2]) {
      h.box(0, 4.98, -(d / 2 + 0.21), w * 0.56, 1.28, 0.35, timber);
      h.panel(0, 4.98, -(d / 2 + 0.43), w * 0.54, 1.15, 'BOARD_' + (seed % 12), 0xffffff, Math.PI);
    }
  }
  h.box(0, 4.1, 0, w + 1.8, 0.34, d + 1.8, shades[(seed + 1) % 4]);
  h.box(0, height, 0, w + 1.4, 0.42, d + 1.4, tile);
  for (const sign of [-1, 1]) {
    h.beam([sign * (w / 2 + 0.6), height, 0], [0, height + 2.1, 0], 0.35, tile, d + 1.1);
    for (const side of [-1, 1]) h.box(sign * w / 2, height / 2, side * d / 2, 0.34, height, 0.34, timber);
    if (close && seed % 3 !== 0 && ((sign > 0 && frontMask[0]) || (sign < 0 && frontMask[2]))) {
      h.box(0, 4.96, sign * (d / 2 + 0.88), w, 0.14, 0.18, timber);
      for (let x = -w / 2; x <= w / 2; x += 1.2) h.box(x, 4.54, sign * (d / 2 + 0.88), 0.12, 0.92, 0.12, timber);
      h.box(sign * (w / 2 + 0.65), 0.6, 0, 0.85, 1, 2.4, timber);
      h.box(sign * (w / 2 + 0.65), 1.3, 0, 1, 0.64, 2.5, 0x609158);
    }
  }
  h.box(0, height + 2.14, 0, 0.42, 0.42, d + 1.4, tile);
  for (let i = 0; i < 5; i++) h.box(0, height + 0.2 + i * 0.4, 0, (w + 1) * (1 - i / 5), 0.43, d, ivory);
}

function waterfront(h:Harbour,low:boolean) {
  for (const [x,start,end] of [[38,-12,137],[126,-495,-368]]) {
    for (let z=start;z<end;z+=19) {
      if (x===38 && z>20 && z<101) continue;
      h.at(x-10,z);
      h.box(0,0.48,0,3.5,0.83,12,0x214857);
      h.box(0,1,0,3.6,0.36,12,ivory);
      h.box(0,1.8,-1,2.8,1.5,6,tile);
      h.box(0,2.7,-1,3.4,0.33,7,z%2 ? 0xc95235 : ivory);
      h.box(-2.65,0.51,0,1.4,0.9,17,timber);
      for (const sign of [-1,1]) {
        h.cylinder(-2.5,0.8,sign*7,0.4,2.4,timber);
        if (!low) for (const dz of [-3,-1,1]) h.box(sign*1.41,1.99,dz,0.13,0.74,1.78,0x81b9c7);
      }
    }
  }
  for (let z=-491;z<-368;z+=14) {
    h.at(109,z);
    h.box(0,0.1,0,8,0.6,14,0xb9a795);
    h.cylinder(0,2.9,0,0.58,5.6,timber);
    for (let i=0;i<7;i++) {
      const a=i*2*Math.PI/7;
      h.beam([0,5,0],[2.5*Math.sin(a),6,2.5*Math.cos(a)],0.28,timber);
      h.cylinder(2.4*Math.sin(a),5+Math.sin(i),2.4*Math.cos(a),2.9,3+i%3,i%2 ? 0x608847 : 0x79964a);
    }
  }
}

function depotSiding(h:Harbour) {
  h.box(0,0,0,18,0.34,8,0x807e79);
  for (const side of [-1,1]) {
    h.box(0,0.26,side*0.81,18,0.16,0.18,tile);
    h.box(side*7.5,3.4,0,0.19,6.8,0.19,timber);
  }
  h.box(0,6.4,0,15,0.09,0.09,tile);
  h.box(0,0.77,0,11,0.9,2.3,tile);
  h.box(0,1.57,0,12,1.42,2.75,0x166655);
  h.box(0,2.9,0,11.94,1.42,2.68,tile);
  for (let x=-5.8;x<=5.9;x+=1.45) h.box(x,2.9,0,0.15,1.44,2.76,ivory);
  h.box(0,3.74,0,12.2,0.36,2.88,ivory);
  h.beam([-1,3.9,0],[1,5.2,0],0.16,tile);
  h.beam([1,5.2,0],[-1,6.4,0],0.16,tile);
}

export function emitSakuragiDistrict(
  h: Harbour,
  _b: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
  hTown: Harbour = h,
) {
  waterfront(h, low);
  const lots = new SceneryLots(route, h, plan);
  lots.block(21, -24, 55, 150);
  lots.block(112, -506, 140, -357);
  lots.block(-17, -205, -10, -6);
  for (const z of [255, 269, 283]) {
    if (!lots.free(-239, z, 10, 5)) continue;
    h.at(-239, z);
    depotSiding(h);
    lots.block(-249, z - 5, -229, z + 5);
  }
  // Multi-tenant Old-Town machiya, brick warehouses & courtyard blocks emit into the secondary
  // `sakuragi-town` Harbour sheet so both atlases stay strictly <= 4096 px!
  const allocator = new BrandAllocator();
  placePlots(lots, [-351, -872, 622, 478], [[26, 22, 38, 35, 195], [15, 12, 22, 20, 105], [8, 8, 10, 10, 60]], (x, z, w, d, dist, seed, frontMask) => {
    if (w > 20 && dist < 85 && seed % 4 !== 0) {
      // Paired, asymmetric heritage merchant houses around a narrow service alley (orientation-aware)
      for (const side of [-1, 1]) {
        const yaw = side > 0 ? Math.PI / 2 : 0;
        const mask = lots.roadFacingMask(x + side * 7.1, z, yaw);
        h.at(x + side * 7.1, z, yaw);
        townHouse(h, 10, side > 0 ? 10 : 16, seed + (side > 0 ? 3 : 0), !low && dist < 65, mask);
      }
    } else if (w < 20 && dist < 88 && seed % 2 === 0) {
      const yaw = seed % 4 === 2 && w === d ? Math.PI / 2 : 0;
      const mask = lots.roadFacingMask(x, z, yaw);
      h.at(x, z, yaw);
      townHouse(h, w, d, seed, !low && dist < 50, mask);
    } else {
      let height = dist > 110 ? 24 + (seed % 31) : 12 + (seed % 13);
      for (const cap of route.definition.sakuragiArea!.heightCaps) {
        if (x + w / 2 >= cap.minX && x - w / 2 <= cap.maxX && z + d / 2 >= cap.minZ && z - d / 2 <= cap.maxZ) {
          height = Math.min(height, cap.maxH - 2);
        }
      }
      emitAuthoredBlock(hTown, {
        x,
        z,
        w,
        d,
        height,
        seed,
        detailed: !low && dist < 70,
        pool: 'oldTown',
        allocator,
        frontMask,
      });
    }
    return true;
  });
  // Street trees & canal-side cherry/willow clusters breaking up open paving between building rows.
  placePlots(lots, [-259, -756, 511, 375], [[2, 2, 15, 14, 44]], (x, z, _w, _d, _dist, seed) => {
    if (seed % 3 === 0) return false;
    h.at(x, z);
    h.box(0, 0.21, 0, 3.4, 0.72, 3.4, 0x999489);
    h.cylinder(0, 2.3, 0, 0.45, 4.6, timber);
    const blossom = seed % 5 === 0;
    h.cylinder(0, 4.9, 0, 4.1, 2.6, blossom ? 0xe5a4b4 : seed % 2 ? 0x466e3c : 0x718a3d);
    h.cylinder(0, 6.5, 0, 2.9, 1.3, blossom ? 0xf2becb : 0x7f9949);
    return true;
  });
}
