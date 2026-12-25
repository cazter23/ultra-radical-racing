// Daytime street-road renderer for 3D NetworkRoute tracks with presentation: 'city'.
// Browser-only (Three.js + DOM canvas textures via streetStyle.ts). Keeps the whole street layer <= 10 draw calls.
import * as THREE from 'three';
import { RENDER } from '../render/renderConfig';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import { buildRouteGroundMesh } from './routeGround';
import {
  createProjection,
  createSection,
  defaultBarrierThemeFor,
  defaultRoadThemeFor,
  resolvedCityDecorator,
  type BarrierRun,
  type BarrierTheme,
  type EdgeSurfaceOverlay,
  type Hint,
  type Lane,
  type RoadSurfaceTheme,
} from './route';
import {
  buildStartCheckerStrip,
  buildStartGantry,
  CONCRETE_SLAB,
  createBarrierThemeMaterials,
  createStreetMaterials,
  createSurfaceOverlayMaterial,
  CYAN,
  MAGENTA,
  REFLECTOR_AMBER,
  REFLECTOR_WHITE,
  setTrackMaterialRefs,
  SOUNDWALL_THEME_SPECS,
} from './streetStyle';
import { MARKING_THEME_SPECS } from './roadSurfaceThemes';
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
  const proj = createProjection();
  let hint: Hint | undefined;
  let prevX = Infinity, prevY = Infinity, prevZ = Infinity;
  for (let i = 0; i < vertCount; i++) {
    const vx = vertices[i * 3];
    const vy = vertices[i * 3 + 1];
    const vz = vertices[i * 3 + 2];
    if (hint && (Math.abs(vx - prevX) > 12 || Math.abs(vz - prevZ) > 12 || Math.abs(vy - prevY) > 1)) {
      hint = undefined;
    }
    // Project only at build time; geometry and collision vertices stay unchanged.
    const p = route.project(vx, vy, vz, hint, proj);
    hint = p?.hint;
    prevX = vx; prevY = vy; prevZ = vz;
    wearUvs[i * 2] = (p?.lateral ?? 0) / 12;
    wearUvs[i * 2 + 1] = (p?.s ?? 0) / 48;
    uvs[i * 2] = vx / 12;
    uvs[i * 2 + 1] = vz / 12;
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

/** Emits kerbs, themed visual road borders (with end caps & 3D trim rails/posts), accent strips, and delineators for every BarrierRun. */
function appendBarrierRunVisuals(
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

  // Helper: emits a continuous rectangular 3D rail strip along the run into `trimBuilder`.
  const emitRailBand = (
    yBot: number,
    yTop: number,
    outNear: number,
    outFar: number,
    color: THREE.Color,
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
  };

  // Helper: emits spaced vertical posts / bollards along the run into `trimBuilder`.
  const emitPostsAlongRun = (
    spacing: number,
    y0: number,
    y1: number,
    outCenter: number,
    halfW: number,
    halfL: number,
    color: THREE.Color,
  ) => {
    const start = run.closed ? 0 : 1.5;
    const end = run.closed ? totalLen - 0.5 : totalLen - 1.5;
    if (start > end) return;
    let seg = 0;
    for (let d = start; d <= end + 1e-6; d += spacing) {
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
      trimBuilder.addFlatQuad(c00, t00, t01, c01, -nx, 0, -nz, undefined, undefined, undefined, undefined, color);
      trimBuilder.addFlatQuad(c11, t11, t10, c10, nx, 0, nz, undefined, undefined, undefined, undefined, color);
      trimBuilder.addFlatQuad(c01, t01, t11, c11, tx, 0, tz, undefined, undefined, undefined, undefined, color);
      trimBuilder.addFlatQuad(c10, t10, t00, c00, -tx, 0, -tz, undefined, undefined, undefined, undefined, color);
      trimBuilder.addFlatQuad(t00, t10, t11, t01, 0, 1, 0, undefined, undefined, undefined, undefined, color);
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
  const wallH =
    theme === 'heritage' ? 0.90
    : theme === 'shuto' ? 0.94
    : theme === 'metro' ? 0.98
    : theme === 'harbour' ? 1.02
    : theme === 'dam' ? 1.04
    : theme === 'touge' ? 0.90
    : theme === 'industrial' ? 1.04
    : H;
  const hAt = (p: BarrierRun['points'][number]) => Math.min(wallH, barrierHeightAt(p.x, p.y, p.z, H, crossing));

  if (theme === 'touge' || theme === 'industrial') {
    // Low concrete shoulder curb + open gap + floating corrugated/box-beam steel guardrail on posts!
    const curbH = theme === 'touge' ? 0.24 : 0.34;
    const beamBot = theme === 'touge' ? 0.44 : 0.52;
    const beamTop = theme === 'touge' ? 0.88 : 1.02;
    const beamThick = theme === 'touge' ? 0.16 : 0.24;
    const uBot = theme === 'touge' ? 0.32 : 0.26;
    const uTop = theme === 'touge' ? 0.96 : 0.98;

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
        nx: -p.nx, ny: 0, nz: -p.nz, uA: uBot, uB: uTop, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      return {
        ax: p.x, ay: p.y + top, az: p.z,
        bx: p.x + p.nx * beamThick, by: p.y + top, bz: p.z + p.nz * beamThick,
        nx: 0, ny: 1, nz: 0, uA: 0.88, uB: 0.98, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const top = Math.min(beamTop, hAt(p));
      const bot = Math.min(beamBot, Math.max(0, top - 0.18));
      return {
        ax: p.x + p.nx * beamThick, ay: p.y + top, az: p.z + p.nz * beamThick,
        bx: p.x + p.nx * beamThick, by: p.y + bot, bz: p.z + p.nz * beamThick,
        nx: p.nx, ny: 0, nz: p.nz, uA: uTop, uB: uBot, v: sRun[k] / 8,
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
    const postCol = theme === 'touge' ? new THREE.Color(0xc2ccd8) : new THREE.Color(0x8c644e);
    emitPostsAlongRun(4.0, 0.05, beamTop + 0.08, beamThick + 0.11, 0.09, 0.09, postCol);
    if (theme === 'industrial') {
      // Secondary dark-steel top flange rail tying heavy foundry posts together
      emitRailBand(beamTop + 0.04, beamTop + 0.12, 0.02, beamThick + 0.18, new THREE.Color(0x9a8c7e));
    }
  } else {
    // Solid masonry / Shuto concrete / hydro-dam / Neo-Tokyo Jersey wall body
    const topW = theme === 'heritage' ? 0.44 : BARRIER_TOP_W;
    const baseW = theme === 'heritage' ? 0.48 : BARRIER_BASE_W;
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      return {
        ax: p.x, ay: p.y, az: p.z,
        bx: p.x, by: p.y + h, bz: p.z,
        nx: -p.nx, ny: 0, nz: -p.nz,
        uA: 0, uB: h / wallH, v: sRun[k] / 8,
      };
    });
    emitStrip(barrierBuilder, (k) => {
      const p = pts[k % nPts];
      const h = hAt(p);
      return {
        ax: p.x, ay: p.y + h, az: p.z,
        bx: p.x + p.nx * topW, by: p.y + h, bz: p.z + p.nz * topW,
        nx: 0, ny: 1, nz: 0,
        uA: 0.90, uB: 1.0, v: sRun[k] / 8,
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
        uA: h / wallH, uB: 0, v: sRun[k] / 8,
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
          [0, 0.12], [1, 0.12], [1, 0.18], [0, 0.18],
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
    if (theme === 'shuto') {
      const silver = new THREE.Color(0xd8e2ec);
      emitRailBand(wallH + 0.14, wallH + 0.22, 0.08, 0.18, silver);
      emitRailBand(wallH + 0.34, wallH + 0.42, 0.08, 0.18, silver);
      emitPostsAlongRun(4.0, wallH - 0.02, wallH + 0.44, 0.14, 0.055, 0.055, new THREE.Color(0x9aa6b4));
    } else if (theme === 'harbour') {
      // Heavy marine galvanized twin-pipe dock guardrail + chunky bolted stanchions + rubber coping lip
      const galv = new THREE.Color(0xcad4de);
      emitRailBand(wallH, wallH + 0.08, -0.02, topW + 0.05, new THREE.Color(0x3a424c));
      emitRailBand(wallH + 0.18, wallH + 0.26, 0.08, 0.20, galv);
      emitRailBand(wallH + 0.40, wallH + 0.48, 0.08, 0.20, galv);
      emitPostsAlongRun(3.5, wallH - 0.02, wallH + 0.52, 0.14, 0.075, 0.075, new THREE.Color(0x8894a2));
    } else if (theme === 'metro') {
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
    } else if (theme === 'dam') {
      const darkSteel = new THREE.Color(0x8894a4);
      emitRailBand(wallH + 0.16, wallH + 0.26, 0.06, 0.20, darkSteel);
      emitPostsAlongRun(4.5, wallH - 0.02, wallH + 0.28, 0.14, 0.075, 0.075, new THREE.Color(0x6e7886));
    } else if (theme === 'heritage') {
      // Overhanging dressed-granite coping slab + dark cast-iron heritage bollards every 6 m
      emitRailBand(wallH, wallH + 0.09, -0.04, topW + 0.04, new THREE.Color(0xd8d1c4));
      emitPostsAlongRun(6.0, wallH + 0.09, wallH + 0.44, topW * 0.5, 0.085, 0.085, new THREE.Color(0x2c3238));
      emitPostsAlongRun(6.0, wallH + 0.44, wallH + 0.50, topW * 0.5, 0.065, 0.065, new THREE.Color(0xcfa14e));
    } else {
      // 'cyber': sleek dark brushed-steel cap rail along top edge
      emitRailBand(wallH, wallH + 0.07, 0.04, topW - 0.04, new THREE.Color(0xa6b2c2));
    }
  }

  // 3. Theme-specific road-edge accent strip (omitted on historic 'heritage' Old Town!)
  if (theme !== 'heritage') {
    const accentHex =
      theme === 'touge' ? (run.side === -1 ? 0xff4c3b : 0xf4f7fb)
      : theme === 'shuto' ? (run.side === -1 ? 0xffb840 : 0xeaf4ff)
      : theme === 'harbour' ? (run.side === -1 ? 0xf5a623 : 0x46b8d4)
      : theme === 'metro' ? (run.side === -1 ? 0xf2b824 : 0xeaf4ff)
      : theme === 'dam' ? (run.side === -1 ? 0xffa638 : 0x70d8ec)
      : theme === 'industrial' ? (run.side === -1 ? 0xff6e1f : 0xffbe2e)
      : (run.side === -1 ? CYAN : MAGENTA);
    const accentColor = new THREE.Color(accentHex);
    const stripOffset = theme === 'touge' ? 0.12 : theme === 'industrial' ? 0.14 : 0.16;
    const stripH = theme === 'industrial' ? 0.065 : 0.05;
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
  const dStep = theme === 'touge' ? 8 : theme === 'heritage' ? 14 : 10;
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
  color?: THREE.Color,
): void {
  if (u1 - u0 < 0.04) return;
  const us: number[] = [u0];
  for (let i = 0; i < edge.sampleCount; i++) {
    const u = edge.sampleU[i];
    if (u > u0 + 1e-5 && u < u1 - 1e-5) us.push(u);
  }
  us.push(u1);

  const cr = color ? color.r : 1;
  const cg = color ? color.g : 1;
  const cb = color ? color.b : 1;
  const rowA: number[] = [];
  const rowB: number[] = [];
  for (let k = 0; k < us.length; k++) {
    const s = sampleCompiledEdge(edge, us[k], sampleLanes);
    const range = latRange(s);
    if (!range) return;
    const [la, lb] = range;
    const rx = -s.tz, rz = s.tx;
    rowA.push(builder.addVert(s.x + rx * la, s.y + yLift, s.z + rz * la, 0, 1, 0, 0, us[k], cr, cg, cb));
    rowB.push(builder.addVert(s.x + rx * lb, s.y + yLift, s.z + rz * lb, 0, 1, 0, 1, us[k], cr, cg, cb));
  }
  for (let k = 0; k < us.length - 1; k++) {
    builder.pushQuadIndices(rowA[k], rowB[k], rowB[k + 1], rowA[k + 1], 0, 1, 0);
  }
}

/** Appends a bold forward-pointing painted road chevron at `u` on `edge` (for jump launches & expressway guides). */
function appendRoadChevron(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u: number,
  halfSpan: number,
  apexLen: number,
  barThick: number,
  color: THREE.Color,
  yLift = 0.021,
): void {
  if (u - apexLen < 0.5 || u + barThick > edge.length - 0.5) return;
  const sTip = sampleCompiledEdge(edge, u, sampleLanes);
  const sTail = sampleCompiledEdge(edge, u - apexLen, sampleLanes);
  const sTipBack = sampleCompiledEdge(edge, u - barThick, sampleLanes);
  const sTailBack = sampleCompiledEdge(edge, Math.max(0.2, u - apexLen - barThick), sampleLanes);
  const rx0 = -sTip.tz, rz0 = sTip.tx;
  const rx1 = -sTail.tz, rz1 = sTail.tx;
  const midTip = (sTip.rw - sTip.lw) * 0.5;
  const midTail = (sTail.rw - sTail.lw) * 0.5;
  const w = Math.min(halfSpan, Math.min(sTip.lw, sTip.rw) - 1.2);
  if (w < 1.2) return;
  const pt = (s: EdgeSample, rx: number, rz: number, lat: number): [number, number, number] => [
    s.x + rx * lat, s.y + yLift, s.z + rz * lat,
  ];
  // Left & right arms of the forward-pointing V chevron
  builder.addFlatQuad(
    pt(sTail, rx1, rz1, midTail - w),
    pt(sTip, rx0, rz0, midTip),
    pt(sTipBack, rx0, rz0, midTip),
    pt(sTailBack, rx1, rz1, midTail - w),
    0, 1, 0, undefined, undefined, undefined, undefined, color,
  );
  builder.addFlatQuad(
    pt(sTip, rx0, rz0, midTip),
    pt(sTail, rx1, rz1, midTail + w),
    pt(sTailBack, rx1, rz1, midTail + w),
    pt(sTipBack, rx0, rz0, midTip),
    0, 1, 0, undefined, undefined, undefined, undefined, color,
  );
}

/** Appends diagonal hazard hatch stripes across a lateral band [latA, latB] along [u0, u1]. */
function appendDiagonalHatches(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u0: number,
  u1: number,
  side: -1 | 1,
  bandW: number,
  pitch: number,
  color: THREE.Color,
  yLift = 0.019,
): void {
  const barLen = pitch * 0.36;
  const skew = bandW * 0.85;
  for (let u = u0 + 1; u + barLen + skew < u1 - 1; u += pitch) {
    const sA = sampleCompiledEdge(edge, u, sampleLanes);
    const sB = sampleCompiledEdge(edge, u + barLen, sampleLanes);
    const sC = sampleCompiledEdge(edge, u + barLen + skew, sampleLanes);
    const sD = sampleCompiledEdge(edge, u + skew, sampleLanes);
    const pt = (s: EdgeSample, inner: boolean): [number, number, number] => {
      const rx = -s.tz, rz = s.tx;
      const edgeLat = side < 0 ? -s.lw + 0.58 : s.rw - 0.58;
      const lat = inner ? edgeLat - side * bandW : edgeLat;
      return [s.x + rx * lat, s.y + yLift, s.z + rz * lat];
    };
    builder.addFlatQuad(pt(sA, false), pt(sB, false), pt(sC, true), pt(sD, true), 0, 1, 0, undefined, undefined, undefined, undefined, color);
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
  accentBuilder: GeoBuilder,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  surfaceTheme: RoadSurfaceTheme,
): void {
  const markSpec = MARKING_THEME_SPECS[surfaceTheme];
  const isAuthoredCircuit = Boolean(resolvedCityDecorator(route.definition));
  const dashPeriod = isAuthoredCircuit ? markSpec.dashPeriod : DASH_PERIOD;
  const dashFill = isAuthoredCircuit ? markSpec.dashFill : 0.5;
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
        } else if (isAuthoredCircuit && markSpec.centerDoubleAmber && pairs.size === 1) {
          // Japanese mountain touge: bold double-amber center divider between the two highway lanes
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
            const stride = dashPeriod * 2;
            const firstBlock = Math.floor(a / stride);
            const lastBlock = Math.floor(b / stride);
            for (let blk = firstBlock; blk <= lastBlock; blk++) {
              const da = Math.max(a, blk * stride);
              const db = Math.min(b, blk * stride + stride * dashFill);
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

      // Sakuragi Old Town: terracotta (benigara) crosswalk framing borders at street junctions
      if (isAuthoredCircuit && surfaceTheme === 'heritage') {
        const terra = new THREE.Color(0xb5503c);
        const dirSign = app.attach === 'start' ? 1 : -1;
        for (const off of [0.35, 3.65]) {
          const uc = uMouth + dirSign * off;
          if (uc >= 0.4 && uc <= edge.length - 0.4) {
            appendEdgeStripe(
              accentBuilder,
              edge,
              sampleLanes,
              uc - 0.16,
              uc + 0.16,
              () => [-s.lw + 0.6, s.rw - 0.6],
              0.019,
              terra,
            );
          }
        }
      }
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

  // 5. Circuit-signature coloured road paint (ETC bands, optical slowdown bars, transit/hazard stripes & jump chevrons)
  if (isAuthoredCircuit) {
    const colRed = new THREE.Color(0xd83434);
    const colEtcPurple = new THREE.Color(0x6e42d8);
    const colEtcGreen = new THREE.Color(0x1ca86e);
    const colGold = new THREE.Color(0xeab308);
    const colHazard = new THREE.Color(0xf2a620);
    const colJump = new THREE.Color(markSpec.jumpAccentHex);

    for (const edge of route.compiledEdges) {
      if (internalVia.has(edge.id)) continue;
      const sampleLanes = lanesByEdge.get(edge.id)!;
      const uStart = startMouthSetback.get(edge.id) ?? 0;
      const uEnd = edge.length - (endMouthSetback.get(edge.id) ?? 0);
      if (uEnd - uStart < 2.0) continue;

      // Painted road-surface launch chevrons ahead of every jump kicker
      for (const jump of edge.definition.jumps ?? []) {
        for (const back of [36, 26, 16, 7]) {
          const uc = jump.startU - back;
          if (uc > uStart + 4 && uc < uEnd - 2) {
            appendRoadChevron(accentBuilder, edge, sampleLanes, uc, 3.6, 4.2, 0.95, colJump, 0.021);
          }
        }
      }

      // Touge & Dam: transverse red anti-skid optical slowdown bars approaching tight hairpins
      if (
        (surfaceTheme === 'touge' && (edge.id === 's4aSwitchback1' || edge.id === 's4cSwitchback2' || edge.id === 's2CliffGallery')) ||
        (surfaceTheme === 'dam' && (edge.id === 's2aIntakeHairpin' || edge.id === 's6aGorgeHairpin'))
      ) {
        const barStart = Math.max(uStart + 6, uStart + 8);
        const barEnd = Math.min(uEnd - 8, barStart + 48);
        for (let u = barStart; u <= barEnd; u += 4.2) {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, u, u + 0.52, s => [-s.lw + 0.9, s.rw - 0.9], 0.019, colRed);
        }
      }

      // Tatsumi Wangan: Japanese ETC purple (Toll) & emerald (PA) painted lane-guide bands
      if (surfaceTheme === 'wangan') {
        if (edge.id === 's4IslandSBends' && uEnd - uStart > 90) {
          const bandStart = Math.max(uStart + 10, uEnd - 110);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, bandStart, uEnd - 2, s => [-s.lw + 1.1, -0.5], 0.016, colEtcPurple);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, bandStart, uEnd - 2, s => [0.5, s.rw - 1.1], 0.016, colEtcGreen);
        } else if (edge.id === 'tollExpress') {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [-s.lw + 1.2, -s.lw + 3.2], 0.016, colEtcPurple);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [s.rw - 3.2, s.rw - 1.2], 0.016, colEtcPurple);
        } else if (edge.id === 'paBypass') {
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [-s.lw + 1.2, -s.lw + 3.0], 0.016, colEtcGreen);
          appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 4, uEnd - 4, s => [s.rw - 3.0, s.rw - 1.2], 0.016, colEtcGreen);
        }
      }

      // Yotsuba Metro: crisp golden-amber transit lane stripes flanking downtown avenues
      if (surfaceTheme === 'metro' && (edge.id === 's0Concourse' || edge.id === 's1ArcadeEsses')) {
        appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 3, uEnd - 3, s => [-s.lw + 0.72, -s.lw + 1.05], 0.019, colGold);
        appendEdgeStripe(accentBuilder, edge, sampleLanes, uStart + 3, uEnd - 3, s => [s.rw - 1.05, s.rw - 0.72], 0.019, colGold);
      }

      // Minato Harbour: yellow diagonal freight-zone hatch strips on customs & rail-yard shoulders
      if (surfaceTheme === 'harbour' && (edge.id === 's0CustomsStraight' || edge.id === 'portRailYard')) {
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 8, uEnd - 8, -1, 1.15, 5.5, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 8, uEnd - 8, 1, 1.15, 5.5, colHazard, 0.019);
      }

      // Arashi Dam: weathered yellow spillway hazard hatching along narrow hydro-dam crest
      if (surfaceTheme === 'dam' && edge.id === 's3DamCrest') {
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 6, uEnd - 6, -1, 0.95, 4.8, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, uStart + 6, uEnd - 6, 1, 0.95, 4.8, colHazard, 0.019);
      }

      // Kazan Steelworks: yellow/amber industrial hazard hatch zones approaching furnace split
      if (surfaceTheme === 'industrial' && (edge.id === 's2bViaductClimb' || edge.id === 'slagTunnel')) {
        const hStart = edge.id === 's2bViaductClimb' ? Math.max(uStart + 6, uEnd - 80) : uStart + 6;
        const hEnd = edge.id === 'slagTunnel' ? Math.min(uEnd - 6, uStart + 65) : uEnd - 4;
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, hStart, hEnd, -1, 1.1, 4.5, colHazard, 0.019);
        appendDiagonalHatches(accentBuilder, edge, sampleLanes, hStart, hEnd, 1, 1.1, 4.5, colHazard, 0.019);
      }
    }
  }
}

