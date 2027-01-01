// M5–M6 District Pass for Course 3 ("Minato Freight & Interchange"):
// - Moored 210 m Container Cargo Ship (`MV MINATO MARU`) along East Seawall (zero colliders)
// - 5 Ship-to-Shore Quay Gantry Cranes (static portal legs + booms; sliding trolleys in `minatoMotion.ts`)
// - Recessed Barge Slip quay walls, timber fenders & S5 jump under-deck abutments
// - 75 m Minato Port Control Tower (`minato-tower` custom mesh) behind S6a Terminal Hairpin
// Visual only, Node-safe, zero per-frame allocations.
import * as THREE from 'three';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  CARGO_COLORS,
  headingOf,
  isClearOfAllEdges,
  MINATO_CRANES,
  MINATO_PALETTE as P,
  MINATO_RADAR_Y,
  MINATO_TOWER_X,
  MINATO_TOWER_Z,
  minatoHash,
  minatoWaterClearance,
  registerMinatoSurfaces,
} from './minatoCommon';

/**
 * Emits the moored 210 m Container Cargo Ship (`MV MINATO MARU`) in the East Harbour Basin
 * (`x = 186, z = -22`, completely inside turquoise water, 14 m East of the x = 156 East Seawall).
 */
function addMooredContainerShip(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const shipX = 186;
  const shipZ = -22;
  if (minatoWaterClearance(route, shipX, shipZ) > -8.0) return;

  h.at(shipX, shipZ, 0); // Bow North (-Z = -127), Stern South (+Z = +83), total length 210 m, beam 32 m

  // 1. Sculpted steel hull (anti-fouling red waterline + deep marine navy freeboard + main deck)
  h.box(0, -0.5, -14, 32.0, 2.8, 176.0, P.hullBootRed);
  h.box(0, 4.4, -14, 32.4, 7.2, 178.0, P.hullNavy);
  h.box(0, 8.2, -14, 31.4, 0.6, 176.0, P.concreteMid);
  // White Plimsoll & hull freeboard stripe + MV MINATO MARU nameplates on Port (-X, facing track!) & Starboard (+X)
  h.box(0, 7.75, -14, 32.8, 0.35, 178.0, P.shipWhite);
  h.panel(-16.32, 5.2, -62, 16.0, 2.6, 'SHIP_NAME', 0xffffff, -Math.PI * 0.5);
  h.panel(-16.32, 5.2, 44, 16.0, 2.6, 'SHIP_NAME', 0xffffff, -Math.PI * 0.5);

  // Raked tapered bulbous bow (-Z: z = -103..-127)
  h.box(0, -0.5, -110, 20.0, 2.8, 18.0, P.hullBootRed);
  h.box(0, 4.4, -111, 21.0, 7.2, 20.0, P.hullNavy);
  h.box(0, 4.8, -122, 10.5, 7.8, 11.0, P.hullNavy);
  h.box(0, 9.6, -118, 12.0, 2.4, 14.0, P.hullNavy); // forecastle breakwater
  h.cylinder(0, 15.0, -121, 0.6, 11.0, P.shipWhite); // bow mast

  // Stern transom (+Z: z = +74..+83)
  h.box(0, 4.6, 78, 28.0, 6.8, 10.0, P.hullNavy);
  h.box(0, -0.5, 77, 25.0, 2.6, 8.0, P.hullBootRed);

  // 2. Six stacked ISO container bays across the 150 m cargo deck (`z = -96..+42`)
  const holdZs = [-86, -64, -42, -20, 2, 24] as const;
  const cols = low ? 5 : 7;
  for (let hi = 0; hi < holdZs.length; hi++) {
    const hz = holdZs[hi];
    // Steel lashing bridge between container holds
    if (!low) h.box(0, 10.4, hz - 9.8, 30.2, 4.2, 1.4, P.steelLight);
    for (let c = 0; c < cols; c++) {
      const lx = (c - (cols - 1) * 0.5) * (27.0 / Math.max(1, cols - 1));
      const hVal = minatoHash(hi * 17, c * 23, 5);
      const tiers = 3 + Math.floor(hVal * 3); // 3 to 5 tiers high (reaches y = 21.5 m!)
      for (let t = 0; t < tiers; t++) {
        const col = CARGO_COLORS[(hi * 3 + c * 5 + t * 2) % CARGO_COLORS.length];
        h.box(lx, 9.8 + t * 2.62, hz, 3.3, 2.55, 16.5, col);
      }
    }
  }

  // 3. Towering White 7-Deck Aft Accommodation Superstructure & Panoramic Bridge Wings (`z = +54`)
  const bZ = 54;
  h.box(0, 17.5, bZ, 26.0, 18.2, 15.0, P.shipWhite);
  h.box(0, 27.6, bZ, 22.0, 3.2, 12.0, P.shipWhite);
  // Panoramic navigation bridge deck & wide cantilevered bridge wings (`36 m` across!)
  h.box(0, 30.2, bZ - 1.5, 36.4, 2.6, 5.2, P.shipWhite);
  h.box(0, 30.4, bZ - 4.18, 35.6, 1.35, 0.2, P.vtsGlass);
  // Porthole / cabin window rows on accommodation decks
  for (let deck = 0; deck < 4; deck++) {
    h.box(0, 12.8 + deck * 3.4, bZ - 7.58, 22.0, 0.9, 0.16, P.glassDark);
    for (const side of [-1, 1]) {
      h.box(side * 13.08, 12.8 + deck * 3.4, bZ, 0.16, 0.9, 10.5, P.glassDark);
    }
  }
  // Crimson & navy funnel casing + exhaust stacks + radar mast (`y = 44 m`)
  for (let x = -17; x <= 17; x += 2) h.box(x, 30.4, bZ - 4.33, 0.19, 1.57, 0.18, P.windowFrame);
  if (!low) for (const s of [-1, 1]) {
    h.box(s * 15.6, 9.58, -14, 0.11, 0.12, 175.8, P.shipWhite);
    for (let z = -101; z <= 73; z += 4) h.box(s * 15.6, 9, z, 0.11, 1.18, 0.12, P.shipWhite);
  }
  h.box(0, 34.5, bZ + 4.8, 6.2, 8.8, 7.6, P.craneRed);
  h.box(0, 39.2, bZ + 4.8, 6.4, 1.8, 7.8, P.steelDark);
  h.box(0, 36.2, bZ - 2.0, 1.6, 11.0, 1.6, P.shipWhite);
  h.box(0, 41.2, bZ - 2.0, 8.5, 0.35, 0.35, P.shipWhite);
  // Orange enclosed free-fall lifeboats on both sides
  for (const side of [-1, 1]) {
    h.box(side * 14.2, 13.5, bZ + 2.5, 2.2, 2.0, 7.6, P.craneOrange);
  }

  // Subtle navigation masthead & bridge wing lights (visible at dusk/night, never garish in daylight)
  batches.glow.push({ x: shipX, y: 42.4, z: shipZ + bZ - 2.0, yaw: 0, sx: 0.7, sy: 0.7, sz: 0.7, color: glow(P.beaconRed, RENDER.neonBrightness * 1.45) });
  batches.glow.push({ x: shipX - 18.2, y: 31.6, z: shipZ + bZ - 1.5, yaw: 0, sx: 0.5, sy: 0.5, sz: 0.5, color: glow(P.beaconRed, RENDER.neonBrightness * 1.35) });
  batches.glow.push({ x: shipX + 18.2, y: 31.6, z: shipZ + bZ - 1.5, yaw: 0, sx: 0.5, sy: 0.5, sz: 0.5, color: glow(0x28ff88, RENDER.neonBrightness * 1.35) });
}

