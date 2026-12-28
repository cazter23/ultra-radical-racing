// Hero scenes, port ground continuity, and coastal armour for Course 3
// ("Minato Freight & Interchange", `c3-minato-interchange`) per docs/CIRCUIT_ART_DIRECTION.md:
// 1. Container Canyon (`s0CustomsStraight` staggered high-detail container walls + RTG handling gantry)
// 2. Shipyard Broadside Vessel (`MV KUROSHIO STAR` moored in South Harbour water with curved bow,
//    boot-red waterline stain, anchor recesses, mooring cables to quay bollards & scale trucks)
// 3. Crane Jump (`s5QuayJump` monumental straddle quay crane + cable drum house + exported anchor
//    for the animated safely-offset trolley/load in `minatoMotion.ts`)
// 4. Port Ground Continuity (`minato-grounds` weathered concrete aprons, container-bay grids,
//    rail-yard ballast shoulders & drydock/hairpin aprons excluding harbour water)
// 5. GPU-Instanced Seawall Tetrapods (`minato-tetrapods` shoha blocks + offshore breakwater)
// Pure Node-safe geometry; zero colliders, zero runtime physics impact, full disposal.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import {
  collectRouteExclusions,
  GroundMeshBuilder,
  pointInPolygon2D,
} from '../groundContinuityPlan';
import type { Harbour } from '../harbourArt';
import {
  buildInstancedFoliageMesh,
  createTetrapodGeometry,
  type FoliageInstance,
} from '../instancedFoliage';
import { RENDER } from '../renderConfig';
import {
  CARGO_COLORS,
  headingOf,
  isClearOfAllEdges,
  isClearOfRoadEnvelope,
  MINATO_HUB_Z,
  MINATO_PALETTE as P,
  minatoHash,
  minatoWaterClearance,
} from './minatoCommon';
import { CARGO_TILES } from './minatoFreight';

/** Shared S5 Hero Straddle Quay Crane geometry anchor used by both static crane & `minatoMotion.ts`. */
export interface MinatoJumpCraneSpec {
  readonly x: number;
  readonly z: number;
  /** Yaw aligning local +Z perpendicular to `s5QuayJump`, pointing South out over South Harbour water. */
  readonly boomYaw: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly boomY: number;
  /** Minimum trolley distance along +boom direction (safely outside the road & quay edge!). */
  readonly trolleyMin: number;
  /** Maximum trolley distance along +boom direction (near waterside boom tip). */
  readonly trolleyMax: number;
}

/**
 * Computes the Hero Straddle Quay Crane centered on `s5QuayJump` (`u = 158 m`), straddling the road
 * with massive A-frame legs (`±12.6 m` outside barriers) and an 84 m horizontal boom reaching South
 * out over South Harbour water so the animated trolley/container always stays safely over water.
 */
export function computeJumpStraddleCrane(route: NetworkRoute): MinatoJumpCraneSpec | null {
  const s5 = route.edgeById('s5QuayJump');
  if (!s5) return null;
  const f = edgeFrame(s5, 158, 0, 0);
  // Right vector (f.rx, f.rz) points South-Southeast directly toward the South Quay seawall & open water
  const boomYaw = headingOf(f.rx, f.rz);
  return {
    x: f.x,
    z: f.z,
    boomYaw,
    dirX: f.rx,
    dirZ: f.rz,
    boomY: 32.0,
    trolleyMin: 24.0,
    trolleyMax: 56.0,
  };
}

/** Emits one detailed 40 ft ISO container with corner castings, door lock-rods & side brand panel. */
function emitDetailedContainer(
  h: Harbour,
  lx: number,
  ly: number,
  lz: number,
  colIdx: number,
  detailed: boolean,
  showSide: -1 | 0 | 1,
): void {
  const col = CARGO_COLORS[colIdx % CARGO_COLORS.length];
  h.box(lx, ly, lz, 2.48, 2.58, 12.12, col);
  if (detailed) {
    // Corner twist-lock castings (top & bottom ends)
    for (const sx of [-1.18, 1.18]) {
      for (const sz of [-5.96, 5.96]) {
        h.box(lx + sx, ly + 1.22, lz + sz, 0.22, 0.22, 0.24, P.steelDark);
        h.box(lx + sx, ly - 1.22, lz + sz, 0.22, 0.22, 0.24, P.steelDark);
      }
    }
    // End cargo doors + twin vertical galvanized lock-bars + horizontal door handles
    for (const end of [-6.09, 6.09]) {
      h.box(lx, ly, lz + end, 0.08, 2.5, 0.08, P.steelDark);
      for (const s of [-0.68, -0.34, 0.34, 0.68]) {
        h.box(lx + s, ly, lz + end, 0.06, 2.44, 0.11, P.galvanized);
      }
      for (const s of [-0.52, 0.52]) {
        h.box(lx + s, ly - 0.42, lz + end, 0.34, 0.11, 0.16, P.steelDark);
      }
    }
  }
  if (showSide !== 0) {
    const tile = CARGO_TILES[colIdx % CARGO_TILES.length];
    h.panel(lx + showSide * 1.26, ly, lz, 11.88, 2.46, tile, 0xffffff, showSide * Math.PI * 0.5);
  }
}

/**
 * Hero Scene 1: Staggered Container Canyon along `s0CustomsStraight` (with loading-yard gaps)
 * plus a towering red-and-yellow RTG Container Handling Gantry spanning S0 at `z = -102`.
 */
