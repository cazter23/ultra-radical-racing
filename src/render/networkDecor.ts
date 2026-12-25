// C1a-5: places the Shinkai Bay Tier 1 art kit (M1–M8) on every 'city' NetworkRoute, from route data alone.
// Two halves, both called by buildNetworkCityGroup (networkCity.ts):
//  - planNetworkDecor() runs in the planner's `reserve` hook (after roads are rasterised, before anything
//    else is placed). It is pure data, Node-safe and deterministic per seed, and marks every prop
//    footprint TAKEN so the city's buildings, lamps and streetscape never overlap it.
//  - emitNetworkDecor() runs in the `decorate` hook and turns the plan into city-kit batches. Almost all
//    of it lands in existing instanced batches; the viaduct concrete is merged into one mesh.
// Visual only: no colliders, nothing the fixed step reads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CompiledEdge, CompiledJunction, NetworkRoute } from '../track/NetworkRoute';
import { createSection, defaultRoadThemeFor, resolvedCityDecorator, type BarrierRun, type Lane, type RoadSurfaceTheme } from '../track/route';
import { getBlockedBarricadePlacements, type BlockedBarricadePlacement } from '../track/networkCityMesh';
import { RENDER } from './renderConfig';
import { CELL, DECK, Occupancy, TAKEN, rectPoints } from './cityGrid';
import { GROUND_MAX_Y, edgeFrame, polygonSignedDistance, seededRandom, type RoadLookup } from './cityPlan';
import { createCityBatches, type CityBatches } from './cityKit';
import type { GantryVariant } from './cityProps';
import { emitCrosswalk, emitLaneArrow, type LaneArrowKind } from './junctionMarkings';
import { emitBlockedStreetBarricade } from './barricades';
import {
  emitRetainingWall,
  emitViaductBoxGirder,
  emitViaductPier,
  type RetainingWallSample,
  type ViaductFrame,
} from './viaduct';
import {
  emitBrakingBoard,
  emitHarbourFloodlight,
  emitJunctionCantileverSign,
  emitForkOverheadGantry,
  emitParkedCar,
  emitSidewalkCanopy,
  emitSplitGoreAttenuator,
  emitUtilityCluster,
  emitVendingKiosk,
} from './streetscape';
import { emitJumpDressing, emitWaterfrontBay, type JumpDressingSpec, type RouteFrame, type SeawallPoint } from './infrastructure';

/** Salt so the decor stream never aliases the planner's or emitter's streams. */
const DECOR_SALT = 0x0d3c0a5;

/** Width of the visible 1.2 m Jersey barrier base behind each barrier face (networkCityMesh.ts). */
export const VISUAL_BARRIER = 0.56;
/** Gap between the back of the visible barrier and the nearest prop footprint. */
export const PROP_GAP = 0.45;
/** Crosswalk depth along the road (m). */
export const CROSSWALK_DEPTH = 3.0;
/** Crosswalk centre, measured from the junction mouth toward the junction interior (m). */
export const CROSSWALK_CENTRE = 0.125;
/** Turn arrows sit this far back from the mouth (m), then again ARROW_REPEAT further back. */
export const ARROW_BACK = 8.5;
export const ARROW_REPEAT = 20;
/** Junction cantilever sign distances before the mouth (m), in order of preference, and the fork gantry's. */
export const SIGN_BACK = [55, 45, 70, 90, 110] as const;
export const FORK_BACK = 30;
/** Signs keep this far (plan metres) from the start/finish gantry and from each other. */
export const SIGN_CLEAR = 25;
/** Props keep this far from the ends of open barrier runs (junction corners, mouths). */
export const PROP_END_MARGIN = 7;
/** Jump approach board distances before the jump range start (m). */
export const JUMP_BOARDS = [100, 50, 0] as const;

export type DecorPropKind = 'kiosk' | 'utility' | 'canopy' | 'floodlight' | 'parkedCar' | 'signPole' | 'forkLeg' | 'brakingBoard' | 'splitGore';

/** A placed prop's plan footprint: centre, unit axis (ax, az) with half-length hu, perpendicular half hv. */
export interface DecorFootprint {
  kind: DecorPropKind;
  cx: number;
  cz: number;
  ax: number;
  az: number;
  hu: number;
  hv: number;
}

export interface DecorProp {
  kind: 'kiosk' | 'utility' | 'canopy' | 'floodlight' | 'parkedCar';
  x: number;
  y0: number;
  z: number;
  yaw: number;
  hex: number;
}

export interface DecorCrosswalk {
  junctionId: string;
  edgeId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
}

export interface DecorArrow {
  junctionId: string;
  edgeId: string;
  laneId: string;
  x: number;
  y: number;
  z: number;
  /** Travel direction of the lane (local +Z of the decal). */
  yaw: number;
  kind: LaneArrowKind;
}

export interface DecorPier {
  x: number;
  y0: number;
  z: number;
  yaw: number;
  height: number;
  capWidth: number;
  hero: boolean;
}

