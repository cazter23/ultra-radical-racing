// K0–K6 Bespoke dusk steelworks & quarry structures, blast-furnace tunnel, slag canal truss,
// ore crusher house, quarry sump station, harbour ore cranes, retaining works & drift rubber
// for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`). Node-safe, zero colliders.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { emitForkOverheadGantry } from '../streetscape';
import { emitFoundryServiceFront, emitQuarryShoulder } from './kazanRoadside';
import {
  headingOf,
  isClearOfAllEdges,
  KAZAN_CRUSHER_POS,
  KAZAN_FURNACE_TOWERS,
  KAZAN_PALETTE as P,
  KAZAN_SLAG_CONVEYOR_PATH,
  KAZAN_SUMP_POS,
  KAZAN_TUNNEL_FAN_US,
} from './kazanCommon';
import {
  emitClimbRockAndCrusherPipes,
  emitFurnaceHall,
  emitPitHairpinCragsAndReturnPipes,
  emitSlagCrossingDetails,
} from './kazanScenes';

/**
 * K0: Foundry Yard Start/Finish Portal (`z = -105`), overhead industrial pipe-bridges (`z = -56, -158`),
 * monumental Twin Blast Furnace Towers #1 & #2 flanking S0, and Cooling Stack #3 framing S6 return.
 */
