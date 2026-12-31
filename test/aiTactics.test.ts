import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI, COMPETITIVE_AI, CATCHUP } from '../src/ai/aiConfig';
import { advancePursuit, nitroRunwayTime } from '../src/ai/racing';
import { CarPhysics } from '../src/car/CarPhysics';
import { DEFAULT_CAR } from '../src/car/cars';
import { drainNitro } from '../src/car/nitro';
import { EventBus } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems } from '../src/game/stepSystems';
import { drivingSystem, gapToNextRacer } from '../src/game/systems/driving';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';

const DT = 1 / 120;
const savedCatchup = { ...CATCHUP };
const savedAI = { ...AI }, savedCompetitive = { ...COMPETITIVE_AI };
const worlds: PhysicsWorld[] = [];

it.each([
  [1, false], [0.94, false], [0.94, true],
] as const)('only recovers a stuck car when trying to accelerate (skill %s, competitive %s)', (skill, competitive) => {
  const route = new NetworkRoute(SHINKAI_BAY_TRACK), physics = new PhysicsWorld(route);
  worlds.push(physics);
  const car = new CarPhysics(route, physics); car.placeAt(100, -3.6);
  const driver = new AIDriver(route, -3.6, skill, 0, 1234, competitive);
  const place = vi.spyOn(car, 'placeAt');
  // A commanded stop must not teleport the car after three seconds.
  for (let i = 0; i < 480; i++) {
    const input = driver.drive(car, [car], i * DT, DT, 0);
    expect(input.throttle).toBe(0);
  }
  expect(place).not.toHaveBeenCalled();
  // The physics pose is deliberately held still despite throttle: real stuck recovery still works.
  for (let i = 0; i < 380; i++) driver.drive(car, [car], 4 + i * DT, DT, 1);
  expect(place).toHaveBeenCalledTimes(1);
});
afterEach(() => {
  Object.assign(CATCHUP, savedCatchup);
  Object.assign(AI, savedAI); Object.assign(COMPETITIVE_AI, savedCompetitive);
  vi.restoreAllMocks();
  for (const physics of worlds.splice(0)) physics.free();
});

describe('nitro runway planning', () => {
  const stats = DEFAULT_CAR.stats;
  const runway = (bend: number, sign = 1) => nitroRunwayTime({ curvatureAt: s => s >= bend ? sign / 36 : 0 }, 0, 60, stats, 65);
  it('reserves braking distance before the bend rather than boosting to its entry', () => {
    expect(runway(340)).toBeGreaterThan(2);
    expect(runway(180)).toBeLessThan(runway(340));
    expect(runway(90)).toBe(0);
    expect(runway(0)).toBe(0);
    expect(runway(180, -1)).toBe(runway(180));
  });
  it('reads live braking and planning controls', () => {
    const before = runway(180);
    AI.brakeBuffer += 20;
    expect(runway(180)).toBeLessThan(before);
    COMPETITIVE_AI.nitroPlanAhead = 120;
    expect(runway(340)).toBeCloseTo(120 / (stats.maxSpeed * stats.speedMult));
  });
});

describe('bounded pursuit intent', () => {
  it('builds and fades gradually, caps at one, and leaves nearby rivals at baseline', () => {
    expect(advancePursuit(0, 20, DT)).toBe(0);
    expect(advancePursuit(0, 500, DT)).toBeCloseTo(DT / 3);
    let pressure = 0;
    for (let k = 0; k < 600; k++) pressure = advancePursuit(pressure, 500, DT);
    expect(pressure).toBe(1);
    expect(advancePursuit(pressure, 0, DT)).toBeGreaterThan(0.99);
    for (let k = 0; k < 600; k++) pressure = advancePursuit(pressure, 0, DT);
    expect(pressure).toBe(0);
  });
  it('uses live gap and response settings', () => {
    COMPETITIVE_AI.pursuitStartGap = 100;
    expect(advancePursuit(0, 90, DT)).toBe(0);
    COMPETITIVE_AI.pursuitResponseTime = 6;
    expect(advancePursuit(0, 500, DT)).toBeCloseTo(DT / 6);
  });
});

function raceWorld() {
  const world = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed: 7 }));
  worlds.push(world.physics);
  createStepSystems(world, new EventBus(), emptyInput, { countdown: false });
  for (const state of world.race!.cars.values()) state.progress = -100;
  return world;
}

