# Kurogane Ridge: visual parity correction spec

Status: proposed implementation specification; no art or game changes made by this document.
Reference: current local implementation, reviewed 2026-12-14. Primary look: Night.
Implementation lane: **2 — Feature**, restricted to rendering and visual placement.

## 1. Problem and required outcome

The [district plan](DISTRICTS.md) has already been implemented. The resulting circuit still falls below Shinkai Bay's visual standard. This is a correction pass on that completed work, not a request to implement K0–K7 again or add another inventory of district assets.

Shinkai's advantage is consistent composition at driving height: readable street-facing buildings, close detail that establishes scale, districts that look different, and landmarks supported by their surroundings. Kurogane has the necessary headline assets, including the bridge, gallery, village and coastal hotels, but too much of their intended character disappears from the chase camera.

**Required outcome:** Kurogane must read as a connected coastal mountain place throughout a lap, with the same level of visual finish as Shinkai. A player should recognize the climb, cliff gallery, ridge, terraced village and promenade without labels. Preserve Kurogane's own architecture and open views; parity does not require Shinkai's building density everywhere.

Asset existence, object counts, successful zoning tests and attractive promotional camera angles are not evidence of visual parity. The normal chase view is the acceptance surface.

## 2. Evidence and limits

The review used matching Night / High settings, muted, with road-level chase views of Shinkai Boulevard, Akiba, Bay Tunnel, Skyway and waterfront, and Kurogane's causeway, climb, gallery, ridge, switchbacks, bridge and promenade. It included the uncommitted Kurogane district implementation in the current workspace.

Observed failures:

- The climb and gallery expose large, nearly black wall masses. They obscure the shape and scale of the mountain rather than describing it.
- Tall, bright, repetitive glass towers dominate several ridge and village views. The visual transition away from the city is weak.
- The village reads largely as dark boxes with horizontal light strips. Roofs, individual floors, entrances and terrace connections do not establish a convincing hillside settlement.
- Several promenade buildings have the same dark-box / luminous-band appearance; their hotel and café uses are weak from the road.
- Bright window grids and strong cyan road reflections compete with terrain, small buildings and the route ahead.
- The cable-stayed bridge is a successful anchor. It needs a better composed approach more than additional decoration.

These are visual observations, not confirmed code diagnoses. The earlier review did not validate alternate looks, Low graphics, performance or a full race in motion. Implementation must close those gaps without claiming the earlier review covered them.

## 3. Scope and protected behavior

In scope:

- Kurogane terrain and retaining structures; local skyline placement and styling.
- Existing village, gallery, paddock and promenade assets, including replacement where necessary.
- Kurogane material response, local light treatment, facade articulation, signs and foreground detail.
- Reservations, height caps and suppression footprints used only for scenery.
- Focused tests for placement, emitted geometry, determinism and resource ownership.

Out of scope:

- Road centerlines, widths, profiles, elevation, barriers, jump or landing geometry, bay polygon and water level.
- Split topology, canonical progress, checkpoints, race rules, colliders, traffic, AI, handling or camera behavior.
- Shinkai art changes, shared look-preset retuning, global bloom/exposure changes, menu/Atlas work and poster refreshes.
- New game systems, dependencies, dynamic crowds or additional hero animations.

Keep the existing bridge, observatory, transit and moving elements unless a small visual integration fix is needed. Do not spend this pass increasing their complexity while the surroundings fail.

## 4. Art direction and visual hierarchy

Keep the existing coastal volcanic / near-future identity. Basalt and concrete carry the landforms; timber, plaster and warm interiors distinguish inhabited terraces; cyan supports infrastructure; amber identifies occupied places; magenta is occasional punctuation.

Each important driving view needs three readable layers:

1. Foreground: barrier, retaining edge, doorway, lamp or stair that establishes scale beside the car.
2. Midground: a recognizable landform, building group or infrastructure structure.
3. Background: a composed bay, skyline, ridge silhouette or landmark.

The road edge, braking cues and split instructions must remain legible before decorative signs. Windows should retain mullions and dark intervals. Neon should accent structure rather than substitute for it. Dark areas are welcome when their silhouette and adjoining surfaces still explain what is there.

## 5. Required correction packages

### P0-A. Make the ridge read as terrain

