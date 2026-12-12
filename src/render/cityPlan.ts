// Node-safe 3D city placement planner for NetworkRoute tracks with `presentation: 'city'` (C1a-4).
//
// Decides WHERE every building, landmark, lamp, tree, signal, gantry, overhead span, tunnel and pavement
// strip goes around a multi-edge road network (junctions, off-route branches, blocked side streets,
// ramps and raised decks), without touching Three.js. `networkCity.ts` turns the plan into city-kit
// batches in the browser; tests read the plan directly (test/cityPlan.test.ts).
//
// Flat routes never come here: `city.ts` keeps its original flat placer and seeded PRNG sequence.
// See docs/tracks/city-circuit-1/C1A-DESIGN.md §2.2.
import { BUSINESSES, SIGN_CAPACITY, shopName, type Business, DISTRICTS, FLOOR, rebuiltDistrict, REBUILT_EDGES, isShoppingStreet, originalRules, type ShopType, type Furniture } from './districts';
import { RENDER } from './renderConfig';
import { BIOME_PALETTES } from './lookPresets';
import { CELL, CLEAR, DECK, Occupancy, ROAD, STEP, TAKEN, rectPoints } from './cityGrid';
import {
  createSection,
  type AuthoredLandmark,
  type AuthoredOverhead,
  type BarrierPoint,
  type BarrierRun,
  type BlockedSideStreet,
} from '../track/route';
import type { CompiledEdge, CompiledJunction, NetworkRoute } from '../track/NetworkRoute';
import type { DistrictKind } from './buildingPrefabs';
import type { LandmarkKind } from './landmarks';

// ---- tunables --------------------------------------------------------------------------------------

/** Road samples at or below this height count as ground level (pavement, lamps, trees). */
export const GROUND_MAX_Y = 0.3;
/** A slab deck whose underside is at least this high has open space under it (DECK, not ROAD). */
export const OPEN_DECK_MIN_UNDERSIDE = 2.5;
/**
 * Building clearance beyond a road's outer collider face: ground street, ramp retaining wall, deck drip-line.
 * Ground uses 0.5 m (not the flat placer's 1.2 m): with 1.5 m cells, a 1.2 m margin and the 2 m street-front
 * setback share a cell on axis-aligned streets, so street fronts would fail on cell-alignment luck alone.
 */
export const CLEAR_GROUND = 0.5;
export const CLEAR_RAMP = 3.0;
export const CLEAR_DECK = 3.5;
/** Placement along an open barrier run stops this far before either open end (>= 2 m, C1A-DESIGN §2.2). */
export const OPEN_END_MARGIN = 2.5;
/** Extra headroom a prop needs under an overhead deck. */
export const PROP_HEADROOM = 1.0;
/** Blocked side streets: kerb strip beside the stub asphalt, and the clear corridor kept past its far end. */
export const STUB_KERB = 0.5;
export const STUB_CORRIDOR = 20;

export const LAMP_HEIGHT = 8.5;
export const GANTRY_HEIGHT = 9.45;
export const SIGNAL_HEIGHT = 6.2;
export const SHELTER_HEIGHT = 2.85;
export const GUARDRAIL_HEIGHT = 0.96;
export const CHEVRON_HEIGHT = 3.33;
const TUNNEL_APEX = 9.4;

const LAMP_COOL = 0xd2e4f8;
const LAMP_WARM = 0xe8eff8;

// ---- deterministic helpers (copies of buildingMaterials.seeded / buildingPrefabs.hash01, kept Node-safe) --

/** mulberry32, identical to `seeded()` in buildingMaterials.ts. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Identical to `hash01()` in buildingPrefabs.ts. */
export function hashUnit(x: number, z: number, salt: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// ---- plan types ----------------------------------------------------------------------------------------

export interface Footprint {
  /** Centre and rectangle axes as used by `rectPoints`: u along (ax, az), v along (-az, ax). */
  cx: number;
  cz: number;
  ax: number;
  az: number;
  hu: number;
  hv: number;
}

export interface PlannedPole {
  x: number;
  z: number;
  yaw: number;
  from?: { x: number; z: number; yaw: number };
}

export interface PlannedBuilding {
  tower?: 'office' | 'hotel';
  shop?: ShopType;
  business?: Business;
  corner?: 'billboard' | 'plaza';
  midrise?: 'flats' | 'office';
  furniture?: Furniture;
  kind: 'building' | 'yard';
  cx: number;
  cz: number;
  y0: number;
  yaw: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  w: number;
  d: number;
  h: number;
  row: 0 | 1 | 2;
  district?: DistrictKind;
  /** Spatial-hash seed for yard plots. */
  seed: number;
  footprint: Footprint;
}

export interface PlannedLandmark {
  kind: LandmarkKind;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  scale: number;
  radius: number;
  authored: boolean;
  footprint: Footprint;
}

export interface PlannedLamp {
  banner?: number;
  x: number;
  y0: number;
  z: number;
  /** Outward unit normal (away from the road); the arm reaches back along -n. */
  nx: number;
  nz: number;
  yaw: number;
  reach: number;
  hex: number;
}

export type PlannedProp =
  | { kind: 'palm' | 'tree'; x: number; y0: number; z: number; yaw: number; scale: number }
  | { kind: 'signal'; x: number; y0: number; z: number; yaw: number; inX: number; inZ: number; arm: number }
  | { kind: 'shelter'; x: number; y0: number; z: number; yaw: number; tx: number; tz: number }
  | { kind: 'guardrail'; x: number; y0: number; z: number; yaw: number; tx: number; tz: number; len: number }
  | { kind: 'chevron'; x: number; y0: number; z: number; yaw: number; turnSign: 1 | -1; hex: number };

export interface PlannedGantry {
  x: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  L: number;
  R: number;
  height: number;
  pillars: readonly (readonly [number, number])[];
  index: number;
}

export interface OverheadSpan {
  akiba?: boolean;
  x: number;
  y0: number;
  z: number;
  yaw: number;
  rx: number;
  rz: number;
  leftPier: number;
  rightPier: number;
  clearanceY: number;
  accentHex: number;
}

export interface PlannedOverhead {
  kind: 'monorail' | 'skybridge' | 'skytube';
  span: OverheadSpan;
  authored: boolean;
}

/** Structurally identical to `RouteFrame` in infrastructure.ts (kept here so the plan stays Node-safe). */
export interface PlanFrame {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  leftOuter: number;
  rightOuter: number;
}

export interface PlannedTunnel {
  edgeId: string | null;
  frames: PlanFrame[];
  authored: boolean;
}

/** One pavement ribbon beside ground-level barrier faces: inner (barrier face) and outer edges, v in 4 m units. */
export interface PavementStrip {
  inner: number[]; // x, z pairs
  outer: number[];
  v: number[];
  w: number[]; // strip width per point (for UVs)
}

/** One blocked side street's visual corridor (C1a-5 hook: barricade props, faded dashes, signage). */
export interface PlannedStub {
  junctionId: string;
  armId: string;
  ox: number;
  oz: number;
  y: number;
  dirX: number;
  dirZ: number;
  halfWidth: number;
  visualLength: number;
  blockerStyle: BlockedSideStreet['blockerStyle'];
}

export interface NetworkCityPlan {
  boulevard?: boolean;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  grid: Occupancy;
  roads: RoadLookup;
  buildings: PlannedBuilding[];
  poles: PlannedPole[];
  /** Original order for the shared legacy styling stream, including superseded plots. */
  originalPlots?: PlannedBuilding[];
  landmarks: PlannedLandmark[];
  lamps: PlannedLamp[];
  props: PlannedProp[];
  gantries: PlannedGantry[];
  overheads: PlannedOverhead[];
  tunnels: PlannedTunnel[];
  pavement: PavementStrip[];
  stubs: PlannedStub[];
  piers: { x: number; z: number; radius: number }[];
  /** Barrier runs walked for streets (route.barriers + synthetic blocked-street sides). */
  walkRuns: readonly BarrierRun[];
  /** Props dropped because they would not fit under an overhead deck. */
  skippedUnderDeck: number;
  warnings: string[];
}

/** Optional hooks (C1a-5 / C1b): reserve extra footprints before any placement, or override the seed. */
export interface NetworkCityPlanOptions {
  seed?: number;
  /** Called after roads are rasterised and before anything is placed: mark TAKEN/CLEAR for pack props or water. */
  reserve?: (grid: Occupancy, roads: RoadLookup) => void;
}

/** Height of a planned prop above its base, for overhead-deck checks. */
export function propHeight(p: PlannedProp | PlannedLamp): number {
  if (!('kind' in p)) return LAMP_HEIGHT;
  switch (p.kind) {
    case 'palm':
      return 0.4 + 7.4 * p.scale + 2.6 * 0.9 * p.scale;
    case 'tree':
      return 0.35 + 2.4 * p.scale + 0.74 * 2.55 * 1.05 * p.scale;
    case 'signal':
      return SIGNAL_HEIGHT;
    case 'shelter':
      return SHELTER_HEIGHT;
    case 'guardrail':
      return GUARDRAIL_HEIGHT;
    case 'chevron':
      return CHEVRON_HEIGHT;
  }
}

// ---- road lookup: clearance and overhead decks ----------------------------------------------------------

interface RoadSample {
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  lo: number; // left outer (positive)
  ro: number; // right outer (positive)
  under: number; // deck underside, or -Infinity for a solid road / embankment
  curv: number;
  edge: number;
  u: number;
}

interface JunctionShape {
  xs: Float64Array;
  zs: Float64Array;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  thick: number;
  y: number;
}

const BUCKET = 24;
const bucketKey = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

function pointInPolygon(xs: ArrayLike<number>, zs: ArrayLike<number>, x: number, z: number) {
  let inside = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
    if (zs[i] > z !== zs[j] > z && x < ((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]) inside = !inside;
  }
  return inside;
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Signed plan distance to a polygon boundary (negative inside). */
export function polygonSignedDistance(xs: ArrayLike<number>, zs: ArrayLike<number>, x: number, z: number) {
  let d = Infinity;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) d = Math.min(d, segDist(x, z, xs[j], zs[j], xs[i], zs[i]));
  return pointInPolygon(xs, zs, x, z) ? -d : d;
}

/**
 * Spatial lookups over every physical road surface: an O(1)-ish clearance query that replaces the flat
 * placer's linear `roadClearance` scan, and `overheadDeckAt` for props under raised decks.
 */
export class RoadLookup {
  private readonly buckets = new Map<number, RoadSample[]>();
  private readonly decks = new Map<number, number[]>();
  readonly junctions: JunctionShape[] = [];
  readonly stubs: PlannedStub[] = [];
  maxOuter = 0;

  constructor(readonly grid: Occupancy) {}

  addSample(s: RoadSample) {
    const key = bucketKey(Math.floor(s.x / BUCKET), Math.floor(s.z / BUCKET));
    let list = this.buckets.get(key);
    if (!list) this.buckets.set(key, (list = []));
    list.push(s);
    this.maxOuter = Math.max(this.maxOuter, s.lo, s.ro);
  }

  addDeck(x: number, z: number, under: number) {
    const c = this.grid.cell(x, z);
    if (c < 0) return;
    let list = this.decks.get(c);
    if (!list) this.decks.set(c, (list = []));
    for (const v of list) if (Math.abs(v - under) < 0.25) return;
    list.push(under);
  }

  private forNear(x: number, z: number, r: number, fn: (s: RoadSample) => void) {
    const i0 = Math.floor((x - r) / BUCKET);
    const i1 = Math.floor((x + r) / BUCKET);
    const j0 = Math.floor((z - r) / BUCKET);
    const j1 = Math.floor((z + r) / BUCKET);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.buckets.get(bucketKey(i, j));
        if (list) for (const s of list) fn(s);
      }
    }
  }

  /**
   * Plan distance from (x, z) to the nearest road outer face (negative inside a road), capped at `maxR`.
   * Raised decks you can stand under (underside > baseY + 2.5 m) are ignored here; use `overheadDeckAt`.
   */
  clearance(x: number, z: number, maxR = 8, baseY = 0) {
    let best = maxR;
    this.forNear(x, z, maxR + this.maxOuter, s => {
      if (s.under > baseY + OPEN_DECK_MIN_UNDERSIDE) return;
      const dx = x - s.x;
      const dz = z - s.z;
      const lat = -dx * s.tz + dz * s.tx;
      const d = Math.hypot(dx, dz) - (lat >= 0 ? s.ro : s.lo);
      if (d < best) best = d;
    });
    for (const j of this.junctions) {
      if (x < j.minX - best - j.thick || x > j.maxX + best + j.thick || z < j.minZ - best - j.thick || z > j.maxZ + best + j.thick) continue;
      const d = polygonSignedDistance(j.xs, j.zs, x, z) - j.thick;
      if (d < best) best = d;
    }
    for (const st of this.stubs) {
      const d = stubSignedDistance(st, x, z) - STUB_KERB;
      if (d < best) best = d;
    }
    return best;
  }

  /** Nearest road sample within `maxR` (district, curvature, edge lookup), or null. */
  nearest(x: number, z: number, maxR = 60): RoadSample | null {
    let best: RoadSample | null = null;
    let bestD = maxR * maxR;
    this.forNear(x, z, maxR, s => {
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    });
    return best;
  }

  /**
   * Lowest raised-deck underside strictly above `baseY + 1 m` over (x, z), or Infinity under open sky
   * (C1A-DESIGN §2.2 step 4).
   */
  overheadDeckAt(x: number, z: number, baseY = 0) {
    const list = this.decks.get(this.grid.cell(x, z));
    if (!list) return Infinity;
    let best = Infinity;
    for (const v of list) if (v > baseY + PROP_HEADROOM && v < best) best = v;
    return best;
  }

  /** True when any raised deck passes over (x, z) at any height. */
  deckOver(x: number, z: number) {
    return this.decks.has(this.grid.cell(x, z));
  }

  /** True when a prop `height` tall standing at (x, baseY, z) clears every overhead deck by PROP_HEADROOM. */
  fits(x: number, z: number, baseY: number, height: number) {
    const list = this.decks.get(this.grid.cell(x, z));
    if (!list) return true;
    for (const v of list) if (v > baseY - 0.5 && v - baseY < height + PROP_HEADROOM) return false;
    return true;
  }
}

