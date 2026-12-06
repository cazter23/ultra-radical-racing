// Explicit opt-in only; never invoked by npm test.
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { withHarness, branch } from './flat-runner.mjs';

await withHarness(branch, async ({ FIXED_SCENARIOS, runScenario, traceHash }) => {
  const scenarios = {};
  for (const scenario of FIXED_SCENARIOS) {
    const hash = traceHash();
    runScenario(scenario, (snapshot) => hash.add(snapshot));
    scenarios[scenario.name] = hash.hex();
  }
  await writeFile(new URL('../test/flatGolden.json', import.meta.url), JSON.stringify({
    format: 'fnv1a32-normalized-float64-le-v1',
    baseline: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: branch, encoding: 'utf8' }).trim(),
    scenarios,
  }, null, 2) + '\n');
  console.log(`Recorded ${FIXED_SCENARIOS.length} fixed-input golden hashes (no AI races).`);
});
