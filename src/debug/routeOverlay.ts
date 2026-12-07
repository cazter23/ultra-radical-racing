// Dev-only route authoring debug overlay (decision 0010 migration step 4, C1A-DESIGN §3.1).
// Geometry builders are Node-safe (no DOM/WebGL); `routeOverlaySystem` is browser-only.
import * as THREE from 'three';
import type { Car } from '../car/Car';
import type { System } from '../game/system';
import type { World } from '../game/world';
import type { DrivingRoute } from '../track/DrivingRoute';
import { NetworkRoute, type CompiledEdge, type CompiledJunction } from '../track/NetworkRoute';
import { createSection, type LaneConnector, type PlanSegment, type Section } from '../track/route';

/** Vertical lift (m) above road surface so overlay lines never z-fight. */
const LIFT = 0.15;
const PATCH_LIFT = 0.13;
const LANE_TICK_SPACING = 20; // m between lane direction chevrons
const BARRICADE_THICKNESS = 3.0; // matches networkGeometry.ts
const BARRICADE_HEIGHT = 4.0;
const BARRICADE_SIDE_OVERLAP = 0.5;
const HUD_ID = 'route-overlay-hud';

// Palette (C1A-DESIGN §3.1)
const COL_LANE_FWD = 0x00e8ff;
const COL_LANE_ONCOMING = 0xff9a28;
const COL_BARRIER = 0x22c55e;
const COL_GAP = 0xf43f5e;
const COL_BARRICADE = 0xef4444;
const COL_JUNCTION_PATCH = 0xfde047;
const COL_CONN_ROUTE = 0x10b981;
const COL_CONN_OFFROUTE = 0xa855f7;
const COL_SHORTCUT_MARK = 0xd946ef;
const COL_CHECKPOINT = 0xfacc15;
const COL_JUMP = 0xec4899;
const COL_NO_TRAFFIC = 0xfb923c;
const COL_PIN_PLAYER = 0xffffff;
const COL_PIN_PLAYER_SEG = 0x00ffff;
const COL_PIN_RIVAL = 0x38bdf8;
const COL_PIN_TRAFFIC = 0xfbbf24;
const COL_PIN_WRECK = 0xef4444;

const _tmpColor = new THREE.Color();

function hexToRgb(hex: number): [number, number, number] {
  _tmpColor.setHex(hex);
  return [_tmpColor.r, _tmpColor.g, _tmpColor.b];
}

class LineBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];

  get segmentCount(): number {
    return this.pos.length / 6;
  }

  push(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    rgb: readonly [number, number, number],
  ): void {
    this.pos.push(x0, y0, z0, x1, y1, z1);
    this.col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
  }

  /** V-chevron pointing along unit horizontal tangent (tx, tz), with right vector (-tz, tx). */
  pushChevron(
    cx: number, cy: number, cz: number,
    tx: number, tz: number,
    size: number,
    rgb: readonly [number, number, number],
  ): void {
    const rx = -tz;
    const rz = tx;
    const tipX = cx + tx * size * 0.7;
    const tipZ = cz + tz * size * 0.7;
    const backX = cx - tx * size * 0.7;
    const backZ = cz - tz * size * 0.7;
    const wing = size * 0.65;
    this.push(backX - rx * wing, cy, backZ - rz * wing, tipX, cy, tipZ, rgb);
    this.push(backX + rx * wing, cy, backZ + rz * wing, tipX, cy, tipZ, rgb);
  }

  toGeometry(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return geo;
  }
}

export interface RouteOverlayStaticBuild {
  lanes: THREE.BufferGeometry | null;
  barriers: THREE.BufferGeometry | null;
  junctionLines: THREE.BufferGeometry | null;
  junctionPatches: THREE.BufferGeometry | null;
  markers: THREE.BufferGeometry | null;
  counts: {
    laneSegments: number;
    barrierSegments: number;
    junctionLineSegments: number;
    junctionPatchTriangles: number;
    markerSegments: number;
  };
}

// ---- Plan-curve sampler for explicit LaneConnector.plan curves

interface PlanPt {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

function samplePlanSegments(plan: readonly PlanSegment[]): PlanPt[] {
  const pts: PlanPt[] = [];
  for (let s = 0; s < plan.length; s++) {
    const seg = plan[s];
    if (seg.kind === 'line') {
      const dx = seg.to[0] - seg.from[0];
      const dz = seg.to[1] - seg.from[1];
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      const steps = Math.max(1, Math.ceil(len / 2));
      for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        pts.push({ x: seg.from[0] + dx * t, z: seg.from[1] + dz * t, tx, tz });
      }
    } else if (seg.kind === 'arc') {
      const len = seg.radius * Math.abs(seg.sweep);
      const steps = Math.max(4, Math.ceil(len / 1.5));
      const sign = seg.sweep >= 0 ? 1 : -1;
      for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
        const ang = seg.startAngle + seg.sweep * (k / steps);
        pts.push({
          x: seg.center[0] + seg.radius * Math.cos(ang),
          z: seg.center[1] + seg.radius * Math.sin(ang),
          tx: -Math.sin(ang) * sign,
          tz: Math.cos(ang) * sign,
        });
      }
    } else {
      const c = seg.controls;
      const chord = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]);
      const steps = Math.max(8, Math.ceil(chord / 1.5));
      for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        const u = 1 - t;
        const u2 = u * u;
        const t2 = t * t;
        const x = u2 * u * c[0][0] + 3 * u2 * t * c[1][0] + 3 * u * t2 * c[2][0] + t2 * t * c[3][0];
        const z = u2 * u * c[0][1] + 3 * u2 * t * c[1][1] + 3 * u * t2 * c[2][1] + t2 * t * c[3][1];
        const dx = 3 * u2 * (c[1][0] - c[0][0]) + 6 * u * t * (c[2][0] - c[1][0]) + 3 * t2 * (c[3][0] - c[2][0]);
        const dz = 3 * u2 * (c[1][1] - c[0][1]) + 6 * u * t * (c[2][1] - c[1][1]) + 3 * t2 * (c[3][1] - c[2][1]);
        const l = Math.hypot(dx, dz) || 1;
        pts.push({ x, z, tx: dx / l, tz: dz / l });
      }
    }
  }
  return pts;
}

