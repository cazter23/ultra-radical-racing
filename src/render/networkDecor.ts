// C1a-5: places the Shinkai Bay Tier 1 art kit (M1–M8) on every 'city' NetworkRoute, from route data alone.
// Two halves, both called by buildNetworkCityGroup (networkCity.ts):
//  - planNetworkDecor() (networkDecorPlan.ts) runs in the planner's `reserve` hook (after roads are rasterised,
//    before anything else is placed). It is pure data, Node-safe and deterministic per seed, and marks every prop
//    footprint TAKEN so the city's buildings, lamps and streetscape never overlap it.
//  - emitNetworkDecor() runs in the `decorate` hook and turns the plan into city-kit batches. Almost all
//    of it lands in existing instanced batches; the viaduct concrete is merged into one mesh.
// Visual only: no colliders, nothing the fixed step reads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NetworkRoute } from '../track/NetworkRoute';
import type { RoadSurfaceTheme } from '../track/route';
import { RENDER } from './renderConfig';
import type { Occupancy } from './cityGrid';
import type { RoadLookup } from './cityPlan';
import { createCityBatches, type CityBatches } from './cityKit';
import { emitCrosswalk, emitLaneArrow } from './junctionMarkings';
import { emitBlockedStreetBarricade } from './barricades';
import { emitRetainingWall, emitViaductBoxGirder, emitViaductPier } from './viaduct';
import {
  emitBrakingBoard,
  emitHarbourFloodlight,
  emitJunctionCantileverSign,
  emitForkOverheadGantry,
  emitParkedCar,
  emitSidewalkCanopy,
  emitSplitGoreAttenuator,
  emitUtilityCluster,
  emitVendingKiosk,
} from './streetscape';
import { emitJumpDressing, emitWaterfrontBay } from './infrastructure';
import type { NetworkDecorPlan } from './networkDecorTypes';
import { planNetworkDecor } from './networkDecorPlan';

export {
  VISUAL_BARRIER,
  PROP_GAP,
  CROSSWALK_DEPTH,
  CROSSWALK_CENTRE,
  ARROW_BACK,
  ARROW_REPEAT,
  SIGN_BACK,
  FORK_BACK,
  SIGN_CLEAR,
  PROP_END_MARGIN,
  JUMP_BOARDS,
  DrivableLookup,
  type DecorPropKind,
  type DecorFootprint,
  type DecorProp,
  type DecorCrosswalk,
  type DecorArrow,
  type DecorPier,
  type DecorBox,
  type DecorSign,
  type DecorFork,
  type DecorBrakingBoard,
  type DecorSplitGore,
  type DecorJump,
  type DecorWaterfront,
  type NetworkDecorPlan,
} from './networkDecorTypes';
export { planNetworkDecor } from './networkDecorPlan';

/** Merges same-purpose per-call meshes from a scratch batch into one mesh (one draw call), disposing the parts. */
function mergeCustomMeshes(meshes: THREE.Mesh[], material: THREE.Material) {
  if (!meshes.length) {
    material.dispose();
    return null;
  }
  const geos = meshes.map(m => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    return g;
  });
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  for (const m of meshes) {
    m.geometry.dispose();
    if (m.material instanceof THREE.Material) m.material.dispose();
  }
  if (!merged) {
    material.dispose();
    return null;
  }
  const mesh = new THREE.Mesh(merged, material);
  mesh.userData.disposeMaterial = true;
  return mesh;
}

function appendBatches(into: CityBatches, from: CityBatches) {
  for (const key of Object.keys(from) as (keyof CityBatches)[]) {
    if (key === 'customMeshes') continue;
    (into[key] as unknown[]).push(...(from[key] as unknown[]));
  }
}

const VIADUCT_THEME_PALETTE: Readonly<Record<RoadSurfaceTheme, { hex: number; roughness: number; metalness: number; heroAccent: number }>> = {
  cyber: { hex: 0xc8ced8, roughness: 0.84, metalness: 0.06, heroAccent: 0x00e8ff },
  touge: { hex: 0x9fa8b4, roughness: 0.86, metalness: 0.08, heroAccent: 0xffaa40 },
  harbour: { hex: 0x788492, roughness: 0.74, metalness: 0.24, heroAccent: 0xf5a623 },
  dam: { hex: 0x8a929c, roughness: 0.90, metalness: 0.04, heroAccent: 0xffa638 },
  metro: { hex: 0x6a727e, roughness: 0.76, metalness: 0.18, heroAccent: 0xeab308 },
  wangan: { hex: 0x8fa2b8, roughness: 0.72, metalness: 0.22, heroAccent: 0xffbe46 },
  heritage: { hex: 0xb8b0a0, roughness: 0.92, metalness: 0.03, heroAccent: 0xcfa14e },
  industrial: { hex: 0x504c4e, roughness: 0.66, metalness: 0.34, heroAccent: 0xff6e1f },
};

