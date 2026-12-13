// C1b: Shinkai Bay Circuit (`c1-shinkai-bay`): authored route data and validator results, city-kit
// placement from route data, seeded 6-AI races, and the strict checkpoint guard on the midtownBranch shortcut.
import { afterEach, describe, expect, it } from 'vitest';
import { AIDriver } from '../src/ai/AIDriver';
import type { RaceDifficulty } from '../src/ai/aiConfig';
import { defaultSlots } from '../src/car/customization';
import { MODES } from '../src/meta/catalog';
import { EventBus } from '../src/game/events';
import { gridSlot } from '../src/game/grid';
import { buildRaceWorld, defaultRaceSetup, type RaceSetup } from '../src/game/raceSetup';
import { RACE } from '../src/game/raceConfig';
import { createStepSystems, stepWorld } from '../src/game/stepSystems';
import { createWorld, type CarEntity, type World } from '../src/game/world';
import { emptyInput, type DriveInput } from '../src/input/Keyboard';
import { CarPhysics } from '../src/car/CarPhysics';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { planNetworkCity } from '../src/render/cityPlan';
import { createNetworkDecor } from '../src/render/networkDecor';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { SHINKAI_BAY_TRACK } from '../src/track/shinkaiBayDef';
import { getTrackDef } from '../src/tracks/registry';

const DT = 1 / 120;
const SEEDS = [1234, 42, 991122] as const;
const LAPS = 3;
const route = new NetworkRoute(SHINKAI_BAY_TRACK);
const worlds: PhysicsWorld[] = [];
const savedRace = { ...RACE };
afterEach(() => {
  Object.assign(RACE, savedRace);
  for (const w of worlds.splice(0)) w.free();
});

describe('C1b: Shinkai Bay route data', () => {
  it('is registered as a city track with traffic off until T5/T6', () => {
    const def = getTrackDef('c1-shinkai-bay');
    expect(def).toMatchObject({ name: 'Shinkai Bay', defaultLaps: 3, traffic: { allowed: false }, tags: ['city'] });
    expect(def.build()).toBeInstanceOf(NetworkRoute);
  });

  it('validates cleanly: 0 mm seams, 7.8 m headroom over Shinkai Blvd, no warnings, every via inside its patch', () => {
    expect(route.length).toBeGreaterThan(2600);
    expect(route.length).toBeLessThan(2700);
    expect(route.validation.maxSeamGap).toBeLessThan(1e-6);
    expect(route.validation.maxSeamVerticalStep).toBeLessThan(1e-6);
    expect(route.validation.minHeadroom).toBeCloseTo(7.8, 6);
    expect(route.validation.minSurfaceClearance).toBeCloseTo(9, 6);
    expect(route.validation.warnings).toEqual([]);
    expect(route.junctions.map(j => j.id)).toEqual(['J1', 'J2', 'J3', 'J4', 'J5', 'J6']);
    for (const j of route.junctions) expect(j.internalViaEdgeIds).toHaveLength(1);
    const arms = route.junctions.flatMap(j => j.blockedArms.map(a => `${a.id}:${a.blockerStyle}`));
    expect(arms).toEqual(['J1-N:roadworks', 'J1-W:bollards', 'J3-N:truck', 'J3-W:bollards', 'J4-E:roadworks', 'J5-N:portGate', 'J6-E:bollards']);
    // Only the Harbour Jump crest is flagged; the R = 500 ramp crest stays above every car's nitro speed.
    expect(route.validation.crests.map(c => [c.edgeId, c.flaggedJump])).toEqual([['shutoRamp', false], ['harbourJump', true]]);
    expect(route.validation.crests[0].launchSpeed).toBeGreaterThan(108);
    for (const e of route.compiledEdges) expect(e.definition.district).toBeDefined();
    // The shortcut is much shorter than the Akiba block it skips, so the guard matters.
    const skipped = ['j2Turn', 'akibaNorth', 'j3Turn', 'metroNorth', 'stationSouth', 'j4Thru']
      .reduce((sum, id) => sum + route.edgeById(id)!.length, 0);
    expect(skipped - route.edgeById('midtownBranch')!.length).toBeGreaterThan(300);
  });

  it('places every authored landmark, overhead, tunnel, barricade and the bay without a skipped item', () => {
    // Decor and planner share one city seed, as buildNetworkCityGroup does; mixing seeds builds a city the game never shows.
    const decor = createNetworkDecor(route);
    const city = planNetworkCity(route, { reserve: (g, r) => decor.reserve(g, r) });
    expect(city.warnings).toEqual([]);
    expect(decor.plan!.warnings).toEqual([]);
    expect(city.landmarks.filter(l => l.authored).map(l => l.kind))
      .toEqual(['broadcastSpire', 'helixTower', 'expoDome']);
    expect(city.overheads).toHaveLength(3);
    expect(city.tunnels.map(t => [t.edgeId, t.authored])).toEqual([['bayTunnel', true]]);
    expect(decor.plan!.forks.map(f => f.junctionId)).toEqual(['J2']);
    expect(decor.plan!.waterfront).toBeDefined();
  });
});

