// Reusable biome roadside micro-detail strip kit (`0–15 m` foreground layer).
// Snaps theme-specific architectural & infrastructure props along any `CompiledEdge` range
// while strictly respecting 3D road-envelope clearance (`> 1.2 m` outside barriers, `>= 8.0 m`
// overhead headroom). Batches directly into existing `Harbour` + `CityBatches` (zero extra draw calls).
// Node-safe, deterministic, zero per-frame allocations.
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import { glow } from '../track/trackMesh';
import type { CityBatches } from './cityKit';
import { edgeFrame } from './cityPlanning';
import type { Harbour } from './harbourArt';
import { RENDER } from './renderConfig';

export type RoadsideTheme = 'canyon' | 'industrial' | 'expressway' | 'urban' | 'oldTown';

export interface RoadsideStripOptions {
  route: NetworkRoute;
  edge: CompiledEdge;
  fromU: number;
  toU: number;
  /** `-1` = left of travel, `+1` = right of travel. */
  side: -1 | 1;
  theme: RoadsideTheme;
  low: boolean;
  /** Spacing between repeating roadside elements in metres (defaults per theme). */
  spacing?: number;
  /** Extra lateral clearance past the visible outer barrier face in metres (default `1.6`). */
  extraOffset?: number;
  /** For `canyon`: emits a concrete avalanche half-gallery colonnade overhanging the road (`y >= +7.8 m`). */
  avalancheGallery?: boolean;
  /** For `expressway` / `industrial`: emits elevated glass-and-steel acoustic sound barrier panels. */
  acousticWall?: boolean;
  /** For `industrial`: spans overhead galvanized pipe & cable-tray bridges (`y >= +8.6 m`). */
  overheadPipes?: boolean;
  /** For `expressway`: spans steel highway sign/light gantry trusses (`y >= +8.4 m`). */
  overheadGantries?: boolean;
  /** Suppress built-in Harbour conifer/street trees when a circuit uses GPU-instanced foliage. */
  skipTrees?: boolean;
  /** Deterministic seed offset. */
  seed?: number;
}

