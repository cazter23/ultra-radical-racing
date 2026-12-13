// T5 acceptance measurements (decision 0012 §6 / §8 T5 row). Run alone, not alongside Vitest.
//   node scripts/traffic-t5.mjs --races   seeded 2-lap 6-AI races: elevation, junction and the flat routes
//   node scripts/traffic-t5.mjs --cost    warm fixed-step cost with probes, one fresh process per cell
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { cpus, platform, release } from 'node:os';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = new URL('../docs/screens/traffic-t5/', import.meta.url);
const caseArg = process.argv.find((a) => a.startsWith('--case='));
const CELLS = [
  'steady:elevation', 'pileup:elevation', 'stream:elevation', 'stream:junction',
  'steady:legacy', 'pileup:legacy', 'stream:legacy',
];

if (process.argv.includes('--cost') && !caseArg) {
  const rows = [];
  for (const key of CELLS) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--cost', `--case=${key}`], { cwd: root, stdio: 'inherit' });
    if (child.status !== 0 && child.status !== 1) throw new Error(`Benchmark cell failed: ${key}`);
    rows.push(JSON.parse(readFileSync(new URL(`../node_modules/.cache/t5-${key.replace(':', '-')}.json`, import.meta.url))));
  }
  const passed = rows.every((r) => r.passed);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('timings.json', outDir), JSON.stringify({ machine: rows[0].machine, method: rows[0].method, cost: rows.map((r) => r.row), passed }, null, 2));
  process.exit(passed ? 0 : 1);
}

const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { initPhysics } = await server.ssrLoadModule('/src/physics/rapier.ts');
  await initPhysics();
  const { t4Rig, measureRace } = await server.ssrLoadModule('/test/t4Harness.ts');
  const { TRAFFIC } = await server.ssrLoadModule('/src/traffic/trafficConfig.ts');
  const { RACE } = await server.ssrLoadModule('/src/game/raceConfig.ts');
  const { createSection } = await server.ssrLoadModule('/src/track/route.ts');
  const machine = { cpu: cpus()[0].model, os: `${platform()} ${release()}`, node: process.version };

  if (process.argv.includes('--races')) {
    const races = [];
    for (const track of ['elevation', 'junction', 'legacy', 'test', 'two-way']) {
      for (const seed of [1234, 42, 991122]) {
        const r = measureRace(seed, track);
        delete r.resetDetails;
        const times = r.finishTimes.filter((t) => t !== null);
        r.finished = times.length;
        r.finishSpread = times.length ? Math.max(...times) - Math.min(...times) : null;
        races.push(r);
        console.log(JSON.stringify(r));
      }
    }
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL('races.json', outDir), JSON.stringify({ machine, races }, null, 2));
  }

  if (process.argv.includes('--cost') && caseArg) {
    const [mode, track] = caseArg.slice(7).split(':');
    const percentile = (a) => { a.sort((x, y) => x - y); return { p50ms: a[Math.ceil(a.length * 0.5) - 1], p95ms: a[Math.ceil(a.length * 0.95) - 1] }; };
    const warmup = 2400, steps = 5000, count = 20;
    RACE.laps = 100;
    const samples = { off: [], on: [] };
    const population = [], awake = [], launchProbed = [];
    for (const on of [false, true, true, false]) {
      TRAFFIC.maxActive = count;
      TRAFFIC.laneMetresPerCar = mode === 'stream' ? 65 : 1;
      TRAFFIC.windowAhead = mode === 'stream' ? 350 : 2000;
      TRAFFIC.windowBehind = mode === 'stream' ? 150 : 2000;
      const r = t4Rig(1234, track, on, false);
      const t = r.world.traffic;
      const L = r.world.track.length;
      if (t && mode !== 'stream') {
        // Spread the full population evenly round the whole loop (ramp, bridge, jump and street).
        const perLane = Math.ceil(count / t.laneIds.length);
        for (let i = 0; i < count * 10 && t.pool.activeCount < count; i++) {
          const lane = t.laneIds[i % t.laneIds.length];
          const u = r.world.track.wrapS(350 + Math.floor(i / t.laneIds.length) * (L / perLane) + (i % t.laneIds.length) * 9);
          if (!t.pool.slots.some((s) => s.active && s.laneId === lane && Math.abs(s.u - u) < 20)) t.activateAtLane(lane, u, 18);
        }
      }
      const sec = createSection();
      const stagePileup = () => {
        // Six racers at 70 m/s into a stopped civilian cluster on the street (s = 320..), restaged every 2 s.
        for (let k = 0; k < r.world.cars.length; k++) {
          const p = r.world.cars[k].phys;
          const lat = k % 2 === 0 ? 3.5 : -3.5;
          const u = 300 - Math.floor(k / 2) * 14;
          p.placeAt(u, lat);
          p.activateAt(p.x, p.y, p.z, p.heading, 70);
          r.world.cars[k].driver.snapLane(lat, u);
        }
        if (!t) return;
        for (let k = 0; k < t.capacity; k++) {
          const slot = t.pool.slots[k];
          if (!slot.active) continue;
          const u = r.world.track.wrapS(320 + Math.floor(k / t.laneIds.length) * 10);
          r.world.track.sampleAt(u, sec);
          const lane = sec.lanes.find((l) => l.id === slot.laneId);
          if (!lane) continue;
          const h = Math.atan2(sec.tx, sec.tz);
          const p = t.vehicles[k];
          p.activateAt(sec.x - sec.tz * lane.centre, sec.position.y, sec.z + sec.tx * lane.centre, h, 0);
          slot.u = u; slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.heading = h; slot.speed = 0;
          slot.wrecked = false; slot.wreckSleeping = false; slot.wreckSleepTimer = 0; slot.wreckTime = 0;
        }
      };
      let activeSum = 0, awakeSum = 0, probeSum = 0;
      for (let i = 0; i < warmup + steps; i++) {
        if (mode === 'pileup' && i % 240 === 0) stagePileup();
        const start = performance.now();
        r.step();
        const duration = performance.now() - start;
        if (i >= warmup) {
          samples[on ? 'on' : 'off'].push(duration);
          if (t) {
            activeSum += t.pool.activeCount;
            for (let j = 0; j < t.capacity; j++) {
              if (!t.pool.slots[j].active) continue;
              if (!t.vehicles[j].body.isSleeping()) awakeSum++;
              if (t.vehicles[j].launchProbe) probeSum++;
            }
          }
        }
      }
      if (on) { population.push(activeSum / steps); awake.push(awakeSum / steps); launchProbed.push(probeSum / steps); }
      r.free();
    }
    const off = percentile(samples.off), on = percentile(samples.on);
    const row = { mode, track, count, off, on, addedP95ms: on.p95ms - off.p95ms, averageActive: population, averageAwake: awake, averageLaunchProbed: launchProbed };
    console.log(JSON.stringify(row));
    const passed = mode === 'stream' || (on.p95ms <= 1 && row.addedP95ms <= 0.5);
    const method = { warmup, steps, order: 'off/on/on/off', systems: 9, freshProcessPerCell: true,
      description: 'All nine fixed-step systems timed per step (traffic, rival assistance, driving, physics incl. support/launch probes, nitro, events, gears, race, DDA). Steady/pileup hold 20 civilians round the whole loop; stream is the default 65 m/lane density in the 350/150 m window.' };
    writeFileSync(new URL(`../node_modules/.cache/t5-${mode}-${track}.json`, import.meta.url), JSON.stringify({ machine, method, row, passed }));
    process.exitCode = passed ? 0 : 1;
  }
} finally { await server.close(); }
