# Time Trial Mode Specification

> **Status:** In progress — Phases 1–2 shipped; Phases 3–4 remaining (G5 in [EXTENSIBILITY.md](EXTENSIBILITY.md) and [ROADMAP.md](ROADMAP.md))  
> **Mode ID:** `'time-trial'` (`?mode=time-trial`)  
> **Design Goal:** An addictive, build-driven arcade Time Attack mode built cleanly on Phase 14's `ModeSimPlugin` / `ModeUiPlugin` architecture—zero forks of shared handling physics and zero regressions to `race` mode parity.

---

## 1. Locked Design Decisions

| Area | Decision |
|---|---|
| **Session Loop** | Endless hotlap (`infiniteLaps: true`, `disableRivalAssistance: true`). Solo car, empty track, continuous flying laps until the player restarts or selects **Finish Session**. |
| **Start Style** | **Rolling flying start** on both Lap 1 and Instant Restart: car spawns on a safe run-up behind `startS` at cruise speed (~78% `stats.maxSpeed`), aligned with the start straight. The Lap 1 timer starts the instant the car crosses `startS`. |
| **Nitro Rules** | Resets to a **50% tank (`0.5`)** at the rolling start and on every start/finish line crossing, with normal drift/air refills during the lap (eliminates slow-lap nitro farming). |
| **Resets & Validity** | Wall scrapes remain legal (arcade feel). Pressing **`R`** (car reset) marks the current lap **`DIRTY`** (excluded from PBs, medals, and ghosts until the next line crossing). Dedicated **Instant Restart** (`Backspace`, `Enter`, or Pause → Restart) snaps immediately back to the rolling start via `game.restart()`. |
| **Boards & Tuning** | **24 Medal Boards (`8 circuits × 3 classes`: Street / Tuner / Super)** using the player's **Bay 07 tuned builds**, encouraging circuit-specific chassis and tuning optimization. Individual per-car Time Trial best laps are also recorded; each Class PB stores which car & build set it. |
| **Medals & Economy** | **4 tiers:** **Bronze / Silver / Gold / Radical**, calibrated deterministically per Circuit × Class (stock-friendly Bronze/Silver; smart builds + clean driving for Gold/Radical). One-time cash bonus per tier unlocked per Circuit × Class + small bonus whenever beating a Personal Best. No flat per-lap cash (prevents slow-lap farming). Progress saves immediately on every clean lap crossing. |
| **Ghosts** | **Personal Best ghost only** — 1 compact PB ghost per Circuit × Class (24 max) stored in `urr.ghosts.v1`. On a first visit with no saved PB, promotes the **Current-Session Best** to the ghost from Lap 2 onward and live-swaps whenever a new PB is set. Rendered using the winning car's actual procedural model as a translucent electric-blue hologram with proximity fade-out. |
| **HUD** | **Full Time-Attack HUD:** Top-left shows Current Lap + continuous live delta pill vs PB ghost (`#2ce6ff` ahead / `#ff396b` behind) + `DIRTY` badge when invalidated. Top-right (replaces rival timing tower) shows Next Medal target, Class PB, 3-sector split bar (`S1 / S2 / S3`), and last 3 session laps. Center flashes sector deltas, `NEW PB!`, and Medal Unlocks. |
| **Menu & Iteration Loop** | Keeps the 4-item Home menu (`01 Play`, `02 Multiplayer`, `03 Garage`, `04 Settings`). `Play` opens a stylized two-card **Solo Race vs Time Trial** hub mirroring `mpMenu.ts`. Pause offers **Resume / Instant Restart / Finish Session**. Finishing opens the **Time Trial Summary** (Best Lap, 3-sector breakdown, Theoretical Best, Medals & Cash) with **Retry**, **Tune Car** (Bay 07 round-trip straight back to the circuit), **Change Circuit**, and **Main Menu**. |

---

## 2. Architecture Boundaries & Invariants

