// Barrier, soundwall and blocked-arm barricade builders for NetworkRoute city roads.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import { getBarrierVisualTheme } from './circuitVisualThemes';
import {
  type BarrierRun,
  type BarrierTheme,
  type Lane,
} from './route';
import { BARRIER_BASE_W, GeoBuilder, sampleCompiledEdge, subtractIntervals } from './networkMeshGeo';

const KERB_W = 0.4;
const KERB_Y_OUTER = 0.085;
const KERB_Y_INNER = 0.012;
const BARRIER_TOP_W = 0.38;
const ACCENT_INSET = 0.025;
const OPEN_DELINEATOR_MARGIN = 2.5; // >= 2 m clearance from open barrier run ends
const SOUNDWALL_GLASS_H = 1.3; // m above 1.2 m concrete barrier (y = 1.2..2.5 m)
const SOUNDWALL_POST_SPACING = 4.0; // matches 4 m precast barrier joints
const CROSSING_KERB_H = 0.45; // low concrete kerb over the boulevard crossing (glass panels extend down to it)

export type CrossingSpan = { z: number; pierX: number };

export function barrierHeightAt(x: number, y: number, z: number, H: number, crossing?: CrossingSpan): number {
  if (crossing && y > 4 && Math.abs(z - crossing.z) < 12 && Math.abs(x) <= crossing.pierX) {
    return Math.min(H, CROSSING_KERB_H);
  }
  return H;
}

/** World placement metadata for blocked-street barricades (clean hook for C1a-4 / C1a-5 city props). */
export interface BlockedBarricadePlacement {
  junctionId: string;
  armId: string;
  /** World centre of the barricade front face (matches physics barricade collider face). */
  x: number;
  y: number;
  z: number;
  /** Outward unit direction along the blocked side street (away from junction). */
  dirX: number;
  dirZ: number;
  /** Yaw angle (rad) where local +Z points outward along the blocked arm. */
  yaw: number;
  width: number;
  barricadeSetback: number;
  visualLength: number;
  blockerStyle: 'roadworks' | 'bollards' | 'truck' | 'portGate';
  /** Set on head-on T-walls: -1 = race turns left, +1 = race turns right. */
  turnDir?: -1 | 1;
}

/** Returns exact world barricade placements for every BlockedSideStreet on a NetworkRoute. */
export function getBlockedBarricadePlacements(route: NetworkRoute): BlockedBarricadePlacement[] {
  const out: BlockedBarricadePlacement[] = [];
  const raceEdges = new Set(route.occurrences.map(o => o.edgeId));
  for (const junc of route.junctions) {
    for (const arm of junc.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;

      let turnDir: -1 | 1 | undefined;
      for (const ap of junc.definition.approaches) {
        if (!raceEdges.has(ap.edgeId) || junc.internalViaEdgeIds.includes(ap.edgeId)) continue;
        const inEdge = route.edgeById(ap.edgeId);
        if (!inEdge) continue;
        const last = inEdge.sampleCount - 1;
        const inX = ap.attach === 'end' ? inEdge.planTx[last] : -inEdge.planTx[0];
        const inZ = ap.attach === 'end' ? inEdge.planTz[last] : -inEdge.planTz[0];
        if (inX * dx + inZ * dz <= 0.65) continue;

        const conn = junc.definition.connectors.find(
          c => c.fromEdgeId === ap.edgeId && !c.offRoute && raceEdges.has(c.toEdgeId),
        );
        const outEdge = conn ? route.edgeById(conn.toEdgeId) : undefined;
        const outAp = outEdge ? junc.definition.approaches.find(a => a.edgeId === outEdge.id) : undefined;
        if (!outEdge || !outAp) continue;
        const outLast = outEdge.sampleCount - 1;
        const outX = outAp.attach === 'start' ? outEdge.planTx[0] : -outEdge.planTx[outLast];
        const outZ = outAp.attach === 'start' ? outEdge.planTz[0] : -outEdge.planTz[outLast];
        const rightDot = outX * -inZ + outZ * inX;
        if (rightDot > 0.3) turnDir = 1;
        else if (rightDot < -0.3) turnDir = -1;
        if (turnDir) break;
      }

      out.push({
        junctionId: junc.id,
        armId: arm.id,
        x: arm.origin[0] + dx * arm.barricadeSetback,
        y: junc.y,
        z: arm.origin[2] + dz * arm.barricadeSetback,
        dirX: dx,
        dirZ: dz,
        yaw: Math.atan2(dx, dz),
        width: arm.width,
        barricadeSetback: arm.barricadeSetback,
        visualLength: arm.visualLength,
        blockerStyle: arm.blockerStyle,
        ...(turnDir !== undefined ? { turnDir } : {}),
      });
    }
  }
  return out;
}

export interface DelineatorSample {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  amber: boolean;
  mountY?: number;
  mountOut?: number;
}

export type CircuitRoadside = 'ridge' | 'canal' | 'shinkai' | 'tatsumi' | 'minato' | 'kazan' | 'arashi' | 'yotsuba';

