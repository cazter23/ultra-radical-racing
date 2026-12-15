// Daytime street-road renderer for 3D NetworkRoute tracks with presentation: 'city'.
// Browser-only (Three.js + DOM canvas textures via streetStyle.ts). Keeps the whole street layer <= 10 draw calls.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import { buildRouteGroundMesh } from './routeGround';
import { createSection, type BarrierRun, type Lane } from './route';
import {
  buildStartCheckerStrip,
  buildStartGantry,
  CONCRETE_SLAB,
  createStreetMaterials,
  CYAN,
  MAGENTA,
  REFLECTOR_AMBER,
  REFLECTOR_WHITE,
  setTrackMaterialRefs,
} from './streetStyle';
import { TRACK } from './trackConfig';

const KERB_W = 0.4;
const KERB_Y_OUTER = 0.085;
const KERB_Y_INNER = 0.012;
const BARRIER_TOP_W = 0.38;
const BARRIER_BASE_W = 0.56;
const ACCENT_INSET = 0.025;
const OPEN_DELINEATOR_MARGIN = 2.5; // >= 2 m clearance from open barrier run ends
const DASH_PERIOD = 9.0; // matches trackMesh.ts 9 m dash / 9 m gap
const MOUTH_DASH_SETBACK = 4.0; // m clear before junction mouths for lane dashes
const MOUTH_DOUBLE_YELLOW_SETBACK = 2.35; // stops cleanly at the back of the stop bar
const STOP_BAR_SETBACK = 2.0; // m before junction mouth
const STOP_BAR_HALF_LEN = 0.325; // 0.65 m longitudinal stop-bar thickness
const SOUNDWALL_GLASS_H = 1.3; // m above 1.2 m concrete barrier (y = 1.2..2.5 m)
const SOUNDWALL_POST_SPACING = 4.0; // matches 4 m precast barrier joints
const CROSSING_KERB_H = 0.45; // low concrete kerb over the boulevard crossing (glass panels extend down to it)
const BLOCKED_APRON_EXTRA = 2.0; // matches routeGround.ts / C1A-DESIGN §1.3

type CrossingSpan = { z: number; pierX: number };

function barrierHeightAt(x: number, y: number, z: number, H: number, crossing?: CrossingSpan): number {
  if (crossing && y > 4 && Math.abs(z - crossing.z) < 12 && Math.abs(x) <= crossing.pierX) {
    return Math.min(H, CROSSING_KERB_H);
  }
  return H;
}

export interface NetworkCityMeshOptions {
  /**
   * When false, omits placeholder concrete barricade blocks on BlockedSideStreet arms
   * so an external city/prop pack (C1a-5) can supply authored roadworks/bollards/truck props.
   * Defaults to true.
   */
  placeholderBarricades?: boolean;
  /**
   * When false, omits simple sunlit-concrete slab/pier viaduct geometry so an external
   * city pack viaduct kit can replace it. Defaults to true.
   */
  placeholderViaducts?: boolean;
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

/** Lightweight indexed geometry accumulator with winding guaranteed to face desired normals. */
class GeoBuilder {
  readonly pos: number[] = [];
  readonly norm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  constructor(readonly withColor = false) {}

  get empty() {
    return this.idx.length === 0;
  }

  addVert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
    r = 1, g = 1, b = 1,
  ): number {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.norm.push(nx, ny, nz);
    this.uv.push(u, v);
    if (this.withColor) this.col.push(r, g, b);
    return i;
  }

  /** Appends quad (a, b, c, d) oriented so face normal aligns with (dnx, dny, dnz). */
  pushQuadIndices(a: number, b: number, c: number, d: number, dnx: number, dny: number, dnz: number) {
    const ax = this.pos[a * 3], ay = this.pos[a * 3 + 1], az = this.pos[a * 3 + 2];
    const ux = this.pos[b * 3] - ax, uy = this.pos[b * 3 + 1] - ay, uz = this.pos[b * 3 + 2] - az;
    const vx = this.pos[c * 3] - ax, vy = this.pos[c * 3 + 1] - ay, vz = this.pos[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (cx * dnx + cy * dny + cz * dnz >= 0) {
      this.idx.push(a, b, c, a, c, d);
    } else {
      this.idx.push(a, c, b, a, d, c);
    }
  }

  /** Appends a flat oriented quad with fresh vertices and analytical normal. */
  addFlatQuad(
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number],
    dnx: number, dny: number, dnz: number,
    uvA: readonly [number, number] = [0, 0],
    uvB: readonly [number, number] = [1, 0],
    uvC: readonly [number, number] = [1, 1],
    uvD: readonly [number, number] = [0, 1],
    color?: THREE.Color,
  ) {
    const l = Math.hypot(dnx, dny, dnz) || 1;
    const nx = dnx / l, ny = dny / l, nz = dnz / l;
    const cr = color ? color.r : 1, cg = color ? color.g : 1, cb = color ? color.b : 1;
    const ia = this.addVert(a[0], a[1], a[2], nx, ny, nz, uvA[0], uvA[1], cr, cg, cb);
    const ib = this.addVert(b[0], b[1], b[2], nx, ny, nz, uvB[0], uvB[1], cr, cg, cb);
    const ic = this.addVert(c[0], c[1], c[2], nx, ny, nz, uvC[0], uvC[1], cr, cg, cb);
    const id = this.addVert(d[0], d[1], d[2], nx, ny, nz, uvD[0], uvD[1], cr, cg, cb);
    this.pushQuadIndices(ia, ib, ic, id, nx, ny, nz);
  }