function stubSignedDistance(st: PlannedStub, x: number, z: number) {
  const dx = x - st.ox;
  const dz = z - st.oz;
  const a = dx * st.dirX + dz * st.dirZ;
  const l = -dx * st.dirZ + dz * st.dirX;
  const qa = Math.max(-a, a - st.visualLength);
  const ql = Math.abs(l) - st.halfWidth;
  const ox = Math.max(qa, 0);
  const ol = Math.max(ql, 0);
  return Math.hypot(ox, ol) + Math.min(Math.max(qa, ql), 0);
}

// ---- run walking ------------------------------------------------------------------------------------------

/** Arc-length walker over one barrier run's points: wraps only when the run is closed. */
class RunWalker {
  readonly L: Float64Array;
  readonly total: number;
  readonly start: number;
  readonly end: number;
  constructor(readonly xs: Float64Array, readonly zs: Float64Array, readonly closed: boolean) {
    const n = xs.length;
    this.L = new Float64Array(n + 1);
    for (let i = 1; i < n; i++) this.L[i] = this.L[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    this.L[n] = this.L[n - 1] + (closed ? Math.hypot(xs[0] - xs[n - 1], zs[0] - zs[n - 1]) : 0);
    this.total = closed ? this.L[n] : this.L[n - 1];
    this.start = closed ? 0 : OPEN_END_MARGIN;
    this.end = closed ? this.total : this.total - OPEN_END_MARGIN;
  }
  /** Index of the last point at or before arc length s (wrapped on closed runs). */
  at(s: number) {
    const n = this.xs.length;
    if (this.closed) s = ((s % this.total) + this.total) % this.total;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.L[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  /** Like `at`, but never returns a vertex before `start` on an open run (props keep >= 2 m from open ends). */
  atInside(s: number) {
    const i = this.at(s);
    if (!this.closed && this.L[i] < this.start && i + 1 < this.xs.length && this.L[i + 1] <= this.end) return i + 1;
    return i;
  }
  tangent(i: number): [number, number] {
    const n = this.xs.length;
    const a = this.closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const b = this.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    let tx = this.xs[b] - this.xs[a];
    let tz = this.zs[b] - this.zs[a];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    return [tx, tz];
  }
}

function innerWalker(run: BarrierRun) {
  const n = run.points.length;
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = run.points[i].x;
    zs[i] = run.points[i].z;
  }
  return new RunWalker(xs, zs, run.closed);
}

// ---- planner -------------------------------------------------------------------------------------------

interface Avoid {
  x: number;
  z: number;
  r: number;
}

interface Ctx {
  shoppingBackRows: Set<PlannedBuilding>;
  route: NetworkRoute;
  rnd: () => number;
  grid: Occupancy;
  roads: RoadLookup;
  plan: NetworkCityPlan;
  avoid: Avoid[];
  edgeRouteS: Map<string, { startS: number; length: number; direction: 1 | -1 }>;
}

/**
 * One-cell ring around building and landmark footprints: keeps buildings from touching, but (unlike the flat
 * placer's dilated TAKEN) still lets kerbside trees, signals and shelters stand in front of a facade.
 */
export const HALO = 16;
/** One-cell ring around lamp poles: keeps poles and kerbside props apart without pushing facades back. */
export const POLE = 32;
const BUILD_MASK = ROAD | CLEAR | TAKEN | DECK | HALO;

/** Marks a footprint TAKEN and its one-cell ring HALO. */
function claim(grid: Occupancy, cx: number, cz: number, ax: number, az: number, hu: number, hv: number) {
  rectPoints(cx, cz, ax, az, hu, hv, (x, z) => grid.mark(x, z, HALO, true));
  rectPoints(cx, cz, ax, az, hu, hv, (x, z) => grid.mark(x, z, TAKEN));
}

function edgeThickness(route: NetworkRoute, e: CompiledEdge, side: 1 | -1) {
  const names = new Set<string>([e.definition.profile, ...(e.definition.profileKeys ?? []).map(k => k.profile)]);
  let t = 0;
  for (const name of names) {
    const prof = route.definition.profiles[name];
    const b = prof ? (side === 1 ? prof.rightBarrier : prof.leftBarrier) : null;
    if (b) t = Math.max(t, b.thickness);
  }
  return t;
}

function sampleClass(y: number, under: number) {
  if (under > OPEN_DECK_MIN_UNDERSIDE) return CLEAR_DECK;
  return y <= GROUND_MAX_Y ? CLEAR_GROUND : CLEAR_RAMP;
}

/** Rasterises every physical edge ribbon (including off-route branches and raised decks) into the grid. */
function rasterEdges(ctx: Ctx) {
  const { route, grid, roads } = ctx;
  route.compiledEdges.forEach((e, ei) => {
    const tl = edgeThickness(route, e, -1);
    const tr = edgeThickness(route, e, 1);
    const slab = e.slabThickness;
    let lastX = Infinity;
    let lastZ = Infinity;
    for (let i = 0; i < e.sampleCount; i++) {
      const under = slab > 0 ? e.py[i] - slab : -Infinity;
      const keep = i === e.sampleCount - 1 || Math.hypot(e.px[i] - lastX, e.pz[i] - lastZ) >= 0.9;
      if (keep) {
        roads.addSample({
          x: e.px[i],
          z: e.pz[i],
          y: e.py[i],
          tx: e.planTx[i],
          tz: e.planTz[i],
          lo: Math.abs(e.leftRibbonOffsets[i]) + tl,
          ro: Math.abs(e.rightRibbonOffsets[i]) + tr,
          under,
          curv: e.curvature[i],
          edge: ei,
          u: e.sampleU[i],
        });
        lastX = e.px[i];
        lastZ = e.pz[i];
      }
    }
    for (let i = 0; i < e.sampleCount - 1; i++) {
      const j = i + 1;
      const steps = Math.max(1, Math.ceil(Math.hypot(e.px[j] - e.px[i], e.pz[j] - e.pz[i]) / STEP));
      const last = j === e.sampleCount - 1 ? steps : steps - 1;
      for (let k = 0; k <= last; k++) {
        const f = k / steps;
        const cx = e.px[i] + (e.px[j] - e.px[i]) * f;
        const cz = e.pz[i] + (e.pz[j] - e.pz[i]) * f;
        const y = e.py[i] + (e.py[j] - e.py[i]) * f;
        let tx = e.planTx[i] + (e.planTx[j] - e.planTx[i]) * f;
        let tz = e.planTz[i] + (e.planTz[j] - e.planTz[i]) * f;
        const tl2 = Math.hypot(tx, tz) || 1;
        tx /= tl2;
        tz /= tl2;
        const rx = -tz;
        const rz = tx;
        const lo = Math.abs(e.leftRibbonOffsets[i] + (e.leftRibbonOffsets[j] - e.leftRibbonOffsets[i]) * f) + tl;
        const ro = Math.abs(e.rightRibbonOffsets[i] + (e.rightRibbonOffsets[j] - e.rightRibbonOffsets[i]) * f) + tr;
        const under = slab > 0 ? y - slab : -Infinity;
        const open = under > OPEN_DECK_MIN_UNDERSIDE;
        const margin = sampleClass(y, under);
        const a = -(lo + margin);
        const b = ro + margin;
        const n = Math.max(1, Math.ceil((b - a) / STEP));
        for (let q = 0; q <= n; q++) {
          const l = a + ((b - a) * q) / n;
          const x = cx + rx * l;
          const z = cz + rz * l;
          if (l >= -lo && l <= ro) {
            if (open) {
              grid.mark(x, z, DECK);
              roads.addDeck(x, z, under);
            } else {
              grid.mark(x, z, ROAD);
            }
          } else {
            grid.mark(x, z, CLEAR);
          }
        }
      }
    }
  });
}

/** Junction patches: polygon interior as ROAD (or DECK when raised), corner collider bands come from the runs. */
function rasterJunctions(ctx: Ctx) {
  const { route, grid, roads } = ctx;
  for (const j of route.junctions) {
    const n = j.boundary.length;
    if (n < 3) continue;
    const xs = new Float64Array(n);
    const zs = new Float64Array(n);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      xs[i] = j.boundary[i].x;
      zs[i] = j.boundary[i].z;
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]);
      maxZ = Math.max(maxZ, zs[i]);
    }
    let thick = 0;
    for (const c of j.corners) thick = Math.max(thick, c.barrierThickness);
    roads.junctions.push({ xs, zs, minX, maxX, minZ, maxZ, thick, y: j.y });
    const raised = j.y > GROUND_MAX_Y + OPEN_DECK_MIN_UNDERSIDE;
    const pad = thick + CLEAR_GROUND + STEP;
    for (let x = minX - pad; x <= maxX + pad; x += STEP / 2) {
      for (let z = minZ - pad; z <= maxZ + pad; z += STEP / 2) {
        const d = polygonSignedDistance(xs, zs, x, z);
        if (d <= 0) {
          if (raised) {
            grid.mark(x, z, DECK);
            roads.addDeck(x, z, j.y - 1);
          } else {
            grid.mark(x, z, ROAD);
          }
        } else if (d <= thick) {
          grid.mark(x, z, raised ? DECK : ROAD);
        } else if (d <= pad) {
          grid.mark(x, z, CLEAR);
        }
      }
    }
  }
}

