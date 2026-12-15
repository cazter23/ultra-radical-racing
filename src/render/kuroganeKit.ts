// Kurogane Ridge & Viaduct (`c2-kurogane-ridge`) bespoke coastal/mountain visual art kit.
// Visual only: zero colliders, zero runtime impact on fixed-step physics or parity.
// Builds cleanly in Node tests too (zero DOM canvas usage inside meshes).
import * as THREE from 'three';
import { glow } from '../track/trackMesh';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import { RENDER } from './renderConfig';
import { cityAccent } from './buildingMaterials';
import { rectPoints, TAKEN, type Occupancy } from './cityGrid';
import { edgeFrame, type RoadLookup } from './cityPlanning';
import type { CityBatches } from './cityKit';
import type { NetworkCityPlan } from './cityPlanning';
import { Harbour } from './harbourArt';
import { emitBrakingBoard, emitCornerChevron, emitDoubleCornerChevron, emitForkOverheadGantry, emitPalmTree } from './streetscape';
import { emitKuroganeCoast } from './districtPasses/kuroganeCoast';
import { emitKuroganePaddock } from './districtPasses/kuroganePaddock';
import { emitKuroganeRidge } from './districtPasses/kuroganeRidge';
import { emitKuroganeTerrain } from './districtPasses/kuroganeTerrain';
import { emitKuroganeVillage } from './districtPasses/kuroganeVillage';
import { acquireKuroganeAtlas, kuroganeAtlasRows } from './districtPasses/kuroganeArt';
import { KUROGANE_PALETTE as KP, registerKuroganeSurfaces } from './districtPasses/kuroganeCommon';

const SPIRE_X = -137.0;
const SPIRE_Z = 427.5;

const PYLON_US = [88, 182] as const;

/**
 * Shared 2D centerline + deck height (`y = 23.0 m`) for the elevated Ridge Coastal Express viaduct
 * along the mountainside north & west of `s2CliffGallery` and `s3aRidgeClimb`.
 */
export const RIDGE_EXPRESS_PATH: readonly (readonly [number, number, number])[] = [
  [-200, 23.0, -540],
  [-390, 23.0, -545],
  [-545, 23.0, -525],
  [-602, 23.0, -430],
  [-605, 23.0, -245],
  [-605, 23.0, -50],
] as const;

const BASALT_DARK = KP.basaltDark;
const BASALT_MID = KP.basaltMid;
const BASALT_CAP = KP.basaltCap;
const CONCRETE = KP.concrete;
const CONCRETE_MID = KP.concreteMid;
const CONCRETE_DARK = KP.concreteDark;
const STEEL_DARK = KP.steelDark;
const STEEL_MID = KP.steelMid;
const CABLE_STEEL = KP.cableSteel;
const SPIRE_DARK = KP.spireDark;
const SPIRE_SILVER = KP.spireSilver;

function headingOf(tx: number, tz: number) {
  return Math.atan2(tx, tz);
}

function edgeCurveSign(e: CompiledEdge, u: number): 1 | -1 | 0 {
  const f0 = edgeFrame(e, Math.max(0, u - 2), 0, 0);
  const f1 = edgeFrame(e, Math.min(e.length, u + 2), 0, 0);
  const cross = f0.tx * f1.tz - f0.tz * f1.tx;
  if (Math.abs(cross) < 0.008) return 0;
  return cross > 0 ? 1 : -1;
}

function markStrip(grid: Occupancy, x0: number, z0: number, x1: number, z1: number, halfW: number) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  rectPoints((x0 + x1) * 0.5, (z0 + z1) * 0.5, tx, tz, len * 0.5, halfW, (x, z) => grid.mark(x, z, TAKEN, true));
}

/**
 * Reserves coastal headland, bridge pylons, mountainside retaining zones, pit lane, and hillside
 * transit corridor before random city buildings/props are planned.
 */
