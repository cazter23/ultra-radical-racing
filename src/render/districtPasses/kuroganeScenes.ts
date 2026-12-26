// Bespoke coastal mountain set-pieces & Japanese mountain-road engineering for Course 2
// ("Kurogane Ridge", `c2-kurogane-ridge`):
// 1. Cedar Corridor Engineering (`s1ViaductClimb` -> `s2CliffGallery`): authentic precast concrete
//    `norimen` (法面) slope-stabilization waffle-crib grids with mossy rock pockets, stone drainage
//    troughs, iron culvert grates, and anchor bolt bosses (replacing flat slanted panels; forest canopy
//    is emitted at high density by GPU-instanced `kuroganeForest.ts`).
// 2. Overlook Meet (`s2CliffGallery` PA -> `s3aRidgeClimb`, `ridgeUpper` vs `ridgeLower`, S4 switchbacks):
//    open-bonnet work-lamp car meet vignette & photographer tripods at the lit vending overlook, wind-beaten
//    `ridgeUpper` skyline vs damp `ridgeLower` cutting with `norimen` cribs & culvert run, weathered cedar
//    coastal bus shelter (`basutei`), convex touge mirrors, sagging hillside utility lines & curb drains.
// 3. Bridge Above Cloud & Working Coast (`s4cSwitchback2` -> `s5BridgeJump` -> `s5bCoastalTurn` -> `s6Promenade`):
//    soft layered low cloud banks beneath the cable-stayed span with deliberate holes over the sea & ferries,
//    weathered timber fishermen's boat sheds (`funaya`), moored coastal fishing boats, and shingle coves.
// Pure Node-safe geometry batched into the shared Kurogane Harbour mesh + CityBatches.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../../track/trackMesh';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import {
  isClearOfAllEdges,
  kuroganeHash,
  kuroganeWaterClearance,
  KUROGANE_PALETTE as P,
} from './kuroganeCommon';

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/**
 * Emits an authentic Japanese precast concrete `norimen` (法面) slope-stabilization waffle-crib grid
 * pinned onto a sloped mountain rock cut: mossy earth backing, vertical & horizontal concrete lattice
 * beams, anchor bolt heads, and a stone drainage toe course.
 */
export function emitNorimenCribBay(
  h: Harbour,
  x: number,
  y0: number,
  z: number,
  yaw: number,
  bayLen: number,
  cribH: number,
  leanBack: number,
  low: boolean,
): void {
  h.at(x, z, yaw, y0);
  // 1. Continuous mossy dressed-stone lower retaining toe & concrete coping kerb
  h.box(-0.7, 0.8, 0, 1.8, 2.0, bayLen + 0.9, P.basaltMid);
  h.box(-0.4, 1.88, 0, 1.95, 0.24, bayLen + 0.95, P.concreteDark);
  h.box(0.42, 0.08, 0, 0.68, 0.20, bayLen + 0.8, P.concreteDark);

  // 2. Deeply embedded sloped mossy volcanic earth/rock backing tucked continuously into the hillside
  const yBot = 1.9;
  const yTop = yBot + cribH;
  h.beam([-1.15, yBot - 0.1, 0], [-1.15 - leanBack, yTop + 0.1, 0], 1.1, P.mossRock, bayLen + 0.85);

  // 3. Weathered precast concrete `norimen` waffle-crib lattice ribs embedded flush on the mossy rock face
  const vCols = low ? 3 : 5;
  const hRows = low ? 2 : 3;
  const halfLen = bayLen * 0.5;
  for (let c = 0; c <= vCols; c++) {
    const dz = -halfLen + (c / vCols) * (halfLen * 2);
    h.beam([-0.68, yBot, dz], [-0.68 - leanBack, yTop, dz], 0.22, P.concreteDark, 0.24);
  }
  for (let r = 0; r <= hRows; r++) {
    const t = r / hRows;
    const rx = -0.68 - leanBack * t;
    const ry = yBot + cribH * t;
    h.box(rx, ry, 0, 0.28, 0.24, bayLen + 0.9, r === hRows ? P.concreteMid : P.concreteDark);
    if (!low && r > 0 && r < hRows) {
      for (let c = 0; c <= vCols; c += 2) {
        const dz = -halfLen + (c / vCols) * (halfLen * 2);
        h.box(rx + 0.14, ry, dz, 0.12, 0.20, 0.20, P.steelDark);
      }
    }
  }
}