/** Ground-level barrier collider bands (junction corners, flank extensions): ROAD out to the outer face, then CLEAR. */
function rasterRuns(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { grid } = ctx;
  for (const run of runs) {
    const pts = run.points;
    const n = pts.length;
    const segs = run.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (a.y > GROUND_MAX_Y && b.y > GROUND_MAX_Y) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / STEP));
      for (let k = 0; k <= steps; k++) {
        const f = k / steps;
        const cx = a.x + (b.x - a.x) * f;
        const cz = a.z + (b.z - a.z) * f;
        let nx = a.nx + (b.nx - a.nx) * f;
        let nz = a.nz + (b.nz - a.nz) * f;
        const len = Math.hypot(nx, nz) || 1;
        nx /= len;
        nz /= len;
        const out = a.thickness + (b.thickness - a.thickness) * f;
        for (let l = 0; l <= out + CLEAR_GROUND + STEP; l += STEP) {
          const ll = Math.min(l, out + CLEAR_GROUND);
          grid.mark(cx + nx * ll, cz + nz * ll, l <= out ? ROAD : CLEAR);
        }
      }
    }
  }
}

/** Blocked side streets: the visible stub + apron as ROAD, a clear corridor past its end, and walkable side runs. */
function rasterStubs(ctx: Ctx): BarrierRun[] {
  const { route, grid, roads, plan } = ctx;
  const runs: BarrierRun[] = [];
  for (const j of route.junctions) {
    for (const arm of j.blockedArms) {
      const dl = Math.hypot(arm.dirXZ[0], arm.dirXZ[1]) || 1;
      const dx = arm.dirXZ[0] / dl;
      const dz = arm.dirXZ[1] / dl;
      const rx = -dz;
      const rz = dx;
      const hw = arm.width / 2;
      const stub: PlannedStub = {
        junctionId: j.id,
        armId: arm.id,
        ox: arm.origin[0],
        oz: arm.origin[2],
        y: j.y,
        dirX: dx,
        dirZ: dz,
        halfWidth: hw,
        visualLength: arm.visualLength,
        blockerStyle: arm.blockerStyle,
      };
      plan.stubs.push(stub);
      roads.stubs.push(stub);
      const lenAll = arm.visualLength + STUB_CORRIDOR;
      const wRoad = hw + STUB_KERB;
      const wAll = wRoad + CLEAR_GROUND;
      for (let a = 0; a <= lenAll; a += STEP) {
        for (let l = -wAll; l <= wAll + 1e-9; l += STEP) {
          const x = stub.ox + dx * a + rx * l;
          const z = stub.oz + dz * a + rz * l;
          grid.mark(x, z, a <= arm.visualLength && Math.abs(l) <= wRoad ? ROAD : CLEAR);
        }
      }
      // Synthetic open "barrier" runs along both stub kerbs, so buildings, lamps and pavement line the side street.
      for (const side of [1, -1] as const) {
        const pts: BarrierPoint[] = [];
        for (let a = 0; a <= lenAll + 1e-9; a += 2) {
          pts.push({
            x: stub.ox + dx * a + rx * side * hw,
            y: j.y,
            z: stub.oz + dz * a + rz * side * hw,
            nx: rx * side,
            nz: rz * side,
            offset: side * hw,
            height: 1.2,
            thickness: STUB_KERB,
          });
        }
        runs.push({ side, closed: false, points: pts });
      }
    }
  }
  return runs;
}

function rasterPiers(ctx: Ctx) {
  const { route, grid, plan } = ctx;
  for (const e of route.compiledEdges) {
    for (const p of e.definition.piers ?? []) {
      const r = p.radius ?? 1;
      plan.piers.push({ x: p.x, z: p.z, radius: r });
      rectPoints(p.x, p.z, 1, 0, r * 1.5 + 0.5, r * 1.5 + 0.5, (x, z) => grid.mark(x, z, TAKEN, true));
    }
  }
}

function districtAt(ctx: Ctx, x: number, z: number, s = ctx.roads.nearest(x, z, 80)): DistrictKind {
  if (!RENDER.cityDistricts) return 'mixed';
  const e = s ? ctx.route.compiledEdges[s.edge] : null;
  if (e?.definition.district) return e.definition.district;
  if (RENDER.cityBiome === 'coastal') return 'waterfront';
  if (RENDER.cityBiome === 'harbour') return 'industrial';
  if (!s || !e) return 'mixed';
  const occ = ctx.edgeRouteS.get(e.id);
  if (!occ) return 'mixed';
  const rs = occ.startS + (occ.direction === 1 ? s.u : occ.length - s.u);
  const frac = ctx.route.wrapS(rs - ctx.route.startS) / ctx.route.length;
  if (frac < 0.28) return 'downtown';
  if (frac < 0.54) return 'commercial';
  if (frac < 0.78) return 'waterfront';
  return 'industrial';
}

const nearAvoid = (ctx: Ctx, x: number, z: number, gap: number) => ctx.avoid.some(a => Math.hypot(x - a.x, z - a.z) < a.r + gap);

function nearAnyS(route: NetworkRoute, s: number, list: number[], gap: number) {
  return list.some(t => {
    const d = Math.abs(route.wrapS(s) - t);
    return Math.min(d, route.length - d) < gap;
  });
}

function routeIndexAtS(route: NetworkRoute, s: number) {
  const w = route.wrapS(s);
  let lo = 0;
  let hi = route.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.sampleS[mid] < w) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function straightAt(route: NetworkRoute, s: number, half: number, step: number, maxK: number) {
  for (let ds = -half; ds <= half; ds += step) {
    if (Math.abs(route.curvature[routeIndexAtS(route, s + ds)]) > maxK) return false;
  }
  return true;
}

const sec = createSection();
const sec2 = createSection();

/** Route frame at s if it is ground level with both barriers present over ±window (keeps clear of mouths and ramps). */
function groundFrame(route: NetworkRoute, s: number, window: number) {
  for (let ds = -window; ds <= window; ds += Math.max(2, window / 4)) {
    const p = route.sampleAt(s + ds, sec2);
    if (!p.leftBarrier || !p.rightBarrier || p.position.y > GROUND_MAX_Y) return null;
  }
  const p = route.sampleAt(s, sec);
  if (!p.leftBarrier || !p.rightBarrier || p.position.y > GROUND_MAX_Y) return null;
  const i = routeIndexAtS(route, s);
  const tx = route.planTx[i];
  const tz = route.planTz[i];
  return {
    x: p.position.x,
    y: p.position.y,
    z: p.position.z,
    tx,
    tz,
    rx: -tz,
    rz: tx,
    lOuter: Math.abs(p.leftBarrier.offset) + p.leftBarrier.thickness,
    rOuter: Math.abs(p.rightBarrier.offset) + p.rightBarrier.thickness,
  };
}

