// Node-safe district zoning, whole-footprint suppression, height-cap enforcement, and composed
// inner-bay downtown cluster pass for Kurogane Ridge.
// Leaves Shinkai Bay's deterministic cityPlan streams completely untouched.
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

/** Tests center + all four footprint corners against `r` (with optional outward pad) so oversized
 *  buildings cannot bleed across suppression or sightline boundaries. */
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

/** Returns true if a procedural building sits in Kurogane's mountain/sea/ridge rim where tall
 *  procedural skyscrapers must never intrude. */
function isMountainOrSeaRim(b: PlannedBuilding): boolean {
  const { cx, cz, row } = b;
  // North of the climb/gallery mountain spine or east over the bay/headland: keep natural mountain + open sea
  if (cz < -305 || cx > 8) return true;
  // Far west/southwest outer ocean & mountain flanks beyond the ridge expressway
  if (cx < -635) return true;
  // South of the marina/promenade headland
  if (cz > 365) return true;
  // Never allow generic row=2 skyline towers outside the composed inner-bay downtown basin
  if (row === 2 && (cx < -225 || cx > -48 || cz < -300 || cz > 20)) return true;
  // Inside the mountain ridge & village west of downtown: suppress any tall procedural row 0/1 towers
  if (cx < -220 && cz > -435 && cz < 220 && b.h > 13.5) return true;
  return false;
}

/** Curated architectural styles for Kurogane's downtown skyline: varied stone, concrete, graphite,
 *  and tech glass without monotonous blinding diagrid curtains. */
const DOWNTOWN_STYLES: readonly BuildingStyle[] = [2, 1, 15, 17, 0, 5, 19, 3, 18, 2, 16, 1, 0, 4];
const DOWNTOWN_ARCHS: readonly BuildingArchetype[] = [
  'podium', 'monolith', 'ziggurat', 'exoskeleton', 'monolith', 'cylinder', 'podium', 'twinBlade',
];

function styleForKuroganeBuilding(b: PlannedBuilding, index: number, inDowntown: boolean): {
  style?: BuildingStyle;
  archetype?: BuildingArchetype;
} {
  if (b.h <= 12.5) {
    // Low capped utility/support buildings: compact monoliths without tall spires/antennae
    return { archetype: 'monolith', style: index % 2 === 0 ? 1 : 2 };
  }
  if (inDowntown) {
    return {
      style: DOWNTOWN_STYLES[index % DOWNTOWN_STYLES.length],
      archetype: DOWNTOWN_ARCHS[index % DOWNTOWN_ARCHS.length],
    };
  }
  // Low/mid coastal skirt behind promenade: calm concrete, ceramic, stone & muted glass
  const skirtStyles: readonly BuildingStyle[] = [1, 5, 16, 17, 19, 2];
  return {
    style: skirtStyles[index % skirtStyles.length],
    archetype: b.h > 18 ? 'podium' : 'monolith',
  };
}

/**
 * Applies Kurogane Ridge's whole-footprint suppression, sightline height caps, mountain-rim
 * skyline clearance, and composed inner-bay downtown tower cluster after generic procedural planning.
 */