function addFoundryYardAndFurnaces(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s0 = route.edgeById('s0FoundryStraight');
  if (!s0) return;

  // 1. Working Rolling Mill Furnace Hall enclosing `s0FoundryStraight` (`z = -124..-206`, strictly ahead of z = -105 start portal!)
  emitFurnaceHall(h, batches, low);
  emitFoundryServiceFront(h, batches, low);
  const amber = glow(P.sodiumAmber, RENDER.neonBrightness * 1.45);

  // 2. Overhead industrial pipe-bridge & ore-conveyor truss spanning S0 at z = -114 (frames the Furnace Hall mouth; buckets ride at y = 14.4 m!)
  h.at(0, -114, 0);
  for (const px of [-24, -13.5, 13.5, 24]) {
    h.box(px, 6.2, 0, 1.6, 12.4, 2.2, P.steelDark);
  }
  h.box(1, 13.0, 0, 76, 1.6, 3.4, P.steelMid);
  h.box(1, 15.8, 0, 76, 0.55, 3.6, P.steelDark);
  if (!low) {
    for (let x = -34; x <= 32; x += 8) {
      h.beam([x, 12.4, -1.5], [x + 6, 15.6, -1.5], 0.22, P.rustSteel);
      h.beam([x, 12.4, 1.5], [x + 6, 15.6, 1.5], 0.22, P.rustSteel);
    }
  }
  // Twin hot-blast gas pipes running parallel at z = -54 (bottom y = 11.2 m)
  h.at(0, -54, 0);
  for (const side of [-1, 1]) {
    h.box(side * 12.8, 6.0, 0, 1.5, 12.0, 2.0, P.steelDark);
  }
  h.box(0, 12.0, -0.7, 29.0, 1.35, 1.2, P.rustSteel);
  h.box(0, 12.0, 0.7, 29.0, 1.35, 1.2, P.steelLight);

  // 3. Monumental Twin Blast Furnace Towers #1 & #2 + Cooling Stack #3 (bespoke Kazan skyline landmarks!)
  for (const bf of KAZAN_FURNACE_TOWERS) {
    h.at(bf.x, bf.z, bf.yaw);
    const H = bf.height;
    // Heavy reinforced concrete blast-furnace hearth pedestal & cast-house hall
    h.box(0, bf.y0 + 7.5, 0, 24, 15, 22, P.concreteDark);
    h.box(0, bf.y0 + 15.6, 0, 25.5, 1.2, 23.5, P.steelDark);
    // Primary cylindrical furnace shaft + stepped steel jacket rings (flush on pedestal/ground)
    h.cylinder(0, bf.y0 + H * 0.44, 0, 13.2, H * 0.72, P.steelDark);
    h.cylinder(0, bf.y0 + H * 0.78, 0, 10.6, H * 0.22, P.rustSteel);
    h.cylinder(0, bf.y0 + H * 0.92, 0, 7.6, H * 0.16, P.steelMid);
    // Bleeder flare crown at top of stack
    h.box(0, bf.y0 + H + 1.4, 0, 11.5, 1.4, 11.5, P.steelDark);
    // Flanking Cowper hot-blast stoves seated flush onto ground y = bf.y0 - 0.4 m
    for (const sz of [-13.5, 13.5]) {
      const stoveH = H * 0.64;
      h.cylinder(-7.5, bf.y0 + stoveH * 0.5 - 0.4, sz, 6.4, stoveH, P.rustSteel);
      h.cylinder(-7.5, bf.y0 + stoveH - 0.6, sz, 6.8, 1.8, P.steelLight);
    }
    // External structural gantry legs & horizontal inspection catwalks
    if (!low) {
      for (const sx of [-9.0, 9.0]) {
        for (const sz of [-9.0, 9.0]) {
          h.box(sx, bf.y0 + H * 0.5, sz, 1.2, H * 0.94, 1.2, P.steelMid);
        }
      }
      for (const catY of [24, 38, 52]) {
        if (catY < H - 4) h.box(0, bf.y0 + catY, 0, 19.6, 0.75, 19.6, P.steelLight);
      }
    }
    // Illuminated `'BLAST FURNACE'` plaque facing S0 Foundry Yard
    h.box(0, bf.y0 + 11.8, 11.3, 12.6, 3.0, 0.35, P.steelDark);
    h.panel(0, bf.y0 + 11.8, 11.55, 12.0, 2.6, 'BLAST FURNACE', 0xffffff, 0);
    // Glowing molten furnace-hearth cast-house windows & vertical warning strips
    const furnaceGlow = glow(P.moltenOrange, RENDER.neonBrightness * 1.55);
    batches.glow.push(
      { x: bf.x, y: bf.y0 + 5.8, z: bf.z + (bf.x < 0 ? 11.3 : -11.3), yaw: bf.yaw, sx: 14.5, sy: 1.6, sz: 0.4, color: furnaceGlow },
      { x: bf.x, y: bf.y0 + H * 0.64, z: bf.z, yaw: bf.yaw, sx: 15.2, sy: 0.45, sz: 15.2, color: amber },
    );
  }

  // 4. Heavy steel truss support piers flanking S0 where `s2bViaductClimb` spans overhead at z ~ -225 (y = +20 m)
  const s2b = route.edgeById('s2bViaductClimb');
  if (s2b) {
    const fCross = edgeFrame(s2b, 392, 0.56, 0.56);
    for (const dAlong of [-22, 22]) {
      const px = fCross.x + fCross.tx * dAlong;
      const pz = fCross.z + fCross.tz * dAlong;
      if (!isClearOfAllEdges(route, px, pz, 2.0)) continue;
      h.at(px, pz, headingOf(fCross.tx, fCross.tz));
      for (const side of [-1, 1]) {
        h.box(side * 6.8, 9.4, 0, 1.8, 18.8, 2.2, P.steelDark);
      }
      h.box(0, 18.2, 0, 16.0, 1.4, 2.6, P.steelMid);
      if (!low) {
        h.beam([-6.4, 2.0, 0], [6.4, 17.6, 0], 0.45, P.rustSteel);
        h.beam([6.4, 2.0, 0], [-6.4, 17.6, 0], 0.45, P.rustSteel);
      }
    }
  }
}

/**
 * K2: Ore Crusher House & Screening Tower anchored outside S2a Crusher Switchback (`y = +12.0 m`).
 */
