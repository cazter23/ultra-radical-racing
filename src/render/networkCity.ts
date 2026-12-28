import { streetCulture, pixelShop } from './streetCulture';
import { apexLab, tuningGarages } from './tuningGarages';
import { smartInfrastructure, upgradedUtilityIndices } from './smartInfrastructure';
import { futureArchitecture, futureSites } from './futureArchitecture';
import { cityMotion } from './cityMotion';
import { festivalArt, festivalPose, startFestival } from './startFestival';
import { crowdMesh, spectators } from './meetPeople';
import { meetCars } from './meetCars';
import { stationMesh } from './stationArt';
import { Harbour, harbourGeometry, harbourMesh } from './harbourArt';
import { meetProps } from './meetProps';
// Browser-side emitter for the 3D network city (C1a-4): turns a Node-safe `NetworkCityPlan`
// (cityPlan.ts) into city-kit batches and one pavement mesh. Visual only: no colliders, nothing the
// fixed step reads. Flat routes never come here (city.ts keeps its own flat placer).
import * as THREE from 'three';
import { emitBoulevard, emitPromenadeBridge, towerLooks, emitTower, emitAkibaCrossing, emitMidrise, emitPole, emitShop } from './buildingKit';
import { RENDER } from './renderConfig';
import { glow } from '../track/trackMesh';
import { defaultRoadThemeFor, type CityDecorator } from '../track/route';
import type { NetworkRoute } from '../track/NetworkRoute';
import { cityDecoratorFor } from '../tracks/registry';
import { cityAccent, seeded } from './buildingMaterials';
import { emitNeoTokyoBuilding, emitTransitSkytube, NEON_PALETTE } from './buildingPrefabs';
import { assembleCityGroup, createCityBatches, type CityBatches, type CityKitResources } from './cityKit';
import { emitLandmark } from './landmarks';
import {
  emitCornerChevron,
  emitPalmTree,
  emitSidewalkGuardrail,
  emitStreetTree,
  emitTrafficSignal,
  emitTransitShelter,
} from './streetscape';
import { emitHarbourIndustrialYard, emitMonorailViaduct, emitNeonTunnel, emitPedestrianSkybridge } from './infrastructure';
import { emitAkibaRailViaduct } from './transitArt';
import { getLoadedCircuitArtPlugin, type CircuitArtPlugin } from './circuitArtRegistry';
import { planNetworkCity, type NetworkCityPlan, type NetworkCityPlanOptions, type PavementStrip } from './cityPlan';
import { createNetworkDecor, emitNetworkDecor, type DecorProp, type NetworkDecorPlan } from './networkDecor';
import { createCircuitPavementMaterial } from './groundMaterial';
import { buildShinkaiDynamicGroup, emitShinkaiGroundsAndScenes } from './districtPasses/shinkaiScenes';
import { spatialChunkMesh } from './spatialChunk';

interface CachedNetworkPlan {
  plan: NetworkCityPlan;
  decorPlan: NetworkDecorPlan | null;
  decorPropsSnapshot: DecorProp[];
}

const PLAN_CACHE_MAX = 3;
const networkPlanCache = new Map<string, CachedNetworkPlan>();
const defIds = new WeakMap<object, number>();
let nextDefId = 1;
function definitionKey(def: object): number {
  let id = defIds.get(def);
  if (id === undefined) defIds.set(def, (id = nextDefId++));
  return id;
}

function networkPlanCacheKey(route: NetworkRoute, seed: number, decorator: string | undefined, hasPlugin: boolean): string {
  return [
    definitionKey(route.definition),
    route.length.toFixed(2),
    seed,
    decorator ?? '',
    hasPlugin ? 1 : 0,
    RENDER.cityDensity,
    RENDER.cityLayers,
    RENDER.cityBiome,
    RENDER.cityDistricts ? 1 : 0,
    RENDER.buildingDetail,
    RENDER.landmarks ? 1 : 0,
    RENDER.streetscape ? 1 : 0,
    RENDER.tunnels ? 1 : 0,
    RENDER.skytubes ? 1 : 0,
    RENDER.monorail ? 1 : 0,
    RENDER.gantrySpacing,
    RENDER.lampSpacing,
    RENDER.citySetback,
    RENDER.citySetbackPerWidth,
    RENDER.cityHeightMin,
    RENDER.cityHeightMax,
  ].join('|');
}

