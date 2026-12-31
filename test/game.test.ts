// Headless checks on the game's wiring: the same fixed-step systems and event subscribers that
// Game.ts uses, without a renderer.
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { ChaseCamera } from '../src/camera/ChaseCamera';
import { Car } from '../src/car/Car';
import { CarPhysics } from '../src/car/CarPhysics';
import { gearCount } from '../src/car/drivetrain';
import { EventBus, type GameEvents } from '../src/game/events';
import { disposeScene } from '../src/render/disposeScene';
import { FX } from '../src/game/fx';
import { gridSlot } from '../src/game/grid';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { bloomKickSystem } from '../src/game/systems/bloomKick';
import { cameraSystem } from '../src/game/systems/camera';
import { drivingFxSystem } from '../src/game/systems/drivingFx';
import { eventDetectionSystem } from '../src/game/systems/eventDetection';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RENDER } from '../src/render/renderConfig';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { DT, eventRig, freeEventRigs, getTrack, newPhysics, openTrack, seededRandom, stepBare } from './harness';

const physicsWorlds: PhysicsWorld[] = [];
afterEach(() => {
  freeEventRigs();
  for (const physics of physicsWorlds.splice(0)) physics.free();
});

/** A grid of 6 AI cars; the player-role car is AI-driven too, as under `?autopilot`. */
function autopilotWorld() {
  const track = getTrack();
  const total = AI.count + 1;
  const physics = newPhysics(track);
  physicsWorlds.push(physics);
  const cars: CarEntity[] = [];
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total, track.startS);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(track.wrapS(slot.s), slot.lane);
    cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver: new AIDriver(track, slot.aiLane, slot.skill) });
  }
  const world = createWorld(track, cars);
  const bus = new EventBus<GameEvents>();
  const keys = { ...emptyInput() };
  const systems = createStepSystems(world, bus, () => keys);
  return { world, bus, keys, systems };
}

describe('?autopilot wiring', () => {
  beforeAll(() => void vi.spyOn(Math, 'random').mockImplementation(seededRandom()));
  afterAll(() => vi.restoreAllMocks());

  it('the player-role car laps cleanly with no wall hits or car bumps in 60 s', () => {
    const { world, bus, systems } = autopilotWorld();
    const walls: unknown[] = [];
    bus.on('wallHit', (e) => walls.push(e));
    const start = world.player.phys.s;
    let travelled = 0;
    let prev = start;
    const L = world.track.length;
    for (let i = 0; i < 60 / DT; i++) {
      stepWorld(world, systems, DT);
      let d = world.player.phys.s - prev;
      if (d < -L / 2) d += L;
      if (d > L / 2) d -= L;
      travelled += d;
      prev = world.player.phys.s;
    }
    expect(travelled / L).toBeGreaterThan(1);
    expect(walls).toHaveLength(0);
  });

  it('the keyboard still controls nitro on the autopilot car', () => {
    const { world, keys, systems } = autopilotWorld();
    while (world.race!.phase === 'countdown') stepWorld(world, systems, DT);
    keys.nitro = true;
    for (let i = 0; i < 30; i++) stepWorld(world, systems, DT);
    expect(world.player.phys.boosting).toBe(true);
    for (const c of world.cars) if (c !== world.player) expect(c.phys.boosting).toBe(false);
  });
});

describe('camera shake subscriber', () => {
  function setup() {
    const r = eventRig(getTrack(), 200);
    const camera = new THREE.PerspectiveCamera();
    const { chase } = cameraSystem(r.world as unknown as World<Car>, r.bus, camera);
    const shake = vi.spyOn(chase, 'addShake');
    const rival: CarEntity = { phys: new CarPhysics(getTrack(), r.world.physics), role: 'rival', driver: null };
    return { r, shake, rival };
  }

  it('a player wall hit shakes the camera by min(1, impact / 25)', () => {
    const { r, shake } = setup();
    r.bus.emit('wallHit', { car: r.car, impact: 10 });
    r.bus.emit('wallHit', { car: r.car, impact: 40 });
    expect(shake.mock.calls).toEqual([[10 / 25], [1]]);
  });

  it('ignores light taps (impact ≤ 3) and rival hits', () => {
    const { r, shake, rival } = setup();
    r.bus.emit('wallHit', { car: r.car, impact: 3 });
    r.bus.emit('wallHit', { car: rival, impact: 20 });
    expect(shake).not.toHaveBeenCalled();
  });

  it('a real wall hit in the sim reaches the camera once', () => {
    const { r, shake } = setup();
    r.input.steer = 1;
    for (let i = 0; i < 1.5 / DT; i++) r.step();
    expect(shake).toHaveBeenCalledTimes(1);
  });
});