/**
 * Emits 5 towering Ship-to-Shore Quay Gantry Cranes at `MINATO_CRANES`.
 * Leaves the sliding crane trolley + suspended container to `minatoMotion.ts`!
 */
function addQuayGantryCranes(h: Harbour, batches: CityBatches, low: boolean): void {
  for (const cr of MINATO_CRANES) {
    h.at(cr.x, cr.z, cr.yaw); // local +Z reaches outward over water/ship; local X spans along quay
    const H = cr.boomY;
    const tip = cr.boomLen;
    const apex = H + 17.5;
    for (const rail of [-7.5, 7.5]) {
      h.box(0, 0.16, rail, 20.2, 0.34, 1.28, P.concreteDark);
      h.box(0, 0.35, rail, 20.0, 0.12, 0.20, P.galvanized);
      for (const end of [-9.3, 9.3]) h.box(end, 0.56, rail, 0.52, 0.61, 1.0, P.safetyYellow);
    }
    for (const side of [-1, 1]) {
      const lx = side * 6.4;
      for (const lz of [-7.5, 7.5]) {
        // Bogie sill beam on quay rail + main angled A-frame crane leg
        h.box(lx, 1.0, lz, 2.4, 2.2, 4.6, P.steelDark);
        h.beam([lx, 2.0, lz], [lx, H, lz * 0.55], 1.45, P.craneRed);
        h.beam([lx, H, lz * 0.55], [lx, apex, 2.5], 0.95, P.craneRed);
        if (!low) h.beam([lx, 12.0, lz * 0.78], [lx, H - 1.5, 0], 0.52, P.craneRed);
      }
      // Portal sill tie-beam & horizontal boom girder reaching over ship/water
      h.box(lx, 11.5, 0, 1.0, 1.1, 14.5, P.craneRed);
      h.box(lx, H, (tip - 20) * 0.5, 1.25, 1.9, tip + 20, P.craneRed);
      // Tension forestays & backstays from apex
      h.beam([lx, apex, 2.5], [lx, H + 0.8, tip - 2], 0.28, P.steelLight);
      h.beam([lx, apex, 2.5], [lx, H + 0.8, -18], 0.30, P.steelLight);
      if (!low) h.beam([lx, apex, 2.5], [lx, H + 0.8, tip * 0.52], 0.22, P.steelLight);
      h.box(0, 11.5, side * 6.2, 13.6, 1.15, 1.15, P.craneRed);
    }
    // Apex crossbeam, white machinery house, boom tip beam & operator control cab
    h.box(-7.6, H - 1.35, -6, 3.2, 3.7, 4.25, P.craneOrange);
    h.box(-7.6, H - 1.04, -6, 3.31, 2.04, 4.38, P.vtsGlass);
    h.box(-7.6, H + 0.55, -6, 3.76, 0.25, 4.72, P.shipWhite);
    if (!low) {
      h.box(0, H + 2.54, -16.86, 11.4, 1.62, 0.22, P.glassDark);
      for (let x = -5; x <= 5; x += 2) h.box(x, H + 2.54, -17, 0.18, 1.8, 0.18, P.steelMid);
      for (let z = -18; z < tip - 4; z += 4) h.beam([-6.8, H, z], [6.8, H, z + 4], 0.24, P.craneOrange);
    }
    h.box(0, apex, 2.5, 14.4, 1.6, 1.9, P.craneRed);
    h.box(0, H + 2.4, -12.0, 13.6, 4.6, 9.6, P.shipWhite);
    h.box(0, H, tip, 14.2, 1.5, 1.4, P.craneRed);
    h.box(0, H, 6.5, 14.2, 1.8, 2.6, P.craneRed);
    // Aviation red warning light on apex
    batches.glow.push({
      x: cr.x + Math.sin(cr.yaw) * 2.5, y: apex + 1.3, z: cr.z + Math.cos(cr.yaw) * 2.5,
      yaw: cr.yaw, sx: 0.55, sy: 0.5, sz: 0.55, color: glow(P.beaconRed, RENDER.neonBrightness * 1.45),
    });
  }
}