Applies to `s1ViaductClimb`, `s2CliffGallery`, and visible land supporting the ridge and S4 terraces.

- Replace or reshape the dominant wall-like masses into connected, irregular landforms. Use a few large facets, projecting ledges, recessed faces and stepped contours before adding small detail.
- Distinguish natural rock from engineered retaining walls. Rock must not look like stacked rectangular office blocks; concrete must have a structural purpose and termination.
- Ground landforms below their visible base. Blend gallery roof, portal, cliff and retaining structures into one believable cut through the hillside.
- Use restrained surface-value variation and local fill or baked shading to retain major planes at Night. An emissive outline around an otherwise black slab does not satisfy this requirement.
- Add sparse vegetation in plausible pockets and terrace edges. Keep it outside the road envelope and protected views.

Acceptance:

- From the climb, at least three distinguishable depth planes explain the roadside mountain: near retaining edge, rock slope, upper silhouette. The road-facing mass has visible breaks in contour and surface value.
- Inside the gallery, columns and roof read as a structure cut into the land; openings expose a bay vista rather than a nearby wall of towers.
- The same landform remains believable in Daylight, with no exposed underside, floating ledge, repeated box staircase silhouette or abrupt ungrounded end.

### P0-B. Recompose the skyline around actual camera views

Applies to the gallery bay side, `s3aRidgeClimb`, both split branches, S4 and the promenade.

- Keep the inner-bay downtown cluster as the main concentration of tall buildings. Thin, lower, restyle or relocate scenery towers that dominate mountain and village foregrounds.
- Adjust suppression and height-cap regions using the compiled road frames and real views. Existing rectangles and passing height-cap tests are starting data, not proof that the composition works.
- Check whole building footprints and emitted height, including roofs, crowns, antennae and signs. Testing only the lot center or planned body height is insufficient.
- Vary the retained skyline's height, spacing, silhouette and lit-window pattern. Avoid a continuous band of equally bright patterned towers around every bend.
- Preserve open sightlines through the gallery, across the ridge, out of S4c toward the bridge, and along the bridge toward the observatory.

Acceptance:

- On both split branches, terrain, bay and the elevated expressway establish the ridge setting. Nearby skyscrapers do not form the primary street wall.
- At both switchbacks, terraced buildings and their supporting landform dominate the immediate roadside. Towers appear as a distinct background city rather than growing through the village.
- The bridge approach reveals recognizable pylons and cable geometry before entering the span; new scenery does not hide the observatory on the bridge approach to the jump.

### P0-C. Turn the village into readable architecture

Applies to `s4aSwitchback1`, `s4bChute`, `s4cSwitchback2`.

- Refine or replace existing building shells before adding more lots. Establish discrete window bays, visible entrances, roof edges, balconies or awnings, and a plausible relationship between floors.
- Use at least three related facade compositions: residential terrace, corner shop and tuning/workshop frontage. Vary footprint and roofline without losing a coherent village palette.
- Replace unbroken luminous facade strips with individual glazed openings, dark divisions and selective warm occupancy. Keep enough solid facade visible at Night to read the building volume.
- Connect terraces visually with retaining walls, stairs, landings and handrails. Entrances must meet an accessible surface; buildings must sit on land or a credible plinth.
- Face the articulated facade and signs toward the road and approaching traffic. Verify both sides independently using the project's right-vector convention; do not assume a shared sign or facade offset works on both sides.
- Add a small amount of street-level detail at visible entries, such as a shutter, planter, vending machine or workshop equipment. Detail behind a blank road-facing wall does not count.

Acceptance:

- Across the S4 sequence, all three facade types are recognizable from the normal chase view; every switchback has a readable inhabited frontage or terrace connection in its immediate surroundings.
- On the chute, building floors and steps make the descent visually apparent. A line of black boxes with glowing stripes is a failure even if every planned building exists.
- Door openings are approximately 2–2.4 m tall and storeys approximately 2.8–3.5 m; compare them against the roughly 3 m × 2.2 m car. Larger workshop doors must read as deliberate exceptions.
- Grounding, facade direction and depth remain correct in Daylight and on Low.

### P1-D. Finish the promenade and paddock at driving height

Applies to `s0Causeway`, `s5bCoastalTurn`, `s6Promenade`.

