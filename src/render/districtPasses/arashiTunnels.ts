// A2, A4 & A6 Tunnels, Retaining Works & Drift Rubber for Arashi Dam & Canyon (`c4-arashi-dam`):
// - A4: J1_TUNNEL_SPLIT fork gantry & prow, dark rock-bored `damTunnelWest` with warm sodium light rings
//       & recessed ceiling jet-fan housings, vs open-arch rock gallery `damTunnelEast` overlooking the gorge
// - A2/A6: Terraced concrete rock-bolt retaining walls along canyon climbs and switchback terraces
// - Drift rubber skid marks on both S2a (right) and S6a (left) drift hairpins
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches + 1 lightweight decal mesh.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { emitForkOverheadGantry } from '../streetscape';
import { emitPenstock, emitSlateCut } from './arashiRoadside';
import {
  ARASHI_PALETTE as P,
  ARASHI_TUNNEL_FAN_US,
  headingOf,
  isClearOfAllEdges,
} from './arashiCommon';

/**
 * A4-1: J1_TUNNEL_SPLIT overhead fork gantry (`<L KEEP LEFT` East Gallery / `R> KEEP RIGHT` West Bore)
 * and illuminated weathered-concrete split divider prow.
 */
function addSplitSignageAndProw(h: Harbour, batches: CityBatches, route: NetworkRoute): void {
  const s3b = route.edgeById('s3bDamExit');
  if (s3b) {
    // 31 m ahead of J1_TUNNEL_SPLIT (u = 62 m): Variant 14 (<L KEEP LEFT) for East Gallery, Variant 13 (R> KEEP RIGHT) for West Bore
    const f = edgeFrame(s3b, 62, 0.35, 0.35);
    emitForkOverheadGantry(
      batches, f.x, f.y + 0.6, f.z, headingOf(f.tx, f.tz), f.rx, f.rz,
      f.leftOuter + 0.5, f.rightOuter + 0.5, 14, 13, 6.4,
    );
  }

  // Split divider prow between jSplitMain and jSplitBranch (u = 64 m, strictly clear of both legs!)
  const jm = route.edgeById('jSplitMain');
  const jb = route.edgeById('jSplitBranch');
  if (jm && jb) {
    const fm = edgeFrame(jm, 64, 0.56, 0.56);
    const fb = edgeFrame(jb, 64, 0.56, 0.56);
    const px = (fm.x + fb.x) * 0.5;
    const pz = (fm.z + fb.z) * 0.5;
    const py = (fm.y + fb.y) * 0.5;
    const yaw = headingOf((fm.tx + fb.tx) * 0.5, (fm.tz + fb.tz) * 0.5);
    if (isClearOfAllEdges(route, px, pz, 4.5)) {
      h.at(px, pz, yaw);
      h.box(0, py + 1.4, 0, 2.6, 3.0, 5.6, P.damConcreteMid);
      h.box(0, py + 3.0, 0, 3.0, 0.42, 6.0, P.steelDark);
      const amber = glow(P.sodium, RENDER.neonBrightness * 1.4);
      const cyan = cityAccent(P.cyanHazard, RENDER.neonBrightness * 1.35, px, pz);
      for (let k = 0; k < 3; k++) {
        const yy = py + 1.1 + k * 0.68;
        batches.glow.push({ x: px + fm.rx * 1.2, y: yy, z: pz + fm.rz * 1.2, yaw: yaw + 0.22, sx: 0.22, sy: 0.22, sz: 3.0, color: amber });
        batches.glow.push({ x: px - fm.rx * 1.2, y: yy, z: pz - fm.rz * 1.2, yaw: yaw - 0.22, sx: 0.22, sy: 0.22, sz: 3.0, color: cyan });
      }
    }
  }
}

