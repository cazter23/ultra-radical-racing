// Reusable Node-safe ground continuity planning, cutout exclusion, and 3D landform builders
// shared across all eight playable circuits (C1–C8) and future circuits.
// Zero DOM/canvas usage — safe in Vitest/Node and browser builds.
import * as THREE from 'three';
import type { CompiledEdge, NetworkRoute } from '../track/NetworkRoute';
import type { CityDecorator, XZ } from '../track/route';
import { edgeFrame } from './cityPlanning';

export type GroundContinuityDecorator = CityDecorator;
export type GroundBiomeTheme =
  | 'sakuragi'
  | 'kurogane'
  | 'kazan'
  | 'arashi'
  | 'yotsuba'
  | 'minato'
  | 'tatsumi'
  | 'shinkai';

/** Flagstone pavement pattern: staggered rows of tinted stone blocks and optional horizontal joints. */
export interface GroundFlagstonePattern {
  readonly kind: 'flagstone';
  readonly rows: number;
  readonly colsEven: number;
  readonly colsOdd: number;
  readonly stagger: number;
  readonly tintRange: number;
  readonly accentChance: number;
  readonly rgbScale?: readonly [number, number, number];
  readonly jointAlpha?: number;
  readonly jointWidth?: number;
}

/** Concrete/slab pavement pattern: weathered patches plus a cross-grid of expansion joints. */
export interface GroundSlabPattern {
  readonly kind: 'slab';
  readonly patches: number;
  readonly darkPatch: string;
  readonly accentAlpha: number;
  readonly jointLines: readonly number[];
  readonly jointAlpha: number;
  readonly jointWidth: number;
  /** Patch rect size ranges `[widthBase, widthSpan, heightBase, heightSpan]` in canvas pixels. */
  readonly patchSize?: readonly [number, number, number, number];
}

export type GroundPavementPattern = GroundFlagstonePattern | GroundSlabPattern;

export function isGroundContinuityCircuit(
  decorator?: CityDecorator,
): decorator is GroundContinuityDecorator {
  return decorator !== undefined && Object.hasOwn(GROUND_BIOME_SPECS, decorator);
}

export interface GroundBiomeSpec {
  readonly theme: GroundBiomeTheme;
  readonly tileMeters: number;
  readonly baseHex: number;
  readonly patchAHex: number;
  readonly patchBHex: number;
  readonly accentHex: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly pavementBaseHex: number;
  readonly pavementAccentHex: number;
  readonly pavementJointHex: number;
  readonly pavementRoughness: number;
  readonly groundSeed: number;
  readonly grainCount: number;
  readonly grainColors: readonly [string, string, string];
  readonly grainCutoffs?: readonly [number, number];
  /** Grain rect size ranges `[widthBase, widthSpan, heightBase, heightSpan]` in canvas pixels. */
  readonly grainSize?: readonly [number, number, number, number];
  readonly groundStreak?: 'kazan' | 'sakuragi';
  readonly pavementSeed: number;
  readonly pavementPattern: GroundPavementPattern;
  readonly pavementGrainDark?: boolean;
  readonly pavementMetalness?: number;
  readonly bumpStrength?: number;
  readonly nightFillRgb: readonly [number, number, number];
}