  /** Appends a closed axis-aligned-in-local-frame box at (cx, cy, cz) with yaw around Y. */
  addOrientedBox(
    cx: number, cy: number, cz: number,
    yaw: number,
    sx: number, sy: number, sz: number,
  ) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // Local +X = (cos, 0, -sin), local +Z = (sin, 0, cos) — matches THREE.Object3D rotation.y = yaw.
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cos + lz * sin,
      cy + ly,
      cz - lx * sin + lz * cos,
    ];
    const p000 = pt(-hx, -hy, -hz), p100 = pt(hx, -hy, -hz), p110 = pt(hx, hy, -hz), p010 = pt(-hx, hy, -hz);
    const p001 = pt(-hx, -hy, hz), p101 = pt(hx, -hy, hz), p111 = pt(hx, hy, hz), p011 = pt(-hx, hy, hz);
    this.addFlatQuad(p001, p101, p111, p011, sin, 0, cos);
    this.addFlatQuad(p100, p000, p010, p110, -sin, 0, -cos);
    this.addFlatQuad(p101, p100, p110, p111, cos, 0, -sin);
    this.addFlatQuad(p000, p001, p011, p010, -cos, 0, sin);
    this.addFlatQuad(p011, p111, p110, p010, 0, 1, 0);
    this.addFlatQuad(p000, p100, p101, p001, 0, -1, 0);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.withColor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** Builds world-space UV asphalt across all physical edges, junction patches, blocked aprons and visual stubs (1 draw call). */
