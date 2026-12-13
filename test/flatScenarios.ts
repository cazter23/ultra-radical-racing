// Branch-owned parity harness. Keep all src imports checkout-relative: parity.mjs redirects them.
import { AIDriver } from '../src/ai/AIDriver';
import { CarPhysics } from '../src/car/CarPhysics';
import { wallLimit } from '../src/car/carBody';
import { EventBus, type GameEvents } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { stepWorld } from '../src/game/stepSystems';
import { drivingSystem } from '../src/game/systems/driving';
import { physicsSystem } from '../src/game/systems/physics';
import { nitroSystem } from '../src/game/systems/nitro';
import { eventDetectionSystem } from '../src/game/systems/eventDetection';
import { gearSystem } from '../src/game/systems/gears';
import { raceSystem } from '../src/game/systems/race';
import { createWorld, type CarEntity } from '../src/game/world';
import { emptyInput } from '../src/input/Keyboard';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { initPhysics } from '../src/physics/rapier';
import { FlatRoute } from '../src/track/FlatRoute';
import { Track } from '../src/track/Track';
import { TEST_TRACK } from '../src/track/testTrackDef';
import { DT, seededRandom } from './harness';

// Only fields present on the E1 starting main. Elevation assertions belong in the test callback.
export const CAR_FIELDS = [
  'x', 'z', 'heading', 'vx', 'vz', 'yawRate', 'steer', 'fwdSpeed', 'latSpeed', 'slip',
  'longAccel', 'drifting', 'handbraking', 'nitro', 'boosting', 'nearMissWall', 'nearMissCar', 'wallImpact',
] as const;
export type TraceValue = number | boolean | string | null | TraceValue[] | { [key: string]: TraceValue };
export interface Scenario {
  name: string;
  route: 'legacy' | 'test';
  kind: 'hold' | 'tap' | 'drift' | 'free' | 'scrape' | 'hit' | 'race';
  seconds: number;
  kmh?: number;
  angle?: number;
}
export const FIXED_SCENARIOS: Scenario[] = [];
for (const route of ['legacy', 'test'] as const) {
  for (const kmh of [120, 200, 250]) {
    FIXED_SCENARIOS.push({ name: `${route}/hold-${kmh}`, route, kind: 'hold', seconds: 2.5, kmh });
    FIXED_SCENARIOS.push({ name: `${route}/tap-${kmh}`, route, kind: 'tap', seconds: 1.5, kmh });
  }
  FIXED_SCENARIOS.push(
    { name: `${route}/drift-200`, route, kind: 'drift', seconds: 2.4, kmh: 200 },
    { name: `${route}/free-3s`, route, kind: 'free', seconds: 3 },
    { name: `${route}/scrape`, route, kind: 'scrape', seconds: route === 'legacy' ? 3 : 1.5, kmh: 200 },
  );
  for (const angle of route === 'legacy' ? [15, 45, 90] : [45]) {
    FIXED_SCENARIOS.push({ name: `${route}/wall-${angle}`, route, kind: 'hit', seconds: 2, angle });
  }
}
export const SCENARIOS: Scenario[] = [...FIXED_SCENARIOS, ...(['legacy', 'test'] as const).map(
  (route): Scenario => ({ name: `${route}/race-90s-seed-1234`, route, kind: 'race', seconds: 90 }),
)];

