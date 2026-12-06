# E4a Progress

## Completed
- **Checkpoint 1:** Multi-edge 3D route types (`src/track/route.ts`), authoring validator (`src/track/routeValidator.ts`), `NetworkRoute` compiler/runtime (`src/track/NetworkRoute.ts`), and validator/seam/clearance unit tests.
- **Checkpoint 2:** Authored 0011 §8 figure-eight fixture in `src/track/elevationTrackDef.ts` (`ELEVATION_TRACK`, `ELEVATION_START_S = 130`), plus vertical profile (ramp +7%, sag R=300, crest R=500, jump crest top 10.10 m R=20, drop -10%, drop sag R=300, jump flag), grid-fit, and AI straight-curvature tests in `test/elevationRoute.test.ts` (10 tests passing).

## Next
- **Checkpoint 3:** 3D projection with hints tests (0011 test 3 projection cases: under bridge -> street y=0, on bridge -> bridge y=8, stale-hint recovery in both directions in one call, halfway y=4 -> street, full-route signed round-trip, allocation-free reuse, and projection cost measurement).
- **Checkpoint 4:** `src/track/routeGround.ts` ground triangle builder, 0011 test 2 (`GroundIndex` vs `proj.surfaceY` < 5 mm every 0.5 m at lateral 0 and ±(width - 1.2)), docs updates (`ROADMAP.md`, `ARCHITECTURE.md`, `0011` amendment), full `npm run build`, `npm test`, and `scripts/parity.mjs` check; delete `E4A-PROGRESS.md` in final commit.

## Deviations from 0011 §8 (to note in 0011 amendment & final report)
1. `edges.ramp` lengths: `54/7 ≈ 7.7143 m` level and `604/7 ≈ 86.2857 m` at `+7%` (rounds to 0011's `7.7 m` and `86.3 m`) so the ramp ends at exact `y = 8.000 m` (0 mm seam error instead of +1.0 mm).
2. `edges.jump` jump flag: `u ∈ [10, 40]` (i.e. `x ∈ [70, 100]` since the edge starts at `x = 60`), covering the `R = 20` crest at `u ≈ [30.08, 34.09]` instead of `u ∈ [70, 100]` (`x ∈ [130, 160]` on the straight drop).
3. `northLoop` end / `southLoop` start: 40 m keyed width tapers between `street` (7 m, ±7.4 barriers) and `deck` (6 m, ±6.4 barriers) so all seams share exact left/right ribbon vertices with continuous barriers.
