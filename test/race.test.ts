// Headless tests for race rules: countdown hold, unwrapped progress, lap counting, reverse &
// teleport protection, stable positions, grace period, and a full all-AI race.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import { AI } from '../src/ai/aiConfig';
import { CarPhysics } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { RACE } from '../src/game/raceConfig';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import type { RaceOptions } from '../src/game/systems/race';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { TRACK } from '../src/track/trackConfig';
import { DT, getTrack, newPhysics, seededRandom } from './harness';

const DEFAULT_RACE = { ...RACE };

afterEach(() => {
  Object.assign(RACE, DEFAULT_RACE);
  vi.restoreAllMocks();
});

const seconds = (s: number) => Math.round(s / DT);

/** Build a full 6-car grid (same slots as Game.ts). `allAI` mimics `?autopilot`. */
function makeGrid(allAI: boolean, raceOpts?: RaceOptions) {
  const track = getTrack();
  const total = AI.count + 1;
  const physics = newPhysics(track);
  const cars: CarEntity[] = [];
  for (let k = 0; k < total; k++) {
    const slot = gridSlot(k, total);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(track.wrapS(slot.s), slot.lane);
    const aiDriven = !slot.isPlayer || allAI;
    const driver = aiDriven ? new AIDriver(track, slot.aiLane, slot.skill) : null;
    cars.push({ phys, role: slot.isPlayer ? 'player' : 'rival', driver });
  }
  const world = createWorld(track, cars);
  const bus = new EventBus<GameEvents>();
  const playerInput: DriveInput = { ...emptyInput() };
  const systems = createStepSystems(world, bus, () => playerInput, raceOpts);
  return { track, world, bus, playerInput, systems };
}

describe('countdown hold and release', () => {
  it('holds every car (player and AI) during countdown and releases them at raceStart', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    const { world, bus, playerInput, systems } = makeGrid(false);
    // Player mashes throttle, nitro and steer during countdown — all must be ignored.
    playerInput.throttle = 1;
    playerInput.nitro = true;
    playerInput.steer = 1;

    const ticks: number[] = [];
    let starts = 0;
    let startTime = -1;
    bus.on('countdown', (e) => ticks.push(e.secondsLeft));
    bus.on('raceStart', () => {
      starts++;
      startTime = world.time + DT;
    });

    const initialPos = world.cars.map((c) => ({ x: c.phys.x, z: c.phys.z }));
    expect(world.race!.phase).toBe('countdown');

    // Step until raceStart fires (should be exactly RACE.countdownSeconds).
    for (let i = 0; i < seconds(RACE.countdownSeconds + 1) && starts === 0; i++) {
      stepWorld(world, systems, DT);
      for (let k = 0; k < world.cars.length; k++) {
        expect(world.cars[k].phys.speed).toBe(0);
        // Rapier positions are f32, so the first read-back rounds f64 placeAt coords by < 0.1 mm.
        expect(world.cars[k].phys.x).toBeCloseTo(initialPos[k].x, 4);
        expect(world.cars[k].phys.z).toBeCloseTo(initialPos[k].z, 4);
        expect(world.cars[k].phys.boosting).toBe(false);
      }
    }

    expect(ticks).toEqual([3, 2, 1]);
    expect(starts).toBe(1);
    expect(startTime).toBeCloseTo(RACE.countdownSeconds, 6);
    expect(world.race!.phase).toBe('racing');

    // Now drive for 1 s after release: every car accelerates forward and gains progress.
    const progressAtStart = world.cars.map((c) => world.race!.cars.get(c)!.progress);
    playerInput.steer = 0;
    playerInput.nitro = false;
    for (let i = 0; i < seconds(1); i++) stepWorld(world, systems, DT);

    for (let k = 0; k < world.cars.length; k++) {
      expect(world.cars[k].phys.fwdSpeed).toBeGreaterThan(15);
      expect(world.race!.cars.get(world.cars[k])!.progress).toBeGreaterThan(progressAtStart[k] + 5);
    }
    expect(starts).toBe(1); // never emits twice
  });

  it('brakes a rolling car down during countdown without reversing it', () => {
    const track = getTrack();
    const physics = newPhysics(track);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(TRACK.startS - 30, 0);
    phys.vx = Math.sin(phys.heading) * 20;
    phys.vz = Math.cos(phys.heading) * 20;
    const car: CarEntity = { phys, role: 'player', driver: null };
    const world = createWorld(track, [car]);
    const bus = new EventBus<GameEvents>();
    const input: DriveInput = { ...emptyInput(), throttle: 1 };
    const systems = createStepSystems(world, bus, () => input);

    for (let i = 0; i < seconds(1); i++) {
      stepWorld(world, systems, DT);
      expect(phys.fwdSpeed).toBeGreaterThanOrEqual(0); // never reverses
    }
    expect(phys.fwdSpeed).toBeLessThan(0.5); // braked down from 20 m/s
  });
});