/** Clears cached deterministic network city plans (called on full city resource teardown). */
export function clearNetworkPlanCache(): void {
  networkPlanCache.clear();
}

/** Salt so the emitter's styling stream never aliases the planner's plot stream. */
const EMIT_SALT = 0x5c17a4;

const neon = (rnd: () => number, x: number, z: number) =>
  cityAccent(NEON_PALETTE[Math.floor(rnd() * NEON_PALETTE.length)], RENDER.neonBrightness * 0.9 * (0.85 + rnd() * 0.3), x, z);

export interface NetworkCityOptions extends NetworkCityPlanOptions {
  /**
   * C1a-5 hook: called after every planned item is emitted and before the group is assembled, so the
   * city pack can add junction markings, barricade props, viaduct kit pieces or signage into the same
   * instanced batches (no extra draw calls), using the plan's stubs, piers and occupancy grid.
   */
  decorate?: (batches: CityBatches, plan: NetworkCityPlan, route: NetworkRoute) => void;
}

/** Emits a circuit-themed street lamp silhouette & luminaire colour temperature into existing instanced batches (+0 draw calls). */
export function emitThemedStreetLamp(
  batches: CityBatches,
  l: NetworkCityPlan['lamps'][number],
  decorator: CityDecorator | undefined,
  lampIndex: number,
) {
  const arm = l.reach + 1.1;

  if (decorator === 'sakuragi-canal') {
    // Intimate 5.8 m ornamental cast-iron heritage lantern pole with warm glowing glass globe & brass finial
    const H = 5.8;
    const brass = new THREE.Color(0xcfa14e);
    batches.dark.push({ x: l.x, y: l.y0 + 0.45, z: l.z, yaw: l.yaw, sx: 0.42, sy: 0.9, sz: 0.42 });
    batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.18, sy: H, sz: 0.18 });
    const bx = l.x - l.nx * 0.68;
    const bz = l.z - l.nz * 0.68;
    batches.dark.push({ x: l.x - l.nx * 0.36, y: l.y0 + H - 0.18, z: l.z - l.nz * 0.36, yaw: l.yaw, sx: 0.78, sy: 0.12, sz: 0.12 });
    batches.containers.push({ x: bx, y: l.y0 + H + 0.08, z: bz, yaw: l.yaw, sx: 0.46, sy: 0.14, sz: 0.46, color: brass });
    batches.glow.push({ x: bx, y: l.y0 + H - 0.32, z: bz, yaw: l.yaw, sx: 0.42, sy: 0.56, sz: 0.42, color: glow(0xffcf78, RENDER.lampBrightness * 1.1) });
    batches.pools.push({ x: bx, y: l.y0 + 0.05, z: bz, yaw: l.yaw, sx: 13, sy: 1, sz: 13, color: new THREE.Color(0xffc868).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'kurogane-ridge') {
    // 8.2 m galvanized curved cobra-head coastal mountain highway lamp (warm sodium amber)
    const H = 8.2;
    const galv = new THREE.Color(0xa6b2be);
    batches.containers.push({ x: l.x, y: l.y0 + H * 0.46, z: l.z, yaw: l.yaw, sx: 0.2, sy: H * 0.92, sz: 0.2, color: galv });
    batches.containers.push({ x: l.x - l.nx * (arm * 0.42), y: l.y0 + H - 0.32, z: l.z - l.nz * (arm * 0.42), yaw: l.yaw, sx: arm * 0.9, sy: 0.14, sz: 0.14, color: galv });
    const hx = l.x - l.nx * (arm - 0.45);
    const hz = l.z - l.nz * (arm - 0.45);
    batches.dark.push({ x: hx, y: l.y0 + H - 0.12, z: hz, yaw: l.yaw, sx: 0.95, sy: 0.18, sz: 0.42 });
    batches.glow.push({ x: hx, y: l.y0 + H - 0.26, z: hz, yaw: l.yaw, sx: 0.82, sy: 0.12, sz: 0.34, color: glow(0xffaa40, RENDER.lampBrightness) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 15, sy: 1, sz: 15, color: new THREE.Color(0xffa638).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'minato-interchange') {
    // Tall 10.5 m galvanized twin-head industrial harbour mast (crisp white metal-halide)
    const H = 10.5;
    const galv = new THREE.Color(0x98a4b2);
    batches.containers.push({ x: l.x, y: l.y0 + 0.4, z: l.z, yaw: l.yaw, sx: 0.56, sy: 0.8, sz: 0.56, color: new THREE.Color(0x6e7682) });
    batches.containers.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.26, sy: H, sz: 0.26, color: galv });
    const hx = l.x - l.nx * (arm * 0.72);
    const hz = l.z - l.nz * (arm * 0.72);
    batches.containers.push({ x: l.x - l.nx * (arm * 0.36), y: l.y0 + H - 0.15, z: l.z - l.nz * (arm * 0.36), yaw: l.yaw, sx: arm * 0.85, sy: 0.18, sz: 0.18, color: galv });
    batches.dark.push({ x: hx, y: l.y0 + H - 0.04, z: hz, yaw: l.yaw, sx: 0.65, sy: 0.24, sz: 1.45 });
    batches.glow.push({ x: hx, y: l.y0 + H - 0.22, z: hz, yaw: l.yaw, sx: 0.52, sy: 0.14, sz: 1.28, color: glow(0xeef6ff, RENDER.lampBrightness * 1.08) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 17, sy: 1, sz: 17, color: new THREE.Color(0xe4f0ff).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'arashi-dam') {
    // Rugged 6.8 m concrete-plinth hydro-dam parapet lamp with angled dark hood & deep sodium amber
    const H = 6.8;
    batches.containers.push({ x: l.x, y: l.y0 + 0.65, z: l.z, yaw: l.yaw, sx: 0.62, sy: 1.3, sz: 0.62, color: new THREE.Color(0x88909a) });
    batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.24, sy: H, sz: 0.24 });
    const hx = l.x - l.nx * (arm * 0.7);
    const hz = l.z - l.nz * (arm * 0.7);
    batches.dark.push({ x: l.x - l.nx * (arm * 0.35), y: l.y0 + H - 0.12, z: l.z - l.nz * (arm * 0.35), yaw: l.yaw, sx: arm * 0.75, sy: 0.18, sz: 0.2 });
    batches.dark.push({ x: hx, y: l.y0 + H - 0.1, z: hz, yaw: l.yaw, sx: 0.9, sy: 0.26, sz: 0.56 });
    batches.glow.push({ x: hx, y: l.y0 + H - 0.28, z: hz, yaw: l.yaw, sx: 0.76, sy: 0.14, sz: 0.44, color: glow(0xff9a2e, RENDER.lampBrightness * 1.1) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 15, sy: 1, sz: 15, color: new THREE.Color(0xff9628).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'yotsuba-metro') {
    // 8.6 m dark-slate urban metro pole with cantilevered golden transit banner bracket & warm golden-white head
    const H = 8.6;
    batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22 });
    // Golden-slate metro route banner suspended cleanly outside the road edge
    batches.containers.push({ x: l.x + l.nx * 0.48, y: l.y0 + 5.1, z: l.z + l.nz * 0.48, yaw: l.yaw, sx: 0.68, sy: 1.55, sz: 0.08, color: new THREE.Color(lampIndex % 2 === 0 ? 0xeab308 : 0x384252) });
    batches.dark.push({ x: l.x - l.nx * (arm / 2), y: l.y0 + H - 0.1, z: l.z - l.nz * (arm / 2), yaw: l.yaw, sx: arm, sy: 0.15, sz: 0.15 });
    const hx = l.x - l.nx * (arm - 0.5);
    const hz = l.z - l.nz * (arm - 0.5);
    batches.glow.push({ x: hx, y: l.y0 + H - 0.26, z: hz, yaw: l.yaw, sx: 1.05, sy: 0.16, sz: 0.44, color: glow(0xffe4a0, RENDER.lampBrightness) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(0xffdf94).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'tatsumi-wangan') {
    // Tall 10.0 m sleek Wangan expressway high-mast with curved twin-tier arm & alternating sodium gold / white
    const H = 10.0;
    const silver = new THREE.Color(0xc4ceda);
    batches.containers.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22, color: silver });
    batches.containers.push({ x: l.x - l.nx * (arm * 0.52), y: l.y0 + H - 0.08, z: l.z - l.nz * (arm * 0.52), yaw: l.yaw, sx: arm * 1.06, sy: 0.14, sz: 0.16, color: silver });
    const hx = l.x - l.nx * (arm - 0.35);
    const hz = l.z - l.nz * (arm - 0.35);
    const lampHex = lampIndex % 2 === 0 ? 0xffc248 : 0xe2f2ff;
    batches.glow.push({ x: hx, y: l.y0 + H - 0.24, z: hz, yaw: l.yaw, sx: 1.25, sy: 0.16, sz: 0.46, color: glow(lampHex, RENDER.lampBrightness * 1.05) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 18, sy: 1, sz: 18, color: new THREE.Color(lampHex).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  if (decorator === 'kazan-steelworks') {
    // Chunky 9.4 m dark-iron I-beam caged refinery flood-mast with double floodlights & red-orange top safety beacon
    const H = 9.4;
    batches.containers.push({ x: l.x, y: l.y0 + 0.45, z: l.z, yaw: l.yaw, sx: 0.65, sy: 0.9, sz: 0.65, color: new THREE.Color(0x5a463c) });
    batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.32, sy: H, sz: 0.32 });
    const hx = l.x - l.nx * (arm * 0.72);
    const hz = l.z - l.nz * (arm * 0.72);
    batches.dark.push({ x: l.x - l.nx * (arm * 0.36), y: l.y0 + H - 0.2, z: l.z - l.nz * (arm * 0.36), yaw: l.yaw, sx: arm * 0.85, sy: 0.24, sz: 0.24 });
    batches.glow.push({ x: hx, y: l.y0 + H - 0.38, z: hz, yaw: l.yaw, sx: 0.92, sy: 0.22, sz: 0.96, color: glow(0xff9e36, RENDER.lampBrightness * 1.12) });
    batches.glow.push({ x: l.x, y: l.y0 + H + 0.28, z: l.z, yaw: l.yaw, sx: 0.28, sy: 0.28, sz: 0.28, color: glow(0xff4818, RENDER.lampBrightness * 1.2) });
    batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(0xff9830).multiplyScalar(RENDER.lampPoolStrength) });
    return;
  }

  // Default / 'shinkai-bay': sleek 8.5 m Neo-Tokyo cyber cantilever pole (+ festival pennants)
  const H = 8.5;
  if (l.banner !== undefined) {
    const colors = [0x00e5ff, 0xff246a, 0xffda28, 0x101b38, 0xff246a];
    for (let i = 0; i < 6; i++) {
      const sx = 2.3 - Math.abs(i - 2.5) * 0.28;
      batches.containers.push({
        x: l.x + l.nx * sx / 2, y: 7.8 - i * 0.25, z: l.z, sx, sy: 0.26, sz: 0.07, yaw: 0,
        color: new THREE.Color(i === 4 ? 0xfff8e9 : colors[l.banner]),
      });
      batches.containers.push({
        x: l.x, y: 1.7 + i * 0.22, z: l.z, sx: 0.25, sy: 0.15, sz: 0.25, yaw: i,
        color: new THREE.Color(colors[i % 5]),
      });
    }
  }
  batches.dark.push({ x: l.x, y: l.y0 + H / 2, z: l.z, yaw: l.yaw, sx: 0.22, sy: H, sz: 0.22 });
  batches.dark.push({ x: l.x - l.nx * (arm / 2), y: l.y0 + H - 0.1, z: l.z - l.nz * (arm / 2), yaw: l.yaw, sx: arm, sy: 0.15, sz: 0.15 });
  const hx = l.x - l.nx * (arm - 0.5);
  const hz = l.z - l.nz * (arm - 0.5);
  batches.glow.push({ x: hx, y: l.y0 + H - 0.28, z: hz, yaw: l.yaw, sx: 1, sy: 0.16, sz: 0.45, color: glow(l.hex, RENDER.lampBrightness) });
  batches.pools.push({ x: hx, y: l.y0 + 0.05, z: hz, yaw: l.yaw, sx: 16, sy: 1, sz: 16, color: new THREE.Color(l.hex).multiplyScalar(RENDER.lampPoolStrength) });
}

