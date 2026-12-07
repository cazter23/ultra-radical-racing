# Traffic T4 acceptance — 2026-12-06

T4 adds the registered `two-way` flat fixture, reverse-lane civilians, direction-aware spawn/leader queries, closing-speed AI/autopilot avoidance and participant-only head-on CCD. Traffic remains off by default. No handling values, nitro values, existing track definitions, flat goldens, render code, input code or elevation paths changed. No dependencies were added.

## Build, tests and parity

- `npm run build`: passed.
- `npm test`: **386/386 tests**, 36 files, passed. `vite.config.ts` now defaults to two workers. The first unconstrained parallel run timed out in an existing AI race hook and an existing T3 race test; two workers avoid CPU contention without changing any test threshold.
- Final `npx vitest run test/trafficOncoming.test.ts --maxWorkers=1 --reporter=verbose`: **23/23 passed**, including the final metric definitions.
- `node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing-base`: **24/24 IDENTICAL**, including both 90 s AI races. `test/flatGolden.json` is unchanged.
- Existing handling/nitro-speed wall tests and T1–T3 heap checks pass. A new two-way retained-heap check passes (<256 KiB growth over 4,000 full ticks after warm-up); lane arrays/records retain their identities across 2,000 wide/narrow samples.

## CCD and crash response

**165/165 head-on sweep cases pass**: 33 starting phases from 0 through one full 1.575 m relative tick, at each lateral offset 0, 0.5, 1.1, 1.8 and 2.15 m. Both cars start at exactly 94.5 m/s in opposite directions; each case checks 12 solver ticks. Centred contact occurs before centres exchange sides. Offset capsules do not pass through each other (capsule segment clearance remains at least 2.17 m, allowing 3 cm solver tolerance against the 2.2 m diameter). Both bodies stay at Y=0.

The isolated centred 70 vs −20 m/s collision leaves the racer at **11.500 m/s**, a **58.500 m/s** loss, with a civilian wreck and negligible racer yaw. The muted browser scene independently records 11.5 m/s and zero vertical movement for both cars. There is no additional speed penalty, launch or reset/teleport in these checks. T2 wreck damping, sleep and yaw-kick values are unchanged.

CCD is configured after bodies exist at setup/reset: `max(2, 2 * maxParticipant(stats.maxSpeed * stats.speedMult) / 120 + 0.4)` metres. Default cars use 2 m; the faster G2 placeholder uses 2.2 m. One-way and traffic-off bodies retain exactly 1 m. This is not a universal CCD increase.

## Reverse driving, avoidance and determinism

Tests cover decreasing canonical u, opposing headings, seam wrap, 20 seconds of reverse driving without lane crossing, reverse IDM leaders, same-lane braking spawn guards and geometry-based visibility. Both rivals and reference autopilot wait for blocked opposing traffic and then pass; both return before an oncoming meeting. Separate tests start at 94.5 + 94.5 m/s with 330 m separation.

A no-reroll restart is compared to a separately constructed fresh two-way world on every one of 3,600 ticks (30 s): civilian slots/generations/wreck state, poses, velocities, nitro, CCD, per-slot RNG streams, contacts, race progress, standings and emitted hits/near-misses/laps match exactly.

The fixture is approximately 1.903 km, with a 700 m straight and 80 m bends. The wide stretch has two authored lanes each way; one lane each way continues through the narrow street. Civilians use those two persistent lanes and never change lanes. Ending outer lanes are available to racers, but not populated by civilians; this retains 0012 §2 rather than adding a merge policy. At the unchanged 65 lane-metres/car rule the default target is 15, with average population shown below.

## Seeded two-lap races

RaceSetup master seeds derive independent AI/traffic streams. All six entrants are AI-controlled, including the player autopilot; all five rivals finish in every run, with **zero stuck resets**. End time includes countdown. Crash episodes count a ≥2 m/s vehicle impulse once per touching episode; hit events also include repeated positive solver impulses within an episode. Wreck counts include both wall and vehicle crashes and newly recycled generations.