export const GROUND_BIOME_SPECS: Partial<Record<CityDecorator, GroundBiomeSpec>> = {
  'sakuragi-canal': {
    theme: 'sakuragi',
    tileMeters: 32,
    baseHex: 0x9a8d77,       // warm old-town compacted stone & weathered ochre earth
    patchAHex: 0x837562,     // shaded cobbled lane earth & damp stone dust
    patchBHex: 0xb0a28a,     // sunlit limestone courtyard & raked gravel
    accentHex: 0x6d6458,     // narrow old-town stone joints & eaves shadow
    roughness: 0.93,
    metalness: 0.02,
    pavementBaseHex: 0xc2b69f,    // worn warm old-town stone paving
    pavementAccentHex: 0xa89b84,  // aged granite flagstone variation
    pavementJointHex: 0x6f685a,   // narrow cobbled stone joints
    pavementRoughness: 0.88,
    groundSeed: 707,
    grainCount: 4800,
    grainColors: ['rgba(176,162,138,0.24)', 'rgba(124,112,94,0.24)', 'rgba(98,88,74,0.22)'],
    grainCutoffs: [0.44, 0.78],
    grainSize: [2.2, 4.2, 1.8, 3.0],
    groundStreak: 'sakuragi',
    pavementSeed: 771,
    pavementPattern: {
      kind: 'flagstone', rows: 8, colsEven: 4, colsOdd: 5, stagger: 0.45,
      tintRange: 26, accentChance: 0.35, rgbScale: [1, 0.95, 0.85],
      jointAlpha: 0.52, jointWidth: 2,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'kurogane-ridge': {
    theme: 'kurogane',
    tileMeters: 32,
    baseHex: 0x3b4837,       // damp mossy coastal soil
    patchAHex: 0x4b4135,     // cedar needle duff & leaf litter
    patchBHex: 0x525b63,     // weathered coastal grey basalt gravel
    accentHex: 0x2d3b2d,     // deep cedar understory moss
    roughness: 0.95,
    metalness: 0.02,
    pavementBaseHex: 0x8f969e,    // coastal granite promenade stone
    pavementAccentHex: 0x767f88,  // sea-weathered basalt kerb tone
    pavementJointHex: 0x4f5862,   // stone masonry joints
    pavementRoughness: 0.85,
    groundSeed: 202,
    grainCount: 5200,
    grainColors: ['rgba(72,92,64,0.28)', 'rgba(92,80,64,0.26)', 'rgba(116,124,132,0.24)'],
    grainCutoffs: [0.4, 0.75],
    grainSize: [1.8, 3.5, 1.8, 3.0],
    pavementSeed: 221,
    pavementPattern: {
      kind: 'flagstone', rows: 4, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 22, accentChance: 0.4, rgbScale: [1, 1, 1],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.08, 0.13, 0.18],
  },
  'kazan-steelworks': {
    theme: 'kazan',
    tileMeters: 32,
    baseHex: 0x3a3c42,       // compacted charcoal industrial earth
    patchAHex: 0x5c4338,     // rusty iron-ore mineral dust & slag fines
    patchBHex: 0x4d515a,     // crushed basalt haul gravel
    accentHex: 0x2c2e33,     // coal-soot & heavy haul track stain
    roughness: 0.93,
    metalness: 0.04,
    pavementBaseHex: 0x5b5d62,    // stained industrial concrete working apron
    pavementAccentHex: 0x4d4642,  // rust/soot edge wear
    pavementJointHex: 0x34363b,   // worn heavy concrete control joints
    pavementRoughness: 0.88,
    groundSeed: 808,
    grainCount: 5400,
    grainColors: ['rgba(42,44,50,0.34)', 'rgba(116,78,60,0.26)', 'rgba(96,102,112,0.26)'],
    grainCutoffs: [0.45, 0.78],
    grainSize: [1.6, 3.2, 1.6, 3.2],
    groundStreak: 'kazan',
    pavementSeed: 881,
    pavementPattern: {
      kind: 'slab', patches: 16, darkPatch: 'rgba(34,36,42,0.28)', accentAlpha: 0.34,
      jointLines: [128], jointAlpha: 0.55, jointWidth: 2.5,
      patchSize: [28, 80, 22, 64],
    },
    pavementGrainDark: true,
    pavementMetalness: 0.06,
    bumpStrength: 0.24,
    nightFillRgb: [0.14, 0.10, 0.10],
  },
  'arashi-dam': {
    theme: 'arashi',
    tileMeters: 32,
    baseHex: 0x4b5159,       // alpine granite scree & crushed mountain slate
    patchAHex: 0x3b493c,     // damp mossy gorge loam & alpine understory
    patchBHex: 0x626872,     // weathered granite gravel & river talus
    accentHex: 0x3a3731,     // wet dark slate & pine needle duff
    roughness: 0.94,
    metalness: 0.03,
    pavementBaseHex: 0x7b828b,    // weathered hydroelectric concrete hardstanding
    pavementAccentHex: 0x626973,  // mineral-stained concrete apron
    pavementJointHex: 0x434952,   // heavy dam concrete expansion joints
    pavementRoughness: 0.87,
    groundSeed: 404,
    grainCount: 5400,
    grainColors: ['rgba(118,126,138,0.28)', 'rgba(62,82,66,0.26)', 'rgba(58,54,48,0.26)'],
    grainCutoffs: [0.44, 0.76],
    grainSize: [1.8, 3.8, 1.6, 3.2],
    pavementSeed: 441,
    pavementPattern: {
      kind: 'slab', patches: 14, darkPatch: 'rgba(66,76,84,0.22)', accentAlpha: 0.30,
      jointLines: [64, 128, 192], jointAlpha: 0.50, jointWidth: 2.2,
      patchSize: [26, 72, 24, 68],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.24,
    nightFillRgb: [0.10, 0.13, 0.18],
  },
  'yotsuba-metro': {
    theme: 'yotsuba',
    tileMeters: 32,
    baseHex: 0x766e64,       // warm compacted urban stone & rail-side service paving
    patchAHex: 0x56524d,     // crushed grey-brown railway ballast & asphalt service lanes
    patchBHex: 0x998d7c,     // sunlit warm civic limestone plaza flagstones
    accentHex: 0x47433e,     // dark weathered alley stone & sleeper shadow
    roughness: 0.90,
    metalness: 0.03,
    pavementBaseHex: 0xb9aa92,    // warm cream-limestone civic sidewalk slabs
    pavementAccentHex: 0x9c8e78,  // aged terracotta-flecked granite paver variation
    pavementJointHex: 0x5d564c,   // crisp urban flagstone joints
    pavementRoughness: 0.85,
    groundSeed: 505,
    grainCount: 5400,
    grainColors: ['rgba(164,150,130,0.24)', 'rgba(92,86,78,0.26)', 'rgba(68,64,60,0.26)'],
    grainCutoffs: [0.42, 0.76],
    grainSize: [2.0, 3.8, 1.6, 3.0],
    pavementSeed: 551,
    pavementPattern: {
      kind: 'flagstone', rows: 6, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 20, accentChance: 0.38, rgbScale: [1, 0.94, 0.86],
      jointAlpha: 0.45, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'minato-interchange': {
    theme: 'minato',
    tileMeters: 32,
    baseHex: 0x868d94,       // sun-bleached weathered marine terminal concrete & harbour fill
    patchAHex: 0x676f77,     // oil & container-tyre worn port hardstanding
    patchBHex: 0xa2a9b0,     // chalky salt-weathered quay concrete apron
    accentHex: 0x545b63,     // damp drainage channel & rail-ballast seam
    roughness: 0.90,
    metalness: 0.04,
    pavementBaseHex: 0xb7bec5,    // crisp sunlit marine concrete kerb & deck slab
    pavementAccentHex: 0x9ca4ac,  // salt-scoured harbour concrete variation
    pavementJointHex: 0x626a72,   // heavy terminal expansion joints
    pavementRoughness: 0.86,
    groundSeed: 303,
    grainCount: 5400,
    grainColors: ['rgba(176,184,192,0.26)', 'rgba(98,106,116,0.26)', 'rgba(72,78,86,0.26)'],
    grainCutoffs: [0.44, 0.78],
    grainSize: [1.8, 3.6, 1.6, 3.2],
    pavementSeed: 331,
    pavementPattern: {
      kind: 'slab', patches: 14, darkPatch: 'rgba(92,102,112,0.20)', accentAlpha: 0.28,
      jointLines: [64, 128, 192], jointAlpha: 0.46, jointWidth: 2.0,
      patchSize: [28, 76, 24, 64],
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'tatsumi-wangan': {
    theme: 'tatsumi',
    tileMeters: 32,
    baseHex: 0x7b7f7c,       // reclaimed Tokyo Bay coastal gravel & salt-weathered stone fill
    patchAHex: 0x616766,     // compacted landfill earth & coastal basalt grit
    patchBHex: 0x9b998f,     // sun-bleached shell-gravel & weathered seawall sand
    accentHex: 0x4b5848,     // salt-tolerant coastal scrub loam & dry grass soil
    roughness: 0.92,
    metalness: 0.03,
    pavementBaseHex: 0xb4b1a7,    // warm weathered bayfront seawall limestone & PA deck slab
    pavementAccentHex: 0x96958c,  // salt-washed concrete apron variation
    pavementJointHex: 0x5b5f64,   // crisp expressway & seawall expansion joints
    pavementRoughness: 0.86,
    groundSeed: 606,
    grainCount: 5400,
    grainColors: ['rgba(166,164,152,0.26)', 'rgba(96,102,100,0.26)', 'rgba(76,92,72,0.24)'],
    grainCutoffs: [0.44, 0.76],
    grainSize: [1.9, 3.8, 1.6, 3.2],
    pavementSeed: 661,
    pavementPattern: {
      kind: 'flagstone', rows: 4, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 20, accentChance: 0.36, rgbScale: [1, 1, 1],
      jointAlpha: 0.44, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
  'shinkai-bay': {
    theme: 'shinkai',
    tileMeters: 32,
    baseHex: 0x434b57,       // damp dark metropolitan asphalt & slate service yards
    patchAHex: 0x313945,     // rain-darkened side-alley tarmac & shadow pockets
    patchBHex: 0x596270,     // dressed urban granite courtyard & pier deck stone
    accentHex: 0x262d38,     // recessed storm-drain, rail-ballast & wet tyre tracks
    roughness: 0.82,
    metalness: 0.05,
    pavementBaseHex: 0x868f9c,    // dressed metropolitan granite sidewalk flagstones
    pavementAccentHex: 0x6c7584,  // damp slate flagstone variation
    pavementJointHex: 0x424a58,   // crisp urban granite paver joints
    pavementRoughness: 0.78,
    groundSeed: 101,
    grainCount: 5400,
    grainColors: ['rgba(104,114,128,0.24)', 'rgba(54,62,74,0.28)', 'rgba(34,40,52,0.28)'],
    grainCutoffs: [0.42, 0.76],
    grainSize: [1.8, 3.6, 1.6, 3.2],
    pavementSeed: 111,
    pavementPattern: {
      kind: 'flagstone', rows: 8, colsEven: 4, colsOdd: 4, stagger: 0.5,
      tintRange: 18, accentChance: 0.38, rgbScale: [1, 1, 1.08],
      jointAlpha: 0.52, jointWidth: 1.8,
    },
    pavementMetalness: 0.03,
    bumpStrength: 0.20,
    nightFillRgb: [0.09, 0.11, 0.14],
  },
};

export function groundBiomeSpecFor(decorator?: CityDecorator): GroundBiomeSpec | null {
  if (!isGroundContinuityCircuit(decorator)) return null;
  return GROUND_BIOME_SPECS[decorator] ?? null;
}

export interface Pt3 {
  x: number;
  y: number;
  z: number;
}

/** Deterministic spatial hash in [0, 1) — never touches shared race/city RNG streams. */
export function groundHash(a: number, b: number, salt = 0): number {
  let n = Math.imul(Math.round(a * 13), 374761393)
    + Math.imul(Math.round(b * 13), 668265263)
    + Math.imul(Math.round(salt), 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Ray-casting 2D point-in-polygon test in XZ coordinates. */
export function pointInPolygon2D(poly: readonly XZ[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function orient2D(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

function segmentsIntersect2D(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): boolean {
  const d1 = orient2D(cx, cz, dx, dz, ax, az);
  const d2 = orient2D(cx, cz, dx, dz, bx, bz);
  const d3 = orient2D(ax, az, bx, bz, cx, cz);
  const d4 = orient2D(ax, az, bx, bz, dx, dz);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Robust 2D triangle-vs-polygon overlap check in XZ.
 * Rejects triangles with any vertex, edge midpoint, or centroid inside `poly`, AND any triangle
 * whose edge crosses an edge of `poly` (catching protruding triangles spanning across a canal or pit).
 */
export function triangleIntersectsPolygon2D(
  ax: number, az: number,
  bx: number, bz: number,
  cx: number, cz: number,
  poly: readonly XZ[],
): boolean {
  if (poly.length < 3) return false;
  // Fast AABB reject
  let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [px, pz] = poly[i];
    if (px < pMinX) pMinX = px;
    if (px > pMaxX) pMaxX = px;
    if (pz < pMinZ) pMinZ = pz;
    if (pz > pMaxZ) pMaxZ = pz;
  }
  const tMinX = Math.min(ax, bx, cx);
  const tMaxX = Math.max(ax, bx, cx);
  const tMinZ = Math.min(az, bz, cz);
  const tMaxZ = Math.max(az, bz, cz);
  if (tMaxX < pMinX || tMinX > pMaxX || tMaxZ < pMinZ || tMinZ > pMaxZ) return false;

  // Vertices, centroid & edge midpoints
  if (
    pointInPolygon2D(poly, ax, az) ||
    pointInPolygon2D(poly, bx, bz) ||
    pointInPolygon2D(poly, cx, cz) ||
    pointInPolygon2D(poly, (ax + bx + cx) / 3, (az + bz + cz) / 3) ||
    pointInPolygon2D(poly, (ax + bx) * 0.5, (az + bz) * 0.5) ||
    pointInPolygon2D(poly, (bx + cx) * 0.5, (bz + cz) * 0.5) ||
    pointInPolygon2D(poly, (cx + ax) * 0.5, (cz + az) * 0.5)
  ) {
    return true;
  }

  // Segment-segment crossings (catches triangles straddling across narrow cuttings/canals)
  const triEdges: readonly [number, number, number, number][] = [
    [ax, az, bx, bz],
    [bx, bz, cx, cz],
    [cx, cz, ax, az],
  ];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [px0, pz0] = poly[j];
    const [px1, pz1] = poly[i];
    for (const [ex0, ez0, ex1, ez1] of triEdges) {
      if (segmentsIntersect2D(ex0, ez0, ex1, ez1, px0, pz0, px1, pz1)) return true;
    }
  }
  return false;
}

/** Collects all water and ground-cutout exclusion polygons declared by a NetworkRoute plus extras. */
export function collectRouteExclusions(route: NetworkRoute, extra: readonly (readonly XZ[])[] = []): XZ[][] {
  const out: XZ[][] = [];
  if (route.definition.waterfront?.water && route.definition.waterfront.water.length >= 3) {
    out.push([...route.definition.waterfront.water]);
  }
  for (const poly of route.definition.groundCutouts ?? []) {
    if (poly.length >= 3) out.push([...poly]);
  }
  for (const poly of extra) {
    if (poly.length >= 3) out.push([...poly]);
  }
  return out;
}

const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

export interface SurfacePatchOptions {
  /** Soft outer feather width sloping gently down into base ground (for dirt/grass/gravel). */
  featherWidth?: number;
  /** Skirt bottom Y (defaults to -0.22 m, cleanly below the -0.15 m base floor). */
  skirtY?: number;
  skirtColorHex?: number;
  /** Hard perimeter edging width & height (for stone paving, yards, aprons). */
  curbWidth?: number;
  curbHeight?: number;
  curbColorHex?: number;
  /** Color jitter magnitude (0..0.15). */
  jitter?: number;
  /** Whether to reject triangles intersecting exclusion polygons (default true). */
  checkExclusions?: boolean;
  /** Optional guard rejecting any triangle whose vertex fails a road/clearance check. */
  isPointClear?: (x: number, y: number, z: number) => boolean;
}

export interface BankRibbonOptions {
  baseColor: number;
  slopeColor: number;
  capColor: number;
  flipWinding?: boolean;
  capEnds?: boolean;
  capBaseY?: number;
  jitter?: number;
  checkExclusions?: boolean;
}

export interface LandformMoundOptions {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  height: number;
  baseY: number;
  yaw?: number;
  segs?: number;
  baseColor: number;
  midColor: number;
  topColor: number;
  seed: number;
  /** Optional clamp returning true when `(x, z)` is safe (clear of roads/water). */
  isClear?: (x: number, z: number) => boolean;
  checkExclusions?: boolean;
}

export interface VergeRibbonOptions {
  fromU: number;
  toU: number;
  side: -1 | 1;
  innerPad?: number;
  width: number;
  step?: number;
  yOffset?: number;
  outerDrop?: number;
  innerColor: number;
  outerColor: number;
  /** Optional road-level filter (defaults to skipping decks higher than `maxRoadY`). */
  maxRoadY?: number;
  minRoadY?: number;
  checkExclusions?: boolean;
  /** Optional guard rejecting vertex pairs that get too close to another road. */
  isPointClear?: (x: number, y: number, z: number) => boolean;
}

/**
 * Reusable batched 3D terrain & district surface builder.
 * Accumulates flat-shaded vertex-colored triangles into one `BufferGeometry`, enforcing
 * cutout/water polygon exclusion on every emitted triangle and zero per-frame allocations.
 */
export class GroundMeshBuilder {
  readonly pos: number[] = [];
  readonly norm: number[] = [];
  readonly col: number[] = [];
  private exclusions: readonly (readonly XZ[])[];

  constructor(exclusions: readonly (readonly XZ[])[] = []) {
    this.exclusions = exclusions;
  }

  private isExcluded(a: Pt3, b: Pt3, c: Pt3): boolean {
    for (let i = 0; i < this.exclusions.length; i++) {
      if (triangleIntersectsPolygon2D(a.x, a.z, b.x, b.z, c.x, c.z, this.exclusions[i])) {
        return true;
      }
    }
    return false;
  }

  addTriangle(
    a: Pt3,
    b: Pt3,
    c: Pt3,
    colorHex: number,
    jitter = 0.06,
    checkExclusions = true,
    forceUp = false,
  ): boolean {
    if (checkExclusions && this.isExcluded(a, b, c)) return false;
    _ab.set(b.x - a.x, b.y - a.y, b.z - a.z);
    _ac.set(c.x - a.x, c.y - a.y, c.z - a.z);
    _n.crossVectors(_ab, _ac);
    const len = _n.length();
    if (len < 1e-5) return false;
    _n.divideScalar(len);
    let pa = a, pb = b, pc = c;
    if (forceUp && _n.y < 0) {
      pb = c;
      pc = b;
      _n.negate();
    }
    const cx = (pa.x + pb.x + pc.x) / 3;
    const cy = (pa.y + pb.y + pc.y) / 3;
    const cz = (pa.z + pb.z + pc.z) / 3;
    const h = groundHash(cx * 0.25, cz * 0.25, cy * 1.7);
    _c.setHex(colorHex).multiplyScalar(1 + (h - 0.5) * 2 * jitter);

    this.pos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
    this.norm.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
    this.col.push(_c.r, _c.g, _c.b, _c.r, _c.g, _c.b, _c.r, _c.g, _c.b);
    return true;
  }

  /** Emits an upward-facing irregular bounded ground patch with either soft feathered or hard curbed edges. */
  addSurfacePolygon(poly: readonly XZ[], y: number, colorHex: number, opts: SurfacePatchOptions = {}): void {
    if (poly.length < 3) return;
    const checkExcl = opts.checkExclusions ?? true;
    const jitter = opts.jitter ?? 0.05;
    const okTri = (a: Pt3, b: Pt3, c: Pt3) =>
      !opts.isPointClear || (opts.isPointClear(a.x, a.y, a.z) && opts.isPointClear(b.x, b.y, b.z) && opts.isPointClear(c.x, c.y, c.z));
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const sg = new THREE.ShapeGeometry(shape);
    const p = sg.attributes.position;
    const gi = sg.index;
    if (gi) {
      for (let k = 0; k < gi.count; k += 3) {
        const ia = gi.getX(k), ib = gi.getX(k + 1), ic = gi.getX(k + 2);
        const a: Pt3 = { x: p.getX(ia), y, z: -p.getY(ia) };
        const b: Pt3 = { x: p.getX(ib), y, z: -p.getY(ib) };
        const c: Pt3 = { x: p.getX(ic), y, z: -p.getY(ic) };
        if (okTri(a, b, c)) this.addTriangle(a, b, c, colorHex, jitter, checkExcl, true);
      }
    }
    sg.dispose();

    // Compute centroid to orient outward edge offsets cleanly
    let cx = 0, cz = 0;
    for (const [x, z] of poly) { cx += x; cz += z; }
    cx /= poly.length;
    cz /= poly.length;

    const skirtY = opts.skirtY ?? -0.22;
    const featherW = opts.featherWidth ?? 0;
    const curbW = opts.curbWidth ?? 0;

    if (featherW > 0.05) {
      const skirtCol = opts.skirtColorHex ?? colorHex;
      for (let i = 0; i < poly.length; i++) {
        const [x0, z0] = poly[i];
        const [x1, z1] = poly[(i + 1) % poly.length];
        const ex = x1 - x0, ez = z1 - z0;
        const len = Math.hypot(ex, ez);
        if (len < 1e-4) continue;
        let nx = -ez / len, nz = ex / len;
        if (((x0 + x1) * 0.5 - cx) * nx + ((z0 + z1) * 0.5 - cz) * nz < 0) {
          nx = -nx; nz = -nz;
        }
        const a: Pt3 = { x: x0, y, z: z0 };
        const b: Pt3 = { x: x1, y, z: z1 };
        const c: Pt3 = { x: x1 + nx * featherW, y: skirtY, z: z1 + nz * featherW };
        const d: Pt3 = { x: x0 + nx * featherW, y: skirtY, z: z0 + nz * featherW };
        if (okTri(a, b, c)) this.addTriangle(a, b, c, skirtCol, jitter, checkExcl, true);
        if (okTri(a, c, d)) this.addTriangle(a, c, d, skirtCol, jitter, checkExcl, true);
      }
    } else if (curbW > 0.05) {
      const curbH = opts.curbHeight ?? 0.14;
      const curbCol = opts.curbColorHex ?? colorHex;
      const topY = y + curbH;
      for (let i = 0; i < poly.length; i++) {
        const [x0, z0] = poly[i];
        const [x1, z1] = poly[(i + 1) % poly.length];
        const ex = x1 - x0, ez = z1 - z0;
        const len = Math.hypot(ex, ez);
        if (len < 1e-4) continue;
        let nx = -ez / len, nz = ex / len;
        if (((x0 + x1) * 0.5 - cx) * nx + ((z0 + z1) * 0.5 - cz) * nz < 0) {
          nx = -nx; nz = -nz;
        }
        const i0: Pt3 = { x: x0, y: topY, z: z0 };
        const i1: Pt3 = { x: x1, y: topY, z: z1 };
        const o1: Pt3 = { x: x1 + nx * curbW, y: topY, z: z1 + nz * curbW };
        const o0: Pt3 = { x: x0 + nx * curbW, y: topY, z: z0 + nz * curbW };
        const b1: Pt3 = { x: o1.x, y: skirtY, z: o1.z };
        const b0: Pt3 = { x: o0.x, y: skirtY, z: o0.z };
        // Top of stone/concrete edging
        if (okTri(i0, i1, o1)) this.addTriangle(i0, i1, o1, curbCol, jitter * 0.7, checkExcl, true);
        if (okTri(i0, o1, o0)) this.addTriangle(i0, o1, o0, curbCol, jitter * 0.7, checkExcl, true);
        // Outer drop skirt down below floor
        if (okTri(o0, o1, b1)) this.addTriangle(o0, o1, b1, curbCol, jitter, checkExcl, false);
        if (okTri(o0, b1, b0)) this.addTriangle(o0, b1, b0, curbCol, jitter, checkExcl, false);
      }
    }
  }

  /** Emits a sloped, faceted 3D bank/embankment ribbon with slope-aware vertex colors and end caps. */
  addSculptedBankRibbon(rings: readonly (readonly Pt3[])[], opts: BankRibbonOptions): void {
    if (rings.length < 2) return;
    const cols = rings[0].length;
    const flip = opts.flipWinding ?? true;
    const checkExcl = opts.checkExclusions ?? true;
    const jitter = opts.jitter ?? 0.07;

    const pushSlopedTri = (a: Pt3, b: Pt3, c: Pt3) => {
      if (checkExcl && this.isExcluded(a, b, c)) return;
      _ab.set(b.x - a.x, b.y - a.y, b.z - a.z);
      _ac.set(c.x - a.x, c.y - a.y, c.z - a.z);
      _n.crossVectors(_ab, _ac);
      const len = _n.length();
      if (len < 1e-5) return;
      _n.divideScalar(len);
      const ny = _n.y;
      const cx = (a.x + b.x + c.x) / 3;
      const cy = (a.y + b.y + c.y) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      const h = groundHash(cx * 0.15, cz * 0.15, cy * 0.7);
      if (ny > 0.72) {
        _c.setHex(opts.capColor).lerp(_c2.setHex(opts.slopeColor), h * 0.3);
      } else if (ny > 0.34) {
        _c.setHex(opts.slopeColor).lerp(_c2.setHex(opts.capColor), h * 0.32);
      } else {
        _c.setHex(opts.baseColor).lerp(_c2.setHex(opts.slopeColor), h * 0.38);
      }
      _c.multiplyScalar(1 + (h - 0.5) * 2 * jitter);
      this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      this.norm.push(_n.x, _n.y, _n.z, _n.x, _n.y, _n.z, _n.x, _n.y, _n.z);
      this.col.push(_c.r, _c.g, _c.b, _c.r, _c.g, _c.b, _c.r, _c.g, _c.b);
    };

    for (let r = 0; r < rings.length - 1; r++) {
      const r0 = rings[r];
      const r1 = rings[r + 1];
      for (let c = 0; c < cols - 1; c++) {
        const p00 = r0[c], p01 = r0[c + 1], p10 = r1[c], p11 = r1[c + 1];
        const alt = (r + c) % 2 === 0;
        if (!flip) {
          if (alt) { pushSlopedTri(p00, p10, p11); pushSlopedTri(p00, p11, p01); }
          else { pushSlopedTri(p00, p10, p01); pushSlopedTri(p10, p11, p01); }
        } else {
          if (alt) { pushSlopedTri(p00, p11, p10); pushSlopedTri(p00, p01, p11); }
          else { pushSlopedTri(p00, p01, p10); pushSlopedTri(p10, p01, p11); }
        }
      }
    }
    if (opts.capEnds) {
      const baseY = opts.capBaseY ?? -1.5;
      const closeCap = (ring: readonly Pt3[], reverse: boolean) => {
        const hub: Pt3 = {
          x: (ring[0].x + ring[ring.length - 1].x) * 0.5,
          y: baseY,
          z: (ring[0].z + ring[ring.length - 1].z) * 0.5,
        };
        for (let c = 0; c < ring.length - 1; c++) {
          if (reverse) pushSlopedTri(hub, ring[c + 1], ring[c]);
          else pushSlopedTri(hub, ring[c], ring[c + 1]);
        }
      };
      closeCap(rings[0], flip);
      closeCap(rings[rings.length - 1], !flip);
    }
  }

  /** Emits an irregular multi-ring 3D landform mound (hill, park berm, rock outcrop, ore/spoil heap). */
  addLandformMound(opts: LandformMoundOptions): void {
    if (opts.isClear && !opts.isClear(opts.cx, opts.cz)) return;
    const segs = opts.segs ?? 10;
    const yaw = opts.yaw ?? 0;
    const ca = Math.cos(yaw);
    const sa = Math.sin(yaw);
    const checkExcl = opts.checkExclusions ?? true;
    const toW = (lx: number, ly: number, lz: number): Pt3 => ({
      x: opts.cx + lx * ca + lz * sa,
      y: ly,
      z: opts.cz - lx * sa + lz * ca,
    });

    const baseRing: Pt3[] = [];
    const midRing: Pt3[] = [];
    const topRing: Pt3[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const jit = 0.78 + groundHash(opts.seed + i * 7, opts.cx * 0.1, opts.cz * 0.1) * 0.42;
      const ux = Math.cos(a) * jit;
      const uz = Math.sin(a) * jit;
      let sc = 1.0;
      if (opts.isClear) {
        for (let k = 0; k < 5; k++) {
          const w = toW(ux * opts.rx * sc, opts.baseY, uz * opts.rz * sc);
          if (opts.isClear(w.x, w.z)) break;
          sc *= 0.7;
        }
      }
      baseRing.push(toW(ux * opts.rx * sc, opts.baseY, uz * opts.rz * sc));
      midRing.push(toW(ux * opts.rx * sc * 0.64, opts.baseY + opts.height * (0.52 + (jit - 0.8) * 0.28), uz * opts.rz * sc * 0.64));
      topRing.push(toW(ux * opts.rx * sc * 0.28, opts.baseY + opts.height * (0.90 + (jit - 0.8) * 0.18), uz * opts.rz * sc * 0.28));
    }
    const peak = toW(
      (groundHash(opts.seed, 1, 3) - 0.5) * opts.rx * 0.18,
      opts.baseY + opts.height * 1.04,
      (groundHash(opts.seed, 2, 7) - 0.5) * opts.rz * 0.18,
    );

    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      this.addTriangle(baseRing[i], midRing[j], baseRing[j], opts.baseColor, 0.07, checkExcl, true);
      this.addTriangle(baseRing[i], midRing[i], midRing[j], opts.baseColor, 0.07, checkExcl, true);
      this.addTriangle(midRing[i], topRing[j], midRing[j], opts.midColor, 0.07, checkExcl, true);
      this.addTriangle(midRing[i], topRing[i], topRing[j], opts.midColor, 0.07, checkExcl, true);
      this.addTriangle(topRing[i], peak, topRing[j], opts.topColor, 0.06, checkExcl, true);
    }
  }

  /** Emits a continuous road-hugging verge, shoulder wear, gravel apron or drainage strip using `edgeFrame`. */
  addVergeRibbon(edge: CompiledEdge, opts: VergeRibbonOptions): void {
    const step = opts.step ?? 10;
    const innerPad = opts.innerPad ?? 0.3;
    const yOff = opts.yOffset ?? -0.05;
    const drop = opts.outerDrop ?? 0.14;
    const minY = opts.minRoadY ?? -12;
    const maxY = opts.maxRoadY ?? 1.2;
    const checkExcl = opts.checkExclusions ?? true;
    const u0 = Math.max(0, opts.fromU);
    const u1 = Math.min(edge.length, opts.toU);
    if (u1 <= u0 + 1) return;

    let prevIn: Pt3 | null = null;
    let prevOut: Pt3 | null = null;
    for (let u = u0; u <= u1 + 1e-4; u += step) {
      const cu = Math.min(u1, u);
      const f = edgeFrame(edge, cu, 0.4, 0.4);
      if (f.y < minY || f.y > maxY) {
        prevIn = null;
        prevOut = null;
        continue;
      }
      const outer = opts.side < 0 ? f.leftOuter : f.rightOuter;
      const inLat = opts.side * (outer + innerPad);
      const outLat = opts.side * (outer + innerPad + opts.width);
      const pIn: Pt3 = { x: f.x + f.rx * inLat, y: f.y + yOff, z: f.z + f.rz * inLat };
      const pOut: Pt3 = { x: f.x + f.rx * outLat, y: f.y + yOff - drop, z: f.z + f.rz * outLat };
      if (opts.isPointClear && (!opts.isPointClear(pIn.x, pIn.y, pIn.z) || !opts.isPointClear(pOut.x, pOut.y, pOut.z))) {
        prevIn = null;
        prevOut = null;
        continue;
      }
      if (prevIn && prevOut) {
        this.addTriangle(prevIn, pIn, pOut, opts.innerColor, 0.05, checkExcl, true);
        this.addTriangle(prevIn, pOut, prevOut, opts.outerColor, 0.06, checkExcl, true);
      }
      prevIn = pIn;
      prevOut = pOut;
      if (cu >= u1) break;
    }
  }

  finish(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return geo;
  }
}
