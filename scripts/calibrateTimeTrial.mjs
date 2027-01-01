// Deterministic Time Trial medal calibration script.
// Runs headless flying laps across all 8 playable circuits × 3 classes (stock vs radical tuned)
// using competitive AIDriver (real corner-exit boost & apex lines) and prints calibrated
// Bronze / Silver / Gold / Radical targets ready for src/meta/timeTrialMedals.ts.
import { createServer } from 'vite';

const DT = 1 / 120;
const MAX_SIM_SECONDS = 180;
const SEED = 2026;

const CLASS_REPRESENTATIVES = {
  street: { stockCar: 'shinkai-rs', tunedCar: 'bayside-280' },
  tuner: { stockCar: 'strada-evo', tunedCar: 'koru-spec-v' },
  super: { stockCar: 'vector-s', tunedCar: 'helios-9' },
};

const RADICAL_SLOTS = {
  engine: 'engine:radical',
  turbo: 'turbo:radical',
  tyres: 'tyres:radical',
  drift: 'drift:radical',
};

function roundTenth(v) {
  return Math.round(v * 10) / 10;
}

async function main() {
  const server = await createServer({
    root: process.cwd(),
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, watch: null },
  });

  try {
    const [
      { initPhysics },
      { TRACKS },
      { AIDriver },
      { EventBus },
      { buildRaceWorld, defaultRaceSetup, deriveDriverSeed },
      { createStepSystems, stepWorld },
      { getTimeTrialState },
    ] = await Promise.all([
      server.ssrLoadModule('/src/physics/rapier.ts'),
      server.ssrLoadModule('/src/tracks/registry.ts'),
      server.ssrLoadModule('/src/ai/AIDriver.ts'),
      server.ssrLoadModule('/src/game/events.ts'),
      server.ssrLoadModule('/src/game/raceSetup.ts'),
      server.ssrLoadModule('/src/game/stepSystems.ts'),
      server.ssrLoadModule('/src/game/systems/timeTrial.ts'),
    ]);

    await initPhysics();

    function runFlyingLap(trackId, carId, slots, difficulty, allowNitro) {
      const setup = defaultRaceSetup({
        trackId,
        mode: 'time-trial',
        difficulty,
        autopilot: false,
        seed: SEED,
        entrants: [{
          driver: 'player',
          playerIndex: 0,
          carId,
          loadout: { carId, slots },
        }],
      });

      const world = buildRaceWorld(setup);
      try {
        const bus = new EventBus();
        let lapTime = null;
        bus.on('timeTrialLap', (e) => {
          if (lapTime === null) lapTime = e.lapTime;
        });

        const derived = deriveDriverSeed(SEED, 0);
        // skill < 1 activates competitive apex/braking/exit-boost AI instead of conservative autopilot.
        const driver = new AIDriver(world.track, 0, 0.98, derived.phase, derived.seed, true, difficulty);
        const car = world.player.phys;

        const systems = createStepSystems(
          world,
          bus,
          () => {
            const inp = driver.drive(car, world.physList, world.time, DT);
            const state = getTimeTrialState(world);
            if (!allowNitro || state?.phase !== 'running') inp.nitro = false;
            return inp;
          },
          { mode: setup.mode, laps: setup.laps },
        );

        const maxSteps = Math.round(MAX_SIM_SECONDS / DT);
        for (let i = 0; i < maxSteps && lapTime === null; i++) {
          stepWorld(world, systems, DT);
        }
        return lapTime;
      } finally {
        world.physics.free();
      }
    }

    const playable = TRACKS.filter((t) => t.selectable);
    const table = {};

    for (const track of playable) {
      table[track.id] = {};
      for (const classId of ['street', 'tuner', 'super']) {
        const rep = CLASS_REPRESENTATIVES[classId];
        const stockEasy = runFlyingLap(track.id, rep.stockCar, {}, 'normal', false);
        const stockClean = runFlyingLap(track.id, rep.stockCar, {}, 'hard', true);
        const radicalClean = runFlyingLap(track.id, rep.tunedCar, RADICAL_SLOTS, 'hard', true);
        if (stockEasy === null || stockClean === null || radicalClean === null) {
          throw new Error(`Failed to complete flying lap for ${track.id} / ${classId}`);
        }
        // Calibrate tiers:
        // - Bronze: stock-friendly (~+7% above stock normal no-nitro)
        // - Silver: solid stock run with clean lines (~stock normal / clean stock midpoint)
        // - Gold: tuned build + clean lines + nitro (~35% above radical AI toward stock clean)
        // - Radical: top tuned build + clean driving + full nitro (~1.5% tighter than AI radical)
        const radical = roundTenth(radicalClean * 0.985);
        const gold = Math.max(roundTenth(radical + 1.0), roundTenth(radicalClean + (stockClean - radicalClean) * 0.35));
        const silver = Math.max(roundTenth(gold + 1.4), roundTenth((stockEasy + stockClean) * 0.5));
        const bronze = Math.max(roundTenth(silver + 2.2), roundTenth(stockEasy * 1.07));

        table[track.id][classId] = { bronze, silver, gold, radical };
        console.log(
          `${track.id.padEnd(23)} ${classId.padEnd(7)} stkN=${stockEasy.toFixed(2)}s stkH=${stockClean.toFixed(2)}s radH=${radicalClean.toFixed(2)}s -> ` +
          `B=${bronze.toFixed(1)} S=${silver.toFixed(1)} G=${gold.toFixed(1)} R=${radical.toFixed(1)}`,
        );
      }
    }

    console.log('\n// JSON summary:');
    console.log(JSON.stringify(table, null, 2));
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
