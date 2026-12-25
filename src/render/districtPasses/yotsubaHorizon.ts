// Golden-hour mid-rise urban perimeter blocks and 360° distant metropolitan skyline ring
// for Course 5 ("Yotsuba Metro Circuit"). Eliminates exposed flat grey ground around S5 Civic
// Plaza, S4 Overpass, and the West/South/East horizons while baking cleanly into the existing
// `yotsuba-structures` Harbour mesh (zero extra draw calls). Node-safe.
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { NetworkCityPlan } from '../cityPlan';
import { SceneryLots } from './sceneryLots';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  isClearOfYotsubaRoads,
  YOTSUBA_CLOCK_TOWER_POS,
  YOTSUBA_PALETTE as P,
  yotsubaHash,
} from './yotsubaCommon';

const styles = ['office','flats','brick','hotel','garage','store'] as const;
const lobbies = ['CENTRAL  /  08','RESIDENCE','CAFE  NISHI','HOTEL  AOI','PARK  24','YOTSUBA  MALL'];
const trims = [P.steelBrushed,P.emeraldShop,P.limestoneLight,P.brassTrim,P.clockGold,P.coralSign];

/** Checks footprint corners + center against every Yotsuba road ribbon & ground cutout. */
function isClearUrbanFootprint(
  route: NetworkRoute,
  cx: number,
  cz: number,
  yaw: number,
  halfW: number,
  halfD: number,
  height: number,
): boolean {
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  for (const sx of [-1, 0, 1]) {
    for (const sz of [-1, 0, 1]) {
      const px = cx + rx * (sx * halfW) + tx * (sz * halfD);
      const pz = cz + rz * (sx * halfW) + tz * (sz * halfD);
      // Keep well clear of the sunken S2 rail trench cutout (x in [330..430], z in [-340..-120])
      if (px >= 324 && px <= 438 && pz >= -346 && pz <= -114) return false;
      // Keep the S4 Overpass -> Clock Tower landing sightline cone unobstructed
      if (px >= 164 && px <= 248 && pz >= 42 && pz <= 168) return false;
      if (!isClearOfYotsubaRoads(route, px, Math.min(height, 14), pz, 4.2, 8.2)) return false;
      if (!isClearOfYotsubaRoads(route, px, 1.5, pz, 4.2, 8.2)) return false;
    }
  }
  return true;
}

