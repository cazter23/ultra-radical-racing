// Headless helpers for measuring car feel. Only imports Node-safe modules
// (no DOM): Track, CarPhysics, PhysicsWorld, AIDriver, the configs, game/ systems and events.
// Rapier's WASM is initialised by test/setup.ts before any test runs.
import type { CarStats } from '../src/car/carStats';
import { CarPhysics, senseCars, stepCars } from '../src/car/CarPhysics';
import { EventBus, type GameEvents } from '../src/game/events';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Track } from '../src/track/Track';

export const DT = 1 / 120;
const DEG = 180 / Math.PI;

let shared: Track | null = null;
const eventRigDisposers = new Set<() => void>();
export function freeEventRigs() {
  for (const dispose of eventRigDisposers) dispose();
  eventRigDisposers.clear();
}

export function getTrack(): Track {
  return (shared ??= new Track());
}

/** A copy of the track with walls pushed far away, for open-ground handling tests. */
export function openTrack(): Track {
  const t = new Track();
  (t as unknown as { halfWidth: number }).halfWidth = 1e5;
  return t;
}

/** A fresh Rapier world for `track`; an `openTrack()` gets no wall colliders. */
export function newPhysics(track: Track): PhysicsWorld {
  return new PhysicsWorld(track, { walls: track.halfWidth < 1e4 });
}

/** One fixed step for bare cars outside a World: handling, then the physics and nitro steps (the game's order). */
export function stepBare(physics: PhysicsWorld, cars: CarPhysics[], inputs: DriveInput[]) {
  cars.forEach((c, k) => c.drive(inputs[k], DT));
  const contacts = stepCars(physics, cars, DT);
  senseCars(cars, DT);
  return contacts;
}

export interface Sample {
  t: number;
  steer: number;
  yaw: number; // rad/s, + = turning right
  path: number; // rad/s turn rate of the velocity direction, + = right
  slipDeg: number;
  kmh: number;
  drifting: boolean;
  nitro: number;
}

/**
 * Car at a steady speed on the front straight, driven by `inputAt(t)`.
 * Speed is held by capping max speed at the starting speed and holding throttle.
 */
export function simulate(track: Track, kmh: number, seconds: number, inputAt: (t: number) => Partial<DriveInput>, stats?: CarStats) {
  const physics = newPhysics(track);
  try {
  const car = new CarPhysics(track, physics, stats);
  car.placeAt(60, 0);
  const v = kmh / 3.6;
  car.vx = Math.sin(car.heading) * v;
  car.vz = Math.cos(car.heading) * v;
  car.maxSpeedMul = Math.min(1, v / car.stats.maxSpeed);
  car.nitro = 0;

  const rows: Sample[] = [];
  let prevVel = Math.atan2(car.vx, car.vz);
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const t = i * DT;
    stepBare(physics, [car], [{ ...emptyInput(), throttle: 1, ...inputAt(t) }]);
    const va = Math.atan2(car.vx, car.vz);
    const dva = Math.atan2(Math.sin(va - prevVel), Math.cos(va - prevVel));
    prevVel = va;
    const slip = Math.atan2(Math.sin(va - car.heading), Math.cos(va - car.heading));
    rows.push({
      t: t + DT,
      steer: car.steer,
      yaw: -car.yawRate,
      path: -dva / DT,
      slipDeg: slip * DEG,
      kmh: car.speed * 3.6,
      drifting: car.drifting,
      nitro: car.nitro,
    });
  }
  return rows;
  } finally {
    physics.free();
  }
}

/** First time `key` reaches `frac` of `ref`. */
export function timeTo(rows: Sample[], key: 'yaw' | 'path' | 'steer', frac: number, ref: number) {
  return rows.find((r) => r[key] >= frac * ref)?.t ?? Infinity;
}

/** Turn-response summary for holding full right lock for `hold` s, then letting go. */
export function turnResponse(track: Track, kmh: number, hold = 1.5, stats?: CarStats) {
  const rows = simulate(track, kmh, hold + 1, (t) => ({ steer: t < hold ? 1 : 0 }), stats);
  const press = rows.filter((r) => r.t <= hold + 1e-9);
  const end = press[press.length - 1];
  const after = rows.filter((r) => r.t > hold);
  const settled = after.find((r) => Math.abs(r.path) < 0.1 * end.path);
  const tap = simulate(track, kmh, 1.5, (t) => ({ steer: t < 0.1 ? 1 : 0 }), stats);
  return {
    path90: timeTo(press, 'path', 0.9, end.path),
    yaw90: timeTo(press, 'yaw', 0.9, end.yaw),
    steadySlipDeg: Math.abs(end.slipDeg),
    settle: settled ? settled.t - hold : Infinity,
    radius: end.kmh / 3.6 / end.path,
    everDrifting: press.some((r) => r.drifting),
    nitroGained: end.nitro,
    tapHeadingDeg: tap.reduce((a, r) => a + r.yaw * DT, 0) * DEG,
  };
}

/** Deterministic Math.random replacement (LCG) so AI tests don't flake. */
export function seededRandom(seed = 1234) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * One car on the front straight inside a headless World, driven by the same fixed-step systems as
 * the game. `input` is the player's held keys; `events` logs every event emitted.
 */
export function eventRig(track: Track, kmh: number, opts: { s?: number; lane?: number } = {}) {
  const phys = new CarPhysics(track, newPhysics(track));
  phys.placeAt(opts.s ?? 60, opts.lane ?? 0);
  const v = kmh / 3.6;
  phys.vx = Math.sin(phys.heading) * v;
  phys.vz = Math.cos(phys.heading) * v;
  const car: CarEntity = { phys, role: 'player', driver: null };
  const world = createWorld(track, [car]);
  const bus = new EventBus<GameEvents>();
  const input: DriveInput = { ...emptyInput(), throttle: 1 };
  const systems = createStepSystems(world, bus, () => input, { countdown: false });

  const events: { type: keyof GameEvents; t: number; payload: unknown }[] = [];
  for (const type of [
    'wallHit', 'nearMiss', 'takeoff', 'landing', 'driftStart', 'driftEnd', 'nitroStart', 'nitroEnd',
    'carHit', 'gearShift', 'wrongWay', 'countdown', 'raceStart', 'lapComplete', 'carFinished', 'raceFinish',
  ] as const) {
    bus.on(type, (payload) => events.push({ type, t: world.time, payload }));
  }
  const step = () => stepWorld(world, systems, DT);
  const count = (type: keyof GameEvents) => events.filter((e) => e.type === type).length;
  let freed = false;
  const free = () => {
    if (freed) return;
    freed = true;
    eventRigDisposers.delete(free);
    world.physics.free();
  };
  eventRigDisposers.add(free);
  return { world, car, phys, bus, input, events, step, count, free };
}