function addContainerCanyonAndRTG(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s0 = route.edgeById('s0CustomsStraight');
  if (!s0) return;

  // 1. Staggered container canyon walls flanking S0 (z = -18..-132), leaving intentional loading-yard gaps
  const canyonStacks: readonly { x: number; z: number; rows: number; cols: number; maxTiers: number; faceSide: -1 | 1; seed: number }[] = [
    // East flank (+X, faces West = -1 toward S0)
    { x: 15.8, z: -26, rows: 2, cols: 2, maxTiers: 3, faceSide: -1, seed: 101 },
    { x: 16.2, z: -74, rows: 2, cols: 2, maxTiers: 4, faceSide: -1, seed: 107 },
    { x: 16.0, z: -124, rows: 2, cols: 2, maxTiers: 3, faceSide: -1, seed: 113 },
    // Secondary deeper canyon step creating layered depth when viewed back from S1 ramp
    { x: 24.5, z: -48, rows: 2, cols: 3, maxTiers: 4, faceSide: -1, seed: 127 },
    { x: 25.0, z: -116, rows: 2, cols: 2, maxTiers: 4, faceSide: -1, seed: 131 },
    // West flank (-X, faces East = +1 toward S0, north of Customs Bay z = -54..-8)
    { x: -16.8, z: -78, rows: 2, cols: 2, maxTiers: 3, faceSide: 1, seed: 137 },
    { x: -17.2, z: -122, rows: 2, cols: 2, maxTiers: 4, faceSide: 1, seed: 149 },
    { x: -26.5, z: -102, rows: 2, cols: 3, maxTiers: 3, faceSide: 1, seed: 157 },
  ];

  for (const st of canyonStacks) {
    const stepX = 3.05;
    const stepZ = 12.8;
    const halfW = st.rows * stepX * 0.5 + 1.2;
    const halfD = st.cols * stepZ * 0.5 + 1.2;
    let clear = true;
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const px = st.x + sx * halfW;
        const pz = st.z + sz * halfD;
        if (!isClearOfRoadEnvelope(route, px, pz, 0, 12.0, 1.8, 8.0) || minatoWaterClearance(route, px, pz) < 3.5) {
          clear = false;
          break;
        }
      }
      if (!clear) break;
    }
    if (!clear) continue;

    h.at(st.x, st.z, 0);
    h.box(0, 0.06, 0, halfW * 2, 0.32, halfD * 2, P.concreteDark);
    for (let r = 0; r < st.rows; r++) {
      const lx = (r - (st.rows - 1) * 0.5) * stepX;
      for (let c = 0; c < st.cols; c++) {
        const lz = (c - (st.cols - 1) * 0.5) * stepZ;
        const hv = minatoHash(st.x + r * 11, st.z + c * 17, st.seed);
        const tiers = Math.max(2, Math.min(st.maxTiers, 2 + Math.floor(hv * (st.maxTiers - 1))));
        for (let t = 0; t < tiers; t++) {
          const ly = 1.44 + t * 2.62;
          const colIdx = (st.seed + r * 3 + c * 5 + t * 2) % CARGO_COLORS.length;
          const isRoadFace = (st.faceSide === -1 && r === 0) || (st.faceSide === 1 && r === st.rows - 1);
          emitDetailedContainer(h, lx, ly, lz, colIdx, !low, isRoadFace ? st.faceSide : 0);
        }
      }
    }
  }

  // 2. Towering RTG (Rubber-Tyred Gantry) Container Handling Span straddling S0 at z = -102
  const rtgZ = -102;
  const legX = 11.6; // strictly outside ±8.4 m S0 road barriers
  const clearTopY = 14.2; // > 7.8 m required headroom on S0
  if (
    isClearOfRoadEnvelope(route, -legX, rtgZ, 0, 16, 1.8, 8.0) &&
    isClearOfRoadEnvelope(route, legX, rtgZ, 0, 16, 1.8, 8.0)
  ) {
    h.at(0, rtgZ, 0);
    for (const side of [-1, 1]) {
      const px = side * legX;
      // Heavy wheeled bogie sill beam on concrete gantry runway strip
      h.box(px, 0.65, 0, 2.4, 1.3, 12.6, P.safetyYellow);
      h.box(px, 0.45, -4.6, 2.6, 0.9, 2.2, P.steelDark);
      h.box(px, 0.45, 4.6, 2.6, 0.9, 2.2, P.steelDark);
      // Twin inclined red A-frame steel legs rising to overhead bridge girder
      h.beam([px, 1.2, -5.0], [px, clearTopY, -1.6], 1.05, P.craneRed);
      h.beam([px, 1.2, 5.0], [px, clearTopY, 1.6], 1.05, P.craneRed);
      h.box(px, 6.2, 0, 0.8, 0.8, 6.8, P.craneRed);
      h.panel(px, 2.5, 6.35, 2.0, 1.4, 'HAZARD_BAND', 0xffffff, 0);
    }
    // Overhead twin safety-yellow box-girder bridge spanning across S0 (y = 13.6..15.2 m)
    for (const bz of [-1.6, 1.6]) {
      h.box(0, clearTopY + 0.5, bz, legX * 2 + 3.4, 1.45, 1.1, P.safetyYellow);
      h.box(0, clearTopY + 1.32, bz, legX * 2 + 3.6, 0.22, 1.2, P.craneRed);
    }
    // Steel catwalk handrails & power festoon bar across top
    h.box(0, clearTopY + 0.2, 0, legX * 2 + 1.4, 0.24, 2.2, P.steelDark);
    // Trolley carriage + hoisted yellow twist-lock spreader beam cleanly above 7.8 m clearance (y = 10.6..13.5 m)
    h.box(2.2, clearTopY - 0.5, 0, 4.2, 1.1, 3.8, P.steelMid);
    h.box(4.8, clearTopY - 1.9, 1.2, 2.4, 2.1, 2.6, P.craneOrange);
    h.box(4.8, clearTopY - 1.7, 2.55, 2.1, 1.2, 0.16, P.vtsGlass);
    for (const dx of [-1.4, 1.4]) {
      for (const dz of [-1.1, 1.1]) {
        h.box(2.2 + dx, clearTopY - 2.0, dz, 0.12, 2.6, 0.12, P.steelDark);
      }
    }
    h.box(2.2, clearTopY - 3.35, 0, 4.4, 0.48, 2.8, P.safetyYellow); // y = 10.85 m (>= 7.8 m!)
    // Subtle yellow clearance beacons on the RTG crown
    for (const sx of [-legX, legX]) {
      batches.glow.push({
        x: sx,
        y: clearTopY + 1.85,
        z: rtgZ,
        yaw: 0,
        sx: 0.45,
        sy: 0.45,
        sz: 0.45,
        color: glow(P.beaconAmber, Math.max(1.0, RENDER.neonBrightness * 1.25)),
      });
    }
  }
}