/**
 * Emits the recessed Barge Slip quay walls, dark timber fenders, mooring bollards, `QUAY_05`
 * terminal bulkhead sign, and S5 jump bridge under-deck steel abutments (`x = 32..76, z = 312..405`).
 */
function addBargeSlipAndJumpStructure(h: Harbour, route: NetworkRoute, low: boolean): void {
  // North bulkhead of the barge slip (`z = 312`, `x = 30..73`) with QUAY_05 header board
  // East berth coping, fender piles, mooring heads and recessed rescue ladders.
  h.at(155.4, -22);
  h.box(0, -1, 0, 1.8, 2.7, 226, P.concreteWet);
  h.box(0, 0.36, 0, 2.1, 0.42, 226, P.concreteLight);
  for (let z = -108; z <= 108; z += 12) {
    h.box(0.97, -0.52, z, 0.76, 2.14, 2.28, P.steelDark);
    h.cylinder(-0.46, 0.88, z, 0.54, 0.74, P.steelMid);
    h.cylinder(-0.46, 1.26, z, 0.78, 0.18, P.safetyYellow);
    if (!low && z % 36 === 0) {
      for (const k of [-0.43, 0.43]) h.box(1.14, -0.42, z + 4 + k, 0.13, 3.8, 0.11, P.safetyYellow);
      for (let j = -2; j <= 2; j++) h.box(1.15, j * 0.5, z + 4, 0.12, 0.1, 0.88, P.steelLight);
    }
  }
  h.at(51.5, 311.5, 0);
  h.box(0, -0.4, 0, 45.0, 3.0, 2.4, P.concreteMid);
  h.box(0, 1.25, 0, 45.4, 0.35, 2.8, P.safetyYellow);
  for (const s of [-1, 1]) {
    h.box(s * 6.4, 2.44, -1, 0.38, 2.32, 0.38, P.steelMid);
    h.box(s * 21.42, -0.88, 20, 1.31, 2.87, 40, P.concreteWet);
    h.box(s * 21.42, 0.58, 20, 1.58, 0.32, 40, P.concreteLight);
  }
  h.box(0, 3.6, -1.0, 14.5, 2.8, 0.4, P.steelDark);
  h.panel(0, 3.6, -0.74, 14.0, 2.5, 'QUAY_05', 0xffffff, 0);

  // Twin rubber fenders and paired mooring bitts at each service landing.
  const step = low ? 18 : 11;
  for (let z = 320; z <= 398; z += step) {
    if (z >= 358 && z <= 388) continue;
    for (const [wx, side] of [[30.4, 1], [72.6, -1]] as const) {
      h.at(wx, z);
      for (const end of [-0.78, 0.78]) {
        h.box(side * 0.51, -0.54, end, 0.65, 2.58, 0.62, 0x24282a);
        h.box(side * 0.82, -0.46, end, 0.16, 1.96, 0.52, P.steelDark);
      }
      h.box(-side * 1.24, 0.16, 0, 1.18, 0.4, 3.1, P.concreteWet);
      for (const end of [-0.8, 0.8]) {
        h.cylinder(-side * 1.2, 0.52, end, 0.44, 0.69, P.steelDark);
        h.cylinder(-side * 1.2, 0.83, end, 0.68, 0.16, P.safetyYellow);
      }
      const rope = [[-1.2, 0.66, -0.8], [-1.86, 0.41, -0.43], [-2.15, 0.31, 0.22],
        [-1.95, 0.29, 0.85], [-1.58, 0.33, 1.04], [-1.2, 0.66, 0.8]];
      for (let i = 1; i < rope.length; i++) {
        const [ax, ay, az] = rope[i - 1], [bx, by, bz] = rope[i];
        h.beam([side * ax, ay, az], [side * bx, by, bz], 0.145, 0x947953);
      }
    }
  }

  // Concrete & steel launch/landing bridge abutments supporting S5 Jump cleanly over the barge slip!
  const s5 = route.edgeById('s5QuayJump');
  if (s5) {
    for (const u of [186, 244]) {
      const f = edgeFrame(s5, u, 0, 0);
      const yaw = headingOf(f.tx, f.tz);
      const spanW = f.leftOuter + f.rightOuter + 1.4;
      const topY = f.y - 1.05;
      if (topY < 1.0) continue;
      h.at(f.x, f.z, yaw);
      for (const s of [-1, 1]) {
        h.box(s * (spanW / 2 - 0.48), topY / 2 - 0.56, 0, 0.8, topY + 1.1, 4.27, P.concreteMid);
        h.box(s * (spanW / 2 - 0.48), topY - 0.56, 0, 0.85, 0.4, 4.39, P.safetyYellow);
      }
      h.box(0, topY - 0.45, 0, spanW, 0.9, 3.6, P.concreteMid);
      h.box(0, (topY - 2.6) * 0.5, 0, spanW - 0.8, topY + 2.2, 2.8, P.concreteDark);
    }
    // Bold TERMINAL HAIRPIN warning board on S6a approach (right outer shoulder of S5 landing, facing incoming jump cars!)
    const fWarn = edgeFrame(s5, 396, 0, 0);
    const wyaw = headingOf(fWarn.tx, fWarn.tz);
    const wx = fWarn.x + fWarn.rx * (fWarn.rightOuter + 5.6);
    const wz = fWarn.z + fWarn.rz * (fWarn.rightOuter + 5.6);
    if (isClearOfAllEdges(route, wx, wz, 4.2)) {
      h.at(wx, wz, wyaw);
      h.box(-2.8, 2.1, 0, 0.35, 4.4, 0.35, P.steelDark);
      h.box(2.8, 2.1, 0, 0.35, 4.4, 0.35, P.steelDark);
      h.box(0, 3.6, 0, 7.2, 1.9, 0.28, P.steelDark);
      h.panel(0, 3.6, -0.18, 6.9, 1.72, 'HAIRPIN_S6', 0xffffff, Math.PI);
    }
  }
}

