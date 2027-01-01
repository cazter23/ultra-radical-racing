// Bespoke environmental set-pieces for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`):
// 1. Furnace Hall (`s0FoundryStraight`, plus pipe run around `s2aCrusherHairpin` & rock cuts on `s1QuarryClimb`):
//    Working rolling mill hall enclosing `z = -124..-206` with blackened load-bearing trusses, roof vents,
//    overhead bridge crane rails, suspended ladle pouring into a glowing side trough, furnace opening behind
//    a safety rail, and directional orange underside bounce.
// 2. Slag Crossing (`conveyorJump`): cooling basalt crust plates, glowing molten seams, steel conveyor
//    trestle supports with hot orange-lit undersides visible on approach, and cooler ash-steel landing contrast.
// 3. Open Pit (`s4QuarryPlunge`, `s5PitHairpin`, `s6PitExitReturn`): giant hydraulic face-shovel excavator
//    with believable tracks, boom, stick & toothed bucket loading an awaiting haul truck, close fractured
//    basalt crags at S5 hairpin, stepped distant haul ledges, and receding pipe runs + stack beacons on S6.
// Pure Node-safe geometry batched into the shared Harbour mesh + CityBatches.
import type { NetworkRoute } from '../../track/NetworkRoute';
import { glow } from '../glow';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import {
  headingOf,
  isClearOfAllEdges,
  KAZAN_CRUSHER_POS,
  KAZAN_FURNACE_HALL_Z,
  KAZAN_HEARTH_POS,
  KAZAN_LADLE_POS,
  KAZAN_PALETTE as P,
  kazanHash,
} from './kazanCommon';

/**
 * Scene 1a: Working Rolling Mill Furnace Hall enclosing `s0FoundryStraight` (`z = -124 .. -206`).
 * Strictly clear of the starting grid & start portal (`z = -105`) and `s2bViaductClimb` (`z = -225`).
 * Briefly eclipses the sky with repeated load-bearing steel trusses, clerestory roof vents,
 * overhead crane rails, a suspended molten ladle over a side trough, and an open hearth bay.
 */