/** Emits kerbs, themed visual road borders (with end caps & 3D trim rails/posts), accent strips, and delineators for every BarrierRun. */
export function appendBarrierRunVisuals(
  run: BarrierRun,
  H: number,
  kerbBuilder: GeoBuilder,
  barrierBuilder: GeoBuilder,
  trimBuilder: GeoBuilder,
  accentBuilder: GeoBuilder,
  delineators: DelineatorSample[],
  crossing?: CrossingSpan,
  theme: BarrierTheme = 'cyber',
  capStart = true,
  capEnd = true,
  pilot?: CircuitRoadside,
): void {
  const pts = run.points;
  const nPts = pts.length;
  if (nPts < 2) return;
  const segCount = run.closed ? nPts : nPts - 1;
  const vertRows = segCount + 1;

  // Cumulative 3D arc length along the run for seamless UV tiling and delineator/post placement.
  const sRun = new Float64Array(vertRows);
  for (let k = 0; k < segCount; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % nPts];
    sRun[k + 1] = sRun[k] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const totalLen = sRun[segCount];
  if (totalLen <= 1e-6) return;

  // Helper to emit one smooth shared-vertex strip along the run with guaranteed winding.
  const emitStrip = (
    builder: GeoBuilder,
    sampleRow: (k: number) => {
      ax: number; ay: number; az: number;
      bx: number; by: number; bz: number;
      nx: number; ny: number; nz: number;
      uA: number; uB: number; v: number;
    },
    color?: THREE.Color | ((point: BarrierRun['points'][number]) => THREE.Color),
  ) => {
    const rowA = new Int32Array(vertRows);
    const rowB = new Int32Array(vertRows);
    const rowNx = new Float32Array(vertRows);
    const rowNy = new Float32Array(vertRows);
    const rowNz = new Float32Array(vertRows);
    for (let k = 0; k < vertRows; k++) {
      const r = sampleRow(k);
      const tint = typeof color === 'function' ? color(pts[k % nPts]) : color;
      const cr = tint?.r ?? 1, cg = tint?.g ?? 1, cb = tint?.b ?? 1;
      rowA[k] = builder.addVert(r.ax, r.ay, r.az, r.nx, r.ny, r.nz, r.uA, r.v, cr, cg, cb);
      rowB[k] = builder.addVert(r.bx, r.by, r.bz, r.nx, r.ny, r.nz, r.uB, r.v, cr, cg, cb);
      rowNx[k] = r.nx;
      rowNy[k] = r.ny;
      rowNz[k] = r.nz;
    }
    for (let k = 0; k < segCount; k++) {
      builder.pushQuadIndices(
        rowA[k], rowB[k], rowB[k + 1], rowA[k + 1],
        rowNx[k] + rowNx[k + 1],
        rowNy[k] + rowNy[k + 1],
        rowNz[k] + rowNz[k + 1],
      );
    }
  };

  // Helper: emits a continuous rectangular 3D rail strip along the run into `trimBuilder`.
  const emitRailBand = (
    yBot: number,
    yTop: number,
    outNear: number,
    outFar: number,
    color: THREE.Color | ((point: BarrierRun['points'][number]) => THREE.Color),
  ) => {
    // Inner face (toward road)
    emitStrip(trimBuilder, (k) => {
      const p = pts[k % nPts];
      return {
        ax: p.x + p.nx * outNear, ay: p.y + yBot, az: p.z + p.nz * outNear,
        bx: p.x + p.nx * outNear, by: p.y + yTop, bz: p.z + p.nz * outNear,
        nx: -p.nx, ny: 0, nz: -p.nz, uA: 0, uB: 1, v: sRun[k] / 4,
      };
    }, color);
    // Top face
    emitStrip(trimBuilder, (k) => {
      const p = pts[k % nPts];
      return {
        ax: p.x + p.nx * outNear, ay: p.y + yTop, az: p.z + p.nz * outNear,
        bx: p.x + p.nx * outFar, by: p.y + yTop, bz: p.z + p.nz * outFar,
        nx: 0, ny: 1, nz: 0, uA: 0, uB: 1, v: sRun[k] / 4,
      };
    }, color);
    // Outer face
    emitStrip(trimBuilder, (k) => {
      const p = pts[k % nPts];
      return {
        ax: p.x + p.nx * outFar, ay: p.y + yTop, az: p.z + p.nz * outFar,
        bx: p.x + p.nx * outFar, by: p.y + yBot, bz: p.z + p.nz * outFar,
        nx: p.nx, ny: 0, nz: p.nz, uA: 0, uB: 1, v: sRun[k] / 4,
      };
    }, color);
    // Underside face
    emitStrip(trimBuilder, (k) => {
      const p = pts[k % nPts];
      return {
        ax: p.x + p.nx * outFar, ay: p.y + yBot, az: p.z + p.nz * outFar,
        bx: p.x + p.nx * outNear, by: p.y + yBot, bz: p.z + p.nz * outNear,
        nx: 0, ny: -1, nz: 0, uA: 0, uB: 1, v: sRun[k] / 4,
      };
    }, color);
    if (pilot && !run.closed) {
      if (capStart) capBand(0, 1, yBot, yTop, outNear, outFar, color);
      if (capEnd) capBand(nPts - 1, nPts - 2, yBot, yTop, outNear, outFar, color);
    }
  };

  function capBand(
    index: number, neighbour: number, bottom: number, top: number, near: number, far: number,
    color?: THREE.Color | ((point: BarrierRun['points'][number]) => THREE.Color),
    builder = trimBuilder,
  ) {
    const p = pts[index], q = pts[neighbour];
    const corner = (out: number, y: number): [number, number, number] =>
      [p.x + p.nx * out, p.y + y, p.z + p.nz * out];
    builder.addFlatQuad(corner(near, bottom), corner(near, top), corner(far, top), corner(far, bottom),
      p.x - q.x, p.y - q.y, p.z - q.z, undefined, undefined, undefined, undefined,
      typeof color === 'function' ? color(p) : color);
  }

  // Helper: emits spaced vertical posts / bollards along the run into `trimBuilder`.
  const emitPostsAlongRun = (
    spacing: number,
    y0: number,
    y1: number,
    outCenter: number,
    halfW: number,
    halfL: number,
    color: THREE.Color | ((y: number) => THREE.Color),
    endMargin = 1.5,
    minY = -Infinity,
  ) => {
    const start = run.closed ? 0 : endMargin;
    const end = run.closed ? totalLen - 0.5 : totalLen - endMargin;
    if (start > end) return;
    const spanCount = Math.max(1, Math.ceil((end - start) / spacing));
    const stride = endMargin < 1.5 && !run.closed && end > start ? (end - start) / spanCount : spacing;
    let seg = 0;
    for (let d = start; d <= end + 1e-6; d += stride) {
      const cd = Math.min(end, d);
      while (seg + 1 < segCount && sRun[seg + 1] < cd) seg++;
      const a = pts[seg];
      const b = pts[(seg + 1) % nPts];
      const span = sRun[seg + 1] - sRun[seg];
      const f = span > 1e-9 ? (cd - sRun[seg]) / span : 0;
      let nx = a.nx + (b.nx - a.nx) * f;
      let nz = a.nz + (b.nz - a.nz) * f;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const tx = -nz, tz = nx;
      const px = a.x + (b.x - a.x) * f + nx * outCenter;
      const py = a.y + (b.y - a.y) * f;
      if (py < minY) continue;
      const pz = a.z + (b.z - a.z) * f + nz * outCenter;
      if (barrierHeightAt(px, py, pz, H, crossing) < 0.7) continue;
      const c00: [number, number, number] = [px - nx * halfW - tx * halfL, py + y0, pz - nz * halfW - tz * halfL];
      const c10: [number, number, number] = [px + nx * halfW - tx * halfL, py + y0, pz + nz * halfW - tz * halfL];
      const c11: [number, number, number] = [px + nx * halfW + tx * halfL, py + y0, pz + nz * halfW + tz * halfL];
      const c01: [number, number, number] = [px - nx * halfW + tx * halfL, py + y0, pz - nz * halfW + tz * halfL];
      const t00: [number, number, number] = [c00[0], py + y1, c00[2]];
      const t10: [number, number, number] = [c10[0], py + y1, c10[2]];
      const t11: [number, number, number] = [c11[0], py + y1, c11[2]];
      const t01: [number, number, number] = [c01[0], py + y1, c01[2]];
      const tint = typeof color === 'function' ? color(py) : color;
      trimBuilder.addFlatQuad(c00, t00, t01, c01, -nx, 0, -nz, undefined, undefined, undefined, undefined, tint);
      trimBuilder.addFlatQuad(c11, t11, t10, c10, nx, 0, nz, undefined, undefined, undefined, undefined, tint);
      trimBuilder.addFlatQuad(c01, t01, t11, c11, tx, 0, tz, undefined, undefined, undefined, undefined, tint);
      trimBuilder.addFlatQuad(c10, t10, t00, c00, -tx, 0, -tz, undefined, undefined, undefined, undefined, tint);
      trimBuilder.addFlatQuad(t00, t10, t11, t01, 0, 1, 0, undefined, undefined, undefined, undefined, tint);
    }
  };

  // 1. Light-concrete urban kerb apron (follows every run and corner fillet)
  const kerbSlopeLen = Math.hypot(KERB_Y_OUTER - KERB_Y_INNER, KERB_W);
  const kerbNIn = (KERB_Y_OUTER - KERB_Y_INNER) / kerbSlopeLen;
  const kerbNUp = KERB_W / kerbSlopeLen;
  emitStrip(kerbBuilder, (k) => {
    const p = pts[k % nPts];
    return {
      ax: p.x, ay: p.y + KERB_Y_OUTER, az: p.z,
      bx: p.x - p.nx * KERB_W, by: p.y + KERB_Y_INNER, bz: p.z - p.nz * KERB_W,
      nx: -p.nx * kerbNIn, ny: kerbNUp, nz: -p.nz * kerbNIn,
      uA: 0, uB: 1, v: sRun[k] / 8,
    };
  });

  // 2. Theme-specific visual road border silhouette (always outside road edge; collider stays unchanged)
  const bv = getBarrierVisualTheme(theme);
  const villageFence = pilot === 'canal' && theme === 'heritage';
  const mountainRail = pilot === 'ridge' && theme === 'touge';
  const cityRailing = pilot === 'shinkai' && theme === 'cyber';
  const expresswayRail = pilot === 'tatsumi' && theme === 'shuto';
  const portRail = pilot === 'minato' && (theme === 'harbour' || theme === 'shuto');
  const quarryBlocks = pilot === 'kazan' && theme === 'touge';
  const hydroRail = pilot === 'arashi' && theme === 'dam';
  const stationRail = pilot === 'yotsuba' && theme === 'metro';
  const wallH = cityRailing || villageFence ? 0.44 : expresswayRail ? 0.29
    : hydroRail ? 0.50 : stationRail ? 0.42 : portRail ? 0.52
      : quarryBlocks && run.side === -1 ? 0.67 : bv.wallHeight ?? H;
  const hAt = (p: BarrierRun['points'][number]) => Math.min(wallH, barrierHeightAt(p.x, p.y, p.z, H, crossing));

  if (!quarryBlocks && bv.profileKind === 'guardrail' && bv.guardrail) {
    // Low concrete shoulder curb + open gap + floating corrugated/box-beam steel guardrail on posts!
    const { curbH, beamBot, beamTop, beamThick, uBot, uTop, postHex, topFlangeHex } = bv.guardrail;
    const steelTopU = mountainRail ? 0.78 : uTop;
    const steelLipU = mountainRail ? 0.75 : 0.88;

    // Concrete toe curb (y = 0..curbH)
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const ch = Math.min(curbH, hAt(p));
      return {
        ax: p.x, ay: p.y, az: p.z,
        bx: p.x, by: p.y + ch, bz: p.z,
        nx: -p.nx, ny: 0, nz: -p.nz, uA: 0, uB: 0.22, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const ch = Math.min(curbH, hAt(p));
      return {
        ax: p.x, ay: p.y + ch, az: p.z,
        bx: p.x + p.nx * BARRIER_BASE_W, by: p.y + ch, bz: p.z + p.nz * BARRIER_BASE_W,
        nx: 0, ny: 1, nz: 0, uA: 0.18, uB: 0.24, v: sRun[k] / 8,
      };
    });
    // Elevated W-beam / box-beam steel guardrail face, top, back & underside
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      const bot = Math.min(beamBot, Math.max(0, top - 0.18));
      return {
        ax: p.x, ay: p.y + bot, az: p.z,
        bx: p.x, by: p.y + top, bz: p.z,
        nx: -p.nx, ny: 0, nz: -p.nz, uA: uBot, uB: steelTopU, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      return {
        ax: p.x, ay: p.y + top, az: p.z,
        bx: p.x + p.nx * beamThick, by: p.y + top, bz: p.z + p.nz * beamThick,
        nx: 0, ny: 1, nz: 0, uA: steelLipU, uB: mountainRail ? steelTopU : 0.98, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      const bot = Math.min(beamBot, Math.max(0, top - 0.18));
      return {
        ax: p.x + p.nx * beamThick, ay: p.y + top, az: p.z + p.nz * beamThick,
        bx: p.x + p.nx * beamThick, by: p.y + bot, bz: p.z + p.nz * beamThick,
        nx: p.nx, ny: 0, nz: p.nz, uA: steelTopU, uB: uBot, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      const bot = Math.min(beamBot, Math.max(0, top - 0.18));
      return {
        ax: p.x + p.nx * beamThick, ay: p.y + bot, az: p.z + p.nz * beamThick,
        bx: p.x, by: p.y + bot, bz: p.z,
        nx: 0, ny: -1, nz: 0, uA: uBot, uB: uBot + 0.08, v: sRun[k] / 8,
      };
    });

    // Vertical galvanized / bolted industrial I-beam stanchion posts supporting the guardrail every 4 m
    emitPostsAlongRun(4.0, 0.05, beamTop + 0.08, beamThick + 0.11, 0.09, 0.09, new THREE.Color(postHex),
      mountainRail ? 0.32 : 1.5);
    if (mountainRail && !run.closed) {
      if (capStart) capBand(0, 1, beamBot, beamTop, 0, beamThick, undefined, barrierBuilder);
      if (capEnd) capBand(nPts - 1, nPts - 2, beamBot, beamTop, 0, beamThick, undefined, barrierBuilder);
    }
    if (topFlangeHex !== null) {
      // Secondary dark-steel top flange rail tying heavy foundry posts together
      emitRailBand(beamTop + 0.04, beamTop + 0.12, 0.02, beamThick + 0.18, new THREE.Color(topFlangeHex));
    }
  } else {
    // Solid masonry / Shuto concrete / hydro-dam / Neo-Tokyo Jersey wall body
    const solid = bv.solid;
    const topW = quarryBlocks ? 0.27 : expresswayRail || portRail || stationRail ? 0.25
      : hydroRail ? 0.38 : solid?.topW ?? BARRIER_TOP_W;
    const baseW = quarryBlocks ? 0.54 : hydroRail ? 0.48 : expresswayRail || portRail || stationRail ? 0.38
      : solid?.baseW ?? BARRIER_BASE_W;
    // The mountain composite atlas packs concrete within its first quarter.
    const bodyUV = quarryBlocks ? 0.22 : 1;
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      return {
        ax: p.x, ay: p.y, az: p.z,
        bx: p.x, by: p.y + h, bz: p.z,
        nx: -p.nx, ny: 0, nz: -p.nz,
        uA: 0, uB: bodyUV * h / wallH, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      return {
        ax: p.x, ay: p.y + h, az: p.z,
        bx: p.x + p.nx * topW, by: p.y + h, bz: p.z + p.nz * topW,
        nx: 0, ny: 1, nz: 0,
        uA: bodyUV * 0.90, uB: bodyUV, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      const outerSlopeLen = Math.hypot(h, baseW - topW);
      const outerNOut = h / outerSlopeLen;
      const outerNUp = (baseW - topW) / outerSlopeLen;
      return {
        ax: p.x + p.nx * topW, ay: p.y + h, az: p.z + p.nz * topW,
        bx: p.x + p.nx * baseW, by: p.y, bz: p.z + p.nz * baseW,
        nx: p.nx * outerNOut, ny: outerNUp, nz: p.nz * outerNOut,
        uA: bodyUV * h / wallH, uB: 0, v: sRun[k] / 8,
      };
    });

    // End-caps on open runs so barriers close cleanly at junction mouths & flanks.
    if (!run.closed) {
      const addEndCap = (p: BarrierRun['points'][number], dirX: number, dirY: number, dirZ: number) => {
        const h = hAt(p);
        barrierBuilder.addFlatQuad(
          [p.x, p.y, p.z],
          [p.x, p.y + h, p.z],
          [p.x + p.nx * topW, p.y + h, p.z + p.nz * topW],
          [p.x + p.nx * baseW, p.y, p.z + p.nz * baseW],
          dirX, dirY, dirZ,
          [0, 0.12], [bodyUV, 0.12], [bodyUV, 0.18], [0, 0.18],
        );
      };
      if (capStart) {
        const p0 = pts[0], p1 = pts[1];
        addEndCap(p0, p0.x - p1.x, p0.y - p1.y, p0.z - p1.z);
      }
      if (capEnd) {
        const pLast = pts[nPts - 1], pPrev = pts[nPts - 2];
        addEndCap(pLast, pLast.x - pPrev.x, pLast.y - pPrev.y, pLast.z - pPrev.z);
      }
    }

    // Theme-specific 3D top rails, coping slabs, catch-fencing, and heritage bollards
    if (quarryBlocks) {
      emitPostsAlongRun(4.6, 0.02, wallH + 0.01, 0.014, 0.015, 0.024, new THREE.Color(0x625243), 0.07);
    } else if (portRail) {
      const dock = theme === 'harbour';
      const dark = new THREE.Color(dock ? 0x283338 : 0x264f72);
      emitRailBand(0.83, 1.04, 0.035, 0.21, dark);
      emitPostsAlongRun(dock ? 4.9 : 6.2, 0.43, 1.06, 0.13, 0.07, 0.11,
        new THREE.Color(dock ? 0xc79d46 : 0xa5b5bd), 0.28);
      if (dock) emitPostsAlongRun(4.9, 0.10, 0.51, 0.043, 0.061, 0.23, dark, 0.28);
    } else switch (solid!.trimStyle) {
      case 'shuto': {
        if (expresswayRail) {
          const galvanized = new THREE.Color(0xd0dae4);
          const seam = new THREE.Color(0x596775);
          emitRailBand(0.62, 0.98, 0.008, 0.19, galvanized);
          emitRailBand(0.745, 0.79, -0.019, 0.011, seam);
          emitPostsAlongRun(5.8, 0.27, 0.98, 0.20, 0.059, 0.093, seam, 0.31);
          emitPostsAlongRun(16, 0.641, 0.957, 0.01, 0.032, 0.048, seam);
          break;
        }
        const silver = new THREE.Color(0xd8e2ec);
        emitRailBand(wallH + 0.14, wallH + 0.22, 0.08, 0.18, silver);
        emitRailBand(wallH + 0.34, wallH + 0.42, 0.08, 0.18, silver);
        emitPostsAlongRun(4.0, wallH - 0.02, wallH + 0.44, 0.14, 0.055, 0.055, new THREE.Color(0x9aa6b4));
        break;
      }
      case 'harbour': {
        if (pilot === 'shinkai') {
          const rubber = new THREE.Color(0x252c2e);
          emitRailBand(wallH, wallH + 0.11, 0, topW + 0.046, rubber);
          emitPostsAlongRun(5.4, 0.14, wallH + 0.08, 0.024, 0.071, 0.255, rubber, 0.42);
          break;
        }
        // Heavy marine galvanized twin-pipe dock guardrail + chunky bolted stanchions + rubber coping lip
        const galv = new THREE.Color(0xcad4de);
        emitRailBand(wallH, wallH + 0.08, -0.02, topW + 0.05, new THREE.Color(0x3a424c));
        emitRailBand(wallH + 0.18, wallH + 0.26, 0.08, 0.20, galv);
        emitRailBand(wallH + 0.40, wallH + 0.48, 0.08, 0.20, galv);
        emitPostsAlongRun(3.5, wallH - 0.02, wallH + 0.52, 0.14, 0.075, 0.075, new THREE.Color(0x8894a2));
        break;
      }
      case 'metro': {
        if (stationRail) {
          const enamel = new THREE.Color(0xc99b38);
          const frame = new THREE.Color(0x364651);
          const screen = new THREE.Color(0x57717b);
          emitRailBand(1.10, 1.21, 0.028, 0.235, enamel);
          emitRailBand(0.42, 0.51, 0.055, 0.21, frame);
          emitRailBand(0.81, 0.87, 0.055, 0.21, frame);
          // Open lower screens catch the light in short slots. Keep the upper band clear for sightlines.
          emitPostsAlongRun(0.54, 0.49, 0.83, 0.13, 0.025, 0.18, screen, 0.15, 1.8);
          emitPostsAlongRun(4.2, 0.39, 1.20, 0.13, 0.078, 0.076, frame, 0.14);
          break;
        }
        // Dark-slate transit top rail + golden trim; adds open steel rail-trench / viaduct catch-fence on elevated or sunken runs
        emitRailBand(wallH, wallH + 0.08, 0.02, topW - 0.02, new THREE.Color(0xeab308));
        const isTrenchOrDeck = pts.some(p => p.y < -0.5 || p.y > 2.0);
        if (isTrenchOrDeck) {
          const fenceCol = new THREE.Color(0x8c98a8);
          emitPostsAlongRun(4.0, wallH + 0.06, wallH + 1.12, topW * 0.52, 0.055, 0.055, new THREE.Color(0x4c5664));
          emitRailBand(wallH + 0.42, wallH + 0.48, topW * 0.42, topW * 0.60, fenceCol);
          emitRailBand(wallH + 0.76, wallH + 0.82, topW * 0.42, topW * 0.60, fenceCol);
          emitRailBand(wallH + 1.06, wallH + 1.14, topW * 0.40, topW * 0.62, new THREE.Color(0xb8c4d2));
        } else {
          emitPostsAlongRun(6.0, wallH + 0.06, wallH + 0.30, topW * 0.5, 0.06, 0.06, new THREE.Color(0x646e7c));
        }
        break;
      }
      case 'dam': {
        if (hydroRail) {
          const steel = new THREE.Color(0x8298a6);
          emitRailBand(0.72, 0.83, 0.11, 0.25, steel);
          emitRailBand(1.13, 1.26, 0.08, 0.28, steel);
          emitPostsAlongRun(5.8, 0.48, 1.25, 0.18, 0.096, 0.11, new THREE.Color(0x465b6a), 0.24);
          break;
        }
        const darkSteel = new THREE.Color(0x8894a4);
        emitRailBand(wallH + 0.16, wallH + 0.26, 0.06, 0.20, darkSteel);
        emitPostsAlongRun(4.5, wallH - 0.02, wallH + 0.28, 0.14, 0.075, 0.075, new THREE.Color(0x6e7886));
        break;
      }
      case 'heritage': {
        if (villageFence) {
          // The raised canal spans use painted steel with the same section as the timber
          // town fence. Both seat on granite continuously through the abutments.
          const wood = new THREE.Color(0x713a2b), iron = new THREE.Color(0x345d59);
          const railTint = (y: number) => y > 1.3 || y < -1.2 ? iron : wood;
          emitRailBand(0.82, 1.02, 0.00, 0.237, p => railTint(p.y));
          emitPostsAlongRun(4.8, wallH - 0.018, 1.06, 0.131, 0.107, 0.11, railTint, 0.28);
          break;
        }
        // Overhanging dressed-granite coping slab + dark cast-iron heritage bollards every 6 m
        emitRailBand(wallH, wallH + 0.09, -0.04, topW + 0.04, new THREE.Color(0xd8d1c4));
        emitPostsAlongRun(6.0, wallH + 0.09, wallH + 0.44, topW * 0.5, 0.085, 0.085, new THREE.Color(0x2c3238));
        emitPostsAlongRun(6.0, wallH + 0.44, wallH + 0.50, topW * 0.5, 0.065, 0.065, new THREE.Color(0xcfa14e));
        break;
      }
      case 'cyber': {
        if (cityRailing) {
          const stainless = new THREE.Color(0xbdcdd6);
          emitRailBand(0.86, 1.01, 0.085, 0.233, stainless);
          emitPostsAlongRun(4.4, 0.42, 0.94, 0.159, 0.043, 0.046, stainless, 0.25);
          break;
        }
        // Sleek dark brushed-steel cap rail along top edge
        emitRailBand(wallH, wallH + 0.07, 0.04, topW - 0.04, new THREE.Color(0xa6b2c2));
        break;
      }
    }
  }

  // 3. Theme-specific road-edge accent strip (omitted when null, e.g. historic 'heritage' Old Town!)
  if (bv.accent && !mountainRail && !cityRailing && !expresswayRail && !portRail &&
    !stationRail && pilot !== 'arashi' && pilot !== 'kazan') {
    const { leftHex, rightHex, stripOffset, stripH } = bv.accent;
    const accentColor = new THREE.Color(run.side === -1 ? leftHex : rightHex);
    emitStrip(accentBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      return {
        ax: p.x - p.nx * ACCENT_INSET, ay: p.y + h - stripOffset, az: p.z - p.nz * ACCENT_INSET,
        bx: p.x - p.nx * ACCENT_INSET, by: p.y + h - stripOffset + stripH, bz: p.z - p.nz * ACCENT_INSET,
        nx: -p.nx, ny: 0, nz: -p.nz,
        uA: 0, uB: 1, v: sRun[k],
      };
    }, accentColor);
  }

  // 4. Reflector delineators (spaced per theme; stop >= 2 m before open run ends)
  const dStep = bv.delineator.spacing;
  const dStart = run.closed ? 0 : OPEN_DELINEATOR_MARGIN;
  const dEnd = run.closed ? totalLen - 2.0 : totalLen - OPEN_DELINEATOR_MARGIN;
  if (dStart <= dEnd) {
    let seg = 0;
    const amber = run.side === -1;
    for (let d = dStart; d <= dEnd + 1e-6; d += dStep) {
      const clampedD = Math.min(dEnd, d);
      while (seg + 1 < segCount && sRun[seg + 1] < clampedD) seg++;
      const a = pts[seg];
      const b = pts[(seg + 1) % nPts];
      const span = sRun[seg + 1] - sRun[seg];
      const f = span > 1e-9 ? (clampedD - sRun[seg]) / span : 0;
      let nx = a.nx + (b.nx - a.nx) * f;
      let nz = a.nz + (b.nz - a.nz) * f;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      const dx = a.x + (b.x - a.x) * f;
      const dy = a.y + (b.y - a.y) * f;
      const dz = a.z + (b.z - a.z) * f;
      const dh = barrierHeightAt(dx, dy, dz, H, crossing);
      delineators.push({
        x: dx,
        y: dy,
        z: dz,
        nx,
        nz,
        amber,
        mountY: villageFence ? 0.92 : cityRailing ? 0.25 : expresswayRail ? 0.86
          : portRail ? 0.93 : quarryBlocks || hydroRail || stationRail ? wallH - 0.16 : Math.min(0.74, dh - 0.14),
        ...(villageFence ? { mountOut: 0.014 } : portRail ? { mountOut: 0.035 } : {}),
      });
    }
  }
}

