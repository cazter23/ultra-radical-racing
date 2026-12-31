// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// daylight old-town skyline for Course 7 ("Sakuragi Old Town & Canal", `c7-sakuragi-canal`).
// Keeps GPU tri count well under the <= 1.4M budget (target <= 950k tris).
import type { BuildingStyle } from '../buildingMaterials';
import type { BuildingArchetype } from '../buildingPrefabs';
import { footprintTouchesRect, scatterSkylineBuildings } from '../circuitPlanHelpers';
import type { Ctx, PlannedBuilding } from '../cityPlanning';


// Heritage daylight stone, sandstone, terracotta brick, and warm classic hotel styles (no futuristic neon glass).
const SAKURAGI_STYLES: readonly BuildingStyle[] = [15, 16, 17, 19, 5, 1, 18, 16] as const;
const SAKURAGI_ARCHS: readonly BuildingArchetype[] = ['monolith', 'podium', 'ziggurat', 'monolith', 'podium'] as const;

function styleSakuragiBuilding(h: number, idx: number): {
  style: BuildingStyle;
  archetype: BuildingArchetype;
} {
  if (h <= 16) {
    return { archetype: 'monolith', style: idx % 2 === 0 ? 15 : 16 };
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

  const { plan, route } = ctx;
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
  let styleIdx = 0;

  for (const b of plan.buildings) {
    if (b.row >= 2) continue;
    if (b.cx < -290 || b.cx > 550 || b.cz < -760 || b.cz > 400) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearSunken(b.cx, b.cz)) continue;
    // Keep Pagoda wooded hill & its sightline corridor from J1/S1 and S6 Canal Return free of generic modern boxes
    if (b.cx >= 16 && b.cx <= 104 && b.cz >= -428 && b.cz <= -265) continue;
    // Keep rooftop panorama between canalOverpass and s5DrawbridgeJump clear of tall modern blocks
    if (b.cx >= 120 && b.cx <= 290 && b.cz >= -130 && b.cz <= 40 && b.h > 11.5) continue;

    let h = Math.min(b.h, 15.5);
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        h = Math.min(h, Math.max(6.5, cap.maxH - 1.5));
      }
    }

    const styled = styleSakuragiBuilding(h, styleIdx++);
    kept.push({ ...b, h, archetype: styled.archetype, style: styled.style });
  }

  plan.buildings = kept;

  // Keep outer skyline restrained & heritage-scaled (<= 5 low mid-rise roofs, zero tall modern glass slabs)
  const band = area.skylineBand;
  const styleIndex = { value: styleIdx };
  scatterSkylineBuildings({
    ctx,
    area,
    band,
    seed: 0x53414b55,
    maxTries: 240,
    maxAdded: 5,
    marginX: 20,
    marginZ: 20,
    acceptSite: (x, z) => {
      // Keep inner canal basin, Pagoda hill & Tram Depot sightline completely open
      if (x > -245 && x < 185 && z > -40 && z < 345) return false;
      if (x > -20 && x < 145 && z > -460 && z < -240) return false;
      return true;
    },
    roadPad: 44,
    widthMin: 18,
    widthMax: 32,
    depthMin: 18,
    depthMax: 32,
    height: (r, b) => Math.min(26, b.minH * 0.72 + r * 8),
    suppressPad: 4,
    gridPad: 5,
    claimPad: 3,
    styleIndex,
    style: styleSakuragiBuilding,
  });
}

/**
 * Removes duplicate generic chevrons/palms (sakuragiKit emits backed chevrons on sharp corners)
 * and keeps the S0 parallel tramway, S2 Market Arcade canopy, and Main Canal basin clear of stray props.
 */
export function pruneSakuragiProps(ctx: Ctx): void {
  if (!ctx.route.definition.sakuragiArea) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    // Strip all generic street trees, palms, chevrons & shelters (C7 uses cohesive sculpted Japanese instanced foliage)
    if (p.kind === 'palm' || p.kind === 'chevron' || p.kind === 'shelter' || p.kind === 'tree') return false;
    if (p.x >= -20 && p.x <= -8 && p.z >= -205 && p.z <= -8) return false;
    // Keep S2 Market Arcade corridor clear of tall trees colliding with lantern & cloth canopy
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
