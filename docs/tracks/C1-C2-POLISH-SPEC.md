# Shinkai Bay & Kurogane Ridge — Remediation & Polish Spec

> **Status:** Proposed implementation specification (2026-12-14). No code or track files modified by this document.
> **Scope:** Addresses the visual, signage, lane-marking, shortcut-UX, AI wall-clearance, and jump-feel issues identified during the comparative review of **Shinkai Bay** (`c1-shinkai-bay`) and **Kurogane Ridge** (`c2-kurogane-ridge`).
> **Execution Strategy:** Split into **Part A (Lane 2 — Visual, Signage & Render Polish, zero simulation/parity impact)** and **Part B (Lane 3 — AI, Route & Gameplay Polish, requires `npm run test:full` + `scripts/parity.mjs`)** so safe visual fixes can ship immediately while simulation changes go through full parity validation.

---

## 1. Verified Baseline & Problem Summary

Measured on the current workspace (`test/shinkaiBay.test.ts`, `test/kuroganeRidge.test.ts`, `test/shinkaiBayRoute.test.ts`, `test/kuroganeRidgeRoute.test.ts`, `test/legalSplits.test.ts`, `test/competitivePace.test.ts`, `scripts/gpu-profile.mjs` on RTX 3060 @ 1080p High, plus chase-camera screenshot inspection):