function buildAsphaltGeometry(route: NetworkRoute): THREE.BufferGeometry {
  const ground = buildRouteGroundMesh(route);
  const stubPos: number[] = [];
  const stubIdx: number[] = [];
  const baseVertCount = ground.vertices.length / 3;

  for (const junc of route.junctions) {
    for (const arm of junc.blockedArms) {
      const apronDepth = arm.barricadeSetback + BLOCKED_APRON_EXTRA;
      if (arm.visualLength <= apronDepth + 0.05) continue;
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const rx = -dz;
      const rz = dx;
      const hw = arm.width * 0.5;
      const ox = arm.origin[0];
      const oz = arm.origin[2];
      const d0 = apronDepth;
      const d1 = arm.visualLength;
      const b = baseVertCount + stubPos.length / 3;
      stubPos.push(
        ox + dx * d0 - rx * hw, junc.y, oz + dz * d0 - rz * hw,
        ox + dx * d0 + rx * hw, junc.y, oz + dz * d0 + rz * hw,
        ox + dx * d1 - rx * hw, junc.y, oz + dz * d1 - rz * hw,
        ox + dx * d1 + rx * hw, junc.y, oz + dz * d1 + rz * hw,
      );
      stubIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const totalVertFloats = ground.vertices.length + stubPos.length;
  const vertices = new Float32Array(totalVertFloats);
  vertices.set(ground.vertices, 0);
  if (stubPos.length > 0) vertices.set(stubPos, ground.vertices.length);

  const indices = new Uint32Array(ground.indices.length + stubIdx.length);
  indices.set(ground.indices, 0);
  if (stubIdx.length > 0) indices.set(stubIdx, ground.indices.length);

  // World-space XZ UVs tiled at 12 m (matching roadTexture()) so seams across edges & junction patches never jump.
  const vertCount = totalVertFloats / 3;
  const uvs = new Float32Array(vertCount * 2);
  const wearUvs = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    // Project only at build time; geometry and collision vertices stay unchanged.
    const p = route.project(vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]);
    wearUvs[i * 2] = (p?.lateral ?? 0) / 12;
    wearUvs[i * 2 + 1] = (p?.s ?? 0) / 48;
    uvs[i * 2] = vertices[i * 3] / 12;
    uvs[i * 2 + 1] = vertices[i * 3 + 2] / 12;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.BufferAttribute(wearUvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

interface DelineatorSample {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  amber: boolean;
  mountY?: number;
}

/** Emits kerbs, 1.2 m precast Jersey barriers (with end caps), accent strips, and 10 m delineator samples for every BarrierRun. */
function appendBarrierRunVisuals(
  run: BarrierRun,
  H: number,
  kerbBuilder: GeoBuilder,
  barrierBuilder: GeoBuilder,
  accentBuilder: GeoBuilder,
  delineators: DelineatorSample[],
  crossing?: CrossingSpan,
): void {
  const pts = run.points;
  const nPts = pts.length;
  if (nPts < 2) return;
  const segCount = run.closed ? nPts : nPts - 1;
  const vertRows = segCount + 1;

  // Cumulative 3D arc length along the run for seamless UV tiling and 10 m delineator placement.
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
    color?: THREE.Color,
  ) => {
    const cr = color ? color.r : 1, cg = color ? color.g : 1, cb = color ? color.b : 1;
    const rowA = new Int32Array(vertRows);
    const rowB = new Int32Array(vertRows);
    const rowNx = new Float32Array(vertRows);
    const rowNy = new Float32Array(vertRows);
    const rowNz = new Float32Array(vertRows);
    for (let k = 0; k < vertRows; k++) {
      const r = sampleRow(k);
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

  // 2. Precast concrete Jersey barrier (lowered to a kerb over an authored boulevard crossing)
  const hAt = (p: BarrierRun['points'][number]) => barrierHeightAt(p.x, p.y, p.z, H, crossing);
  emitStrip(barrierBuilder, (k) => {
    const p = pts[k % nPts];
    const h = hAt(p);
    return {
      ax: p.x, ay: p.y, az: p.z,
      bx: p.x, by: p.y + h, bz: p.z,
      nx: -p.nx, ny: 0, nz: -p.nz,
      uA: 0, uB: h / H, v: sRun[k] / 8,
    };
  });

  emitStrip(barrierBuilder, (k) => {
    const p = pts[k % nPts];
    const h = hAt(p);
    return {
      ax: p.x, ay: p.y + h, az: p.z,
      bx: p.x + p.nx * BARRIER_TOP_W, by: p.y + h, bz: p.z + p.nz * BARRIER_TOP_W,
      nx: 0, ny: 1, nz: 0,
      uA: 0.92, uB: 1.0, v: sRun[k] / 8,
    };
  });

  emitStrip(barrierBuilder, (k) => {
    const p = pts[k % nPts];
    const h = hAt(p);
    const outerSlopeLen = Math.hypot(h, BARRIER_BASE_W - BARRIER_TOP_W);
    const outerNOut = h / outerSlopeLen;
    const outerNUp = (BARRIER_BASE_W - BARRIER_TOP_W) / outerSlopeLen;
    return {
      ax: p.x + p.nx * BARRIER_TOP_W, ay: p.y + h, az: p.z + p.nz * BARRIER_TOP_W,
      bx: p.x + p.nx * BARRIER_BASE_W, by: p.y, bz: p.z + p.nz * BARRIER_BASE_W,
      nx: p.nx * outerNOut, ny: outerNUp, nz: p.nz * outerNOut,
      uA: h / H, uB: 0, v: sRun[k] / 8,
    };
  });

  // Flat concrete end-caps on open runs so barriers close cleanly at junction mouths & flanks.
  if (!run.closed) {
    const addEndCap = (p: BarrierRun['points'][number], dirX: number, dirY: number, dirZ: number) => {
      const h = hAt(p);
      barrierBuilder.addFlatQuad(
        [p.x, p.y, p.z],
        [p.x, p.y + h, p.z],
        [p.x + p.nx * BARRIER_TOP_W, p.y + h, p.z + p.nz * BARRIER_TOP_W],
        [p.x + p.nx * BARRIER_BASE_W, p.y, p.z + p.nz * BARRIER_BASE_W],
        dirX, dirY, dirZ,
        [0, 0.12], [1, 0.12], [1, 0.18], [0, 0.18],
      );
    };
    const p0 = pts[0], p1 = pts[1];
    addEndCap(p0, p0.x - p1.x, p0.y - p1.y, p0.z - p1.z);
    const pLast = pts[nPts - 1], pPrev = pts[nPts - 2];
    addEndCap(pLast, pLast.x - pPrev.x, pLast.y - pPrev.y, pLast.z - pPrev.z);
  }

  // 3. Thin cyan/magenta accent line recessed 2.5 cm inward near the upper concrete lip
  const accentColor = new THREE.Color(run.side === -1 ? CYAN : MAGENTA);
  emitStrip(accentBuilder, (k) => {
    const p = pts[k % nPts];
    const h = hAt(p);
    return {
      ax: p.x - p.nx * ACCENT_INSET, ay: p.y + h - 0.16, az: p.z - p.nz * ACCENT_INSET,
      bx: p.x - p.nx * ACCENT_INSET, by: p.y + h - 0.11, bz: p.z - p.nz * ACCENT_INSET,
      nx: -p.nx, ny: 0, nz: -p.nz,
      uA: 0, uB: 1, v: sRun[k],
    };
  }, accentColor);

  // 4. 10 m reflector delineators (stop >= 2 m before open run ends)
  const dStart = run.closed ? 0 : OPEN_DELINEATOR_MARGIN;
  const dEnd = run.closed ? totalLen - 2.0 : totalLen - OPEN_DELINEATOR_MARGIN;
  if (dStart <= dEnd) {
    let seg = 0;
    const amber = run.side === -1;
    for (let d = dStart; d <= dEnd + 1e-6; d += 10) {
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
        mountY: Math.min(0.74, dh - 0.14),
      });
    }
  }
}

/** Builds placeholder precast concrete Jersey barricade blocks at blocked side streets (and mounts amber reflectors). */
function buildPlaceholderBarricadeBlocks(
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

/** Subtracts sorted/unsorted intervals from [uMin, uMax], returning remaining intervals >= minLen. */
function subtractIntervals(
  uMin: number,
  uMax: number,
  gaps: readonly { startU: number; endU: number }[],
  minLen = 0.05,
): [number, number][] {
  if (uMax - uMin < minLen) return [];
  const sorted = [...gaps].sort((a, b) => a.startU - b.startU);
  const out: [number, number][] = [];
  let cursor = uMin;
  for (const g of sorted) {
    if (g.endU <= cursor) continue;
    if (g.startU >= uMax) break;
    if (g.startU > cursor + minLen) out.push([cursor, Math.min(uMax, g.startU)]);
    cursor = Math.max(cursor, g.endU);
  }
  if (uMax - cursor >= minLen) out.push([cursor, uMax]);
  return out;
}

interface EdgeSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  lw: number;
  rw: number;
  lOff: number;
  rOff: number;
  lanes: readonly Lane[];
}

function sampleCompiledEdge(edge: CompiledEdge, u: number, sampleLanes: readonly (readonly Lane[])[]): EdgeSample {
  const cu = Math.min(edge.length, Math.max(0, u));
  let lo = 0, hi = edge.sampleCount - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (edge.sampleU[mid] <= cu) lo = mid;
    else hi = mid;
  }
  const span = edge.sampleU[hi] - edge.sampleU[lo];
  const f = span > 1e-12 ? (cu - edge.sampleU[lo]) / span : 0;
  let tx = edge.planTx[lo] + (edge.planTx[hi] - edge.planTx[lo]) * f;
  let tz = edge.planTz[lo] + (edge.planTz[hi] - edge.planTz[lo]) * f;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;

  const lanesA = sampleLanes[lo];
  const lanesB = sampleLanes[hi];
  let lanes: readonly Lane[];
  if (f <= 1e-6 || lanesA === lanesB) {
    lanes = lanesA;
  } else if (f >= 1 - 1e-6) {
    lanes = lanesB;
  } else {
    lanes = lanesA.map(la => {
      const lb = lanesB.find(b => b.id === la.id) ?? la;
      return { id: la.id, centre: la.centre + (lb.centre - la.centre) * f, direction: la.direction };
    });
  }

  return {
    x: edge.px[lo] + (edge.px[hi] - edge.px[lo]) * f,
    y: edge.py[lo] + (edge.py[hi] - edge.py[lo]) * f,
    z: edge.pz[lo] + (edge.pz[hi] - edge.pz[lo]) * f,
    tx,
    tz,
    lw: edge.leftWidths[lo] + (edge.leftWidths[hi] - edge.leftWidths[lo]) * f,
    rw: edge.rightWidths[lo] + (edge.rightWidths[hi] - edge.rightWidths[lo]) * f,
    lOff: edge.leftRibbonOffsets[lo] + (edge.leftRibbonOffsets[hi] - edge.leftRibbonOffsets[lo]) * f,
    rOff: edge.rightRibbonOffsets[lo] + (edge.rightRibbonOffsets[hi] - edge.rightRibbonOffsets[lo]) * f,
    lanes,
  };
}

/** Emits a flat road-marking ribbon along a CompiledEdge over [u0, u1], sampling exact intermediate edge vertices. */
function appendEdgeStripe(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u0: number,
  u1: number,
  latRange: (s: EdgeSample) => readonly [number, number] | null,
  yLift = 0.018,
): void {
  if (u1 - u0 < 0.04) return;
  const us: number[] = [u0];
  for (let i = 0; i < edge.sampleCount; i++) {
    const u = edge.sampleU[i];
    if (u > u0 + 1e-5 && u < u1 - 1e-5) us.push(u);
  }
  us.push(u1);

  const rowA: number[] = [];
  const rowB: number[] = [];
  for (let k = 0; k < us.length; k++) {
    const s = sampleCompiledEdge(edge, us[k], sampleLanes);
    const range = latRange(s);
    if (!range) return;
    const [la, lb] = range;
    const rx = -s.tz, rz = s.tx;
    rowA.push(builder.addVert(s.x + rx * la, s.y + yLift, s.z + rz * la, 0, 1, 0, 0, us[k]));
    rowB.push(builder.addVert(s.x + rx * lb, s.y + yLift, s.z + rz * lb, 0, 1, 0, 1, us[k]));
  }
  for (let k = 0; k < us.length - 1; k++) {
    builder.pushQuadIndices(rowA[k], rowB[k], rowB[k + 1], rowA[k + 1], 0, 1, 0);
  }
}

/** Copy of the lane samples with every lane running forward. For paint only: route and AI lane metadata stay as authored. */
function oneWayPaintLanes(lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>) {
  const painted = new Map<string, readonly (readonly Lane[])[]>();
  for (const [id, samples] of lanesByEdge) {
    painted.set(id, samples.map(lanes => lanes.map(l => ({ ...l, direction: 1 as const }))));
  }
  return painted;
}

/** Emits all street road markings: edge lines, white lane dashes, double-yellow opposing dividers, stop bars & stub dashes. */
function appendAllMarkings(
  route: NetworkRoute,
  yellowBuilder: GeoBuilder,
  whiteBuilder: GeoBuilder,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
): void {
  const internalVia = new Set(route.junctions.flatMap(j => j.internalViaEdgeIds));
  const startMouthSetback = new Map<string, number>();
  const endMouthSetback = new Map<string, number>();

  for (const junc of route.junctions) {
    for (const app of junc.definition.approaches) {
      const sb = app.setback ?? 0;
      if (app.attach === 'start') {
        startMouthSetback.set(app.edgeId, Math.max(startMouthSetback.get(app.edgeId) ?? 0, sb));
      } else {
        endMouthSetback.set(app.edgeId, Math.max(endMouthSetback.get(app.edgeId) ?? 0, sb));
      }
    }
  }

  for (const edge of route.compiledEdges) {
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const isInternal = internalVia.has(edge.id);
    const hasStartMouth = startMouthSetback.has(edge.id);
    const hasEndMouth = endMouthSetback.has(edge.id);
    const uEdgeStart = hasStartMouth ? startMouthSetback.get(edge.id)! : 0;
    const uEdgeEnd = hasEndMouth ? edge.length - endMouthSetback.get(edge.id)! : edge.length;
    if (uEdgeEnd - uEdgeStart < 0.05) continue;

    const firstLanes = sampleLanes[0];
    const allReverse = firstLanes.length > 0 && firstLanes.every(l => l.direction === -1);

    // 1. Edge lines: yellow on left, white on right; break cleanly across barrierGaps and junction mouths.
    for (const side of [-1, 1] as const) {
      const gaps = edge.barrierGaps.filter(g => g.side === side);
      const intervals = subtractIntervals(uEdgeStart, uEdgeEnd, gaps);
      const isYellow = allReverse ? side === 1 : side === -1;
      const target = isYellow ? yellowBuilder : whiteBuilder;
      const latRange = side === -1
        ? (s: EdgeSample): readonly [number, number] => [-s.lw + 0.3, -s.lw + 0.56]
        : (s: EdgeSample): readonly [number, number] => [s.rw - 0.56, s.rw - 0.3];
      for (const [a, b] of intervals) {
        appendEdgeStripe(target, edge, sampleLanes, a, b, latRange, 0.018);
      }
    }

    if (isInternal) continue;

    // 2. Lane dividers: white dashes between same-direction lanes (stopping 4 m before mouths),
    //    double solid yellow between opposite-direction lanes.
    const dashMin = hasStartMouth ? uEdgeStart + MOUTH_DASH_SETBACK : uEdgeStart;
    const dashMax = hasEndMouth ? uEdgeEnd - MOUTH_DASH_SETBACK : uEdgeEnd;
    const dblMin = hasStartMouth ? uEdgeStart + MOUTH_DOUBLE_YELLOW_SETBACK : uEdgeStart;
    const dblMax = hasEndMouth ? uEdgeEnd - MOUTH_DOUBLE_YELLOW_SETBACK : uEdgeEnd;

    const pairs = new Map<string, readonly [string, string]>();
    for (let i = 0; i < edge.sampleCount; i++) {
      const lanes = sampleLanes[i];
      for (let k = 1; k < lanes.length; k++) {
        pairs.set(`${lanes[k - 1].id}/${lanes[k].id}`, [lanes[k - 1].id, lanes[k].id]);
      }
    }

    for (const [idA, idB] of pairs.values()) {
      const pairInfo = (lanes: readonly Lane[]) => {
        const k = lanes.findIndex(l => l.id === idA);
        if (k < 0 || lanes[k + 1]?.id !== idB) return null;
        return {
          centre: 0.5 * (lanes[k].centre + lanes[k + 1].centre),
          sameDir: lanes[k].direction === lanes[k + 1].direction,
        };
      };

      // Walk contiguous runs along sample segments where (idA, idB) remain adjacent with constant direction relation.
      let seg = 0;
      const segCount = edge.sampleCount - 1;
      while (seg < segCount) {
        const info0 = pairInfo(sampleLanes[seg]);
        const info1 = pairInfo(sampleLanes[seg + 1]);
        if (!info0 || !info1 || info0.sameDir !== info1.sameDir) {
          seg++;
          continue;
        }
        const sameDir = info0.sameDir;
        const runStart = edge.sampleU[seg];
        while (seg < segCount) {
          const a = pairInfo(sampleLanes[seg]);
          const b = pairInfo(sampleLanes[seg + 1]);
          if (!a || !b || a.sameDir !== sameDir || b.sameDir !== sameDir) break;
          seg++;
        }
        const runEnd = edge.sampleU[seg];

        if (!sameDir) {
          // Double solid amber-yellow divider for opposing lanes.
          const a = Math.max(runStart, dblMin);
          const b = Math.min(runEnd, dblMax);
          if (b - a >= 0.05) {
            for (const shift of [-0.14, 0.14]) {
              appendEdgeStripe(
                yellowBuilder,
                edge,
                sampleLanes,
                a,
                b,
                (s) => {
                  const p = pairInfo(s.lanes);
                  return p ? [p.centre + shift - 0.08, p.centre + shift + 0.08] : null;
                },
                0.018,
              );
            }
          }
        } else {
          // White dashed divider for same-direction lanes, stopping 4 m before junction mouths.
          const a = Math.max(runStart, dashMin);
          const b = Math.min(runEnd, dashMax);
          if (b - a >= 0.05) {
            const firstBlock = Math.floor(a / DASH_PERIOD);
            const lastBlock = Math.floor(b / DASH_PERIOD);
            for (let blk = firstBlock; blk <= lastBlock; blk++) {
              if (blk % 2 !== 0) continue;
              const da = Math.max(a, blk * DASH_PERIOD);
              const db = Math.min(b, (blk + 1) * DASH_PERIOD);
              if (db - da < 0.25) continue;
              appendEdgeStripe(
                whiteBuilder,
                edge,
                sampleLanes,
                da,
                db,
                (s) => {
                  const p = pairInfo(s.lanes);
                  return p ? [p.centre - 0.11, p.centre + 0.11] : null;
                },
                0.018,
              );
            }
          }
        }
      }
    }
  }

  // 3. Stop bars at incoming junction approaches (full width on one-way, incoming lanes only on two-way).
  for (const junc of route.junctions) {
    for (const app of junc.definition.approaches) {
      const edge = route.edgeById(app.edgeId);
      if (!edge || internalVia.has(edge.id)) continue;
      const sampleLanes = lanesByEdge.get(edge.id)!;
      const sb = app.setback ?? 0;
      const uMouth = app.attach === 'start' ? sb : edge.length - sb;
      const uBar = app.attach === 'start' ? uMouth + STOP_BAR_SETBACK : uMouth - STOP_BAR_SETBACK;
      if (uBar < STOP_BAR_HALF_LEN || uBar > edge.length - STOP_BAR_HALF_LEN) continue;

      const s = sampleCompiledEdge(edge, uBar, sampleLanes);
      const incomingDir = app.attach === 'end' ? 1 : -1;
      const incomingIdx: number[] = [];
      for (let k = 0; k < s.lanes.length; k++) {
        if (s.lanes[k].direction === incomingDir) incomingIdx.push(k);
      }
      if (incomingIdx.length === 0) continue;

      let latMin: number;
      let latMax: number;
      if (incomingIdx.length === s.lanes.length) {
        latMin = -s.lw + 0.65;
        latMax = s.rw - 0.65;
      } else {
        const first = incomingIdx[0];
        const last = incomingIdx[incomingIdx.length - 1];
        latMin = first === 0
          ? -s.lw + 0.65
          : 0.5 * (s.lanes[first - 1].centre + s.lanes[first].centre) + 0.35;
        latMax = last === s.lanes.length - 1
          ? s.rw - 0.65
          : 0.5 * (s.lanes[last].centre + s.lanes[last + 1].centre) - 0.35;
      }
      if (latMax - latMin < 0.5) continue;

      appendEdgeStripe(
        whiteBuilder,
        edge,
        sampleLanes,
        uBar - STOP_BAR_HALF_LEN,
        uBar + STOP_BAR_HALF_LEN,
        () => [latMin, latMax],
        0.02,
      );
    }

    // 4. Visual stub centre dashes past the barricade on blocked side streets (clean urban sightline).
    for (const arm of junc.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl, dz = arm.dirXZ[1] / dl;
      const rx = -dz, rz = dx;
      const ox = arm.origin[0], oz = arm.origin[2];
      const y = junc.y + 0.018;
      const hw = 0.1;
      for (let d = arm.barricadeSetback + 4.5; d + 2.0 < arm.visualLength - 3.0; d += 9.0) {
        const d1 = Math.min(d + 4.5, arm.visualLength - 3.0);
        whiteBuilder.addFlatQuad(
          [ox + dx * d - rx * hw, y, oz + dz * d - rz * hw],
          [ox + dx * d + rx * hw, y, oz + dz * d + rz * hw],
          [ox + dx * d1 + rx * hw, y, oz + dz * d1 + rz * hw],
          [ox + dx * d1 - rx * hw, y, oz + dz * d1 - rz * hw],
          0, 1, 0,
        );
      }
    }
  }
}

/** Builds translucent tinted glass panels + brushed-steel H-posts atop 1.2 m barriers on edges with visualBarrierStyle: 'soundwall'. */
function buildSoundwallGeometries(
  route: NetworkRoute,
  H: number,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
): { glass: THREE.BufferGeometry; posts: THREE.BufferGeometry } | null {
  const glass = new GeoBuilder(false);
  const posts = new GeoBuilder(false);
  const wallCenterShift = BARRIER_TOP_W * 0.5;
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

          const h = barrierHeightAt(px, s.y, pz, H, crossing);
          botIdx.push(glass.addVert(px, s.y + h, pz, inNx, 0, inNz, 0, us[k] / 4));
          topIdx.push(glass.addVert(px, s.y + H + SOUNDWALL_GLASS_H, pz, inNx, 0, inNz, 1, us[k] / 4));

          const yBot = s.y + H + SOUNDWALL_GLASS_H;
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
        const postCount = Math.max(2, Math.round(span / SOUNDWALL_POST_SPACING) + 1);
        for (let p = 0; p < postCount; p++) {
          const u = u0 + (span * p) / (postCount - 1);
          const s = sampleCompiledEdge(edge, u, sampleLanes);
          const rx = -s.tz, rz = s.tx;
          const bOff = side === -1 ? s.lOff : s.rOff;
          const lat = bOff + side * wallCenterShift;
          const px = s.x + rx * lat;
          const pz = s.z + rz * lat;
          const yaw = Math.atan2(s.tx, s.tz);
          const h = barrierHeightAt(px, s.y, pz, H, crossing);
          const postH = H + SOUNDWALL_GLASS_H + railH - h;
          posts.addOrientedBox(px, s.y + h + postH * 0.5, pz, yaw, 0.14, postH, 0.12);
        }
      }
    }
  }

  if (glass.empty) return null;
  return { glass: glass.build(), posts: posts.build() };
}

