// Browser-only registry and lazy dynamic-import loader for per-circuit art plugins.
// Splitting each circuit's bespoke 3D kit and motion rig into its own chunk keeps the initial
// bundle lean while `Game.prepare()` preloads the active circuit before `buildEnvironment()`.
import type * as THREE from 'three';
import type { CityDecorator, StartArea } from '../track/route';
import type { NetworkRoute } from '../track/NetworkRoute';
import type { CityActivityRig } from './cityActivity';
import type { Occupancy } from './cityGrid';
import type { CityBatches } from './cityKit';
import type { CityAnimationState } from './cityMotion';
import type { NetworkCityPlan, PlanFrame, PlannedBuilding, PlannedOverhead, RoadLookup } from './cityPlanning';
import type { Site as FutureSite } from './futureArchitecture';
import type { DisplayCar } from './meetCars';
import type { SpectatorFigure } from './meetPeople';
import type { DecorProp, NetworkDecorPlan } from './networkDecor';
import type { StartPose } from './startFestival';
import type { TransitRig } from './transitArt';

export interface PreparedBuildings {
  sites: FutureSite[];
  replaced: Set<PlannedBuilding>;
  /** Extra buildings suppressed only during legacy `emitNeoTokyoBuilding` replay (still consuming PRNG into scratch). */
  legacyExcluded?: Set<PlannedBuilding>;
  /** Extra buildings suppressed during custom `emitTower`/`emitShop`/`emitMidrise` emission. */
  customExcluded?: Set<PlannedBuilding>;
}

export interface CircuitDynamicContext {
  group: THREE.Group;
  plan: NetworkCityPlan;
  route: NetworkRoute;
  motion: CityAnimationState;
  decorPlan: NetworkDecorPlan | null;
  start: StartPose;
  low: boolean;
  area: StartArea | undefined;
  sites: FutureSite[];
  upgradedUtilities: DecorProp[];
}

export interface CircuitArtPlugin {
  readonly id: CityDecorator;
  readonly skipGenericBroadcastSpire?: boolean;
  readonly warmTunnelLighting?: boolean;
  readonly splitHarbourDynamic?: boolean;
  reserve?(route: NetworkRoute, grid: Occupancy, roads: RoadLookup): void;
  filterDecor?(decorPlan: NetworkDecorPlan, route: NetworkRoute, cityPlan: NetworkCityPlan): DecorProp[] | void;
  emitOverhead?(batches: CityBatches, overhead: PlannedOverhead, area: StartArea | undefined): boolean;
  prepareBuildings?(plan: NetworkCityPlan, area: StartArea | undefined): PreparedBuildings;
  emitBoulevard?(batches: CityBatches, area: StartArea): void;
  emitKit?(batches: CityBatches, route: NetworkRoute, low: boolean, plan: NetworkCityPlan): void;
  attachDynamic?(ctx: CircuitDynamicContext): boolean | void;
  createMotionRig?(
    group: THREE.Group,
    route: NetworkRoute,
    low: boolean,
    ctx?: { plan: NetworkCityPlan; skywayEdgeId?: string },
  ): TransitRig;
  createActivityRig?(
    group: THREE.Group,
    plan: NetworkCityPlan,
    clock: THREE.IUniform<number>,
    area: StartArea | undefined,
    startZ: number,
    waterY: number,
    low: boolean,
  ): CityActivityRig | undefined;
  setupExpresswayTunnel?(
    group: THREE.Group,
    frames: PlanFrame[],
    clock: THREE.IUniform<number>,
    low: boolean,
  ): boolean;
  extraTunnelFrames?(route: NetworkRoute): readonly PlanFrame[];
  parkedCars?(route: NetworkRoute): DisplayCar[];
  spectators?(route: NetworkRoute, low: boolean): SpectatorFigure[];
}

export const CIRCUIT_ART_LOADERS: Readonly<Record<CityDecorator, () => Promise<CircuitArtPlugin>>> = {
  'shinkai-bay': () => import('./circuits/shinkaiPlugin').then(m => m.shinkaiArtPlugin),
  'kurogane-ridge': () => import('./circuits/kuroganePlugin').then(m => m.kuroganeArtPlugin),
  'minato-interchange': () => import('./circuits/minatoPlugin').then(m => m.minatoArtPlugin),
  'arashi-dam': () => import('./circuits/arashiPlugin').then(m => m.arashiArtPlugin),
  'yotsuba-metro': () => import('./circuits/yotsubaPlugin').then(m => m.yotsubaArtPlugin),
  'tatsumi-wangan': () => import('./circuits/tatsumiPlugin').then(m => m.tatsumiArtPlugin),
  'sakuragi-canal': () => import('./circuits/sakuragiPlugin').then(m => m.sakuragiArtPlugin),
  'kazan-steelworks': () => import('./circuits/kazanPlugin').then(m => m.kazanArtPlugin),
};

const loaded = new Map<CityDecorator, CircuitArtPlugin>();
const inflight = new Map<CityDecorator, Promise<CircuitArtPlugin>>();

export function hasCircuitArtLoader(id: CityDecorator | undefined): boolean {
  return Boolean(id && Object.hasOwn(CIRCUIT_ART_LOADERS, id));
}

export function registerCircuitArtPlugin(plugin: CircuitArtPlugin): void {
  loaded.set(plugin.id, plugin);
}

/** Synchronous cache lookup used by `buildNetworkCityGroup()` / `cityMotion()` after preloading. */
export function getLoadedCircuitArtPlugin(id: CityDecorator | undefined): CircuitArtPlugin | undefined {
  return id ? loaded.get(id) : undefined;
}

/** Dynamically loads and caches the art plugin for `id` (shared across concurrent callers). */
export async function loadCircuitArtPlugin(id: CityDecorator | undefined): Promise<CircuitArtPlugin | undefined> {
  if (!id || !Object.hasOwn(CIRCUIT_ART_LOADERS, id)) return undefined;
  const cached = loaded.get(id);
  if (cached) return cached;
  let promise = inflight.get(id);
  if (!promise) {
    promise = CIRCUIT_ART_LOADERS[id]().then(plugin => {
      loaded.set(id, plugin);
      inflight.delete(id);
      return plugin;
    }).catch(err => {
      inflight.delete(id);
      throw err;
    });
    inflight.set(id, promise);
  }
  return promise;
}