// ---- Layer 1: Lanes & direction ticks (every physical edge on NetworkRoute, or closed loop on flat Track)

function buildLanesLayer(track: DrivingRoute): LineBuilder {
  const lb = new LineBuilder();
  const fwdRgb = hexToRgb(COL_LANE_FWD);
  const oncRgb = hexToRgb(COL_LANE_ONCOMING);

  if (track instanceof NetworkRoute) {
    for (const edge of track.compiledEdges) {
      appendNetworkEdgeLanes(lb, edge, fwdRgb, oncRgb);
    }
    return lb;
  }

  // Flat Track (LegacyLoop / FlatRoute)
  const secA = createSection();
  const secB = createSection();
  const n = track.n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    track.sectionAt(i, secA);
    track.sectionAt(j, secB);
    const rxA = -secA.tz, rzA = secA.tx;
    const rxB = -secB.tz, rzB = secB.tx;
    for (let l = 0; l < secA.lanes.length; l++) {
      const la = secA.lanes[l];
      const lbLane = secB.lanes.find(x => x.id === la.id) ?? secB.lanes[l];
      if (!lbLane) continue;
      const rgb = la.direction === 1 ? fwdRgb : oncRgb;
      lb.push(
        secA.x + rxA * la.centre, LIFT, secA.z + rzA * la.centre,
        secB.x + rxB * lbLane.centre, LIFT, secB.z + rzB * lbLane.centre,
        rgb,
      );
    }
  }

  // Direction chevrons every 20 m along flat route.
  for (let s = LANE_TICK_SPACING * 0.5; s < track.length; s += LANE_TICK_SPACING) {
    track.sampleAt(s, secA);
    const rx = -secA.tz, rz = secA.tx;
    for (const lane of secA.lanes) {
      const rgb = lane.direction === 1 ? fwdRgb : oncRgb;
      const cx = secA.x + rx * lane.centre;
      const cz = secA.z + rz * lane.centre;
      lb.pushChevron(cx, LIFT, cz, secA.tx * lane.direction, secA.tz * lane.direction, 1.3, rgb);
    }
  }
  return lb;
}