export function reserveKurogane(route: NetworkRoute, grid: Occupancy, _roads: RoadLookup): void {
  // 1. Bridge-landing sightline cone toward the Coastal Observatory Spire (authoredLandmarks claims the Spire plot itself).
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) {
    const fEnd = edgeFrame(s5, s5.length, 0, 0);
    const dx = SPIRE_X - fEnd.x;
    const dz = SPIRE_Z - fEnd.z;
    const dist = Math.hypot(dx, dz) || 1;
    const reach = Math.max(10, dist - 22);
    markStrip(grid, fEnd.x, fEnd.z, fEnd.x + (dx / dist) * reach, fEnd.z + (dz / dist) * reach, 16);
    // Reserve bridge pylon caissons and deck flanks.
    for (const u of PYLON_US) {
      const f = edgeFrame(s5, u, 0, 0);
      rectPoints(f.x, f.z, f.tx, f.tz, 6, 13, (x, z) => grid.mark(x, z, TAKEN, true));
    }
    const f0 = edgeFrame(s5, 0, 0, 0);
    markStrip(grid, f0.x, f0.z, fEnd.x, fEnd.z, 13);
  }

  // 2. Elevated curve retaining wall aprons & split divider island.
  for (const id of ['s1ViaductClimb', 's2CliffGallery', 's4aSwitchback1', 's4bChute', 's4cSwitchback2']) {
    const e = route.edgeById(id);
    if (!e) continue;
    for (let u = 0; u <= e.length; u += 10) {
      const f = edgeFrame(e, u, 0, 0);
      const extraRight = id === 's2CliffGallery' && u < 116 ? 16 : 6;
      const w = 13 + extraRight * 0.5;
      rectPoints(f.x + f.rx * (extraRight * 0.25), f.z + f.rz * (extraRight * 0.25), f.tx, f.tz, 7, w, (x, z) =>
        grid.mark(x, z, TAKEN, true),
      );
    }
  }
  // Keep split island interior clear of random buildings.
  markStrip(grid, -527.5, -196, -527.5, -30, 12);

  // 3. Ridge Coastal Express hillside viaduct corridor & clear s3a sightline apron between track (-527.5) and viaduct (-605).
  for (let i = 0; i + 1 < RIDGE_EXPRESS_PATH.length; i++) {
    const [x0, , z0] = RIDGE_EXPRESS_PATH[i];
    const [x1, , z1] = RIDGE_EXPRESS_PATH[i + 1];
    markStrip(grid, x0, z0, x1, z1, 8.0);
  }
  markStrip(grid, -572, -415, -572, -255, 34);

  // 4. Causeway pit & grandstand apron (west of s0Causeway), gateway pylons, Touge PA, and east seawall strip.
  rectPoints(-28, -130, 0, -1, 88, 17, (x, z) => grid.mark(x, z, TAKEN, true));
  for (const gx of [-12.6, 12.6]) {
    rectPoints(gx, -255, 0, -1, 4, 4, (x, z) => grid.mark(x, z, TAKEN, true));
  }
  rectPoints(-472, -510, 1, 0, 22, 12, (x, z) => grid.mark(x, z, TAKEN, true));
  markStrip(grid, 14.5, -305, 14.5, 260, 4.5);

  // 5. Offshore wind turbine footprints in East Kurogane Bay & Downtown Hero Tower sites.
  for (const [wx, wz] of [[240, -160], [310, 60], [220, 290]] as const) {
    rectPoints(wx, wz, 1, 0, 8, 8, (x, z) => grid.mark(x, z, TAKEN, true));
  }
  for (const [hx, hz] of [[-118, -168], [-168, -112]] as const) {
    rectPoints(hx, hz, 1, 0, 15, 14, (x, z) => grid.mark(x, z, TAKEN, true));
  }
}

function addTerracedHillside(h: Harbour, _batches: CityBatches, route: NetworkRoute, low: boolean) {
  // Clean engineered battered viaduct abutment walls & counterfort piers under elevated roads
  // (replaces the repetitive 3-step dark box staircase and removes distracting flank glow strips).
  const step = low ? 18 : 12;
  for (const id of ['s1ViaductClimb', 's4aSwitchback1', 's4bChute', 's4cSwitchback2']) {
    const e = route.edgeById(id);
    if (!e) continue;
    for (let u = 0; u <= e.length - step * 0.4; u += step) {
      const f = edgeFrame(e, Math.min(e.length, u), 0.56, 0.56);
      if (f.y < 1.3) continue;
      const segLen = Math.min(step + 1.4, e.length - u + 1.2);
      const lOff = f.leftOuter;
      const rOff = f.rightOuter;
      const yaw = headingOf(f.tx, f.tz);
      const midOff = (rOff - lOff) * 0.5;
      const baseW = lOff + rOff + 0.6;
      const topY = f.y - 1.0;

      h.at(f.x, f.z, yaw);
      if (topY > 0.4) {
        // Upper concrete viaduct deck girder & coping lip directly under road soffit
        h.box(-midOff, topY - 0.55, 0, baseW + 0.9, 1.1, segLen, CONCRETE_MID);
        // Main engineered battered embankment wall grounded cleanly below y = -1.6 m
        const wallH = topY + 0.6;
        h.box(-midOff, (topY - 2.6) * 0.5, 0, baseW + 1.6, wallH, segLen, BASALT_MID);
      }
      // Periodic structural concrete buttress ribs (read as engineering, not a stacked staircase)
      if (!low && topY > 3.5) {
        for (const side of [-1, 1]) {
          const lx = -midOff + side * (baseW * 0.5 + 1.15);
          h.box(lx, (topY - 2.2) * 0.5, 0, 1.35, topY + 0.4, 1.6, CONCRETE_DARK);
        }
      }
      // Broad lower stone footing grounded well below y = 0
      const footH = Math.min(3.8, topY * 0.36);
      if (footH > 0.6) {
        h.box(-midOff, (footH - 2.2) * 0.5, 0, baseW + 4.4, footH + 1.8, segLen, BASALT_DARK);
      }
    }
  }
}