/**
 * Hero Scene 2: Vast 180 m broadside moored freighter (`MV KUROSHIO STAR`) in actual South Harbour
 * water directly visible from `s4aDrydockDescent`, `s4bDrydockChicane`, and `s5QuayJump`.
 * Features a curved/raked bow, boot-red waterline stain, anchor recesses, heavy diagonal mooring
 * cables down to concrete quay bollards, stacked ISO cargo, white 7-deck bridge & scale port trucks.
 */
function addSouthHarbourMooredShip(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const shipX = -148;
  const shipZ = 452;
  // Verify full hull footprint sits cleanly in real harbour water (zero land/road intersection)
  for (const dx of [-88, -44, 0, 44, 88]) {
    for (const dz of [-14, 0, 14]) {
      if (minatoWaterClearance(route, shipX + dx, shipZ + dz) > -5.5) return;
    }
  }

  // Align local +Z pointing West (-X, yaw = -PI/2) so curved bow faces S4b chicane & bridge towers East!
  h.at(shipX, shipZ, -Math.PI * 0.5);

  // 1. Broadside hull: mineral/anti-fouling boot-red waterline + navy freeboard + Plimsoll stripe
  h.box(0, -0.75, 4, 29.6, 2.4, 142.0, P.hullBootRed);
  h.box(0, 0.55, 4, 29.9, 0.55, 142.4, P.drydockRust); // weathered tide/salt waterline stain band
  h.box(0, 4.6, 4, 30.2, 7.6, 144.0, P.hullNavy);
  h.box(0, 8.6, 4, 29.4, 0.55, 142.0, P.concreteMid);
  h.box(0, 7.95, 4, 30.6, 0.34, 144.4, P.shipWhite);
  // Starboard (-localX -> faces North toward S4b/S5 track!) nameplates
  h.panel(15.22, 5.2, 34, 16.0, 2.5, 'SHIP_NAME', 0xffffff, Math.PI * 0.5);
  h.panel(15.22, 5.2, -32, 16.0, 2.5, 'SHIP_NAME', 0xffffff, Math.PI * 0.5);

  // 2. Sculpted multi-stepped curved/raked bulbous bow (+localZ: z = +75..+102 -> West end x = -223..-250)
  h.box(0, -0.7, 81, 21.0, 2.4, 16.0, P.hullBootRed);
  h.box(0, 4.8, 82, 22.0, 8.0, 18.0, P.hullNavy);
  h.box(0, -0.8, 93, 12.2, 2.3, 12.0, P.hullBootRed);
  h.box(0, 5.2, 93, 13.0, 8.6, 13.0, P.hullNavy);
  h.box(0, 5.8, 101, 5.6, 9.4, 7.2, P.hullNavy); // sharp raked stem prow
  h.box(0, 10.2, 87, 16.5, 2.2, 18.0, P.hullNavy); // raised forecastle deck & breakwater
  h.box(0, 11.4, 87, 16.8, 0.32, 18.2, P.shipWhite);
  h.cylinder(0, 16.4, 93, 0.55, 10.8, P.shipWhite); // forward jackstaff mast
  // Anchor hawsepipe pocket recesses & heavy dark steel stockless anchors on both bow cheeks!
  for (const s of [-1, 1]) {
    h.box(s * 11.15, 6.2, 84, 0.35, 2.8, 2.8, P.steelDark);
    h.box(s * 11.38, 5.5, 84, 0.45, 2.1, 1.35, P.steelMid);
    h.box(s * 11.42, 4.6, 84, 0.52, 0.72, 2.2, P.steelMid); // anchor flukes
  }

  // Stern transom (-localZ: z = -66..-78 -> East end x = -82..-70)
  h.box(0, 4.7, -71, 26.8, 7.2, 10.0, P.hullNavy);
  h.box(0, -0.7, -70, 24.0, 2.4, 8.0, P.hullBootRed);

  // 3. Five stacked ISO container holds along cargo deck (`localZ = -26..+66`)
  const holdZs = [58, 37, 16, -5, -26] as const;
  const cols = low ? 4 : 6;
  for (let hi = 0; hi < holdZs.length; hi++) {
    const hz = holdZs[hi];
    if (!low) h.box(0, 10.5, hz - 9.8, 28.0, 3.8, 1.3, P.steelLight);
    for (let c = 0; c < cols; c++) {
      const lx = (c - (cols - 1) * 0.5) * (24.5 / Math.max(1, cols - 1));
      const hv = minatoHash(hi * 19, c * 29, 71);
      const tiers = 3 + Math.floor(hv * 3); // 3..5 tiers high
      for (let t = 0; t < tiers; t++) {
        const col = CARGO_COLORS[(hi * 5 + c * 3 + t) % CARGO_COLORS.length];
        h.box(lx, 10.1 + t * 2.62, hz, 3.2, 2.55, 16.4, col);
      }
    }
  }

  // 4. Towering White 7-Deck Aft Bridge Superstructure & Panoramic Bridge Wings (`localZ = -52`)
  const bZ = -52;
  h.box(0, 17.8, bZ, 24.5, 17.8, 14.5, P.shipWhite);
  h.box(0, 27.6, bZ, 20.8, 3.2, 11.6, P.shipWhite);
  h.box(0, 30.2, bZ + 1.5, 34.4, 2.6, 5.0, P.shipWhite); // cantilevered bridge wings
  h.box(0, 30.4, bZ + 4.08, 33.6, 1.35, 0.2, P.vtsGlass);
  h.box(17.28, 30.4, bZ + 1.5, 0.2, 1.3, 4.4, P.vtsGlass); // North-facing bridge wing window
  for (let deck = 0; deck < 4; deck++) {
    h.box(12.34, 12.8 + deck * 3.4, bZ, 0.16, 0.9, 10.8, P.glassDark);
    h.box(0, 12.8 + deck * 3.4, bZ + 7.34, 20.5, 0.9, 0.16, P.glassDark);
  }
  // Crimson/navy funnel stack + radar mast + orange lifeboats
  h.box(0, 34.2, bZ - 4.5, 5.8, 8.6, 7.2, P.craneRed);
  h.box(0, 38.8, bZ - 4.5, 6.0, 1.8, 7.4, P.steelDark);
  h.box(0, 36.0, bZ + 2.0, 1.5, 10.6, 1.5, P.shipWhite);
  h.box(0, 40.8, bZ + 2.0, 8.0, 0.35, 0.35, P.shipWhite);
  for (const s of [-1, 1]) {
    h.box(s * 13.4, 13.5, bZ - 2.2, 2.2, 2.0, 7.4, P.craneOrange);
  }
  batches.glow.push({
    x: shipX - (bZ + 2.0),
    y: 42.0,
    z: shipZ,
    yaw: 0,
    sx: 0.7,
    sy: 0.7,
    sz: 0.7,
    color: glow(P.beaconRed, Math.max(1.15, RENDER.neonBrightness * 1.4)),
  });

  // 5. Heavy Diagonal Steel Mooring Cables (`h.beam`) + Quay Coping Bollards along the South Quay!
  // Local +X points North (-Z in world), so world point (wx, wy, wz) is emitted cleanly in world space.
  const mooringPairs: readonly { shipPt: [number, number, number]; quayX: number; quayZ: number }[] = [
    { shipPt: [-236, 10.8, 444], quayX: -242, quayZ: 425 },
    { shipPt: [-226, 9.6, 440], quayX: -214, quayZ: 423 },
    { shipPt: [-184, 8.4, 437], quayX: -172, quayZ: 421 },
    { shipPt: [-126, 8.4, 437], quayX: -116, quayZ: 416 },
    { shipPt: [-82, 8.6, 438], quayX: -76, quayZ: 412 },
  ];
  h.at(0, 0, 0);
  for (const mp of mooringPairs) {
    if (minatoWaterClearance(route, mp.quayX, mp.quayZ) < 1.5) continue;
    if (!isClearOfAllEdges(route, mp.quayX, mp.quayZ, 2.5)) continue;
    // Heavy cast-iron twin-bitt mooring bollard on concrete quay plinth
    h.box(mp.quayX, 0.25, mp.quayZ, 2.4, 0.65, 2.4, P.concreteLight);
    h.cylinder(mp.quayX - 0.45, 0.85, mp.quayZ, 0.48, 0.85, P.safetyYellow);
    h.cylinder(mp.quayX + 0.45, 0.85, mp.quayZ, 0.48, 0.85, P.safetyYellow);
    // Diagonal taut steel hawser cable from ship chock to quay bollard
    h.beam(mp.shipPt, [mp.quayX, 0.92, mp.quayZ], 0.16, P.steelDark);
    if (!low) {
      h.beam([mp.shipPt[0] + 2.2, mp.shipPt[1] - 0.4, mp.shipPt[2]], [mp.quayX + 0.45, 0.88, mp.quayZ], 0.12, P.steelMid);
    }
  }

  // 6. Scale Port Tractor-Trailers parked along the South Quay apron so the ship's colossal hull reads against trucks!
  const trucks: readonly { x: number; z: number; yaw: number; cargoHex: number }[] = [
    { x: -202, z: 417, yaw: Math.PI * 0.5, cargoHex: P.cargoRust },
    { x: -162, z: 415, yaw: Math.PI * 0.5, cargoHex: P.cargoCobalt },
    { x: -102, z: 411, yaw: Math.PI * 0.5, cargoHex: P.cargoOchre },
  ];
  for (const tr of trucks) {
    if (minatoWaterClearance(route, tr.x, tr.z) < 4.0) continue;
    if (!isClearOfAllEdges(route, tr.x, tr.z, 3.8)) continue;
    h.at(tr.x, tr.z, tr.yaw);
    // Cab + flatbed chassis + 40 ft container (total ~16 m long, 3.8 m tall — tiny next to the 42 m tall ship!)
    h.box(0, 1.65, 6.8, 2.45, 2.5, 2.8, P.shipWhite);
    h.box(0, 2.05, 7.85, 2.3, 0.95, 0.9, P.vtsGlass);
    h.box(0, 1.05, -0.6, 2.42, 0.42, 12.6, P.steelDark);
    h.box(0, 2.55, -0.6, 2.46, 2.56, 12.1, tr.cargoHex);
    for (const wz of [-5.2, -3.6, 5.8, 7.4]) {
      for (const wx of [-1.15, 1.15]) {
        h.box(wx, 0.52, wz, 0.42, 0.95, 0.95, P.steelDark);
      }
    }
  }
}

