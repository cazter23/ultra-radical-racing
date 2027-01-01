# Roadside identity overhaul

## Prompt for the implementation agent

Make each circuit recognizable from a cropped view of the roadside with the HUD, asphalt and skyline hidden. Focus on the first 15 metres beyond the driving surface. A driver should feel the difference between a mountain pass and a shopping street even at speed.

**First assignment — audit all eight circuits, then implement and verify C2 and C7 only.** Stop for visual review before expanding. Follow AGENTS.md. Leave commits and pushes to the owner.

### 1. Audit before editing

- Work in an isolated copy of the current game. Keep the latest road work intact. At handoff, `src/track/circuitBarrierThemes.ts` and `src/track/networkBarrierMesh.ts` contain an unapproved eight-track prototype. For those two files only, use the versions from `f7bcbef` in the copy after checking for newer work. Leave the shared checkout untouched. Record the baseline used.
- Open each circuit with `?mute&autopilot&seed=1234&rivals=0&track=<id>`. Inspect a straight, a bend and a district transition from chase view. Record one specific weak location per track, what already works there and what to remove or replace. Save pilot camera positions for comparison.
- Check existing district passes, barrier overrides and scenery placement before adding assets. Look for repeated wall heights, identical treatment on both sides, bare ground behind rails and scenery hidden by barriers.

### 2. Rebuild the pilot edges

| Location | Direction |
| --- | --- |
| C2 Kurogane · `s2CliffGallery` | On the uphill side, run a drainage channel along damp retaining stone. Let exposed rock and ferns interrupt the masonry. Keep the drop side open behind galvanized rail. |
| C2 · `s4aSwitchback1` through `s4cSwitchback2` | Tighten the rock cut on entry, then reveal the valley on exit. Place marker poles selectively on exposed bends. Preserve chevrons and views across stacked roads. |
| C2 · `s5bCoastalTurn` | Thin the vegetation and open a long coastal view. Use weathered rail and sparse wind-shaped planting. |
| C7 Sakuragi · `s0TramAve` and `s1OldTownEast` | Bring paving to the shop thresholds. Give the collision line a low stone base with open timber railing. Frame shop entrances with short runs of planters and lanterns. |
| C7 · `s1MarketApproach` | Group awnings, crates and bicycles by storefront. Leave quieter gaps and clear views into the junction. |
| C7 · `s5DrawbridgeJump` and `s6CanalReturn` | Transition from functional bridge hardware to stone coping, waterside posts and garden walls. Reveal the water between clusters. Keep takeoff and landing visible. |

### 3. Connect the scenery

Follow each pilot lap through the remaining sections and both branches. Join kerbs to verges, paths or retaining walls without gaps. Finish rail ends, seat posts on slopes and make changes in material coincide with real boundaries such as bridge abutments. Keep every collision boundary visually legible. Remove redundant props before adding more.

### 4. Polish and verify

- Use existing city and harbour batches, seeded build-time placement and race disposal. Keep changes local to the pilot circuits. Other circuits borrow the same barrier themes. Preserve route geometry, colliders, handling, road surfaces and markings.
- Check daylight and night in motion, low and high graphics, and a split view. Inspect junctions, jumps and stacked decks for clipping, shimmer, floating props and false openings. Keep the important silhouettes on low.
- Follow Lane 2 checks. Add focused coverage for placement and isolation, run touched tests, then `npm test` once. Measure final draw calls, triangles and median GPU time against the same baseline views and settings. Target no new draw calls and under 2% GPU overhead. Flag inconclusive measurements.
- Return the eight audit findings, up to three inspected screenshots with one-line verdicts, test results and performance deltas. Include one ordinary stretch per pilot where the roadside alone identifies the place. Flag anything still generic.

### 5. Later pairs after pilot review

1. **C1 Shinkai Bay / C6 Tatsumi Wangan** — landscaped waterfront promenades and illuminated glass against long expressway sightlines, acoustic screens and emergency bays.
2. **C3 Minato Interchange / C8 Kazan Steelworks** — open freight aprons, loading docks and fenced yards against enclosed pipe corridors, grated walks and furnace light.
3. **C4 Arashi Dam / C5 Yotsuba Metro** — massive spillway piers and exposed reservoir overlooks against tiled station entrances, pedestrian activity and overhead transit structures.

Repeat the pilot checks for each pair. Finish with a cross-circuit review of ordinary roadside views in the same lighting.