function hashInt(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Checks that a world-space point `(x, y, z)` stays clear of EVERY compiled road ribbon
 * (lateral margin `horizPad` outside barriers and vertical clearance `vertPad` above road deck).
 */
export function isClearOfRouteEnvelope(
  route: NetworkRoute,
  x: number,
  y: number,
  z: number,
  horizPad = 1.6,
  vertPad = 7.4,
): boolean {
  for (const e of route.compiledEdges) {
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const ax = e.px[i], ay = e.py[i], az = e.pz[i];
      const bx = e.px[i + 1], by = e.py[i + 1], bz = e.pz[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const px = x - ax, pz = z - az;
      const along = px * tx + pz * tz;
      if (along < -horizPad || along > len + horizPad) continue;
      const lat = -px * tz + pz * tx;
      const lo = Math.abs(e.leftRibbonOffsets[i]) + 0.56 + horizPad;
      const ro = Math.abs(e.rightRibbonOffsets[i]) + 0.56 + horizPad;
      if (lat > -lo && lat < ro) {
        const t = Math.max(0, Math.min(1, along / len));
        const sy = ay + (by - ay) * t;
        if (y >= sy - 1.2 && y <= sy + vertPad) return false;
      }
    }
  }
  return true;
}

function headingOf(tx: number, tz: number): number {
  return Math.atan2(tx, tz);
}

/** Emits a layered multi-tier alpine conifer tree + mossy boulder cluster. */
function emitCanyonConifer(h: Harbour, x: number, y: number, z: number, scale: number, seed: number): void {
  h.at(x, z, seed * 6.28, y);
  const trunkH = 3.2 * scale;
  h.cylinder(0, trunkH * 0.5, 0, 0.42 * scale, trunkH, 0x4b3528);
  const tones = [0x264438, 0x2e5242, 0x355c48];
  for (let tier = 0; tier < 3; tier++) {
    const ty = (2.8 + tier * 2.1) * scale;
    const rad = (3.4 - tier * 0.78) * scale;
    h.cone(0, ty, 0, rad, 3.1 * scale, tones[tier % tones.length]);
  }
}

/** Emits an alpine concrete avalanche half-gallery colonnade along a canyon edge. */
function emitAvalancheGallery(
  h: Harbour,
  batches: CityBatches,
  opts: RoadsideStripOptions,
): void {
  const { route, edge, fromU, toU, side, low } = opts;
  const pitch = low ? 16 : 11;
  const clearH = 8.0;
  const concrete = 0x767c85;
  const concreteDark = 0x525861;
  const steel = 0x38424d;
  const amber = glow(0xffaa38, Math.max(0.75, RENDER.lampBrightness * 0.85));

  for (let u = fromU; u <= toU; u += pitch) {
    const cu = Math.min(edge.length - 2, Math.max(2, u));
    const f = edgeFrame(edge, cu, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const innerLat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 1.55);
    const outerLat = -side * ((side > 0 ? f.leftOuter : f.rightOuter) + 1.55);
    const ix = f.x + f.rx * innerLat;
    const iz = f.z + f.rz * innerLat;
    const ox = f.x + f.rx * outerLat;
    const oz = f.z + f.rz * outerLat;
    if (!isClearOfRouteEnvelope(route, ix, f.y + 1.5, iz, 0.8, 6.5)) continue;
    if (!isClearOfRouteEnvelope(route, ox, f.y + 1.5, oz, 0.8, 6.5)) continue;

    const span = Math.abs(innerLat - outerLat);
    const midLat = (innerLat + outerLat) * 0.5;
    h.at(f.x, f.z, yaw, f.y);
    // Solid bolted cliff-side retaining pier on `side`
    const lxIn = -innerLat;
    const lxOut = -outerLat;
    const lxMid = -midLat;
    h.box(lxIn, clearH * 0.5, 0, 1.35, clearH + 0.8, pitch + 0.4, concreteDark);
    // Open-sided rhythmic canyon-edge colonnade column on `-side`
    h.box(lxOut, clearH * 0.5, 0, 1.15, clearH + 0.6, 1.45, concrete);
    h.box(lxOut, 1.1, 0, 1.45, 2.2, 1.85, concreteDark);
    // Overhead sloped rock-shed concrete roof slab clearing >= 8.0 m
    h.box(lxMid, clearH + 0.55, 0, span + 1.8, 0.85, pitch + 0.3, concrete);
    h.box(lxMid, clearH + 1.05, 0, span + 1.4, 0.35, 0.9, steel);
    if (!low) {
      batches.glow.push({
        x: f.x + f.rx * midLat,
        y: f.y + clearH - 0.08,
        z: f.z + f.rz * midLat,
        yaw,
        sx: 2.2,
        sy: 0.14,
        sz: 0.55,
        color: amber,
      });
    }
  }
}

/** Emits a translucent glass + steel expressway sound-barrier wall along an elevated edge. */
function emitAcousticSoundWall(
  h: Harbour,
  opts: RoadsideStripOptions,
): void {
  const { route, edge, fromU, toU, side, low } = opts;
  const seg = low ? 16 : 10;
  const steel = 0x3b4856;
  const curb = 0x7b838c;
  const glass = 0x4d738a;
  const trim = 0xcfd6dc;

  for (let u = fromU; u <= toU - seg * 0.4; u += seg) {
    const cu = Math.min(edge.length - 2, Math.max(2, u + seg * 0.5));
    const f = edgeFrame(edge, cu, 0.56, 0.56);
    const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + 1.15);
    const wx = f.x + f.rx * lat;
    const wz = f.z + f.rz * lat;
    const halfSeg = seg * 0.5;
    if (
      !isClearOfRouteEnvelope(route, wx, f.y + 1.5, wz, 0.65, 6.5)
      || !isClearOfRouteEnvelope(route, wx + f.tx * halfSeg, f.y + 1.5, wz + f.tz * halfSeg, 0.65, 6.5)
      || !isClearOfRouteEnvelope(route, wx - f.tx * halfSeg, f.y + 1.5, wz - f.tz * halfSeg, 0.65, 6.5)
    ) continue;

    h.at(wx, wz, headingOf(f.tx, f.tz), f.y);
    h.box(0, 0.55, 0, 0.42, 1.1, seg + 0.15, curb);
    h.box(0, 2.25, 0, 0.14, 2.4, seg - 0.25, glass);
    h.box(0, 3.52, 0, 0.26, 0.18, seg + 0.1, trim);
    h.box(0, 1.85, -seg * 0.5, 0.28, 3.7, 0.28, steel);
  }
}