- **Zero physics forks:** Time Trial runs through the same `CarPhysics`, `drivingSystem`, `physicsSystem`, `nitroSystem`, and `raceSystem` (`infiniteLaps: true`, `skipCountdown: true`, `disableRivalAssistance: true`).
- **Bit-exact `race` parity preserved:** Flat-route `race` mode and `test/flatGolden.json` must remain untouched. Never alter `CarPhysics.placeAt` defaults; add a separate `placeAtSpeed` helper for rolling starts.
- **Node-safe sim & meta layers:** All modules under `src/game/` (except browser HUD/visuals) and `src/meta/` must never touch `window`, `document`, `localStorage` directly (use `StorageAdapter`), or WebGL at import time.
- **Deterministic resets:** Every piece of mutable Time Trial state (rolling run-up flag, dirty flag, sector timestamps, live ghost recorder buffer, session laps, HUD caches) must reset cleanly via `world.resetHooks` on `restartRace(world)`.
- **Palette & Disposal:** UI follows URR's unified Electric Blue (`#2ce6ff`) + Hot Pink (`#ff396b`) + Warm Ivory (`#FFF1D5`) + Deep Navy (`#080f1d`) system (Signal Yellow `#FFE334` reserved for launch CTAs). Every Three.js mesh/material/geometry created for the ghost car must be disposed in `Game.dispose()`.
- **File hygiene:** Keep new files under ~800 lines and functions under ~150 lines. Allocate reusable `THREE` objects once per build, never per frame.

---

## 3. Phased Implementation Plan

### Phase 1 — Core Simulation, Rolling Start, Sectors & `ModeSimPlugin`
**Lane:** 3 (Risky — touches `CarPhysics` helper, `events.ts`, `modeRuntime.ts`, `raceSetup.ts`, `Game.ts`)  
**Goal:** Playable headless & `?mode=time-trial&track=c1-shinkai-bay&mute` hotlap loop with rolling flying start, 50% nitro reset per lap, 3-sector splits, `R`-invalidation (`DIRTY`), and deterministic `game.restart()`.

#### Deliverables
1. **Config (`src/game/timeTrialConfig.ts`)** — mutable config object (Node-safe):
   - `rollingLeadInMeters: 90` (clamped automatically if track length is short)
   - `rollingSpeedRatio: 0.78` (fraction of `car.phys.stats.maxSpeed`)
   - `lapStartNitro: 0.5` (50% tank at rolling start and each start/finish crossing)
   - `sectorCount: 3` (equal route-length fractions: `1/3`, `2/3`, `1.0`)
   - `ghostSampleHz: 20`
2. **Rolling-start placement (`src/car/CarPhysics.ts`)**:
   - Add `placeAtSpeed(s: number, lateral: number, speed: number, branchSplitId?: string): void` that calls `placeAt(s, lateral, branchSplitId)`, sets forward velocity `(sin(heading) * speed, cos(heading) * speed)`, updates `fwdSpeed = speed`, and calls `this.syncBody()`. Leave `placeAt` completely unchanged.
3. **Bus events (`src/game/events.ts`, `src/game/Game.ts`)**:
   - Add `carReset: { car: CarEntity }` to `GameEvents`, emitted from `Game.ts` whenever `KeyR` / `resetPlayer` executes a mid-drive car reset.
   - Add `timeTrialSector: { sectorIndex: number; sectorTime: number; delta: number | null; isBest: boolean; dirty: boolean }` and `timeTrialLap: { lap: number; lapTime: number; sectors: readonly [number, number, number]; dirty: boolean; isSessionBest: boolean }` to `GameEvents`.
