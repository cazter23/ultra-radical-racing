import {
  emitFestivalLights, emitSakuragiCanalThreshold, emitSakuragiMarketThreshold, emitShopThreshold, paveSakuragiFrontage,
} from './sakuragiRoadside';
import { shop } from './sakuragiDistrict';
import { CREWS } from '../../car/crews';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import type { DisplayCar } from '../meetCars';
import type { KuroganeFigure } from './kuroganePaddock';
import { RENDER } from '../renderConfig';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import {
  headingOf,
  isClearOfSakuragiRoads,
  SAKURAGI_PALETTE as P,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
  type SakuragiTreeAnchor,
} from './sakuragiCommon';
import {
  emitBlossomAvenueTrees,
  emitCanalEmbankmentPromenade,
  emitFestivalMarketCanopyAndStalls,
  emitKuraStorehouses,
  emitMainCanalFramingAndSignals,
  emitPagodaOnWoodedRise,
} from './sakuragiScenes';

/** S0: Parallel streetcar track bed (West promenade), tramway catenary portals, Start Arch & East shopfronts. */
function addTramAvenue(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const [z0, z1] = SAKURAGI_TRAM_Z_RANGE;
  const trackLen = z1 - z0;
  const zMid = (z0 + z1) * 0.5;

  // 1. Parallel West tramway crushed-stone ballast bed, timber sleepers & granite edging (`x = -13.6 m`)
  h.at(SAKURAGI_TRAM_X, zMid, 0);
  h.box(0, 0.09, 0, 4.6, 0.18, trackLen + 4, P.ballastGrey);
  h.box(-2.55, 0.22, 0, 0.46, 0.42, trackLen + 4, P.graniteMid);
  h.box(2.55, 0.22, 0, 0.46, 0.42, trackLen + 4, P.graniteMid);
  // Low mossy stone-edged planted verge divider separating the tramway from the west cherry gardens
  h.box(-3.55, 0.24, 0, 1.5, 0.36, trackLen - 6, P.springGrass);
  for (const gauge of [-0.72, 0.72]) {
    h.box(gauge, 0.21, 0, 0.14, 0.14, trackLen + 2, P.railSteel);
  }
  for (let z = z0 + 2; z <= z1 - 2; z += low ? 5.2 : 2.6) {
    h.at(SAKURAGI_TRAM_X, z, 0);
    h.box(0, 0.18, 0, 2.3, 0.09, 0.30, P.timberWarm);
  }

  // 2. Heritage dark-iron tram catenary poles & overhead span wires flanking S0 (`x = ±10.6 m`, clear of ±8.4 m!)
  const poleZs = low ? [-184, -144, -84, -44] : [-190, -162, -134, -84, -56, -28];
  const wireY = 7.45;
  for (const pz of poleZs) {
    h.at(0, pz, 0);
    for (const side of [-1, 1]) {
      const px = side * 10.6;
      h.box(px, 0.45, 0, 0.78, 0.9, 0.78, P.graniteMid);
      h.box(px, wireY * 0.5 + 0.3, 0, 0.34, wireY + 0.6, 0.34, P.ironDark);
      h.box(px - side * 1.1, wireY - 0.1, 0, 2.4, 0.16, 0.16, P.trussTeal);
      // Vermilion festival pennants hung on the street side of the tram masts.
      const flagX = px - side * 0.76;
      h.box(flagX, 6.07, 0, 1.22, 0.10, 0.12, P.darkTimber);
      h.box(flagX, 4.84, 0, 0.94, 2.42, 0.07, P.lanternRed);
      h.box(flagX, 3.83, 0, 0.96, 0.10, 0.085, P.awningCream);
      // Five-petal plum crest, readable from either approach.
      for (let k = 0; k < 5; k++) {
        const a = k * Math.PI * 0.4;
        h.box(flagX + 0.22 * Math.sin(a), 5.19 + 0.22 * Math.cos(a), 0, 0.19, 0.19, 0.09, P.lanternPaper);
      }
    }
    // Tramway cantilever mast reaching over the West streetcar track (`x = -13.6 m`)
    h.box(-12.4, wireY - 0.35, 0, 3.6, 0.16, 0.16, P.ironDark);
    if (!low) {
      h.beam([-10.6, wireY, 0], [10.6, wireY, 0], 0.05, P.ironDark);
    }
    batches.glow.push({
      x: -9.8, y: wireY - 0.35, z: pz, yaw: 0, sx: 0.45, sy: 0.22, sz: 0.45,
      color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.85, -9.8, pz),
    });
    batches.glow.push({
      x: 9.8, y: wireY - 0.35, z: pz, yaw: 0, sx: 0.45, sy: 0.22, sz: 0.45,
      color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.85, 9.8, pz),
    });
  }
  if (!low) {
    // Longitudinal trolley contact wire above the parallel streetcar track
    h.at(0, 0, 0);
    h.beam([SAKURAGI_TRAM_X, wireY - 0.55, z0], [SAKURAGI_TRAM_X, wireY - 0.55, z1], 0.05, P.ironDark);
  }

  // 3. Start/Finish Brick-and-Iron Heritage Arch Portal (`z = -152 m`, well clear of start lights at z = -100)
  h.at(0, -152, 0);
  const archSpan = 21.8;
  const clearY = 7.6;
  for (const side of [-1, 1]) {
    const px = side * 10.7;
    h.box(px, 3.9, 0, 1.85, 7.8, 2.2, P.redBrick);
    h.box(px, 0.55, 0, 2.2, 1.1, 2.5, P.graniteLight);
    h.box(px, 7.9, 0, 2.15, 0.45, 2.45, P.graniteLight);
  }
  h.box(0, clearY + 1.15, 0, archSpan, 2.1, 0.85, P.ironDark);
  h.box(0, clearY + 2.35, 0, archSpan + 0.8, 0.36, 1.1, P.trussTeal);
  h.panel(0, clearY + 1.15, 0.48, 13.8, 1.9, 'SAKURAGI_START', 0xffffff, 0);
  batches.glow.push({
    x: 0, y: clearY + 0.02, z: -152, yaw: 0, sx: 13.2, sy: 0.14, sz: 0.22,
    color: glow(P.coralSign, RENDER.neonBrightness * 1.1),
  });

  // 4. Sunlit East Old-Town Shopfront Row flanking S0 (`x = +15.8 m`, `z = -182..-26`)
  const walls = [P.creamPlaster, P.limestoneWarm, P.redBrick, P.creamPlaster] as const;
  const awnings = [P.awningCoral, P.awningTeal, P.terracotta, P.awningCream] as const;
  const step = low ? 26 : 17;
  const avenue = route.edgeById('s0TramAve');
  if (avenue) {
    paveSakuragiFrontage(h, avenue, -1, 16, 193, 4.45);
    paveSakuragiFrontage(h, avenue, 1, 9, 199, 4.8);
  }
  let idx = 0;
  for (let z = -176; z <= -34; z += step) {
    if (!isClearOfSakuragiRoads(route, 16.5, 2.0, z, 5.2, 6.0)) continue;
    const w = step - 1.8;
    const hBld = 8.4 + (idx % 3) * 2.4;
    h.at(16.5, z, 0);
    h.box(0, hBld * 0.5, 0, 7.2, hBld, w, walls[idx % walls.length]);
    h.box(0, hBld + 0.4, 0, 7.8, 0.8, w + 0.4, P.slateRoof);
    h.box(-3.65, 1.9, 0, 0.22, 2.4, w - 2.0, P.warmWindow);
    h.box(-4.65, 3.79, 0, 1.7, 0.20, w - 2.7, awnings[idx % awnings.length]);
    shop(h,-3.6,-1,w,hBld,idx,low);
    emitShopThreshold(h, -3.6, -1, w, idx);
    // Low plaster garden wall, narrow stone alley path & rear garden hedge linking homes behind the East shops!
    if (isClearOfSakuragiRoads(route, 24.5, 1.0, z, 2.8, 5.0)) {
      h.box(5.6, 0.06, 0, 3.6, 0.12, w + 1.4, P.cobbleWarm);
      h.box(7.8, 0.95, 0, 0.42, 1.9, w - 3.6, P.ivoryPlaster);
      h.box(7.8, 1.98, 0, 0.68, 0.24, w - 3.4, P.blackTile);
      if (!low) {
        h.box(9.2, 0.48, (idx % 2 === 0 ? 1 : -1) * 2.2, 1.8, 0.85, 4.2, P.foliageGreen);
      }
    }
    idx++;
  }
}