/** Runs the real fixed-step systems and emits a complete, detached snapshot after every step. */
export function runScenario(scenario: Scenario, visit: (snapshot: TraceValue, cars: CarPhysics[], step: number) => void) {
  const track = scenario.route === 'legacy' ? new Track() : new FlatRoute(TEST_TRACK);
  const handling = ['hold', 'tap', 'drift'].includes(scenario.kind);
  const physics = new PhysicsWorld(track, { walls: !handling && scenario.kind !== 'free' });
  const random = Math.random;
  Math.random = seededRandom(1234);
  try {
    const cars: CarEntity[] = [];
    const total = scenario.kind === 'race' ? 6 : 1;
    for (let k = 0; k < total; k++) {
      const phys = new CarPhysics(track, physics);
      const slot = gridSlot(k, total, track.startS);
      const driver = scenario.kind === 'race' ? new AIDriver(track, slot.aiLane, slot.skill) : null;
      cars.push({ phys, role: scenario.kind === 'race' ? (slot.isPlayer ? 'player' : 'rival') : 'player', driver });
      if (scenario.kind === 'race') {
        phys.placeAt(track.wrapS(slot.s), slot.lane);
      } else {
        // Legacy sweeper (s=650); test narrow street (s=285, 7 m half-width).
        const s = scenario.kind === 'scrape' ? (scenario.route === 'legacy' ? 650 : 285) : scenario.kind === 'hit' ? 40 : 60;
        phys.placeAt(s, scenario.kind === 'scrape' ? wallLimit(track, s) - 0.02 : 0);
        if (scenario.kind === 'hit') phys.heading -= scenario.angle! * Math.PI / 180;
        if (scenario.kind === 'scrape') phys.heading -= 0.06;
        const v = scenario.kind === 'hit' ? 70 * 1.35 /* fixed pre-G2 boosted speed; identical inputs for both checkouts */ : (scenario.kmh ?? 0) / 3.6;
        phys.vx = Math.sin(phys.heading) * v;
        phys.vz = Math.cos(phys.heading) * v;
        if (handling) phys.maxSpeedMul = Math.min(1, v / 70);
        phys.nitro = scenario.kind === 'hit' ? 1 : 0;
      }
    }
    const world = createWorld(track, cars);
    const ids = new Map<unknown, number>();
    cars.forEach((c, i) => { ids.set(c, i); ids.set(c.phys, i); });
    function detach(value: unknown): TraceValue {
      if (value === undefined || value === null) return null;
      const id = ids.get(value);
      if (id !== undefined) return id;
      if (Array.isArray(value)) return value.map(detach);
      if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, detach(v)]));
      if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
      throw new Error(`Unexpected trace value: ${typeof value}`);
    }
    let events: TraceValue[] = [];
    // Compare AI race traces with the same near-miss cooldown on both checkouts. Legacy main
    // can emit extra edges inside this window. The fixed-input goldens still record raw events.
    const lastNearMiss = new Map<CarEntity, Record<GameEvents['nearMiss']['kind'], number>>();
    function recordNearMiss({ car, kind }: GameEvents['nearMiss']): boolean {
      let last = lastNearMiss.get(car);
      if (!last) lastNearMiss.set(car, (last = { wall: -Infinity, car: -Infinity }));
      if (world.time - last[kind] < 0.45) return false;
      last[kind] = world.time;
      return true;
    }
    class TraceBus extends EventBus<GameEvents> {
      override emit<K extends keyof GameEvents>(type: K, ...args: GameEvents[K] extends void ? [payload?: void] : [payload: GameEvents[K]]) {
        if (scenario.kind !== 'race' || type !== 'nearMiss' || recordNearMiss(args[0] as GameEvents['nearMiss'])) {
          events.push({ type, time: world.time, payload: detach(args[0]) });
        }
        super.emit(type, ...args);
      }
    }
    let input = emptyInput();
    const bus = new TraceBus();
    // The same factories and order as createStepSystems. Identity also works against E1 main,
    // where system descriptors have no names. Fixed-input runs omit only race/post-finish AI.
    const factories = [
      { factory: drivingSystem, create: () => drivingSystem(world, () => input) },
      { factory: physicsSystem, create: () => physicsSystem(world) },
      { factory: nitroSystem, create: () => nitroSystem(world) },
      { factory: eventDetectionSystem, create: () => eventDetectionSystem(world, bus) },
      { factory: gearSystem, create: () => gearSystem(world, bus) },
      { factory: raceSystem, create: () => raceSystem(world, bus, { countdown: true }) },
    ];
    const systems = factories.filter(({ factory }) => scenario.kind === 'race' || factory !== raceSystem)
      .map(({ create }) => create());
    for (let i = 0; i < Math.round(scenario.seconds / DT); i++) {
      const t = i * DT;
      events = [];
      input = { ...emptyInput(), throttle: 1 };
      if (scenario.kind === 'hold') input.steer = t < 1.5 ? 1 : 0;
      if (scenario.kind === 'tap') input.steer = t < 0.1 ? 1 : 0;
      if (scenario.kind === 'drift') { input.steer = t < 1.4 ? 1 : 0; input.handbrake = t < 0.8; }
      if (scenario.kind === 'free') { input.steer = Math.sin(i * 0.02); input.handbrake = i > 200 && i < 260; }
      if (scenario.kind === 'scrape') input.steer = 1;
      if (scenario.kind === 'hit') input.nitro = true;
      stepWorld(world, systems, DT);
      const race = world.race;
      visit({
        cars: cars.map(({ phys }) => ({
          ...Object.fromEntries(CAR_FIELDS.map((field) => [field, phys[field]])),
          proj: { s: phys.proj.s, lateral: phys.proj.lateral },
        })),
        touching: cars.map(({ phys }) => [...phys.touching].map((other) => ids.get(other)!).sort((a, b) => a - b)),
        contacts: world.contacts.map(({ a, b, impulse }) => ({ a: ids.get(a)!, b: ids.get(b)!, impulse })),
        events,
        race: race ? {
          phase: race.phase, countdownLeft: race.countdownLeft, elapsed: race.elapsed,
          gapAhead: race.gapAhead, gapBehind: race.gapBehind, wrongWay: race.wrongWay,
          cars: cars.map((car) => detach(race.cars.get(car))),
          standings: race.standings.map((state) => ids.get(state.car)!), results: detach(race.results),
        } : null,
      }, world.physList, i);
    }
  } finally {
    Math.random = random;
    physics.free();
  }
}

export { initPhysics };
