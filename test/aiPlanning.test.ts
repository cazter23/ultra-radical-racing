import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI, COMPETITIVE_AI } from '../src/ai/aiConfig';
import { cornerApproachSpeed, nitroRunwayTime, yieldsToRacer } from '../src/ai/racing';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { DEFAULT_CAR } from '../src/car/cars';
import { EventBus } from '../src/game/events';
import { TUNE_SLOTS } from '../src/car/customization';
import { MODES } from '../src/meta/catalog';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { DT } from './harness';

const savedAI = { ...AI };
const savedCompetitive = { ...COMPETITIVE_AI };
afterEach(() => { Object.assign(AI, savedAI); Object.assign(COMPETITIVE_AI, savedCompetitive); });

describe('distance-aware corner approach', () => {
  const bend = { curvatureAt: (s: number) => s >= 60 && s <= 108 ? 0.02 : 0 };
  const limit = (s: number) => cornerApproachSpeed(bend, s, 120, 60, 55, 55);

  it('keeps speed before a distant bend, then reaches its cornering limit on entry', () => {
    const onBend = Math.sqrt(55 / 0.02);
    expect(limit(0)).toBeGreaterThan(60);
    expect(limit(36)).toBeLessThan(limit(0));
    expect(limit(60)).toBe(onBend);
    expect(limit(48)).toBe(onBend); // reaction/buffer distance is already reserved
  });

  it('plans for left and right bends equally and reads braking margins live', () => {
    expect(cornerApproachSpeed({ curvatureAt: s => -bend.curvatureAt(s) }, 0, 120, 60, 55, 55)).toBe(limit(0));
    const before = limit(0);
    AI.brakeBuffer = 40;
    expect(limit(0)).toBeLessThan(before);
    AI.brakeDecelFraction = 0.3;
    expect(limit(0)).toBeLessThan(before);
    expect(cornerApproachSpeed(bend, 0, 120, 60, 30, 55)).toBeLessThan(limit(0));
  });
});

describe('consistent right of way', () => {
  const entrants = ['a', 'b', 'c'];
  it.each([-0.49, 0, 0.49])('breaks near-level ties consistently at gap %s', gap => {
    expect(yieldsToRacer('a', 'b', entrants, gap)).toBe(false);
    expect(yieldsToRacer('b', 'a', entrants, -gap)).toBe(true);
    expect(yieldsToRacer('a', 'c', entrants, gap)).toBe(false);
    expect(yieldsToRacer('c', 'b', entrants, -gap)).toBe(true);
  });
  it('gives a clear leader priority regardless of entrant order, with a live tie distance', () => {
    expect(yieldsToRacer('a', 'b', entrants, 1)).toBe(true);
    expect(yieldsToRacer('b', 'a', entrants, -1)).toBe(false);
    AI.yieldTieDistance = 1.5;
    expect(yieldsToRacer('a', 'b', entrants, 1)).toBe(false);
  });
});

const route = new NetworkRoute(SHINKAI_BAY_TRACK);
const at = (id: string) => route.occurrences.find(o => o.edgeId === id)!.startS;

describe('competitive profile wiring and replay', () => {
  it.each([['normal', 'pro'], ['normal', 'radical'], ['hard', 'radical']] as const)(
    'assigns the full %s field all %s parts against a matching player build', (difficulty, tier) => {
      const slots = Object.fromEntries(TUNE_SLOTS.map(slot => [slot, `${slot}:${tier}`]));
      const setup = MODES[0].toRaceSetup({
        trackId: 'c1-shinkai-bay',
        players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots } }],
        options: { difficulty },
      });
      const rivals = setup.entrants.filter(entrant => entrant.driver !== 'player');
      expect(rivals).toHaveLength(5);
      for (const rival of rivals) expect(rival.loadout?.slots).toMatchObject(slots);
    },
  );
  it('uses stronger live planning in Shinkai while keeping ordinary physical stats', () => {
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed: 7 }));
    try {
      const rival = world.cars[0];
      rival.phys.placeAt(270, -3);
      rival.phys.fwdSpeed = 60;
      const standard = new AIDriver(world.track, -3, rival.driver!.skill, 0, 7);
      expect(standard.drive(rival.phys, [rival.phys], 0, DT).brake).toBeGreaterThan(0);
      expect(rival.driver!.drive(rival.phys, [rival.phys], 0, DT).brake).toBe(0);
      COMPETITIVE_AI.lateralGrip = 10;
      expect(rival.driver!.drive(rival.phys, [rival.phys], 0, DT).brake).toBeGreaterThan(0);
      expect(rival.phys.stats).toEqual(DEFAULT_CAR.stats);
      expect(world.player.phys.stats).toEqual(DEFAULT_CAR.stats);
    } finally { world.physics.free(); }
  });

  it.each(['easy', 'normal', 'hard'] as const)('replays the %s grid exactly after a non-reroll restart', difficulty => {
    const world = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', seed: 7, autopilot: true, difficulty }));
    const systems = createStepSystems(world, new EventBus(), emptyInput);
    const run = () => {
      const trace: number[][] = [];
      for (let k = 0; k < 1200; k++) {
        stepWorld(world, systems, DT);
        trace.push(world.cars.flatMap(c => [c.phys.x, c.phys.y, c.phys.z, c.phys.heading,
          c.phys.nitro, Number(c.phys.boosting), world.race!.cars.get(c)!.progress]));
      }
      return trace;
    };
    try {
      const first = run();
      restartRace(world);
      expect(run()).toEqual(first);
    } finally { world.physics.free(); }
  });
});

