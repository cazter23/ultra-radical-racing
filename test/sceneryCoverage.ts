import { expect } from 'vitest';
import type { NetworkRoute } from '../src/track/NetworkRoute';
import type { CityBatches } from '../src/render/cityKit';
import { SHINKAI_ONLY_GANTRY_VARIANTS } from '../src/render/cityProps';
import type { NetworkCityPlan } from '../src/render/cityPlan';
import type { NetworkDecorPlan } from '../src/render/networkDecor';
import { edgeFrame } from '../src/render/cityPlanning';

export interface OpenViewRange {
  readonly edge: string;
  readonly side: -1 | 1;
  readonly fromU: number;
  readonly toU: number;
}

export interface SceneryQualityOptions {
  /** Check left and right flanks independently (respecting `openViewRanges`). */
  checkFlanks?: boolean;
  /** Intentional ocean, bay, or canyon overlook ranges exempt from single-flank checks. */
  openViewRanges?: readonly OpenViewRange[];
  /** Exclude terrain/water/apron meshes so bare cliffs cannot mask empty roadsides. */
  ignoreTerrainMeshes?: boolean;
  /** Minimum unique painted atlas tiles on non-terrain Harbour meshes. */
  minAtlasTiles?: number;
  /** Hard WebGL texture height cap in pixels (default 4096 when set). */
  maxAtlasHeightPx?: number;
  /** Reject Shinkai/Akiba-specific gantry variants on C2+ circuits. */
  forbidShinkaiSigns?: boolean;
  /** Optional decor plan for sign-leak & foreground prop checks. */
  decorPlan?: NetworkDecorPlan | null;
  /** Living-world minimums (verified when counts are supplied). */
  minParkedCars?: number;
  parkedCarsCount?: number;
  minSpectators?: number;
  spectatorsCount?: number;
}

function isOpenView(ranges: readonly OpenViewRange[] | undefined, edgeId: string, side: -1 | 1, u: number): boolean {
  if (!ranges) return false;
  return ranges.some(r => r.edge === edgeId && r.side === side && u >= r.fromU && u <= r.toU);
}

function isTerrainMeshName(name: string): boolean {
  return /terrain|water|sea|bay|apron|horizon/i.test(name) && !/structure|dam|bridge|pier|wall/i.test(name);
}

// Approximate visible mass, excluding the road, markings, lamps and sky.
// A lone mast shouldn't qualify as a whole neighbourhood. Bin rooflines and
// terrain into distinct 8 m cells, including the custom structures on each route.
export function checkSceneryCoverage(
  route: NetworkRoute,
  plan: NetworkCityPlan,
  batches: CityBatches,
  options: boolean | SceneryQualityOptions = false,
) {
  const opts: SceneryQualityOptions = typeof options === 'boolean' ? { checkFlanks: options } : options;
  const checkFlanks = opts.checkFlanks ?? false;
  const heights = new Map<number, number>();
  const key = (x: number, z: number) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);

  function mark(x: number, y: number, z: number) {
    if (y < 4) return;
    const id = key(x, z);
    if (y > (heights.get(id) ?? 0)) heights.set(id, y);
  }

  for (const b of plan.buildings) mark(b.cx, b.h + b.y0, b.cz);
  for (const mesh of batches.customMeshes) {
    if (opts.ignoreTerrainMeshes && isTerrainMeshName(mesh.name || '')) continue;
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) mark(p.getX(i), p.getY(i), p.getZ(i));
  }

  const gaps: string[] = [];
  for (const e of route.compiledEdges) {
    let empty = 0;
    const flankGap = [0, 0];
    for (let u = 0; u < e.length; u += 20) {
      const f = edgeFrame(e, u, 0, 0);
      let covered = false;
      for (const side of [-1, 1] as const) {
        const cells = new Set<number>();
        const start = (side < 0 ? f.leftOuter : f.rightOuter) + 6;
        for (let lat = start; lat <= 100; lat += 5) {
          for (let along = -10; along <= 55; along += 5) {
            const id = key(f.x + side * lat * f.rx + along * f.tx, f.z + side * lat * f.rz + along * f.tz);
            if ((heights.get(id) ?? 0) >= Math.max(4, f.y - 5)) cells.add(id);
          }
        }
        if (cells.size >= 6) covered = true;
        if (checkFlanks) {
          const idx = side < 0 ? 0 : 1;
          const open = isOpenView(opts.openViewRanges, e.id, side, u);
          flankGap[idx] = cells.size >= 6 || open ? 0 : flankGap[idx] + 20;
          if (flankGap[idx] === 140) {
            gaps.push(`${e.id} ${side < 0 ? 'left' : 'right'} near ${u - 120} m`);
          }
        }
      }
      empty = covered ? 0 : empty + 20;
      if (empty === 80) gaps.push(`${e.id} near ${u - 60} m`);
    }
  }
  expect(gaps, 'Long stretches lacking substantial scenery').toEqual([]);

  // Anti-slop quality gates (atlas variety, WebGL 4096 px cap, Shinkai sign leaks, living world)
  if (opts.minAtlasTiles !== undefined || opts.maxAtlasHeightPx !== undefined) {
    let paintedTiles = 0;
    let maxHeightPx = 0;
    for (const mesh of batches.customMeshes) {
      if (isTerrainMeshName(mesh.name || '')) continue;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const img = (mat as { map?: { image?: { height?: number } } } | undefined)?.map?.image;
      if (img?.height) maxHeightPx = Math.max(maxHeightPx, img.height);
      const tiles = mesh.geometry.userData?.tiles as readonly string[] | undefined;
      if (tiles) paintedTiles += tiles.filter(Boolean).length;
    }
    if (opts.minAtlasTiles !== undefined) {
      expect(paintedTiles, 'Circuit lacks unique painted atlas tiles').toBeGreaterThanOrEqual(opts.minAtlasTiles);
    }
    if (opts.maxAtlasHeightPx !== undefined && maxHeightPx > 0) {
      expect(maxHeightPx, 'Circuit atlas exceeds WebGL max texture height').toBeLessThanOrEqual(opts.maxAtlasHeightPx);
    }
  }

  if (opts.forbidShinkaiSigns) {
    const leaks: string[] = [];
    for (const g of batches.gantrySigns) {
      if (SHINKAI_ONLY_GANTRY_VARIANTS.has(g.variant)) leaks.push(`gantry:${g.variant}`);
    }
    if (opts.decorPlan) {
      for (const s of opts.decorPlan.signs) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(s.variant)) leaks.push(`sign:${s.junctionId}/${s.edgeId}:${s.variant}`);
      }
      for (const f of opts.decorPlan.forks) {
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.leftVariant)) leaks.push(`forkL:${f.junctionId}:${f.leftVariant}`);
        if (SHINKAI_ONLY_GANTRY_VARIANTS.has(f.rightVariant)) leaks.push(`forkR:${f.junctionId}:${f.rightVariant}`);
      }
    }
    expect(leaks, 'Non-Shinkai circuit emitted Shinkai/Akiba-specific route signs').toEqual([]);
  }

  if (opts.minParkedCars !== undefined && opts.parkedCarsCount !== undefined) {
    expect(opts.parkedCarsCount, 'Too few parked cars for living-world feel').toBeGreaterThanOrEqual(opts.minParkedCars);
  }
  if (opts.minSpectators !== undefined && opts.spectatorsCount !== undefined) {
    expect(opts.spectatorsCount, 'Too few spectators for living-world feel').toBeGreaterThanOrEqual(opts.minSpectators);
  }
}
