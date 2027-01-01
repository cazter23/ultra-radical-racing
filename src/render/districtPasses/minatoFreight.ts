// M3–M4 District Pass for Course 3 ("Minato Freight & Interchange"):
// - Asymmetric S3 Split Portal Signage ahead of J1_PORT_SPLIT (`PORT FLYOVER` vs `RAIL YARD`)
// - Parallel S3 Freight Rail Siding (ballast, sleepers, steel rails & industrial rail portal arches)
// - Sunlit Container-Stack Yards (rust-red, cobalt, ochre, marine teal & cream 40 ft ISO containers)
// - S4 Drydock Hull Frames (graving dock caissons, keel blocks, ribbed steel vessel hull & shipyard jib crane)
// Visual only, Node-safe, baked into shared Minato Harbour mesh + CityBatches.
import { emitMinatoLogistics } from './minatoLogistics';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  CARGO_COLORS,
  headingOf,
  isClearOfAllEdges,
  isClearOfRoadEnvelope,
  MINATO_PALETTE as P,
  MINATO_RAIL_SIDING_PATH,
  minatoHash,
  minatoWaterClearance,
} from './minatoCommon';

export const CARGO_TILES = ['CARGO_RUST', 'CARGO_COBALT', 'CARGO_OCHRE', 'CARGO_TEAL'] as const;

/**
 * Emits one crisp sunlit container-stack block (`rows × cols` of 40 ft ISO containers on a concrete pad)
 * after verifying the entire footprint clears every road ribbon and bay water polygon.
 */
function emitContainerBlock(
  h: Harbour,
  route: NetworkRoute,
  cx: number,
  cz: number,
  yaw: number,
  rows: number,
  cols: number,
  maxTiers: number,
  low: boolean,
  seed: number,
): void {
  const stepX = 3.0;
  const stepZ = 12.8;
  const halfW = (rows * stepX) * 0.5 + 1.8;
  const halfD = (cols * stepZ) * 0.5 + 1.8;
  const tx = Math.sin(yaw);
  const tz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);

  // Full-footprint check across center + all 4 corners + edge midpoints
  for (const sx of [-1, 0, 1]) {
    for (const sz of [-1, 0, 1]) {
      const px = cx + rx * (sx * halfW) + tx * (sz * halfD);
      const pz = cz + rz * (sx * halfW) + tz * (sz * halfD);
      if (!isClearOfAllEdges(route, px, pz, 2.2)) return;
      if (minatoWaterClearance(route, px, pz) < 3.5) return;
    }
  }

  h.at(cx, cz, yaw);
  // Concrete stacking pad grounded below y = -0.15
  h.box(0, -0.04, 0, halfW * 2, 0.36, halfD * 2, P.apronGrey);

  for (let r = 0; r < rows; r++) {
    const lx = (r - (rows - 1) * 0.5) * stepX;
    for (let c = 0; c < cols; c++) {
      const lz = (c - (cols - 1) * 0.5) * stepZ;
      const hash = minatoHash(cx + r * 7, cz + c * 13, seed);
      const tiers = Math.max(1, Math.min(maxTiers, 1 + Math.floor(hash * maxTiers)));
      for (let t = 0; t < tiers; t++) {
        const y = 1.44 + t * 2.62;
        const colIdx = (seed + (hash < 0.3 ? 1 : 0) + (t === 0 && c % 2 ? 2 : 0)) % 4;
        const col = CARGO_COLORS[colIdx];
        h.box(lx, y, lz, 2.48, 2.58, 12.1, col);
        if (!low && (c === 0 || c === cols - 1)) {
          const end = lz + (c === 0 ? -6.09 : 6.09);
          h.box(lx, y, end, 0.075, 2.49, 0.08, P.steelDark);
          for (const s of [-1, 1]) {
            h.box(lx + s * 0.72, y, end, 0.068, 2.48, 0.12, P.galvanized);
            h.box(lx + s * 0.57, y - 0.46, end, 0.36, 0.105, 0.16, P.steelDark);
          }
        }
        // Painted corrugated brand panels on the outer row faces only (keeps tri count lean!)
        if (!low && (r === 0 || r === rows - 1)) {
          const side = r === 0 ? -1 : 1;
          const tile = CARGO_TILES[colIdx];
          h.panel(lx + side * 1.26, y, lz, 11.9, 2.48, tile, 0xffffff, side * Math.PI * 0.5);
        }
      }
    }
  }
}