/** Emits one crisp golden-hour mid-rise urban block with orientation-aware street fronts & back-alley walls. */
function emitUrbanBlock(
  h: Harbour,
  batches: CityBatches,
  cx: number,
  cz: number,
  yaw: number,
  w: number,
  d: number,
  height: number,
  seed: number,
  low: boolean,
  frontMask: readonly [boolean, boolean, boolean, boolean] = [true, false, false, false],
): void {
  const index = seed % styles.length;
  const style = styles[index], trim = trims[index];
  const wall = style === 'brick' ? P.terracotta : style === 'office' || style === 'garage' ? P.slateShadow : P.limestoneWarm;
  const alleyTile = style === 'brick' ? 'ALLEY_brick' : style === 'garage' ? 'ALLEY_metal' : 'ALLEY_concrete';
  h.at(cx, cz, yaw);
  h.box(0, 2.2, 0, w + 0.5, 4.6, d + 0.5, P.slateDeep);
  h.box(0, 4.55, 0, w + 0.9, 0.36, d + 0.9, trim);
  const body = height - 4.72;
  h.box(0, 4.72 + body / 2, 0, w, body, d, wall);
  const bands = Math.max(1, Math.round(body / 10.5));
  const bandHeight = body / bands;
  // Tangent and outward normal of each elevation in the building frame.
  // Only road-facing sides receive LOBBY entrances; side/rear alleys receive weathered party walls.
  for (let face = 0; face < 4; face++) {
    const angle = face * Math.PI / 2, nx = Math.sin(angle), nz = Math.cos(angle);
    const width = face % 2 ? d : w, offset = (face % 2 ? w : d) / 2;
    const isFront = frontMask[face];
    const tile = isFront ? ('FACADE_' + style + (width < 18 ? '_small' : '_wide')) : alleyTile;
    for (let b = 0; b < bands; b++) {
      h.panel(nx * (offset + 0.06), 4.72 + (b + 0.5) * bandHeight, nz * (offset + 0.06), width - 0.55, bandHeight - 0.12, tile, 0xffffff, angle);
    }
    if (isFront) {
      const bays = Math.ceil(width / 14);
      for (let i = 0; i < bays; i++) {
        const u = (i - (bays - 1) / 2) * width / bays;
        const lobbyIdx = (index + i) % lobbies.length;
        h.panel(nx * (offset + 0.32) + nz * u, 2.24, nz * (offset + 0.32) - nx * u, width / bays - 0.36, 4, 'LOBBY_' + lobbies[lobbyIdx], 0xffffff, angle);
      }
    } else {
      h.panel(nx * (offset + 0.08), 2.24, nz * (offset + 0.08), width - 0.55, 4.1, alleyTile, 0xffffff, angle);
    }
    if (low || !isFront) continue;
    if (style==='flats' || style==='garage') {
      for (let j=0;j<bands*3;j++) {
        const y=4.85+j*bandHeight/3;
        h.box(nx*(offset+0.56),y,nz*(offset+0.56),width-0.8,0.25,1.25,P.limestoneLight,angle);
        if (style==='flats') h.box(nx*(offset+1.12),y+0.52,nz*(offset+1.12),width-0.9,0.89,0.13,P.concourseGlass,angle);
      }
    } else if (style==='office' || style==='hotel') {
      const cols=width<18 ? 3 : 6;
      for (let j=0;j<=cols;j++) {
        const u=(j/cols-0.5)*(width-0.55);
        h.box(nx*(offset+0.19)+nz*u,4.72+body/2,nz*(offset+0.19)-nx*u,0.28,body,0.54,trim,angle);
      }
    }
    h.box(nx*(offset+0.82),4.22,nz*(offset+0.82),style==='hotel' ? width*0.65 : width,0.23,1.58,trim,angle);
  }
  h.box(0,height+0.25,0,w+0.66,0.5,d+0.66,P.slateDeep);
  if (style==='brick' || style==='store') {
    for (let b=1;b<=bands;b++) h.box(0,4.72+b*bandHeight,0,w+0.85,0.35,d+0.85,trim);
  }
  if (style==='office' || style==='hotel') {
    h.box(0,height+1.6,0,w*0.72,2.25,d*0.72,P.skyDeckGlass);
    h.box(0,height+2.9,0,w*0.78,0.38,d*0.78,trim);
  } else {
    h.box(-w*0.18,height+1.55,d*0.12,w*0.36,2.2,d*0.44,P.steelBrushed);
    if (!low) for (const sign of [-1,1]) {
      h.cylinder(w*0.22,height+1,sign*d*0.2,2.1,1,P.steelLight);
      h.cylinder(w*0.22,height+1.5,sign*d*0.2,1.7,0.14,P.steelDark);
    }
  }
  if (seed % 3 !== 0 && !low && height >= 20) {
    batches.glow.push({
      x: cx,
      y: height + 0.9,
      z: cz,
      yaw,
      sx: w * 0.65,
      sy: 0.24,
      sz: 0.24,
      color: cityAccent(P.amberGlow, RENDER.neonBrightness * 0.85, cx, cz),
    });
  }
}

/** Street blocks between the race frontage and the metropolitan silhouette. */
export function emitYotsubaBlocks(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan) {
  const lots = new SceneryLots(route,h,plan);
  lots.block(164,42,248,168); // Overpass landing and clock
  lots.block(324,-346,438,-114); // Railway and its sunken approaches
  lots.block(62,70,160,150); // Public gardens
  for (const [w,d,dx,dz,range] of [[30,22,42,34,215],[16,13,22,21,110],[9,8,9,9,56]]) {
    const halfW = w/2+2, halfD = d/2+2;
    for (let z=-632;z<=392;z+=dz) for (let x=-212;x<=650;x+=dx) {
      if (!lots.free(x,z,halfW,halfD)) continue;
      const dist = lots.distance(x,z);
      if (dist>range) continue;
      const seed = Math.floor(yotsubaHash(x,z,43)*10000);
      let height = 14+3.5*(seed%(dist<60 ? 4 : 8));
      for (const cap of route.definition.yotsubaArea!.heightCaps) {
        if (x+halfW>=cap.minX && x-halfW<=cap.maxX && z+halfD>=cap.minZ && z-halfD<=cap.maxZ)
          height = Math.min(height,cap.maxH-3.2);
      }
      const distant = dist > 95;
      const mask = lots.roadFacingMask(x, z);
      emitUrbanBlock(h, batches, x, z, 0, w, d, height, seed, low || distant, mask);
      // A raised pavement and contrasting apron leave grey service alleys between blocks.
      h.box(0, 0, 0, w + 3.8, 0.4, d + 3.8, P.copingStone);
      lots.block(x - halfW, z - halfD, x + halfW, z + halfD);
    }
  }
}

/**
 * Emits bespoke mid-rise urban infill framing S5 Civic Plaza, S6 Twilight Return, and the West
 * side of S0/S4, plus a lightweight 360° distant metropolitan skyline ring (`r = 430..690 m`)
 * so the golden-hour horizon reads as a complete dense city from every corner.
 */
