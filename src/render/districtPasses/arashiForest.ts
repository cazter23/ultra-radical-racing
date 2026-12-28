// Dense GPU-instanced alpine spruce/pine forest, windswept mountain pines, fractured granite
// boulders, and wet gorge fern/scrub clusters for Arashi Dam & Canyon (`c4-arashi-dam`).
// Visual only, Node-safe, deterministic, grounded via `ArashiTerrainSurface`, and strictly clear
// of all 3D road envelopes, tunnel bores, water basins, buildings, and dam/mast sightlines.
import type { CompiledEdge, NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame, type NetworkCityPlan } from '../cityPlanning';
import {
  buildInstancedFoliageMesh,
  createBasaltOutcropGeometry,
  createCoastalCedarGeometry,
  createFernHydrangeaClusterGeometry,
  createPampasScrubGeometry,
  createWindsweptPineGeometry,
  type FoliageInstance,
} from '../instancedFoliage';
import {
  ARASHI_GORGE_RIVER_POLY,
  ARASHI_UPPER_RESERVOIR_POLY,
  arashiHash,
  polyClearance,
} from './arashiCommon';
import {
  collectArashiBuildingKeepouts,
  type ArashiBuildingKeepout,
  type ArashiTerrainSurface,
} from './arashiTerrain';

// Deep alpine spruce, cool slate-pine, damp emerald & sunlit mountain crown tints
const ALPINE_CEDAR_TINTS = [0x7c9c92, 0x88ab94, 0x73918d, 0x9ab094, 0x6f8b86, 0x8ea38e] as const;
const ALPINE_PINE_TINTS = [0x82a49c, 0x90b296, 0x77999c, 0xa2b692, 0x85a492] as const;
const GRANITE_BOULDER_TINTS = [0xd8e0ea, 0xc2ccd8, 0xe4e2dc, 0xb6c2ce, 0xcfd6de] as const;
const GORGE_FERN_TINTS = [0xdcead6, 0xcce0d0, 0xe8eed8, 0xd0e2c8] as const;

interface EdgeBox {
  e: CompiledEdge;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

class ArashiClearanceOracle {
  private readonly edgeBoxes: EdgeBox[];
  private readonly keepouts: readonly ArashiBuildingKeepout[];

  constructor(route: NetworkRoute, plan?: NetworkCityPlan) {
    this.keepouts = collectArashiBuildingKeepouts(plan);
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
  }

  /** True if `(x, z)` is outside both alpine water polygons by at least `waterMargin`. */
  isDryLand(x: number, z: number, waterMargin = 3.6): boolean {
    if (polyClearance(ARASHI_GORGE_RIVER_POLY, x, z) < waterMargin) return false;
    if (polyClearance(ARASHI_UPPER_RESERVOIR_POLY, x, z) < waterMargin + 1.4) return false;
    return true;
  }

  /** True if `(x, z)` avoids every authored hydro building & planned building footprint. */
  isClearOfBuildings(x: number, z: number, pad = 2.6): boolean {
    for (let i = 0; i < this.keepouts.length; i++) {
      const k = this.keepouts[i];
      if (x >= k.minX - pad && x <= k.maxX + pad && z >= k.minZ - pad && z <= k.maxZ + pad) return false;
    }
    // Keep the S0 Powerhouse straight -> Arch Dam face sightline corridor clean so the dam towers unobstructed!
    if (x > -24 && x < 24 && z > -420 && z < -245) return false;
    // Keep the Arch Dam crest & spillway chute apron clear of trees
    if (x > -145 && x < 145 && z > -472 && z < -408) return false;
    // Keep the S5 Spillway Jump -> 68 m Relay Mast centerline sightline uncluttered
    if (x > -155 && x < -45 && z > 180 && z < 285) return false;
    return true;
  }