/** Builds placeholder precast concrete Jersey barricade blocks at blocked side streets (and mounts amber reflectors). */
export function buildPlaceholderBarricadeBlocks(
  placements: readonly BlockedBarricadePlacement[],
  delineators: DelineatorSample[],
): THREE.BufferGeometry | null {
  if (placements.length === 0) return null;
  const b = new GeoBuilder(false);
  const H = 1.15;
  const BASE_D = 0.78;
  const TOP_IN = 0.2;
  const TOP_OUT = 0.58;
  const GAP = 0.18;

  for (const p of placements) {
    const dx = p.dirX, dz = p.dirZ;
    const rx = -dz, rz = dx;
    const usableW = Math.max(2.0, p.width - 0.7);
    const count = Math.max(2, Math.round(usableW / 2.8));
    const blockW = (usableW - GAP * (count - 1)) / count;
    const leftEdge = -usableW * 0.5;

    for (let k = 0; k < count; k++) {
      const l0 = leftEdge + k * (blockW + GAP);
      const l1 = l0 + blockW;
      const pt = (lat: number, depth: number, yOff: number): [number, number, number] => [
        p.x + dx * depth + rx * lat,
        p.y + yOff,
        p.z + dz * depth + rz * lat,
      ];
      // Front sloped face (facing junction along -dir)
      b.addFlatQuad(pt(l0, 0, 0), pt(l1, 0, 0), pt(l1, TOP_IN, H), pt(l0, TOP_IN, H), -dx, 0.18, -dz, [0, 0.1], [0, 0.45], [1, 0.45], [1, 0.1]);
      // Top coping
      b.addFlatQuad(pt(l0, TOP_IN, H), pt(l1, TOP_IN, H), pt(l1, TOP_OUT, H), pt(l0, TOP_OUT, H), 0, 1, 0, [0.92, 0.1], [0.92, 0.45], [1, 0.45], [1, 0.1]);
      // Back sloped face
      b.addFlatQuad(pt(l1, BASE_D, 0), pt(l0, BASE_D, 0), pt(l0, TOP_OUT, H), pt(l1, TOP_OUT, H), dx, 0.18, dz, [0, 0.1], [0, 0.45], [1, 0.45], [1, 0.1]);
      // Left & right end caps
      b.addFlatQuad(pt(l0, 0, 0), pt(l0, TOP_IN, H), pt(l0, TOP_OUT, H), pt(l0, BASE_D, 0), -rx, 0, -rz, [0, 0.12], [1, 0.12], [1, 0.18], [0, 0.18]);
      b.addFlatQuad(pt(l1, BASE_D, 0), pt(l1, TOP_OUT, H), pt(l1, TOP_IN, H), pt(l1, 0, 0), rx, 0, rz, [0, 0.12], [1, 0.12], [1, 0.18], [0, 0.18]);

      // Mount an amber reflector delineator on the front upper face of each block (reuses reflector InstancedMeshes).
      const midLat = 0.5 * (l0 + l1);
      const frontDepth = TOP_IN * (0.74 / H);
      delineators.push({
        x: p.x + dx * frontDepth + rx * midLat,
        y: p.y,
        z: p.z + dz * frontDepth + rz * midLat,
        nx: dx,
        nz: dz,
        amber: true,
      });
    }
  }
  return b.empty ? null : b.build();
}

