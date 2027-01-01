import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { cityAccent } from '../buildingMaterials';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';

type Side = -1 | 1;
type Point = [number, number, number];
const GRANITE = 0x657b82;
const COPING = 0xa8b8b9;
const TEAK = 0xc78f66;
const PEARL = 0xd6e1de;
const CYAN = 0x54eaf2;
const GREENS = [0x427960, 0x609b71, 0x82a86c];

function plantedSeat(h: Harbour, length: number, sidewalk: Side, low: boolean): void {
  h.box(0, 0.30, 0, 1.13, 0.66, length, GRANITE);
  h.box(0, 0.63, 0, 1.23, 0.12, length + 0.08, COPING);
  h.box(0, 0.685, 0, 0.95, 0.04, length - 0.19, 0x303b36);
  h.box(sidewalk * 0.63, 0.51, 0, 0.47, 0.12, length * 0.78, TEAK);
  if (!low) {
    for (const d of [-0.12, 0.035, 0.18]) {
      h.box(sidewalk * (0.63 + d), 0.57, 0, 0.018, 0.012, length * 0.77, GRANITE);
    }
  }
  const count = Math.ceil(length / 1.65);
  for (let i = 0; i < count; i++) {
    const z = ((i + 0.5) / count - 0.5) * (length - 0.08);
    clippedHedge(h, z, length / count, 0.96 + 0.088 * ((i * 2 + count) % 3));
  }
}

function clippedHedge(h: Harbour, z: number, span: number, height: number): void {
  const point = (i: number, y: number, scale: number): Point => {
    const a = Math.PI * (i + 0.5) / 4;
    return [0.48 * Math.cos(a) * scale, y, z + span * 0.60 * Math.sin(a) * scale];
  };
  const top = Array.from({ length: 8 }, (_, i) => point(i, height, 0.77));
  for (let i = 0; i < 8; i++) {
    const a = point(i, 0.68, 1.0);
    const b = point(i + 1, 0.68, 1.0);
    h.quad(a, top[i], top[(i + 1) % 8], b, GREENS[i % 2]);
  }
  for (const i of [2, 4, 6]) h.quad(top[i], top[i - 1], top[i - 2], top[7], GREENS[2]);
}

function atEdge(h: Harbour, edge: CompiledEdge, u: number, side: Side, extra: number) {
  const f = edgeFrame(edge, u, 0, 0);
  const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
  h.at(f.x + f.rx * lat, f.z + f.rz * lat, Math.atan2(f.tx, f.tz), f.y);
}

function paving(h: Harbour, edge: CompiledEdge, side: Side, start: number, end: number, width: number): void {
  h.at(0, 0);
  const p = (u: number, extra: number): Point => {
    const f = edgeFrame(edge, u, 0, 0);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + extra);
    return [f.x + f.rx * lat, f.y + 0.118, f.z + f.rz * lat];
  };
  const patch = (u0: number, u1: number, d0: number, d1: number, color: number) => {
    const corners = [p(u0, d0), p(u0, d1), p(u1, d1), p(u1, d0)] as const;
    if (side === 1) h.quad(...corners, color);
    else h.quad(corners[3], corners[2], corners[1], corners[0], color);
  };
  const count = Math.ceil((end - start) / 3.2);
  for (let i = 0; i < count; i++) {
    const u0 = start + (end - start) * i / count;
    const u1 = start + (end - start) * (i + 1) / count;
    patch(u0, u1, 0.79, 1.06, 0x435962);
    patch(u0, u1, 1.06, 1.29, 0xb8a076);
    patch(u0, u1 - 0.045, 1.29, width, i % 3 ? 0x98a8a6 : 0xadb9b7);
    patch(u1 - 0.045, u1, 1.29, width, GRANITE);
  }
}

function stationForecourt(h: Harbour, route: NetworkRoute, low: boolean): void {
  const station = route.edgeById('stationSouth')!;
  const area = route.definition.stationArea!;
  // The Naru entrance faces +X. Keep the axis of each door and the taxi queue open.
  for (const [z, length] of [[area.hall[1] - 14, 4.7], [area.hall[1] + 22, 3.1], [area.terminal[1] + 14, 3.5]] as const) {
    h.at(416.9, z);
    plantedSeat(h, length, -1, low);
  }
  for (const [z, paint] of [[area.hall[1] - 20.5, 0xe36b44], [area.hall[1] - 23.8, 0xdaab65],
    [area.terminal[1] - 17, 0x218a91]] as const) {
    h.at(416.6, z, 0, 0.15);
    h.cylinder(0, 1.23, 0, 0.074, 2.46, PEARL);
    h.cone(0, 2.44, 0, 2.76, 0.51, paint);
    h.cylinder(0, 2.21, 0, 2.68, 0.08, 0xf0e0bf);
    h.box(-0.43, 0.69, 0.13, 0.69, 0.10, 1.05, TEAK);
    for (const dz of [-0.39, 0.58]) h.box(-0.43, 0.33, dz, 0.075, 0.66, 0.07, GRANITE);
  }
  h.at(416.5, area.hall[1] + 14);
  for (const z of [-1.3, -0.4, 0.5, 1.4]) {
    h.box(0, 0.46, z, 0.07, 0.9, 0.10, PEARL);
    h.box(-0.57, 0.46, z, 0.07, 0.9, 0.10, PEARL);
    h.box(-0.285, 0.9, z, 0.63, 0.065, 0.10, PEARL);
  }
  paving(h, station, -1, 81, 173, 2.5);
}