4. **Time Trial Step System (`src/game/systems/timeTrial.ts`)** — Node-safe:
   - Publishes typed `TimeTrialState` on `world.modeState`:
     - `phase: 'runup' | 'running'` (starts `'runup'` behind `startS`; transitions to `'running'` on first forward crossing of `startS`, zeroing `currentLapStartTime = world.time` so Lap 1 is an exact flying lap)
     - `lapIndex`, `currentLapElapsed`, `currentSector` (`0 | 1 | 2`), `currentSectorTimes: (number | null)[]`
     - `dirty: boolean` (set `true` on `carReset` bus event while `'running'`; clears on next start/finish crossing)
     - `laps: TimeTrialLapRecord[]` (completed laps this session: `lap`, `time`, `sectors`, `dirty`)
     - `sessionBestLap: TimeTrialLapRecord | null`
     - `sessionBestSectors: [number | null, number | null, number | null]`
     - `theoreticalBest: number | null`
     - `sessionFinished: boolean` (toggled via helper when user picks Pause → Finish Session)
   - On initialization and inside `world.resetHooks`:
     - Computes safe rolling spawn `spawnS = world.track.wrapS(world.track.startS - leadIn)` (ensuring the car sits on the main ribbon at `lateral = 0`), calls `player.phys.placeAtSpeed(spawnS, 0, player.phys.stats.maxSpeed * TIME_TRIAL.rollingSpeedRatio)`, sets `player.phys.nitro = TIME_TRIAL.lapStartNitro`, and syncs `raceSystem` tracker progress so crossing `startS` starts Lap 1 cleanly without falsely firing `lapComplete` during run-up.
   - On each start/finish crossing while `'running'`:
     - Finalizes sector 3 and lap time, resets `player.phys.nitro = TIME_TRIAL.lapStartNitro`, clears `dirty = false`, updates `sessionBestLap` / `sessionBestSectors`, and emits `timeTrialLap`.
5. **Mode Registration (`src/game/raceSetup.ts`, `src/game/modeRuntime.ts`)**:
   - Widen `RaceMode = 'race' | 'time-trial'`.
   - Register `'time-trial'` in `MODE_SIM_PLUGINS` with `infiniteLaps: true`, `skipCountdown: true`, `disableRivalAssistance: true`, and `createStepSystems` returning `[timeTrialSystem(world, bus, opts)]`.
   - In `raceSetupFromSearch`, when `mode === 'time-trial'`, default `rivals` to `0` (solo player entrant only) and `laps` to `0`.
   - Add temporary stub entry in `BUILTIN_MODE_UI_HOOKS` / `MODE_UI_PLUGINS` so TypeScript exhaustive `Record<RaceMode, ...>` compiles cleanly until Phases 3–4 replace it.
6. **Tests & Gate**:
   - `test/timeTrialSim.test.ts`: verifies rolling start speed/position on all 8 circuits (`c1`–`c8`), run-up → Lap 1 timing, 50% nitro reset on lap crossing, 3-sector boundary accuracy, `carReset` dirty-lap flagging & clearing on next lap, and bit-identical state after `restartRace(world)`.
   - Run `npm run build`, `npm run test:full`, and `node scripts/parity.mjs --base <base-commit>` (must report `IDENTICAL`).

---

### Phase 2 — Persistence (`urr.garage.v4`), Medal Calibration, Rewards & Ghost Engine
**Lane:** 2/3 (Node-safe meta & ghost sim; no DOM/WebGL)  
**Goal:** Verified 24-board medal targets, `v3 → v4` garage migration, instant lap-save payouts, and Node-safe 20 Hz ghost recording/interpolation/delta math + `urr.ghosts.v1` storage.

#### Deliverables
1. **Medal Targets & Calibration (`src/meta/timeTrialMedals.ts`, `scripts/calibrateTimeTrial.mjs`)**:
   - `export type TimeTrialMedal = 'bronze' | 'silver' | 'gold' | 'radical';`
   - `TIME_TRIAL_MEDALS: Record<string, Record<CarClassId, Record<TimeTrialMedal, number>>>` covering all 8 playable circuits × 3 classes (`street`, `tuner`, `super`).
   - Calibration script (`scripts/calibrateTimeTrial.mjs`) runs headless AI hotlaps on each circuit × class (stock baseline + tuned Radical baseline) to produce realistic, playtested target spreads (Bronze/Silver reachable stock, Gold/Radical requiring smart Bay 07 builds + clean driving + nitro usage).
   - Helper functions: `evaluateTimeTrialMedals(trackId, classId, lapTime)`, `nextMedalTarget(trackId, classId, unlockedMedals)`.
2. **Economy & Rewards (`src/meta/timeTrialRewards.ts`)**:
   - One-time cash bonus table per `CarClassId × TimeTrialMedal` (e.g. Street `$400 / $800 / $1,500 / $2,500`, Tuner `$700 / $1,400 / $2,600 / $4,200`, Super `$1,100 / $2,200 / $4,000 / $6,500`).
   - Small PB-improvement bonus (e.g. `$150` Street / `$250` Tuner / `$400` Super, awarded only when beating an *existing* Class PB cleanly, preventing slow-lap farming).
   - `recordTimeTrialLap(garage, input)` returns `{ isClassPb, isCarPb, previousClassPb, newlyUnlockedMedals, medalCash, pbCash, totalCash, buildSummary }` and mutates `garage` + calls `saveGarage` immediately so closing mid-session never loses progress.
