// GPU-instanced autumn ginkgo/zelkova street & plaza trees and clipped railway-green civic shrubs
// for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`). Replaces generic `emitStreetTree`
// broccoli poles with delicate branched golden-autumn foliage matching the golden-hour railway city.
// Visual only, Node-safe, deterministic, full Low scaling & disposal.
import type { NetworkRoute } from '../../track/NetworkRoute';
import type { CityBatches } from '../cityKit';
import { edgeFrame } from '../cityPlanning';
import {
  collectRouteExclusions,
  pointInPolygon2D,
} from '../groundContinuityPlan';
import { buildInstancedFoliageMesh, type FoliageInstance } from '../instancedFoliage';
import { createGardenShrubClusterGeometry, createJapaneseMapleGeometry } from '../instancedTownFoliage';
import {
  isClearOfYotsubaRoads,
  YOTSUBA_CLOCK_TOWER_POS,
  yotsubaHash,
} from './yotsubaCommon';

// Warm Japanese autumn ginkgo gold, amber zelkova, russet maple & olive-green transitional tints
const AUTUMN_TREE_TINTS = [0xf2c64b, 0xe8a03e, 0xf6d462, 0xd87f3c, 0xc9b44c, 0xeeb54e] as const;
const CIVIC_SHRUB_TINTS = [0x92aa78, 0x809c6e, 0xa4b47e, 0x769268] as const;