export interface DecorBox {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface DecorSign {
  junctionId: string;
  edgeId: string;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  inX: number;
  inZ: number;
  armLen: number;
  variant: GantryVariant;
}

export interface DecorFork {
  junctionId: string;
  edgeId: string;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  leftPier: number;
  rightPier: number;
  leftVariant: GantryVariant;
  rightVariant: GantryVariant;
}

export interface DecorBrakingBoard {
  s: number;
  distance: 150 | 75;
  x: number;
  y0: number;
  z: number;
  yaw: number;
}

export interface DecorSplitGore {
  splitId: string;
  junctionId: string;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  theme: RoadSurfaceTheme;
}

export interface DecorJump {
  edgeId: string;
  spec: JumpDressingSpec;
}

export interface DecorWaterfront {
  polygon: [number, number][];
  waterY: number;
  promenadeY: number;
  seawall: SeawallPoint[];
}

export interface NetworkDecorPlan {
  theme: RoadSurfaceTheme;
  crosswalks: DecorCrosswalk[];
  arrows: DecorArrow[];
  barricades: BlockedBarricadePlacement[];
  piers: DecorPier[];
  girders: { edgeId: string; frames: ViaductFrame[]; slab: number }[];
  abutments: DecorBox[];
  retaining: { edgeId: string; side: 1 | -1; samples: RetainingWallSample[] }[];
  jumps: DecorJump[];
  signs: DecorSign[];
  forks: DecorFork[];
  brakingBoards: DecorBrakingBoard[];
  splitGores: DecorSplitGore[];
  props: DecorProp[];
  /** Every M6 pole / leg and M7 prop footprint (checked by the tests). */
  footprints: DecorFootprint[];
  waterfront: DecorWaterfront | null;
  warnings: string[];
}

// ---- small geometry helpers --------------------------------------------------------------------------

function pointInPolygon(poly: readonly (readonly [number, number])[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Plan heading (THREE rotation.y convention: local +Z = (sin yaw, cos yaw)). */
const headingOf = (dx: number, dz: number) => Math.atan2(dx, dz);

/**
 * Plan distance from (x, z) to the nearest drivable surface or visible barrier: every edge ribbon widened by
 * the visible barrier base, every junction patch and every blocked stub. Negative inside. Independent of the
 * planner's grid (which counts the whole 3 m collider band as road).
 */
export class DrivableLookup {
  private readonly buckets = new Map<number, { x: number; z: number; tx: number; tz: number; lo: number; ro: number }[]>();
  private readonly junctions: { xs: Float64Array; zs: Float64Array }[] = [];
  private readonly stubs: { ox: number; oz: number; dx: number; dz: number; hw: number; len: number }[] = [];
  private maxR = 0;
  private static readonly B = 24;

  constructor(route: NetworkRoute) {
    for (const e of route.compiledEdges) {
      let lx = Infinity;
      let lz = Infinity;
      for (let i = 0; i < e.sampleCount; i++) {
        if (i !== e.sampleCount - 1 && Math.hypot(e.px[i] - lx, e.pz[i] - lz) < 0.9) continue;
        lx = e.px[i];
        lz = e.pz[i];
        const s = {
          x: e.px[i],
          z: e.pz[i],
          tx: e.planTx[i],
          tz: e.planTz[i],
          lo: Math.abs(e.leftRibbonOffsets[i]) + VISUAL_BARRIER,
          ro: Math.abs(e.rightRibbonOffsets[i]) + VISUAL_BARRIER,
        };
        this.maxR = Math.max(this.maxR, s.lo, s.ro);
        const key = this.key(Math.floor(s.x / DrivableLookup.B), Math.floor(s.z / DrivableLookup.B));
        let list = this.buckets.get(key);
        if (!list) this.buckets.set(key, (list = []));
        list.push(s);
      }
    }
    for (const j of route.junctions) {
      const n = j.boundary.length;
      if (n < 3) continue;
      const xs = new Float64Array(n);
      const zs = new Float64Array(n);
      j.boundary.forEach((v, i) => {
        xs[i] = v.x;
        zs[i] = v.z;
      });
      this.junctions.push({ xs, zs });
      for (const a of j.blockedArms) {
        const dl = Math.hypot(a.dirXZ[0], a.dirXZ[1]) || 1;
        this.stubs.push({ ox: a.origin[0], oz: a.origin[2], dx: a.dirXZ[0] / dl, dz: a.dirXZ[1] / dl, hw: a.width / 2, len: a.visualLength });
      }
    }
  }

  private key(i: number, j: number) {
    return (i + 32768) * 65536 + (j + 32768);
  }

  clearance(x: number, z: number, maxR = 6) {
    let best = maxR;
    const r = maxR + this.maxR;
    const B = DrivableLookup.B;
    for (let i = Math.floor((x - r) / B); i <= Math.floor((x + r) / B); i++) {
      for (let j = Math.floor((z - r) / B); j <= Math.floor((z + r) / B); j++) {
        const list = this.buckets.get(this.key(i, j));
        if (!list) continue;
        for (const s of list) {
          const dx = x - s.x;
          const dz = z - s.z;
          const lat = -dx * s.tz + dz * s.tx;
          const d = Math.hypot(dx, dz) - (lat >= 0 ? s.ro : s.lo);
          if (d < best) best = d;
        }
      }
    }
    for (const jn of this.junctions) best = Math.min(best, polygonSignedDistance(jn.xs, jn.zs, x, z));
    for (const st of this.stubs) {
      const dx = x - st.ox;
      const dz = z - st.oz;
      const a = dx * st.dx + dz * st.dz;
      const l = -dx * st.dz + dz * st.dx;
      const qa = Math.max(-a, a - st.len);
      const ql = Math.abs(l) - st.hw;
      best = Math.min(best, Math.hypot(Math.max(qa, 0), Math.max(ql, 0)) + Math.min(Math.max(qa, ql), 0));
    }
    return best;
  }
}

// ---- planning context ----------------------------------------------------------------------------------

interface Ctx {
  route: NetworkRoute;
  grid: Occupancy;
  roads: RoadLookup;
  drivable: DrivableLookup;
  rnd: () => number;
  plan: NetworkDecorPlan;
}

function footprintPoints(f: DecorFootprint, fn: (x: number, z: number) => boolean | void) {
  return rectPoints(f.cx, f.cz, f.ax, f.az, f.hu, f.hv, fn);
}

/** True when the footprint clears every drivable surface, deck shadow, earlier footprint and overhead deck. */
function footprintFree(ctx: Ctx, f: DecorFootprint, height: number, minClear = 0.3) {
  return footprintPoints(f, (x, z) => {
    if (ctx.drivable.clearance(x, z) < minClear) return false;
    if (ctx.grid.has(x, z, DECK | TAKEN)) return false;
    return ctx.roads.fits(x, z, 0, height);
  });
}

function claimFootprint(ctx: Ctx, f: DecorFootprint, pad = 0.6) {
  rectPoints(f.cx, f.cz, f.ax, f.az, f.hu + pad, f.hv + pad, (x, z) => ctx.grid.mark(x, z, TAKEN));
  ctx.plan.footprints.push(f);
}

/** Interpolated lanes, widths and barrier faces at arc length u on an edge. */
function edgeSample(e: CompiledEdge, u: number) {
  const f = edgeFrame(e, Math.max(0, Math.min(e.length, u)), 0, 0);
  return { ...f, lanes: e.profileAt(Math.max(0, Math.min(e.length, u))).lanes, lo: f.leftOuter, ro: f.rightOuter };
}

// ---- M1: crosswalks and turn arrows -------------------------------------------------------------------

type Turn = 'straight' | 'left' | 'right';

/** Unit travel direction leaving the junction along `edgeId` (or null when the edge does not touch it). */
function exitDirection(route: NetworkRoute, j: CompiledJunction, edgeId: string): [number, number] | null {
  const app = j.definition.approaches.find(a => a.edgeId === edgeId);
  const e = route.edgeById(edgeId);
  if (!app || !e) return null;
  if (app.attach === 'start') return [e.planTx[0], e.planTz[0]];
  const k = e.sampleCount - 1;
  return [-e.planTx[k], -e.planTz[k]];
}

function classifyTurn(inX: number, inZ: number, outX: number, outZ: number): Turn | null {
  const rx = -inZ;
  const rz = inX;
  const side = outX * rx + outZ * rz;
  if (side > 0.45) return 'right';
  if (side < -0.45) return 'left';
  return outX * inX + outZ * inZ > 0 ? 'straight' : null;
}

function arrowKind(turns: Set<Turn>): LaneArrowKind | null {
  const s = turns.has('straight');
  const l = turns.has('left');
  const r = turns.has('right');
  if (s && l && !r) return 'straightLeft';
  if (s && r && !l) return 'straightRight';
  if (s && !l && !r) return 'straight';
  if (l && !s && !r) return 'left';
  if (r && !s && !l) return 'right';
  return null;
}

interface Approach {
  j: CompiledJunction;
  e: CompiledEdge;
  attach: 'start' | 'end';
  uMouth: number;
  /** +1 when travel toward the junction is +u. */
  inward: 1 | -1;
}

function approaches(route: NetworkRoute): Approach[] {
  const out: Approach[] = [];
  for (const j of route.junctions) {
    for (const a of j.definition.approaches) {
      const e = route.edgeById(a.edgeId);
      if (!e || j.internalViaEdgeIds.includes(e.id)) continue;
      const sb = a.setback ?? 0;
      out.push({ j, e, attach: a.attach, uMouth: a.attach === 'end' ? e.length - sb : sb, inward: a.attach === 'end' ? 1 : -1 });
    }
  }
  return out;
}

/** Turns each incoming lane may take, from the junction's legal connectors. */
function laneTurns(route: NetworkRoute, ap: Approach, lane: Lane, inX: number, inZ: number) {
  const conns = ap.j.definition.connectors.filter(c => c.fromEdgeId === ap.e.id && c.fromLaneId === lane.id);
  const raceOnly = route.definition.strictRaceArrows && conns.some(c => !c.offRoute);
  const turns = new Set<Turn>();
  for (const c of conns) {
    if (raceOnly && c.offRoute) continue;
    const out = exitDirection(route, ap.j, c.toEdgeId);
    if (!out) continue;
    const t = classifyTurn(inX, inZ, out[0], out[1]);
    if (t) turns.add(t);
  }
  return turns;
}

function planMarkings(ctx: Ctx) {
  const { route, plan } = ctx;
  for (const ap of approaches(route)) {
    const { e, j, uMouth, inward } = ap;
    // Crosswalk across the full mouth, straddling it just beyond the stop bar.
    const m = edgeSample(e, uMouth);
    const width = m.lo + m.ro - 0.6;
    if (width > 2) {
      const lat = (m.ro - m.lo) / 2;
      const ahead = inward * CROSSWALK_CENTRE;
      plan.crosswalks.push({
        junctionId: j.id,
        edgeId: e.id,
        x: m.x + m.rx * lat + m.tx * ahead,
        y: m.y,
        z: m.z + m.rz * lat + m.tz * ahead,
        yaw: headingOf(m.tx, m.tz),
        width,
        depth: CROSSWALK_DEPTH,
      });
    }

    // Turn arrows on every lane travelling into the junction, matching its legal connectors.
    const inX = m.tx * inward;
    const inZ = m.tz * inward;
    for (const back of [ARROW_BACK, ARROW_BACK + ARROW_REPEAT]) {
      const u = uMouth - inward * back;
      // Keep clear of the edge's far end (another mouth or seam).
      const far = inward === 1 ? u : e.length - u;
      if (far < 6) continue;
      const s = edgeSample(e, u);
      for (const lane of s.lanes) {
        if (lane.direction !== inward) continue;
        const turns = laneTurns(route, ap, lane, inX, inZ);
        if (!turns.size) continue;
        const kind = arrowKind(turns);
        if (!kind) {
          plan.warnings.push(`no arrow for ${j.id}/${e.id}/${lane.id}: ${[...turns].join('+')}`);
          continue;
        }
        plan.arrows.push({
          junctionId: j.id,
          edgeId: e.id,
          laneId: lane.id,
          x: s.x + s.rx * lane.centre,
          y: s.y,
          z: s.z + s.rz * lane.centre,
          yaw: headingOf(s.tx * inward, s.tz * inward),
          kind,
        });
      }
    }
  }
}

// ---- M3: viaduct piers, box girders, abutments and retaining walls --------------------------------------

function planViaducts(ctx: Ctx) {
  const { route, plan } = ctx;
  const ground = route.compiledEdges.filter(e => e.slabThickness === 0);
  const nearGroundRoad = (x: number, z: number) =>
    ground.some(g => {
      for (let i = 0; i < g.sampleCount; i += 4) if (g.py[i] <= GROUND_MAX_Y && Math.hypot(g.px[i] - x, g.pz[i] - z) < 20) return true;
      return false;
    });

  for (const e of route.compiledEdges) {
    const slab = e.slabThickness;
    let maxY = -Infinity;
    for (let i = 0; i < e.sampleCount; i++) maxY = Math.max(maxY, e.py[i]);
    if (maxY <= GROUND_MAX_Y) continue;

    if (slab > 0) {
      // Box girder along the whole slab edge (replaces C1a-3's placeholder slab sides and soffit).
      const frames: ViaductFrame[] = [];
      let last = -Infinity;
      for (let i = 0; i < e.sampleCount; i++) {
        if (i !== e.sampleCount - 1 && e.sampleU[i] - last < 2) continue;
        last = e.sampleU[i];
        frames.push({
          x: e.px[i],
          y: e.py[i],
          z: e.pz[i],
          tx: e.planTx[i],
          tz: e.planTz[i],
          rx: -e.planTz[i],
          rz: e.planTx[i],
          // Outer lip (leftHalf + 0.35) lines up with the back of the visible barrier.
          leftHalf: Math.abs(e.leftRibbonOffsets[i]) + VISUAL_BARRIER - 0.35,
          rightHalf: Math.abs(e.rightRibbonOffsets[i]) + VISUAL_BARRIER - 0.35,
        });
      }
      plan.girders.push({ edgeId: e.id, frames, slab });

      // Hammerhead piers on the authored pier spots.
      for (const p of e.definition.piers ?? []) {
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < e.sampleCount; i++) {
          const d = (e.px[i] - p.x) ** 2 + (e.pz[i] - p.z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        const top = e.py[best] - slab;
        if (top <= 2) continue;
        const width = Math.abs(e.leftRibbonOffsets[best]) + Math.abs(e.rightRibbonOffsets[best]);
        plan.piers.push({
          x: p.x,
          y0: 0,
          z: p.z,
          yaw: headingOf(e.planTx[best], e.planTz[best]),
          height: top,
          capWidth: Math.min(9.5, width * 0.72),
          hero: nearGroundRoad(p.x, p.z),
        });
      }

      // Abutment end walls where the slab meets a solid raised edge (ramp or embankment), closing its end.
      for (const end of [0, e.sampleCount - 1]) {
        const y = e.py[end];
        if (y <= GROUND_MAX_Y + 0.5) continue;
        const x = e.px[end];
        const z = e.pz[end];
        const neighbourSlab = route.compiledEdges.some(o => {
          if (o === e || o.slabThickness <= 0) return false;
          const k = o.sampleCount - 1;
          return Math.hypot(o.px[0] - x, o.pz[0] - z) < 0.5 || Math.hypot(o.px[k] - x, o.pz[k] - z) < 0.5;
        });
        if (neighbourSlab) continue;
        const out = end === 0 ? -1 : 1;
        const tx = e.planTx[end];
        const tz = e.planTz[end];
        const w = Math.abs(e.leftRibbonOffsets[end]) + Math.abs(e.rightRibbonOffsets[end]) + 2 * VISUAL_BARRIER;
        const lat = (Math.abs(e.rightRibbonOffsets[end]) - Math.abs(e.leftRibbonOffsets[end])) / 2;
        const h = y - 0.12;
        plan.abutments.push({
          x: x + tx * out * 0.45 - tz * lat,
          y: h / 2,
          z: z + tz * out * 0.45 + tx * lat,
          yaw: headingOf(tx, tz),
          sx: w,
          sy: h,
          sz: 0.9,
        });
      }
      continue;
    }

    // Solid raised edge (ramp, embankment, jump): retaining walls along both sides wherever it is off the ground.
    for (const side of [-1, 1] as const) {
      let run: RetainingWallSample[] = [];
      let last = -Infinity;
      const flush = () => {
        if (run.length >= 2) plan.retaining.push({ edgeId: e.id, side, samples: run });
        run = [];
      };
      for (let i = 0; i < e.sampleCount; i++) {
        if (e.py[i] <= 0.15) {
          flush();
          continue;
        }
        if (i !== e.sampleCount - 1 && e.sampleU[i] - last < 2) continue;
        last = e.sampleU[i];
        const rx = -e.planTz[i];
        const rz = e.planTx[i];
        const off = side < 0 ? e.leftRibbonOffsets[i] : e.rightRibbonOffsets[i];
        run.push({
          x: e.px[i] + rx * off,
          y0: 0,
          topY: e.py[i],
          z: e.pz[i] + rz * off,
          nx: rx * side,
          nz: rz * side,
        });
      }
      flush();
    }
  }
}

// ---- M5: jump dressing -----------------------------------------------------------------------------------

/** Lateral spot for kit items on top of the barrier / retaining wall, as RouteFrame outer offsets. */
function jumpFrame(route: NetworkRoute, s: number, onBarrier: number): RouteFrame {
  const sec = route.sampleAt(s, createSection());
  const l = Math.hypot(sec.tx, sec.tz) || 1;
  const tx = sec.tx / l;
  const tz = sec.tz / l;
  const lb = sec.leftBarrier ? Math.abs(sec.leftBarrier.offset) : sec.leftWidth + 0.4;
  const rb = sec.rightBarrier ? Math.abs(sec.rightBarrier.offset) : sec.rightWidth + 0.4;
  return { x: sec.x, y: sec.position.y, z: sec.z, tx, tz, rx: -tz, rz: tx, leftOuter: lb + onBarrier, rightOuter: rb + onBarrier };
}

function planJumps(ctx: Ctx) {
  const { route, plan } = ctx;
  for (const jr of route.jumpRanges) {
    // The launch lip is the highest point of the flagged range.
    let crestS = jr.startS;
    let crestY = -Infinity;
    const sec = createSection();
    for (let s = jr.startS; s <= jr.endS + 1e-9; s += 0.5) {
      const y = route.sampleAt(s, sec).position.y;
      if (y > crestY) {
        crestY = y;
        crestS = s;
      }
    }
    // Each emitter offsets its items by a fixed amount past `outer`; these land them on the barrier line.
    const approachFrames = JUMP_BOARDS.map(d => jumpFrame(route, jr.startS - d, 0.45 - 0.95));
    const launchFrame = jumpFrame(route, crestS, 0.55 - 1.05);
    const landingFrames: RouteFrame[] = [];
    for (let k = 0; k < 6; k++) landingFrames.push(jumpFrame(route, crestS + 30 + 20 * k, 0.5 - 0.65));
    plan.jumps.push({ edgeId: jr.edgeId, spec: { approachFrames, launchFrame, landingFrames } });
  }
}

// ---- M6: junction signage ----------------------------------------------------------------------------------

const TURN_VARIANT: Record<Turn, GantryVariant> = { right: 4, left: 5, straight: 2 };
const GENERIC_TURN_VARIANT: Record<Turn, GantryVariant> = { right: 13, left: 14, straight: 15 };

function planSignage(ctx: Ctx) {
  const { route, plan, grid } = ctx;
  const decorator = route.definition.cityDecorator;
  const defaultTurns = decorator && decorator !== 'shinkai-bay' ? GENERIC_TURN_VARIANT : TURN_VARIANT;
  const raceEdges = new Set(route.occurrences.map(o => o.edgeId));
  const start = route.sampleAt(route.startS, createSection());
  const busy: [number, number][] = [[start.x, start.z]];
  const clearOfOthers = (x: number, z: number) => busy.every(([bx, bz]) => Math.hypot(x - bx, z - bz) >= SIGN_CLEAR);
  for (const ap of approaches(route)) {
    const { e, j, uMouth, inward } = ap;
    const conns = j.definition.connectors.filter(c => c.fromEdgeId === e.id);
    if (!conns.length) continue;
    const m = edgeSample(e, uMouth);
    const inX = m.tx * inward;
    const inZ = m.tz * inward;
    // Exits: race exit first (a non-off-route connector onto a race edge), then the rest.
    const exits = new Map<string, { turn: Turn; side: number; offRoute: boolean; race: boolean }>();
    for (const c of conns) {
      if (exits.has(c.toEdgeId)) continue;
      const out = exitDirection(route, j, c.toEdgeId);
      if (!out) continue;
      const turn = classifyTurn(inX, inZ, out[0], out[1]);
      if (!turn) continue;
      exits.set(c.toEdgeId, { turn, side: out[0] * -inZ + out[1] * inX, offRoute: !!c.offRoute, race: !c.offRoute && raceEdges.has(c.toEdgeId) });
    }
    if (!exits.size) continue;
    const list = [...exits.values()];
    const primary = list.find(x => x.race) ?? list[0];
    const isFork = list.length >= 2 && list.some(x => x.offRoute);

    const place = (back: number, fork: boolean): boolean => {
      const u = uMouth - inward * back;
      if (u < 4 || u > e.length - 4) return false;
      const s = edgeSample(e, u);
      if (s.y > GROUND_MAX_Y || !clearOfOthers(s.x, s.z)) return false;
      const tx = s.tx * inward;
      const tz = s.tz * inward;
      const rx = -tz;
      const rz = tx;
      // Barrier faces on the travel-left / travel-right sides.
      const leftFace = inward === 1 ? s.lo : s.ro;
      const rightFace = inward === 1 ? s.ro : s.lo;
      const poleOff = VISUAL_BARRIER + PROP_GAP + 0.4;
      if (fork) {
        const legs: DecorFootprint[] = [-1, 1].map(side => {
          const l = side < 0 ? -(leftFace + poleOff) : rightFace + poleOff;
          return { kind: 'forkLeg', cx: s.x + rx * l, cz: s.z + rz * l, ax: tx, az: tz, hu: 0.4, hv: 0.4 };
        });
        if (!legs.every(f => footprintFree(ctx, f, 0))) return false;
        if (!rectFits(ctx, s.x, s.z, rx, rz, leftFace + poleOff, rightFace + poleOff, 8.5)) return false;
        const sorted = [...list].sort((a, b) => a.side - b.side);
        const left = sorted[0];
        const right = sorted[sorted.length - 1];
        const override = route.definition.junctionSignVariants?.[j.id];
        plan.forks.push({
          junctionId: j.id,
          edgeId: e.id,
          x: s.x,
          y0: s.y,
          z: s.z,
          yaw: headingOf(tx, tz),
          rx,
          rz,
          leftPier: leftFace + poleOff,
          rightPier: rightFace + poleOff,
          leftVariant: (override?.forkLeft ?? defaultTurns[left.turn]) as GantryVariant,
          rightVariant: (override?.forkRight ?? defaultTurns[right.turn]) as GantryVariant,
        });
        for (const f of legs) claimFootprint(ctx, f);
        keepGantriesAway(grid, s.x, s.z, tx, tz, rx, rz, leftFace, rightFace);
        busy.push([s.x, s.z]);
        return true;
      }
      const l = rightFace + poleOff;
      const pole: DecorFootprint = { kind: 'signPole', cx: s.x + rx * l, cz: s.z + rz * l, ax: tx, az: tz, hu: 0.4, hv: 0.4 };
      if (!footprintFree(ctx, pole, 7.6)) return false;
      // Reach the board over the travel-right lane carrying traffic into the junction.
      const lanes = s.lanes.filter(ln => ln.direction === inward).map(ln => ln.centre * inward);
      const target = lanes.length ? Math.max(...lanes) : rightFace / 2;
      const armLen = Math.max(4.5, Math.min(9, (l - target) / 0.65));
      const override = route.definition.junctionSignVariants?.[j.id];
      plan.signs.push({
        junctionId: j.id,
        edgeId: e.id,
        x: pole.cx,
        y0: s.y,
        z: pole.cz,
        yaw: headingOf(tx, tz),
        inX: -rx,
        inZ: -rz,
        armLen,
        variant: (override?.primary ?? defaultTurns[primary.turn]) as GantryVariant,
      });
      claimFootprint(ctx, pole);
      keepGantriesAway(grid, s.x, s.z, tx, tz, rx, rz, leftFace, rightFace);
      busy.push([s.x, s.z]);
      return true;
    };

    // The fork gantry goes first (it has one spot); the cantilever takes the first clear distance.
    if (isFork) place(FORK_BACK, true);
    for (const back of SIGN_BACK) if (place(back, false)) break;
  }
}

/** True when a span from -L to +R across the road clears every overhead deck by `height`. */
function rectFits(ctx: Ctx, x: number, z: number, rx: number, rz: number, L: number, R: number, height: number) {
  for (let l = -L; l <= R + 1e-9; l += 1.5) if (!ctx.roads.fits(x + rx * l, z + rz * l, 0, height)) return false;
  return true;
}

/** Marks the city planner's gantry-pillar line TAKEN for ±12 m, so no guessed gantry stands beside a sign. */
function keepGantriesAway(grid: Occupancy, x: number, z: number, tx: number, tz: number, rx: number, rz: number, lf: number, rf: number) {
  for (let a = -12; a <= 12; a += CELL * 0.5) {
    for (const l of [-(lf + 3.9), rf + 3.9]) grid.mark(x + tx * a + rx * l, z + tz * a + rz * l, TAKEN);
  }
}

// ---- M6d: 150 m / 75 m braking countdown boards before tight turns (R <= 50 m) --------------------------

const BRAKING_DISTANCES = [150, 75] as const;

function planBrakingBoards(ctx: Ctx) {
  const { route, plan } = ctx;
  const L = route.length;
  if (L < 200) return;

  // Detect sharp corner entries (R <= 50 m) spaced at least 65 m apart around the loop.
  const entries: { s: number; sign: 1 | -1 }[] = [];
  let prevK = route.curvatureAt(L - 1);
  for (let s = 0; s < L; s += 1) {
    const k = route.curvatureAt(s);
    if (Math.abs(k) >= 1 / 50.5 && Math.abs(prevK) < 1 / 55) {
      const prev = entries[entries.length - 1];
      if (!prev || s - prev.s >= 65) {
        entries.push({ s, sign: k >= 0 ? 1 : -1 });
      }
    }
    prevK = k;
  }
  if (entries.length > 1 && L - entries[entries.length - 1].s + entries[0].s < 65) {
    entries.pop();
  }

  const sec = createSection();
  for (const entry of entries) {
    for (const dist of BRAKING_DISTANCES) {
      let placed = false;
      for (const nudge of [0, -6, 6, -12, 12]) {
        if (placed) break;
        const sBoard = route.wrapS(entry.s - dist + nudge);
        const dStart = Math.abs(sBoard - route.wrapS(route.startS));
        if (Math.min(dStart, L - dStart) < 28) continue;
        if (Math.abs(route.curvatureAt(sBoard)) > 1 / 85) continue;

        route.sampleAt(sBoard, sec);
        if (sec.position.y > GROUND_MAX_Y || !sec.leftBarrier || !sec.rightBarrier) continue;
        const tx = sec.tx;
        const tz = sec.tz;
        const tl = Math.hypot(tx, tz) || 1;
        const ux = tx / tl;
        const uz = tz / tl;
        const rx = -uz;
        const rz = ux;
        const leftOuter = Math.abs(sec.leftBarrier.offset) + VISUAL_BARRIER;
        const rightOuter = Math.abs(sec.rightBarrier.offset) + VISUAL_BARRIER;
        const outerSide = entry.sign > 0 ? -1 : 1;
        const sides = outerSide < 0 ? [-1, 1] : [1, -1];

        for (const side of sides) {
          const lat = side < 0 ? -(leftOuter + PROP_GAP + 0.68) : rightOuter + PROP_GAP + 0.68;
          const bx = sec.x + rx * lat;
          const bz = sec.z + rz * lat;
          const fp: DecorFootprint = { kind: 'brakingBoard', cx: bx, cz: bz, ax: rx * side, az: rz * side, hu: 0.65, hv: 0.16 };
          if (!footprintFree(ctx, fp, 3.6)) continue;
          // Zero extra grid pad keeps adjacent authored piers and shop corners untouched.
          claimFootprint(ctx, fp, 0);
          plan.brakingBoards.push({ s: sBoard, distance: dist, x: bx, y0: sec.position.y, z: bz, yaw: headingOf(ux, uz) });
          placed = true;
          break;
        }
      }
    }
  }
}

// ---- Split-fork V-gore crash attenuators ----------------------------------------------------------------------

function sampleEdgeChain(edges: readonly CompiledEdge[], dist: number) {
  let rem = dist;
  for (const e of edges) {
    if (rem <= e.length) return edgeFrame(e, Math.max(0, rem), 0, 0);
    rem -= e.length;
  }
  const last = edges[edges.length - 1];
  return last ? edgeFrame(last, last.length, 0, 0) : null;
}

function planSplitGores(ctx: Ctx) {
  const { route, plan } = ctx;
  const splits = route.definition.legalSplits;
  if (!splits?.length) return;
  const theme = defaultRoadThemeFor(resolvedCityDecorator(route.definition));

  for (const split of splits) {
    const mainEdges = split.mainEdgeIds.map(id => route.edgeById(id)).filter((e): e is CompiledEdge => Boolean(e));
    const branchEdges = split.branchEdgeIds.map(id => route.edgeById(id)).filter((e): e is CompiledEdge => Boolean(e));
    if (!mainEdges.length || !branchEdges.length) continue;

    for (let d = 10; d <= 165; d += 2) {
      const m = sampleEdgeChain(mainEdges, d);
      const b = sampleEdgeChain(branchEdges, d);
      if (!m || !b) break;
      const sep = Math.hypot(m.x - b.x, m.z - b.z);
      if (sep < 8 || sep > 52 || Math.abs(m.y - b.y) > 6.0) continue;

      const cx = 0.5 * (m.x + b.x);
      const cy = 0.5 * (m.y + b.y);
      const cz = 0.5 * (m.z + b.z);
      if (ctx.drivable.clearance(cx, cz) < 1.25) continue;

      let tx = m.tx + b.tx;
      let tz = m.tz + b.tz;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;

      const fp: DecorFootprint = { kind: 'splitGore', cx, cz, ax: tx, az: tz, hu: 1.4, hv: 1.0 };
      const clear = footprintPoints(fp, (x, z) => {
        if (ctx.drivable.clearance(x, z) < 0.85) return false;
        if (cy <= GROUND_MAX_Y && ctx.grid.has(x, z, TAKEN)) return false;
        return ctx.roads.fits(x, z, cy + 0.6, 3.6);
      });
      if (!clear) continue;

      if (cy <= GROUND_MAX_Y) claimFootprint(ctx, fp, 0.3);
      else plan.footprints.push(fp);
      plan.splitGores.push({
        splitId: split.id,
        junctionId: split.splitJunctionId,
        x: cx,
        y0: cy,
        z: cz,
        yaw: headingOf(tx, tz),
        theme,
      });
      break;
    }
  }
}

// ---- M7: close-to-road friction props -------------------------------------------------------------------------

interface PropSpec {
  kind: DecorProp['kind'];
  /** Footprint halves: along the kerb, across it. */
  hu: number;
  hv: number;
  height: number;
  /** Footprint centre offset along local X (toward the kerb tangent) from the emit point. */
  shift: number;
}

const PROP_SPECS: Record<DecorProp['kind'], PropSpec> = {
  kiosk: { kind: 'kiosk', hu: 0.7, hv: 0.43, height: 2.3, shift: 0 },
  utility: { kind: 'utility', hu: 1.9, hv: 0.5, height: 1.7, shift: 1.15 },
  canopy: { kind: 'canopy', hu: 2.1, hv: 1.1, height: 2.9, shift: 0 },
  floodlight: { kind: 'floodlight', hu: 2.5, hv: 0.45, height: 9.6, shift: 0 },
  parkedCar: { kind: 'parkedCar', hu: 2.15, hv: 0.95, height: 1.5, shift: 0 },
};

const DISTRICT_MIX: Record<string, readonly [DecorProp['kind'], number][]> = {
  downtown: [['kiosk', 0.35], ['utility', 0.3], ['parkedCar', 0.35]],
  commercial: [['canopy', 0.3], ['kiosk', 0.25], ['parkedCar', 0.3], ['utility', 0.15]],
  waterfront: [['canopy', 0.25], ['parkedCar', 0.3], ['utility', 0.2], ['floodlight', 0.25]],
  industrial: [['floodlight', 0.35], ['utility', 0.35], ['parkedCar', 0.3]],
  mixed: [['kiosk', 0.25], ['utility', 0.3], ['parkedCar', 0.3], ['canopy', 0.15]],
};

const ACCENTS = [0x00e8ff, 0xff36c6, 0xff9a28] as const;

function pickKind(rnd: () => number, district: string): DecorProp['kind'] {
  const mix = DISTRICT_MIX[district] ?? DISTRICT_MIX.mixed;
  let r = rnd();
  for (const [k, w] of mix) {
    if ((r -= w) <= 0) return k;
  }
  return mix[mix.length - 1][0];
}

function districtNear(ctx: Ctx, x: number, z: number) {
  const s = ctx.roads.nearest(x, z, 40);
  if (!s) return 'mixed';
  return ctx.route.compiledEdges[s.edge]?.definition.district ?? 'mixed';
}

function planProps(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { route, plan, rnd } = ctx;
  const startSec = route.sampleAt(route.startS, createSection());
  const sx0 = startSec.x;
  const sz0 = startSec.z;
  for (const run of runs) {
    const pts = run.points;
    const n = pts.length;
    if (n < 2) continue;
    const L = new Float64Array(n);
    for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const total = L[n - 1];
    const lo = run.closed ? 0 : PROP_END_MARGIN;
    const hi = run.closed ? total : total - PROP_END_MARGIN;
    let i = 0;
    for (let s = lo + rnd() * 8; s < hi; ) {
      while (i < n - 2 && L[i + 1] <= s) i++;
      const a = pts[i];
      const b = pts[Math.min(n - 1, i + 1)];
      const f = L[i + 1] > L[i] ? (s - L[i]) / (L[i + 1] - L[i]) : 0;
      const px = a.x + (b.x - a.x) * f;
      const pz = a.z + (b.z - a.z) * f;
      const py = a.y + (b.y - a.y) * f;
      let nx = a.nx + (b.nx - a.nx) * f;
      let nz = a.nz + (b.nz - a.nz) * f;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      // Kerb tangent (either sense works: props are symmetric along it).
      const tx = -nz;
      const tz = nx;
      const step = 13 + rnd() * 11;
      if (py > GROUND_MAX_Y || Math.hypot(px - sx0, pz - sz0) < 28) {
        s += step;
        continue;
      }
      const kind = pickKind(rnd, districtNear(ctx, px, pz));
      const spec = PROP_SPECS[kind];
      const count = kind === 'parkedCar' ? 2 + Math.floor(rnd() * 2) : 1;
      const accent = ACCENTS[Math.floor(rnd() * ACCENTS.length)];
      const out = VISUAL_BARRIER + PROP_GAP + spec.hv;
      let placed = 0;
      for (let k = 0; k < count; k++) {
        const along = k * 5.3;
        const cx = px + tx * along + nx * out;
        const cz = pz + tz * along + nz * out;
        // Facing the road: local +Z points back toward the kerb (props), or along the kerb (parked cars).
        const yaw = kind === 'parkedCar' ? headingOf(tx, tz) : headingOf(-nx, -nz);
        const lx = Math.cos(yaw);
        const lz = -Math.sin(yaw);
        const fp: DecorFootprint = {
          kind,
          cx: cx + lx * spec.shift,
          cz: cz + lz * spec.shift,
          ax: tx,
          az: tz,
          hu: spec.hu,
          hv: spec.hv,
        };
        if (!footprintFree(ctx, fp, spec.height)) break;
        claimFootprint(ctx, fp);
        plan.props.push({ kind, x: cx, y0: 0, z: cz, yaw, hex: accent });
        placed++;
      }
      s += step + (placed > 1 ? (placed - 1) * 5.3 : 0);
    }
  }
}

// ---- M8: waterfront ---------------------------------------------------------------------------------------------

function planWaterfront(ctx: Ctx) {
  const def = ctx.route.definition.waterfront;
  if (!def || def.water.length < 3) return;
  const polygon = def.water.map(([x, z]) => [x, z] as [number, number]);
  const waterY = def.waterY ?? -1.8;
  const promenadeY = def.promenadeY ?? 0;
  const seawall: SeawallPoint[] = [];
  const line = def.seawall ?? [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    let nx = -tz;
    let nz = tx;
    // Outward normal points into the water.
    if (!pointInPolygon(polygon, line[i][0] + nx * 3, line[i][1] + nz * 3)) {
      nx = -nx;
      nz = -nz;
    }
    seawall.push({ x: line[i][0], z: line[i][1], nx, nz });
  }
  ctx.plan.waterfront = { polygon, waterY, promenadeY, seawall };

  // Reserve the water and a 2 m coping strip so nothing stands in the bay or on the seawall.
  const { grid } = ctx;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of polygon) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  minX = Math.max(minX, grid.x0);
  minZ = Math.max(minZ, grid.z0);
  maxX = Math.min(maxX, grid.x0 + grid.w * CELL);
  maxZ = Math.min(maxZ, grid.z0 + grid.h * CELL);
  // Scanline rasterization producing byte-identical grid.bits to testing the centre + 4 corners of every
  // cell `(minX + (ix + 0.5) * CELL, minZ + (iz + 0.5) * CELL)` with `pointInPolygon`.
  const nx = Math.max(0, Math.ceil((maxX - (minX + CELL / 2)) / CELL));
  const nz = Math.max(0, Math.ceil((maxZ - (minZ + CELL / 2)) / CELL));
  if (nx > 0 && nz > 0) {
    const xs: number[] = [];
    const scanAt = (z: number) => {
      xs.length = 0;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, zi] = polygon[i];
        const [xj, zj] = polygon[j];
        if (zi > z !== zj > z) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
      }
      if (xs.length > 1) xs.sort((a, b) => a - b);
    };
    const markSpan = (x0: number, x1: number, zCell: number, isCorner: boolean) => {
      const offset = isCorner ? 0 : 0.5;
      const maxIdx = isCorner ? nx : nx - 1;
      let i0 = Math.max(0, Math.ceil((x0 - minX) / CELL - offset));
      let i1 = Math.min(maxIdx, Math.ceil((x1 - minX) / CELL - offset) - 1);
      // Adjust boundaries for exact `< x1` / `>= x0` parity with `pointInPolygon` float arithmetic.
      while (i0 > 0 && minX + (i0 - 1 + offset) * CELL >= x0) i0--;
      while (i0 <= maxIdx && minX + (i0 + offset) * CELL < x0) i0++;
      while (i1 < maxIdx && minX + (i1 + 1 + offset) * CELL < x1) i1++;
      while (i1 >= 0 && minX + (i1 + offset) * CELL >= x1) i1--;
      if (i0 > i1) return;
      if (!isCorner) {
        const z = minZ + (zCell + 0.5) * CELL;
        for (let ix = i0; ix <= i1; ix++) grid.mark(minX + (ix + 0.5) * CELL, z, TAKEN);
      } else {
        const cMin = Math.max(0, i0 - 1);
        const cMax = Math.min(nx - 1, i1);
        if (zCell > 0) {
          const zPrev = minZ + (zCell - 0.5) * CELL;
          for (let ix = cMin; ix <= cMax; ix++) grid.mark(minX + (ix + 0.5) * CELL, zPrev, TAKEN);
        }
        if (zCell < nz) {
          const zNext = minZ + (zCell + 0.5) * CELL;
          for (let ix = cMin; ix <= cMax; ix++) grid.mark(minX + (ix + 0.5) * CELL, zNext, TAKEN);
        }
      }
    };
    // 1. Cell-centre scanlines
    for (let iz = 0; iz < nz; iz++) {
      scanAt(minZ + (iz + 0.5) * CELL);
      for (let k = 0; k + 1 < xs.length; k += 2) markSpan(xs[k], xs[k + 1], iz, false);
    }
    // 2. Cell-corner scanlines (each interior corner marks up to 4 adjacent cells)
    for (let cz = 0; cz <= nz; cz++) {
      scanAt(minZ + cz * CELL);
      for (let k = 0; k + 1 < xs.length; k += 2) markSpan(xs[k], xs[k + 1], cz, true);
    }
  }
  for (let i = 0; i + 1 < seawall.length; i++) {
    const a = seawall[i];
    const b = seawall[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.6));
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      for (let d = -2; d <= 0.5; d += 0.6) {
        grid.mark(a.x + (b.x - a.x) * f + a.nx * d, a.z + (b.z - a.z) * f + a.nz * d, TAKEN);
      }
    }
  }
}

