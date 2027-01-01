// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// golden-hour bay skyline for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Keeps GPU tri count well under the <= 1.4M budget and leaves East Tokyo Bay open to water.
import type { BuildingStyle } from '../buildingMaterials';
import type { BuildingArchetype } from '../buildingPrefabs';
import { footprintTouchesRect, scatterSkylineBuildings } from '../circuitPlanHelpers';
import type { Ctx, PlannedBuilding } from '../cityPlanning';


// Coastal bayfront glass towers, warm golden-hour industrial slabs & reclaimed-island warehouses.
const TATSUMI_STYLES: readonly BuildingStyle[] = [0, 5, 15, 16, 17, 19, 1, 2] as const;
const TATSUMI_ARCHS: readonly BuildingArchetype[] = ['monolith', 'podium', 'ziggurat', 'monolith', 'podium'] as const;

function styleTatsumiBuilding(h: number, idx: number): {
  style: BuildingStyle;
  archetype: BuildingArchetype;
} {
  if (h <= 18) {
    return { archetype: 'monolith', style: idx % 2 === 0 ? 16 : 1 };
  }
  return {
    style: TATSUMI_STYLES[idx % TATSUMI_STYLES.length],
    archetype: TATSUMI_ARCHS[idx % TATSUMI_ARCHS.length],
  };
}

/**
 * Replaces Shinkai's heavy tower skyline with bay-expressway density:
 * - Zero buildings in East Tokyo Bay (`x >= 20`) or inside S2/S3/S5 suppression corridors
 * - Capped row=0/row=1 industrial/waterfront buildings on reclaimed-island flanks
 * - Distance-capped West downtown bay skyline (`<= 14` composed towers >= 42 m off-road)
 */
export function applyTatsumiDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.tatsumiArea;
  if (!area) return;

  const { plan, route } = ctx;
  const tube = route.edgeById('s3ImmersedTube');

  const nearTube = (x: number, z: number) => {
    if (!tube) return false;
    for (let i = 0; i < tube.sampleCount; i += 4) {
      if (Math.hypot(tube.px[i] - x, tube.pz[i] - z) < 28) return true;
    }
    return false;
  };

  const kept: PlannedBuilding[] = [];
  let styleIdx = 0;

  for (const b of plan.buildings) {
    if (b.row >= 2) continue;
    // Keep East bay & South bay airport vista completely open
    if (b.cx >= 16) continue;
    if (b.cx < -880 || b.cz < -560 || b.cz > 328) continue;
    if (b.cz > 270 && b.cx > -165) continue;
    if (footprintTouchesRect(b, { id: 'bay-straight-utility-reservation', minX: -43, maxX: 16, minZ: -312, maxZ: 15 })) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearTube(b.cx, b.cz)) continue;


    let h = Math.min(b.h, 24);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(7.0, cap.maxH - 1.5));
      }
    }

    const styled = styleTatsumiBuilding(h, styleIdx++);
    kept.push({
      ...b,
      h,
      archetype: styled.archetype,
      style: styled.style,
    });
  }

  plan.buildings = kept;
  // Suppress generic Shinkai skytubes/monorails & guessed megaGate/expoDome proxies on Tatsumi Wangan
  plan.overheads = [];
  plan.landmarks = [];

  // Compose a crisp, distance-capped West golden-hour downtown bay skyline (<= 14 towers >= 42 m off-road)
  const band = area.skylineBand;
  const styleIndex = { value: styleIdx };
  scatterSkylineBuildings({
    ctx,
    area,
    band,
    seed: 0x54415453,
    maxTries: 280,
    maxAdded: 14,
    marginX: 20,
    marginZ: 20,
    acceptSite: (x, z) => {
      if (x > -55) return false;
      if (nearTube(x, z)) return false;
      return true;
    },
    roadPad: 46,
    widthMin: 20,
    widthMax: 36,
    depthMin: 20,
    depthMax: 36,
    height: (r, b) => b.minH + r * (b.maxH - b.minH),
    suppressPad: 6,
    gridPad: 6,
    claimPad: 4,
    styleIndex,
    style: styleTatsumiBuilding,
  });
}

/**
 * Removes duplicate generic chevrons/palms (tatsumiKit emits crisp backed chevrons on all R <= 65 m bends)
 * and keeps the S0 bay embankment, S3 depressed corridor, and S5 ETC/PA plazas clear of stray street props.
 */
export function pruneTatsumiProps(ctx: Ctx): void {
  if (!ctx.route.definition.tatsumiArea) return;
  const tube = ctx.route.edgeById('s3ImmersedTube');
  const nearTube = (x: number, z: number) => {
    if (!tube) return false;
    for (let i = 0; i < tube.sampleCount; i += 5) {
      if (Math.hypot(tube.px[i] - x, tube.pz[i] - z) < 20) return true;
    }
    return false;
  };
  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'palm' || p.kind === 'chevron' || p.kind === 'tree') return false;
    if (p.x > 16 || p.z > 335) return false; // Keep East/South bay water clear of sidewalk props
    if (nearTube(p.x, p.z)) return false;
    // Keep S5 split/rejoin & PA/ETC plaza zones clear of random shelters/trees
    if (p.x >= -520 && p.x <= -135 && p.z >= 170 && p.z <= 350) return false;
    return true;
  });
  // Keep lamps out of East bay ocean and S3 sunken tube cutting; tint remaining expressway lamps golden-amber
  ctx.plan.lamps = ctx.plan.lamps.filter(l => l.x <= 18 && !nearTube(l.x, l.z));
  for (const l of ctx.plan.lamps) l.hex = 0xffbe5a;
}
