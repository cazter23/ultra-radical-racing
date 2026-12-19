import type { Harbour } from '../harbourArt';
import type { NetworkRoute } from '../../track/NetworkRoute';
import { isClearOfAllEdges, minatoWaterClearance, MINATO_PALETTE as P } from './minatoCommon';

// Local +X faces the loading apron. Northlights break up the long skyline from elevated roads.
function freightHall(h: Harbour, bays: number, band: number, low: boolean): void {
  const length = bays * 8;
  h.box(0, 4.3, 0, 14, 9, length, P.galvanized);
  h.box(0, 0.4, 0, 14.6, 1.2, length + 0.5, P.concreteDark);
  h.box(0, 8.2, 0, 14.35, 0.85, length + 0.48, band);
  h.box(0, 8.9, 0, 14.86, 0.32, length + 0.76, P.steelDark);
  for (const s of [-1, 1]) {
    h.box(0, 5.5, s * (length / 2 + 0.04), 12.5, 3, 0.22, P.glassDark);
    for (let i = -6; i <= 6; i += 2) h.box(i, 5.5, s * (length / 2 + 0.2), 0.14, 3.4, 0.16, P.steelLight);
    h.box(0, 3.9, s * (length / 2 + 0.24), 13.6, 0.28, 0.55, P.concreteLight);
  }
  for (let i = 0; i < bays; i++) {
    const z = (i + 0.5) * 8 - length / 2;
    h.beam([-6.94, 9, z], [5.8, 11.82, z], 0.34, P.steelMid, 7.94);
    h.box(5.66, 10.35, z, 0.24, 2.66, 7.84, P.vtsGlass);
    for (const end of [-1, 1]) h.box(5.66, 10.35, z + end * 3.88, 0.34, 2.61, 0.16, P.steelLight);
    h.box(7.2, 4.52, z - 3.8, 0.64, 9, 0.6, P.concreteLight);
    h.box(7.12, 3.3, z, 0.36, 5.2, 6.48, P.steelDark);
    h.panel(7.34, 3.32, z, 5.76, 4.72, 'SHUTTER_PORT', 0xffffff, Math.PI / 2);
    h.box(8.26, 6.23, z, 2.9, 0.25, 7.4, P.steelMid);
    h.box(9.68, 6.23, z, 0.18, 0.41, 7.44, band);
    h.box(7.84, 0.35, z, 2, 1, 7.9, P.concreteMid);
    for (const s of [-1, 1]) {
      h.box(8.89, 0.53, z + s * 2.35, 0.34, 0.7, 0.58, P.steelDark);
      if (!low) {
        h.beam([7.1, 7.73, z + s * 3], [9.52, 6.34, z + s * 3], 0.12, P.steelDark);
        h.cylinder(9.7, 0.58, z + s * 3.1, 0.2, 1.6, P.safetyYellow);
      }
    }
  }
}

function inspectionIsland(h: Harbour, low: boolean): void {
  h.box(0, 0.08, 0, 4.8, 0.52, 15, P.concreteMid);
  h.box(0, 1.4, 0, 3.2, 2.4, 5.4, P.concreteBright);
  h.box(0, 2.22, 0, 3.28, 1.51, 5.48, P.vtsGlass);
  h.box(0, 3.17, 0, 4.52, 0.41, 6.52, P.cargoCobalt);
  for (const s of [-1, 1]) {
    for (const j of [-2.7, 0, 2.7]) h.box(s * 1.62, 2.24, j, 0.14, 1.72, 0.16, P.steelDark);
    h.box(0, 0.84, s * 6.25, 3.7, 1.05, 0.76, P.safetyYellow);
    for (const x of [-1, 0, 1]) h.box(x, 0.84, s * 6.25, 0.43, 1.08, 0.8, P.steelDark);
  }
  if (low) return;
  h.cylinder(0, 4.92, 3.92, 0.23, 9.6, P.steelMid);
  h.box(0, 9.46, 3.92, 3.52, 0.35, 0.57, P.steelDark);
  for (const s of [-1, 1]) h.box(s * 1.35, 9.28, 3.92, 0.7, 0.26, 0.66, P.shipWhite);
}

