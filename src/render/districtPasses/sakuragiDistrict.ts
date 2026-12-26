import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import type { Harbour } from '../harbourArt';
import type { CityBatches } from '../cityKit';
import { BrandAllocator } from './brandRoster';
import { SceneryLots } from './sceneryLots';
import { elevations, placePlots, visitor } from './districtBuildings';
import { emitAuthoredBlock } from './storefrontKit';
import {
  SAKURAGI_DEPOT_POS,
  SAKURAGI_PAGODA_POS,
  SAKURAGI_PALETTE as P,
  type SakuragiTreeAnchor,
} from './sakuragiCommon';
import { edgeFrame } from '../cityPlanning';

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
  for (const [x,start,end] of [[38,-12,137]]) {
    for (let z=start;z<end;z+=24) {
      if (x===38 && z>18 && z<106) continue;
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

/** Compact 2-story traditional Kyoto-style machiya infill rowhouse (roof-to-roof old-town fabric). */
function machiyaInfill(
  h: Harbour,
  w: number,
  d: number,
  seed: number,
  low: boolean,
  frontMask: readonly [boolean, boolean, boolean, boolean],
): void {
  const height = 6.2 + (seed % 4) * 0.9;
  const alleyMask: [boolean, boolean, boolean, boolean] = [!frontMask[0], !frontMask[1], !frontMask[2], !frontMask[3]];
  const wallCol = [P.ivoryPlaster, P.creamPlaster, P.limestoneWarm, P.darkTimber][seed % 4];
  const roofCol = seed % 3 === 0 ? P.slateRoof : P.blackTile;

  // Warm stone plinth & timber-framed 2-story machiya body
  h.box(0, 0.12, 0, w + 1.8, 0.28, d + 1.8, P.cobbleWarm);
  h.box(0, height * 0.5, 0, w, height, d, wallCol);
  elevations(h, w, d, 1.9, 3.3, 'FRONT_' + (seed % 12), 0.07, frontMask);
  elevations(h, w, d, height * 0.5 + 1.85, Math.max(2.0, height - 4.1), 'UPPER_' + (seed % 4), 0.07, frontMask);
  elevations(h, w, d, height * 0.5, height - 0.3, seed % 4 === 0 ? 'ALLEY_brick' : 'ALLEY_plaster', 0.07, alleyMask);

  // Mid-level projecting tiled rain eave (`hisashi`) & timber corner posts
  h.box(0, 3.65, 0, w + 1.3, 0.26, d + 1.3, roofCol);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      h.box(sx * (w * 0.5), height * 0.5, sz * (d * 0.5), 0.26, height, 0.26, timber);
    }
  }
  // Sweeping kawara pitched gable roof with heavy dark-tile ridge
  h.box(0, height + 0.08, 0, w + 1.2, 0.34, d + 1.2, roofCol);
  h.beam([-(w * 0.5 + 0.65), height + 0.08, 0], [0, height + 1.95, 0], 0.30, roofCol, d + 1.1);
  h.beam([w * 0.5 + 0.65, height + 0.08, 0], [0, height + 1.95, 0], 0.30, roofCol, d + 1.1);
  h.box(0, height + 2.02, 0, 0.38, 0.36, d + 1.3, P.blackTile);
  if (!low) {
    for (let i = 0; i < 4; i++) {
      h.box(0, height + 0.22 + i * 0.42, 0, (w + 0.6) * (1 - i / 4.2), 0.42, d - 0.1, P.ivoryPlaster);
    }
  }
}