interface CarRun { role: 'player' | 'rival'; lapTimes: number[]; boostSeconds: number[]; wallTouchSteps: number; rivalTouchSteps: number; resets: number; badLaunches: number; jumps: number; landings: number }

/** Runs a seeded race with the game's own world builder and systems, recording per-car telemetry. */
function runSetup(setup: RaceSetup): CarRun[] {
  const world = buildRaceWorld(setup);
  worlds.push(world.physics);
  RACE.finishGraceSeconds = 60;
  const systems = createStepSystems(world, new EventBus(), emptyInput, { laps: LAPS });
  const jumps = (world.track as NetworkRoute).jumpRanges;
  const runs: CarRun[] = world.cars.map(c => ({ role: c.role, lapTimes: [], boostSeconds: [0, 0, 0], wallTouchSteps: 0, rivalTouchSteps: 0, resets: 0, badLaunches: 0, jumps: 0, landings: 0 }));
  world.cars.forEach((c, k) => {
    const place = c.phys.placeAt.bind(c.phys);
    c.phys.placeAt = (s, lat) => { runs[k].resets++; place(s, lat); };
  });
  const wasAirborne = world.cars.map(() => false);
  for (let step = 0; step < 210 / DT && world.race!.phase !== 'finished'; step++) {
    const sBefore = world.cars.map(c => c.phys.s);
    stepWorld(world, systems, DT);
    world.cars.forEach((c, k) => {
      const p = c.phys;
      const state = world.race!.cars.get(c)!;
      if (p.boosting && state.finishTime === null) runs[k].boostSeconds[Math.min(LAPS - 1, state.lapTimes.length)] += DT;
      if (world.physics.wallContact(p.collider) !== null) runs[k].wallTouchSteps++;
      if (c.role === 'rival' && state.finishTime === null) {
        for (const other of world.cars) if (other.role === 'rival' && p.touching.has(other.phys)) runs[k].rivalTouchSteps++;
      }
      if (state.finishTime === null) {
        if (p.airborne && !wasAirborne[k]) {
          if (jumps.some(j => sBefore[k] >= j.startS - 2 && sBefore[k] <= j.endS + 8)) runs[k].jumps++;
          else runs[k].badLaunches++;
        }
        if (!p.airborne && wasAirborne[k] && p.grounded && p.routeProjection.hint.edgeId === 'harbourJump') runs[k].landings++;
      }
      wasAirborne[k] = p.airborne;
    });
  }
  world.cars.forEach((c, k) => { runs[k].lapTimes = [...world.race!.cars.get(c)!.lapTimes]; });
  return runs;
}

function runRace(seed: number, entrants?: 1, difficulty: RaceDifficulty = 'normal'): CarRun[] {
  const setup = defaultRaceSetup({ trackId: 'c1-shinkai-bay', laps: LAPS, seed, autopilot: true, difficulty });
  if (entrants === 1) setup.entrants = [{ driver: 'player' }];
  return runSetup(setup);
}

