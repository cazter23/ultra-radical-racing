import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1000 }, // three.js is most of the bundle
});