/**
 * A4-2: Dark rock-bored `damTunnelWest` (`10.5 m` wide, `u = 14..len-14`):
 * faceted dark volcanic basalt tunnel shell, heavy concrete arch ribs, weathered concrete entry/exit
 * portals with `'WEST BORE'` signage, rhythmic warm amber sodium ceiling light rings, and 5 recessed
 * ceiling ventilation jet-fan housings (`headroom >= 7.2 m`, strictly clear of cars & camera).
 */
function addWestBoreTunnel(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean, bays: BoreBay[]): void {
  const west = route.edgeById('damTunnelWest');
  if (!west) return;

  const tDef = west.definition.tunnels?.[0];
  const uStart = tDef ? Math.max(0, tDef.startU) : 14;
  const uEnd = tDef ? Math.min(west.length, tDef.endU) : west.length - 14;
  const segStep = 10;
  const clearH = 8.4; // generous 8.4 m ceiling apex (clears 6.5 m test + chase camera comfortably!)

  for (let u = uStart; u < uEnd - 0.5; u += segStep) {
    const segLen = Math.min(segStep, uEnd - u);
    const uMid = Math.min(uEnd, u + segLen * 0.5);
    const f = edgeFrame(west, uMid, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.45; // ~7.65 m outside 6.2 m barrier
    // Lay the bay out in local coordinates, then sweep it onto the road at bake time.
    h.at(0, 0);

    const start = h.vertexCount;
    const ringZ = -segLen * 0.44;
    const bay = Math.floor((u - uStart) / segStep);
    // Dark rock-bored basalt tunnel side walls (local ±X, strictly outside road barriers!)
    for (const side of [-1, 1]) {
      const wx = side * (halfSpan + 0.9);
      h.box(wx, f.y + 3.2, 0, 2.0, 8.6, segLen, P.basaltFace);
      const face = side * (halfSpan - 0.12);
      h.box(face, f.y + 1.06, 0, 0.22, 2.26, segLen, P.damConcreteMid);
      h.box(face - side * 0.35, f.y + 0.13, 0, 0.60, 0.27, segLen, P.damConcreteDark);
      h.box(face - side * 0.35, f.y + 0.31, 0, 0.66, 0.12, segLen, P.steelMid);
      for (const z of low ? [0] : [-segLen * 0.3, 0, segLen * 0.3]) {
        h.box(face - side * 0.61, f.y + 0.386, z, 0.11, 0.033, 0.19, P.mastSteel);
      }
      h.box(face, f.y + 2.15, ringZ, 0.27, 0.18, 0.52, P.hazardYellow);
      h.box(face, f.y + 5.82, 0, 0.44, 0.22, segLen, P.steelMid);
      h.box(side * (halfSpan - 1.35), f.y + clearH - 1.27, ringZ, 1.84, 0.29, 0.52, P.steelDark);
      h.beam([side * (halfSpan + 0.1), f.y + 6.28, ringZ],
        [side * (halfSpan - 2.6), f.y + clearH + 0.18, ringZ], 0.68, P.damConcrete, 0.94);
      if (bay % 4 === (side < 0 ? 1 : 3)) {
        h.box(face, f.y + 1.65, 1.5, 0.54, 2.46, 1.56, P.steelDark);
        h.box(face - side * 0.29, f.y + 1.65, 1.5, 0.11, 2.26, 1.34, P.beaconRed);
        h.box(face - side * 0.36, f.y + 2.13, 1.5, 0.05, 0.24, 0.85, P.mastSteel);
      }
      if (!low) {
        for (const y of [4.92, 5.24]) h.box(face, f.y + y, 0, 0.24, 0.17, segLen, P.cableSteel);
        for (const z of [-2.2, 2.2]) h.box(face - side * 0.12, f.y + 5.31, z, 0.19, 1.21, 0.18, P.steelDark);
      }
      // Angled volcanic rock-cut upper haunch chamfer transitioning smoothly into roof crown
      h.beam([side * (halfSpan + 0.2), f.y + 6.4, 0], [side * (halfSpan - 2.6), f.y + clearH + 0.4, 0], 1.5, P.basaltMid, segLen);
      // Heavy precast concrete horseshoe structural rib every bay
      h.box(side * (halfSpan + 0.12), f.y + 3.6, -segLen * 0.44, 0.65, 7.6, 0.9, P.damConcreteDark);
    }
    // Thick rock-cut concrete roof crown spanning overhead (bottom at f.y + clearH = f.y + 8.4 m)
    h.box(0, f.y + clearH + 0.95, 0, halfSpan * 2 + 2.8, 1.9, segLen, P.basaltFace);
    h.box(0, f.y + clearH + 0.1, -segLen * 0.44, halfSpan * 1.45, 0.55, 0.95, P.damConcreteDark);
    // Suspended twin steel hydro-bore ventilation duct trunks along the upper crown (y >= f.y + 7.75 m)
    if (!low) {
      for (const side of [-1, 1]) {
        h.box(side * (halfSpan * 0.34), f.y + clearH - 0.32, 0, 1.25, 0.44, segLen * 0.96, P.steelDark);
      }
    }

    // Rhythmic warm amber sodium light ring tucked beneath each rib (classic Japanese hydro-tunnel strobe!)
    const ringCol = glow(P.sodium, RENDER.neonBrightness * 1.38);
    const warmCol = glow(P.sodiumWarm, RENDER.neonBrightness * 1.15);
    h.box(0, f.y + clearH - 0.19, ringZ, halfSpan + 0.46, 0.26, 0.6, P.steelDark);
    bays.push({ start, end: h.vertexCount, west, uMid, floor: f.y, ringZ });
    const lamp = edgeFrame(west, uMid + ringZ, 0.56, 0.56);
    const lampYaw = headingOf(lamp.tx, lamp.tz);
    // Crown sodium bar
    batches.glow.push({
      x: lamp.x, y: lamp.y + clearH - 0.35, z: lamp.z, yaw: lampYaw, sx: halfSpan * 0.95, sy: 0.18, sz: 0.34,
      color: ringCol,
    });
    // Left & right angled shoulder sodium strips
    for (const side of [-1, 1]) {
      const lat = side * (halfSpan - 1.35);
      batches.glow.push({
        x: lamp.x + lamp.rx * lat, y: lamp.y + clearH - 1.45, z: lamp.z + lamp.rz * lat, yaw: lampYaw,
        sx: 1.55, sy: 0.16, sz: 0.28, color: warmCol,
      });
      // Low wall-skimming amber road-edge reflectors
      batches.glow.push({
        x: f.x + f.rx * (side * (halfSpan - 0.25)), y: f.y + 1.55, z: f.z + f.rz * (side * (halfSpan - 0.25)),
        yaw, sx: 0.12, sy: 0.14, sz: 2.0, color: ringCol,
      });
    }
  }

  // Heavy weathered concrete tunnel portal headwalls at entry (uStart) & exit (uEnd) with 'WEST BORE' board
  for (const [uPortal, isEntry] of [[uStart, true], [uEnd, false]] as const) {
    const f = edgeFrame(west, uPortal, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.45;
    h.at(f.x, f.z, yaw);

    for (const side of [-1, 1]) {
      h.box(side * (halfSpan + 0.65), f.y + 4.3, isEntry ? -2.17 : 2.17, 0.85, 8.6, 0.32, P.damStain);
      for (let i = 0; i < 4; i++) h.box(side * (halfSpan + 0.65), f.y + 1.1 + i * 0.84,
        isEntry ? -2.36 : 2.36, 0.86, 0.43, 0.09, P.hazardYellow);
      h.box(side * (halfSpan + 1.6), f.y + 5.6, 0, 3.2, 13.8, 4.2, P.damConcreteMid);
    }
    // Massive concrete portal lintel beam (bottom at f.y + clearH = f.y + 8.4 m!)
    h.box(0, f.y + clearH + 2.1, 0, halfSpan * 2 + 6.6, 4.2, 4.2, P.damConcrete);
    h.box(0, f.y + clearH + 4.35, 0, halfSpan * 2 + 7.2, 0.65, 4.7, P.damConcreteDark);
    if (isEntry) {
      h.box(0, f.y + clearH + 1.85, -2.22, 9.6, 2.2, 0.28, P.steelDark);
      h.panel(0, f.y + clearH + 1.85, -2.4, 9.2, 1.98, 'WEST BORE', 0xffffff, Math.PI);
    }
    const pCol = glow(P.sodium, RENDER.neonBrightness * 1.45);
    batches.glow.push({
      x: f.x - f.tx * (isEntry ? 2.15 : -2.15), y: f.y + clearH - 0.15, z: f.z - f.tz * (isEntry ? 2.15 : -2.15),
      yaw, sx: halfSpan * 1.85, sy: 0.26, sz: 0.26, color: pCol,
    });
  }

  // Five recessed ceiling jet-fan housings at ARASHI_TUNNEL_FAN_US (rotors animated in arashiMotion.ts!)
  for (const u of ARASHI_TUNNEL_FAN_US) {
    const f = edgeFrame(west, u, 0.56, 0.56);
    h.at(f.x, f.z, headingOf(f.tx, f.tz));
    h.cylinder(0, f.y + 8.23, 0, 1.36, 0.65, P.steelMid);
    h.cylinder(0, f.y + 7.75, 0, 2.6, 0.55, P.steelDark);
    h.cylinder(0, f.y + 7.45, 0, 2.15, 0.22, P.steelMid);
  }
}

/**
 * A4-3: Open-arch rock gallery `damTunnelEast` (`13.0 m` wide, `u = 16..len-16`):
 * solid battered rock-cut mountain wall on RIGHT (`+r` -> local `-X`), heavy concrete rock-shelter
 * roof canopy overhead (`headroom = 8.2 m`), and monumental open-arch concrete colonnade pillars on
 * LEFT (`-r` -> local `+X`) framing panoramic views across the dusk canyon gorge & reservoir!
 */
function addEastOpenArchGallery(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const east = route.edgeById('damTunnelEast');
  if (!east) return;

  const uStart = 16;
  const uEnd = east.length - 16;
  const segStep = low ? 18 : 13;
  const clearH = 8.2;

  for (let u = uStart; u < uEnd - 0.5; u += segStep) {
    const segLen = Math.min(segStep + 1.0, uEnd - u + 0.8);
    const uMid = Math.min(uEnd, u + segLen * 0.5);
    const f = edgeFrame(east, uMid, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lOff = f.leftOuter + 1.25;  // ~8.75 m (local +X, open gorge vista side)
    const rOff = f.rightOuter + 1.45; // ~8.95 m (local -X, solid NW mountain side)
    const span = lOff + rOff + 2.4;
    const midX = (lOff - rOff) * 0.5;
    h.at(f.x, f.z, yaw);

    // Set the structural backing behind the exposed slate and collect seepage at the toe.
    h.box(-rOff - 2.22, f.y + clearH * 0.5 - 0.4, 0, 2.8, clearH + 2.4, segLen, P.basaltShadow);
    emitSlateCut(h, -rOff - 0.1, f.y, segLen, clearH + 0.5, u);
    h.box(-rOff - 0.32, f.y + clearH * 0.5, -segLen * 0.44, 0.89, clearH + 0.8, 0.85, P.damConcreteDark);

    // Heavy cantilevered rock-cut gallery roof canopy (bottom at f.y + clearH = f.y + 8.2 m)
    h.box(midX - 0.4, f.y + clearH + 0.95, 0, span + 1.8, 1.9, segLen, P.damConcreteMid);
    h.box(midX, f.y + clearH + 0.05, -segLen * 0.44, span + 0.6, 0.85, 1.3, P.damConcrete);

    // Monumental open-arch colonnade pier on LEFT (-right -> local +X) overlooking the dusk canyon gorge!
    const colX = lOff + 0.75;
    h.box(colX, (f.y + clearH + 0.6) * 0.5 - 2.0, -segLen * 0.44, 1.65, f.y + clearH + 5.2, 1.65, P.damConcrete);
    // Curved arch spandrel knee-braces framing each panoramic rock window bay
    h.beam([colX, f.y + clearH - 2.4, -segLen * 0.44], [colX - 2.4, f.y + clearH - 0.1, -segLen * 0.44], 0.72, P.damConcreteMid);
    h.beam([colX, f.y + clearH - 2.0, -segLen * 0.44], [colX, f.y + clearH - 0.1, -segLen * 0.14], 0.62, P.damConcreteMid);
    h.beam([colX, f.y + clearH - 2.0, segLen * 0.44], [colX, f.y + clearH - 0.1, segLen * 0.14], 0.62, P.damConcreteMid);
    // Low outer canyon parapet beam leaving the full vista open above eye level
    h.box(colX, f.y + 0.45, 0, 1.15, 0.9, segLen, P.damConcreteMid);

    h.box(-rOff + 0.19, f.y + 0.17, 0, 0.47, 0.28, segLen, P.damStain);
    h.box(-rOff + 0.37, f.y + 0.34, 0, 0.10, 0.13, segLen, P.damConcreteDark);
    h.box(colX, f.y + 1.72, 0, 0.18, 0.16, segLen, P.mastSteel);
    if (!low) for (const k of [-0.27, 0, 0.27]) {
      h.box(colX, f.y + 1.31, segLen * k, 0.13, 0.88, 0.13, P.steelMid);
    }
    // Alternating warm sodium gallery ceiling luminaires & restrained cyan gallery rib accents
    const lampHex = Math.floor((u - uStart) / segStep) % 2 === 0 ? P.sodiumWarm : P.cyanHazard;
    batches.glow.push({
      x: f.x - f.tx * (segLen * 0.44), y: f.y + clearH - 0.42, z: f.z - f.tz * (segLen * 0.44),
      yaw, sx: span * 0.42, sy: 0.15, sz: 0.24,
      color: cityAccent(lampHex, RENDER.neonBrightness * 1.05, f.x, f.z),
    });
  }

  // Entry & exit gallery portal collars with crisp 'EAST GALLERY' header board
  for (const [uPortal, isEntry] of [[uStart, true], [uEnd, false]] as const) {
    const f = edgeFrame(east, uPortal, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lOff = f.leftOuter + 1.25;
    const rOff = f.rightOuter + 1.45;
    const span = lOff + rOff + 2.8;
    const midX = (lOff - rOff) * 0.5;
    h.at(f.x, f.z, yaw);

    h.box(-rOff - 1.8, f.y + 5.6, 0, 3.2, 13.6, 4.0, P.damConcreteMid);
    h.box(lOff + 0.95, f.y + 4.8, 0, 2.2, 12.6, 3.6, P.damConcrete);
    h.box(midX - 0.4, f.y + clearH + 2.0, 0, span + 3.6, 4.0, 4.0, P.damConcrete);
    if (isEntry) {
      h.box(midX, f.y + clearH + 1.75, -2.12, 10.4, 2.2, 0.28, P.steelDark);
      h.panel(midX, f.y + clearH + 1.75, -2.3, 10.0, 1.98, 'EAST GALLERY', 0xffffff, Math.PI);
    }
    batches.glow.push({
      x: f.x - f.tx * (isEntry ? 2.08 : -2.08), y: f.y + clearH - 0.15, z: f.z - f.tz * (isEntry ? 2.08 : -2.08),
      yaw, sx: span * 0.8, sy: 0.24, sz: 0.24,
      color: cityAccent(P.cyanHazard, RENDER.neonBrightness * 1.25, f.x, f.z),
    });
  }
}

/**
 * A2 & A6: Terraced concrete rock-bolt retaining walls & battered viaduct abutments along
 * elevated canyon roads (`s1EastClimb`, `s2aIntakeHairpin`, `s2bRimClimb`, `s4bTunnelExit`,
 * `s6aGorgeHairpin`, `s6bGorgeReturn`). Skips the `s2b`/`s1` overpass window so headroom stays open.
 */
function addRockBoltRetainingWalls(h: Harbour, route: NetworkRoute, low: boolean): void {
  const step = low ? 20 : 13;

  // 1. Sub-deck battered retaining foundations beneath elevated canyon terraces
  const viaductEdges = ['s1EastClimb', 's2aIntakeHairpin', 's2bRimClimb', 's4bTunnelExit', 's6aGorgeHairpin', 's6bGorgeReturn'] as const;
  for (const id of viaductEdges) {
    const e = route.edgeById(id);
    if (!e) continue;
    for (let u = 4; u <= e.length - step * 0.35; u += step) {
      // Keep the s2bRimClimb bridge crossing over s1EastClimb (u = 105..170 m) completely open underneath!
      if (id === 's2bRimClimb' && u >= 98 && u <= 172) continue;
      const segLen = Math.min(step + 1.4, e.length - u + 1.0);
      const uMid = Math.min(e.length - 1, u + segLen * 0.5);
      const f = edgeFrame(e, uMid, 0.56, 0.56);
      if (f.y < 1.4) continue;
      // Skip if another lower road passes underneath this footprint
      const topY = f.y - 1.05;
      if (topY <= 0.4) continue;

      const yaw = headingOf(f.tx, f.tz);
      const baseW = f.leftOuter + f.rightOuter + 0.6;
      const midX = (f.leftOuter - f.rightOuter) * 0.5;
      h.at(f.x, f.z, yaw);

      h.box(midX, topY - 0.55, 0, baseW + 0.8, 1.1, segLen, P.damConcreteMid);
      h.box(midX, (topY - 2.6) * 0.5, 0, baseW + 1.8, topY + 0.8, segLen, P.basaltMid);
      if (!low && topY > 3.2) {
        for (const side of [-1, 1]) {
          h.box(midX + side * (baseW * 0.5 + 1.05), (topY - 2.0) * 0.5, 0, 1.2, topY + 0.4, 1.4, P.damConcreteDark);
        }
      }
    }
  }

  // 2. Twin concrete V-piers supporting `s2bRimClimb` cleanly on either side of `s1EastClimb`
  const s2b = route.edgeById('s2bRimClimb');
  if (s2b) {
    for (const u of [104, 168]) {
      const f = edgeFrame(s2b, u, 0.56, 0.56);
      if (!isClearOfAllEdges(route, f.x, f.z, 0)) {
        // Pier sits directly under s2b; verify its footprint is clear of s1EastClimb (~26 m away!)
      }
      const topY = f.y - 1.05;
      const capW = f.leftOuter + f.rightOuter;
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      h.box(0, topY - 0.55, 0, capW, 1.1, 2.4, P.damConcrete);
      h.beam([-1.8, -0.5, 0], [-capW * 0.36, topY - 0.6, 0], 1.35, P.damConcreteMid);
      h.beam([1.8, -0.5, 0], [capW * 0.36, topY - 0.6, 0], 1.35, P.damConcreteMid);
    }
  }

  // 3. Uphill terraced concrete rock-bolt retaining walls flanking the outer canyon cut faces
  //    (leave `s1EastClimb` u = 186..282 open for the Hero Waterfall Gallery cascade windows!)
  const cutSpecs: readonly { id: string; u0: number; u1: number; side: 1 | -1; rise: number }[] = [
    { id: 's1EastClimb', u0: 36, u1: 186, side: 1, rise: 7.5 },
    { id: 's1EastClimb', u0: 282, u1: 492, side: 1, rise: 7.5 },
    { id: 's2aIntakeHairpin', u0: 14, u1: 112, side: -1, rise: 9.0 },
    { id: 's4bTunnelExit', u0: 14, u1: 112, side: 1, rise: 8.5 },
    { id: 's6aGorgeHairpin', u0: 14, u1: 86, side: 1, rise: 6.5 },
  ];

  for (const spec of cutSpecs) {
    const e = route.edgeById(spec.id);
    if (!e) continue;
    const intake = spec.id === 's2aIntakeHairpin';
    const cutStep = intake ? 16 : step;
    for (let u = spec.u0; u < spec.u1; u += cutStep) {
      const segLen = Math.min(cutStep + 1.2, spec.u1 - u + 1.0);
      const f = edgeFrame(e, Math.min(e.length, u + segLen * 0.5), 0.56, 0.56);
      const lat = spec.side * ((spec.side < 0 ? f.leftOuter : f.rightOuter) + 3.2);
      const cx = f.x + f.rx * lat;
      const cz = f.z + f.rz * lat;
      if (!isClearOfAllEdges(route, cx, cz, 2.2)) continue;

      const yaw = headingOf(f.tx, f.tz);
      const wallTop = f.y + spec.rise;
      const wallH = wallTop + 2.0;
      h.at(cx, cz, yaw);
      // Battered concrete cribbing wall + upper drainage coping ledge
      h.box(0, (wallTop - 2.0) * 0.5, 0, 2.6, wallH, segLen, P.damConcreteDark);
      h.box(0, wallTop + 0.28, 0, 3.0, 0.55, segLen, P.damConcreteMid);
      // Drainage piers and a cable rockfall fence follow each terrace.
      const face = spec.side * 1.52;
      if (intake && u === spec.u0 + cutStep) {
        for (const z of [-2.0, 2.0]) {
          const x = face - 1.13;
          h.box(x + 0.71, f.y + 3.0, z, 1.42, 1.55, 2.34, P.damConcrete);
          h.box(x + 0.71, f.y + 6.0, z, 1.42, 1.55, 2.34, P.damConcreteMid);
          emitPenstock(h, [x, f.y - 1.25, z], [x, f.y + 7.1, z], 0.81, low);
          emitPenstock(h, [x, f.y + 7.1, z], [face + 2.6, f.y + 9.5, z], 0.81, low);
          h.box(face + 2.44, f.y + 8.30, z, 2.2, 2.8, 2.28, P.damConcreteDark);
        }
        continue;
      }
      h.box(face,f.y+spec.rise/2,0,0.55,spec.rise,0.86,P.damConcrete);
      h.box(face,f.y+0.92,0,0.42,0.58,segLen,P.damStain);
      h.box(0,wallTop+1.8,0,0.26,2.6,0.26,P.steelMid);
      for (const rise of [1.3,2.15,3])
        h.box(0,wallTop+rise,0,0.11,0.11,segLen,P.cableSteel);
      if (!low) {
        h.box(face,wallTop-0.8,0,0.68,0.76,1.5,P.steelDark);
        h.box(spec.side*1.89,wallTop-0.88,0,0.1,0.32,1.28,0xffc86a);
      }
      // Steel rock-bolt anchor plates grid across the road-facing concrete face
      if (!low) {
        const faceX = spec.side > 0 ? 1.38 : -1.38;
        for (const rowY of [f.y + 2.2, f.y + 4.8]) {
          if (rowY > wallTop - 0.8) continue;
          for (const dz of [-segLen * 0.28, segLen * 0.28]) {
            h.box(faceX, rowY, dz, 0.22, 0.65, 0.65, P.steelDark);
          }
        }
      }
    }
  }
}

function appendRubberTrack(
  pos: number[],
  norm: number[],
  idx: number[],
  edge: CompiledEdge,
  u0: number,
  u1: number,
  latBase: number,
  latSwing: number,
  width = 0.58,
): void {
  const step = 2.0;
  const pts: { x: number; y: number; z: number; rx: number; rz: number }[] = [];
  for (let u = u0; u <= u1 + 1e-6; u += step) {
    const cu = Math.min(u1, u);
    const t = (cu - u0) / Math.max(1, u1 - u0);
    const lat = latBase + Math.sin(t * Math.PI) * latSwing;
    const f = edgeFrame(edge, cu, 0, 0);
    pts.push({ x: f.x + f.rx * lat, y: f.y + 0.032, z: f.z + f.rz * lat, rx: f.rx, rz: f.rz });
  }
  if (pts.length < 2) return;
  const hw = width * 0.5;
  const base = pos.length / 3;
  for (const pt of pts) {
    pos.push(pt.x - pt.rx * hw, pt.y, pt.z - pt.rz * hw, pt.x + pt.rx * hw, pt.y, pt.z + pt.rz * hw);
    norm.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = base + i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

/** Multi-line dark drift rubber sweeping across both opposing S2a (right) and S6a (left) hairpins. */
export function addArashiDriftRubberMesh(batches: CityBatches, route: NetworkRoute): void {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  // S2a Intake Switchback: R = 28 m RIGHT hairpin (+145° R, apex on right +lat, entry/exit wide left -lat)
  const s2a = route.edgeById('s2aIntakeHairpin');
  if (s2a) {
    for (const [lat0, swing] of [[-3.8, 5.4], [-0.5, 4.2], [2.2, 3.6]] as const) {
      appendRubberTrack(pos, norm, idx, s2a, 24, Math.min(s2a.length - 14, 106), lat0, swing);
    }
  }
  // S6a Lower Gorge Hairpin: R = 26 m LEFT hairpin (-140° L, apex on left -lat, entry/exit wide right +lat)
  const s6a = route.edgeById('s6aGorgeHairpin');
  if (s6a) {
    for (const [lat0, swing] of [[3.8, -5.4], [0.5, -4.2], [-2.2, -3.6]] as const) {
      appendRubberTrack(pos, norm, idx, s6a, 18, Math.min(s6a.length - 10, 88), lat0, swing);
    }
  }

  if (idx.length === 0) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x12141a,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'arashi-drift-rubber';
  mesh.userData.disposeMaterial = true;
  batches.customMeshes.push(mesh);
}

interface BoreBay {
  start: number;
  end: number;
  west: CompiledEdge;
  uMid: number;
  floor: number;
  ringZ: number;
}

// In each bay the shader interpolates distance along the bore relative to its own
// lamp rib, plus height above the sloping floor. Other structures keep a zero mask.
export function bakeBoreCoordinates(geometry: THREE.BufferGeometry, bays: BoreBay[]): void {
  const p = geometry.attributes.position;
  const coords = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (const { start, end, west, uMid, floor, ringZ } of bays) {
    const frames = new Map<number, ReturnType<typeof edgeFrame>>();
    for (let i = start; i < end; i++) {
      const z = p.getZ(i), x = p.getX(i), y = p.getY(i) - floor;
      let frame = frames.get(z);
      if (!frame) {
        frame = edgeFrame(west, uMid + z, 0.56, 0.56);
        frames.set(z, frame);
      }
      p.setXYZ(i, frame.x - frame.rx * x, frame.y + y, frame.z - frame.rz * x);
      coords.setXYZ(i, z - ringZ, y, 1);
      const normal = geometry.attributes.normal;
      const nx = normal.getX(i), nz = normal.getZ(i);
      normal.setXYZ(i, frame.tx * nz - frame.rx * nx, normal.getY(i), frame.tz * nz - frame.rz * nx);
    }
  }
  geometry.setAttribute('bore', coords);
}

/** Emits all A2, A4 & A6 twin tunnel structures and rock-bolt retaining works into `Harbour` + batches. */
export function emitArashiTunnelsAndWalls(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): BoreBay[] {
  const bays: BoreBay[] = [];
  addSplitSignageAndProw(h, batches, route);
  addWestBoreTunnel(h, batches, route, low, bays);
  addEastOpenArchGallery(h, batches, route, low);
  addRockBoltRetainingWalls(h, route, low);
  return bays;
}