/** Appends an octagonal vertical prism from y0 to y1 centred at (cx, cz). */
function appendOctagonalColumn(
  b: GeoBuilder,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  rBottom: number,
  rTop: number,
  capTop: boolean,
  capBottom: boolean,
): void {
  const SIDES = 8;
  const ringBot: [number, number, number][] = [];
  const ringTop: [number, number, number][] = [];
  for (let k = 0; k < SIDES; k++) {
    const a = ((k + 0.5) / SIDES) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    ringBot.push([cx + ca * rBottom, y0, cz + sa * rBottom]);
    ringTop.push([cx + ca * rTop, y1, cz + sa * rTop]);
  }
  for (let k = 0; k < SIDES; k++) {
    const nk = (k + 1) % SIDES;
    const a = ((k + 1) / SIDES) * Math.PI * 2;
    b.addFlatQuad(ringBot[k], ringBot[nk], ringTop[nk], ringTop[k], Math.cos(a), 0, Math.sin(a));
  }
  if (capTop) {
    const ic = b.addVert(cx, y1, cz, 0, 1, 0, 0.5, 0.5);
    const rv = ringTop.map(p => b.addVert(p[0], p[1], p[2], 0, 1, 0, 0, 0));
    for (let k = 0; k < SIDES; k++) {
      const a = rv[k], c = rv[(k + 1) % SIDES];
      // Check +Y winding
      const ux = b.pos[a * 3] - cx, uz = b.pos[a * 3 + 2] - cz;
      const vx = b.pos[c * 3] - cx, vz = b.pos[c * 3 + 2] - cz;
      if (uz * vx - ux * vz >= 0) b.idx.push(ic, a, c);
      else b.idx.push(ic, c, a);
    }
  }
  if (capBottom) {
    const ic = b.addVert(cx, y0, cz, 0, -1, 0, 0.5, 0.5);
    const rv = ringBot.map(p => b.addVert(p[0], p[1], p[2], 0, -1, 0, 0, 0));
    for (let k = 0; k < SIDES; k++) {
      const a = rv[k], c = rv[(k + 1) % SIDES];
      const ux = b.pos[a * 3] - cx, uz = b.pos[a * 3 + 2] - cz;
      const vx = b.pos[c * 3] - cx, vz = b.pos[c * 3 + 2] - cz;
      if (uz * vx - ux * vz <= 0) b.idx.push(ic, a, c);
      else b.idx.push(ic, c, a);
    }
  }
}

