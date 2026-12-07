# Extensibility plan: tracks, cars, modes and progression

**Status:** in progress, 2026-12-06. **G1** (track registry + `RaceSetup`), **G2** (per-car stats, [decision 0013](decisions/0013-per-car-stats.md)) and **G3** (`Game.dispose()` + 20-race leak check) are done. Each step that changes a hard-to-reverse format (car stats, save data, ghost data, UI technology) gets its own decision note when it starts.

The game will grow past one race on one car: more tracks, unlockable cars with their own looks and stats, time trials, challenges, and a menu with saved progress. This plan describes the layer that makes that cheap. It also lists the rules new work should follow now, so the gaps don't widen while the city track and traffic are being built.

## 1. Where the code stands

**Already scales well**

| Area | Why |
|---|---|
| Tracks as data | A route is a definition file (`track/testTrackDef.ts`, `track/elevationTrackDef.ts`) compiled by `FlatRoute` or `NetworkRoute`. Physics, AI, race, traffic, camera and city code work on any route. The validator catches authoring mistakes. |
| Systems and events | Behaviour is a list of systems ([0005](decisions/0005-systems-and-events.md)). Gameplay moments are events on the bus: `lapComplete`, `carFinished`, `raceFinish`, `nearMiss`, `wallHit`, `carHit`, `landing`, `driftStart/End`, `nitroStart/End`. A mode or a challenge is new systems listening to events, not edits to physics. |
| Determinism | Fixed 120 Hz step, seeded RNGs for AI and traffic, and a parity gate that proves runs repeat bit for bit. Time trials, ghosts and replays get this for free. |
| Tuning | Every tunable lives in a per-area config object with live sliders. Per-car or per-track tuning has a natural home. |

**The gaps**

| Gap | Today |
|---|---|
| Per-car stats | **G2 done:** Node-safe `car/cars.ts` registry and independent mutable `CarPhysics.stats` for entrants/civilians; default values and parity preserved. Two temporary test cars exercise the split. Shared world/refill rules remain global (0013). |
| Track selection | Hard-coded `if`s on `?track=` in `main.ts` and `Game.ts`. Look settings (`RENDER`), lap count (`RACE.laps`) and traffic (`TRAFFIC.enabled`) are global, set by URL flags. |
| Race setup | `Game`'s constructor builds a fixed field: one player plus `AI.count` rivals, colours from `CAR_COLORS`, skills from `game/grid.ts`. URL flags are the only input. |
| Game lifecycle | `Game` is built once per page load. It attaches window listeners, owns the loop and the Rapier world, and has no `dispose()`. A menu needs to start and end races without reloading the page. |
| Car looks | One procedural model, `buildCarMesh(hex)`, recoloured per car. |
| Meta layer | No menus, no profile, no saves (nothing uses `localStorage`), no unlocks, no modes besides the race. |

## 2. Target design

Five pieces. The first three refactor what exists; the last two are new. Everything in the **simulation** (fixed-step systems, `CarPhysics`, AI, traffic) stays Node-safe and deterministic. Everything in the **meta layer** (profile, menus, unlocks) lives outside the fixed step and never changes how a race simulates.

### 2.1 Content registries

Data files plus small lookup tables, one per kind of content:

```ts
// tracks/registry.ts (Node-safe)
interface TrackDef {
  id: string;                 // 'legacy', 'test', 'elevation', 'c1-downtown', ...
  name: string;
  build(): DrivingRoute;      // FlatRoute / NetworkRoute / LegacyLoop factory
  defaultLaps: number;
  look?: Partial<LookPreset>; // per-track lighting/fog/city overrides
  traffic?: { allowed: boolean; densityMul?: number };
  tags?: string[];            // 'city', 'test-fixture', ...
}

// car/cars.ts (Node-safe; implemented in G2)
interface CarDef {
  id: string;
  name: string;
  stats: CarStats;            // see 2.2
  model: string;              // model id, see 2.3
  paints: number[];           // allowed colours
}
```

Unlock rules don't live in these files (see 2.5). Test fixtures (`test`, `elevation`) stay registered but tagged so menus can hide them.

### 2.2 Per-car stats

Split today's `CAR` in two:

- **`CarStats`**: top speed, acceleration, brake/reverse/drag, steering rates/responses, grip, drift/handbrake/slip/scrub values, wall bounce/scrub, body roll, nitro drain/boost/extra acceleration and starting meter.
- **Shared rules**: `CAR` retains gravity, crest stick, coyote time, landing threshold, grade factor, air yaw and air pitch follow. `NITRO` retains refill rates/eligibility, distances and vertical limit. Capacity remains normalized 0-1; collider dimensions stay shared. See [0013](decisions/0013-per-car-stats.md) for the full split.

