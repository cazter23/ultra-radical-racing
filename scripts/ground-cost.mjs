// Manual E2 measurement, outside npm test. No production switch or configuration.
// Disables only the two-probe helper on benchmark instances; includes its no-op call overhead.
import { createServer } from 'vite';
import { cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const WARMUP = 2000, STEPS = 10000;
const server = await createServer({ root, configFile: false, logLevel: 'error',
  server: { middlewareMode: true, watch: null } });
try {
  const { initPhysics } = await server.ssrLoadModule('/src/physics/rapier.ts');
  const { PhysicsWorld } = await server.ssrLoadModule('/src/physics/PhysicsWorld.ts');
  const { CarPhysics, stepCars, senseCars } = await server.ssrLoadModule('/src/car/CarPhysics.ts');
  const { Track } = await server.ssrLoadModule('/src/track/Track.ts');
  const { FlatRoute } = await server.ssrLoadModule('/src/track/FlatRoute.ts');
  const { TEST_TRACK } = await server.ssrLoadModule('/src/track/testTrackDef.ts');
  const { NetworkRoute } = await server.ssrLoadModule('/src/track/NetworkRoute.ts');
  const { ELEVATION_TRACK } = await server.ssrLoadModule('/src/track/elevationTrackDef.ts');
  const { AIDriver } = await server.ssrLoadModule('/src/ai/AIDriver.ts');
  const { gridSlot } = await server.ssrLoadModule('/src/game/grid.ts');
  await initPhysics();
  const dt = 1 / 120;
  const machine = { cpu: cpus()[0].model, logicalCpus: cpus().length, ramGiB: totalmem() / 2 ** 30,
    os: `${platform()} ${release()}`, node: process.version };
  console.log(JSON.stringify(machine));
  if (process.argv.includes('--elevation')) {
    // Same timed region as E2 (stepCars + senseCars), with the real ground controller on both routes.
    const samples = { legacy: [], elevation: [] };
    const finalStates = {};
    for (const name of ['legacy', 'elevation', 'elevation', 'legacy']) {
      const track = name === 'legacy' ? new Track() : new NetworkRoute(ELEVATION_TRACK);
      const physics = new PhysicsWorld(track);
      try {
        const drivers = [];
        const cars = Array.from({ length: 6 }, (_, k) => {
          const slot = gridSlot(k, 6, track.startS);
          const car = new CarPhysics(track, physics);
          car.placeAt(track.wrapS(slot.s), slot.lane);
          drivers.push(new AIDriver(track, slot.aiLane, slot.skill, k * 0.7, 1234 + k));
          return car;
        });
        for (let i = 0; i < WARMUP + STEPS; i++) {
          cars.forEach((car, k) => car.drive(drivers[k].drive(car, cars, i * dt, dt), dt));
          const start = performance.now();
          stepCars(physics, cars, dt);
          senseCars(cars, dt);
          if (i >= WARMUP) samples[name].push((performance.now() - start) * 1000);
        }
        finalStates[name] = cars.map(car => ({ s: car.s, y: car.y, grounded: car.grounded }));
      } finally { physics.free(); }
    }
    const stats = values => {
      values.sort((a, b) => a - b);
      return { samples: values.length, p50us: values[Math.floor(values.length * 0.5)],
        p95us: values[Math.floor(values.length * 0.95)] };
    };
    const legacy = stats(samples.legacy), elevation = stats(samples.elevation);
    const report = { machine, warmupStepsPerRun: WARMUP, measuredStepsPerRun: STEPS,
      order: 'legacy/elevation/elevation/legacy', timedRegion: 'stepCars + senseCars',
      legacy, elevation, p50Ratio: elevation.p50us / legacy.p50us,
      p95Ratio: elevation.p95us / legacy.p95us, finalStates };
    console.log(JSON.stringify(report));
    mkdirSync(new URL('../node_modules/.cache/', import.meta.url), { recursive: true });
    writeFileSync(new URL('../node_modules/.cache/e4b-ground-cost.json', import.meta.url), JSON.stringify(report, null, 2));
  } else {
  const routes = [];
  for (const route of ['legacy', 'test']) {
    const samples = { off: [], on: [] };
    let reference;
    // ABBA order reduces first-run and temperature/order bias. Each run uses a fresh identical rig.
    for (const enabled of [false, true, true, false]) {
      const track = route === 'legacy' ? new Track() : new FlatRoute(TEST_TRACK);
      const physics = new PhysicsWorld(track);
      try {
        const cars = [], drivers = [];
        for (let k = 0; k < 6; k++) {
          const slot = gridSlot(k, 6, track.startS);
          const car = new CarPhysics(track, physics);
          car.placeAt(track.wrapS(slot.s), slot.lane);
          if (!enabled) car.probeGround = () => {}; // benchmark-only instance override of TS-private helper
          cars.push(car);
          drivers.push(new AIDriver(track, slot.aiLane, slot.skill, k * 0.7, 1234 + k));
        }
        const run = (i) => {
          for (let k = 0; k < cars.length; k++) cars[k].drive(drivers[k].drive(cars[k], cars, i * dt, dt), dt);
          const start = performance.now();
          stepCars(physics, cars, dt);
          senseCars(cars, dt);
          return (performance.now() - start) * 1000;
        };
        for (let i = 0; i < WARMUP; i++) run(i);
        const durations = samples[enabled ? 'on' : 'off'];
        for (let i = 0; i < STEPS; i++) durations.push(run(WARMUP + i));
        const state = JSON.stringify(cars.map(c => [c.x, c.z, c.vx, c.vz, c.heading, c.nitro]));
        if (reference && state !== reference) throw Error('Probe switch changed final driving state');
        reference = state;
        if (enabled && cars.some(c => c.supportMisses || c.lookAheadMisses)) throw Error('Probe miss during cost run');
      } finally { physics.free(); }
    }
    const stats = values => {
      values.sort((a, b) => a - b);
      return { samples: values.length, p50us: values[Math.floor(values.length * 0.5)],
        p95us: values[Math.floor(values.length * 0.95)] };
    };
    const off = stats(samples.off), on = stats(samples.on);
    const result = { route, off, on, p50IncreasePct: (on.p50us / off.p50us - 1) * 100,
      p95IncreasePct: (on.p95us / off.p95us - 1) * 100 };
    routes.push(result);
    console.log(JSON.stringify(result));
    if (result.p50IncreasePct > 50 || result.p95IncreasePct > 50) {
      console.log('OVER BUDGET: report this profile before optimising.');
      process.exitCode = 1;
    }
  }
  const report = { machine, warmupStepsPerRun: WARMUP, measuredStepsPerRun: STEPS, order: 'off/on/on/off', routes };
  mkdirSync(new URL('../node_modules/.cache/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../node_modules/.cache/e2-ground-cost.json', import.meta.url), JSON.stringify(report, null, 2));
  }
} finally { await server.close(); }
