// Daytime Neo-Tokyo city router & resource lifecycle manager.
// Visual only: no colliders, nothing the fixed step reads. Browser-only (Three.js scene).
//
// Flat routes run the legacy placer in `flatCity.ts`; NetworkRoute builds go through
// `networkCity.ts`. Shared kit resources are reused across rebuilds (dispose via disposeCityResources).
import * as THREE from 'three';
import { RENDER } from './renderConfig';
import { seeded } from './buildingMaterials';
import {
  createCityKitResources,
  disposeCityGroup,
  updateCityKitMaterials,
  type CityKitResources,
} from './cityKit';
import { NetworkRoute } from '../track/NetworkRoute';
import type { DrivingRoute } from '../track/DrivingRoute';
import { cityDecoratorFor } from '../tracks/registry';
import { getLoadedCircuitArtPlugin, hasCircuitArtLoader, loadCircuitArtPlugin } from './circuitArtRegistry';
import { buildNetworkCityGroup, clearNetworkPlanCache } from './networkCity';
import { buildFlatCityGroup } from './flatCity';

export { seeded };

// ---- shared kit resources (reused across rebuilds; disposable via disposeCityResources) ---------

let resources: CityKitResources | null = null;
let current: { scene: THREE.Scene; track: DrivingRoute; group: THREE.Group } | null = null;

// The active build owns its motion and crowd uniforms. Rebuilds replace current and disposal clears it.
export function cityMotionState(scene: THREE.Scene): import('./cityMotion').CityAnimationState | undefined {
  return current?.scene === scene ? current.group.userData.motion : undefined;
}

export function cityCrowdState(scene: THREE.Scene): THREE.Vector4 | undefined {
  return current?.scene === scene ? current.group.userData.crowdState : undefined;
}

/** Flat paving and the non-casting display cars opt out of the sun pass (see prepareSunMeshes). */
function tagSunOptOuts(group: THREE.Group, res: CityKitResources) {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o.material !== res.materials.pavement) return;
    o.userData.noShadowCast = true;
    o.castShadow = false;
  });
  for (const car of (group.userData.motion?.parked ?? []) as THREE.Mesh[]) {
    if (!car.castShadow) car.userData.noShadowCast = true;
  }
}

/**
 * Builds the city around `track` and adds it to `scene`. Replaces and disposes any previous build.
 * Flat routes run the original flat placer in flatCity.ts (unchanged seeded sequence); a NetworkRoute goes
 * through the Node-safe planner in cityPlan.ts and the emitter in networkCity.ts (C1a-4).
 */
export function buildCity(scene: THREE.Scene, track: DrivingRoute) {
  resources ??= createCityKitResources(RENDER.cityBiome);
  // The kit outlives a race (showroom, then a night race), so bring it up to the current look.
  updateCityKitMaterials(resources);
  if (current) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
  }

  if (track instanceof NetworkRoute) {
    const decorator = cityDecoratorFor(track.definition);
    const needsLazyLoad = Boolean(decorator && !getLoadedCircuitArtPlugin(decorator) && hasCircuitArtLoader(decorator));
    const netGroup = buildNetworkCityGroup(track, resources);
    tagSunOptOuts(netGroup, resources);
    scene.add(netGroup);
    current = { scene, track, group: netGroup };
    if (needsLazyLoad) {
      void loadCircuitArtPlugin(decorator)
        .then(plugin => {
          if (plugin && current?.track === track && current?.scene === scene) rebuildCity();
        })
        .catch(err => console.warn(`Failed to lazy-load circuit art plugin "${decorator}"`, err));
    }
    return netGroup;
  }

  const group = buildFlatCityGroup(track, resources);
  tagSunOptOuts(group, resources);
  scene.add(group);
  current = { scene, track, group };
  return group;
}

/** Rebuilds the last city with the current RENDER values (tuning panel). */
export function rebuildCity() {
  if (current) buildCity(current.scene, current.track);
}

/** Pushes live material values (glass, nightGlow, biome palette, interior parallax, relief, specular, signs) without a rebuild. */
export function refreshCityMaterials() {
  if (resources) updateCityKitMaterials(resources);
}

/**
 * Removes and disposes the current city build (per-race geometry and materials) but keeps the shared
 * kit resources (atlases, shared geometries) alive for the next race. Called by Game.dispose() (G3).
 */
export function disposeCityBuild() {
  if (current && resources) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
  }
  current = null;
}

/** Disposes all GPU resources held by the city kit, including the shared kit itself. */
export function disposeCityResources() {
  clearNetworkPlanCache();
  if (current && resources) {
    current.scene.remove(current.group);
    disposeCityGroup(current.group, resources);
    current = null;
  }
  if (resources) {
    resources.dispose();
    resources = null;
  }
}
