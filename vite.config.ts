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
  test: { setupFiles: ['test/setup.ts'] }, // awaits Rapier's WASM init
});
