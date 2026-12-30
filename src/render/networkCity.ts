import { cityMotion } from './cityMotion';
import { festivalArt, festivalPose, startFestival } from './startFestival';
import { crowdMesh } from './meetPeople';
import { meetCars } from './meetCars';
import { stationMesh } from './stationArt';
import { Harbour, harbourGeometry, harbourMesh } from './harbourArt';
// Browser-side emitter for the 3D network city (C1a-4): turns a Node-safe `NetworkCityPlan`
// (cityPlan.ts) into city-kit batches and one pavement mesh. Visual only: no colliders, nothing the
// fixed step reads. Flat routes never come here (city.ts keeps its own flat placer).
import * as THREE from 'three';
import { towerLooks, emitTower, emitMidrise, emitPole, emitShop } from './buildingKit';
import { RENDER } from './renderConfig';
import { defaultRoadThemeFor } from '../track/route';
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
import { getLoadedCircuitArtPlugin, type CircuitArtPlugin } from './circuitArtRegistry';
import { planNetworkCity, type NetworkCityPlan, type NetworkCityPlanOptions, type PavementStrip } from './cityPlan';
import { createNetworkDecor, emitNetworkDecor, type DecorProp, type NetworkDecorPlan } from './networkDecor';
import { createCircuitPavementMaterial } from './groundMaterial';
import { spatialChunkMesh } from './spatialChunk';
import { emitThemedStreetLamp } from './streetLamps';

export { emitThemedStreetLamp };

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

function emitPlan(
  batches: CityBatches,
  plan: NetworkCityPlan,
  rnd: () => number,
  route: NetworkRoute,
  artPlugin?: CircuitArtPlugin,
) {
  const decorator = cityDecoratorFor(route.definition);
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
    if (artPlugin?.emitOverhead?.(batches, o, area)) continue;
    if (o.kind === 'skytube') emitTransitSkytube(batches, o.span);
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
  const prepared = artPlugin?.prepareBuildings?.(plan, area);
  const sites = prepared?.sites ?? [];
  const replaced = prepared?.replaced;
  const legacyExcluded = prepared?.legacyExcluded;
  const customExcluded = prepared?.customExcluded;
  const retained = new Set(plan.buildings.filter(b => !replaced?.has(b) && !legacyExcluded?.has(b)));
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

  const looks = area && towerLooks(plan.buildings, area);
  for (const b of plan.buildings) {
    if (replaced?.has(b) || customExcluded?.has(b)) continue;
    if (b.tower && area && looks) emitTower(batches, b, area, looks.get(b)!);
    else if (b.shop) emitShop(batches, b);
    else if (b.midrise) emitMidrise(batches, b);
  }
  if (area && plan.offices) {
    const officeLooks = towerLooks(plan.offices, area);
    for (const b of plan.offices) if (!replaced?.has(b)) emitTower(batches, b, area, officeLooks.get(b)!);
  }
  if (area) artPlugin?.emitBoulevard?.(batches, area);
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
  const canCache = !options.reserve;
  const cacheKey = canCache ? networkPlanCacheKey(route, seed, decorator, Boolean(artPlugin)) : '';
  const cached = canCache ? networkPlanCache.get(cacheKey) : undefined;
  let plan: NetworkCityPlan;
  let decorPlan: NetworkDecorPlan | null;
  if (cached) {
    // Refresh LRU order and restore an unmutated copy of decor props for filterDecor edits.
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
  const upgradedUtilities = (decorPlan ? artPlugin?.filterDecor?.(decorPlan, route, plan) : undefined) ?? [];
  const low = RENDER.gfxPreset === 'low';
  if (cached && decorPlan) {
    emitNetworkDecor(batches, decorPlan);
  } else {
    decor.decorate(batches, plan);
  }
  artPlugin?.emitKit?.(batches, route, low, plan);
  options.decorate?.(batches, plan, route);
  const splitDynamic = Boolean(!low && artPlugin?.splitHarbourDynamic);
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
  const handledDynamic = artPlugin?.attachDynamic?.({
    group,
    plan,
    route,
    motion,
    decorPlan,
    start,
    low,
    area,
    sites,
    upgradedUtilities,
  });
  if (artPlugin?.attachDynamic && handledDynamic !== false) {
    // Plugin attached its own dynamic meet/crowd/street-culture elements.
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