export function applyKuroganeDistrictPass(ctx: Ctx): void {
  const area = ctx.route.definition.kuroganeArea;
  if (!area) return;

  const { plan, grid, roads, route } = ctx;
  const cluster = area.downtownCluster;
  const clMidX = (cluster.minX + cluster.maxX) * 0.5;
  const clMidZ = (cluster.minZ + cluster.maxZ) * 0.5;

  // 1. Suppress procedural scatter inside authored zones and mountain/sea rim; cap footprints cleanly.
  const kept: PlannedBuilding[] = [];
  let styleIdx = 0;
  for (const b of plan.buildings) {
    if (isMountainOrSeaRim(b)) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r))) continue;

    let h = b.h;
    let capped = false;
    for (const cap of area.heightCaps) {
      if (footprintTouchesRect(b, cap)) {
        // Reserve ~2 m below cap for parapets/rooftop mechanicals so emitted top stays within budget
        h = Math.min(h, Math.max(4.5, cap.maxH - 1.5));
        capped = true;
      }
    }

    const inDowntown =
      b.cx >= cluster.minX && b.cx <= cluster.maxX && b.cz >= cluster.minZ && b.cz <= cluster.maxZ;

    if (inDowntown && !capped) {
      // Sculpt downtown silhouette: taller core near center, stepped lower shoulders on outer edges
      const nx = (b.cx - clMidX) / Math.max(1, (cluster.maxX - cluster.minX) * 0.5);
      const nz = (b.cz - clMidZ) / Math.max(1, (cluster.maxZ - cluster.minZ) * 0.5);
      const radial = Math.min(1, Math.hypot(nx, nz));
      const targetMax = cluster.maxH - radial * 24;
      const targetMin = cluster.minH - radial * 10;
      if (b.row >= 1) h = Math.max(targetMin, Math.min(targetMax, h));
      else h = Math.min(targetMax * 0.72, h);
    } else if (!inDowntown && b.cz > -25 && b.cz <= 360) {
      // Coastal skirt behind S6 promenade steps down toward marina/observatory
      const southCap = b.cz > 235 ? 13.0 : b.cz > 120 ? 16.5 : 19.5;
      h = Math.min(h, southCap);
    }

    const styled = styleForKuroganeBuilding({ ...b, h }, styleIdx++, inDowntown);
    kept.push({
      ...b,
      h,
      ...(styled.archetype ? { archetype: styled.archetype } : {}),
      ...(styled.style !== undefined ? { style: styled.style } : {}),
    });
  }
  plan.buildings = kept;

  // 2. Compose a varied inner-bay downtown cluster NW of S0/S6 so it reads as a distinct distant city.
  const water = route.definition.waterfront?.water;
  const wXs = water ? new Float64Array(water.map(p => p[0])) : null;
  const wZs = water ? new Float64Array(water.map(p => p[1])) : null;

  const rng = seededRandom(0x4b55524f);
  let added = 0;
  for (let tries = 0; tries < 280 && added < 16; tries++) {
    const x = cluster.minX + 12 + rng() * (cluster.maxX - cluster.minX - 24);
    const z = cluster.minZ + 14 + rng() * (cluster.maxZ - cluster.minZ - 28);
    if (wXs && wZs && polygonSignedDistance(wXs, wZs, x, z) <= 12) continue;

    const w = 15 + rng() * 11;
    const d = 15 + rng() * 11;
    const yaw = (rng() < 0.5 ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.1;
    const ax = Math.sin(yaw);
    const az = Math.cos(yaw);

    // Taper heights organically from center peak to varied edges (42..86 m)
    const nx = (x - clMidX) / Math.max(1, (cluster.maxX - cluster.minX) * 0.5);
    const nz = (z - clMidZ) / Math.max(1, (cluster.maxZ - cluster.minZ) * 0.5);
    const radial = Math.min(1, Math.hypot(nx, nz));
    const localMax = Math.max(cluster.minH + 8, cluster.maxH - radial * 26);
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
      district: 'downtown',
      seed: rng(),
      footprint: { cx: x, cz: z, ax, az, hu: w / 2, hv: d / 2 },
    };
    if (area.suppressRects.some(r => footprintTouchesRect(candidate, r, 2))) continue;

    const need = 10 + Math.max(w, d) * 0.5;
    if (roads.clearance(x, z, need + 1) < need) continue;
    // Extra spacing around each tower so the skyline breathes instead of forming one solid slab
    if (!rectPoints(x, z, ax, az, w / 2 + 3.5, d / 2 + 3.5, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;

    claim(grid, x, z, ax, az, w / 2 + 2.0, d / 2 + 2.0);
    const styled = styleForKuroganeBuilding(candidate, styleIdx++, true);
    plan.buildings.push({
      ...candidate,
      ...(styled.archetype ? { archetype: styled.archetype } : {}),
      ...(styled.style !== undefined ? { style: styled.style } : {}),
    });
    added++;
  }
}

/**
 * Drops random street trees & transit shelters from authored paddock & promenade hotel aprons.
 */
export function pruneKuroganeProps(ctx: Ctx): void {
  const area = ctx.route.definition.kuroganeArea;
  if (!area) return;
  ctx.plan.props = ctx.plan.props.filter(p => {
    if (p.kind === 'signal' || p.kind === 'chevron') return true;
    // S0 west paddock terrace
    if (p.x >= -54 && p.x <= -9 && p.z >= -245 && p.z <= -24) return false;
    // S6 west coastal hotels & cafés apron
    if (p.x >= -56 && p.x <= -9 && p.z >= 10 && p.z <= 355) return false;
    // S5b marina quay
    if (p.x >= -265 && p.x <= -145 && p.z >= 198 && p.z <= 398) return false;
    // East seawall banner strip (keep palms/signals, drop colliding bus shelters)
    if (p.kind === 'shelter' && p.x >= 9 && p.z >= -310 && p.z <= 260) return false;
    return true;
  });
}