/** Emits overhead steel industrial pipe bridges or expressway directional gantries. */
function emitOverheadSpan(
  h: Harbour,
  batches: CityBatches,
  route: NetworkRoute,
  edge: CompiledEdge,
  u: number,
  kind: 'pipes' | 'gantry',
  low: boolean,
): void {
  const cu = Math.min(edge.length - 4, Math.max(4, u));
  const f = edgeFrame(edge, cu, 0.56, 0.56);
  const yaw = headingOf(f.tx, f.tz);
  const leftLat = -(f.leftOuter + 1.65);
  const rightLat = f.rightOuter + 1.65;
  const lx = f.x + f.rx * leftLat;
  const lz = f.z + f.rz * leftLat;
  const rx = f.x + f.rx * rightLat;
  const rz = f.z + f.rz * rightLat;
  if (!isClearOfRouteEnvelope(route, lx, f.y + 1.5, lz, 0.7, 6.5)) return;
  if (!isClearOfRouteEnvelope(route, rx, f.y + 1.5, rz, 0.7, 6.5)) return;

  const span = rightLat - leftLat;
  const midLat = (leftLat + rightLat) * 0.5;
  // Clear >= 11.2 m overhead so even airborne cars on jump edges (+10 m clearance rule) fly well under.
  const clearY = kind === 'pipes' ? 11.4 : 11.2;
  const steel = 0x3b4652;
  const rust = 0x9c4832;
  const galv = 0x95a1ac;

  h.at(f.x, f.z, yaw, f.y);
  for (const lat of [leftLat, rightLat]) {
    const px = -lat;
    h.box(px, clearY * 0.5 + 0.5, 0, 1.05, clearY + 1.2, 1.25, steel);
    h.box(px, 0.8, 0, 1.55, 1.6, 1.75, 0x5c626a);
  }

  const mx = -midLat;
  if (kind === 'pipes') {
    h.box(mx, clearY + 0.5, 0, span + 1.2, 0.9, 2.2, steel);
    h.horizontalTank(mx, clearY + 1.35, -0.55, 0.85, span + 1.6, galv);
    h.horizontalTank(mx, clearY + 1.35, 0.55, 0.85, span + 1.6, rust);
    if (!low) {
      for (let x = -span * 0.42; x <= span * 0.42; x += 4.2) {
        h.beam([mx + x, clearY + 0.1, -1.0], [mx + x + 3.2, clearY + 1.8, -1.0], 0.16, steel);
        h.beam([mx + x, clearY + 0.1, 1.0], [mx + x + 3.2, clearY + 1.8, 1.0], 0.16, steel);
      }
    }
    batches.glow.push({
      x: f.x + f.rx * midLat,
      y: f.y + clearY - 0.05,
      z: f.z + f.rz * midLat,
      yaw,
      sx: span * 0.6,
      sy: 0.18,
      sz: 0.22,
      color: glow(0xff9a2e, Math.max(0.95, RENDER.lampBrightness)),
    });
  } else {
    h.box(mx, clearY + 0.7, 0, span + 1.4, 0.55, 0.75, galv);
    h.box(mx, clearY + 1.7, 0, span + 1.4, 0.45, 0.75, steel);
    h.box(mx, clearY + 1.15, 0.42, Math.min(11.0, span * 0.58), 1.65, 0.24, 0x12543d);
    batches.glow.push({
      x: f.x + f.rx * midLat,
      y: f.y + clearY + 0.12,
      z: f.z + f.rz * midLat,
      yaw,
      sx: Math.min(9.5, span * 0.5),
      sy: 0.14,
      sz: 0.22,
      color: glow(0xffd27a, Math.max(0.85, RENDER.lampBrightness)),
    });
  }
}

/**
 * Emits a biome-matched `0–15 m` foreground roadside strip along `[fromU, toU]` on one flank of `edge`.
 * Safe to invoke across any circuit kit (`C2`–`C8`); respects 3D road envelopes and `low` preset gating.
 */
