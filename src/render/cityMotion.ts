import * as THREE from 'three';
import type { Car } from '../car/Car';
import { FX } from '../game/fx';
import type { GameBus } from '../game/events';
import type { World } from '../game/world';
import type { CityDecorator, StartArea } from '../track/route';
import type { NetworkRoute } from '../track/NetworkRoute';
import type { NetworkCityPlan, PlanFrame } from './cityPlanning';
import { createShinkaiCityActivity, type CityActivityRig } from './cityActivity';
import { createArashiMotionRig } from './arashiMotion';
import { createKuroganeMotionRig } from './kuroganeMotion';
import { createMinatoMotionRig } from './minatoMotion';
import { createYotsubaMotionRig } from './yotsubaMotion';
import { createTatsumiMotionRig } from './tatsumiMotion';
import { createSakuragiMotionRig } from './sakuragiMotion';
import { createKazanMotionRig } from './kazanMotion';
import { kuroganeGalleryFrames } from './districtPasses/kuroganeRidge';
import { expresswayInfrastructure, tunnelSequenceIntensity } from './smartInfrastructure';
import { gridLights, gridSignal, type StartPose } from './startFestival';
import { createShinkaiTransitRig, type TransitRig } from './transitArt';
import { sampleTunnelLight, type TunnelLightSample } from './tunnelLighting';

interface TunnelWave {
  update(time: number): void;
  sample(x: number, y: number, z: number, time: number, out: TunnelLightSample): void;
}