it('aims inside a clear bend and gives the inside lane to an alongside rival', () => {
  const physics = new PhysicsWorld(route);
  try {
    const guidance: NetworkRoute = Object.create(route);
    guidance.curvatureAt = () => 0.009;
    const car = new CarPhysics(route, physics), other = new CarPhysics(route, physics);
    car.placeAt(80, 0);
    car.fwdSpeed = 42;
    other.placeAt(80, 3.2);
    other.fwdSpeed = 42;
    const driver = new AIDriver(guidance, 0, 0.94, 0, 71, true, 'hard');
    const steer = (others: CarPhysics[]) => {
      driver.reset();
      let steer = 0;
      for (let k = 0; k < 90; k++) steer = driver.drive(car, others, 0, DT).steer;
      return steer;
    };
    expect(steer([car])).toBeGreaterThan(0.03);
    expect(steer([car, other])).toBeLessThan(0);
  } finally { physics.free(); }
});

it('earns ordinary drift fuel in the Shinkai hairpin without hitting either wall', () => {
  const physics = new PhysicsWorld(route);
  try {
    const car = new CarPhysics(route, physics);
    const driver = new AIDriver(route, 0, 0.94, 0, 71, true, 'hard');
    car.placeAt(at('pierHairpin') - 30, 0);
    car.fwdSpeed = 49;
    car.vx = Math.sin(car.heading) * car.fwdSpeed;
    car.vz = Math.cos(car.heading) * car.fwdSpeed;
    car.nitro = 0;
    const cars = [car];
    let driftFill = 0;
    let walls = 0;
    for (let k = 0; k < 480; k++) {
      const input = driver.drive(car, cars, k * DT, DT);
      const tank = car.nitro;
      car.drive(input, DT);
      stepCars(physics, cars, DT);
      senseCars(cars, DT);
      if (car.drifting && !car.nearMissWall) driftFill += Math.max(0, car.nitro - tank);
      walls += Number(car.touchingWall);
    }
    expect(driftFill).toBeGreaterThan(0.01);
    expect(walls).toBe(0);
  } finally { physics.free(); }
});

it('reserves ordinary steering authority in sustained bends in both speed and nitro planning', () => {
  const curve = (angle: number) => ({ curvatureAt: (s: number) => s >= 100 && s <= 100 + angle * 40 ? -1 / 40 : 0 });
  const hairpin = curve(Math.PI), shortTurn = curve(Math.PI / 2);
  expect(cornerApproachSpeed(hairpin, 100, 60, 60, 55, 110, 82))
    .toBe(cornerApproachSpeed(hairpin, 100, 60, 60, 55, 82));
  expect(cornerApproachSpeed(shortTurn, 100, 60, 60, 55, 110, 82))
    .toBe(cornerApproachSpeed(shortTurn, 100, 60, 60, 55, 110));
  expect(nitroRunwayTime(hairpin, 0, 60, DEFAULT_CAR.stats, 110, 82))
    .toBe(nitroRunwayTime(hairpin, 0, 60, DEFAULT_CAR.stats, 82));
});