/**
 * Emits the asymmetric S3 Split Portal Signage ahead of `J1_PORT_SPLIT` (`y = +18 m`)
 * and the painted concrete/steel gore divider wedge separating `portFlyover` (R) vs `portRailYard` (L).
 */
function addSplitPortalAndRailSiding(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s2c = route.edgeById('s2cUpperCollector');
  if (s2c) {
    // Place full-span overhead split portal ~28 m before J1_PORT_SPLIT on the flared 18 m apron
    const f = edgeFrame(s2c, Math.max(20, s2c.length - 28), 0.25, 0.25);
    const yaw = headingOf(f.tx, f.tz);
    const leftPier = f.leftOuter + 0.9;
    const rightPier = f.rightOuter + 0.9;
    const span = leftPier + rightPier;
    const midOff = (rightPier - leftPier) * 0.5;
    const clearH = 6.9; // >= 6.5 m clear headroom above the +18 m deck

    // Local frame: yaw aligns local +Z along road travel; local +X is LEFT (-right)!
    // So +right maps to local -X, and -left maps to local +X.
    h.at(f.x, f.z, yaw);
    for (const lx of [leftPier, -rightPier]) {
      h.box(lx, f.y + clearH * 0.5 + 0.6, 0, 0.92, clearH + 1.4, 0.92, P.steelDark);
      h.box(lx, f.y + clearH + 1.1, 0, 1.25, 0.5, 1.25, P.craneRed);
    }
    // Overhead steel portal box-truss
    h.box(-midOff, f.y + clearH + 0.95, 0, span + 1.4, 1.05, 0.95, P.steelDark);
    h.box(-midOff, f.y + clearH + 1.56, 0, span + 1.6, 0.22, 1.1, P.safetyYellow);

    // Two large painted directional split boards facing approaching drivers (local -Z -> yaw = Math.PI)
    // Left side (+localX) = portRailYard (`<L RAIL YARD`), Right side (-localX) = portFlyover (`PORT FLYOVER R>`)
    const boardOffset = Math.min(span * 0.24, 4.4);
    h.box(-midOff + boardOffset, f.y + clearH + 0.85, -0.58, 6.4, 2.5, 0.22, P.steelMid);
    h.panel(-midOff + boardOffset, f.y + clearH + 0.85, -0.72, 6.15, 2.32, 'PORT_RAILYARD', 0xffffff, Math.PI);

    h.box(-midOff - boardOffset, f.y + clearH + 0.85, -0.58, 6.4, 2.5, 0.22, P.steelMid);
    h.panel(-midOff - boardOffset, f.y + clearH + 0.85, -0.72, 6.15, 2.32, 'PORT_FLYOVER', 0xffffff, Math.PI);

    const nightMix = Math.min(1, RENDER.nightGlow);
    if (nightMix > 0.15) {
      batches.glow.push({
        x: f.x + f.rx * (-boardOffset) - f.tx * 0.65, y: f.y + clearH + 2.15, z: f.z + f.rz * (-boardOffset) - f.tz * 0.65,
        yaw, sx: 5.8, sy: 0.16, sz: 0.2, color: glow(P.beaconCyan, 1.15 * nightMix),
      });
      batches.glow.push({
        x: f.x + f.rx * boardOffset - f.tx * 0.65, y: f.y + clearH + 2.15, z: f.z + f.rz * boardOffset - f.tz * 0.65,
        yaw, sx: 5.8, sy: 0.16, sz: 0.2, color: glow(P.beaconAmber, 1.15 * nightMix),
      });
    }
  }

  // Painted harbour gore monument sitting cleanly in the split island between portFlyover & portRailYard
  const pf = route.edgeById('portFlyover');
  const pr = route.edgeById('portRailYard');
  if (pf && pr) {
    const f0 = edgeFrame(pf, 18, 0, 0);
    const r0 = edgeFrame(pr, 18, 0, 0);
    const gx = (f0.x + r0.x) * 0.5;
    const gz = (f0.z + r0.z) * 0.5;
    if (isClearOfAllEdges(route, gx, gz, 2.0)) {
      const gyaw = headingOf((f0.tx + r0.tx) * 0.5, (f0.tz + r0.tz) * 0.5);
      h.at(gx, gz, gyaw);
      h.box(0, 9.5, 0, 3.2, 19.4, 8.0, P.concreteMid);
      h.box(0, 19.3, 0, 3.6, 0.5, 8.4, P.safetyYellow);
      h.panel(0, 18.6, -4.08, 3.0, 1.6, 'HAZARD_BAND', 0xffffff, Math.PI);
    }
  }

  // Parallel S3 Freight Rail Siding (ballast bed, wooden sleepers, twin steel rails & overhead rail gantry arches)
  for (let i = 0; i + 1 < MINATO_RAIL_SIDING_PATH.length; i++) {
    const [x0, , z0] = MINATO_RAIL_SIDING_PATH[i];
    const [x1, , z1] = MINATO_RAIL_SIDING_PATH[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = headingOf(x1 - x0, z1 - z0);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    h.at(mx, mz, yaw);
    // Crushed granite ballast embankment + twin steel rails
    h.box(0, 0.08, 0, 5.2, 0.46, len + 1.0, P.railBallast);
    for (const rx of [-0.92, 0.92]) {
      h.box(rx, 0.38, 0, 0.14, 0.16, len + 0.6, P.steelLight);
    }
    if (!low) {
      const sleeperStep = 4.5;
      const count = Math.floor(len / sleeperStep);
      for (let k = 0; k < count; k++) {
        const sz = -len * 0.5 + (k + 0.5) * sleeperStep;
        h.box(0, 0.28, sz, 2.8, 0.12, 0.34, P.timberDark);
      }
    }
  }

  // Five industrial steel rail-yard overhead catenary arches framing the S3 rail siding
  for (const az of [-95, -30, 35, 100, 155]) {
    if (!isClearOfAllEdges(route, 104, az, 4.0)) continue;
    h.at(104, az, 0);
    for (const side of [-1, 1]) {
      h.box(side * 4.4, 5.2, 0, 0.62, 10.6, 0.62, P.steelMid);
      h.box(side * 4.4, 0.6, 0, 1.1, 1.4, 1.1, P.concreteDark);
    }
    h.box(0, 10.2, 0, 9.6, 0.65, 0.65, P.steelMid);
    h.box(0, 9.6, 0, 0.2, 0.8, 0.2, P.safetyYellow);
  }

  // Two industrial rail-yard loading sheds flanking the East side of portRailYard's plunge (x = 122..136)
  for (const sz of [-15, 78]) {
    if (!isClearOfAllEdges(route, 126, sz, 6.0) || minatoWaterClearance(route, 126, sz) < 8.0) continue;
    h.at(126, sz, 0);
    for (const side of [-1, 1]) {
      h.box(side * 7.04, 6.94, 0, 0.22, 2.15, 40, P.vtsGlass);
      for (let z = -20; z <= 20; z += 5) {
        h.box(side * 7.18, 6.9, z, 0.28, 2.34, 0.24, P.windowFrame);
        if (z % 10 !== 0) h.box(side * 7.28, 2.86, z, 0.64, 6.05, 0.45, P.steelMid);
      }
      for (const z of [-21, 21]) h.beam([0, 12.4, z], [side * 7.42, 9.6, z], 0.38, P.steelLight, 0.42);
      h.beam([0, 12.48, 0], [side * 7.42, 9.68, 0], 0.24, P.steelMid, 43.2);
    }
    h.box(0, 4.6, 0, 14.0, 9.4, 42.0, P.galvanized);
    h.box(0, 9.5, 0, 15.0, 0.5, 43.2, P.steelDark);
    h.box(0, 8.7, 0, 14.4, 0.65, 42.4, P.cargoTeal);
    h.panel(-7.08, 2.8, -10, 8.0, 4.8, 'SHUTTER_PORT', 0xffffff, -Math.PI * 0.5);
    h.panel(-7.08, 2.8, 10, 8.0, 4.8, 'SHUTTER_PORT', 0xffffff, -Math.PI * 0.5);
  }
}

/** A maintenance siding and raised service gates parallel to the live freight line. */
function addRailTurnout(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const turnout = [[104, 5], [106, 17], [110, 28], [112, 44], [112, 67]] as const;
  for (let i = 0; i + 1 < turnout.length; i++) {
    const [x, z] = turnout[i], [nx, nz] = turnout[i + 1];
    const len = Math.hypot(nx - x, nz - z);
    h.at((x + nx) / 2, (z + nz) / 2, headingOf(nx - x, nz - z));
    h.box(0, 0.06, 0, 3.05, 0.38, len + 0.6, P.railBallast);
    for (const rail of [-0.92, 0.92]) h.box(rail, 0.35, 0, 0.13, 0.14, len + 0.16, P.steelLight);
    for (let localZ = -len / 2 + 1.4; localZ < len / 2; localZ += low ? 4.2 : 2.6) {
      h.box(0, 0.26, localZ, 2.7, 0.11, 0.28, P.timberDark);
    }
  }
  for (const [x, z] of [[100, 30], [117, 39]] as const) {
    if (!isClearOfRoadEnvelope(route, x, z, 0, 5.6, 2.5)) continue;
    h.at(x, z);
    h.box(0, 0.12, 0, 2.5, 0.28, 3.4, P.concreteMid);
    h.box(-0.68, 0.9, -0.6, 0.84, 1.55, 1.45, P.cargoCream);
    h.box(-0.68, 1.74, -0.6, 0.97, 0.18, 1.55, P.cargoCobalt);
    h.panel(-1.12, 1.22, -0.6, 1.34, 0.58, 'RAIL_SWITCH_03', 0xffffff, -Math.PI * 0.5);
    h.box(0.48, 1.34, 0, 0.27, 2.68, 0.28, P.steelDark);
    for (let k = 0; k < 8; k++) {
      const a = k / 8, b = (k + 1) / 8;
      h.beam([0.48, 1.17 + 3.3 * a, 2.4 * a], [0.48, 1.17 + 3.3 * b, 2.4 * b],
        0.16, k % 2 ? P.craneRed : P.shipWhite);
    }
    h.box(0.48, 2.73, 0, 0.59, 0.44, 0.28, P.steelDark);
    for (const lamp of [-0.16, 0.16]) batches.glow.push({
      x: x + 0.48 + lamp, y: 2.73, z: z - 0.16, yaw: 0, sx: 0.11, sy: 0.12, sz: 0.06,
      color: glow(P.beaconRed, 1.25),
    });
  }
}

/** Emits sunlit container-stack yards across the Customs apron, East Berth, Mid-Yard, and S5 Container Canyon. */
function addContainerYards(h: Harbour, route: NetworkRoute, low: boolean): void {
  // 1. East of S0 Customs Straight & North-West S2b interior staging stacks
  // The gap lines up with the customs gate and clears the view across the apron.
  emitContainerBlock(h, route, 40, -54, 0, 3, 2, 3, low, 11);
  emitContainerBlock(h, route, 44, -121, 0, 3, 2, 2, low, 13);
  emitContainerBlock(h, route, -62, -102, 0, 3, 3, 3, low, 17);
  emitContainerBlock(h, route, -95, -182, Math.PI * 0.5, 3, 3, 2, low, 23);

  // 2. East Berth staging stacks between S1 turnaround and East Seawall
  emitContainerBlock(h, route, 132, -264, 0, 3, 3, 3, low, 31);
  emitContainerBlock(h, route, 134, -158, 0, 3, 2, 3, low, 37);

  // 3. Central Harbour Freight Yard between portFlyover, S6b Causeway, and S4a
  emitContainerBlock(h, route, -82, 118, 0, 4, 4, 3, low, 41);
  emitContainerBlock(h, route, -124, 175, 0, 3, 4, 3, low, 47);
  emitContainerBlock(h, route, -84, 224, Math.PI * 0.5, 3, 3, 2, low, 53);
  emitContainerBlock(h, route, 108, 198, Math.PI * 0.5, 3, 3, 3, low, 59);

  // 4. S5 Container Quay Canyon — flanking both sides of the narrow 12 m s5QuayJump run-up!
  const s5 = route.edgeById('s5QuayJump');
  if (s5) {
    const f0 = edgeFrame(s5, 0, 0, 0);
    const s5Yaw = headingOf(f0.tx, f0.tz);
    // Align container long axis along S5 travel direction (`s5Yaw`)
    for (const u of [34, 78, 122]) {
      const f = edgeFrame(s5, u, 0, 0);
      // North/Left side of S5 (high-visibility container canyon wall!)
      emitContainerBlock(h, route, f.x - f.rx * 18.5, f.z - f.rz * 18.5, s5Yaw, 3, 2, 4, low, 61 + u);
      // South/Right side of S5 (between S5 and South Quay seawall)
      emitContainerBlock(h, route, f.x + f.rx * 16.5, f.z + f.rz * 16.5, s5Yaw, 2, 2, 3, low, 73 + u);
    }
    // Landing apron containers on North side of S5 past the barge slip (u = 310..370)
    for (const u of [318, 366]) {
      const f = edgeFrame(s5, u, 0, 0);
      emitContainerBlock(h, route, f.x - f.rx * 23.0, f.z - f.rz * 23.0, s5Yaw, 3, 2, 3, low, 89 + u);
    }
  }
}

/**
 * Emits S4 Drydock Hull Frames along `s4aDrydockDescent` and inside/outside `s4bDrydockChicane`:
 * graving dock caissons, keel blocks, ribbed steel vessel hull frames under construction,
 * heavy shipyard assembly warehouse, and towering shipyard hammerhead jib crane.
 */
function addDrydockHullFrames(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  // 1. Graving Drydock & Ribbed Cargo Ship Hull Frame nestled inside the S4b loop (`x = -148, z = 348`)
  // S4a is at z = 304.6, S4b loops West to x = -230, S5 runs at z = 393..380 -> (-142, 348) has ~38 m clearance all around!
  const dockX = -140;
  const dockZ = 348;
  if (isClearOfAllEdges(route, dockX, dockZ, 12.0) && minatoWaterClearance(route, dockX, dockZ) > 6.0) {
    h.at(dockX, dockZ, Math.PI * 0.5); // ship aligned East-West along the graving basin
    const dockLen = 68;
    const dockW = 24;
    // Stepped basin walls with access stairs between the coping and the keel floor.
    h.box(0, 0.35, 0, dockW + 12.0, 1.0, dockLen + 10.0, P.concreteMid);
    for (const side of [-1, 1]) {
      h.box(side * 15.4, 0.9, 0, 4.6, 1.85, dockLen + 6.0, P.concreteWet);
      h.box(side * 14.2, 1.52, 0, 3.8, 1.62, dockLen + 4.0, P.concreteLight);
      for (const [start, end] of [[-35.5, -24.1], [-21.9, 4.9], [7.1, 35.5]]) {
        h.box(side * 13.2, 2.03, (start + end) / 2, 2.5, 1.94, end - start, P.concreteMid);
      }
      for (const landing of [-23, 6]) {
        for (let step = 0; step < 8; step++) {
          const height = (step + 1) * 0.27;
          h.box(side * (10.2 + step * 0.46), 0.85 + height * 0.5, landing, 0.48, height, 2.1, P.concreteDark);
        }
        for (const end of [-1.07, 1.07]) {
          h.beam([side * 10.0, 1.85, landing + end], [side * 13.6, 4.1, landing + end], 0.085, P.safetyYellow);
          h.box(side * 13.6, 3.57, landing + end, 0.12, 1.1, 0.12, P.steelDark);
        }
      }
      for (const [z, len] of [[-30, 10], [-8, 23], [21, 27]]) {
        h.box(side * 13.2, 3.28, z, 0.13, 0.12, len, P.safetyYellow);
        for (const end of [-1, 1]) h.box(side * 13.2, 3.13, z + end * len * 0.48, 0.14, 0.41, 0.13, P.steelDark);
      }
    }
    // Concrete keel blocks along dock floor
    for (let kz = -26; kz <= 26; kz += 8) {
      h.box(0, 1.2, kz, 4.2, 1.4, 2.2, P.concreteDark);
    }
    // Massive dark-steel & rust-oxide vessel hull lower shell + internal structural steel hull ribs!
    for (const side of [-1, 1]) {
      const x = side * 9.3;
      for (const y of [4.1, 8.6, 13.1]) {
        h.box(x, y, 0, 2.16, 0.22, 57, P.steelLight);
        h.box(x + side, y + 1, 0, 0.13, 0.14, 57, P.safetyYellow);
      }
      for (let z = -28; z <= 28; z += 7) {
        h.box(x + side, 7.5, z, 0.2, 13.5, 0.2, P.steelMid);
        if (!low && z < 28) h.beam([x + side, 4.1, z], [x + side, 8.6, z + 7], 0.14, P.galvanized);
      }
    }
    h.box(0, 3.6, 0, 14.2, 3.8, 56.0, P.drydockRust);
    h.box(0, 6.2, 0, 15.8, 1.8, 58.0, P.drydockSteel);
    const ribStep = low ? 9 : 5.5;
    for (let rz = -26; rz <= 26; rz += ribStep) {
      for (const side of [-1, 1]) {
        // Curved-look multi-segment vertical steel hull ribs rising to y = 15.5 m
        h.box(side * 7.8, 10.6, rz, 0.95, 9.6, 0.72, P.drydockRust);
        h.beam([side * 7.8, 15.0, rz], [side * 4.2, 15.8, rz], 0.55, P.drydockSteel);
        h.beam([side * 7.6, 7.2, rz], [side * 5.2, 11.4, rz], 0.42, P.steelMid);
      }
      // Transverse deck beam bridging port & starboard hull ribs
      h.box(0, 15.6, rz, 14.8, 0.55, 0.55, P.drydockSteel);
    }
    // Raked steel bow stem assembly at West end (-localZ -> facing S4b chicane drivers!)
    h.beam([0, 2.4, -27], [0, 15.8, -32.5], 1.4, P.drydockRust, 2.2);
    for (const side of [-1, 1]) {
      h.beam([side * 7.6, 15.2, -26], [0, 15.8, -32.5], 0.75, P.drydockSteel);
      h.beam([side * 7.2, 8.0, -26], [0, 9.0, -30.5], 0.75, P.drydockRust);
    }
    // Drydock overhead steel assembly gantry straddling the vessel hull with DRYDOCK_04 fascia
    for (const side of [-1, 1]) {
      h.box(side * 12.2, 11.2, -16, 1.3, 22.0, 1.6, P.craneOrange);
      h.beam([side * 12.2, 18.0, -16], [side * 7.0, 21.8, -16], 0.7, P.craneOrange);
    }
    h.box(0, 22.0, -16, 26.5, 2.2, 2.2, P.craneOrange);
    h.panel(0, 22.0, -17.2, 15.0, 2.1, 'DRYDOCK_04', 0xffffff, Math.PI);
    h.panel(0, 22.0, -14.8, 15.0, 2.1, 'DRYDOCK_04', 0xffffff, 0);
  }

  // 2. Heavy Shipyard Fabrication Shed North of S4a Drydock Descent (`x = -142, z = 264`)
  if (isClearOfRoadEnvelope(route, -142, 264, 0, 16, 4.0)) {
    h.at(-142, 264, 0);
    h.box(0, 6.2, 0, 56.0, 12.8, 22.0, P.concreteMid);
    h.box(0, 12.9, 0, 58.0, 0.75, 23.6, P.steelDark);
    h.box(0, 11.6, 0, 56.6, 1.0, 22.6, P.craneOrange);
    // Corrugated steel bay doors facing South (+localZ toward S4a Drydock Descent!)
    for (const bx of [-16, 0, 16]) {
      h.panel(bx, 3.4, 11.08, 10.0, 6.4, 'SHUTTER_PORT', 0xffffff, 0);
    }
    h.box(0, 9.2, 11.15, 16.0, 2.4, 0.35, P.steelDark);
    h.panel(0, 9.2, 11.38, 15.4, 2.15, 'DRYDOCK_04', 0xffffff, 0);
  }

  // 3. Towering Red Shipyard Hammerhead Jib Crane West of S4b Chicane (`x = -260, z = 352`)
  const craneX = -260;
  const craneZ = 352;
  if (isClearOfAllEdges(route, craneX, craneZ, 6.0) && minatoWaterClearance(route, craneX, craneZ) > 3.0) {
    h.at(craneX, craneZ, 0.45);
    h.box(0, 1.5, 0, 8.0, 3.4, 8.0, P.concreteDark);
    h.box(0, 16.5, 0, 3.2, 28.0, 3.2, P.craneRed);
    h.box(0, 31.5, 0, 4.8, 3.2, 6.2, P.shipWhite);
    h.box(0, 31.5, 2.6, 3.6, 1.8, 1.4, P.vtsGlass);
    // Hammerhead horizontal jib + counterweight boom reaching East over Drydock 04
    h.box(0, 34.0, 10.0, 2.2, 2.2, 42.0, P.craneRed);
    h.box(0, 33.4, -12.0, 3.4, 3.0, 6.0, P.concreteDark);
    h.beam([0, 42.0, 0], [0, 34.6, 28.0], 0.45, P.steelLight);
    h.beam([0, 42.0, 0], [0, 34.6, -13.0], 0.45, P.steelLight);
    h.box(0, 37.8, 0, 1.6, 8.6, 1.6, P.craneRed);
    batches.glow.push({
      x: craneX, y: 42.8, z: craneZ, yaw: 0, sx: 0.55, sy: 0.55, sz: 0.55,
      color: glow(P.beaconRed, RENDER.neonBrightness * 1.4),
    });
  }
}

/**
 * Emits M3–M4 static split portal signage, S3 freight rail siding, sunlit container yards,
 * and S4 drydock hull frames.
 */
export function emitMinatoFreight(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  addSplitPortalAndRailSiding(h, batches, route, low);
  addRailTurnout(h, batches, route, low);
  emitMinatoLogistics(h, route, low);
  addContainerYards(h, route, low);
  addDrydockHullFrames(h, batches, route, low);
}