function addSplitInfrastructure(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean) {
  // Architectural V-piers supporting s3aRidgeClimb, split legs, and s3bSplitExit
  for (const id of ['s3aRidgeClimb', 'jSplitMain', 'ridgeUpper', 'jSplitBranch', 'ridgeLower', 's3bSplitExit']) {
    const e = route.edgeById(id);
    if (!e) continue;
    const spacing = low ? 38 : 28;
    for (let u = 18; u < e.length - 12; u += spacing) {
      const f = edgeFrame(e, u, 0, 0);
      if (f.y < 6) continue;
      const top = f.y - 1.05;
      const prof = e.profileAt(u);
      const capW = Math.min(11.5, prof.leftWidth + prof.rightWidth - 1.5);
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      h.box(0, 0.4, 0, 4.6, 1.2, 2.8, STEEL_DARK);
      h.beam([-1.4, 0.8, 0], [-capW * 0.42, top - 0.5, 0], 1.15, CONCRETE);
      h.beam([1.4, 0.8, 0], [capW * 0.42, top - 0.5, 0], 1.15, CONCRETE);
      h.box(0, top - 0.45, 0, capW, 0.9, 2.2, CONCRETE);
    }
  }

  // Central Split Divider Wall & Illuminated Nose/Tail Wedges along x = -527.5, z = -188 .. -38
  h.at(-527.5, -113, 0);
  h.box(0, 8.6, 0, 5.4, 17.8, 134, BASALT_MID);
  h.box(0, 17.7, 0, 6.2, 0.7, 136, STEEL_DARK);
  for (const dz of [-50, -25, 0, 25, 50]) {
    h.box(0, 8.8, dz, 7.6, 17.4, 2.4, CONCRETE);
  }

  // Illuminated approach prow facing North (-Z) toward approaching drivers on s3a
  const cyanCol = cityAccent(0x00e8ff, RENDER.neonBrightness * 1.4, -527.5, -188);
  const magCol = cityAccent(0xff36c6, RENDER.neonBrightness * 1.4, -527.5, -188);
  batches.dark.push({ x: -527.5, y: 17.2, z: -190, yaw: 0, sx: 4.4, sy: 2.2, sz: 4.8 });
  for (let k = 0; k < 3; k++) {
    const yy = 16.6 + k * 0.75;
    batches.glow.push({ x: -525.2, y: yy, z: -192 + k * 0.4, yaw: 0.25, sx: 0.25, sy: 0.22, sz: 4.2, color: cyanCol });
    batches.glow.push({ x: -529.8, y: yy, z: -192 + k * 0.4, yaw: -0.25, sx: 0.25, sy: 0.22, sz: 4.2, color: magCol });
  }

  // Elevated J1_SPLIT Overhead Fork Gantry on s3aRidgeClimb (u = 118 m, 32 m ahead of J1_SPLIT)
  const s3a = route.edgeById('s3aRidgeClimb');
  if (s3a) {
    const f = edgeFrame(s3a, 118, 0.25, 0.25);
    // Variant 14 (<L KEEP LEFT) on left side (ridgeUpper), Variant 13 (R> KEEP RIGHT) on right side (ridgeLower)
    emitForkOverheadGantry(batches, f.x, f.y + 0.8, f.z, headingOf(f.tx, f.tz), f.rx, f.rz, f.leftOuter, f.rightOuter, 14, 13, 6.2);
  }
}

function addCliffGalleryColonnade(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean) {
  const s2 = route.edgeById('s2CliffGallery');
  if (!s2) return;
  const galEndU = 112;
  const seg = low ? 16 : 11;
  const headroom = 7.2;

  for (let u = 0; u < galEndU; u += seg) {
    const len = Math.min(seg + 0.8, galEndU - u);
    const f = edgeFrame(s2, u + len * 0.5, 0.7, 0.7);
    const lOff = f.leftOuter;
    const rOff = f.rightOuter;
    const roofTop = f.y + headroom;
    const span = lOff + rOff + 2.6;
    const midRight = (rOff - lOff) * 0.5;
    const yaw = headingOf(f.tx, f.tz);

    h.at(f.x, f.z, yaw);
    // North rock-cut retaining wall on right (+right -> local -X) with full-height concrete ribs & panels
    const wallX = -rOff - 2.0;
    h.box(wallX - 0.4, f.y + headroom * 0.5, 0, 2.2, headroom + 1.4, len + 0.4, CONCRETE_DARK);
    h.box(wallX + 0.7, f.y + headroom * 0.5, -len * 0.42, 1.35, headroom + 0.6, 1.35, CONCRETE);
    h.box(wallX + 0.55, f.y + 1.5, 0, 1.0, 2.8, len + 0.4, CONCRETE_MID);
    // Overhanging rock-cut concrete roof canopy + clean inner concrete soffit
    h.box(-midRight - 0.6, roofTop + 0.75, 0, span + 2.0, 1.5, len + 0.4, CONCRETE_MID);
    // Heavy concrete portal rib + open-sea colonnade column on left (-right -> local +X)
    h.box(-midRight, roofTop - 0.25, -len * 0.42, span + 1.0, 1.0, 1.4, CONCRETE);
    h.box(lOff + 0.48, (roofTop + 0.4) * 0.5 - 0.6, -len * 0.42, 1.45, roofTop + 1.6, 1.45, CONCRETE);
    // Concrete parapet coping beam along seaward open edge
    h.box(lOff + 0.52, f.y + 0.45, 0, 1.15, 0.9, len + 0.4, CONCRETE_MID);
    // Diagonal structural knee brace between sea column and roof rib
    h.beam([lOff + 0.48, roofTop - 2.2, -len * 0.42], [lOff - 1.9, roofTop - 0.2, -len * 0.42], 0.68, STEEL_MID);

    // Restrained alternating warm amber & cool ceiling luminaires (clear architectural rhythm, less glare)
    const hex = Math.floor(u / seg) % 2 === 0 ? 0xffb868 : 0x8beeff;
    batches.glow.push({
      x: f.x + f.rx * midRight - f.tx * (len * 0.42),
      y: roofTop - 0.82,
      z: f.z + f.rz * midRight - f.tz * (len * 0.42),
      yaw,
      sx: span * 0.46,
      sy: 0.14,
      sz: 0.22,
      color: cityAccent(hex, RENDER.neonBrightness * 1.05, f.x, f.z),
    });
    // Subtle north retaining-wall navigation reflector ticks (replaces blinding continuous cyan strip)
    batches.glow.push({
      x: f.x + f.rx * (rOff + 0.2),
      y: f.y + 2.1,
      z: f.z + f.rz * (rOff + 0.2),
      yaw,
      sx: 0.12,
      sy: 0.14,
      sz: 1.8,
      color: cityAccent(0x00e8ff, RENDER.neonBrightness * 0.85, f.x, f.z),
    });
  }
}