/**
 * Hero Scene 3: Monumental Straddle Quay Crane spanning directly across `s5QuayJump` (`u = 158 m`),
 * framing the jump ramp approach under 50 m tall crimson A-frame legs, cable-drum machinery house,
 * and an 84 m horizontal boom reaching South out over South Harbour water (animated trolley in `minatoMotion.ts`).
 */
function addJumpStraddleQuayCrane(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const spec = computeJumpStraddleCrane(route);
  if (!spec) return;

  const legX = 8.4; // along road travel (+localX = East along s5QuayJump)
  const legZ = 12.8; // across road (+localZ = South toward water, strictly outside ±6.6 m barriers!)
  const portalY = 14.8; // > 12.5 m clear headroom above launch ramp!
  const H = spec.boomY; // 32.0 m boom height
  const apex = H + 18.0; // 50.0 m towering crane apex
  const backreach = -22.0; // North landside cantilever
  const waterside = 62.0; // South waterside outreach reaching well past the seawall over water!

  // Verify all 4 leg bogies clear every road ribbon and stay on land
  const tx = Math.cos(spec.boomYaw);
  const tz = -Math.sin(spec.boomYaw);
  for (const lx of [-legX, legX]) {
    for (const lz of [-legZ, legZ]) {
      const wx = spec.x + tx * lx + spec.dirX * lz;
      const wz = spec.z + tz * lx + spec.dirZ * lz;
      if (!isClearOfAllEdges(route, wx, wz, 2.4)) return;
      if (minatoWaterClearance(route, wx, wz) < 3.0) return;
    }
  }

  h.at(spec.x, spec.z, spec.boomYaw);

  // 1. Heavy concrete quay crane rail beams beneath North & South bogies
  for (const lz of [-legZ, legZ]) {
    h.box(0, 0.22, lz, 28.0, 0.44, 2.8, P.concreteDark);
    h.box(0, 0.52, lz, 28.0, 0.22, 0.34, P.steelLight);
  }

  // 2. Monumental crimson A-frame portal legs & diagonal wind bracing (straddling s5QuayJump!)
  for (const sx of [-1, 1]) {
    const lx = sx * legX;
    for (const sz of [-1, 1]) {
      const lz = sz * legZ;
      // Wheeled rail bogie sill with safety-yellow bumper
      h.box(lx, 1.25, lz, 5.4, 2.1, 2.4, P.steelDark);
      h.box(lx, 1.35, lz + sz * 1.26, 5.5, 0.55, 0.2, P.safetyYellow);
      // Main inclined A-frame steel columns up to boom & apex
      h.beam([lx, 2.2, lz], [lx, H, sz * 8.2], 1.65, P.craneRed);
      h.beam([lx, H, sz * 8.2], [lx, apex, 3.0], 1.12, P.craneRed);
      // High portal knee braces (stay strictly at y >= 11.5 m near legs and y >= 14.8 m over road!)
      if (!low) {
        h.beam([lx, 10.5, lz * 0.92], [lx, portalY, sz * 6.5], 0.65, P.craneRed);
      }
    }
    // High transverse portal beam spanning cleanly over s5QuayJump at y = 14.8 m!
    h.box(lx, portalY, 0, 1.2, 1.35, legZ * 2 - 2.0, P.craneRed);
    // Horizontal main box-girder boom reaching from North backreach (-22) to South waterside (+62)
    h.box(lx, H, (waterside + backreach) * 0.5, 1.45, 2.1, waterside - backreach, P.craneRed);
    // Tension forestays & backstays fanning from the 50 m apex
    h.beam([lx, apex, 3.0], [lx, H + 0.9, waterside - 3.0], 0.32, P.steelLight);
    h.beam([lx, apex, 3.0], [lx, H + 0.9, waterside * 0.52], 0.25, P.steelLight);
    h.beam([lx, apex, 3.0], [lx, H + 0.9, backreach + 2.0], 0.34, P.steelLight);
    // Eye-level hazard stripes on both roadside inner faces of the legs
    h.panel(lx - sx * 0.85, 3.2, -legZ, 2.2, 1.8, 'HAZARD_BAND', 0xffffff, -sx * Math.PI * 0.5);
    h.panel(lx - sx * 0.85, 3.2, legZ, 2.2, 1.8, 'HAZARD_BAND', 0xffffff, -sx * Math.PI * 0.5);
  }

  // 3. Longitudinal portal tie-beams (at y = 14.8 m, framing the driver's high arch!), apex crossbeam & boom end ties
  for (const lz of [-legZ * 0.86, legZ * 0.86]) {
    h.box(0, portalY, lz, legX * 2 + 1.4, 1.25, 1.25, P.craneRed);
  }
  h.box(0, apex, 3.0, legX * 2 + 2.2, 1.8, 2.2, P.craneRed);
  h.box(0, H, waterside, legX * 2 + 2.0, 1.6, 1.6, P.craneRed);
  h.box(0, H, backreach, legX * 2 + 2.0, 1.6, 1.6, P.craneRed);
  if (!low) {
    // Diagonal horizontal lattice bracing along the 84 m boom so it reads as an iconic silhouette from S6a!
    for (let z = backreach + 4; z < waterside - 6; z += 6) {
      h.beam([-legX, H + 0.5, z], [legX, H + 0.5, z + 6], 0.26, P.craneOrange);
    }
  }

  // 4. White Cable-Drum Machinery House perched at y = 34.8 m + Glazed Operator Cab
  h.box(0, H + 3.0, -7.5, legX * 2 - 0.8, 5.2, 11.2, P.shipWhite);
  h.box(0, H + 5.75, -7.5, legX * 2 - 0.2, 0.45, 11.8, P.steelDark);
  // Exposed giant steel hoisting cable drum visible on the waterside face of the machinery house!
  h.horizontalTank(0, H + 2.6, -1.2, 2.4, 7.6, P.safetyYellow);
  h.box(0, H + 3.1, -13.2, 12.0, 1.8, 0.22, P.vtsGlass);
  // Crane-ops high-visibility warning light atop the 50 m apex
  batches.glow.push({
    x: spec.x + spec.dirX * 3.0,
    y: apex + 1.4,
    z: spec.z + spec.dirZ * 3.0,
    yaw: spec.boomYaw,
    sx: 0.7,
    sy: 0.65,
    sz: 0.7,
    color: glow(P.beaconRed, Math.max(1.25, RENDER.neonBrightness * 1.5)),
  });
}