function shadeCanopy(h: Harbour, batches: CityBatches, x: number, z: number, yaw: number, span: number): void {
  h.at(x, z, yaw, 0.12);
  h.box(0, 0.09, 0, 0.54, 0.21, 0.54, GRANITE);
  h.beam([0, 0.12, 0], [0.64, 2.78, 0], 0.15, PEARL);
  h.beam([0.08, 1.55, 0], [1.51, 3.3, 0], 0.092, GRANITE);
  const ribs = 5;
  const crown: Point = [0.62, 2.78, 0];
  const tip = (i: number): Point => {
    const angle = (i / ribs - 0.5) * 2.02;
    return [0.6 + Math.cos(angle) * 2.7, 3.17 + Math.cos(angle) * 0.48, Math.sin(angle) * span];
  };
  for (let i = 0; i < ribs; i++) {
    const a = tip(i), b = tip(i + 1);
    const fold: Point = [(a[0] + b[0]) / 2 + 0.083, (a[1] + b[1]) / 2 + 0.15, (a[2] + b[2]) / 2];
    h.quad(crown, b, fold, a, i % 2 ? 0x92c9c7 : PEARL);
    h.quad(crown, a, fold, b, i % 2 ? 0x367988 : 0x5c9caa);
    h.beam(crown, a, 0.091, PEARL);
    h.beam(a, fold, 0.062, GRANITE);
    h.beam(fold, b, 0.062, GRANITE);
  }
  h.beam(crown, tip(ribs), 0.091, PEARL);
  for (const d of [-0.46, 0.46]) {
    batches.glow.push({
      x: x + 1.45 * Math.cos(yaw) + d * Math.sin(yaw),
      y: 3.13,
      z: z - 1.45 * Math.sin(yaw) + d * Math.cos(yaw),
      yaw, sx: 1.23, sy: 0.065, sz: 0.095,
      color: cityAccent(CYAN, RENDER.neonBrightness * 1.34, x, z),
    });
  }
}

function waterfront(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const shore = route.edgeById('waterfrontS')!;
  paving(h, shore, 1, 38, 96, 4.0);
  for (const [u, length] of [[46, 3.1], [61, 5.7], [83, 4.5], [92, 2.75]]) {
    atEdge(h, shore, u, 1, 2.25);
    plantedSeat(h, length, 1, low);
  }
  for (const [x, span] of [[-101, 3.34], [-72, 4.15], [-47, 3.27]]) {
    shadeCanopy(h, batches, x, 319.52, Math.PI / 2, span);
  }
  // Recessed seating steps between the upper promenade and the marina boardwalk.
  for (const [x, width] of [[-88.5, 8.6], [-58.8, 6.3]]) {
    h.at(x, 319.6);
    h.box(0, 0.14, -0.83, width, 0.28, 0.55, GRANITE);
    h.box(0, 0.24, -0.295, width, 0.48, 0.52, COPING);
    for (let i = 0; i < 4; i++) {
      const hgt = 0.69 - i * 0.15;
      h.box(0, hgt / 2, 0.34 + i * 0.67, width + i * 0.62, hgt, 0.668, i % 2 ? GRANITE : COPING);
    }
    for (const dx of [-1, 1]) {
      h.beam([dx * (width / 2 - 0.12), 1.34, 0.06], [dx * (width / 2 + 0.51), 0.88, 2.53], 0.076, PEARL);
      h.box(dx * (width / 2 + 0.51), 0.58, 2.53, 0.09, 0.62, 0.09, PEARL);
    }
  }
  const back = route.edgeById('bayviewReturn')!;
  for (const [u, side, length] of [[45, 1, 4.9], [53, -1, 3.4], [71, 1, 3.5], [84, -1, 4]] as const) {
    atEdge(h, back, u, side, 2.45);
    plantedSeat(h, length, side, low);
  }
}

export function emitShinkaiRoadside(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  if (route.definition.cityDecorator !== 'shinkai-bay' || !route.definition.stationArea) return;
  const boulevard = route.edgeById('shinkaiBlvd')!;
  const pockets = [
    [11, -1, 3.2], [22, 1, 5.8], [29, 1, 2.8], [39, -1, 4.4], [65, -1, 4.7], [76, 1, 3.7], [91, 1, 5.8],
    [111, -1, 3.2], [123, 1, 4.4], [162, 1, 4.8], [175, -1, 4.2], [188, -1, 3.2],
    [211, 1, 4.8], [257, 1, 4.2], [277, -1, 5.7], [295, 1, 4.4],
  ] as const;
  for (const [u, side, length] of pockets) {
    atEdge(h, boulevard, u, side, 2.0);
    plantedSeat(h, length, side, low);
  }
  for (const side of [-1, 1] as const) {
    paving(h, boulevard, side, 8, 299, 3.18);
  }
  for (const [id, u, side, length] of [
    ['akibaWest', 31, -1, 3.6], ['akibaWest', 72, 1, 3.9], ['akibaNorth', 72, 1, 4.4],
    ['metroNorth', 47, -1, 3.7], ['metroNorth', 83, 1, 4.4], ['rampApproach', 30, -1, 3.8],
  ] as const) {
    atEdge(h, route.edgeById(id)!, u, side, 2.06);
    plantedSeat(h, length, side, low);
  }
  stationForecourt(h, route, low);
  waterfront(h, batches, route, low);
}