function addCableStayedBridge(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean) {
  const s5 = route.edgeById('s5BridgeJump');
  if (!s5) return;

  const pylonHeight = 45.0;
  const fStart = edgeFrame(s5, 0, 0, 0);
  const fEnd = edgeFrame(s5, s5.length, 0, 0);
  const yaw = headingOf(fStart.tx, fStart.tz);

  // Approach piers grounded cleanly in the strait & shoreline below waterY (-1.8 m)
  for (const u of [16, 240, 290]) {
    const f = edgeFrame(s5, u, 0, 0);
    const prof = s5.profileAt(u);
    const capW = prof.leftWidth + prof.rightWidth + 0.8;
    const pierTop = f.y - 1.0;
    if (pierTop <= 0.5) continue;
    h.at(f.x, f.z, yaw);
    h.box(0, pierTop - 0.55, 0, capW, 1.1, 2.4, CONCRETE);
    for (const sx of [-capW * 0.34, capW * 0.34]) {
      h.box(sx, (pierTop - 3.2) * 0.5, 0, 1.7, pierTop + 3.2, 2.0, STEEL_MID);
    }
  }

  // Twin Illuminated A-Frame Pylons & radiating Suspender Cables
  const cableStep = low ? 24 : 14;
  for (const uPylon of PYLON_US) {
    const fp = edgeFrame(s5, uPylon, 0, 0);
    const prof = s5.profileAt(uPylon);
    const halfSpread = Math.max(prof.leftWidth, prof.rightWidth) + 1.85; // outside 12 m deck barriers
    const legBaseX = halfSpread + 2.6;
    const legTopX = 2.6;
    const footY = -3.4;

    h.at(fp.x, fp.z, yaw);
    // Caisson footings rising slightly above waterY (-1.8 m)
    for (const side of [-1, 1]) {
      h.box(side * legBaseX, -1.6, 0, 4.4, 3.6, 6.2, BASALT_MID);
      // Angled A-frame leg climbing from water caisson to pylon crown
      h.beam([side * legBaseX, footY, 0], [side * legTopX, pylonHeight, 0], 1.75, CONCRETE);
      h.beam([side * (legBaseX - 0.15), fp.y - 1.5, 0], [side * legTopX, pylonHeight, 0], 0.5, STEEL_DARK);
    }
    // Lower deck-support crossbeam & upper portal crossbeams
    h.box(0, fp.y - 1.35, 0, halfSpread * 2 + 2.4, 1.3, 3.0, CONCRETE);
    h.box(0, 25.0, 0, (halfSpread + 1.2) * 1.42, 1.4, 2.2, STEEL_MID);
    h.box(0, 39.5, 0, 9.5, 1.4, 2.4, STEEL_MID);
    h.box(0, pylonHeight + 0.6, 0, 7.6, 1.4, 2.8, STEEL_DARK);

    // Full-height cyan neon accent strips & red aviation crown beacons
    const pylonCyan = cityAccent(0x00e8ff, RENDER.neonBrightness * 1.5, fp.x, fp.z);
    const beaconRed = glow(0xff2c3d, RENDER.neonBrightness * 1.6);
    for (const side of [-1, 1]) {
      batches.glow.push({
        x: fp.x + fp.rx * (side * (halfSpread + 0.45)),
        y: (fp.y + pylonHeight) * 0.5,
        z: fp.z + fp.rz * (side * (halfSpread + 0.45)),
        yaw,
        sx: 0.24,
        sy: pylonHeight - fp.y - 2,
        sz: 0.24,
        color: pylonCyan,
      });
      batches.glow.push({
        x: fp.x + fp.rx * (side * legTopX),
        y: pylonHeight + 1.55,
        z: fp.z + fp.rz * (side * legTopX),
        yaw,
        sx: 0.55,
        sy: 0.45,
        sz: 0.55,
        color: beaconRed,
      });
    }
    batches.glow.push({
      x: fp.x,
      y: 39.5,
      z: fp.z,
      yaw,
      sx: 7.4,
      sy: 0.34,
      sz: 2.55,
      color: pylonCyan,
    });

    // Fan of steel suspender stay cables anchored along outer deck sides
    const fanHalf = 58;
    for (let du = -fanHalf; du <= fanHalf; du += cableStep) {
      if (Math.abs(du) < 10) continue;
      const uDeck = Math.max(4, Math.min(255, uPylon + du));
      const fd = edgeFrame(s5, uDeck, 0, 0);
      const frac = Math.min(1, Math.abs(du) / fanHalf);
      const anchorY = 28.0 + frac * 14.5;
      const deckZLocal = uDeck - uPylon;
      const deckEdgeX = Math.max(fd.leftOuter, fd.rightOuter) + 0.45;
      for (const side of [-1, 1]) {
        h.beam([side * legTopX, anchorY, 0], [side * deckEdgeX, fd.y + 0.4, deckZLocal], 0.16, CABLE_STEEL);
      }
    }
  }

  // Glowing deck-edge light rails along the cable-stayed span (u = 0 .. 270 m)
  const railStep = low ? 22 : 14;
  for (let u = 8; u <= 270; u += railStep) {
    const f = edgeFrame(s5, u, 0.35, 0.35);
    const lLat = -f.leftOuter;
    const rLat = f.rightOuter;
    const isPylonZone = Math.abs(u - PYLON_US[0]) < 12 || Math.abs(u - PYLON_US[1]) < 12;
    const hex = isPylonZone ? 0xff9a28 : 0x00e8ff;
    const col = cityAccent(hex, RENDER.neonBrightness * 1.25, f.x, f.z);
    for (const lat of [lLat, rLat]) {
      batches.glow.push({ x: f.x + f.rx * lat, y: f.y + 1.38, z: f.z + f.rz * lat, yaw, sx: 0.24, sy: 0.42, sz: 0.24, color: col });
    }
  }

  void fEnd;
}

