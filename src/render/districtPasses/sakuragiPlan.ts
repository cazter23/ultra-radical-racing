// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// daylight old-town skyline for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`).
// Keeps GPU tri count well under the <= 1.4M budget (target <= 950k tris).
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

// Warm daylight cream masonry, terracotta brick, and crisp contemporary canal-ward styles.
const SAKURAGI_STYLES: readonly BuildingStyle[] = [1, 2, 5, 16, 17, 0, 19, 15] as const;
const SAKURAGI_ARCHS: readonly BuildingArchetype[] = ['monolith', 'podium', 'ziggurat', 'monolith', 'podium'] as const;

function styleSakuragiBuilding(h: number, idx: number): {
  style: BuildingStyle;
  archetype: BuildingArchetype;
} {
  if (h <= 16) {
    return { archetype: 'monolith', style: idx % 2 === 0 ? 1 : 2 };
  }
  return {
    style: SAKURAGI_STYLES[idx % SAKURAGI_STYLES.length],
    archetype: SAKURAGI_ARCHS[idx % SAKURAGI_ARCHS.length],
  };
}

/**
 * Shapes Sakuragi's grounded sunlit old-town scale, keeps canal corridors & sunken cuttings clear,
 * and composes a clean distance-capped outer skyline (`<= 14` mid-rise towers >= 40 m off-road).
 */
export function applySakuragiDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.sakuragiArea;
  if (!area) return;

  const { plan, grid, roads, route } = ctx;
  const underpass = route.edgeById('canalUnderpass');
  const s6Return = route.edgeById('s6CanalReturn');

  const nearSunken = (x: number, z: number) => {
    if (underpass) {
      for (let i = 0; i < underpass.sampleCount; i += 3) {
        if (underpass.py[i] < -0.4 && Math.hypot(underpass.px[i] - x, underpass.pz[i] - z) < 20) return true;
      }
    }
    if (s6Return) {
      for (let i = 0; i < s6Return.sampleCount; i += 3) {
        if (s6Return.py[i] < -0.4 && Math.hypot(s6Return.px[i] - x, s6Return.pz[i] - z) < 20) return true;
      }
    }
    return false;
  };

  const kept: PlannedBuilding[] = [];
  let row1Count = 0;
  let styleIdx = 0;

  for (const b of plan.buildings) {
    if (b.row >= 2) continue;
    if (b.cx < -290 || b.cx > 550 || b.cz < -760 || b.cz > 400) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearSunken(b.cx, b.cz)) continue;

    // Keep row=0 street fronts lively and decimate row=1 to keep triangle counts well below budget.
    if (b.row === 1 && row1Count++ % 3 !== 0) continue;

    let h = Math.min(b.h, 24);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(6.5, cap.maxH - 1.5));
      }
    }

    const styled = styleSakuragiBuilding(h, styleIdx++);
    kept.push({ ...b, h, archetype: styled.archetype, style: styled.style });
  }

  plan.buildings = kept;

  // Compose a crisp distance-capped outer skyline (<= 14 sunlit urban towers >= 40 m off-road)
  const band = area.skylineBand;
  const rng = seededRandom(0x53414b55);
  let added = 0;
  for (let tries = 0; tries < 280 && added < 14; tries++) {
    const x = band.minX + 20 + rng() * (band.maxX - band.minX - 40);
    const z = band.minZ + 20 + rng() * (band.maxZ - band.minZ - 40);
    // Keep inner canal basin & Tram Depot sightline open
    if (x > -245 && x < 185 && z > -40 && z < 345) continue;
    if (roads.clearance(x, z, 44) < 40) continue;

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
    const styled = styleSakuragiBuilding(h, styleIdx++);
    plan.buildings.push({ ...candidate, archetype: styled.archetype, style: styled.style });
    added++;
  }
}

/**
 * Removes duplicate generic chevrons/palms (sakuragiKit emits backed chevrons on sharp corners)
 * and keeps the S0 parallel tramway, S2 Market Arcade canopy, and Main Canal basin clear of stray props.
 */
export function pruneSakuragiProps(ctx: Ctx): void {
  if (!ctx.route.definition.sakuragiArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'palm' || p.kind === 'chevron') return false;
    // Keep S0 West parallel tramway belt clear of sidewalk props
    if (p.x >= -20 && p.x <= -8 && p.z >= -205 && p.z <= -8) return false;
    // Keep S2 Market Arcade corridor clear of tall trees colliding with sun-canopy
    if (p.x >= 145 && p.x <= 255 && p.z >= -535 && p.z <= -345) return false;
    // Keep Main Canal basin (x = 18..58, z = -30..155) clear of random street props
    if (p.x >= 18 && p.x <= 58 && p.z >= -30 && p.z <= 155) return false;
    return true;
  });
  // Keep S0 tramway poles cleanly spaced by pruning lamps directly on the West tramway track
  ctx.plan.lamps = ctx.plan.lamps.filter(
    l => !(l.x >= -17 && l.x <= -9 && l.z >= -200 && l.z <= -10),
  );
  // Warm sunlit cream-gold evening street lamps
  for (const l of ctx.plan.lamps) l.hex = 0xffcf7a;
}
