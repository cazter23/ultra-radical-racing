// T5 review gate: traffic-ON fixed-input traces on the flat routes (legacy, test, two-way) must match
// main tick for tick. Runs this branch's test/trafficTrace.ts against each checkout's src.
// Usage: node scripts/traffic-parity.mjs --base <main checkout>
import { createServer } from 'vite';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { branch } from './flat-runner.mjs';

const args = process.argv.slice(2);
const base = args.includes('--base') ? resolve(args[args.indexOf('--base') + 1]) : null;
if (!base) {
  console.error('Usage: node scripts/traffic-parity.mjs --base <main checkout>');
  process.exit(2);
}
if (base === resolve(branch)) throw new Error('Base must be a separate main checkout');

async function traces(checkout) {
  const source = resolve(checkout, 'src').replaceAll('\\', '/');
  const server = await createServer({
    root: branch, configFile: false, logLevel: 'error',
    server: { middlewareMode: true, watch: null, hmr: false },
    resolve: { alias: [{ find: /^\.\.\/src\//, replacement: `${source}/` }] },
  });
  try {
    const mod = await server.ssrLoadModule('/test/trafficTrace.ts');
    await mod.initPhysics();
    const out = new Map();
    for (const scenario of mod.TRAFFIC_TRACE_SCENARIOS) {
      const lines = [];
      mod.runTrafficTrace(scenario, (line) => lines.push(createHash('sha1').update(line).digest('hex') + ' ' + line.slice(0, 160)));
      out.set(scenario.name, lines);
    }
    return out;
  } finally { await server.close(); }
}

const a = await traces(base);
const b = await traces(branch);
let failed = 0;
for (const [name, linesA] of a) {
  const linesB = b.get(name);
  let mismatch = -1;
  for (let i = 0; i < Math.max(linesA.length, linesB.length); i++) {
    if (linesA[i]?.slice(0, 40) !== linesB[i]?.slice(0, 40)) { mismatch = i; break; }
  }
  if (mismatch < 0) console.log(`IDENTICAL ${name} (${linesA.length} steps)`);
  else {
    failed++;
    console.log(`DIFFERENT ${name} at step ${mismatch + 1}\n  base:   ${linesA[mismatch]}\n  branch: ${linesB[mismatch]}`);
  }
}
console.log(failed ? `${failed} traffic-on scenarios differ` : `IDENTICAL: ${a.size} traffic-on flat scenarios match main tick for tick.`);
process.exitCode = failed ? 1 : 0;