export function emitSakuragiDistrict(
  h: Harbour,
  _b: CityBatches,
  route: NetworkRoute,
  low: boolean,
  plan?: NetworkCityPlan,
  hTown: Harbour = h,
  anchors?: SakuragiTreeAnchor[],
) {
  waterfront(h, low);
  const lots = new SceneryLots(route, h, plan);
  // Block canal basins, tramway & route sunken ground cutouts accurately by polygon
  for (const cutout of route.definition.groundCutouts ?? []) lots.blockPolygon(cutout, 3);
  lots.block(21, -24, 55, 150);
  lots.block(104, -506, 144, -357);
  lots.block(-17, -205, -10, -6);
  // Reserve the wooded Pagoda hill & Blossom Avenue sightline corridor
  lots.block(SAKURAGI_PAGODA_POS[0] - 36, SAKURAGI_PAGODA_POS[2] - 36, SAKURAGI_PAGODA_POS[0] + 36, SAKURAGI_PAGODA_POS[2] + 36);
  lots.block(16, -345, 92, -264);
  // Reserve S5 Drawbridge -> Red-Brick Tram Depot clocktower sightline cone so dense machiya never obscure the hero!
  const s5 = route.edgeById('s5DrawbridgeJump');
  if (s5) {
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = SAKURAGI_DEPOT_POS[0] - fEnd.x;
    const dz = SAKURAGI_DEPOT_POS[2] - fEnd.z;
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const cx = fEnd.x + dx * t;
      const cz = fEnd.z + dz * t;
      lots.block(cx - 15, cz - 15, cx + 15, cz + 15);
    }
    lots.block(SAKURAGI_DEPOT_POS[0] - 20, SAKURAGI_DEPOT_POS[2] - 18, SAKURAGI_DEPOT_POS[0] + 20, SAKURAGI_DEPOT_POS[2] + 18);
  }
  // Reserve S6 Depot Hairpin interior service garden & North Canal spring park
  lots.block(-162, 240, -118, 272);
  lots.block(72, -500, 114, -360);
  for (const z of [255, 269, 283]) {
    if (!lots.free(-239, z, 10, 5)) continue;
    h.at(-239, z);
    depotSiding(h);
    lots.block(-249, z - 5, -229, z + 5);
  }
  // Dense roof-to-roof Old-Town machiya, brick warehouses & courtyard blocks emit into `sakuragi-town`
  // while keeping both atlases strictly <= 4096 px!
  const allocator = new BrandAllocator();
  placePlots(
    lots,
    [-351, -872, 622, 478],
    [
      [24, 20, 29, 26, 200],
      [15, 12, 18, 16, 130],
      [11, 9, 13, 12, 95],
      [8, 8, 10, 10, 74],
    ],
    (x, z, w, d, dist, seed, frontMask) => {
      if (w > 20 && dist < 85 && seed % 4 !== 0) {
        // Paired, asymmetric heritage merchant houses around a narrow service alley (orientation-aware)
        for (const side of [-1, 1]) {
          const yaw = side > 0 ? Math.PI / 2 : 0;
          const mask = lots.roadFacingMask(x + side * 6.8, z, yaw);
          h.at(x + side * 6.8, z, yaw);
          townHouse(h, 9.6, side > 0 ? 10 : 15.5, seed + (side > 0 ? 3 : 0), !low && dist < 65, mask);
        }
      } else if (w <= 12) {
        // Tight roof-to-roof Kyoto-style machiya infill closing town gaps around S1/S2/S4/S5/S6
        const yaw = seed % 2 === 0 ? 0 : Math.PI / 2;
        const mask = lots.roadFacingMask(x, z, yaw);
        h.at(x, z, yaw);
        machiyaInfill(h, w, d, seed, low, mask);
      } else if (w < 20 && dist < 96 && seed % 2 === 0) {
        const yaw = seed % 4 === 2 && w === d ? Math.PI / 2 : 0;
        const mask = lots.roadFacingMask(x, z, yaw);
        h.at(x, z, yaw);
        townHouse(h, w, d, seed, !low && dist < 50, mask);
      } else {
        let height = dist > 110 ? 14 + (seed % 14) : 9.5 + (seed % 8);
        for (const cap of route.definition.sakuragiArea!.heightCaps) {
          if (x + w / 2 >= cap.minX && x - w / 2 <= cap.maxX && z + d / 2 >= cap.minZ && z - d / 2 <= cap.maxZ) {
            height = Math.min(height, cap.maxH - 2);
          }
        }
        // Keep the rooftop panorama from canalOverpass toward s5DrawbridgeJump low & stepped
        if (x >= 120 && x <= 295 && z >= -130 && z <= 40) height = Math.min(height, 10.5);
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
    },
  );
  // Residual 8–14 m pockets: composed walled pocket gardens (gravel bed, tiled plaster walls,
  // stone path, garden shed, stone lantern & sculpted instanced cherry/maple tree anchor!)
  placePlots(lots, [-259, -756, 511, 375], [[10, 10, 13, 13, 76]], (x, z, w, d, dist, seed) => {
    if (dist > 72) return false;
    // Skip Pagoda temple rise, North Canal park, and Blossom Avenue road corridor
    if (x >= -24 && x <= 18 && z >= -245 && z <= -12) return false;
    if (x >= 70 && x <= 144 && z >= -506 && z <= -355) return false;
    if (Math.hypot(x - SAKURAGI_PAGODA_POS[0], z - SAKURAGI_PAGODA_POS[2]) < 56) return false;
    const near = lots.nearestRoad(x, z);
    h.at(x, z, near.yaw);
    // Raked garden gravel interior + cobbled stepping-stone path leading toward nearest road/lane
    h.box(0, 0.06, 0, w - 0.6, 0.14, d - 0.6, P.gardenGravel);
    h.box(0, 0.08, d * 0.25, 2.0, 0.16, d * 0.55, P.cobbleWarm);
    // Low tiled plaster garden walls on 3 sides (leaving road-facing gate open)
    h.box(0, 0.95, -d * 0.44, w - 0.8, 1.85, 0.42, P.ivoryPlaster);
    h.box(0, 1.94, -d * 0.44, w - 0.5, 0.26, 0.68, P.blackTile);
    for (const sgn of [-1, 1]) {
      h.box(sgn * (w * 0.44), 0.92, 0, 0.42, 1.8, d - 0.8, P.ivoryPlaster);
      h.box(sgn * (w * 0.44), 1.88, 0, 0.68, 0.24, d - 0.5, P.blackTile);
    }
    // Small corner garden shed + granite stone lantern (`ishidoro`) + mossy bed
    h.box(-w * 0.24, 1.35, -d * 0.22, 2.8, 2.6, 2.8, P.timberWarm);
    h.box(-w * 0.24, 2.78, -d * 0.22, 3.3, 0.30, 3.3, P.blackTile);
    h.box(w * 0.22, 0.16, -d * 0.18, 2.8, 0.26, 3.2, P.springMoss);
    if (!low && seed % 2 === 0) {
      h.box(w * 0.22, 0.72, d * 0.18, 0.55, 1.4, 0.55, P.graniteMid);
      h.cone(w * 0.22, 1.62, d * 0.18, 1.05, 0.48, P.graniteDark);
    }
    const tx = x + Math.cos(near.yaw) * 1.4;
    const tz = z - Math.sin(near.yaw) * 1.4;
    anchors?.push({
      x: tx,
      z: tz,
      yaw: near.yaw,
      kind: seed % 3 === 0 ? 'sakura' : 'maple',
      scale: 0.84,
      seed,
    });
    anchors?.push({
      x: x + Math.cos(near.yaw) * (w * 0.22),
      z: z - Math.sin(near.yaw) * (w * 0.22),
      yaw: near.yaw + 0.5,
      kind: 'shrub',
      scale: 0.78,
      seed: seed + 17,
    });
    return true;
  });

  // Low traditional tiled tea-houses & walled garden courtyards filling the S4 overpass-side pocket
  // (`x = 155..315, z = -195..-5`) and S5 landing right-flank courtyard (`x = -155..-25, z = 85..220`)
  const pocketBounds: readonly [number, number, number, number][] = [
    [155, -195, 315, -5],
    [-155, 85, -25, 220],
  ];
  for (const bounds of pocketBounds) {
    placePlots(lots, bounds, [[7, 7, 10, 10, 88]], (x, z, w, d, _dist, seed) => {
      const near = lots.nearestRoad(x, z);
      h.at(x, z, near.yaw);
      if (seed % 2 === 0) {
        // Low 1-story traditional timber & plaster tea-house (`y <= 5.4 m`, sits gracefully below elevated spans)
        h.box(0, 0.12, 0, w + 1.2, 0.24, d + 1.2, P.cobbleWarm);
        h.box(0, 1.8, 0, w - 0.6, 3.4, d - 0.6, seed % 4 === 0 ? P.ivoryPlaster : P.creamPlaster);
        h.box(0, 1.5, (d - 0.6) * 0.5 + 0.06, w * 0.55, 2.2, 0.12, P.darkTimber);
        h.box(0, 3.65, 0, w + 0.8, 0.28, d + 0.8, P.blackTile);
        h.beam([-(w * 0.5 + 0.35), 3.7, 0], [0, 5.05, 0], 0.24, P.blackTile, d + 0.7);
        h.beam([w * 0.5 + 0.35, 3.7, 0], [0, 5.05, 0], 0.24, P.blackTile, d + 0.7);
        h.box(0, 5.12, 0, 0.30, 0.28, d + 0.9, P.blackTile);
      } else {
        // Compact walled Zen moss & gravel courtyard with stone lantern + sculpted tree/shrub anchor
        h.box(0, 0.08, 0, w, 0.16, d, P.gardenGravel);
        h.box(0, 0.18, 0, w * 0.52, 0.22, d * 0.52, P.springMoss);
        h.box(0, 0.82, -d * 0.44, w - 0.4, 1.55, 0.36, P.ivoryPlaster);
        h.box(0, 1.66, -d * 0.44, w - 0.1, 0.22, 0.56, P.blackTile);
        h.box(w * 0.44, 0.82, 0, 0.36, 1.55, d - 0.4, P.ivoryPlaster);
        h.box(w * 0.44, 1.66, 0, 0.56, 0.22, d - 0.1, P.blackTile);
        anchors?.push({
          x,
          z,
          yaw: near.yaw,
          kind: seed % 3 === 1 ? 'sakura' : 'maple',
          scale: 0.78,
          seed,
        });
        anchors?.push({
          x: x + Math.cos(near.yaw) * 1.6,
          z: z - Math.sin(near.yaw) * 1.6,
          yaw: near.yaw + 0.8,
          kind: 'shrub',
          scale: 0.76,
          seed: seed + 13,
        });
      }
      return true;
    });
  }

  // Residual narrow garden corners: raised stone planter beds crowned by sculpted instanced cherry/maple/shrubs!
  placePlots(lots, [-259, -756, 511, 375], [[3, 3, 14, 14, 52]], (x, z, _w, _d, _dist, seed) => {
    if (seed % 3 !== 1) return false;
    if (x >= -24 && x <= 18 && z >= -245 && z <= -12) return false;
    const yaw = (seed % 7) * 0.9;
    h.at(x, z, yaw);
    h.box(0, 0.18, 0, 2.4, 0.36, 2.4, P.graniteMid);
    h.box(0, 0.34, 0, 2.0, 0.16, 2.0, P.gardenSoil);
    anchors?.push({
      x,
      z,
      yaw,
      kind: seed % 5 === 1 ? 'sakura' : seed % 2 === 0 ? 'maple' : 'shrub',
      scale: seed % 5 === 1 ? 0.86 : 0.88,
      seed,
    });
    return true;
  });
}