/**
 * Emits the 75 m Minato Port Control Tower (`minato-tower` custom mesh) at `(MINATO_TOWER_X, MINATO_TOWER_Z)`
 * directly down the S5 Container Quay jump landing axis behind S6a Terminal Hairpin.
 * Leaves the rotating radar dish at `y = MINATO_RADAR_Y` (71.2 m) to `minatoMotion.ts`.
 */
function addPortControlTower(batches: CityBatches, low: boolean): void {
  const h = new Harbour();
  registerMinatoSurfaces(h);
  // Orient front face toward incoming S5 jump traffic (West-Southwest)
  const towerYaw = -Math.PI * 0.5 - 0.095;
  h.at(MINATO_TOWER_X, MINATO_TOWER_Z, towerYaw);

  // 1. Broad chamfered concrete Port Authority plinth & Harbourmaster Operations Podium (y = 0..11 m)
  h.box(0, 0.35, 0, 36.0, 1.2, 36.0, P.concreteDark);
  h.box(0, 1.25, 0, 30.0, 0.7, 30.0, P.concreteLight);
  h.box(0, 5.6, 0, 22.0, 8.2, 20.0, P.concreteBright);
  h.box(0, 9.85, 0, 23.6, 0.65, 21.6, P.steelDark);
  // Glazed operations lobby strip + steel sunshades
  for (const s of [-1, 1]) {
    for (let x = -8; x <= 8; x += 2) h.box(x, 5.36, s * 10.21, 0.22, 3.68, 0.26, P.windowFrame);
    h.box(s * 11, 5.4, 0, 0.25, 3.4, 16, P.vtsGlass);
    for (let z = -8; z <= 8; z += 2) h.box(s * 11.15, 5.36, z, 0.24, 3.68, 0.21, P.windowFrame);
  }
  h.box(0, 5.4, 10.08, 17.5, 3.4, 0.2, P.vtsGlass);
  h.box(0, 7.4, 10.6, 18.8, 0.35, 1.4, P.concreteLight);
  h.box(0, 5.4, -10.08, 17.5, 3.4, 0.2, P.vtsGlass);
  // High-contrast blue/gold VTS facade signage band (visible across S6a hairpin)
  h.box(0, 11.4, 10.2, 13.0, 2.2, 0.35, P.steelDark);
  h.box(0, 11.4, 10.42, 12.4, 1.9, 0.12, P.cargoCobalt);
  h.box(0, 12.2, 10.48, 12.4, 0.25, 0.14, P.safetyYellow);

  // 2. Monumental fluted sunlit white concrete tower shaft + 4 structural buttress ribs (y = 10..53 m)
  h.cylinder(0, 31.5, 0, 9.2, 43.0, P.concreteBright);
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI * 0.5) + Math.PI * 0.25;
    const rx = Math.sin(a) * 5.2;
    const rz = Math.cos(a) * 5.2;
    h.beam([rx * 1.45, 8.0, rz * 1.45], [rx * 0.85, 53.0, rz * 0.85], 1.9, P.concreteLight, 1.9);
  }
  // Crisp international maritime orange-red navigation band around mid-shaft (`y = 37..42 m`) so tower pops against blue daylight sky!
  h.cylinder(0, 39.5, 0, 9.55, 4.8, P.craneRed);
  h.cylinder(0, 42.3, 0, 9.6, 0.65, P.shipWhite);
  h.cylinder(0, 36.7, 0, 9.6, 0.65, P.shipWhite);

  // 3. Cantilevered VTS Observation Control Deck (y = 52..62 m, 21 m diameter)
  h.cylinder(0, 52.8, 0, 14.5, 2.2, P.concreteMid);
  h.cylinder(0, 54.6, 0, 19.6, 1.6, P.concreteBright);
  // Panoramic tinted turquoise VTS glazing ring + sloped steel mullions
  h.cylinder(0, 57.6, 0, 18.8, 4.4, P.vtsGlass);
  const mullions = low ? 8 : 12;
  for (let i = 0; i < mullions; i++) {
    const a = (i / mullions) * Math.PI * 2;
    h.box(Math.sin(a) * 9.5, 57.6, Math.cos(a) * 9.5, 0.38, 4.6, 0.55, P.steelDark, a);
  }
  // Overhanging concrete visor roof & safety railing
  h.cylinder(0, 60.4, 0, 21.4, 1.35, P.concreteBright);
  h.cylinder(0, 61.3, 0, 21.6, 0.4, P.craneRed);

  // 4. Upper Radar Equipment Deck, White Geodesic Radome & Pedestal (y = 61..71.2 m) + Aviation Mast Tip (y = 75.0 m)
  h.cylinder(0, 63.2, 0, 11.4, 3.6, P.concreteLight);
  h.cylinder(0, 66.8, 0, 7.4, 3.8, P.shipWhite);
  h.cylinder(0, 69.5, 0, 4.2, 2.2, P.steelMid);
  // Pedestal base at y = 71.2 m where `minatoMotion.ts` mounts the rotating radar bar
  h.cylinder(0, MINATO_RADAR_Y - 0.5, 0, 1.8, 1.2, P.steelDark);
  // Offset slender aviation antenna spire reaching 75.0 m
  h.cylinder(-3.2, 69.0, 0, 0.35, 12.0, P.steelLight);

  const data = h.finish();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.22,
  });
  const mesh = new THREE.Mesh(data.geometry, mat);
  mesh.name = 'minato-tower';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);

  // Crisp aviation red crown beacon + subtle VTS control deck glow (restrained in daylight, clear in dusk/night)
  const nightMix = Math.min(1, RENDER.nightGlow);
  batches.glow.push({
    x: MINATO_TOWER_X, y: 75.0, z: MINATO_TOWER_Z, yaw: 0,
    sx: 0.85, sy: 0.85, sz: 0.85, color: glow(P.beaconRed, Math.max(1.25, RENDER.neonBrightness * 1.5)),
  });
  if (nightMix > 0.15) {
    const ringCount = low ? 6 : 10;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      batches.glow.push({
        x: MINATO_TOWER_X + Math.sin(a) * 9.8,
        y: 57.6,
        z: MINATO_TOWER_Z + Math.cos(a) * 9.8,
        yaw: a,
        sx: 3.4,
        sy: 0.9,
        sz: 0.25,
        color: glow(P.warmLit, 0.85 * nightMix),
      });
    }
  }
}

