// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// golden-hour outer skyline for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`).
// Keeps GPU tri count well under the <= 1.4M budget (avoids Shinkai's 204+ procedural towers).
import { rectPoints } from '../cityGrid';
import type { BuildingStyle } from '../buildingMaterials';
import type { BuildingArchetype } from '../buildingPrefabs';
import type { KuroganeRect } from '../../track/route';
import {
  BUILD_MASK,
  claim,
  seededRandom,
  type Ctx,
  type PlannedBuilding,
} from '../cityPlanning';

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

// Warm golden-hour stone, terracotta, slate-blue masonry & early-evening urban glass styles.
const YOTSUBA_STYLES: readonly BuildingStyle[] = [1, 2, 5, 16, 17, 19, 0, 15] as const;
const YOTSUBA_ARCHS: readonly BuildingArchetype[] = ['monolith', 'podium', 'ziggurat', 'monolith', 'podium'] as const;

function styleYotsubaBuilding(h: number, idx: number): {
  style: BuildingStyle;
  archetype: BuildingArchetype;
} {
  if (h <= 16) {
    return { archetype: 'monolith', style: idx % 2 === 0 ? 1 : 2 };
  }
  return {
    style: YOTSUBA_STYLES[idx % YOTSUBA_STYLES.length],
    archetype: YOTSUBA_ARCHS[idx % YOTSUBA_ARCHS.length],
  };
}

/**
 * Replaces Shinkai's heavy tower skyline with Harbour-friendly density + a distance-capped
 * outer skyline (`<= 20` composed golden-hour towers >= 38 m clear of roads & sightlines).
 */
export function applyYotsubaDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.yotsubaArea;
  if (!area) return;

  const { plan, grid, roads, route } = ctx;
  const trench = route.edgeById('trenchLower');

  const nearTrench = (x: number, z: number) => {
    if (!trench) return false;
    for (let i = 0; i < trench.sampleCount; i += 3) {
      if (Math.hypot(trench.px[i] - x, trench.pz[i] - z) < 22) return true;
    }
    return false;
  };

  const kept: PlannedBuilding[] = [];
  let row1Count = 0;
  let styleIdx = 0;

  for (const b of plan.buildings) {
    // Strip all generic row=2 skyline towers (replaced by distance-capped outer skyline below)
    if (b.row >= 2) continue;
    // Strip buildings too far outside the compact 450 m circuit footprint
    if (b.cx < -110 || b.cx > 500 || b.cz < -500 || b.cz > 260) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearTrench(b.cx, b.cz)) continue;

    // Keep row=0 street fronts tight & vivid, and decimate row=1 to safeguard tri/overdraw budget
    if (b.row === 1 && row1Count++ % 3 !== 0) continue;

    let h = Math.min(b.h, 28);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(6.5, cap.maxH - 1.5));
      }
    }

    const styled = styleYotsubaBuilding(h, styleIdx++);
    kept.push({
      ...b,
      h,
      archetype: styled.archetype,
      style: styled.style,
    });
  }

  plan.buildings = kept;

  // Compose a crisp, distance-capped outer golden-hour skyline (<= 14 towers >= 38 m off-road)
  const band = area.skylineBand;
  const rng = seededRandom(0x594f5453);
  let added = 0;
  for (let tries = 0; tries < 260 && added < 14; tries++) {
    const x = band.minX + 18 + rng() * (band.maxX - band.minX - 36);
    const z = band.minZ + 18 + rng() * (band.maxZ - band.minZ - 36);
    // Keep away from core inner loop center and keep S4 -> Clock Tower landing vista open
    if (x > 40 && x < 380 && z > -360 && z < 40) continue;
    if (x > 140 && x < 265 && z > 50 && z < 235) continue;
    if (roads.clearance(x, z, 42) < 38) continue;

    const w = 18 + rng() * 14;
    const d = 18 + rng() * 14;
    const yaw = rng() < 0.5 ? 0 : Math.PI * 0.5;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);
    const h = band.minH + rng() * (band.maxH - band.minH);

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
    if (area.suppressRects.some(r => footprintTouchesRect(candidate, r, 4))) continue;
    if (!rectPoints(x, z, ax, az, w / 2 + 5, d / 2 + 5, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;

    claim(grid, x, z, ax, az, w / 2 + 3, d / 2 + 3);
    const styled = styleYotsubaBuilding(h, styleIdx++);
    plan.buildings.push({
      ...candidate,
      archetype: styled.archetype,
      style: styled.style,
    });
    added++;
  }
}

/**
 * Removes duplicate generic chevrons (yotsubaKit emits crisp backed chevrons across all sharp corners)
 * and keeps the S0 Glass Concourse & S2 sunken trench corridor clear of generic street props.
 */
export function pruneYotsubaProps(ctx: Ctx): void {
  if (!ctx.route.definition.yotsubaArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'palm' || p.kind === 'chevron') return false;
    // Keep S0 concourse floor clear of sidewalk shelters/trees that conflict with arched steel piers
    if (p.x >= -20 && p.x <= 20 && p.z >= -180 && p.z <= -10) return false;
    // Keep S2 sunken cutting corridor clear of random tree props
    if (p.x >= 320 && p.x <= 435 && p.z >= -340 && p.z <= -120) return false;
    return true;
  });
  // Remove generic street lamps inside S0 Glass Concourse (overhead arch luminaires already light it)
  ctx.plan.lamps = ctx.plan.lamps.filter(
    l => !(l.x >= -16 && l.x <= 16 && l.z >= -172 && l.z <= -18),
  );
  // Tint urban street lamps warm golden-amber
  for (const l of ctx.plan.lamps) l.hex = 0xffbe68;
}