3. **Save Schema `urr.garage.v3` → `v4` (`src/meta/garage.ts`)**:
   - Bump `GARAGE_SCHEMA_VERSION = 4` (`urr.garage.v4`) with stepped `v3 → v4` migration (preserving all `v1 → v2 → v3` migration tests!).
   - Add `timeTrial` to `GarageState`:
     - `classRecords: Record<string, Partial<Record<CarClassId, TimeTrialClassRecord>>>` where `TimeTrialClassRecord` holds `{ bestLap: number; bestSectors?: [number, number, number]; carId: string; buildLabel: string; slots: Record<string, string>; medals: TimeTrialMedal[] }`.
     - `carBestLaps: Record<string, Record<string, number>>` (per `trackId` × `carId` best clean Time Trial lap).
4. **Ghost Data Engine (`src/game/ghost.ts`)** — Node-safe:
   - Compact sample format at 20 Hz: `{ t, s, x, y, z, heading, pitch, roll, flags }` (bitmask: bit 0 drifting, bit 1 nitro, bit 2 braking).
   - `GhostRecorder`: buffers samples during a running lap, discards buffer on `dirty` or `reset`, finalizes `GhostRecording` (`trackId`, `classId`, `carId`, `slots`, `lapTime`, `sectors`, quantized typed arrays or packed base64 payload) on clean lap crossing.
   - `GhostPlayback`:
     - `sampleAtTime(lapElapsed, outPose)`: linearly interpolates position & spherical/wrapped angles (`heading`, `pitch`, `roll`) and active flags at arbitrary render timestamps.
     - `deltaAtProgress(wrappedS, currentLapElapsed)`: distance-indexed lookup returning signed delta in seconds (`negative` = ahead of ghost, `positive` = behind ghost), with monotonicity handling across lap boundaries.
   - Integration hook in `timeTrialSystem`: records the live lap, compares against active ghost (loaded Class PB ghost or Current-Session Best on Lap 2+), exposes `liveDelta`, `ghostPoseAt(time)`, and `latestCleanGhost` on `TimeTrialState`.
5. **Ghost Persistence (`src/meta/ghostStore.ts`)**:
   - Separate `localStorage` key `urr.ghosts.v1` using `StorageAdapter` (Node-safe & testable).
   - Stores at most 1 PB ghost per `(trackId, classId)` (24 entries max, ~15–20 KB quantized each ≈ <500 KB total).
   - Graceful degradation on quota errors or corrupt payloads (never breaks garage saves).
   - Cleared alongside garage reset in Settings (`Reset garage progress`).
6. **Tests**:
   - `test/timeTrialMeta.test.ts`: `v3 → v4` migration, medal evaluation, one-time cash anti-farming guarantees, PB bonus rules, all 8 circuits × 3 classes strictly ordered (`radical < gold < silver < bronze`).
   - `test/ghost.test.ts`: 20 Hz recording, quantization round-trip accuracy (<5 cm position, <0.01 rad angle), interpolation across `±π` heading wrap, distance-based `deltaAtProgress`, and `ghostStore` save/load/corrupt-fallback/reset.

---

### Phase 3 — 3D Hologram Ghost Renderer & Full Time-Attack HUD
**Lane:** 2 (Feature — browser/WebGL/DOM; no sim physics changes)  
**Goal:** Racing your hologram ghost on track with live deltas, 3-sector splits, medal tracking, and instant audio/visual feedback.

