// K6: Kurogane Span Upgrades, Observatory Headland Plaza, Strait Marina & High-Detail Coastal
// Promenade (Boutique Coastal Hotels with curved glazed corners / recessed loggias, luxury painted
// lobby interiors, Waterfront Terrace Cafés with striped awnings, conical parasols & seating).
// Visual only, Node-safe, baked into the shared Kurogane Harbour mesh + CityBatches.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { emitPalmTree } from '../streetscape';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import { RENDER } from '../renderConfig';
import {
  isClearOfAllEdges,
  kuroganeHash,
  kuroganeWaterClearance,
  KUROGANE_PALETTE as P,
} from './kuroganeCommon';
import { emitKuroganeHeadland } from './kuroganeHeadland';
import { S6_TERRACED_VILLAGE_LOTS } from './kuroganeForest';

const SPIRE_X = -137.0;
const SPIRE_Z = 427.5;
const PYLON_US = [88, 182] as const;

type WorldFn = (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };

export interface YachtMooring {
  x: number;
  z: number;
  yaw: number;
}

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/**
 * Computes water-safe mooring positions alongside K6's Kurogane Strait Marina pontoons
 * so static slips and animated bobbing yachts in `kuroganeMotion.ts` stay aligned.
 */
export function kuroganeMarinaMoorings(route: NetworkRoute): YachtMooring[] {
  const s5 = route.edgeById('s5BridgeJump');
  if (!s5) return [];
  const fLand = edgeFrame(s5, 385, 0.5, 0.5);
  const outX = -fLand.rx;
  const outZ = -fLand.rz;
  const slipYaw = headingOf(outX, outZ);
  const candidates: [number, number][] = [
    [-242, 310],
    [-250, 294],
    [-258, 278],
    [-264, 250],
    [-254, 234],
  ];
  return candidates
    .filter(([x, z]) => kuroganeWaterClearance(route, x, z) <= -4.5 && isClearOfAllEdges(route, x, z, 8.0))
    .map(([x, z]) => ({ x, z, yaw: slipYaw + Math.PI * 0.5 }));
}

function addObservatoryPlazaAndSpanUpgrades(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  // Approaching road from s5BridgeJump arrives from NNW (~yaw 0.42); orient concourse toward incoming traffic
  const concourseYaw = Math.PI + 0.42;
  h.at(SPIRE_X, SPIRE_Z, concourseYaw);
  h.cylinder(0, 0.05, 0, 54.0, 4.8, P.basaltMid);
  h.cylinder(0, 0.3, 0, 50.0, 0.5, P.concrete);
  h.cylinder(0, 0.62, 0, 40.0, 0.42, P.concreteMid);

  // Curved-tier Observatory Visitor Pavilion & glazed concourse wrapping the north/approach face of the Spire
  h.box(0, 2.8, 17.5, 22.0, 4.4, 7.6, P.plasterCream);
  h.box(0, 5.25, 18.2, 24.8, 0.42, 9.6, P.plasterLight);
  h.box(0, 4.98, 18.2, 24.2, 0.14, 9.0, P.cedar);
  h.box(0, 5.56, 22.9, 24.8, 0.14, 0.16, P.brass);
  // Rooftop glass sky-deck railing + brass top rail
  h.box(0, 6.0, 22.4, 23.6, 0.9, 0.1, P.balconyGlass);
  h.box(0, 6.48, 22.4, 23.8, 0.08, 0.14, P.brass);
  // Illuminated architectural frieze facing incoming bridge traffic (+localZ)
  h.box(0, 6.2, 22.8, 10.2, 1.35, 0.28, P.coastalNavy);
  h.panel(0, 6.2, 22.96, 9.8, 1.2, 'HOTEL_KURO', 0xffffff, 0);
  // Panoramic glazed concourse bays + fluted limestone columns along approach plaza
  for (const dx of [-7.0, 0, 7.0]) {
    h.box(dx, 2.55, 21.35, 5.4, 3.2, 0.22, P.windowFrame);
    h.panel(dx, 2.55, 21.5, 5.15, 2.95, 'LOBBY_INT', 0xffffff, 0);
  }
  for (const dx of [-10.4, -3.5, 3.5, 10.4]) {
    h.box(dx, 2.65, 21.9, 0.56, 4.4, 0.56, P.plasterLight);
    h.box(dx, 0.72, 21.9, 0.72, 0.56, 0.72, P.concreteMid);
    h.box(dx, 4.72, 21.9, 0.7, 0.34, 0.7, P.brass);
  }
  // Stepped cedar plaza promenade wings flanking the concourse
  for (const sgn of [-1, 1]) {
    h.box(sgn * 14.5, 0.88, 14.0, 7.2, 0.26, 8.0, P.cedar);
    h.box(sgn * 15.8, 1.48, 17.8, 4.2, 0.9, 0.9, P.plasterLight);
    h.box(sgn * 15.8, 2.04, 17.8, 3.7, 0.45, 0.72, P.mossRock);
  }

  const count = low ? 8 : 14;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.15;
    const bx = SPIRE_X + Math.sin(a) * 24.5;
    const bz = SPIRE_Z + Math.cos(a) * 24.5;
    if (kuroganeWaterClearance(route, bx, bz) > 2.0 && isClearOfAllEdges(route, bx, bz, 3.0)) {
      batches.dark.push({ x: bx, y: 1.9, z: bz, yaw: a, sx: 0.2, sy: 3.1, sz: 0.2 });
      batches.glow.push({ x: bx, y: 3.55, z: bz, yaw: a, sx: 0.32, sy: 0.26, sz: 0.32, color: cityAccent(i % 2 === 0 ? P.amber : P.cyan, RENDER.neonBrightness * 1.15, bx, bz) });
    }
    if (i % 2 === 0) {
      const px = SPIRE_X + Math.sin(a + 0.18) * 21.8;
      const pz = SPIRE_Z + Math.cos(a + 0.18) * 21.8;
      if (kuroganeWaterClearance(route, px, pz) > 2.5 && isClearOfAllEdges(route, px, pz, 3.2)) {
        emitPalmTree(batches, px, 0.55, pz, a, 0.95);
      }
    }
  }
  // Warm hospitality uplights grazing the Spire concourse & lower buttresses at night
  if (nightMix > 0.15) {
    for (const dx of [-7.0, 0, 7.0]) {
      const lx = SPIRE_X + Math.cos(concourseYaw) * dx + Math.sin(concourseYaw) * 22.8;
      const lz = SPIRE_Z - Math.sin(concourseYaw) * dx + Math.cos(concourseYaw) * 22.8;
      batches.glow.push({ x: lx, y: 4.88, z: lz, yaw: concourseYaw, sx: 0.5, sy: 0.1, sz: 0.5, color: glow(0xffe5b8, 1.1 * nightMix) });
    }
    const px = SPIRE_X + Math.sin(concourseYaw) * 25.0;
    const pz = SPIRE_Z + Math.cos(concourseYaw) * 25.0;
    batches.pools.push({ x: px, y: 0.65, z: pz, yaw: concourseYaw, sx: 16.0, sy: 1, sz: 10.0, color: new THREE.Color(P.warmLobby).multiplyScalar(0.2 * nightMix) });
  }

  const s5 = route.edgeById('s5BridgeJump');
  if (!s5) return;
  const fStart = edgeFrame(s5, 0, 0, 0);
  const yaw = headingOf(fStart.tx, fStart.tz);

  for (const u of [5, 258]) {
    const f = edgeFrame(s5, u, 0, 0);
    h.at(f.x, f.z, yaw);
    const w = f.leftOuter + f.rightOuter + 2.0;
    h.box(0, (f.y - 1.0) * 0.5 - 0.6, 0, w, f.y + 0.8, 6.2, P.basaltCap);
    h.box(0, f.y - 1.15, 0, w + 1.2, 0.7, 7.0, P.concrete);
  }

  const washCyan = cityAccent(P.cyan, RENDER.neonBrightness * 1.35, fStart.x, fStart.z);
  for (const uPylon of PYLON_US) {
    const fp = edgeFrame(s5, uPylon, 0, 0);
    const spread = Math.max(fp.leftOuter, fp.rightOuter) + 2.2;
    for (const side of [-1, 1]) {
      batches.glow.push({ x: fp.x + fp.rx * (side * spread), y: 0.4, z: fp.z + fp.rz * (side * spread), yaw, sx: 1.5, sy: 0.26, sz: 1.5, color: washCyan });
    }
  }

  const fm = edgeFrame(s5, 135, 0, 0);
  batches.glow.push({ x: fm.x - fm.rx * 3.8, y: fm.y - 1.25, z: fm.z - fm.rz * 3.8, yaw, sx: 0.55, sy: 0.45, sz: 0.55, color: glow(0xff2c3d, RENDER.neonBrightness * 1.45) });
  batches.glow.push({ x: fm.x + fm.rx * 3.8, y: fm.y - 1.25, z: fm.z + fm.rz * 3.8, yaw, sx: 0.55, sy: 0.45, sz: 0.55, color: glow(0x28ff88, RENDER.neonBrightness * 1.45) });
}