describe('progress, laps, reversing and teleports', () => {
  it('starts negative behind the start line and counts laps cleanly across the line', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    RACE.laps = 2;
    const track = getTrack();
    const physics = newPhysics(track);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(TRACK.startS - 20, 0);
    const car: CarEntity = { phys, role: 'player', driver: new AIDriver(track, 0, 1) };
    const world = createWorld(track, [car]);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, { countdown: false });

    const laps: GameEvents['lapComplete'][] = [];
    const finishes: GameEvents['carFinished'][] = [];
    const raceFinishes: GameEvents['raceFinish'][] = [];
    bus.on('lapComplete', (e) => laps.push(e));
    bus.on('carFinished', (e) => finishes.push(e));
    bus.on('raceFinish', (e) => raceFinishes.push(e));

    const st = world.race!.cars.get(car)!;
    expect(st.progress).toBeCloseTo(-20, 1);
    expect(st.lap).toBe(1);

    // Cross the start line into lap 1: progress becomes positive, still lap 1, no lapComplete yet.
    for (let i = 0; i < seconds(3); i++) stepWorld(world, systems, DT);
    expect(st.progress).toBeGreaterThan(0);
    expect(st.lap).toBe(1);
    expect(laps).toHaveLength(0);

    // Drive until finished (2 laps).
    for (let i = 0; i < seconds(130) && world.race!.phase !== 'finished'; i++) {
      stepWorld(world, systems, DT);
    }

    expect(world.race!.phase).toBe('finished');
    expect(laps).toHaveLength(2);
    expect(laps.map((l) => l.lap)).toEqual([1, 2]);
    expect(laps[0].lapTime).toBeGreaterThan(30);
    expect(laps[1].lapTime).toBeGreaterThan(30);
    expect(st.lap).toBe(2);
    expect(st.lapTimes).toEqual(laps.map((l) => l.lapTime));
    expect(finishes).toHaveLength(1);
    expect(finishes[0].position).toBe(1);
    expect(finishes[0].time).toBeCloseTo(laps[0].lapTime + laps[1].lapTime, 6);
    expect(raceFinishes).toHaveLength(1);
  });

  it('reversing back over the start line loses progress and gives no lap', () => {
    const track = getTrack();
    const physics = newPhysics(track);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(TRACK.startS + 6, 0);
    const car: CarEntity = { phys, role: 'player', driver: null };
    const world = createWorld(track, [car]);
    const bus = new EventBus<GameEvents>();
    const input: DriveInput = { ...emptyInput(), brake: 1 }; // reverse
    const systems = createStepSystems(world, bus, () => input, { countdown: false });

    const laps: GameEvents['lapComplete'][] = [];
    bus.on('lapComplete', (e) => laps.push(e));

    const st = world.race!.cars.get(car)!;
    expect(st.progress).toBeCloseTo(6, 1);

    // Reverse back across the start line for 3 s.
    for (let i = 0; i < seconds(3); i++) stepWorld(world, systems, DT);
    expect(st.progress).toBeLessThan(-10);
    expect(st.lap).toBe(1);
    expect(laps).toHaveLength(0);

    // Now drive forward back across the start line — still lap 1, no lap completed.
    input.brake = 0;
    input.throttle = 1;
    for (let i = 0; i < seconds(3); i++) stepWorld(world, systems, DT);
    expect(st.progress).toBeGreaterThan(6);
    expect(st.lap).toBe(1);
    expect(laps).toHaveLength(0);
  });

  it('reversing across the line after completing lap 1 does not double-count lap 1', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    RACE.laps = 2;
    const track = getTrack();
    const physics = newPhysics(track);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(TRACK.startS - 10, 0);
    const ai = new AIDriver(track, 0, 1);
    let useAi = true;
    const manualInput: DriveInput = { ...emptyInput() };
    const driver = {
      drive: (c: CarPhysics, others: CarPhysics[], t: number, dt: number) =>
        useAi ? ai.drive(c, others, t, dt) : manualInput,
    } as unknown as AIDriver;
    const car: CarEntity = { phys, role: 'player', driver };
    const world = createWorld(track, [car]);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, { countdown: false });

    const laps: GameEvents['lapComplete'][] = [];
    bus.on('lapComplete', (e) => laps.push(e));
    const st = world.race!.cars.get(car)!;

    // Drive until lap 1 completes.
    for (let i = 0; i < seconds(70) && laps.length === 0; i++) stepWorld(world, systems, DT);
    expect(laps).toHaveLength(1);
    expect(laps[0].lap).toBe(1);
    expect(st.lap).toBe(2);

    // Brake to a stop and reverse back behind the lap-1 line, then drive forward across it again.
    useAi = false;
    manualInput.throttle = 0;
    manualInput.brake = 1;
    for (let i = 0; i < seconds(6); i++) stepWorld(world, systems, DT);
    expect(st.progress).toBeLessThan(track.length);

    manualInput.brake = 0;
    manualInput.throttle = 1;
    for (let i = 0; i < seconds(4); i++) stepWorld(world, systems, DT);
    expect(st.progress).toBeGreaterThan(track.length);
    expect(laps).toHaveLength(1); // lap 1 was not emitted a second time
  });

  it('a placeAt teleport gives no distance and cannot complete a lap', () => {
    const track = getTrack();
    const physics = newPhysics(track);
    const phys = new CarPhysics(track, physics);
    phys.placeAt(TRACK.startS - 50, 0);
    const car: CarEntity = { phys, role: 'player', driver: null };
    const world = createWorld(track, [car]);
    const bus = new EventBus<GameEvents>();
    const input: DriveInput = { ...emptyInput() };
    const systems = createStepSystems(world, bus, () => input, { countdown: false });

    const laps: GameEvents['lapComplete'][] = [];
    bus.on('lapComplete', (e) => laps.push(e));

    const st = world.race!.cars.get(car)!;
    const before = st.progress;

    // Teleport forward by 500 m (across the start line).
    phys.placeAt(track.wrapS(phys.s + 500), 0);
    stepWorld(world, systems, DT);
    expect(st.progress).toBe(before);
    expect(laps).toHaveLength(0);

    // Teleport forward by 2000 m (> half a lap, wraps to -1000 m).
    phys.placeAt(track.wrapS(phys.s + 2000), 0);
    stepWorld(world, systems, DT);
    expect(st.progress).toBe(before);
    expect(laps).toHaveLength(0);

    // Teleport forward by 1000 m repeatedly — never completes a lap.
    for (let k = 0; k < 5; k++) {
      phys.placeAt(track.wrapS(phys.s + 1000), 0);
      stepWorld(world, systems, DT);
    }
    expect(st.progress).toBe(before);
    expect(laps).toHaveLength(0);
  });
});

