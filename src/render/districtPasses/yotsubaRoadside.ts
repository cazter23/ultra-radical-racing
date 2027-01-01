// Pedestrian-scale station frontage and viaduct trim in the existing Yotsuba batches.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import { cityAccent } from '../buildingMaterials';
import { headingOf, isClearOfRoadEnvelope, sinHash } from '../circuitClearance';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import type { Harbour } from '../harbourArt';
import { RENDER } from '../renderConfig';
import { YOTSUBA_PALETTE as P } from './yotsubaCommon';

const TILE_COLORS = [0xd5c7ae, 0xbdb4a5, 0xc7c0b5, 0xb6a99a] as const;

const CONCOURSE_KERB_X = 8.77;
const CONCOURSE_PLATFORM_X = 13.51;
const CONCOURSE_KERB_Y = 0.12;
const CONCOURSE_PLATFORM_Y = 0.806;

type Point = [number, number, number];

export function concourseApproachY(x: number): number {
  const t = (Math.abs(x) - CONCOURSE_KERB_X) / (CONCOURSE_PLATFORM_X - CONCOURSE_KERB_X);
  return CONCOURSE_KERB_Y + t * (CONCOURSE_PLATFORM_Y - CONCOURSE_KERB_Y);
}

function paving(
  h: Harbour, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, low: boolean,
): void {
  const rows = Math.ceil((x1 - x0) / (low ? 1.15 : 0.78));
  const cols = Math.ceil((z1 - z0) / (low ? 2.1 : 1.17));
  const dy = (x: number) => y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  h.quad([x0, y0 - 0.016, z0], [x0, y0 - 0.016, z1], [x1, y1 - 0.016, z1], [x1, y1 - 0.016, z0], P.trenchDark);
  for (let row = 0; row < rows; row++) {
    const a = x0 + (x1 - x0) * row / rows + 0.015;
    const b = x0 + (x1 - x0) * (row + 1) / rows - 0.015;
    for (let col = 0; col < cols; col++) {
      const c = z0 + (z1 - z0) * col / cols + 0.016;
      const d = z0 + (z1 - z0) * (col + 1) / cols - 0.016;
      h.quad([a, dy(a), c], [a, dy(a), d], [b, dy(b), d], [b, dy(b), c],
        TILE_COLORS[Math.floor(sinHash(row, col, z0) * TILE_COLORS.length)]);
    }
  }
}

export function emitShopThreshold(
  h: Harbour, route: NetworkRoute, edge: CompiledEdge, u: number, side: -1 | 1, length: number, low: boolean,
): void {
  h.at(0, 0);
  const start = u - length * 0.5;
  const end = u + length * 0.5;
  const step = low ? 1.9 : 1.18;
  const at = (dist: number, pad: number, height: number): Point => {
    const f = edgeFrame(edge, dist, 0, 0);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + pad);
    return [f.x + f.rx * lat, f.y + height, f.z + f.rz * lat];
  };
  for (let current = start; current < end - 0.05; current += step) {
    const next = Math.min(end, current + step);
    const a = side < 0 ? current : next;
    const b = side < 0 ? next : current;
    const slab = [at(a, 0.53, 0.108), at(b, 0.53, 0.108), at(b, 3.30, 0.108), at(a, 3.30, 0.108)] as const;
    if (!slab.every(([x, y, z]) => isClearOfRoadEnvelope(route, x, z, y, y, 0.22))) continue;
    h.quad(...slab, P.trenchDark);
    const inset = Math.sign(b - a) * 0.02;
    for (let row = 0; row < 3; row++) {
      const near = 0.56 + row * 0.91;
      const far = near + 0.88;
      h.quad(at(a + inset, near, 0.13), at(b - inset, near, 0.13),
        at(b - inset, far, 0.13), at(a + inset, far, 0.13),
        TILE_COLORS[Math.floor(sinHash(u, current, row * side) * TILE_COLORS.length)]);
    }
  }
}