function addObservatorySpire(batches: CityBatches, low: boolean) {
  const h = new Harbour();
  h.at(SPIRE_X, SPIRE_Z, 0.35);

  // Two-tier coastal basalt headland plinth (grounded to y = -2.8 m inside bay water edge)
  h.cylinder(0, 0.1, 0, 38, 5.8, BASALT_DARK);
  h.cylinder(0, 3.4, 0, 26, 2.2, BASALT_CAP);
  h.box(0, 7.2, 0, 18, 6.2, 18, SPIRE_DARK);

  // Four swept buttress fins + tapered obsidian core climbing to y = 60 m
  h.cylinder(0, 31.0, 0, 10.4, 58.0, SPIRE_DARK);
  h.cylinder(0, 56.0, 0, 6.8, 12.0, SPIRE_SILVER);
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const cx = Math.sin(a) * 11.2;
    const cz = Math.cos(a) * 11.2;
    h.beam([cx * 1.15, 2.5, cz * 1.15], [cx * 0.38, 52.0, cz * 0.38], 1.7, STEEL_MID);
  }

  // Cantilevered Double-Ring Observatory Disc (y = 58 .. 67 m, radius 13.5 m)
  h.cylinder(0, 58.5, 0, 25.0, 1.6, STEEL_MID);
  h.cylinder(0, 61.5, 0, 27.5, 4.4, SPIRE_DARK);
  h.cylinder(0, 64.5, 0, 24.5, 1.5, SPIRE_SILVER);

  // Upper sky-gallery pod + needle spire to y = 95.0 m
  h.cylinder(0, 68.5, 0, 12.0, 6.8, SPIRE_DARK);
  h.cylinder(0, 73.0, 0, 7.6, 2.4, SPIRE_SILVER);
  h.cylinder(0, 84.0, 0, 1.8, 21.6, SPIRE_SILVER);

  const data = h.finish();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.58,
  });
  const mesh = new THREE.Mesh(data.geometry, mat);
  mesh.name = 'kurogane-spire';
  mesh.userData.disposeMaterial = true;
  mesh.castShadow = !low;
  mesh.receiveShadow = true;
  batches.customMeshes.push(mesh);

  // Unmistakable HDR glowing observatory rings & spire light veins (visible from s5BridgeJump crest 350+ m out)
  const cyanCol = cityAccent(0x00e8ff, RENDER.neonBrightness * 1.55, SPIRE_X, SPIRE_Z);
  const magCol = cityAccent(0xff36c6, RENDER.neonBrightness * 1.45, SPIRE_X, SPIRE_Z);
  const topWhite = glow(0xe8ffff, RENDER.neonBrightness * 1.8);

  const ringPts = low ? 8 : 12;
  for (let i = 0; i < ringPts; i++) {
    const a = (i / ringPts) * Math.PI * 2;
    const rx = Math.sin(a) * 14.0;
    const rz = Math.cos(a) * 14.0;
    batches.glow.push({ x: SPIRE_X + rx, y: 59.6, z: SPIRE_Z + rz, yaw: a, sx: 4.8, sy: 0.42, sz: 0.42, color: cyanCol });
    batches.glow.push({ x: SPIRE_X + rx * 0.94, y: 64.0, z: SPIRE_Z + rz * 0.94, yaw: a, sx: 4.4, sy: 0.36, sz: 0.36, color: magCol });
  }
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + 0.35;
    batches.glow.push({
      x: SPIRE_X + Math.sin(a) * 5.2,
      y: 31.0,
      z: SPIRE_Z + Math.cos(a) * 5.2,
      yaw: a,
      sx: 0.32,
      sy: 48.0,
      sz: 0.32,
      color: cyanCol,
    });
  }
  batches.glow.push({ x: SPIRE_X, y: 95.0, z: SPIRE_Z, yaw: 0, sx: 1.0, sy: 2.2, sz: 1.0, color: topWhite });
}

