import { DEFAULT_CAR } from '../src/car/cars';
import { afterEach, describe, expect, it } from 'vitest';
import type { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { raceSystem } from '../src/game/systems/race';
import { createWorld, type CarEntity } from '../src/game/world';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Track } from '../src/track/Track';
const startS = 130; // Keep the prescribed-progress fixture at its original start.

const DT = 1 / 120;
const DEFAULTS = { ...RACE };
afterEach(() => Object.assign(RACE, DEFAULTS));

/** Race-only fixture: prescribed route progress/velocity, with no driver or physics integration. */
function rig(progress: number[] = [0], player = 0, countdown = false, length = 200) {
  const wrapS = (s: number) => ((s % length) + length) % length;
  const physics = {} as PhysicsWorld;
  const cars: CarEntity[] = progress.map((p, i) => ({
    role: i === player ? 'player' : 'rival', driver: null,
    phys: { stats: { ...DEFAULT_CAR.stats }, s: wrapS(startS + p), physics, vx: 0, vz: 0,
      heading: 0, proj: { tx: 0, tz: 1 } } as unknown as CarPhysics,
  }));
  const world = createWorld({ length, wrapS, startS } as Track, cars);
  const bus = new EventBus<GameEvents>();
  const changes: GameEvents['wrongWay'][] = [];
  bus.on('wrongWay', e => changes.push(e));
  const system = raceSystem(world, bus, { countdown });
  const step = (speeds: number[]) => {
    cars.forEach((car, i) => {
      const p = car.phys as unknown as { s: number; vx: number; vz: number };
      p.s = wrapS(p.s + speeds[i] * DT);
      p.vx = 0; p.vz = speeds[i];
    });
    system.step!(DT);
    world.time += DT;
  };
  const run = (seconds: number, speeds: number[]) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) step(speeds);
  };
  return { world, cars, system, changes, step, run, get race() { return world.race!; } };
}

describe('race marker intervals', () => {
  it('measures the ahead and behind intervals for fixed, different speeds within one step', () => {
    const r = rig([0, -25, -50], 1);
    r.run(4, [30, 25, 20]);
    // Player passes 75 m at t=4; leader passed it at t=2.5.
    expect(r.race.gapAhead).not.toBeNull();
    expect(Math.abs(r.race.gapAhead! - 1.5)).toBeLessThanOrEqual(DT);
    // Behind passes 25 m at t=3.75; player passed it at t=2.
    expect(r.race.gapBehind).not.toBeNull();
    expect(Math.abs(r.race.gapBehind! - 1.75)).toBeLessThanOrEqual(DT);
  });

  it('interpolates marker crossings inside a fixed step', () => {
    const r = rig([0, -31], 1);
    r.run(5.2, [23, 17]);
    const progress = r.race.cars.get(r.world.player)!.progress;
    const marker = Math.floor(progress / RACE.gapMarkerSpacing) * RACE.gapMarkerSpacing;
    const expected = (marker + 31) / 17 - marker / 23;
    expect(Math.abs(r.race.gapAhead! - expected)).toBeLessThanOrEqual(DT);
  });

  it('holds stable measured gaps between markers when speeds match', () => {
    const r = rig([0, -25, -50], 1);
    r.run(3, [20, 20, 20]);
    for (let i = 0; i < 600; i++) {
      r.step([20, 20, 20]);
      expect(r.race.gapAhead).toBeCloseTo(1.25, 7);
      expect(r.race.gapBehind).toBeCloseTo(1.25, 7);
    }
  });

  it('uses recorded pass times even when the leading car stops', () => {
    const r = rig([0, -25], 1);
    r.run(4, [20, 20]);
    r.run(1, [0, 20]);
    expect(r.race.gapAhead).toBeCloseTo(1.25, 7);
    // Current separation is only 5 m: dividing it by the player's 20 m/s would give 0.25 s.
  });

  it('keeps absolute markers across the start line and when one car laps another', () => {
    RACE.laps = 10;
    const r = rig([0, -25], 1, false, 203.7);
    r.run(12, [40, 20]);
    const ahead = r.race.cars.get(r.cars[0])!, player = r.race.cars.get(r.world.player)!;
    expect(ahead.progress - player.progress).toBeGreaterThan(r.world.track.length);
    const marker = Math.floor(player.progress / 25) * 25;
    expect(r.race.gapAhead).toBeCloseTo((marker + 25) / 20 - marker / 40, 7);
    expect(r.race.gapBehind).toBeNull();
  });

  it('is null without neighbours or a shared recorded marker', () => {
    const solo = rig(); solo.run(2, [20]);
    expect(solo.race.gapAhead).toBeNull();
    expect(solo.race.gapBehind).toBeNull();
    const leader = rig([0, -25]); leader.run(2, [20, 20]);
    expect(leader.race.gapAhead).toBeNull();
    expect(leader.race.gapBehind).toBeCloseTo(1.25, 7);
    const unknown = rig([10, -10], 1);
    unknown.run(0.1, [20, 20]);
    expect(unknown.race.gapAhead).toBeNull();
  });

  it('preserves original passes after reversing and ignores teleport crossings', () => {
    const r = rig([0, -25], 1); r.run(4, [20, 20]);
    r.run(1, [20, -20]); r.run(1, [20, 20]);
    expect(r.race.gapAhead).toBeCloseTo(1.25, 7); // latest forward marker has not been exceeded
    const solo = rig([-20]);
    const phys = solo.world.player.phys as unknown as { s: number };
    phys.s = (startS + 100) % 200;
    solo.system.step!(DT);
    expect(solo.race.cars.get(solo.world.player)!.progress).toBeCloseTo(-20, 7);
    expect(solo.race.gapAhead).toBeNull();
  });

  it('shows the final finish interval and freezes it through cool-down', () => {
    RACE.laps = 1;
    const r = rig([0, -25], 1);
    r.run(12, [30, 20]);
    expect(r.race.phase).toBe('finished');
    const expected = 225 / 20 - 200 / 30;
    expect(r.race.gapAhead).toBeCloseTo(expected, 7);
    expect(r.race.gapBehind).toBeNull();
    r.run(3, [50, 50]);
    expect(r.race.gapAhead).toBeCloseTo(expected, 7);
  });

  it('rebuilds history on spacing edits and quietly resets measurements on restart', () => {
    const r = rig([0, -25], 1); r.run(4, [20, 20]);
    RACE.gapMarkerSpacing = 10;
    r.run(2, [20, 20]);
    expect(r.race.gapAhead).toBeCloseTo(1.25, 7);
    for (const reset of r.world.resetHooks) reset();
    expect(r.race.gapAhead).toBeNull();
    expect(r.race.gapBehind).toBeNull();
    expect(r.race.wrongWay).toBe(false);
    expect(r.changes).toEqual([]);
  });
});

