# E3 checkpoint 3 complete

Worktree branch `phase3/e3-lift-y` starts at `6a908c1`. The comparison used the main checkout at `C:\Users\User\Projects\ultra-radical-racing`, at `78a176b` with S1. The harness passes the route start to S1's grid function. The checkpoint branch's two-argument function ignores that extra argument.

Checkpoint 1 unlocked body Y, retained locked rotations and zero gravity, wrote the grounded plane velocity and ride-height correction after handling, and read the actual body Y back after Rapier. Both parity checks require positive zero for Y and vertical velocity.

## Failed gate

Run `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing`. The branch dump stops at **legacy/scrape, step 1 (1-based), car 0, field y**. Expected +0, observed -1.4884347088184313e-9. At that step vy is +0, grounded is true and airborne is false. The eight preceding scenario dumps match main byte for byte. The script exits before the IDENTICAL summary or AI comparisons.

Run `npm exec -- vitest run test/flatParity.test.ts` for the fixed inputs. 20 passed and five failed on flat Y in 1.02 s. The other first failures are legacy/wall-15 step 54, legacy/wall-45 step 22, legacy/wall-90 step 121 and test/wall-45 step 49. The committed goldens have not been regenerated.

## Ground-cost baseline

Before edits, `node scripts/ground-cost.mjs` measured the following times in microseconds for six cars (probes off to on).

| Route | p50 | p95 |
| --- | --- | --- |
| Legacy | 23.4 to 24.4 | 40.2 to 38.9 |
| Test | 55.5 to 59.1 | 108.1 to 130.1 |

## Resume

Fallback authorized and verified. The body locks Y only while grounded at the exact height of a level support. The flat golden suite passed (25/25); parity against main: IDENTICAL: 24 scenarios, both routes, including both 90 s AI races. Checkpoint 1 is complete in cbd4c3b.

## Checkpoint 2

Implemented the wall-top normal filter, 3D pair impulse normalization for nonzero ny, and airborne-only vertical bump response. The parity gate matched all 22 fixed inputs and the legacy 90 s AI race. The last scenario failed:

    test/race-90s-seed-1234: first difference at step 1470 (1-based), cars[3].vz: base=7.345234962909282, branch=7.345234962909283

Cars 3 and 5 exchanged impulse 0.18436433374881744. Rapier reported contact normal (0.976844310760498, -8.940696716308594e-8, 0.21395209431648254) for the flat pair. Its nonzero Y selects 3D normalization even with Y locked. This changes the horizontal velocity by one ULP. Both flat elevation and all preceding steps passed.

Approved fallback applied. PhysicsWorld returns raw weighted sums. stepCars selects 2D only for two Y-locked cars. Both regression cases pass. Against 06dfe50: IDENTICAL: 24 scenarios, both routes, including both 90 s AI races. Both deviations are in 0011. Checkpoint 3 implements the controller, configuration, sliders and open-ground fixtures. E1/E2 tests for the old inert Y and observe-only probe behavior now assert the live behavior.

At held 40 m/s, the sharp two-plane join launches 1.67 m before the peak for 114 steps. At 15 m/s it launches 0.50 m before the peak for 40 steps. The abrupt join exceeds the specified ballistic launch threshold even at the lower speed. On the radius-20 m crest from 0011, 15 m/s stays grounded and 40 m/s launches 0.67 m before the arc for 111 steps. The 20 m drop checks positive-side touchdown, preserving the exact f64 impact before the clamp.

Latest valid parity: IDENTICAL: 24 scenarios, both routes, including both 90 s AI races, against the director-specified main 06dfe50. The adjacent checkout is now render/day-look at 308249b, which includes A10 AI and is no longer this task's reference. Comparing that checkout first differs on legacy/race-90s-seed-1234 at step 3500, cars[2].heading, 3.9697791283912696 versus 3.969779111103956. Reproduce the correct baseline inside this checkout with git archive of 06dfe50 src extracted under node_modules/.cache/e3-main-06dfe50, then node scripts/parity.mjs --base node_modules/.cache/e3-main-06dfe50. Next: checkpoint 4, complete cost measurement, muted visual checks, docs and final validation.