export function emitFurnaceHall(h: Harbour, batches: CityBatches, low: boolean): void {
  const [zFar, zNear] = KAZAN_FURNACE_HALL_Z; // -206 .. -124
  const hallLen = zNear - zFar; // 82 m
  const zMid = (zNear + zFar) * 0.5; // -165
  const colX = 11.4; // outside ±8.4 m barriers with generous 3 m side shoulder
  const bayOuterX = 21.5;
  const eaveY = 14.6;
  const ridgeY = 18.6;
  const craneRailY = 11.2;

  // 1. Repeated heavy blackened-steel load-bearing portal trusses & side bays (`z = -126..-204`)
  const bayStep = low ? 16 : 10.25;
  for (let z = zFar + 2; z <= zNear - 1; z += bayStep) {
    // Directional orange bounce on the columns & truss undersides nearest the ladle (`-166`) & hearth (`-150`)
    const heatProx = Math.max(
      Math.exp(-Math.abs(z - KAZAN_LADLE_POS[2]) * 0.065),
      Math.exp(-Math.abs(z - KAZAN_HEARTH_POS[2]) * 0.065),
    );
    const colTone = heatProx > 0.55 ? P.furnaceBounce : P.steelDark;
    const soffitTone = heatProx > 0.50 ? P.rustSteel : P.steelDark;

    h.at(0, z, 0);
    for (const side of [-1, 1]) {
      const xIn = side * colX;
      const xOut = side * bayOuterX;
      // Inner H-column + concrete pedestal + crane rail corbel bracket
      h.box(xIn, 0.9, 0, 1.55, 1.8, 1.8, P.concreteDark);
      h.box(xIn, eaveY * 0.5, 0, 1.05, eaveY, 1.25, colTone);
      h.box(xIn - side * 0.65, craneRailY - 0.35, 0, 1.45, 0.9, 1.2, P.steelMid);
      // Outer side-bay wall column & pitched lean-to side-bay roof
      h.box(xOut, 6.0, 0, 1.1, 12.0, 1.2, P.steelDark);
      h.beam([xIn, eaveY - 1.2, 0], [xOut, 11.6, 0], 0.48, P.steelMid, 1.0);
    }

    // Overhead load-bearing Fink roof truss spanning the entire road (`y = 14.2..18.6 m`, > 14 m headroom!)
    h.box(0, eaveY - 0.15, 0, colX * 2 + 1.2, 0.58, 0.68, soffitTone); // lower tension chord
    h.beam([-colX, eaveY, 0], [0, ridgeY, 0], 0.62, P.steelDark, 0.72);
    h.beam([colX, eaveY, 0], [0, ridgeY, 0], 0.62, P.steelDark, 0.72);
    if (!low) {
      // Diagonal truss web struts + vertical king post
      h.box(0, (eaveY + ridgeY) * 0.5, 0, 0.34, ridgeY - eaveY, 0.34, P.steelMid);
      for (const side of [-1, 1]) {
        h.beam([side * colX * 0.5, eaveY, 0], [side * colX * 0.25, (eaveY + ridgeY) * 0.55, 0], 0.28, P.rustSteel);
        h.beam([side * colX * 0.5, eaveY, 0], [side * colX * 0.75, (eaveY + ridgeY) * 0.35, 0], 0.28, P.rustSteel);
      }
    }
  }

  // 2. Longitudinal corrugated mill roof cladding, raised clerestory roof vents (sky slits!) & side bay walls
  h.at(0, zMid, 0);
  for (const side of [-1, 1]) {
    // Sloped dark blackened-steel roof planes leaving a 4.6 m open clerestory vent slot at the ridge
    h.beam([side * (colX + 0.6), eaveY + 0.35, 0], [side * 2.5, ridgeY - 0.55, 0], 0.28, P.steelDark, hallLen + 1.0);
    // Raised louvered clerestory vent hood capping the ridge (lets slivers of red twilight sky cut across the roof!)
    h.box(side * 2.4, ridgeY + 0.45, 0, 0.28, 1.85, hallLen, P.rustDark);
    // Side-bay outer corrugated wall & lower side roof
    h.box(side * bayOuterX, 5.8, 0, 0.65, 11.6, hallLen, P.steelDark);
    h.beam([side * (colX + 0.4), eaveY - 0.9, 0], [side * (bayOuterX + 0.4), 11.8, 0], 0.26, P.rustDark, hallLen);
    // Continuous overhead bridge-crane runway girder beams (`y = 11.2 m`)
    h.box(side * (colX - 0.75), craneRailY, 0, 0.82, 1.15, hallLen + 2.0, P.hazardYellow);
    h.box(side * (colX - 0.75), craneRailY + 0.65, 0, 0.28, 0.22, hallLen + 2.0, P.galvSteel);
  }
  // Raised ventilator cap above the clerestory slot
  h.box(0, ridgeY + 1.55, 0, 6.2, 0.36, hallLen + 0.8, P.steelMid);

  // Tall open gable portal fascia at entrance (`z = zNear`) and exit (`z = zFar`)
  for (const [gz, yawPanel] of [[zNear, 0], [zFar, Math.PI]] as const) {
    h.at(0, gz, 0);
    h.box(0, eaveY + 0.9, 0, colX * 2 + 2.6, 2.2, 1.15, P.steelDark);
    h.box(0, eaveY + 2.15, 0, colX * 2 + 3.0, 0.42, 1.35, P.rustSteel);
    if (gz === zNear) {
      h.panel(0, eaveY + 0.9, 0.66, 12.2, 1.95, 'ROLLING_MILL_04', 0xffffff, yawPanel);
    }
  }

  // 3. Overhead 80-Ton Ladle Crane Bridge spanning across the hall at `z = KAZAN_LADLE_POS[2]` (`y = 12.3 m`)
  const [lx, ly, lz] = KAZAN_LADLE_POS; // (-13.8, 5.8, -166)
  h.at(0, lz, 0);
  for (const dz of [-1.25, 1.25]) {
    h.box(0, craneRailY + 1.35, dz, colX * 2 - 0.6, 1.45, 0.65, P.hazardYellow);
    h.box(0, craneRailY + 0.58, dz, colX * 2 - 0.8, 0.26, 0.72, P.furnaceBounce); // warm underside bounce!
  }
  h.panel(0, craneRailY + 1.35, 1.62, 8.2, 1.2, 'CRANE_MAX_80T', 0xffffff, 0);
  // Trolley winch carriage positioned over the West side bay (`x = -12.6`)
  h.box(-10.2, craneRailY + 2.35, 0, 4.2, 1.35, 3.2, P.steelDark);

  // 4. Suspended Hot-Metal Ladle pouring incandescent steel into West Side Trough (`x = -13.8, z = -166`)
  h.at(lx, lz, 0);
  // Twin steel hoist cables from crane carriage down to ladle trunnions
  for (const dz of [-1.45, 1.45]) {
    h.beam([2.6, craneRailY + 1.6, dz * 0.7], [0.4, ly + 1.4, dz], 0.14, P.galvSteel);
  }
  // Heavy blackened cylindrical steel ladle tilted slightly toward the casting trough
  h.cylinder(0, ly, 0, 3.8, 4.1, P.steelDark);
  h.cylinder(0, ly + 1.6, 0, 4.1, 0.55, P.rustSteel);
  h.cylinder(0, ly - 1.5, 0, 4.0, 0.55, P.furnaceBounce);
  // Refractory casting trough & curb wall along West bay (`y = 0..1.4 m`) behind yellow safety rail
  h.box(0, 0.72, 0, 4.6, 1.44, 18.0, P.refractoryDark);
  h.box(2.5, 1.1, 0, 0.35, 1.2, 18.0, P.hazardYellow); // safety rail separating trough from road shoulder
  // Incandescent yellow-white pouring metal stream -> glowing molten trough pool (HDR glow!)
  batches.glow.push(
    // White-hot pouring metal stream core from ladle lip into trough
    { x: lx + 1.2, y: ly - 2.3, z: lz, yaw: 0, sx: 0.42, sy: 4.1, sz: 0.42, color: glow(P.moltenWhite, 2.35) },
    { x: lx + 1.2, y: ly - 2.3, z: lz, yaw: 0, sx: 0.85, sy: 3.9, sz: 0.85, color: glow(P.moltenOrange, 1.85) },
    // Glowing molten metal inside the ladle mouth & along the casting trough
    { x: lx, y: ly + 2.08, z: lz, yaw: 0, sx: 3.1, sy: 0.24, sz: 3.1, color: glow(P.moltenWhite, 2.1) },
    { x: lx + 0.5, y: 1.52, z: lz, yaw: 0, sx: 2.2, sy: 0.22, sz: 14.5, color: glow(P.moltenOrange, 1.95) },
    { x: lx + 0.8, y: 1.58, z: lz, yaw: 0, sx: 1.1, sy: 0.16, sz: 6.0, color: glow(P.moltenWhite, 2.2) },
    // Directional orange bounce wash on the nearest curb & roof underside directly above ladle
    { x: lx + 3.2, y: 0.18, z: lz, yaw: 0, sx: 2.6, sy: 0.08, sz: 12.0, color: glow(P.moltenOrange, 0.85) },
  );

  // 5. Open-Hearth Blast Furnace Tap Bay behind Safety Rail (`x = +14.2, z = -150`, East side bay)
  const [hx, hy, hz] = KAZAN_HEARTH_POS;
  h.at(hx, hz, 0);
  h.box(2.4, 4.8, 0, 5.4, 9.6, 15.5, P.refractoryDark);
  h.box(-0.2, 6.8, 0, 1.1, 4.2, 13.0, P.steelDark);
  h.box(-0.4, 4.9, 0, 0.9, 0.7, 9.2, P.furnaceBounce); // heat-kissed lintel above furnace mouth
  // Heavy safety guardrail & inspection deck in front of furnace opening
  h.box(-2.4, 0.55, 0, 1.2, 1.1, 14.5, P.concreteDark);
  h.box(-2.9, 1.55, 0, 0.18, 1.1, 14.5, P.hazardYellow);
  h.panel(-0.48, 7.6, 0, 7.6, 1.55, 'TAP_FLOOR_01', 0xffffff, -Math.PI * 0.5);
  // Localized white-hot -> orange furnace opening inside the dark hearth recess
  batches.glow.push(
    { x: hx - 0.15, y: hy, z: hz, yaw: 0, sx: 0.35, sy: 2.8, sz: 7.4, color: glow(P.moltenOrange, 2.15) },
    { x: hx - 0.22, y: hy - 0.15, z: hz, yaw: 0, sx: 0.22, sy: 1.65, sz: 4.4, color: glow(P.moltenWhite, 2.45) },
    // Warm floor-edge bounce spilling only onto the immediate hearth apron
    { x: hx - 3.6, y: 0.16, z: hz, yaw: 0, sx: 2.4, sy: 0.08, sz: 10.0, color: glow(P.moltenOrange, 0.8) },
  );

  // 6. Foundry Mill Stained Foundations, Recessed Iron-Grated Service Trenches & Pipe/Rail Storage Yard (`z = -96..-30`)
  //    Grounds the mill in a working facility with coherent surface transitions even outside orange furnace light!
  for (const side of [-1, 1]) {
    // Grated floor service trenches & stained foundation plinth running the full length of the Hall bays
    h.at(side * (colX + 4.8), zMid, 0);
    h.box(0, 0.10, 0, 10.2, 0.24, hallLen + 4.0, P.stainedConcrete);
    h.box(-side * 3.6, 0.14, 0, 0.85, 0.22, hallLen + 6.0, P.steelDark); // iron-grated service trench
  }
  // West Pipe & Rail Storage Yard with loading access right ahead of the starting grid (`x = -26, z = -72..-24`)
  h.at(-26, -54, 0);
  h.box(0, 0.10, 0, 22.0, 0.22, 48.0, P.stainedConcrete);
  h.box(10.6, 0.20, 0, 0.55, 0.36, 48.0, P.concreteDark); // yard curb separating loading bay from shoulder
  // Steel pipe racks & stacked heavy blast-furnace pipe lengths on concrete sleepers
  for (const rz of [-14, 0, 14]) {
    h.box(-3.0, 0.42, rz, 10.5, 0.52, 0.9, P.concreteDark);
    for (let k = 0; k < (low ? 2 : 4); k++) {
      h.horizontalTank(-6.2 + k * 2.1, 1.05, rz, 1.25, 11.2, k % 2 === 0 ? P.rustSteel : P.steelLight, 0);
    }
  }
  // Dual industrial rail spur entering the East Foundry Loading Yard (`x = 24, z = -90..-18`)
  h.at(24, -56, 0);
  h.box(0, 0.10, 0, 22.0, 0.22, 64.0, P.stainedConcrete);
  for (const rx of [-2.4, -0.9, 2.2, 3.7]) h.box(rx, 0.22, 0, 0.16, 0.16, 58.0, P.galvSteel);
  // Concrete loading dock platform & stacked steel billets beside the rail spur
  h.box(8.2, 0.68, -6.0, 5.4, 1.25, 24.0, P.concreteMid);
  h.box(7.8, 1.58, -10.0, 3.2, 0.65, 6.2, P.rustDark);
  h.box(7.8, 1.58, 2.0, 3.2, 0.65, 6.2, P.steelMid);
}

