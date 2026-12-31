// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// golden-hour outer skyline for Course 5 ("Yotsuba Metro Circuit", `c5-yotsuba-metro`).
// Keeps GPU tri count well under the <= 1.4M budget (avoids Shinkai's 204+ procedural towers).
import type { BuildingStyle } from '../buildingMaterials';
import type { BuildingArchetype } from '../buildingPrefabs';
import { footprintTouchesRect, scatterSkylineBuildings } from '../circuitPlanHelpers';
import type { Ctx, PlannedBuilding } from '../cityPlanning';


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

  const { plan, route } = ctx;
  const trench = route.edgeById('trenchLower');

  const nearTrench = (x: number, z: number) => {
    if (!trench) return false;
    for (let i = 0; i < trench.sampleCount; i += 3) {
      if (Math.hypot(trench.px[i] - x, trench.pz[i] - z) < 22) return true;
    }
    return false;
  };

  const kept: PlannedBuilding[] = [];
  let styleIdx = 0;

  for (const b of plan.buildings) {
    // Strip all generic row=2 skyline towers (replaced by distance-capped outer skyline below)
    if (b.row >= 2) continue;
    // Strip buildings too far outside the compact circuit perimeter
    if (b.cx < -190 || b.cx > 550 || b.cz < -540 || b.cz > 320) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearTrench(b.cx, b.cz)) continue;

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

  // Compose a crisp, distance-capped outer golden-hour skyline (<= 20 towers >= 38 m off-road)
  const band = area.skylineBand;
  const styleIndex = { value: styleIdx };
  scatterSkylineBuildings({
    ctx,
    area,
    band,
    seed: 0x594f5453,
    maxTries: 380,
    maxAdded: 20,
    marginX: 18,
    marginZ: 18,
    acceptSite: (x, z) => {
      // Keep away from core inner loop center and keep S4 -> Clock Tower landing vista open
      if (x > 40 && x < 380 && z > -360 && z < 40) return false;
      if (x > 140 && x < 265 && z > 50 && z < 235) return false;
      return true;
    },
    roadPad: 42,
    widthMin: 18,
    widthMax: 32,
    depthMin: 18,
    depthMax: 32,
    height: (r, b) => b.minH + r * (b.maxH - b.minH),
    suppressPad: 4,
    gridPad: 5,
    claimPad: 3,
    styleIndex,
    style: styleYotsubaBuilding,
  });
}

/**
 * Removes duplicate generic chevrons (yotsubaKit emits crisp backed chevrons across all sharp corners)
 * and keeps the S0 Glass Concourse & S2 sunken trench corridor clear of generic street props.
 */
export function pruneYotsubaProps(ctx: Ctx): void {
  if (!ctx.route.definition.yotsubaArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    // Strip generic palms, boxy street trees (replaced by GPU-instanced autumn ginkgos) & duplicate chevrons
    if (p.kind === 'palm' || p.kind === 'tree' || p.kind === 'chevron') return false;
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