/** Builds sunlit concrete viaduct slab sides, undersides, end-caps and flared octagonal piers (1 merged draw call). */
function buildElevatedStructuresGeometry(route: NetworkRoute): THREE.BufferGeometry | null {
  const b = new GeoBuilder(false);
  const CHAMFER = 0.35;

  for (const edge of route.compiledEdges) {
    const thickness = edge.slabThickness;
    if (thickness > 0) {
      const m = edge.sampleCount;
      const tl: [number, number, number][] = [];
      const tr: [number, number, number][] = [];
      const br: [number, number, number][] = [];
      const bl: [number, number, number][] = [];

      for (let i = 0; i < m; i++) {
        const rx = -edge.planTz[i], rz = edge.planTx[i];
        const lOut = edge.leftRibbonOffsets[i] - BARRIER_BASE_W;
        const rOut = edge.rightRibbonOffsets[i] + BARRIER_BASE_W;
        const lBot = Math.min(0, lOut + CHAMFER);
        const rBot = Math.max(0, rOut - CHAMFER);
        const x = edge.px[i], y = edge.py[i], z = edge.pz[i];
        tl.push([x + rx * lOut, y, z + rz * lOut]);
        tr.push([x + rx * rOut, y, z + rz * rOut]);
        br.push([x + rx * rBot, y - thickness, z + rz * rBot]);
        bl.push([x + rx * lBot, y - thickness, z + rz * lBot]);
      }

      for (let i = 0; i < m - 1; i++) {
        const rx = -(edge.planTz[i] + edge.planTz[i + 1]);
        const rz = edge.planTx[i] + edge.planTx[i + 1];
        // Right fascia, underside soffit, left fascia (top omitted — asphalt covers it with zero z-fighting)
        b.addFlatQuad(tr[i], br[i], br[i + 1], tr[i + 1], rx, -0.35, rz);
        b.addFlatQuad(br[i], bl[i], bl[i + 1], br[i + 1], 0, -1, 0);
        b.addFlatQuad(bl[i], tl[i], tl[i + 1], bl[i + 1], -rx, -0.35, -rz);
      }

      // Start & end slab cross-section caps
      b.addFlatQuad(tl[0], tr[0], br[0], bl[0], -edge.planTx[0], 0, -edge.planTz[0]);
      const last = m - 1;
      b.addFlatQuad(tr[last], tl[last], bl[last], br[last], edge.planTx[last], 0, edge.planTz[last]);
    }

    for (const pier of edge.definition.piers ?? []) {
      let best = 0;
      let bestD2 = Infinity;
      for (let i = 0; i < edge.sampleCount; i++) {
        const d2 = (edge.px[i] - pier.x) ** 2 + (edge.pz[i] - pier.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; best = i; }
      }
      const topY = edge.py[best] - thickness;
      if (topY <= 0.1) continue;
      const r = pier.radius ?? 1.0;
      const plinthTop = Math.min(0.55, topY * 0.15);
      const capBottom = Math.max(plinthTop, topY - Math.min(0.9, topY * 0.2));
      appendOctagonalColumn(b, pier.x, pier.z, 0, plinthTop, r * 1.24, r * 1.18, true, false);
      if (capBottom > plinthTop + 0.05) {
        appendOctagonalColumn(b, pier.x, pier.z, plinthTop, capBottom, r, r, false, false);
      }
      appendOctagonalColumn(b, pier.x, pier.z, capBottom, topY, r, r * 1.48, true, false);
    }
  }

  return b.empty ? null : b.build();
}

