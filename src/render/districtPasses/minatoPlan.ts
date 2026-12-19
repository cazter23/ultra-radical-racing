// Node-safe district zoning, whole-footprint suppression, height-cap enforcement, and composed
// West Port Logistics Skyline for Course 3 ("Minato Freight & Interchange").
// Leaves Shinkai Bay and Kurogane Ridge cityPlan streams completely untouched.
import { rectPoints } from '../cityGrid';
import {
  BUILD_MASK,
  claim,
  polygonSignedDistance,
  seededRandom,
  type Ctx,
  type PlannedBuilding,
} from '../cityPlanning';
import type { BuildingArchetype } from '../buildingPrefabs';
import type { BuildingStyle } from '../buildingMaterials';
import type { KuroganeRect } from '../../track/route';

function footprintTouchesRect(b: PlannedBuilding, r: KuroganeRect, pad = 0): boolean {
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

/** Keeps open East/South harbour sea views, interchange sightlines, and GPU tri budget clean. */
function isHarbourWaterOrRim(b: PlannedBuilding): boolean {
  const { cx, cz, row } = b;
  // Open East Harbour & South Harbour / Control Tower headland: keep bespoke harbour kit only
  if (cx > 142 || cz > 255) return true;
  // Far North & far West horizon rim: avoid excessive off-horizon generic skyscrapers
  if (cz < -435 || cx < -460) return true;
  // Only allow composed row=2 towers inside the West Port Logistics Skyline zone
  if (row === 2 && (cx < -370 || cx > -138 || cz < -260 || cz > 165)) return true;
  return false;
}

// Daylight-crisp industrial concrete, stone, and cool port-office glazing (no heavy neon diagrids).
const PORT_STYLES: readonly BuildingStyle[] = [1, 2, 16, 17, 5, 19, 0, 15];
const PORT_ARCHS: readonly BuildingArchetype[] = ['monolith', 'podium', 'ziggurat', 'monolith', 'podium'];

function styleForMinatoBuilding(b: PlannedBuilding, index: number): {
  style: BuildingStyle;
  archetype: BuildingArchetype;
} {
  if (b.h <= 18) {
    return { archetype: 'monolith', style: index % 2 === 0 ? 1 : 2 };
  }
  return {
    style: PORT_STYLES[index % PORT_STYLES.length],
    archetype: PORT_ARCHS[index % PORT_ARCHS.length],
  };
}

/**
 * Applies Minato's whole-footprint suppression around authored harbour districts (S0 interchange,
 * S3 split & rail yard, S4 drydock, S5 quay jump, S6 control tower headland), enforces height caps,
 * and composes a clean West Port Logistics Skyline so the inland backdrop reads like a working port.
 */
export function applyMinatoDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.minatoArea;
  if (!area) return;

  const { plan, grid, roads, route } = ctx;
  const cluster = area.portSkyline;
  const water = route.definition.waterfront?.water;
  const wXs = water ? new Float64Array(water.map(p => p[0])) : null;
  const wZs = water ? new Float64Array(water.map(p => p[1])) : null;

  const kept: PlannedBuilding[] = [];
  let styleIdx = 0;
  for (const b of plan.buildings) {
    if (isHarbourWaterOrRim(b)) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r))) continue;
    if (wXs && wZs && polygonSignedDistance(wXs, wZs, b.cx, b.cz) <= 10) continue;

    let h = b.h;
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(6.0, cap.maxH - 1.5));
      }
    }
    h = Math.min(h, 46);

    const styled = styleForMinatoBuilding({ ...b, h }, styleIdx++);
    kept.push({
      ...b,
      h,
      archetype: styled.archetype,
      style: styled.style,
    });
  }
  plan.buildings = kept;

  // Compose a compact West Port Authority & Logistics Skyline (14 mid-rise port offices/silos)
  const clMidX = (cluster.minX + cluster.maxX) * 0.5;
  const clMidZ = (cluster.minZ + cluster.maxZ) * 0.5;
  const rng = seededRandom(0x4d494e41);
  let added = 0;
  for (let tries = 0; tries < 220 && added < 14; tries++) {
    const x = cluster.minX + 12 + rng() * (cluster.maxX - cluster.minX - 24);
    const z = cluster.minZ + 12 + rng() * (cluster.maxZ - cluster.minZ - 24);
    if (wXs && wZs && polygonSignedDistance(wXs, wZs, x, z) <= 14) continue;

    const w = 16 + rng() * 14;
    const d = 14 + rng() * 12;
    const yaw = rng() < 0.5 ? 0 : Math.PI * 0.5;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);

    const nx = (x - clMidX) / Math.max(1, (cluster.maxX - cluster.minX) * 0.5);
    const nz = (z - clMidZ) / Math.max(1, (cluster.maxZ - cluster.minZ) * 0.5);
    const radial = Math.min(1, Math.hypot(nx, nz));
    const localMax = Math.max(cluster.minH + 6, cluster.maxH - radial * 20);
    const h = cluster.minH + rng() * (localMax - cluster.minH);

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
      district: 'industrial',
      seed: rng(),
      footprint: { cx: x, cz: z, ax, az, hu: w / 2, hv: d / 2 },
    };
    if (area.suppressRects.some(r => footprintTouchesRect(candidate, r, 2))) continue;
    const need = 10 + Math.max(w, d) * 0.5;
    if (roads.clearance(x, z, need + 1) < need) continue;
    if (!rectPoints(x, z, ax, az, w / 2 + 4, d / 2 + 4, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;

    claim(grid, x, z, ax, az, w / 2 + 2.5, d / 2 + 2.5);
    const styled = styleForMinatoBuilding(candidate, styleIdx++);
    plan.buildings.push({
      ...candidate,
      archetype: styled.archetype,
      style: styled.style,
    });
    added++;
  }
}

/**
 * Strips suburban street trees and Neo-Tokyo transit shelters inside the active port terminals,
 * customs apron, drydock, and quay jump corridor so Minato reads as a crisp daylight freight port.
 */
export function pruneMinatoProps(ctx: Ctx): void {
  if (!ctx.route.definition.minatoArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'chevron' || p.kind === 'signal') return true;
    if (p.kind === 'shelter' || p.kind === 'palm' || p.kind === 'tree') return false;
    return true;
  });
}