function vending(h: Harbour, x: number, y: number, z: number, side: number, color: number): void {
  h.box(x, y + 1.03, z, 0.77, 2.06, 1.14, color);
  h.panel(x - side * 0.393, y + 1.09, z, 1.06, 1.86, 'VENDING_FRONT', 0xffffff, -side * Math.PI / 2);
  h.box(x, y + 0.09, z, 0.81, 0.18, 1.16, P.steelDark);
}

function emitConcoursePortal(h: Harbour, batches: CityBatches, z: number, side: -1 | 1): void {
  const fareHall = side < 0;
  const facing = -side * Math.PI / 2;
  const ceilingY = fareHall ? 4.38 : 3.94;
  const span = fareHall ? 5.43 : 6.14;
  const trim = fareHall ? P.transitEnamel : P.concourseGlass;
  const lamp = fareHall ? P.warmWindow : 0xaddef2;

  // Jambs and a thick lintel cast a deep silhouette in front of the inset lobby.
  h.box(side * 17.25, 2.42, z, 0.18, 3.22, span - 0.24, P.slateDeep);
  for (const dz of [-(span - 0.46) / 2, (span - 0.46) / 2]) {
    h.box(side * 16.60, 2.36, z + dz, 1.33, 3.15, 0.46, fareHall ? P.limestoneLight : P.steelBrushed);
    h.box(side * 15.92, 1.06, z + dz, 0.10, 0.52, 0.49, P.slateShadow);
  }
  h.panel(side * 17.143, 2.33, z, span - 1.0, 3.0, fareHall ? 'FARE_LOBBY' : 'EAST_LOBBY', 0xffffff, facing);
  h.box(side * 15.37, ceilingY, z, 3.28, 0.34, span, P.steelDark);
  h.box(side * 13.71, ceilingY - 0.02, z, 0.11, 0.43, span + 0.06, trim);
  h.panel(side * 13.642, ceilingY - 0.02, z, span - 0.53, 0.39,
    fareHall ? 'STATION_TICKETS' : 'STATION_EAST_EXIT', 0xffffff, facing);
  batches.glow.push({
    x: side * 14.02, y: ceilingY - 0.19, z, yaw: 0, sx: 0.14, sy: 0.09, sz: span - 0.56,
    color: cityAccent(lamp, RENDER.neonBrightness * 1.2, side * 14.02, z),
  });
  h.box(side * 15.28, 0.826, z, 3.4, 0.056, 0.34, P.transitEnamel);

  if (fareHall) {
    const gateX = side * 15.13;
    for (const dz of [-1.24, 0, 1.24]) {
      h.box(gateX, 1.34, z + dz, 1.69, 1.07, 0.41, P.steelBrushed);
      h.box(gateX - side * 0.49, 1.92, z + dz, 0.49, 0.10, 0.40, P.slateDeep);
      h.box(gateX - side * 0.61, 1.98, z + dz, 0.14, 0.04, 0.24, P.emeraldShop);
    }
    const railZ = z + 2.65;
    h.box(side * 14.9, 1.83, railZ, 2.20, 0.09, 0.10, P.transitEnamel);
    for (const dx of [-1.02, 1.02]) h.box(side * 14.9 + dx, 1.32, railZ, 0.07, 1.06, 0.08, P.steelDark);
  } else {
    // The east entrance stays open across its width. Group the map and bench beside it.
    h.box(side * 16.6, 1.31, z + 4.92, 0.64, 0.17, 2.23, P.sleeperWood);
    h.box(side * 16.6, 1.04, z + 4.92, 0.44, 0.37, 1.71, P.steelDark);
  }
  const mapZ = fareHall ? z - 3.5 : z + 3.94;
  h.box(side * 14.34, 1.92, mapZ, 0.19, 2.24, 1.2, P.steelDark);
  h.panel(side * 14.23, 2.05, mapZ, 1.08, 1.41, 'METRO_MAP', 0xffffff, facing);
}