/**
 * Scene 1b: Gritty exposed volcanic basalt rock crags along `s1QuarryClimb` and a continuous elevated
 * ore/steam pipe run sweeping around `s2aCrusherHairpin` straight into the Ore Crusher House.
 */
export function emitClimbRockAndCrusherPipes(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Gritty exposed basalt outcrops right along the outer rock cut of `s1QuarryClimb`
  const s1 = route.edgeById('s1QuarryClimb');
  if (s1) {
    const step = low ? 34 : 20;
    for (let u = 40; u <= s1.length - 28; u += step) {
      const f = edgeFrame(s1, u, 0.56, 0.56);
      const lat = f.rightOuter + 5.6 + kazanHash(u, 11) * 2.4;
      const rx = f.x + f.rx * lat;
      const rz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, rx, f.y + 1.5, rz, 3.6, 8.0)) continue;
      const yaw = headingOf(f.tx, f.tz) + (kazanHash(u, 23) - 0.5) * 0.6;
      const rh = 4.2 + kazanHash(u, 37) * 5.8;
      h.at(rx, rz, yaw, f.y);
      h.box(0, rh * 0.35 - 1.5, 0, 5.2, rh + 3.0, 7.6, P.basaltDark);
      h.box(-0.9, rh * 0.72, 1.2, 3.6, rh * 0.55, 4.8, P.ashBasalt);
      h.box(1.1, rh * 0.45, -1.6, 3.2, rh * 0.45, 3.8, P.oreOchre);
    }
  }

  // 2. Continuous steel hot-gas / slurry pipe run sweeping around `s2aCrusherHairpin` into the Crusher House
  const s2a = route.edgeById('s2aCrusherHairpin');
  if (s2a) {
    const step = low ? 18 : 11;
    let prevPos: [number, number, number] | null = null;
    for (let u = 8; u <= s2a.length - 6; u += step) {
      const f = edgeFrame(s2a, u, 0.56, 0.56);
      const lat = f.leftOuter + 4.55; // outer side of the right-hand hairpin
      const px = f.x - f.rx * lat;
      const pz = f.z - f.rz * lat;
      if (!isClearOfRouteEnvelope(route, px, f.y + 3.5, pz, 2.25, 7.5)) {
        prevPos = null;
        continue;
      }
      const py = f.y + 5.2;
      const yaw = headingOf(f.tx, f.tz);
      h.at(px, pz, yaw, f.y);
      // Wide braced conveyor trestles rise from concrete footings below the quarry bench.
      const dust = 0x876242;
      h.surface(dust, 0.96, 0.02);
      h.box(0, -1.15, 0, 3.65, 2.8, 2.45, P.stainedConcrete);
      h.box(0, 0.21, 0, 3.8, 0.16, 2.52, dust);
      for (const side of [-1, 1]) {
        h.box(side * 1.16, -4.8, 0, 0.62, 10.0, 0.75, P.steelDark);
        h.beam([side * 1.28, 0.18, 0], [side * 0.7, 5.11, 0], 0.52, P.steelDark, 0.72);
      }
      h.beam([-1.16, 0.77, 0.44], [0.88, 4.85, 0.44], 0.29, P.rustSteel);
      h.box(0, 4.93, 0, 2.95, 0.44, 0.75, P.rustDark);
      // Guarded inspection stage projecting out of the trestle on the visible side.
      if (u === 8 || Math.round((u - 8) / step) % 2 === 1) {
        h.box(-0.88, 3.35, 0, 1.95, 0.25, 3.12, P.steelDark);
        for (const z of [-1.45, 1.45]) {
          h.box(-1.8, 3.94, z, 0.14, 1.22, 0.14, P.hazardYellow);
          h.beam([-1.82, 3.27, z], [-0.65, 2.23, z], 0.18, P.steelMid);
        }
        h.box(-1.8, 4.48, 0, 0.13, 0.14, 3.05, P.hazardYellow);
      }
      if (prevPos) {
        const dx = px - prevPos[0], dz = pz - prevPos[2], dy = py - prevPos[1];
        const length = Math.hypot(dx, dz);
        h.at((px + prevPos[0]) / 2, (pz + prevPos[2]) / 2, headingOf(dx, dz), (py + prevPos[1]) / 2);
        h.horizontalTank(0, 0.17, 0, 1.85, length + 0.45, P.steelDark, Math.PI / 2);
        h.horizontalTank(0, 0.17, -length * 0.46, 2.04, 0.32, P.rustSteel, Math.PI / 2);
        h.beam([0, -1.01 - dy / 2, -length / 2], [0, -1.01 + dy / 2, length / 2], 0.6, P.rustDark, 0.78);
      }
      prevPos = [px, py, pz];
    }
    // Final feeder leg tying directly into the Ore Crusher House hopper
    if (prevPos) {
      h.at(0, 0, 0);
      h.beam(prevPos, [KAZAN_CRUSHER_POS[0] - 12, KAZAN_CRUSHER_POS[1] + 15.0, KAZAN_CRUSHER_POS[2] + 6], 1.0, P.rustSteel, 1.0);
    }
  }

  // 3. Heavy concrete aggregate retaining bunker walls framing our 3D ore stockpiles below the conveyors!
  const bunkerBays: readonly [number, number, number, number, number][] = [
    [244, -504, 34, 24, -0.25],
    [142, -446, 36, 26, 0.42],
    [112, -330, 34, 24, -0.4],
  ];
  for (const [bx, bz, w, d, yaw] of bunkerBays) {
    if (!isClearOfAllEdges(route, bx, bz, 8.0)) continue;
    h.at(bx, bz, yaw);
    // Three-sided concrete stockpile retaining walls leaving the front open for wheel-loader access!
    h.box(0, 1.65, -d * 0.48, w, 3.4, 0.85, P.concreteDark);
    for (const sgn of [-1, 1]) {
      h.box(sgn * w * 0.48, 1.65, 0, 0.85, 3.4, d * 0.94, P.concreteDark);
      h.box(sgn * w * 0.48, 3.45, 0, 1.05, 0.24, d * 0.96, P.hazardYellow);
    }
  }

  // 4. Heavy concrete pier footings & crushed-ballast collars anchoring `s2bViaductClimb` spans to finished ground
  const s2b = route.edgeById('s2bViaductClimb');
  if (s2b) {
    const pStep = low ? 52 : 34;
    for (let u = 36; u <= s2b.length - 40; u += pStep) {
      const f = edgeFrame(s2b, u, 0.56, 0.56);
      if (!isClearOfRouteEnvelope(route, f.x, 1.0, f.z, 3.5, 4.0)) continue;
      h.at(f.x, f.z, headingOf(f.tx, f.tz));
      // Broad stepped concrete footing & dark shadow skirt grounding every viaduct pier into the ballast bed
      h.box(0, 0.52, 0, 11.2, 1.2, 5.2, P.concreteDark);
      h.box(0, 1.25, 0, 8.6, 0.48, 3.8, P.concreteMid);
    }
  }
  void batches;
}