function tunnelWave(group: THREE.Group, frames: readonly PlanFrame[], low: boolean, emitWallLights = true): TunnelWave {
  const distances = [0];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    distances.push(distances[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const length = distances.at(-1)!;
  const step = low ? 6 : 3;
  const lights = frames.filter((_, i) => i % step === 0);
  let mesh: THREE.InstancedMesh | null = null;
  if (emitWallLights) {
    mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.14, 2.4), new THREE.MeshBasicMaterial(), lights.length * 2);
    mesh.userData.disposeMaterial = true;
    mesh.name = 'Authored tunnel sequential lights';
    const transform = new THREE.Matrix4();
    lights.forEach((frame, i) => {
      transform.makeRotationY(Math.atan2(frame.tx, frame.tz));
      for (const side of [-1, 1]) {
        const lat = side * ((side < 0 ? frame.leftOuter : frame.rightOuter) + 0.37);
        transform.setPosition(frame.x + frame.rx * lat, frame.y + 2.4, frame.z + frame.rz * lat);
        mesh!.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), transform);
      }
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  const colour = new THREE.Color();
  const base = { x: 0, y: 0, z: 0, tx: 1, tz: 0, rx: 0, rz: 1, leftOuter: 0, rightOuter: 0 };
  const straight = [base, { ...base, x: length }];
  function update(time: number) {
    if (!mesh) return;
    for (let i = 0; i < lights.length; i++) {
      const wave = tunnelSequenceIntensity(distances[i * step], time, 0, 1);
      colour.setRGB(0.08, 0.85, 1).multiplyScalar(0.85 + 2.2 * wave ** 4);
      mesh.setColorAt(i * 2, colour);
      mesh.setColorAt(i * 2 + 1, colour);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function sample(x: number, y: number, z: number, time: number, out: TunnelLightSample) {
    // Project onto the nearest tunnel segment, then evaluate the wave along its accumulated distance.
    let best = Infinity;
    let along = 0, lateral = 0, elevation = 0, halfWidth = 0;
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1], b = frames[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = distances[i] - distances[i - 1];
      if (len <= 0) continue;
      const projection = ((x - a.x) * dx + (z - a.z) * dz) / (len * len);
      const t = Math.max(i === 1 ? -14 / len : 0, Math.min(i === frames.length - 1 ? 1 + 14 / len : 1, projection));
      const ox = x - a.x - t * dx, oz = z - a.z - t * dz;
      const dy = y - (a.y + (b.y - a.y) * t);
      const distance = ox * ox + oz * oz + dy * dy;
      if (distance >= best) continue;
      best = distance;
      along = distances[i - 1] + t * len;
      lateral = (oz * dx - ox * dz) / len;
      elevation = dy;
      const entry = lateral < 0 ? a.leftOuter : a.rightOuter;
      const exit = lateral < 0 ? b.leftOuter : b.rightOuter;
      halfWidth = entry + (exit - entry) * Math.max(0, Math.min(1, t));
    }
    if (best > (halfWidth + 2.25) ** 2 + 3.5 ** 2) {
      out.level = 0;
      return;
    }
    base.leftOuter = base.rightOuter = halfWidth;
    sampleTunnelLight(along, elevation, lateral, time, straight, out);
  }

  update(0);
  return { update, sample };
}

export interface CityAnimationState {
  lights: ReturnType<typeof gridLights>;
  clock: THREE.IUniform<number>;
  transit?: TransitRig;
  activity?: CityActivityRig;
  parked: THREE.InstancedMesh[];
  tunnel?: PlanFrame[];
  tunnelWaves?: TunnelWave[];
  /** Warm sodium bodywork sweep tint inside hydro-canyon rock tunnels (`arashi-dam`). */
  tunnelWarm?: boolean;
}

export function cityMotion(
  group: THREE.Group,
  plan: NetworkCityPlan,
  low: boolean,
  start: StartPose,
  options: { decorator?: CityDecorator; area?: StartArea; waterY?: number; skywayEdgeId?: string; route?: NetworkRoute } = {},
) {
  const tunnelWaves: TunnelWave[] = [];
  const state: CityAnimationState = { clock: { value: 0 }, parked: [], lights: gridLights(start), tunnelWaves };
  group.add(state.lights.mesh);
  const { decorator, area, waterY = -1.8, skywayEdgeId, route } = options;
  const shinkai = decorator === 'shinkai-bay';
  if (shinkai) {
    state.transit = createShinkaiTransitRig(group, plan, low, skywayEdgeId);
    if (!low) state.activity = createShinkaiCityActivity(group, plan, state.clock, area, start.z, waterY);
  } else if (decorator === 'kurogane-ridge' && route) {
    state.transit = createKuroganeMotionRig(group, route, low);
    const galleryFrames = kuroganeGalleryFrames(route);
    if (galleryFrames.length >= 2) tunnelWaves.push(tunnelWave(group, galleryFrames, low, false));
  } else if (decorator === 'minato-interchange' && route) {
    state.transit = createMinatoMotionRig(group, route, low);
  } else if (decorator === 'arashi-dam' && route) {
    state.transit = createArashiMotionRig(group, route, low);
    state.tunnelWarm = true;
  } else if (decorator === 'yotsuba-metro' && route) {
    state.transit = createYotsubaMotionRig(group, route, low);
  } else if (decorator === 'tatsumi-wangan' && route) {
    state.transit = createTatsumiMotionRig(group, route, low);
  } else if (decorator === 'sakuragi-canal' && route) {
    state.transit = createSakuragiMotionRig(group, route, low);
  } else if (decorator === 'kazan-steelworks' && route) {
    state.transit = createKazanMotionRig(group, route, low);
    state.tunnelWarm = true;
  }
  const arashi = decorator === 'arashi-dam';
  const kazan = decorator === 'kazan-steelworks';
  for (const tunnel of plan.tunnels) {
    if (!tunnel.authored || tunnel.frames.length < 2) continue;
    if (shinkai && tunnel.edgeId === skywayEdgeId && !state.tunnel) {
      state.tunnel = tunnel.frames;
      expresswayInfrastructure(group, tunnel.frames, state.clock, low);
    } else {
      tunnelWaves.push(tunnelWave(group, tunnel.frames, low, !(arashi && tunnel.edgeId === 'damTunnelWest') && !(kazan && tunnel.edgeId === 'slagTunnel')));
    }
  }
  return state;
}

export function cityMotionSystem(world: World<Car>, bus: GameBus, getState: () => CityAnimationState | undefined) {
  let tick = -1;
  const tunnelSample: TunnelLightSample = { level: 0, portal: 0, wave: 0, rib: 0 };
  const candidate: TunnelLightSample = { ...tunnelSample };
  bus.on('countdown', ({ secondsLeft }) => { tick = secondsLeft; });
  world.resetHooks.push(() => { tick = -1; });
  return {
    frame() {
      const state = getState();
      if (!state) return;
      const { transit, activity, tunnel, tunnelWaves } = state;
      const time = (state.clock.value = world.time);
      state.lights.set(gridSignal(world.race, tick));
      const player = world.player.vis.root.position;
      for (const batch of state.parked) {
        const sphere = batch.boundingSphere!;
        batch.visible = sphere.center.distanceToSquared(player) < (sphere.radius + 155) ** 2;
      }
      transit?.update(time);
      activity?.update(time, world.race);
      if (!FX.enabled || (!tunnel && !tunnelWaves?.length)) return;
      if (tunnelWaves) for (const wave of tunnelWaves) wave.update(time);
      for (const car of world.cars) {
        const { x, y, z } = car.vis.root.position;
        tunnelSample.level = 0;
        if (tunnel) sampleTunnelLight(x, y, z, time, tunnel, tunnelSample);
        if (tunnelWaves) for (const wave of tunnelWaves) {
          wave.sample(x, y, z, time, candidate);
          if (candidate.level > tunnelSample.level) Object.assign(tunnelSample, candidate);
        }
        if (tunnelSample.level <= 0.001) continue;
        const su = car.vis.surfaceUniforms;
        if (su) {
          su.uTunnelLevel.value = tunnelSample.level;
          su.uTunnelWave.value = 0.45 * tunnelSample.wave + 0.55 * tunnelSample.rib;
          su.uTunnelPortal.value = tunnelSample.portal;
          const p = tunnelSample.portal;
          if (state.tunnelWarm) {
            su.uTunnelColor.value.setRGB(
              1.0,
              0.70 + p * 0.24,
              0.24 + p * 0.44,
            );
          } else {
            su.uTunnelColor.value.setRGB(
              0.12 + p * 0.88,
              0.85 + p * 0.09,
              1.0 - p * 0.18,
            );
          }
        }
        const stripLift = tunnelSample.level * (0.45 + 0.35 * tunnelSample.wave);
        if (state.tunnelWarm) {
          car.vis.stripMat.color.r += stripLift;
          car.vis.stripMat.color.g += stripLift * 0.68;
          car.vis.stripMat.color.b += stripLift * 0.22;
        } else {
          car.vis.stripMat.color.g += stripLift * 0.85;
          car.vis.stripMat.color.b += stripLift;
        }
      }
    },
  };
}
