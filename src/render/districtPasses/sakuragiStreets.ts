// S0, S1, S2 & S3 District Pass for Course 7 ("Sakuragi Old Town & Canal"):
// - S0: Sakuragi Tram Avenue — parallel West streetcar track bed, overhead heritage tramway catenary poles & wires,
//       Start/Finish brick-and-iron arch portal (`SAKURAGI_START`), and sunlit East old-town shopfronts
// - S1: Old-Town Shop Alley (`s1OldTownEast`) — warm cream & terracotta 2-3 storey shophouses with pitched slate eaves
// - S2: Legal Split #1 (`marketSplit`) — J3 overhead split portal (`MARKET_LEFT` / `MARKET_RIGHT`) + divider prow,
//       covered-awning timber-and-steel Market Arcade sun-canopy over `marketArcade`, and open granite seawall
//       promenade along `canalEmbankment`
// - S3: Red-Brick Warehouse Link (`s3WarehouseLink`) — historic red-brick canal warehouses along the southbound run
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  headingOf,
  isClearOfSakuragiRoads,
  SAKURAGI_PALETTE as P,
  SAKURAGI_TRAM_X,
  SAKURAGI_TRAM_Z_RANGE,
} from './sakuragiCommon';

/** S0: Parallel streetcar track bed (West promenade), tramway catenary portals, Start Arch & East shopfronts. */
function addTramAvenue(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const [z0, z1] = SAKURAGI_TRAM_Z_RANGE;
  const trackLen = z1 - z0;
  const zMid = (z0 + z1) * 0.5;

  // 1. Parallel West tramway granite curb bed & dual steel rails (`x = -13.6 m`, well clear of -8.4 m barrier)
  h.at(SAKURAGI_TRAM_X, zMid, 0);
  h.box(0, 0.08, 0, 4.4, 0.16, trackLen + 4, P.graniteLight);
  h.box(-2.45, 0.22, 0, 0.5, 0.44, trackLen + 4, P.graniteMid);
  h.box(2.45, 0.22, 0, 0.5, 0.44, trackLen + 4, P.graniteMid);
  for (const gauge of [-0.72, 0.72]) {
    h.box(gauge, 0.20, 0, 0.14, 0.14, trackLen + 2, P.railSteel);
  }
  if (!low) {
    for (let z = z0 + 2; z <= z1 - 2; z += 4.5) {
      h.at(SAKURAGI_TRAM_X, z, 0);
      h.box(0, 0.17, 0, 2.2, 0.08, 0.28, P.timberWarm);
    }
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
  const shopSigns = ['SHOP_A', 'SHOP_B', 'SHOP_C'] as const;
  const walls = [P.creamPlaster, P.limestoneWarm, P.redBrick, P.creamPlaster] as const;
  const awnings = [P.awningCoral, P.awningTeal, P.terracotta, P.awningCream] as const;
  const step = low ? 26 : 17;
  let idx = 0;
  for (let z = -176; z <= -34; z += step) {
    if (!isClearOfSakuragiRoads(route, 16.5, 2.0, z, 5.2, 6.0)) continue;
    const w = step - 1.8;
    const hBld = 8.4 + (idx % 3) * 2.4;
    h.at(16.5, z, 0);
    h.box(0, hBld * 0.5, 0, 7.2, hBld, w, walls[idx % walls.length]);
    h.box(0, hBld + 0.4, 0, 7.8, 0.8, w + 0.4, P.slateRoof);
    h.box(-3.65, 1.9, 0, 0.22, 2.4, w - 2.0, P.warmWindow);
    h.box(-4.35, 3.85, 0, 1.6, 0.26, w - 0.6, awnings[idx % awnings.length]);
    h.panel(-3.68, 4.95, 0, Math.min(8.6, w - 2.0), 1.35, shopSigns[idx % shopSigns.length], 0xffffff, -Math.PI * 0.5);
    idx++;
  }
}

/** S1: Sunlit Old-Town Shophouse Alley flanking `s1OldTownEast` (`u = 16..74 m`, clear of J1/J2 blockedArms). */
function addOldTownAlley(h: Harbour, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1OldTownEast');
  if (!s1) return;
  const shopSigns = ['SHOP_B', 'SHOP_A', 'SHOP_C'] as const;
  const walls = [P.creamPlaster, P.terracotta, P.limestoneWarm] as const;
  const step = low ? 22 : 14;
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
      const faceYaw = side < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
      const w = step - 1.5;
      const hBld = 7.6 + (idx % 3) * 2.0;
      h.at(f.x, f.z, yaw);
      h.box(lxSign * bodyLat, hBld * 0.5, 0, depth, hBld, w, walls[idx % walls.length]);
      h.box(lxSign * bodyLat, hBld + 0.35, 0, depth + 0.6, 0.7, w + 0.4, P.slateRoof);
      h.box(lxSign * (outer + 2.35), 1.85, 0, 0.2, 2.2, w - 1.8, P.warmWindow);
      h.box(lxSign * (outer + 1.65), 3.75, 0, 1.5, 0.24, w - 0.6, idx % 2 === 0 ? P.awningCoral : P.awningTeal);
      h.panel(lxSign * (outer + 2.32), 4.85, 0, Math.min(7.8, w - 1.6), 1.3, shopSigns[idx % shopSigns.length], 0xffffff, faceYaw);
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

  // 2. Covered-Awning Sunlit Market Arcade Canopy spanning `marketArcade` (`u = 16..156 m`, underside y = 6.9 m!)
  const arcade = route.edgeById('marketArcade');
  if (arcade) {
    const step = low ? 18 : 11;
    const awningCols = [P.awningCream, P.awningCoral, P.awningCream, P.awningTeal] as const;
    let idx = 0;
    for (let u = 16; u <= arcade.length - 14; u += step) {
      const f = edgeFrame(arcade, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const leftPost = f.leftOuter + 0.95;
      const rightPost = f.rightOuter + 0.95;
      const clearY = 7.0;
      const pLX = f.x - f.rx * leftPost;
      const pLZ = f.z - f.rz * leftPost;
      const pRX = f.x + f.rx * rightPost;
      const pRZ = f.z + f.rz * rightPost;
      if (
        !isClearOfSakuragiRoads(route, pLX, 2.0, pLZ, 0.65, 6.0) ||
        !isClearOfSakuragiRoads(route, pRX, 2.0, pRZ, 0.65, 6.0)
      ) {
        continue;
      }

      h.at(f.x, f.z, yaw);
      h.box(leftPost, clearY * 0.5, 0, 0.42, clearY + 0.3, 0.42, P.timberWarm);
      h.box(-rightPost, clearY * 0.5, 0, 0.42, clearY + 0.3, 0.42, P.timberWarm);
      // Gently arched timber-and-steel roof truss + sunlit fabric awning louvers (`y = 7.05..7.95 m`)
      h.beam([leftPost, clearY, 0], [0, clearY + 1.05, 0], 0.26, P.timberWarm, 0.34);
      h.beam([-rightPost, clearY, 0], [0, clearY + 1.05, 0], 0.26, P.timberWarm, 0.34);
      const clothW = leftPost + rightPost - 1.2;
      h.box(0, clearY + 0.72, 0, clothW, 0.14, step * 0.56, awningCols[idx % awningCols.length]);
      if (!low) {
        // Hanging warm paper lantern glow under every other arcade truss (y = 6.65 m, clear of cars)
        if (idx % 2 === 0) {
          batches.glow.push({
            x: f.x, y: clearY - 0.25, z: f.z, yaw, sx: 0.42, sy: 0.48, sz: 0.42,
            color: cityAccent(P.amberLamp, RENDER.neonBrightness * 0.95, f.x, f.z),
          });
        }
      }

      // Flanking East old-town market stalls/shops (`side = +1`, local -X) outside `marketArcade`
      const shopLat = f.rightOuter + 5.2;
      const sx = f.x + f.rx * shopLat;
      const sz = f.z + f.rz * shopLat;
      if (idx % 2 === 0 && isClearOfSakuragiRoads(route, sx, 2.0, sz, 4.2, 6.0)) {
        h.at(f.x, f.z, yaw);
        h.box(-shopLat, 4.2, 0, 5.6, 8.4, step * 1.45, idx % 4 === 0 ? P.creamPlaster : P.limestoneWarm);
        h.box(-shopLat, 8.65, 0, 6.2, 0.55, step * 1.5, P.slateRoof);
        h.box(-(f.rightOuter + 2.35), 1.9, 0, 0.18, 2.2, step * 1.1, P.warmWindow);
      }
      idx++;
    }
  }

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
      const hWh = 10.2 + (idx % 2) * 2.2;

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
      if (idx % 2 === 0) {
        h.panel(lxSign * (outer + 3.10), 8.6, 0, Math.min(11.5, w - 3.0), 1.65, 'WAREHOUSE', 0xffffff, faceYaw);
      }
      idx++;
    }
  }
}

/** Emits all S0 (Tram Ave), S1 (Old Town), S2 (Market Split) & S3 (Brick Warehouses) assets. */
export function emitSakuragiStreets(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addTramAvenue(h, batches, route, low);
  addOldTownAlley(h, route, low);
  addMarketSplitDistrict(h, batches, route, low);
  addBrickWarehouses(h, route, low);
}
