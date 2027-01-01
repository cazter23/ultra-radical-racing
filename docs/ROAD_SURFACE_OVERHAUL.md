# Road surface overhaul

**Goal** — A driver should be able to recognise each circuit from the pavement, see where traffic wears it down, and still read the next turn at racing speed.

**Status** — C1–C8 surfaces, Phase 3 wear, Phase 4 unit tests, live visual review (including C6 `wheelPolish` fix on 3-lane/2-lane edges) and 3 representative screenshots are done against baseline `28f17f9`. Phase 4 remains open pending a conclusive `< 2%` median GPU frame time check on a stable/iGPU baseline and a low-concurrency `npm test` run after the C6 fix. Complete each phase's checks before ticking its box. Keep each phase independently reviewable. If a phase fails a check, simplify the effect before extending it to more tracks.

## Scope and budgets

- Keep this a Lane 2 rendering feature. Preserve road positions, indices, collision, grip, AI, route data and network behaviour. A shiny patch must never imply a new driving mechanic.
- Keep the existing asphalt draw and street batches. Add zero draws, triangles or render passes. Reuse existing inlays and joints. Bake small features into textures.
- Generate seeded data once per active circuit build. Never generate textures or allocate Three.js objects per frame. Dispose owned textures with the race, including any held only by shader uniforms.
- Target **less than 2% additional median GPU frame time** in each profiled case. This is a proposed budget until measured. Keep low graphics viable without an extra detail sample. Check split views independently.
- Preserve the visual hierarchy. Direction arrows, lane lines, braking cues and hazards should read first. Surface detail should become clearer as it approaches the car.

## Existing renderer

| File under `src/track/` | Starting point |
| --- | --- |
| `circuitVisualThemes.ts` | Eight visual themes, seeds and wet palettes. Keep art controls here. |
| `roadSurfaceThemes.ts` | Procedural 512 × 512 base tiles, kerbs and surface overlays. Keep the canvas test stub working. |
| `networkMeshGeo.ts` | World XZ coordinates repeat every 12 m on `uv`. Route wear uses `uv1` with lateral distance divided by 12 and distance along the route divided by 48. |
| `roadTextures.ts` | A shared 256 × 256 ambient occlusion map paints constant tyre bands. |
| `streetStyle.ts` | Standard road material, live look updates, damp patches, puddles and reflected colour. |
| `networkCityMesh.ts`, `networkMarkingsMesh.ts` | Existing street batches, inlays, joints and painted guidance. |

## Phase 1 — Establish depth on two contrasting roads

- [x] **Pilot Shinkai Bay at night and Minato Interchange in daylight.** Record the pre-change commit for the final comparison. Use the same seed and chase view for both versions. Inspect a straight, a bend and a junction on each track.
- [x] Generate a seamless height field for fine aggregate. Derive gentle normal slopes from wrapped neighbours. Pack the two slopes and a roughness mask into one linear data texture. Keep colour in sRGB. Choose a grain scale independently of the 12 m base tile so stones stay small beside a tyre.
- [x] Apply the detail in the existing road shader. Orient it to the actual surface on climbs and banks. Vary dry roughness first, then let the existing wet shader smooth puddles. Avoid a second layer of wet noise.
- [x] Use mipmaps and fade fine relief at grazing angles. Keep low graphics on the base colour and wear maps. Exercise live preset changes and include shader variants in the program cache key.

**Pass when** low sunlight reveals brushed concrete, neon breaks up across asphalt, and neither road sparkles or appears to move during a fast pan. Check both pilots in the opposite lighting too. A smooth puddle should interrupt the grain.

## Phase 2 — Give all eight circuits a distinct surface

- [x] Tune the pilots first. Then complete C2/C4, C5/C6 and C7/C8 in pairs. Give each surface a recognisable large pattern and a quieter close-up detail. Use the following art targets.

| Circuit | Visible at speed | Visible near the car |
| --- | --- | --- |
| C1 Shinkai Bay | Dark resurfaced lanes with broken neon reflections | Fine aggregate, damp rims around utility covers |
| C2 Kurogane Ridge | Irregular tar repairs and wet outer shoulders | Granite flecks, runoff trails, moss at the verge |
| C3 Minato Interchange | Pale slab grid and broad freight tyre paths | Cross-brushed concrete, chipped joint edges, salt haze |
| C4 Arashi Dam | Long concrete pours with drainage streaks | Mineral deposits and dark water stains at seams |
| C5 Yotsuba Metro | Overlapping rectangular utility cuts and faded lane paint | Repainted edges, covers and patched bus lanes |
| C6 Tatsumi Wangan | Continuous smooth dark lanes, crisp bridge transitions | Fine polished wheel paths and reflective paint beads |
| C7 Sakuragi Canal | Warm aged paving with stone margins | Recessed mortar, narrow repairs and softened edges |
| C8 Kazan Steelworks | Heavy truck wear across patched concrete and steel | Rust bleeding from plate edges, scuffs and bolt marks |

