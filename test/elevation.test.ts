import { DEFAULT_CAR } from '../src/car/cars';
import { afterEach, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { CAR } from '../src/car/carConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { FX } from '../src/game/fx';
import { gridSlot } from '../src/game/grid';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { eventDetectionSystem } from '../src/game/systems/eventDetection';
import { raceSystem } from '../src/game/systems/race';
import { rumbleSystem } from '../src/game/systems/rumble';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { INPUT } from '../src/input/inputConfig';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { ELEVATION_TRACK } from '../src/track/elevationTrackDef';

const route = new NetworkRoute(ELEVATION_TRACK);
const DT = 1 / 120;
const worlds: PhysicsWorld[] = [];
const defaults = { ...CAR }, inputDefaults = { ...INPUT }, fxDefault = FX.enabled;
afterEach(() => {
  Object.assign(CAR, defaults); Object.assign(INPUT, inputDefaults); FX.enabled = fxDefault;
  vi.restoreAllMocks();
  for (const p of worlds.splice(0)) p.free();
});
const edgeS = (id: string, distance = 0) => route.occurrences.find(o => o.edgeId === id)!.startS + distance;
function rig(s = edgeS('jump', 15), lateral = 0) {
  const physics = new PhysicsWorld(route); worlds.push(physics);
  const car = new CarPhysics(route, physics); car.placeAt(s, lateral);
  const world = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
  const bus = new EventBus<GameEvents>();
  const events = eventDetectionSystem(world, bus);
  return { car, physics, world, bus, events };
}
function raise(car: CarPhysics, y: number) {
  car.y = car.prevY = y; car.grounded = false; car.airborne = false;
  car.body.setTranslation({ x: car.x, y, z: car.z }, true);
}
/** Hold flat speed through the real drive function; cancel only its specified ground forces. */
function fixedSpeed(car: CarPhysics, speed: number) {
  const n = car.support;
  const slope = -(n.nx * Math.sin(car.heading) + n.nz * Math.cos(car.heading)) / n.ny;
  const grade = car.grounded ? -CAR.gravity * CAR.gradeFactor * slope / Math.sqrt(1 + slope * slope) : 0;
  const entry = car.airborne ? speed : (speed - grade * DT) / (1 - (DEFAULT_CAR.stats.drag + 0.15) * DT);
  car.vx = Math.sin(car.heading) * entry; car.vz = Math.cos(car.heading) * entry;
  car.drive(emptyInput(), DT);
}

it.each([40, 15])('0011 tests 4/5/11: %s m/s crest, impact, events, rumble and progress', speed => {
  const { car, physics, world, bus, events } = rig();
  const race = raceSystem(world, bus, { countdown: false });
  const takeoff = vi.fn(), landing = vi.fn(), wallHit = vi.fn(), nearMiss = vi.fn();
  bus.on('takeoff', takeoff); bus.on('landing', landing); bus.on('wallHit', wallHit); bus.on('nearMiss', nearMiss);
  const playEffect = vi.fn().mockResolvedValue('complete');
  FX.enabled = false;
  rumbleSystem(world, bus, () => ({ playEffect }));
  let airSteps = 0, launchX = NaN, touchdownX = NaN, impact = NaN;
  const initialNitro = car.nitro, lastWall = car['lastWallT'];
  const initialS = car.s, initialProgress = world.race!.cars.get(world.player)!.progress;
  let prevProgress = initialProgress;
  let prevS = car.s;
  for (let k = 0; k < 800 && car.x < 150; k++) {
    const grounded = car.grounded;
    fixedSpeed(car, speed);
    stepCars(physics, [car], DT); senseCars([car], DT); events.step!(DT); race.step!(DT); world.time += DT;
    if (!car.grounded) {
      airSteps++;
      expect(car.s).toBe(prevS);
      expect(world.race!.cars.get(world.player)!.progress).toBe(prevProgress);
      if (grounded) launchX = car.x;
    } else if (!grounded) {
      touchdownX = car.x; impact = car.landImpact;
      expect(car.y).toBeGreaterThanOrEqual(car.support.y - 0.01);
    }
    expect(car.wallImpact).toBe(0);
    expect(car['lastWallT']).toBe(lastWall);
    expect(car.nitro).toBe(initialNitro);
    prevProgress = world.race!.cars.get(world.player)!.progress; prevS = car.s;
  }
  expect(car.x).toBeGreaterThanOrEqual(150);
  expect(wallHit).not.toHaveBeenCalled(); expect(nearMiss).not.toHaveBeenCalled();
  expect(world.race!.cars.get(world.player)!.progress).toBeCloseTo(initialProgress + car.s - initialS, 6);
  if (speed === 40) {
    expect(Math.abs(airSteps - 100)).toBeLessThanOrEqual(3);
    expect(launchX).toBeGreaterThanOrEqual(88); expect(launchX).toBeLessThan(90);
    expect(touchdownX).toBeGreaterThanOrEqual(122); expect(touchdownX).toBeLessThanOrEqual(130);
    expect(Math.abs(impact - 6.7)).toBeLessThanOrEqual(0.5);
    expect(takeoff).toHaveBeenCalledTimes(1); expect(landing).toHaveBeenCalledTimes(1);
    expect(landing.mock.calls[0][0].airTime).toBeCloseTo(airSteps * DT, 12);
    expect(playEffect).toHaveBeenCalledTimes(1);
    expect(playEffect.mock.calls[0][1].strongMagnitude).toBeCloseTo(INPUT.rumbleLanding * impact / 18, 12);
    console.log('E5 jump measurements', { airSteps, seconds: airSteps * DT, launchX, touchdownX, impact });
  } else {
    expect(airSteps).toBe(0); expect(takeoff).not.toHaveBeenCalled(); expect(landing).not.toHaveBeenCalled();
    expect(playEffect).not.toHaveBeenCalled();
  }
});

it('0011 test 4: a 20 m drop has no wall hit or fill and one landing at about 28 m/s', () => {
  const { car, physics, world, bus, events } = rig(100);
  raise(car, 20);
  const takeoff = vi.fn(), landing = vi.fn(), wall = vi.fn(), near = vi.fn();
  bus.on('takeoff', takeoff); bus.on('landing', landing); bus.on('wallHit', wall); bus.on('nearMiss', near);
  const nitro = car.nitro, wallT = car['lastWallT'];
  let impact = 0;
  for (let k = 0; k < 260; k++) {
    car.drive(emptyInput(), DT); stepCars(physics, [car], DT); senseCars([car], DT); events.step!(DT); world.time += DT;
    expect(car.y).toBeGreaterThanOrEqual(-0.01); expect(car.wallImpact).toBe(0);
    expect(car.nitro).toBe(nitro); expect(car['lastWallT']).toBe(wallT);
    impact = Math.max(impact, car.landImpact);
  }
  expect(car.grounded).toBe(true); expect(takeoff).toHaveBeenCalledTimes(1); expect(landing).toHaveBeenCalledTimes(1);
  expect(wall).not.toHaveBeenCalled(); expect(near).not.toHaveBeenCalled();
  const gravity = CAR.gravity * CAR.fallGravityMultiplier;
  expect(Math.abs(impact - Math.sqrt(2 * gravity * 20))).toBeLessThan(gravity * DT);
  console.log('E5 drop impact', impact);
});

it('0011 test 7: grade adds 1.12 ± 0.06 m/s² on the 7% ramp and disabling it is exact', () => {
  const ramp = rig(edgeS('ramp', 50)).car, flat = rig(100).car;
  const speeds = (factor: number) => {
    CAR.gradeFactor = factor;
    ramp.vx = 30; ramp.vz = 0; flat.vx = 0; flat.vz = 30;
    ramp.drive(emptyInput(), DT); flat.drive(emptyInput(), DT);
    return { ramp: ramp.speed, flat: flat.speed };
  };
  const withGrade = speeds(1), noGrade = speeds(0);
  const extraDecel = (withGrade.flat - withGrade.ramp) / DT;
  expect(Math.abs(extraDecel - 1.12)).toBeLessThan(0.06);
  expect(noGrade.ramp).toBe(noGrade.flat);
  console.log('E5 7% additional deceleration', extraDecel);
});

it('no-creep applies below 0.5 m/s on grades below 15%, while throttle can climb', () => {
  const { car } = rig(edgeS('ramp', 50));
  for (let k = 0; k < 120; k++) car.drive(emptyInput(), DT);
  expect(car.speed).toBe(0);
  car.drive({ ...emptyInput(), throttle: 1 }, DT); expect(car.vx).toBeGreaterThan(0);
  // A steeper grade is deliberately outside the no-creep rule.
  car.vx = car.vz = 0; Object.assign(car.support, { nx: -0.2, ny: 1, nz: 0 });
  car.drive(emptyInput(), DT); expect(car.vx).toBeLessThan(0);
});

it('air handling freezes drift and velocity, clamps nose yaw, and only nitro pushes and drains', () => {
  const { car, physics } = rig(100);
  raise(car, 15); car.airborne = true; car.airTime = 0.1; car.vz = 40;
  car.drifting = true; car.slip = 0.3;
  const initialNitro = car.nitro;
  for (let k = 0; k < 60; k++) {
    car.drive({ ...emptyInput(), steer: 1, throttle: 1, brake: 1, handbrake: true }, DT);
    expect(car.vx).toBe(0); expect(car.vz).toBe(40); expect(car.drifting).toBe(true);
    expect(car.heading).toBeCloseTo(-Math.min(DEFAULT_CAR.stats.maxSlip, (k + 1) * CAR.airYawRate * DT), 12);
    car.fillNitro(DT); expect(car.nitro).toBe(initialNitro);
  }
  const vx = car.vx, vz = car.vz;
  car.drive({ ...emptyInput(), nitro: true }, DT);
  expect(car.vx - vx).toBeCloseTo(Math.sin(car.heading) * DEFAULT_CAR.stats.extraAccel * DT, 12);
  expect(car.vz - vz).toBeCloseTo(Math.cos(car.heading) * DEFAULT_CAR.stats.extraAccel * DT, 12);
  expect(car.nitro).toBe(initialNitro - DEFAULT_CAR.stats.drainRate * DT);
  stepCars(physics, [car], DT); expect(car.grounded).toBe(false);
});

it('landing thresholds suppress seam hops and permit a short hard touchdown, once', () => {
  const { car, bus, events } = rig();
  const landing = vi.fn(); bus.on('landing', landing);
  car.grounded = false; car.airborne = false; events.step!(DT);
  car.grounded = true; car.landedAirTime = DT; car.landImpact = 0.2; events.step!(DT);
  expect(landing).not.toHaveBeenCalled();
  car.grounded = false; events.step!(DT);
  car.grounded = true; car.landedAirTime = DT; car.landImpact = 3; events.step!(DT); events.step!(DT);
  expect(landing).toHaveBeenCalledTimes(1);
});

it('0011 test 8: cars crossing the same XZ on the two decks never contact or fill nitro', () => {
  const { car: street, physics } = rig(245);
  const bridge = new CarPhysics(route, physics); bridge.placeAt(edgeS('bridge', 95), 0);
  let closest = Infinity;
  for (let k = 0; k < 30; k++) {
    fixedSpeed(street, 40); fixedSpeed(bridge, 40);
    expect(stepCars(physics, [street, bridge], DT)).toEqual([]); senseCars([street, bridge], DT);
    closest = Math.min(closest, Math.hypot(street.x - bridge.x, street.z - bridge.z));
    expect(street.touching.size + bridge.touching.size).toBe(0);
    expect(street.nearMissCar || bridge.nearMissCar).toBe(false);
    expect(street.nitro).toBe(0.35); expect(bridge.nitro).toBe(0.35);
  }
  expect(closest).toBeLessThan(0.01);
});

it.each(['time', 'height'])('fall guard (%s) returns to the last confirmed route position', kind => {
  const { car, physics, bus, events } = rig(edgeS('bridge', 70));
  const s = car.s, y = car.y;
  const landing = vi.fn(); bus.on('landing', landing);
  raise(car, kind === 'time' ? 200 : physics.lowestGroundY - 21);
  car.airTime = kind === 'time' ? 3 : 0.1; car.airborne = true; events.step!(DT);
  car.drive(emptyInput(), DT); stepCars(physics, [car], DT); events.step!(DT);
  expect(car.s).toBeCloseTo(s, 5); expect(car.y).toBe(y); expect(car.prevY).toBe(y);
  expect(car.grounded).toBe(true); expect(car.airborne).toBe(false); expect(car.airTime).toBe(0);
  expect(landing).not.toHaveBeenCalled();
});

function aiRig() {
  const physics = new PhysicsWorld(route); worlds.push(physics);
  const cars = Array.from({ length: 6 }, (_, k) => {
    const slot = gridSlot(k, 6, route.startS);
    const phys = new CarPhysics(route, physics); phys.placeAt(slot.s, slot.lane);
    return { phys, role: k === 0 ? 'player' as const : 'rival' as const,
      driver: new AIDriver(route, slot.aiLane, slot.skill, k * 0.7, 1234 + k) };
  });
  const world = createWorld(route, cars), bus = new EventBus<GameEvents>();
  const systems = createStepSystems(world, bus, emptyInput, { countdown: false });
  return { world, bus, systems };
}
function snapshot(rig: ReturnType<typeof aiRig>) {
  return rig.world.cars.flatMap(c => {
    const p = c.phys, race = rig.world.race!.cars.get(c)!;
    return [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.heading, p.yawRate, p.steer, p.nitro, p.drifting,
      p.grounded, p.airborne, p.airTime, p.landImpact, p.landedAirTime, p.s, p.proj.lateral,
      race.progress, race.lap, race.finishTime];
  });
}
it('0011 test 9: two 60 s six-car runs and a mid-race restart match every step and event', () => {
  const a = aiRig(), b = aiRig();
  const eventsA: unknown[] = [], eventsB: unknown[] = [];
  function listen(rig: ReturnType<typeof aiRig>, log: unknown[]) {
    for (const type of ['takeoff', 'landing', 'wallHit', 'nearMiss', 'driftStart', 'driftEnd', 'nitroStart', 'nitroEnd', 'carHit', 'gearShift', 'lapComplete'] as const) {
      rig.bus.on(type, e => log.push([type, JSON.stringify(e, (key, value) =>
        key === 'car' || key === 'a' || key === 'b' ? rig.world.cars.indexOf(value) : value)]));
    }
  }
  listen(a, eventsA); listen(b, eventsB);
  let flights = 0; a.bus.on('takeoff', () => flights++);
  for (let step = 0; step < 60 / DT; step++) {
    stepWorld(a.world, a.systems, DT); stepWorld(b.world, b.systems, DT);
    expect(snapshot(a)).toEqual(snapshot(b)); expect(eventsA).toEqual(eventsB);
    eventsA.length = eventsB.length = 0;
  }
  expect(flights).toBeGreaterThanOrEqual(6);
  restartRace(a.world);
  const fresh = aiRig(), freshEvents: unknown[] = [];
  listen(fresh, freshEvents);
  for (let step = 0; step < 30 / DT; step++) {
    stepWorld(a.world, a.systems, DT); stepWorld(fresh.world, fresh.systems, DT);
    expect(snapshot(a)).toEqual(snapshot(fresh));
    expect(eventsA).toEqual(freshEvents); eventsA.length = freshEvents.length = 0;
  }
}, 60000);

it('0011 test 10: six rivals complete two laps without walls, resets or unflagged launches', () => {
  const { world, systems, bus } = aiRig();
  const resets = world.cars.map(c => vi.spyOn(c.phys, 'placeAt'));
  const launches = world.cars.map(() => 0), wall = vi.fn(); bus.on('wallHit', wall);
  bus.on('takeoff', ({ car }) => { launches[world.cars.findIndex(c => c === car)]++; expect(route.isJumpAt(car.phys.s)).toBe(true); });
  let steps = 0;
  for (; steps < 150 / DT; steps++) {
    stepWorld(world, systems, DT);
    for (const c of world.cars) expect(c.phys.wallImpact).toBe(0);
    if ([...world.race!.cars.values()].every(c => c.lapTimes.length >= 2)) break;
  }
  console.log('E5 AI two laps', { seconds: steps * DT, launches, progress: [...world.race!.cars.values()].map(c => c.progress) });
  expect(steps).toBeLessThan(150 / DT); expect(wall).not.toHaveBeenCalled();
  for (const reset of resets) expect(reset).not.toHaveBeenCalled();
  for (const count of launches) expect(count).toBeGreaterThanOrEqual(2);
  for (const c of world.cars) {
    const projected = route.wrapS(world.race!.cars.get(c)!.progress + route.startS);
    let error = Math.abs(projected - c.phys.s); error = Math.min(error, route.length - error);
    expect(error).toBeLessThan(1); // whole jump laps agree with confirmed route distance
  }
}, 60000);

it.each([1, 0.96])('AI skill %s brakes for an unflagged R=20 crest without launching', skill => {
  const definition = { ...ELEVATION_TRACK, edges: ELEVATION_TRACK.edges.map(e => ({ ...e, jumps: [] })) };
  const unflagged = new NetworkRoute(definition);
  const physics = new PhysicsWorld(unflagged); worlds.push(physics);
  const car = new CarPhysics(unflagged, physics); car.placeAt(edgeS('bridge', 90), 0);
  const driver = new AIDriver(unflagged, 0, skill, 0, 1234);
  car.vx = car.fwdSpeed = 60;
  let crestSpeed = 0, brakeSteps = 0;
  for (let k = 0; k < 1400 && car.x < 130; k++) {
    const input = driver.drive(car, [car], k * DT, DT);
    if (input.brake > 0) brakeSteps++;
    car.drive(input, DT); stepCars(physics, [car], DT);
    expect(car.grounded).toBe(true);
    if (car.x >= 90 && car.x <= 94) crestSpeed = Math.max(crestSpeed, car.speed);
  }
  expect(car.x).toBeGreaterThanOrEqual(130); expect(brakeSteps).toBeGreaterThan(0);
  expect(crestSpeed).toBeLessThan(Math.sqrt(24 * 20));
});

it('wall near-miss needs a valid current-road projection, vertical overlap and ground handling', () => {
  const { car, physics } = rig(edgeS('bridge', 30), 4.4);
  car.fwdSpeed = 40;
  car.fillNitro(DT); expect(car.nearMissWall).toBe(true);
  for (const mode of ['airborne', 'above', 'below', 'missing'] as const) {
    car.nearMissWall = false; car.nitro = 0.35; car.airborne = mode === 'airborne';
    car.y = mode === 'above' ? 13 : mode === 'below' ? 0 : 8;
    if (mode === 'missing') {
      const project = vi.spyOn(route, 'project').mockReturnValue(undefined);
      car.placeAt(edgeS('bridge', 30), 4.4); project.mockRestore();
    }
    car.fillNitro(DT); expect(car.nearMissWall).toBe(false); expect(car.nitro).toBe(0.35);
  }
  expect(physics.lowestGroundY).toBe(0);
});

it('car near-miss includes exactly 2.5 m vertical separation, and excludes anything higher', () => {
  const { car: a, physics } = rig(100);
  const b = new CarPhysics(route, physics); b.placeAt(103, 0);
  a.fwdSpeed = 40; a.vz = 40; b.vz = 30;
  for (const dy of [2.5, 2.500001]) {
    a.nitro = 0.35; b.y = a.y + dy;
    senseCars([a, b], DT);
    expect(a.nearMissCar).toBe(dy === 2.5);
    expect(a.nitro > 0.35).toBe(dy === 2.5);
  }
});

it('landing catch-up confirms checkpoints it flew over (0014) and rejects excessive distance', () => {
  const { car, world, bus } = rig(390);
  const race = raceSystem(world, bus, { countdown: false });
  const state = world.race!.cars.get(world.player)!;
  const before = state.progress, initialS = car.s;
  car.proj.s = 420; car.landedAirTime = 1; car.vz = 40;
  race.step!(DT); // 30 m <= 1 * 40 * 1.2 + 5: crosses the street -> northLoop checkpoint at s=400 in flight
  expect(state.progress).toBeCloseTo(before + 420 - initialS, 9);
  car.landedAirTime = 0; car.proj.s += 0.3; race.step!(DT);
  expect(state.progress).toBeCloseTo(before + 420.3 - initialS, 9); // keeps counting after touchdown

  const second = rig(100), secondRace = raceSystem(second.world, second.bus, { countdown: false });
  const start = second.world.race!.cars.get(second.world.player)!.progress;
  second.car.landedAirTime = 0.5; second.car.vz = 40; second.car.proj.s += 30;
  secondRace.step!(DT); // 30 > 0.5 * 40 * 1.2 + 5
  expect(second.world.race!.cars.get(second.world.player)!.progress).toBe(start);
});

it('a fast jump that lands past the jump -> southLoop join keeps race progress moving (0014)', () => {
  const { car, physics, world, bus, events } = rig(edgeS('jump', 2));
  const race = raceSystem(world, bus, { countdown: false });
  const state = world.race!.cars.get(world.player)!;
  const initialS = car.s, initialProgress = state.progress;
  let touchdownX = NaN;
  for (let k = 0; k < 1200 && car.x < 330; k++) {
    const wasGrounded = car.grounded;
    fixedSpeed(car, 85); // a nitro takeoff; the AI's crest cap would never allow this
    stepCars(physics, [car], DT); senseCars([car], DT); events.step!(DT); race.step!(DT); world.time += DT;
    if (car.grounded && !wasGrounded) touchdownX = car.x;
  }
  expect(touchdownX).toBeGreaterThan(209 + 2); // beyond the join at x = 209 and the 1.42 m step bound
  expect(car.s).toBeGreaterThan(edgeS('southLoop') + 100);
  expect(state.progress).toBeCloseTo(initialProgress + car.s - initialS, 6);
});

it('air nitro pushes only up to the boosted top speed and still drains', () => {
  const { car } = rig(100);
  raise(car, 15); car.airborne = true; car.airTime = 0.1; car.nitro = 1;
  const vmax = DEFAULT_CAR.stats.maxSpeed * DEFAULT_CAR.stats.speedMult;
  car.vx = 0; car.vz = vmax - 0.1; // heading 0: nose along +Z
  car.drive({ ...emptyInput(), nitro: true }, DT);
  expect(car.vz).toBeCloseTo(vmax, 9); // clamped, not vmax - 0.1 + extraAccel * DT
  for (let k = 0; k < 120; k++) car.drive({ ...emptyInput(), nitro: true }, DT);
  expect(car.vz).toBeCloseTo(vmax, 9);
  expect(car.longAccel).toBe(0);
  expect(car.nitro).toBeCloseTo(1 - 121 * DEFAULT_CAR.stats.drainRate * DT, 9);
});