function appendNetworkEdgeLanes(
  lb: LineBuilder,
  edge: CompiledEdge,
  fwdRgb: readonly [number, number, number],
  oncRgb: readonly [number, number, number],
): void {
  const m = edge.sampleCount;
  if (m < 2) return;

  let prevProf = edge.profileAt(edge.sampleU[0]);
  let nextTickU = Math.min(LANE_TICK_SPACING * 0.5, edge.length * 0.5);

  for (let i = 0; i < m - 1; i++) {
    const u0 = edge.sampleU[i];
    const u1 = edge.sampleU[i + 1];
    const currProf = edge.profileAt(u1);

    const rx0 = -edge.planTz[i], rz0 = edge.planTx[i];
    const rx1 = -edge.planTz[i + 1], rz1 = edge.planTx[i + 1];
    const y0 = edge.py[i] + LIFT;
    const y1 = edge.py[i + 1] + LIFT;

    for (let l = 0; l < prevProf.lanes.length; l++) {
      const la = prevProf.lanes[l];
      const lbLane = currProf.lanes.find(x => x.id === la.id) ?? currProf.lanes[l];
      if (!lbLane) continue;
      const rgb = la.direction === 1 ? fwdRgb : oncRgb;
      lb.push(
        edge.px[i] + rx0 * la.centre, y0, edge.pz[i] + rz0 * la.centre,
        edge.px[i + 1] + rx1 * lbLane.centre, y1, edge.pz[i + 1] + rz1 * lbLane.centre,
        rgb,
      );
    }

    // Emit chevron ticks at every 20 m interval crossed by this segment.
    while (nextTickU <= u1 + 1e-9 && nextTickU < edge.length - 1e-6) {
      const span = u1 - u0;
      const f = span > 1e-9 ? Math.min(1, Math.max(0, (nextTickU - u0) / span)) : 0;
      const cx = edge.px[i] + (edge.px[i + 1] - edge.px[i]) * f;
      const cy = edge.py[i] + (edge.py[i + 1] - edge.py[i]) * f + LIFT;
      const cz = edge.pz[i] + (edge.pz[i + 1] - edge.pz[i]) * f;
      let tx = edge.planTx[i] + (edge.planTx[i + 1] - edge.planTx[i]) * f;
      let tz = edge.planTz[i] + (edge.planTz[i + 1] - edge.planTz[i]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const rx = -tz, rz = tx;
      const tickProf = edge.profileAt(nextTickU);
      for (const lane of tickProf.lanes) {
        const rgb = lane.direction === 1 ? fwdRgb : oncRgb;
        lb.pushChevron(
          cx + rx * lane.centre, cy, cz + rz * lane.centre,
          tx * lane.direction, tz * lane.direction,
          1.3, rgb,
        );
      }
      nextTickU += LANE_TICK_SPACING;
    }

    prevProf = currProf;
  }
}

// ---- Layer 2: Barrier runs, gaps, open-run end caps, and blocked-street barricade boxes

function buildBarriersLayer(track: DrivingRoute): LineBuilder {
  const lb = new LineBuilder();
  const barRgb = hexToRgb(COL_BARRIER);
  const gapRgb = hexToRgb(COL_GAP);
  const bcdRgb = hexToRgb(COL_BARRICADE);

  // Active barrier inner faces + open-run end caps.
  for (const run of track.barriers) {
    const pts = run.points;
    if (pts.length < 2) continue;
    const count = run.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      lb.push(a.x, a.y + LIFT, a.z, b.x, b.y + LIFT, b.z, barRgb);
    }
    if (!run.closed) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      for (const p of [first, last]) {
        const y0 = p.y + LIFT;
        // Vertical end-cap post + outward thickness tick.
        lb.push(p.x, y0, p.z, p.x, y0 + 1.5, p.z, gapRgb);
        lb.push(p.x, y0, p.z, p.x + p.nx * p.thickness, y0, p.z + p.nz * p.thickness, gapRgb);
      }
    }
  }

  if (track instanceof NetworkRoute) {
    // Dashed barrier gaps along edges.
    for (const edge of track.compiledEdges) {
      for (const gap of edge.barrierGaps) {
        appendBarrierGap(lb, edge, gap.side, gap.startU, gap.endU, gapRgb);
      }
    }

    // Recessed blocked-street barricade boxes.
    for (const junc of track.junctions) {
      for (const arm of junc.blockedArms) {
        const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
        const dx = arm.dirXZ[0] / dl;
        const dz = arm.dirXZ[1] / dl;
        const rx = -dz;
        const rz = dx;
        const ox = arm.origin[0];
        const oz = arm.origin[2];
        const d0 = arm.barricadeSetback;
        const d1 = d0 + BARRICADE_THICKNESS;
        const hs = arm.width * 0.5 + BARRICADE_SIDE_OVERLAP;
        const y0 = junc.y + LIFT;
        const y1 = junc.y + BARRICADE_HEIGHT;

        const c = (d: number, lat: number, y: number): [number, number, number] => [
          ox + dx * d + rx * lat,
          y,
          oz + dz * d + rz * lat,
        ];
        const fbl = c(d0, -hs, y0), fbr = c(d0, hs, y0);
        const ftl = c(d0, -hs, y1), ftr = c(d0, hs, y1);
        const bbl = c(d1, -hs, y0), bbr = c(d1, hs, y0);
        const btl = c(d1, -hs, y1), btr = c(d1, hs, y1);

        // Front face + X
        lb.push(...fbl, ...fbr, bcdRgb);
        lb.push(...ftl, ...ftr, bcdRgb);
        lb.push(...fbl, ...ftl, bcdRgb);
        lb.push(...fbr, ...ftr, bcdRgb);
        lb.push(...fbl, ...ftr, bcdRgb);
        lb.push(...fbr, ...ftl, bcdRgb);
        // Back face
        lb.push(...bbl, ...bbr, bcdRgb);
        lb.push(...btl, ...btr, bcdRgb);
        lb.push(...bbl, ...btl, bcdRgb);
        lb.push(...bbr, ...btr, bcdRgb);
        // Depth edges
        lb.push(...fbl, ...bbl, bcdRgb);
        lb.push(...fbr, ...bbr, bcdRgb);
        lb.push(...ftl, ...btl, bcdRgb);
        lb.push(...ftr, ...btr, bcdRgb);
      }
    }
  }

  return lb;
}

function appendBarrierGap(
  lb: LineBuilder,
  edge: CompiledEdge,
  side: 1 | -1,
  startU: number,
  endU: number,
  rgb: readonly [number, number, number],
): void {
  const m = edge.sampleCount;
  const offsets = side === -1 ? edge.leftRibbonOffsets : edge.rightRibbonOffsets;
  let distAcc = 0;
  const dashLen = 2.0;

  for (let i = 0; i < m - 1; i++) {
    const u0 = edge.sampleU[i];
    const u1 = edge.sampleU[i + 1];
    if (u1 <= startU + 1e-6 || u0 >= endU - 1e-6) continue;

    const rx0 = -edge.planTz[i], rz0 = edge.planTx[i];
    const rx1 = -edge.planTz[i + 1], rz1 = edge.planTx[i + 1];
    const x0 = edge.px[i] + rx0 * offsets[i];
    const y0 = edge.py[i] + LIFT + 0.02;
    const z0 = edge.pz[i] + rz0 * offsets[i];
    const x1 = edge.px[i + 1] + rx1 * offsets[i + 1];
    const y1 = edge.py[i + 1] + LIFT + 0.02;
    const z1 = edge.pz[i + 1] + rz1 * offsets[i + 1];

    const segLen = Math.hypot(x1 - x0, z1 - z0);
    // Emit alternating dashes.
    if (Math.floor(distAcc / dashLen) % 2 === 0) {
      lb.push(x0, y0, z0, x1, y1, z1, rgb);
    }
    distAcc += segLen;
  }
}

