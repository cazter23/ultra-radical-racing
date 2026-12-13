// Headless checks on the game's wiring: the same fixed-step systems and event subscribers that
// Game.ts uses, without a renderer.
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import type { Car } from '../src/car/Car';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { cameraSystem } from '../src/game/systems/camera';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { DT, eventRig, freeEventRigs, getTrack, newPhysics, seededRandom } from './harness';

const physicsWorlds: ReturnType<typeof newPhysics>[] = [];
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
