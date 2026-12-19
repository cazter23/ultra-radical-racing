// Node-safe district zoning, whole-footprint suppression, height caps, and distance-capped
// golden-hour bay skyline for Course 6 ("Tatsumi Wangan Loop", `c6-tatsumi-wangan`).
// Keeps GPU tri count well under the <= 1.4M budget and leaves East Tokyo Bay open to water.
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

  const { plan, grid, roads, route } = ctx;
  const tube = route.edgeById('s3ImmersedTube');

  const nearTube = (x: number, z: number) => {
    if (!tube) return false;
    for (let i = 0; i < tube.sampleCount; i += 4) {
      if (Math.hypot(tube.px[i] - x, tube.pz[i] - z) < 28) return true;
    }
    return false;
  };

  const kept: PlannedBuilding[] = [];
  let row0Count = 0;
  let row1Count = 0;
  let styleIdx = 0;

  for (const b of plan.buildings) {
    if (b.row >= 2) continue;
    // Keep East bay completely open for sunset ocean & S1 Rainbow Viaduct vista
    if (b.cx >= 16) continue;
    if (b.cx < -880 || b.cz < -560 || b.cz > 410) continue;
    if (area.suppressRects.some(r => footprintTouchesRect(b, r, 2))) continue;
    if (nearTube(b.cx, b.cz)) continue;

    // Keep reclaimed-island density crisp and tri-friendly (avoid dense city canyon clutter on a bay expressway)
    if (b.row === 0 && row0Count++ % 2 !== 0) continue;
    if (b.row === 1 && row1Count++ % 4 !== 0) continue;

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
  const rng = seededRandom(0x54415453);
  let added = 0;
  for (let tries = 0; tries < 280 && added < 14; tries++) {
    const x = band.minX + 20 + rng() * (band.maxX - band.minX - 40);
    const z = band.minZ + 20 + rng() * (band.maxZ - band.minZ - 40);
    if (x > -55) continue;
    if (nearTube(x, z)) continue;
    if (roads.clearance(x, z, 46) < 42) continue;

    const w = 20 + rng() * 16;
    const d = 20 + rng() * 16;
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
    if (area.suppressRects.some(r => footprintTouchesRect(candidate, r, 6))) continue;
    if (!rectPoints(x, z, ax, az, w / 2 + 6, d / 2 + 6, (px, pz) => !grid.has(px, pz, BUILD_MASK))) continue;

    claim(grid, x, z, ax, az, w / 2 + 4, d / 2 + 4);
    const styled = styleTatsumiBuilding(h, styleIdx++);
    plan.buildings.push({
      ...candidate,
      archetype: styled.archetype,
      style: styled.style,
    });
    added++;
  }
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
    if (p.kind === 'palm' || p.kind === 'chevron') return false;
    if (p.x > 16) return false; // Keep East bay water clear of sidewalk props
    if (nearTube(p.x, p.z)) return false;
    // Keep S5 split/rejoin & PA/ETC plaza zones clear of random shelters/trees
    if (p.x >= -520 && p.x <= -135 && p.z >= 170 && p.z <= 350) return false;
    return true;
  });
  // Keep lamps out of East bay ocean and S3 sunken tube cutting; tint remaining expressway lamps golden-amber
  ctx.plan.lamps = ctx.plan.lamps.filter(l => l.x <= 18 && !nearTube(l.x, l.z));
  for (const l of ctx.plan.lamps) l.hex = 0xffbe5a;
}