// ---- Layer 3: Junction patches, lane connectors & shortcut-tagged branches (NetworkRoute only)

function buildJunctionsLayer(track: DrivingRoute): {
  lines: LineBuilder;
  patchGeo: THREE.BufferGeometry | null;
  patchTriCount: number;
} {
  const lb = new LineBuilder();
  if (!(track instanceof NetworkRoute)) {
    return { lines: lb, patchGeo: null, patchTriCount: 0 };
  }

  const patchRgb = hexToRgb(COL_JUNCTION_PATCH);
  const routeConnRgb = hexToRgb(COL_CONN_ROUTE);
  const offConnRgb = hexToRgb(COL_CONN_OFFROUTE);
  const shortcutRgb = hexToRgb(COL_SHORTCUT_MARK);

  const patchPos: number[] = [];

  for (const junc of track.junctions) {
    const b = junc.boundary;
    const yLine = junc.y + LIFT + 0.02;
    const yPatch = junc.y + PATCH_LIFT;

    // Patch outline & star-fan fill mesh.
    for (let i = 0; i < b.length; i++) {
      const va = b[i];
      const vb = b[(i + 1) % b.length];
      lb.push(va.x, yLine, va.z, vb.x, yLine, vb.z, patchRgb);
      patchPos.push(junc.cx, yPatch, junc.cz, va.x, yPatch, va.z, vb.x, yPatch, vb.z);
    }

    // Small centroid cross inside the patch.
    lb.push(junc.cx - 1.5, yLine, junc.cz, junc.cx + 1.5, yLine, junc.cz, patchRgb);
    lb.push(junc.cx, yLine, junc.cz - 1.5, junc.cx, yLine, junc.cz + 1.5, patchRgb);

    // Lane connectors with direction arrows.
    for (const conn of junc.definition.connectors) {
      const toEdge = track.edgeById(conn.toEdgeId);
      const fromEdge = track.edgeById(conn.fromEdgeId);
      const isOffRoute = Boolean(conn.offRoute || toEdge?.definition.shortcut || fromEdge?.definition.shortcut);
      const rgb = isOffRoute ? offConnRgb : routeConnRgb;
      appendConnector(lb, track, junc, conn, rgb);
    }
  }

  // Mark shortcut-tagged branches along their centreline and mouths.
  for (const edge of track.compiledEdges) {
    if (!edge.definition.shortcut) continue;
    appendShortcutMarks(lb, edge, shortcutRgb);
  }

  let patchGeo: THREE.BufferGeometry | null = null;
  if (patchPos.length > 0) {
    patchGeo = new THREE.BufferGeometry();
    patchGeo.setAttribute('position', new THREE.Float32BufferAttribute(patchPos, 3));
  }

  return { lines: lb, patchGeo, patchTriCount: patchPos.length / 9 };
}

function appendConnector(
  lb: LineBuilder,
  route: NetworkRoute,
  junc: CompiledJunction,
  conn: LaneConnector,
  rgb: readonly [number, number, number],
): void {
  const y = junc.y + LIFT + 0.04;

  if (conn.plan && conn.plan.length > 0) {
    const pts = samplePlanSegments(conn.plan);
    if (pts.length < 2) return;
    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      lb.push(pts[i].x, y, pts[i].z, pts[i + 1].x, y, pts[i + 1].z, rgb);
      totalLen += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    }
    // Direction arrows at mid and near end.
    const mid = pts[Math.floor(pts.length * 0.5)];
    lb.pushChevron(mid.x, y, mid.z, mid.tx, mid.tz, 1.4, rgb);
    if (totalLen > 12) {
      const nearEnd = pts[Math.max(1, pts.length - 2)];
      lb.pushChevron(nearEnd.x, y, nearEnd.z, nearEnd.tx, nearEnd.tz, 1.2, rgb);
    }
    return;
  }

  if (conn.viaEdgeId) {
    const via = route.edgeById(conn.viaEdgeId);
    if (via && via.sampleCount >= 2) {
      const m = via.sampleCount;
      let prevLane = via.profileAt(via.sampleU[0]).lanes.find(l => l.id === conn.fromLaneId)
        ?? via.profileAt(via.sampleU[0]).lanes[0];
      for (let i = 0; i < m - 1; i++) {
        const nextLane = via.profileAt(via.sampleU[i + 1]).lanes.find(l => l.id === conn.toLaneId || l.id === conn.fromLaneId)
          ?? prevLane;
        if (!prevLane || !nextLane) continue;
        const rx0 = -via.planTz[i], rz0 = via.planTx[i];
        const rx1 = -via.planTz[i + 1], rz1 = via.planTx[i + 1];
        lb.push(
          via.px[i] + rx0 * prevLane.centre, via.py[i] + LIFT + 0.04, via.pz[i] + rz0 * prevLane.centre,
          via.px[i + 1] + rx1 * nextLane.centre, via.py[i + 1] + LIFT + 0.04, via.pz[i + 1] + rz1 * nextLane.centre,
          rgb,
        );
        prevLane = nextLane;
      }
      const midIdx = Math.floor(m * 0.5);
      const midLane = via.profileAt(via.sampleU[midIdx]).lanes.find(l => l.id === conn.fromLaneId)
        ?? via.profileAt(via.sampleU[midIdx]).lanes[0];
      if (midLane) {
        const rx = -via.planTz[midIdx], rz = via.planTx[midIdx];
        lb.pushChevron(
          via.px[midIdx] + rx * midLane.centre, via.py[midIdx] + LIFT + 0.04, via.pz[midIdx] + rz * midLane.centre,
          via.planTx[midIdx] * midLane.direction, via.planTz[midIdx] * midLane.direction,
          1.4, rgb,
        );
      }
    }
  }
}

