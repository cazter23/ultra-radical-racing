# E3 checkpoint 2 — blocked on flat contact parity

Worktree branch `phase3/e3-lift-y` starts at `6a908c1`. The comparison used the main checkout at `C:\Users\User\Projects\ultra-radical-racing`, at `78a176b` with S1. The harness passes the route start to S1's grid function. The checkpoint branch's two-argument function ignores that extra argument.

Checkpoint 1 unlocked body Y, retained locked rotations and zero gravity, wrote the grounded plane velocity and ride-height correction after handling, and read the actual body Y back after Rapier. Both parity checks require positive zero for Y and vertical velocity.

## Failed gate

Run `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing`. The branch dump stops at **legacy/scrape, step 1 (1-based), car 0, field y**. Expected +0, observed -1.4884347088184313e-9. At that step vy is +0, grounded is true and airborne is false. The eight preceding scenario dumps match main byte for byte. The script exits before the IDENTICAL summary or AI comparisons.

Run `npm exec -- vitest run test/flatParity.test.ts` for the fixed inputs. 20 passed and five failed on flat Y in 1.02 s. The other first failures are legacy/wall-15 step 54, legacy/wall-45 step 22, legacy/wall-90 step 121 and test/wall-45 step 49. The committed goldens have not been regenerated.

## Ground-cost baseline

Before edits, `node scripts/ground-cost.mjs` measured the following times in microseconds for six cars (probes off ? on).

| Route | p50 | p95 |
| --- | --- | --- |
| Legacy | 23.4 ? 24.4 | 40.2 ? 38.9 |
| Test | 55.5 ? 59.1 | 108.1 ? 130.1 |

## Resume

Fallback authorized and verified. The body locks Y only while grounded at the exact height of a level support. The flat golden suite passed (25/25); parity against main: IDENTICAL: 24 scenarios, both routes, including both 90 s AI races. Checkpoint 1 is complete in cbd4c3b.

## Checkpoint 2

Implemented the wall-top normal filter, 3D pair impulse normalization for nonzero ny, and airborne-only vertical bump response. The parity gate matched all 22 fixed inputs and the legacy 90 s AI race. The last scenario failed:

    test/race-90s-seed-1234: first difference at step 1470 (1-based), cars[3].vz: base=7.345234962909282, branch=7.345234962909283

Cars 3 and 5 exchanged impulse 0.18436433374881744. Rapier reported contact normal (0.976844310760498, -8.940696716308594e-8, 0.21395209431648254) for the flat pair. Its nonzero Y selects 3D normalization even with Y locked. This changes the horizontal velocity by one ULP. Both flat elevation and all preceding steps passed.

Stop here under the exact-parity rule. The next decision is whether a pair of cars both locked to the same level plane should use the legacy 2D impulse calculation regardless of the raw manifold ny. That would use the actual constraint state rather than a numerical tolerance and retain 3D impulses for free bodies. If authorized, rerun checkpoint 2 parity before checkpoint 3. Checkpoints 3 and 4, full build, suite, post-change cost and muted browser checks remain pending.
