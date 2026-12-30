// Shared geometry builder and road-surface mesh helpers for NetworkRoute city roads.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';
import { buildRouteGroundMesh } from './routeGround';
import {
  createProjection,
  resolvedCityDecorator,
  type EdgeSurfaceOverlay,
  type Hint,
  type Lane,
  type RoadSurfaceTheme,
} from './route';

export const BLOCKED_APRON_EXTRA = 2.0; // matches routeGround.ts / C1A-DESIGN §1.3
export const BARRIER_BASE_W = 0.56;

/** Subtracts sorted/unsorted intervals from [uMin, uMax], returning remaining intervals >= minLen. */
export function subtractIntervals(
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

export interface EdgeSample {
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

export function sampleCompiledEdge(edge: CompiledEdge, u: number, sampleLanes: readonly (readonly Lane[])[]): EdgeSample {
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

/** Lightweight indexed geometry accumulator with winding guaranteed to face desired normals. */
export class GeoBuilder {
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
export function buildAsphaltGeometry(route: NetworkRoute): THREE.BufferGeometry {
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

/** Appends an octagonal vertical prism from y0 to y1 centred at (cx, cz). */
export function appendOctagonalColumn(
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
export function buildElevatedStructuresGeometry(route: NetworkRoute): THREE.BufferGeometry | null {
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
export function appendOverlayRibbon(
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
export function buildEdgeSurfaceOverlays(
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