function appendShortcutMarks(
  lb: LineBuilder,
  edge: CompiledEdge,
  rgb: readonly [number, number, number],
): void {
  const m = edge.sampleCount;
  if (m < 2) return;

  // Transverse bars at start & end of shortcut branch + double chevrons every 15 m along centreline.
  for (const idx of [0, m - 1]) {
    const rx = -edge.planTz[idx], rz = edge.planTx[idx];
    const y = edge.py[idx] + LIFT + 0.06;
    lb.push(
      edge.px[idx] - rx * edge.leftWidths[idx], y, edge.pz[idx] - rz * edge.leftWidths[idx],
      edge.px[idx] + rx * edge.rightWidths[idx], y, edge.pz[idx] + rz * edge.rightWidths[idx],
      rgb,
    );
  }

  let nextU = 7.5;
  for (let i = 0; i < m - 1; i++) {
    const u0 = edge.sampleU[i];
    const u1 = edge.sampleU[i + 1];
    while (nextU <= u1 + 1e-9 && nextU < edge.length - 1e-6) {
      const span = u1 - u0;
      const f = span > 1e-9 ? Math.min(1, Math.max(0, (nextU - u0) / span)) : 0;
      const cx = edge.px[i] + (edge.px[i + 1] - edge.px[i]) * f;
      const cy = edge.py[i] + (edge.py[i + 1] - edge.py[i]) * f + LIFT + 0.06;
      const cz = edge.pz[i] + (edge.pz[i + 1] - edge.pz[i]) * f;
      let tx = edge.planTx[i] + (edge.planTx[i + 1] - edge.planTx[i]) * f;
      let tz = edge.planTz[i] + (edge.planTz[i + 1] - edge.planTz[i]) * f;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      lb.pushChevron(cx, cy, cz, tx, tz, 2.0, rgb);
      lb.pushChevron(cx - tx * 1.4, cy, cz - tz * 1.4, tx, tz, 1.4, rgb);
      nextU += 15;
    }
  }
}

// ---- Layer 4: Race & track markers (checkpoints, jump ranges, noTrafficSpawn ranges)

function buildMarkersLayer(track: DrivingRoute): LineBuilder {
  const lb = new LineBuilder();
  const cpRgb = hexToRgb(COL_CHECKPOINT);
  const jumpRgb = hexToRgb(COL_JUMP);
  const noTrafRgb = hexToRgb(COL_NO_TRAFFIC);
  const sec = createSection();

  // Checkpoints: start/finish line + every occurrence seam on NetworkRoute (matches race.ts).
  const cpSValues: number[] = [track.startS];
  if (track instanceof NetworkRoute) {
    for (const occ of track.occurrences) {
      if (!cpSValues.some(v => Math.abs(v - occ.startS) < 1e-4)) {
        cpSValues.push(occ.startS);
      }
    }
  }

  for (const s of cpSValues) {
    track.sampleAt(s, sec);
    const rx = -sec.tz, rz = sec.tx;
    const y = sec.position.y + LIFT + 0.05;
    const lx = sec.position.x - rx * sec.leftWidth;
    const lz = sec.position.z - rz * sec.leftWidth;
    const rpx = sec.position.x + rx * sec.rightWidth;
    const rpz = sec.position.z + rz * sec.rightWidth;
    // Bar across road + vertical side posts + forward tick at centre.
    lb.push(lx, y, lz, rpx, y, rpz, cpRgb);
    lb.push(lx, y, lz, lx, y + 1.4, lz, cpRgb);
    lb.push(rpx, y, rpz, rpx, y + 1.4, rpz, cpRgb);
    lb.push(
      sec.position.x, y, sec.position.z,
      sec.position.x + sec.tx * 2.5, y, sec.position.z + sec.tz * 2.5,
      cpRgb,
    );
  }

  if (track instanceof NetworkRoute) {
    // Jump ranges (bright pink rails along both road edges + start/end crossbars).
    for (const edge of track.compiledEdges) {
      for (const j of edge.jumps) {
        appendEdgeRangeRails(lb, edge, j.startU, j.endU, jumpRgb, true);
      }
      // noTrafficSpawn ranges (muted orange edge rails + periodic diagonal ticks).
      for (const r of edge.definition.noTrafficSpawn ?? []) {
        appendEdgeRangeRails(lb, edge, r.startU, r.endU, noTrafRgb, false);
      }
    }
  }

  return lb;
}

