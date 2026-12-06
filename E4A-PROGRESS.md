# E4a Progress

## Completed
- **Checkpoint 1:** Multi-edge 3D route types (`src/track/route.ts`), authoring validator (`src/track/routeValidator.ts`), `NetworkRoute` compiler/runtime (`src/track/NetworkRoute.ts`), and validator/seam/clearance unit tests.
- **Checkpoint 2:** Authored 0011 §8 figure-eight fixture in `src/track/elevationTrackDef.ts` (`ELEVATION_TRACK`, `ELEVATION_START_S = 130`), plus vertical profile, grid-fit, and AI straight-curvature tests.
- **Checkpoint 3:** Refined 3D projection longitudinal ribbon bounds & local stale-hint cutoff in `src/track/NetworkRoute.ts`, and added 0011 test 3 deck-selection, stale-hint recovery (both ways + same-straight teleport), halfway-point `y = 4` -> `street`, airborne above bridge, underground `undefined`, and full-route hinted traversal tests (15/15 passing).

## Next
- **Checkpoint 4:**
  1. Add `src/track/routeGround.ts` (`buildRouteGroundMesh`) producing `{ vertices: Float32Array; indices: Uint32Array }` with shared seam vertices in `GroundIndex` format.
  2. Add 0011 test 2 (`GroundIndex` query vs `proj.surfaceY` < 5 mm every 0.5 m at lateral 0 and ±(width − 1.2)) + measure exact max error and projection cost per call.
  3. Update docs: `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, and short `Amended (E4a)` note in `docs/decisions/0011-elevation-and-ground-contact.md`.
  4. Run `npm run build`, `npm test`, and `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing` (verify 24/24 IDENTICAL, `test/flatGolden.json` unchanged).
  5. Delete `E4A-PROGRESS.md` and make the final Checkpoint 4 commit.