/**
 * Emits distant offshore harbour landmarks (East/South concrete breakwaters with maritime
 * channel lighthouses + 3 anchored offshore cargo/tanker vessels) and an inland North/West
 * industrial horizon silhouette ring (grain silos, oil tanks, distant cranes & logistics sheds)
 * so both the ocean and inland rims read as a bustling port without extra draw calls.
 */
function addHarbourBackdropAndHorizon(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Offshore concrete armour breakwaters & maritime channel lighthouses (deep in bay water)
  const breakwaters: readonly { x: number; z: number; yaw: number; len: number; lightHex: number; stripe: number }[] = [
    { x: 465, z: -20, yaw: 0.08, len: 290, lightHex: 0x28ff88, stripe: P.cargoGreen },
    { x: 185, z: 585, yaw: Math.PI * 0.5 - 0.12, len: 320, lightHex: P.beaconRed, stripe: P.craneRed },
    { x: -245, z: 575, yaw: Math.PI * 0.5 + 0.10, len: 260, lightHex: P.beaconAmber, stripe: P.craneOrange },
  ];
  for (const bw of breakwaters) {
    if (minatoWaterClearance(route, bw.x, bw.z) > -18) continue;
    h.at(bw.x, bw.z, bw.yaw);
    // Broad sloped armour base + concrete caisson parapet wall
    h.box(0, -1.2, 0, 14.0, 2.8, bw.len, P.concreteWet);
    h.box(0, 0.8, 0, 8.6, 2.2, bw.len - 6, P.concreteMid);
    h.box(-2.2, 2.1, 0, 2.4, 1.4, bw.len - 10, P.concreteLight);
    // Striped harbour entrance lighthouse tower at the channel tip (+local Z)
    const tipZ = bw.len * 0.5 - 5;
    h.cylinder(0, 4.4, tipZ, 3.2, 5.2, P.concreteDark);
    h.cylinder(0, 11.4, tipZ, 2.2, 9.2, P.shipWhite);
    h.cylinder(0, 11.4, tipZ, 2.28, 2.4, bw.stripe);
    h.cylinder(0, 16.6, tipZ, 2.5, 1.4, P.steelDark);
    h.cylinder(0, 17.9, tipZ, 1.4, 1.8, P.vtsGlass);
    h.cylinder(0, 19.2, tipZ, 1.7, 0.7, bw.stripe);
    const lx = bw.x + Math.sin(bw.yaw) * tipZ;
    const lz = bw.z + Math.cos(bw.yaw) * tipZ;
    batches.glow.push({
      x: lx, y: 18.0, z: lz, yaw: 0,
      sx: 1.8, sy: 1.6, sz: 1.8,
      color: glow(bw.lightHex, Math.max(1.2, RENDER.neonBrightness * 1.45)),
    });
  }

  // 2. Three anchored offshore freighters / tankers dotting the East & South shipping lanes
  const offshoreShips: readonly { x: number; z: number; yaw: number; len: number; beam: number; tanker: boolean }[] = [
    { x: 385, z: -245, yaw: 0.28, len: 148, beam: 24, tanker: false },
    { x: 520, z: 245, yaw: -0.35, len: 165, beam: 26, tanker: true },
    { x: -65, z: 655, yaw: 1.42, len: 152, beam: 24, tanker: false },
  ];
  for (let si = 0; si < offshoreShips.length; si++) {
    const sh = offshoreShips[si];
    if (low && si === 1) continue;
    if (minatoWaterClearance(route, sh.x, sh.z) > -20) continue;
    h.at(sh.x, sh.z, sh.yaw);
    h.box(0, -0.7, 0, sh.beam, 2.4, sh.len, P.hullBootRed);
    h.box(0, 3.2, 0, sh.beam + 0.6, 5.6, sh.len + 2, P.hullNavy);
    h.box(0, 6.2, 0, sh.beam - 0.8, 0.5, sh.len - 2, P.concreteMid);
    // Tapered bow
    h.box(0, 3.6, -sh.len * 0.5 - 6, sh.beam * 0.56, 6.0, 14, P.hullNavy);
    // Aft white bridge tower + funnel
    const aftZ = sh.len * 0.34;
    h.box(0, 13.0, aftZ, sh.beam * 0.78, 13.5, 13, P.shipWhite);
    h.box(0, 21.2, aftZ - 1.5, sh.beam * 0.96, 2.4, 5.0, P.shipWhite);
    h.box(0, 21.3, aftZ - 4.05, sh.beam * 0.88, 1.1, 0.2, P.vtsGlass);
    h.box(0, 23.6, aftZ + 3.8, 4.6, 6.4, 5.6, sh.tanker ? P.craneOrange : P.craneRed);
    h.box(0, 27.0, aftZ + 3.8, 4.8, 1.2, 5.8, P.steelDark);
    if (sh.tanker) {
      // LNG spherical containment domes along the deck
      for (const dz of [-42, -16, 10]) {
        h.cylinder(0, 9.5, dz, 7.6, 6.8, P.shipWhite);
        h.cylinder(0, 13.5, dz, 5.2, 2.2, P.galvanized);
      }
    } else {
      // Low-poly container deck stacks
      for (let hi = 0; hi < 4; hi++) {
        const hz = -sh.len * 0.34 + hi * 22;
        const col = CARGO_COLORS[(si * 2 + hi) % CARGO_COLORS.length];
        h.box(-sh.beam * 0.22, 9.8, hz, sh.beam * 0.36, 7.2, 16, col);
        h.box(sh.beam * 0.22, 10.6, hz, sh.beam * 0.36, 8.8, 16, CARGO_COLORS[(si + hi + 2) % CARGO_COLORS.length]);
      }
    }
    const mx = sh.x + Math.sin(sh.yaw) * aftZ;
    const mz = sh.z + Math.cos(sh.yaw) * aftZ;
    batches.glow.push({
      x: mx, y: 28.4, z: mz, yaw: 0,
      sx: 0.75, sy: 0.75, sz: 0.75,
      color: glow(P.beaconRed, RENDER.neonBrightness * 1.35),
    });
  }

  // 3. Distant North & West inland industrial port horizon band (silos, logistics sheds & distant port towers)
  // Positioned cleanly outside the circuit perimeter (z < -360 or x < -350) to frame the flat horizon.
  const inlandClusters: readonly { x: number; z: number; yaw: number; kind: 'silo' | 'hall' | 'tower'; scale: number }[] = [
    // North logistics & grain-silo rim behind S1/S2 interchange
    { x: -310, z: -435, yaw: 0.05, kind: 'silo', scale: 1.15 },
    { x: -185, z: -465, yaw: 0.0, kind: 'hall', scale: 1.2 },
    { x: -55, z: -480, yaw: 0.08, kind: 'tower', scale: 1.1 },
    { x: 75, z: -470, yaw: -0.04, kind: 'silo', scale: 1.05 },
    { x: 165, z: -445, yaw: 0.0, kind: 'hall', scale: 1.0 },
    // Far West port-city & refinery rim behind West Port Logistics Skyline
    { x: -425, z: -310, yaw: 0.0, kind: 'tower', scale: 1.25 },
    { x: -455, z: -170, yaw: 0.12, kind: 'silo', scale: 1.2 },
    { x: -445, z: -35, yaw: 0.0, kind: 'tower', scale: 1.3 },
    { x: -435, z: 105, yaw: -0.06, kind: 'hall', scale: 1.15 },
    { x: -415, z: 215, yaw: 0.05, kind: 'silo', scale: 1.0 },
  ];
  for (let i = 0; i < inlandClusters.length; i++) {
    const c = inlandClusters[i];
    if (low && i % 2 === 1) continue;
    if (minatoWaterClearance(route, c.x, c.z) < 16) continue;
    if (!isClearOfAllEdges(route, c.x, c.z, 26)) continue;
    const s = c.scale;
    h.at(c.x, c.z, c.yaw);
    if (c.kind === 'silo') {
      h.box(0, 0.3, 0, 52 * s, 1.0, 24 * s, P.apronGrey);
      for (let k = -2; k <= 2; k++) {
        h.cylinder(k * 9.2 * s, 14 * s, -4 * s, 4.1 * s, 28 * s, P.concreteLight);
        h.cylinder(k * 9.2 * s, 14 * s, 5 * s, 4.1 * s, 28 * s, P.concreteMid);
      }
      // Conveyor headhouse perched along silo tops
      h.box(0, 29.8 * s, 0.5 * s, 46 * s, 3.6 * s, 6.2 * s, P.steelMid);
      h.box(0, 32.0 * s, 0.5 * s, 47 * s, 0.6 * s, 6.8 * s, P.cargoCobalt);
    } else if (c.kind === 'hall') {
      h.box(0, 8.5 * s, 0, 68 * s, 17 * s, 28 * s, P.galvanized);
      h.box(0, 15.8 * s, 0, 68.8 * s, 1.8 * s, 28.8 * s, i % 2 === 0 ? P.cargoTeal : P.craneOrange);
      h.box(0, 17.6 * s, 0, 70 * s, 1.0 * s, 30 * s, P.steelDark);
      h.box(-18 * s, 22 * s, -4 * s, 16 * s, 11 * s, 14 * s, P.concreteBright);
      h.box(-18 * s, 22 * s, 3.1 * s, 13 * s, 4.2 * s, 0.3, P.vtsGlass);
    } else {
      // Stepped maritime corporate tower silhouette
      h.box(0, 24 * s, 0, 28 * s, 48 * s, 24 * s, P.concreteLight);
      h.box(0, 52 * s, 0, 22 * s, 10 * s, 18 * s, P.concreteBright);
      h.box(0, 48 * s, 0, 29 * s, 1.2 * s, 25 * s, P.steelDark);
      for (let f = 1; f <= 4; f++) {
        h.box(0, f * 9.5 * s, 12.1 * s, 24 * s, 3.2 * s, 0.25, P.vtsGlass);
      }
      h.cylinder(5 * s, 62 * s, 0, 0.65, 11 * s, P.steelLight);
    }
  }
}

/**
 * Emits M5–M6 static harbour heroes: moored 210 m Container Cargo Ship, 5 Quay Gantry Cranes,
 * recessed Barge Slip under S5 jump, offshore breakwaters/ships/horizon silhouettes,
 * and bespoke 75 m Minato Port Control Tower (`minato-tower`).
 */
export function emitMinatoHarbour(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addMooredContainerShip(h, batches, route, low);
  addQuayGantryCranes(h, batches, low);
  addBargeSlipAndJumpStructure(h, route, low);
  addHarbourBackdropAndHorizon(h, batches, route, low);
  addPortControlTower(batches, low);
}
