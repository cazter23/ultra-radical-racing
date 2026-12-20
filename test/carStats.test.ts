import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics, stepCars } from '../src/car/CarPhysics';
import { carRatings, DEFAULT_CAR, getCar, ROSTER } from '../src/car/cars';
import type { CarStats } from '../src/car/carStats';
import { CAR_CCD_PREDICTION } from '../src/car/carBody';
import { wallResponse } from '../src/car/collision';
import { resolveCarStats, UPGRADE_BOOST_CEILING } from '../src/car/customization';
import { presentationSpeed } from '../src/car/drivetrain';
import { drainNitro } from '../src/car/nitro';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { DT, getTrack, newPhysics, openTrack, seededRandom, simulate, turnResponse } from './harness';

const raceDefaults = { ...RACE };
afterEach(() => { Object.assign(RACE, raceDefaults); vi.restoreAllMocks(); });

/** Real full-throttle handling, no boost, on open ground; includes drag and thrust roll-off. */
function straight(stats: CarStats) {
  const track = openTrack(), physics = newPhysics(track);
  try {
    const car = new CarPhysics(track, physics, stats);
    car.placeAt(60, 0);
    const input = { ...emptyInput(), throttle: 1 };
    let zero100 = Infinity;
    for (let i = 0; i < 60 / DT; i++) {
      car.drive(input, DT);
      stepCars(physics, [car], DT);
      if (zero100 === Infinity && car.speed >= 100 / 3.6) zero100 = (i + 1) * DT;
    }
    return { top: car.speed, zero100 };
  } finally { physics.free(); }
}

const variants = [
  { id: 'kitsune', topKmh: [218, 221], zero100: [0.65, 0.95], radius: [13, 17] },
  { id: 'sora-spyder', topKmh: [216, 219], zero100: [0.6, 0.9], radius: [12, 16] },
  { id: 'bayside-280', topKmh: [223, 226], zero100: [0.7, 1.0], radius: [16, 20] },
  { id: 'breaker-gt', topKmh: [230, 233], zero100: [0, 0.85], radius: [13, 17] },
  { id: 'ronin-rx', topKmh: [235, 238], zero100: [0.6, 0.9], radius: [12, 16] },
  { id: 'kurogane-tourer', topKmh: [234, 237], zero100: [0.55, 0.85], radius: [14, 18] },
  { id: 'koru-spec-v', topKmh: [243, 246], zero100: [0.55, 0.85], radius: [14, 18] },
  { id: 'vector-s', topKmh: [248, 252], zero100: [0.7, 0.9], radius: [16, 20] },
  { id: 'kanjo-r', topKmh: [212, 215], zero100: [0.65, 0.9], radius: [12, 16] },
  { id: 'strada-evo', topKmh: [240, 243], zero100: [0.55, 0.8], radius: [13, 17] },
  { id: 'solstice-lm', topKmh: [253, 256], zero100: [0.6, 0.85], radius: [13, 17] },
  { id: 'sirocco', topKmh: [252, 255], zero100: [0.6, 0.85], radius: [13, 17] },
  { id: 'velune-45', topKmh: [249, 252], zero100: [0.5, 0.8], radius: [13, 17] },
  { id: 'helios-9', topKmh: [255, 258], zero100: [0.65, 0.95], radius: [15, 20] },
];

function handbrakeTurn(stats: CarStats) {
  return simulate(openTrack(), 200, 2.4,
    t => ({ steer: t < 1.4 ? 1 : 0, handbrake: t < 0.8 }), stats);
}

function peakSlip(rows: ReturnType<typeof handbrakeTurn>) {
  return Math.max(...rows.map(r => Math.abs(r.slipDeg)));
}