export function emitConcourseFrontage(h: Harbour, batches: CityBatches, low: boolean): void {
  h.at(0, 0);
  for (const side of [-1, 1] as const) {
    const west = side < 0;
    const edge = CONCOURSE_KERB_X;
    const platform = CONCOURSE_PLATFORM_X;
    const x0 = west ? -platform : edge;
    const x1 = west ? -edge : platform;
    paving(h, x0, x1, -172, -20, concourseApproachY(x0), concourseApproachY(x1), low);
    h.box(side * 13.73, 0.816, -96, 0.36, 0.046, 151.8, P.transitEnamel);
    const portals = west ? [-148, -108, -75, -44] : [-155, -119, -88, -53];
    for (const z of portals) emitConcoursePortal(h, batches, z, side);
    for (const [z, color] of west
      ? [[-95, P.terracotta], [-33, P.concourseGlass]]
      : [[-136, P.concourseGlass], [-69, P.terracotta], [-67.74, P.slateShadow]]) {
      vending(h, side * 16.68, 0.79, z, side, color);
    }
  }
}

/** A street-level entrance drops through the raised station terrace to a lit inner landing. */
export function emitStationStair(h: Harbour, z: number, low: boolean): void {
  const top = 1.55;
  const bottom = 0.12;
  const approach = 10.05;
  const back = 6.47;
  const steps = low ? 7 : 10;
  const tread = (approach - back) / steps;
  for (let i = 0; i < steps; i++) {
    const y = bottom + ((i + 1) / steps) * (top - bottom);
    const x = back + (i + 0.5) * tread;
    h.box(x, (y - 0.16) / 2, z, tread + 0.018, y + 0.16, 3.10, P.copingStone);
    h.box(x + tread * 0.31, y + 0.014, z, 0.086, 0.027, 3.10, i === steps - 1 ? P.transitEnamel : P.steelDark);
  }
  for (const side of [-1, 1]) {
    const tz = z + side * 1.72;
    h.box(8.25, 0.73, tz, 3.74, 1.78, 0.31, P.limestoneMid);
    h.box(8.25, 1.67, tz, 3.86, 0.14, 0.43, P.limestoneLight);
    h.beam([6.52, 1.10, tz - side * 0.2], [10.07, 2.66, tz - side * 0.2], 0.085, P.transitEnamel);
    h.box(6.52, 0.59, tz - side * 0.2, 0.076, 1.18, 0.076, P.steelDark);
    h.box(10.07, 2.17, tz - side * 0.2, 0.076, 1.06, 0.076, P.steelDark);
  }
  h.box(6.55, 1.24, z, 0.19, 2.38, 3.14, P.slateDeep);
  h.box(6.66, 0.97, z, 0.034, 1.67, 2.56, P.warmWindow);
  h.box(6.69, 0.95, z, 0.07, 1.66, 0.12, P.steelDark);
  h.box(8.04, 3.08, z, 3.65, 0.25, 3.87, P.steelDark);
  h.box(9.90, 3.07, z, 0.12, 0.31, 3.93, P.transitEnamel);
  h.panel(9.97, 3.07, z, 3.32, 0.26, 'STATION_STAIRS', 0xffffff, Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const y = top - (i + 1) * 0.22;
    h.box(10.14 + 0.19 * i, (y - 0.16) / 2, z, 0.20, y + 0.16, 3.10, P.limestoneMid);
    h.box(10.21 + 0.19 * i, y + 0.011, z, 0.045, 0.02, 3.10, P.copingStone);
  }
}

