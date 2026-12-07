# T5 report: civilian traffic on 3D NetworkRoutes

Decision [0012](../../decisions/0012-traffic-and-crashes.md) §7 and the §8 T5 row, with the T5 amendments recorded there.
Reference PC: i7-12700, Windows 11, Node v24.19.0. Browser scenes: headless Chrome on the RTX 3060 (`browser-check.json` records the renderer string); the integrated GPU was not checked.

## How civilians drive a network route

- **Route-wide lanes.** On a `NetworkRoute` a civilian tracks route distance `s` along the race traversal, the coordinate racers use, through a `NetworkLaneMap` lane chain (`src/traffic/networkLanes.ts`). The chain carries the lane id over plain seams and through each junction's non-off-route connector, so civilians follow the race route across every edge and drive straight through J1/J2 on `j1Thru`/`j2Thru`. They never enter `shortcutBranch` or the blocked east arm.
- **Own level.** IDM leaders, lane occupancy and spawn overlap ignore anything more than 2.5 m (`NITRO.carNearMissMaxDy`) above or below the lane's road. Near-miss and AI obstacles already did. Spawns carry the occurrence hint and a support probe; reacquisition keeps the last valid hint.
- **Grades and jumps.** Every civilian runs the support probe; the launch probe runs only in launch zones (flagged jumps and launch-capable crests, ±12 m). Civilians cap their speed over every crest at `√(0.9·a_L/κ)` (20.8 m/s at the R=20 crest), so they cross the jump grounded and in lane. A civilian carried over faster flies and lands in lane. Wrecks use the ground controller for vertical motion, so a wreck pushed off the crest lands once with no ground-caused wall hit.
- **Spawning.** Never on a flagged jump, 30 m before it, 120 m after it, or on authored `noTrafficSpawn`.

## Races (`races.json`, `node scripts/traffic-t5.mjs --races`)

Two laps, six AI entrants (player on autopilot), default density, 240 s limit.

| Track | Seed | Race time (s) | Classified | Stuck resets | Crash episodes | Wrecks | Finish spread (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| elevation | 1234 | 191.5 | 6/6 | 0 | 14 | 14 | 91.4 |
| elevation | 42 | 153.4 | 6/6 | 0 | 8 | 7 | 8.1 |
| elevation | 991122 | 128.0 | 6/6 | 0 | 10 | 10 | 21.5 |
| junction | 1234 | 62.8 | 6/6 | 0 | 3 | 3 | 14.9 |
| junction | 42 | 67.0 | 6/6 | 0 | 5 | 5 | 20.6 |
| junction | 991122 | 84.1 | 6/6 | 0 | 5 | 4 | 38.5 |
| legacy (flat) | 1234 / 42 / 991122 | 113.1–113.4 | 6/6 | 0 | 5–9 | 5–9 | 7.1–9.3 |
| test (flat) | 1234 / 42 / 991122 | 68.6–72.5 | 6/6 | 0 | 3–11 | 3–10 | 5.5–10.4 |
| two-way (flat) | 1234 / 42 / 991122 | 115.4–128.0 | 6/6 | 0 | 17–31 | 17–23 | 5.6–48.2 |

Elevation crash episodes come from rivals passing civilians in its six R=50 corners, plus one jump landing; none come from the ramp, seams, the bridge crossing or ground contact. Elevation seed 1234's 91 s spread is one rival trailing civilians across the 12 m deck: its lanes at ±3 m leave no room for the AI's 3.5 m side clearance between two civilians. Extra elevation seeds (7, 99, 2024, 31337, 555) all classify six cars, but seed 7 takes 62 stuck resets and 2024 one (AI pass-lane choice beside a barrier-pinned wreck and a stopped civilian; see the 0012 amendment).

## Cost (`timings.json`, `node scripts/traffic-t5.mjs --cost`)

All seven fixed-step systems, 20 civilians, 2,400 warm-up + 5,000 timed steps per world, off/on/on/off, fresh process per cell. Two full runs:

| Cell | Total p95 (ms) | Added p95 (ms) | §6 gate (≤1.0 / ≤+0.5) |
|---|---:|---:|---|
| elevation steady (20 round the loop, probes live) | 0.68–0.69 | +0.44–0.47 | pass |
| elevation stream (default density, ~15) | 0.40–0.53 | +0.21–0.30 | pass |
| junction stream | 0.34–0.55 | +0.19–0.33 | pass |
| elevation pile-up | 0.80–0.97 | **+0.64–0.71** | total pass, added **fail** |
| legacy steady / pile-up / stream | 0.35–0.46 | +0.24–0.34 | pass |

The elevation pile-up is a real 26-car crash every restage, because the AI cannot avoid the staged cluster on two lanes. The same staging on the flat two-lane `test` route (unchanged main code) measured +0.46 and +0.95 ms back to back, so this cell is noise-dominated and the excess is not specific to decks. Early runs overlapped another agent's software-rendered browser check (CPU at 80 %) and were discarded.

## Browser check (`browser-check.json`, `node scripts/traffic-t5-browser.mjs`)

Muted (`?mute`, audio flag verified, no key or pointer events), stepped by hand with the step and frame systems.

- `ramp.png`: player at the foot of the 7 % ramp; four car-sized civilians climb it in both lanes, tail-lights toward the camera, sitting on the road.
- `bridge-crossing.png`: street-level view north; two street civilians, one per lane, drive under the y = 8 bridge. Bridge traffic is hidden by the parapet from this height. C1a-5's gantry beam crops the top of the frame (city art).
- `bridge-crossing-high.png`: the same moment from 14 m up: a civilian on the bridge deck above street civilians, partly behind the sign gantry; 0 contacts across levels. A large beige diagonal slab on the right looks like an odd C1a-5 prop placement (not traffic).
- `jump.png`: civilians going over the jump crest in lane; one sent over at 32 m/s flew, and all three landed with lateral exactly ±3 m, grounded.
- Leak check (after rebasing onto C1a-5): 20 `window.urr.newRace({ trackId, traffic: { enabled } })` races mixing elevation, legacy, junction, two-way and test, once with traffic off and once on. Each pass is flat: the only change is a one-time +1 texture / +1 program on the first junction load, present with traffic off too (a lazily built city-art cache). Traffic adds a constant +2 geometries / +1 program (its two instanced meshes); elevation reads 128 / 33 / 37 every race with traffic on.

## Test cost

`test/trafficDecks.test.ts` takes 22.0 s on its own on a quiet machine: 15.6 s is the six required seeded two-lap races and 2.0 s the required 30 s restart comparison; the spawn test was trimmed from 70 to 45 simulated seconds. Whole-suite wall time swung 40–78 s run to run on both main and this branch (two workers, shared machine), so a single before/after pair is not meaningful.

## Not verified

Hand-driven feel on decks, iGPU frame time, and a quiet pinned-runner pile-up timing.
