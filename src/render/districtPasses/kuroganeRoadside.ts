import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { BARRIER_BASE_W } from '../../track/networkMeshGeo';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import { kuroganeHash, KUROGANE_PALETTE as P } from './kuroganeCommon';

type Point = [number, number, number];

function ridgePoint(edge: CompiledEdge, u: number, side: -1 | 1, offset: number, y: number): Point {
  const f = edgeFrame(edge, u, 0, 0);
  const lat = side * ((side === 1 ? f.rightOuter : f.leftOuter) + offset);
  return [f.x + f.rx * lat, f.y + y, f.z + f.rz * lat];
}

// Keep the drop side clear. The roofed gallery uses stone below the concrete ribs,
// then the retaining toe alternates with basalt tongues beyond the portal.
export function emitGalleryRoadside(h: Harbour, edge: CompiledEdge, low: boolean): void {
  const end = Math.min(edge.length, 192);
  const count = Math.ceil((end - 4) / 3.7);
  const stone = [0x586369, 0x737a72, 0x666c62, 0x81837a, 0x565e59];
  const wetToe = [0x434f50, 0x445451, 0x505e56, 0x596259, 0x505859];
  const at = (u: number, x: number, y: number) => ridgePoint(edge, u, 1, x, y);
  h.at(0, 0);
  for (let i = 0; i < count; i++) {
    const a = 4 + (end - 4) * i / count, b = 4 + (end - 4) * (i + 1) / count;
    const rock = a > 111 && i % 11 >= 7;
    const front = rock ? 1.8 : 1.66;
    const high = rock ? 3.7 : a > 111 ? 2.7 : 2.15;
    // The runnel and its outer lip follow the graded road cross-section.
    h.quad(at(a, BARRIER_BASE_W - 0.02, 0.06), at(a, 0.88, -0.11),
      at(b, 0.88, -0.11), at(b, BARRIER_BASE_W - 0.02, 0.06), P.concreteMid);
    h.quad(at(a, 0.88, -0.11), at(a, 1.48, -0.11), at(b, 1.48, -0.11), at(b, 0.88, -0.11), 0x313d39);
    h.quad(at(a, 1.48, -0.11), at(a, front, 0.05), at(b, front, 0.05), at(b, 1.48, -0.11), P.basaltCap);
    if (!rock && a > 112 && (i % 11 === 0 || i % 11 === 6)) {
      const u = i % 11 === 0 ? a : b;
      const cheek = [at(u, front, 0.05), at(u, front + 0.24, high),
        at(u, front + 2.25, high), at(u, front + 2.25, -0.2)] as const;
      if (i % 11 === 0) h.quad(cheek[3], cheek[2], cheek[1], cheek[0], P.basaltMid);
      else h.quad(...cheek, P.basaltMid);
    }
    if (rock) {
      const m = (a + b) * 0.5, ridge = high + 1.4 * kuroganeHash(i, 12, 27);
      h.quad(at(a, front + 0.2, -0.14), at(a, 2.9, high), at(m, 2.5, ridge), at(m, front, 0.04), P.basaltFace);
      h.quad(at(m, front, 0.04), at(m, 2.5, ridge), at(b, 3.4, high - 0.56), at(b, front + 0.06, -0.14), P.basaltMid);
      h.quad(at(a, 2.9, high), at(a, 5.5, high + 0.6), at(b, 5.5, high + 0.3), at(b, 3.4, high - 0.56), P.basaltDark);
      continue;
    }
    h.quad(at(a, front + 0.03, -0.14), at(a, front + 0.3, high), at(b, front + 0.3, high), at(b, front + 0.03, -0.14), 0x373e38);
    for (let row = 0; row < 3; row++) {
      const lo = row * high / 3, hi = (row + 1) * high / 3 - 0.034;
      const split = a + (b - a) * (0.28 + 0.21 * (row % 2) + 0.28 * kuroganeHash(i, row, 71));
      for (const [start, stop] of [[a + 0.02, split - 0.024], [split + 0.024, b - 0.02]]) {
        const n = Math.floor(kuroganeHash(start * 10, row, i) * stone.length);
        h.quad(at(start, front + lo * 0.1, lo), at(start, front + hi * 0.1, hi),
          at(stop, front + hi * 0.1, hi), at(stop, front + lo * 0.1, lo), row ? stone[n] : wetToe[n]);
      }
    }
    h.quad(at(a, front + 0.2, high), at(a, front + 1.12, high),
      at(b, front + 1.12, high), at(b, front + 0.2, high), P.basaltCap);

    // Seeded fern clumps rooted in the damp outer lip, clear of the gutter.
    if (a > 107 && i % (low ? 5 : 3) === 0) {
      const [x, y, z] = at((a + b) * 0.5, front - 0.04, 0.01);
      h.at(x, z, i * 2.4, y);
      for (let j = 0; j < 5; j++) {
        const theta = j * 1.256;
        const dx = Math.cos(theta), dz = Math.sin(theta);
        h.quad([0, 0, 0], [dx * 0.26 - dz * 0.13, 0.36, dz * 0.26 + dx * 0.13],
          [dx * 0.64, 0.41, dz * 0.64], [dx * 0.28 + dz * 0.13, 0.38, dz * 0.28 - dx * 0.13],
          j % 2 ? 0x5f7c3d : 0x839857);
      }
      h.at(0, 0);
    }
  }
}