describe('C1b: AI laps of Shinkai Bay', () => {
  it('a lone AI car laps in 50–54 s (the CONCEPT pace target)', () => {
    const [solo] = runRace(1234, 1);
    console.log('Shinkai solo laps', solo.lapTimes.map(t => t.toFixed(2)).join(' '));
    expect(solo.lapTimes).toHaveLength(LAPS);
    expect(solo.lapTimes[1]).toBeGreaterThan(50);
    expect(solo.lapTimes[1]).toBeLessThan(54);
    expect(solo.wallTouchSteps).toBe(0);
  });

  it.each((['easy', 'normal', 'hard'] as const).flatMap(d => SEEDS.map(seed => [d, seed] as const)))(
    '%s seed %i: six cars finish 3 laps with zero walls, rival contacts or resets and clean jumps', (difficulty, seed) => {
    const runs = runRace(seed, undefined, difficulty);
    console.log(`Shinkai ${difficulty} seed ${seed}`, JSON.stringify(runs.map(r => ({
      laps: r.lapTimes.map(t => +t.toFixed(2)), boost: r.boostSeconds.map(t => +t.toFixed(2)), wall: r.wallTouchSteps, contacts: r.rivalTouchSteps, resets: r.resets, jumps: r.jumps, landings: r.landings,
    }))));
    const minRivalLap = difficulty === 'hard' ? 37 : 39.5;
    for (const r of runs) {
      expect(r.lapTimes).toHaveLength(LAPS);
      expect(r.resets).toBe(0);
      expect(r.badLaunches).toBe(0);
      expect(r.jumps).toBe(LAPS);
      expect(r.landings).toBe(LAPS);
      expect(r.wallTouchSteps).toBe(0);
      expect(r.rivalTouchSteps).toBe(0);
      // Difficulty changes planning targets, never physical limits or checkpoint safety.
      // Reference autopilot retains its old limits; checkpoint/jump/reset guards above still apply.
      for (const lap of r.lapTimes.slice(1)) {
        expect(lap).toBeGreaterThan(r.role === 'rival' ? minRivalLap : 50);
        expect(lap).toBeLessThan(r.role === 'rival' ? 50 : 57);
      }
    }
    for (let lap = 1; lap < LAPS; lap++) {
      const leadingLap = Math.min(...runs.filter(r => r.role === 'rival').map(r => r.lapTimes[lap]));
      expect(leadingLap).toBeGreaterThan(minRivalLap);
      expect(leadingLap).toBeLessThan(44.5);
    }
  }, 60000);

  it('runs hard mode with scaled Street/Pro tuned rivals cleanly and faster than normal', () => {
    const setup = MODES[0].toRaceSetup({
      trackId: 'c1-shinkai-bay',
      players: [{ index: 0, loadout: { carId: 'shinkai-rs', slots: defaultSlots() } }],
      options: { difficulty: 'hard', laps: LAPS },
    });
    setup.seed = 42;
    setup.autopilot = true;
    const hardTuned = runSetup(setup);
    const normalStock = runRace(42, undefined, 'normal');
    for (const r of hardTuned) {
      expect(r.lapTimes).toHaveLength(LAPS);
      expect(r.resets).toBe(0);
      expect(r.badLaunches).toBe(0);
      expect(r.jumps).toBe(LAPS);
      expect(r.landings).toBe(LAPS);
      expect(r.wallTouchSteps).toBe(0);
      expect(r.rivalTouchSteps).toBe(0);
    }
    const hardBest = Math.min(...hardTuned.filter(r => r.role === 'rival').map(r => r.lapTimes[2]));
    const normalBest = Math.min(...normalStock.filter(r => r.role === 'rival').map(r => r.lapTimes[2]));
    console.log('Shinkai hard tuned vs normal stock lap 3', { hardBest: +hardBest.toFixed(2), normalBest: +normalBest.toFixed(2) });
    expect(hardBest).toBeLessThan(normalBest - 1.5);
  }, 60000);
});

