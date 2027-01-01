import type { NetworkRoute } from '../../track/NetworkRoute';
import { edgeFrame } from '../cityPlanning';
import { rectPoints, TAKEN, type Occupancy } from '../cityGrid';
import type { CityBatches } from '../cityKit';
import { glow } from '../glow';
import type { Harbour } from '../harbourArt';
import { headingOf, isClearOfRoadEnvelope, MINATO_PALETTE as P, minatoWaterClearance } from './minatoCommon';

const LOADING_COURTS = [
  ['s6aTerminalHairpin', 25, -1, 3, 3.6],
  ['s6aTerminalHairpin', 62, -1, 2, 3.3],
  ['s6aTerminalHairpin', 99, -1, 3, 3.6],
  ['s0CustomsStraight', 77, 1, 3, 2.8],
  ['s0CustomsStraight', 110, 1, 2, 2.8],
  ['s6bCausewaySprint', 78, -1, 2, 3.8],
  ['s6bCausewaySprint', 155, -1, 2, 3.8],
] as const;

function visitLoadingCourts(
  route: NetworkRoute,
  visit: (court: { x: number; z: number; tx: number; tz: number; side: -1 | 1; count: number; span: number; number: number }) => void,
): void {
  for (const [index, [id, u, side, count, offset]] of LOADING_COURTS.entries()) {
    const edge = route.edgeById(id);
    if (!edge || u > edge.length - 12) continue;
    const f = edgeFrame(edge, u, 0.56, 0.56);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + offset + 7);
    const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    const span = count * 4.1 + 1.2;
    const clear = [-7, 0, 7].every(across => [-span / 2, 0, span / 2].every(along => {
      const px = x + f.rx * across + f.tx * along, pz = z + f.rz * across + f.tz * along;
      return minatoWaterClearance(route, px, pz) > 0.6
        && isClearOfRoadEnvelope(route, px, pz, -0.2, 5.4, 0.9, 7.8);
    }));
    if (clear) visit({ x, z, tx: f.tx, tz: f.tz, side, count, span, number: index + 1 });
  }
}

export function reserveMinatoLoadingCourts(route: NetworkRoute, grid: Occupancy): void {
  visitLoadingCourts(route, ({ x, z, tx, tz, span }) => {
    rectPoints(x, z, tx, tz, span / 2 + 1.5, 8.5, (px, pz) => grid.mark(px, pz, TAKEN, true));
  });
}

/** Blue numbered enamel plate, drawn into the structure batch. */
export function minatoBayNumber(h: Harbour, x: number, y: number, z: number, number: number, face: -1 | 1): void {
  const segments = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgcde', 'abc', 'abcdefg', 'abfgcd'];
  h.box(x, y, z, 0.10, 0.96, 1.56, P.cargoCobalt);
  for (const [digit, along] of [[0, -0.33], [number, 0.33]] as const) {
    const dz = z - face * along;
    for (const segment of segments[digit]) {
      const horizontal = segment === 'a' || segment === 'g' || segment === 'd';
      const dy = segment === 'a' ? 0.33 : segment === 'd' ? -0.33 : segment === 'g' ? 0 : 'bf'.includes(segment) ? 0.17 : -0.17;
      const dx = horizontal ? 0 : 'bc'.includes(segment) ? 0.19 : -0.19;
      h.box(x + face * 0.06, y + dy, dz - face * dx, 0.025, horizontal ? 0.065 : 0.29, horizontal ? 0.35 : 0.065, P.shipWhite);
    }
  }
}

function meshFence(h: Harbour, x: number, center: number, width: number, low: boolean): void {
  const a = center - width / 2, b = center + width / 2;
  for (const y of [0.28, 1.65]) h.box(x, y, center, 0.095, 0.095, width, P.galvanized);
  for (const z of [a, b]) {
    h.box(x, 0.13, z, 0.40, 0.26, 0.42, P.concreteDark);
    h.box(x, 0.94, z, 0.13, 1.88, 0.13, P.steelDark);
  }
  const wires = low ? 4 : 8;
  for (let i = 0; i <= wires; i++) {
    const z = a + (i / wires) * width;
    const reach = 1.34;
    for (const dir of [-1, 1]) {
      const end = Math.max(a, Math.min(b, z + dir * reach));
      if (end === z) continue;
      h.beam([x, 0.31, z], [x, 0.31 + Math.abs(end - z), end], 0.032, P.steelLight);
    }
  }
}

function trailer(h: Harbour, z: number, side: -1 | 1, loaded: boolean, colour: number): void {
  h.box(0, 1.22, z, 11.8, 0.27, 2.46, colour);
  h.box(side * 3.25, 0.72, z, 2.35, 0.38, 2.28, P.steelDark);
  for (const tire of [-1, 1]) {
    for (const x of [2.68, 3.92]) h.horizontalTank(side * x, 0.61, z + tire * 1.02, 1.07, 0.45, 0x22272b, Math.PI * 0.5);
    h.box(-side * 3.65, 0.64, z + tire * 0.84, 0.23, 1.12, 0.18, P.steelDark);
    h.box(-side * 3.65, 0.16, z + tire * 0.84, 0.48, 0.09, 0.38, P.steelMid);
  }
  if (loaded) {
    h.box(0, 2.66, z, 11.6, 2.6, 2.43, colour);
    // Door seam, locking bars and sill on the end seen from the track.
    for (const dz of [-1.16, 0, 1.16]) h.box(side * 5.83, 2.66, z + dz, 0.09, 2.59, 0.08, P.steelDark);
    for (const dz of [-0.67, 0.67]) h.box(side * 5.87, 2.66, z + dz, 0.09, 2.45, 0.07, P.galvanized);
    for (const y of [1.43, 3.90]) h.box(side * 5.86, y, z, 0.13, 0.11, 2.45, P.steelDark);
  } else {
    for (const x of [-5, -1.7, 1.7, 5]) h.box(x, 1.4, z, 0.27, 0.13, 2.25, P.galvanized);
  }
}