`CarPhysics` copies a stats template once at construction; handling, collision and nitro read `c.stats.x`, while ground retains shared world rules. `AIDriver` reads its own car's stats. Traffic civilians get a `civilian` `CarDef`. The current `CAR` values become the default car's stats object, so the first refactor is **bit-identical**: parity 24/24, goldens unchanged. The tuning panel edits only the player instance's stats, preserving the "read at point of use" rule. Camera, cosmetic gearboxes and audio use the player speed reference; `?car=<id>` selects the player definition.

`test/handling.test.ts` and [TUNING.md](TUNING.md) become per-car: each shipped car gets its own targets, run by the same tests. The two test cars have their own simple directional and sanity targets. Class balancing waits for a roster decision.

### 2.3 Car models and paint

A model registry replaces the single `buildCarMesh(hex)`: `buildCarModel(modelId, paint)`. The first step keeps the current procedural model as `'arcade-coupe'`, then adds more procedural variants (body shape, spoiler, lights) on the same pattern. Imported models (glTF) would be a new asset pipeline, so they need a decision note covering format, licence, size and draw-call budget first. The capsule collider stays one size for every car ([0009](decisions/0009-rapier-car-bodies.md)) unless a later note changes it.

### 2.4 Race setup, modes and ghosts

**One input to a race.** A `RaceSetup` object replaces the URL flags as the thing `Game` is built from:

```ts
interface RaceSetup {
  trackId: string;
  mode: 'race' | 'timeTrial' | 'challenge';
  laps: number;
  entrants: { carId: string; paint: number; driver: 'player' | { ai: { skill: number } } }[];
  traffic: { enabled: boolean; densityMul: number };
  seed: number;               // drives AI, traffic and grid RNG together
  challengeId?: string;
}
```

URL flags stay as a dev shortcut that builds a `RaceSetup`. `restartRace` reuses the same setup.

**Modes are system sets.** A mode decides which extra systems join the step and frame lists, the end condition and the results screen. The fixed-step physics doesn't change.
- **Race:** today's systems.
- **Time trial:** one entrant, traffic off by default, best-lap tracking, a ghost.
- **Challenge:** race or time trial plus an objective system (2.5).

**Ghosts.** Two formats with different jobs:
- **Display ghost:** recorded pose samples (x, y, z, heading at ~30 Hz, interpolated). Robust to physics changes, small, and enough for "race your best lap".
- **Input replay:** the player's `DriveInput` each fixed step plus the `RaceSetup` and a simulation version hash. It replays exactly on the same build. Useful for verifying a best time and for debugging. Gamepad values are analogue doubles, so quantize input once before the simulation (e.g. to 1/1024) so the recording is exact.

`AIDriver` still draws its phase and seed from `Math.random()` at construction. For full-race replays, route that through `RaceSetup.seed`.

### 2.5 Progression, saves, challenges and menus

**Profile.** One versioned JSON document: unlocked cars and tracks, best times per track + car (+ display ghost), challenge completions, settings. It's read and written through a storage adapter (`localStorage` first; a cloud adapter later if wanted). The schema has a version number and migrations, with tests for each migration.

**Unlocks are data.** Rules like `{ unlocks: 'car:interceptor', when: { challenge: 'c1-near-miss-20' } }` or `{ when: { bestTime: { track: 'c1-downtown', under: 95 } } }` are evaluated against the profile after each race, outside the simulation.

**Challenges are data plus one evaluator.** A `ChallengeDef` names a track, car, mode and objectives: counters and timers built from events (near-misses in a lap, no `carHit` with traffic, drift seconds, finish under a time, land a jump). A Node-safe objective system subscribes to the bus and reports progress and pass/fail, so challenges can be tested headlessly.

**Menus.** An app state machine (`Boot → Main menu → Select → Race → Results → …`) owns the screens. Screens are plain DOM overlays like the race HUD, so no UI framework is needed yet. A framework would be a new dependency and a decision note. `Game` needs `dispose()` first: remove listeners, stop the loop, free the Rapier world, and dispose geometries, materials and city textures. Without it, every race leaks.

**Settings.** Input bindings, audio, and a graphics preset that maps to `RENDER` (pixel ratio, `buildingDetail`, `interiorDepth`, bloom). That also answers the integrated-GPU question with a "Low" preset.