- Retain the open seaward side. Compose hotels and cafés on the landward side into a varied, connected frontage with visible lobby doors, window bays, balcony depth and occasional canopy or terrace seating.
- Make the causeway's existing garage openings, canopies and crew identities readable. Fix visibility and lighting before adding more parked cars or spectators.
- Use a few close objects to establish distance and motion: railings, planters, bollards or lamps. Avoid uniform clutter along the entire shore.
- Integrate the marina and observatory headland into the coastline without filling the bridge reveal or adding structures in water unintentionally.

Acceptance:

- At least two different promenade frontage types read as hotel/lobby and café/terrace from the road. Upper floors have recognizable window and balcony organization, not only horizontal light bands.
- On the causeway, the paddock reads as a place where cars are serviced and people gather, while the bay and race direction remain clear.
- The coast remains visually open; the village and promenade are distinguishable by architecture as well as sign colors.

### P1-E. Balance materials and light locally

- Fix Kurogane surface values and facade brightness locally. Do not compensate with global exposure, shared neon brightness or shared look changes that alter Shinkai.
- Keep dark/light breaks in tower windows and legible rock/concrete planes. Reduce the most distracting repetitive window brightness and broad cyan reflection patches.
- Verify that intended roughness, metalness and emissive choices actually reach the emitted material. The kit's combined structure mesh uses a shared material; authoring a color or a builder surface entry alone does not prove a distinct finish is rendered.
- Prefer vertex shading, existing pools, batched accents and material variation. Do not introduce a light per doorway, rock or building, or any new shadow-casting light.
- Make each treatment respond to the selected look. Warm interiors can remain occupied by day, but daylight facades must not depend on bloom to reveal their structure.

Acceptance:

- Road markings, chevrons and fork instructions remain distinct at approach speed, with bloom enabled.
- Mountain contours and residential facades remain readable beside bright infrastructure. Decorative windows do not overwhelm the primary subject of the view.
- Daylight contains solid materials and glazing rather than flat luminous panels; Night retains its dark coastal atmosphere.

## 6. Implementation approach and boundaries

Begin with the current files, including untracked district files. Preserve unrelated work. Do not reset, clean, stash away or replace the completed district implementation with an earlier commit.

Likely touch points:

| Area | Existing files and responsibility |
| --- | --- |
| Terrain / gallery / structures | `src/render/kuroganeKit.ts`, `src/render/districtPasses/kuroganeRidge.ts` |
| Village / coast / paddock | `src/render/districtPasses/kuroganeVillage.ts`, `kuroganeCoast.ts`, `kuroganePaddock.ts` |
| Local palette / placement | `src/render/districtPasses/kuroganeCommon.ts`, `kuroganePlan.ts` |
| Visual-only area metadata | `src/track/kuroganeRidgeDef.ts`, restricted to scenery zoning metadata |
| Shared planner / emitter, if required | `src/render/cityPlan.ts`, `cityPlanning.ts`, `networkCity.ts`; keep changes narrow and Kurogane-specific |
| Existing validation | `test/kuroganeKit.test.ts`, `cityPlan.test.ts`, `networkCityMesh.test.ts`, `disposeScene.test.ts` |

Audit planner-to-emitter behavior before adding content: actual accepted lots, skipped placements, full extents, facade orientation and height relative to the road. Diagnose why existing authored work disappears or loses character. Treat these as investigation targets, not assumed bugs.

Reuse `CityBatches`, `Harbour` and the existing decorator path. Local helpers are appropriate; avoid a new general terrain engine or track format. Keep new files below about 800 lines and functions below about 150 lines. Keep imported planning/config modules Node-safe.

Use stable local seeded variation without changing Shinkai's planning or styling RNG consumption. Avoid per-frame allocations. Dispose all new geometry, materials and textures through the existing race ownership path. New mutable animation state is unnecessary; if introduced, it must reset on every reuse path.

Low must retain the terrain silhouette, facade identity, terrace connections and navigation cues. Remove small props, secondary window detail and minor foliage first. Do not solve the budget by deleting the features that make the place recognizable.

## 7. Work sequence and stop rules