function emitPlan(
  batches: CityBatches,
  plan: NetworkCityPlan,
  rnd: () => number,
  route: NetworkRoute,
  artPlugin?: CircuitArtPlugin,
) {
  const decorator = cityDecoratorFor(route.definition);
  const shinkai = decorator === 'shinkai-bay';
  const area = plan.boulevard ? route.definition.startArea : undefined;
  // Tunnels (authored edge.tunnels with true 3D frames, or a guessed showcase tunnel). Authored tunnels get
  // the M4 architectural portals and a lane board with one arrow per lane (C1a-5).
  for (const t of plan.tunnels) {
    if (t.customShell) continue;
    if (!t.authored || !t.edgeId) {
      emitNeonTunnel(batches, t.frames, 0x00e8ff, 0xff36c6);
      continue;
    }
    if (plan.portals && t.edgeId === route.definition.skywayArea?.tunnel) {
      emitNeonTunnel(batches, t.frames, 0x64eaff, 0xfff3d9, { portalStyle: 'external' });
      continue;
    }
    const e = route.edgeById(t.edgeId);
    const laneCount = e ? e.profileAt(e.length / 2).lanes.length : 3;
    emitNeonTunnel(batches, t.frames, t.accentA ?? 0x00e8ff, t.accentB ?? 0xff36c6, {
      portalStyle: 'architectural',
      laneCount,
      ...(t.archHeadroom !== undefined ? { archHeadroom: t.archHeadroom } : {}),
      ...(t.tunnelTheme ? { tunnelTheme: t.tunnelTheme } : {}),
    });
  }

  // Overhead spans.
  for (const o of plan.overheads) {
    if (shinkai && area && o.kind === 'skytube' && o.authored) emitPromenadeBridge(batches, o);
    else if (o.kind === 'skytube') emitTransitSkytube(batches, o.span);
    else if (shinkai && o.span.akiba && o.kind === 'monorail') emitAkibaRailViaduct(batches, o);
    else if (shinkai && o.span.akiba) emitAkibaCrossing(batches, o);
    else if (o.kind === 'monorail') emitMonorailViaduct(batches, o.span);
    else emitPedestrianSkybridge(batches, o.span);
  }

  // Sign gantries (open steel trusses matching M6b fork gantries, never flat black slabs).
  const tiles = route.definition.guessedGantries || ([0, 1, 2, 3] as const);
  for (const g of plan.gantries) {
    const H = g.height;
    for (const [px, pz] of g.pillars) batches.trusses.push({ x: px, y: H / 2, z: pz, yaw: g.yaw, sx: 0.72, sy: H, sz: 0.72 });
    const mid = (g.R - g.L) / 2;
    const span = g.L + g.R;
    batches.trusses.push({ x: g.x + g.rx * mid, y: H, z: g.z + g.rz * mid, yaw: g.yaw, sx: span + 0.8, sy: 0.85, sz: 0.72 });
    batches.glow.push({ x: g.x + g.rx * mid, y: H - 0.5, z: g.z + g.rz * mid, yaw: g.yaw, sx: span, sy: 0.12, sz: 0.14, color: neon(rnd, g.x, g.z) });
    const panels = span > 32 ? 3 : 2;
    for (let k = 0; k < panels; k++) {
      const lat = -g.L + 2.5 + ((span - 5) * (k + 0.5)) / panels;
      batches.gantrySigns.push({
        x: g.x + g.rx * lat,
        y: H - 1.65,
        z: g.z + g.rz * lat,
        yaw: g.yaw,
        sx: Math.min(5.6, span / panels - 1.1),
        sy: 1.95,
        sz: 0.18,
        variant: tiles[(g.index * 2 + k) % tiles.length],
      });
    }
  }

  // Street lamps (per-circuit themed pole silhouettes & luminaire temperatures; +0 draw calls).
  for (let i = 0; i < plan.lamps.length; i++) {
    emitThemedStreetLamp(batches, plan.lamps[i], decorator, i);
  }

  // Buildings: street rows, back rows and skyline, in plan order.
  // Legacy prefabs consume a variable number of draws. Replay replaced lots into
  // scratch batches so every subsequent district keeps its exact styling seed.
  const { sites, replaced } = shinkai ? futureSites(plan) : { sites: [], replaced: new Set() };
  const lab = shinkai && area ? apexLab(plan) : undefined;
  const retained = new Set(plan.buildings.filter(b=>!replaced.has(b) && b!==lab));
  const scratch = createCityBatches();
  for (const b of plan.originalPlots ?? plan.buildings) {
    if (b.kind === 'yard') {
      if (retained.has(b)) emitHarbourIndustrialYard(batches, { cx: b.cx, y0: b.y0, cz: b.cz, yaw: b.yaw, tx: b.tx, tz: b.tz, nx: b.nx, nz: b.nz, w: b.w, d: b.d, seed: b.seed });
      continue;
    }
    emitNeoTokyoBuilding(retained.has(b) ? batches : scratch, {
      archetype: b.archetype,
      style: b.style,
      cx: b.cx,
      y0: b.y0,
      cz: b.cz,
      yaw: b.yaw,
      tx: b.tx,
      tz: b.tz,
      nx: b.nx,
      nz: b.nz,
      w: b.w,
      d: b.d,
      h: b.h,
      row: b.row,
      rnd,
      district: b.district,
    });
  }

  const looks = area && towerLooks(plan.buildings,area);
  const garage = shinkai && area ? pixelShop(plan) : undefined;
  for (const b of plan.buildings) {
    if (b===garage || b===lab || replaced.has(b)) continue;
    if (b.tower && area && looks) emitTower(batches,b,area,looks.get(b)!);
    else if (b.shop) emitShop(batches, b);
    else if (b.midrise) emitMidrise(batches, b);
  }
  if (area && plan.offices) {
    const officeLooks = towerLooks(plan.offices,area);
    for (const b of plan.offices) if(!replaced.has(b)) emitTower(batches,b,area,officeLooks.get(b)!);
  }
  if (shinkai && area) emitBoulevard(batches,area);
  for (const p of plan.poles) emitPole(batches, p);

  // Hero landmarks (circuits with bespoke towers suppress the generic broadcastSpire via plugin config).
  for (const lm of plan.landmarks) {
    if (artPlugin?.skipGenericBroadcastSpire && lm.kind === 'broadcastSpire') continue;
    emitLandmark(batches, { daylightSpire: plan.boulevard, kind: lm.kind, x: lm.x, y0: lm.y0, z: lm.z, yaw: lm.yaw, scale: lm.scale });
  }

  // Eye-level streetscape.
  const occupied = area ? [...area.meet.cars,...area.meet.tents,area.meet.truck,area.meet.booth] : [];
  for (const p of plan.props) {
    // Preserve the D2 placement stream. Leave vendor and car bays free at emission.
    if (area && p.kind === 'tree' && Math.abs(p.x) === area.street.treeX &&
        occupied.some(([x,z]) =>
          Math.sign(p.x) === Math.sign(x) && Math.abs(p.z-z)<5)) continue;
    switch (p.kind) {
      case 'palm':
        emitPalmTree(batches, p.x, p.y0, p.z, p.yaw, p.scale);
        break;
      case 'tree':
        emitStreetTree(batches, p.x, p.y0, p.z, p.yaw, p.scale);
        break;
      case 'signal':
        emitTrafficSignal(batches, p.x, p.y0, p.z, p.yaw, p.inX, p.inZ, p.arm);
        break;
      case 'shelter':
        if (!area) emitTransitShelter(batches, p.x, p.y0, p.z, p.yaw, p.tx, p.tz);
        break;
      case 'guardrail':
        emitSidewalkGuardrail(batches, p.x, p.y0, p.z, p.yaw, p.tx, p.tz, p.len);
        break;
      case 'chevron':
        emitCornerChevron(batches, p.x, p.y0, p.z, p.yaw, p.turnSign, p.hex, defaultRoadThemeFor(decorator));
        break;
    }
  }
  return sites;
}