export function emitRoadsideStrip(
  h: Harbour,
  batches: CityBatches,
  opts: RoadsideStripOptions,
): void {
  const { route, edge, fromU, toU, side, theme, low } = opts;
  const seedBase = opts.seed ?? 17;
  const extraOffset = opts.extraOffset ?? 1.6;

  if (opts.avalancheGallery) emitAvalancheGallery(h, batches, opts);
  if (opts.acousticWall) emitAcousticSoundWall(h, opts);

  if (opts.overheadPipes || opts.overheadGantries) {
    const spanStep = low ? 150 : 105;
    for (let u = fromU + 35; u <= toU - 30; u += spanStep) {
      emitOverheadSpan(h, batches, route, edge, u, opts.overheadPipes ? 'pipes' : 'gantry', low);
    }
  }

  const defaultSpacing: Record<RoadsideTheme, number> = {
    canyon: low ? 34 : 22,
    industrial: low ? 38 : 26,
    expressway: low ? 48 : 34,
    urban: low ? 34 : 24,
    oldTown: low ? 30 : 20,
  };
  const step = opts.spacing ?? defaultSpacing[theme];

  let idx = 0;
  for (let u = fromU + 8; u <= toU - 8; u += step) {
    idx++;
    const cu = Math.min(edge.length - 3, Math.max(3, u));
    const f = edgeFrame(edge, cu, 0.56, 0.56);
    const yaw = headingOf(f.tx, f.tz);
    const baseLat = (side < 0 ? f.leftOuter : f.rightOuter) + extraOffset;
    const lat = side * baseLat;
    const wx = f.x + f.rx * lat;
    const wz = f.z + f.rz * lat;
    if (!isClearOfRouteEnvelope(route, wx, f.y + 1.2, wz, 1.25, 10.4)) continue;

    const r = hashInt(Math.round(wx), Math.round(wz), seedBase + idx);

    switch (theme) {
      case 'canyon': {
        // Rockfall catch-fence panel + orange/white alpine delineator post + conifer / boulder
        const fenceLen = Math.min(8.5, step * 0.45);
        const halfF = fenceLen * 0.5;
        const fenceClear =
          isClearOfRouteEnvelope(route, wx + f.tx * halfF, f.y + 1.5, wz + f.tz * halfF, 0.85, 6.5)
          && isClearOfRouteEnvelope(route, wx - f.tx * halfF, f.y + 1.5, wz - f.tz * halfF, 0.85, 6.5);
        h.at(wx, wz, yaw, f.y);
        h.box(0, 1.35, 0, 0.24, 2.7, 0.24, 0x48525d);
        if (fenceClear) h.box(0, 2.25, 0, 0.14, 1.15, fenceLen, 0x5c6670);
        // Reflective mountain delineator bollard tucked safely outside the fence
        h.cylinder(-side * 0.35, 0.65, 2.4, 0.16, 1.3, 0xe86c24);
        h.cylinder(-side * 0.35, 1.05, 2.4, 0.18, 0.22, 0xf4f6f8);
        if (!low && idx % 2 === 0) {
          batches.glow.push({
            x: wx, y: f.y + 1.1, z: wz, yaw, sx: 0.22, sy: 0.22, sz: 0.22,
            color: glow(0xff9e38, 1.3),
          });
        }
        // Layered conifer & angular boulder set back 4–9 m behind the fence (ground-level only)
        if (!opts.skipTrees && f.y <= 4.5) {
          const treeLat = side * (baseLat + 3.6 + r * 4.5);
          const tx = f.x + f.rx * treeLat;
          const tz = f.z + f.rz * treeLat;
          if (isClearOfRouteEnvelope(route, tx, f.y + 1.5, tz, 2.4, 6.5)) {
            emitCanyonConifer(h, tx, f.y - 0.6, tz, 0.85 + r * 0.65, r);
            if (!low && idx % 3 === 1) {
              h.at(tx + f.tx * 2.6, tz + f.tz * 2.6, r * 3.14, f.y - 0.3);
              h.box(0, 0.85, 0, 2.6, 1.7, 2.2, 0x555c6a);
            }
          }
        }
        break;
      }

      case 'industrial': {
        h.at(wx, wz, yaw, f.y);
        if (idx % 2 === 0) {
          // Galvanized steel floodlight mast with glowing sodium/molten light bar (clears +11 m headroom)
          const mastH = 12.2;
          h.box(0, 0.55, 0, 0.95, 1.1, 0.95, 0x5c636c);
          h.cylinder(0, mastH * 0.5, 0, 0.36, mastH, 0x424c58);
          h.box(side * 1.1, mastH - 0.3, 0, 2.4, 0.32, 0.42, 0x424c58);
          h.box(side * 1.9, mastH - 0.5, 0, 1.2, 0.34, 0.68, 0x2c343e);
          batches.glow.push({
            x: wx - f.rx * side * 1.9,
            y: f.y + mastH - 0.65,
            z: wz - f.rz * side * 1.9,
            yaw,
            sx: 1.1,
            sy: 0.24,
            sz: 0.58,
            color: glow(0xff9c34, Math.max(1.15, RENDER.lampBrightness * 1.25)),
          });
        } else {
          // Stacked steel coils / utility switchboard / hazard-striped bollards
          h.box(0, 0.95, 0, 1.4, 1.9, 2.6, 0x4c5864);
          h.box(0, 1.98, 0, 1.5, 0.22, 2.7, 0xd88c24);
          if (!low) {
            h.horizontalTank(0, 1.05, 3.2, 1.85, 1.6, 0x7c8692, Math.PI * 0.5);
            h.cylinder(0, 0.55, -2.1, 0.24, 1.1, 0xf0aa28);
          }
        }
        break;
      }

      case 'expressway': {
        // Tall curved highway luminaire + milepost marker cabinet
        const lampH = 11.2;
        h.at(wx, wz, yaw, f.y);
        h.cylinder(0, lampH * 0.5, 0, 0.28, lampH, 0x7a8590);
        h.box(side * 1.6, lampH - 0.15, 0, 3.2, 0.22, 0.26, 0x7a8590);
        batches.glow.push({
          x: wx - f.rx * side * 2.9,
          y: f.y + lampH - 0.35,
          z: wz - f.rz * side * 2.9,
          yaw,
          sx: 1.15,
          sy: 0.18,
          sz: 0.42,
          color: glow(0xffd284, Math.max(0.95, RENDER.lampBrightness)),
        });
        break;
      }

      case 'oldTown': {
        // Heritage iron/timber lantern pole + curbed street planter or bicycle rack
        h.at(wx, wz, yaw, f.y);
        h.box(0, 0.35, 0, 0.56, 0.7, 0.56, 0x6b645c);
        h.cylinder(0, 3.2, 0, 0.20, 6.2, 0x3a2d28);
        h.box(side * 0.55, 5.8, 0, 1.2, 0.14, 0.14, 0x3a2d28);
        h.cylinder(side * 0.95, 5.4, 0, 0.44, 0.62, 0xf2c878);
        if (!low && idx % 2 === 1) {
          // Curbed street tree planter
          h.box(0, 0.36, 3.6, 1.6, 0.62, 2.2, 0x8a7e70);
          h.cylinder(0, 1.9, 3.6, 0.28, 3.0, 0x52392c);
          h.cylinder(0, 3.8, 3.6, 2.2, 2.0, idx % 4 === 1 ? 0x567f48 : 0x6f8f4a);
        }
        break;
      }

      case 'urban':
      default: {
        // Japanese concrete utility pole + transformer + vending/planter cluster
        h.at(wx, wz, yaw, f.y);
        h.cylinder(0, 4.6, 0, 0.28, 9.2, 0x8a9096);
        h.box(0, 8.2, 0, 2.1, 0.16, 0.16, 0x48525c);
        h.cylinder(-side * 0.45, 7.1, 0, 0.58, 0.95, 0x6c7580);
        if (!low && idx % 2 === 0) {
          // Sidewalk glowing vending machine
          h.box(0, 1.02, 2.6, 0.85, 1.98, 1.25, idx % 4 === 0 ? 0xd83c32 : 0x1e6ca0);
          h.box(side * 0.44, 1.32, 2.6, 0.08, 0.92, 1.05, 0xf4f8fc);
        }
        break;
      }
    }
  }
}
