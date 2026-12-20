// Golden-hour mid-rise urban perimeter blocks and 360° distant metropolitan skyline ring
// for Course 5 ("Yotsuba Metro Circuit"). Eliminates exposed flat grey ground around S5 Civic
// Plaza, S4 Overpass, and the West/South/East horizons while baking cleanly into the existing
// `yotsuba-structures` Harbour mesh (zero extra draw calls). Node-safe.
import type { NetworkRoute } from '../../track/NetworkRoute';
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

const BLOCK_WALLS = [
  P.limestoneWarm,
  P.creamPlaster,
  P.limestoneLight,
  P.terracotta,
  P.slateShadow,
] as const;

const BLOCK_TRIMS = [
  P.brassTrim,
  P.slateDeep,
  P.charcoalTrim,
  P.steelBrushed,
  P.emeraldShop,
] as const;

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

/** Emits one crisp golden-hour mid-rise urban block with podium, evening window bands & roof plant. */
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
): void {
  const wall = BLOCK_WALLS[seed % BLOCK_WALLS.length];
  const trim = BLOCK_TRIMS[(seed * 3 + 1) % BLOCK_TRIMS.length];
  const isWarmLit = seed % 3 !== 0;

  h.at(cx, cz, yaw);
  // Ground-floor dark arcade plinth + brass fascia band
  h.box(0, 2.2, 0, w + 0.5, 4.6, d + 0.5, P.slateDeep);
  h.box(0, 4.65, 0, w + 0.9, 0.36, d + 0.9, trim);
  // Main mid-rise masonry tower body
  const bodyH = Math.max(8, height - 4.8);
  h.box(0, 4.8 + bodyH * 0.5, 0, w, bodyH, d, wall);
  // Roof cornice parapet & mechanical penthouse
  h.box(0, height + 0.35, 0, w + 0.7, 0.72, d + 0.7, P.slateDeep);
  h.box(-w * 0.14, height + 1.9, d * 0.12, w * 0.44, 2.6, d * 0.42, P.steelBrushed);

  // Horizontal golden-hour glazed window strips on front/back/side faces
  const floors = Math.max(2, Math.min(low ? 4 : 6, Math.floor(bodyH / 4.2)));
  for (let f = 0; f < floors; f++) {
    const fy = 7.0 + f * ((bodyH - 2.6) / floors);
    const glass = (f + seed) % 3 === 0 ? P.warmWindow : P.skyDeckGlass;
    h.box(0, fy, d * 0.5 + 0.08, w * 0.84, 1.55, 0.14, glass);
    h.box(0, fy, -d * 0.5 - 0.08, w * 0.84, 1.55, 0.14, glass);
    if (!low) {
      h.box(w * 0.5 + 0.08, fy, 0, 0.14, 1.55, d * 0.82, glass);
      h.box(-w * 0.5 - 0.08, fy, 0, 0.14, 1.55, d * 0.82, glass);
    }
  }
  if (isWarmLit && !low && height >= 20) {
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
    // Two broad evening window bands facing inward toward the circuit
    const inwardYaw = Math.atan2(ringCx - x, ringCz - z) - yaw;
    const faceR = Math.min(w, d) * 0.5 + 0.2;
    if (!low) {
      for (const frac of [0.42, 0.72]) {
        h.box(
          Math.sin(inwardYaw) * faceR,
          th * frac,
          Math.cos(inwardYaw) * faceR,
          Math.min(w, d) * 0.72,
          4.2,
          0.3,
          (i + Math.round(frac * 10)) % 2 === 0 ? P.warmWindow : P.skyDeckGlass,
          inwardYaw,
        );
      }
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