function addOreCrusherHouse(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const [cx, cy, cz] = KAZAN_CRUSHER_POS;
  const s2a = route.edgeById('s2aCrusherHairpin');
  const fMid = s2a ? edgeFrame(s2a, s2a.length * 0.5, 0, 0) : null;
  const yaw = fMid ? Math.atan2(fMid.x - cx, fMid.z - cz) : -Math.PI * 0.5;

  h.at(cx, cz, yaw);
  // Concrete plinth anchoring down into the East Quarry Rim slope
  h.box(0, cy - 6.0, 0, 32, 14.0, 26, P.concreteDark);
  // Heavy corrugated steel crusher house + upper grizzly screening hopper tower
  h.box(0, cy + 9.0, 0, 28, 18.0, 22, P.steelMid);
  h.box(0, cy + 23.0, -2.0, 18, 12.0, 16, P.rustSteel);
  h.box(0, cy + 31.5, -2.0, 12, 5.5, 12, P.steelDark);
  // Twin raw-ore surge silos beside the crusher
  for (const sx of [-19, 19]) {
    h.cylinder(sx, cy + 12.0, -3.0, 10.5, 24.0, P.concreteLight);
    h.cylinder(sx, cy + 24.8, -3.0, 11.2, 1.8, P.steelDark);
  }
  if (!low) {
    h.box(0, cy + 18.4, 0, 29.4, 0.9, 23.4, P.hazardYellow);
  }
  // High-visibility `'ORE CRUSHER'` board facing S2a drivers
  h.box(0, cy + 14.5, 11.2, 14.0, 3.2, 0.35, P.steelDark);
  h.panel(0, cy + 14.5, 11.45, 13.4, 2.8, 'ORE CRUSHER', 0xffffff, 0);

  const warm = glow(P.sodiumAmber, RENDER.neonBrightness * 1.45);
  batches.glow.push(
    { x: cx, y: cy + 18.8, z: cz, yaw, sx: 22, sy: 0.45, sz: 22, color: warm },
    { x: cx, y: cy + 29.5, z: cz, yaw, sx: 14, sy: 0.45, sz: 14, color: glow(P.moltenOrange, RENDER.neonBrightness * 1.4) },
  );
}

/**
 * K3: `J1_FURNACE_SPLIT` fork gantry & prow, `conveyorJump` Ore-Conveyor Steel Truss Bridge,
 * and `slagTunnel` curved Blast-Furnace Tunnel with warm amber light rings & ceiling fan housings.
 */
