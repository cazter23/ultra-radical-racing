// Explicitly regenerate the DDA track reference book (Normal sector times + difficulty factors). No browser or renderer.
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const load = p => server.ssrLoadModule('/src/' + p);
  const { initPhysics } = await load('physics/rapier.ts'); await initPhysics();
  const { buildRaceWorld, defaultRaceSetup, deriveDriverSeed } = await load('game/raceSetup.ts');
  const { createStepSystems, stepWorld } = await load('game/stepSystems.ts');
  const { EventBus } = await load('game/events.ts');
  const { AIDriver } = await load('ai/AIDriver.ts');
  const { SectorClock } = await load('ai/dda.ts');
  const { CATCHUP, DDA } = await load('ai/aiConfig.ts');
  CATCHUP.enabled = false; DDA.enabled = false;

  async function calibrateTrack(trackId, difficulty, loadout = undefined) {
    const samples = Array.from({ length: 8 }, () => []);
    let stats, length, startS, firstEdgeId, edgeCount;
    for (const seed of [42, 1234, 991122]) {
      const setup = defaultRaceSetup({ trackId, difficulty, seed, laps: 3 });
      setup.entrants = [loadout ? { driver: 'player', loadout } : { driver: 'player' }];
      const w = buildRaceWorld(setup);
      try {
        stats = { ...w.player.phys.stats };
        length = w.track.length;
        startS = w.track.startS;
        firstEdgeId = w.track.traversals?.[0]?.edgeId;
        edgeCount = w.track.traversals?.length;
        const derived = deriveDriverSeed(seed, 0);
        const driver = new AIDriver(w.track, -3.6, 0.94, derived.phase, derived.seed, true, setup.difficulty);
        const clock = new SectorClock(length);
        const bus = new EventBus();
        bus.on('wallHit', e => { if (e.impact > 3) clock.invalidate(); });
        const systems = createStepSystems(w, bus,
          () => driver.drive(w.player.phys, w.physList, w.time, 1 / 120), { countdown: false, laps: 3 });
        for (let i = 0; i < 120 * 180 && w.race.cars.get(w.player).finishTime === null; i++) {
          stepWorld(w, systems, 1 / 120);
          const state = w.race.cars.get(w.player);
          const sample = clock.step(state.progress, w.race.elapsed, w.player.phys.placementRevision);
          if (sample && state.progress >= length + length / 8 - 1e-6 && sample.seconds > 0) samples[sample.sector].push(sample.seconds);
        }
      } finally { w.physics.free(); }
    }
    const seconds = samples.map(values => {
      if (values.length !== 6) throw new Error(`Expected six clean calibration samples per sector (${trackId}/${difficulty}): ${values.length}`);
      values.sort((a, b) => a - b);
      return (values[2] + values[3]) / 2;
    });
    const total = seconds.reduce((a, b) => a + b, 0);
    return { length, startS, firstEdgeId, edgeCount, stats, seconds, total };
  }

  const normal = await calibrateTrack('c1-shinkai-bay', 'normal');
  const easy = await calibrateTrack('c1-shinkai-bay', 'easy');
  // Hard rivals run at least Street-tier upgrades vs stock players (catalog.ts); measure Hard pace against
  // a Street-tuned car and cap at 0.95 so Hard never double-stacks positive DDA on top of stock cars.
  const hard = await calibrateTrack('c1-shinkai-bay', 'hard', {
    carId: 'shinkai-rs',
    slots: { engine: 'engine:street', turbo: 'turbo:street', tyres: 'tyres:street', drift: 'drift:street' },
  });
  const difficultyFactors = {
    easy: Number((easy.total / normal.total).toFixed(4)),
    normal: 1,
    hard: Number(Math.min(0.95, hard.total / normal.total).toFixed(4)),
  };

  const trackEntry = {
    length: normal.length,
    startS: normal.startS,
    firstEdgeId: normal.firstEdgeId,
    edgeCount: normal.edgeCount,
    carId: 'shinkai-rs',
    stats: normal.stats,
    seconds: normal.seconds,
    difficultyFactors,
  };

  writeFileSync(
    'src/ai/ddaReference.json',
    JSON.stringify({ tracks: { 'c1-shinkai-bay': trackEntry }, seconds: normal.seconds }, null, 2) + '\n',
  );
  console.log('DDA calibration', { normal: normal.total, easy: easy.total, hard: hard.total, difficultyFactors });
} finally { await server.close(); }
