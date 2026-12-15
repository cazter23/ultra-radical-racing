# Agent brief: correct Kurogane's visual parity gap

Implement [VISUAL-PARITY.md](VISUAL-PARITY.md). Read the repository `AGENTS.md` first. This is **Lane 2, rendering and scenery placement only**.

## Context you must retain

The previous [district plan](DISTRICTS.md) was already implemented. The current result is the baseline being criticized. Do not implement that plan again, recap its asset checklist as a solution, or treat existing district assets as missing merely because they read poorly.

Shinkai currently looks more finished from the chase camera. Kurogane has a strong bridge, but large black cliff masses, intrusive bright procedural towers, village buildings that read as dark boxes with light strips, and weak promenade frontages. Fix what the player sees. Adding more unseen assets is not success.

The workspace contains substantial unrelated and uncommitted work, including the completed Kurogane district files. Inspect status before editing and preserve it. Use one task branch where possible without discarding that working-tree baseline. Do not commit or push unless asked.

## Required work, in order

1. Reproduce the failures at Night / High, muted, seed 1234. Audit accepted/skipped placements, emitted geometry, road-facing facade orientation and material response. Do not assume the existing tests prove the rendered result.
2. Correct the climb/gallery landforms and skyline together: visible rock planes and grounded terrain; open gallery bay views; a background downtown cluster rather than towers crowding the mountain and village.
3. Correct the S4 village: distinct residential, shop and workshop frontages, discrete windows and entrances, varied rooflines, visible terrace/stair connections and believable car-relative scale.
4. Finish existing promenade hotels/cafés and paddock visibility. Preserve the open coast and successful bridge/observatory landmarks.
5. Balance light locally: readable dark surfaces, restrained tower windows and cyan reflections, warm occupied spaces, clear navigation. Preserve the look of Shinkai and the shared presets.

Likely files are `src/render/kuroganeKit.ts`, `src/render/districtPasses/kurogane{Ridge,Village,Coast,Paddock,Common,Plan}.ts`. Use narrow shared planner/emitter changes only when needed. `src/track/kuroganeRidgeDef.ts` may change only for visual scenery metadata, not road geometry, topology, water or simulation data.

## Boundaries

- No handling, camera, AI, traffic, colliders, road/elevation/jump changes, split logic or race-rule changes.
- No global exposure/bloom fix, Shinkai redesign, Atlas/poster work, new dependencies or new hero animations.
- Reuse existing batches and decorator hooks. Preserve deterministic seeds, Node safety, restart behavior and resource disposal. No new shadow-casting lights or per-frame allocations.
- Low keeps terrain silhouette, architectural identity and navigation; trim secondary details first.

## Evidence and completion

Use the detailed acceptance criteria in the spec, not asset counts. Inspect the entire route and both split paths with normal chase framing through the composer. Compare against Shinkai with matching settings. Check all four looks on High and Low at the climb, village and promenade. Always use `mute`.

Run the build and relevant touched tests, then `npm test` once on final code. Preserve simulation and goldens. If simulation changes appear necessary, report the scope issue instead of making them. Validate restart and switching between tracks.

The spec requests one comparable before/after GPU measurement per quality preset, including the climb and village, with a 10% median/p95 regression budget. Reuse an existing trustworthy baseline where possible. Report unsupported or missing measurements honestly.

Save at most three final screenshots: Night climb/gallery, Night village/skyline, Daylight promenade. Inspect them and give each a one-line verdict. Keep detailed evidence in your final report. Add one ROADMAP status line after implementation; update ARCHITECTURE only for an actual module/responsibility change.

Deliver the completed visual corrections and a concise report of changes, tests, screenshot verdicts, performance evidence and remaining failures. Do not stop after an asset checklist or claim parity because automated checks pass.