function appendEdgeRangeRails(
  lb: LineBuilder,
  edge: CompiledEdge,
  startU: number,
  endU: number,
  rgb: readonly [number, number, number],
  crossBarsAtEnds: boolean,
): void {
  const m = edge.sampleCount;
  let tickAcc = 0;
  let drewStart = false;
  let lastIdx = -1;

  for (let i = 0; i < m - 1; i++) {
    const u0 = edge.sampleU[i];
    const u1 = edge.sampleU[i + 1];
    if (u1 <= startU + 1e-6 || u0 >= endU - 1e-6) continue;

    const rx0 = -edge.planTz[i], rz0 = edge.planTx[i];
    const rx1 = -edge.planTz[i + 1], rz1 = edge.planTx[i + 1];
    const y0 = edge.py[i] + LIFT + 0.07;
    const y1 = edge.py[i + 1] + LIFT + 0.07;

    const lx0 = edge.px[i] - rx0 * edge.leftWidths[i];
    const lz0 = edge.pz[i] - rz0 * edge.leftWidths[i];
    const lx1 = edge.px[i + 1] - rx1 * edge.leftWidths[i + 1];
    const lz1 = edge.pz[i + 1] - rz1 * edge.leftWidths[i + 1];

    const rpx0 = edge.px[i] + rx0 * edge.rightWidths[i];
    const rpz0 = edge.pz[i] + rz0 * edge.rightWidths[i];
    const rpx1 = edge.px[i + 1] + rx1 * edge.rightWidths[i + 1];
    const rpz1 = edge.pz[i + 1] + rz1 * edge.rightWidths[i + 1];

    lb.push(lx0, y0, lz0, lx1, y1, lz1, rgb);
    lb.push(rpx0, y0, rpz0, rpx1, y1, rpz1, rgb);

    if (crossBarsAtEnds && !drewStart) {
      lb.push(lx0, y0, lz0, rpx0, y0, rpz0, rgb);
      drewStart = true;
    }

    tickAcc += u1 - u0;
    if (tickAcc >= 5.0) {
      tickAcc = 0;
      // Inward edge ticks (jump or noTrafficSpawn visual texture).
      lb.push(lx0, y0, lz0, lx0 + rx0 * 1.5, y0, lz0 + rz0 * 1.5, rgb);
      lb.push(rpx0, y0, rpz0, rpx0 - rx0 * 1.5, y0, rpz0 - rz0 * 1.5, rgb);
    }
    lastIdx = i + 1;
  }

  if (crossBarsAtEnds && lastIdx >= 0) {
    const rx = -edge.planTz[lastIdx], rz = edge.planTx[lastIdx];
    const y = edge.py[lastIdx] + LIFT + 0.07;
    lb.push(
      edge.px[lastIdx] - rx * edge.leftWidths[lastIdx], y, edge.pz[lastIdx] - rz * edge.leftWidths[lastIdx],
      edge.px[lastIdx] + rx * edge.rightWidths[lastIdx], y, edge.pz[lastIdx] + rz * edge.rightWidths[lastIdx],
      rgb,
    );
  }
}

/**
 * Node-safe static geometry builder for the route authoring overlay.
 * Builds merged BufferGeometries for layers 1–4 without touching DOM or WebGL.
 */
export function buildRouteOverlayStatic(track: DrivingRoute): RouteOverlayStaticBuild {
  const lanes = buildLanesLayer(track);
  const barriers = buildBarriersLayer(track);
  const junctions = buildJunctionsLayer(track);
  const markers = buildMarkersLayer(track);

  return {
    lanes: lanes.toGeometry(),
    barriers: barriers.toGeometry(),
    junctionLines: junctions.lines.toGeometry(),
    junctionPatches: junctions.patchGeo,
    markers: markers.toGeometry(),
    counts: {
      laneSegments: lanes.segmentCount,
      barrierSegments: barriers.segmentCount,
      junctionLineSegments: junctions.lines.segmentCount,
      junctionPatchTriangles: junctions.patchTriCount,
      markerSegments: markers.segmentCount,
    },
  };
}

// ---- Browser-only per-frame system

export interface RouteOverlayControl {
  readonly system: System;
  enabled: boolean;
  setEnabled(on: boolean): void;
  toggle(): void;
  onSync?(cb: (on: boolean) => void): void;
}

const VERTS_PER_VEHICLE = 8; // 4 segments: vertical pin, lateral tie to centreline, + X cross on projected point

/**
 * Browser-only per-frame debug overlay system.
 * OFF by default; lazily builds static & dynamic geometries on first enable; zero cost when off.
 */