/**
 * Adds under-interchange & S6a hairpin terminal hardware (stacked chassis racks, drainage grates,
 * substation transformers & safety striping) closing visible concrete expanses under elevated decks.
 */
function addUnderInterchangeAndHairpinHardware(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Under-interchange & S2b/S2c infield logistics pads (verified strictly below elevated decks!)
  const infieldProps: readonly { x: number; z: number; yaw: number; kind: 'chassis' | 'substation' | 'stacks' }[] = [
    { x: -34, z: -158, yaw: 0, kind: 'chassis' },
    { x: 34, z: -156, yaw: 0, kind: 'chassis' },
    { x: -46, z: -212, yaw: Math.PI * 0.5, kind: 'substation' },
    { x: 46, z: -210, yaw: Math.PI * 0.5, kind: 'chassis' },
    { x: -58, z: -136, yaw: 0, kind: 'stacks' },
    { x: 56, z: -116, yaw: 0, kind: 'chassis' },
    // S6a Terminal Hairpin interior logistics apron (eliminates bare open slab inside the hairpin!)
    { x: 244, z: 336, yaw: 0.25, kind: 'chassis' },
    { x: 264, z: 320, yaw: 0.15, kind: 'substation' },
    { x: 220, z: 318, yaw: 0.12, kind: 'stacks' },
    // S4a/S4b shipyard plate storage yard
    { x: -102, z: 326, yaw: Math.PI * 0.5, kind: 'chassis' },
    { x: -186, z: 322, yaw: 0, kind: 'substation' },
  ];

  for (let i = 0; i < infieldProps.length; i++) {
    const p = infieldProps[i];
    if (low && i % 2 === 1 && p.kind === 'chassis') continue;
    if (minatoWaterClearance(route, p.x, p.z) < 6.0) continue;
    if (!isClearOfRoadEnvelope(route, p.x, p.z, 0, 5.5, 4.8, 7.8)) continue;

    h.at(p.x, p.z, p.yaw);
    if (p.kind === 'chassis') {
      // Three parked intermodal container flatbed trailers on a yellow-striped staging bay
      h.box(0, 0.06, 0, 13.5, 0.12, 16.0, P.concreteDark);
      h.box(-6.6, 0.14, 0, 0.25, 0.05, 15.6, P.safetyYellow);
      h.box(6.6, 0.14, 0, 0.25, 0.05, 15.6, P.safetyYellow);
      for (const cx of [-4.0, 0, 4.0]) {
        h.box(cx, 1.05, 0, 2.35, 0.32, 12.4, P.steelDark);
        h.box(cx, 0.48, -4.6, 2.4, 0.85, 1.8, P.steelMid);
        h.box(cx, 0.48, 4.6, 2.4, 0.85, 1.8, P.steelMid);
        h.box(cx, 1.24, -6.1, 2.35, 0.16, 0.22, P.safetyYellow);
      }
    } else if (p.kind === 'substation') {
      // Fenced port electrical substation & transformer cabinet
      h.box(0, 0.12, 0, 12.0, 0.24, 10.0, P.concreteMid);
      h.box(-2.2, 1.9, 0, 4.4, 3.4, 5.8, P.galvanized);
      h.box(-2.2, 3.65, 0, 4.7, 0.26, 6.1, P.steelDark);
      h.box(2.8, 1.4, -1.6, 2.6, 2.4, 2.4, P.steelMid);
      h.box(2.8, 1.4, 1.8, 2.6, 2.4, 2.4, P.steelMid);
      for (const s of [-1, 1]) {
        h.box(0, 1.25, s * 4.8, 11.8, 0.16, 0.14, P.safetyYellow);
        h.box(s * 5.8, 1.25, 0, 0.14, 0.16, 9.6, P.safetyYellow);
      }
    } else {
      // Low 1-tier container staging row (y <= 3.0 m, safe even beneath +9 m viaduct decks!)
      h.box(0, 0.06, 0, 10.6, 0.12, 14.0, P.concreteDark);
      for (let r = 0; r < 3; r++) {
        const lx = (r - 1) * 3.1;
        emitDetailedContainer(h, lx, 1.42, 0, i + r * 2, !low, r === 0 ? -1 : r === 2 ? 1 : 0);
      }
    }
  }

  // 2. Distant Offshore Harbour Breakwater wall visible on the open water horizon from S5 & S6b
  const bwX = 285;
  const bwZ = 525;
  if (minatoWaterClearance(route, bwX, bwZ) < -20.0) {
    h.at(bwX, bwZ, -0.18);
    h.box(0, -0.4, 0, 180.0, 3.2, 7.5, P.concreteMid);
    h.box(0, 1.35, 0, 180.4, 0.55, 7.8, P.concreteLight);
    // Red & green maritime channel entrance lighthouses capping both ends of the breakwater
    for (const [endX, col, glowHex] of [[-86, P.craneRed, P.beaconRed], [86, P.cargoGreen, 0x28ff88]] as const) {
      h.cylinder(endX, 4.8, 0, 2.8, 7.2, P.shipWhite);
      h.cylinder(endX, 6.2, 0, 2.95, 1.6, col);
      h.cylinder(endX, 8.9, 0, 1.8, 1.4, P.vtsGlass);
      batches.glow.push({
        x: bwX + Math.cos(-0.18) * endX,
        y: 9.8,
        z: bwZ - Math.sin(-0.18) * endX,
        yaw: 0,
        sx: 0.75,
        sy: 0.75,
        sz: 0.75,
        color: glow(glowHex, Math.max(1.2, RENDER.neonBrightness * 1.45)),
      });
    }
  }
}

