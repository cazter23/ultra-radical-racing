// Node-safe district zoning, whole-footprint suppression, and canyon-rim prop pruning for
// Arashi Dam & Canyon (`c4-arashi-dam`). Leaves Shinkai Bay and Kurogane Ridge streams untouched.
import type { KuroganeRect } from '../../track/route';
import type { BuildingStyle } from '../buildingMaterials';
import type { BuildingArchetype } from '../buildingPrefabs';
import type { Ctx, PlannedBuilding } from '../cityPlanning';

/** Tests center + all four footprint corners against `r` so oversized lots never bleed into the gorge. */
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

const CANYON_UTILITY_STYLES: readonly BuildingStyle[] = [1, 2, 16, 17] as const;

/**
 * Clears generic Neo-Tokyo city scatter from the Arashi Dam gorge, reservoir, tunnel massif,
 * and spillway sightline corridor, and caps any distant valley utility structures strictly low
 * so volcanic cliffs, the Concrete Arch Dam, Powerhouse, and 68 m Relay Mast own the twilight horizon.
 */
export function applyArashiDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.arashiArea;
  if (!area) return;

  const { plan } = ctx;
  const kept: PlannedBuilding[] = [];
  let idx = 0;

  for (const b of plan.buildings) {
    // Drop generic skyline towers (row 2) completely — this is a volcanic mountain canyon, not downtown.
    if (b.row >= 2) continue;
    // Drop any building whose footprint touches an authored gorge/dam/tunnel/reservoir suppression zone.
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 4))) continue;

    let h = Math.min(b.h, 11.0);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(4.5, cap.maxH - 1.5));
      }
    }
    const archetype: BuildingArchetype = 'monolith';
    const style = CANYON_UTILITY_STYLES[idx++ % CANYON_UTILITY_STYLES.length];
    kept.push({ ...b, h, archetype, style });
  }

  plan.buildings = kept;
}

/**
 * Strips generic coastal/urban street furniture (palms, bus shelters, traffic signals, street trees)
 * from Arashi Dam's alpine gorge while preserving backed directional corner chevrons.
 */
export function pruneArashiProps(ctx: Ctx): void {
  if (!ctx.route.definition.arashiArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => p.kind === 'chevron');
  // Tint planned ground-level street lamps warm sodium amber on Arashi Dam.
  for (const l of ctx.plan.lamps) l.hex = 0xffae4a;
}