describe('placement and restart', () => {
  it('selects first gear silently after placeAt from top gear', () => {
    const r = eventRig(openTrack(), 250);
    r.step();
    expect(r.world.drivetrains.get(r.car)?.gear).toBe(gearCount());

    r.phys.placeAt(60, 0);
    r.input.throttle = 0;
    for (let i = 0; i < 1 / DT; i++) r.step();

    expect(r.world.drivetrains.get(r.car)?.gear).toBe(1);
    expect(r.count('gearShift')).toBe(0);
  });

  it('gives equal seeded fields the same sequence of rerolls regardless of the previous run', () => {
    const setup = defaultRaceSetup({ trackId: 'test', seed: 42, autopilot: true });
    const a = buildRaceWorld(setup);
    const b = buildRaceWorld(setup);
    physicsWorlds.push(a.physics, b.physics);
    const systemsA = createStepSystems(a, new EventBus<GameEvents>(), emptyInput, { countdown: false });
    const systemsB = createStepSystems(b, new EventBus<GameEvents>(), emptyInput, { countdown: false });
    const drive = (world: World, systems: typeof systemsA, steps: number) => {
      for (let i = 0; i < steps; i++) stepWorld(world, systems, DT);
      return world.cars.map(({ phys }) => [phys.x, phys.z, phys.heading, phys.nitro]);
    };

    const fresh = drive(a, systemsA, 600);
    let previous = fresh;
    const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(100));
    try {
      for (let reroll = 0; reroll < 3; reroll++) {
        restartRace(a, { reroll: true });
        restartRace(b, { reroll: true });
        const next = drive(a, systemsA, 600);
        expect(drive(b, systemsB, 600)).toEqual(next);
        expect(next).not.toEqual(previous);
        previous = next;
        drive(a, systemsA, 120);
      }
      restartRace(a);
      expect(drive(a, systemsA, 600)).toEqual(previous);
    } finally {
      random.mockRestore();
    }
  });

  it('places on the requested occurrence of a shared edge and clears old contacts', () => {
    const track = new NetworkRoute({ ...ELEVATION_TRACK, route: [...ELEVATION_TRACK.route, ...ELEVATION_TRACK.route] });
    const physics = new PhysicsWorld(track);
    physicsWorlds.push(physics);
    const car = new CarPhysics(track, physics);
    const other = new CarPhysics(track, physics);
    const first = track.occurrences[0];
    const repeated = track.occurrences[ELEVATION_TRACK.route.length];
    car.placeAt(first.startS + 80, 0);
    car.touchingWall = true;
    car.touching.add(other);

    const requestedS = repeated.startS + 80;
    car.placeAt(requestedS + track.length, 1);
    expect(car.routeProjection.hint.occurrence).toBe(repeated.occurrence);
    expect(car.routeProjection.hint.edgeId).toBe(first.edgeId);
    expect(car.s).toBeCloseTo(requestedS);
    expect(car.proj.lateral).toBeCloseTo(1);
    expect(car.touchingWall).toBe(false);
    expect(car.touching.size).toBe(0);
    stepBare(physics, [car], [emptyInput()]);
    expect(car.routeProjection.hint.occurrence).toBe(repeated.occurrence);
  });

  it('clears active spans silently at restart and restores the speed cap', () => {
    const r = eventRig(getTrack(), 0);
    const detect = eventDetectionSystem(r.world, r.bus);
    r.phys.drifting = r.phys.boosting = true;
    r.phys.maxSpeedMul = 0.5;
    detect.step!(DT);
    expect(r.events.map(({ type }) => type)).toEqual(['driftStart', 'nitroStart']);
    r.events.length = 0;

    restartRace(r.world);
    expect(r.events).toEqual([]);
    expect(r.phys.maxSpeedMul).toBe(1);
    r.phys.drifting = r.phys.boosting = true;
    detect.step!(DT);
    expect(r.events.map(({ type }) => type)).toEqual(['driftStart', 'nitroStart']);
  });

  it('clears the finish framing when the chase camera snaps back to a car', () => {
    const r = eventRig(getTrack(), 0);
    const camera = new THREE.PerspectiveCamera();
    const chase = new ChaseCamera(camera);
    const car = { ...r.car, vis: { root: new THREE.Group() }, boostVis: 0 } as Car;
    camera.setViewOffset(800, 600, 200, 0, 800, 600);

    chase.snap(car);

    expect(camera.view?.enabled).toBe(false);
  });
});

