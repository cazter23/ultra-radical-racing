// The cosmetic gearbox: derived only from speed and throttle, one gearShift per shift, never
// outside its rpm range.
import { afterEach, describe, expect, it } from 'vitest';
import { CarPhysics } from '../src/car/CarPhysics';
import { createDrivetrain, gearCount, stepDrivetrain } from '../src/car/drivetrain';
import { DRIVETRAIN } from '../src/car/drivetrainConfig';
import type { GameEvents } from '../src/game/events';
import { emptyInput } from '../src/input/Keyboard';
import { DT, eventRig, freeEventRigs, newPhysics, openTrack, stepBare } from './harness';

const seconds = (s: number) => Math.round(s / DT);
const physicsWorlds: ReturnType<typeof newPhysics>[] = [];
afterEach(() => {
  freeEventRigs();
  for (const physics of physicsWorlds.splice(0)) physics.free();
});

describe('drivetrain on a real run', () => {
  it('accelerating from a standstill goes through gears 1 → 6 in order, one event per upshift', () => {
    const r = eventRig(openTrack(), 0);
    const shifts: GameEvents['gearShift'][] = [];
    r.bus.on('gearShift', (e) => shifts.push(e));
    const gears: number[] = [];
    let minRpm = Infinity;
    let maxRpm = 0;
    for (let i = 0; i < seconds(40); i++) {
      r.step();
      const st = r.world.drivetrains.get(r.car)!;
      if (gears[gears.length - 1] !== st.gear) gears.push(st.gear);
      minRpm = Math.min(minRpm, st.rpm);
      maxRpm = Math.max(maxRpm, st.rpm);
    }
    expect(gears).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shifts.map((s) => s.gear)).toEqual([2, 3, 4, 5, 6]); // exactly one event per upshift
    expect(shifts.every((s) => s.up && s.car === r.car)).toBe(true);
    expect(minRpm).toBeGreaterThanOrEqual(DRIVETRAIN.idleRpm);
    expect(maxRpm).toBeLessThanOrEqual(DRIVETRAIN.redlineRpm);
    expect(maxRpm).toBeGreaterThan(DRIVETRAIN.shiftUpRpm - 500); // really climbs each band
  });

  it('rpm drops on every upshift and climbs again within the next gear', () => {
    const r = eventRig(openTrack(), 0);
    let shifted = false;
    r.bus.on('gearShift', () => (shifted = true));
    let prev = DRIVETRAIN.idleRpm;
    let drops = 0;
    for (let i = 0; i < seconds(12); i++) {
      shifted = false;
      r.step();
      const rpm = r.world.drivetrains.get(r.car)!.rpm;
      if (shifted) {
        expect(rpm).toBeLessThan(prev - 500);
        drops++;
      }
      prev = rpm;
    }
    expect(drops).toBeGreaterThanOrEqual(3);
    expect(prev).toBeGreaterThan(DRIVETRAIN.idleRpm + 1000); // and it's climbing again, not stuck low
  });

  it('braking from top speed produces downshifts, down to 1st, and rpm stays in range', () => {
    const r = eventRig(openTrack(), 250);
    r.input.throttle = 0;
    r.input.brake = 1;
    const shifts: GameEvents['gearShift'][] = [];
    r.bus.on('gearShift', (e) => shifts.push(e));
    r.step();
    const startGear = r.world.drivetrains.get(r.car)!.gear;
    expect(startGear).toBe(gearCount()); // spawned in the right gear for 250 km/h, no event for that
    expect(shifts).toHaveLength(0);
    for (let i = 0; i < seconds(4); i++) {
      r.step();
      const st = r.world.drivetrains.get(r.car)!;
      expect(st.rpm).toBeGreaterThanOrEqual(DRIVETRAIN.idleRpm);
      expect(st.rpm).toBeLessThanOrEqual(DRIVETRAIN.redlineRpm);
    }
    expect(shifts.length).toBeGreaterThanOrEqual(4);
    expect(shifts.every((s) => !s.up)).toBe(true);
    expect(r.world.drivetrains.get(r.car)!.gear).toBe(1);
  });

  it('does not touch physics: a run through the systems matches a bare CarPhysics run', () => {
    const rig = eventRig(openTrack(), 0);
    const open = openTrack();
    const physics = newPhysics(open);
    physicsWorlds.push(physics);
    const bare = new CarPhysics(open, physics);
    bare.placeAt(60, 0);
    const input = { ...emptyInput(), throttle: 1 };
    for (let i = 0; i < seconds(8); i++) {
      rig.step();
      stepBare(physics, [bare], [input]);
    }
    expect(rig.phys.x).toBe(bare.x);
    expect(rig.phys.z).toBe(bare.z);
    expect(rig.phys.fwdSpeed).toBe(bare.fwdSpeed);
  });
});

describe('stepDrivetrain (pure)', () => {
  it('does not hunt at a steady speed: it settles and then stays put', () => {
    for (const throttle of [0, 0.3, 0.6, 1]) {
      for (let speed = 2; speed <= 94; speed += 4) {
        const s = createDrivetrain();
        for (let i = 0; i < seconds(3); i++) stepDrivetrain(s, speed, throttle, DT);
        let shifts = 0;
        for (let i = 0; i < seconds(3); i++) shifts += Math.abs(stepDrivetrain(s, speed, throttle, DT));
        expect(shifts, `throttle ${throttle}, ${speed} m/s`).toBe(0);
      }
    }
  });

  it('shifts at most once per minShiftTime', () => {
    const s = createDrivetrain();
    stepDrivetrain(s, 0, 1, DT); // initialise in 1st
    const times: number[] = [];
    for (let i = 0; i < seconds(10); i++) {
      if (stepDrivetrain(s, i * DT * 8, 1, DT)) times.push(i * DT);
    }
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(DRIVETRAIN.minShiftTime - 1e-9);
  });

  it('revs up on the throttle at a standstill, then settles at idle without it', () => {
    const s = createDrivetrain();
    stepDrivetrain(s, 0, 1, DT);
    expect(s.rpm).toBeGreaterThan(DRIVETRAIN.idleRpm + 3000);
    stepDrivetrain(s, 0, 0, DT);
    expect(s.rpm).toBe(DRIVETRAIN.idleRpm);
  });

  it('lifting off the throttle shifts up earlier', () => {
    const speed = 15; // 1st gear at ~6100 rpm
    const on = createDrivetrain();
    const off = createDrivetrain();
    stepDrivetrain(on, speed, 1, DT);
    stepDrivetrain(off, speed, 0, DT);
    expect(on.gear).toBe(1);
    expect(off.gear).toBeGreaterThan(1);
  });
});
