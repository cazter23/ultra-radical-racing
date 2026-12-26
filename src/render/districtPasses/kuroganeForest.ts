// Dense GPU-instanced coastal cedar forest, windswept black pines, bamboo groves, wild mountain
// hydrangeas & ferns, pampas grass, volcanic basalt outcrops, and concrete seawall tetrapods for
// Kurogane Ridge (`c2-kurogane-ridge`). Visual only, Node-safe, deterministic, and strictly clear
// of all 3D road envelopes, authored buildings, sea vistas, and the S4c bridge reveal cone.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  buildInstancedFoliageMesh,
  createBasaltOutcropGeometry,
  createBambooGroveGeometry,
  createCoastalCedarGeometry,
  createFernHydrangeaClusterGeometry,
  createPampasScrubGeometry,
  createTetrapodGeometry,
  createWindsweptPineGeometry,
  type FoliageInstance,
} from '../instancedFoliage';
import { kuroganeHash, kuroganeWaterClearance } from './kuroganeCommon';
import type { KuroganeTerrainSurface } from './kuroganeTerrain';

const SPIRE_X = -137.0;
const SPIRE_Z = 427.5;

// Rich per-instance multiplicative tints around white so bark stays reddish-brown while
// canopies shift organically across deep cedar shadow, damp emerald, coastal blue-pine & warm tips.
const CEDAR_TINTS = [0x8aa89a, 0x98bc9c, 0x829f98, 0xaec49e, 0x7e998b, 0xa2b695] as const;
const PINE_TINTS = [0x8eb0a4, 0x9ec09e, 0x84a8aa, 0xb0c29a, 0x92b498] as const;
const HYDRANGEA_TINTS = [0xffffff, 0xeef4ff, 0xf6ecff, 0xe8f6f2, 0xfff8f0] as const;
const BAMBOO_TINTS = [0xdce8c8, 0xeef2d4, 0xc8debe, 0xf2f4dc] as const;
const PAMPAS_TINTS = [0xffffff, 0xf4efe0, 0xe8efe4, 0xfaf2d8] as const;
const BASALT_TINTS = [0xe8eef4, 0xd4dce4, 0xf0ece6, 0xc8d2dc] as const;
const TETRAPOD_TINTS = [0xf2f4f6, 0xe0e5ea, 0xd2d8de, 0xeae8e2] as const;

interface EdgeBox {
  e: CompiledEdge;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface BuildingBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Static authored structure footprints where forest trees must not grow through roofs/decks. */
const AUTHORED_TREE_EXCLUSIONS: readonly Rect2D[] = [
  { minX: -48, maxX: -8, minZ: -218, maxZ: -44 },     // S0 Paddock, Pit Garages & Grandstand
  { minX: -172, maxX: -130, minZ: -380, maxZ: -348 }, // S1 Substation Yard
  { minX: -498, maxX: -444, minZ: -535, maxZ: -482 }, // S2 Overlook PA Terrace & Pavilion
  { minX: -626, maxX: -584, minZ: -356, maxZ: -244 }, // Ridge Express Interchange Station
  { minX: -616, maxX: -592, minZ: -450, maxZ: -42 },  // Ridge Express Viaduct West Corridor
  { minX: -556, maxX: -195, minZ: -556, maxZ: -514 }, // Ridge Express Viaduct North Corridor
  { minX: -228, maxX: -182, minZ: 314, maxZ: 358 },   // Strait Marina Clubhouse
  { minX: -242, maxX: -188, minZ: 274, maxZ: 318 },   // Boathouse & Quay Apron
  { minX: -180, maxX: -120, minZ: 280, maxZ: 370 },   // East Peninsula Villas
  { minX: -48, maxX: -10, minZ: 14, maxZ: 348 },      // S6 Promenade Hotels & Cafés
  { minX: -128, maxX: -106, minZ: -180, maxZ: -156 }, // Downtown Hero Tower 1
  { minX: -180, maxX: -156, minZ: -124, maxZ: -100 }, // Downtown Hero Tower 2
  { minX: -230, maxX: -198, minZ: -21, maxZ: -3 },    // Inner-Bay Waterfront Pavilion 1
  { minX: -184, maxX: -152, minZ: -25, maxZ: -7 },    // Inner-Bay Waterfront Pavilion 2
  { minX: -138, maxX: -110, minZ: -13, maxZ: 5 },     // Inner-Bay Waterfront Pavilion 3
];

/** S6 terraced coastal village house footprints (kept clear of trunks so houses read cleanly). */
export const S6_TERRACED_VILLAGE_LOTS: readonly { x: number; z: number; yaw: number; w: number; d: number }[] = [
  { x: -62, z: 62, yaw: 0.08, w: 11.5, d: 8.2 },
  { x: -66, z: 96, yaw: -0.06, w: 12.0, d: 8.4 },
  { x: -62, z: 132, yaw: 0.05, w: 11.2, d: 8.2 },
  { x: -68, z: 168, yaw: -0.08, w: 12.4, d: 8.6 },
  { x: -64, z: 204, yaw: 0.06, w: 11.8, d: 8.2 },
  { x: -68, z: 240, yaw: -0.05, w: 11.4, d: 8.4 },
  { x: -64, z: 276, yaw: 0.10, w: 11.8, d: 8.2 },
  { x: -86, z: 114, yaw: 0.04, w: 11.0, d: 8.0 },
  { x: -88, z: 186, yaw: -0.06, w: 11.6, d: 8.2 },
  { x: -86, z: 256, yaw: 0.05, w: 11.2, d: 8.0 },
];

class ClearanceOracle {
  private readonly edgeBoxes: EdgeBox[];
  private readonly bldgBoxes: BuildingBox[];
  private readonly route: NetworkRoute;
  private readonly waterPoly: readonly (readonly [number, number])[] | undefined;
  private readonly toriiPos: readonly [number, number] | null;