export function routeOverlaySystem(world: World<Car>, scene: THREE.Scene): RouteOverlayControl {
  const track = world.track;
  let enabled = false;
  let built = false;
  let syncCb: ((on: boolean) => void) | null = null;

  let root: THREE.Group | null = null;
  let hudEl: HTMLDivElement | null = null;
  let hudAcc = Infinity;

  // Track owned GPU resources for deterministic disposal.
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  // Dynamic layer 5 buffers (allocated once on lazy build; zero per-frame allocations).
  let dynGeo: THREE.BufferGeometry | null = null;
  let dynPos: Float32Array | null = null;
  let dynCol: Float32Array | null = null;
  let dynPosAttr: THREE.BufferAttribute | null = null;
  let dynColAttr: THREE.BufferAttribute | null = null;
  let dynMaxVerts = 0;
  const secScratch: Section = createSection();

  const rgbPlayer = hexToRgb(COL_PIN_PLAYER);
  const rgbPlayerSeg = hexToRgb(COL_PIN_PLAYER_SEG);
  const rgbRival = hexToRgb(COL_PIN_RIVAL);
  const rgbTraffic = hexToRgb(COL_PIN_TRAFFIC);
  const rgbWreck = hexToRgb(COL_PIN_WRECK);

  function ensureBuilt(): void {
    if (built) return;
    built = true;

    root = new THREE.Group();
    root.name = 'route-overlay';
    root.renderOrder = 20;

    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });
    ownedMats.push(lineMat);

    const staticData = buildRouteOverlayStatic(track);

    const addLineLayer = (geo: THREE.BufferGeometry | null, name: string) => {
      if (!geo) return;
      ownedGeos.push(geo);
      const ls = new THREE.LineSegments(geo, lineMat);
      ls.name = name;
      ls.frustumCulled = false;
      root!.add(ls);
    };

    addLineLayer(staticData.lanes, 'overlay-lanes');
    addLineLayer(staticData.barriers, 'overlay-barriers');
    addLineLayer(staticData.junctionLines, 'overlay-junction-lines');
    addLineLayer(staticData.markers, 'overlay-markers');

    if (staticData.junctionPatches) {
      ownedGeos.push(staticData.junctionPatches);
      const patchMat = new THREE.MeshBasicMaterial({
        color: COL_JUNCTION_PATCH,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      ownedMats.push(patchMat);
      const mesh = new THREE.Mesh(staticData.junctionPatches, patchMat);
      mesh.name = 'overlay-junction-patches';
      mesh.frustumCulled = false;
      root.add(mesh);
    }

    // Layer 5: dynamic live cars + traffic pins + player active segment highlight.
    const maxVehicles = world.cars.length + (world.traffic ? world.traffic.pool.capacity : 0);
    dynMaxVerts = maxVehicles * VERTS_PER_VEHICLE + 2;
    dynPos = new Float32Array(dynMaxVerts * 3);
    dynCol = new Float32Array(dynMaxVerts * 3);
    dynGeo = new THREE.BufferGeometry();
    dynPosAttr = new THREE.BufferAttribute(dynPos, 3);
    dynColAttr = new THREE.BufferAttribute(dynCol, 3);
    dynPosAttr.setUsage(THREE.DynamicDrawUsage);
    dynColAttr.setUsage(THREE.DynamicDrawUsage);
    dynGeo.setAttribute('position', dynPosAttr);
    dynGeo.setAttribute('color', dynColAttr);
    dynGeo.setDrawRange(0, 0);
    ownedGeos.push(dynGeo);

    const dynLines = new THREE.LineSegments(dynGeo, lineMat);
    dynLines.name = 'overlay-live-cars';
    dynLines.frustumCulled = false;
    root.add(dynLines);

    scene.add(root);

    // Small DOM HUD line for player projection readout.
    hudEl = document.createElement('div');
    hudEl.id = HUD_ID;
    hudEl.style.cssText = [
      'position:fixed',
      'left:16px',
      'bottom:80px',
      'padding:4px 10px',
      'background:rgba(5,2,14,0.8)',
      'border:1px solid rgba(0,232,255,0.45)',
      'border-radius:4px',
      'font:600 12px/1.4 ui-monospace,Consolas,monospace',
      'color:#e0f7ff',
      'pointer-events:none',
      'user-select:none',
      'z-index:12',
      'font-variant-numeric:tabular-nums',
    ].join(';');
    document.body.appendChild(hudEl);
  }

  let vCursor = 0;

  function writeSeg(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    rgb: readonly [number, number, number],
  ): void {
    if (vCursor + 2 > dynMaxVerts) return;
    const p = dynPos!;
    const c = dynCol!;
    const o = vCursor * 3;
    p[o] = x0; p[o + 1] = y0; p[o + 2] = z0;
    p[o + 3] = x1; p[o + 4] = y1; p[o + 5] = z1;
    c[o] = rgb[0]; c[o + 1] = rgb[1]; c[o + 2] = rgb[2];
    c[o + 3] = rgb[0]; c[o + 4] = rgb[1]; c[o + 5] = rgb[2];
    vCursor += 2;
  }

  function writeVehiclePin(
    carX: number, carY: number, carZ: number,
    s: number, lateral: number, surfaceY: number,
    rgb: readonly [number, number, number],
  ): void {
    track.sampleAt(s, secScratch);
    const cx = secScratch.position.x;
    const cz = secScratch.position.z;
    const sy = surfaceY + LIFT;
    const px = cx + secScratch.right.x * lateral;
    const pz = cz + secScratch.right.z * lateral;

    // 1. Pin from car down to projected route surface point.
    writeSeg(carX, carY + 0.85, carZ, px, sy, pz, rgb);
    // 2. Lateral tie from projected surface point to route centreline.
    writeSeg(px, sy, pz, cx, sy, cz, rgb);
    // 3. Cross marker at projected surface point.
    writeSeg(px - 0.55, sy, pz, px + 0.55, sy, pz, rgb);
    writeSeg(px, sy, pz - 0.55, px, sy, pz + 0.55, rgb);
  }

  function updateDynamic(dt: number): void {
    if (!dynGeo || !dynPosAttr || !dynColAttr) return;
    vCursor = 0;

    const isNetwork = track instanceof NetworkRoute;

    // Entrants (player + rivals).
    for (let i = 0; i < world.cars.length; i++) {
      const car = world.cars[i];
      const phys = car.phys;
      const lat = isNetwork ? phys.routeProjection.lateral : phys.proj.lateral;
      const sy = isNetwork ? phys.routeProjection.surfaceY : 0;
      const rgb = car.role === 'player' ? rgbPlayer : rgbRival;
      writeVehiclePin(phys.x, phys.y, phys.z, phys.s, lat, sy, rgb);
    }

    // Active traffic civilians (zero allocations).
    const traffic = world.traffic;
    if (traffic) {
      const slots = traffic.pool.slots;
      const vehicles = traffic.vehicles;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot.active) continue;
        const phys = vehicles[i];
        const lat = isNetwork ? phys.routeProjection.lateral : phys.proj.lateral;
        const sy = isNetwork ? phys.routeProjection.surfaceY : 0;
        writeVehiclePin(phys.x, phys.y, phys.z, phys.s, lat, sy, slot.wrecked ? rgbWreck : rgbTraffic);
      }
    }

    // Highlight player's active route segment.
    const pp = world.player.phys;
    if (isNetwork) {
      const h = pp.routeProjection.hint;
      if (h.occurrence >= 0 && h.occurrence < track.occurrences.length) {
        const occ = track.occurrences[h.occurrence];
        const seg = occ.firstSegment + Math.max(0, Math.min(occ.segmentCount - 1, h.segment));
        const next = (seg + 1) % track.n;
        writeSeg(
          track.px[seg], track.py[seg] + LIFT + 0.08, track.pz[seg],
          track.px[next], track.py[next] + LIFT + 0.08, track.pz[next],
          rgbPlayerSeg,
        );
      }
    } else if (pp.proj.index >= 0) {
      const seg = track.wrapIndex(pp.proj.index);
      const next = (seg + 1) % track.n;
      writeSeg(
        track.px[seg], LIFT + 0.08, track.pz[seg],
        track.px[next], LIFT + 0.08, track.pz[next],
        rgbPlayerSeg,
      );
    }

    dynGeo.setDrawRange(0, vCursor);
    dynPosAttr.needsUpdate = true;
    dynColAttr.needsUpdate = true;

    // Player HUD readout (throttled ~15 Hz, immediate on first frame enabled).
    hudAcc += dt;
    if (hudEl && hudAcc >= 0.066) {
      hudAcc = 0;
      if (isNetwork) {
        const rp = pp.routeProjection;
        hudEl.textContent =
          `ROUTE OVERLAY · occ ${rp.hint.occurrence} · edge ${rp.hint.edgeId || '-'} · seg ${rp.hint.segment} · u ${rp.u.toFixed(1)} m · lat ${rp.lateral.toFixed(2)} m · y ${rp.surfaceY.toFixed(2)} m`;
      } else {
        const edgeId = track.edges[0]?.id ?? 'flat';
        hudEl.textContent =
          `ROUTE OVERLAY · occ 0 · edge ${edgeId} · seg ${pp.proj.index} · u ${pp.proj.s.toFixed(1)} m · lat ${pp.proj.lateral.toFixed(2)} m · y 0.00 m`;
      }
    }
  }

  function setEnabled(on: boolean): void {
    const next = Boolean(on);
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      ensureBuilt();
      if (root) root.visible = true;
      if (hudEl) hudEl.style.display = '';
      hudAcc = Infinity;
      updateDynamic(0);
    } else {
      if (root) root.visible = false;
      if (hudEl) hudEl.style.display = 'none';
    }
    syncCb?.(enabled);
  }

  const system: System = {
    frame(dt) {
      if (!enabled) return;
      updateDynamic(dt);
    },
    dispose() {
      if (root) {
        scene.remove(root);
        root.clear();
        root = null;
      }
      for (const g of ownedGeos) g.dispose();
      ownedGeos.length = 0;
      for (const m of ownedMats) m.dispose();
      ownedMats.length = 0;
      dynGeo = null;
      dynPos = null;
      dynCol = null;
      dynPosAttr = null;
      dynColAttr = null;
      if (hudEl) {
        hudEl.remove();
        hudEl = null;
      }
      syncCb = null;
      enabled = false;
      built = false;
    },
  };

  return {
    system,
    get enabled() {
      return enabled;
    },
    set enabled(v: boolean) {
      setEnabled(v);
    },
    setEnabled,
    toggle() {
      setEnabled(!enabled);
    },
    onSync(cb) {
      syncCb = cb;
    },
  };
}