#### Deliverables
1. **3D Hologram Ghost (`src/render/ghostCar.ts`, `src/game/systems/ghostVisual.ts`)**:
   - Builds the ghost's visual mesh using the actual procedural model of `ghost.carId` (and visual slots like wing/kit/wheels from `ghost.slots` so you literally race the car build that set the record!).
   - Replaces opaque body materials with a custom translucent Electric Blue (`#2ce6ff`) hologram material (additive/fresnel rim look or semi-transparent emissive + subtle wireframe/edge highlight, `depthWrite: false`, no shadow casting) plus HDR glowing tail-light strips (`glow(0x2ce6ff, 2.2)` / brake flare).
   - **Proximity fade-out:** Smoothly fades ghost opacity from full hologram alpha at `≥ 8 m` down to `0` at `≤ 3 m` from the player car so it never blocks apex visibility.
   - Live-swaps mesh if a new PB is set mid-session in a different car (disposing previous ghost geometry/materials cleanly).
   - Registered via `ModeUiPlugin.createFrameSystems`; fully disposed in `Game.dispose()`.
   - Honours `modeConfig.ghost === 'off'` (creates no mesh when disabled).
2. **Full Time-Attack HUD (`src/game/systems/timeTrialHud.ts`, `src/game/systems/timeTrialHud.css`)**:
   - Registered via `ModeUiPlugin.createHud` (keeps `raceHud.ts` focused on Race mode; reuses shared speedo/tach/nitro cluster, minimap widget, and callout helpers from `raceHudWidgets.ts` / `raceInstruments.ts`).
   - **Top-Left Panel:**
     - Large tabular **Current Lap Timer** (displays `FLYING START` badge during the short pre-gantry run-up, then live `0:00.000`).
     - **Continuous Live Delta Pill** right beneath the timer: Electric Blue (`#2ce6ff`) when ahead (`-0.42s`), Hot Pink (`#ff396b`) when behind (`+0.19s`), muted when no reference ghost exists yet on Lap 1.
     - **`DIRTY LAP`** warning chip (Hot Pink) whenever `R` was pressed on the current lap.
   - **Top-Right Panel (replaces rival timing tower):**
     - **Next Medal Target** row (medal icon + tier name + target time, or `ALL MEDALS` / `CLASS PB` when Radical is beaten).
     - **Class PB** row (time + car name).
     - **3-Sector Split Strip (`S1 | S2 | S3`):** Each segment fills on crossing—electric-blue/purple flash on personal/session best sector, warm ivory on clean, hot-pink on slower.
     - **Recent Laps Ticker:** Last 3 completed session laps (with clean/dirty + PB star indicators).
     - **Minimap:** Adds a pulsing electric-blue ghost dot alongside the player chevron.
   - **Center Callouts & Audio:**
     - Sector crossing toast (`S1  -0.24s` / `BEST SECTOR`).
     - Lap completion banner (`NEW CLASS PB!  0:52.14` / `GOLD MEDAL UNLOCKED +$1,500`).
     - Subtle UI SFX hooks on sector split, PB, and medal unlock (respecting `?mute`).
   - **Shortcut Binding (`src/game/Game.ts`):**
     - Bind `Backspace` in solo Time Trial to instant `game.restart()` (alongside `Enter`), while keeping `KeyR` for mid-lap road reset (which flags `dirty`).
3. **Tests & Visual Check**:
   - `test/timeTrialHud.test.ts`: DOM rendering tests (jsdom) verifying run-up label, live delta colour classes, `DIRTY` chip toggle, 3-sector bar updates, and HUD teardown on dispose.
   - Manual visual check in browser with `?mode=time-trial&track=c1-shinkai-bay&mute`.

---

### Phase 4 — Play Hub, Time Trial Setup, Atlas Badges, Pause & Summary + Bay 07 Round-Trip
**Lane:** 2 (Feature — UI screens, shell navigation & docs)  
**Goal:** Complete end-to-end player journey from Main Menu → Play Hub → Circuit Select → Car/Build → Time Trial Options → Track → Pause/Summary → Tune in Bay 07 → Back on Track.

#### Deliverables
1. **Home → Play Hub (`src/ui/screens.ts`, `src/ui/screens/playMenu.ts`, `src/ui/soloSetup.ts`)**:
   - Keep the 4-item Home menu (`01 Play`, `02 Multiplayer`, `03 Garage`, `04 Settings`).
   - Clicking `01 Play` opens `playMenu()` — a stylized two-card comic-print chooser mirroring `mpMenu.ts` (using `#2ce6ff` electric blue + `#ff396b` hot pink accents):
     - **Solo Race** ("Take on the field · Rivals, risk & purses")
     - **Time Trial** ("Beat the clock · Ghosts, medals & builds")
