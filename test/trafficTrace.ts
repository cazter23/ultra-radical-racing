// Traffic-on fixed-input traces for the T5 flat parity check (scripts/traffic-parity.mjs).
// Imports only APIs present on main since T4, so the same file runs against either checkout's src.
import { EventBus, type GameEvents } from '../src/game/events';
import { RACE } from '../src/game/raceConfig';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
export { initPhysics } from '../src/physics/rapier';

const DT = 1 / 120;

export interface TrafficTraceScenario {
  name: string;
  trackId: string;
  seed: number;
  /** 'autopilot': six AI entrants. 'manual': the player follows a fixed input script, rivals AI. */
  mode: 'autopilot' | 'manual';
  steps: number;
}

export const TRAFFIC_TRACE_SCENARIOS: TrafficTraceScenario[] = [];
for (const trackId of ['legacy', 'test', 'two-way']) {
  for (const seed of [1234, 42]) {
    TRAFFIC_TRACE_SCENARIOS.push({ name: `${trackId}/autopilot-seed-${seed}`, trackId, seed, mode: 'autopilot', steps: 90 * 120 });
  }
  TRAFFIC_TRACE_SCENARIOS.push({ name: `${trackId}/manual-seed-991122`, trackId, seed: 991122, mode: 'manual', steps: 45 * 120 });
}

const n = (v: number) => (Object.is(v, -0) ? '-0' : String(v));

/** Runs one scenario and hands a full per-tick state line to `emit`. */
export function runTrafficTrace(scenario: TrafficTraceScenario, emit: (line: string) => void): void {
  const prevLaps = RACE.laps;
  const prevGrace = RACE.finishGraceSeconds;
  RACE.laps = 2;
  RACE.finishGraceSeconds = 120;
  const world = buildRaceWorld(defaultRaceSetup({
    trackId: scenario.trackId, seed: scenario.seed, laps: 2,
    autopilot: scenario.mode === 'autopilot', traffic: { enabled: true, densityMul: 1 },
  }));
  const bus = new EventBus<GameEvents>();
  const input = emptyInput();
  const systems = createStepSystems(world, bus, () => input, { countdown: true });
  const events: string[] = [];
  bus.on('carHit', (e) => events.push(`hit:${e.a.role}:${e.b.role}:${n(e.impulse)}`));
  bus.on('nearMiss', (e) => events.push(`nm:${world.cars.indexOf(e.car)}:${e.kind}`));
  bus.on('wallHit', (e) => events.push(`wall:${world.cars.indexOf(e.car)}:${n(e.impact)}`));
  bus.on('lapComplete', (e) => events.push(`lap:${world.cars.indexOf(e.car)}:${e.lap}`));
  try {
    const t = world.traffic!;
    for (let step = 0; step < scenario.steps; step++) {
      if (scenario.mode === 'manual') {
        input.throttle = step % 900 < 780 ? 1 : 0;
        input.brake = step % 900 >= 840 ? 1 : 0;
        input.steer = Math.sin(step * 0.013) * 0.35;
        input.handbrake = step % 1200 > 1150;
        input.nitro = step % 1500 > 1300;
      }
      events.length = 0;
      stepWorld(world, systems, DT);
      let line = `${step}|${n(world.time)}|${t.spawner.currentTick}|${t.pool.activeCount}`;
      for (const c of world.cars) {
        const p = c.phys;
        line += `;${n(p.x)},${n(p.y)},${n(p.z)},${n(p.heading)},${n(p.vx)},${n(p.vy)},${n(p.vz)},${n(p.yawRate)},${n(p.nitro)},${p.grounded},${p.nearMissCar}`;
      }
      for (let s = 0; s < t.capacity; s++) {
        const sl = t.pool.slots[s];
        const p = t.vehicles[s];
        line += `;${sl.active},${sl.generation},${sl.edgeId},${sl.laneId},${n(sl.u)},${n(sl.speed)},${sl.wrecked},${n(p.x)},${n(p.y)},${n(p.z)},${n(p.heading)},${n(p.vx)},${n(p.vz)},${n(p.yawRate)}`;
      }
      line += `|${events.join(',')}`;
      emit(line);
    }
  } finally {
    world.physics.free();
    RACE.laps = prevLaps;
    RACE.finishGraceSeconds = prevGrace;
  }
}