export function emitYotsubaAutumnFoliage(
  batches: CityBatches,
  route: NetworkRoute,
  low: boolean,
): void {
  const exclusions = collectRouteExclusions(route);
  const trees: FoliageInstance[] = [];
  const shrubs: FoliageInstance[] = [];
  const [clockX, , clockZ] = YOTSUBA_CLOCK_TOWER_POS;

  const isSafeSpot = (x: number, z: number, roadPad = 3.2): boolean => {
    // Keep strictly clear of sunken trench ground cutouts & S0 vaulted concourse interior
    if (x >= -19 && x <= 19 && z >= -176 && z <= -14) return false;
    if (x >= 322 && x <= 436 && z >= -344 && z <= -116) return false;
    // Keep Clock Tower base plinth clear
    if (Math.hypot(x - clockX, z - clockZ) < 11.5) return false;
    for (let i = 0; i < exclusions.length; i++) {
      if (pointInPolygon2D(exclusions[i], x, z)) return false;
    }
    return (
      isClearOfYotsubaRoads(route, x, 1.5, z, roadPad, 8.5) &&
      isClearOfYotsubaRoads(route, x, 6.5, z, roadPad, 8.5)
    );
  };

  // 1. Bounded Civic Plaza terrace corner ginkgos & clipped hedges around S5 & Clock Tower
  const plazaTerraces: readonly [number, number, number, number, number][] = [
    [clockX, clockZ, 0, 34, 34],
    [152, 82, 0.25, 28, 22],
    [110, 122, -0.35, 30, 24],
    [146, 158, 0.15, 32, 22],
    [82, 162, 0.0, 26, 20],
    [32, 146, 0.2, 24, 24],
    [194, 48, 0.0, 24, 22],
  ];
  for (let pi = 0; pi < plazaTerraces.length; pi++) {
    const [px, pz, pyaw, pw, pd] = plazaTerraces[pi];
    for (let t = 0; t < 4; t++) {
      const sx = t % 2 === 0 ? -1 : 1;
      const sz = t < 2 ? -1 : 1;
      const tx = px + Math.cos(pyaw) * (sx * (pw * 0.42)) + Math.sin(pyaw) * (sz * (pd * 0.42));
      const tz = pz - Math.sin(pyaw) * (sx * (pw * 0.42)) + Math.cos(pyaw) * (sz * (pd * 0.42));
      if (!isSafeSpot(tx, tz, 3.8)) continue;
      const h = yotsubaHash(tx, tz, 11 + t);
      const sc = 0.85 + h * 0.34;
      trees.push({
        x: tx,
        y: 0.14,
        z: tz,
        yaw: pyaw + t * 1.4,
        sx: sc,
        sy: sc * (0.95 + h * 0.22),
        sz: sc,
        color: AUTUMN_TREE_TINTS[(pi * 3 + t) % AUTUMN_TREE_TINTS.length],
        priority: t < 2,
      });
    }
  }

  // 2. Perimeter park & boulevard autumn ginkgo/zelkova avenue trees (S5/S6/S0 approaches)
  const parkSites: readonly [number, number][] = [
    [168, 108], [184, 96], [136, 72], [112, 86], [94, 104], [88, 134],
    [104, 152], [132, 174], [164, 178], [218, 164], [224, 118], [216, 82],
    [48, 128], [38, 102], [26, 74], [18, 42], [-22, 136], [-26, 98],
    [-28, 52], [-28, 12], [-34, -44], [-34, -108], [-34, -162],
    [256, 122], [272, 68], [284, 18], [168, 22], [122, 36], [76, 44],
    [212, -268], [244, -296], [186, -342],
  ];
  for (let i = 0; i < parkSites.length; i++) {
    const [tx, tz] = parkSites[i];
    if (!isSafeSpot(tx, tz, 4.2)) continue;
    const h = yotsubaHash(tx, tz, 29 + i);
    const sc = 0.86 + h * 0.42;
    trees.push({
      x: tx,
      y: 0.35,
      z: tz,
      yaw: h * Math.PI * 2,
      sx: sc,
      sy: sc * (0.92 + h * 0.28),
      sz: sc,
      color: AUTUMN_TREE_TINTS[i % AUTUMN_TREE_TINTS.length],
      priority: i % 2 === 0,
    });
    shrubs.push({
      x: tx + (h - 0.5) * 1.4,
      y: 0.16,
      z: tz + (0.5 - h) * 1.4,
      yaw: (1 - h) * Math.PI * 2,
      sx: 0.95,
      sy: 0.85,
      sz: 0.95,
      color: CIVIC_SHRUB_TINTS[i % CIVIC_SHRUB_TINTS.length],
    });
  }

  // 3. Framed roadside autumn ginkgos & clipped civic planter beds along S5 Plaza, S6 Return & S1 corners
  const edgeSpecs: readonly { id: string; step: number; offset: number; withTrees: boolean }[] = [
    { id: 's5PlazaChicane', step: 16, offset: 2.8, withTrees: true },
    { id: 's6TwilightReturn', step: 22, offset: 3.4, withTrees: true },
    { id: 's1ArcadeEsses', step: 28, offset: 3.6, withTrees: true },
  ];
  for (let ei = 0; ei < edgeSpecs.length; ei++) {
    const es = edgeSpecs[ei];
    const e = route.edgeById(es.id);
    if (!e) continue;
    for (let u = 18; u < e.length - 16; u += es.step) {
      const f = edgeFrame(e, u, 0.56, 0.56);
      if (Math.abs(f.y) > 0.6) continue;
      for (const side of [-1, 1] as const) {
        const lat = side * ((side < 0 ? f.leftOuter : f.rightOuter) + es.offset);
        const px = f.x + f.rx * lat;
        const pz = f.z + f.rz * lat;
        if (!isSafeSpot(px, pz, 2.4)) continue;
        const h = yotsubaHash(u, ei * 11 + side, 53);
        if (es.withTrees && isSafeSpot(px, pz, 3.2)) {
          const sc = 0.72 + h * 0.34;
          trees.push({
            x: px,
            y: es.id === 's5PlazaChicane' ? 0.68 : 0.10,
            z: pz,
            yaw: h * Math.PI * 2,
            sx: sc,
            sy: sc * (0.94 + h * 0.22),
            sz: sc,
            color: AUTUMN_TREE_TINTS[Math.floor(h * AUTUMN_TREE_TINTS.length)],
            priority: es.id === 's5PlazaChicane' && h < 0.55,
          });
        }
        shrubs.push({
          x: px + f.tx * 1.6,
          y: es.id === 's5PlazaChicane' ? 0.66 : 0.08,
          z: pz + f.tz * 1.6,
          yaw: (1 - h) * Math.PI * 2,
          sx: 0.85,
          sy: 0.78,
          sz: 0.85,
          color: CIVIC_SHRUB_TINTS[Math.floor(h * CIVIC_SHRUB_TINTS.length)],
        });
      }
    }
  }

  const treeMesh = buildInstancedFoliageMesh({
    name: 'yotsuba-autumn-trees',
    geometry: createJapaneseMapleGeometry(),
    instances: trees,
    low,
    lowKeepRatio: 0.45,
    materialOptions: {
      roughness: 0.84,
      dapple: 0.16,
      nightFillRgb: [0.16, 0.12, 0.07],
      cacheTag: 'yotsuba-autumn-tree',
    },
  });
  if (treeMesh) batches.customMeshes.push(treeMesh);

  const shrubMesh = buildInstancedFoliageMesh({
    name: 'yotsuba-plaza-shrubs',
    geometry: createGardenShrubClusterGeometry(),
    instances: shrubs,
    low,
    lowKeepRatio: 0.38,
    materialOptions: {
      roughness: 0.88,
      dapple: 0.12,
      nightFillRgb: [0.11, 0.14, 0.10],
      cacheTag: 'yotsuba-shrub',
    },
  });
  if (shrubMesh) batches.customMeshes.push(shrubMesh);
}