export function emitMinatoLogistics(h: Harbour, route: NetworkRoute, low: boolean): void {
  // Service compounds on dry land within the generic building exclusion zones.
  for (const [x, z, yaw, bays, band] of [
    [-36, -203, 0, 5, P.craneOrange],
    [46, -236, 0, 3, P.cargoTeal], [33, 72, 0, 4, P.cargoCobalt],
    [-192, 351, Math.PI / 2, 4, P.cargoRust], [228, 319, Math.PI, 4, P.cargoTeal],
    [145, 311, -Math.PI / 2, 5, P.cargoCobalt], [92, 302, -Math.PI / 2, 4, P.craneOrange],
    [277, 323, 0, 3, P.cargoCobalt],
  ]) {
    const radius = Math.hypot(10, bays * 4 + 1);
    if (!isClearOfAllEdges(route, x, z, radius) || minatoWaterClearance(route, x, z) < radius) continue;
    h.at(x, z, yaw);
    freightHall(h, bays, band, low);
  }
  for (const [x, z] of [[15, -36], [-15, -76], [15, -103], [-15, -196], [18, 174], [252, 305]]) {
    if (!isClearOfAllEdges(route, x, z, 6) || minatoWaterClearance(route, x, z) < 8) continue;
    h.at(x, z);
    inspectionIsland(h, low);
  }

  // Slim refrigerated trailers fit between the customs lanes and the flyover supports.
  for (const [x, z] of [[21, -43], [20, -65], [-23, -78], [15, -219], [92, 86], [85, 114], [53, 169]]) {
    if (!isClearOfAllEdges(route, x, z, 4) || minatoWaterClearance(route, x, z) < 9) continue;
    h.at(x, z);
    h.box(0, 2.56, 0, 2.65, 2.92, 12, P.shipWhite);
    h.box(0, 1.02, 0, 2.44, 0.36, 12.2, P.steelDark);
    h.box(0, 1.58, 0, 2.71, 0.46, 12.08, z % 2 ? P.cargoCobalt : P.cargoTeal);
    for (const sign of [-1, 1]) {
      h.box(sign * 0.86, 0.43, -4.3, 0.16, 1.24, 0.24, P.steelMid);
      h.box(sign * 0.7, 2.6, 6.09, 0.1, 2.76, 0.13, P.steelMid);
      for (const axle of [3.5, 4.7]) {
        const x0 = sign * 1.03;
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 4;
          h.beam([x0, 0.43 - 0.39 * Math.cos(a), axle - 0.39 * Math.sin(a)],
            [x0, 0.43 + 0.39 * Math.cos(a), axle + 0.39 * Math.sin(a)], 0.4, 0x202329, 0.4);
        }
        h.box(sign * 1.24, 0.43, axle, 0.08, 0.35, 0.35, P.steelLight);
      }
    }
  }

  // A second, stationary freight consist beyond the moving locomotive.
  h.at(113, 0);
  h.box(0, 0.02, 0, 5.2, 0.42, 256, P.railBallast);
  for (const s of [-1, 1]) h.box(s * 0.93, 0.38, 0, 0.15, 0.18, 256, P.steelLight);
  if (!low) for (let z = -127; z < 128; z += 1.7) h.box(0, 0.26, z, 3.2, 0.14, 0.26, P.timberDark);
  for (let i = 0; i < 9; i++) {
    const z = -108 + i * 18;
    h.box(0, 1.46, z, 3.3, 0.42, 17.8, P.steelDark);
    for (const end of [-6, 6]) {
      h.box(0, 0.93, z + end, 2.84, 0.94, 3.12, P.railBallast);
      h.box(0, 1.87, z + end, 3, 0.46, 0.24, P.safetyYellow);
    }
    if (i % 4 === 1) continue;
    h.box(0, 3.02, z, 2.58, 2.7, 12, i % 3 ? P.cargoRust : P.cargoTeal);
    h.panel(-1.32, 3.02, z, 11.9, 2.61, i % 3 ? 'CARGO_RUST' : 'CARGO_TEAL', 0xffffff, -Math.PI / 2);
  }
}