| Route | Seed | End (s) | Crash episodes | Positive hit events | New wrecks | Avg active | Resets |
|---|---:|---:|---:|---:|---:|---:|---:|
| two-way | 1234 | 129.05 | 20 | 45 | 20 | 14.72 | 0 |
| two-way | 42 | 132.87 | 27 | 175 | 21 | 14.73 | 0 |
| two-way | 991122 | 115.42 | 17 | 31 | 17 | 14.62 | 0 |
| legacy | 1234 | 113.26 | 6 | 39 | 5 | 19.72 | 0 |
| legacy | 42 | 113.37 | 9 | 11 | 9 | 19.87 | 0 |
| legacy | 991122 | 113.17 | 5 | 10 | 5 | 19.73 | 0 |

The oncoming fixture is substantially more crash-prone than legacy. Seed 42 has a **63.60 s finish spread** and a **60.39 s player-to-leader gap**. The player-centred window remains the accepted design; this result needs hand-driven and longer-race evaluation before claiming it is balanced. A possible follow-up is a thin population around distant rivals, as already suggested in 0012 §4, requiring a separate population-budget decision rather than rubber-banding.

## Near-miss fill

Gross traffic-earned tank fractions are summed through the player’s two racing laps, including rewards that a full tank would discard. Contributions keep the existing speed eligibility, distance, touch exclusion and pairwise rate. Rival-only near-miss contributions and wall/drift fills are excluded. “Oncoming” identifies the authored reverse lane, including any wrecks originating there.

| Seed | Two-way total fill/lap | Reverse-lane fill/lap | Two-way same-direction fill/lap | Legacy one-way fill/lap | Player car-near-miss events/lap (two-way / legacy) |
|---:|---:|---:|---:|---:|---:|
| 1234 | 0.8000 | 0.0833 | 0.7167 | 1.6167 | 14.0 / 29.0 |
| 42 | 0.7917 | 0.0250 | 0.7667 | 2.1146 | 15.0 / 36.5 |
| 991122 | 1.1104 | 0.1313 | 0.9792 | 1.8125 | 16.5 / 26.5 |

Higher relative speed makes a pass eligible; it does **not** multiply the per-tick fill. At 70 vs 20 m/s with 2.5 m lateral clearance, the isolated same-direction pass earns **0.07083 tank**, versus **0.04167** oncoming: the oncoming car spends fewer ticks inside the near-miss radius. There is no NITRO retune. Cross-route per-lap numbers also reflect different track length, traffic population, AI lines and crash exposure, so they do not isolate direction alone.

## Fixed-step timing

i7-12700, Windows 10.0.26300, Node v24.19.0, pinned Rapier 0.21.0. **All seven fixed-step systems** are timed. Each route/population/mode gets a fresh Node process, four worlds in off/on/on/off order, 2,400 warm-up ticks and 5,000 measured ticks per world (10,000 pooled samples per on/off cell, nearest-rank percentiles). Run timings alone, outside Vitest/browser checks.

Steady fixtures retain a full-loop population of exactly 20/40/80, including wrecks. Pile-ups restage the same compact queue every 240 ticks outside the timed region; all 20/40/80 civilians remain active/awake. Stream fixtures retain the production 350/150 m window, 65 m/car density and cap 20, so the spawner/recycler runs normally. Sleeping civilians stay in the full-population count; raw JSON records active/awake averages.

| Route | Civilians | Steady p50 / p95 (ms) | Pile-up p50 / p95 (ms) |
|---|---:|---:|---:|
| legacy | 20 | 0.143 / 0.421 | 0.132 / 0.338 |
| legacy | 40 | 0.531 / 1.104 | 0.536 / 1.055 |
| legacy | 80 | 1.089 / 3.490 | 1.204 / 3.481 |
| two-way | 20 | 0.178 / 0.578 | 0.169 / 0.555 |
| two-way | 40 | 0.562 / 1.201 | 0.625 / 1.382 |
| two-way | 80 | 1.147 / 3.792 | 1.306 / 7.906 |