/** Emits a planned kit into the city batches (browser side; called from the `decorate` hook). */
export function emitNetworkDecor(batches: CityBatches, plan: NetworkDecorPlan) {
  const theme = plan.theme ?? 'cyber';
  const vPal = VIADUCT_THEME_PALETTE[theme];
  const pierBaseColor = new THREE.Color(vPal.hex);

  // M1: markings (1 instanced draw call shared with every decal).
  for (const c of plan.crosswalks) emitCrosswalk(batches, c.x, c.y, c.z, c.yaw, c.width, c.depth);
  for (const a of plan.arrows) emitLaneArrow(batches, a.x, a.y, a.z, a.yaw, a.kind);

  // M2: themed barricade sets on the collider faces.
  for (const b of plan.barricades) emitBlockedStreetBarricade(batches, b, theme);

  // M3: piers into the shared batches; girders, abutment faces and retaining walls into one themed concrete/steel mesh.
  const scratch = createCityBatches();
  for (const p of plan.piers) {
    emitViaductPier(scratch, p.x, p.y0, p.z, p.yaw, p.height, {
      capWidth: p.capWidth,
      heroAccentHex: p.hero ? vPal.heroAccent : undefined,
      baseColor: pierBaseColor,
    });
  }
  for (const g of plan.girders) emitViaductBoxGirder(scratch, g.frames, g.slab);
  for (const r of plan.retaining) emitRetainingWall(scratch, r.samples);
  const abutColor = pierBaseColor.clone().multiplyScalar(0.95);
  for (const a of plan.abutments) scratch.containers.push({ ...a, color: abutColor });
  const concrete = mergeCustomMeshes(
    scratch.customMeshes,
    new THREE.MeshStandardMaterial({ color: vPal.hex, roughness: vPal.roughness, metalness: vPal.metalness, side: THREE.DoubleSide }),
  );
  if (concrete) {
    concrete.name = 'viaduct-concrete';
    batches.customMeshes.push(concrete);
  }
  appendBatches(batches, scratch);

  // M5: themed jump boards, launch towers and landing markers.
  for (const j of plan.jumps) emitJumpDressing(batches, { ...j.spec, theme });

  // M6: cantilever junction signs, fork gantries, and themed braking distance boards.
  for (const s of plan.signs) emitJunctionCantileverSign(batches, s.x, s.y0, s.z, s.yaw, s.inX, s.inZ, s.variant, s.armLen);
  for (const f of plan.forks) {
    emitForkOverheadGantry(batches, f.x, f.y0, f.z, f.yaw, f.rx, f.rz, f.leftPier, f.rightPier, f.leftVariant, f.rightVariant);
  }
  for (const b of plan.brakingBoards ?? []) emitBrakingBoard(batches, b.x, b.y0, b.z, b.yaw, b.distance, theme);
  for (const g of plan.splitGores ?? []) emitSplitGoreAttenuator(batches, g.x, g.y0, g.z, g.yaw, g.theme);

  // M7: themed friction props.
  for (const p of plan.props) {
    switch (p.kind) {
      case 'kiosk':
        emitVendingKiosk(batches, p.x, p.y0, p.z, p.yaw, p.hex, theme);
        break;
      case 'utility':
        emitUtilityCluster(batches, p.x, p.y0, p.z, p.yaw, theme);
        break;
      case 'canopy':
        emitSidewalkCanopy(batches, p.x, p.y0, p.z, p.yaw, p.hex, theme);
        break;
      case 'floodlight':
        emitHarbourFloodlight(batches, p.x, p.y0, p.z, p.yaw, true);
        break;
      case 'parkedCar':
        emitParkedCar(batches, p.x, p.y0, p.z, p.yaw);
        break;
    }
  }

  // M8: bay water and seawall (2 draw calls, only on routes that author a waterfront).
  const w = plan.waterfront;
  if (w) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of w.polygon) {
      cx += x;
      cz += z;
    }
    emitWaterfrontBay(batches, {
      waterCenterX: cx / w.polygon.length,
      waterCenterZ: cz / w.polygon.length,
      waterPolygon: w.polygon,
      waterY: w.waterY,
      promenadeY: w.promenadeY,
      seawallPoints: w.seawall,
    });
  }
}

/**
 * The reserve + decorate pair for one city build. `reserve` plans (and claims footprints); `decorate`
 * emits. `plan` is exposed for telemetry and tests.
 */
export function createNetworkDecor(route: NetworkRoute, seed = RENDER.citySeed) {
  let plan: NetworkDecorPlan | null = null;
  return {
    reserve(grid: Occupancy, roads: RoadLookup) {
      plan = planNetworkDecor(route, grid, roads, seed);
    },
    decorate(batches: CityBatches, cityPlan: { grid: Occupancy; roads: RoadLookup }) {
      plan ??= planNetworkDecor(route, cityPlan.grid, cityPlan.roads, seed);
      emitNetworkDecor(batches, plan);
    },
    get plan() {
      return plan;
    },
  };
}