function tryBuilding(
  ctx: Ctx,
  fx: number,
  fz: number,
  tx: number,
  tz: number,
  nx: number,
  nz: number,
  w: number,
  d: number,
  h: number,
  row: 0 | 1,
  district: DistrictKind,
) {
  const { grid } = ctx;
  const cx = fx + nx * (d / 2);
  const cz = fz + nz * (d / 2);
  if (!rectPoints(cx, cz, tx, tz, w / 2, d / 2, (x, z) => !grid.has(x, z, BUILD_MASK))) return false;
  claim(grid, cx, cz, tx, tz, w / 2, d / 2);
  const yaw = Math.atan2(tx, tz);
  const seed = hashUnit(cx, cz, 97);
  const yard = RENDER.buildingDetail >= 1 && row === 0 && h < 19 && w >= 12 && seed < originalRules(district).types.yard;
  ctx.plan.buildings.push({
    kind: yard ? 'yard' : 'building',
    cx,
    cz,
    y0: 0,
    yaw,
    tx,
    tz,
    nx,
    nz,
    w,
    d,
    h,
    row,
    district,
    seed,
    footprint: { cx, cz, ax: tx, az: tz, hu: w / 2, hv: d / 2 },
  });
  return true;
}

/** Street-front (row 0) and back-row (row 1) buildings along one barrier run, open ends respected. */
function streetRow(ctx: Ctx, run: BarrierRun, row: 0 | 1) {
  const { rnd } = ctx;
  const pts = run.points;
  const n = pts.length;
  if (n < 2) return;
  const ox = new Float64Array(n);
  const oz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ox[i] = pts[i].x + pts[i].nx * pts[i].thickness;
    oz[i] = pts[i].z + pts[i].nz * pts[i].thickness;
  }
  const walk = new RunWalker(ox, oz, run.closed);
  const end = run.closed ? walk.total - 6 : walk.end;
  let cursor = walk.start + rnd() * 8;
  while (cursor < end) {
    const w = row ? 14 + rnd() * 22 : 9 + rnd() * 19;
    const d = row ? 14 + rnd() * 18 : 10 + rnd() * 14;
    const anchor = pts[walk.at(Math.min(end, cursor + w/2))];
    const rules = originalRules(districtAt(ctx, anchor.x, anchor.z));
    const [low, high] = rules.height;
    const hMin = low * (row ? 1.6 : 1), hMax = high * (row ? 1.7 : 1);
    const h = hMin + (hMax - hMin) * Math.pow(rnd(), row ? 1.3 : 1.7);
    const [minGap, maxGap] = rules.gap;
    const gap = minGap + rnd() * (maxGap - minGap);
    if (rnd() > rules.density) {
      cursor += w * 0.7 + gap;
      continue;
    }
    const back = row ? 27 + rnd() * 6 : 0;
    let placed = 0;
    for (const [ww, dd] of [[w, d], [w * 0.55, d * 0.7]]) {
      if (!run.closed && cursor + ww > walk.end) continue;
      const i = walk.at(cursor + ww / 2);
      const p = pts[i];
      // Beside ramps and raised decks the building stays on the ground, outside the retaining wall / drip-line.
      const extra = p.y > GROUND_MAX_Y ? CLEAR_DECK : 0;
      const set = rules.setback(p.offset) + extra + back;
      const [tx, tz] = walk.tangent(i);
      const dist = districtAt(ctx, p.x, p.z);
      if (tryBuilding(ctx, ox[i] + p.nx * set, oz[i] + p.nz * set, tx, tz, p.nx, p.nz, ww, dd, h, row, dist)) {
        // Preserve the originating street. A deep plot can be nearer a parallel road.
        if (row && shoppingAt(ctx, p.x, p.z)) ctx.shoppingBackRows.add(ctx.plan.buildings[ctx.plan.buildings.length - 1]);
        placed = ww;
        break;
      }
    }
    cursor += placed ? placed + gap : 3;
  }
}

function shoppingAt(ctx: Ctx, x: number, z: number) {
  const near = ctx.roads.nearest(x, z, 80);
  return !!near && isShoppingStreet(ctx.route.compiledEdges[near.edge].id, districtAt(ctx, x, z, near));
}

const shops = DISTRICTS.commercial;

/** Claim a whole terrace together. The grid's normal one-cell halo belongs around the
 * block, never between two shops sharing a party wall. Trim around reserved piers etc. */
function terrace(ctx: Ctx, a: PlanFrame, b: PlanFrame, side: number, rnd: () => number) {
  const front = (p: PlanFrame) => {
    const r = side * ((side > 0 ? p.rightOuter : p.leftOuter) + shops.setback());
    return { x: p.x + p.rx * r, z: p.z + p.rz * r };
  };
  const from = front(a), to = front(b);
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const [min, max] = shops.frontage;
  const [gap] = shops.gap;
  if (length < min) return;
  const tx = (to.x - from.x) / length, tz = (to.z - from.z) / length;
  const nx = -tz * side, nz = tx * side;
  const d = 9;
  const x = (s: number, r: number) => from.x + tx * s + nx * r;
  const z = (s: number, r: number) => from.z + tz * s + nz * r;
  const count = Math.ceil(length / STEP), step = length / count;
  let start = 0;
  for (let i = 0; i <= count; i++) {
    const s = i * step;
    // Include the full projection of the blade sign at junctions and blocked stubs.
    if (i < count && [s, s + step].every(u => ctx.roads.clearance(x(u, -1.8), z(u, -1.8)) >= CLEAR_GROUND)
        && rectPoints(x(s + step/2, d/2), z(s + step/2, d/2), tx, tz, step/2, d/2,
      (px, pz) => !ctx.grid.has(px, pz, BUILD_MASK))) continue;
    let left = s - start;
    if (left >= min) {
      claim(ctx.grid, x(start + left/2, d/2), z(start + left/2, d/2), tx, tz, left/2, d/2);
      while (left >= min) {
        const w = left <= max ? left : Math.min(left - min - gap, min + rnd() * (max - min));
        const mid = start + w/2;
        const cx = x(mid, d/2), cz = z(mid, d/2);
        const [lo, hi] = shops.height;
        const h = lo + FLOOR * Math.floor(rnd() * (1 + Math.round((hi - lo) / FLOOR)));
        const seed = rnd();
        const type = rnd() * (shops.types.balcony + shops.types.bay) < shops.types.balcony ? 'balcony' : 'bay';
        const shop: PlannedBuilding = {
          kind: 'building', shop: type, cx, cz, tx, tz, nx, nz, yaw: Math.atan2(tx, tz),
          y0: 0, w, d, h, row: 0, district: 'commercial', seed,
          footprint: { cx, cz, ax: tx, az: tz, hu: w/2, hv: d/2 },
        };
        // Only add loose furniture on unoccupied pavement.
        const fx = x(mid, -1.05), fz = z(mid, -1.05);
        if (RENDER.streetscape && RENDER.buildingDetail >= 1 &&
            rectPoints(fx, fz, tx, tz, 1, 0.5, (u, v) => !ctx.grid.has(u, v, ROAD | DECK | TAKEN)
              && ctx.roads.clearance(u, v) >= CLEAR_GROUND)) {
          // Preserve the original reservation and RNG draw. The business supplies the actual prop.
          shop.furniture = shops.furniture[Math.floor(rnd() * shops.furniture.length)];
          rectPoints(fx, fz, tx, tz, 1, 0.5, (u, v) => ctx.grid.mark(u, v, TAKEN));
        }
        ctx.plan.buildings.push(shop);
        start += w + gap;
        left -= w + gap;
      }
    }
    start = s + step;
  }
}

// The planner emits each side in street order. Also exclude nearby types across
// block boundaries and junctions. No draws from either placement stream.
function assignBusinesses(buildings: PlannedBuilding[]) {
  const used = new Set<string>();
  const shops = buildings.filter(b => b.shop);
  for (const [slot, b] of shops.entries()) {
    if (slot >= SIGN_CAPACITY) throw new Error('Akiba sign atlas full');
    const distance = (a: PlannedBuilding) => Math.hypot(a.cx-b.cx, a.cz-b.cz);
    const nearby = shops.slice(0, slot)
      .filter(a => distance(a) < 51 || a === shops[slot-1])
      .sort((a, c) => distance(a) - distance(c))
      .slice(0, BUSINESSES.length - 1);
    let type = Math.floor(hashUnit(b.cx, b.cz, 213) * BUSINESSES.length);
    while (nearby.some(a => a.business!.type === type)) type = (type + 1) % BUSINESSES.length;
    const name = shopName(hashUnit(b.cx, b.cz, 214), used);
    used.add(name);
    b.business = { type, name, slot };
  }
}

function shoppingStreet(ctx: Ctx, e: CompiledEdge, seed: number) {
  const tl = edgeThickness(ctx.route, e, -1), tr = edgeThickness(ctx.route, e, 1);
  const frame = (s: number) => edgeFrame(e, s, tl, tr);
  const rnd = seededRandom(seed ^ Math.floor(hashUnit(e.px[0], e.pz[0], 39) * 0xffffffff));
  for (const side of [-1, 1]) {
    const [min, max] = shops.block;
    for (let s = OPEN_END_MARGIN; s < e.length - OPEN_END_MARGIN;) {
      const end = Math.min(e.length - OPEN_END_MARGIN, s + min + rnd() * (max - min) - shops.alley);
      // Approximate bends with short straight runs so the inner row never cuts the corner.
      const a = frame(s), b = frame(end);
      const finish = a.tx * b.tx + a.tz * b.tz < 0.99 ? Math.min(s + 14, end) : end;
      if (rnd() < shops.density) terrace(ctx, a, frame(finish), side, rnd);
      s = finish + (finish < end ? 0 : shops.alley);
    }

    if (!RENDER.streetscape || RENDER.buildingDetail < 1) continue;
    let previous: PlannedPole | undefined;
    for (let s = 8; s < e.length - OPEN_END_MARGIN; s += shops.spacing) {
      for (const delta of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        if (s + delta > e.length - OPEN_END_MARGIN) continue;
        const p = frame(s + delta);
        const r = side * ((side > 0 ? p.rightOuter : p.leftOuter) + 1.45);
        const x = p.x + p.rx * r, z = p.z + p.rz * r;
        if (ctx.grid.has(x, z, TAKEN | ROAD | POLE | DECK) || ctx.roads.clearance(x, z) < 1.0) continue;
        if (ctx.plan.buildings.some(b => b.shop &&
            Math.abs((x-b.cx)*b.tx + (z-b.cz)*b.tz) < b.w/2 + 0.2 &&
            Math.abs((x-b.cx)*b.nx + (z-b.cz)*b.nz) < b.d/2 + 1.9)) continue;
        const pole: PlannedPole = { x, z, yaw: Math.atan2(p.tx, p.tz) };
        if (previous && Math.hypot(x - previous.x, z - previous.z) < 34) {
          const start = previous;
          // Break the run before a wire would pass through a pier or gallery.
          const crosses = ctx.plan.overheads.some(({ span }) => {
            if (!span.akiba) return false;
            const along = (p: PlannedPole) => (p.x - span.x)*span.rz - (p.z - span.z)*span.rx;
            return along(start)*along(pole) <= 0;
          });
          if (!crosses) pole.from = { x: start.x, z: start.z, yaw: start.yaw };
        }
        ctx.plan.poles.push(pole);
        ctx.grid.mark(x, z, TAKEN);
        previous = pole;
        break;
      }
    }
  }
}

