// Post-jump coastal headland dressing for Course 2 ("Kurogane Ridge & Viaduct"):
// fills the s5BridgeJump landing flank, s5bCoastalTurn outer cape, and s6Promenade
// east bayfront with over-water resort pavilions, boardwalk lamps, palms, a coastal
// gateway arch, and lit ferry pier gazebos. Visual only, Node-safe.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { emitPalmTree } from '../streetscape';
import {
  isClearOfAllEdges,
  kuroganeWaterClearance,
  KUROGANE_PALETTE as P,
} from './kuroganeCommon';

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Emits a warm illuminated coastal resort pavilion (on stone terrace or over-water pier pilings). */
function emitCapePavilion(
  h: Harbour,
  batches: CityBatches,
  cx: number,
  cz: number,
  yaw: number,
  overWater: boolean,
  variant: number,
  low: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  const w = 18.0;
  const d = 10.4;
  // Pavilion sits on road RIGHT (+rx); in Harbour local coords (yaw=heading), +X points road LEFT (toward road!)
  const faceX = d * 0.5;
  const toW = (lx: number, ly: number, lz: number) => ({
    x: cx + Math.cos(yaw) * lx + Math.sin(yaw) * lz,
    y: ly,
    z: cz - Math.sin(yaw) * lx + Math.cos(yaw) * lz,
  });

  h.at(cx, cz, yaw);
  // Pier pilings (when extending over bay water) or solid basalt headland foundation
  if (overWater) {
    for (const px of [-d * 0.48, 0, d * 0.48]) {
      for (const pz of [-w * 0.44, 0, w * 0.44]) {
        h.cylinder(px, -1.2, pz, 0.72, 3.2, P.steelDark);
      }
    }
  } else {
    h.box(0, -0.5, 0, d + 4.4, 1.8, w + 4.4, P.basaltMid);
  }
  // Raised cedar waterfront boardwalk deck + glass balustrade facing road (+localX)
  h.box(0.6, 0.42, 0, d + 5.2, 0.32, w + 4.0, P.cedar);
  h.box(faceX + 2.9, 0.96, 0, 0.12, 0.92, w + 3.2, P.balconyGlass);
  h.box(faceX + 2.9, 1.44, 0, 0.16, 0.08, w + 3.4, P.brass);

  // Two-storey coastal resort lounge & boutique café massing
  const wallHex = variant % 2 === 0 ? P.plasterCream : P.plasterWarm;
  const awningHex = variant % 2 === 0 ? P.coastalTeal : P.terracotta;
  h.box(-0.6, 2.25, 0, d - 1.2, 3.6, w, wallHex);
  h.box(-1.0, 5.45, 0, d - 2.6, 2.8, w * 0.78, P.plasterLight);
  // Cantilevered mid-deck & overhanging slate roof with brass cornice
  h.box(0.2, 4.15, 0, d + 1.8, 0.28, w + 1.2, P.cedar);
  h.box(faceX + 0.9, 4.72, 0, 0.1, 0.88, w + 0.6, P.balconyGlass);
  h.box(faceX + 0.9, 5.18, 0, 0.14, 0.08, w + 0.8, P.brass);
  h.box(-0.8, 7.05, 0, d - 0.6, 0.42, w * 0.86, P.slateRoof);
  h.box(-0.8, 7.32, 0, d - 0.4, 0.14, w * 0.88, P.brass);

  // Road-facing (+localX) illuminated shopfront glazing & upper resort suites
  const gFace = faceX - 1.2;
  const uFace = -1.0 + (d - 2.6) * 0.5;
  const shopTile = variant % 2 === 0 ? 'CAFE_SEAWALL' : 'SHOP_CAFE';
  for (const dz of [-4.8, 0, 4.8]) {
    h.box(gFace + 0.06, 2.05, dz, 0.22, 2.45, 4.1, P.windowFrame);
    h.panel(gFace + 0.2, 2.05, dz, 3.85, 2.25, dz === 0 ? 'LOBBY_INT' : shopTile, 0xffffff, Math.PI * 0.5);
    if (Math.abs(dz) < 5) {
      h.box(uFace + 0.06, 5.45, dz * 0.85, 0.22, 1.85, 3.6, P.windowFrame);
      h.box(uFace + 0.12, 5.45, dz * 0.85, 0.1, 1.65, 3.35, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
      if (nightMix > 0.15) {
        const gp = toW(uFace + 0.18, 5.45, dz * 0.85);
        batches.glow.push({ x: gp.x, y: gp.y, z: gp.z, yaw, sx: 0.08, sy: 1.45, sz: 3.1, color: glow(P.warmLobby, 0.68 * nightMix) });
      }
    }
  }
  // Approach-facing (-localZ) end facade glazing so arriving cars see lit architecture head-on
  h.box(-0.6, 2.05, -w * 0.5 - 0.04, 5.2, 2.4, 0.22, P.windowFrame);
  h.panel(-0.6, 2.05, -w * 0.5 - 0.18, 4.9, 2.2, 'SHOP_BAKERY', 0xffffff, Math.PI);
  h.box(-1.0, 5.45, -w * 0.39 - 0.04, 4.8, 1.8, 0.22, P.windowFrame);
  h.box(-1.0, 5.45, -w * 0.39 - 0.1, 4.5, 1.6, 0.1, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);

  // Illuminated coastal fascia signboard + striped awning
  h.box(faceX + 0.85, 6.75, 0, 0.28, 1.24, 7.6, P.coastalNavy);
  h.panel(faceX + 1.02, 6.75, 0, 7.3, 1.1, variant % 2 === 0 ? 'MARINA_CLUB' : 'HOTEL_CAPE', 0xffffff, Math.PI * 0.5);
  const stripes = low ? 5 : 7;
  for (let i = 0; i < stripes; i++) {
    const sz = -w * 0.44 + (i + 0.5) * ((w * 0.88) / stripes);
    h.beam([gFace, 3.65, sz], [gFace + 2.1, 3.2, sz], 0.12, i % 2 === 0 ? awningHex : P.awningCream, (w * 0.88) / stripes);
  }

  // Rooftop accent glow strip + warm hospitality deck pool at night
  if (nightMix > 0.15) {
    const rp = toW(faceX + 0.85, 7.38, 0);
    batches.glow.push({
      x: rp.x, y: rp.y, z: rp.z, yaw, sx: 0.16, sy: 0.16, sz: w * 0.78,
      color: cityAccent(variant % 2 === 0 ? P.cyan : P.amber, RENDER.neonBrightness * 1.05, cx, cz),
    });
    const lp = toW(faceX + 2.6, 0.62, 0);
    batches.pools.push({
      x: lp.x, y: lp.y, z: lp.z, yaw, sx: 8.0, sy: 1, sz: w * 0.85,
      color: new THREE.Color(P.warmLobby).multiplyScalar(0.22 * nightMix),
    });
  }
}

/** Emits an over-water timber pier & lit coastal gazebo jutting off the right seawall of s6Promenade. */
function emitBayPierGazebo(
  h: Harbour,
  batches: CityBatches,
  cx: number,
  cz: number,
  yaw: number,
  variant: number,
  low: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  h.at(cx, cz, yaw);
  // Pier pilings & cedar boardwalk finger extending seaward (-localX is road RIGHT / east bay)
  for (const px of [-6.0, 0, 6.0]) {
    for (const pz of [-4.5, 4.5]) {
      h.cylinder(px, -1.3, pz, 0.52, 3.2, P.steelDark);
    }
  }
  h.box(0, 0.35, 0, 16.0, 0.34, 11.4, P.cedar);
  h.box(0, 0.92, -5.5, 15.6, 0.84, 0.12, P.balconyGlass);
  h.box(0, 0.92, 5.5, 15.6, 0.84, 0.12, P.balconyGlass);
  // Open-sided coastal timber gazebo pavilion with pitched roof & warm hanging lantern
  for (const px of [-3.6, 3.6]) {
    for (const pz of [-3.4, 3.4]) {
      h.box(px, 2.35, pz, 0.34, 3.8, 0.34, P.cedarDark);
    }
  }
  h.box(0, 4.35, 0, 9.2, 0.36, 8.8, P.slateRoof);
  h.box(0, 4.82, 0, 6.4, 0.58, 6.0, variant % 2 === 0 ? P.coastalTeal : P.terracotta);
  h.box(0, 5.28, 0, 2.8, 0.42, 2.6, P.brass);
  if (!low) {
    // Low seaside benches around gazebo perimeter
    for (const pz of [-2.4, 2.4]) h.box(0, 0.88, pz, 4.2, 0.14, 0.72, P.plasterCream);
  }
  if (nightMix > 0.15) {
    batches.glow.push({
      x: cx, y: 3.85, z: cz, yaw, sx: 1.1, sy: 0.75, sz: 1.1,
      color: glow(P.warmLobby, 1.35 * nightMix),
    });
    batches.glow.push({
      x: cx, y: 4.58, z: cz, yaw, sx: 8.6, sy: 0.14, sz: 8.2,
      color: cityAccent(variant % 2 === 0 ? P.cyan : P.amber, RENDER.neonBrightness * 0.95, cx, cz),
    });
  }
}

/**
 * Populates the post-jump coastal headland (`s5BridgeJump` landing, `s5bCoastalTurn`,
 * and `s6Promenade` right/bay flank) so the entire final sector feels rich and framed.
 */
export function emitKuroganeHeadland(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s5 = route.edgeById('s5BridgeJump');
  const s5b = route.edgeById('s5bCoastalTurn');
  const s6 = route.edgeById('s6Promenade');

  // 1. Coastal resort pavilions lining the right/outer flank of s5BridgeJump landing & s5bCoastalTurn
  const pavilionAnchors: readonly { edge: typeof s5; u: number; extraLat: number }[] = [
    { edge: s5, u: 406, extraLat: 15.5 },
    { edge: s5b, u: 8, extraLat: 16.5 },
    { edge: s5b, u: 38, extraLat: 15.0 },
    { edge: s5b, u: 72, extraLat: 14.5 },
  ];
  for (let i = 0; i < pavilionAnchors.length; i++) {
    const { edge, u, extraLat } = pavilionAnchors[i];
    if (!edge || u >= edge.length - 4) continue;
    const f = edgeFrame(edge, u, 0.5, 0.5);
    const lat = f.rightOuter + extraLat;
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    if (!isClearOfAllEdges(route, cx, cz, 8.2)) continue;
    const overWater = kuroganeWaterClearance(route, cx, cz) < 2.5;
    emitCapePavilion(h, batches, cx, cz, headingOf(f.tx, f.tz), overWater, i, low);
  }

  // 2. Coastal Promenade Gateway Arch spanning s5bCoastalTurn exit (`u = 76 m`, underside y = 8.4 m!)
  if (s5b && s5b.length > 82) {
    const f = edgeFrame(s5b, 76, 0.5, 0.5);
    const yaw = headingOf(f.tx, f.tz);
    const leftX = f.leftOuter + 1.45;
    const rightX = f.rightOuter + 1.45;
    const midX = (leftX - rightX) * 0.5;
    const span = leftX + rightX + 1.8;
    const clearY = 8.4;
    h.at(f.x, f.z, yaw);
    for (const px of [leftX, -rightX]) {
      h.box(px, 0.75, 0, 1.45, 1.5, 1.65, P.concreteMid);
      h.box(px, clearY * 0.5 + 0.7, 0, 0.82, clearY + 1.4, 0.92, P.plasterLight);
      h.box(px, clearY + 1.55, 0, 1.1, 0.45, 1.2, P.brass);
    }
    h.box(midX, clearY + 1.15, 0.35, span, 0.52, 0.52, P.steelMid);
    h.box(midX, clearY + 0.35, 0.35, span, 0.38, 0.48, P.coastalNavy);
    h.box(midX, clearY + 0.85, -0.05, 11.4, 1.65, 0.38, P.coastalNavy);
    h.panel(midX, clearY + 0.85, -0.28, 10.8, 1.44, 'HOTEL_KURO', 0xffffff, Math.PI);
    batches.glow.push({
      x: f.x - f.rx * midX, y: clearY - 0.06, z: f.z - f.rz * midX, yaw,
      sx: 11.2, sy: 0.16, sz: 0.22,
      color: cityAccent(P.cyan, RENDER.neonBrightness * 1.2, f.x, f.z),
    });
  }

  // 3. Outer boardwalk lamps & coastal palms wrapping s5bCoastalTurn & s6Promenade right seawall
  const emitCoastalRailLamps = (edge: typeof s5, uStart: number, uEnd: number, step: number) => {
    if (!edge) return;
    for (let u = uStart; u <= Math.min(edge.length - 10, uEnd); u += step) {
      const f = edgeFrame(edge, u, 0.5, 0.5);
      const yaw = headingOf(f.tx, f.tz);
      const lat = f.rightOuter + 2.8;
      const lx = f.x + f.rx * lat;
      const lz = f.z + f.rz * lat;
      if (!isClearOfAllEdges(route, lx, lz, 2.2)) continue;
      batches.dark.push({ x: lx, y: 2.35, z: lz, yaw, sx: 0.2, sy: 4.5, sz: 0.2 });
      batches.glow.push({
        x: lx, y: 4.72, z: lz, yaw, sx: 0.42, sy: 0.3, sz: 0.42,
        color: cityAccent(Math.floor(u / step) % 2 === 0 ? P.amber : P.cyan, RENDER.neonBrightness * 1.15, lx, lz),
      });
      if (!low && Math.floor(u / step) % 2 === 0) {
        const px = f.x + f.rx * (lat + 2.6);
        const pz = f.z + f.rz * (lat + 2.6);
        if (kuroganeWaterClearance(route, px, pz) >= 1.0 && isClearOfAllEdges(route, px, pz, 3.6)) {
          emitPalmTree(batches, px, 0, pz, yaw + u * 0.13, 0.94);
        }
      }
    }
  };
  emitCoastalRailLamps(s5b, 12, 84, low ? 34 : 22);
  emitCoastalRailLamps(s6, 22, 340, low ? 48 : 30);

  // 4. Three illuminated over-water pier gazebos jutting into East Kurogane Bay off s6Promenade
  if (s6) {
    const pierUs = [68, 152, 248];
    for (let i = 0; i < pierUs.length; i++) {
      const u = pierUs[i];
      if (u >= s6.length - 25) continue;
      const f = edgeFrame(s6, u, 0.5, 0.5);
      const cx = f.x + f.rx * (f.rightOuter + 14.2);
      const cz = f.z + f.rz * (f.rightOuter + 14.2);
      if (!isClearOfAllEdges(route, cx, cz, 8.5)) continue;
      emitBayPierGazebo(h, batches, cx, cz, headingOf(f.tx, f.tz), i, low);
    }
  }
}