describe('positions and finish grace', () => {
  it('ranks cars accurately and stays stable without flicker when two cars are level', () => {
    const track = getTrack();
    const physics = newPhysics(track);
    const pA = new CarPhysics(track, physics);
    const pB = new CarPhysics(track, physics);
    const pC = new CarPhysics(track, physics);
    // A and B are level side by side; C is 20 m behind.
    pA.placeAt(60, -4.5);
    pB.placeAt(60, 4.5);
    pC.placeAt(40, 0);

    const cA: CarEntity = { phys: pA, role: 'player', driver: null };
    const cB: CarEntity = { phys: pB, role: 'rival', driver: null };
    const cC: CarEntity = { phys: pC, role: 'rival', driver: null };
    const world = createWorld(track, [cA, cB, cC]);
    const bus = new EventBus<GameEvents>();
    const input: DriveInput = { ...emptyInput(), throttle: 1 };
    const systems = createStepSystems(world, bus, () => input, { countdown: false });

    const rA = world.race!.cars.get(cA)!;
    const rB = world.race!.cars.get(cB)!;
    const rC = world.race!.cars.get(cC)!;
    expect([rA.position, rB.position, rC.position]).toEqual([1, 2, 3]);

    // Drive straight for 2 s with identical throttle on A and B: no flicker between A and B.
    let flips = 0;
    let prevPosA = rA.position;
    for (let i = 0; i < seconds(2); i++) {
      stepWorld(world, systems, DT);
      if (rA.position !== prevPosA) {
        flips++;
        prevPosA = rA.position;
      }
      expect(rC.position).toBe(3);
    }
    expect(flips).toBe(0);

    // Give B a clear lead via speed difference (C stays last): B overtakes A cleanly.
    pB.vx = Math.sin(pB.heading) * 65;
    pB.vz = Math.cos(pB.heading) * 65;
    pA.vx = Math.sin(pA.heading) * 30;
    pA.vz = Math.cos(pA.heading) * 30;
    for (let i = 0; i < seconds(0.5); i++) stepWorld(world, systems, DT);
    expect([rB.position, rA.position, rC.position]).toEqual([1, 2, 3]);
  });

  it('finalises after finishGraceSeconds when a rival has not finished, ranking unfinished cars by distance', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    RACE.laps = 1;
    RACE.finishGraceSeconds = 3;

    const track = getTrack();
    const physics = newPhysics(track);
    const pPlayer = new CarPhysics(track, physics);
    const pStopped1 = new CarPhysics(track, physics);
    const pStopped2 = new CarPhysics(track, physics);
    pPlayer.placeAt(TRACK.startS - 10, -4);
    // Park two rivals on the far right side of the road so the player passes cleanly without bumping them.
    pStopped1.placeAt(TRACK.startS - 30, 9);
    pStopped2.placeAt(TRACK.startS - 50, 9);

    const parkDriver = { drive: () => emptyInput() } as unknown as AIDriver;
    const player: CarEntity = { phys: pPlayer, role: 'player', driver: new AIDriver(track, -4, 1) };
    const r1: CarEntity = { phys: pStopped1, role: 'rival', driver: parkDriver };
    const r2: CarEntity = { phys: pStopped2, role: 'rival', driver: parkDriver };

    const world = createWorld(track, [player, r1, r2]);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, { countdown: false });

    const finishedCars: GameEvents['carFinished'][] = [];
    const raceFinishes: GameEvents['raceFinish'][] = [];
    bus.on('carFinished', (e) => finishedCars.push(e));
    bus.on('raceFinish', (e) => raceFinishes.push(e));

    // Wait for player to finish lap 1.
    for (let i = 0; i < seconds(70) && finishedCars.length === 0; i++) stepWorld(world, systems, DT);
    expect(finishedCars).toHaveLength(1);
    expect(finishedCars[0].car).toBe(player);
    expect(finishedCars[0].position).toBe(1);
    expect(world.race!.phase).toBe('racing');
    expect(raceFinishes).toHaveLength(0);

    // 1.5 s into the 3 s grace: still racing.
    for (let i = 0; i < seconds(1.5); i++) stepWorld(world, systems, DT);
    expect(world.race!.phase).toBe('racing');
    expect(raceFinishes).toHaveLength(0);

    // Step past the 3 s grace: race finishes and ranks unfinished rivals by progress.
    for (let i = 0; i < seconds(2); i++) stepWorld(world, systems, DT);
    expect(world.race!.phase).toBe('finished');
    expect(raceFinishes).toHaveLength(1);
    const res = raceFinishes[0].results;
    expect(res[0].car).toBe(player);
    expect(res[1].car).toBe(r1);
    expect(res[2].car).toBe(r2);
    expect(res.map((r) => r.position)).toEqual([1, 2, 3]);
    expect(res[0].finishTime).not.toBeNull();
    expect(res[1].finishTime).toBeNull();
    expect(res[2].finishTime).toBeNull();
    expect(res[1].progress).toBeGreaterThan(res[2].progress);
  });

  it('keeps finished cars ordered by finish time even if a later finisher pulls ahead in distance', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    RACE.laps = 1;
    RACE.finishGraceSeconds = 10;

    const track = getTrack();
    const physics = newPhysics(track);
    const pRival = new CarPhysics(track, physics);
    const pPlayer = new CarPhysics(track, physics);
    const pSlow = new CarPhysics(track, physics);
    pRival.placeAt(TRACK.startS - 10, -4);
    pPlayer.placeAt(TRACK.startS - 40, 4);
    pSlow.placeAt(TRACK.startS - 60, 9);

    const parkDriver = { drive: () => emptyInput() } as unknown as AIDriver;
    const rival: CarEntity = { phys: pRival, role: 'rival', driver: new AIDriver(track, -4, 0.98) };
    const player: CarEntity = { phys: pPlayer, role: 'player', driver: new AIDriver(track, 4, 0.96) };
    const slow: CarEntity = { phys: pSlow, role: 'rival', driver: parkDriver };
    const world = createWorld(track, [rival, player, slow]);
    const bus = new EventBus<GameEvents>();
    const systems = createStepSystems(world, bus, emptyInput, { countdown: false });

    // Run until rival finishes first and player finishes second.
    for (let i = 0; i < seconds(80); i++) {
      stepWorld(world, systems, DT);
      if (world.race!.cars.get(player)!.finishTime !== null) break;
    }
    const rRival = world.race!.cars.get(rival)!;
    const rPlayer = world.race!.cars.get(player)!;
    expect(rRival.finishTime).not.toBeNull();
    expect(rPlayer.finishTime).not.toBeNull();
    expect(rRival.finishTime!).toBeLessThan(rPlayer.finishTime!);
    expect(rRival.position).toBe(1);
    expect(rPlayer.position).toBe(2);

    // Artificially boost player's progress ahead of rival while still in grace period: rival stays 1st.
    rPlayer.progress = rRival.progress + 100;
    stepWorld(world, systems, DT);
    expect(rRival.position).toBe(1);
    expect(rPlayer.position).toBe(2);
  });
});