describe('wrong-way detection', () => {
  it('triggers after the delay, clears after forward travel, and emits each transition once', () => {
    const r = rig();
    r.run(RACE.wrongWaySeconds - DT, [-10]);
    expect(r.race.wrongWay).toBe(false);
    r.step([-10]);
    expect(r.race.wrongWay).toBe(true);
    r.run(1, [-10]);
    expect(r.changes).toEqual([{ car: r.world.player, on: true }]);
    r.run(RACE.wrongWayClearSeconds - DT, [10]);
    expect(r.race.wrongWay).toBe(true);
    r.step([10]);
    expect(r.race.wrongWay).toBe(false);
    r.run(1, [10]);
    expect(r.changes).toEqual([{ car: r.world.player, on: true }, { car: r.world.player, on: false }]);
  });

  it('uses the projected route tangent on a bend rather than heading or a world axis', () => {
    const r = rig();
    r.world.player.phys.proj.tx = 0.6; r.world.player.phys.proj.tz = 0.8;
    r.world.player.phys.vx = -8; r.world.player.phys.vz = 6; // perpendicular to the tangent
    for (let i = 0; i < 240; i++) { r.system.step!(DT); r.world.time += DT; }
    expect(r.race.wrongWay).toBe(false);
    r.world.player.phys.vx = -6; r.world.player.phys.vz = -8;
    for (let i = 0; i < 180; i++) { r.system.step!(DT); r.world.time += DT; }
    expect(r.race.wrongWay).toBe(true);
  });

  it('quietly clears the active warning and its timers on restart', () => {
    const r = rig(); r.run(2, [-10]);
    expect(r.race.wrongWay).toBe(true);
    const before = r.changes.length;
    for (const reset of r.world.resetHooks) reset();
    expect(r.race.wrongWay).toBe(false);
    expect(r.changes.length).toBe(before);
    r.run(1, [-10]);
    expect(r.race.wrongWay).toBe(false);
  });

  it('does not mistake a backwards-facing spin, brief reverse slide or sideways slide for wrong-way travel', () => {
    const r = rig();
    r.world.player.phys.heading = Math.PI;
    r.run(2, [10]);
    r.run(0.8, [-10]);
    r.world.player.phys.vx = 15; r.world.player.phys.vz = 0;
    for (let i = 0; i < 120; i++) { r.system.step!(DT); r.world.time += DT; }
    r.run(0.8, [-10]);
    expect(r.race.wrongWay).toBe(false);
    expect(r.changes).toEqual([]);
  });

  it('does not trigger on slow reverse or accumulate reverse time through the countdown', () => {
    const slow = rig(); slow.run(3, [-4]);
    expect(slow.race.wrongWay).toBe(false);
    RACE.countdownSeconds = 3;
    const countdown = rig([0], 0, true);
    countdown.run(3, [-20]);
    expect(countdown.race.wrongWay).toBe(false);
    countdown.run(1, [-20]);
    expect(countdown.race.wrongWay).toBe(false);
    expect(countdown.changes).toEqual([]);
  });

  it('clears on player finish and stays hidden during the grace period and after race finish', () => {
    RACE.laps = 1;
    const r = rig([0, -25]); r.run(2, [-10, 0]);
    expect(r.race.wrongWay).toBe(true);
    r.race.cars.get(r.world.player)!.progress = 199.99;
    r.step([10, 0]);
    expect(r.race.wrongWay).toBe(false);
    expect(r.changes.map(e => e.on)).toEqual([true, false]);
    r.run(20, [-20, 0]);
    expect(r.race.phase).toBe('finished');
    expect(r.race.wrongWay).toBe(false);
    expect(r.changes.map(e => e.on)).toEqual([true, false]);
  });
});