1. Preserve the current baseline and reproduce the listed visual failures. Inspect the existing pipeline; identify fixes versus necessary replacement.
2. Complete P0-A and P0-B together. Inspect the climb, gallery, both split branches and S4 before adding facade detail. Correct composition until terrain and village plots have room to read.
3. Complete P0-C on the existing village. Resolve orientation, grounding, scale and facade legibility before adding props.
4. Complete P1-D and P1-E, then inspect one continuous lap for abrupt transitions and repeated patterns.
5. Validate, collect limited final evidence and report remaining gaps candidly.

Do not mark a package complete because its code, asset count or unit test exists. If the requested visual result is still absent, continue correcting that package. Do not broaden into menu polish, new landmarks or simulation changes to make progress elsewhere.

## 8. Verification and acceptance

### Visual review protocol

- Always include `mute`. Use a fixed car, paint and seed for comparisons. Start with `?track=c2-kurogane-ridge&autopilot&mute&seed=1234&look=night&gfx=high`.
- Judge Night / High first against Shinkai under the same viewport, car, seed and look. Use Shinkai Boulevard / Akiba for street finish, Bay Tunnel for structural legibility, and its waterfront for landmark composition. Do not try to match its density in mountain areas.
- Use normal chase framing, through the post-fx composer, without changing FOV, exposure or hiding weak areas behind a cinematic camera. Move cars only with `placeAt`; derive positions from current edge IDs, not old approximate canonical distances.
- Inspect the climb, gallery openings, both split paths, both switchbacks, chute, bridge approach/jump sightline, coastal turn, promenade and causeway. Watch a continuous lap including each split path across separate passes.
- Spot-check `night`, `dusk`, `goldenHour`, `daylight` on both High and Low at the climb, village and promenade. A still image check does not replace the moving lap.
- Save no more than three final screenshots: Night climb/gallery terrain, Night village with background skyline, and Daylight promenade. Inspect each saved image and give it a one-line verdict covering identity, scale, grounding and route clarity. Review other views live; keep screenshot and measurement logs in the final report, not repo docs.

### Automated checks

- Run `npm run build` and relevant touched test files while working. Extend existing geometry/placement checks where useful: full footprint and emitted height against protected zones, road/overhead clearance, deterministic local variation and disposal of any new resources. Do not use object-count tests as a substitute for visual review.
- Run `npm test` once on final code. Do not loosen clearance or handling thresholds, change `test/flatGolden.json`, or regenerate goldens.
- Simulation and track geometry changes are outside this spec. If they become necessary, stop that expansion and report the reason; they require a separate scope decision and the full simulation/parity checks specified in `AGENTS.md`.
- Confirm Shinkai's seeded city output remains unchanged if shared planning/emission code is touched. Retain existing exact expectations; add a focused invariant only where it protects a real shared-path risk.
- Inspect restart and switching between the two tracks for missing assets, duplicate scenery and stale resources. No new console errors.

### Performance guardrails

Keep existing batching and quality gates. Add no new shadow-casting lights and no per-frame geometry/material creation. Consolidate replacement scenery rather than leaving hidden duplicate structures allocated.

For this implementation, explicitly perform one before/after GPU comparison on the same available adapter, resolution, seed and track path, for High and Low. Reuse a trustworthy current baseline if available; otherwise record it once before edits. Profile final code once per preset. Target no more than a 10% increase in median or p95 render GPU time over the current Kurogane baseline. This is an incremental regression budget, not a claim about existing performance or a comparison against Shinkai's different scene.

Use the existing GPU harness where applicable, and include at least the corrected climb and village in the sampled path; its default short opening run alone does not exercise them. If GPU timer support or a comparable baseline is unavailable, report the missing performance evidence explicitly. Do not invent FPS or treat that check as passed.

### Definition of done

All required package acceptance criteria pass in the player camera; the multi-look/quality checks pass; gameplay geometry and simulation remain unchanged; Shinkai is unchanged; automated checks pass; resources survive restart/track switching; performance meets the regression budget or is explicitly left unverified for owner review.

The handoff report must state the visual problems actually corrected, exact files changed, checks and screenshot verdicts, measured or unavailable performance evidence, and any remaining criterion that fails. Add one ROADMAP status line after implementation. Update ARCHITECTURE only if a module is added or its responsibility changes. Do not claim visual parity solely because tests pass.