describe.each(variants)('$id per-car handling', ({ id, topKmh, zero100, radius }) => {
  it('has the intended top speed, acceleration and turn radius, with safe normal turns', () => {
    const stats = getCar(id).stats;
    const measured = straight(stats);
    const turn = turnResponse(openTrack(), 120, 1.5, stats);
    // Exact drag-limited equilibrium of the existing discrete longitudinal model.
    const a = stats.accel / (stats.maxSpeed * stats.maxSpeed);
    const b = stats.drag / (1 - stats.drag * DT);
    const terminal = (-b + Math.sqrt(b * b + 4 * a * stats.accel)) / (2 * a);
    expect(measured.top).toBeCloseTo(terminal, 4);
    expect(measured.top * 3.6).toBeGreaterThan(topKmh[0]);
    expect(measured.top * 3.6).toBeLessThan(topKmh[1]);
    expect(measured.zero100).toBeGreaterThan(zero100[0]);
    expect(measured.zero100).toBeLessThan(zero100[1]);
    expect(turn.radius).toBeGreaterThan(radius[0]);
    expect(turn.radius).toBeLessThan(radius[1]);
    expect(turn.path90).toBeLessThanOrEqual(0.35);
    expect(turn.settle).toBeLessThanOrEqual(0.3);
    expect(turn.steadySlipDeg).toBeLessThanOrEqual(6);
    expect(turn.everDrifting).toBe(false);
  });

  it('caps drift without spinning and settles after release', () => {
    const stats = getCar(id).stats;
    const rows = handbrakeTurn(stats);
    expect(peakSlip(rows)).toBeLessThanOrEqual(stats.maxSlip * 180 / Math.PI + 1);
    expect(rows.some(r => r.drifting)).toBe(true);
    expect(rows.every(r => Number.isFinite(r.kmh) && r.kmh > 100)).toBe(true);
    expect(Math.abs(rows.at(-1)!.slipDeg)).toBeLessThan(3);
  });

  it('bounces away from a wall using its own bounce and scrub', () => {
    const stats = { ...getCar(id).stats, wallBounce: 0.4, wallScrub: 0.1 };
    const c = { stats, vx: 20, vz: 40, heading: 0, yawRate: 1, wallImpact: 0 };
    const scrub = 1 - stats.wallScrub * 20 / Math.hypot(20, 40);
    wallResponse(c, 1, 0);
    expect(c.vx).toBeCloseTo(-20 * stats.wallBounce * scrub, 12);
    expect(c.vz).toBeCloseTo(40 * scrub, 12);
    expect(c.wallImpact).toBe(20);
    expect(c.yawRate).toBe(0.5);
  });
});

const TIERS = ['stock', 'street', 'pro', 'radical'] as const;
const build = (id: string, slots: Partial<Record<'engine' | 'turbo' | 'tyres' | 'drift', typeof TIERS[number]>>) =>
  resolveCarStats(getCar(id), Object.fromEntries(Object.entries(slots).map(([k, t]) => [k, `${k}:${t}`])));

describe.each(ROSTER)('%s tap and turn', id => {
  it.each([120, 200])('stays calm on a 100 ms tap and a full-lock turn at %i km/h', kmh => {
    const turn = turnResponse(openTrack(), kmh, 1.5, getCar(id).stats);
    expect(turn.tapHeadingDeg).toBeGreaterThan(0);
    expect(turn.tapHeadingDeg).toBeLessThanOrEqual(10);
    expect(turn.path90).toBeLessThanOrEqual(0.35);
    expect(turn.settle).toBeLessThanOrEqual(0.3);
    expect(turn.steadySlipDeg).toBeLessThanOrEqual(6);
    expect(turn.everDrifting).toBe(false);
    expect(turn.nitroGained).toBe(0);
  });
});

it('orders no-boost top speed by class: every Street < every Tuner < every Super', () => {
  const top = Object.fromEntries(ROSTER.map(id => [id, straight(getCar(id).stats).top * 3.6]));
  const byClass = (c: string) => ROSTER.filter(id => getCar(id).class === c).map(id => top[id]);
  console.log('class tops', top);
  expect(Math.max(...byClass('street'))).toBeLessThan(Math.min(...byClass('tuner')) - 5);
  expect(Math.max(...byClass('tuner'))).toBeLessThan(Math.min(...byClass('super')) - 5);
  expect(top['shinkai-rs']).toBeCloseTo(222.76, 1); // stock default unchanged
});

it('gives Vector S a usable handbrake drift that stays more planted than Shinkai RS', () => {
  const vector = peakSlip(handbrakeTurn(getCar('vector-s').stats));
  const shinkai = peakSlip(handbrakeTurn(DEFAULT_CAR.stats));
  expect(vector).toBeGreaterThan(25);
  expect(vector).toBeLessThan(shinkai);
});

describe('upgrade top-speed ceiling', () => {
  it('keeps every stock car below the ceiling', () => {
    for (const id of ROSTER) expect(getCar(id).stats.maxSpeed * getCar(id).stats.speedMult).toBeLessThan(UPGRADE_BOOST_CEILING);
  });

  it.each(ROSTER)('%s: every Engine × Turbo build stays under the ceiling and CCD reach, never below stock', id => {
    const stock = getCar(id).stats;
    for (const [i, engine] of TIERS.entries()) {
      let lastTop = 0;
      for (const turbo of TIERS) {
        const s = build(id, { engine, turbo });
        const top = s.maxSpeed * s.speedMult;
        expect(top).toBeLessThan(UPGRADE_BOOST_CEILING);
        expect(top * DT).toBeLessThan(CAR_CCD_PREDICTION);
        expect(top).toBeGreaterThanOrEqual(stock.maxSpeed * stock.speedMult - 1e-9);
        expect(top).toBeGreaterThanOrEqual(lastTop);
        expect(s.speedMult).toBeGreaterThanOrEqual(1.1 - 1e-12);
        // Engine keeps its own no-boost cap gain; only the boosted cap eases.
        expect(s.maxSpeed).toBeCloseTo(stock.maxSpeed * [1, 1.04, 1.08, 1.12][i], 9);
        lastTop = top;
      }
    }
  });
});