interface CatEyeSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hex: number;
}

/** Collects recessed luminous cat's-eye road stud placements along curves and lane dividers. */
function collectCatEyes(
  route: NetworkRoute,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  surfaceTheme: RoadSurfaceTheme,
): CatEyeSample[] {
  if (!resolvedCityDecorator(route.definition)) return [];
  const colors = MARKING_THEME_SPECS[surfaceTheme].catEyeColors;
  if (!colors) return [];

  const [primaryHex, secondaryHex] = colors;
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

  const out: CatEyeSample[] = [];
  const spacing = surfaceTheme === 'wangan' ? 12 : 14;

  for (const edge of route.compiledEdges) {
    if (internalVia.has(edge.id)) continue;
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const uStart = (startMouthSetback.get(edge.id) ?? 0) + 6;
    const uEnd = edge.length - (endMouthSetback.get(edge.id) ?? 0) - 6;
    if (uEnd - uStart < spacing) continue;

    for (let u = uStart; u <= uEnd; u += spacing) {
      const s = sampleCompiledEdge(edge, u, sampleLanes);
      const yaw = Math.atan2(s.tx, s.tz);
      const rx = -s.tz, rz = s.tx;

      // Edge-line cat's-eyes flanking the roadway
      const leftHex = surfaceTheme === 'wangan' && edge.id === 'tollExpress' ? 0x9b6eff
        : surfaceTheme === 'wangan' && edge.id === 'paBypass' ? 0x2ce69b
        : primaryHex;
      const rightHex = secondaryHex;
      for (const [lat, hex] of [[-s.lw + 0.43, leftHex], [s.rw - 0.43, rightHex]] as const) {
        out.push({ x: s.x + rx * lat, y: s.y + 0.02, z: s.z + rz * lat, yaw, hex });
      }

      // Centre lane-divider stud on multi-lane curves / expressways
      if (s.lanes.length >= 2) {
        const mid = 0.5 * (s.lanes[0].centre + s.lanes[s.lanes.length - 1].centre);
        out.push({ x: s.x + rx * mid, y: s.y + 0.02, z: s.z + rz * mid, yaw, hex: primaryHex });
      }
    }
  }
  return out;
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

/** Emits a textured visual road-surface overlay ribbon along an edge with metric UVs. */
function appendOverlayRibbon(
  builder: GeoBuilder,
  edge: CompiledEdge,
  sampleLanes: readonly (readonly Lane[])[],
  u0: number,
  u1: number,
  latRange: (s: EdgeSample) => readonly [number, number] | null,
  yLift: number,
  uTile: number | null,
  vTile: number,
  vFixed01 = false,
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
  const span = Math.max(1e-6, u1 - u0);
  for (let k = 0; k < us.length; k++) {
    const s = sampleCompiledEdge(edge, us[k], sampleLanes);
    const range = latRange(s);
    if (!range) return;
    const [la, lb] = range;
    const rx = -s.tz, rz = s.tx;
    const uEnd = uTile !== null ? Math.max(0.25, (lb - la) / uTile) : 1;
    const vCoord = vFixed01 ? (us[k] - u0) / span : us[k] / vTile;
    rowA.push(builder.addVert(s.x + rx * la, s.y + yLift, s.z + rz * la, 0, 1, 0, 0, vCoord));
    rowB.push(builder.addVert(s.x + rx * lb, s.y + yLift, s.z + rz * lb, 0, 1, 0, uEnd, vCoord));
  }
  for (let k = 0; k < us.length - 1; k++) {
    builder.pushQuadIndices(rowA[k], rowB[k], rowB[k + 1], rowA[k + 1], 0, 1, 0);
  }
}

const EXPANSION_JOINT_THEMES: ReadonlySet<RoadSurfaceTheme> = new Set([
  'harbour', 'wangan', 'touge', 'dam', 'industrial',
]);

/** Builds merged visual surface inlays (cobbles, tram rails, dam deck, steel grates, bridge expansion joints). */
function buildEdgeSurfaceOverlays(
  route: NetworkRoute,
  lanesByEdge: ReadonlyMap<string, readonly (readonly Lane[])[]>,
  surfaceTheme: RoadSurfaceTheme,
): { kind: EdgeSurfaceOverlay; geometry: THREE.BufferGeometry }[] {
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

  const builders = new Map<EdgeSurfaceOverlay, GeoBuilder>();
  const getBuilder = (kind: EdgeSurfaceOverlay) => {
    let b = builders.get(kind);
    if (!b) builders.set(kind, (b = new GeoBuilder(false)));
    return b;
  };
  const emitJoints = Boolean(resolvedCityDecorator(route.definition)) && EXPANSION_JOINT_THEMES.has(surfaceTheme);

  for (const edge of route.compiledEdges) {
    if (internalVia.has(edge.id)) continue;
    const sampleLanes = lanesByEdge.get(edge.id)!;
    const uStart = startMouthSetback.get(edge.id) ?? 0;
    const uEnd = edge.length - (endMouthSetback.get(edge.id) ?? 0);
    if (uEnd - uStart < 1.0) continue;

    const kind = edge.definition.surfaceOverlay;
    if (kind) {
      const b = getBuilder(kind);
      if (kind === 'cobble' || kind === 'concreteDeck') {
        appendOverlayRibbon(
          b, edge, sampleLanes, uStart, uEnd,
          s => [-s.lw + 0.14, s.rw - 0.14],
          0.011, 4.0, 4.0,
        );
      } else if (kind === 'tramRails') {
        appendOverlayRibbon(
          b, edge, sampleLanes, uStart, uEnd,
          () => [-1.45, 1.45],
          0.012, null, 4.0,
        );
      } else if (kind === 'freightRails') {
        appendOverlayRibbon(
          b, edge, sampleLanes, uStart, uEnd,
          () => [-1.55, 1.55],
          0.012, null, 4.0,
        );
      } else if (kind === 'steelGrate') {
        if (edge.definition.jumps?.length) {
          appendOverlayRibbon(
            b, edge, sampleLanes, uStart, uEnd,
            s => [-s.lw + 0.18, s.rw - 0.18],
            0.012, 4.0, 4.0,
          );
        } else {
          // Twin recessed metro/drainage steel grate channels hugging each road shoulder
          appendOverlayRibbon(
            b, edge, sampleLanes, uStart, uEnd,
            s => [-s.lw + 0.42, -s.lw + 1.62],
            0.012, null, 4.0,
          );
          appendOverlayRibbon(
            b, edge, sampleLanes, uStart, uEnd,
            s => [s.rw - 1.62, s.rw - 0.42],
            0.012, null, 4.0,
          );
        }
      }
    }

    // Periodic steel expansion-joint plates across elevated viaduct/bridge spans
    if (emitJoints && edge.slabThickness > 0 && uEnd - uStart > 28) {
      const jb = getBuilder('expansionJoints');
      for (let u = uStart + 14; u <= uEnd - 14; u += 26) {
        const s = sampleCompiledEdge(edge, u, sampleLanes);
        if (s.y <= 1.5) continue;
        appendOverlayRibbon(
          jb, edge, sampleLanes, u - 0.36, u + 0.36,
          ss => [-ss.lw + 0.18, ss.rw - 0.18],
          0.013, 3.2, 1.0, true,
        );
      }
    }
  }

  const out: { kind: EdgeSurfaceOverlay; geometry: THREE.BufferGeometry }[] = [];
  for (const [kind, b] of builders) {
    if (!b.empty) out.push({ kind, geometry: b.build() });
  }
  return out;
}

/** Splits a BarrierRun seamlessly at shared vertices whenever per-edge barrierTheme overrides change. */
function splitBarrierRunByTheme(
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

const DELINEATOR_THEME_SPEC: Readonly<Record<BarrierTheme, {
  hSize: readonly [number, number, number];
  rSize: readonly [number, number, number];
  leftHex: number;
  rightHex: number;
}>> = {
  cyber: { hSize: [0.055, 0.14, 0.42], rSize: [0.03, 0.075, 0.32], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE },
  touge: { hSize: [0.06, 0.24, 0.18], rSize: [0.034, 0.16, 0.12], leftHex: 0xff3e36, rightHex: REFLECTOR_WHITE },
  harbour: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff8c1a, rightHex: 0xffc832 },
  dam: { hSize: [0.06, 0.16, 0.40], rSize: [0.032, 0.09, 0.30], leftHex: 0xffaa30, rightHex: 0xcceeff },
  metro: { hSize: [0.05, 0.12, 0.48], rSize: [0.028, 0.07, 0.38], leftHex: 0xf2b824, rightHex: REFLECTOR_WHITE },
  shuto: { hSize: [0.055, 0.15, 0.46], rSize: [0.03, 0.085, 0.36], leftHex: REFLECTOR_AMBER, rightHex: REFLECTOR_WHITE },
  heritage: { hSize: [0.045, 0.10, 0.22], rSize: [0.024, 0.055, 0.16], leftHex: 0xe0a64c, rightHex: 0xf0e4cc },
  industrial: { hSize: [0.08, 0.18, 0.26], rSize: [0.04, 0.11, 0.20], leftHex: 0xff741c, rightHex: 0xffc230 },
};

/**
 * Builds the full daytime street-road presentation for a 3D `NetworkRoute` (`presentation: 'city'`).
 * Whole street layer (road + kerbs + markings + barriers + accent + reflectors + glass/posts) stays <= 10 draw calls.
 */
export function buildNetworkCityMesh(route: NetworkRoute, options?: NetworkCityMeshOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'network-city';

  const decorator = resolvedCityDecorator(route.definition);
  const barrierTheme = route.definition.barrierTheme ?? defaultBarrierThemeFor(decorator);
  const surfaceTheme = defaultRoadThemeFor(decorator);
  const mats = createStreetMaterials(
    false,
    decorator === 'kurogane-ridge' ? 'coastal' : 'standard',
    barrierTheme,
    surfaceTheme,
  );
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

  // 1b. Optional per-edge visual road surface inlays & bridge expansion-joint plates
  const overlayMats: THREE.MeshStandardMaterial[] = [];
  for (const ov of buildEdgeSurfaceOverlays(route, lanesByEdge, surfaceTheme)) {
    const ovMat = createSurfaceOverlayMaterial(ov.kind);
    overlayMats.push(ovMat);
    const ovMesh = new THREE.Mesh(ov.geometry, ovMat);
    ovMesh.name = `network-surface-overlay-${ov.kind}`;
    ovMesh.userData.noShadowCast = true;
    group.add(ovMesh);
  }

  // 2–5. Themed road borders (with per-edge barrierTheme overrides), 3D trim rails/posts/bollards, kerbs, accent line, and delineators
  const kerbBuilder = new GeoBuilder(false);
  const barrierBuilders = new Map<BarrierTheme, GeoBuilder>([[barrierTheme, new GeoBuilder(false)]]);
  const trimBuilders = new Map<BarrierTheme, GeoBuilder>([[barrierTheme, new GeoBuilder(true)]]);
  const getBarrierBuilder = (th: BarrierTheme) => {
    let b = barrierBuilders.get(th);
    if (!b) barrierBuilders.set(th, (b = new GeoBuilder(false)));
    return b;
  };
  const getTrimBuilder = (th: BarrierTheme) => {
    let b = trimBuilders.get(th);
    if (!b) trimBuilders.set(th, (b = new GeoBuilder(true)));
    return b;
  };
  const accentBuilder = new GeoBuilder(true);
  const delineators: DelineatorSample[] = [];
  const crossing = route.definition.startArea?.crossing;
  const overrideEdges = route.compiledEdges
    .filter(e => e.definition.barrierTheme && e.definition.barrierTheme !== barrierTheme)
    .map(e => {
      let maxHalfW = 0;
      for (let i = 0; i < e.sampleCount; i++) {
        maxHalfW = Math.max(maxHalfW, Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
      }
      return { edge: e, theme: e.definition.barrierTheme!, maxHalfW };
    });

  for (const run of route.barriers) {
    const pieces = splitBarrierRunByTheme(run, overrideEdges, barrierTheme);
    for (const pc of pieces) {
      appendBarrierRunVisuals(
        pc.run,
        H,
        kerbBuilder,
        getBarrierBuilder(pc.theme),
        getTrimBuilder(pc.theme),
        accentBuilder,
        delineators,
        crossing,
        pc.theme,
        pc.capStart,
        pc.capEnd,
      );
    }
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

  // 3. Markings: yellow left edge + double-yellow opposing dividers; white right edge + dashes + stop bars; circuit accents
  const yellowBuilder = new GeoBuilder(false);
  const whiteBuilder = new GeoBuilder(false);
  const accentMarkBuilder = new GeoBuilder(true);
  appendAllMarkings(
    route,
    yellowBuilder,
    whiteBuilder,
    accentMarkBuilder,
    route.definition.paintOneWay ? oneWayPaintLanes(lanesByEdge) : lanesByEdge,
    surfaceTheme,
  );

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

  let accentMarkAttached = false;
  if (!accentMarkBuilder.empty) {
    const accentMarkMesh = new THREE.Mesh(accentMarkBuilder.build(), mats.accentMarkMat);
    accentMarkMesh.name = 'network-accent-markings';
    accentMarkMesh.userData.noShadowCast = true;
    group.add(accentMarkMesh);
    accentMarkAttached = true;
  } else {
    mats.accentMarkMat.dispose();
  }

  // 3b. Recessed luminous cat's-eye road studs (1 InstancedMesh draw call on night/dusk/expressway circuits)
  const catEyeList = collectCatEyes(route, lanesByEdge, surfaceTheme);
  let catEyeAttached = false;
  if (catEyeList.length > 0) {
    const catEyes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.036, 0.24), mats.catEyeMat, catEyeList.length);
    catEyes.name = 'network-catseyes';
    catEyes.userData.noShadowCast = true;
    const cm = new THREE.Matrix4();
    const cq = new THREE.Quaternion();
    const cup = new THREE.Vector3(0, 1, 0);
    const cpos = new THREE.Vector3();
    const cscale = new THREE.Vector3(1, 1, 1);
    const ccol = new THREE.Color();
    for (let i = 0; i < catEyeList.length; i++) {
      const ce = catEyeList[i];
      cq.setFromAxisAngle(cup, ce.yaw);
      catEyes.setMatrixAt(i, cm.compose(cpos.set(ce.x, ce.y, ce.z), cq, cscale));
      catEyes.setColorAt(i, ccol.setHex(ce.hex));
    }
    catEyes.count = catEyeList.length;
    catEyes.computeBoundingSphere();
    group.add(catEyes);
    catEyeAttached = true;
  } else {
    mats.catEyeMat.dispose();
  }

  // 4. Blocked-street placeholder concrete barricades (separate named child + clean opt-out hook for C1a-5)
  const barricadeGeo = placeholderBarricades
    ? buildPlaceholderBarricadeBlocks(getBlockedBarricadePlacements(route), delineators)
    : null;

  let wallBodyAttached = false;
  const primaryBarrierBuilder = barrierBuilders.get(barrierTheme)!;
  if (!primaryBarrierBuilder.empty) {
    const barrierMesh = new THREE.Mesh(primaryBarrierBuilder.build(), mats.wallBodyMat);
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

  const primaryTrimBuilder = trimBuilders.get(barrierTheme)!;
  if (!primaryTrimBuilder.empty) {
    const trimMesh = new THREE.Mesh(primaryTrimBuilder.build(), mats.barrierTrimMat);
    trimMesh.name = 'network-barrier-trim';
    group.add(trimMesh);
  } else {
    mats.barrierTrimMat.dispose();
  }

  // Per-edge override barrier theme meshes (0 extra draw calls when no edge overrides exist)
  const extraWallBodies: THREE.MeshStandardMaterial[] = [];
  for (const [th, b] of barrierBuilders) {
    if (th === barrierTheme) continue;
    const tb = trimBuilders.get(th);
    if (b.empty && (!tb || tb.empty)) continue;
    const extraMats = createBarrierThemeMaterials(th);
    if (!b.empty) {
      const m = new THREE.Mesh(b.build(), extraMats.wallBodyMat);
      m.name = `network-barriers-${th}`;
      group.add(m);
      extraWallBodies.push(extraMats.wallBodyMat);
    } else {
      extraMats.wallBodyMat.map?.dispose();
      extraMats.wallBodyMat.dispose();
    }
    if (tb && !tb.empty) {
      const tm = new THREE.Mesh(tb.build(), extraMats.barrierTrimMat);
      tm.name = `network-barrier-trim-${th}`;
      group.add(tm);
    } else {
      extraMats.barrierTrimMat.dispose();
    }
  }

  if (!accentBuilder.empty) {
    const accentMesh = new THREE.Mesh(accentBuilder.build(), mats.wallAccentMat);
    accentMesh.name = 'network-wall-accent';
    group.add(accentMesh);
  } else {
    mats.wallAccentMat.dispose();
  }

  // 5. Themed reflector delineators (2 InstancedMesh draw calls)
  if (delineators.length > 0) {
    const dSpec = DELINEATOR_THEME_SPEC[barrierTheme];
    const housings = new THREE.InstancedMesh(new THREE.BoxGeometry(...dSpec.hSize), mats.housingMat, delineators.length);
    const reflectors = new THREE.InstancedMesh(new THREE.BoxGeometry(...dSpec.rSize), mats.reflectorMat, delineators.length);
    housings.name = 'network-delineator-housings';
    reflectors.name = 'network-delineator-reflectors';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const colLeft = new THREE.Color(dSpec.leftHex);
    const colRight = new THREE.Color(dSpec.rightHex);

    for (let i = 0; i < delineators.length; i++) {
      const d = delineators[i];
      const yaw = Math.atan2(-d.nz, d.nx);
      q.setFromAxisAngle(up, yaw);
      const y = d.y + (d.mountY ?? 0.74);
      housings.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.026, y, d.z - d.nz * 0.026), q, scale));
      reflectors.setMatrixAt(i, m.compose(pos.set(d.x - d.nx * 0.044, y, d.z - d.nz * 0.044), q, scale));
      reflectors.setColorAt(i, d.amber ? colLeft : colRight);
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

  // 6. Highway sound walls (translucent themed glass panels + steel H-posts) on edges with visualBarrierStyle: 'soundwall'
  const soundwalls = buildSoundwallGeometries(route, H, lanesByEdge);
  if (soundwalls) {
    const swSpec = SOUNDWALL_THEME_SPECS[barrierTheme];
    const glassMat = new THREE.MeshStandardMaterial({
      color: swSpec.glassHex,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: swSpec.glassOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: swSpec.postHex,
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

  // 8. Bespoke themed Start/Finish portal & checker strip at route.startS (at road's elevation there)
  const sp = route.sampleAt(route.startS, createSection());
  const gantry = buildStartGantry(sp, surfaceTheme);
  gantry.group.name = 'start-gantry';
  group.add(gantry.group);

  const checkerMesh = buildStartCheckerStrip(sp, mats.checkerMat);
  checkerMesh.name = 'start-checker';
  group.add(checkerMesh);

  setTrackMaterialRefs({
    road: mats.roadMat,
    yellowMark: mats.yellowMarkMat,
    whiteMark: mats.whiteMarkMat,
    accentMark: accentMarkAttached ? mats.accentMarkMat : undefined,
    checker: mats.checkerMat,
    wallBody: mats.wallBodyMat,
    extraWallBodies: extraWallBodies.length > 0 ? extraWallBodies : undefined,
    kerb: mats.kerbMat,
    wallAccent: mats.wallAccentMat,
    reflectors: mats.reflectorMat,
    catEyes: catEyeAttached ? mats.catEyeMat : undefined,
    gantrySign: gantry.signMat,
    gantryRail: gantry.railMat,
    viaductConcrete: viaductMat,
    overlays: overlayMats.length > 0 ? overlayMats : undefined,
    markingPalette: mats.markingPalette,
  });

  return group;
}
