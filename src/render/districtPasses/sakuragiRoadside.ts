import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { BARRIER_BASE_W } from '../../track/networkMeshGeo';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import { glow } from '../glow';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { isClearOfRouteEnvelope } from '../roadsideKit';
import { headingOf, SAKURAGI_PALETTE as P } from './sakuragiCommon';

type Point = [number, number, number];

// Paint is applied to wide dressed flags, with narrow aggregate joints and
// an elongated gutter course parallel to the kerb. No overlapping pavement.
export function paveSakuragiFrontage(
  h: Harbour, edge: CompiledEdge, side: -1 | 1, start: number, end: number, width: number,
): void {
  const count = Math.ceil((end - start) / 2.1);
  if (count < 1) return;
  const point = (u: number, extra: number): Point => {
    const f = edgeFrame(edge, u, 0, 0);
    const lat = (side < 0 ? f.leftOuter : f.rightOuter) + extra;
    return [f.x + side * f.rx * lat, f.y + 0.055, f.z + side * f.rz * lat];
  };
  const patch = (a: number, b: number, lo: number, hi: number, color: number) => {
    const c0 = point(a, lo), c1 = point(a, hi), c2 = point(b, hi), c3 = point(b, lo);
    if (side === 1) h.quad(c0, c1, c2, c3, color);
    else h.quad(c3, c2, c1, c0, color);
  };
  const inner = BARRIER_BASE_W - 0.1;
  h.at(0, 0);
  for (let i = 0; i < count; i++) {
    const a = start + (end - start) * i / count;
    const b = start + (end - start) * (i + 1) / count;
    patch(a, b, inner, inner + 0.24, P.cobbleDark);
    const joint = inner + (width - inner) * (i % 2 === 0 ? 0.46 : 0.58);
    patch(a, b - 0.055, inner + 0.24, joint - 0.035,
      [0xb2ac99, 0xbcb19b, 0xa59c8e, 0xc4b7a0][i % 4]);
    patch(a, b - 0.055, joint - 0.035, joint + 0.018, P.cobbleDark);
    patch(a, b - 0.055, joint + 0.018, width, i % 3 ? 0xbeb3a0 : 0xb3aaa0);
    patch(b - 0.055, b, inner + 0.24, width, P.cobbleDark);
  }
}

/** Short planted runs at the two ends of a shop, outside its entrance. */
export function emitShopThreshold(h: Harbour, front: number, dir: number, span: number, seed: number): void {
  for (const side of [-1, 1]) {
    if ((seed % 3) - 1 === side) continue;
    const z = side * (span * 0.5 - 1.55), x = front + dir * 0.67;
    h.box(x, 0.25, z, 0.60, 0.42, 1.65, P.graniteDark);
    h.box(x, 0.47, z, 0.65, 0.13, 1.74, P.graniteMid);
    h.box(x, 0.61, z, 0.48, 0.28, 1.5, P.foliageGreen);
    h.box(x + dir * 0.08, 0.76, z + side * 0.29, 0.32, 0.18, 0.64, P.blossomPale);
  }
}

export function emitSakuragiMarketThreshold(h: Harbour, batches: CityBatches, route: NetworkRoute): void {
  const edge = route.edgeById('s1MarketApproach');
  if (!edge) return;
  paveSakuragiFrontage(h, edge, 1, 1, edge.length - 1, 4.6);
  const f = edgeFrame(edge, 8, 0, 0);
  const lat = f.rightOuter + 3.05;
  const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
  if (!isClearOfRouteEnvelope(route, x, f.y + 1, z, 1.4, 7)) return;
  const yaw = headingOf(f.tx, f.tz);
  h.at(x, z, yaw, f.y + 0.055);
  // A produce stand on the shop side, upstream of the sign portal.
  h.box(-0.46, 0.45, 0, 0.86, 0.9, 3.65, P.timberWarm);
  h.box(-0.36, 0.92, 0, 1.02, 0.14, 3.75, P.darkTimber);
  for (const dz of [-1.6, 1.6]) {
    h.box(-0.75, 1.5, dz, 0.13, 3.0, 0.13, P.darkTimber);
    h.box(0.24, 0.24, dz, 0.63, 0.48, 0.67, P.timberWarm);
  }
  h.beam([-1.0, 3.08, 0], [0.43, 2.66, 0], 0.12, P.awningIndigo, 3.9);
  for (const dz of [-1.54, -0.54, 0.46, 1.46]) {
    h.box(0.43, 2.49, dz, 0.10, 0.28, 0.74, P.awningCream);
  }
  h.box(0.34, 2.17, -1.5, 0.28, 0.38, 0.28, P.lanternPaper);
  batches.glow.push({
    x: x - f.rx * 0.49 - f.tx * 1.5, y: f.y + 2.23, z: z - f.rz * 0.49 - f.tz * 1.5,
    yaw, sx: 0.26, sy: 0.25, sz: 0.25, color: glow(P.amberLamp, RENDER.neonBrightness),
  });
  // Delivery bicycle in silhouette from the lane. Wheels use the same scale as the front kit.
  const bikeZ = 3.15, frame = P.trussTeal;
  for (const dz of [-0.51, 0.51]) {
    const rim = (a: number): Point => [0.24, 0.33 + Math.sin(a) * 0.3, bikeZ + dz + Math.cos(a) * 0.3];
    for (let i = 0; i < 8; i++) h.beam(rim(i * Math.PI / 4), rim((i + 1) * Math.PI / 4), 0.048, P.ironDark);
    h.beam([0.24, 0.33, bikeZ + dz], [0.24, 0.78, bikeZ + dz * 0.65], 0.04, frame);
    h.beam([0.24, 0.34, bikeZ], [0.24, 0.78, bikeZ + dz * 0.65], 0.05, frame);
  }
  h.box(0.24, 0.78, bikeZ, 0.05, 0.05, 0.72, frame);
  h.box(0.24, 0.84, bikeZ - 0.33, 0.11, 0.05, 0.22, P.ironDark);
  h.box(0.24, 0.9, bikeZ + 0.34, 0.38, 0.05, 0.06, P.ironDark);
}