/** S1: Sunlit Old-Town Shophouse Alley flanking `s1OldTownEast` (`u = 16..74 m`, clear of J1/J2 blockedArms). */
function addOldTownAlley(h: Harbour, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1OldTownEast');
  if (!s1) return;
  const walls = [P.creamPlaster, P.terracotta, P.limestoneWarm] as const;
  const step = low ? 22 : 14;
  for (const side of [-1, 1] as const) paveSakuragiFrontage(h, s1, side, 10, s1.length - 9, 2.55);
  let idx = 0;
  for (let u = 18; u <= 74; u += step) {
    const f = edgeFrame(s1, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const outer = side < 0 ? f.leftOuter : f.rightOuter;
      const depth = 6.0;
      const bodyLat = outer + 2.4 + depth * 0.5;
      const cx = f.x + f.rx * side * bodyLat;
      const cz = f.z + f.rz * side * bodyLat;
      if (!isClearOfSakuragiRoads(route, cx, 2.0, cz, depth * 0.5 + 1.4, 6.0)) continue;
      const lxSign = -side;

      const w = step - 1.5;
      const hBld = 7.6 + (idx % 3) * 2.0;
      h.at(f.x, f.z, yaw);
      h.box(lxSign * bodyLat, hBld * 0.5, 0, depth, hBld, w, walls[idx % walls.length]);
      h.box(lxSign * bodyLat, hBld + 0.35, 0, depth + 0.6, 0.7, w + 0.4, P.slateRoof);
      h.box(lxSign * (outer + 2.35), 1.85, 0, 0.2, 2.2, w - 1.8, P.warmWindow);
      h.box(lxSign * (outer + 1.65), 3.75, 0, 1.5, 0.24, w - 0.6, idx % 2 === 0 ? P.awningCoral : P.awningTeal);
      const front = lxSign * (outer + 2.4);
      shop(h, front, side, w, hBld, idx + 7, low);
      emitShopThreshold(h, front, side, w, idx);
      idx++;
    }
  }
}