  /**
   * True if a vertical cylinder `[yBase, yBase + height]` of radius `radius` at `(x, z)` is clear
   * of every road ribbon, tunnel bore, bridge deck, and jump airborne envelope.
   */
  isClearOfRoads3D(x: number, yBase: number, z: number, radius: number, height: number): boolean {
    const topY = yBase + height;
    for (let bi = 0; bi < this.edgeBoxes.length; bi++) {
      const eb = this.edgeBoxes[bi];
      if (x + radius < eb.minX || x - radius > eb.maxX || z + radius < eb.minZ || z - radius > eb.maxZ) continue;
      const e = eb.e;
      for (let i = 0; i < e.sampleCount - 1; i++) {
        const ax = e.px[i], az = e.pz[i];
        const bx = e.px[i + 1], bz = e.pz[i + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz) || 1;
        const tx = dx / len, tz = dz / len;
        const px = x - ax, pz = z - az;
        const along = px * tx + pz * tz;
        if (along < -radius - 1.0 || along > len + radius + 1.0) continue;
        const lat = -px * tz + pz * tx;
        const lo = Math.abs(e.leftRibbonOffsets[i]);
        const ro = Math.abs(e.rightRibbonOffsets[i]);
        if (lat <= -(lo + radius) || lat >= ro + radius) continue;

        const minRoadY = Math.min(e.py[i], e.py[i + 1]);
        const maxRoadY = Math.max(e.py[i], e.py[i + 1]);
        const headroom =
          e.id === 's5SpillwayJump'
            ? 12.0
            : e.id === 'damTunnelWest' || e.id === 'damTunnelEast'
              ? 10.8
              : 7.4;
        // Reject if object's vertical span overlaps `[minRoadY - 1.6, maxRoadY + headroom]`
        if (topY >= minRoadY - 1.6 && yBase <= maxRoadY + headroom) return false;
      }
    }
    return true;
  }

