// Browser-only registry and lazy dynamic-import loader for per-circuit art plugins.
// Splitting each circuit's bespoke 3D kit and motion rig into its own chunk keeps the initial
// bundle lean while `Game.prepare()` preloads the active circuit before `buildEnvironment()`.
import type * as THREE from 'three';
import type { CityDecorator } from '../track/route';
import type { NetworkRoute } from '../track/NetworkRoute';
import type { Occupancy } from './cityGrid';
import type { CityBatches } from './cityKit';
import type { NetworkCityPlan, PlanFrame, RoadLookup } from './cityPlanning';
import type { DisplayCar } from './meetCars';
import type { SpectatorFigure } from './meetPeople';
import type { NetworkDecorPlan } from './networkDecor';
import type { TransitRig } from './transitArt';

export interface CircuitArtPlugin {
  readonly id: CityDecorator;
  readonly skipGenericBroadcastSpire?: boolean;
  readonly warmTunnelLighting?: boolean;
  reserve?(route: NetworkRoute, grid: Occupancy, roads: RoadLookup): void;
  filterDecor?(decorPlan: NetworkDecorPlan, route: NetworkRoute, cityPlan: NetworkCityPlan): void;
  emitKit?(batches: CityBatches, route: NetworkRoute, low: boolean, plan: NetworkCityPlan): void;
  createMotionRig?(group: THREE.Group, route: NetworkRoute, low: boolean): TransitRig;
  extraTunnelFrames?(route: NetworkRoute): readonly PlanFrame[];
  parkedCars?(route: NetworkRoute): DisplayCar[];
  spectators?(route: NetworkRoute, low: boolean): SpectatorFigure[];
}

// Shinkai Bay retains its original synchronous pipeline in `networkCity.ts` / `cityMotion.ts`.
const SHINKAI_PLUGIN: CircuitArtPlugin = { id: 'shinkai-bay' };

export const CIRCUIT_ART_LOADERS: Readonly<Record<CityDecorator, () => Promise<CircuitArtPlugin>>> = {
  'shinkai-bay': async () => SHINKAI_PLUGIN,
  'kurogane-ridge': () => import('./circuits/kuroganePlugin').then(m => m.kuroganeArtPlugin),
  'minato-interchange': () => import('./circuits/minatoPlugin').then(m => m.minatoArtPlugin),
  'arashi-dam': () => import('./circuits/arashiPlugin').then(m => m.arashiArtPlugin),
  'yotsuba-metro': () => import('./circuits/yotsubaPlugin').then(m => m.yotsubaArtPlugin),
  'tatsumi-wangan': () => import('./circuits/tatsumiPlugin').then(m => m.tatsumiArtPlugin),
  'sakuragi-canal': () => import('./circuits/sakuragiPlugin').then(m => m.sakuragiArtPlugin),
  'kazan-steelworks': () => import('./circuits/kazanPlugin').then(m => m.kazanArtPlugin),
};

const loaded = new Map<CityDecorator, CircuitArtPlugin>([['shinkai-bay', SHINKAI_PLUGIN]]);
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