/** Checks if a ground-level point (y = -0.05) stays safely clear of ground-level road ribbons (py < 2.2 m). */
function isClearOfGroundRoads(route: NetworkRoute, x: number, z: number, margin = 1.6): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      if (Math.min(e.py[i], e.py[i + 1]) > 2.2) continue; // elevated deck — ground apron passes cleanly underneath!
      const ax = e.px[i], az = e.pz[i];
      const bx = e.px[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -margin || along > len + margin) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]);
      const ro = Math.abs(e.rightRibbonOffsets[i]);
      if (lat > -(lo + margin) && lat < ro + margin) return false;
    }
  }
  return true;
}

/**
 * Emits a subdivided ground apron grid patch into `GroundMeshBuilder`, automatically skipping any
 * cell overlapping a ground-level road ribbon or harbour water cutout while seamlessly carpeting
 * under elevated viaduct decks (`portFlyover`, `s2a`, `s2b`, `s2c`, `s4a`).
 */
function addGridApron(
  builder: GroundMeshBuilder,
  route: NetworkRoute,
  waterPoly: readonly (readonly [number, number])[] | undefined,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  cellSize: number,
  y: number,
  hexA: number,
  hexB: number,
  stripeEvery = 0,
): void {
  const cols = Math.max(1, Math.round((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.round((maxZ - minZ) / cellSize));
  const dx = (maxX - minX) / cols;
  const dz = (maxZ - minZ) / rows;

  for (let ix = 0; ix < cols; ix++) {
    const x0 = minX + ix * dx;
    const x1 = x0 + dx;
    const cx = (x0 + x1) * 0.5;
    for (let iz = 0; iz < rows; iz++) {
      const z0 = minZ + iz * dz;
      const z1 = z0 + dz;
      const cz = (z0 + z1) * 0.5;
      if (waterPoly && pointInPolygon2D(waterPoly, cx, cz)) continue;
      if (
        !isClearOfGroundRoads(route, cx, cz, 1.0) ||
        !isClearOfGroundRoads(route, x0, z0, 0.8) ||
        !isClearOfGroundRoads(route, x1, z0, 0.8) ||
        !isClearOfGroundRoads(route, x1, z1, 0.8) ||
        !isClearOfGroundRoads(route, x0, z1, 0.8)
      ) {
        continue;
      }
      const isStripe = stripeEvery > 0 && ((ix % stripeEvery === 0 && iz % 2 === 0) || iz % stripeEvery === 0);
      const col = isStripe ? hexB : ((ix + iz) % 2 === 0 ? hexA : hexB);
      const a = { x: x0, y, z: z0 };
      const bPt = { x: x0, y, z: z1 };
      const c = { x: x1, y, z: z1 };
      const d = { x: x1, y, z: z0 };
      builder.addTriangle(a, bPt, c, col);
      builder.addTriangle(a, c, d, col);
    }
  }
}

/**
 * Emits `minato-grounds` (`GroundMeshBuilder` strictly excluding the harbour water polygon):
 * articulated concrete expansion slabs, container-bay yard grids, rail ballast aprons,
 * shipyard concrete hardstanding, and Control Tower terminal apron paving.
 */
function emitMinatoPortGrounds(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const exclusions = collectRouteExclusions(route);
  const waterPoly = route.definition.waterfront?.water;
  const b = new GroundMeshBuilder(exclusions);
  const cell = low ? 22 : 14;

  // 1. S0 Customs & 3-Tier Interchange under-deck marshalling yard slabs (`x = -135..148, z = -295..-10`)
  addGridApron(b, route, waterPoly, -135, 148, -295, -10, cell, -0.04, 0x9aa2aa, 0x868f98, 4);

  // 2. S3 Freight Rail Yard ballast corridor & Port Flyover infield container aprons (`x = -125..152, z = -10..255`)
  addGridApron(b, route, waterPoly, -125, 86, -10, 255, cell, -0.04, 0x8e969e, 0x7c848d, 3);
  addGridApron(b, route, waterPoly, 86, 152, -145, 225, low ? 16 : 11, -0.03, 0x767067, 0x67625a, 0);

  // 3. S4 Drydock shipyard concrete hardstanding & South Quay mooring apron (`x = -280..26, z = 255..425`)
  addGridApron(b, route, waterPoly, -280, 26, 255, 425, cell, -0.04, 0x8a9198, 0x7a818a, 4);

  // 4. S6a Terminal Hairpin interior & Port Control Tower headland terminal apron (`x = 78..392, z = 235..405`)
  addGridApron(b, route, waterPoly, 78, 392, 235, 405, low ? 18 : 12, -0.04, 0xa2aab2, 0x8d969f, 3);

  // 5. Painted yellow container-bay grid dividers & marshalling lane borders (High only for extra crispness)
  if (!low) {
    const laneLines: readonly [number, number, number, number][] = [
      // S6a hairpin interior container-lane stripes
      [195, 310, 290, 310],
      [195, 340, 290, 340],
      [215, 292, 215, 355],
      [265, 292, 265, 355],
      // Under-interchange service lane stripes
      [-90, MINATO_HUB_Z - 26, 90, MINATO_HUB_Z - 26],
      [-90, MINATO_HUB_Z + 26, 90, MINATO_HUB_Z + 26],
      // South Quay crane runway safety line
      [-245, 412, -30, 404],
    ];
    for (const [x0, z0, x1, z1] of laneLines) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const segs = Math.max(1, Math.round(len / 10));
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      const rx = -tz * 0.45;
      const rz = tx * 0.45;
      for (let s = 0; s < segs; s++) {
        const ax = x0 + tx * (s * (len / segs));
        const az = z0 + tz * (s * (len / segs));
        const bx = x0 + tx * ((s + 1) * (len / segs));
        const bz = z0 + tz * ((s + 1) * (len / segs));
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        if (waterPoly && pointInPolygon2D(waterPoly, mx, mz)) continue;
        if (
          !isClearOfGroundRoads(route, mx, mz, 1.8) ||
          !isClearOfGroundRoads(route, ax, az, 1.4) ||
          !isClearOfGroundRoads(route, bx, bz, 1.4)
        ) {
          continue;
        }
        const p0 = { x: ax - rx, y: -0.015, z: az - rz };
        const p1 = { x: bx - rx, y: -0.015, z: bz - rz };
        const p2 = { x: bx + rx, y: -0.015, z: bz + rz };
        const p3 = { x: ax + rx, y: -0.015, z: az + rz };
        b.addTriangle(p0, p1, p2, 0xdcb134);
        b.addTriangle(p0, p2, p3, 0xdcb134);
      }
    }
  }

  const geo = b.finish();
  if (geo.attributes.position.count === 0) {
    geo.dispose();
    return;
  }
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'minato-grounds';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);
}