  /** Minimum horizontal distance from `(x, z)` to any compiled road centreline. */
  minRoadDist(x: number, z: number): number {
    let best = Infinity;
    for (let bi = 0; bi < this.edgeBoxes.length; bi++) {
      const e = this.edgeBoxes[bi].e;
      for (let i = 0; i < e.sampleCount; i += 3) {
        const d = Math.hypot(x - e.px[i], z - e.pz[i]);
        if (d < best) best = d;
      }
    }
    return best;
  }
}

/**
 * Emits 4 GPU-instanced alpine natural craft meshes for Arashi Dam & Canyon (`c4-arashi-dam`):
 * - `arashi-alpine-spruces` (tall asymmetric mountain cedars/spruces carpeting cliffs & gorge valleys)
 * - `arashi-windswept-pines` (gnarled alpine pines on crags, hairpin bowls & river ledges)
 * - `arashi-granite-boulders` (sculpted fractured granite outcrops along riverbanks, gorge toes & cliff bases)
 * - `arashi-gorge-ferns` (wet canyon ferns & alpine scrub tufts hugging damp shoulders & waterfall banks)
 */
export function emitArashiForestAndCraft(
  batches: CityBatches,
  route: NetworkRoute,
  surface: ArashiTerrainSurface,
  low: boolean,
  plan?: NetworkCityPlan,
): void {
  const oracle = new ArashiClearanceOracle(route, plan);
  const spruces: FoliageInstance[] = [];
  const pines: FoliageInstance[] = [];
  const boulders: FoliageInstance[] = [];
  const ferns: FoliageInstance[] = [];

  // 1. Broad deterministic canyon-wide alpine forest carpet grounded cleanly on `ArashiTerrainSurface`
  //    Covers S0/S1 east & west valley slopes, S2a hairpin bowl, S2b rim hills, reservoir shores,
  //    tunnel mountain overburden, S5 spillway gorge walls, and S6 return hillsides!
  const step = 11.5;
  for (let gx = -560; gx <= 460; gx += step) {
    for (let gz = -820; gz <= 340; gz += step) {
      const h0 = arashiHash(gx * 0.13, gz * 0.17, 7);
      const h1 = arashiHash(gx * 0.21, gz * 0.11, 19);
      const x = gx + (h0 - 0.5) * step * 0.88;
      const z = gz + (h1 - 0.5) * step * 0.88;

      const dRoad = oracle.minRoadDist(x, z);
      if (dRoad > 290 || dRoad < 9.2) continue;
      if (!oracle.isDryLand(x, z, 3.8)) continue;
      if (!oracle.isClearOfBuildings(x, z, 3.2)) continue;

      const s = surface.sample(x, z);
      if (s.ny < 0.44 || s.y > 76 || s.y < -1.2) continue;

      // Natural organic glade & density modulation (denser near roads & valley floor, sparser on high scree)
      const patch =
        Math.sin(x * 0.028 + Math.cos(z * 0.036) * 1.4) +
        Math.cos(z * 0.031 - x * 0.019);
      const nearBoost = dRoad < 85 ? 0.18 : 0.0;
      const highPenalty = s.y > 46 ? -0.22 : 0.0;
      const keepThresh = 0.52 + patch * 0.18 + nearBoost + highPenalty;
      const roll = arashiHash(x * 0.37, z * 0.41, 31);
      if (roll > keepThresh) continue;

      const hScale = arashiHash(x * 0.19, z * 0.23, 47);
      const yaw = arashiHash(x * 0.29, z * 0.17, 53) * Math.PI * 2;
      const isSpruce = arashiHash(x * 0.11, z * 0.31, 61) < 0.72;
      const altShrink = Math.max(0.62, 1 - Math.max(0, s.y - 12) / 145);

      if (isSpruce) {
        const sc = (0.74 + hScale * 0.62) * altShrink;
        const canopyR = 3.8 * sc;
        const treeH = 16.5 * sc;
        if (!oracle.isClearOfRoads3D(x, s.y, z, canopyR, treeH)) continue;
        spruces.push({
          x,
          y: s.y - 0.15,
          z,
          yaw,
          sx: sc * (0.9 + h0 * 0.22),
          sy: sc * (0.92 + h1 * 0.26),
          sz: sc * (0.9 + h0 * 0.22),
          color: ALPINE_CEDAR_TINTS[Math.floor(arashiHash(x, z, 71) * ALPINE_CEDAR_TINTS.length)],
          priority: dRoad < 42 && roll < 0.30,
        });
      } else {
        const sc = (0.85 + hScale * 0.55) * altShrink;
        const canopyR = 4.2 * sc;
        const treeH = 9.5 * sc;
        if (!oracle.isClearOfRoads3D(x, s.y, z, canopyR, treeH)) continue;
        pines.push({
          x,
          y: s.y - 0.15,
          z,
          yaw,
          sx: sc,
          sy: sc * (0.88 + h1 * 0.26),
          sz: sc,
          color: ALPINE_PINE_TINTS[Math.floor(arashiHash(x, z, 79) * ALPINE_PINE_TINTS.length)],
          priority: dRoad < 45 && roll < 0.28,
        });
      }
    }
  }

  // 2. Hero roadside framing pines, fractured granite boulders & wet gorge ferns along every major canyon stretch
  const roadCraftSpecs: readonly { id: string; step: number; sides: readonly (-1 | 1)[] }[] = [
    { id: 's0Tailrace', step: 14, sides: [1] },
    { id: 's1EastClimb', step: 12, sides: [-1, 1] },
    { id: 's2aIntakeHairpin', step: 11, sides: [-1, 1] },
    { id: 's2bRimClimb', step: 14, sides: [-1, 1] },
    { id: 's3bDamExit', step: 13, sides: [-1, 1] },
    { id: 's4bTunnelExit', step: 13, sides: [-1, 1] },
    { id: 's5SpillwayJump', step: 15, sides: [-1, 1] },
    { id: 's6aGorgeHairpin', step: 11, sides: [-1, 1] },
    { id: 's6bGorgeReturn', step: 12, sides: [-1, 1] },
  ];

  for (let ei = 0; ei < roadCraftSpecs.length; ei++) {
    const spec = roadCraftSpecs[ei];
    const e = route.edgeById(spec.id);
    if (!e) continue;
    for (let u = 12; u < e.length - 12; u += spec.step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      for (const side of spec.sides) {
        const outer = side < 0 ? f.leftOuter : f.rightOuter;
        const hA = arashiHash(u, ei * 7 + side, 101);
        const hB = arashiHash(u, ei * 11 + side, 107);

        // Wet alpine ferns & scrub hugging the immediate ground shoulder (when terrain is close to road height)
        const fLat = side * (outer + 3.4 + hA * 5.2);
        const fx = f.x + f.rx * fLat;
        const fz = f.z + f.rz * fLat;
        if (oracle.isDryLand(fx, fz, 2.2) && oracle.isClearOfBuildings(fx, fz, 1.8)) {
          const fs = surface.sample(fx, fz);
          if (fs.ny > 0.48 && Math.abs(fs.y - f.y) < 14.0) {
            const sc = 0.85 + hB * 0.65;
            if (oracle.isClearOfRoads3D(fx, fs.y, fz, 1.8 * sc, 2.2 * sc)) {
              ferns.push({
                x: fx,
                y: fs.y - 0.1,
                z: fz,
                yaw: hA * Math.PI * 2,
                sx: sc,
                sy: sc * (0.85 + hA * 0.3),
                sz: sc,
                color: GORGE_FERN_TINTS[Math.floor(hB * GORGE_FERN_TINTS.length)],
                priority: hA < 0.35,
              });
            }
          }
        }

        // Fractured granite boulder outcrops anchoring gorge toes, spillway canyon floor & cliff bases
        if (hA > 0.38) {
          const bLat = side * (outer + 8.5 + hB * 24.0);
          const bx = f.x + f.rx * bLat;
          const bz = f.z + f.rz * bLat;
          if (oracle.isDryLand(bx, bz, 2.0) && oracle.isClearOfBuildings(bx, bz, 3.0)) {
            const bs = surface.sample(bx, bz);
            if (bs.y > -1.4 && bs.y < 42) {
              const sc = 0.85 + hA * 1.15;
              if (oracle.isClearOfRoads3D(bx, bs.y, bz, 3.4 * sc, 4.6 * sc)) {
                boulders.push({
                  x: bx,
                  y: bs.y - 0.25,
                  z: bz,
                  yaw: hB * Math.PI * 2,
                  sx: sc * (0.9 + hA * 0.35),
                  sy: sc * (0.75 + hB * 0.45),
                  sz: sc * (0.9 + hB * 0.3),
                  color: GRANITE_BOULDER_TINTS[Math.floor(hA * GRANITE_BOULDER_TINTS.length)],
                  priority: hA > 0.72,
                });
              }
            }
          }
        }

        // Close foreground spruce/pine groves behind the shoulder (especially framing S0 right, S5 gorge & S6b!)
        if (spec.id === 's0Tailrace' || spec.id === 's5SpillwayJump' || spec.id === 's6bGorgeReturn' || spec.id === 's1EastClimb') {
          for (let k = 0; k < 2; k++) {
            const hk = arashiHash(u + k * 5, ei * 13 + side, 131);
            const tLat = side * (outer + 12.0 + k * 14.0 + hk * 12.0);
            const tx = f.x + f.rx * tLat;
            const tz = f.z + f.rz * tLat;
            if (!oracle.isDryLand(tx, tz, 3.2) || !oracle.isClearOfBuildings(tx, tz, 3.5)) continue;
            const ts = surface.sample(tx, tz);
            if (ts.ny < 0.45 || ts.y < -1.0 || ts.y > 54) continue;
            const sc = 0.78 + hk * 0.58;
            if (!oracle.isClearOfRoads3D(tx, ts.y, tz, 4.0 * sc, 16.5 * sc)) continue;
            spruces.push({
              x: tx,
              y: ts.y - 0.15,
              z: tz,
              yaw: hk * Math.PI * 2,
              sx: sc,
              sy: sc * (0.92 + hB * 0.24),
              sz: sc,
              color: ALPINE_CEDAR_TINTS[Math.floor(hk * ALPINE_CEDAR_TINTS.length)],
              priority: k === 0,
            });
          }
        }
      }
    }
  }

  // 3. Wet mossy boulders & ferns lining the Gorge River & Spillway Plunge Pool shoreline
  for (let i = 0; i < ARASHI_GORGE_RIVER_POLY.length; i++) {
    const [x0, z0] = ARASHI_GORGE_RIVER_POLY[i];
    const [x1, z1] = ARASHI_GORGE_RIVER_POLY[(i + 1) % ARASHI_GORGE_RIVER_POLY.length];
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(2, Math.floor(segLen / 18));
    const nx = (z0 - z1) / (segLen || 1);
    const nz = (x1 - x0) / (segLen || 1);
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const h = arashiHash(i * 17 + s, segLen, 211);
      const out = 4.5 + h * 7.5;
      const bx = x0 + (x1 - x0) * t - nx * out;
      const bz = z0 + (z1 - z0) * t - nz * out;
      if (!oracle.isDryLand(bx, bz, 1.5) || !oracle.isClearOfBuildings(bx, bz, 2.5)) continue;
      const surf = surface.sample(bx, bz);
      const sc = 0.9 + h * 1.1;
      if (oracle.isClearOfRoads3D(bx, surf.y, bz, 3.2 * sc, 4.4 * sc)) {
        boulders.push({
          x: bx,
          y: surf.y - 0.35,
          z: bz,
          yaw: h * Math.PI * 2,
          sx: sc * 1.15,
          sy: sc * 0.85,
          sz: sc,
          color: GRANITE_BOULDER_TINTS[Math.floor(h * GRANITE_BOULDER_TINTS.length)],
          priority: s % 2 === 0,
        });
      }
      if (oracle.isClearOfRoads3D(bx + 2.5, surf.y, bz - 2.0, 1.6, 2.4)) {
        ferns.push({
          x: bx + 2.5,
          y: surf.y - 0.1,
          z: bz - 2.0,
          yaw: (1 - h) * Math.PI * 2,
          sx: 1.05,
          sy: 0.95,
          sz: 1.05,
          color: GORGE_FERN_TINTS[s % GORGE_FERN_TINTS.length],
        });
      }
    }
  }