| Area | Course | Confirmed Issue | Root Cause in Code |
|---|---|---|---|
| **Corner Chevrons** | Both (most visible on Kurogane `S2`/`S5b`) | Directional `>>>` chevrons blend into ambiguous `XXX` diamonds when viewed straight-on. | `emitCornerChevron` / `emitDoubleCornerChevron` in [streetscape.ts](../../src/render/streetscape.ts) emit translucent `BoxGeometry` panels (`variant: 4`) without an opaque backing plane; front (`>>>`) and back (`<<<`) faces blend through each other. |
| **Gantry Signage Leak** | Kurogane Ridge (`s5bCoastalTurn` / `s6Promenade`) | Ground-level overhead gantries display Shinkai Bay copy (`HARBOR EXPY`, `DOWNTOWN LOOP`). | `gantries()` in [cityPlan.ts](../../src/render/cityPlan.ts) auto-places ground-level gantries on every `'city'` route, and `emitPlan()` in [networkCity.ts](../../src/render/networkCity.ts) cycles `GANTRY_QUADS` `0..3` ([cityProps.ts](../../src/render/cityProps.ts)). |
| **Observatory Sweep Beam** | Kurogane Ridge (`s5bCoastalTurn`) | Lighthouse beam reads as a hard-edged solid cyan pipe cut off in mid-air above the road. | `buildLighthouseSweepGeo()` + `beamMat` in [kuroganeMotion.ts](../../src/render/kuroganeMotion.ts) use an open `CylinderGeometry(0.45, 8.8, 130, 16, 1, true)` with uniform `opacity: 0.13`, `DoubleSide`, and `AdditiveBlending` — zero axial or Fresnel falloff. |
| **`J2_REJOIN` Portal Arch** | Kurogane Ridge (`s3bSplitExit`) | Overhead arch before `S4a` reads as a dark unlit concrete slab against the night sky. | Section 4 of `addRidgeExpresswayAndStation()` in [kuroganeRidge.ts](../../src/render/districtPasses/kuroganeRidge.ts) emits a solid `P.steelDark` crossbeam with only a thin `0.28 m` amber line and no warning fascia or downwash. |
| **Stale Two-Way Lane Paint** | Shinkai Bay (`avenue4`, `street3`, `street3w`, `hairpin4`) | Double-yellow oncoming centerlines are painted even though civilian traffic was purged and `AIDriver` uses full road width. | Legacy `direction: -1` lanes (`on1`/`on2`) remain in `PROFILES` in [shinkaiBayDef.ts](../../src/track/shinkaiBayDef.ts). |
| **`midtownBranch` Dead Trap** | Shinkai Bay (`J2` → `J4`) | Open off-route branch looks drivable but silently holds progress at `C4` and flashes `WRONG WAY` until turnaround. | Strict checkpoint guard (`shortcut: { rejoinsAt: 'rampApproach' }`) kept from traffic-era C1b ([shinkaiBayDef.ts](../../src/track/shinkaiBayDef.ts)). |
| **Low-Grip AI Wall Grazing** | Shinkai Bay (`breaker-gt`: `231` wall steps); Kurogane (`breaker-gt`/`vector-s`/`solstice-lm`: `2` steps; pack seed `991122`: `1` hit) | Competitive AI plans corner speeds identically for all cars regardless of physical `stats.grip` and `stats.steerRateHigh`. | `COMPETITIVE_AI.lateralGrip = 110` in [aiConfig.ts](../../src/ai/aiConfig.ts) is applied uniformly in [AIDriver.ts](../../src/ai/AIDriver.ts) without scaling by car grip/yaw authority. |
| **AI Never Drifts Hairpins** | Both (notably Kurogane `S4a`/`S4c`) | `driftSecL2 = 0` for all 6 cars in competitive AI; rivals never exploit drift-beats-grip corners (`R <= 30 m`). | `o.handbrake` stays `false` in `driveRival()` ([AIDriver.ts](../../src/ai/AIDriver.ts)). |
| **Jump Airtime Gap** | Kurogane Ridge (`s5BridgeJump`) | Solo AI gets `0.84–1.02 s` air (vs `1.07–1.29 s` on Shinkai's `harbourJump`) because `s4cSwitchback2` limits approach speed. | `leadFlat = 175 m`, `+6%` ramp into `-7.5%` descent in [kuroganeRidgeDef.ts](../../src/track/kuroganeRidgeDef.ts). |
| **GPU Triangle Load** | Shinkai Bay (`2.25M` tris, `4.19 ms` med / `5.78 ms` p95) | `~27%` slower GPU render time and `~2×` triangles vs Kurogane (`1.14M` tris, `3.30 ms` med). | Dense procedural back-row/skyline geometry (`368` buildings) emitted at full detail regardless of distance. |

---

## 2. Part A — Shared Visual, Signage & Render Fixes (Lane 2)

**Rule:** Zero changes to road centerlines, widths, elevation, Rapier colliders, physics, checkpoints, AI, or `flatGolden.json`.

### A1. Eliminate `XXX` Back-Face Bleed on Corner Chevrons
- **Files:** `src/render/streetscape.ts`, `src/render/cityProps.ts` (if single-face quad is preferred)
- **Fix:**
  1. In `emitCornerChevron()` and `emitDoubleCornerChevron()` ([streetscape.ts](../../src/render/streetscape.ts)), add an opaque dark metal backing plate (`out.dark.push(...)`, `sx: 3.16`, `sy: 1.60`, `sz: 0.08`) offset `0.07 m` behind the illuminated chevron face (along `-panelForward`), OR switch the `signs` variant-4 panel to a single-sided front plane mounted on a dark structural frame.
  2. Verify the directional convention (`turnSign > 0` right turn → `>>>` pointing right; `turnSign < 0` left turn → `<<<` pointing left) across both `cityPlan.ts` ground chevrons and `kuroganeKit.ts` elevated chevrons.
- **Acceptance:** Straight-on chase shots of Kurogane `S2` exit, `S4a`/`S4c`, `S5b`, and Shinkai `skywaySweeper` show crisp directional `>>>` / `<<<` arrows with zero `X` cross-hatching.

### A2. Per-Course Gantry Control (Stop Shinkai Copy Leaking to C2+)
- **Files:** `src/track/route.ts`, `src/track/kuroganeRidgeDef.ts`, `src/render/cityPlan.ts`, `src/render/networkCity.ts`
- **Fix:**
  1. Add an optional field to `NetworkRouteDefinition` in [route.ts](../../src/track/route.ts):
     ```ts
     /** Optional override for ground-level guessed overhead gantries: false disables them; array restricts GantryVariant tiles. */
     guessedGantries?: false | readonly GantryVariant[];
     ```
  2. In `gantries()` ([cityPlan.ts](../../src/render/cityPlan.ts)), return `[]` immediately when `route.definition.guessedGantries === false`.
  3. In `emitPlan()` ([networkCity.ts](../../src/render/networkCity.ts)), when `Array.isArray(route.definition.guessedGantries)`, index into that list instead of hardcoding `((g.index * 2 + k) % 4)`.
  4. Set `guessedGantries: false` on `KUROGANE_RIDGE_TRACK` ([kuroganeRidgeDef.ts](../../src/track/kuroganeRidgeDef.ts)), keeping Kurogane's bespoke `J1_SPLIT` gantry (`14`/`13`), `S0` Causeway Gateway, and `J2_REJOIN` Transition Arch as its only overhead frames.
- **Protected invariant:** When `guessedGantries` is `undefined` (Shinkai Bay, fixtures), behavior and RNG consumption stay bit-identical.
- **Acceptance:** Zero `HARBOR EXPY` / `DOWNTOWN LOOP` / `MIDTOWN CTR` gantry boards appear anywhere on Kurogane Ridge; `test/cityPlan.test.ts` and `test/shinkaiBayRoute.test.ts` pass unchanged.

### A3. Volumetric Falloff for Kurogane Observatory Lighthouse Beam
- **Files:** `src/render/kuroganeMotion.ts`
- **Fix:**
  1. Replace the uniform-alpha `CylinderGeometry` in `buildLighthouseSweepGeo()` with a tapered cone (`radiusTop = 0.55`, `radiusBottom = 11.0`, `height = 140`, `radialSegments = 18`, `heightSegments = 6`, `openEnded = true`) carrying a **per-vertex `color` fade**: bright cyan (`#64f0ff`) at the Spire emitter tapering quadratically to pure black (`0, 0, 0`) over the final 60% of the beam length (with `AdditiveBlending`, RGB = 0 is 100% invisible, removing the hard circular end-cap completely).
  2. Switch `beamMat` to `vertexColors: true`, `opacity: 0.16`, `side: THREE.FrontSide` (single-sided avoids double-stacking the far cylinder wall when viewed from underneath), and apply subtle `onBeforeCompile` Fresnel edge-softening (`pow(abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.6)`) so the beam edges feather cleanly into the night sky.
  3. Gate beam visibility by `RENDER.nightGlow > 0.1` so it fades out cleanly in `daylight` and dims naturally in `goldenHour`/`dusk`.
- **Acceptance:** Viewed from `s5bCoastalTurn` looking up toward `HOTEL KUROGANE` and the Spire, the lighthouse sweep reads as a soft atmospheric light shaft fading into the bay mist with zero hard geometric termination.

### A4. Light & Sign the `J2_REJOIN` Transition Arch Ahead of `S4a`
- **Files:** `src/render/districtPasses/kuroganeRidge.ts`, `src/render/districtPasses/kuroganeArt.ts`
- **Fix:**
  1. Replace the solid `P.steelDark` crossbeam on `s3bSplitExit` (`u = 18 m`) with an open steel-truss portal frame matching `K1` Causeway Gateway's architectural language.
  2. Mount a wide illuminated fascia panel (`HAIRPIN AHEAD  <<<` / `S4 SWITCHBACK`) on the approaching-driver face (`-f.tx`, `-f.tz`) using the existing Kurogane canvas atlas (`kuroganeArt.ts`), plus subtle downward sodium wash pools (`batches.pools`) illuminating the flared `18 → 19 m` braking apron underneath.
- **Acceptance:** Approaching `J2_REJOIN` from either `ridgeUpper` or `ridgeLower`, the arch reads immediately as a readable racing landmark and braking cue for `S4a` rather than a dark silhouette.

### A5. Visual-Only One-Way Lane Paint Option for Shinkai Bay (Zero-Parity Path)
- **Files:** `src/track/route.ts`, `src/track/networkCityMesh.ts`, `src/track/shinkaiBayDef.ts`
- **Problem:** Shinkai Bay's `avenue4`, `street3`, `street3w`, and `hairpin4` still paint double-yellow oncoming dividers despite civilian traffic having been removed.
- **Fix (Lane 2 safe):**
  1. Add `paintOneWay?: boolean` on `NetworkRouteDefinition` (visual-only; read only by `networkCityMesh.ts` when generating road markings, never by physics, AI, or `NetworkRoute` lane metadata).
  2. When `paintOneWay: true`, `networkCityMesh.ts` renders dashed white lane dividers between all lanes and suppresses double-yellow oncoming centerlines while keeping crisp yellow outer kerb/shoulder lines.
  3. Set `paintOneWay: true` on `SHINKAI_BAY_TRACK` (preserving `test/shinkaiBayRoute.test.ts` lane definitions and keeping zero parity risk; if Part B later changes `SHINKAI_BAY_TRACK` lane directions to `direction: 1`, `paintOneWay` becomes redundant and can be removed).
- **Acceptance:** Akiba Tech Alley, Pier 7, and Waterfront Promenade read cleanly as multi-lane one-way street-racing corridors matching AI and player driving lines.

### A6. Shinkai Bay GPU Budget Trim (Optional Lane 2 Win)
- **Files:** `src/render/buildingGeometry.ts`, `src/render/networkCity.ts`
- **Target:** Bring Shinkai Bay's `2.25M` triangles / `4.19 ms` med closer to `<= 1.6M` tris / `<= 3.6 ms` med on 1080p High without altering street-level row-0 density or deterministic `cityPlan` seeds.
- **Levers:**
  1. Simplify `row === 2` distant skyline towers (far back-row silhouettes `> 45 m` from any road) to lower-segment crowns/fins (`skipRooftopMicroDetail = b.row === 2`).
  2. Ensure static distant skyline/harbour instanced meshes set accurate `boundingSphere` for frustum culling rather than disabling culling globally.
- **Gate:** Measure once before and after with `node scripts/gpu-profile.mjs --tracks c1-shinkai-bay --mode gpu --frames 120 --query gfx=high`; zero visual regression on `shinkaiBlvd`, `akibaWest`, or `waterfrontS`.

---

## 3. Part B — AI, Handling Compatibility & Route Polish (Lane 3)

**Rule:** Any edit in `src/ai/`, `src/car/`, `src/track/*Def.ts`, or `src/game/systems/` is **Lane 3 (Risky)**. Requires `npm run build`, `npm run test:full`, and `node scripts/parity.mjs --base <main>` once at the end. Must not alter flat-route `test/flatGolden.json` parity.

### B1. Car-Aware Competitive AI Cornering (Fix `breaker-gt` & Super Wall Grazes)
- **Files:** `src/ai/AIDriver.ts`, `src/ai/aiConfig.ts`
- **Diagnosis:** In `driveRival()`, `planningBudget` (`110` on `normal`, `129` on `hard`) assumes every car matches `DEFAULT_CAR` (`grip: 22`, `steerRateHigh: 1.15`). `breaker-gt` (`grip: 19`, `steerRateHigh: 1.09`) understeers wide into walls (`231` steps on Shinkai, `2` steps on Kurogane), and `vector-s` / `solstice-lm` carry slightly too much entry speed into Kurogane's `R = 26–29 m` hairpins (`2` steps).
- **Fix:**
  1. Only on `this.competitive === true` (so flat-route reference AI and `flatGolden.json` stay bit-exact), scale `planningBudget` by a clamped physical cornering capability factor derived from `car.stats`:
     ```ts
     const gripScale = Math.min(1.06, Math.max(0.72, (car.stats.grip / 22) * (car.stats.steerRateHigh / 1.15)));
     ```
  2. When `car.stats.grip < 21`, add a small dynamic outside-wall buffer (`+0.35 m` clamped to road half-width) on corners with `|k| > 0.022` (`R < 45 m`).
- **Verification:** Add/run a 6-car solo telemetry test across all `ROSTER` cars on both `c1-shinkai-bay` and `c2-kurogane-ridge` confirming **0 wall impacts and 0 resets** for every car (`shinkai-rs`, `kanjo-r`, `breaker-gt`, `strada-evo`, `vector-s`, `solstice-lm`) on `easy`, `normal`, and `hard`.

### B2. Bounded Competitive AI Handbrake Drift on Tight Hairpins (`R <= 32 m`)
- **Files:** `src/ai/AIDriver.ts`, `src/ai/aiConfig.ts`
- **Diagnosis:** AI rivals never trigger `handbrake`, leaving `0.00 s` of drift across the entire lap even on Kurogane's `S4a` (`R = 26 m`) and `S4c` (`R = 29 m`) hairpins where drift beats grip.
- **Fix:**
  1. Add opt-in config keys on `COMPETITIVE_AI` (`driftMinCurv: 0.030`, `driftMinSpeed: 28`, `driftMaxAngle: 0.42`, `driftHoldMax: 0.55`), disabled on non-competitive / flat-route AI (`parity` untouched).
  2. In `driveRival()`, when `!closeRacing`, `grounded`, `|nearC| >= driftMinCurv`, `v >= driftMinSpeed`, heading error `|angle| > 0.14`, and lateral wall clearance `>= 4.5 m`, pulse `o.handbrake = true` until `Math.abs(car.slipAngle) >= 0.24` or timer expires, then release and counter-steer cleanly on throttle.
  3. Add deterministic reset of drift timer/state inside `AIDriver.reset()`.
- **Verification:** Confirm rivals visibly drift `S4a`/`S4c` (`driftSecL2 > 0.4 s` on Kurogane), remain `0` wall hits and `0` rival contacts across 3 seeds, and stay deterministic after `reset(false)`.

### B3. Owner Decision: Resolve Shinkai Bay's `midtownBranch` UX Trap
- **Context:** `midtownBranch` (`247.9 m`) skips `553.1 m` of Akiba/Station (`305.2 m` shorter). Keeping it open as a `WRONG WAY` trap made sense only as a Phase 4 civilian-traffic branch.
- **Recommended Option (B3-1 — Barricade Off-Route Entry):**
  - Convert `J2`'s east exit onto `midtownBranch` into a blocked street arm (`blockerStyle: 'roadworks'`, `barricadeSetback: 2.5 m`) with bold `<<<` T-wall chevrons guiding the driver left onto `akibaNorth`, while keeping the visual street receding behind the barricade for city depth.
  - Update `test/shinkaiBay.test.ts` and `test/shinkaiBayRoute.test.ts` to reflect the barricaded arm (and retain strict-checkpoint unit coverage in `test/legalSplits.test.ts` / `test/junctions.test.ts`).
- **Alternative Option (B3-2 — Keep Strict Trap as Future Mode Hook):**
  - Keep `midtownBranch` open for a future Open-Checkpoint / Free-Roam mode (`G5`), and only improve `J2` visual warnings (add bright pulsing amber chevron bollards narrowing the off-route throat without closing it).

### B4. Optional Kurogane `s5BridgeJump` Airtime Tune
- **Files:** `src/track/kuroganeRidgeDef.ts`, `docs/tracks/city-circuit-2/plan.svg` (via `scripts/plan-course-2.mjs`)
- **Adjustment:** Increase `s5BridgeJump`'s ramp up-grade slightly from `+6.0%` to `+7.5%` (keeping `R_crest = 22 m`, `y_start = 10.0 m`, `y_end = 0.0 m`, and recalculating `descLen` analytically for exact `< 1e-12 m` closure) so unboosted solo laps reach `~1.05–1.18 s` airtime while boosted `Solstice LM` still lands with `>= 95 m` of braking runout before `s5bCoastalTurn` (`R = 32 m`).
- **Gate:** Must pass `node scripts/plan-course-2.mjs` and `test/kuroganeRidgeRoute.test.ts` (boosted `s5BridgeJump` braking test) with `0` wall hits.

---

## 4. Verification & Acceptance Checklist

### Part A (Lane 2)
- [ ] `npm run build` passes cleanly.
- [ ] `npm test` passes once on final code (`test/shinkaiBayRoute.test.ts`, `test/kuroganeRidgeRoute.test.ts`, `test/kuroganeKit.test.ts`, `test/cityPlan.test.ts`, `test/disposeScene.test.ts`).
- [ ] Inspect 3 muted 1080p High screenshots (`?mute&seed=1234&gfx=high`):
  1. Kurogane `s5bCoastalTurn` — no Shinkai gantry copy, soft volumetric lighthouse sweep, crisp `<<<` chevrons.
  2. Kurogane `s3bSplitExit` / `J2_REJOIN` — lit warning portal framing `S4a`.
  3. Shinkai `akibaWest` / `waterfrontS` — clean one-way lane paint, zero `XXX` chevron bleed.
- [ ] Spot-check `daylight` and `gfx=low` on Kurogane to confirm lighthouse beam hides cleanly in daylight and backing plates render cleanly on Low.
- [ ] Run `scripts/gpu-profile.mjs` once on `c1-shinkai-bay,c2-kurogane-ridge` (`gfx=high`) to verify no regression (`<= +5%` on Kurogane; improvement on Shinkai if A6 included).

### Part B (Lane 3)
- [ ] `npm run build` passes cleanly.
- [ ] `npm run test:full` passes once on final code (including all 6-car `ROSTER` solo zero-wall checks).
- [ ] `node scripts/parity.mjs --base <main-checkout>` passes bit-exact (`flatGolden.json` unchanged).
- [ ] Add one summary line to [docs/ROADMAP.md](../ROADMAP.md).