it('debounces near-miss edges per kind and clears their cooldowns on restart', () => {
  const r = eventRig(getTrack(), 0);
  const detect = eventDetectionSystem(r.world, r.bus);
  const misses: string[] = [];
  r.bus.on('nearMiss', ({ kind }) => misses.push(kind));
  r.phys.nearMissWall = true;
  detect.step!(DT);
  r.phys.nearMissWall = false;
  detect.step!(DT);

  r.world.time = 0.1;
  r.phys.nearMissWall = r.phys.nearMissCar = true;
  detect.step!(DT);
  expect(misses).toEqual(['wall', 'car']);

  r.phys.nearMissWall = false;
  detect.step!(DT);
  r.world.time = 0.5;
  r.phys.nearMissWall = true;
  detect.step!(DT);
  expect(misses).toEqual(['wall', 'car', 'wall']);

  restartRace(r.world);
  r.phys.nearMissWall = r.phys.nearMissCar = true;
  detect.step!(DT);
  expect(misses).toEqual(['wall', 'car', 'wall', 'wall', 'car']);
});

it('removes bloom kick, live marks and particles, and car motion effects when FX is switched off', () => {
  const r = eventRig(getTrack(), 0);
  const car = new Car(r.world.track, r.world.physics, 0xff4488, 'player');
  car.phys.placeAt(60, 0);
  const world = createWorld(r.world.track, [car]);
  const scene = new THREE.Scene();
  scene.add(car.vis.root);
  const camera = new THREE.PerspectiveCamera();
  const driving = drivingFxSystem(world, r.bus, scene, camera);
  const [skids, scuffs, street] = scene.children.slice(-3);
  const bloom = { strength: 0 };
  const kick = bloomKickSystem(world, bloom as Parameters<typeof bloomKickSystem>[1]);
  const fxEnabled = FX.enabled;
  try {
    FX.enabled = true;
    Object.assign(car.phys, {
      vx: 30, fwdSpeed: 30, latSpeed: 10, slip: 0.8, drifting: true,
      longAccel: 10, nitro: 1, boosting: true, touchingWall: true,
    });
    const frame = (time: number) => {
      car.syncVisual(1, 0.05, time);
      camera.position.copy(car.vis.root.position);
      driving.frame!(0.05, 1, time);
      kick.frame!(0.05, 1, time);
    };
    frame(1);
    r.bus.emit('wallHit', { car, impact: 20 });
    frame(1.05);
    expect(bloom.strength).toBeGreaterThan(RENDER.bloomStrength);
    expect(car.vis.body.rotation.x).not.toBe(0);
    expect(car.vis.body.rotation.z).not.toBe(0);
    const inflight = [driving.pools.smoke, driving.pools.sparks, driving.pools.flash, driving.pools.glow];
    expect(inflight.every(({ mesh }) => mesh.visible)).toBe(true);
    expect([skids, scuffs].every(({ visible }) => visible)).toBe(true);

    FX.enabled = false;
    frame(1.1);
    expect(bloom.strength).toBe(RENDER.bloomStrength);
    expect(car.vis.body.rotation.x).toBe(0);
    expect(car.vis.body.rotation.z).toBe(0);
    expect(car.vis.body.position.y).toBe(car.vis.body.userData.rideOffset ?? 0);
    const baseGlow = new THREE.Color(car.hex).multiplyScalar(0.55);
    expect(car.vis.underglowMat.color.equals(baseGlow)).toBe(true);
    expect(inflight.every(({ mesh }) => !mesh.visible)).toBe(true);
    expect([skids, scuffs, street].every(({ visible }) => !visible)).toBe(true);

    r.bus.emit('wallHit', { car, impact: 20 });
    frame(1.15);
    expect(inflight.every(({ mesh }) => !mesh.visible)).toBe(true);
    car.phys.drifting = car.phys.touchingWall = false;
    FX.enabled = true;
    frame(1.2);
    expect(inflight.every(({ mesh }) => !mesh.visible)).toBe(true);
  } finally {
    FX.enabled = fxEnabled;
    driving.dispose?.();
    disposeScene(scene);
  }
});

it('buildRaceWorld frees its PhysicsWorld if createCar throws partway through the grid', () => {
  const setup = defaultRaceSetup({ trackId: 'test', laps: 1, seed: 7 });
  let freeSpy: ReturnType<typeof vi.spyOn> | undefined;
  let calls = 0;
  expect(() => buildRaceWorld(setup, {
    track: getTrack(),
    createCar({ track, physics, role, driver, definition }) {
      if (!freeSpy) freeSpy = vi.spyOn(physics, 'free');
      calls++;
      if (calls === 2) throw new Error('boom on second car');
      return { phys: new CarPhysics(track, physics, definition.stats), role, driver };
    },
  })).toThrow('boom on second car');
  expect(freeSpy).toHaveBeenCalledTimes(1);
});
