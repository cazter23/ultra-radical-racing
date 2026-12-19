/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';

/** Long seeded multi-car race simulations: run by `npm run test:full`, not by `npm test`. */
const SLOW_TESTS = [
  'test/competitivePace.test.ts',
  'test/rubberBanding.test.ts',
  'test/shinkaiBay.test.ts',
  'test/kuroganeRidge.test.ts',
  'test/minatoInterchange.test.ts',
  'test/arashiDam.test.ts',
  'test/yotsubaMetro.test.ts',
  'test/tatsumiWangan.test.ts',
  'test/sakuragiCanal.test.ts',
  'test/kazanSteelworks.test.ts',
];

export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: {
    // Rapier's chunk is ~4.3 MB: its WASM is inlined as base64 by the -compat build (decision 0009).
    // The game chunk is three.js plus our code, well under 1 MB.
    chunkSizeWarningLimit: 4500,
    rolldownOptions: {
      // Rapier in its own chunk: preloaded in parallel, and cached across game-code changes.
      output: { codeSplitting: { groups: [{ name: 'rapier', test: /rapier3d-compat/ }] } },
    },
  },
  // Keep simultaneous WASM worlds bounded: unconstrained workers can time out the long
  // seeded race hooks on the reference PC. Behavioural thresholds/timeouts stay unchanged.
  test: {
    maxWorkers: 2,
    setupFiles: ['test/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // `npm test` runs the fast project only; `npm run test:full` adds the long seeded race
    // simulations (about 105 of the suite's 137 s). See AGENTS.md lanes for when each is required.
    projects: [
      { extends: true, test: { name: 'fast', include: ['test/**/*.test.ts'], exclude: [...configDefaults.exclude, ...SLOW_TESTS] } },
      { extends: true, test: { name: 'slow', include: SLOW_TESTS } },
    ],
  },
});