/**
 * Scene 2: Slag Crossing (`conveyorJump`) — cooling basalt crust islands & bright molten seams in the
 * channel below and beyond the jump, steel conveyor trestle piers with hot orange-lit undersides visible
 * on approach, and cooler ash-steel framing on the landing zone.
 */
export function emitSlagCrossingDetails(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const jump = route.edgeById('conveyorJump');
  if (!jump) return;

  // 1. Dark cooling basalt crust plates & bright incandescent slag seams across the glowing Slag Canal (`y = 0.52 m`)
  const crustPlates: readonly [number, number, number, number, number][] = [
    [-142, -32, 16, 10, 0.55],
    [-166, -54, 18, 12, -0.42],
    [-188, -36, 14, 9, 0.85],
    [-158, -14, 15, 8, -0.25],
    [-198, -62, 17, 11, 0.32],
    [-176, -74, 14, 9, -0.68],
  ];
  for (let i = 0; i < crustPlates.length; i++) {
    const [cx, cz, w, d, yaw] = crustPlates[i];
    h.at(cx, cz, yaw);
    h.box(0, 0.58, 0, w, 0.42, d, P.refractoryDark);
    if (!low) {
      h.box(w * 0.14, 0.82, -d * 0.1, w * 0.52, 0.24, d * 0.58, P.basaltShadow);
    }
    // Bright yellow-orange glowing molten seam fissure right alongside each cooling crust slab
    batches.glow.push({
      x: cx + Math.cos(yaw) * (w * 0.48),
      y: 0.56,
      z: cz - Math.sin(yaw) * (w * 0.48),
      yaw,
      sx: 0.85,
      sy: 0.12,
      sz: d * 0.92,
      color: glow(i % 2 === 0 ? P.moltenWhite : P.moltenOrange, 2.05),
    });
  }

  // 2. Heavy steel bridge-underframe & trestle piers rising out of the Slag Canal with hot orange-lit undersides
  for (const u of low ? [108, 162, 212] : [96, 128, 158, 188, 218]) {
    const f = edgeFrame(jump, u, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const halfSpan = Math.max(f.leftOuter, f.rightOuter) + 1.8;
    const isOverSlag = u >= 112 && u <= 198;
    h.at(f.x, f.z, yaw);

    // Underside bridge cross-girder painted with warm furnace bounce over the slag, cool steel on landing!
    h.box(0, f.y - 1.15, 0, halfSpan * 2 + 1.2, 1.05, 1.8, isOverSlag ? P.furnaceBounce : P.steelMid);
    for (const side of [-1, 1]) {
      const px = side * (halfSpan + 0.8);
      const legH = Math.max(2.0, f.y - 0.8);
      h.box(px, legH * 0.5, 0, 1.35, legH, 1.6, isOverSlag ? P.rustDark : P.steelDark);
      h.box(px, 0.85, 0, 2.4, 1.7, 2.6, P.concreteDark);
      if (!low && isOverSlag) {
        // Diagonal under-deck steel struts catching molten bounce
        h.beam([px, legH * 0.45, 0], [side * (halfSpan * 0.4), f.y - 1.4, 0], 0.36, P.furnaceBounce);
      }
    }
    if (isOverSlag) {
      // Glowing reflection strip strictly on the under-girder facing downward (visible on approach!)
      batches.glow.push({
        x: f.x,
        y: f.y - 1.72,
        z: f.z,
        yaw,
        sx: halfSpan * 1.6,
        sy: 0.14,
        sz: 0.72,
        color: glow(P.moltenOrange, 1.25),
      });
    }
  }

  // 3. Elevated Slag Discharge Launder chute pouring glowing slag into the East end of the canal (`-128, -42`)
  h.at(-124, -44, -0.72);
  h.box(0, 3.6, 0, 4.2, 7.2, 4.2, P.concreteDark);
  h.beam([0, 6.8, 0], [0, 3.2, 12.0], 1.2, P.steelDark, 2.4);
  batches.glow.push(
    { x: -131.5, y: 2.2, z: -36.8, yaw: -0.72, sx: 0.75, sy: 3.1, sz: 0.75, color: glow(P.moltenWhite, 2.25) },
    { x: -131.5, y: 0.65, z: -36.8, yaw: -0.72, sx: 4.4, sy: 0.2, sz: 4.4, color: glow(P.moltenOrange, 2.0) },
  );

  // 4. Split-Island Slag-Pot Rail Cooling Siding between `conveyorJump` & `slagTunnel` (`(-214, -84)`)
  //    Gives the split island a purposeful heavy-industrial role (slag cooling & pot transfer yard)!
  if (isClearOfAllEdges(route, -238, -56, 9.0)) {
    h.at(-238, -56, -0.58);
    h.box(0, 0.14, 0, 14.0, 0.28, 34.0, P.ballastDark);
    for (const rx of [-1.2, 1.2]) h.box(rx, 0.30, 0, 0.18, 0.16, 30.0, P.galvSteel);
    // Two massive cast-iron molten slag-pot railcars parked on the split cooling siding
    for (const pz of [-7.5, 6.5]) {
      h.box(0, 0.85, pz, 3.4, 0.85, 8.2, P.steelDark);
      h.cylinder(0, 2.45, pz, 3.1, 2.8, P.refractoryDark);
      h.cylinder(0, 3.85, pz, 3.3, 0.36, P.furnaceBounce);
      batches.glow.push({
        x: -238 + Math.sin(-0.58) * pz, y: 4.05, z: -56 + Math.cos(-0.58) * pz,
        yaw: -0.58, sx: 2.3, sy: 0.18, sz: 2.3, color: glow(P.moltenOrange, 1.55),
      });
    }
  }
}

/**
 * Scene 3a: Giant Hydraulic Face-Shovel Mining Excavator staged in a believable loading position
 * right beside an awaiting 180-ton mining haul truck on the `-8.45 m` open-pit quarry floor.
 */
export function emitHeroFaceShovelExcavator(
  h: Harbour,
  batches: CityBatches,
  x: number,
  z: number,
  yaw: number,
  pitY: number,
  low: boolean,
): void {
  h.at(x, z, yaw, pitY);

  // Heavy twin crawler track frames & crushed-rock pad
  h.box(0, 0.24, 0, 14.5, 0.48, 13.5, P.basaltShadow);
  for (const sx of [-3.4, 3.4]) {
    h.box(sx, 1.35, 0, 2.2, 2.4, 11.4, P.steelDark);
    h.horizontalTank(sx, 1.35, 5.4, 2.2, 2.2, P.steelMid, Math.PI * 0.5);
    h.horizontalTank(sx, 1.35, -5.4, 2.2, 2.2, P.steelMid, Math.PI * 0.5);
  }
  h.box(0, 1.65, 0, 6.2, 1.3, 6.8, P.steelMid);
  // Revolving slew ring & colossal yellow-and-blackened-steel machinery house
  h.cylinder(0, 3.0, 0, 6.2, 1.4, P.steelDark);
  h.box(0, 5.4, -1.6, 8.2, 3.8, 10.6, P.hazardYellow);
  h.box(0, 5.2, -6.9, 8.4, 3.2, 1.8, P.steelDark); // rear cast-iron counterweight slab
  h.box(0, 7.55, -2.4, 8.5, 0.52, 9.2, P.steelMid);
  // Elevated panoramic ROPS operator cab perched on the right shoulder (`+X, +Z`)
  h.box(3.4, 7.6, 2.6, 2.6, 3.0, 3.6, P.steelDark);
  h.box(3.4, 7.8, 2.9, 2.72, 1.75, 2.8, P.smokedGlass);
  // Twin vertical diesel exhaust stacks & radiator louver hood
  for (const sx of [-2.4, -1.1]) h.cylinder(sx, 8.8, -4.6, 0.46, 2.8, P.steelDark);

  // Articulated Hydraulic Face-Shovel Boom + Stick Arm + Giant Toothed Loading Bucket (poised over the haul truck!)
  h.beam([-0.4, 5.2, 2.8], [-0.4, 13.8, 10.6], 1.65, P.hazardYellow, 1.85);
  // Dual hydraulic lift rams bracing the main boom
  if (!low) {
    for (const sx of [-1.45, 0.65]) {
      h.beam([sx, 4.4, 4.4], [sx, 10.2, 8.2], 0.42, P.galvSteel, 0.42);
    }
  }
  // Stick arm extending forward & downward toward the awaiting haul truck bed
  h.beam([-0.4, 13.8, 10.6], [-0.4, 8.2, 16.2], 1.25, P.craneOrange, 1.35);
  h.beam([-0.4, 14.4, 9.8], [-0.4, 11.4, 13.8], 0.36, P.galvSteel, 0.36); // crowd cylinder
  // Colossal heavy-plate front-loading shovel bucket with manganese digging teeth & heaped basalt rock!
  h.box(-0.4, 6.8, 17.4, 4.6, 3.2, 3.6, P.steelDark);
  h.box(-0.4, 5.4, 18.8, 4.8, 0.48, 1.4, P.steelLight); // cutting lip
  h.box(-0.4, 8.5, 17.2, 3.8, 1.2, 2.8, P.oreOchre); // heaped basalt ore inside bucket
  if (!low) {
    for (let t = -1.8; t <= 1.81; t += 0.9) {
      h.box(-0.4 + t, 5.4, 19.65, 0.32, 0.42, 0.85, P.galvSteel);
    }
  }

  // Work floodlights mounted on the boom illuminating the loading zone + roof warning beacon
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  batches.glow.push(
    { x: x + sy * 10.2, y: pitY + 13.4, z: z + cy * 10.2, yaw, sx: 2.2, sy: 0.48, sz: 0.48, color: glow(P.sodiumWarm, 1.9) },
    { x: x - sy * 3.8, y: pitY + 8.3, z: z - cy * 3.8, yaw, sx: 0.55, sy: 0.45, sz: 0.55, color: glow(P.beaconRed, 2.1) },
  );
}

/**
 * Scene 3b: Close fractured basalt crags tightly framing `s5PitHairpin` (contrasting with distant rim
 * machinery) and receding overhead industrial pipe runs + glowing stack beacons leading up `s6PitExitReturn`
 * back into the Furnace Hall.
 */
export function emitPitHairpinCragsAndReturnPipes(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  // 1. Close fractured dark basalt rock formations & blasted drill ledges hugging the outside of `s5PitHairpin`
  const s5 = route.edgeById('s5PitHairpin');
  if (s5) {
    const step = low ? 22 : 13;
    for (let u = 14; u <= s5.length - 12; u += step) {
      const f = edgeFrame(s5, u, 0.56, 0.56);
      // Outside of left-hand hairpin is side = +1 (rightOuter)
      const lat = f.rightOuter + 4.8 + kazanHash(u, 7) * 1.8;
      const rx = f.x + f.rx * lat;
      const rz = f.z + f.rz * lat;
      if (!isClearOfRouteEnvelope(route, rx, f.y + 2.0, rz, 2.8, 9.0)) continue;
      const yaw = headingOf(f.tx, f.tz) + (kazanHash(u, 19) - 0.5) * 0.5;
      const ch = 6.2 + kazanHash(u, 29) * 5.4;
      h.at(rx, rz, yaw, f.y);
      // Angular fractured volcanic basalt columns & stepped blast ledge
      h.box(0, ch * 0.42 - 1.0, 0, 5.8, ch + 2.0, 8.6, P.basaltShadow);
      h.box(-1.1, ch * 0.78, 1.4, 3.8, ch * 0.52, 4.8, P.ashBasalt);
      h.box(1.3, ch * 0.55, -1.8, 3.4, ch * 0.48, 4.2, P.basaltMid);
      if (!low) {
        h.box(-2.4, 1.1, 0, 1.8, 2.2, 6.2, P.basaltFace); // fallen talus boulders at toe
      }
    }
  }

  // 2. Receding elevated pipeline corridor & tall stack beacons along `s6PitExitReturn` pulling the eye back to the Hall
  const s6 = route.edgeById('s6PitExitReturn');
  if (s6) {
    const step = low ? 48 : 30;
    let prevLeft: [number, number, number] | null = null;
    for (let u = 60; u <= s6.length - 36; u += step) {
      const f = edgeFrame(s6, u, 0.56, 0.56);
      const lat = f.leftOuter + 4.4;
      const px = f.x - f.rx * lat;
      const pz = f.z - f.rz * lat;
      if (!isClearOfRouteEnvelope(route, px, f.y + 4.5, pz, 1.8, 9.0)) {
        prevLeft = null;
        continue;
      }
      const py = f.y + 7.2;
      const yaw = headingOf(f.tx, f.tz);
      h.at(px, pz, yaw, f.y);
      // Tall blackened-steel pipe bent stanchion with grounded concrete pedestal & drainage cable trench
      h.box(0, 0.45, 0, 2.2, 1.1, 2.2, P.concreteDark);
      h.box(0, 3.6, 0, 0.62, 8.2, 0.62, P.steelDark);
      h.box(0, 7.1, 0, 2.6, 0.38, 0.65, P.rustSteel);
      h.box(1.6, 0.12, 0, 0.95, 0.24, step * 0.95, P.concreteMid); // concrete industrial cable/drain trough along S6!
      if (prevLeft) {
        h.at(0, 0, 0);
        h.beam(prevLeft, [px, py, pz], 0.96, P.rustSteel, 0.96);
        h.beam([prevLeft[0], prevLeft[1] - 1.25, prevLeft[2]], [px, py - 1.25, pz], 0.68, P.steelLight, 0.68);
      }
      prevLeft = [px, py, pz];

      // Every 3rd bent, add a slender industrial vent stack with a pulsing red aviation beacon pointing back toward the Hall!
      if (Math.floor(u / step) % 3 === 0 && isClearOfAllEdges(route, px - f.rx * 5.0, pz - f.rz * 5.0, 4.0)) {
        const sx = px - f.rx * 5.2;
        const sz = pz - f.rz * 5.2;
        const stackH = 24.0 + (u % 7) * 1.4;
        h.at(sx, sz, yaw, f.y);
        h.cylinder(0, stackH * 0.5, 0, 2.2, stackH, P.steelDark);
        h.cylinder(0, stackH - 2.4, 0, 2.38, 1.8, P.craneOrange);
        batches.glow.push({
          x: sx, y: f.y + stackH + 0.85, z: sz, yaw, sx: 0.9, sy: 0.85, sz: 0.9,
          color: glow(P.beaconRed, RENDER.neonBrightness * 1.55),
        });
      }
    }
  }
}