export function emitSakuragiCanalThreshold(h: Harbour, batches: CityBatches, route: NetworkRoute): void {
  const edge = route.edgeById('s6CanalReturn');
  if (!edge) return;
  for (const [start, end] of [[11, 86], [251, 303]]) {
    // Keep garden panels on the land side with gaps between them, and use
    // a low uninterrupted path on the water side wherever the bank is level.
    for (const side of [-1, 1] as const) {
      for (let u = start; u + 6 < Math.min(end, edge.length); u += 6) {
        const f = edgeFrame(edge, u + 3, 0.56, 0.56);
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = side * (outer + 2.35);
        const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
        if (Math.abs(f.y) > 0.25 || !isClearOfRouteEnvelope(route, x, f.y + 0.4, z, 1.7, 6.5)) continue;
        paveSakuragiFrontage(h, edge, side, u, u + 6, 2.8);
        h.at(x, z, headingOf(f.tx, f.tz), f.y + 0.055);
        if (side < 0 && Math.floor(u / 6) % 4 < 2) {
          h.box(0, 0.36, 0, 0.39, 0.72, 5.76, P.ivoryPlaster);
          h.box(0, 0.76, 0, 0.52, 0.13, 5.84, P.blackTile);
        } else if (side > 0 && Math.floor(u / 6) % 5 === 1) {
          // Paired stone lanterns mark the waterside landings.
          const yaw = headingOf(f.tx, f.tz);
          for (const lz of [-1.1, 1.1]) {
            h.box(0.35, 0.08, lz, 0.52, 0.16, 0.52, P.graniteMid);
            h.box(0.35, 0.56, lz, 0.24, 0.88, 0.24, P.graniteDark);
            h.box(0.35, 1.02, lz, 0.53, 0.13, 0.53, P.graniteMid);
            h.cone(0.35, 1.77, lz, 0.98, 0.39, P.blackTile);
            batches.glow.push({
              x: x - f.rx * 0.35 + f.tx * lz, y: f.y + 1.385, z: z - f.rz * 0.35 + f.tz * lz,
              yaw, sx: 0.39, sy: 0.50, sz: 0.39, color: glow(P.amberLamp, RENDER.neonBrightness),
            });
          }
        }
      }
    }
  }
}

// Old Town's parade street. A shallow catenary carries lacquer-framed paper
// lanterns, with a larger pendant at the centre of each span.
export function emitFestivalLights(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const edge = route.edgeById('s1OldTownEast');
  if (!edge) return;
  // Leave the sector sign on the approach unobstructed.
  for (const u of [50, 62, 74]) {
    const f = edgeFrame(edge, u, 0, 0);
    const yaw = headingOf(f.tx, f.tz);
    h.at(f.x, f.z, yaw, f.y);
    const left = f.leftOuter + 1.07, right = f.rightOuter + 1.07;
    const count = low ? 7 : 9;
    const point = (i: number): Point => {
      const t = i / (count + 1);
      return [left - t * (left + right), 9.15 - 4.4 * t * (1 - t), 0];
    };
    for (const x of [left, -right]) {
      h.box(x, 4.6, 0, 0.18, 9.2, 0.18, P.darkTimber);
      h.box(x, 0.57, 0, 0.38, 1.14, 0.38, P.graniteMid);
      h.box(x, 9.24, 0, 0.29, 0.24, 0.29, P.coralSign);
    }
    for (let i = 0; i <= count; i++) {
      h.beam(point(i), point(i + 1), 0.052, P.ironDark);
      if (!i) continue;
      const [x, y] = point(i);
      const centre = i === (count + 1) / 2;
      const size = centre ? 0.88 : 0.62;
      const red = centre || i % 2 === 1;
      const cy = y - 0.24 - size * 0.55;
      h.box(x, y - 0.12, 0, 0.045, 0.25, 0.045, P.darkTimber);
      for (const side of [-1, 1]) {
        h.box(x, cy + side * size * 0.55, 0, size * 0.78, 0.11, size * 0.78, P.blackTile);
      }
      batches.glow.push({
        x: f.x - x * f.rx, y: f.y + cy, z: f.z - x * f.rz, yaw,
        sx: size, sy: size * 1.06, sz: size,
        color: glow(red ? 0xff3922 : 0xffce80, RENDER.neonBrightness * (red ? 1.4 : 1.05)),
      });
      if (centre || !low) {
        h.box(x, cy - size * 0.55 - 0.18, 0, 0.10, 0.32, 0.10, red ? P.amberLamp : P.lanternRed);
        h.box(x, cy, 0, size * 1.03, 0.055, size * 1.03, red ? P.lanternRed : P.timberWarm);
      }
    }
  }
  h.at(0, 0);
}