function addFurnaceSplitStructures(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. J1_FURNACE_SPLIT overhead fork gantry (`<L KEEP LEFT` Conveyor Jump / `R> KEEP RIGHT` Slag Tunnel)
  const s2b = route.edgeById('s2bViaductClimb');
  if (s2b) {
    const f = edgeFrame(s2b, s2b.length - 36, 0.35, 0.35);
    emitForkOverheadGantry(
      batches, f.x, f.y + 0.6, f.z, headingOf(f.tx, f.tz), f.rx, f.rz,
      f.leftOuter + 0.5, f.rightOuter + 0.5, 14, 13, 6.6,
    );
  }

  // Split divider prow between jSplitMain and jSplitBranch (strictly clear of both legs)
  const jm = route.edgeById('jSplitMain');
  const jb = route.edgeById('jSplitBranch');
  if (jm && jb) {
    const fm = edgeFrame(jm, jm.length - 4, 0.56, 0.56);
    const fb = edgeFrame(jb, jb.length - 4, 0.56, 0.56);
    const px = (fm.x + fb.x) * 0.5;
    const pz = (fm.z + fb.z) * 0.5;
    const py = (fm.y + fb.y) * 0.5;
    const yaw = headingOf((fm.tx + fb.tx) * 0.5, (fm.tz + fb.tz) * 0.5);
    if (isClearOfAllEdges(route, px, pz, 2.2)) {
      h.at(px, pz, yaw);
      h.box(0, py + 1.5, 0, 2.4, 3.0, 5.4, P.concreteMid);
      h.box(0, py + 3.2, 0, 2.8, 0.45, 5.8, P.steelDark);
      const cyan = cityAccent(P.cyanTelemetry, RENDER.neonBrightness * 1.4, px, pz);
      const amber = glow(P.moltenOrange, RENDER.neonBrightness * 1.45);
      for (let k = 0; k < 3; k++) {
        const yy = py + 1.1 + k * 0.68;
        batches.glow.push(
          { x: px - fm.rx * 1.1, y: yy, z: pz - fm.rz * 1.1, yaw: yaw - 0.18, sx: 0.22, sy: 0.22, sz: 2.8, color: cyan },
          { x: px + fm.rx * 1.1, y: yy, z: pz + fm.rz * 1.1, yaw: yaw + 0.18, sx: 0.22, sy: 0.22, sz: 2.8, color: amber },
        );
      }
    }
  }

  // 2. `conveyorJump` Entry Portal (`'CONVEYOR JUMP'`) + Warren Steel Truss Side Walls (strictly outside barriers!)
  const jump = route.edgeById('conveyorJump');
  if (jump) {
    const fEnt = edgeFrame(jump, 36, 0.56, 0.56);
    const entHalf = Math.max(fEnt.leftOuter, fEnt.rightOuter) + 1.55;
    const entYaw = headingOf(fEnt.tx, fEnt.tz);
    h.at(fEnt.x, fEnt.z, entYaw);
    for (const side of [-1, 1]) {
      h.box(side * entHalf, fEnt.y + 6.4, 0, 1.8, 12.8, 2.4, P.steelDark);
    }
    // Overhead portal lintel at y = fEnt.y + 11.4 m (clears >= 10.5 m jump headroom!)
    h.box(0, fEnt.y + 12.2, 0, entHalf * 2 + 2.4, 2.4, 2.2, P.steelDark);
    h.panel(0, fEnt.y + 12.2, -1.16, 10.2, 2.0, 'CONVEYOR JUMP', 0xffffff, Math.PI);
    batches.glow.push({
      x: fEnt.x, y: fEnt.y + 10.85, z: fEnt.z, yaw: entYaw,
      sx: entHalf * 1.75, sy: 0.22, sz: 0.28, color: cityAccent(P.cyanTelemetry, RENDER.neonBrightness * 1.45, fEnt.x, fEnt.z),
    });

    // The conveyor gantry tapers out before the launch so the canal and landing
    // appear together. The main Warren diagonals read even at low detail.
    const trussEnd = (jump.definition.jumps?.[0]?.startU ?? 130) - 13.0;
    const bayCount = low ? 4 : 5;
    const bayLength = (trussEnd - 42) / bayCount;
    for (let i = 0; i < bayCount; i++) {
      const u = 42 + i * bayLength;
      const f = edgeFrame(jump, u, 0.56, 0.56);
      const end = edgeFrame(jump, u + bayLength, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const half = Math.max(f.leftOuter, f.rightOuter) + 1.5;
      const h0 = i === bayCount - 1 ? 3.9 : 5.8;
      const h1 = i === bayCount - 1 ? 1.32 : i === bayCount - 2 ? 3.9 : 5.8;
      const delta = end.y - f.y;
      h.at(f.x, f.z, yaw, f.y);
      for (const side of [-1, 1]) {
        const x = side * half;
        h.box(x, h0 * 0.5, 0, 0.72, h0, 0.85, P.steelDark);
        h.beam([x, h0, 0], [x, h1 + delta, bayLength], 0.64, P.rustDark, 0.74);
        h.beam([x, 1.05, 0], [x, 1.05 + delta, bayLength], 0.36, P.steelDark, 0.49);
        h.beam([x, 1.05, 0], [x, h1 + delta, bayLength], 0.42, P.steelDark, 0.52);
        if (!low && i < bayCount - 1) h.beam([x, h0, 0], [x, 1.05 + delta, bayLength], 0.26, P.rustSteel, 0.34);
      }
    }

    // Exposed Slag Crossing cooling crust plates, molten seams & hot-lit conveyor trestle supports
    emitSlagCrossingDetails(h, batches, route, low);

    // Parallel elevated steel ore-conveyor truss gallery along KAZAN_SLAG_CONVEYOR_PATH (for animated buckets)
    for (let i = 0; i + 1 < KAZAN_SLAG_CONVEYOR_PATH.length; i++) {
      const [x0, y0, z0] = KAZAN_SLAG_CONVEYOR_PATH[i];
      const [x1, y1, z1] = KAZAN_SLAG_CONVEYOR_PATH[i + 1];
      h.at(0, 0, 0);
      h.beam([x0, y0 - 1.1, z0], [x1, y1 - 1.1, z1], 1.15, P.steelDark, 2.2);
      h.beam([x0, y0 + 1.2, z0], [x1, y1 + 1.2, z1], 0.45, P.rustSteel, 2.4);
      if (isClearOfAllEdges(route, x0, z0, 3.0)) {
        h.box(x0, (y0 - 1.5) * 0.5, z0, 1.6, y0 - 1.5, 1.6, P.steelMid);
      }
    }
  }

  // 3. `slagTunnel` Curved Dark Blast-Furnace Tunnel (`u = 107..297 m`, `clearH = 8.4 m`)
  const tun = route.edgeById('slagTunnel');
  if (tun) {
    const tDef = tun.definition.tunnels?.[0];
    const uStart = tDef ? Math.max(0, tDef.startU) : 107;
    const uEnd = tDef ? Math.min(tun.length, tDef.endU) : 297;
    const segStep = low ? 18 : 12;
    const clearH = 8.4;

    for (let u = uStart; u < uEnd - 0.5; u += segStep) {
      const segLen = Math.min(segStep + 1.1, uEnd - u + 0.8);
      const uMid = Math.min(uEnd, u + segLen * 0.5);
      const f = edgeFrame(tun, uMid, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.5; // strictly outside barrier
      const isCoolExit = uMid > uEnd - 38;
      const isApertureBay = !isCoolExit && uMid > uStart + 22 && Math.floor((uMid - uStart) / segStep) % 3 === 1;
      h.at(f.x, f.z, yaw);

      for (const side of [-1, 1]) {
        const wx = side * (halfSpan + 0.9);
        h.box(wx, f.y + 3.4, 0, 2.0, 8.8, segLen, isCoolExit ? P.steelDark : P.refractoryDark);
        h.beam([side * (halfSpan + 0.2), f.y + 6.4, 0], [side * (halfSpan - 2.6), f.y + clearH + 0.4, 0], 1.5, P.steelDark, segLen);
        // Deep ribbed refractory-brick & blackened-steel arch ribs every bay
        h.box(side * (halfSpan + 0.12), f.y + 3.8, -segLen * 0.44, 0.82, 7.8, 1.05, isCoolExit ? P.steelMid : P.rustDark);
        // Elevated maintenance walkway catwalk & safety handrail tucked cleanly along tunnel walls
        h.box(side * (halfSpan + 0.16), f.y + 1.28, 0, 0.64, 0.22, segLen * 0.96, P.steelMid);
        if (!low) {
          h.box(side * (halfSpan - 0.08), f.y + 2.15, 0, 0.10, 0.10, segLen * 0.94, P.hazardYellow);
        }
      }
      // Heavy refractory steel-plate roof crown (bottom at f.y + clearH = f.y + 8.4 m!)
      h.box(0, f.y + clearH + 0.95, 0, halfSpan * 2 + 2.8, 1.9, segLen, P.steelDark);
      h.box(0, f.y + clearH + 0.1, -segLen * 0.44, halfSpan * 1.5, 0.55, 1.0, isCoolExit ? P.steelLight : P.rustSteel);
      // Insulated side main above the walk. Flanged drops at the inspection bays.
      const pipeX = halfSpan - 0.06;
      const pipeY = f.y + 4.62;
      h.horizontalTank(pipeX, pipeY, 0, 0.83, segLen, P.stainedConcrete, Math.PI / 2);
      h.horizontalTank(pipeX, pipeY, -segLen * 0.43, 0.98, 0.26, P.rustSteel, Math.PI / 2);
      if (isApertureBay || isCoolExit) {
        const zTurn = segLen * 0.26;
        h.cylinder(pipeX, pipeY - 0.63, zTurn, 0.84, 1.26, P.stainedConcrete);
        h.horizontalTank(pipeX, pipeY, zTurn, 0.94, 0.95, P.stainedConcrete, Math.PI / 2);
        h.cylinder(pipeX, pipeY - 1.18, zTurn, 0.98, 0.23, P.rustSteel);
        h.box(pipeX + 0.3, pipeY - 1.29, zTurn, 0.88, 0.35, 0.48, P.steelDark);
      }

      // Protected furnace inspection aperture revealing hot metal behind vertical steel bars (right wall, local -X!)
      if (isApertureBay) {
        const ax = -(halfSpan + 0.06);
        h.box(ax, f.y + 3.6, 0, 0.46, 2.8, 5.4, P.steelDark);
        for (const bz of [-2.0, -1.0, 0, 1.0, 2.0]) {
          h.box(ax + 0.25, f.y + 3.6, bz, 0.14, 2.4, 0.14, P.steelDark);
        }
        // Contained white-hot -> molten-orange furnace hearth visible strictly inside the armored aperture!
        const wPosX = f.x + f.rx * (halfSpan + 0.04);
        const wPosZ = f.z + f.rz * (halfSpan + 0.04);
        batches.glow.push({
          x: wPosX, y: f.y + 3.6, z: wPosZ, yaw, sx: 0.16, sy: 1.56, sz: 4.45,
          color: glow(P.moltenOrange, 1.18),
        });
      }

      // Caged fixtures pick out the rib and catwalk a bay at a time.
      const lampX = halfSpan - 1.05, lampZ = -segLen * 0.38;
      h.box(lampX, f.y + 5.9, lampZ, 0.44, 0.42, 1.18, P.steelDark);
      batches.glow.push({
        x: f.x - f.rx * lampX + f.tx * lampZ, z: f.z - f.rz * lampX + f.tz * lampZ,
        y: f.y + 5.66, yaw, sx: 0.31, sy: 0.09, sz: 0.9,
        color: glow(isCoolExit ? 0xc4d8de : P.sodiumWarm, 1.22),
      });
    }

    // Heavy industrial steel/concrete tunnel portals at uStart & uEnd with `'SLAG TUNNEL'` board
    for (const [uPortal, isEntry] of [[uStart, true], [uEnd, false]] as const) {
      const f = edgeFrame(tun, uPortal, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.5;
      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1]) {
        h.box(side * (halfSpan + 1.6), f.y + 5.6, 0, 3.2, 13.8, 4.2, P.concreteMid);
      }
      h.box(0, f.y + clearH + 2.1, 0, halfSpan * 2 + 6.6, 4.2, 4.2, P.steelDark);
      h.box(0, f.y + clearH + 4.35, 0, halfSpan * 2 + 7.2, 0.65, 4.7, P.rustSteel);
      if (isEntry) {
        h.box(0, f.y + clearH + 1.85, -2.22, 10.0, 2.2, 0.28, P.steelDark);
        h.panel(0, f.y + clearH + 1.85, -2.4, 9.6, 1.98, 'SLAG TUNNEL', 0xffffff, Math.PI);
      }
      const pCol = glow(P.moltenOrange, RENDER.neonBrightness * 1.48);
      batches.glow.push({
        x: f.x - f.tx * (isEntry ? 2.15 : -2.15), y: f.y + clearH - 0.15, z: f.z - f.tz * (isEntry ? 2.15 : -2.15),
        yaw, sx: halfSpan * 1.85, sy: 0.26, sz: 0.26, color: pCol,
      });
    }

    // Five recessed ceiling exhaust fan housings at KAZAN_TUNNEL_FAN_US (rotors animated in kazanMotion.ts!)
    for (const u of KAZAN_TUNNEL_FAN_US) {
      const f = edgeFrame(tun, u, 0.56, 0.56);
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      h.cylinder(0, f.y + 7.75, 0, 2.6, 0.55, P.steelDark);
      h.cylinder(0, f.y + 7.45, 0, 2.15, 0.22, P.steelMid);
    }
  }
}

/**
 * K4/K5/K6: Open-Pit Quarry Sump Pump Station & Floodlight Mast (`y = -8.0 m`),
 * retaining walls along S1/S4/S6 grades, and distant East Harbour Ore Pier & Unloader Cranes.
 */
function addQuarrySumpAndHarbourPier(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Quarry Sump Pump Station & Floodlight Mast inside S5 Pit-Floor Hairpin (`y = -8.0 m`)
  const [sx, sy, sz] = KAZAN_SUMP_POS;
  h.at(sx, sz, Math.PI * 0.75);
  h.box(0, sy + 2.4, 0, 14, 5.2, 12, P.concreteMid);
  h.box(0, sy + 6.4, -1.0, 10, 3.2, 8, P.steelMid);
  // Twin vertical dewatering pump discharge pipes climbing toward the quarry rim
  for (const px of [-3.2, 3.2]) {
    h.cylinder(px, sy + 8.0, 3.6, 1.35, 16.0, P.rustSteel);
  }
  // Tall 28 m Quarry Floodlight Lattice Tower illuminating the entire -8 m open-pit amphitheatre
  h.box(0, sy + 14.0, 0, 2.4, 28.0, 2.4, P.steelDark);
  h.box(0, sy + 28.2, 0, 7.6, 1.4, 2.4, P.steelLight);
  h.box(0, sy + 4.2, 6.2, 9.6, 2.2, 0.3, P.steelDark);
  h.panel(0, sy + 4.2, 6.45, 9.2, 1.9, 'QUARRY PIT', 0xffffff, 0);
  const floodCol = glow(P.sodiumWarm, RENDER.neonBrightness * 1.65);
  batches.glow.push(
    { x: sx, y: sy + 27.6, z: sz, yaw: Math.PI * 0.75, sx: 7.0, sy: 0.9, sz: 2.8, color: floodCol },
    { x: sx, y: sy + 6.8, z: sz, yaw: Math.PI * 0.75, sx: 9.2, sy: 0.32, sz: 8.4, color: glow(P.moltenOrange, RENDER.neonBrightness * 1.25) },
  );

  // 2. Heavy industrial concrete retaining toes flanking S1 climb & S4/S6 quarry ramps
  const wallSpecs: readonly [string, number, number, -1 | 1][] = [
    ['s1QuarryClimb', 75, 285, -1],
    ['s4QuarryPlunge', 110, 285, 1],
    ['s6PitExitReturn', 18, 175, 1],
  ];
  const wStep = low ? 22 : 14;
  for (const [edgeId, u0, u1, side] of wallSpecs) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let u = u0; u < Math.min(u1, e.length - 6); u += wStep) {
      const f = edgeFrame(e, u + wStep * 0.5, 0.56, 0.56);
      const out = (side < 0 ? f.leftOuter : f.rightOuter) + 2.4;
      const wx = f.x + f.rx * side * out;
      const wz = f.z + f.rz * side * out;
      if (!isClearOfAllEdges(route, wx, wz, 1.1)) continue;
      h.at(wx, wz, headingOf(f.tx, f.tz));
      h.box(0, f.y + 1.8, 0, 1.8, 7.2, wStep + 0.8, P.concreteDark);
      h.box(0, f.y + 5.5, 0, 2.2, 0.45, wStep + 0.8, P.steelDark);
      // Exposed drainage, segmented buttresses and amber bench markers.
      h.box(side*0.93,f.y+2.5,0,0.45,5.6,1.35,P.steelLight);
      h.box(side*1.05,f.y+4.65,0,0.32,0.4,wStep+0.4,P.rustSteel);
      h.box(side*1.1,f.y+3.7,0,0.24,0.68,1.6,P.hazardYellow);
      if (!low) for (const dz of [-3,3]) {
        h.box(side*0.94,f.y+2.3,dz,0.18,4.6,0.25,P.steelMid);
      }
      batches.glow.push({x:wx-f.rx*side*1.28,y:f.y+3.67,z:wz-f.rz*side*1.28,
        yaw:headingOf(f.tx,f.tz),sx:0.18,sy:0.22,sz:1.1,color:glow(P.sodiumWarm,1.85)});
    }
  }

  // 3. Distant East Harbour Ore Pier, Unloader Gantry Cranes, Bulk Ore Carriers & North Seawall (`x ~ +260..+520`)
  // Concrete seawall quay apron framing the entire western shoreline of the East Harbour Basin
  h.at(286, 150, 0);
  h.box(0, 0.8, 0, 32, 2.6, 400, P.concreteMid); // main southern ore quay deck
  h.box(-15, 2.2, 0, 1.4, 0.85, 400, P.hazardYellow);
  h.at(306, -140, 0);
  h.box(0, 0.8, 0, 22, 2.6, 210, P.concreteMid); // northern harbour bulkhead quay (z = -245..-35)
  h.box(-10, 2.2, 0, 1.2, 0.8, 210, P.hazardYellow);
  // Coastal fuel/LNG storage tanks along the northern harbour apron (breaks up the skyline behind S1/S2b)
  for (const [tx, tz, dia, th] of [
    [262, -205, 22, 16],
    [262, -165, 22, 16],
    [262, -125, 20, 14],
    [262, -85, 20, 14],
  ] as const) {
    h.at(tx, tz, 0);
    h.cylinder(0, th * 0.5, 0, dia, th, P.concreteLight);
    h.cylinder(0, th - 1.4, 0, dia + 0.6, 1.8, P.craneOrange);
    h.cylinder(0, th + 0.5, 0, dia * 0.96, 0.9, P.steelDark);
  }
  // Distant eastern breakwater jetty & maritime channel beacon framing the harbour water horizon
  h.at(510, -236, 0);
  h.box(0, 1.4, 0, 340, 3.6, 14, P.concreteDark);
  h.at(520, 456, 0);
  h.box(0, 1.4, 0, 320, 3.6, 14, P.concreteDark);
  for (const cz of [-160, -60, 40, 145, 250]) {
    const cx = cz < -30 ? 306 : 294;
    h.at(cx, cz, Math.PI * 0.5);
    // Heavy steel-framed ship-to-shore ore unloader crane (44 m tall silhouette against dusk horizon)
    for (const lx of [-8.5, 8.5]) {
      for (const lz of [-6.5, 6.5]) {
        h.box(lx, 18.0, lz, 1.6, 36.0, 1.6, P.craneOrange);
      }
    }
    h.box(0, 26.0, 0, 20.0, 2.2, 15.0, P.steelDark);
    h.box(0, 35.5, 6.0, 5.2, 3.6, 56.0, P.craneOrange); // cantilevered ship-unloader boom over harbour water
    if (!low) {
      h.box(0, 42.0, -4.0, 16.0, 1.8, 8.0, P.steelLight);
      h.beam([0, 42.5, -4.0], [0, 36.5, 31.0], 0.32, P.galvSteel);
      h.beam([0, 42.5, -4.0], [0, 36.5, -19.0], 0.32, P.galvSteel);
    }
    batches.glow.push({
      x: cx, y: 43.2, z: cz, yaw: 0, sx: 1.4, sy: 1.4, sz: 1.4,
      color: glow(P.beaconRed, RENDER.neonBrightness * 1.4),
    });
  }
  // Two moored bulk iron-ore carriers alongside East Ore Pier (`z = 145` & `z = -110`)
  for (const [sx, sz, sLen] of [[342, 145, 175], [352, -110, 148]] as const) {
    h.at(sx, sz, 0);
    h.box(0, 3.2, 0, 28, 9.2, sLen, P.rustDark);
    h.box(0, 8.2, 0, 26, 1.4, sLen - 7, P.steelDark);
    for (const hz of [-0.30, -0.10, 0.10, 0.30]) {
      h.box(0, 9.8, hz * sLen, 18, 2.2, 22, P.oreOchre); // raw iron-ore cargo hatches
    }
    h.box(0, 17.0, -sLen * 0.38, 22, 17.0, 24, P.concreteLight); // aft bridge superstructure
  }
}