function addCausewayPromenadeAndBayProps(h: Harbour, batches: CityBatches, low: boolean) {
  // 1. East Causeway Seawall Promenade palms & restrained coping marker lights (z = -295..255)
  for (let z = -288; z <= 252; z += low ? 34 : 22) {
    emitPalmTree(batches, 13.6, 0, z, z * 0.23, 0.95);
    batches.glow.push({
      x: 16.9,
      y: 0.35,
      z,
      yaw: 0,
      sx: 0.16,
      sy: 0.12,
      sz: 1.6,
      color: cityAccent(Math.abs(z) % 44 < 22 ? 0xffb35c : 0x00e8ff, RENDER.neonBrightness * 0.85, 16.9, z),
    });
  }

  // 3. Offshore Wind Turbine Towers & Strait Channel Buoys (static towers; rotors animated in kuroganeMotion)
  for (const [wx, wz] of [[240, -160], [310, 60], [220, 290]] as const) {
    h.at(wx, wz, 0.6);
    h.cylinder(0, 0.2, 0, 8.2, 6.2, BASALT_MID);
    h.cylinder(0, 31.0, 0, 3.0, 62.0, SPIRE_SILVER);
    h.box(0, 62.0, 1.2, 2.8, 2.8, 5.4, SPIRE_SILVER);
    batches.glow.push({ x: wx, y: 63.8, z: wz, yaw: 0.6, sx: 0.55, sy: 0.5, sz: 0.55, color: glow(0xff2c3d, RENDER.neonBrightness * 1.5) });
  }
  for (const [bx, bz, hex] of [
    [-250, 118, 0x00e8ff],
    [-162, 160, 0xff36c6],
    [-110, 96, 0x00e8ff],
    [-295, 48, 0xff9a28],
  ] as const) {
    h.at(bx, bz, 0);
    h.cylinder(0, -1.5, 0, 2.2, 1.4, STEEL_DARK);
    batches.glow.push({ x: bx, y: -0.4, z: bz, yaw: 0, sx: 0.5, sy: 0.7, sz: 0.5, color: cityAccent(hex, RENDER.neonBrightness * 1.4, bx, bz) });
  }
}

function addHillsideTransitViaduct(h: Harbour, batches: CityBatches, low: boolean) {
  const step = low ? 26 : 18;
  for (let i = 0; i + 1 < RIDGE_EXPRESS_PATH.length; i++) {
    const [x0, y0, z0] = RIDGE_EXPRESS_PATH[i];
    const [x1, y1, z1] = RIDGE_EXPRESS_PATH[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = headingOf(x1 - x0, z1 - z0);
    h.at((x0 + x1) * 0.5, (z0 + z1) * 0.5, yaw);
    const y = (y0 + y1) * 0.5;
    // Elevated concrete box guideway & teal/cyan trim
    h.box(0, y - 0.8, 0, 3.8, 1.1, len + 2.4, CONCRETE);
    h.box(0, y - 1.45, 0, 2.4, 0.35, len + 2.0, STEEL_DARK);
    for (const side of [-1, 1]) {
      h.box(side * 1.78, y - 0.05, 0, 0.25, 0.75, len + 2.0, SPIRE_SILVER);
    }
    batches.glow.push({
      x: (x0 + x1) * 0.5,
      y: y - 1.0,
      z: (z0 + z1) * 0.5,
      yaw,
      sx: 4.05,
      sy: 0.14,
      sz: len * 0.9,
      color: cityAccent(0x00e8ff, RENDER.neonBrightness * 1.05, x0, z0),
    });

    // Grounded concrete & steel piers along the ridge span
    const piers = Math.max(2, Math.floor(len / step));
    for (let k = 1; k < piers; k++) {
      const f = k / piers;
      const px = x0 + (x1 - x0) * f;
      const pz = z0 + (z1 - z0) * f;
      h.at(px, pz, yaw);
      h.box(0, (y - 1.5) * 0.5 - 0.2, 0, 1.8, y - 1.1, 2.0, CONCRETE);
      h.box(0, y - 1.3, 0, 4.0, 0.75, 2.3, STEEL_MID);
    }
  }

  // Mountain rock portal housings at both ends of the Ridge Express viaduct
  for (const [endIdx, dirIdx] of [[0, 1], [RIDGE_EXPRESS_PATH.length - 1, RIDGE_EXPRESS_PATH.length - 2]] as const) {
    const [ex, ey, ez] = RIDGE_EXPRESS_PATH[endIdx];
    const [nx, , nz] = RIDGE_EXPRESS_PATH[dirIdx];
    h.at(ex, ez, headingOf(nx - ex, nz - ez));
    h.box(0, ey * 0.5 + 1.5, -6, 12.0, ey + 9.0, 14.0, BASALT_DARK);
    h.box(0, ey + 1.6, 0.5, 6.2, 5.2, 1.6, STEEL_DARK);
    batches.glow.push({ x: ex, y: ey + 4.1, z: ez, yaw: headingOf(nx - ex, nz - ez), sx: 5.8, sy: 0.25, sz: 0.3, color: cityAccent(0x00e8ff, RENDER.neonBrightness * 1.35, ex, ez) });
  }
}

function addElevatedBrakingAndChevrons(batches: CityBatches, route: NetworkRoute, low: boolean) {
  const emitBoard = (edge: CompiledEdge, u: number, side: -1 | 1, distance: 150 | 75) => {
    const f = edgeFrame(edge, u, 0, 0);
    const extra = f.y > 0.3 ? 0.28 : 1.15;
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    emitBrakingBoard(batches, f.x + f.rx * lat, f.y > 0.3 ? f.y + 1.15 : 0, f.z + f.rz * lat, headingOf(f.tx, f.tz), distance);
  };

  // Braking boards ahead of S2 chicane, S4a Switchback 1, S4c Switchback 2, and S5b Coastal Turn.
  const s3b = route.edgeById('s3bSplitExit');
  if (s3b) emitBoard(s3b, 10, 1, 75);
  const jrm = route.edgeById('jRejoinMain');
  if (jrm) emitBoard(jrm, 6, 1, 150);
  const jrb = route.edgeById('jRejoinBranch');
  if (jrb) emitBoard(jrb, 6, 1, 150);

  const s4b = route.edgeById('s4bChute');
  if (s4b) {
    emitBoard(s4b, 22, -1, 150);
    emitBoard(s4b, 98, -1, 75);
  }
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) emitBoard(s5, 295, 1, 150);

  // Elevated corner directional chevrons mounted on the outer parapet top (stacked double chevrons on S4 hairpins)
  const step = low ? 22 : 14;
  for (const id of ['s2CliffGallery', 's4aSwitchback1', 's4cSwitchback2']) {
    const e = route.edgeById(id);
    if (!e) continue;
    const isHairpin = id === 's4aSwitchback1' || id === 's4cSwitchback2';
    for (let u = 18; u < e.length - 12; u += step) {
      const sign = edgeCurveSign(e, u);
      if (sign === 0) continue;
      const f = edgeFrame(e, u, 0.25, 0.25);
      if (f.y <= 0.3) continue;
      const outside: -1 | 1 = sign > 0 ? -1 : 1;
      const lat = outside * (outside < 0 ? f.leftOuter : f.rightOuter);
      const emit = isHairpin ? emitDoubleCornerChevron : emitCornerChevron;
      emit(
        batches,
        f.x + f.rx * lat,
        f.y + 1.15,
        f.z + f.rz * lat,
        headingOf(f.tx, f.tz),
        sign,
        sign > 0 ? 0xff9a28 : 0x00e8ff,
      );
    }
  }
}