// Reuse the footprint but never mutate the original plot (the styling replay needs its height).
function akibaPlot(ctx: Ctx, b: PlannedBuilding): PlannedBuilding[] {
  if (!b.row) {
    return b.district === 'commercial' && shoppingAt(ctx, b.cx - b.nx*b.d/2, b.cz - b.nz*b.d/2) ? [] : [b];
  }
  if (b.row === 1) return ctx.shoppingBackRows.has(b) ? [midrise(b)] : [b];
  const near = ctx.roads.nearest(b.cx, b.cz, 650);
  if (!near) return [b];
  const e = ctx.route.compiledEdges[near.edge];
  if (!isShoppingStreet(e.id, e.definition.district)) return [b];

  // Include the near side of a large plot. Keep the distant continuation of the two
  // sightlines low too, without changing the downtown cluster or authored landmarks.
  const distance = Math.hypot(near.x - b.cx, near.z - b.cz);
  const inVista = (b.cz < -282 && Math.abs(b.cx - 222) < 36 + distance*0.09) ||
    (b.cx > 186 && Math.abs(b.cz + 146) < 36 + distance*0.09);
  if (distance > 70 + Math.max(near.lo, near.ro) + Math.max(b.w, b.d)/2 && !inVista) return [b];
  return [midrise(b)];
}

function midrise(b: PlannedBuilding): PlannedBuilding {
  const seed = hashUnit(b.cx, b.cz, 173);
  return { ...b, midrise: seed < 0.55 ? 'flats' : 'office', seed,
    h: FLOOR * (6 + Math.floor(hashUnit(b.cx, b.cz, 174) * 7)) };
}

function rebuiltAt(ctx: Ctx, x: number, z: number, radius: number) {
  if (!RENDER.cityDistricts) return;
  const near = ctx.roads.nearest(x, z, radius);
  if (!near) return;
  const edge = ctx.route.compiledEdges[near.edge];
  return rebuiltDistrict(edge.id, edge.length - near.u);
}

function boulevardPlot(ctx: Ctx, b: PlannedBuilding): PlannedBuilding[] {
  if (b.shop || b.midrise || rebuiltAt(ctx, b.cx, b.cz, 200) !== 'downtown') return [b];
  if (!b.row) return []; // Re-plat the street wall around the concourse and plaza.
  if (b.row === 2 && (b.cx > 60 || b.cz < -330)) return [b];
  const cluster = b.cz < -125;
  const seed = hashUnit(b.cx, b.cz, 211);
  const floors = cluster ? 30 + Math.floor(seed*17) : 21 + Math.floor(seed*12) - Math.round(b.cz/35);
  return [{ ...b, seed, tower: 'office', h: floors*FLOOR }];
}

function boulevard(ctx: Ctx) {
  const { plan, grid } = ctx;
  plan.boulevard = true;
  const bridge = plan.overheads.find(o => o.kind === 'skytube' && o.authored);
  if (bridge) bridge.span.clearanceY = 9.725;
  // Lots along the axis face inwards. Transverse lots close the view beyond J1-N.
  function lot(x: number, z: number, w: number, d: number, floors: number, transverse = false) {
    const tx = transverse ? 1 : 0, tz = transverse ? 0 : 1;
    const nx = transverse ? 0 : Math.sign(x), nz = transverse ? -1 : 0;
    const seed = hashUnit(x, z, 212);
    const row = floors > 35 ? 2 : 0;
    if (row && RENDER.cityLayers < 2) return;
    if (!rectPoints(x, z, tx, tz, w/2, d/2, (u, v) => !grid.has(u, v, ROAD | DECK | TAKEN))) return;
    claim(grid, x, z, tx, tz, w/2, d/2);
    plan.buildings.push({
      kind: 'building', tower: seed < 0.4 ? 'hotel' : 'office', district: 'downtown',
      cx: x, cz: z, w, d, h: floors*FLOOR, tx, tz, nx, nz, yaw: Math.atan2(tx, tz), y0: 0, seed, row,
      footprint: { cx: x, cz: z, ax: tx, az: tz, hu: w/2, hv: d/2 },
    });
  }
  for (const side of [-1, 1]) {
    lot(side*24, 215, 27, 14, 15);
    lot(side*26, 180, 30, 18, 18);
    if (side > 0) {
      lot(27, 142, 34, 19, 23);
      lot(27, 106, 30, 20, 30);
      lot(27, 65, 32, 20, 21);
    } else {
      lot(-31, 121, 36, 14, 19);
      lot(-31, 78, 36, 14, 25);
    }
    lot(side*24, 34, 19, 15, 28);
    lot(side*23, 0, 22, 13, 24);
    lot(side*24, -87, 28, 14, 32);
  }
  lot(-27, -165, 23, 14, 18, true);
  lot(-22, -188, 20, 18, 31, true);
  lot(23, -182, 21, 24, 25, true);
  lot(-10, -246, 34, 31, 46, true);
  lot(-51, -259, 33, 34, 50, true);
  lot(-94, -238, 31, 32, 39, true);

  // Reserve the concourse, the sponsor portal and the civic square for subsequent passes.
  claim(grid, -16.6, 94, 0, 1, 36, 4.4);
  claim(grid, 16, 86, 1, 0, 4.3, 0.5);
  claim(grid, -22, -130, 1, 0, 10, 6.5);
  // Replace the scattered kerb dressing only along the rebuilt straight.
  const outside = (p: { x: number; z: number }) => Math.abs(p.x) > 16 || p.z < -110 || p.z > 240;
  plan.props = plan.props.filter(outside);
  plan.lamps = plan.lamps.filter(outside);
  for (const side of [-1, 1]) {
    for (const z of [218, 186, 154, 122, side > 0 ? 102 : 90, 58, 26, -6, -69, -99]) {
      plan.lamps.push({ banner: z >= 0 && z <= 160 ? Math.floor((z-10)/32) : undefined, x: side*12, z, y0: 0, nx: side, nz: 0, reach: 3, yaw: 0, hex: 0xfff8e9 });
    }
    if (!RENDER.streetscape || RENDER.buildingDetail < 1) continue;
    for (let z = -94; z <= 235; z += 16) {
      if (Math.abs(z+40) < 12 || Math.abs(z-18) < 7 || (side < 0 && z >= 52 && z <= 136) ||
          Math.abs(z-86) < 8 || z === 34 || z === 194 || z === 98) continue;
      plan.props.push({ kind: 'tree', x: side*13, y0: 0, z, yaw: 0, scale: 1.25 });
    }
    for (const z of [34, 194]) plan.props.push({ kind: 'shelter', x: side*13, y0: 0, z, tx: 0, tz: side, yaw: 0 });
  }
}

function shopCorners(ctx: Ctx) {
  for (const { kind, x: cx, z: cz } of ctx.route.definition.shopCorners ?? []) {
    // The main face looks into the approach. +t is the second shopfront.
    const plaza = kind === 'plaza';
    const tx = plaza ? 1 : 0, tz = plaza ? 0 : -1;
    const nx = -tz, nz = -tx;
    const reach = plaza ? 13 : 3;
    const x = cx - nx*reach/2, z = cz - nz*reach/2;
    const hu = 9, hv = 6 + reach/2;
    if (!rectPoints(x, z, tx, tz, hu, hv, (u, v) =>
      !ctx.grid.has(u, v, ROAD | DECK | TAKEN) && ctx.roads.clearance(u, v) >= CLEAR_GROUND)) {
      ctx.plan.warnings.push('No clear footprint for ' + kind);
      continue;
    }
    claim(ctx.grid, x, z, tx, tz, hu, hv);
    ctx.plan.buildings.push({
      kind: 'building', shop: 'corner', corner: kind, cx, cz, tx, tz, nx, nz,
      yaw: Math.atan2(tx, tz), y0: 0, w: 12, d: 12, h: FLOOR*(plaza ? 6 : 8),
      row: 0, district: 'commercial', seed: plaza ? 0.32 : 0.09,
      footprint: { cx: x, cz: z, ax: tx, az: tz, hu, hv },
    });
  }
}

/** Overhead sign gantries over ground-level straights of the race route. */
function gantries(ctx: Ctx, archS: number[]) {
  const { route, grid, roads, plan } = ctx;
  const placed: number[] = [];
  for (let s = route.startS + 60; s < route.startS + route.length - 60; s += 10) {
    if (nearAnyS(route, s, placed, RENDER.gantrySpacing) || nearAnyS(route, s, archS, 45)) continue;
    if (!straightAt(route, s, 20, 5, 1 / 260)) continue;
    const f = groundFrame(route, s, 20);
    if (!f) continue;
    const L = f.lOuter + 0.9;
    const R = f.rOuter + 0.9;
    const pillars: [number, number][] = [[f.x - f.rx * L, f.z - f.rz * L], [f.x + f.rx * R, f.z + f.rz * R]];
    if (pillars.some(([px, pz]) => roads.clearance(px, pz) < 0.4 || grid.has(px, pz, TAKEN))) continue;
    let fits = true;
    for (let l = -L; l <= R + 1e-9 && fits; l += 1.5) fits = roads.fits(f.x + f.rx * l, f.z + f.rz * l, 0, GANTRY_HEIGHT);
    if (!fits) {
      plan.skippedUnderDeck++;
      continue;
    }
    for (const [px, pz] of pillars) {
      grid.mark(px, pz, TAKEN, true);
      ctx.avoid.push({ x: px, z: pz, r: 0 });
    }
    plan.gantries.push({
      x: f.x,
      z: f.z,
      yaw: Math.atan2(f.tx, f.tz),
      rx: f.rx,
      rz: f.rz,
      L,
      R,
      height: 9,
      pillars,
      index: placed.length,
    });
    placed.push(route.wrapS(s));
  }
  return placed;
}

