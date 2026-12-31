// Strictly Node-safe shared helpers for per-circuit city planning passes.
// Zero Three.js/DOM imports. Keeps seededRandom consumption order unchanged.
import type { AreaRect, AreaSkylineBand, CircuitAreaRules, XZ } from '../track/route';
import { BUILD_MASK, claim, seededRandom, type Ctx, type PlannedBuilding } from './cityPlanning';
import { rectPoints } from './cityGrid';
import type { BuildingArchetype } from './buildingPrefabs';
import type { BuildingStyle } from './buildingMaterials';

/** Tests center + all four footprint corners against `r` (with optional outward pad) so oversized
 *  buildings cannot bleed across suppression or sightline boundaries. */
export function footprintTouchesRect(b: PlannedBuilding, r: AreaRect, pad = 0): boolean {
  const f = b.footprint;
  const rx = -f.az;
  const rz = f.ax;
  const minX = r.minX - pad;
  const maxX = r.maxX + pad;
  const minZ = r.minZ - pad;
  const maxZ = r.maxZ + pad;
  const check = (x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  if (check(f.cx, f.cz)) return true;
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      const px = f.cx + f.ax * (su * f.hu) + rx * (sv * f.hv);
      const pz = f.cz + f.az * (su * f.hu) + rz * (sv * f.hv);
      if (check(px, pz)) return true;
    }
  }
  return false;
}

/** Ray-casting 2D point-in-polygon test in XZ coordinates. */
export function pointInPolyXZ(x: number, z: number, poly: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Tests center + all four footprint corners against a closed XZ polygon. */
export function footprintTouchesPoly(b: PlannedBuilding, poly: readonly XZ[]): boolean {
  const f = b.footprint;
  const rx = -f.az;
  const rz = f.ax;
  if (pointInPolyXZ(f.cx, f.cz, poly)) return true;
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      const px = f.cx + f.ax * (su * f.hu) + rx * (sv * f.hv);
      const pz = f.cz + f.az * (su * f.hu) + rz * (sv * f.hv);
      if (pointInPolyXZ(px, pz, poly)) return true;
    }
  }
  return false;
}

export interface SkylineScatterOptions {
  ctx: Ctx;
  area: CircuitAreaRules;
  band: AreaSkylineBand;
  seed: number;
  maxTries: number;
  maxAdded: number;
  /** Horizontal inset from the band edges for candidate centre x/z. */
  marginX: number;
  marginZ: number;
  /** Return false to reject a candidate before any further PRNG draws. */
  acceptSite: (x: number, z: number) => boolean;
  /** Road clearance check radius (accepts when `roads.clearance(pad) >= pad - 4`). */
  roadPad: number;
  widthMin: number;
  widthMax: number;
  depthMin: number;
  depthMax: number;
  /** Draws height from PRNG in the exact original order (`rng()` consumed once). */
  height: (r: number, band: AreaSkylineBand) => number;
  suppressPad: number;
  gridPad: number;
  claimPad: number;
  styleIndex: { value: number };
  style: (h: number, index: number) => { style: BuildingStyle; archetype: BuildingArchetype };
}

/**
 * Shared distance-capped outer-skyline scatter loop for C5–C7 district passes.
 * Preserves the exact `seededRandom` call order of each original pass.
 */
export function scatterSkylineBuildings(opts: SkylineScatterOptions): void {
  const { ctx, area, band } = opts;
  const { plan, grid, roads } = ctx;
  const rng = seededRandom(opts.seed);
  let added = 0;
  for (let tries = 0; tries < opts.maxTries && added < opts.maxAdded; tries++) {
    const x = band.minX + opts.marginX + rng() * (band.maxX - band.minX - opts.marginX * 2);
    const z = band.minZ + opts.marginZ + rng() * (band.maxZ - band.minZ - opts.marginZ * 2);
    if (!opts.acceptSite(x, z)) continue;
    if (roads.clearance(x, z, opts.roadPad) < opts.roadPad - 4) continue;

    const w = opts.widthMin + rng() * (opts.widthMax - opts.widthMin);
    const d = opts.depthMin + rng() * (opts.depthMax - opts.depthMin);
    const yaw = rng() < 0.5 ? 0 : Math.PI * 0.5;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    const h = opts.height(rng(), band);

    const candidate: PlannedBuilding = {
      kind: 'building',
      cx: x,
      cz: z,
      y0: 0,
      yaw,
      tx: ax,
      tz: az,
      nx: -az,
      nz: ax,
      w,
      d,
      h,
      row: 2,
      district: 'downtown',
      seed: rng(),
      footprint: { cx: x, cz: z, ax, az, hu: w / 2, hv: d / 2 },
    };
    if (area.suppressRects.some(r => footprintTouchesRect(candidate, r, opts.suppressPad))) continue;
    if (!rectPoints(x, z, ax, az, w / 2 + opts.gridPad, d / 2 + opts.gridPad, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;

    claim(grid, x, z, ax, az, w / 2 + opts.claimPad, d / 2 + opts.claimPad);
    const styled = opts.style(h, opts.styleIndex.value++);
    plan.buildings.push({
      ...candidate,
      archetype: styled.archetype,
      style: styled.style,
    });
    added++;
  }
}