## 3. Steps

Each step keeps the game playable and the gates green: build, tests and parity 24/24 with goldens unchanged, unless the step says otherwise.

| Step | What | Depends on | Notes |
|---|---|---|---|
| **G1** Track registry + `RaceSetup` | ✅ **Done.** `src/tracks/registry.ts` registers `'legacy'`, `'test'` and `'elevation'`. `src/game/raceSetup.ts` defines `RaceSetup`, `defaultRaceSetup()`, `raceSetupFromSearch()`, deterministic seed derivation and `buildRaceWorld()`. `main.ts` builds a `RaceSetup` from URL flags and passes it to `Game`. | — | Bit-identical (24/24 parity, goldens unchanged). `RACE.laps` stays synced in `Game` for the live tuning slider; `TRAFFIC.enabled` is no longer mutated by URL flags. |
| **G2** Per-car stats | ✅ **Done.** `CarStats`, a car registry with one default car, `CarPhysics.stats`, and handling/nitro/ground/AI/traffic reading per-car stats. Then two test cars with different stats, and per-car handling targets. | G1 | Decision note (0013). Default car bit-identical; the test cars are new. |
| **G3** Game lifecycle | ✅ **Done.** `Game.dispose()` stops the loop, removes all window listeners, destroys lil-gui/DOM overlays, closes audio, frees Rapier/traffic and disposes post-fx + scene GPU resources; `window.urr.newRace(overrides?)` exercises it without page reload. 20-race browser leak check flat (`122` geometries, `32` textures, `33` programs, `0` listener delta). | — | The city disposes its own build through `disposeCityBuild()` and keeps its shared kit (atlases, shared geometries) alive across races; `carMesh.ts` tags `glowTex`/`shadowTex` as `userData.appLifetime`. Re-checked after the city resource pack: 21 races across all tracks with and without traffic, counts flat per configuration. |
| **G4** Car models + paint | Model registry, the current model as the first entry, two procedural variants. | G2 | Imported models need their own note. |
| **G5** Modes + time trial | Mode as system sets. Time trial with display ghost and best laps. Input recording behind a dev flag. | G1, G3 | Ghost format in a decision note. |
| **G6** Profile + saves + unlocks | Versioned profile, storage adapter, unlock rules, migration tests. | G2, G5 | Decision note for the save format. |
| **G7** Menus | App state machine and screens: main, mode, track, car, results, settings. Graphics presets. | G3, G6 | DOM overlays; no framework unless a note says otherwise. |
| **G8** Challenges | Challenge data, objective system, a first set on the city circuit. | G5, G6, first city track | Headless objective tests. |

**Fitting it with current work.** G1 and G3 touch `main.ts`, `Game.ts` and restart, not physics, so they can run alongside traffic steps T4/T5 and the city look work (C1a). G2 touches car, AI and traffic code, so run it on its own, after T4/T5 or between them. G4 onward is mostly new files.

## 4. Rules for work starting now

Until the steps above land, new work should not widen the gaps:

1. **New tracks go through one place.** No new `?track=` branches scattered through files. Until G1 exists, add the route in the same two spots as today and nowhere else.
2. **Car-side values come from `car.stats` everywhere.** Registry values in `src/car/cars.ts` are templates, copied per instance at setup. Only world/air rules (`CAR`) and nitro refill rules (`NITRO`) stay global. Sliders edit the player instance. Presentation uses the player speed reference (0013).
3. **The meta layer stays out of the simulation.** Fixed-step systems never read profile, unlock or menu state. A race is fully described by its `RaceSetup`.
4. **New modes and objectives are systems** that listen to events. They don't edit physics, AI or race rules.
5. **Keep determinism.** No `Math.random()` in fixed-step code. Seeds come from the setup.
6. **Everything a race creates must be disposable.** New systems that add listeners, meshes or textures also say how they're removed. That makes G3 cheaper.

## 5. Open questions for the user

- **How cars differ:** a few classes (e.g. street, sport, hyper) with cars inside each, or every car unique? This decides balancing tests and challenge rules.
- **Economy:** do unlocks come from challenges and times only, or is there a currency?
- **Online:** leaderboards or shared ghosts later? If yes, input replays and a simulation version hash matter from G5 on.
- **Car art:** stay procedural, or move to imported models at some point?
- **How many tracks** at launch, and how many of them are city circuits versus other settings (highway, coast, like the second reference image)?