const SWITCHBACK_CUTS = [
  ['s4aSwitchback1', -1, 10, 83, 6.5],
  ['s4bChute', 1, 4, 82, 4.8],
  ['s4cSwitchback2', 1, 4, 91, 6.0],
] as const;

export function ridgeCutProfiles(route: NetworkRoute, low: boolean): Point[][][] {
  return SWITCHBACK_CUTS.map(([id, side, start, end, height]) => {
    const edge = route.edgeById(id);
    if (!edge) return [];
    const count = Math.ceil((end - start) / (low ? 8 : 5));
    const stations: Point[][] = [];
    for (let i = 0; i <= count; i++) {
      const u = start + (end - start) * i / count;
      const taper = Math.max(0, Math.min(1, (u - start) / 14, (end - u) / 25));
      const h = 0.18 + height * taper * (0.78 + 0.4 * kuroganeHash(i, height, 822));
      const row = [
        ridgePoint(edge, u, side, 0.48, -0.42),
        ridgePoint(edge, u, side, 1.82, 0.05),
        ridgePoint(edge, u, side, 2.18 + 0.9 * (i % 2), h * 0.52),
        ridgePoint(edge, u, side, 3.8 + 0.6 * (i % 3), h),
        ridgePoint(edge, u, side, 7.7, h * 0.57),
        ridgePoint(edge, u, side, 13.0, -2.3),
      ];
      if (row.slice(1).every(([x, y, z]) => isClearOfRouteEnvelope(route, x, y, z, 0.7, 7))) {
        stations.push(side === 1 ? row : row.reverse());
      } else {
        stations.push([]);
      }
    }
    return stations;
  });
}

// Survey masts along the exposed coast. Each sleeve curves away from the
// carriageway with its open end tethered to the spar above the rail.
export function emitRidgeWindsocks(h: Harbour, route: NetworkRoute): void {
  const stations = [
    ['s1ViaductClimb', 86], ['s2CliffGallery', 151], ['s2CliffGallery', 188],
    ['s3aRidgeClimb', 59], ['s5BridgeJump', 45], ['s5BridgeJump', 397],
  ] as const;
  for (const [id, u] of stations) {
    const edge = route.edgeById(id);
    if (!edge || u > edge.length - 5) continue;
    const f = edgeFrame(edge, u, 0, 0);
    const [x, y, z] = ridgePoint(edge, u, -1, 0.32, 0);
    const yaw = Math.atan2(f.tx, f.tz) - 0.47;
    const tipX = x + 4 * Math.cos(yaw), tipZ = z - 4 * Math.sin(yaw);
    if (!isClearOfRouteEnvelope(route, tipX, y + 4, tipZ, 0.6, 8)) continue;
    h.at(x, z, yaw, y);
    h.box(0, 0.67, 0, 0.29, 1.32, 0.29, P.steelDark);
    h.box(0, 3.15, 0, 0.135, 4.2, 0.135, P.cloudSilver);
    h.box(0, 5.28, 0, 0.21, 0.21, 0.21, P.mirrorOrange);
    for (const dy of [-0.46, 0.46]) h.beam([0, 4.84, 0], [0.62, 4.84 + dy, 0], 0.04, P.steelDark);
    const ring = (i: number, j: number): Point => {
      const a = j * Math.PI / 4, r = 0.46 - i * 0.051;
      return [0.62 + 0.62 * i, 4.84 - 0.033 * i * i + r * Math.cos(a), 0.09 * i + r * Math.sin(a)];
    };
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 8; j++) {
        h.quad(ring(i, j), ring(i, j + 1), ring(i + 1, j + 1), ring(i + 1, j),
          i % 2 ? 0xfff3da : 0xff4819);
      }
    }
  }
  h.at(0, 0);
}
