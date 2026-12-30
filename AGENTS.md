# Ultra Radical Racing: agent guide

A 3D browser street racer in **Three.js + Vite + TypeScript**, with **Rapier** physics under arcade handling: 8 handcrafted 3D circuits (`c1-shinkai-bay`..`c8-kazan-steelworks`) with ramps, bridges, jumps, tunnels, and legal splits, 15 procedural cars across 3 classes, Bay 07 Garage, AI rivals, and 2–4p splitscreen & online multiplayer. Read [docs/VISION.md](docs/VISION.md) only if your task is about direction. This file is the source of truth for every coding agent; `CLAUDE.md` imports it.

## Commands

```bash
npm run dev        # Vite dev server (http://localhost:5173)
npm run build      # tsc type-check + production build
npm test           # fast suite (~90 s): everything except long seeded race simulations
npm run test:full  # everything (~135–160 s): includes slow race files listed in vite.config.ts (SLOW_TESTS)
npm run test:mp    # live multiplayer relay smoke test (when src/net/ or relay/ changed)
npm run golden:update # regenerate test/flatGolden.json on purpose only; say why in your summary
node scripts/parity.mjs --base <main-checkout> # exact simulation gate (lane 3, or lane 2 with sim changes)
```

- **Always open the game with `?mute`.** Any key or pointer event, even a synthetic one, starts the audio and the owner hears it.
- **Useful flags:** `?track=test|elevation|junction|c1-shinkai-bay|c2-kurogane-ridge|c3-minato-interchange|c4-arashi-dam|c5-yotsuba-metro|c6-tatsumi-wangan|c7-sakuragi-canal|c8-kazan-steelworks`, `?autopilot`, `?laps=N`, `?seed=N`, `?car=<id>`, `?paint=<id>`, `?difficulty=easy|normal|hard`, `?look=daylight|goldenHour|dusk|night`, `?mode=race`, `?players=2..4`, `?rivals=0..5`, `?split=horizontal|vertical`, `?room=CODE`, `?gfx=low|high`, `?menu`, `?dev`, `?unlockAll`, `?showroom`. Race flags (`track`, `car`, `paint`, `laps`, `seed`, `autopilot`, `difficulty`, `look`, `players`, `mode`) bypass Title unless `?menu` is present; `?showroom` without `?menu` opens the standalone preview. For example: `?track=c1-shinkai-bay&autopilot&mute`.
- **More detail:** all flags, keys, gamepad and dev-console hooks (`window.urr`, `newRace`, stepping by hand) are in [docs/CONTROLS.md](docs/CONTROLS.md).
- **Adding a track:** register a `TrackDef` in `src/tracks/registry.ts`. Never add `?track=` branches in `main.ts` or `Game.ts`.

## Where things are

```
main.ts, ui/app.ts    renderer and boot routing; showroom or app shell (Title/Menu, screen stack, garage/setup UI),
                     RaceSetup from URL, Game.prepare() and race transitions
game/                 Game (systems, event bus, loop, dispose), world, fixed-step systems, restart, grid, race rules
ui/                   menus, screen stack, garage/setup UI, title/showroom and race shell
meta/                 saves, car catalog/classes, garage and cash economy
car/                  CarPhysics on Rapier, handling, collision, ground/air, nitro, near-miss, per-car stats (cars.ts),
                      15-car roster and procedural models (models/)
physics/             Rapier world, wall colliders, ground index
ai/                  AIDriver: pure-pursuit racer with overtaking, mistakes, legal-split selection
track/               route types (route.ts), flat routes, NetworkRoute (3D multi-edge + junctions), validator,
                     track defs (*TrackDef.ts, shinkaiBayDef.ts), road meshes
tracks/registry.ts   the track list
render/              look and city art: environment, building kit, city placers, lazy circuit plugins (circuits/),
                     shared terrain/foliage/water kits, post-fx, gfx presets; fx/ driving effects and districtPasses/
camera/, input/, audio/, net/, debug/   chase camera; keyboard/splitscreen + gamepad; Web Audio (music, engine, SFX, landmark audio); Multi-PC netcode; HUD, tuning panel, route overlay
relay/               Cloudflare Workers + Durable Objects multiplayer room relay
test/                Vitest suites    scripts/  tools (parity, track planning, scenery audit, GPU profiling, local MP relay)
```

**Tuning** lives in one config file per area, next to the code it tunes: `car/cars.ts` (per-car stats), `car/carConfig.ts`, `car/nitroConfig.ts`, `ai/aiConfig.ts`, `camera/cameraConfig.ts`, `render/renderConfig.ts`, `render/fx/drivingFxConfig.ts`, `track/trackConfig.ts`, `game/raceConfig.ts`, `input/inputConfig.ts`, `car/drivetrainConfig.ts`, `audio/audioConfig.ts`. Don't make a catch-all config file.

## Conventions you must follow

- **Coordinates:**
  - Y is up. Heading `h` → forward `(sin h, cos h)`, right `(-cos h, sin h)`.
  - **Positive steer = right = heading decreases.** Positive `lateral` = right of travel.
  - Car meshes face +Z with `rotation.y = heading`.
  - A sign slip mirrors the steering, so test it.
- **Fixed timestep:**
  - Physics steps at 120 Hz in the fixed-step systems; rendering interpolates from `prev*` values.
  - One Rapier `world.step()` per fixed step, in the `physics` system only.
  - Physics never uses frame `dt` or wall-clock time.