const OVERHEAD_DEFAULTS = {
  monorail: { clearanceY: 12.2, accentHex: 0x00e8ff, top: 4.5 },
  skybridge: { clearanceY: 9.8, accentHex: 0x38b8ff, top: 3.6 },
  skytube: { clearanceY: 15.6, accentHex: 0x00e8ff, top: 5.4 },
} as const;

function pushOverhead(ctx: Ctx, kind: PlannedOverhead['kind'], span: OverheadSpan, authored: boolean) {
  const { grid } = ctx;
  ctx.plan.overheads.push({ kind, span, authored });
  for (const [l] of [[-span.leftPier], [span.rightPier]]) {
    const px = span.x + span.rx * l;
    const pz = span.z + span.rz * l;
    rectPoints(px, pz, 1, 0, 1.4, 1.4, (x, z) => grid.mark(x, z, TAKEN, true));
    ctx.avoid.push({ x: px, z: pz, r: 1.5 });
  }
}

/** Authored monorail / skybridge / skytube spans (C1b), placed before any guessed placement. */
function authoredOverheads(ctx: Ctx, list: readonly AuthoredOverhead[]) {
  for (const o of list) {
    const def = OVERHEAD_DEFAULTS[o.kind];
    const tx = Math.sin(o.yaw);
    const tz = Math.cos(o.yaw);
    const span: OverheadSpan = {
      akiba: o.akiba,
      x: o.x,
      y0: o.y0 ?? 0,
      z: o.z,
      yaw: o.yaw,
      rx: -tz,
      rz: tx,
      leftPier: o.leftPier,
      rightPier: o.rightPier,
      clearanceY: o.clearanceY ?? def.clearanceY,
      accentHex: o.accentHex ?? def.accentHex,
    };
    const bad = [-o.leftPier, o.rightPier].some(l => {
      const px = o.x + span.rx * l;
      const pz = o.z + span.rz * l;
      return ctx.grid.has(px, pz, ROAD | DECK | TAKEN);
    });
    if (bad) {
      ctx.plan.warnings.push(`overhead ${o.kind} at (${o.x.toFixed(1)}, ${o.z.toFixed(1)}): a pier stands on a road, deck or taken plot; skipped`);
      continue;
    }
    pushOverhead(ctx, o.kind, span, true);
  }
}

/** Guessed overhead spans across ground-level straights (only when no spans are authored). */
function guessedOverheads(ctx: Ctx, avoidS: number[]) {
  if (RENDER.buildingDetail < 1) return [] as number[];
  const { route, roads, grid } = ctx;
  const placed: number[] = [];
  const spanClear = (f: NonNullable<ReturnType<typeof groundFrame>>, L: number, R: number, minClear: number) => {
    for (const l of [-L, R]) {
      const px = f.x + f.rx * l;
      const pz = f.z + f.rz * l;
      if (roads.clearance(px, pz) < minClear || grid.has(px, pz, ROAD | DECK | TAKEN)) return false;
    }
    for (let l = -L; l <= R + 1e-9; l += 1.5) if (roads.deckOver(f.x + f.rx * l, f.z + f.rz * l)) return false;
    return true;
  };
  const kinds: { kind: PlannedOverhead['kind']; on: boolean; from: number; tail: number; step: number; max: number; gap: number; pier: number; minClear: number; half: number; k: number }[] = [
    { kind: 'skytube', on: RENDER.skytubes, from: 140, tail: 80, step: 15, max: Infinity, gap: 460, pier: 2.75, minClear: 1.5, half: 24, k: 1 / 220 },
    { kind: 'monorail', on: RENDER.monorail, from: 230, tail: 120, step: 15, max: 2, gap: 95, pier: 2.6, minClear: 1.4, half: 20, k: 1 / 200 },
    { kind: 'skybridge', on: RENDER.streetscape, from: 340, tail: 140, step: 20, max: 2, gap: 85, pier: 2.1, minClear: 1.0, half: 15, k: 1 / 180 },
  ];
  for (const spec of kinds) {
    if (!spec.on) continue;
    let count = 0;
    for (let s = route.startS + spec.from; s < route.startS + route.length - spec.tail && count < spec.max; s += spec.step) {
      if (spec.kind === 'skytube' ? nearAnyS(route, s, placed, spec.gap) || nearAnyS(route, s, avoidS, 55) : nearAnyS(route, s, [...avoidS, ...placed], spec.gap)) continue;
      if (!straightAt(route, s, spec.half, 5, spec.k)) continue;
      const f = groundFrame(route, s, spec.half);
      if (!f) continue;
      const L = f.lOuter + spec.pier;
      const R = f.rOuter + spec.pier;
      if (!spanClear(f, L, R, spec.minClear)) continue;
      const def = OVERHEAD_DEFAULTS[spec.kind];
      const accentHex =
        spec.kind === 'skytube' ? (count % 2 === 0 ? 0x00e8ff : 0xff36c6) : spec.kind === 'monorail' ? (count === 0 ? 0x00e8ff : 0xff36c6) : def.accentHex;
      const clearanceY = spec.kind === 'skytube' ? 15.6 + (count % 2) * 2.0 : def.clearanceY;
      pushOverhead(ctx, spec.kind, { x: f.x, y0: 0, z: f.z, yaw: Math.atan2(f.tx, f.tz), rx: f.rx, rz: f.rz, leftPier: L, rightPier: R, clearanceY, accentHex }, false);
      placed.push(route.wrapS(s));
      count++;
    }
  }
  return placed;
}

function markTunnelWalls(ctx: Ctx, frames: PlanFrame[]) {
  for (const fr of frames) {
    for (const [side, outer] of [[-1, fr.leftOuter], [1, fr.rightOuter]] as const) {
      for (let l = outer; l <= outer + 2.6; l += STEP) ctx.grid.mark(fr.x + fr.rx * side * l, fr.z + fr.rz * side * l, TAKEN, true);
    }
    ctx.avoid.push({ x: fr.x, z: fr.z, r: Math.max(fr.leftOuter, fr.rightOuter) + 2 });
  }
}

/** Authored `edge.tunnels`: true 3D frames along the edge at deck height. */
function authoredTunnels(ctx: Ctx) {
  const { route } = ctx;
  let any = false;
  for (const e of route.compiledEdges) {
    const list = e.definition.tunnels;
    if (!list?.length) continue;
    const tl = edgeThickness(route, e, -1);
    const tr = edgeThickness(route, e, 1);
    for (const t of list) {
      any = true;
      const frames: PlanFrame[] = [];
      const u0 = Math.max(0, t.startU);
      const u1 = Math.min(e.length, t.endU);
      const count = Math.max(3, Math.ceil((u1 - u0) / 4) + 1);
      for (let k = 0; k < count; k++) {
        const u = u0 + ((u1 - u0) * k) / (count - 1);
        frames.push(edgeFrame(e, u, tl, tr));
      }
      ctx.plan.tunnels.push({ edgeId: e.id, frames, authored: true });
      markTunnelWalls(ctx, frames);
    }
  }
  return any;
}

/** Interpolated 3D frame on a compiled edge at arc length u (y = deck surface height). */
export function edgeFrame(e: CompiledEdge, u: number, tl: number, tr: number): PlanFrame {
  let lo = 0;
  let hi = e.sampleCount - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (e.sampleU[mid] <= u) lo = mid;
    else hi = mid;
  }
  const span = e.sampleU[hi] - e.sampleU[lo];
  const f = span > 0 ? Math.max(0, Math.min(1, (u - e.sampleU[lo]) / span)) : 0;
  const lerp = (a: Float64Array) => a[lo] + (a[hi] - a[lo]) * f;
  let tx = lerp(e.planTx);
  let tz = lerp(e.planTz);
  const l = Math.hypot(tx, tz) || 1;
  tx /= l;
  tz /= l;
  return {
    x: lerp(e.px),
    y: lerp(e.py),
    z: lerp(e.pz),
    tx,
    tz,
    rx: -tz,
    rz: tx,
    leftOuter: Math.abs(lerp(e.leftRibbonOffsets)) + tl,
    rightOuter: Math.abs(lerp(e.rightRibbonOffsets)) + tr,
  };
}

/** Guessed showcase tunnel on a long ground-level backstretch (only when no tunnels are authored). */
function guessedTunnel(ctx: Ctx, avoidS: number[]) {
  const { route, roads } = ctx;
  if (!RENDER.tunnels || RENDER.buildingDetail < 1 || route.length < 2400) return -1;
  const tunnelLen = 64;
  for (let s0 = route.startS + route.length * 0.42; s0 < route.startS + route.length - 160; s0 += 16) {
    if (nearAnyS(route, s0 + tunnelLen * 0.5, avoidS, 56)) continue;
    const frames: PlanFrame[] = [];
    let clean = true;
    for (let ds = 0; ds <= tunnelLen && clean; ds += 4) {
      const s = s0 + ds;
      if (Math.abs(route.curvature[routeIndexAtS(route, s)]) > 1 / 115) clean = false;
      const f = groundFrame(route, s, 0);
      if (!f) {
        clean = false;
        break;
      }
      const lx = f.x - f.rx * (f.lOuter + 1.4);
      const lz = f.z - f.rz * (f.lOuter + 1.4);
      const rx = f.x + f.rx * (f.rOuter + 1.4);
      const rz = f.z + f.rz * (f.rOuter + 1.4);
      if (roads.clearance(lx, lz) < 0.6 || roads.clearance(rx, rz) < 0.6) clean = false;
      if (!roads.fits(f.x, f.z, f.y, TUNNEL_APEX)) clean = false;
      frames.push({ x: f.x, y: f.y, z: f.z, tx: f.tx, tz: f.tz, rx: f.rx, rz: f.rz, leftOuter: f.lOuter, rightOuter: f.rOuter });
    }
    if (!clean || frames.length < 4) continue;
    ctx.plan.tunnels.push({ edgeId: null, frames, authored: false });
    markTunnelWalls(ctx, frames);
    return route.wrapS(s0);
  }
  return -1;
}