/**
 * Emits all static Course Two ("Kurogane Ridge & Viaduct") structures, district passes (K1-K6),
 * landmarks, coastal bay props, and elevated signage into shared `CityBatches` + <= 3 custom meshes.
 */
export function emitKuroganeKit(batches: CityBatches, route: NetworkRoute, low: boolean, plan?: NetworkCityPlan): void {
  const h = new Harbour();
  registerKuroganeSurfaces(h);
  addTerracedHillside(h, batches, route, low);
  addSplitInfrastructure(h, batches, route, low);
  addCliffGalleryColonnade(h, batches, route, low);
  addCableStayedBridge(h, batches, route, low);
  addCausewayPromenadeAndBayProps(h, batches, low);
  addHillsideTransitViaduct(h, batches, low);
  emitKuroganePaddock(h, batches, route, low);
  emitKuroganeRidge(h, batches, route, plan, low);
  emitKuroganeVillage(h, batches, route, low);
  emitKuroganeCoast(h, batches, route, low);

  // Painted additive lamp pools otherwise read as oversized cyan reflections.
  // This batch belongs to this city build, so the reduction cannot leak to Shinkai.
  for (const pool of batches.pools) pool.color?.multiplyScalar(0.38);

  const data = h.finish();
  const atlas = acquireKuroganeAtlas(data.tiles);
  const atlasRows = kuroganeAtlasRows(data.tiles.length);
  if (atlasRows !== 8) {
    const uv = data.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - ((1 - uv.getY(i)) * 8) / atlasRows);
  }
  const kuroUniforms = { uNightGlow: { value: RENDER.nightGlow } };
  const structMat = new THREE.MeshStandardMaterial({
    ...(atlas ? { map: atlas.map } : {}),
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
  });
  if (atlas) structMat.addEventListener('dispose', atlas.release);
  // Honor Harbour's per-vertex `pbr` (roughness, metalness), apply Kurogane's bespoke procedural
  // architectural surface shading (roof tiles, cedar clapboard, corrugated shutters, glass curtains,
  // concrete formwork joints, volcanic strata), illuminate painted canvas atlas panels at night,
  // and provide subtle look-responsive coastal moonlight fill without affecting Shinkai or global presets.
  // The row count is baked into the shader text, which three's default cache key cannot see.
  structMat.customProgramCacheKey = () => `kurogane-struct-${atlasRows}`;
  structMat.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = kuroUniforms.uNightGlow;
    shader.vertexShader =
      'attribute vec2 pbr;\nvarying vec2 vPbr;\nvarying vec2 vKuroUv;\nvarying vec3 vKuroWorldPos;\nvarying vec3 vKuroWorldNorm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPbr = pbr;
        vKuroUv = uv;
        vKuroWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vKuroWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'uniform float uNightGlow;\nvarying vec2 vPbr;\nvarying vec2 vKuroUv;\nvarying vec3 vKuroWorldPos;\nvarying vec3 vKuroWorldNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            bool isBlankTile = vKuroUv.x < 0.25 && vKuroUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (isBlankTile) {
              vec3 wn = normalize(vKuroWorldNorm);
              float horiz = vKuroWorldPos.x * 0.72 + vKuroWorldPos.z * 0.69;
              if (vPbr.x < 0.26) {
                // Architectural glazing: subtle sky reflection sheen + recessed Venetian blinds / interior room depth
                float blind = 0.90 + 0.10 * sin(vKuroWorldPos.y * 28.0);
                float roomVar = 0.86 + 0.26 * fract(sin(floor(vKuroWorldPos.x * 0.35 + vKuroWorldPos.z * 0.35) * 19.7 + floor(vKuroWorldPos.y * 0.32) * 41.3) * 43758.5453);
                float topSheen = smoothstep(-0.2, 0.8, fract(vKuroWorldPos.y * 0.33)) * 0.14;
                diffuseColor.rgb = diffuseColor.rgb * blind * roomVar + vec3(0.05, 0.08, 0.11) * topSheen;
              } else if (vPbr.x > 0.52 && vPbr.x < 0.60 && vPbr.y > 0.35) {
                // Corrugated steel workshop shutters: tight horizontal slat shading
                float rib = sin(vKuroWorldPos.y * 34.0);
                diffuseColor.rgb *= 0.88 + 0.15 * rib;
              } else if (vPbr.x > 0.70 && vPbr.x < 0.77) {
                // Japanese coastal kawara / slate tile roof courses
                float rowY = vKuroWorldPos.y * 4.2 + horiz * 0.15;
                float course = smoothstep(0.0, 0.18, fract(rowY));
                float tileCol = smoothstep(0.0, 0.12, fract(horiz * 2.1 + floor(rowY) * 0.5));
                diffuseColor.rgb *= 0.82 + 0.14 * course + 0.07 * tileCol;
              } else if (vPbr.x > 0.78 && vPbr.x < 0.83 && vPbr.y < 0.03) {
                // Cedar timber clapboard planks & warm vertical grain
                float plank = smoothstep(0.0, 0.16, fract(vKuroWorldPos.y * 5.2));
                float grain = sin(horiz * 7.5 + floor(vKuroWorldPos.y * 5.2) * 3.1) * 0.05;
                diffuseColor.rgb *= 0.87 + 0.15 * plank + grain;
              } else if (vPbr.x >= 0.83) {
                // Architectural concrete formwork / plaster stucco & volcanic basalt strata
                float strata = sin(vKuroWorldPos.y * 0.48 + vKuroWorldPos.x * 0.08 + vKuroWorldPos.z * 0.07);
                float grain = sin(vKuroWorldPos.x * 0.27 - vKuroWorldPos.z * 0.23 + vKuroWorldPos.y * 0.19);
                float rockBreak = 1.0 + (strata * 0.085 + grain * 0.055) * smoothstep(0.83, 0.93, vPbr.x);
                // Crisp architectural panel joints on concrete/plaster vertical walls
                float jointH = 1.0 - 0.09 * (1.0 - smoothstep(0.0, 0.05, abs(fract(vKuroWorldPos.y * 0.33) - 0.5)));
                float jointV = 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.03, abs(fract(horiz * 0.25) - 0.5)));
                float wallMask = (1.0 - abs(wn.y)) * smoothstep(0.92, 0.85, vPbr.x);
                float archJoint = mix(1.0, jointH * jointV, wallMask);
                vec3 cell = floor(vKuroWorldPos * 18.0);
                float grit = fract(sin(dot(cell, vec3(12.9898, 78.233, 39.425))) * 43758.5453);
                float rain = sin(vKuroWorldPos.x * 2.1 + vKuroWorldPos.z * 2.7);
                rockBreak *= archJoint * (0.96 + grit * 0.075 - pow(max(0.0, rain), 12.0) * 0.055);
                diffuseColor.rgb *= rockBreak;
              }
            }
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            bool isBlankTile = vKuroUv.x < 0.25 && vKuroUv.y > ${(1 - 1 / atlasRows).toFixed(6)};
            if (!isBlankTile) {
              float ng = clamp(uNightGlow, 0.0, 1.0);
              float peak = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float mask = smoothstep(0.14, 0.58, peak);
              totalEmissiveRadiance += diffuseColor.rgb * (0.18 + ng * 0.72) * mask;
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = vPbr.x;',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = vPbr.y;',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float ng = clamp(uNightGlow, 0.0, 1.0);
            if (ng > 0.001) {
              vec3 wn = normalize(vKuroWorldNorm);
              float skyUp = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);
              // Directional coastal moonlight key from SSW so south/bay-facing rock planes separate cleanly
              float facetKey = pow(max(0.0, dot(wn, normalize(vec3(0.32, 0.58, 0.75)))), 1.3);
              vec3 nightSky = mix(vec3(0.055, 0.085, 0.125), vec3(0.18, 0.27, 0.36), skyUp);
              // Subtle warm street-level bounce near ground/terrace decks so lower walls & entries stay legible
              float lowBand = exp(-max(0.0, vKuroWorldPos.y - 16.0) * 0.06);
              vec3 streetBounce = vec3(0.095, 0.072, 0.052) * lowBand * (1.0 - abs(wn.y) * 0.55);
              vec3 kuroFill = (nightSky * (0.30 + 0.95 * facetKey) + streetBounce) * ng;
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * kuroFill;
            }
          }`,
        );
  };
  const structMesh = new THREE.Mesh(data.geometry, structMat);
  structMesh.name = 'kurogane-structures';
  structMesh.userData.disposeMaterial = true;
  structMesh.castShadow = !low;
  structMesh.receiveShadow = true;
  structMesh.onBeforeRender = () => {
    kuroUniforms.uNightGlow.value = RENDER.nightGlow;
  };
  batches.customMeshes.push(structMesh);

  emitKuroganeTerrain(batches, route, low);
  addObservatorySpire(batches, low);
  addElevatedBrakingAndChevrons(batches, route, low);
}