- **Systems and events:**
  - New behaviour is a system added to `Game`'s lists, not a loop edit.
  - Gameplay moments (`wallHit`, `nearMiss`, `driftStart/End`, `nitroStart/End`, `carHit`, `gearShift`) are bus events emitted from the fixed step. React with `bus.on`; don't poll `CarPhysics` flags.
- **Config objects are mutable** (the lil-gui panel edits them live).
  - Read values at the point of use; never cache them in module-level constants.
  - `CarPhysics.stats` is a per-car copy.
  - Feel-affecting tunables get a slider in `devTools.ts`.
- **One input shape:** player and AI both produce a `DriveInput` into the same `CarPhysics`. Don't fork physics per driver.
- **Rapier is async:** `initPhysics()` runs before any `PhysicsWorld` exists (tests get it from `test/setup.ts`). Move cars only with `placeAt`.
- **Node-safe modules** (tests import them: `car/`, `physics/`, `ai/`, `meta/`, `track/` defs and routes, config files, fixed-step `game/` systems) never touch `window`, `document` or WebGL at import time.
- **Speed-feel effects honour `FX.enabled`**, doing exactly nothing when it's false, so F is a true A/B.
- **Rendering:**
  - Things glow with HDR colours (`glow(hex, k)`, `k > 1`), because the bloom threshold is high.
  - Always render through the post-fx composer.
  - Everything a race creates must be disposed in `Game.dispose()`.
- **Handling feel is protected** by `test/handling.test.ts` (targets in [docs/TUNING.md](docs/TUNING.md)). Don't change steering, grip or drift unless the task asks. If you do, update the thresholds and TUNING.md together and call it out.
- **Parity:** flat-route simulation is bit-exact against `test/flatGolden.json` and the parity gate. A change that alters it must say why.

## Pick a lane, and check in proportion

Every task fits one of three lanes. A brief may name the lane; otherwise pick the lowest one that fits and say which in your summary. Checks and docs scale with the lane, not with how careful you can be. Repeated full runs, screenshot sets and long write-ups burn the owner's usage, so don't add any the lane doesn't ask for.

| Lane | What it covers | Checks | Docs | Screenshots |
|---|---|---|---|---|
| **1. Tweak** | Numbers, feel, art tweaks, small fixes, copy | `npm run build` + the test file(s) for the code you touched | None | None, unless asked |
| **2. Feature** | New tracks, assets, systems, UI | Touched test files while working; `npm test` **once at the end**. **Only if** you changed simulation code (`car/`, `physics/`, `ai/`, fixed-step `game/` systems, track geometry): `npm run test:full` + parity once at the end instead | One line in ROADMAP | Up to 3, only for visual work |
| **3. Risky** | Physics, determinism, track format, anything parity guards | `npm run test:full` + parity once at the end, plus the tests the brief asks for | ROADMAP line; a short decision note only for hard-to-reverse choices | As needed |

Rules for every lane:
- **Never repeat a full run that already passed on the same code.** Run again only after a fix, or if main moved and you rebased.
- **Don't loosen a test threshold** to make it pass; explain any intentional change.
- **Measure once, on the final code** (timings, draw calls, race stats), and only when the brief asks.
- **Look at the screenshots you take** and give each a one-line verdict. Check scale against the car (about 3 m × 2.2 m), direction (arrows point the way the lane drives), that it reads as the thing, and that nothing floats or z-fights.
- **Every new piece of mutable state gets a reset** in every reuse path (`reset`, `retire`, restart, pool reuse). A value that survives a restart breaks determinism.
- **Keep new files under about 800 lines** and functions under about 150. Allocate `THREE` objects once per build, never per frame.
- **Read your own diff once** before you commit.

## Docs: read little, write less

- **Read only what your task needs.** `AGENTS.md` plus the source you're changing is usually enough. Search `docs/ARCHITECTURE.md` for the section you need instead of reading it whole. Open a decision note only if your task touches its area (0010 track format, 0011 elevation, 0012 traffic, 0013 car stats, 0014 air rules, 0015 bounded rival catch-up, 0016 game shell).
- **Write:**
  - Lane 1 writes no docs.
  - Lanes 2 and 3 add **one line** to the ROADMAP status: what's done, and what's next.
  - Update ARCHITECTURE.md only when a module is added or its job changes: one short row.
  - Measurements, screenshots lists and long explanations go in your final summary, not in the repo.
- **Final summary:** keep it short. Cover what changed, what you verified, what you didn't, and anything the owner must decide.

## Working rules

- **Stay in scope.** Touch only the files your task needs. If you must change a shared file (a config file, `Game.ts`, `main.ts`), keep the edit small and list it in your summary.
- **One branch per task.** Commit or push only when the user asks.
- **New dependencies** need a one-line reason in your summary (and a decision note if they're structural, like Rapier).
- **Don't reopen settled decisions** in [docs/decisions/](docs/decisions/) without new evidence.
- **Report honestly:** what you verified, what you couldn't, and any test output if something fails.

## Docs index

- [docs/VISION.md](docs/VISION.md): what the game is going for
- [docs/ROADMAP.md](docs/ROADMAP.md): phases and status, one line per step
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): frame loop, modules, extension points (search, don't read whole)
- [docs/CONTROLS.md](docs/CONTROLS.md): URL flags, keys, gamepad, dev-console hooks
- [docs/TUNING.md](docs/TUNING.md): handling targets and how they're measured
- [docs/EXTENSIBILITY.md](docs/EXTENSIBILITY.md): plan for tracks, cars, modes and progression
- [docs/decisions/](docs/decisions/): why things are the way they are (open only the one your task touches)