export function emitMinatoLoadingCourts(h: Harbour, b: CityBatches, route: NetworkRoute, low: boolean): void {
  visitLoadingCourts(route, ({ x, z, tx, tz, side, count, span, number }) => {
    const yaw = headingOf(tx, tz);
    h.at(x, z, yaw);
    h.box(0, -0.01, 0, 14, 0.28, span, P.apronGrey);
    h.box(side * 5.9, 0.15, 0, 0.34, 0.14, span - 0.5, P.safetyYellow);
    const fenceX = side * 6.77;
    meshFence(h, fenceX, -span / 2 + 1.3, 2.4, low);
    meshFence(h, fenceX, span / 2 - 1.3, 2.4, low);
    for (let k = 0; k <= count; k++) {
      const bayEdge = (k - count / 2) * 4.1;
      h.box(0, 0.148, bayEdge, 11.6, 0.028, 0.13, P.shipWhite);
      if (k === count) break;
      const bay = bayEdge + 2.05;
      for (const s of [-1, 1]) h.box(-side * 5.65, 0.25, bay + s * 0.92, 0.55, 0.22, 0.54, P.concreteDark);
      if (k === 0 || (count === 3 && k === 2)) trailer(h, bay, side, k > 0, [P.cargoTeal, P.cargoOchre, P.cargoCobalt][number % 3]);
    }
    const end = span / 2 - 1.3;
    h.box(fenceX, 1.97, end, 0.16, 3.94, 0.16, P.steelMid);
    minatoBayNumber(h, fenceX + side * 0.14, 2.32, end, number, side);
    if (number === 1) {
      h.box(fenceX + side * 0.15, 1.46, end, 0.15, 0.58, 2.4, P.steelDark);
      h.panel(fenceX + side * 0.24, 1.46, end, 2.32, 0.52, 'TERMINAL_06', 0xffffff, side * Math.PI / 2);
    }
    h.box(fenceX - side * 0.25, 3.97, end, 0.78, 0.28, 0.49, P.steelDark);
    b.glow.push({
      x: x + side * tz * (6.77 - 0.25) + tx * end, z: z - side * tx * (6.77 - 0.25) + tz * end,
      y: 3.79, yaw, sx: 0.61, sy: 0.09, sz: 0.36, color: glow(0xe9f4ff, 1.45),
    });
  });
}

export function emitDrydockAccess(h: Harbour, route: NetworkRoute): void {
  const edge = route.edgeById('s4bDrydockChicane');
  if (!edge) return;
  for (const u of [27, 58, 88, 117]) {
    const f = edgeFrame(edge, u, 0.56, 0.56);
    const offset = f.leftOuter + 5.2;
    const x = f.x - f.rx * offset, z = f.z - f.rz * offset;
    if (![-2.7, 2.7].every(a => [-8, 8].every(b => {
      const px = x + f.rx * a + f.tx * b, pz = z + f.rz * a + f.tz * b;
      return minatoWaterClearance(route, px, pz) > 1 && isClearOfRoadEnvelope(route, px, pz, -0.2, 3.2, 0.95);
    }))) continue;
    h.at(x, z, headingOf(f.tx, f.tz));
    h.box(0, 0.08, 0, 5.2, 0.38, 15.6, P.apronGrey);
    // The road-facing shoulder steps up toward the ship. Open joints align
    // with the service stairs and leave the hull ribs visible through the rail.
    h.box(0, 0.45, 2.1, 3.8, 0.90, 10.6, P.concreteDark);
    h.box(0.63, 0.89, 1.95, 2.36, 1.12, 10.7, P.concreteMid);
    h.box(1.12, 1.5, 2.16, 1.62, 0.27, 10.6, P.concreteLight);
    for (let k = 0; k < 5; k++) {
      const height = (k + 1) * 0.27;
      h.box(0.62, 0.24 + height / 2, -6.47 + k * 0.64, 2.36, height, 0.65, P.concreteMid);
    }
    h.box(0.3, 2.5, 2.16, 0.11, 0.12, 10.6, P.safetyYellow);
    h.beam([0.3, 1.2, -6.65], [0.3, 2.5, -3.14], 0.09, P.safetyYellow);
    for (const zPost of [-6.64, -3.14, 0, 3.7, 7.4]) {
      const bottom = zPost < -4 ? 0.23 : 1.62;
      h.box(0.3, bottom + 0.44, zPost, 0.13, 0.9, 0.13, P.steelMid);
    }
  }
}