2. **Mode Catalog Entry (`src/meta/catalog.ts`)**:
   - Add `time-trial` to `MODES`:
     - `steps: ['track', 'car', 'options']`
     - `showRiskCard: false`
     - `options`:
       - `look` (`daylight | goldenHour | dusk | night`)
       - `ghost` (`pb | off`, formatted as `PB Ghost` / `Off`)
     - `toRaceSetup(...)`: builds a solo 1-entrant `RaceSetup` (`mode: 'time-trial'`, `laps: 0`, `modeConfig: { ghost }`).
3. **Circuit Atlas Medal Badges (`src/ui/atlas.ts`, `src/ui/destination.css`)**:
   - When `ctx.mode.id === 'time-trial'`, each circuit tile surfaces the player's highest earned medal badge (`BRONZE` / `SILVER` / `GOLD` / `RADICAL`) and Class PB for the currently active car's class (plus a compact overall medal count e.g. `4/12` or class indicator).
4. **Time Trial Setup Options Card (`src/ui/soloSetup.ts`, `src/ui/soloSetup.css`)**:
   - When `mode.id === 'time-trial'`, replace the Race Payout & Risk bar with a **Medal Targets & Personal Best Card** for `(route.id, car.class)`:
     - Shows all 4 tiers (`Bronze`, `Silver`, `Gold`, `Radical`) with target times, earned checkmarks, remaining one-time cash bonuses, and current Class PB (with winning car + build label).
     - Launch CTA (`START RUN` in Signal Yellow `#FFE334`).
5. **Loading Screen, Pause Menu & Summary (`src/ui/modeUiHooks.ts`, `src/ui/modeUi.ts`, `src/ui/screens/timeTrialSummary.ts`, `src/ui/results.css`)**:
   - **`loadingMeta`:** `hideLineup: true`, summary: `Time Trial  /  <Class>  /  Target: <Next Medal Time>`.
   - **`pauseMeta`:** Subtitle shows `Best <time> · Lap <n>` (or `No clean lap yet · Lap <n>`) plus `extraActions`: **Finish Session** (calls `game.finishModeSession()` / triggers `onRaceFinish` cleanly).
   - **Time Trial Summary Screen (`timeTrialSummary.ts`):**
     - Header: Circuit name + Car & Class + Medal Badge strip (highlighting newly unlocked tiers with pop animation).
     - Telemetry block: Session Best Lap, Class PB (with delta vs previous PB), 3-Sector Breakdown (`S1 / S2 / S3`), Theoretical Best Lap, Completed Clean Laps count.
     - Payout block: Newly unlocked Medal Bonuses + PB Improvement Bonus + Updated Garage Cash.
     - Action bar:
       1. **Retry** (fast in-world `game.restart()`)
       2. **Tune Car** (opens Bay 07 Workshop directly on the current car via `app.ts` / `garageWorkshop.ts`; when leaving Workshop, updates `ctx.players[0].loadout` and relaunches Time Trial on the same circuit & options!)
       3. **Change Circuit** (jumps back to Time Trial Circuit Atlas)
       4. **Main Menu**
6. **Tests & Docs**:
   - `test/timeTrialUi.test.ts`: Play Hub routing, Time Trial options card rendering, Atlas medal badge rendering, Pause `Finish Session` → Summary screen assertions, and `Tune Car` round-trip navigation.
   - Verify `test/extensibilityContracts.test.ts` passes with `time-trial` registered across all registries.
   - Add one-line status update to [docs/ROADMAP.md](ROADMAP.md) and module row(s) to [docs/ARCHITECTURE.md](ARCHITECTURE.md).
   - Run `npm run build` and `npm test`.

---

## 4. Open Notes & Future Extensions (Explicitly Out of Scope for v1)

- **Baked Medal Pacer Ghosts:** Deferred intentionally to keep bundle size lean; v1 uses Personal Best + Current-Session Best ghosts only.
- **Ghost Share / Import Codes:** Can layer cleanly onto `ghostStore.ts` (`urr.ghosts.v1` base64 payload) in a follow-up without changing the format.
- **Online Leaderboards:** Requires backend persistence (Cloudflare KV/D1); out of scope for local-first v1.