export function emitYotsubaUrbanBackdrop(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Mid-rise urban infill blocks closing the bare West/South-West/South-East plaza flanks
  const infillBlocks: readonly [number, number, number, number, number, number][] = [
    // South & South-East backdrop behind the 62 m Clock Tower (`[191.6, 136.3]`)
    [255, 198, 0.12, 26, 20, 26],
    [205, 224, 0.0, 30, 18, 22],
    [146, 228, -0.08, 28, 20, 28],
    [82, 224, 0.05, 24, 22, 24],
    [22, 212, 0.0, 26, 20, 30],
    // West flank facing S5 Plaza Chicane & S6 Twilight Return (directly visible in yotsuba-plaza.webp!)
    [-44, 182, 0.0, 24, 26, 26],
    [-76, 126, 0.0, 26, 24, 32],
    [-82, 62, 0.0, 24, 26, 28],
    [-78, -6, 0.0, 26, 24, 24],
    [-84, -76, 0.0, 24, 28, 30],
    [-88, -152, 0.0, 26, 24, 26],
    [-136, 152, 0.08, 28, 24, 36],
    [-142, 74, -0.05, 30, 26, 40],
    [-138, -24, 0.0, 28, 28, 34],
    // East & South-East perimeter framing S4 Overpass Jump & S5 entry
    [304, 152, 0.0, 26, 24, 28],
    [328, 86, 0.06, 28, 22, 32],
    [352, 16, 0.0, 24, 26, 26],
    [455, -88, 0.0, 26, 28, 30],
    [468, -225, 0.0, 28, 26, 34],
    // North perimeter framing S3 Central Station hairpin
    [320, -455, 0.0, 30, 24, 32],
    [418, -468, 0.05, 28, 24, 28],
    [212, -430, 0.0, 26, 24, 30],
    [108, -395, 0.0, 28, 22, 26],
  ];

  for (let i = 0; i < infillBlocks.length; i++) {
    if (low && i % 3 === 2) continue;
    const [cx, cz, yaw, w, d, bh] = infillBlocks[i];
    if (!isClearUrbanFootprint(route, cx, cz, yaw, w * 0.52, d * 0.52, bh)) continue;
    emitUrbanBlock(h, batches, cx, cz, yaw, w, d, bh, i + 3, low);
  }

  // 2. Continuous 360° distant golden-hour skyline silhouette ring (`r = 460..690 m` around circuit center)
  // Low-poly stepped metropolitan towers + warm evening sky-bands: closes every horizon angle cheaply!
  const ringCx = 165;
  const ringCz = -110;
  const towerCount = low ? 34 : 58;
  const [clockX, , clockZ] = YOTSUBA_CLOCK_TOWER_POS;

  for (let i = 0; i < towerCount; i++) {
    const angle = (i / towerCount) * Math.PI * 2 + (yotsubaHash(i, 7, 1) - 0.5) * 0.055;
    const radius = 475 + yotsubaHash(i, 19, 3) * 215;
    const x = ringCx + Math.cos(angle) * radius;
    const z = ringCz + Math.sin(angle) * radius;
    // Keep away from the Clock Tower foreground & any road
    if (Math.hypot(x - clockX, z - clockZ) < 95) continue;
    if (!isClearOfYotsubaRoads(route, x, 10, z, 36, 12)) continue;

    const w = 24 + yotsubaHash(i, 31, 5) * 26;
    const d = 22 + yotsubaHash(i, 43, 7) * 24;
    const th = 36 + Math.pow(yotsubaHash(i, 59, 11), 1.25) * 76;
    const yaw = (i % 2 === 0 ? 0 : Math.PI * 0.5) + (yotsubaHash(i, 71, 13) - 0.5) * 0.25;
    const wall = i % 3 === 0 ? P.slateShadow : i % 3 === 1 ? P.limestoneMid : P.limestoneWarm;

    h.at(x, z, yaw);
    h.box(0, th * 0.5, 0, w, th, d, wall);
    // Stepped upper crown on taller skyline silhouettes
    if (th > 58) {
      h.box(0, th + 6.5, 0, w * 0.68, 13.0, d * 0.68, P.slateDeep);
      h.box(0, th + 0.5, 0, w * 1.02, 1.0, d * 1.02, P.brassTrim);
    }
    // Attach windows to actual faces. Angled strips used to disappear inside the tower.
    const tiers=Math.max(1,Math.round(th/45));
    for (const sign of [-1,1]) for (let j=0;j<tiers;j++) {
      const y=(j+0.5)*th/tiers;
      h.panel(0,y,sign*(d/2+0.12),w-1,th/tiers-0.5,'FACADE_tower',0xffffff,sign<0 ? Math.PI : 0);
      h.panel(sign*(w/2+0.12),y,0,d-1,th/tiers-0.5,'FACADE_tower',0xffffff,sign*Math.PI/2);
    }
    // Subtle aviation red marker atop tallest silhouettes
    if (th > 78) {
      batches.glow.push({
        x,
        y: th + 13.8,
        z,
        yaw: 0,
        sx: 0.9,
        sy: 0.9,
        sz: 0.9,
        color: glow(P.coralSign, RENDER.neonBrightness * 1.2),
      });
    }
  }
}
