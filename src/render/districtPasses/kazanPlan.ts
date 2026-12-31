// Node-safe K0 district zoning, whole-footprint suppression, height caps, and prop pruning
// for Course 8 ("Kazan Steelworks & Quarry", `c8-kazan-steelworks`).
// Strips Shinkai's heavy skyline towers & keeps the open-pit quarry, slag canal, and blast-furnace
// sightlines clean while holding GPU triangle count well under the <= 950k target.
import type { BuildingStyle } from '../buildingMaterials';
import type { Ctx, PlannedBuilding } from '../cityPlanning';
import { KAZAN_HARBOUR_WATER_POLY } from './kazanCommon';
import { footprintTouchesPoly, footprintTouchesRect, pointInPolyXZ } from '../circuitPlanHelpers';




// Heavy industrial steelworks & harbour warehouse facade styles
const KAZAN_STYLES: readonly BuildingStyle[] = [1, 2, 5, 16, 17] as const;

// Expanded open-pit basalt quarry rim zone covering S4 plunge, S5 hairpin (z -> 495), and S6 climb
// so zero generic y = 0 buildings or floating rim poles appear around the -8.0 m quarry amphitheatre.
const KAZAN_QUARRY_RIM_RECT = {
  id: 'open-pit-quarry-rim',
  minX: -540,
  maxX: 30,
  minZ: 60,
  maxZ: 590,
};

/**
 * Strips generic skyline towers and suppresses urban clutter inside the Foundry Yard, East Quarry Rim,
 * Furnace Split corridor, Open-Pit Quarry cutout, and Harbour Basin so bespoke steelworks landmarks own the horizon.
 */
export function applyKazanDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.kazanArea;
  if (!area) return;

  const cutouts = ctx.route.definition.groundCutouts ?? [];
  const kept: PlannedBuilding[] = [];
  let idx = 0;

  for (const b of ctx.plan.buildings) {
    // Strip all generic row=2 skyline towers (blast furnaces, crusher & cranes own the silhouette)
    if (b.row >= 2) continue;
    // Strip buildings touching any Kazan suppression rect, expanded quarry rim, open-pit cutout, or harbour water
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 3))) continue;
    if (footprintTouchesRect(b, KAZAN_QUARRY_RIM_RECT, 4)) continue;
    if (cutouts.some(poly => footprintTouchesPoly(b, poly))) continue;
    if (footprintTouchesPoly(b, KAZAN_HARBOUR_WATER_POLY)) continue;

    let h = Math.min(b.h, 14.0);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(6.0, cap.maxH - 1.0));
      }
    }

    kept.push({
      ...b,
      h,
      archetype: 'monolith',
      style: KAZAN_STYLES[idx++ % KAZAN_STYLES.length],
    });
  }

  ctx.plan.buildings = kept;
  // Strip any guessed generic Neo-Tokyo landmark towers (Twin Blast Furnaces, Crusher & Cranes own the horizon)
  ctx.plan.landmarks = [];
}

/**
 * Removes generic palms, duplicate chevrons (kazanKit emits backed directional chevrons), and
 * urban shelters/trees inside the quarry pit & Foundry Yard; tints remaining lamps warm sodium amber.
 */
export function pruneKazanProps(ctx: Ctx): void {
  const area = ctx.route.definition.kazanArea;
  if (!area) return;
  const cutouts = ctx.route.definition.groundCutouts ?? [];

  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'palm' || p.kind === 'chevron' || p.kind === 'tree' || p.kind === 'shelter') return false;
    if (p.x >= KAZAN_QUARRY_RIM_RECT.minX && p.x <= KAZAN_QUARRY_RIM_RECT.maxX && p.z >= KAZAN_QUARRY_RIM_RECT.minZ && p.z <= KAZAN_QUARRY_RIM_RECT.maxZ) return false;
    if (cutouts.some(poly => pointInPolyXZ(p.x, p.z, poly))) return false;
    if (pointInPolyXZ(p.x, p.z, KAZAN_HARBOUR_WATER_POLY)) return false;
    return true;
  });

  // Remove generic street lamps inside the sunken quarry pit/rim and right across the Foundry Yard crossing
  ctx.plan.lamps = ctx.plan.lamps.filter(l => {
    if (cutouts.some(poly => pointInPolyXZ(l.x, l.z, poly))) return false;
    if (l.x >= -520 && l.x <= 10 && l.z >= 160 && l.z <= 560) return false;
    if (l.x >= -20 && l.x <= 20 && l.z >= -245 && l.z <= -80) return false;
    return true;
  });

  for (const l of ctx.plan.lamps) l.hex = 0xffa63a;
}