  constructor(route: NetworkRoute, plan?: NetworkCityPlan) {
    this.route = route;
    this.waterPoly = route.definition.waterfront?.water;
    const s4a = route.edgeById('s4aSwitchback1');
    if (s4a && s4a.length > 68) {
      const ft = edgeFrame(s4a, 64, 0.56, 0.56);
      this.toriiPos = [ft.x + ft.rx * (ft.rightOuter + 14.5), ft.z + ft.rz * (ft.rightOuter + 14.5)];
    } else {
      this.toriiPos = null;
    }
    this.edgeBoxes = route.compiledEdges.map(e => {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxOff = 0;
      for (let i = 0; i < e.sampleCount; i++) {
        const x = e.px[i], z = e.pz[i];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        const off = Math.max(Math.abs(e.leftRibbonOffsets[i]), Math.abs(e.rightRibbonOffsets[i]));
        if (off > maxOff) maxOff = off;
      }
      const pad = maxOff + 14.0;
      return { e, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
    });

    this.bldgBoxes = [];
    for (const b of plan?.buildings ?? []) {
      const r = Math.hypot(b.footprint.hu, b.footprint.hv) + 3.0;
      this.bldgBoxes.push({ minX: b.cx - r, maxX: b.cx + r, minZ: b.cz - r, maxZ: b.cz + r });
    }
    for (const lot of S6_TERRACED_VILLAGE_LOTS) {
      this.bldgBoxes.push({
        minX: lot.x - lot.d * 0.65 - 2.2,
        maxX: lot.x + lot.d * 0.65 + 2.2,
        minZ: lot.z - lot.w * 0.65 - 2.2,
        maxZ: lot.z + lot.w * 0.65 + 2.2,
      });
    }
  }

  /** Strict 3D clearance against all road ribbons, overhead bridge headroom, and road decks. */
  isClearOfRoads3D(x: number, yBase: number, z: number, radius: number, height: number): boolean {
    const yTop = yBase + height;
    for (let b = 0; b < this.edgeBoxes.length; b++) {
      const eb = this.edgeBoxes[b];
      if (x < eb.minX - radius || x > eb.maxX + radius || z < eb.minZ - radius || z > eb.maxZ + radius) continue;
      const e = eb.e;
      for (let i = 0; i < e.sampleCount - 1; i++) {
        const ax = e.px[i], az = e.pz[i];
        const bx = e.px[i + 1], bz = e.pz[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len, tz = dz / len;
        const px = x - ax, pz = z - az;
        const along = px * tx + pz * tz;
        if (along < -(radius + 1.0) || along > len + radius + 1.0) continue;
        const lat = -px * tz + pz * tx;
        const lo = Math.abs(e.leftRibbonOffsets[i]) + radius + 0.65;
        const ro = Math.abs(e.rightRibbonOffsets[i]) + radius + 0.65;
        if (lat > -lo && lat < ro) {
          const roadY = Math.max(e.py[i], e.py[i + 1]);
          const minHeadroom = e.id === 's5BridgeJump' ? Math.max(19.5, roadY + 13.0) : roadY + 6.6;
          // Reject if vertical span [yBase, yTop] overlaps [roadY - 1.2, minHeadroom]
          if (yTop >= roadY - 1.2 && yBase <= minHeadroom) return false;
        }
      }
    }
    return true;
  }

  /** Strict 2D footprint check against all buildings, authored plazas, spire, Torii shrine, and S4c reveal cone. */
  isClearOfStructures(x: number, z: number, pad = 1.0, respectRevealCone = true): boolean {
    if (Math.hypot(x - SPIRE_X, z - SPIRE_Z) < 34 + pad) return false;
    if (this.toriiPos && Math.hypot(x - this.toriiPos[0], z - this.toriiPos[1]) < 8.0 + pad) return false;
    if (respectRevealCone && x >= -378 && x <= -282 && z >= -58 && z <= 38) return false;
    for (let i = 0; i < AUTHORED_TREE_EXCLUSIONS.length; i++) {
      const r = AUTHORED_TREE_EXCLUSIONS[i];
      if (x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad) return false;
    }
    for (let i = 0; i < this.bldgBoxes.length; i++) {
      const r = this.bldgBoxes[i];
      if (x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad) return false;
    }
    return true;
  }

  waterClearance(x: number, z: number): number {
    if (!this.waterPoly) return 999;
    return kuroganeWaterClearance(this.route, x, z);
  }
}

/**
 * Populates Kurogane Ridge with lush GPU-instanced Japanese cedar forests, windswept coastal pines,
 * mountain hydrangeas & ferns, bamboo groves, pampas grass, sculpted volcanic basalt crags, and
 * concrete seawall tetrapods.
 */
export function emitKuroganeForest(
  batches: CityBatches,
  route: NetworkRoute,
  plan: NetworkCityPlan | undefined,
  surface: KuroganeTerrainSurface,
  low: boolean,
): void {
  const oracle = new ClearanceOracle(route, plan);

  const cedars: FoliageInstance[] = [];
  const pines: FoliageInstance[] = [];
  const hydrangeas: FoliageInstance[] = [];
  const bamboos: FoliageInstance[] = [];
  const pampas: FoliageInstance[] = [];
  const basalts: FoliageInstance[] = [];
  const tetrapods: FoliageInstance[] = [];

  const pick = <T,>(arr: readonly T[], h: number): T => arr[Math.floor(h * arr.length) % arr.length];

  const tryCedar = (
    x: number, z: number, scale: number, seed: number,
    opts?: { priority?: boolean; allowFloor?: boolean; minWater?: number; yBias?: number; respectReveal?: boolean; minNy?: number; allowElevatedTerrainOverWater?: boolean },
  ): boolean => {
    const s = surface.sample(x, z);
    const minWater = opts?.minWater ?? 3.5;
    const onHighPeninsula = Boolean(opts?.allowElevatedTerrainOverWater && s.onTerrain && s.y > 2.2);
    if (!onHighPeninsula && oracle.waterClearance(x, z) < minWater) return false;
    if (!oracle.isClearOfStructures(x, z, 2.2 * scale, opts?.respectReveal ?? true)) return false;
    if (!s.onTerrain && !opts?.allowFloor) return false;
    if (s.ny < (opts?.minNy ?? 0.30)) return false; // leave sheer vertical rock cliffs exposed for basalt crags!
    const y = s.y + (opts?.yBias ?? -0.45);
    const h1 = kuroganeHash(x, z, seed);
    const h2 = kuroganeHash(x + 7, z - 3, seed + 11);
    const sx = scale * (0.88 + h1 * 0.26);
    const sy = scale * (0.86 + h2 * 0.30);
    const sz = sx * (0.92 + h2 * 0.16);
    // Conservative worst-case rotated AABB diagonal + tilt margin so zero bough corner ever enters road envelope
    const radius = 5.9 * Math.max(sx, sz) + 0.06 * 16.5 * sy;
    const height = 16.8 * sy;
    if (!oracle.isClearOfRoads3D(x, y, z, radius, height)) return false;
    cedars.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(CEDAR_TINTS, kuroganeHash(x * 0.3, z * 0.3, seed + 23)),
      pitch: (h1 - 0.5) * 0.08,
      roll: (h2 - 0.5) * 0.08,
      priority: opts?.priority,
    });
    return true;
  };