export function emitOverpassFrontage(h: Harbour, route: NetworkRoute): void {
  const overpass = route.edgeById('s4OverpassJump');
  if (!overpass) return;
  h.at(0, 0);
  // The slab fascia ends at the abutments so it does not lower clearance over the market streets.
  for (const [start, end] of [[174, 276], [358, 379]] as const) {
    for (const side of [-1, 1] as const) {
      const at = (u: number, y: number, depth = 0.37): Point => {
        const f = edgeFrame(overpass, u, 0, 0);
        const lateral = side * ((side < 0 ? f.leftOuter : f.rightOuter) + depth);
        return [f.x + f.rx * lateral, f.y + y, f.z + f.rz * lateral];
      };
      for (let u = start; u < end; u += 6) {
        const next = Math.min(end, u + 6);
        const a = side < 0 ? next : u;
        const b = side < 0 ? u : next;
        h.quad(at(a, -0.68), at(b, -0.68), at(b, 0.01), at(a, 0.01), P.slateShadow);
        h.quad(at(a, 0.01), at(b, 0.01), at(b, 0.01, 0.06), at(a, 0.01, 0.06), P.steelBrushed);
        h.quad(at(a, -0.21, 0.38), at(b, -0.21, 0.38), at(b, -0.09, 0.38), at(a, -0.09, 0.38), P.transitEnamel);
      }
    }
  }
  for (const u of [222, 268, 368]) {
    const f = edgeFrame(overpass, u, 0.56, 0.56);
    h.at(f.x, f.z, headingOf(f.tx, f.tz), f.y);
    const x = f.leftOuter + 0.30;
    h.box(x, 0.64, 0, 0.18, 1.37, 0.22, P.steelDark);
    h.box(x, 1.36, 0, 0.16, 0.54, 1.27, P.transitEnamel);
    h.panel(x - 0.09, 1.36, 0, 1.22, 0.50, 'STATION_CONCOURSE', 0xffffff, -Math.PI / 2);
  }
}

export function emitTwilightStops(h: Harbour, batches: CityBatches, route: NetworkRoute, low: boolean): void {
  const street = route.edgeById('s6TwilightReturn');
  if (!street) return;
  for (const [u, side] of [[70, 1], [113, -1], [192, 1], [224, -1]] as const) {
    const f = edgeFrame(street, u, 0.56, 0.56);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 2.65);
    const x = f.x + f.rx * lat;
    const z = f.z + f.rz * lat;
    if (!isClearOfRoadEnvelope(route, x, z, 0, 3.5, 3.55)) continue;
    const yaw = headingOf(f.tx, f.tz);
    h.at(x, z, yaw);
    h.box(0, -0.03, 0, 4.9, 0.31, 10.4, P.limestoneMid);
    paving(h, -2.43, 2.43, -5.16, 5.16, 0.15, 0.15, low);
    h.box(side * 0.55, 0.17, 0, 0.26, 0.037, 9.6, P.transitEnamel);
    h.box(-side * 1.40, 1.38, 0, 0.14, 2.4, 6.2, P.skyDeckGlass);
    h.box(-side * 0.83, 2.95, 0, 1.85, 0.24, 7.14, P.slateDeep);
    h.box(0, 2.92, 0, 0.14, 0.30, 7.18, P.transitEnamel);
    for (const dz of [-3.09, 0, 3.09]) h.box(-side * 1.43, 1.52, dz, 0.17, 2.89, 0.16, P.steelDark);
    h.box(-side * 1.02, 0.58, 0, 0.61, 0.19, 2.8, P.sleeperWood);
    h.box(-side * 1.02, 0.34, 0, 0.45, 0.33, 1.64, P.steelDark);
    h.panel(-side * 1.31, 1.68, 2.28, 0.87, 1.05, 'METRO_MAP', 0xffffff, side * Math.PI / 2);
    batches.glow.push({
      x, y: 2.81, z, yaw, sx: 0.11, sy: 0.10, sz: 6.6,
      color: cityAccent(P.warmWindow, RENDER.neonBrightness * 1.16, x, z),
    });
  }
}
