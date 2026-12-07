import { DEFAULT_CAR } from '../src/car/cars';
import { afterEach, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { CAR } from '../src/car/carConfig';
import { EventBus } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { raceSystem } from '../src/game/systems/race';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { RAPIER } from '../src/physics/rapier';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';
import { createProjection, createSection } from '../src/track/route';

const route = new NetworkRoute(ELEVATION_TRACK);
const DT = 1 / 120;
const worlds: PhysicsWorld[] = [];
function rig(s = 250) {
  const physics = new PhysicsWorld(route);
  worlds.push(physics);
  const car = new CarPhysics(route, physics);
  car.placeAt(s, 0);
  return { physics, car };
}
function edgeS(id: string, distance = 0) {
  return route.occurrences.find(o => o.edgeId === id)!.startS + distance;
}
function coastAt(car: CarPhysics, speed: number) {
  const n = car.support;
  const slope = -(n.nx * Math.sin(car.heading) + n.nz * Math.cos(car.heading)) / n.ny;
  const grade = car.grounded ? -CAR.gravity * CAR.gradeFactor * slope / Math.sqrt(1 + slope * slope) : 0;
  const beforeDrag = (speed - grade * DT) / (1 - (DEFAULT_CAR.stats.drag + 0.15) * DT);
  const entrySpeed = speed > DEFAULT_CAR.stats.maxSpeed
    ? (beforeDrag - DEFAULT_CAR.stats.maxSpeed * 1.2 * DT) / (1 - 1.2 * DT) : beforeDrag;
  car.vx = Math.sin(car.heading) * entrySpeed;
  car.vz = Math.cos(car.heading) * entrySpeed;
  car.drive(emptyInput(), DT);
}
afterEach(() => { vi.restoreAllMocks(); for (const world of worlds.splice(0)) world.free(); });

it('0011 test 2: PhysicsWorld probes agree with 3D projections every 0.5 m across the ribbon', () => {
  const { physics } = rig();
  const section = createSection(), projection = createProjection();
  const hit = { y: 0, nx: 0, ny: 1, nz: 0 };
  let maxError = 0;
  for (let s = 0; s < route.length; s += 0.5) {
    const p = route.sampleAt(s, section);
    for (const lateral of [0, -(p.leftWidth - 1.2), p.rightWidth - 1.2]) {
      const x = p.x - p.tz * lateral, z = p.z + p.tx * lateral;
      const projected = route.project(x, p.position.y, z, undefined, projection)!;
      expect(projected).toBeDefined();
      expect(physics.groundBelow(x, p.position.y + 1.5, z, 1.75, hit)).toBe(true);
      maxError = Math.max(maxError, Math.abs(hit.y - projected.surfaceY));
    }
  }
  expect(maxError).toBeLessThan(0.005);
});

it.each(['street', 'bridge'])('0011 test 3: 40 m/s on %s keeps its deck at every step', edge => {
  const { physics, car } = rig(edge === 'street' ? 190 : edgeS('bridge', 10));
  const end = edge === 'street' ? 60 : 50;
  const expectedY = edge === 'street' ? 0 : 8;
  for (let step = 0; step < 500 && (edge === 'street' ? car.z : car.x) < end; step++) {
    coastAt(car, 40);
    stepCars(physics, [car], DT);
    expect(car.y).toBe(Math.fround(expectedY));
    expect(car.grounded).toBe(true);
    expect(car.routeProjection.hint.edgeId).toBe(edge);
  }
  expect(edge === 'street' ? car.z : car.x).toBeGreaterThanOrEqual(end);
});

it('placeAt selects both crossing occurrences, resets air state, and recovers stale hints in one step', () => {
  const { physics, car } = rig();
  const crossing = [250, edgeS('bridge', 100)];
  const hints = crossing.map(s => ({ ...route.project(0, s === 250 ? 0 : 8, 0)!.hint }));
  for (let k = 0; k < 2; k++) {
    car.airTime = 2; car.airborne = true; car.grounded = false;
    car.placeAt(crossing[k], 0);
    expect([car.x, car.z]).toEqual([0, 0]);
    expect([car.y, car.prevY, car.vy]).toEqual([k * 8, k * 8, 0]);
    expect([car.grounded, car.airborne, car.airTime]).toEqual([true, false, 0]);
    Object.assign(car.routeProjection.hint, hints[1 - k]);
    car.drive(emptyInput(), DT);
    stepCars(physics, [car], DT);
    expect(car.routeProjection.hint.edgeId).toBe(k === 0 ? 'street' : 'bridge');
    expect(car.s).toBeCloseTo(crossing[k], 8);
  }
});

it('retains confirmed progress on a projection miss and throughout a fall from y=4', () => {
  const { physics, car } = rig();
  const confirmed = { ...car.proj };
  const project = vi.spyOn(route, 'project').mockReturnValue(undefined);
  car.drive(emptyInput(), DT); stepCars(physics, [car], DT);
  expect(car.proj).toEqual(confirmed);
  project.mockRestore();
  car.y = car.prevY = 4; car.grounded = false;
  car.body.setTranslation({ x: 0, y: 4, z: 0 }, true);
  const world = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
  const race = raceSystem(world, new EventBus(), { countdown: false });
  const progress = world.race!.cars.get(world.player)!.progress;
  let landed = false;
  for (let i = 0; i < 200; i++) {
    car.drive(emptyInput(), DT); stepCars(physics, [car], DT); race.step!(DT);
    expect(car.s).toBe(confirmed.s);
    expect(world.race!.cars.get(world.player)!.progress).toBe(progress);
    if (car.grounded) { landed = true; break; }
    expect(car.y).toBeGreaterThan(0);
  }
  expect(landed).toBe(true);
  expect(car.y).toBeCloseTo(0, 5);
  expect(car.routeProjection.hint.edgeId).toBe('street');
});

it.each([60, 90, 114])('0011 test 6: nitro top speed stays grounded across the R=500 crest (start %s m)', start => {
  const { physics, car } = rig(edgeS('ramp', start));
  const speed = DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult;
  let airSteps = 0;
  for (let step = 0; step < 500 && car.x < -80; step++) {
    coastAt(car, speed);
    expect(car.speed).toBeCloseTo(speed, 10);
    stepCars(physics, [car], DT);
    if (!car.grounded) airSteps++;
  }
  expect(car.x).toBeGreaterThanOrEqual(-80);
  expect(airSteps).toBe(0);
  expect(Math.abs(car.y - 8)).toBeLessThan(0.00005); // f32 controller correction after leaving the slope.
});

it('installs walls at the right deck heights, solid piers, and an underside that stops a rising car', () => {
  const { physics, car } = rig();
  stepCars(physics, [car], DT);
  for (const [origin, direction, distance] of [
    [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 7.4],
    [{ x: 0, y: 8, z: 0 }, { x: 0, y: 0, z: 1 }, 6.4],
    [{ x: -12, y: 2, z: -4 }, { x: 0, y: 0, z: 1 }, 3],
  ] as const) {
    const hit = physics.world.castRay(new RAPIER.Ray(origin, direction), 10, true, undefined, undefined, car.collider);
    expect(hit).not.toBeNull();
    expect(hit!.timeOfImpact).toBeCloseTo(distance, 2);
  }
  car.y = car.prevY = 5; car.vy = 12; car.grounded = false;
  car.body.setTranslation({ x: 0, y: 5, z: 0 }, true);
  let top = car.y;
  for (let i = 0; i < 70; i++) {
    car.drive(emptyInput(), DT); stepCars(physics, [car], DT);
    top = Math.max(top, car.y);
    expect(car.wallImpact).toBe(0);
  }
  expect(top).toBeGreaterThan(5.5);
  expect(top).toBeLessThanOrEqual(7 - 1.1 + 0.01);
});

it('six seeded AI cars run the game systems for 30 s, advance, and restart with both decks intact', () => {
  const physics = new PhysicsWorld(route); worlds.push(physics);
  const cars = Array.from({ length: 6 }, (_, k) => {
    const slot = gridSlot(k, 6, route.startS);
    const phys = new CarPhysics(route, physics); phys.placeAt(slot.s, slot.lane);
    return { phys, role: k === 0 ? 'player' as const : 'rival' as const,
      driver: new AIDriver(route, slot.aiLane, slot.skill, k * 0.7, 1234 + k) };
  });
  const world = createWorld(route, cars);
  const systems = createStepSystems(world, new EventBus(), emptyInput, { countdown: false });
  const before = cars.map(c => c.phys.s);
  const airborne = cars.map(() => 0);
  for (let i = 0; i < 30 / DT; i++) {
    const previous = cars.map(c => c.phys.s);
    const wasGrounded = cars.map(c => c.phys.grounded);
    stepWorld(world, systems, DT);
    for (const [k, { phys }] of cars.entries()) {
      expect([phys.x, phys.y, phys.z, phys.vx, phys.vy, phys.vz, phys.s, phys.heading].every(Number.isFinite)).toBe(true);
      let ds = phys.s - previous[k];
      if (ds < -route.length / 2) ds += route.length;
      if (ds > route.length / 2) ds -= route.length;
      expect(Math.abs(ds)).toBeLessThan(wasGrounded[k] ? 2 : 200); // Landing resumes confirmed projection; E5 owns race catch-up.
      if (!phys.grounded) { airborne[k]++; expect(ds).toBe(0); }
    }
  }
  expect(cars.every((c, k) => c.phys.s > before[k] + 500)).toBe(true);
  expect([...world.race!.cars.values()].every(c => c.progress > 500)).toBe(true);
  console.log('E4b 30 s AI', JSON.stringify({ s: cars.map(c => c.phys.s), airborne }));
  restartRace(world);
  expect(world.time).toBe(0);
  for (const [k, { phys }] of cars.entries()) expect(phys.s).toBeCloseTo(gridSlot(k, 6, route.startS).s, 5);
  const hit = { y: 0, nx: 0, ny: 1, nz: 0 };
  for (const y of [0, 8]) {
    expect(physics.groundBelow(0, y + 1.5, 0, 1.75, hit)).toBe(true); expect(hit.y).toBe(y);
    cars[0].phys.placeAt(y === 0 ? 250 : edgeS('bridge', 100), 0);
    coastAt(cars[0].phys, 40); stepCars(physics, world.physList, DT);
    expect(cars[0].phys.y).toBe(y);
  }
});