  const tryPine = (
    x: number, z: number, scale: number, seed: number,
    opts?: { priority?: boolean; yOverride?: number; allowWaterEdge?: boolean; allowFloor?: boolean; respectReveal?: boolean; allowElevatedTerrainOverWater?: boolean },
  ): boolean => {
    const s = surface.sample(x, z);
    const onHighPeninsula = Boolean(opts?.allowElevatedTerrainOverWater && s.onTerrain && s.y > 1.8);
    if (!opts?.allowWaterEdge && !onHighPeninsula && oracle.waterClearance(x, z) < 2.2) return false;
    if (!oracle.isClearOfStructures(x, z, 1.8 * scale, opts?.respectReveal ?? true)) return false;
    if (opts?.yOverride === undefined && !s.onTerrain && !opts?.allowFloor) return false;
    const y = opts?.yOverride ?? (s.y - 0.35);
    const h1 = kuroganeHash(x, z, seed);
    const h2 = kuroganeHash(x - 5, z + 9, seed + 17);
    const sx = scale * (0.86 + h1 * 0.28);
    const sy = scale * (0.85 + h2 * 0.28);
    const sz = sx * (0.9 + h2 * 0.2);
    const radius = 5.4 * Math.max(sx, sz) + 0.08 * 9.5 * sy;
    const height = 9.8 * sy;
    if (!oracle.isClearOfRoads3D(x, y, z, radius, height)) return false;
    pines.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(PINE_TINTS, kuroganeHash(x * 0.4, z * 0.4, seed + 31)),
      pitch: (h1 - 0.5) * 0.12,
      roll: (h2 - 0.5) * 0.12,
      priority: opts?.priority,
    });
    return true;
  };

  const tryHydrangea = (x: number, z: number, scale: number, seed: number, yOverride?: number, priority = false): boolean => {
    if (oracle.waterClearance(x, z) < 2.0) return false;
    const s = surface.sample(x, z);
    const y = yOverride ?? (s.y - 0.08);
    const h1 = kuroganeHash(x, z, seed);
    const sx = scale * (0.85 + h1 * 0.32);
    const sy = scale * (0.82 + kuroganeHash(x, z, seed + 5) * 0.36);
    const sz = scale * (0.85 + kuroganeHash(x, z, seed + 9) * 0.32);
    if (!oracle.isClearOfRoads3D(x, y, z, 2.8 * Math.max(sx, sz), 2.1 * sy)) return false;
    hydrangeas.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(HYDRANGEA_TINTS, h1),
      priority,
    });
    return true;
  };

  const tryBamboo = (x: number, z: number, scale: number, seed: number, priority = false): boolean => {
    if (oracle.waterClearance(x, z) < 3.0) return false;
    if (!oracle.isClearOfStructures(x, z, 1.6 * scale, true)) return false;
    const s = surface.sample(x, z);
    const y = s.y - 0.25;
    const h1 = kuroganeHash(x, z, seed);
    const sx = scale * (0.88 + h1 * 0.26);
    const sy = scale * (0.85 + kuroganeHash(x, z, seed + 7) * 0.30);
    const sz = scale * (0.88 + kuroganeHash(x, z, seed + 13) * 0.26);
    if (!oracle.isClearOfRoads3D(x, y, z, 4.2 * Math.max(sx, sz), 10.6 * sy)) return false;
    bamboos.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(BAMBOO_TINTS, h1),
      priority,
    });
    return true;
  };

  const tryPampas = (x: number, z: number, scale: number, seed: number, yOverride?: number, priority = false): boolean => {
    if (oracle.waterClearance(x, z) < 1.2) return false;
    const s = surface.sample(x, z);
    const y = yOverride ?? (s.y - 0.12);
    const h1 = kuroganeHash(x, z, seed);
    const sx = scale * (0.85 + h1 * 0.35);
    const sy = scale * (0.84 + kuroganeHash(x, z, seed + 3) * 0.34);
    const sz = scale * (0.85 + kuroganeHash(x, z, seed + 11) * 0.35);
    if (!oracle.isClearOfRoads3D(x, y, z, 2.8 * Math.max(sx, sz), 3.1 * sy)) return false;
    pampas.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(PAMPAS_TINTS, h1),
      priority,
    });
    return true;
  };

  const tryBasalt = (
    x: number, z: number, sx: number, sy: number, sz: number, seed: number,
    opts?: { yOverride?: number; allowWater?: boolean; priority?: boolean },
  ): boolean => {
    if (!opts?.allowWater && oracle.waterClearance(x, z) < 0.5) return false;
    const s = surface.sample(x, z);
    const y = opts?.yOverride ?? (s.y - 0.75);
    if (!oracle.isClearOfRoads3D(x, y, z, Math.max(sx, sz) * 4.4, sy * 4.8)) return false;
    const h1 = kuroganeHash(x, z, seed);
    basalts.push({
      x, y, z,
      yaw: h1 * Math.PI * 2,
      sx, sy, sz,
      color: pick(BASALT_TINTS, h1),
      pitch: (h1 - 0.5) * 0.18,
      roll: (kuroganeHash(x, z, seed + 7) - 0.5) * 0.18,
      priority: opts?.priority,
    });
    return true;
  };

  // =========================================================================
  // 1. S1 & S2 MAIN ESCARPMENT FOREST CARPET (Eliminates bare green mountain walls!)
  // =========================================================================
  const s1 = route.edgeById('s1ViaductClimb');
  const s2 = route.edgeById('s2CliffGallery');
  for (const [edge, uStart, uEnd, salt] of [
    [s1, 14, s1?.length ?? 0, 100],
    [s2, 4, 315, 300],
  ] as const) {
    if (!edge) continue;
    for (let u = uStart; u <= uEnd; u += 6.0) {
      const f = edgeFrame(edge, Math.min(edge.length, u), 0.56, 0.56);
      // Leave room for PA pavilion terrace on s2, then densely carpet the amphitheatre cliff above it!
      const isPaZone = edge.id === 's2CliffGallery' && u > 196 && u < 268;
      const startOff = isPaZone ? f.rightOuter + 21 : f.rightOuter + 6.0;

      // Multi-depth forest rows climbing ALL the way up the mountain escarpment (6 m .. 92 m!)
      for (let row = 0; row < 11; row++) {
        const h = kuroganeHash(u, row * 17, salt);
        const lat = startOff + row * 7.8 + (h - 0.5) * 4.0;
        const alongJit = (kuroganeHash(u, row * 29, salt + 3) - 0.5) * 4.8;
        const x = f.x + f.rx * lat + f.tx * alongJit;
        const z = f.z + f.rz * lat + f.tz * alongJit;
        const scale = 0.88 + row * 0.052 + h * 0.36;

        // Steep cliff pockets get sculpted basalt crags + clinging pines; slopes get dense sugi cedars!
        const ts = surface.sample(x, z);
        if (ts.onTerrain && ts.ny < 0.44 && row <= 3) {
          if (h > 0.48) {
            tryBasalt(x, z, 0.9 + h * 0.8, 1.0 + h * 0.9, 0.9 + h * 0.7, salt + row, { priority: row <= 1 });
          } else {
            tryPine(x, z, 0.88 + h * 0.42, salt + row * 7, { priority: row <= 1 });
          }
          continue;
        }
        if (row === 0 && h > 0.60) {
          tryPine(x, z, 0.92 + h * 0.35, salt + row * 5, { priority: true });
        } else {
          tryCedar(x, z, scale, salt + row * 13, {
            priority: row <= 3 && Math.floor(u / 12) % 2 === 0,
            minNy: 0.24,
            allowElevatedTerrainOverWater: edge.id === 's1ViaductClimb',
          });
        }
      }

      // Roadside damp mountain understory: ferns & wild blue/violet hydrangeas along S1/S2 cliff toe!
      if (!isPaZone && Math.floor(u / 7.2) % 2 === 0) {
        const uLat = f.rightOuter + 3.2 + kuroganeHash(u, 41, salt) * 1.4;
        const ux = f.x + f.rx * uLat;
        const uz = f.z + f.rz * uLat;
        tryHydrangea(ux, uz, 0.95 + kuroganeHash(u, 43, salt) * 0.35, salt + 50, f.y + 0.12, true);
      }
      // Seaward/valley left flank: coastal pampas grass + clinging pines + valley cedars
      if (edge.id === 's1ViaductClimb' || (edge.id === 's2CliffGallery' && u > 118)) {
        const hL = kuroganeHash(u, 61, salt);
        const pLat = -(f.leftOuter + 3.6 + hL * 2.2);
        tryPampas(f.x + f.rx * pLat, f.z + f.rz * pLat, 0.9 + hL * 0.35, salt + 70, f.y - 0.35);
        if (hL > 0.32) {
          const tLat = -(f.leftOuter + 7.5 + hL * 6.5);
          tryPine(f.x + f.rx * tLat, f.z + f.rz * tLat, 0.92 + hL * 0.42, salt + 80, { priority: hL > 0.65 });
        }
      }
    }

    // Over-gallery mountain crown forest right above the S2 cliff gallery roof mantle (`u = 12..106`)
    if (edge.id === 's2CliffGallery') {
      for (let u = 12; u <= 106; u += 10) {
        const f = edgeFrame(edge, u, 0.7, 0.7);
        const h = kuroganeHash(u, 91, 333);
        const x = f.x + f.rx * (f.rightOuter + 7.5 + h * 6.0);
        const z = f.z + f.rz * (f.rightOuter + 7.5 + h * 6.0);
        tryPine(x, z, 0.95 + h * 0.4, 333 + u, { priority: true });
      }
    }
  }

  // =========================================================================
  // 2. REGIONAL JITTERED-GRID FOREST CARPETS (Covers EVERY inland hill, valley,
  //    west ridge spine, S3 corridor, S4 bowls, S6 backing ridge & horizon bowl!)
  // =========================================================================
  interface ForestZone {
    name: string;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    step: number;
    scaleMin: number;
    scaleMax: number;
    pineChance: number;
    bambooChance: number;
    basaltChance: number;
    allowFloor?: boolean;
    density: number;
    salt: number;
  }

  const zones: readonly ForestZone[] = [
    // Behind S0 Paddock & bridging into downtown foothills
    { name: 's0-foothills', minX: -120, maxX: -46, minZ: -315, maxZ: -18, step: 11.5, scaleMin: 0.78, scaleMax: 1.12, pineChance: 0.25, bambooChance: 0.22, basaltChance: 0.08, allowFloor: true, density: 0.85, salt: 11 },
    // Inner-Bay Downtown Waterfront Park & Seaside Plaza Groves (fills the flat green shelf in front of & between downtown towers!)
    { name: 'downtown-waterfront-park', minX: -325, maxX: -58, minZ: -295, maxZ: 34, step: 9.8, scaleMin: 0.78, scaleMax: 1.18, pineChance: 0.42, bambooChance: 0.14, basaltChance: 0.12, allowFloor: true, density: 0.90, salt: 17 },
    // S1 Inner Viaduct Valley & under-viaduct forested banks
    { name: 's1-valley', minX: -285, maxX: -40, minZ: -440, maxZ: -300, step: 11.0, scaleMin: 0.82, scaleMax: 1.24, pineChance: 0.22, bambooChance: 0.16, basaltChance: 0.10, allowFloor: true, density: 0.88, salt: 23 },
    // S2 Seaward Valley & foothills between gallery and downtown
    { name: 's2-valley', minX: -485, maxX: -235, minZ: -435, maxZ: -160, step: 12.5, scaleMin: 0.85, scaleMax: 1.28, pineChance: 0.22, bambooChance: 0.12, basaltChance: 0.09, allowFloor: true, density: 0.86, salt: 37 },
    // S3 East slope (between ridgeUpper & S4c/valley)
    { name: 's3-east', minX: -505, maxX: -390, minZ: -250, maxZ: -95, step: 12.0, scaleMin: 0.82, scaleMax: 1.20, pineChance: 0.28, bambooChance: 0.10, basaltChance: 0.12, allowFloor: true, density: 0.82, salt: 47 },
    // S3 West slope between ridgeLower and Ridge Express viaduct
    { name: 's3-west-corridor', minX: -612, maxX: -548, minZ: -380, maxZ: 60, step: 10.5, scaleMin: 0.82, scaleMax: 1.18, pineChance: 0.18, bambooChance: 0.15, basaltChance: 0.10, allowFloor: true, density: 0.88, salt: 59 },
    // West Ridge Mountain Spine behind Ridge Express (high-density cedar wall!)
    { name: 'west-ridge-spine', minX: -755, maxX: -616, minZ: -505, maxZ: 200, step: 13.5, scaleMin: 1.02, scaleMax: 1.52, pineChance: 0.12, bambooChance: 0.04, basaltChance: 0.10, density: 0.90, salt: 71 },
    // S4 Switchback Hairpin Bowls, Inner Ridge, Southern Village Backing & Torii Forest
    { name: 's4-hills', minX: -620, maxX: -315, minZ: -155, maxZ: 210, step: 10.5, scaleMin: 0.76, scaleMax: 1.16, pineChance: 0.24, bambooChance: 0.24, basaltChance: 0.10, allowFloor: true, density: 0.86, salt: 83 },
    // S5 South Landing Headland & Marina Backing Hills
    { name: 's5-headland', minX: -235, maxX: -95, minZ: 235, maxZ: 425, step: 12.0, scaleMin: 0.75, scaleMax: 1.08, pineChance: 0.55, bambooChance: 0.14, basaltChance: 0.16, allowFloor: true, density: 0.76, salt: 97 },
    // S6 Coastal Promenade Inland Backing Ridge (lush forest behind hotels & terraced coastal village!)
    { name: 's6-backing-ridge', minX: -165, maxX: -44, minZ: 18, maxZ: 345, step: 10.2, scaleMin: 0.82, scaleMax: 1.24, pineChance: 0.26, bambooChance: 0.26, basaltChance: 0.08, allowFloor: true, density: 0.90, salt: 113 },
    // Outer Horizon Bowl — Northern High Massif
    { name: 'horizon-north', minX: -760, maxX: 180, minZ: -740, maxZ: -535, step: 24.0, scaleMin: 1.35, scaleMax: 1.95, pineChance: 0.08, bambooChance: 0, basaltChance: 0.08, density: 0.82, salt: 131 },
    // Outer Horizon Bowl — Far Western Mountain Range
    { name: 'horizon-west', minX: -890, maxX: -745, minZ: -590, maxZ: 230, step: 26.0, scaleMin: 1.40, scaleMax: 2.00, pineChance: 0.06, bambooChance: 0, basaltChance: 0.08, density: 0.78, salt: 149 },
    // Outer Horizon Bowl — Northeastern Coastal Peninsula across East Kurogane Bay
    { name: 'horizon-ne-cape', minX: 28, maxX: 590, minZ: -640, maxZ: -330, step: 17.5, scaleMin: 1.05, scaleMax: 1.70, pineChance: 0.38, bambooChance: 0, basaltChance: 0.12, density: 0.88, salt: 167 },
  ];

  for (const z of zones) {
    const isPeninsula = z.name === 'horizon-ne-cape';
    for (let gx = z.minX; gx <= z.maxX; gx += z.step) {
      for (let gz = z.minZ; gz <= z.maxZ; gz += z.step) {
        const h0 = kuroganeHash(gx, gz, z.salt);
        if (h0 > z.density) continue;
        const jx = (kuroganeHash(gx, gz, z.salt + 1) - 0.5) * z.step * 0.82;
        const jz = (kuroganeHash(gx, gz, z.salt + 2) - 0.5) * z.step * 0.82;
        const x = gx + jx;
        const zz = gz + jz;
        const hKind = kuroganeHash(x, zz, z.salt + 5);
        const sc = z.scaleMin + kuroganeHash(x, zz, z.salt + 9) * (z.scaleMax - z.scaleMin);
        const isPriority = h0 < z.density * 0.36;

        if (hKind < z.basaltChance) {
          tryBasalt(x, zz, 0.85 + sc * 0.45, 0.9 + sc * 0.5, 0.85 + sc * 0.45, z.salt + 19, { priority: isPriority, allowWater: isPeninsula });
        } else if (hKind < z.basaltChance + z.bambooChance) {
          tryBamboo(x, zz, 0.85 + (sc - z.scaleMin) * 0.55, z.salt + 29, isPriority);
        } else if (hKind < z.basaltChance + z.bambooChance + z.pineChance) {
          tryPine(x, zz, sc * 0.95, z.salt + 37, { allowFloor: z.allowFloor, priority: isPriority, allowElevatedTerrainOverWater: isPeninsula });
        } else {
          tryCedar(x, zz, sc, z.salt + 43, { allowFloor: z.allowFloor, priority: isPriority, allowElevatedTerrainOverWater: isPeninsula });
        }
      }
    }
  }

  // =========================================================================
  // 3. S3 SPLIT INTERIOR RIDGE (`ridgeUpper` exposed vs `ridgeLower` damp)
  // =========================================================================
  for (let z = -184; z <= -42; z += 9.5) {
    const h = kuroganeHash(-527.5, z, 401);
    const dx = (h - 0.5) * 6.5;
    // Exposed basalt crag & wind-bent pine on east (`ridgeUpper`) shoulder
    tryBasalt(-524.2 + dx * 0.4, z, 0.75 + h * 0.5, 0.85 + h * 0.5, 0.75 + h * 0.4, 403 + z, { priority: Math.abs(z) % 19 < 10 });
    tryPine(-525.5 + dx * 0.5, z + 3.5, 0.78 + h * 0.35, 409 + z, { priority: true });
    tryPampas(-522.2, z + 2.0, 0.95 + h * 0.3, 415 + z, undefined, true);
    // Damp mossy hydrangeas & ferns on west (`ridgeLower`) ravine
    tryHydrangea(-531.0 - h * 2.4, z, 1.05 + h * 0.35, 421 + z, undefined, true);
  }

  // Dense tall overhanging cedars & hydrangeas along `ridgeLower` outer damp cutting
  const lower = route.edgeById('ridgeLower');
  if (lower) {
    for (let u = 12; u <= lower.length - 12; u += 10) {
      const f = edgeFrame(lower, u, 0.56, 0.56);
      const h = kuroganeHash(u, 17, 450);
      const cx = f.x + f.rx * (f.rightOuter + 5.6 + h * 2.5);
      const cz = f.z + f.rz * (f.rightOuter + 5.6 + h * 2.5);
      tryCedar(cx, cz, 0.96 + h * 0.32, 455 + u, { priority: true, allowFloor: true });
      const hx = f.x + f.rx * (f.rightOuter + 3.2);
      const hz = f.z + f.rz * (f.rightOuter + 3.2);
      tryHydrangea(hx, hz, 1.0 + h * 0.3, 461 + u, f.y + 0.1, true);
    }
  }

  // Exposed coastal pampas & windswept pines along `ridgeUpper` bay skyline
  const upper = route.edgeById('ridgeUpper');
  if (upper) {
    for (let u = 14; u <= upper.length - 14; u += 12) {
      const f = edgeFrame(upper, u, 0.56, 0.56);
      const h = kuroganeHash(u, 23, 470);
      const px = f.x - f.rx * (f.leftOuter + 3.2 + h * 1.4);
      const pz = f.z - f.rz * (f.leftOuter + 3.2 + h * 1.4);
      tryPampas(px, pz, 0.92 + h * 0.35, 473 + u, f.y - 0.15, true);
    }
  }

  // =========================================================================
  // 4. S4 SWITCHBACKS: DENSE S4C BRIDGE-REVEAL CEDAR CURTAIN + VILLAGE GARDENS
  // =========================================================================
  const s4c = route.edgeById('s4cSwitchback2');
  if (s4c) {
    // Tight cedar & bamboo screen on first two-thirds of s4c masking the bridge until u > 95 m
    for (let u = 16; u <= 92; u += 7.5) {
      const f = edgeFrame(s4c, u, 0.56, 0.56);
      const h = kuroganeHash(u, 31, 510);
      const cx = f.x + f.rx * (f.rightOuter + 6.2 + h * 2.2);
      const cz = f.z + f.rz * (f.rightOuter + 6.2 + h * 2.2);
      tryCedar(cx, cz, 1.05 + h * 0.28, 515 + u, { priority: true, allowFloor: true, respectReveal: false });
      tryHydrangea(f.x + f.rx * (f.rightOuter + 3.0), f.z + f.rz * (f.rightOuter + 3.0), 1.0, 521 + u, f.y - 0.1, true);
    }
  }

  // Lush roadside hydrangeas, ferns, pampas & bamboo pockets along S3b, S4a, S4b, S4c, S6
  for (const [edgeId, step, salt] of [
    ['s3aRidgeClimb', 14, 540],
    ['s3bSplitExit', 12, 550],
    ['s4aSwitchback1', 10, 560],
    ['s4bChute', 11, 570],
    ['s4cSwitchback2', 11, 580],
    ['s5bCoastalTurn', 13, 590],
    ['s6Promenade', 15, 600],
  ] as const) {
    const e = route.edgeById(edgeId);
    if (!e) continue;
    for (let u = 10; u <= e.length - 10; u += step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      for (const side of [-1, 1] as const) {
        const h = kuroganeHash(u, side * 13, salt);
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const lat = side * (outer + 2.8 + h * 1.8);
        const x = f.x + f.rx * lat;
        const z = f.z + f.rz * lat;
        if (edgeId === 's4cSwitchback2' && x >= -375 && x <= -285 && z >= -55 && z <= 35) continue;
        if (edgeId === 's6Promenade' && side > 0) continue; // right side is seawall/promenade
        if (h < 0.62) {
          tryHydrangea(x, z, 0.85 + h * 0.4, salt + u + side, f.y - 0.15, h < 0.25);
        } else {
          tryPampas(x, z, 0.85 + (h - 0.6) * 0.7, salt + u + side + 7, f.y - 0.15);
        }
      }
    }
  }

  // =========================================================================
  // 5. S5 BRIDGE SEA STACKS, COASTAL HEADLANDS & TIDE-POOL BASALT CRAGS
  // =========================================================================
  const s5 = route.edgeById('s5BridgeJump');
  if (s5) {
    // Perched windswept coastal pines crowning the S5 sea stacks (matches kuroganeCoast.ts stack coords)
    const stacks: readonly { u: number; side: -1 | 1; lat: number; height: number }[] = [
      { u: 96, side: -1, lat: 34, height: 15.5 },
      { u: 128, side: 1, lat: 42, height: 21.0 },
      { u: 175, side: -1, lat: 36, height: 18.0 },
      { u: 224, side: 1, lat: 38, height: 19.5 },
      { u: 268, side: -1, lat: 32, height: 14.0 },
      { u: 306, side: 1, lat: 34, height: 16.5 },
      { u: 332, side: -1, lat: 28, height: 12.5 },
    ];
    for (let i = 0; i < stacks.length; i++) {
      const st = stacks[i];
      if (st.u >= s5.length - 12) continue;
      const f = edgeFrame(s5, st.u, 0.56, 0.56);
      const cx = f.x + f.rx * st.side * (Math.max(f.leftOuter, f.rightOuter) + st.lat);
      const cz = f.z + f.rz * st.side * (Math.max(f.leftOuter, f.rightOuter) + st.lat);
      tryPine(cx, cz, 0.95 + (i % 3) * 0.18, 700 + i, {
        yOverride: -1.8 + st.height * 0.72,
        allowWaterEdge: true,
        priority: true,
      });
    }

    // Coastal rock crags, pines & pampas grass anchoring S5 north & south bridge abutments
    const headlandCoords: readonly [number, number, number][] = [
      [-358, 32, 1.3], [-340, 12, 1.1], [-370, 52, 1.2],
      [-268, 205, 1.25], [-248, 224, 1.1], [-214, 238, 1.15],
      [-222, 364, 1.1], [-186, 418, 1.2], [-104, 416, 1.15],
      [36, -348, 1.2], [68, -386, 1.4], [112, -424, 1.5], [158, -452, 1.4],
    ];
    for (let i = 0; i < headlandCoords.length; i++) {
      const [hx, hz, sc] = headlandCoords[i];
      tryBasalt(hx, hz, sc * 1.35, sc * 1.25, sc * 1.3, 740 + i, { allowWater: true, priority: true });
      tryPine(hx + 3.5, hz - 2.5, 0.9 + (i % 3) * 0.2, 760 + i, { allowWaterEdge: true, priority: true });
      tryPampas(hx - 3.5, hz + 3.0, 1.1, 780 + i, undefined, true);
    }
  }

  // =========================================================================
  // 5b. INNER-BAY WATERFRONT UNDERSTORY, REVEAL-CONE LOW SCRUB & SHORE TETRAPODS
  // =========================================================================
  // Rich low coastal hydrangeas, silver pampas grass & basalt outcrops carpeting the inner-bay
  // waterfront park (`x in [-365, -88], z in [-55, +35]`) — stays strictly low (`<= 3.2 m`) inside
  // the S4c bridge reveal cone so sightlines remain 100% open while zero bare green remains!
  for (let gx = -362; gx <= -88; gx += 10.5) {
    for (let gz = -52; gz <= 34; gz += 10.5) {
      const h = kuroganeHash(gx, gz, 677);
      if (h > 0.74) continue;
      const x = gx + (kuroganeHash(gx, gz, 678) - 0.5) * 7.5;
      const z = gz + (kuroganeHash(gx, gz, 679) - 0.5) * 7.5;
      if (oracle.waterClearance(x, z) < 1.8) continue;
      if (!oracle.isClearOfStructures(x, z, 1.2, false)) continue;
      if (h < 0.34) {
        tryHydrangea(x, z, 0.95 + h * 0.7, 681 + gx, undefined, h < 0.14);
      } else if (h < 0.60) {
        tryPampas(x, z, 0.95 + (h - 0.34) * 1.1, 687 + gz, undefined, h < 0.44);
      } else {
        tryBasalt(x, z, 0.75 + (h - 0.6) * 2.2, 0.65 + (h - 0.6) * 1.6, 0.75 + (h - 0.6) * 2.0, 693 + gx, { priority: false });
      }
    }
  }

  // =========================================================================
  // 6. CONCRETE SEAWALL TETRAPODS (`SHŌHA BLOCKS`) LINING THE COASTLINE
  // =========================================================================
  const addTetrapodCluster = (x: number, z: number, nx: number, nz: number, count: number, seed: number) => {
    for (let k = 0; k < count; k++) {
      const h1 = kuroganeHash(x, z, seed + k * 7);
      const h2 = kuroganeHash(x + 3, z - 5, seed + k * 13);
      const tx = x + nx * (0.4 + h1 * 3.4) - nz * ((h2 - 0.5) * 4.2);
      const tz = z + nz * (0.4 + h1 * 3.4) + nx * ((h2 - 0.5) * 4.2);
      if (!oracle.isClearOfRoads3D(tx, -1.6, tz, 1.8, 2.8)) continue;
      const sc = 0.88 + h1 * 0.48;
      tetrapods.push({
        x: tx,
        y: -1.25 + (k % 2) * 0.68 + (h2 - 0.5) * 0.25,
        z: tz,
        yaw: h1 * Math.PI * 2,
        pitch: (h2 - 0.5) * 0.65,
        roll: (h1 - 0.5) * 0.65,
        sx: sc, sy: sc, sz: sc,
        color: pick(TETRAPOD_TINTS, h2),
        priority: k === 0,
      });
    }
  };

  // S0 Causeway east seawall (`x = 18.5..21.5, z = -302..-12`)
  for (let z = -300; z <= -12; z += 9.5) {
    addTetrapodCluster(18.6, z, 1, 0, 2, 810 + Math.round(z));
  }
  // S0 -> S1 North Coastal Headland waterline (`[17.5, -310] -> [45, -365] -> [175, -468]`)
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const x = t < 0.35 ? 18 + (t / 0.35) * 28 : 46 + ((t - 0.35) / 0.65) * 124;
    const z = t < 0.35 ? -312 - (t / 0.35) * 54 : -366 - ((t - 0.35) / 0.65) * 100;
    addTetrapodCluster(x, z, 0.7, 0.7, 3, 860 + i * 5);
  }
  // S6 Promenade east seawall (leaving pier gazebos clear)
  const s6 = route.edgeById('s6Promenade');
  if (s6) {
    for (let u = 18; u <= s6.length - 16; u += 12) {
      // Leave open gaps for the 3 over-water pier gazebos at u = 68, 152, 248
      if (Math.abs(u - 68) < 16 || Math.abs(u - 152) < 16 || Math.abs(u - 248) < 16) continue;
      const f = edgeFrame(s6, u, 0.56, 0.56);
      const sx = f.x + f.rx * (f.rightOuter + 10.2);
      const sz = f.z + f.rz * (f.rightOuter + 10.2);
      if (oracle.waterClearance(sx, sz) < 2.0) {
        addTetrapodCluster(sx, sz, f.rx, f.rz, 2, 910 + Math.round(u));
      }
    }
  }
  // S5 Bridge abutments, Inner-Bay Downtown Waterfront & Observatory Cape rocky breakwaters
  const capeTetras: readonly [number, number, number, number][] = [
    [-346, 44, 0.5, 0.85], [-334, 34, 0.5, 0.85], [-302, 34, 0.2, 0.95],
    [-270, 26, 0.0, 1.0], [-242, 20, -0.1, 0.98], [-212, 14, -0.1, 0.98],
    [-178, 8, 0.0, 1.0], [-148, 16, 0.2, 0.95], [-118, 28, 0.35, 0.92],
    [-96, 42, 0.65, 0.75],
    [-268, 206, -0.5, -0.85], [-250, 198, 0.0, -1.0],
    [-194, 376, -0.85, 0.5], [-178, 426, -0.8, 0.6],
    [-100, 426, 0.9, 0.4], [-82, 386, 0.6, 0.8],
  ];
  for (let i = 0; i < capeTetras.length; i++) {
    const [tx, tz, nx, nz] = capeTetras[i];
    addTetrapodCluster(tx, tz, nx, nz, 4, 960 + i * 11);
  }

  // =========================================================================
  // 7. EMIT ALL 7 GPU-INSTANCED CRAFT MESHES INTO `batches.customMeshes`
  // =========================================================================
  const pushMesh = (mesh: ReturnType<typeof buildInstancedFoliageMesh>) => {
    if (mesh) batches.customMeshes.push(mesh);
  };

  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-cedars',
    geometry: createCoastalCedarGeometry(),
    instances: cedars,
    low,
    lowKeepRatio: 0.42,
    materialOptions: { roughness: 0.88, dapple: 0.16, nightFillRgb: [0.09, 0.16, 0.22], cacheTag: 'kuro-cedar' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-pines',
    geometry: createWindsweptPineGeometry(),
    instances: pines,
    low,
    lowKeepRatio: 0.45,
    materialOptions: { roughness: 0.87, dapple: 0.14, nightFillRgb: [0.10, 0.17, 0.23], cacheTag: 'kuro-pine' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-hydrangeas',
    geometry: createFernHydrangeaClusterGeometry(),
    instances: hydrangeas,
    low,
    lowKeepRatio: 0.35,
    materialOptions: { roughness: 0.86, doubleSide: true, dapple: 0.14, nightFillRgb: [0.12, 0.18, 0.28], cacheTag: 'kuro-hydrangea' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-bamboo',
    geometry: createBambooGroveGeometry(),
    instances: bamboos,
    low,
    lowKeepRatio: 0.38,
    materialOptions: { roughness: 0.84, doubleSide: true, dapple: 0.14, nightFillRgb: [0.10, 0.18, 0.20], cacheTag: 'kuro-bamboo' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-pampas',
    geometry: createPampasScrubGeometry(),
    instances: pampas,
    low,
    lowKeepRatio: 0.35,
    materialOptions: { roughness: 0.90, doubleSide: true, dapple: 0.12, nightFillRgb: [0.14, 0.19, 0.24], cacheTag: 'kuro-pampas' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-basalt',
    geometry: createBasaltOutcropGeometry(),
    instances: basalts,
    low,
    lowKeepRatio: 0.48,
    materialOptions: { roughness: 0.93, dapple: 0.18, nightFillRgb: [0.11, 0.16, 0.24], cacheTag: 'kuro-basalt' },
  }));
  pushMesh(buildInstancedFoliageMesh({
    name: 'kurogane-inst-tetrapods',
    geometry: createTetrapodGeometry(),
    instances: tetrapods,
    low,
    lowKeepRatio: 0.45,
    materialOptions: { roughness: 0.88, dapple: 0.12, nightFillRgb: [0.12, 0.17, 0.24], cacheTag: 'kuro-tetrapod' },
  }));
}
