/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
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
  // setup awaits Rapier's WASM init. Long seeded race simulations take 1-3 s alone but can pass 5 s
  // when every core runs one at once; the timeout is a hang guard, not a behaviour limit.
  test: { setupFiles: ['test/setup.ts'], testTimeout: 30_000, hookTimeout: 30_000 },
});