/** S2: `J3_MARKET_SPLIT` portal & prow, covered-awning `marketArcade` canopy, and `canalEmbankment` seawall. */
function addMarketSplitDistrict(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. J3_MARKET_SPLIT overhead iron-and-coral portal at `s1MarketApproach` (`u = 14 m`)
  const app = route.edgeById('s1MarketApproach');
  if (app) {
    const f = edgeFrame(app, 14, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const leftX = f.leftOuter + 1.1;
    const rightX = f.rightOuter + 1.1;
    const midX = (leftX - rightX) * 0.5;
    const span = leftX + rightX + 1.8;
    const clearY = 7.4;

    h.at(f.x, f.z, yaw);
    for (const px of [leftX, -rightX]) {
      h.box(px, 0.65, 0, 1.3, 1.3, 1.5, P.graniteMid);
      h.box(px, clearY * 0.5 + 0.6, 0, 0.72, clearY + 0.8, 0.82, P.ironDark);
    }
    h.box(midX, clearY + 1.0, 0, span, 1.1, 0.9, P.ironDark);
    h.box(midX, clearY + 1.68, 0, span + 0.4, 0.26, 1.05, P.coralSign);

    const signW = Math.min(6.8, (span - 4.0) * 0.46);
    // In Harbour local coords: +X is road LEFT (Canal Bank branch), -X is road RIGHT (Market Arcade main)
    h.panel(midX + span * 0.23, clearY + 1.0, -0.52, signW, 2.05, 'MARKET_LEFT', 0xffffff, Math.PI);
    h.panel(midX - span * 0.23, clearY + 1.0, -0.52, signW, 2.05, 'MARKET_RIGHT', 0xffffff, Math.PI);

    batches.glow.push(
      {
        x: f.x - f.rx * (span * 0.23 - midX), y: clearY - 0.1, z: f.z - f.rz * (span * 0.23 - midX),
        yaw, sx: signW * 0.88, sy: 0.16, sz: 0.22, color: glow(P.tealSign, RENDER.neonBrightness * 1.25),
      },
      {
        x: f.x + f.rx * (span * 0.23 + midX), y: clearY - 0.1, z: f.z + f.rz * (span * 0.23 + midX),
        yaw, sx: signW * 0.88, sy: 0.16, sz: 0.22, color: glow(P.coralSign, RENDER.neonBrightness * 1.25),
      },
    );
  }

  // 2. Festival Market timber frames, staggered cloth awnings with sunlit gaps, sagging lantern strings & stalls
  emitFestivalMarketCanopyAndStalls(h, batches, route, low);

  // 3. Open Granite Canal Seawall & Promenade along the West flank of `canalEmbankment` (`u = 16..176 m`)
  const emb = route.edgeById('canalEmbankment');
  if (emb) {
    const step = low ? 16 : 10;
    for (let u = 16; u < emb.length - 12; u += step) {
      const f = edgeFrame(emb, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const wallLat = f.leftOuter + 1.65;
      const wx = f.x - f.rx * wallLat;
      const wz = f.z - f.rz * wallLat;
      if (!isClearOfSakuragiRoads(route, wx, 0.6, wz, 1.0, 5.0)) continue;
      h.at(f.x, f.z, yaw);
      // Granite promenade deck & stone canal balustrade (`side = -1` -> local +X)
      h.box(wallLat + 1.2, 0.25, 0, 3.2, 0.5, step + 0.4, P.graniteLight);
      h.box(wallLat + 2.65, 0.82, 0, 0.48, 0.96, step + 0.2, P.graniteMid);
      h.box(wallLat + 2.65, 1.34, 0, 0.58, 0.16, step + 0.2, P.graniteLight);
      if (!low && Math.floor(u / step) % 2 === 0) {
        // Heritage promenade globe lamp post on the seawall coping
        h.box(wallLat + 2.65, 2.6, 0, 0.22, 2.4, 0.22, P.ironDark);
        batches.glow.push({
          x: f.x - f.rx * (wallLat + 2.65), y: 3.9, z: f.z - f.rz * (wallLat + 2.65),
          yaw, sx: 0.42, sy: 0.42, sz: 0.42,
          color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.9, wx, wz),
        });
      }
    }
  }
}

/** S3: Historic Red-Brick Canal Warehouses framing the southbound warehouse avenue (`s3WarehouseLink`). */
function addBrickWarehouses(h: Harbour, route: NetworkRoute, low: boolean): void {
  const s3 = route.edgeById('s3WarehouseLink');
  if (!s3) return;
  const step = low ? 34 : 24;
  let idx = 0;
  for (let u = 235; u <= s3.length - 68; u += step) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const outer = side < 0 ? f.leftOuter : f.rightOuter;
      const depth = 9.5;
      const bodyLat = outer + 3.2 + depth * 0.5;
      const cx = f.x + f.rx * side * bodyLat;
      const cz = f.z + f.rz * side * bodyLat;
      if (!isClearOfSakuragiRoads(route, cx, 2.0, cz, depth * 0.5 + 1.5, 6.0)) continue;
      const lxSign = -side;
      const faceYaw = side < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
      const w = step - 2.6;
      const hWh = [10.2,12.4,14.6,10.2,12.4][idx%5];

      h.at(f.x, f.z, yaw);
      h.box(lxSign * bodyLat, hWh * 0.5, 0, depth, hWh, w, idx % 2 === 0 ? P.redBrick : P.redBrickDark);
      // Granite plinth & pitched slate-and-terracotta warehouse gable roof
      h.box(lxSign * bodyLat, 0.75, 0, depth + 0.35, 1.5, w + 0.3, P.graniteMid);
      h.box(lxSign * bodyLat, hWh + 0.45, 0, depth + 0.8, 0.9, w + 0.6, P.slateRoof);
      h.box(lxSign * bodyLat, hWh + 1.55, 0, depth * 0.58, 1.3, w + 0.2, P.terracotta);
      // Recessed arched brick loading bays & warm skylight clerestory strip
      const faceX = lxSign * (outer + 3.15);
      h.box(faceX, 2.4, 0, 0.22, 3.4, w - 3.6, P.ironDark);
      h.box(faceX, 6.6, 0, 0.22, 1.6, w - 3.2, P.warmWindow);
      h.panel(faceX+side*0.18,2.54,0,w-2,3.9,'LOBBY_'+['DOCK 04','CANAL ROAST','KURA  STUDIO','RED  BRICK','SEN  MARKET','PIER  06'][idx%6],0xffffff,faceYaw);
      h.panel(faceX+side*0.18,6.43,0,w-1,3.4,idx%3 ? 'FACADE_brick_wide' : 'FACADE_office_wide',0xffffff,faceYaw);
      h.box(faceX+side*0.8,4.59,0,1.9,0.25,w-0.3,idx%3===1 ? P.awningTeal : P.ironDark);
      for (let z=-w/2+0.6;z<w/2;z+=4) h.box(faceX+side*0.3,hWh/2,z,0.7,hWh,0.46,P.graniteMid);
      if (idx%3===0) {
        h.panel(faceX+side*0.72,8.98,0,9.4,1.48,'WAREHOUSE',0xffffff,faceYaw);
        h.box(faceX+side*0.49,8.98,0,0.42,1.6,9.6,P.ironDark);
      } else if (idx%3===1) {
        // A timber loading loft with projecting ridge and exposed hoist.
        h.box(faceX+side*0.5,hWh-1.7,0,1.28,3.4,5.5,P.timberWarm);
        h.box(faceX+side*1.2,hWh-1.7,0,0.2,2.9,3.4,P.ironDark);
        h.box(faceX+side*1.3,hWh+0.24,0,3.4,0.42,0.38,P.timberWarm);
        h.box(faceX+side*2.8,hWh-1,0,0.1,2.5,0.12,P.ironDark);
      } else {
        for (const end of [-1,1]) {
          h.panel(faceX+side*0.74,9.1,end*w/4,5.8,1.68,'BOARD_'+(idx%12),0xffffff,faceYaw);
          h.box(faceX+side*0.48,9.1,end*w/4,0.5,1.87,6,P.timberWarm);
        }
      }
      for (const end of [-1,1]) {
        h.panel(lxSign*bodyLat,5.9,end*(w/2+0.08),depth-0.8,7.4,'FACADE_brick_small',0xffffff,end<0 ? Math.PI : 0);
      }
      idx++;
    }
  }
}