/** One merged, upward-facing pavement mesh (y = -0.04, like the flat placer) from the plan's strips. */
function pavementGeometry(strips: readonly PavementStrip[]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const s of strips) {
    const n = s.v.length;
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      pos.push(s.inner[i * 2], -0.04, s.inner[i * 2 + 1], s.outer[i * 2], -0.04, s.outer[i * 2 + 1]);
      uv.push(0, s.v[i], s.w[i] / 4, s.v[i]);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2; // inner i
      const b = a + 1; // outer i
      const c = a + 2; // inner i+1
      const d = a + 3; // outer i+1
      // Face normal (b - a) x (c - a) must point up (+Y) for the front side.
      const ux = pos[b * 3] - pos[a * 3];
      const uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      const vx = pos[c * 3] - pos[a * 3];
      const vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const ny = uz * vx - ux * vz;
      if (ny >= 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Plans and assembles the city group for a NetworkRoute with `presentation: 'city'`. Network details
 * reserve their footprints before city placement and emit after planning. The circuit's decorator
 * can also opt into assets built for its specific layout.
 */
export function buildNetworkCityGroup(route: NetworkRoute, resources: CityKitResources, options: NetworkCityOptions = {}) {
  const seed = options.seed ?? RENDER.citySeed;
  const decor = createNetworkDecor(route, seed);
  const decorator = cityDecoratorFor(route.definition);
  const artPlugin = getLoadedCircuitArtPlugin(decorator);
  const shinkai = decorator === 'shinkai-bay';
  const canCache = !options.reserve;
  const cacheKey = canCache ? networkPlanCacheKey(route, seed, decorator, Boolean(artPlugin)) : '';
  const cached = canCache ? networkPlanCache.get(cacheKey) : undefined;
  let plan: NetworkCityPlan;
  let decorPlan: NetworkDecorPlan | null;
  if (cached) {
    // Refresh LRU order and restore an unmutated copy of decor props for filterDecor/Shinkai edits.
    networkPlanCache.delete(cacheKey);
    networkPlanCache.set(cacheKey, cached);
    plan = cached.plan;
    decorPlan = cached.decorPlan ? { ...cached.decorPlan, props: [...cached.decorPropsSnapshot] } : null;
  } else {
    plan = planNetworkCity(route, {
      ...options,
      reserve: (grid, roads) => {
        decor.reserve(grid, roads);
        artPlugin?.reserve?.(route, grid, roads);
        options.reserve?.(grid, roads);
      },
    });
    decorPlan = decor.plan;
    if (canCache && decorPlan) {
      if (networkPlanCache.size >= PLAN_CACHE_MAX) {
        const oldest = networkPlanCache.keys().next().value;
        if (oldest !== undefined) networkPlanCache.delete(oldest);
      }
      networkPlanCache.set(cacheKey, {
        plan,
        decorPlan: { ...decorPlan, props: [...decorPlan.props] },
        decorPropsSnapshot: [...decorPlan.props],
      });
    }
  }
  const batches = createCityBatches();
  resources.materials.setShopSigns(plan.buildings.flatMap(b => b.business ? [b.business] : []));
  resources.propMaterials.setGantryTheme(decorator);
  const sites = emitPlan(batches, plan, seeded((seed ^ EMIT_SALT) >>> 0), route, artPlugin);
  const area = plan.boulevard ? route.definition.startArea : undefined;
  let upgradedUtilities: DecorProp[] = [];
  if (shinkai && area && decorPlan) {
    // Keep the original M7 reservations, but leave the spectator pavement open.
    decorPlan.props = decorPlan.props.filter(p => Math.abs(p.x) > area.street.lampX || p.z < area.street.from || p.z > area.street.to);
    const upgradeSet = upgradedUtilityIndices(decorPlan);
    upgradedUtilities = decorPlan.props.filter((_, i) => upgradeSet.has(i));
    decorPlan.props = decorPlan.props.filter((_, i) => !upgradeSet.has(i));
  } else if (decorPlan) {
    artPlugin?.filterDecor?.(decorPlan, route, plan);
  }
  const low = RENDER.gfxPreset === 'low';
  if (cached && decorPlan) {
    emitNetworkDecor(batches, decorPlan);
  } else {
    decor.decorate(batches, plan);
  }
  artPlugin?.emitKit?.(batches, route, low, plan);
  if (shinkai) emitShinkaiGroundsAndScenes(batches, route, plan, low);
  options.decorate?.(batches, plan, route);
  const splitDynamic = Boolean(shinkai && !low);
  const harbour = plan.docks || plan.promenade
    ? harbourMesh(harbourGeometry(batches, plan.docks, plan.promenade, decorPlan?.waterfront?.waterY, splitDynamic))
    : undefined;
  const circuitPaveMat = createCircuitPavementMaterial(decorator, low);
  const paveMesh = new THREE.Mesh(pavementGeometry(plan.pavement), circuitPaveMat ?? resources.materials.pavement);
  paveMesh.userData.noShadowCast = true;
  paveMesh.castShadow = false;
  if (circuitPaveMat) paveMesh.userData.disposeMaterial = true;
  const group = assembleCityGroup(batches, resources, [paveMesh], {
    gantries: plan.gantries.length,
    landmarks: plan.landmarks.length,
    tunnelS: plan.tunnels.length ? 0 : -1,
    overheads: plan.overheads.length,
    lampsPlanned: plan.lamps.length,
    skippedUnderDeck: plan.skippedUnderDeck,
  });
  if (harbour) group.add(spatialChunkMesh(harbour));
  if (plan.station || plan.roofs) group.add(spatialChunkMesh(stationMesh({...plan,
    roofs:plan.roofs?.filter(r=>!sites.some(s=>s.tower==='aero' && s.x===r.x && s.z===r.z))})));
  const start = festivalPose(route);
  const motion = cityMotion(group, plan, low, start, {
    decorator,
    artPlugin,
    area,
    waterY: decorPlan?.waterfront?.waterY,
    skywayEdgeId: route.definition.skywayArea?.tunnel,
    route,
  });
  group.userData.motion = motion;
  if (sites.length) group.add(futureArchitecture(sites, motion.clock, low));
  if (shinkai && area) {
    const people = crowdMesh(spectators(area,plan.overheads.find(o => o.kind === 'skytube'),low),low);
    const culture = streetCulture(plan, area, motion.clock, low, start);
    const garages = tuningGarages(plan,route,motion.clock,low);
    const infra = smartInfrastructure(plan,route,decorPlan,upgradedUtilities,motion.clock,low);
    motion.parked=meetCars(area,[...culture.cars,...garages.cars]);
    const shinkaiDyn = buildShinkaiDynamicGroup(motion.clock, low, motion.lapMode);
    group.add(people, ...motion.parked, meetProps(area),culture.mesh,garages.group,infra,shinkaiDyn);
    group.userData.crowdState = people.userData.crowdState;
  } else if (artPlugin && (artPlugin.parkedCars || artPlugin.spectators)) {
    const cars = artPlugin.parkedCars?.(route) ?? [];
    if (cars.length) {
      motion.parked = meetCars(undefined, cars);
      group.add(...motion.parked);
    }
    if (!low && artPlugin.spectators) {
      const figs = artPlugin.spectators(route, low);
      if (figs.length) {
        const people = crowdMesh(figs, low);
        group.add(people);
        group.userData.crowdState = people.userData.crowdState;
      }
    }
  } else if (route.definition.startArea) {
    const festival = new Harbour();
    startFestival(festival, route.definition.startArea, start);
    group.add(harbourMesh(festival.finish(), festivalArt));
  }
  const kit = decorPlan;
  group.userData.networkPlan = { stubs: plan.stubs, piers: plan.piers, warnings: [...plan.warnings, ...(kit?.warnings ?? [])] };
  group.userData.decor = kit
    ? {
        crosswalks: kit.crosswalks.length,
        arrows: kit.arrows.length,
        barricades: kit.barricades.length,
        piers: kit.piers.length,
        girders: kit.girders.length,
        retainingRuns: kit.retaining.length,
        jumps: kit.jumps.length,
        signs: kit.signs.length,
        forks: kit.forks.length,
        props: kit.props.length,
        waterfront: kit.waterfront ? 1 : 0,
      }
    : null;
  return group;
}