describe('C1b: midtownBranch shortcut under the strict default', () => {
  /** Steers toward (x, z) at `speed` (positive steer = right = heading decreases). */
  function toward(car: CarPhysics, x: number, z: number, speed: number): DriveInput {
    let err = Math.atan2(x - car.x, z - car.z) - car.heading;
    while (err > Math.PI) err -= 2 * Math.PI;
    while (err < -Math.PI) err += 2 * Math.PI;
    return { ...emptyInput(), steer: Math.max(-1, Math.min(1, -err * 2.5)), throttle: car.speed < speed ? 0.8 : 0, brake: car.speed > speed + 4 ? 0.6 : 0 };
  }

  // Guards both C1b race.ts fixes: an off-road projection cannot confirm a join, and a later flight
  // confirms only the joins it flew over.
  it('a car that drives J2 -> midtownBranch -> J4 and on round to the line gains no lap and no progress past akibaNorth', () => {
    const physics = new PhysicsWorld(route);
    worlds.push(physics);
    const slot = gridSlot(0, 1, route.startS);
    const car = new CarPhysics(route, physics);
    car.placeAt(slot.s, slot.lane);
    const ai = new AIDriver(route, slot.aiLane, 1, 0, 7);
    const world: World<CarEntity> = createWorld(route, [{ phys: car, role: 'player', driver: null }]);
    // Branch waypoints: straight on through J2, along the branch, right-turn merge at J4.
    const waypoints: [number, number][] = [[200, -146], [300, -146], [400, -146], [416, -141], [423, -132], [425, -118]];
    let wp = 0;
    let phase = 'route' as 'route' | 'branch' | 'rejoined';
    const systems = createStepSystems(world, new EventBus(), () => {
      if (phase === 'route' && car.x > 130 && Math.abs(car.z + 146) < 8) phase = 'branch';
      if (phase === 'branch') {
        if (Math.hypot(waypoints[wp][0] - car.x, waypoints[wp][1] - car.z) < 6) wp++;
        if (wp >= waypoints.length) {
          phase = 'rejoined';
          ai.snapLane(car.proj.lateral, car.s);
        } else return toward(car, waypoints[wp][0], waypoints[wp][1], wp >= 3 ? 16 : 30);
      }
      return ai.drive(car, world.physList, world.time, DT, 1, undefined);
    }, { laps: 3, countdown: false });

    const akibaNorth = route.occurrences.find(o => o.edgeId === 'akibaNorth')!;
    const guard = route.wrapS(akibaNorth.startS - route.startS);
    let onBranch = false;
    let passedLine = false;
    let flew = false;
    let maxProgress = 0;
    for (let step = 0; step < 90 / DT && !passedLine; step++) {
      stepWorld(world, systems, DT);
      const st = world.race!.cars.get(world.cars[0])!;
      maxProgress = Math.max(maxProgress, st.progress);
      if (car.airborne) flew = true;
      if (car.routeProjection.hint.edgeId === 'midtownBranch' || (car.x > 250 && car.x < 400 && Math.abs(car.z + 146) < 8)) onBranch = true;
      // Back on Shinkai Boulevard heading north past the start line (z = +80).
      if (phase === 'rejoined' && Math.abs(car.x) < 8 && car.z < 70 && car.z > 0) passedLine = true;
    }
    const st = world.race!.cars.get(world.cars[0])!;
    expect(onBranch).toBe(true);
    expect(passedLine).toBe(true);
    // The Harbour Jump flight after the rejoin must not confirm the joins the branch skipped (0014).
    expect(flew).toBe(true);
    expect(st.lap).toBe(1);
    expect(st.lapTimes).toEqual([]);
    expect(maxProgress).toBeLessThanOrEqual(guard + 1e-6);
  }, 30000);
});