/** Emits all static Kazan steelworks & quarry structures into the shared `Harbour` builder. */
export function emitKazanStructures(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addFoundryYardAndFurnaces(h, batches, route, low);
  emitClimbRockAndCrusherPipes(h, batches, route, low);
  addOreCrusherHouse(h, batches, route, low);
  addFurnaceSplitStructures(h, batches, route, low);
  addQuarrySumpAndHarbourPier(h, batches, route, low);
  emitQuarryShoulder(h, route, low);
  emitPitHairpinCragsAndReturnPipes(h, batches, route, low);
}

/**
 * Emits Custom Mesh #4 (`kazan-drift-rubber`): dark tire-rubber skid decals hugging the racing line
 * through both opposing `R = 28 m` drift hairpins (`s2aCrusherHairpin` right / `s5PitHairpin` left).
 */
export function addKazanDriftRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const pos: number[] = [];
  const idx: number[] = [];

  const appendStrip = (edge: CompiledEdge, u0: number, u1: number, lat: number, halfW: number) => {
    const steps = Math.max(8, Math.ceil((u1 - u0) / 3.5));
    const base = pos.length / 3;
    for (let k = 0; k <= steps; k++) {
      const u = u0 + ((u1 - u0) * k) / steps;
      const f = edgeFrame(edge, u, 0, 0);
      const y = f.y + 0.035;
      const lx = f.x + f.rx * (lat - halfW);
      const lz = f.z + f.rz * (lat - halfW);
      const rx = f.x + f.rx * (lat + halfW);
      const rz = f.z + f.rz * (lat + halfW);
      pos.push(lx, y, lz, rx, y, rz);
    }
    for (let k = 0; k < steps; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };

  const s2a = route.edgeById('s2aCrusherHairpin');
  if (s2a) {
    for (const offset of [-0.95, 0.95]) {
      appendStrip(s2a, 14, s2a.length - 12, 2.8 + offset, 0.24);
      appendStrip(s2a, 18, s2a.length - 14, 0.2 + offset, 0.20);
    }
  }
  const s5 = route.edgeById('s5PitHairpin');
  if (s5) {
    for (const offset of [-0.95, 0.95]) {
      appendStrip(s5, 14, s5.length - 12, -2.8 + offset, 0.24);
      appendStrip(s5, 18, s5.length - 14, -0.2 + offset, 0.20);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: 0x0b0d12,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kazan-drift-rubber';
  mesh.userData.disposeMaterial = true;
  mesh.userData.noShadowCast = true;
  batches.customMeshes.push(mesh);
}