/** Builds translucent tinted glass panels + brushed-steel H-posts atop 1.2 m barriers on edges with visualBarrierStyle: 'soundwall'. */
export function buildSoundwallGeometries(
  route: NetworkRoute,
  H: number,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  shinkai = false,
): { glass: THREE.BufferGeometry; posts: THREE.BufferGeometry } | null {
  const glass = new GeoBuilder(false);
  const posts = new GeoBuilder(false);
  const wallCenterShift = shinkai ? 0.29 : BARRIER_TOP_W * 0.5;
  const glassTop = shinkai ? 2.15 : H + SOUNDWALL_GLASS_H;
  const railH = 0.08;
  const railW = 0.1;

  const crossing = route.definition.startArea?.crossing;
  for (const edge of route.compiledEdges) {
    if (edge.definition.visualBarrierStyle !== 'soundwall') continue;
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const baseProfile = route.definition.profiles[edge.definition.profile];

    for (const side of [-1, 1] as const) {
      if (side === -1 ? !baseProfile.leftBarrier : !baseProfile.rightBarrier) continue;
      const gaps = edge.barrierGaps.filter(g => g.side === side);
      const intervals = subtractIntervals(0, edge.length, gaps);
      for (const [u0, u1] of intervals) {
        const us: number[] = [u0];
        for (let i = 0; i < edge.sampleCount; i++) {
          const u = edge.sampleU[i];
          if (u > u0 + 1e-5 && u < u1 - 1e-5) us.push(u);
        }
        us.push(u1);

        // Glass ribbon (y = H .. H + SOUNDWALL_GLASS_H)
        const botIdx: number[] = [];
        const topIdx: number[] = [];
        const rTopIn: number[] = [];
        const rTopOut: number[] = [];
        const rBotIn: number[] = [];
        const rBotOut: number[] = [];
        const normals: [number, number][] = [];

        for (let k = 0; k < us.length; k++) {
          const s = sampleCompiledEdge(edge, us[k], sampleLanes);
          const rx = -s.tz, rz = s.tx;
          const bOff = side === -1 ? s.lOff : s.rOff;
          const lat = bOff + side * wallCenterShift;
          const px = s.x + rx * lat;
          const pz = s.z + rz * lat;
          const inNx = -rx * side;
          const inNz = -rz * side;
          normals.push([inNx, inNz]);

          const h = shinkai ? 0.44 : barrierHeightAt(px, s.y, pz, H, crossing);
          botIdx.push(glass.addVert(px, s.y + h, pz, inNx, 0, inNz, 0, us[k] / 4));
          topIdx.push(glass.addVert(px, s.y + glassTop, pz, inNx, 0, inNz, 1, us[k] / 4));

          const yBot = s.y + glassTop;
          const yTop = yBot + railH;
          const hw = railW * 0.5;
          rBotIn.push(posts.addVert(px + inNx * hw, yBot, pz + inNz * hw, 0, 1, 0, 0, 0));
          rBotOut.push(posts.addVert(px - inNx * hw, yBot, pz - inNz * hw, 0, 1, 0, 1, 0));
          rTopIn.push(posts.addVert(px + inNx * hw, yTop, pz + inNz * hw, 0, 1, 0, 0, 0));
          rTopOut.push(posts.addVert(px - inNx * hw, yTop, pz - inNz * hw, 0, 1, 0, 1, 0));
        }

        for (let k = 0; k < us.length - 1; k++) {
          const [nx0, nz0] = normals[k];
          const [nx1, nz1] = normals[k + 1];
          const mx = nx0 + nx1, mz = nz0 + nz1;
          glass.pushQuadIndices(botIdx[k], topIdx[k], topIdx[k + 1], botIdx[k + 1], mx, 0, mz);
          // Slim steel top cap rail (top, inner, outer faces)
          posts.pushQuadIndices(rTopIn[k], rTopOut[k], rTopOut[k + 1], rTopIn[k + 1], 0, 1, 0);
          posts.pushQuadIndices(rBotIn[k], rTopIn[k], rTopIn[k + 1], rBotIn[k + 1], mx, 0, mz);
          posts.pushQuadIndices(rTopOut[k], rBotOut[k], rBotOut[k + 1], rTopOut[k + 1], -mx, 0, -mz);
        }

        // Brushed-steel vertical H-posts every 4 m along the interval
        const span = u1 - u0;
        const postCount = Math.max(2, Math.round(span / (shinkai ? 7.5 : SOUNDWALL_POST_SPACING)) + 1);
        for (let p = 0; p < postCount; p++) {
          const u = u0 + (span * p) / (postCount - 1);
          const s = sampleCompiledEdge(edge, u, sampleLanes);
          const rx = -s.tz, rz = s.tx;
          const bOff = side === -1 ? s.lOff : s.rOff;
          const lat = bOff + side * wallCenterShift;
          const px = s.x + rx * lat;
          const pz = s.z + rz * lat;
          const yaw = Math.atan2(s.tx, s.tz);
          const h = shinkai ? 0.44 : barrierHeightAt(px, s.y, pz, H, crossing);
          const postH = glassTop + railH - h;
          posts.addOrientedBox(px, s.y + h + postH * 0.5, pz, yaw, shinkai ? 0.10 : 0.14, postH, 0.12);
        }
      }
    }
  }

  if (glass.empty) return null;
  return { glass: glass.build(), posts: posts.build() };
}