describe('upgrade ratings', () => {
  it.each(ROSTER)('%s: each Turbo tier adds an Acceleration bar and each Engine tier a Speed bar', id => {
    const turbo = TIERS.map(t => carRatings({ ...getCar(id), stats: build(id, { turbo: t }) }));
    const engine = TIERS.map(t => carRatings({ ...getCar(id), stats: build(id, { engine: t }) }));
    expect(turbo[0]).toEqual(carRatings(getCar(id)));
    for (let k = 1; k < TIERS.length; k++) {
      expect(turbo[k].acceleration).toBeGreaterThanOrEqual(turbo[k - 1].acceleration + 1);
      expect(engine[k].speed).toBeGreaterThanOrEqual(engine[k - 1].speed + 1);
      expect(turbo[k].handling).toBe(turbo[0].handling);
      expect(turbo[k].drift).toBe(turbo[0].drift);
    }
  });

  it('leaves headroom: no stock car or all-Street build pins any bar at 10', () => {
    for (const id of ROSTER) {
      const street = carRatings({ ...getCar(id), stats: build(id, { engine: 'street', turbo: 'street', tyres: 'street', drift: 'street' }) });
      for (const value of [...Object.values(carRatings(getCar(id))), ...Object.values(street)]) expect(value).toBeLessThan(10);
    }
  });
});

it('gives the three original cars distinct straight-line, cornering and drift tradeoffs', () => {
  const [shinkai, breaker, vector] = ['shinkai-rs', 'breaker-gt', 'vector-s'].map(id => {
    const stats = getCar(id).stats;
    return {
      ...straight(stats),
      radius: turnResponse(openTrack(), 120, 1.5, stats).radius,
      slip: peakSlip(handbrakeTurn(stats)),
    };
  });
  console.log('lineup', { shinkai, breaker, vector });
  expect(shinkai.top).toBeLessThan(breaker.top);
  expect(breaker.top).toBeLessThan(vector.top);
  expect(breaker.zero100).toBeLessThan(vector.zero100);
  expect(vector.zero100).toBeLessThan(shinkai.zero100);
  expect(breaker.radius).toBeLessThan(shinkai.radius);
  expect(shinkai.radius).toBeLessThan(vector.radius);
  expect(breaker.slip).toBeGreaterThan(shinkai.slip);
  expect(shinkai.slip).toBeGreaterThan(vector.slip);
});

it('provides ordered car-select options and ratings across all three classes', () => {
  expect(ROSTER).toEqual([
    'shinkai-rs', 'kanjo-r', 'kitsune', 'sora-spyder', 'bayside-280',
    'breaker-gt', 'strada-evo', 'ronin-rx', 'kurogane-tourer', 'koru-spec-v',
    'vector-s', 'solstice-lm', 'sirocco', 'velune-45', 'helios-9',
  ]);
  const defs = ROSTER.map(getCar);
  expect(defs.map(def => def.id)).toEqual(ROSTER);
  expect(defs.map(def => def.class)).toEqual([
    'street', 'street', 'street', 'street', 'street',
    'tuner', 'tuner', 'tuner', 'tuner', 'tuner',
    'super', 'super', 'super', 'super', 'super',
  ]);
  expect(defs.map(def => def.model)).toEqual([
    'arcade-coupe', 'kanjo-hatch', 'kitsune-fastback', 'sora-spyder', 'bayside-gt',
    'bay-muscle', 'rally-sedan', 'ronin-coupe', 'kurogane-wagon', 'koru-gt',
    'vector-wedge', 'solstice-gt', 'sirocco-gt', 'velune-gt', 'helios-lt',
  ]);
  const byId = Object.fromEntries(defs.map(def => [def.id, carRatings(def)]));
  for (const value of Object.values(byId).flatMap(entry => Object.values(entry))) {
    expect(Number.isInteger(value)).toBe(true);
    expect(value).toBeGreaterThanOrEqual(1);
    expect(value).toBeLessThanOrEqual(10);
  }
  const { 'shinkai-rs': shinkai, 'kanjo-r': kanjo, 'breaker-gt': breaker, 'strada-evo': strada, 'vector-s': vector, 'solstice-lm': solstice } = byId;
  expect(kanjo.speed).toBeLessThan(shinkai.speed);
  expect(shinkai.speed).toBeLessThan(breaker.speed);
  expect(breaker.speed).toBeLessThan(strada.speed);
  expect(strada.speed).toBeLessThan(vector.speed);
  expect(vector.speed).toBeLessThanOrEqual(solstice.speed);
  expect(shinkai.acceleration).toBeLessThan(vector.acceleration);
  expect(vector.acceleration).toBeLessThan(breaker.acceleration);
  expect(breaker.acceleration).toBeLessThanOrEqual(strada.acceleration);
  expect(breaker.handling).toBeLessThan(shinkai.handling);
  expect(shinkai.handling).toBeLessThan(vector.handling);
  expect(vector.drift).toBeLessThan(shinkai.drift);
  expect(shinkai.drift).toBeLessThan(breaker.drift);
});