describe('race-aware target selection', () => {
  it('uses confirmed unwrapped progress and excludes finished cars', () => {
    const w = raceWorld(), [self, finished, ahead, lapped] = w.cars;
    w.race!.cars.get(self)!.progress = w.track.length + 100;
    w.race!.cars.get(finished)!.progress = w.track.length + 110;
    w.race!.cars.get(finished)!.finishTime = 1;
    w.race!.cars.get(ahead)!.progress = w.track.length + 300;
    w.race!.cars.get(lapped)!.progress = 200;
    expect(gapToNextRacer(w, self)).toBe(200);
    expect(gapToNextRacer(w, ahead)).toBe(0);
    expect(gapToNextRacer(w, finished)).toBe(0);
  });
  it('passes the gap through the real driving system', () => {
    const w = raceWorld(), [self, ahead] = w.cars;
    w.race!.cars.get(self)!.progress = 100;
    w.race!.cars.get(ahead)!.progress = 300;
    const spy = vi.spyOn(self.driver!, 'drive').mockReturnValue(emptyInput());
    drivingSystem(w, emptyInput).step!(DT);
    expect(spy.mock.calls[0][5]).toBe(200);
  });
});

/** Stationary straight-road decision fixture; actual fuel consumption, no refill or motion noise. */
function decisionRig(competitive = true) {
  COMPETITIVE_AI.nitroInitialDelayMax = 0;
  const road = new NetworkRoute(SHINKAI_BAY_TRACK);
  const physics = new PhysicsWorld(road); worlds.push(physics);
  let bend = false;
  const guidance: NetworkRoute = Object.create(road);
  guidance.curvatureAt = () => bend ? 1 / 36 : 0;
  guidance.verticalCurvatureAt = () => 0;
  const car = new CarPhysics(road, physics);
  car.placeAt(80, -3.6); car.fwdSpeed = 60; car.nitro = 1;
  const driver = new AIDriver(guidance, -3.6, 0.94, 0, 71, competitive);
  const others = [car];
  return {
    car, driver, others,
    setBend(value: boolean) { bend = value; },
    opponent(s: number, lane: number, speed: number, y = 0) {
      const other = new CarPhysics(road, physics); other.placeAt(s, lane); other.fwdSpeed = speed; other.y = y;
      others.push(other); return other;
    },
    tick(gap = 0) {
      const input = { ...driver.drive(car, others, 0, DT, 1, gap) };
      drainNitro(car, input, DT);
      return input;
    },
  };
}

describe('competitive nitro decisions and reset', () => {
  it('commits beyond the old 1.25 s cap while consuming the ordinary tank', () => {
    const rig = decisionRig(); let seconds = 0;
    for (let k = 0; k < 300; k++) if (rig.tick().nitro) seconds += DT;
    expect(seconds).toBeGreaterThan(2);
    expect(rig.car.nitro).toBeCloseTo(1 - seconds * rig.car.stats.drainRate);
    expect(rig.car.nitro).toBeGreaterThan(0);
  });
  it('answers a closing rival in another lane with a longer defensive burst', () => {
    const rig = decisionRig(); rig.opponent(60, 3.6, 65);
    let seconds = 0;
    for (let k = 0; k < 350; k++) if (rig.tick().nitro) seconds += DT;
    expect(seconds).toBeGreaterThan(2.8);
  });
  it('uses a longer burst when chasing, without supplying any fuel', () => {
    const rig = decisionRig(); rig.car.nitro = 0;
    for (let k = 0; k < 400; k++) expect(rig.tick(500).nitro).toBe(false);
    expect(rig.driver.pursuitPressure).toBe(1);
    expect(rig.car.nitro).toBe(0);
    expect(rig.car.stats).toEqual(DEFAULT_CAR.stats);
    rig.car.nitro = 1;
    let seconds = 0;
    for (let k = 0; k < 350; k++) if (rig.tick(500).nitro) seconds += DT;
    expect(seconds).toBeGreaterThan(2.8);
  });
  it('finishes its cooldown while braking and can boost on the next exit', () => {
    const rig = decisionRig(); expect(rig.tick().nitro).toBe(true);
    rig.setBend(true);
    for (let k = 0; k < 150; k++) {
      const input = rig.tick(); expect(input.nitro).toBe(false); expect(input.brake).toBeGreaterThan(0);
    }
    rig.setBend(false); rig.car.fwdSpeed = 36;
    expect(rig.tick().nitro).toBe(true);
  });
  it('boosts on an opening bend only when there is runway beyond the exit', () => {
    const exit = decisionRig();
    const route = (exit.driver as unknown as { track: NetworkRoute }).track;
    route.curvatureAt = s => s < 98 ? 0.008 : 0;
    exit.car.fwdSpeed = 52;
    exit.car.slip = 0.15;
    expect(exit.tick().nitro).toBe(false);
    exit.car.slip = 0.08;
    expect(exit.tick().nitro).toBe(true);
    route.curvatureAt = s => s < 98 ? 0.008 : s >= 106 ? -0.065 : 0;
    expect(exit.tick().nitro).toBe(false);
  });
  it('keeps the same-lane safety veto and ignores vehicles on another deck', () => {
    const rig = decisionRig(); const blocker = rig.opponent(100, -3.6, 60);
    expect(rig.tick().nitro).toBe(false);
    blocker.placeAt(100, 3.6); blocker.y = 5;
    expect(rig.tick().nitro).toBe(true);
  });
  it('reserves landing room before boosting towards a jump with a racer ahead in another lane', () => {
    const rig = decisionRig(); rig.opponent(140, 3.6, 60);
    const guidance = (rig.driver as unknown as { track: { isJumpAt: (s: number) => boolean } }).track;
    guidance.isJumpAt = s => s >= 120 && s <= 150;
    expect(rig.tick().nitro).toBe(false);
    guidance.isJumpAt = () => false;
    expect(rig.tick().nitro).toBe(true);
  });
  it('restarts pursuit, burst and seeded readiness exactly', () => {
    const rig = decisionRig();
    const run = () => Array.from({ length: 400 }, () => {
      const input = rig.tick(500);
      return [rig.driver.pursuitPressure, rig.car.nitro, input.nitro, input.brake];
    });
    const first = run(); expect(rig.driver.pursuitPressure).toBe(1);
    rig.driver.reset(); rig.car.nitro = 1;
    expect(rig.driver.pursuitPressure).toBe(0);
    expect(run()).toEqual(first);
  });
  it('leaves the standard profile and reference autopilot outside pursuit', () => {
    const rig = decisionRig(false);
    for (let k = 0; k < 400; k++) rig.tick(500);
    expect(rig.driver.pursuitPressure).toBe(0);
    const reference = new AIDriver(new NetworkRoute(SHINKAI_BAY_TRACK), 0, 1, 0, 71, true);
    for (let k = 0; k < 400; k++) reference.drive(rig.car, rig.others, 0, DT, 1, 500);
    expect(reference.pursuitPressure).toBe(0);
  });
});