// ---- public API ---------------------------------------------------------------------------------------------------

/**
 * Plans the whole M1–M8 kit for a NetworkRoute. Call it from the city planner's `reserve` hook: it reads only
 * route outputs and the rasterised roads, and marks every footprint TAKEN so nothing the planner places later
 * overlaps it. Deterministic for a fixed seed.
 */
export function planNetworkDecor(route: NetworkRoute, grid: Occupancy, roads: RoadLookup, seed = RENDER.citySeed): NetworkDecorPlan {
  const plan: NetworkDecorPlan = {
    theme: defaultRoadThemeFor(resolvedCityDecorator(route.definition)),
    crosswalks: [],
    arrows: [],
    barricades: getBlockedBarricadePlacements(route),
    piers: [],
    girders: [],
    abutments: [],
    retaining: [],
    jumps: [],
    signs: [],
    forks: [],
    brakingBoards: [],
    splitGores: [],
    props: [],
    footprints: [],
    waterfront: null,
    warnings: [],
  };
  const ctx: Ctx = { route, grid, roads, drivable: new DrivableLookup(route), rnd: seededRandom((seed ^ DECOR_SALT) >>> 0), plan };
  planWaterfront(ctx);
  planMarkings(ctx);
  planViaducts(ctx);
  // Reserve pier footprints again (the planner already did) and keep props off the abutments.
  for (const p of plan.piers) rectPoints(p.x, p.z, 1, 0, 1.6, 1.6, (x, z) => grid.mark(x, z, TAKEN));
  planJumps(ctx);
  planSignage(ctx);
  planBrakingBoards(ctx);
  planSplitGores(ctx);
  planProps(ctx, route.barriers);
  return plan;
}