it('isolates live edits between cars of the same definition and preserves stats on restart', () => {
  const track = getTrack(), physics = newPhysics(track);
  try {
    const a = new CarPhysics(track, physics), b = new CarPhysics(track, physics);
    a.placeAt(60, 0); b.placeAt(100, 0);
    expect(a.stats).not.toBe(b.stats);
    expect(a.stats).not.toBe(DEFAULT_CAR.stats);
    a.stats.accel *= 2;
    a.stats.extraAccel = 51;
    a.stats.drainRate = 0.6;
    a.stats.speedMult = 1.7;
    a.stats.startingNitro = 0.8;
    const input = { ...emptyInput(), throttle: 1 };
    a.drive(input, DT); b.drive(input, DT);
    expect(a.speed).toBe(b.speed * 2);
    expect(b.stats).toEqual(DEFAULT_CAR.stats);
    const boost = { ...input, nitro: true };
    const before = a.nitro;
    expect(drainNitro(a, boost, DT)).toBe(a.stats.maxSpeed * 1.7);
    expect(a.nitro).toBe(before - 0.6 * DT);
    const world = createWorld(track, [
      { phys: a, role: 'player', driver: null }, { phys: b, role: 'rival', driver: null },
    ]);
    const ref = a.stats;
    restartRace(world);
    expect(a.stats).toBe(ref);
    expect(a.nitro).toBe(0.8);
    expect(b.nitro).toBe(0.35);
    expect(DEFAULT_CAR.stats.accel).toBe(34);
  } finally { physics.free(); }
});

it('uses the live player reference for presentation and safely resolves dev ids', () => {
  expect(presentationSpeed(50, DEFAULT_CAR.stats)).toBe(50);
  expect(presentationSpeed(39, getCar('vector-s').stats)).toBeCloseTo(39 * 70 / getCar('vector-s').stats.maxSpeed, 12);
  expect(getCar('default')).toBe(DEFAULT_CAR);
  expect(getCar('test-quick')).toBe(getCar('breaker-gt'));
  expect(getCar('test-fast')).toBe(getCar('vector-s'));
  expect(getCar('__proto__')).toBe(DEFAULT_CAR);
  expect(getCar('unknown')).toBe(DEFAULT_CAR);
});

it('finishes seeded two-lap AI class heats covering all 15 cars without stuck resets', () => {
  vi.spyOn(Math, 'random').mockImplementation(seededRandom(1234));
  RACE.laps = 2;
  RACE.finishGraceSeconds = 120;
  const heats = [ROSTER.slice(0, 5), ROSTER.slice(5, 10), ROSTER.slice(10, 15)];
  const track = getTrack();
  for (const ids of heats) {
    const physics = newPhysics(track);
    try {
      let resets = 0;
      const cars: CarEntity[] = ids.map((id, k) => {
        const slot = gridSlot(k, ids.length, track.startS);
        const phys = new CarPhysics(track, physics, getCar(id).stats);
        phys.placeAt(track.wrapS(slot.s), slot.lane);
        const place = phys.placeAt.bind(phys);
        phys.placeAt = (s, lane) => { resets++; place(s, lane); };
        return { phys, role: slot.isPlayer ? 'player' : 'rival', driver: new AIDriver(track, slot.aiLane, slot.skill) };
      });
      const world = createWorld(track, cars);
      const systems = createStepSystems(world, new EventBus<GameEvents>(), emptyInput);
      const peak = cars.map(() => 0);
      for (let i = 0; i < 250 / DT && world.race?.phase !== 'finished'; i++) {
        stepWorld(world, systems, DT);
        cars.forEach((c, k) => { peak[k] = Math.max(peak[k], c.phys.speed); });
      }
      expect(world.race!.phase).toBe('finished');
      expect(world.race!.results).toHaveLength(cars.length);
      expect([...world.race!.cars.values()].every(c => c.finishTime !== null)).toBe(true);
      expect(resets).toBe(0);
      cars.forEach((c, k) => {
        expect(peak[k]).toBeLessThanOrEqual(c.phys.stats.maxSpeed * c.phys.stats.speedMult + 0.1);
        expect(peak[k]).toBeGreaterThan(c.phys.stats.maxSpeed * 0.75);
      });
      console.log('class heat', { ids, seconds: world.time, resets, peak });
    } finally { physics.free(); }
  }
}, 60000);
