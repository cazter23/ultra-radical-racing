// Clean, solo stock-car laps with the real grid characters and ordinary nitro. No assistance.
// Optional filters: --difficulty normal --seed 42 --rival 5 (rivals are numbered 1..5).
import { createServer } from 'vite';
const option = name => process.argv[process.argv.indexOf(name) + 1];
const selected = (flag, values) => process.argv.includes(flag) ? values.filter(v => String(v) === option(flag)) : values;
const difficulties = selected('--difficulty', ['easy', 'normal', 'hard']);
const seeds = selected('--seed', [42, 1234, 991122]);
const rivals = selected('--rival', [1, 2, 3, 4, 5]);
if (!difficulties.length || !seeds.length || !rivals.length) throw new Error('Invalid pace-report filter');
const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
try {
  const load = p => server.ssrLoadModule('/src/' + p);
  const { initPhysics } = await load('physics/rapier.ts'); await initPhysics();
  const { buildRaceWorld, defaultRaceSetup, deriveDriverSeed } = await load('game/raceSetup.ts');
  const { gridSlot } = await load('game/grid.ts');
  const { createStepSystems, stepWorld } = await load('game/stepSystems.ts');
  const { EventBus } = await load('game/events.ts');
  const { AIDriver } = await load('ai/AIDriver.ts');
  const { CATCHUP, DDA } = await load('ai/aiConfig.ts');
  CATCHUP.enabled = false; DDA.enabled = false;
  for (const difficulty of difficulties) for (const seed of seeds) for (const rival of rivals) {
    const w = buildRaceWorld(defaultRaceSetup({ trackId: 'c1-shinkai-bay', difficulty, seed, laps: 3,
      entrants: [{ driver: 'player' }] }));
    try {
      const slot = gridSlot(rival - 1, 6, w.track.startS);
      const derived = deriveDriverSeed(seed, rival - 1);
      const driver = new AIDriver(w.track, slot.aiLane, slot.skill, derived.phase, derived.seed, true, difficulty);
      const car = w.player.phys; car.placeAt(w.track.wrapS(slot.s), slot.lane);
      const systems = createStepSystems(w, new EventBus(), () => driver.drive(car, w.physList, w.time, 1 / 120),
        { countdown: false, laps: 3 });
      let walls = 0, impacts = 0, resets = 0, badLaunches = 0, wasAir = false;
      const place = car.placeAt.bind(car);
      car.placeAt = (...args) => { resets++; place(...args); };
      for (let i = 0; i < 120 * 180 && w.race.cars.get(w.player).finishTime === null; i++) {
        const s = car.s;
        stepWorld(w, systems, 1 / 120);
        if (car.touchingWall) walls++;
        if (car.wallImpact > 0) impacts++;
        if (car.airborne && !wasAir && !w.track.isJumpAt?.(s + 2)) badLaunches++;
        wasAir = car.airborne;
      }
      const laps = w.race.cars.get(w.player).lapTimes;
      const cleanLaps = laps.slice(1);
      console.log(JSON.stringify({ difficulty, seed, rival, skill: slot.skill,
        laps: cleanLaps, mean: cleanLaps.reduce((a, b) => a + b, 0) / cleanLaps.length,
        walls, impacts, resets, badLaunches }));
      if (laps.length !== 3 || walls || impacts || resets || badLaunches) process.exitCode = 1;
    } finally { w.physics.free(); }
  }
} finally { await server.close(); }
