// Hero architectural scenes for Arashi Dam & Canyon (`c4-arashi-dam`) per docs/CIRCUIT_ART_DIRECTION.md:
// 1. Waterfall Gallery (`s1EastClimb` u=192..276 m) + massive sloped steel Penstocks (`s2a`/`s2b` -> valley)
// 2. Dam Crest service spur and Powerhouse hardstanding curbing.
// 3. West bore machinery alcoves and the spillway jump's flanking discharge chutes.
// Pure Node-safe geometry batched into shared `Harbour` + `CityBatches`. Zero colliders.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import { emitPenstock } from './arashiRoadside';
import {
  ARASHI_PALETTE as P,
  headingOf,
  isClearOfAllEdges,
} from './arashiCommon';

/** Hero Scene 1: Supported Waterfall Rock Gallery along `s1EastClimb` + sloped steel penstocks. */
function addWaterfallGalleryAndPenstocks(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Supported Waterfall Gallery on `s1EastClimb` (u = 192..276 m, well clear of S2b overpass at u ~ 320 m!)
  //    Open arched window bays on the RIGHT (+right -> local -X) face directly into the cascading
  //    multi-ribbon waterfall plunging off the sculpted granite cliff lip!
  const s1 = route.edgeById('s1EastClimb');
  if (s1) {
    const uStart = 192;
    const uEnd = 276;
    const segStep = low ? 16 : 12;
    const clearH = 8.4;

    for (let u = uStart; u < uEnd - 0.5; u += segStep) {
      const segLen = Math.min(segStep + 0.8, uEnd - u + 0.5);
      const uMid = Math.min(uEnd, u + segLen * 0.5);
      const f = edgeFrame(s1, uMid, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const lOff = f.leftOuter + 1.5;   // local +X (gorge vista side)
      const rOff = f.rightOuter + 1.55; // local -X (waterfall cascade window side!)
      const span = lOff + rOff + 2.2;
      const midX = (lOff - rOff) * 0.5;
      h.at(f.x, f.z, yaw);

      // Right side (waterfall-facing window colonnade): tall arched concrete piers letting the falling
      // cascade shine right through the open window bays!
      const colR = -rOff - 0.85;
      h.box(colR, f.y + clearH * 0.5 - 0.5, -segLen * 0.46, 1.55, clearH + 3.2, 1.6, P.damConcreteMid);
      h.box(colR, f.y + 0.55, 0, 1.25, 1.15, segLen, P.damConcreteDark);
      h.box(colR - 1.2, f.y - 1.1, 0, 2.2, 1.6, segLen, P.damStain); // wet splash drainage trough
      // Diagonal rockfall arch haunches framing each waterfall window bay
      h.beam([colR, f.y + clearH - 2.2, -segLen * 0.46], [colR, f.y + clearH - 0.1, -segLen * 0.14], 0.58, P.damConcrete);
      h.beam([colR, f.y + clearH - 2.2, segLen * 0.46], [colR, f.y + clearH - 0.1, segLen * 0.14], 0.58, P.damConcrete);
      h.beam([colR, f.y + clearH - 2.0, -segLen * 0.46], [colR + 2.4, f.y + clearH - 0.1, -segLen * 0.46], 0.65, P.damConcrete);

      // Left side (gorge overlook colonnade): slender concrete piers keeping the Arch Dam vista open
      const colL = lOff + 0.8;
      h.box(colL, f.y + clearH * 0.5 - 1.0, -segLen * 0.46, 1.4, clearH + 4.4, 1.4, P.damConcrete);
      h.beam([colL, f.y + clearH - 2.1, -segLen * 0.46], [colL - 2.2, f.y + clearH - 0.1, -segLen * 0.46], 0.58, P.damConcreteMid);

      // Heavy sloped concrete rockfall roof canopy + ribbed transverse beams (bottom >= f.y + 8.4 m!)
      h.box(midX, f.y + clearH + 0.95, 0, span + 1.8, 1.55, segLen, P.damConcreteMid);
      h.box(midX, f.y + clearH + 0.15, -segLen * 0.46, span + 0.8, 0.72, 1.15, P.damConcrete);
      // Upper water-deflector lip & drainage channel along roof edge
      h.box(colR - 0.4, f.y + clearH + 2.05, 0, 1.4, 0.95, segLen, P.damStain);

      // Wet dark splash boulder shelf tucked outside the right window bay below road level
      if (!low) {
        h.box(colR - 4.4, f.y - 1.4, 0, 5.2, 2.4, segLen * 0.92, P.basaltDark);
        h.box(colR - 3.6, f.y - 0.15, segLen * 0.18, 2.6, 0.55, 3.8, 0x9ec4cf); // foaming wet splash pool shelf
      }

      // Cool alpine mist-lit gallery ceiling light bars alternating warm sodium & pale ice-cyan
      const lampHex = Math.floor((u - uStart) / segStep) % 2 === 0 ? P.sodiumWarm : P.cyanHazard;
      batches.glow.push({
        x: f.x - f.tx * (segLen * 0.46),
        y: f.y + clearH - 0.36,
        z: f.z - f.tz * (segLen * 0.46),
        yaw,
        sx: span * 0.36,
        sy: 0.14,
        sz: 0.24,
        color: glow(lampHex, Math.max(0.75, RENDER.neonBrightness * 0.95)),
      });
    }

    // Entry & exit Waterfall Gallery portal collars
    for (const [uPortal, isEntry] of [[uStart, true], [uEnd, false]] as const) {
      const f = edgeFrame(s1, uPortal, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const lOff = f.leftOuter + 1.5;
      const rOff = f.rightOuter + 1.55;
      const span = lOff + rOff + 3.2;
      const midX = (lOff - rOff) * 0.5;
      h.at(f.x, f.z, yaw);
      h.box(-rOff - 1.0, f.y + 4.8, 0, 2.2, 11.4, 2.8, P.damConcreteMid);
      h.box(lOff + 0.9, f.y + 4.8, 0, 2.0, 11.4, 2.8, P.damConcrete);
      h.box(midX, f.y + clearH + 1.4, 0, span + 1.6, 2.4, 3.0, P.damConcrete);
      if (isEntry) {
        h.box(midX, f.y + clearH + 1.35, -1.65, 10.6, 2.1, 0.28, P.steelDark);
        h.panel(midX, f.y + clearH + 1.35, -1.82, 10.2, 1.9, 'AVALANCHE_ZONE', 0xffffff, Math.PI);
      }
    }
  }

  // 2. Massive parallel sloped steel penstocks plunging from the East Dam / S2b Rim down toward S0 Powerhouse!
  //    Each pipe checks full road envelope clearance before emitting segments and concrete anchor thrust blocks.
  const penstockRuns: readonly {
    from: readonly [number, number, number];
    to: readonly [number, number, number];
    count: number;
    spacing: readonly [number, number];
  }[] = [
    // Main triple penstock cascade descending the gorge wall east of S0 -> visible from S0, S1 & S2b!
    { from: [122, 21.5, -408], to: [48, 0.5, -242], count: low ? 2 : 3, spacing: [4.2, -1.8] },
    // Secondary twin penstock manifold descending from S2a/S2b rim intake slope toward the canyon floor
    { from: [305, 13.5, -452], to: [238, 1.5, -368], count: 2, spacing: [3.6, 2.4] },
  ];

  h.at(0, 0, 0);
  for (const run of penstockRuns) {
    const [x0, y0, z0] = run.from;
    const [x1, y1, z1] = run.to;
    const segs = 5;
    for (let k = 0; k < run.count; k++) {
      const off = k - (run.count - 1) * 0.5;
      const ox = run.spacing[0] * off;
      const oz = run.spacing[1] * off;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const ax = x0 + (x1 - x0) * t0 + ox;
        const ay = y0 + (y1 - y0) * t0;
        const az = z0 + (z1 - z0) * t0 + oz;
        const bx = x0 + (x1 - x0) * t1 + ox;
        const by = y0 + (y1 - y0) * t1;
        const bz = z0 + (z1 - z0) * t1 + oz;
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const mz = (az + bz) * 0.5;
        if (
          !isClearOfRouteEnvelope(route, ax, ay, az, 4.5, 9.0) ||
          !isClearOfRouteEnvelope(route, bx, by, bz, 4.5, 9.0) ||
          !isClearOfRouteEnvelope(route, mx, my, mz, 4.5, 9.0)
        ) continue;
        emitPenstock(h, [ax, ay, az], [bx, by, bz], 1.3, low);
        // Stepped concrete thrust-block saddle anchoring the steel penstock into the granite slope
        if (s > 0 && s < segs && isClearOfAllEdges(route, ax, az, 4.5)) {
          h.box(ax, (ay - 2.5) * 0.5, az, 3.6, ay + 2.8, 3.6, P.damConcreteDark);
          h.box(ax, ay + 0.1, az, 3.9, 0.55, 3.9, P.steelMid);
        }
      }
    }
  }
}

/** Crest inspection spur with a hydro service truck, plus tailrace yard curbing. */
function addCrestServiceSpurAndYard(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
): void {
  const s3 = route.edgeById('s3DamCrest');
  if (s3) {
    // 2. Tiny yellow Arashi Hydro service pickup truck parked on an off-road concrete inspection spur
    //    on the reservoir side of `s3DamCrest` (u = 222 m, strictly outside the right barrier!)
    const fs = edgeFrame(s3, 222, 0.56, 0.56);
    const syaw = headingOf(fs.tx, fs.tz);
    const spurLat = fs.rightOuter + 3.4; // strictly outside right barrier (local -X = -spurLat)
    const sx = fs.x + fs.rx * spurLat;
    const sz = fs.z + fs.rz * spurLat;
    if (isClearOfAllEdges(route, sx, sz, 1.8)) {
      h.at(fs.x, fs.z, syaw);
      const lx = -spurLat;
      // Concrete inspection bay spur cantilevering over the reservoir edge
      h.box(lx, 23.3, 0, 5.2, 1.6, 11.5, P.damConcreteMid);
      h.box(lx - 2.4, 24.5, 0, 0.35, 1.1, 11.5, P.damConcrete);
      // Service pickup truck (4.8 m long × 1.9 m wide, safety yellow cab + tool rack + amber beacon)
      h.box(lx, 24.55, 0, 1.88, 0.62, 4.7, P.hazardYellow);
      h.box(lx, 25.15, 0.75, 1.76, 0.85, 1.95, P.hazardYellow);
      h.box(lx, 25.22, 0.75, 1.80, 0.52, 1.45, P.smokedGlass);
      h.box(lx, 24.95, -1.15, 1.72, 0.55, 2.05, P.steelDark); // rear cargo tool chest
      for (const wx of [-0.9, 0.9]) {
        for (const wz of [-1.45, 1.45]) {
          h.cylinder(lx + wx, 24.36, wz, 0.68, 0.28, P.steelDark);
        }
      }
      batches.glow.push({
        x: sx,
        y: 25.72,
        z: sz,
        yaw: syaw,
        sx: 0.45,
        sy: 0.22,
        sz: 0.25,
        color: glow(P.sodium, Math.max(1.0, RENDER.neonBrightness * 1.35)),
      });
    }
  }

  // 3. Explicit curbed concrete hardstanding, drainage troughs & transformer gravel pad edging on S0 Powerhouse yard
  h.at(0, 0, 0);
  // West Powerhouse yard stone curbing & recessed drainage grate strips bordering the road apron
  h.box(-14.6, 0.14, -130, 0.55, 0.36, 154, P.damConcrete);
  h.box(-15.4, 0.04, -130, 0.95, 0.14, 152, P.steelDark);
  // North transformer switchyard perimeter gravel containment wall
  h.box(-26.5, 0.45, -206.5, 26.0, 1.1, 0.65, P.damConcreteDark);
  h.box(-26.5, 0.45, -53.5, 26.0, 1.1, 0.65, P.damConcreteDark);
  // East Tailrace Deck rear retaining wall & steps tying deck smoothly into the East granite slope
  h.box(24.0, 0.2, -130, 1.4, 2.4, 144, P.damConcreteDark);
}

/** West bore pressure pipes and S5 flanking spillway chutes. */
function addTunnelInteriorCraftAndSpillwayFlanks(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. `damTunnelWest` machinery gallery bays: pressure pipes, transformer cabinets & maintenance niches
  //    (strictly outside road barriers, keeping full >= 7.2 m headroom!)
  const west = route.edgeById('damTunnelWest');
  if (west && !low) {
    for (const u of [44, 92, 140, 188]) {
      const f = edgeFrame(west, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.45;
      h.at(f.x, f.z, yaw);
      for (const side of [-1, 1]) {
        const mx = side * (halfSpan + 0.18);
        // Vertical hydro pressure standpipe + flanged valve housing + steel service cabinet
        h.cylinder(mx, f.y + 3.6, 0, 0.42, 6.2, P.spillwaySteel);
        h.box(mx, f.y + 2.4, 0, 0.62, 0.45, 0.62, P.hazardYellow);
        h.box(mx, f.y + 1.4, 2.2, 0.55, 2.1, 1.6, P.steelDark);
      }
      // Overhead twin pressure conduit crossing cleanly at y = f.y + 7.95 m (above 7.2 m headroom!)
      h.box(0, f.y + 8.0, 0, halfSpan * 1.9, 0.32, 0.36, P.spillwaySteel);
    }
  }

  // `s5SpillwayJump`: Heavy concrete operating spillway flank chutes & shadowed abutment piers
  //    on the gorge side (left / -right, well outside barriers & completely clear of the jump sightline!)
  const s5 = route.edgeById('s5SpillwayJump');
  if (s5) {
    for (const u of [58, 108, 148]) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const chuteLat = -(f.leftOuter + 7.5);
      const cx = f.x + f.rx * chuteLat;
      const cz = f.z + f.rz * chuteLat;
      if (!isClearOfAllEdges(route, cx, cz, 4.5)) continue;
      h.at(f.x, f.z, yaw);
      const lx = -chuteLat; // local +X = left (-right) gorge side
      // Shadowed concrete side-spillway sluice abutment descending down to the plunge pool below
      h.box(lx, f.y - 3.2, 0, 7.6, f.y + 6.4, 10.5, P.damConcreteDark);
      h.box(lx + 1.2, f.y - 0.20, -4.6, 8.8, 1.50, 1.6, P.damConcrete);
      h.box(lx + 1.2, f.y - 0.20, 4.6, 8.8, 1.50, 1.6, P.damConcrete);
      // Angled operating spillway chute apron dropping toward the gorge river (water sheet animated in arashiMotion!)
      h.beam([lx + 2.5, f.y - 0.8, 0], [lx + 16.5, -1.6, 0], 1.4, P.damStain, 7.6);
      batches.glow.push({
        x: cx,
        y: f.y + 0.52,
        z: cz,
        yaw,
        sx: 0.45,
        sy: 0.35,
        sz: 6.4,
        color: glow(P.cyanHazard, Math.max(0.75, RENDER.neonBrightness * 1.05)),
      });
    }
  }
}

/** Emits all C4 Arashi hero scenes into `Harbour` + `CityBatches`. */
export function emitArashiScenes(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  addWaterfallGalleryAndPenstocks(h, batches, route, low);
  addCrestServiceSpurAndYard(h, batches, route);
  addTunnelInteriorCraftAndSpillwayFlanks(h, batches, route, low);
}