/**
 * Emits `minato-tetrapods` (`InstancedMesh` of authentic concrete coastal shoha blocks) lining
 * the outer seawalls around the Control Tower headland, West shipyard breakwater, North-East berth
 * shoulder, and distant offshore breakwater — keeping active ship berths and the barge slip clear.
 */
function emitMinatoCoastalArmour(batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const seawall = route.definition.waterfront?.seawall;
  if (!seawall || seawall.length < 2) return;

  const instances: FoliageInstance[] = [];
  const tints = [0xd4dade, 0xc2c9cf, 0xb2bac2, 0xdce1e5] as const;

  const pushArmorRun = (x0: number, z0: number, x1: number, z1: number, outSign: -1 | 1, step: number, seedBase: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 4) return;
    const tx = dx / len;
    const tz = dz / len;
    // Perpendicular outward normal pointing toward water
    const nx = -tz * outSign;
    const nz = tx * outSign;
    const count = Math.floor(len / step);
    for (let i = 0; i <= count; i++) {
      const t = i / Math.max(1, count);
      const bx = x0 + dx * t;
      const bz = z0 + dz * t;
      const rows = low ? 1 : 2;
      for (let r = 0; r < rows; r++) {
        const h1 = minatoHash(bx + r * 7, bz + i * 13, seedBase);
        const h2 = minatoHash(bx + i * 5, bz + r * 19, seedBase + 11);
        const outOff = 2.6 + r * 2.5 + (h1 - 0.5) * 0.9;
        const px = bx + nx * outOff;
        const pz = bz + nz * outOff;
        if (!isClearOfAllEdges(route, px, pz, 4.5)) continue;
        // Must sit right in the shallow water/seawall toe (outside land!)
        if (minatoWaterClearance(route, px, pz) > 0.2) continue;
        const sc = 0.88 + h2 * 0.36;
        instances.push({
          x: px,
          y: -1.65 + (1 - r) * 0.26 + (h1 - 0.5) * 0.14,
          z: pz,
          yaw: h1 * Math.PI * 2,
          pitch: (h2 - 0.5) * 0.35,
          roll: (h1 - 0.5) * 0.35,
          sx: sc,
          sy: sc,
          sz: sc,
          color: tints[(i + r) % tints.length],
          priority: r === 0 && i % 2 === 0,
        });
      }
    }
  };

  // Control Tower Headland & S5/S6a outer coastal seawall segments
  const headlandSegments: readonly [number, number, number, number][] = [
    [175, 190, 260, 232],
    [260, 232, 355, 252],
    [355, 252, 395, 295],
    [395, 295, 395, 385],
    [395, 385, 360, 412],
    [360, 412, 265, 386],
    [265, 386, 98, 398],
    // West Shipyard headland seawall (West of S4b chicane, clear of moored ship!)
    [-262, 428, -285, 385],
    [-285, 385, -285, 295],
    [-285, 295, -340, 250],
    // North-East outer seawall shoulder (North of MV MINATO MARU!)
    [185, -380, 185, -295],
    [185, -295, 182, -195],
    [182, -195, 156, -140],
  ];

  for (let s = 0; s < headlandSegments.length; s++) {
    const [x0, z0, x1, z1] = headlandSegments[s];
    // Test midpoint normal direction to guarantee outward into water
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    const nxPos = -(z1 - z0) / len;
    const nzPos = (x1 - x0) / len;
    const dPos = minatoWaterClearance(route, mx + nxPos * 4, mz + nzPos * 4);
    const dNeg = minatoWaterClearance(route, mx - nxPos * 4, mz - nzPos * 4);
    const outSign: -1 | 1 = dPos < dNeg ? 1 : -1;
    pushArmorRun(x0, z0, x1, z1, outSign, low ? 8.5 : 5.2, 200 + s * 17);
  }

  // Offshore breakwater seaward tetrapod armour line
  pushArmorRun(200, 544, 370, 513, 1, low ? 11.0 : 6.5, 511);

  const mesh = buildInstancedFoliageMesh({
    name: 'minato-tetrapods',
    geometry: createTetrapodGeometry(),
    instances,
    low,
    lowKeepRatio: 0.48,
    materialOptions: {
      roughness: 0.92,
      metalness: 0.03,
      dapple: 0.12,
      nightFillRgb: [0.14, 0.21, 0.28],
      cacheTag: 'minato-tetrapods',
    },
  });
  if (mesh) batches.customMeshes.push(mesh);
}

/**
 * Emits all Course 3 Hero Scenes (Container Canyon + RTG, South Harbour Broadside Ship,
 * S5 Straddle Quay Crane, under-interchange hardware) + `minato-grounds` + `minato-tetrapods`.
 */
export function emitMinatoScenes(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addContainerCanyonAndRTG(h, batches, route, low);
  addSouthHarbourMooredShip(h, batches, route, low);
  addJumpStraddleQuayCrane(h, batches, route, low);
  addUnderInterchangeAndHairpinHardware(h, batches, route, low);
  emitMinatoPortGrounds(batches, route, low);
  emitMinatoCoastalArmour(batches, route, low);
}
