# E3 checkpoint 1 ? blocked on exact flat parity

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

The requested stop condition applies. Await a decision on 0011 risk 1's fallback (lock Y on exactly level support while grounded, unlock otherwise). If authorized, prove checkpoint 1 parity before proceeding to contacts, the full controller, tests, cost, muted browser checks and docs. The full build and suite have not been run at this stop.