/**
 * Scene 1: Cedar Corridor Engineering (`s1ViaductClimb` -> `s2CliffGallery` entrance) —
 * continuous weathered concrete `norimen` crib retaining courses embedded in the mountain toe,
 * recessed stone culvert grates, and roadside curve reflectors (forest canopy in `kuroganeForest.ts`).
 */
export function emitCedarCorridor(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s1 = route.edgeById('s1ViaductClimb');
  if (!s1) return;

  // Tighter curved bays seamlessly hugging the S1 climb toe without floating panel gaps
  const wallStep = low ? 18 : 10;
  for (let u = 30; u <= s1.length - 8; u += wallStep) {
    const f = edgeFrame(s1, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const lat = f.rightOuter + 2.45;
    const cx = f.x + f.rx * lat;
    const cz = f.z + f.rz * lat;
    if (!isClearOfAllEdges(route, cx, cz, 2.1)) continue;

    const cribH = 3.6 + kuroganeHash(u, 5) * 1.1;
    emitNorimenCribBay(h, cx, f.y, cz, yaw, wallStep + 0.4, cribH, 1.85, low);

    if (Math.floor(u / wallStep) % 3 === 0) {
      h.at(cx, cz, yaw, f.y);
      h.box(-0.08, 0.65, 0, 0.65, 1.3, 1.45, P.basaltShadow);
      h.box(0.24, 0.65, 0, 0.12, 1.2, 1.25, P.steelDark);
      batches.glow.push({
        x: cx - f.rx * 0.75, y: f.y + 1.15, z: cz - f.rz * 0.75, yaw,
        sx: 0.14, sy: 0.42, sz: 0.18,
        color: glow(P.amber, RENDER.neonBrightness * 1.15),
      });
    }
  }
}

/**
 * Scene 2a: Touge Overlook Meet focal vignette (`s2CliffGallery` u = 232 m):
 * Adds an open-bonnet tuning showcase car vignette with warm work-lamp glow, photographer tripods,
 * enhanced warm amber vending light spill, and approach framing bollards so the gathering reads
 * clearly from the main road!
 */
export function emitOverlookMeetVignette(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const s2 = route.edgeById('s2CliffGallery');
  if (!s2) return;
  const f = edgeFrame(s2, 232, 0.5, 0.5);
  const lat = f.rightOuter + 11.5;
  const cx = f.x + f.rx * lat;
  const cz = f.z + f.rz * lat;
  const yaw = headingOf(f.tx, f.tz);
  const nightMix = Math.min(1, RENDER.nightGlow);

  h.at(cx, cz, yaw, f.y);

  // 1. Overlook finite gravel shoulder, storm drain gutter & stepped retaining stone edge
  h.box(7.8, 0.08, 0, 4.4, 0.22, 42.0, P.gravelGrey);
  h.box(9.8, 0.06, 0, 0.65, 0.24, 42.0, P.concreteDark);
  h.box(5.6, 0.22, 0, 0.55, 0.38, 40.0, P.basaltCap);

  // 2. Open-bonnet engine-bay inspection spotlight & prop stand beside the center meet car
  h.box(4.2, 0.58, -1.2, 1.35, 0.14, 1.45, P.crimson);
  h.beam([4.2, 0.95, -1.7], [4.2, 1.55, -0.55], 0.10, P.steelDark, 1.25);
  h.box(4.2, 0.85, -1.2, 0.82, 0.42, 0.92, P.spireSilver);
  if (!low) {
    for (const [px, pz] of [[2.2, -5.8], [5.8, 3.6], [1.8, 6.2]] as const) {
      h.cylinder(px, 0.72, pz, 0.08, 1.45, P.steelDark);
      h.box(px, 1.48, pz, 0.24, 0.22, 0.34, P.steelMid);
    }
    h.box(-1.6, 0.42, 7.6, 0.85, 0.55, 0.48, P.crimson);
    h.box(-1.6, 0.46, 9.2, 0.65, 0.72, 0.65, P.coastalNavy);
  }

  const meetAmber = glow(0xffb858, (0.75 + 0.95 * nightMix));
  batches.glow.push(
    { x: cx - f.rx * 4.2 - f.tx * 1.2, y: f.y + 1.25, z: cz - f.rz * 4.2 - f.tz * 1.2, yaw, sx: 0.75, sy: 0.24, sz: 0.85, color: glow(0xffe8ba, 1.65) },
    { x: cx + f.rx * 0.2 + f.tx * 3.6, y: f.y + 1.6, z: cz + f.rz * 0.2 + f.tz * 3.6, yaw, sx: 0.28, sy: 1.55, sz: 3.9, color: glow(0xfff0cc, 1.45) },
  );
  for (let u = 186; u <= 258; u += low ? 24 : 12) {
    const fa = edgeFrame(s2, u, 0.5, 0.5);
    const bLat = fa.rightOuter + 1.65;
    batches.glow.push({
      x: fa.x + fa.rx * bLat, y: fa.y + 0.95, z: fa.z + fa.rz * bLat, yaw: headingOf(fa.tx, fa.tz),
      sx: 0.24, sy: 0.42, sz: 0.24, color: meetAmber,
    });
  }
}

/** Emits a weathered Japanese timber mountain-pass bus shelter (`basutei`) with pitched slate roof & bench. */
function emitTimberBusShelter(
  h: Harbour,
  batches: CityBatches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  faceSign: 1 | -1,
  low: boolean,
): void {
  const nightMix = Math.min(1, RENDER.nightGlow);
  h.at(x, z, yaw, y);
  // Concrete plinth grounded below y = 0 if needed
  const plH = Math.max(1.2, y + 1.4);
  h.box(0, -plH * 0.5, 0, 4.4, plH, 6.8, P.basaltMid);
  h.box(0, 0.1, 0, 4.6, 0.24, 7.0, P.concreteMid);
  // Weathered cedar back & side windbreak walls + open front posts
  const backX = -faceSign * 1.35;
  const frontX = faceSign * 1.15;
  h.box(backX, 1.55, 0, 0.22, 2.7, 5.4, P.cedarDark);
  for (const dz of [-2.6, 2.6]) {
    h.box(-faceSign * 0.15, 1.55, dz, 2.5, 2.7, 0.22, P.cedarDark);
    h.box(frontX, 1.55, dz, 0.22, 2.8, 0.22, P.cedar);
  }
  // Pitched slate-tile coastal roof overhanging road side
  h.beam([backX - faceSign * 0.55, 2.85, 0], [frontX + faceSign * 0.75, 3.35, 0], 0.22, P.slateRoof, 6.6);
  h.box(frontX + faceSign * 0.75, 3.32, 0, 0.16, 0.2, 6.65, P.cedar);
  // Cedar waiting bench + iconic round Japanese bus-stop sign pole
  h.box(backX + faceSign * 0.55, 0.62, 0, 0.65, 0.12, 4.4, P.cedarLight);
  for (const dz of [-1.6, 1.6]) h.box(backX + faceSign * 0.55, 0.34, dz, 0.5, 0.48, 0.18, P.cedarDark);
  if (!low) {
    h.cylinder(frontX + faceSign * 0.35, 1.35, -3.1, 0.09, 2.5, P.spireSilver);
    h.cylinder(frontX + faceSign * 0.35, 2.55, -3.1, 0.62, 0.14, P.coastalTeal);
    h.cylinder(frontX + faceSign * 0.35, 2.55, -3.1, 0.44, 0.16, P.awningCream);
  }
  if (nightMix > 0.15) {
    batches.glow.push({
      x, y: y + 2.75, z, yaw, sx: 0.4, sy: 0.12, sz: 2.2,
      color: glow(P.warmLobby, 0.9 * nightMix),
    });
  }
}

/**
 * Scene 2b: Differentiates `ridgeUpper` (exposed wind-beaten coastal skyline) from `ridgeLower`
 * (damp cutting with `norimen` crib walls, culvert run & amber reflectors), adds a coastal bus shelter,
 * and dresses S4 switchbacks with convex touge mirrors, sagging hillside utility lines & curb drainage!
 */
export function emitSplitContrastAndTougeDetails(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. `ridgeUpper` (east leg, exposed wind-beaten skyline): wind-indicator anemometer masts
  const upper = route.edgeById('ridgeUpper');
  if (upper) {
    for (let u = 26; u <= upper.length - 24; u += low ? 54 : 36) {
      const f = edgeFrame(upper, u, 0.56, 0.56);
      const lat = f.leftOuter + 1.85;
      const wx = f.x - f.rx * lat;
      const wz = f.z - f.rz * lat;
      if (!isClearOfAllEdges(route, wx, wz, 1.6)) continue;
      const yaw = headingOf(f.tx, f.tz);
      h.at(wx, wz, yaw, f.y);
      h.cylinder(0, 2.2, 0, 0.16, 4.4, P.spireSilver);
      h.beam([0, 4.1, 0], [-1.35, 3.85, 0.35], 0.38, P.mirrorOrange, 0.38);
      batches.glow.push({
        x: wx, y: f.y + 4.55, z: wz, yaw, sx: 0.26, sy: 0.26, sz: 0.26,
        color: glow(P.amber, RENDER.neonBrightness * 1.15),
      });
    }
  }

  // 2. `ridgeLower` (west leg, damp cutting with `norimen` concrete crib grid & amber reflectors!)
  const lower = route.edgeById('ridgeLower');
  if (lower) {
    const step = low ? 26 : 16;
    for (let u = 16; u <= lower.length - 16; u += step) {
      const f = edgeFrame(lower, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const lat = f.rightOuter + 2.5;
      const wx = f.x + f.rx * lat;
      const wz = f.z + f.rz * lat;
      if (!isClearOfAllEdges(route, wx, wz, 2.0)) continue;

      emitNorimenCribBay(h, wx, f.y, wz, yaw, step * 0.96, 4.8, 1.85, low);
      batches.glow.push({
        x: wx - f.rx * 0.9, y: f.y + 1.15, z: wz - f.rz * 0.9, yaw,
        sx: 0.16, sy: 0.48, sz: 0.22, color: glow(P.amber, RENDER.neonBrightness * 1.35),
      });
    }
    // Shallow stone-lined hillside drainage run & arched concrete culvert mouth along `ridgeLower`
    const fMid = edgeFrame(lower, lower.length * 0.52, 0.56, 0.56);
    const dLat = fMid.rightOuter + 3.4;
    const dx = fMid.x + fMid.rx * dLat;
    const dz = fMid.z + fMid.rz * dLat;
    if (isClearOfAllEdges(route, dx, dz, 2.2)) {
      h.at(dx, dz, headingOf(fMid.tx, fMid.tz), fMid.y);
      h.box(0, 0.08, 0, 1.4, 0.22, 54.0, P.culvertWater);
      h.box(-0.85, 0.28, 0, 0.42, 0.48, 54.0, P.basaltMid);
      h.box(0.85, 0.28, 0, 0.42, 0.48, 54.0, P.basaltMid);
      h.box(0, 1.15, 27.0, 3.2, 2.2, 1.1, P.concreteMid);
      h.box(0, 0.65, 26.4, 1.5, 1.1, 0.6, P.basaltShadow);
    }
  }

  // 2b. Weathered timber coastal mountain bus shelter (`basutei`) at S2 scenic exit (`u = 162 m`)
  const s2 = route.edgeById('s2CliffGallery');
  if (s2) {
    const fb = edgeFrame(s2, 162, 0.56, 0.56);
    const bx = fb.x + fb.rx * (fb.rightOuter + 4.8);
    const bz = fb.z + fb.rz * (fb.rightOuter + 4.8);
    if (isClearOfAllEdges(route, bx, bz, 3.4)) {
      emitTimberBusShelter(h, batches, bx, fb.y, bz, headingOf(fb.tx, fb.tz), 1, low);
    }
  }

  // 3. S4 Switchbacks (`s4aSwitchback1`, `s4bChute`, `s4cSwitchback2`):
  //    Convex touge safety mirrors, sagging overhead utility wires, and mossy stone curb drainage channels!
  for (const id of ['s4aSwitchback1', 's4bChute', 's4cSwitchback2'] as const) {
    const e = route.edgeById(id);
    if (!e) continue;

    const mirrorUs = id === 's4bChute' ? [55, 115] : [36, 72, 104];
    for (const u of mirrorUs) {
      if (u >= e.length - 8) continue;
      const f = edgeFrame(e, u, 0.56, 0.56);
      const side: -1 | 1 = id === 's4cSwitchback2' ? -1 : 1;
      const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 1.45;
      const mx = f.x + f.rx * side * lat;
      const mz = f.z + f.rz * side * lat;
      if (!isClearOfAllEdges(route, mx, mz, 1.1)) continue;
      const yaw = headingOf(f.tx, f.tz);
      h.at(mx, mz, yaw, f.y);
      h.cylinder(0, 1.9, 0, 0.14, 3.8, P.spireSilver);
      h.cylinder(0, 3.55, -0.18, 0.96, 0.14, P.mirrorOrange);
      h.cylinder(0, 3.55, -0.24, 0.78, 0.12, P.spireSilver);
    }

    const pStep = low ? 38 : 26;
    let prevPoleTop: [number, number, number] | null = null;
    for (let u = 16; u <= e.length - 16; u += pStep) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      const yaw = headingOf(f.tx, f.tz);
      const side: -1 | 1 = id === 's4aSwitchback1' ? 1 : -1;
      const lat = (side < 0 ? f.leftOuter : f.rightOuter) + 1.6;
      const px = f.x + f.rx * side * lat;
      const pz = f.z + f.rz * side * lat;
      if (!isClearOfAllEdges(route, px, pz, 1.3)) {
        prevPoleTop = null;
        continue;
      }
      h.at(px, pz, yaw, f.y);
      h.box(0, 0.08, 0, 0.65, 0.24, pStep * 0.92, P.concreteDark);
      if (!low && isClearOfAllEdges(route, px + f.rx * side * 3.8, pz + f.rz * side * 3.8, 2.2)) {
        const dir = side > 0 ? -1 : 1;
        h.box(dir * 2.8, 0.12, 0, 3.6, 0.24, 2.2, P.gravelGrey);
        h.box(dir * 4.4, 0.65, 2.6, 0.45, 1.3, 4.8, P.basaltMid);
        h.box(dir * 4.4, 1.36, 2.6, 0.62, 0.18, 5.0, P.concreteMid);
      }
      const poleH = 8.4;
      h.cylinder(0, poleH * 0.5, 0, 0.24, poleH, P.cedarDark);
      h.box(0, poleH - 0.55, 0, 1.65, 0.14, 0.14, P.steelMid);
      const topPos: [number, number, number] = [px, f.y + poleH - 0.55, pz];
      if (!low && prevPoleTop) {
        const midX = (prevPoleTop[0] + topPos[0]) * 0.5;
        const midY = (prevPoleTop[1] + topPos[1]) * 0.5 - 0.85;
        const midZ = (prevPoleTop[2] + topPos[2]) * 0.5;
        h.at(0, 0, 0);
        h.beam(prevPoleTop, [midX, midY, midZ], 0.04, P.steelDark, 0.04);
        h.beam([midX, midY, midZ], topPos, 0.04, P.steelDark, 0.04);
      }
      prevPoleTop = topPos;
    }
  }
}

/**
 * Scene 3: Bridge Above Cloud & Working Coastline (`s5BridgeJump` -> `s5bCoastalTurn` -> `s6Promenade`):
 * - Soft low mist/cloud shelves floating strictly BELOW `s5BridgeJump` with deliberate openings over sea & ferries.
 * - Weathered timber Japanese coastal boat sheds (`funaya`) on pilings along S5b/Marina & cove shores.
 * - Moored coastal fishing boats with warm deck lanterns & pocket shingle beaches along S5b/S6.
 */
export function emitBridgeRevealCloudsAndBoats(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Soft low coastal mist shelves strictly BELOW `s5BridgeJump` (`y = 0.0..2.4 m`, deck is `y = 8..14 m`)
  //    Retained on Low graphics; deliberate open holes around (-280, 114) & (-220, 54) keep sea & ferries clear!
  const cloudBanks: readonly [number, number, number, number, number, number][] = low
    ? [
        [-345, 0.8, 42, 64, 1.9, 44],
        [-195, 1.0, 178, 72, 2.0, 48],
        [-365, 1.1, 195, 68, 2.2, 54],
        [-115, 0.9, 195, 64, 1.8, 46],
        [124, 0.8, -28, 86, 2.0, 74],
        [158, 1.0, 165, 96, 2.1, 82],
      ]
    : [
        [-345, 0.6, 42, 68, 1.8, 46],
        [-320, 1.3, 22, 42, 1.4, 32],
        [-195, 0.8, 178, 74, 1.9, 50],
        [-168, 1.4, 196, 46, 1.3, 34],
        [-365, 0.9, 195, 72, 2.0, 58],
        [-395, 1.5, 165, 50, 1.4, 38],
        [-112, 0.7, 192, 66, 1.7, 46],
        [124, 0.7, -35, 88, 1.9, 78],
        [164, 1.1, 162, 102, 2.0, 84],
        [146, 0.9, -225, 82, 1.8, 68],
      ];

  for (let i = 0; i < cloudBanks.length; i++) {
    const [cx, cy, cz, w, ch, d] = cloudBanks[i];
    if (!isClearOfAllEdges(route, cx, cz, 12.0)) continue;
    h.at(cx, cz, (i % 5) * 0.42);
    h.cylinder(0, cy, 0, Math.min(w, d) * 0.92, ch * 0.55, P.cloudSilver);
    h.cylinder(w * 0.12, cy + ch * 0.35, -d * 0.08, Math.min(w, d) * 0.66, ch * 0.48, P.cloudMist);
    if (!low) {
      h.cylinder(-w * 0.14, cy + ch * 0.58, d * 0.08, Math.min(w, d) * 0.44, ch * 0.36, P.cloudMist);
    }
  }

  // 2. Weathered Japanese timber coastal fishermen's boat sheds (`funaya`) on stone piers along cove waterlines
  const nightMix = Math.min(1, RENDER.nightGlow);
  const boatSheds: readonly [number, number, number][] = [
    [-226, 254, 0.42],
    [-212, 376, -0.35],
    [-92, 388, 0.58],
  ];
  for (let i = 0; i < boatSheds.length; i++) {
    const [sx, sz, yaw] = boatSheds[i];
    if (!isClearOfAllEdges(route, sx, sz, 7.5)) continue;
    h.at(sx, sz, yaw, -0.6);
    // Stone quay base + timber pilings stepping into cove water
    h.box(0, -0.45, 0, 7.2, 2.2, 10.6, P.basaltMid);
    h.box(0, 0.72, 0, 7.6, 0.24, 11.2, P.cedar);
    // Two-bay weathered cedar boat shed with dark slipway opening & pitched tiled gable roof
    h.box(0, 2.55, 0, 5.8, 3.5, 8.8, P.cedarDark);
    h.box(2.92, 1.95, 0, 0.18, 2.4, 4.2, P.basaltShadow); // open boat slip doorway
    h.box(2.96, 3.15, 0, 0.22, 0.42, 4.5, P.cedar);
    h.beam([-3.6, 4.2, 0], [0, 5.7, 0], 0.24, P.tileRoof, 9.8);
    h.beam([3.6, 4.2, 0], [0, 5.7, 0], 0.24, P.tileRoof, 9.8);
    h.box(0, 5.8, 0, 0.34, 0.22, 9.9, P.slateRoof);
    // Warm hanging fishermen's lantern under gable eaves
    if (nightMix > 0.15) {
      batches.glow.push({
        x: sx + Math.cos(yaw) * 3.1, y: 2.95, z: sz - Math.sin(yaw) * 3.1, yaw,
        sx: 0.32, sy: 0.4, sz: 0.32, color: glow(P.amber, 1.15 * nightMix),
      });
    }
  }

  // 3. Moored coastal fishing boats with warm deck lanterns along `s5bCoastalTurn` & `s6Promenade` waterfront
  const boats: readonly [number, number, number][] = [
    [-76, 404, 0.45],
    [-46, 392, 0.25],
    [32, 318, -0.18],
    [34, 268, 0.12],
    [32, 196, -0.08],
    [34, 122, 0.14],
    [32, 46, -0.10],
  ];
  for (let i = 0; i < boats.length; i++) {
    const [bx, bz, yaw] = boats[i];
    if (kuroganeWaterClearance(route, bx, bz) > -3.5) continue;
    if (!isClearOfAllEdges(route, bx, bz, 8.0)) continue;
    h.at(bx, bz, yaw, -1.75);
    h.box(0, 0.62, 0, 3.2, 1.25, 11.4, P.fishingHull);
    h.box(0, 1.32, 0, 3.0, 0.22, 10.6, P.fishingDeck);
    h.box(0, 2.25, -1.6, 2.2, 1.65, 3.8, P.fishingDeck);
    h.box(0, 2.38, -1.3, 2.32, 0.58, 2.8, nightMix > 0.15 ? P.warmWindow : P.smokedGlass);
    h.cylinder(0, 4.1, 0.4, 0.16, 4.4, P.spireSilver);
    h.beam([0, 4.4, -0.6], [0, 4.4, 3.8], 0.10, P.spireSilver, 0.10);
    if (nightMix > 0.15) {
      batches.glow.push({
        x: bx, y: 2.55, z: bz, yaw, sx: 0.34, sy: 0.34, sz: 2.6,
        color: glow(0xffc978, 1.25 * nightMix),
      });
    }
  }

  // 4. Pocket shingle beaches & finished stone seawall/promenade limit edging along `s5bCoastalTurn` & `s6Promenade`
  const beachPockets: readonly [number, number, number, number, number][] = [
    [-218, 266, 12.0, 20.0, 0.35],
    [-226, 330, 10.5, 18.0, 0.42],
    [-108, 396, 14.0, 10.0, -0.35],
  ];
  for (const [px, pz, w, d, yaw] of beachPockets) {
    if (!isClearOfAllEdges(route, px, pz, 5.5)) continue;
    h.at(px, pz, yaw, -0.95);
    h.box(0, 0.28, 0, w, 0.56, d, P.shingleSand);
    h.box(-w * 0.25, 0.52, 0, w * 0.42, 0.38, d * 0.82, P.basaltCap);
  }
  // Distinct granite curb & low mossy stone retaining wall marking the inland limit of `s6Promenade`
  for (let z = 36; z <= 300; z += low ? 48 : 30) {
    if (!isClearOfAllEdges(route, -39.5, z, 4.0) || kuroganeWaterClearance(route, -39.5, z) < 6.0) continue;
    h.at(-39.5, z, 0);
    h.box(0, 0.55, 0, 0.72, 1.15, 22.0, P.basaltMid);
    h.box(0, 1.18, 0, 0.92, 0.20, 22.2, P.concrete);
  }
}