/** Merges same-purpose per-call meshes from a scratch batch into one mesh (one draw call), disposing the parts. */
function mergeCustomMeshes(meshes: THREE.Mesh[], material: THREE.Material) {
  if (!meshes.length) {
    material.dispose();
    return null;
  }
  const geos = meshes.map(m => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    return g;
  });
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  for (const m of meshes) {
    m.geometry.dispose();
    if (m.material instanceof THREE.Material) m.material.dispose();
  }
  if (!merged) {
    material.dispose();
    return null;
  }
  const mesh = new THREE.Mesh(merged, material);
  mesh.userData.disposeMaterial = true;
  return mesh;
}

function appendBatches(into: CityBatches, from: CityBatches) {
  for (const key of Object.keys(from) as (keyof CityBatches)[]) {
    if (key === 'customMeshes') continue;
    (into[key] as unknown[]).push(...(from[key] as unknown[]));
  }
}

const VIADUCT_THEME_PALETTE: Readonly<Record<RoadSurfaceTheme, { hex: number; roughness: number; metalness: number; heroAccent: number }>> = {
  cyber: { hex: 0xc8ced8, roughness: 0.84, metalness: 0.06, heroAccent: 0x00e8ff },
  touge: { hex: 0x9fa8b4, roughness: 0.86, metalness: 0.08, heroAccent: 0xffaa40 },
  harbour: { hex: 0x788492, roughness: 0.74, metalness: 0.24, heroAccent: 0xf5a623 },
  dam: { hex: 0x8a929c, roughness: 0.90, metalness: 0.04, heroAccent: 0xffa638 },
  metro: { hex: 0x6a727e, roughness: 0.76, metalness: 0.18, heroAccent: 0xeab308 },
  wangan: { hex: 0x8fa2b8, roughness: 0.72, metalness: 0.22, heroAccent: 0xffbe46 },
  heritage: { hex: 0xb8b0a0, roughness: 0.92, metalness: 0.03, heroAccent: 0xcfa14e },
  industrial: { hex: 0x504c4e, roughness: 0.66, metalness: 0.34, heroAccent: 0xff6e1f },
};