describe('physical catch-up safeguards', () => {
  function charged() {
    CATCHUP.strength = 1; // These checks isolate the defined 1x modifier limits.
    const r = decisionRig(); r.car.nitro = 0;
    for (let i = 0; i < 500; i++) r.driver.updateCatchup(r.car, 300, DT);
    return r;
  }
  it('ramps up, clamps immediately to a collapsing gap and vanishes inside 60 m', () => {
    const r = charged(); expect(r.driver.catchupPressure).toBe(1);
    r.driver.updateCatchup(r.car, 150, DT); expect(r.driver.catchupPressure).toBe(0.5);
    r.driver.updateCatchup(r.car, 60, DT); expect(r.driver.catchupPressure).toBe(0);
    r.driver.updateCatchup(r.car, 300, DT); expect(r.driver.catchupPressure).toBeCloseTo(DT / 4);
  });
  it('permits capped straight assistance, but never compounds nitro', () => {
    const r = charged(); r.tick();
    expect(r.driver.driveModifiers(r.car)).toEqual({ speed: 1.08, acceleration: 1.2 });
    r.car.nitro = 1; r.tick();
    expect(r.driver.driveModifiers(r.car)).toEqual({ speed: 1, acceleration: 1 });
  });
  it('vetoes assistance before braking starts at an upcoming bend', () => {
    const r = charged();
    const guidance = (r.driver as unknown as { track: { curvatureAt: (s: number) => number } }).track;
    guidance.curvatureAt = s => s >= 130 ? 1 / 36 : 0;
    r.car.fwdSpeed = 40;
    const input = r.tick(); expect(input.brake).toBe(0);
    expect(r.driver.driveModifiers(r.car).speed).toBe(1);
  });
  it('invalidates pressure on placement, restart and disabling', () => {
    const r = charged(); r.tick();
    r.car.placeAt(80, -3.6);
    expect(r.driver.driveModifiers(r.car).speed).toBe(1);
    expect(r.driver.catchupPressure).toBe(0);
    r.driver.updateCatchup(r.car, 300, DT); r.driver.reset();
    expect(r.driver.catchupPressure).toBe(0);
    CATCHUP.enabled = false; r.driver.updateCatchup(r.car, 300, DT);
    expect(r.driver.catchupPressure).toBe(0);
  });
  it('keeps collision, airborne, low-speed and jump approaches neutral', () => {
    for (const veto of ['contact', 'air', 'slow', 'jump'] as const) {
      const r = charged();
      if (veto === 'contact') r.car.touchingWall = true;
      if (veto === 'air') r.car.airborne = true;
      if (veto === 'slow') r.car.fwdSpeed = 10;
      if (veto === 'jump') (r.driver as unknown as { track: { isJumpAt: () => boolean } }).track.isJumpAt = () => true;
      r.tick(); expect(r.driver.driveModifiers(r.car).speed).toBe(1);
    }
  });
});

it('respects an airborne rival whose confirmed race projection is frozen behind its physical position', () => {
  const r = decisionRig();
  const other = r.opponent(100, -3.6, 60);
  other.proj.s = 20; other.grounded = false; other.airborne = true; other.airTime = 1;
  expect(r.tick().nitro).toBe(false);
  expect(other.proj.s).toBe(20); // avoidance must not advance confirmed race progress
});