function stagedRace(s: number, speed: number, lanes: number[], middleOffset = 0, slowLeader = false, boost = false) {
  if (boost) COMPETITIVE_AI.nitroInitialDelayMax = 0; // already racing, not an opening-grid fixture
  const physics = new PhysicsWorld(route);
  const cars = lanes.map((lane, i) => {
    const phys = new CarPhysics(route, physics);
    const driver = new AIDriver(route, lane, 0.94, 0, 71 + i * 123, true);
    phys.placeAt(s + (i === 1 ? middleOffset : slowLeader && i === 2 ? 16 : 0), lane);
    const v = slowLeader && i === 2 ? speed * 0.65 : speed;
    phys.vx = Math.sin(phys.heading) * v;
    phys.vz = Math.cos(phys.heading) * v;
    phys.fwdSpeed = v;
    phys.nitro = boost ? 1 : 0;
    return { phys, driver };
  });
  const physList = cars.map(c => c.phys);
  const start = cars.map(c => c.phys.s);
  let resets = 0;
  for (const c of cars) {
    const place = c.phys.placeAt.bind(c.phys);
    c.phys.placeAt = (...args) => { resets++; place(...args); };
  }
  return {
    cars, physics,
    run(seconds = 8) {
      let stops = 0, walls = 0, contacts = 0, boostSeconds = 0;
      for (let k = 0; k < Math.round(seconds / DT); k++) {
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          const input = c.driver.drive(c.phys, physList, k * DT, DT, slowLeader && i === 2 ? 0.65 : 1);
          if (!boost) input.nitro = false; // most fixtures isolate passing from boost timing
          c.phys.drive(input, DT);
          if (c.phys.boosting) boostSeconds += DT;
        }
        stepCars(physics, physList, DT);
        senseCars(physList, DT);
        if (cars.every(c => c.phys.speed < 5)) stops++;
        for (const c of cars) {
          if (c.phys.touchingWall) walls++;
          contacts += c.phys.touching.size;
        }
      }
      return { stops, walls, contacts, resets, boostSeconds,
        travel: cars.map((c, i) => (c.phys.s - start[i] + route.length) % route.length) };
    },
  };
}

describe('Shinkai close racing without geometry changes', () => {
  for (const mirror of [-1, 1]) {
    it(`brakes cleanly from a two-wide nitro run into Civic, mirror ${mirror}`, () => {
      const rig = stagedRace(80, 55, [-1.9 * mirror, 1.9 * mirror], 0, false, true);
      try {
        const result = rig.run(10);
        expect(result).toMatchObject({ stops: 0, walls: 0, contacts: 0, resets: 0 });
        expect(result.boostSeconds).toBeGreaterThan(0.5);
        for (const distance of result.travel) expect(distance).toBeGreaterThan(450);
      } finally { rig.physics.free(); }
    });

    it.each([-1.5, 0, 1.5])(`clears three-wide Civic approach, mirror ${mirror}, stagger %s`, stagger => {
      const rig = stagedRace(at('civicTurn') - 35, 38, [-3.4, 0, 3.4].map(x => x * mirror), stagger);
      try {
        const result = rig.run();
        expect(result).toMatchObject({ stops: 0, walls: 0, contacts: 0, resets: 0 });
        for (const distance of result.travel) expect(distance).toBeGreaterThan(250);
      } finally { rig.physics.free(); }
    });

    it.each([
      ['civicTurn', -35, 38], ['j2Turn', -35, 38], ['j3Turn', -35, 38],
      ['rampApproach', -30, 45], ['skywaySweeper', -30, 55],
      ['harbourJump', 20, 58], ['pierHairpin', -35, 38], ['j6Turn', -35, 38],
    ] as const)(`races two-wide through %s, mirror ${mirror}`, (edge, offset, speed) => {
      const rig = stagedRace(at(edge) + offset, speed, [-1.9 * mirror, 1.9 * mirror]);
      try {
        expect(rig.run()).toMatchObject({ stops: 0, walls: 0, contacts: 0, resets: 0 });
      } finally { rig.physics.free(); }
    });

    it(`passes a slower racer on the boulevard, mirror ${mirror}`, () => {
      const rig = stagedRace(80, 55, [-1.9 * mirror, 1.9 * mirror, 0], 0, true);
      try {
        const result = rig.run(12);
        expect(result).toMatchObject({ stops: 0, walls: 0, contacts: 0, resets: 0 });
        // The leader starts 16 m ahead: compare final order, not just distance each car travelled.
        // At least one challenger completes the pass; the other may safely tuck behind it.
        expect(Math.max(result.travel[0], result.travel[1])).toBeGreaterThan(result.travel[2] + 16);
        expect(Math.min(result.travel[0], result.travel[1])).toBeGreaterThan(250);
      } finally { rig.physics.free(); }
    });
  }
});