/** Dresses protected straight-road sidewalks behind solid barriers with granite planters, bollards & benches. */
function addPlazaDressing(h: Harbour, route: NetworkRoute, low: boolean): void {
  const s3 = route.edgeById('s3WarehouseLink');
  if (!s3) return;
  const junctions = route.junctions;
  const clearOfJunctions = (wx: number, wz: number) =>
    junctions.every(j => Math.hypot(wx - j.cx, wz - j.cz) >= 28);

  const step = low ? 38 : 26;
  for (let u = 240; u <= s3.length - 74; u += step) {
    const f = edgeFrame(s3, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    for (const side of [-1, 1] as const) {
      const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 1.65;
      const wx = f.x + f.rx * side * lat;
      const wz = f.z + f.rz * side * lat;
      if (!clearOfJunctions(wx, wz)) continue;
      if (!isClearOfSakuragiRoads(route, wx, 0.5, wz, 1.35, 3.6)) continue;
      h.at(wx, wz, yaw);
      // Moulded granite planter bed + low clipped hedge + heritage iron bollards tucked behind barrier
      h.box(0, 0.34, 0, 1.2, 0.68, 3.8, P.graniteLight);
      h.box(0, 0.72, 0, 0.9, 0.42, 3.3, P.foliageGreen);
      for (const bz of [-2.4, 2.4]) {
        h.cylinder(0, 0.42, bz, 0.22, 0.84, P.ironDark);
        h.cylinder(0, 0.88, bz, 0.26, 0.14, P.brassTrim);
      }
      if (!low && Math.floor(u / step) % 2 === 0) {
        // Timber-and-iron old-town bench tucked beside planter
        h.box(side * 0.1, 0.46, 3.4, 0.52, 0.12, 1.6, P.timberWarm);
        for (const lz of [2.75, 4.05]) h.box(side * 0.1, 0.22, lz, 0.48, 0.44, 0.12, P.ironDark);
      }
    }
  }
}

/**
 * Authentic Sakuragi heritage cast-iron & timber gas-style street lanterns + granite bollards
 * along S5 Drawbridge, S6 Depot Hairpin & S6 Canal Return — replacing `roadsideKit` `oldTown`
 * barrel-trees (and placing zero planters/trees on elevated bridge decks!).
 */
function addHeritageLampsAndBollards(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const specs: readonly [string, number][] = [
    ['s5DrawbridgeJump', low ? 38 : 26],
    ['s6DepotHairpin', low ? 34 : 24],
    ['s6CanalReturn', 47],
  ];
  for (const [edgeId, step] of specs) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let u = 18; u <= e.length - 18; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      // Skip directly beside S5 Drawbridge twin towers (`u = 136..180`)
      if (edgeId === 's5DrawbridgeJump' && u >= 134 && u <= 182) continue;
      // Skip deeply sunken quay walls where stone coping already frames the cut
      if (f.y < -0.75) continue;
      const yaw = headingOf(f.tx, f.tz);
      const onBridgeDeck = f.y > 0.65;
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = side * (outer + (onBridgeDeck ? 0.95 : 1.55));
        const wx = f.x + f.rx * lat;
        const wz = f.z + f.rz * lat;
        if (!isClearOfRouteEnvelope(route, wx, f.y + 1.4, wz, onBridgeDeck ? 0.55 : 1.15, 7.2)) continue;

        h.at(wx, wz, yaw, f.y);
        if (onBridgeDeck) {
          // Slim cast-iron heritage bridge parapet lantern mounted cleanly outside the deck coping
          h.box(0, 0.55, 0, 0.42, 1.1, 0.42, P.graniteMid);
          h.cylinder(0, 2.6, 0, 0.14, 3.8, P.ironDark);
          h.box(0, 4.55, 0, 0.44, 0.56, 0.44, P.lanternPaper);
          h.cone(0, 5.02, 0, 0.62, 0.32, P.trussTeal);
          if (!low) {
            batches.glow.push({
              x: wx, y: f.y + 4.55, z: wz, yaw, sx: 0.36, sy: 0.42, sz: 0.36,
              color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.95, wx, wz),
            });
          }
        } else {
          // Ground-level old-town timber-and-iron lantern post with overhanging bracket & granite bollards
          h.box(0, 0.38, 0, 0.62, 0.76, 0.62, P.graniteMid);
          h.cylinder(0, 3.1, 0, 0.18, 5.8, P.ironDark);
          h.box(-side * 0.48, 5.65, 0, 1.05, 0.14, 0.14, P.ironDark);
          h.box(-side * 0.88, 5.32, 0, 0.38, 0.54, 0.38, P.lanternPaper);
          h.cone(-side * 0.88, 5.74, 0, 0.56, 0.28, P.blackTile);
          if (!low) {
            batches.glow.push({
              x: wx + f.rx * side * -0.88, y: f.y + 5.32, z: wz + f.rz * side * -0.88, yaw,
              sx: 0.32, sy: 0.40, sz: 0.32,
              color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.95, wx, wz),
            });
            for (const bz of [-3.2, 3.2]) {
              h.cylinder(0, 0.42, bz, 0.20, 0.84, P.graniteDark);
              h.cylinder(0, 0.88, bz, 0.24, 0.12, P.brassTrim);
            }
          }
        }
      }
    }
  }
}

