import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Car } from '../src/car/Car';
import { clearCarMaterials } from '../src/car/carMesh';
import { DEFAULT_CAR } from '../src/car/cars';
import { CREWS } from '../src/car/crews';
import { PAINTS, resolveLoadout } from '../src/car/customization';
import { CAR_MODELS } from '../src/car/models';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { nitroFxSystem } from '../src/game/systems/nitroFx';
import { screenFxSystem } from '../src/game/systems/screenFx';
import { createWorld } from '../src/game/world';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { planNetworkCity } from '../src/render/cityPlan';
import { cityMotionSystem, type CityAnimationState } from '../src/render/cityMotion';
import { createFxPools } from '../src/render/fx/fxPools';
import { MotionBlurPass } from '../src/render/postfx';
import { RENDER } from '../src/render/renderConfig';
import { gridLights } from '../src/render/startFestival';
import { sampleTunnelLight } from '../src/render/tunnelLighting';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { getTrack } from './harness';

function disposeMaterials(root: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  root.traverse(o => {
    if (o instanceof THREE.Mesh) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
    }
  });
  for (const m of mats) m.dispose();
}

afterEach(() => {
  clearCarMaterials();
  FX.enabled = true;
  RENDER.gfxPreset = 'high';
});

describe('F10 speed, lighting and finishing pass', () => {
  it('gives all six car models distinct boost accents, zeroed garage defaults, progressive lamps and thermal cooling', () => {
    const models = Object.values(CAR_MODELS);
    expect(new Set(models.map(m => m.style.boostHex)).size).toBe(models.length);

    const physics = new PhysicsWorld(null);
    try {
      for (const model of models) {
        // Garage preview build must start with static zeroed motion/tunnel/boost/rotor uniforms.
        const preview = model.build(PAINTS[0].spec);
        expect(preview.surfaceUniforms?.uSpeedHighlight.value).toBe(0);
        expect(preview.surfaceUniforms?.uTunnelLevel.value).toBe(0);
        expect(preview.surfaceUniforms?.uBoostRear.value).toBe(0);
        expect(preview.rotorHeatUniform?.value).toBe(0);
        expect(preview.boostHex).toBe(model.style.boostHex);
        disposeMaterials(preview.root);

        // Live racing car checks across stock & crew liveries.
        const crew = CREWS[0];
        const { paint, mods } = resolveLoadout({ carId: DEFAULT_CAR.id, slots: { livery: `livery:${crew.id}` } });
        const car = new Car(getTrack(), physics, paint.base, 'player', null, { ...DEFAULT_CAR, model: model.id }, paint, mods);
        car.phys.placeAt(30, 0);
        car.phys.fwdSpeed = 45; // 162 km/h

        // Immediate progressive brake lamp response vs slower rotor warm-up.
        car.syncVisual(1, 0.05, 1, 0.35);
        const lightTail = car.vis.tailMat!.color.r;
        const tapHeat = car.vis.rotorHeatUniform!.value;
        expect(lightTail).toBeGreaterThan(2.5);
        expect(tapHeat).toBeLessThan(0.15);

        car.syncVisual(1, 0.05, 1.05, 1.0);
        const fullTail = car.vis.tailMat!.color.r;
        expect(fullTail).toBeGreaterThan(lightTail);

        // Sustained braking warms rotors significantly; airflow cools faster at high speed than low speed.
        for (let k = 0; k < 20; k++) car.syncVisual(1, 0.05, 1.1 + k * 0.05, 1.0);
        const hotRotor = car.vis.rotorHeatUniform!.value;
        expect(hotRotor).toBeGreaterThan(0.5);

        car.phys.fwdSpeed = 55; // 198 km/h airflow cooling
        car.syncVisual(1, 0.5, 3.0, 0);
        const fastCooled = car.vis.rotorHeatUniform!.value;

        // Reset and compare low-speed cooling from same heated state.
        car.resetVisual();
        expect(car.vis.rotorHeatUniform!.value).toBe(0);
        expect(car.vis.surfaceUniforms!.uSpeedHighlight.value).toBe(0);
        car.phys.fwdSpeed = 45;
        for (let k = 0; k < 21; k++) car.syncVisual(1, 0.05, 4.0 + k * 0.05, 1.0);
        car.phys.fwdSpeed = 5; // 18 km/h low airflow
        car.syncVisual(1, 0.5, 6.0, 0);
        const slowCooled = car.vis.rotorHeatUniform!.value;
        expect(fastCooled).toBeLessThan(slowCooled);

        // Moving highlight strength scales up on High vs Low, and zeroes when FX is off.
        RENDER.gfxPreset = 'high';
        car.phys.fwdSpeed = 60;
        car.syncVisual(1, 0.1, 7.0, 0);
        const highHighlight = car.vis.surfaceUniforms!.uSpeedHighlight.value;
        RENDER.gfxPreset = 'low';
        car.syncVisual(1, 0.1, 7.1, 0);
        const lowHighlight = car.vis.surfaceUniforms!.uSpeedHighlight.value;
        expect(highHighlight).toBeGreaterThan(lowHighlight);
        expect(lowHighlight).toBeGreaterThan(0);

        FX.enabled = false;
        car.syncVisual(1, 0.1, 7.2, 1.0);
        expect(car.vis.surfaceUniforms!.uSpeedHighlight.value).toBe(0);
        expect(car.vis.rotorHeatUniform!.value).toBe(0);
        expect(car.vis.tailMat!.color.r).toBeCloseTo(2.2, 4);
        FX.enabled = true;
        RENDER.gfxPreset = 'high';

        disposeMaterials(car.vis.root);
      }
    } finally {
      physics.free();
    }
  });

  it('ramps Bay Tunnel lighting smoothly with portal contrast, rival coverage, elevation locality and restart cleanup', () => {
    const route = new NetworkRoute(SHINKAI_BAY_TRACK);
    const plan = planNetworkCity(route);
    const frames = plan.tunnels.find(t => t.edgeId === 'bayTunnel')!.frames;
    const start = frames[0];
    const end = frames[frames.length - 1];
    const midX = (start.x + end.x) * 0.5;

    // Outside -> entrance ramp -> interior -> exit ramp -> outside, plus elevation isolation.
    const farBefore = sampleTunnelLight(start.x + 25, start.y, start.z, 0, frames);
    const portalIn = sampleTunnelLight(start.x, start.y, start.z, 0, frames);
    const interior = sampleTunnelLight(midX, start.y, start.z, 0, frames);
    const portalOut = sampleTunnelLight(end.x, end.y, end.z, 0, frames);
    const farAfter = sampleTunnelLight(end.x - 25, end.y, end.z, 0, frames);
    const streetBelow = sampleTunnelLight(midX, 0, start.z, 0, frames);

    expect(farBefore.level).toBe(0);
    expect(portalIn.level).toBeGreaterThan(0.2);
    expect(portalIn.level).toBeLessThan(0.8);
    expect(portalIn.portal).toBeGreaterThan(0.85);
    expect(interior.level).toBeCloseTo(1, 5);
    expect(interior.portal).toBeLessThan(0.1);
    expect(portalOut.level).toBeGreaterThan(0.2);
    expect(portalOut.level).toBeLessThan(0.8);
    expect(portalOut.portal).toBeGreaterThan(0.85);
    expect(farAfter.level).toBe(0);
    expect(streetBelow.level).toBe(0);

    // cityMotionSystem lights both player and rivals inside the tunnel and restores cleanly outside / F-off.
    const physics = new PhysicsWorld(route);
    try {
      const pCar = new Car(route, physics, 0xff2244, 'player', null, DEFAULT_CAR);
      const rCar = new Car(route, physics, 0x22ccff, 'rival', null, { ...DEFAULT_CAR, model: 'vector-wedge' });
      const world = createWorld(route, [pCar, rCar]);
      const bus = new EventBus<GameEvents>();
      const state: CityAnimationState = { clock: { value: 0 }, parked: [], lights: gridLights(0), tunnel: frames };
      const sys = cityMotionSystem(world, bus, () => state);

      pCar.vis.root.position.set(midX, start.y, start.z);
      rCar.vis.root.position.set(start.x, start.y, start.z);
      sys.frame();
      expect(pCar.vis.surfaceUniforms!.uTunnelLevel.value).toBeCloseTo(1, 4);
      expect(rCar.vis.surfaceUniforms!.uTunnelLevel.value).toBeGreaterThan(0.2);
      expect(rCar.vis.surfaceUniforms!.uTunnelPortal.value).toBeGreaterThan(0.85);

      // Visual sync outside tunnel & F-off restores baseline cleanly.
      pCar.phys.placeAt(30, 0);
      pCar.syncVisual(1, 0.016, 2);
      expect(pCar.vis.surfaceUniforms!.uTunnelLevel.value).toBe(0);
      rCar.resetVisual();
      expect(rCar.vis.surfaceUniforms!.uTunnelLevel.value).toBe(0);
      state.lights.mesh.geometry.dispose();
      (state.lights.mesh.material as THREE.Material).dispose();
      disposeMaterials(pCar.vis.root);
      disposeMaterials(rCar.vis.root);
    } finally {
      physics.free();
    }
  });

  it('uses model-specific boost accents and clears flames, trails, glow and distortion immediately when FX turns off', () => {
    const track = getTrack();
    const physics = new PhysicsWorld(track);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 1.78, 0.1, 1000);
    camera.position.set(0, 3, -8);
    camera.lookAt(0, 1, 20);
    camera.updateMatrixWorld();

    try {
      // Equip REDSHIFT livery on Solstice LM to verify boost accent stays model-specific (0x38ffe0).
      const { paint, mods } = resolveLoadout({ carId: 'solstice-gt', slots: { livery: 'livery:redshift' } });
      const solsticeDef = { ...DEFAULT_CAR, model: 'solstice-gt' };
      const player = new Car(track, physics, paint.base, 'player', null, solsticeDef, paint, mods);
      player.phys.placeAt(10, 0);
      player.phys.fwdSpeed = 70;
      player.phys.vz = 70;
      player.phys.boosting = true;
      player.syncVisual(1, 0.016, 1);
      player.boostVis = 1;
      const pos = player.vis.root.position;
      const h = player.vis.root.rotation.y;
      camera.position.set(pos.x - Math.sin(h) * 8, pos.y + 3, pos.z - Math.cos(h) * 8);
      camera.lookAt(pos.x + Math.sin(h) * 10, pos.y + 1, pos.z + Math.cos(h) * 10);
      camera.updateMatrixWorld();

      const world = createWorld(track, [player]);
      const bus = new EventBus<GameEvents>();
      const pools = createFxPools(scene);
      const nitro = nitroFxSystem(world, bus, scene, camera, pools);
      const motion = new MotionBlurPass();
      const screen = screenFxSystem(world, bus, camera, motion);

      bus.emit('nitroStart', { car: player });
      nitro.frame!(0.016, 1, 1);
      screen.frame!(0.016, 1, 1);

      expect(player.vis.surfaceUniforms!.uBoostRear.value).toBeGreaterThan(0.5);
      const expectedCol = new THREE.Color(CAR_MODELS['solstice-gt'].style.boostHex);
      expect(player.vis.surfaceUniforms!.uBoostColor.value.r).toBeCloseTo(expectedCol.r, 3);
      expect(player.vis.surfaceUniforms!.uBoostColor.value.g).toBeCloseTo(expectedCol.g, 3);
      expect(player.vis.surfaceUniforms!.uBoostColor.value.b).toBeCloseTo(expectedCol.b, 3);
      expect(motion.enabled).toBe(true);

      // Toggle F off mid-boost: flames, trails and motion/haze must clear immediately.
      FX.enabled = false;
      player.syncVisual(1, 0.016, 1.02);
      nitro.frame!(0.016, 1, 1.02);
      screen.frame!(0.016, 1, 1.02);

      expect(player.vis.surfaceUniforms!.uBoostRear.value).toBe(0);
      expect(motion.enabled).toBe(false);
      expect(motion.strength).toBe(0);
      const flameMesh = scene.children.find(o => o instanceof THREE.Mesh && o.renderOrder === 6) as THREE.Mesh;
      const trailMesh = scene.children.find(o => o instanceof THREE.Mesh && o.renderOrder === 5) as THREE.Mesh;
      expect(flameMesh.visible).toBe(false);
      expect(trailMesh.visible).toBe(false);

      nitro.dispose?.();
      screen.dispose?.();
      pools.dispose();
      motion.dispose();
      disposeMaterials(player.vis.root);
    } finally {
      physics.free();
    }
  });

  it('emits night headlight beams and crimson taillight trails when grounded, clearing on FX off', () => {
    const track = getTrack();
    const physics = new PhysicsWorld(track);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 1.78, 0.1, 1000);
    const prevNight = RENDER.nightGlow;
    try {
      RENDER.nightGlow = 1;
      const { paint, mods } = resolveLoadout({ carId: 'shinkai-rs', slots: { headlights: 'head:ice', underglow: 'glow:blue' } });
      const player = new Car(track, physics, paint.base, 'player', null, DEFAULT_CAR, paint, mods);
      player.phys.placeAt(10, 0);
      player.phys.fwdSpeed = 55; // 198 km/h
      player.phys.vz = 55;
      player.syncVisual(1, 0.016, 1);
      const pos = player.vis.root.position;
      camera.position.set(pos.x, pos.y + 3, pos.z - 8);
      camera.lookAt(pos.x, pos.y + 1, pos.z + 10);
      camera.updateMatrixWorld();

      const world = createWorld(track, [player]);
      const bus = new EventBus<GameEvents>();
      const pools = createFxPools(scene);
      const nitro = nitroFxSystem(world, bus, scene, camera, pools);

      nitro.frame!(0.016, 1, 1);
      const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.vis.root.rotation.y);
      player.vis.root.position.addScaledVector(fwd, 1.5);
      nitro.frame!(0.016, 1, 1.02);
      pools.glow.update(0.016);

      const trailMesh = scene.children.find(o => o instanceof THREE.Mesh && o.renderOrder === 5) as THREE.Mesh;
      expect(pools.glow.mesh.visible).toBe(true);
      expect(trailMesh.visible).toBe(true);

      FX.enabled = false;
      nitro.frame!(0.016, 1, 1.04);
      pools.glow.update(0.016);
      expect(pools.glow.mesh.visible).toBe(false);
      expect(trailMesh.visible).toBe(false);

      nitro.dispose?.();
      pools.dispose();
      disposeMaterials(player.vis.root);
    } finally {
      RENDER.nightGlow = prevNight;
      physics.free();
    }
  });
});
