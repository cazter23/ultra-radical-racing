import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics, senseCars } from '../src/car/CarPhysics';
import { wallLimit } from '../src/car/carBody';
import { DEFAULT_CAR } from '../src/car/cars';
import { drainNitro, fillCarNearMiss, fillNitro } from '../src/car/nitro';
import { NITRO } from '../src/car/nitroConfig';
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { restartRace } from '../src/game/restart';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Track } from '../src/track/Track';
import { attachTraffic } from '../src/traffic/TrafficRuntime';
import { DT } from './harness';

const defaults = { ...NITRO };
afterEach(() => Object.assign(NITRO, defaults));

function state() {
  return {
    stats: { ...DEFAULT_CAR.stats }, maxSpeedMul: 0.9,
    nitro: 1, boosting: false, fwdSpeed: 70, vx: 0, vz: 70, drifting: true, slip: 0.5,
    nearMissWall: false, nearMissCar: false,
  };
}

const boostInput = { ...emptyInput(), throttle: 1, nitro: true };

describe('funded nitro steps', () => {
  it.each([0, 0.01, 0.5, 0.999])('does not boost with %s of one step of fuel', (fraction) => {
    const c = state();
    c.nitro = c.stats.drainRate * DT * fraction;
    const fuel = c.nitro;
    expect(drainNitro(c, boostInput, DT)).toBe(c.stats.maxSpeed * c.maxSpeedMul);
    expect(c.boosting).toBe(false);
    expect(c.nitro).toBe(fuel);
  });

  it('funds the exact last step, then refuses another step', () => {
    const c = state();
    c.nitro = c.stats.drainRate * DT;
    expect(drainNitro(c, boostInput, DT)).toBe(c.stats.maxSpeed * c.maxSpeedMul * c.stats.speedMult);
    expect(c.boosting).toBe(true);
    expect(c.nitro).toBe(0);
    drainNitro(c, boostInput, DT);
    expect(c.boosting).toBe(false);
  });

  it('keeps full-tank duration within one fixed step of tank / drain', () => {
    const c = state();
    let steps = 0;
    while (true) {
      drainNitro(c, boostInput, DT);
      if (!c.boosting) break;
      steps++;
      expect(steps).toBeLessThan(1000);
    }
    expect(steps * DT).toBeLessThanOrEqual(1 / c.stats.drainRate);
    expect(steps * DT).toBeGreaterThan(1 / c.stats.drainRate - DT);
    expect(c.nitro).toBeGreaterThanOrEqual(0);
    expect(c.nitro).toBeLessThan(c.stats.drainRate * DT);
  });

  it('reads per-car drain and speed tunables live and stops on button release', () => {
    const c = state();
    c.stats.drainRate = 0.6;
    c.stats.speedMult = 1.7;
    expect(drainNitro(c, boostInput, DT)).toBe(c.stats.maxSpeed * c.maxSpeedMul * 1.7);
    expect(c.nitro).toBe(1 - 0.6 * DT);
    const fuel = c.nitro;
    drainNitro(c, emptyInput(), DT);
    expect(c.nitro).toBe(fuel);
    expect(c.boosting).toBe(false);
  });
});

describe('earn between boosts', () => {
  it('pauses every refill source on the final funded step without hiding near-misses', () => {
    const c = state();
    c.nitro = c.stats.drainRate * DT;
    drainNitro(c, boostInput, DT);
    fillNitro(c, 0.1, 1, DT);
    fillCarNearMiss(c, 20, DT);
    expect(c.nitro).toBe(0);
    expect(c.nearMissWall).toBe(true);
    expect(c.nearMissCar).toBe(true);
  });

  it('resumes all refill sources on release and obeys the live refill toggle', () => {
    const c = state();
    c.boosting = true;
    c.nitro = 0.2;
    const fill = () => { fillNitro(c, 0.8, 1, DT); fillCarNearMiss(c, 20, DT); };
    const earned = (NITRO.driftFill + NITRO.wallNearMissFill * 0.5 + NITRO.carNearMissFill) * DT;
    fill();
    expect(c.nitro).toBe(0.2);
    NITRO.refillWhileBoosting = true;
    fill();
    expect(c.nitro).toBeCloseTo(0.2 + earned, 12);
    NITRO.refillWhileBoosting = false;
    drainNitro(c, emptyInput(), DT);
    fill();
    expect(c.nitro).toBeCloseTo(0.2 + 2 * earned, 12);
    c.nitro = 0.999;
    fill();
    expect(c.nitro).toBe(1);
  });
});