/** Emits all S0 (Tram Ave), S1 (Old Town), S2 (Market Split) & S3 (Brick Warehouses) assets. */
export function emitSakuragiStreets(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
  anchors?: SakuragiTreeAnchor[],
): void {
  addTramAvenue(h, batches, route, low);
  emitBlossomAvenueTrees(h, route, low, anchors);
  emitPagodaOnWoodedRise(h, batches, low);
  addOldTownAlley(h, route, low);
  emitFestivalLights(h, batches, route, low);
  addMarketSplitDistrict(h, batches, route, low);
  emitSakuragiMarketThreshold(h, batches, route);
  emitCanalEmbankmentPromenade(h, batches, route, low, anchors);
  emitKuraStorehouses(h, route, low, anchors);
  addBrickWarehouses(h, route, low);
  emitMainCanalFramingAndSignals(h, batches, route, low, anchors);
  addPlazaDressing(h, route, low);
  addHeritageLampsAndBollards(h, batches, route, low);
  emitSakuragiCanalThreshold(h, batches, route);
}

/** Street-parked heritage/tuner cars tucked cleanly across S0 Tram Ave, S3 Warehouses & S6 Depot/Canal bays (12+ cars). */
export function sakuragiStreetCars(route: NetworkRoute): DisplayCar[] {
  const [apex, redshift, pixel] = CREWS;
  const models = ['kanjo-hatch', 'arcade-coupe', 'bay-muscle', 'sirocco-gt', 'solstice-gt', 'helios-lt'] as const;
  const crews = [pixel, apex, redshift] as const;
  const cars: DisplayCar[] = [];
  const anchors: readonly [string, number, -1 | 1][] = [
    ['s0TramAve', 42, 1],
    ['s0TramAve', 74, 1],
    ['s0TramAve', 106, 1],
    ['s0TramAve', 138, 1],
    ['s3WarehouseLink', 64, -1],
    ['s3WarehouseLink', 120, -1],
    ['s3WarehouseLink', 180, 1],
    ['s3WarehouseLink', 260, 1],
    ['s3WarehouseLink', 320, -1],
    ['s3WarehouseLink', 380, 1],
    ['s6DepotHairpin', 32, 1],
    ['s6DepotHairpin', 58, 1],
    ['s6CanalReturn', 68, -1],
    ['s6CanalReturn', 124, -1],
    ['s6CanalReturn', 188, 1],
    ['s6CanalReturn', 244, 1],
  ];
  anchors.forEach(([edgeId, u, side], i) => {
    const e = route.edgeById(edgeId);
    if (!e) return;
    const f = edgeFrame(e, Math.min(e.length - 10, u), 0.56, 0.56);
    if (f.y > 1.2 || f.y < -1.0) return;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 3.1);
    const wx = f.x + f.rx * lat;
    const wz = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, wx, f.y + 0.4, wz, 1.9, 4.5)) return;
    cars.push({
      x: wx,
      y: f.y + 0.08,
      z: wz,
      yaw: headingOf(f.tx, f.tz),
      crew: crews[i % crews.length],
      modelId: models[i % models.length],
      wing: i % 3 === 0 ? 'gt' : 'ducktail',
      groupKey: `sakuragi-street-${i % 3}`,
    });
  });
  return cars;
}

