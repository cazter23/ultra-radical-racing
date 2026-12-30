import { type Business, type ShopType, type Furniture } from './districts';
import { RENDER } from './renderConfig';
import { CLEAR, DECK, Occupancy, ROAD, STEP, TAKEN, rectPoints } from './cityGrid';
import { type BarrierPoint, type BarrierRun, type BlockedSideStreet, type DistrictPasses, type StationArea, type DocksArea, type WaterfrontArea, type TunnelTheme } from '../track/route';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { BuildingArchetype, DistrictKind } from './buildingPrefabs';
import type { BuildingStyle } from './buildingMaterials';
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
export const TUNNEL_APEX = 9.4;

export const LAMP_COOL = 0x8ceeff;
export const LAMP_WARM = 0xffb454;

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
  archetype?: BuildingArchetype;
  style?: BuildingStyle;
  tower?: 'office' | 'hotel';
  plainRoof?: boolean;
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
  customShell?: boolean;
  customLights?: boolean;
  archHeadroom?: number;
  tunnelTheme?: TunnelTheme;
  accentA?: number;
  accentB?: number;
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

export interface RoofKit {
  x: number; z: number; y: number; yaw: number; w: number; d: number;
  wing?: boolean;
  brand?: string;
}

export interface PlannedPortal {
  frame: PlanFrame;
  end: -1 | 1;
  lanes: number[];
  name: string;
}

export interface NetworkCityPlan {
  station?: StationArea;
  offices?: PlannedBuilding[];
  roofs?: RoofKit[];
  portals?: PlannedPortal[];
  boulevard?: boolean;
  docks?: DocksArea;
  promenade?: WaterfrontArea;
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
export class RunWalker {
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

export function innerWalker(run: BarrierRun) {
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

export interface Ctx {
  shoppingBackRows: Set<PlannedBuilding>;
  route: NetworkRoute;
  readonly passes: ReadonlyMap<string, DistrictPasses>;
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
export const BUILD_MASK = ROAD | CLEAR | TAKEN | DECK | HALO;

/** Marks a footprint TAKEN and its one-cell ring HALO. */
export function claim(grid: Occupancy, cx: number, cz: number, ax: number, az: number, hu: number, hv: number) {
  rectPoints(cx, cz, ax, az, hu, hv, (x, z) => grid.mark(x, z, HALO, true));
  rectPoints(cx, cz, ax, az, hu, hv, (x, z) => grid.mark(x, z, TAKEN));
}

export function edgeThickness(route: NetworkRoute, e: CompiledEdge, side: 1 | -1) {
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
export function rasterEdges(ctx: Ctx) {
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
export function rasterJunctions(ctx: Ctx) {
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
export function rasterRuns(ctx: Ctx, runs: readonly BarrierRun[]) {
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
export function rasterStubs(ctx: Ctx): BarrierRun[] {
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

export function rasterPiers(ctx: Ctx) {
  const { route, grid, plan } = ctx;
  for (const e of route.compiledEdges) {
    for (const p of e.definition.piers ?? []) {
      const r = p.radius ?? 1;
      plan.piers.push({ x: p.x, z: p.z, radius: r });
      rectPoints(p.x, p.z, 1, 0, r * 1.5 + 0.5, r * 1.5 + 0.5, (x, z) => grid.mark(x, z, TAKEN, true));
    }
  }
}

export function districtAt(ctx: Ctx, x: number, z: number, s = ctx.roads.nearest(x, z, 80)): DistrictKind {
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