describe('full all-AI race (2 laps)', () => {
  it('emits raceStart, all lapComplete, carFinished for every car and one raceFinish within a sane time', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    RACE.laps = 2;
    const { world, bus, systems } = makeGrid(true);
    const totalCars = world.cars.length;

    const countdowns: number[] = [];
    let starts = 0;
    const lapCompletes: GameEvents['lapComplete'][] = [];
    const carFinishes: GameEvents['carFinished'][] = [];
    const raceFinishes: GameEvents['raceFinish'][] = [];

    bus.on('countdown', (e) => countdowns.push(e.secondsLeft));
    bus.on('raceStart', () => starts++);
    bus.on('lapComplete', (e) => lapCompletes.push(e));
    bus.on('carFinished', (e) => carFinishes.push(e));
    bus.on('raceFinish', (e) => raceFinishes.push(e));

    const MAX_SECONDS = 160;
    for (let i = 0; i < seconds(MAX_SECONDS) && world.race!.phase !== 'finished'; i++) {
      stepWorld(world, systems, DT);
    }

    expect(world.race!.phase).toBe('finished');
    expect(world.time).toBeLessThan(MAX_SECONDS);
    expect(countdowns).toEqual([3, 2, 1]);
    expect(starts).toBe(1);
    expect(lapCompletes).toHaveLength(totalCars * RACE.laps);
    for (const car of world.cars) {
      const carLaps = lapCompletes.filter((e) => e.car === car);
      expect(carLaps.map((e) => e.lap)).toEqual([1, 2]);
      for (const e of carLaps) expect(e.lapTime).toBeGreaterThan(30);
    }
    expect(carFinishes).toHaveLength(totalCars);
    expect(carFinishes.map((e) => e.position)).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < carFinishes.length; i++) {
      expect(carFinishes[i].time).toBeGreaterThanOrEqual(carFinishes[i - 1].time);
    }
    expect(raceFinishes).toHaveLength(1);
    const results = raceFinishes[0].results;
    expect(results).toHaveLength(totalCars);
    expect(results.map((r) => r.car)).toEqual(carFinishes.map((e) => e.car));
    expect(results.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const r of results) {
      expect(r.finishTime).not.toBeNull();
      expect(r.lapTimes).toHaveLength(2);
    }

    // Extra steps after finish must emit nothing more.
    for (let i = 0; i < seconds(2); i++) stepWorld(world, systems, DT);
    expect(raceFinishes).toHaveLength(1);
    expect(carFinishes).toHaveLength(totalCars);
    expect(lapCompletes).toHaveLength(totalCars * RACE.laps);
  });
});