**20-civilian gates: all pass**, with the original ≤1.0 ms total and ≤0.5 ms added p95 ceilings. The 40/80 rows are stress measurements, not permission to raise the cap.

| Mode | Route | Off p95 (ms) | On p95 (ms) | Added p95 (ms) | Avg active / awake |
|---|---|---:|---:|---:|---:|
| steady | legacy | 0.140 | 0.421 | 0.281 | 20.00 / 18.40 |
| steady | two-way | 0.155 | 0.578 | 0.423 | 20.00 / 16.36 |
| pileup | legacy | 0.136 | 0.338 | 0.202 | 20.00 / 20.00 |
| pileup | two-way | 0.152 | 0.555 | 0.403 | 20.00 / 20.00 |
| stream | legacy | 0.136 | 0.414 | 0.278 | 19.88 / 19.86 |
| stream | two-way | 0.140 | 0.368 | 0.227 | 14.64 / 14.64 |

An earlier single-process run failed the two-way added-cost gate (0.893 ms total, +0.625 ms). Profiling identified driving/profile sampling/bend queries as JS hot spots. `FlatRoute` now reuses lane arrays and records across profile changes, caches the active layout, and avoids per-query callback/array creation. Bend scans hoist invariant edge/traversal lookup. Two-way AI primes its section outputs at setup/reset. Sampling arithmetic, population density and handling are preserved. The runner also isolates cells to prevent prior 80-car stress worlds from contaminating later 20-car cells. See `profile.json` for final per-system samples; that instrumented profile is diagnostic, not the gate measurement.

## Muted browser evidence

Headless local Chromium opened `?track=two-way&traffic&autopilot&mute&seed=1234`. Audio was confirmed muted; no keyboard or pointer events were sent. No runtime exceptions were observed. These are deliberately staged, reproducible scenes, stepped through the real physics/driver systems with recycling held during capture, rather than claims of naturally occurring screenshots. Camera framing is set at the staged pose to avoid interpolating a 180° staging teleport.

- [Wide-section oncoming traffic](wide-oncoming.png): reverse cars face the player with headlights, while a forward car shows tail lights.
- [Rival passing across the centreline](rival-opposing-pass.png): real rival driver reached lateral −0.209 m alongside the slow civilian after 175 ticks.
- [Head-on wreck](head-on-wreck.png): dark civilian wreck after the centred impact, with 11.5 m/s racer exit speed and both Y values zero.

Renderer: **ANGLE / NVIDIA GeForce RTX 3060 / D3D11**. No integrated-GPU frame-time gate was measured. Hand-driven oncoming feel, perceived fairness, yaw-kick readability during human countersteer, and long-race traffic asymmetry remain unchecked.

## Reproduce and shared files

```sh
npm run build
npm test
node scripts/parity.mjs --base C:\Users\User\Projects\ultra-radical-racing-base
node scripts/traffic-t4.mjs --races
node scripts/traffic-t4.mjs --cost
node scripts/traffic-t4.mjs --profile
node scripts/traffic-t4-browser.mjs
```

The browser script uses installed Chrome and native CDP/WebSocket without adding dependencies. It starts its own Vite server on 5174 and Chromium debugging on 9324; screenshot and JSON paths are under this directory. Cost cases write scratch results under ignored `node_modules/.cache`.

Shared-file edits: `tracks/registry.ts` registers the fixture; `track/FlatRoute.ts` reuses profile buffers; `ai/aiConfig.ts` adds only the opposing return horizon and `debug/devTools.ts` its slider; `car/carBody.ts` changes only its CCD comment; `vite.config.ts` limits test workers to two without changing timeouts. `Game.ts`, `main.ts`, `src/render/`, `src/input/`, existing track definitions and elevation files are untouched. The existing physical-lane occupancy implementation already handled querier direction, so no pool format change was needed. `docs/EXTENSIBILITY.md` is unchanged because no extension rule changed.
