/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { configDefaults } from 'vitest/config';

/** Long seeded multi-car race simulations: run by `npm run test:full`, not by `npm test`. */
const SLOW_TESTS = [
  'test/competitivePace.test.ts',
  'test/rubberBanding.test.ts',
  'test/shinkaiBay.test.ts',
  'test/shinkaiRoster.test.ts',
  'test/kuroganeRidge.test.ts',
  'test/minatoInterchange.test.ts',
  'test/arashiDam.test.ts',
  'test/yotsubaMetro.test.ts',
  'test/tatsumiWangan.test.ts',
  'test/sakuragiCanal.test.ts',
  'test/kazanSteelworks.test.ts',
];

/** Fast physics/simulation tests requiring Rapier WASM (`test/setup.ts`). */
const SIM_FAST_TESTS = [
  'test/ai.test.ts',
  'test/aiPlanning.test.ts',
  'test/aiRacing.test.ts',
  'test/aiTactics.test.ts',
  'test/arashiDamRoute.test.ts',
  'test/camera.test.ts',
  'test/carModels.test.ts',
  'test/carStats.test.ts',
  'test/dda.test.ts',
  'test/drivetrain.test.ts',
  'test/elevation.test.ts',
  'test/elevationPhysics.test.ts',
  'test/elevationPlumbing.test.ts',
  'test/events.test.ts',
  'test/f10SpeedLighting.test.ts',
  'test/flatParity.test.ts',
  'test/game.test.ts',
  'test/gameShell.test.ts',
  'test/ghost.test.ts',
  'test/ground.test.ts',
  'test/groundController.test.ts',
  'test/handling.test.ts',
  'test/junctions.test.ts',
  'test/kazanSteelworksRoute.test.ts',
  'test/kuroganeRidgeRoute.test.ts',
  'test/legalSplits.test.ts',
  'test/minatoInterchangeRoute.test.ts',
  'test/modeRuntime.test.ts',
  'test/multiplayerSim.test.ts',
  'test/netSession.test.ts',
  'test/nitro.test.ts',
  'test/physics.test.ts',
  'test/race.test.ts',
  'test/raceGaps.test.ts',
  'test/raceSetup.test.ts',
  'test/resetSpot.test.ts',
  'test/rivals.test.ts',
  'test/sakuragiCanalRoute.test.ts',
  'test/speedLines.test.ts',
  'test/tatsumiWanganRoute.test.ts',
  'test/testTrack.test.ts',
  'test/timeTrialSim.test.ts',
  'test/track.test.ts',
  'test/wallHitEscalation.test.ts',
  'test/yotsubaMetroRoute.test.ts',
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
      output: {
        codeSplitting: {
          groups: [
            { name: 'rapier', test: /rapier3d-compat/ },
            { name: 'lil-gui', test: /[/\\]lil-gui[/\\]/ },
          ],
        },
      },
    },
  },
  // Pure unit tests run without Rapier WASM or worker caps; sim projects keep simultaneous
  // WASM worlds bounded so long seeded race hooks do not time out on the reference PC.
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // `npm run test:unit` runs pure JS tests; `npm test` runs `unit` + `sim-fast`;
    // `npm run test:full` adds `slow`. See AGENTS.md lanes for when each is required.
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...SIM_FAST_TESTS, ...SLOW_TESTS],
          sequence: { groupOrder: 0 },
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'sim-fast',
          include: SIM_FAST_TESTS,
          setupFiles: ['test/setup.ts'],
          maxWorkers: 2,
          sequence: { groupOrder: 1 },
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'slow',
          include: SLOW_TESTS,
          setupFiles: ['test/setup.ts'],
          maxWorkers: 2,
          sequence: { groupOrder: 2 },
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
