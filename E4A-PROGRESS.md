# E4a Progress

## Completed
- **Checkpoint 1:** Multi-edge 3D route types in `src/track/route.ts`, authoring validator in `src/track/routeValidator.ts`, and `NetworkRoute` compiler & runtime in `src/track/NetworkRoute.ts`.
  - Plan segments (`line`, `arc`, `cubic`), vertical profiles (`grade`, parabolic `curve` with sag/crest radius), keyed profiles, jump flags, reverse traversals, shared seam vertices, barrier runs, 2D quad-clipping deck-clearance & headroom validator, and 3D spatial-grid projection.
  - Unit tests in `test/elevationRoute.test.ts` verifying compilation, reverse traversal, seam gap / vertical step / closure / barrier / ribbon mismatch / deck clearance / headroom rejection, and jump ranges.

## Next
- **Checkpoint 2:** Author `src/track/elevationTrackDef.ts` (0011 §8 figure-eight fixture) plus vertical profile, start line, grid fit, and AI curvature tests.
- **Checkpoint 3:** 3D projection with hints tests (0011 test 3 projection cases, stale hints both ways, halfway point y=4, timing/cost).
- **Checkpoint 4:** `src/track/routeGround.ts` ground triangle builder, 0011 test 2 (`GroundIndex` vs `proj.surfaceY` < 5 mm), docs updates (`ROADMAP.md`, `ARCHITECTURE.md`, `0011` amendment), full `npm run build`, `npm test`, and `scripts/parity.mjs` check; delete `E4A-PROGRESS.md` in final commit.

## Open decisions / notes
- 0011 §8 ramp: `7.7 m` level + `86.3 m` at `+7%` sums to `y = 8.001 m` (1.0 mm over `bridge` at `y = 8.000 m`). Exact lengths `54/7 ≈ 7.7143 m` and `604/7 ≈ 86.2857 m` round to `7.7` / `86.3` and close `y = 8.000000 m` with 0 mm error.
- 0011 §8 jump flag: `jump flag u ∈ [70, 100]` was written in `x`-coordinates alongside the `by x` profile (`60–80, 80–90, 90–94 crest, 94–179, 179–209`); in edge-local `u` (starting at `x = 60`), `x ∈ [70, 100]` corresponds to `u ∈ [10, 40]` covering the `R = 20` crest at `u ≈ [30.08, 34.09]`.
- Width transition between `street` (7 m) and `deck` (6 m) at `northLoop -> ramp` and `jump -> southLoop` will use keyed 40 m tapers on `northLoop` end and `southLoop` start so all seams share exact left/right ribbon vertices.