describe('drift fill speed gate', () => {
  /** A drift at `slip` rad with road speed `speed`: the nose carries only `speed·cos(slip)`. */
  function drift(speed: number, slip: number) {
    const c = state();
    c.nitro = 0;
    c.slip = slip;
    c.fwdSpeed = speed * Math.cos(slip);
    c.vx = speed * Math.sin(slip);
    c.vz = c.fwdSpeed;
    fillNitro(c, Infinity, 1, DT);
    return c.nitro;
  }

  it('earns on a 35° hairpin drift below 123 km/h, scaled by the nose component', () => {
    const slip = 35 * Math.PI / 180;
    // 30 m/s (108 km/h): the nose carries 24.6 m/s, under the 28 m/s near-miss gate.
    const earned = drift(30, slip);
    expect(30 * Math.cos(slip)).toBeLessThan(NITRO.minSpeedForFill);
    expect(earned).toBeCloseTo(NITRO.driftFill * Math.min(1, slip / 0.5) * (30 * Math.cos(slip)) / DEFAULT_CAR.stats.maxSpeed * DT, 15);
    expect(drift(22, slip)).toBeGreaterThan(0);
  });

  it('stays dry below the road-speed gate and while airborne', () => {
    const slip = 0.6;
    expect(drift(NITRO.driftFillMinSpeed - 0.01, slip)).toBe(0);
    const c = { ...state(), nitro: 0, airborne: true };
    fillNitro(c, Infinity, 1, DT);
    expect(c.nitro).toBe(0);
  });

  it('keeps wall near-miss on the nose-speed gate', () => {
    const c = state();
    c.nitro = 0;
    c.drifting = false;
    c.fwdSpeed = NITRO.minSpeedForFill - 1;
    c.vx = 20; c.vz = c.fwdSpeed;
    fillNitro(c, 0.1, 1, DT);
    expect(c.nitro).toBe(0);
    expect(c.nearMissWall).toBe(false);
  });
});

describe('real fixed-step refill paths', () => {
  it('detects entrant and civilian near-misses for player and rival without refilling boost', () => {
    const track = new Track();
    const physics = new PhysicsWorld(track);
    const player = { phys: new CarPhysics(track, physics), role: 'player' as const, driver: null };
    const rival = { phys: new CarPhysics(track, physics), role: 'rival' as const, driver: null };
    const world = createWorld(track, [player, rival]);
    const traffic = attachTraffic(world, { capacity: 1, seedInitial: false });
    try {
      if (!traffic) throw new Error('Legacy traffic should be supported');
      player.phys.placeAt(60, 0);
      rival.phys.placeAt(60, -3);
      for (const c of world.cars) {
        c.phys.fwdSpeed = 70;
        c.phys.vx = Math.sin(c.phys.heading) * (c === player ? 70 : 50);
        c.phys.vz = Math.cos(c.phys.heading) * (c === player ? 70 : 50);
        c.phys.nitro = c.phys.stats.drainRate * DT;
        drainNitro(c.phys, boostInput, DT);
      }
      senseCars(world.physList, DT);
      for (const c of world.cars) {
        expect(c.phys.nearMissCar).toBe(true);
        expect(c.phys.nitro).toBe(0);
      }
      const id = traffic.activateAtLane(traffic.laneIds[0], 60, 15);
      expect(id).toBeGreaterThanOrEqual(0);
      // Put both racers beside the civilian, with clearance and enough relative speed to qualify.
      const civ = traffic.vehicles[id];
      for (const c of world.cars) {
        c.phys.placeAt(60, civ.proj.lateral + 3);
        c.phys.fwdSpeed = 70;
        c.phys.vx = Math.sin(c.phys.heading) * 70;
        c.phys.vz = Math.cos(c.phys.heading) * 70;
        c.phys.boosting = true;
        c.phys.nitro = 0;
        c.phys.nearMissCar = false;
      }
      traffic.senseNearMiss(world, DT);
      for (const c of world.cars) {
        expect(c.phys.nearMissCar).toBe(true);
        expect(c.phys.nitro).toBe(0);
        c.phys.boosting = false;
      }
      traffic.senseNearMiss(world, DT);
      for (const c of world.cars) expect(c.phys.nitro).toBeCloseTo(NITRO.carNearMissFill * DT, 12);
    } finally { physics.free(); }
  });

  it('cannot sustain full boost from an empty tank beside a Shinkai wall and replays after restart', () => {
    const world = buildRaceWorld(defaultRaceSetup({
      trackId: 'c1-shinkai-bay', seed: 7, entrants: [{ driver: 'player' }],
    }));
    const p = world.player.phys;
    const systems = createStepSystems(world, new EventBus<GameEvents>(), () => boostInput, { countdown: false });
    const run = () => {
      p.placeAt(10, wallLimit(world.track, 10) - 1.5);
      p.vx = Math.sin(p.heading) * 70;
      p.vz = Math.cos(p.heading) * 70;
      p.nitro = 0;
      const trace: number[][] = [];
      let spent = 0;
      let earned = 0;
      let previousBoost = false;
      for (let k = 0; k < 300; k++) {
        const before = p.nitro;
        stepWorld(world, systems, DT);
        const cost = p.stats.drainRate * DT;
        if (p.boosting) {
          expect(before).toBeGreaterThanOrEqual(cost);
          expect(p.nitro).toBe(before - cost);
          expect(previousBoost).toBe(false); // this wall's trickle cannot fund consecutive steps
          spent += cost;
        } else earned += p.nitro - before;
        previousBoost = p.boosting;
        expect(p.touchingWall).toBe(false);
        expect(p.speed * 3.6).toBeLessThan(300);
        trace.push([p.x, p.z, p.nitro, Number(p.boosting)]);
      }
      expect(spent).toBeGreaterThan(0); // held boost can still spend legitimately accumulated fuel
      expect(spent).toBeLessThanOrEqual(earned + 1e-12);
      return trace;
    };
    try {
      const first = run();
      restartRace(world);
      expect(p.boosting).toBe(false);
      expect(p.nitro).toBe(p.stats.startingNitro);
      expect(run()).toEqual(first);
    } finally { world.physics.free(); }
  });
});