/** Street lamps along every ground-level barrier run (open runs stop >= 2 m before their ends). */
function lamps(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { roads, grid, plan } = ctx;
  let count = 0;
  runs.forEach((run, ri) => {
    if (run.points.length < 2) return;
    const walk = innerWalker(run);
    const limit = run.closed ? walk.total : walk.end + 1e-9;
    for (let s = walk.start + (ri % 2 ? RENDER.lampSpacing / 2 : 0); s < limit; s += RENDER.lampSpacing) {
      const i = walk.atInside(s);
      const p = run.points[i];
      if (!run.closed && (walk.L[i] < walk.start || walk.L[i] > walk.end)) continue;
      if (p.y > GROUND_MAX_Y) continue;
      if (nearAvoid(ctx, p.x, p.z, 8)) continue;
      const reach = p.thickness + 0.6;
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roads.clearance(bx, bz) < 0.3 || grid.has(bx, bz, TAKEN | POLE)) continue;
      const arm = reach + 1.1;
      const hx = bx - p.nx * (arm - 0.5);
      const hz = bz - p.nz * (arm - 0.5);
      if (!roads.fits(bx, bz, p.y, LAMP_HEIGHT) || !roads.fits(hx, hz, p.y, LAMP_HEIGHT)) {
        plan.skippedUnderDeck++;
        continue;
      }
      grid.mark(bx, bz, POLE, true);
      grid.mark(bx, bz, TAKEN);
      const [tx, tz] = walk.tangent(i);
      plan.lamps.push({
        x: bx,
        y0: p.y,
        z: bz,
        nx: p.nx,
        nz: p.nz,
        yaw: Math.atan2(tx, tz),
        reach,
        hex: count++ % 5 === 4 ? LAMP_COOL : LAMP_WARM,
      });
    }
  });
}

const LANDMARK_SPECS: readonly { frac: number; side: 1 | -1; dist: number; kind: LandmarkKind; scale: number; radius: number }[] = [
  { frac: 0.11, side: 1, dist: 120, kind: 'broadcastSpire', scale: 1.05, radius: 22 },
  { frac: 0.34, side: -1, dist: 95, kind: 'helixTower', scale: 0.95, radius: 18 },
  { frac: 0.58, side: 1, dist: 110, kind: 'expoDome', scale: 0.92, radius: 32 },
  { frac: 0.78, side: -1, dist: 105, kind: 'megaGate', scale: 0.95, radius: 26 },
  { frac: 0.22, side: -1, dist: 88, kind: 'transitHub', scale: 0.9, radius: 24 },
];
/** Base footprint half-size per landmark kind at scale 1 (matches the flat placer's plot radii). */
export const LANDMARK_RADIUS: Record<LandmarkKind, number> = {
  broadcastSpire: 21,
  helixTower: 19,
  expoDome: 35,
  megaGate: 27.5,
  transitHub: 26.5,
};

/** Authored landmarks (C1b), placed before any guessed placement. */
function authoredLandmarks(ctx: Ctx, list: readonly AuthoredLandmark[]) {
  const { grid, plan } = ctx;
  for (const a of list) {
    const scale = a.scale ?? 1;
    const yaw = a.yaw ?? 0;
    const radius = LANDMARK_RADIUS[a.kind] * scale;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    if (!rectPoints(a.x, a.z, ax, az, radius, radius, (x, z) => !grid.has(x, z, ROAD | DECK | TAKEN | HALO))) {
      plan.warnings.push(`landmark ${a.kind} at (${a.x.toFixed(1)}, ${a.z.toFixed(1)}): footprint overlaps a road, deck or taken plot; skipped`);
      continue;
    }
    claim(grid, a.x, a.z, ax, az, radius, radius);
    plan.landmarks.push({ kind: a.kind, x: a.x, y0: a.y0 ?? 0, z: a.z, yaw, scale, radius, authored: true, footprint: { cx: a.x, cz: a.z, ax, az, hu: radius, hv: radius } });
  }
}