/**
 * Builds the full daytime street-road presentation for a 3D `NetworkRoute` (`presentation: 'city'`).
 * Whole street layer (road + kerbs + markings + barriers + accent + reflectors + glass/posts) stays <= 10 draw calls.
 */
export function buildNetworkCityMesh(route: NetworkRoute, options?: NetworkCityMeshOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'network-city';

  const mats = createStreetMaterials(false, route.definition.cityDecorator === 'kurogane-ridge' ? 'coastal' : 'standard');
  const H = TRACK.wallHeight;
  const placeholderBarricades = options?.placeholderBarricades ?? true;
  const placeholderViaducts = options?.placeholderViaducts ?? true;

  // Cache per-sample lanes once per physical edge.
  const lanesByEdge = new Map<string, readonly (readonly Lane[])[]>();
  for (const edge of route.compiledEdges) {
    const arr: (readonly Lane[])[] = new Array(edge.sampleCount);
    for (let i = 0; i < edge.sampleCount; i++) {
      arr[i] = edge.profileAt(edge.sampleU[i]).lanes;
    }
    lanesByEdge.set(edge.id, arr);
  }

  // 1. Road asphalt: exact routeGround vertices + blocked stubs, world-space UVs (1 draw call)
  const roadMesh = new THREE.Mesh(buildAsphaltGeometry(route), mats.roadMat);
  roadMesh.name = 'network-road';
  roadMesh.userData.noShadowCast = true;
  group.add(roadMesh);

  // 2–5. Barriers (1.2 m), kerbs, thin accent line, and 10 m delineators along every BarrierRun
  const kerbBuilder = new GeoBuilder(false);
  const barrierBuilder = new GeoBuilder(false);
  const accentBuilder = new GeoBuilder(true);
  const delineators: DelineatorSample[] = [];
  const crossing = route.definition.startArea?.crossing;
  for (const run of route.barriers) {
    appendBarrierRunVisuals(run, H, kerbBuilder, barrierBuilder, accentBuilder, delineators, crossing);
  }

  if (!kerbBuilder.empty) {
    const kerbMesh = new THREE.Mesh(kerbBuilder.build(), mats.kerbMat);
    kerbMesh.name = 'network-kerbs';
    kerbMesh.userData.noShadowCast = true;
    group.add(kerbMesh);
  } else {
    mats.kerbMat.map?.dispose();
    mats.kerbMat.dispose();
  }

  // 3. Markings: yellow left edge + double-yellow opposing dividers; white right edge + dashes + stop bars (2 draw calls)
  const yellowBuilder = new GeoBuilder(false);
  const whiteBuilder = new GeoBuilder(false);
  appendAllMarkings(route, yellowBuilder, whiteBuilder, route.definition.paintOneWay ? oneWayPaintLanes(lanesByEdge) : lanesByEdge);

  if (!yellowBuilder.empty) {
    const yellowMesh = new THREE.Mesh(yellowBuilder.build(), mats.yellowMarkMat);
    yellowMesh.name = 'network-yellow-markings';
    group.add(yellowMesh);
  } else {
    mats.yellowMarkMat.dispose();
  }

  if (!whiteBuilder.empty) {
    const whiteMesh = new THREE.Mesh(whiteBuilder.build(), mats.whiteMarkMat);
    whiteMesh.name = 'network-white-markings';
    group.add(whiteMesh);
  } else {
    mats.whiteMarkMat.dispose();
  }

  // 4. Blocked-street placeholder concrete barricades (separate named child + clean opt-out hook for C1a-5)
  const barricadeGeo = placeholderBarricades
    ? buildPlaceholderBarricadeBlocks(getBlockedBarricadePlacements(route), delineators)
    : null;

  let wallBodyAttached = false;
  if (!barrierBuilder.empty) {
    const barrierMesh = new THREE.Mesh(barrierBuilder.build(), mats.wallBodyMat);
    barrierMesh.name = 'network-barriers';
    group.add(barrierMesh);
    wallBodyAttached = true;
  }
  if (barricadeGeo) {
    const barricadeMesh = new THREE.Mesh(barricadeGeo, mats.wallBodyMat);
    barricadeMesh.name = 'blocked-barricades';
    group.add(barricadeMesh);
    wallBodyAttached = true;
  }
  if (!wallBodyAttached) {
    mats.wallBodyMat.map?.dispose();
    mats.wallBodyMat.dispose();
  }

  if (!accentBuilder.empty) {
    const accentMesh = new THREE.Mesh(accentBuilder.build(), mats.wallAccentMat);
    accentMesh.name = 'network-wall-accent';
    group.add(accentMesh);
  } else {
    mats.wallAccentMat.dispose();
  }

  // 5. 10 m reflector delineators (2 InstancedMesh draw calls)
  if (delineators.length > 0) {
    const housings = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.14, 0.42), mats.housingMat, delineators.length);
    const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.075, 0.32), mats.reflectorMat, delineators.length);
    housings.name = 'network-delineator-housings';
    reflectors.name = 'network-delineator-reflectors';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const colAmber = new THREE.Color(REFLECTOR_AMBER);
    const colWhite = new THREE.Color(REFLECTOR_WHITE);

    for (let i = 0; i < delineators.length; i++) {
      const d = delineators[i];
      const yaw = Math.atan2(-d.nz, d.nx);
      q.setFromAxisAngle(up, yaw);
      const y = d.y + (d.mountY ?? 0.74);
      housings.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.026, y, d.z - d.nz * 0.026), q, scale));
      reflectors.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.044, y, d.z - d.nz * 0.044), q, scale));
      reflectors.setColorAt(i, d.amber ? colAmber : colWhite);
    }
    housings.count = delineators.length;
    reflectors.count = delineators.length;
    housings.computeBoundingSphere();
    reflectors.computeBoundingSphere();
    group.add(housings);
    group.add(reflectors);
  } else {
    mats.housingMat.dispose();
    mats.reflectorMat.dispose();
  }

  // 6. Highway sound walls (translucent glass panels + steel H-posts) on edges with visualBarrierStyle: 'soundwall'
  const soundwalls = buildSoundwallGeometries(route, H, lanesByEdge);
  if (soundwalls) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7ec4ea,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8bc,
      metalness: 0.52,
      roughness: 0.36,
    });
    const postsMesh = new THREE.Mesh(soundwalls.posts, postMat);
    postsMesh.name = 'network-soundwall-posts';
    const glassMesh = new THREE.Mesh(soundwalls.glass, glassMat);
    glassMesh.name = 'network-soundwall-glass';
    group.add(postsMesh);
    group.add(glassMesh);
  }

  // 7. Sunlit concrete elevated deck slabs & piers (1 merged draw call when present)
  let viaductMat: THREE.MeshStandardMaterial | undefined;
  const elevatedGeo = placeholderViaducts ? buildElevatedStructuresGeometry(route) : null;
  if (elevatedGeo) {
    viaductMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(CONCRETE_SLAB).multiplyScalar(RENDER.barrierBrightness),
      roughness: 0.85,
      metalness: 0.04,
    });
    const viaductMesh = new THREE.Mesh(elevatedGeo, viaductMat);
    viaductMesh.name = 'elevated-structures';
    group.add(viaductMesh);
  }

  // 8. Start/Finish gantry & checker strip at route.startS (at road's elevation there)
  const sp = route.sampleAt(route.startS, createSection());
  const gantry = buildStartGantry(sp);
  gantry.group.name = 'start-gantry';
  group.add(gantry.group);

  const checkerMesh = buildStartCheckerStrip(sp, mats.checkerMat);
  checkerMesh.name = 'start-checker';
  group.add(checkerMesh);

  setTrackMaterialRefs({
    road: mats.roadMat,
    yellowMark: mats.yellowMarkMat,
    whiteMark: mats.whiteMarkMat,
    checker: mats.checkerMat,
    wallBody: mats.wallBodyMat,
    kerb: mats.kerbMat,
    wallAccent: mats.wallAccentMat,
    reflectors: mats.reflectorMat,
    gantrySign: gantry.signMat,
    gantryRail: gantry.railMat,
    viaductConcrete: viaductMat,
  });

  return group;
}