  // Emit 4 batched GPU-instanced meshes (each 1 draw call, graceful Low scaling, full disposal!)
  const spruceMesh = buildInstancedFoliageMesh({
    name: 'arashi-alpine-spruces',
    geometry: createCoastalCedarGeometry(),
    instances: spruces,
    low,
    lowKeepRatio: 0.38,
    materialOptions: {
      roughness: 0.88,
      dapple: 0.15,
      nightFillRgb: [0.10, 0.16, 0.22],
      cacheTag: 'arashi-spruce',
    },
  });
  if (spruceMesh) batches.customMeshes.push(spruceMesh);

  const pineMesh = buildInstancedFoliageMesh({
    name: 'arashi-windswept-pines',
    geometry: createWindsweptPineGeometry(),
    instances: pines,
    low,
    lowKeepRatio: 0.40,
    materialOptions: {
      roughness: 0.88,
      dapple: 0.15,
      nightFillRgb: [0.10, 0.16, 0.22],
      cacheTag: 'arashi-pine',
    },
  });
  if (pineMesh) batches.customMeshes.push(pineMesh);

  const boulderMesh = buildInstancedFoliageMesh({
    name: 'arashi-granite-boulders',
    geometry: createBasaltOutcropGeometry(),
    instances: boulders,
    low,
    lowKeepRatio: 0.45,
    materialOptions: {
      roughness: 0.93,
      metalness: 0.03,
      dapple: 0.12,
      nightFillRgb: [0.11, 0.15, 0.22],
      cacheTag: 'arashi-boulder',
    },
  });
  if (boulderMesh) batches.customMeshes.push(boulderMesh);

  // Mix wet ferns & alpine scrub plumes in one lightweight double-sided understory draw call
  const fernMesh = buildInstancedFoliageMesh({
    name: 'arashi-gorge-ferns',
    geometry: low ? createPampasScrubGeometry() : createFernHydrangeaClusterGeometry(),
    instances: ferns,
    low,
    lowKeepRatio: 0.32,
    materialOptions: {
      roughness: 0.90,
      doubleSide: true,
      dapple: 0.14,
      nightFillRgb: [0.09, 0.15, 0.19],
      cacheTag: 'arashi-fern',
    },
  });
  if (fernMesh) batches.customMeshes.push(fernMesh);
}
