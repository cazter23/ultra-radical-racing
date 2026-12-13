import * as THREE from 'three';
import type { Car } from '../car/Car';
import { FX } from '../game/fx';
import type { GameBus } from '../game/events';
import type { World } from '../game/world';
import type { StartArea } from '../track/route';
import type { NetworkCityPlan, PlanFrame } from './cityPlanning';
import { createCityActivity, type CityActivityRig } from './cityActivity';
import { expresswayInfrastructure } from './smartInfrastructure';
import { gridLights, gridSignal } from './startFestival';
import { createTransitRig, type TransitRig } from './transitArt';
import { sampleTunnelLight, type TunnelLightSample } from './tunnelLighting';

export interface CityAnimationState {
  lights: ReturnType<typeof gridLights>;
  clock: THREE.IUniform<number>;
  transit?: TransitRig;
  activity?: CityActivityRig;
  parked: THREE.InstancedMesh[];
  tunnel?: PlanFrame[];
}

export function cityMotion(
  group: THREE.Group,
  plan: NetworkCityPlan,
  low: boolean,
  startZ: number,
  area?: StartArea,
  waterY = -1.8,
) {
  const state: CityAnimationState = { clock: { value: 0 }, parked: [], lights: gridLights(startZ) };
  group.add(state.lights.mesh);
  state.transit = createTransitRig(group, plan, low);
  if (!low) {
    state.activity = createCityActivity(group, plan, state.clock, area, startZ, waterY);
  }
  const frames = plan.tunnels.find(t => t.edgeId === 'bayTunnel')?.frames;
  if (frames?.length) {
    state.tunnel = frames;
    expresswayInfrastructure(group, frames, state.clock, low);
  }
  return state;
}

export function cityMotionSystem(world: World<Car>, bus: GameBus, getState: () => CityAnimationState | undefined) {
  let tick = -1;
  const tunnelSample: TunnelLightSample = { level: 0, portal: 0, wave: 0, rib: 0 };
  bus.on('countdown', ({ secondsLeft }) => { tick = secondsLeft; });
  world.resetHooks.push(() => { tick = -1; });
  return {
    frame() {
      const state = getState();
      if (!state) return;
      const { transit, activity, tunnel } = state;
      const time = (state.clock.value = world.time);
      state.lights.set(gridSignal(world.race, tick));
      const player = world.player.vis.root.position;
      for (const batch of state.parked) {
        const sphere = batch.boundingSphere!;
        batch.visible = sphere.center.distanceToSquared(player) < (sphere.radius + 155) ** 2;
      }
      transit?.update(time);
      activity?.update(time, world.race);
      if (!FX.enabled || !tunnel) return;
      for (const car of world.cars) {
        const { x, y, z } = car.vis.root.position;
        sampleTunnelLight(x, y, z, time, tunnel, tunnelSample);
        if (tunnelSample.level <= 0.001) continue;
        const su = car.vis.surfaceUniforms;
        if (su) {
          su.uTunnelLevel.value = tunnelSample.level;
          su.uTunnelWave.value = 0.45 * tunnelSample.wave + 0.55 * tunnelSample.rib;
          su.uTunnelPortal.value = tunnelSample.portal;
          const p = tunnelSample.portal;
          su.uTunnelColor.value.setRGB(
            0.12 + p * 0.88,
            0.85 + p * 0.09,
            1.0 - p * 0.18,
          );
        }
        const stripLift = tunnelSample.level * (0.45 + 0.35 * tunnelSample.wave);
        car.vis.stripMat.color.g += stripLift * 0.85;
        car.vis.stripMat.color.b += stripLift;
      }
    },
  };
}