function addStraitMarina(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  const clubX = -205;
  const clubZ = 336;
  const clubYaw = 0.42;
  if (kuroganeWaterClearance(route, clubX, clubZ) >= 2.0 && isClearOfAllEdges(route, clubX, clubZ, 5.5)) {
    h.at(clubX, clubZ, clubYaw);
    // Stone quay + extended cedar boardwalk deck with railing stanchions
    h.box(0, 0.1, 0, 14.2, 0.8, 24.0, P.concreteMid);
    h.box(-1.6, 0.52, 0, 15.2, 0.24, 25.4, P.cedar);
    // Ground-floor clubhouse + stepped upper yacht-club lounge + cantilevered soffits
    h.box(1.4, 2.35, 0, 7.6, 3.6, 18.2, P.plasterCream);
    h.box(0.5, 5.3, 0, 9.0, 2.55, 14.0, P.plasterWarm);
    h.box(-0.6, 6.72, 0, 12.6, 0.36, 17.2, P.concrete);
    h.box(-0.8, 4.18, 0, 11.8, 0.28, 19.8, P.cedar);
    // Upper terrace glass windbreak railing + brass handrail
    h.box(-6.4, 4.78, 0, 0.1, 0.9, 19.2, P.balconyGlass);
    h.box(-6.4, 5.26, 0, 0.14, 0.08, 19.4, P.brass);
    // Crisp illuminated MARINA_CLUB fascia sign facing both road (+localX) and marina (-localX)
    h.box(5.6, 6.95, 0, 0.28, 1.35, 9.2, P.coastalNavy);
    h.panel(5.78, 6.95, 0, 8.9, 1.2, 'MARINA_CLUB', 0xffffff, Math.PI * 0.5);
    h.box(-6.8, 6.95, 0, 0.28, 1.35, 9.2, P.coastalNavy);
    h.panel(-6.98, 6.95, 0, 8.9, 1.2, 'MARINA_CLUB', 0xffffff, -Math.PI * 0.5);

    // Painted ground-floor dining/lounge display windows + striped coastal awning on road side
    for (const dz of [-4.4, 4.4]) {
      h.box(5.22, 2.25, dz, 0.22, 2.4, 5.6, P.windowFrame);
      h.panel(5.36, 2.25, dz, 5.3, 2.2, 'LOBBY_INT', 0xffffff, Math.PI * 0.5);
      h.box(-2.42, 2.25, dz, 0.22, 2.4, 5.6, P.windowFrame);
      h.panel(-2.56, 2.25, dz, 5.3, 2.2, 'SHOP_CAFE', 0xffffff, -Math.PI * 0.5);
    }
    // Striped nautical awning along road apron
    const stripes = low ? 5 : 9;
    for (let i = 0; i < stripes; i++) {
      const sz = -8.2 + (i + 0.5) * (16.4 / stripes);
      const col = i % 2 === 0 ? P.coastalTeal : P.awningCream;
      h.beam([5.2, 3.85, sz], [6.8, 3.45, sz], 0.11, col, 16.4 / stripes);
    }
    for (const dz of [-4.0, 0, 4.0]) {
      h.box(5.02, 5.35, dz, 0.2, 1.65, 2.5, P.windowFrame);
      h.box(5.08, 5.35, dz, 0.1, 1.45, 2.25, dz === 0 && nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
      h.box(5.14, 5.35, dz, 0.07, 1.5, 0.09, P.windowFrame);
    }
    // Wrap-around ±Z end facades (highly visible approaching off s5BridgeJump!) with glazing, balconies & sign
    for (const end of [-1, 1]) {
      const gz = end * 9.12;
      const uz = end * 7.02;
      const rot = end < 0 ? Math.PI : 0;
      h.box(1.4, 2.25, gz, 5.4, 2.4, 0.22, P.windowFrame);
      h.panel(1.4, 2.25, gz + end * 0.14, 5.1, 2.2, end < 0 ? 'SHOP_CAFE' : 'LOBBY_INT', 0xffffff, rot);
      h.box(0.5, 5.35, uz, 5.8, 1.68, 0.22, P.windowFrame);
      h.box(0.5, 5.35, uz + end * 0.08, 5.45, 1.46, 0.1, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
      for (const mx of [-1.2, 1.2]) h.box(0.5 + mx, 5.35, uz + end * 0.14, 0.1, 1.52, 0.08, P.windowFrame);
      h.box(-0.6, 4.78, end * 9.8, 11.4, 0.9, 0.1, P.balconyGlass);
      h.box(-0.6, 5.26, end * 9.8, 11.6, 0.08, 0.14, P.brass);
      if (end < 0) {
        h.box(0.5, 6.95, -8.62, 7.6, 1.28, 0.28, P.coastalNavy);
        h.panel(0.5, 6.95, -8.78, 7.3, 1.14, 'MARINA_CLUB', 0xffffff, Math.PI);
      }
    }
    // Rooftop nautical signal mast & timber sky-pergola
    h.box(0.5, 8.2, -2.5, 0.22, 3.0, 0.22, P.awningCream);
    h.box(0.5, 8.85, -2.5, 2.4, 0.1, 0.1, P.awningCream);
    if (!low) {
      for (let pz = -5.2; pz <= 5.2; pz += 1.75) {
        h.box(-1.6, 6.92, pz, 4.6, 0.14, 0.18, P.cedar);
      }
      // Two quay parasols with round tables on the marina deck
      for (const pz of [-5.2, 5.2]) {
        h.box(-5.8, 1.55, pz, 0.09, 2.5, 0.09, P.awningCream);
        h.box(-5.8, 1.05, pz, 1.35, 0.1, 1.35, P.plasterLight);
      }
      h.parasol(-5.8, P.coastalTeal);
    }
    const waterNx = -Math.cos(clubYaw);
    const waterNz = Math.sin(clubYaw);
    const marCyan = cityAccent(P.cyan, RENDER.neonBrightness * 0.95, clubX, clubZ);
    batches.glow.push({ x: clubX - waterNx * 5.4, y: 6.88, z: clubZ - waterNz * 5.4, yaw: clubYaw, sx: 0.18, sy: 0.18, sz: 13.0, color: marCyan });
    if (nightMix > 0.15) {
      batches.pools.push({ x: clubX - Math.sin(clubYaw) * 11.5, y: 0.55, z: clubZ - Math.cos(clubYaw) * 11.5, yaw: clubYaw, sx: 9.0, sy: 1, sz: 7.0, color: new THREE.Color(P.warmLobby).multiplyScalar(0.18 * nightMix) });
    }
  }

  // Secondary Boathouse & Quay Promenade Lamp Row filling the wide concrete apron alongside s5BridgeJump landing!
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) {
    const fBoat = edgeFrame(s5, 360, 0.5, 0.5);
    const boatYaw = headingOf(fBoat.tx, fBoat.tz);
    const bx = fBoat.x + fBoat.rx * 25.5;
    const bz = fBoat.z + fBoat.rz * 25.5;
    if (kuroganeWaterClearance(route, bx, bz) >= 2.2 && isClearOfAllEdges(route, bx, bz, 6.5)) {
      h.at(bx, bz, boatYaw);
      h.box(0, 0.18, 0, 12.6, 0.55, 22.0, P.concreteMid);
      h.box(0, 0.48, 0, 11.6, 0.16, 20.8, P.cedar);
      h.box(-0.6, 2.25, 0, 7.2, 3.4, 15.8, P.plasterCream);
      h.beam([-5.0, 4.1, 0], [4.4, 4.1, 0], 0.28, P.coastalTeal, 17.6);
      h.box(-0.6, 4.55, 0, 4.2, 0.9, 16.4, P.coastalNavy);
      // Road-facing (+localX), water-facing (-localX) & approaching (-localZ) glazed boathouse bays + awning
      for (const dz of [-4.2, 4.2]) {
        h.box(3.02, 2.15, dz, 0.22, 2.35, 5.2, P.windowFrame);
        h.panel(3.16, 2.15, dz, 4.95, 2.15, dz < 0 ? 'CAFE_SEAWALL' : 'SHOP_CAFE', 0xffffff, Math.PI * 0.5);
        h.box(-4.22, 2.15, dz, 0.22, 2.35, 5.2, P.windowFrame);
        h.panel(-4.36, 2.15, dz, 4.95, 2.15, 'SHOP_CAFE', 0xffffff, -Math.PI * 0.5);
      }
      h.box(-0.6, 2.15, -7.92, 4.8, 2.35, 0.22, P.windowFrame);
      h.panel(-0.6, 2.15, -8.06, 4.55, 2.15, 'SHOP_BAKERY', 0xffffff, Math.PI);
      h.box(3.2, 3.75, 0, 0.26, 1.15, 7.8, P.coastalNavy);
      h.panel(3.36, 3.75, 0, 7.5, 1.02, 'MARINA_CLUB', 0xffffff, Math.PI * 0.5);
      const stripes = low ? 5 : 7;
      for (let i = 0; i < stripes; i++) {
        const sz = -7.2 + (i + 0.5) * (14.4 / stripes);
        h.beam([3.0, 3.35, sz], [4.6, 2.95, sz], 0.11, i % 2 === 0 ? P.terracotta : P.awningCream, 14.4 / stripes);
      }
      if (nightMix > 0.15) {
        batches.pools.push({ x: bx - fBoat.rx * 4.5, y: 0.5, z: bz - fBoat.rz * 4.5, yaw: boatYaw, sx: 7.5, sy: 1, sz: 14.0, color: new THREE.Color(P.warmLobby).multiplyScalar(0.18 * nightMix) });
      }
    }

    // Coastal quay boardwalk lamps & palms lining both shoulders of the s5BridgeJump landing headland
    for (const u of [332, 356, 380, 404, 428]) {
      const fl = edgeFrame(s5, u, 0.5, 0.5);
      const lyaw = headingOf(fl.tx, fl.tz);
      for (const side of [-1, 1]) {
        const off = side > 0 ? fl.rightOuter + 8.5 : -(fl.leftOuter + 9.5);
        const lx = fl.x + fl.rx * off;
        const lz = fl.z + fl.rz * off;
        if (kuroganeWaterClearance(route, lx, lz) < 2.2 || !isClearOfAllEdges(route, lx, lz, 4.2)) continue;
        batches.dark.push({ x: lx, y: 2.1, z: lz, yaw: lyaw, sx: 0.2, sy: 4.0, sz: 0.2 });
        batches.glow.push({
          x: lx, y: 4.18, z: lz, yaw: lyaw, sx: 0.36, sy: 0.28, sz: 0.36,
          color: cityAccent(side > 0 ? P.amber : P.cyan, RENDER.neonBrightness * 1.15, lx, lz),
        });
        if (u === 356 || u === 404) {
          const px = fl.x + fl.rx * (off + side * 4.5);
          const pz = fl.z + fl.rz * (off + side * 4.5);
          if (kuroganeWaterClearance(route, px, pz) >= 2.5 && isClearOfAllEdges(route, px, pz, 5.0)) {
            emitPalmTree(batches, px, 0, pz, lyaw + u * 0.1, 0.92);
          }
        }
      }
    }

    // Waterfront Terrace Resort Villas on east peninsula left of s5BridgeJump landing (-localX faces road!)
    for (const u of [348, 386]) {
      const fv = edgeFrame(s5, u, 0.5, 0.5);
      const vyaw = headingOf(fv.tx, fv.tz);
      const vx = fv.x - fv.rx * 28.0;
      const vz = fv.z - fv.rz * 28.0;
      if (kuroganeWaterClearance(route, vx, vz) < 4.5 || !isClearOfAllEdges(route, vx, vz, 9.5)) continue;
      const toW: WorldFn = (lx, ly, lz) => ({ x: vx - fv.rx * lx + fv.tx * lz, y: ly, z: vz - fv.rz * lx + fv.tz * lz });
      h.at(vx, vz, vyaw);
      const vw = 21.0;
      const vd = 11.4;
      const isVilla = u === 348;
      // Cedar waterside deck + 2-storey plaster resort villa + overhanging slate roof with brass cornice
      h.box(0, 0.22, 0, vd + 4.4, 0.42, vw + 3.2, P.cedar);
      h.box(0.6, 3.6, 0, vd - 1.2, 6.8, vw, isVilla ? P.plasterCream : P.plasterSage);
      h.box(0.6, 7.22, 0, vd + 0.4, 0.45, vw + 0.8, P.slateRoof);
      h.box(0.6, 7.55, 0, vd + 0.5, 0.14, vw + 0.9, P.brass);
      // Road-facing (-localX) balconies, glazing, striped awning & illuminated fascia + bay-facing (+localX) windows
      const rFace = -(vd * 0.5 - 0.6);
      const bFace = vd * 0.5 + 0.6;
      for (const dz of [-5.2, 0, 5.2]) {
        h.box(rFace - 0.04, 1.95, dz, 0.22, 2.5, 4.4, P.windowFrame);
        h.panel(rFace - 0.18, 1.95, dz, 4.15, 2.3, isVilla ? 'LOBBY_INT' : 'SHOP_CAFE', 0xffffff, -Math.PI * 0.5);
        h.box(rFace - 0.04, 5.25, dz, 0.22, 1.9, 4.2, P.windowFrame);
        const lit = nightMix > 0.15 && (dz !== 0 || isVilla);
        h.box(rFace - 0.1, 5.25, dz, 0.1, 1.7, 3.95, lit ? P.warmWindow : P.curtainGlass);
        h.box(bFace + 0.04, 5.25, dz, 0.2, 1.85, 4.0, P.windowFrame);
        h.box(bFace + 0.1, 5.25, dz, 0.1, 1.65, 3.75, lit ? P.warmWindow : P.curtainGlass);
        if (lit) {
          const gp = toW(rFace - 0.16, 5.25, dz);
          batches.glow.push({ x: gp.x, y: gp.y, z: gp.z, yaw: vyaw, sx: 0.06, sy: 1.4, sz: 3.4, color: glow(P.warmLobby, 0.54 * nightMix) });
        }
      }
      // Wrap-around ±localZ end walls (visible approaching off s5BridgeJump!)
      for (const end of [-1, 1]) {
        const ez = end * (vw * 0.5 + 0.02);
        h.box(0.6, 1.95, ez, 5.0, 2.35, 0.22, P.windowFrame);
        h.panel(0.6, 1.95, ez + end * 0.14, 4.7, 2.15, 'SHOP_CAFE', 0xffffff, end < 0 ? Math.PI : 0);
        h.box(0.6, 5.25, ez, 5.2, 1.85, 0.22, P.windowFrame);
        h.box(0.6, 5.25, ez + end * 0.08, 4.9, 1.65, 0.1, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
      }
      h.box(rFace - 0.65, 3.65, 0, 1.5, 0.24, vw + 0.4, P.plasterLight);
      h.box(rFace - 1.32, 4.2, 0, 0.1, 0.9, vw, P.balconyGlass);
      h.box(rFace - 1.32, 4.68, 0, 0.14, 0.08, vw + 0.1, P.cedar);
      h.box(rFace - 0.3, 6.75, 0, 0.28, 1.24, 6.6, P.coastalNavy);
      h.panel(rFace - 0.46, 6.75, 0, 6.3, 1.1, isVilla ? 'HOTEL_CAPE' : 'CAFE_SUNSET', 0xffffff, -Math.PI * 0.5);
    }
  }

  // Three floating timber boat slips jutting into the strait
  const slips: [number, number][] = [[-234, 304], [-242, 288], [-250, 272]];
  const slipYaw = 2.01;
  for (let i = 0; i < slips.length; i++) {
    const [sx, sz] = slips[i];
    if (!isClearOfAllEdges(route, sx, sz, 6.0)) continue;
    h.at(sx, sz, slipYaw);
    h.box(0, -1.35, 0, 2.4, 0.35, 20.0, P.cedar);
    for (const pz of [-8, 0, 8]) {
      for (const px of [-1.0, 1.0]) {
        h.cylinder(px, -1.65, pz, 0.32, 3.2, P.steelDark);
      }
    }
    if (!low || i % 2 === 0) {
      batches.glow.push({ x: sx + Math.sin(slipYaw) * 8.2, y: -0.75, z: sz + Math.cos(slipYaw) * 8.2, yaw: slipYaw, sx: 0.24, sy: 0.34, sz: 0.24, color: cityAccent(P.amber, RENDER.neonBrightness * 1.15, sx, sz) });
    }
  }
}

/** Emits a framed sliding-glass balcony window bay facing `-localX` (toward s6Promenade road). */
function emitPromenadeBay(
  h: Harbour, batches: CityBatches, toWorld: WorldFn, yaw: number,
  faceX: number, cy: number, cz: number, bayW: number, bayH: number, lit: boolean, warm: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  h.box(faceX - 0.05, cy, cz, 0.2, bayH + 0.18, bayW + 0.18, P.windowFrame);
  const glassHex = lit && nightMix > 0.15 ? (warm ? P.warmWindow : P.coolWindow) : P.curtainGlass;
  h.box(faceX - 0.1, cy, cz, 0.1, bayH - 0.08, bayW - 0.08, glassHex);
  // Dual mullions creating realistic 3-panel sliding balcony doors
  for (const sgn of [-0.18, 0.18]) {
    h.box(faceX - 0.14, cy, cz + sgn * bayW, 0.07, bayH, 0.08, P.windowFrame);
  }
  h.box(faceX - 0.14, cy + bayH * 0.26, cz, 0.07, 0.07, bayW, P.windowFrame);
  if (lit && nightMix > 0.15) {
    const col = glow(warm ? P.warmLobby : 0xd2e8f8, (warm ? 0.56 : 0.4) * (0.35 + 0.65 * nightMix));
    for (const sgn of [-1, 1]) {
      const p = toWorld(faceX - 0.15, cy, cz + sgn * (bayW * 0.25));
      batches.glow.push({ x: p.x, y: p.y, z: p.z, yaw, sx: 0.06, sy: bayH * 0.72, sz: bayW * 0.36, color: col });
    }
  }
}

/** Emits a double-sided illuminated vertical blade sign projecting toward `-localX` (roadside). */
function emitPromenadeBlade(h: Harbour, faceX: number, cy: number, cz: number, reach: number, height: number, label: string): void {
  const cx = faceX - 0.35 - reach * 0.5;
  h.box(cx, cy, cz, reach, height, 0.2, P.steelDark);
  for (const dy of [-height * 0.34, height * 0.34]) {
    h.box(faceX - 0.22, cy + dy, cz, 0.45, 0.1, 0.1, P.bronze);
  }
  h.panel(cx, cy, cz - 0.11, reach - 0.1, height - 0.1, label, 0xffffff, Math.PI);
  h.panel(cx, cy, cz + 0.11, reach - 0.1, height - 0.1, label, 0xffffff, 0);
}

/** Emits an upscale Boutique Coastal Hotel (alternating Curved Glass Corner & Limestone Loggia styles). */
function emitPromenadeHotel(
  h: Harbour, batches: CityBatches, toWorld: WorldFn,
  cx: number, cz: number, yaw: number, idx: number, w: number, d: number, faceX: number, low: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  const curvedCorner = idx % 4 === 0;
  const floors = 4 + (idx % 2);
  const lobbyH = 4.5;
  const flH = 3.15;
  const bodyH = lobbyH + (floors - 1) * flH;
  const wallHex = curvedCorner ? P.plasterCream : P.plasterWarm;
  const trimHex = curvedCorner ? P.brass : P.bronze;

  // 1. Double-height luxury lobby colonnade with sculpted column plinths, capitals & painted LOBBY_INT
  h.box(0.55, lobbyH * 0.5, 0, d - 1.1, lobbyH, w, P.concreteDark);
  const lobbyBays = 5;
  for (let i = 0; i <= lobbyBays; i++) {
    const pz = -w * 0.46 + (i / lobbyBays) * (w * 0.92);
    h.box(faceX - 0.18, lobbyH * 0.5, pz, 0.62, lobbyH, 0.62, P.plasterLight);
    h.box(faceX - 0.18, 0.34, pz, 0.78, 0.68, 0.78, P.concreteMid);
    h.box(faceX - 0.18, lobbyH - 0.24, pz, 0.76, 0.44, 0.76, trimHex);
  }
  for (let i = 0; i < lobbyBays; i++) {
    const bz = -w * 0.46 + ((i + 0.5) / lobbyBays) * (w * 0.92);
    const baySpan = (w * 0.92) / lobbyBays - 0.88;
    if (i === 2) {
      // Grand central glazed hotel entry doors + brass transom + warm hospitality light pool
      h.box(faceX - 0.04, 1.6, bz, 0.24, 3.2, baySpan + 0.16, P.windowFrame);
      h.panel(faceX - 0.18, 1.65, bz, baySpan - 0.06, 2.95, 'LOBBY_INT', 0xffffff, -Math.PI * 0.5);
      h.box(faceX - 0.22, 1.6, bz, 0.08, 3.05, 0.1, P.brass);
      if (nightMix > 0.15) {
        const lp = toWorld(faceX - 2.6, 0.34, bz);
        batches.pools.push({ x: lp.x, y: lp.y, z: lp.z, yaw, sx: 8.5, sy: 1, sz: 8.5, color: new THREE.Color(P.warmLobby).multiplyScalar(0.2 * nightMix) });
      }
    } else {
      h.box(faceX - 0.04, 2.1, bz, 0.22, 3.15, baySpan + 0.12, P.windowFrame);
      h.panel(faceX - 0.18, 2.1, bz, baySpan - 0.08, 2.95, 'LOBBY_INT', 0xffffff, -Math.PI * 0.5);
    }
  }

  // Cantilevered brass-trimmed porte-cochère canopy + illuminated hotel fascia board above canopy
  h.box(faceX - 1.75, lobbyH + 0.16, 0, 3.8, 0.42, 8.6, P.plasterLight);
  h.box(faceX - 1.75, lobbyH - 0.08, 0, 3.4, 0.14, 8.2, P.cedar);
  h.box(faceX - 3.68, lobbyH + 0.16, 0, 0.12, 0.28, 8.7, trimHex);
  h.box(faceX - 3.55, lobbyH + 1.02, 0, 0.28, 1.38, 6.8, P.coastalNavy);
  h.panel(faceX - 3.71, lobbyH + 1.02, 0, 6.5, 1.24, curvedCorner ? 'HOTEL_KURO' : 'HOTEL_CAPE', 0xffffff, -Math.PI * 0.5);
  if (nightMix > 0.15) {
    for (const dz of [-2.6, 0, 2.6]) {
      const cp = toWorld(faceX - 2.0, lobbyH - 0.18, dz);
      batches.glow.push({ x: cp.x, y: cp.y, z: cp.z, yaw, sx: 0.48, sy: 0.1, sz: 0.48, color: glow(0xffe5b8, 1.05 * nightMix) });
    }
  }

  // 2. Upper floors: curved glazed corner towers OR sculpted recessed loggias with vertical fins
  const upperH = bodyH - lobbyH;
  h.box(0.85, lobbyH + upperH * 0.5, 0, d - 1.7, upperH, w - 0.6, wallHex);
  if (curvedCorner) {
    // Rounded panoramic bayfront glass drums wrapping both front corners (inspired by Shinkai marinaHotel!)
    for (const end of [-1, 1]) {
      const czDrum = end * (w * 0.5 - 1.35);
      h.cylinder(faceX + 0.75, lobbyH + upperH * 0.5, czDrum, 2.75, upperH, P.curtainGlass);
      for (let fl = 0; fl <= floors - 1; fl++) {
        h.cylinder(faceX + 0.75, lobbyH + fl * flH + 0.12, czDrum, 3.15, 0.28, P.plasterLight);
        h.cylinder(faceX + 0.75, lobbyH + fl * flH + 0.16, czDrum, 3.22, 0.1, P.brass);
      }
    }
  }

  const roomCols = 4;
  const innerSpan = curvedCorner ? w - 6.0 : w - 2.4;
  const roomStep = innerSpan / roomCols;
  for (let fl = 0; fl < floors - 1; fl++) {
    const fy = lobbyH + fl * flH;
    // Projecting balcony slab + bronze drip edge + smoked glass railing + stanchions
    h.box(faceX - 0.32, fy + 0.12, 0, 1.95, 0.26, innerSpan + 1.8, P.plasterLight);
    h.box(faceX - 1.28, fy + 0.12, 0, 0.1, 0.16, innerSpan + 1.85, trimHex);
    h.box(faceX - 1.2, fy + 0.68, 0, 0.1, 0.94, innerSpan + 1.4, P.balconyGlass);
    h.box(faceX - 1.2, fy + 1.18, 0, 0.14, 0.08, innerSpan + 1.5, P.cedar);
    // Vertical architectural privacy dividers & cedar sun-louvre screens between suites
    for (let c = 0; c <= roomCols; c++) {
      const dz = -innerSpan * 0.5 + c * roomStep;
      h.box(faceX - 0.3, fy + flH * 0.5, dz, 1.82, flH, 0.28, P.concreteMid);
      h.box(faceX - 1.22, fy + flH * 0.5, dz, 0.14, flH, 0.14, trimHex);
    }
    for (let c = 0; c < roomCols; c++) {
      const dz = -innerSpan * 0.5 + (c + 0.5) * roomStep;
      const hRoom = kuroganeHash(cx + c * 9, cz + fl * 17, idx);
      emitPromenadeBay(h, batches, toWorld, yaw, faceX + 0.08, fy + 1.58, dz, roomStep * 0.68, 2.15, hRoom > 0.38, hRoom > 0.52);
      // Warm balcony soffit recessed light on occupied suites at night
      if (!low && nightMix > 0.15 && hRoom > 0.52) {
        const bp = toWorld(faceX - 0.72, fy + flH - 0.08, dz);
        batches.glow.push({ x: bp.x, y: bp.y, z: bp.z, yaw, sx: 0.24, sy: 0.08, sz: 0.24, color: glow(P.warmLobby, 0.9 * nightMix) });
      }
    }
  }

  // 3. Approaching & receding end-wall articulation (vertical bronze fins, side Juliet balconies & glazing!)
  for (const end of [-1, 1]) {
    const endZ = end * (w * 0.5 - 0.25);
    for (let fl = 0; fl < floors - 1; fl++) {
      const fy = lobbyH + fl * flH;
      h.box(0.5, fy + 0.12, endZ + end * 0.14, d - 1.5, 0.24, 0.42, P.plasterLight);
      for (const dx of [-1.8, 2.2]) {
        h.box(dx, fy + 1.55, endZ, 2.35, 1.95, 0.2, P.windowFrame);
        h.box(dx, fy + 1.55, endZ + end * 0.08, 2.1, 1.72, 0.1, P.curtainGlass);
        h.box(dx, fy + 1.55, endZ + end * 0.14, 0.09, 1.78, 0.08, P.windowFrame);
        h.box(dx, fy + 0.62, endZ + end * 0.42, 2.55, 0.85, 0.1, P.balconyGlass);
        h.box(dx, fy + 1.06, endZ + end * 0.42, 2.6, 0.08, 0.14, trimHex);
      }
    }
    if (!low) {
      // Full-height vertical bronze architectural fin accent on end facade
      h.box(0.2, lobbyH + upperH * 0.5, endZ + end * 0.32, 0.24, upperH + 0.6, 0.55, trimHex);
    }
  }

  // 3b. Bay-facing rear facade (+localX, directly visible across Kurogane Strait from s5BridgeJump!)
  const backX = d * 0.5;
  // Ground-floor bayfront colonnade & illuminated café/lounge windows
  for (const bz of [-w * 0.32, 0, w * 0.32]) {
    h.box(backX + 0.04, 2.1, bz, 0.22, 2.95, w * 0.24, P.windowFrame);
    h.panel(backX + 0.18, 2.1, bz, w * 0.22, 2.75, bz === 0 ? 'LOBBY_INT' : 'SHOP_CAFE', 0xffffff, Math.PI * 0.5);
  }
  // Upper-floor bayfront cantilevered balconies, warm lit suite glazing & vertical architectural fins
  for (let fl = 0; fl < floors - 1; fl++) {
    const fy = lobbyH + fl * flH;
    h.box(backX + 0.38, fy + 0.12, 0, 1.15, 0.24, w - 0.8, P.plasterLight);
    h.box(backX + 0.92, fy + 0.66, 0, 0.1, 0.92, w - 1.1, P.balconyGlass);
    h.box(backX + 0.92, fy + 1.15, 0, 0.14, 0.08, w - 1.0, trimHex);
    for (let c = 0; c < roomCols; c++) {
      const dz = -innerSpan * 0.5 + (c + 0.5) * roomStep;
      const hBay = kuroganeHash(cx + c * 13, cz + fl * 19, idx + 7);
      const lit = hBay > 0.36 && nightMix > 0.15;
      const warm = hBay > 0.48;
      h.box(backX + 0.04, fy + 1.56, dz, 0.2, 2.1, roomStep * 0.72, P.windowFrame);
      h.box(backX + 0.1, fy + 1.56, dz, 0.1, 1.9, roomStep * 0.66, lit ? (warm ? P.warmWindow : P.coolWindow) : P.curtainGlass);
      if (lit) {
        const gp = toWorld(backX + 0.16, fy + 1.56, dz);
        batches.glow.push({ x: gp.x, y: gp.y, z: gp.z, yaw, sx: 0.06, sy: 1.55, sz: roomStep * 0.54, color: glow(warm ? P.warmLobby : 0xd2e8f8, (warm ? 0.56 : 0.4) * nightMix) });
      }
    }
  }
  for (const pz of [-w * 0.46, 0, w * 0.46]) {
    h.box(backX + 0.24, lobbyH + upperH * 0.5, pz, 0.45, upperH + 0.5, 0.36, trimHex);
  }
  if (!low && nightMix > 0.15) {
    const bp = toWorld(backX + 0.2, bodyH + 0.84, 0);
    batches.glow.push({ x: bp.x, y: bp.y, z: bp.z, yaw, sx: 0.14, sy: 0.12, sz: w * 0.78, color: glow(P.warmLobby, 0.72 * nightMix) });
  }

  // 4. Stepped glass penthouse crown, slatted cedar roof pergola & architectural top fins
  h.box(0.5, bodyH + 0.36, 0, d - 0.6, 0.72, w + 0.1, P.slateRoof);
  h.box(0.5, bodyH + 0.76, 0, d - 0.4, 0.16, w + 0.25, trimHex);
  h.box(1.5, bodyH + 1.65, 0, d - 4.4, 2.6, w * 0.62, P.curtainGlass);
  h.box(1.5, bodyH + 3.05, 0, d - 3.6, 0.35, w * 0.68, P.plasterLight);
  if (!low) {
    // Timber sky-pergola trellis with warm rooftop ambient lantern accents
    for (let pz = -w * 0.3; pz <= w * 0.3; pz += 1.9) {
      h.box(faceX + 0.6, bodyH + 2.9, pz, 3.2, 0.16, 0.22, P.cedar);
    }
    for (const sgn of [-1, 1]) {
      h.box(faceX + 0.6, bodyH + 1.85, sgn * w * 0.3, 0.22, 2.1, 0.22, P.bronze);
    }
    // Subtle rooftop architectural parapet accent light
    if (nightMix > 0.15) {
      const rp = toWorld(faceX - 0.2, bodyH + 0.86, 0);
      batches.glow.push({ x: rp.x, y: rp.y, z: rp.z, yaw, sx: 0.14, sy: 0.12, sz: w * 0.72, color: glow(P.warmLobby, 0.72 * nightMix) });
    }
  }
  emitPromenadeBlade(h, faceX, lobbyH + 3.2, -w * 0.44, 1.25, 2.8, curvedCorner ? 'BLADE_CAFE' : 'BLADE_AUTO');
}

/** Emits a lively Waterfront Terrace Café & Lounge with striped awnings, conical parasols & bistro decks. */
function emitPromenadeCafe(
  h: Harbour, batches: CityBatches, toWorld: WorldFn,
  cx: number, cz: number, yaw: number, idx: number, w: number, d: number, faceX: number, low: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  const floors = 2 + (idx % 2);
  const cafeH = 3.85;
  const upperH = (floors - 1) * 3.15;
  const bodyH = cafeH + upperH;
  const isSeawall = idx % 4 === 1;
  const awningAccent = isSeawall ? P.terracotta : P.coastalTeal;

  // 1. Extended raised cedar boardwalk dining terrace with glass balustrade & visible street-side parasols!
  h.box(faceX - 2.3, 0.32, 0, 5.2, 0.26, w + 1.6, P.cedar);
  h.box(faceX - 4.8, 0.84, -w * 0.28, 0.12, 0.94, w * 0.4, P.balconyGlass);
  h.box(faceX - 4.8, 0.84, w * 0.28, 0.12, 0.94, w * 0.4, P.balconyGlass);
  h.box(faceX - 4.8, 1.34, -w * 0.28, 0.16, 0.08, w * 0.42, P.cedar);
  h.box(faceX - 4.8, 1.34, w * 0.28, 0.16, 0.08, w * 0.42, P.cedar);
  for (const pz of [-w * 0.46, -w * 0.08, w * 0.08, w * 0.46]) {
    h.box(faceX - 4.8, 0.86, pz, 0.16, 1.0, 0.16, P.steelMid);
  }

  // Prominent conical coastal canvas parasols, round marble tables & wooden bistro chairs right along deck edge
  const parasolCols = [P.awningCream, P.terracotta, P.coastalTeal] as const;
  const tableZs = low ? [-w * 0.28, w * 0.28] : [-w * 0.33, 0, w * 0.33];
  for (let ti = 0; ti < tableZs.length; ti++) {
    const dz = tableZs[ti];
    const tx = faceX - 2.75;
    h.box(tx, 0.88, dz, 1.2, 0.08, 1.2, P.plasterCream);
    h.box(tx, 0.64, dz, 0.12, 0.48, 0.12, P.steelDark);
    if (!low) {
      // Paired bistro chairs flanking each table
      for (const sgn of [-1, 1]) {
        h.box(tx, 0.62, dz + sgn * 0.82, 0.46, 0.48, 0.46, P.cedarDark);
        h.box(tx, 0.98, dz + sgn * 1.0, 0.46, 0.48, 0.08, P.cedar);
      }
      // Tall white umbrella mast + stepped ribbed coastal canvas canopy clearly visible over barrier
      const pCol = parasolCols[(idx + ti) % parasolCols.length];
      h.box(tx, 2.05, dz, 0.09, 2.9, 0.09, P.awningCream);
      h.box(tx, 3.38, dz, 2.7, 0.16, 2.7, pCol);
      h.box(tx, 3.54, dz, 1.7, 0.18, 1.7, pCol);
      h.box(tx, 3.24, dz, 2.76, 0.1, 2.76, P.awningCream);
    }
  }

  // 2. Ground-floor warm timber & painted café display windows (`SHOP_CAFE` / `SHOP_BAKERY`)
  h.box(0.4, cafeH * 0.5, 0, d - 0.8, cafeH, w, P.cedarDark);
  const winTile = isSeawall ? 'SHOP_CAFE' : 'SHOP_BAKERY';
  for (const bz of [-w * 0.29, w * 0.29]) {
    h.box(faceX - 0.04, 1.9, bz, 0.22, 2.55, w * 0.35, P.windowFrame);
    h.panel(faceX - 0.16, 1.9, bz, w * 0.33, 2.35, winTile, 0xffffff, -Math.PI * 0.5);
  }
  // Central French glazed cafe doorway
  h.box(faceX - 0.04, 1.32, 0, 0.24, 2.64, 2.4, P.windowFrame);
  h.panel(faceX - 0.16, 1.32, 0, 2.15, 2.42, 'SHOP_CAFE', 0xffffff, -Math.PI * 0.5);
  if (nightMix > 0.15) {
    const lp = toWorld(faceX - 2.4, 0.46, 0);
    batches.pools.push({ x: lp.x, y: lp.y, z: lp.z, yaw, sx: 6.8, sy: 1, sz: w * 0.78, color: new THREE.Color(P.warmLobby).multiplyScalar(0.18 * nightMix) });
  }

  // Striped sloped café awning projecting over dining deck + warm hanging bistro string bulbs!
  const stripes = low ? 5 : 9;
  const awW = w * 0.94;
  const stW = awW / stripes;
  for (let i = 0; i < stripes; i++) {
    const sz = -awW * 0.5 + (i + 0.5) * stW;
    const col = i % 2 === 0 ? awningAccent : P.awningCream;
    h.beam([faceX, cafeH - 0.08, sz], [faceX - 2.55, cafeH - 0.62, sz], 0.12, col, stW * 0.99);
    h.box(faceX - 2.55, cafeH - 0.78, sz, 0.08, 0.34, stW * 0.99, col);
  }
  if (nightMix > 0.15) {
    for (const dz of [-w * 0.36, -w * 0.12, w * 0.12, w * 0.36]) {
      const bp = toWorld(faceX - 2.1, cafeH - 0.86, dz);
      batches.glow.push({ x: bp.x, y: bp.y, z: bp.z, yaw, sx: 0.24, sy: 0.26, sz: 0.24, color: glow(P.amber, 1.15 * nightMix) });
    }
  }

  // Crisp illuminated waterfront café fascia signboard above awning
  h.box(faceX - 0.24, cafeH + 0.85, 0, 0.28, 1.24, 6.4, P.steelDark);
  h.panel(faceX - 0.4, cafeH + 0.85, 0, 6.15, 1.1, isSeawall ? 'CAFE_SEAWALL' : 'CAFE_SUNSET', 0xffffff, -Math.PI * 0.5);

  // 3. Stepped upper terrace lounge + articulated end walls + overhanging terracotta pitched roof
  h.box(1.1, cafeH + upperH * 0.5, 0, d - 2.4, upperH, w - 1.2, idx % 3 === 0 ? P.plasterSage : P.plasterCream);
  h.box(faceX + 0.05, cafeH + 0.12, 0, 2.3, 0.26, w - 0.6, P.plasterLight);
  h.box(faceX - 1.0, cafeH + 0.65, 0, 0.1, 0.92, w - 1.0, P.balconyGlass);
  h.box(faceX - 1.0, cafeH + 1.14, 0, 0.14, 0.08, w - 0.9, P.cedar);
  for (let fl = 0; fl < floors - 1; fl++) {
    const fy = cafeH + fl * 3.15;
    for (const dz of [-w * 0.28, 0, w * 0.28]) {
      const hWin = kuroganeHash(cx + dz, cz + fl * 11, idx + 5);
      emitPromenadeBay(h, batches, toWorld, yaw, faceX + 0.15, fy + 1.55, dz, 2.4, 1.82, hWin > 0.34, true);
    }
    // Wrap-around end-wall windows + timber louver shutters so approaching side walls look bespoke!
    for (const end of [-1, 1]) {
      const endZ = end * ((w - 1.2) * 0.5 + 0.02);
      for (const dx of [-1.2, 2.2]) {
        h.box(dx, fy + 1.55, endZ, 1.9, 1.55, 0.18, P.windowFrame);
        h.box(dx, fy + 1.55, endZ + end * 0.08, 1.65, 1.35, 0.08, P.curtainGlass);
        h.box(dx, fy + 0.72, endZ + end * 0.12, 2.1, 0.12, 0.34, P.concrete);
      }
      // Cedar gable cladding slats on ground-floor end wall
      h.box(0.4, cafeH * 0.5, end * (w * 0.5 + 0.04), d - 1.2, 0.24, 0.16, P.cedar);
    }
    // Bay-facing rear windows & balcony ledge (+localX, visible across Kurogane Strait from s5BridgeJump!)
    const backUpperX = 1.1 + (d - 2.4) * 0.5;
    h.box(backUpperX + 0.28, fy + 0.12, 0, 0.85, 0.22, w - 1.4, P.plasterLight);
    h.box(backUpperX + 0.68, fy + 0.62, 0, 0.1, 0.84, w - 1.6, P.balconyGlass);
    h.box(backUpperX + 0.68, fy + 1.06, 0, 0.14, 0.08, w - 1.5, P.cedar);
    for (const dz of [-w * 0.28, 0, w * 0.28]) {
      const hBay = kuroganeHash(cx + dz, cz + fl * 13, idx + 9);
      const lit = hBay > 0.32 && nightMix > 0.15;
      h.box(backUpperX + 0.04, fy + 1.55, dz, 0.18, 1.78, 2.4, P.windowFrame);
      h.box(backUpperX + 0.1, fy + 1.55, dz, 0.1, 1.58, 2.15, lit ? P.warmWindow : P.curtainGlass);
      if (lit) {
        const gp = toWorld(backUpperX + 0.16, fy + 1.55, dz);
        batches.glow.push({ x: gp.x, y: gp.y, z: gp.z, yaw, sx: 0.06, sy: 1.32, sz: 1.85, color: glow(P.warmLobby, 0.55 * nightMix) });
      }
    }
  }
  // Bay-facing ground-floor glazed café veranda (+localX)
  const backGroundX = 0.4 + (d - 0.8) * 0.5;
  for (const bz of [-w * 0.28, w * 0.28]) {
    h.box(backGroundX + 0.04, 1.9, bz, 0.22, 2.45, w * 0.34, P.windowFrame);
    h.panel(backGroundX + 0.18, 1.9, bz, w * 0.32, 2.25, winTile, 0xffffff, Math.PI * 0.5);
  }
  // Pitched terracotta/slate coastal roof with overhanging cedar rafters & ridge fascia
  h.beam([d * 0.55, bodyH + 1.55, 0], [faceX - 0.55, bodyH + 0.18, 0], 0.28, isSeawall ? P.terracottaDark : P.tileRoof, w - 0.1);
  h.box(1.1, bodyH + 0.48, 0, d - 2.6, 0.92, w - 1.3, P.plasterWarm);
  h.box(faceX - 0.55, bodyH + 0.12, 0, 0.18, 0.24, w, P.cedarDark);
  if (!low) {
    for (let rz = -w * 0.44; rz <= w * 0.44; rz += 1.6) {
      h.box(faceX - 0.25, bodyH + 0.04, rz, 0.65, 0.14, 0.12, P.cedar);
    }
  }
}

function addPromenadeHotelsAndBeacon(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s6 = route.edgeById('s6Promenade');
  if (!s6) return;
  const nightMix = Math.min(1, RENDER.nightGlow);

  const step = low ? 40 : 32;
  for (let u = 32; u <= s6.length - 30; u += step) {
    const f = edgeFrame(s6, u, 0.5, 0.5);
    const lat = -(f.leftOuter + 13.8);
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    if (!isClearOfAllEdges(route, cx, cz, 8.8)) continue;
    if (kuroganeWaterClearance(route, cx, cz) < 8.5) continue;

    const yaw = headingOf(f.tx, f.tz);
    const idx = Math.round(u / step);
    const isHotel = idx % 2 === 0;
    const w = isHotel ? 23.5 + (idx % 3) * 2.0 : 20.0 + (idx % 2) * 2.5;
    const d = isHotel ? 13.5 : 11.2;
    const faceX = -d * 0.5;
    const toWorld: WorldFn = (lx, ly, lz) => ({ x: cx - f.rx * lx + f.tx * lz, y: ly, z: cz - f.rz * lx + f.tz * lz });

    h.at(cx, cz, yaw);

    // Continuous paved coastal promenade apron, cedar deck trim, stone planters & warm bollards
    h.box(faceX - 2.3, 0.14, 0, 5.2, 0.28, w + 8.5, P.concreteMid);
    h.box(faceX - 1.6, 0.29, 0, 3.4, 0.08, w + 2.4, P.cedar);
    for (const dz of [-w * 0.44, w * 0.44]) {
      h.box(faceX - 4.0, 0.42, dz, 0.95, 0.68, 2.4, P.plasterLight);
      h.box(faceX - 4.0, 0.88, dz, 0.78, 0.44, 2.1, P.mossRock);
      h.box(faceX - 3.9, 1.12, dz, 0.55, 0.28, 1.1, P.foliageLight);
      h.box(faceX - 4.5, 0.52, dz * 0.52, 0.18, 0.92, 0.18, P.steelMid);
      if (nightMix > 0.15) {
        const bp = toWorld(faceX - 4.5, 1.02, dz * 0.52);
        batches.glow.push({ x: bp.x, y: bp.y, z: bp.z, yaw, sx: 0.2, sy: 0.18, sz: 0.2, color: glow(P.warmLobby, 1.05 * nightMix) });
      }
    }

    if (isHotel) {
      emitPromenadeHotel(h, batches, toWorld, cx, cz, yaw, idx, w, d, faceX, low);
    } else {
      emitPromenadeCafe(h, batches, toWorld, cx, cz, yaw, idx, w, d, faceX, low);
    }
  }

  // Coastal Point Light Headland Beacon on the S6 R=95 m bend outer east shoulder
  for (let u = s6.length * 0.28; u <= s6.length * 0.62; u += 12) {
    const f = edgeFrame(s6, u, 0.5, 0.5);
    const bx = f.x + f.rx * (f.rightOuter + 4.8);
    const bz = f.z + f.rz * (f.rightOuter + 4.8);
    if (kuroganeWaterClearance(route, bx, bz) >= 1.2 && isClearOfAllEdges(route, bx, bz, 3.0)) {
      const yaw = headingOf(f.tx, f.tz);
      h.at(bx, bz, yaw);
      h.cylinder(0, 0.45, 0, 4.6, 1.1, P.basaltCap);
      h.cylinder(0, 7.5, 0, 2.0, 13.5, P.plasterCream);
      h.cylinder(0, 10.5, 0, 2.08, 2.4, P.terracotta);
      h.cylinder(0, 15.2, 0, 2.8, 1.6, P.steelDark);
      h.cylinder(0, 16.5, 0, 1.1, 1.2, P.spireSilver);
      batches.glow.push({ x: bx, y: 14.4, z: bz, yaw, sx: 1.4, sy: 1.3, sz: 1.4, color: cityAccent(P.cyan, RENDER.neonBrightness * 1.45, bx, bz) });
      batches.glow.push({ x: bx, y: 17.3, z: bz, yaw, sx: 0.5, sy: 0.45, sz: 0.5, color: glow(0xff2c3d, RENDER.neonBrightness * 1.5) });
      break;
    }
  }
}

/**
 * Visual Polish V2 Phase C: Frames the Kurogane Strait bridge crossing (`s5BridgeJump`) and
 * open bay vistas (`s0Causeway`) with rugged basalt sea stacks + surf collars, concrete breakwater
 * jetties with harbour beacons, moored coastal fishing trawlers, and low-profile bridge shoulder beacons.
 */
function addStraitSeaStacksAndBreakwaters(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s5 = route.edgeById('s5BridgeJump');
  const waterY = -1.8;

  // 1. Sculpted basalt sea stacks with white surf-foam collars & windswept pines flanking s5BridgeJump
  if (s5) {
    const stacks: readonly { u: number; side: -1 | 1; lat: number; r: number; height: number }[] = [
      { u: 96, side: -1, lat: 34, r: 9.5, height: 15.5 },
      { u: 128, side: 1, lat: 42, r: 12.0, height: 21.0 },
      { u: 175, side: -1, lat: 36, r: 10.5, height: 18.0 },
      { u: 224, side: 1, lat: 38, r: 11.5, height: 19.5 },
      { u: 268, side: -1, lat: 32, r: 8.8, height: 14.0 },
      { u: 306, side: 1, lat: 34, r: 9.8, height: 16.5 },
      { u: 332, side: -1, lat: 28, r: 8.2, height: 12.5 },
    ];
    for (let i = 0; i < stacks.length; i++) {
      const st = stacks[i];
      if (st.u >= s5.length - 12) continue;
      const f = edgeFrame(s5, st.u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz) + i * 0.7;
      const cx = f.x + f.rx * st.side * (Math.max(f.leftOuter, f.rightOuter) + st.lat);
      const cz = f.z + f.rz * st.side * (Math.max(f.leftOuter, f.rightOuter) + st.lat);
      if (!isClearOfRouteEnvelope(route, cx, f.y, cz, st.r + 3.0, 20.0)) continue;
      if (kuroganeWaterClearance(route, cx, cz) > -2.5) continue;

      h.at(cx, cz, yaw);
      // White coastal surf-foam collar resting right on the bay waterline
      h.cylinder(0, waterY + 0.08, 0, st.r * 2.45, 0.20, 0xd8eaf2);
      // Sculpted asymmetric multi-crag volcanic basalt sea-stack (replaces blocky stacked cylinders!)
      const r = st.r;
      const ht = st.height;
      // Stepped wave-cut tidal basalt bench & leaning main crag spire
      h.cone(0, waterY + ht * 0.44, 0, r * 2.15, ht * 0.92, P.basaltDark);
      h.cone(r * 0.34, waterY + ht * 0.56, -r * 0.22, r * 1.38, ht * 0.78, P.basaltMid);
      h.cone(-r * 0.38, waterY + ht * 0.36, r * 0.26, r * 1.48, ht * 0.56, P.basaltFace);
      h.beam([-r * 0.16, waterY + 0.5, r * 0.1], [r * 0.18, waterY + ht * 0.84, -r * 0.12], r * 0.56, P.basaltCap, r * 0.48);
      // Mossy upper cliff ledge (crowned by our sculpted instanced coastal black pine from kuroganeForest!)
      h.cylinder(0, waterY + ht * 0.70, 0, r * 0.78, 0.85, P.mossRock);
    }

    // 2. Concrete breakwater jetties with red/green harbour channel beacons & coastal trawlers
    const buoys: readonly { u: number; side: -1 | 1; lat: number; kind: 'jetty' | 'trawler' }[] = [
      { u: 112, side: 1, lat: 24, kind: 'jetty' },
      { u: 158, side: -1, lat: 22, kind: 'trawler' },
      { u: 204, side: 1, lat: 25, kind: 'trawler' },
      { u: 248, side: -1, lat: 23, kind: 'jetty' },
      { u: 292, side: -1, lat: 21, kind: 'trawler' },
      { u: 292, side: 1, lat: 24, kind: 'jetty' },
      { u: 320, side: 1, lat: 22, kind: 'trawler' },
    ];
    for (let i = 0; i < buoys.length; i++) {
      const b = buoys[i];
      if (b.u >= s5.length - 12) continue;
      const f = edgeFrame(s5, b.u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const cx = f.x + f.rx * b.side * (Math.max(f.leftOuter, f.rightOuter) + b.lat);
      const cz = f.z + f.rz * b.side * (Math.max(f.leftOuter, f.rightOuter) + b.lat);
      if (!isClearOfRouteEnvelope(route, cx, f.y, cz, 8.5, 18.0)) continue;
      if (kuroganeWaterClearance(route, cx, cz) > -2.5) continue;

      h.at(cx, cz, yaw + (b.kind === 'trawler' ? 0.35 * b.side : 0));
      if (b.kind === 'jetty') {
        // Concrete breakwater block + tetrapod riprap collar + red/green harbour entrance light tower
        h.box(0, waterY + 0.9, 0, 6.2, 2.2, 16.0, P.concreteMid);
        h.box(0, waterY + 2.15, 0, 5.4, 0.38, 15.2, P.concreteDark);
        h.cylinder(0, waterY + 5.2, 5.8, 1.5, 6.2, b.side > 0 ? P.terracotta : P.coastalTeal);
        h.cylinder(0, waterY + 8.5, 5.8, 1.9, 0.85, P.plasterLight);
        batches.glow.push({
          x: cx + f.tx * 5.8, y: waterY + 9.2, z: cz + f.tz * 5.8, yaw,
          sx: 0.72, sy: 0.72, sz: 0.72,
          color: glow(b.side > 0 ? 0xff4646 : 0x32f0a8, RENDER.neonBrightness * 1.45),
        });
      } else {
        // Moored Japanese coastal fishing trawler with white wheelhouse, boom mast & warm cabin glow
        h.box(0, waterY + 0.75, 0, 4.2, 1.6, 12.6, P.coastalNavy);
        h.box(0, waterY + 1.65, 0, 4.4, 0.25, 12.8, P.plasterLight);
        h.box(0, waterY + 2.8, -1.6, 3.0, 2.2, 4.2, P.plasterCream);
        h.box(0, waterY + 3.0, -0.2, 2.6, 0.9, 1.8, P.curtainGlass);
        h.cylinder(0, waterY + 5.6, 1.8, 0.22, 6.4, P.steelMid);
        h.beam([0, waterY + 4.4, 1.8], [0, waterY + 6.8, -2.4], 0.16, P.steelMid);
        batches.glow.push({
          x: cx, y: waterY + 2.95, z: cz, yaw,
          sx: 2.2, sy: 0.65, sz: 0.45, color: glow(P.warmLobby, RENDER.neonBrightness * 1.15),
        });
      }
    }

    // 3. Low-profile illuminated bridge-deck shoulder pylons lining s5BridgeJump span (strictly outside barriers!)
    const lampStep = low ? 34 : 22;
    for (let u = 74; u <= 356; u += lampStep) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      for (const side of [-1, 1] as const) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lx = f.x + f.rx * side * (outer + 1.85);
        const lz = f.z + f.rz * side * (outer + 1.85);
        if (!isClearOfRouteEnvelope(route, lx, f.y + 1.5, lz, 0.9, 4.0)) continue;
        // Sleek 3.6 m tapered brushed-steel bridge deck bollard-mast (stays clear of high jump apex!)
        batches.dark.push({ x: lx, y: f.y + 1.85, z: lz, yaw, sx: 0.26, sy: 3.7, sz: 0.34 });
        batches.glow.push({
          x: lx - f.rx * side * 0.18, y: f.y + 3.55, z: lz - f.rz * side * 0.18, yaw,
          sx: 0.28, sy: 0.24, sz: 0.55,
          color: cityAccent(Math.floor(u / lampStep) % 2 === 0 ? P.cyan : P.amber, RENDER.neonBrightness * 1.25, lx, lz),
        });
      }
    }
  }

  // 4. Outer bayside breakwater & moored boats framing S0 Causeway launch straight
  const s0 = route.edgeById('s0Causeway');
  if (s0) {
    for (let u = 36; u <= s0.length - 36; u += low ? 58 : 38) {
      const f = edgeFrame(s0, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const cx = f.x + f.rx * (f.rightOuter + 24.0);
      const cz = f.z + f.rz * (f.rightOuter + 24.0);
      if (!isClearOfRouteEnvelope(route, cx, 0, cz, 7.5, 10.0)) continue;
      if (kuroganeWaterClearance(route, cx, cz) > -3.0) continue;
      h.at(cx, cz, yaw + 0.18);
      h.box(0, waterY + 0.72, 0, 3.8, 1.5, 11.4, P.terracottaDark);
      h.box(0, waterY + 1.55, 0, 4.0, 0.22, 11.6, P.plasterCream);
      h.box(0, waterY + 2.55, -1.2, 2.7, 1.9, 3.8, P.plasterLight);
      h.cylinder(0, waterY + 5.0, 1.8, 0.2, 5.4, P.steelMid);
      batches.glow.push({
        x: cx, y: waterY + 2.75, z: cz, yaw,
        sx: 1.8, sy: 0.55, sz: 0.4, color: glow(P.warmLobby, RENDER.neonBrightness * 1.1),
      });
    }
  }
}

/**
 * Steps traditional Japanese coastal hillside houses up the wooded ridge directly behind
 * `s6Promenade` hotels (`x = -62..-88, z = 62..276`) with pitched tiled roofs, stone retaining
 * plinths, stepped access stairs, and warm lit windows so the inland backing reads as a lived-in bay town.
 */
function addS6TerracedCoastalVillage(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  const wallTones = [P.plasterCream, P.plasterWarm, P.plasterSage, P.plasterLight] as const;
  const roofTones = [P.tileRoof, P.slateRoof, P.terracottaDark] as const;

  for (let i = 0; i < S6_TERRACED_VILLAGE_LOTS.length; i++) {
    const lot = S6_TERRACED_VILLAGE_LOTS[i];
    if (low && i >= 7) continue; // keep primary first terraced row on Low graphics
    if (!isClearOfAllEdges(route, lot.x, lot.z, 7.5)) continue;
    if (kuroganeWaterClearance(route, lot.x, lot.z) < 6.0) continue;

    const isUpper = lot.x < -76;
    const tY = isUpper ? 11.2 : 6.4 + (i % 3) * 0.85;
    const stories = isUpper ? 2 : 2 + (i % 2);
    const bodyH = stories * 3.05;
    const wallHex = wallTones[i % wallTones.length];
    const roofHex = roofTones[i % roofTones.length];

    h.at(lot.x, lot.z, lot.yaw);
    // Grounded mossy stone retaining wall plinth + concrete coping ledge
    const plinthH = tY + 2.0;
    h.box(0, tY - plinthH * 0.5, 0, lot.d + 2.4, plinthH, lot.w + 2.2, P.basaltMid);
    h.box(0, tY - 0.14, 0, lot.d + 2.8, 0.34, lot.w + 2.6, P.concreteMid);

    // Traditional coastal plaster & cedar residence massing (faces +X toward S6 promenade & sea!)
    h.box(0, tY + bodyH * 0.5, 0, lot.d, bodyH, lot.w, wallHex);
    h.box(0, tY + 0.52, 0, lot.d + 0.16, 1.0, lot.w + 0.16, P.cedarDark);
    const faceX = lot.d * 0.5;
    // Pitched dual-slope Japanese kawara gable roof with overhanging cedar eaves & ridge beam
    const rise = 2.15;
    const roofY = tY + bodyH;
    h.beam([-lot.d * 0.5 - 0.65, roofY - 0.1, 0], [0, roofY + rise, 0], 0.26, roofHex, lot.w + 1.1);
    h.beam([lot.d * 0.5 + 0.65, roofY - 0.1, 0], [0, roofY + rise, 0], 0.26, roofHex, lot.w + 1.1);
    h.box(0, roofY + rise + 0.14, 0, 0.38, 0.24, lot.w + 1.25, P.slateRoof);
    h.box(faceX + 0.62, roofY - 0.18, 0, 0.16, 0.24, lot.w + 1.05, P.cedarDark);

    // Sea-facing (+X) mullioned windows, balcony & warm interior glow
    for (let fl = 0; fl < stories; fl++) {
      const wy = tY + fl * 3.05 + 1.55;
      for (const dz of [-lot.w * 0.28, 0, lot.w * 0.28]) {
        const lit = kuroganeHash(lot.x + dz, lot.z + fl * 11, i + 3) > 0.32;
        h.box(faceX + 0.06, wy, dz, 0.18, 1.48, 1.65, P.windowFrame);
        h.box(faceX + 0.11, wy, dz, 0.08, 1.28, 1.44, lit && nightMix > 0.15 ? P.warmWindow : P.smokedGlass);
        if (lit && nightMix > 0.15) {
          batches.glow.push({
            x: lot.x + Math.cos(lot.yaw) * (faceX + 0.18) + Math.sin(lot.yaw) * dz,
            y: wy,
            z: lot.z - Math.sin(lot.yaw) * (faceX + 0.18) + Math.cos(lot.yaw) * dz,
            yaw: lot.yaw,
            sx: 0.08, sy: 1.08, sz: 1.24,
            color: glow(P.warmLobby, 0.62 * nightMix),
          });
        }
      }
      if (fl === 1) {
        h.box(faceX + 0.55, tY + 3.05, 0, 1.1, 0.22, lot.w * 0.72, P.concrete);
        h.box(faceX + 1.02, tY + 3.55, 0, 0.1, 0.85, lot.w * 0.7, P.cedar);
      }
    }

    // Stepped mossy stone garden staircase climbing the east face of every second terraced house
    if (!low && !isUpper && i % 2 === 0) {
      const steps = 6;
      for (let st = 0; st < steps; st++) {
        const sy = (st + 1) * (tY / steps);
        const sx = faceX + 1.6 + (steps - st) * 0.72;
        h.box(sx, sy * 0.5, lot.w * 0.44, 0.82, sy + 0.6, 1.8, st % 2 === 0 ? P.concreteMid : P.basaltMid);
      }
    }
  }
}

/**
 * Dresses the inner-bay downtown waterfront peninsula (`x in [-245, -105], z in [-34, +14]`,
 * prominently visible across Kurogane Strait from `s5BridgeJump`) with a granite coastal promenade,
 * timber harbour boardwalk, 3 bayfront hospitality pavilions, and over-water pier decks so the
 * downtown skyline meets the bay with rich coastal urbanism instead of bare green turf.
 */
function addInnerBayWaterfrontPark(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const nightMix = Math.min(1, RENDER.nightGlow);

  // 1. Continuous curved granite seawall terrace & cedar boardwalk along the inner downtown shore
  const shoreSegs: readonly [number, number, number, number][] = [
    [-234, 8, 32, -0.22],
    [-204, 1, 34, -0.18],
    [-172, -3, 34, 0.14],
    [-140, 6, 36, 0.36],
    [-112, 18, 30, 0.42],
  ];
  for (let i = 0; i < shoreSegs.length; i++) {
    const [sx, sz, len, yaw] = shoreSegs[i];
    if (!isClearOfAllEdges(route, sx, sz, 6.0)) continue;
    h.at(sx, sz, yaw);
    // Granite seawall quay & raised boardwalk terrace
    h.box(0, -0.55, 0, len + 2.0, 2.2, 11.5, P.basaltMid);
    h.box(0, 0.58, 0, len + 2.2, 0.24, 11.8, P.concrete);
    h.box(0, 0.74, 2.2, len + 1.0, 0.16, 6.4, P.cedar);
    // Bayside glass/steel parapet rail facing south (+localZ toward s5BridgeJump)
    h.box(0, 1.25, 5.4, len, 0.88, 0.12, P.balconyGlass);
    h.box(0, 1.72, 5.4, len + 0.2, 0.08, 0.16, P.brass);
    // Waterfront promenade lamps along the boardwalk
    for (const dx of [-len * 0.34, len * 0.34]) {
      const lx = sx + Math.cos(yaw) * dx + Math.sin(yaw) * 4.2;
      const lz = sz - Math.sin(yaw) * dx + Math.cos(yaw) * 4.2;
      batches.dark.push({ x: lx, y: 2.6, z: lz, yaw, sx: 0.2, sy: 4.0, sz: 0.2 });
      batches.glow.push({
        x: lx, y: 4.72, z: lz, yaw, sx: 0.36, sy: 0.28, sz: 0.36,
        color: cityAccent(i % 2 === 0 ? P.amber : P.cyan, RENDER.neonBrightness * 1.1, lx, lz),
      });
    }
  }

  // 2. Three bayfront coastal hospitality pavilions & stone terraces stepping in front of downtown towers
  const pavilions: readonly { x: number; z: number; yaw: number; w: number; d: number; wall: number; roof: number; sign: string }[] = [
    { x: -214, z: -12, yaw: -0.18, w: 22, d: 11, wall: P.plasterCream, roof: P.slateRoof, sign: 'CAFE_SEAWALL' },
    { x: -168, z: -16, yaw: 0.12, w: 24, d: 12, wall: P.plasterWarm, roof: P.coastalNavy, sign: 'MARINA_CLUB' },
    { x: -124, z: -4, yaw: 0.36, w: 20, d: 11, wall: P.plasterSage, roof: P.terracottaDark, sign: 'CAFE_SUNSET' },
  ];
  for (let i = 0; i < pavilions.length; i++) {
    const pv = pavilions[i];
    if (!isClearOfAllEdges(route, pv.x, pv.z, 8.0) || kuroganeWaterClearance(route, pv.x, pv.z) < 3.0) continue;
    h.at(pv.x, pv.z, pv.yaw);
    // Stone plaza plinth + 2-storey glazed bayfront pavilion facing south (+localZ toward the bridge!)
    h.box(0, 0.22, 0, pv.w + 6.0, 0.75, pv.d + 5.5, P.concreteMid);
    h.box(0, 2.35, 0, pv.w, 3.8, pv.d, pv.wall);
    h.box(0, 5.65, 0, pv.w * 0.82, 2.9, pv.d * 0.84, P.plasterLight);
    h.box(0, 4.35, 1.2, pv.w + 1.4, 0.28, pv.d + 2.4, P.cedar);
    h.box(0, 4.92, pv.d * 0.5 + 2.1, pv.w + 1.0, 0.88, 0.1, P.balconyGlass);
    h.box(0, 5.38, pv.d * 0.5 + 2.1, pv.w + 1.1, 0.08, 0.14, P.brass);
    // Pitched coastal roof with overhanging cedar eaves
    h.beam([0, 7.2, -pv.d * 0.48], [0, 8.6, 0], 0.28, pv.roof, pv.w * 0.92);
    h.beam([0, 7.2, pv.d * 0.48], [0, 8.6, 0], 0.28, pv.roof, pv.w * 0.92);
    // Glazed bays facing the bridge (+localZ)
    const faceZ = pv.d * 0.5;
    for (const dx of [-pv.w * 0.3, 0, pv.w * 0.3]) {
      h.box(dx, 2.15, faceZ + 0.06, 4.8, 2.45, 0.22, P.windowFrame);
      h.panel(dx, 2.15, faceZ + 0.20, 4.55, 2.25, i === 1 ? 'LOBBY_INT' : 'SHOP_CAFE', 0xffffff, 0);
      h.box(dx * 0.85, 5.65, faceZ * 0.84 + 0.06, 4.2, 1.85, 0.2, P.windowFrame);
      h.box(dx * 0.85, 5.65, faceZ * 0.84 + 0.12, 3.9, 1.65, 0.1, nightMix > 0.15 ? P.warmWindow : P.curtainGlass);
    }
    h.box(0, 7.35, faceZ * 0.84 + 0.25, 8.2, 1.25, 0.26, P.coastalNavy);
    h.panel(0, 7.35, faceZ * 0.84 + 0.42, 7.9, 1.1, pv.sign, 0xffffff, 0);
    if (!low) {
      // Striped coastal dining awning + cedar pier jutting cleanly into the strait
      for (let s = 0; s < 7; s++) {
        const sx = -pv.w * 0.42 + (s + 0.5) * ((pv.w * 0.84) / 7);
        h.beam([sx, 3.75, faceZ], [sx, 3.3, faceZ + 2.2], 0.11, s % 2 === 0 ? P.coastalTeal : P.awningCream, (pv.w * 0.84) / 7);
      }
    }
    if (nightMix > 0.15) {
      batches.glow.push({
        x: pv.x + Math.sin(pv.yaw) * (faceZ + 0.4), y: 7.4, z: pv.z + Math.cos(pv.yaw) * (faceZ + 0.4), yaw: pv.yaw,
        sx: pv.w * 0.65, sy: 0.16, sz: 0.16, color: cityAccent(i % 2 === 0 ? P.amber : P.cyan, RENDER.neonBrightness * 1.0, pv.x, pv.z),
      });
    }
  }

  // 3. Two over-water timber viewing piers jutting into Kurogane Strait off the downtown park
  for (const [px, pz, pyaw] of [[-194, 15, -0.18], [-146, 20, 0.34]] as const) {
    if (!isClearOfAllEdges(route, px, pz, 8.0)) continue;
    h.at(px, pz, pyaw);
    for (const dx of [-3.2, 3.2]) {
      for (const dz of [-7, 0, 7]) h.cylinder(dx, -1.2, dz, 0.45, 3.2, P.steelDark);
    }
    h.box(0, 0.35, 0, 8.4, 0.32, 18.0, P.cedar);
    h.box(0, 0.92, 8.8, 8.2, 0.85, 0.12, P.balconyGlass);
    h.box(0, 1.38, 8.8, 8.4, 0.08, 0.16, P.brass);
  }
}

/**
 * Emits K6 Observatory Plaza, Kurogane Span upgrades, Strait Marina, Coastal Promenade hotels/cafés,
 * inner-bay downtown waterfront park, and the terraced coastal hillside village backing S6.
 */
export function emitKuroganeCoast(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addObservatoryPlazaAndSpanUpgrades(h, batches, route, low);
  addStraitMarina(h, batches, route, low);
  addPromenadeHotelsAndBeacon(h, batches, route, low);
  addS6TerracedCoastalVillage(h, batches, route, low);
  addInnerBayWaterfrontPark(h, batches, route, low);
  addStraitSeaStacksAndBreakwaters(h, batches, route, low);
  emitKuroganeHeadland(h, batches, route, low);
}