/** Spectators, shoppers & canal strollers across Tram Ave, Market Arcade, Warehouses & Tram Depot (empty on gfx=low). */
export function sakuragiSpectators(route: NetworkRoute, low: boolean): KuroganeFigure[] {
  if (low) return [];
  const poses: KuroganeFigure['pose'][] = ['stand', 'cheer', 'film', 'lean', 'point'];
  const list: KuroganeFigure[] = [];
  const clusters: readonly [string, number, number, -1 | 1, number][] = [
    ['s0TramAve', 26, 186, 1, 18],
    ['marketArcade', 22, 148, 1, 14],
    ['canalEmbankment', 22, 166, -1, 14],
    ['s3WarehouseLink', 240, 420, 1, 12],
    ['s6DepotHairpin', 20, 88, 1, 10],
    ['s6CanalReturn', 60, 260, -1, 12],
  ];
  let idx = 0;
  for (const [edgeId, u0, u1, side, count] of clusters) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let k = 0; k < count; k++) {
      const u = u0 + ((u1 - u0) * k) / Math.max(1, count - 1);
      const f = edgeFrame(e, Math.min(e.length - 4, u), 0.56, 0.56);
      if (f.y > 1.5 || f.y < -1.0) continue;
      const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.1 + (k % 2) * 0.8);
      const wx = f.x + f.rx * lat;
      const wz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, wx, f.y + 0.4, wz, 1.3, 3.8)) continue;
      list.push({
        x: wx,
        y: f.y + 0.12,
        z: wz,
        yaw: headingOf(f.tx, f.tz) + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5) + ((k % 3) - 1) * 0.16,
        pose: poses[idx++ % poses.length],
      });
    }
  }
  return list;
}