/** Splits a BarrierRun seamlessly at shared vertices whenever per-edge barrierTheme overrides change. */
export function splitBarrierRunByTheme(
  run: BarrierRun,
  overrideEdges: readonly { edge: CompiledEdge; theme: BarrierTheme; maxHalfW: number }[],
  defaultTheme: BarrierTheme,
): { run: BarrierRun; theme: BarrierTheme; capStart: boolean; capEnd: boolean }[] {
  if (overrideEdges.length === 0 || run.points.length < 2) {
    return [{ run, theme: defaultTheme, capStart: true, capEnd: true }];
  }

  const themeAt = (p: BarrierRun['points'][number]): BarrierTheme => {
    for (const ov of overrideEdges) {
      const e = ov.edge;
      const maxR2 = (ov.maxHalfW + 2.2) ** 2;
      for (let i = 0; i < e.sampleCount; i++) {
        const dx = p.x - e.px[i];
        const dz = p.z - e.pz[i];
        if (dx * dx + dz * dz <= maxR2 && Math.abs(p.y - e.py[i]) <= 2.6) {
          return ov.theme;
        }
      }
    }
    return defaultTheme;
  };

  const pts = run.points;
  const n = pts.length;
  const themes = new Array<BarrierTheme>(n);
  let allSame = true;
  for (let i = 0; i < n; i++) {
    themes[i] = themeAt(pts[i]);
    if (i > 0 && themes[i] !== themes[0]) allSame = false;
  }
  if (allSame) return [{ run, theme: themes[0], capStart: true, capEnd: true }];

  // Walk contiguous runs of identical themes, sharing exact transition vertices so adjacent borders meet seamlessly.
  const segments: { run: BarrierRun; theme: BarrierTheme; capStart: boolean; capEnd: boolean }[] = [];
  const totalSegs = run.closed ? n : n - 1;
  let segStart = 0;
  while (segStart < totalSegs) {
    const segTheme = themes[segStart];
    let segEnd = segStart + 1;
    while (segEnd < totalSegs && themes[segEnd] === segTheme) segEnd++;
    const subPts: BarrierRun['points'][number][] = [];
    for (let k = segStart; k <= segEnd; k++) subPts.push(pts[k % n]);
    if (subPts.length >= 2) {
      segments.push({
        run: { side: run.side, closed: false, points: subPts },
        theme: segTheme,
        capStart: !run.closed && segStart === 0,
        capEnd: !run.closed && segEnd === totalSegs,
      });
    }
    segStart = segEnd;
  }
  return segments;
}