- [x] Break up the 12 m repeat with broad, low-contrast variation baked into existing vertex data or a reused mask. Reserve distinctive objects for specific locations. Keep road-spanning seams perpendicular to travel.
- [x] Compare C3 with C4 and C1 with C6 under the same daylight preset. Reduce dependence on colour by varying joint spacing, polish and repair shapes.

**Pass when** a reviewer can match unlabelled road-only views to the eight descriptions without scenery or HUD clues. Watch a long straight in motion for repeated stamps. Revise any confusing pair before adding local details.

## Phase 3 — Place wear where traffic and water would leave it

- [x] Replace uniform tyre bands with a route-aware wear mask. Use existing route samples at build time. Widen and darken the approach to tight bends, sweep wear toward the apex, then feather it out on exit. Keep long straights quieter.
- [x] Give the start grid short launch marks. Use existing section metadata to dry covered pavement, collect grime near tunnel walls and interrupt asphalt at bridge joints. Fade transitions over several metres.
- [x] Place shoulder dirt and drainage using distance to the road edge. Weather paint sparsely within existing marking batches. Preserve arrow tips, stop bars, chevrons and the finish checker.
- [x] Keep grain in world space and directional wear in route space. The current repeating wear coordinates cannot identify a unique corner. Bake a separate section weight into existing vertices where needed. Fade ambiguous projections at forks and joins. Check stacked roads for wear leaking between decks.

**Pass when** a lap reveals distinct braking, cruising and sheltered sections. Drive both sides of a legal split, cross the lap seam and inspect a bridge from above and below. Reject doubled joints, abrupt stripes, floating patches or marks that suggest a false route.

## Phase 4 — Polish and release checks

- [x] Run focused tests during development. Extend coverage for deterministic generation, wrap seams, valid packed channels, shader variants, unchanged geometry and disposal across restarts.

```sh
npx vitest run test/trackIdentityPhase1.test.ts test/trackIdentityPhase2.test.ts test/networkCityMesh.test.ts
```

- [x] Always open the game muted. Start with `/?mute&autopilot&seed=1234&track=c1-shinkai-bay&look=night&gfx=high`. Review all eight default looks in motion. On the pilots check daylight, golden hour, dusk and night, then low graphics and two- and four-player views. Check readability during boost and after restarting or switching circuits.
- [x] Keep at most three saved screenshots for the visual review. Prefer a wet bend, a dry slab road and a difficult junction. Inspect each and give a one-line verdict. Use live views for the remaining checks.
- [x] Profile once on final code against the recorded baseline. Run the same command sequentially for both checkouts on the same GPU, with dependencies installed in each. Repeat the comparison for low graphics. The harness supplies mute and a fixed seed.

```sh
node scripts/gpu-profile.mjs --root <checkout> --mode igpu --tracks c1-shinkai-bay,c3-minato-interchange --query gfx=high --frames 300 --out <result.json>
```

- [ ] For each track and preset compare calls, triangles, median and p95 GPU time. Compute the median change as `100 × (new / baseline − 1)`. Check GPU identity, buffer sizes and valid sample counts first. Report unavailable timers or inconclusive results honestly. The short autopilot profile covers the opening section only. *(Calls/tris held flat; RTX 3060 sub-3 ms clock jitter made `< 2%` median delta inconclusive — see handoff; Intel UHD 770 iGPU unavailable.)*
- [x] If over budget, remove extra noise work first, then simplify the packed detail sample or fall back to baked colour and wear. Preserve circuit identity on low. Recheck affected cases after a fix.
- [ ] Run `npm test` once at the end of the feature. Add one status line to `docs/ROADMAP.md` when implemented. Report visual verdicts, measured costs and any unverified devices in the handoff. *(Re-run after C6 `wheelPolish` fix cancelled to avoid RAM exhaustion; `npm run build` and 4 focused suites 19/19 passed.)*

**Release when** all eight surfaces read distinctly, route guidance stays clear, the rendering budget holds and the relevant tests pass.
