// Review gate: full per-step dumps, including AI races. No golden regeneration.
import { spawnSync } from 'node:child_process';
import { createReadStream, closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withHarness, branch } from './flat-runner.mjs';

const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
if (args.includes('--dump')) {
  const folder = option('--out');
  mkdirSync(folder, { recursive: true });
  await withHarness(option('--dump'), async ({ SCENARIOS, runScenario }) => {
    for (const scenario of SCENARIOS) {
      const fd = openSync(join(folder, scenario.name.replaceAll('/', '-') + '.jsonl'), 'w');
      try {
        runScenario(scenario, (snapshot, cars, step) => {
          // Check elevation on the branch without adding fields absent from main to the dumps.
          if (resolve(option('--dump')) === resolve(branch)) {
            cars.forEach((car, index) => {
              if (!Object.is(car.y, 0) || !Object.is(car.vy, 0) || car.grounded !== true || car.airborne !== false) {
                throw new Error(`${scenario.name}: step ${step + 1}, car ${index}: y=${Object.is(car.y, -0) ? '-0' : car.y}, vy=${Object.is(car.vy, -0) ? '-0' : car.vy}, grounded=${car.grounded}, airborne=${car.airborne}`);
              }
              const h = car.support;
              if (h.y !== 0 || h.nx !== 0 || h.ny !== 1 || h.nz !== 0 || car.supportMisses !== 0 || car.lookAheadMisses !== 0) {
                throw new Error(`${scenario.name}: step ${step + 1}, car ${index}: non-exact ground or probe miss: ${JSON.stringify(h)}, ${car.supportMisses}/${car.lookAheadMisses}`);
              }
            });
          }
          writeSync(fd, JSON.stringify(snapshot, (_k, v) =>
            typeof v === 'number' && !Number.isFinite(v) ? { $number: String(v) } : v) + '\n');
        });
      } finally { closeSync(fd); }
    }
  });
} else if (!args.includes('--base') || !option('--base') || option('--base').startsWith('--')) {
  console.error('Usage: node scripts/parity.mjs --base <main checkout>');
  process.exitCode = 2;
} else {
  const base = resolve(option('--base'));
  if (base === resolve(branch)) throw new Error('Base must be a separate main checkout');
  const out = resolve(branch, 'node_modules/.cache/e1-parity');
  for (const [label, checkout] of [['base', base], ['branch', branch]]) {
    const child = spawnSync(process.execPath, [fileURL(), '--dump', checkout, '--out', join(out, label)], {
      cwd: branch, stdio: 'inherit',
    });
    if (child.status !== 0) throw new Error(`${label} dump failed (exit ${child.status})`);
  }
  const scenarios = await withHarness(branch, async ({ SCENARIOS }) => SCENARIOS);
  for (const scenario of scenarios) {
    const filename = scenario.name.replaceAll('/', '-') + '.jsonl';
    const a = createInterface({ input: createReadStream(join(out, 'base', filename)), crlfDelay: Infinity });
    const b = createInterface({ input: createReadStream(join(out, 'branch', filename)), crlfDelay: Infinity });
    const ai = a[Symbol.asyncIterator]();
    const bi = b[Symbol.asyncIterator]();
    let step = 0;
    try {
      while (true) {
        const [av, bv] = await Promise.all([ai.next(), bi.next()]);
        if (av.done && bv.done) break;
        const mismatch = av.done !== bv.done ? 'step count' : difference(JSON.parse(av.value), JSON.parse(bv.value));
        if (mismatch) throw new Error(`${scenario.name}: first difference at step ${step + 1} (1-based), ${mismatch}`);
        step++;
      }
    } finally { a.close(); b.close(); }
    console.log(`IDENTICAL ${scenario.name} (${step} steps)`);
  }
  console.log(`IDENTICAL: ${scenarios.length} scenarios, both routes, including both 90 s AI races.`);
  console.log('Full dumps: node_modules/.cache/e1-parity/{base,branch}/*.jsonl');
}

function fileURL() { return fileURLToPath(import.meta.url); }
function difference(a, b, field = '') {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return `${field}: base=${JSON.stringify(a)}, branch=${JSON.stringify(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${field}: array/object type`;
  const ak = Object.keys(a), bk = Object.keys(b);
  if (ak.length !== bk.length || ak.some((key) => !Object.hasOwn(b, key))) return `${field}: keys/length`;
  for (const key of ak) {
    const path = Array.isArray(a) ? `${field}[${key}]` : field ? `${field}.${key}` : key;
    const found = difference(a[key], b[key], path);
    if (found) return found;
  }
  return null;
}