/** Emits a planned kit into the city batches (browser side; called from the `decorate` hook). */
export function emitNetworkDecor(batches: CityBatches, plan: NetworkDecorPlan) {
  const theme = plan.theme ?? 'cyber';
  const vPal = VIADUCT_THEME_PALETTE[theme];
  const pierBaseColor = new THREE.Color(vPal.hex);

  // M1: markings (1 instanced draw call shared with every decal).
  for (const c of plan.crosswalks) emitCrosswalk(batches, c.x, c.y, c.z, c.yaw, c.width, c.depth);
  for (const a of plan.arrows) emitLaneArrow(batches, a.x, a.y, a.z, a.yaw, a.kind);

  // M2: themed barricade sets on the collider faces.
  for (const b of plan.barricades) emitBlockedStreetBarricade(batches, b, theme);

  // M3: piers into the shared batches; girders, abutment faces and retaining walls into one themed concrete/steel mesh.
  const scratch = createCityBatches();
  for (const p of plan.piers) {
    emitViaductPier(scratch, p.x, p.y0, p.z, p.yaw, p.height, {
      capWidth: p.capWidth,
      heroAccentHex: p.hero ? vPal.heroAccent : undefined,
      baseColor: pierBaseColor,
    });
  }
  for (const g of plan.girders) emitViaductBoxGirder(scratch, g.frames, g.slab);
  for (const r of plan.retaining) emitRetainingWall(scratch, r.samples);
  const abutColor = pierBaseColor.clone().multiplyScalar(0.95);
  for (const a of plan.abutments) scratch.containers.push({ ...a, color: abutColor });
  const concrete = mergeCustomMeshes(
    scratch.customMeshes,
    new THREE.MeshStandardMaterial({ color: vPal.hex, roughness: vPal.roughness, metalness: vPal.metalness, side: THREE.DoubleSide }),
  );
  if (concrete) {
    concrete.name = 'viaduct-concrete';
    batches.customMeshes.push(concrete);
  }
  appendBatches(batches, scratch);

  // M5: themed jump boards, launch towers and landing markers.
  for (const j of plan.jumps) emitJumpDressing(batches, { ...j.spec, theme });

  // M6: cantilever junction signs, fork gantries, and themed braking distance boards.
  for (const s of plan.signs) emitJunctionCantileverSign(batches, s.x, s.y0, s.z, s.yaw, s.inX, s.inZ, s.variant, s.armLen);
  for (const f of plan.forks) {
    emitForkOverheadGantry(batches, f.x, f.y0, f.z, f.yaw, f.rx, f.rz, f.leftPier, f.rightPier, f.leftVariant, f.rightVariant);
  }
  for (const b of plan.brakingBoards ?? []) emitBrakingBoard(batches, b.x, b.y0, b.z, b.yaw, b.distance, theme);
  for (const g of plan.splitGores ?? []) emitSplitGoreAttenuator(batches, g.x, g.y0, g.z, g.yaw, g.theme);

  // M7: themed friction props.
  for (const p of plan.props) {
    switch (p.kind) {
      case 'kiosk':
        emitVendingKiosk(batches, p.x, p.y0, p.z, p.yaw, p.hex, theme);
        break;
      case 'utility':
        emitUtilityCluster(batches, p.x, p.y0, p.z, p.yaw, theme);
        break;
      case 'canopy':
        emitSidewalkCanopy(batches, p.x, p.y0, p.z, p.yaw, p.hex, theme);
        break;
      case 'floodlight':
        emitHarbourFloodlight(batches, p.x, p.y0, p.z, p.yaw, true);
        break;
      case 'parkedCar':
        emitParkedCar(batches, p.x, p.y0, p.z, p.yaw);
        break;
    }
  }

  // M8: bay water and seawall (2 draw calls, only on routes that author a waterfront).
  const w = plan.waterfront;
  if (w) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of w.polygon) {
      cx += x;
      cz += z;
    }
    emitWaterfrontBay(batches, {
      waterCenterX: cx / w.polygon.length,
      waterCenterZ: cz / w.polygon.length,
      waterPolygon: w.polygon,
      waterY: w.waterY,
      promenadeY: w.promenadeY,
      seawallPoints: w.seawall,
    });
  }
}

/**
 * The reserve + decorate pair for one city build. `reserve` plans (and claims footprints); `decorate`
 * emits. `plan` is exposed for telemetry and tests.
 */
export function createNetworkDecor(route: NetworkRoute, seed = RENDER.citySeed) {
  let plan: NetworkDecorPlan | null = null;
  return {
    reserve(grid: Occupancy, roads: RoadLookup) {
      plan = planNetworkDecor(route, grid, roads, seed);
    },
    decorate(batches: CityBatches, cityPlan: { grid: Occupancy; roads: RoadLookup }) {
      plan ??= planNetworkDecor(route, cityPlan.grid, cityPlan.roads, seed);
      emitNetworkDecor(batches, plan);
    },
    get plan() {
      return plan;
    },
  };
}