/** Guessed hero landmarks at fractions of the race route (only when none are authored). */
function guessedLandmarks(ctx: Ctx) {
  const { route, grid, roads, plan } = ctx;
  for (const sp of LANDMARK_SPECS) {
    const s = route.wrapS(route.startS + sp.frac * route.length);
    const i = routeIndexAtS(route, s);
    const tx = route.planTx[i];
    const tz = route.planTz[i];
    const rx = -tz;
    const rz = tx;
    const yaw = Math.atan2(tx, tz);
    for (const dTry of [sp.dist, sp.dist + 45, sp.dist + 95, sp.dist - 25]) {
      const lx = route.px[i] + rx * (sp.side * dTry);
      const lz = route.pz[i] + rz * (sp.side * dTry);
      if (roads.clearance(lx, lz, sp.radius + 15) < sp.radius + 14) continue;
      if (!rectPoints(lx, lz, tx, tz, sp.radius, sp.radius, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;
      claim(grid, lx, lz, tx, tz, sp.radius, sp.radius);
      plan.landmarks.push({ kind: sp.kind, x: lx, y0: 0, z: lz, yaw, scale: sp.scale, radius: sp.radius, authored: false, footprint: { cx: lx, cz: lz, ax: tx, az: tz, hu: sp.radius, hv: sp.radius } });
      break;
    }
  }
}

function skyline(ctx: Ctx) {
  const { rnd, grid, roads, plan } = ctx;
  const { minX, minZ, maxX, maxZ } = plan.bounds;
  const x0 = minX - 450;
  const z0 = minZ - 450;
  const x1 = maxX + 450;
  const z1 = maxZ + 450;
  const want = Math.round(240 * RENDER.cityDensity);
  const yaw0 = 0.3;
  let placed = 0;
  for (let tries = 0; tries < want * 6 && placed < want; tries++) {
    const x = x0 + rnd() * (x1 - x0);
    const z = z0 + rnd() * (z1 - z0);
    const w = 16 + rnd() * 26;
    const d = 16 + rnd() * 26;
    const yaw = yaw0 + (rnd() < 0.5 ? 0 : Math.PI / 2);
    const h = (30 + 120 * Math.pow(rnd(), 1.3)) * (RENDER.cityHeightMax / 55);
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    const need = 45 + Math.max(w, d) / 2;
    if (roads.clearance(x, z, need + 1) < need) continue;
    if (!rectPoints(x, z, ax, az, w / 2, d / 2, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;
    claim(grid, x, z, ax, az, w / 2, d / 2);
    plan.buildings.push({ kind: 'building', cx: x, cz: z, y0: 0, yaw, tx: ax, tz: az, nx: -az, nz: ax, w, d, h, row: 2, seed: 0, footprint: { cx: x, cz: z, ax, az, hu: w / 2, hv: d / 2 } });
    placed++;
  }
}

/** Corner chevrons on sharp ground-level bends of the race route. */
function chevrons(ctx: Ctx) {
  const { route, roads, plan } = ctx;
  for (let s = 0; s < route.length; s += 14) {
    const i = routeIndexAtS(route, s);
    const k = route.curvature[i];
    if (Math.abs(k) < 1 / 115) continue;
    const p = route.sampleAt(s, sec);
    const outside: 1 | -1 = k > 0 ? -1 : 1;
    const b = outside === 1 ? p.rightBarrier : p.leftBarrier;
    if (!b || p.position.y > GROUND_MAX_Y) continue;
    const tx = route.planTx[i];
    const tz = route.planTz[i];
    const nx = -tz * outside;
    const nz = tx * outside;
    const fx = p.position.x - tz * b.offset;
    const fz = p.position.z + tx * b.offset;
    const reach = b.thickness + 0.9;
    const cx = fx + nx * reach;
    const cz = fz + nz * reach;
    if (roads.clearance(cx, cz) < 0.4) continue;
    if (!roads.fits(cx, cz, p.position.y, CHEVRON_HEIGHT)) {
      plan.skippedUnderDeck++;
      continue;
    }
    const turnSign: 1 | -1 = k > 0 ? 1 : -1;
    plan.props.push({ kind: 'chevron', x: cx, y0: p.position.y, z: cz, yaw: Math.atan2(tx, tz), turnSign, hex: turnSign > 0 ? 0xff36c6 : 0x00e8ff });
  }
}

/** Palms, street trees, signals, shelters and guardrails along every ground-level barrier run. */
function streetscape(ctx: Ctx, runs: readonly BarrierRun[]) {
  const { roads, grid, plan } = ctx;
  const pal = BIOME_PALETTES[RENDER.cityBiome];
  runs.forEach((run, ri) => {
    if (run.points.length < 2) return;
    const walk = innerWalker(run);
    const limit = run.closed ? walk.total : walk.end + 1e-9;
    let slot = 0;
    for (let s = walk.start + (ri % 2 ? 12 : 4); s < limit; s += DISTRICTS.mixed.spacing) {
      const i = walk.atInside(s);
      const p = run.points[i];
      if (!run.closed && (walk.L[i] < walk.start || walk.L[i] > walk.end)) continue;
      if (p.y > GROUND_MAX_Y) continue;
      if (nearAvoid(ctx, p.x, p.z, 14)) continue;
      const dist = districtAt(ctx, p.x, p.z);
      const rules = originalRules(dist);
      const set = rules.setback(p.offset);
      if (set < 1.9) continue;
      const reach = p.thickness + Math.min(2.1, set * 0.55);
      const bx = p.x + p.nx * reach;
      const bz = p.z + p.nz * reach;
      if (roads.clearance(bx, bz) < 0.9 || grid.has(bx, bz, ROAD | TAKEN | POLE)) continue;
      const [tx, tz] = walk.tangent(i);
      const yaw = Math.atan2(tx, tz);
      const near = roads.nearest(p.x, p.z, 40);
      const curv = near ? near.curv : 0;
      if (dist === 'commercial' && shoppingAt(ctx, p.x, p.z)) {
        slot++;
        continue;
      }
      const h = hashUnit(bx, bz, slot + 19);
      const y0 = p.y;

      if (slot % 7 === 3 && Math.abs(curv) < 1 / 180) {
        const arm = Math.min(3.8, reach + 0.6);
        if (roads.fits(bx, bz, y0, SIGNAL_HEIGHT) && roads.fits(bx - p.nx * arm, bz - p.nz * arm, y0, SIGNAL_HEIGHT)) {
          plan.props.push({ kind: 'signal', x: bx, y0, z: bz, yaw, inX: -p.nx, inZ: -p.nz, arm });
          grid.mark(bx, bz, TAKEN, false);
        } else {
          plan.skippedUnderDeck++;
        }
      } else if (slot % 6 === 2 && set >= 3.2 && rules.furniture.includes('shelter')) {
        const free = rectPoints(bx, bz, tx, tz, 2.8, 0.9, (x, z) => !grid.has(x, z, ROAD | TAKEN) && roads.fits(x, z, y0, SHELTER_HEIGHT));
        if (free) {
          plan.props.push({ kind: 'shelter', x: bx, y0, z: bz, yaw, tx, tz });
          rectPoints(bx, bz, tx, tz, 2.8, 0.9, (x, z) => grid.mark(x, z, TAKEN, false));
        }
      } else if (dist !== 'industrial' || h < 0.25) {
        const palmChance = dist === 'waterfront' ? Math.max(0.82, pal.palmShare) : dist === 'downtown' ? pal.palmShare * 0.6 : pal.palmShare;
        const scale = 0.88 + h * 0.28;
        const prop: PlannedProp = { kind: h < palmChance ? 'palm' : 'tree', x: bx, y0, z: bz, yaw: yaw + h * 6.28, scale };
        if (roads.fits(bx, bz, y0, propHeight(prop))) {
          plan.props.push(prop);
          grid.mark(bx, bz, TAKEN, false);
        } else {
          plan.skippedUnderDeck++;
        }
      }

      if (rules.furniture.includes('guardrail') && slot % 4 === 0 && set >= 2.6 && Math.abs(curv) < 1 / 160) {
        const gx = p.x + p.nx * (p.thickness + 0.95);
        const gz = p.z + p.nz * (p.thickness + 0.95);
        if (roads.clearance(gx, gz) >= 0.55 && roads.fits(gx, gz, y0, GUARDRAIL_HEIGHT)) {
          plan.props.push({ kind: 'guardrail', x: gx, y0, z: gz, yaw, tx, tz, len: 6.0 });
        }
      }
      slot++;
    }
  });
}

/** Raised sidewalk strips beside ground-level barrier faces only (a raised deck has no sidewalk). */
function pavement(ctx: Ctx, runs: readonly BarrierRun[]) {
  for (const run of runs) {
    const pts = run.points;
    const n = pts.length;
    const ground = pts.map(p => p.y <= GROUND_MAX_Y);
    const allGround = ground.every(Boolean);
    const emit = (idx: number[]) => {
      if (idx.length < 2) return;
      const strip: PavementStrip = { inner: [], outer: [], v: [], w: [] };
      let along = 0;
      for (let k = 0; k < idx.length; k++) {
        const p = pts[idx[k]];
        if (k > 0) {
          const q = pts[idx[k - 1]];
          along += Math.hypot(p.x - q.x, p.z - q.z);
        }
        const district = rebuiltAt(ctx, p.x, p.z, 40);
        const setback = district === 'downtown' ? 8.5 : district === 'commercial' ? shops.setback()
          : originalRules(districtAt(ctx, p.x, p.z)).setback(p.offset);
        const out = p.thickness + setback;
        strip.inner.push(p.x, p.z);
        strip.outer.push(p.x + p.nx * out, p.z + p.nz * out);
        strip.v.push(along / 4);
        strip.w.push(out);
      }
      ctx.plan.pavement.push(strip);
    };
    if (run.closed && allGround) {
      emit([...Array.from({ length: n }, (_, i) => i), 0]);
      continue;
    }
    let cur: number[] = [];
    for (let i = 0; i < n; i++) {
      if (ground[i]) cur.push(i);
      else {
        emit(cur);
        cur = [];
      }
    }
    emit(cur);
  }
}

/**
 * Plans the whole city around a NetworkRoute. Deterministic for a fixed seed; reads only route outputs.
 * Order: rasterise roads → reserve hook → authored landmarks/overheads/tunnels → gantries → guessed
 * overheads/tunnel → lamps → street rows → guessed landmarks → skyline → streetscape → pavement.
 */
export function planNetworkCity(route: NetworkRoute, options: NetworkCityPlanOptions = {}): NetworkCityPlan {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  const grow = (x: number, z: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  };
  for (const e of route.compiledEdges) for (let i = 0; i < e.sampleCount; i++) grow(e.px[i], e.pz[i]);
  for (const j of route.junctions) {
    for (const v of j.boundary) grow(v.x, v.z);
    for (const a of j.blockedArms) {
      const dl = Math.hypot(a.dirXZ[0], a.dirXZ[1]) || 1;
      grow(a.origin[0] + (a.dirXZ[0] / dl) * a.visualLength, a.origin[2] + (a.dirXZ[1] / dl) * a.visualLength);
    }
  }
  const margin = 520;
  const grid = new Occupancy(minX - margin, minZ - margin, maxX + margin, maxZ + margin);
  const roads = new RoadLookup(grid);
  const plan: NetworkCityPlan = {
    bounds: { minX, minZ, maxX, maxZ },
    grid,
    roads,
    buildings: [],
    poles: [],
    landmarks: [],
    lamps: [],
    props: [],
    gantries: [],
    overheads: [],
    tunnels: [],
    pavement: [],
    stubs: [],
    piers: [],
    walkRuns: [],
    skippedUnderDeck: 0,
    warnings: [],
  };
  const edgeRouteS = new Map<string, { startS: number; length: number; direction: 1 | -1 }>();
  for (const o of route.occurrences) if (!edgeRouteS.has(o.edgeId)) edgeRouteS.set(o.edgeId, { startS: o.startS, length: o.length, direction: o.direction });
  const ctx: Ctx = { shoppingBackRows: new Set(), route, rnd: seededRandom(options.seed ?? RENDER.citySeed), grid, roads, plan, avoid: [], edgeRouteS };

  // 1. Occupancy: every edge ribbon, junction patch, barrier band, blocked stub and pier.
  rasterEdges(ctx);
  rasterJunctions(ctx);
  rasterRuns(ctx, route.barriers);
  const stubRuns = rasterStubs(ctx);
  rasterPiers(ctx);
  const runs = [...route.barriers, ...stubRuns];
  plan.walkRuns = runs;
  options.reserve?.(grid, roads);

  // 2. Authored data first.
  const detail = RENDER.buildingDetail >= 1;
  const authoredLm = route.definition.landmarks ?? [];
  const authoredOh = route.definition.overheads ?? [];
  if (detail && RENDER.landmarks && authoredLm.length) authoredLandmarks(ctx, authoredLm);
  if (detail && authoredOh.length) authoredOverheads(ctx, authoredOh);
  const hasAuthoredTunnels = detail && RENDER.tunnels ? authoredTunnels(ctx) : route.compiledEdges.some(e => e.definition.tunnels?.length);

  // 3. Start gantry, sign gantries, guessed infrastructure.
  const startFrame = route.sampleAt(route.startS, sec);
  ctx.avoid.push({ x: startFrame.position.x, z: startFrame.position.z, r: Math.max(startFrame.leftWidth, startFrame.rightWidth) + 4 });
  const archS = [route.wrapS(route.startS)];
  const gantryS = gantries(ctx, archS);
  const infraS = authoredOh.length ? [] : guessedOverheads(ctx, [...archS, ...gantryS]);
  if (!hasAuthoredTunnels) {
    const ts = guessedTunnel(ctx, [...archS, ...gantryS, ...infraS]);
    if (ts >= 0) infraS.push(ts);
  }
  lamps(ctx, runs);

  // 4. Buildings, landmarks, skyline.
  // Preserve both the occupancy decisions and the random stream of every other district.
  const passes = {
    commercial: {
      replace: akibaPlot,
      fill() {
        shopCorners(ctx);
        for (const edge of route.compiledEdges) {
          if (isShoppingStreet(edge.id, edge.definition.district)) shoppingStreet(ctx, edge, options.seed ?? RENDER.citySeed);
        }
        assignBusinesses(plan.buildings);
      },
    },
    downtown: { replace: boulevardPlot, fill: () => boulevard(ctx) },
  };
  const districts = (Object.keys(REBUILT_EDGES) as (keyof typeof REBUILT_EDGES)[]).filter(d =>
    RENDER.cityDistricts && route.compiledEdges.some(e => rebuiltDistrict(e.id) === d));
  const reserved = districts.length ? grid.bits.slice() : null;
  const layers = Math.round(RENDER.cityLayers);
  for (const run of runs) streetRow(ctx, run, 0);
  if (layers >= 2) for (const run of runs) streetRow(ctx, run, 1);
  if (layers >= 2 && detail && RENDER.landmarks && !authoredLm.length) guessedLandmarks(ctx);
  if (layers >= 3) skyline(ctx);

  function dressStreets() {
    if (RENDER.streetscape && detail) {
      chevrons(ctx);
      streetscape(ctx, runs);
    }
  }
  if (reserved) {
    plan.originalPlots = plan.buildings;
    // Each pass sees all earlier districts at their original placement time.
    // Restore infrastructure, then re-claim surviving plots before filling vacancies.
    for (const district of districts) {
      // The legacy street slot counter spans districts. Finish it on the D1 grid.
      if (district === 'downtown') dressStreets();
      grid.bits.set(reserved);
      const { replace, fill } = passes[district];
      plan.buildings = plan.buildings.flatMap(b => replace(ctx, b));
      for (const { footprint: f } of [...plan.buildings, ...plan.landmarks]) {
        claim(grid, f.cx, f.cz, f.ax, f.az, f.hu, f.hv);
      }
      fill();
    }
  }

  if (!districts.includes('downtown')) dressStreets();
  pavement(ctx, runs);
  return plan;
}

// Re-exported for tests and C1a-5 hooks.
export { CELL, CLEAR, DECK, ROAD, TAKEN };
export type { CompiledJunction };
