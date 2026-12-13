// Shared deterministic T4 acceptance rig; used by Vitest and the standalone measurement runner.
import { EventBus, type GameEvents } from '../src/game/events';
import { buildRaceWorld, defaultRaceSetup } from '../src/game/raceSetup';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { emptyInput } from '../src/input/Keyboard';
import { carsWithin, relativeSpeed } from '../src/car/proximity';
import { NITRO } from '../src/car/nitroConfig';
import { TRAFFIC } from '../src/traffic/trafficConfig';
import { RACE } from '../src/game/raceConfig';

export const DT = 1 / 120;
export function t4Rig(seed = 1234, trackId = 'two-way', traffic = true, countdown = true) {
  const world = buildRaceWorld(defaultRaceSetup({ trackId, seed, laps: 2, autopilot: true,
    traffic: { enabled: traffic, densityMul: 1 } }));
  const bus = new EventBus<GameEvents>();
  const input = emptyInput();
  const systems = createStepSystems(world, bus, () => input, { countdown });
  let resets = 0;
  const resetDetails: unknown[] = [];
  for (const c of world.cars) {
    const original = c.phys.placeAt.bind(c.phys);
    c.phys.placeAt = (s, lateral) => {
      resets++;
      resetDetails.push({ time: world.time, car: world.cars.indexOf(c), s, lateral, lat: c.phys.proj.lateral,
        speed: c.phys.speed, nearby: world.traffic?.avoidanceObstacles.filter(o => Math.hypot(o.phys.x - c.phys.x, o.phys.z - c.phys.z) < 25)
          .map(o => [o.s, o.lateral, o.speedAlong, o.wrecked]) });
      original(s, lateral);
    };
  }
  return { world, bus, systems, input, resetDetails, resets: () => resets,
    step: () => stepWorld(world, systems, DT), free: () => world.physics.free() };
}

export function measureRace(seed: number, trackId = 'two-way') {
  const savedLaps = RACE.laps;
  const savedFinishGraceSeconds = RACE.finishGraceSeconds;
  let rig: ReturnType<typeof t4Rig> | undefined;
  try {
  RACE.laps = 2;
  RACE.finishGraceSeconds = 120;
  rig = t4Rig(seed, trackId);
  const { world, bus } = rig;
  const t = world.traffic!;
  let crashes = 0, crashEpisodes = 0, wrecks = 0, nearMisses = 0, fill = 0, oncomingFill = 0, active = 0;
  const generations = new Int32Array(t.capacity);
  const wrecked = new Uint8Array(t.capacity);
  bus.on('carHit', e => { if (e.a.role === 'traffic' || e.b.role === 'traffic') crashes++; });
  const priorPairs = new Set<string>();
  const currentPairs = new Set<string>();
  bus.on('nearMiss', e => { if (e.car === world.player && e.kind === 'car' && world.race!.cars.get(world.player)!.finishTime === null) nearMisses++; });
  // Measure gross traffic contribution even at tank cap without changing the production query.
  const sense = t.senseNearMiss.bind(t);
  t.senseNearMiss = (w, dt) => {
    const p = w.player.phys;
    for (let i = 0; i < t.capacity && w.race!.cars.get(w.player)!.finishTime === null; i++) {
      if (!t.pool.slots[i].active || t.isRacerTouchingSlot(w.cars.indexOf(w.player), i)) continue;
      const c = t.vehicles[i];
      if (!carsWithin(p, c, NITRO.carNearMissDist) || p.fwdSpeed <= NITRO.minSpeedForFill || relativeSpeed(p, c) <= 4) continue;
      fill += NITRO.carNearMissFill * dt;
      if (t.pool.slots[i].direction === -1) oncomingFill += NITRO.carNearMissFill * dt;
    }
    sense(w, dt);
  };
  let ticks = 0;
  for (; ticks < 240 * 120; ticks++) {
      rig.step();
      active += t.pool.activeCount;
      currentPairs.clear();
      for (let a=0;a<t.lookup.records.length;a++) for (let b=Math.max(a+1,world.cars.length);b<t.lookup.records.length;b++) {
        if (!t.isPairTouching(a,b)) continue;
        const key=`${a}:${t.lookup.records[a].generation}:${b}:${t.lookup.records[b].generation}`;
        currentPairs.add(key);
        if (!priorPairs.has(key) && world.contacts.some(c => c.impulse>=TRAFFIC.wreckImpulseThreshold && c.a===t.lookup.records[a].phys && c.b===t.lookup.records[b].phys)) {priorPairs.add(key);crashEpisodes++;}
      }
      for (const key of priorPairs) if (!currentPairs.has(key)) priorPairs.delete(key);
      for (let i = 0; i < t.capacity; i++) {
        const slot = t.pool.slots[i];
        if (generations[i] !== slot.generation) { generations[i] = slot.generation; wrecked[i] = 0; }
        if (slot.active && slot.wrecked && !wrecked[i]) { wrecked[i] = 1; wrecks++; }
      }
      if (world.race!.phase === 'finished') { ticks++; break; }
  }
  return { seed, trackId, seconds: ticks * DT, resets: rig.resets(), crashes, crashEpisodes, wrecks,
    nearMissesPerLap: nearMisses / 2, trafficFillPerLap: fill / 2, oncomingFillPerLap: oncomingFill / 2, resetDetails: rig.resetDetails,
    averageActive: active / ticks,
    finishTimes: world.cars.map(c => world.race!.cars.get(c)!.finishTime) };
  } finally {
    rig?.free();
    RACE.laps = savedLaps;
    RACE.finishGraceSeconds = savedFinishGraceSeconds;
  }
}
