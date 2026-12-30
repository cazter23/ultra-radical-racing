// Node-safe shared types, layout constants, spatial lookup, and approach/footprint helpers for network decor.
import type { CompiledEdge, CompiledJunction, NetworkRoute } from '../track/NetworkRoute';
import type { Lane, RoadSurfaceTheme } from '../track/route';
import type { BlockedBarricadePlacement } from '../track/networkCityMesh';
import { DECK, TAKEN, rectPoints, type Occupancy } from './cityGrid';
import { edgeFrame, polygonSignedDistance, type RoadLookup } from './cityPlan';
import type { GantryVariant } from './cityProps';
import type { LaneArrowKind } from './junctionMarkings';
import type { RetainingWallSample, ViaductFrame } from './viaduct';
import type { JumpDressingSpec, SeawallPoint } from './infrastructure';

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

export function pointInPolygon(poly: readonly (readonly [number, number])[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Plan heading (THREE rotation.y convention: local +Z = (sin yaw, cos yaw)). */
export const headingOf = (dx: number, dz: number) => Math.atan2(dx, dz);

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

export interface DecorPlanCtx {
  route: NetworkRoute;
  grid: Occupancy;
  roads: RoadLookup;
  drivable: DrivableLookup;
  rnd: () => number;
  plan: NetworkDecorPlan;
}

export function footprintPoints(f: DecorFootprint, fn: (x: number, z: number) => boolean | void) {
  return rectPoints(f.cx, f.cz, f.ax, f.az, f.hu, f.hv, fn);
}

/** True when the footprint clears every drivable surface, deck shadow, earlier footprint and overhead deck. */
export function footprintFree(ctx: DecorPlanCtx, f: DecorFootprint, height: number, minClear = 0.3) {
  return footprintPoints(f, (x, z) => {
    if (ctx.drivable.clearance(x, z) < minClear) return false;
    if (ctx.grid.has(x, z, DECK | TAKEN)) return false;
    return ctx.roads.fits(x, z, 0, height);
  });
}

export function claimFootprint(ctx: DecorPlanCtx, f: DecorFootprint, pad = 0.6) {
  rectPoints(f.cx, f.cz, f.ax, f.az, f.hu + pad, f.hv + pad, (x, z) => ctx.grid.mark(x, z, TAKEN));
  ctx.plan.footprints.push(f);
}

/** Interpolated lanes, widths and barrier faces at arc length u on an edge. */
export function edgeSample(e: CompiledEdge, u: number) {
  const f = edgeFrame(e, Math.max(0, Math.min(e.length, u)), 0, 0);
  return { ...f, lanes: e.profileAt(Math.max(0, Math.min(e.length, u))).lanes, lo: f.leftOuter, ro: f.rightOuter };
}

// ---- junction approach & turn helpers -------------------------------------------------------------------

export type Turn = 'straight' | 'left' | 'right';

/** Unit travel direction leaving the junction along `edgeId` (or null when the edge does not touch it). */
export function exitDirection(route: NetworkRoute, j: CompiledJunction, edgeId: string): [number, number] | null {
  const app = j.definition.approaches.find(a => a.edgeId === edgeId);
  const e = route.edgeById(edgeId);
  if (!app || !e) return null;
  if (app.attach === 'start') return [e.planTx[0], e.planTz[0]];
  const k = e.sampleCount - 1;
  return [-e.planTx[k], -e.planTz[k]];
}

export function classifyTurn(inX: number, inZ: number, outX: number, outZ: number): Turn | null {
  const rx = -inZ;
  const rz = inX;
  const side = outX * rx + outZ * rz;
  if (side > 0.45) return 'right';
  if (side < -0.45) return 'left';
  return outX * inX + outZ * inZ > 0 ? 'straight' : null;
}

export function arrowKind(turns: Set<Turn>): LaneArrowKind | null {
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

export interface Approach {
  j: CompiledJunction;
  e: CompiledEdge;
  attach: 'start' | 'end';
  uMouth: number;
  /** +1 when travel toward the junction is +u. */
  inward: 1 | -1;
}

export function approaches(route: NetworkRoute): Approach[] {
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
export function laneTurns(route: NetworkRoute, ap: Approach, lane: Lane, inX: number, inZ: number) {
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
