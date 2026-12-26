# Phase 1.5 — Terrain and environmental continuity

## Assignment

Implement the visual work on **Sakuragi Old Town & Canal (C7), Kurogane Ridge (C2) and Kazan Steelworks & Quarry (C8)**. Read AGENTS.md and the first implementation section of [the art direction brief](CIRCUIT_ART_DIRECTION.md). This is a separate Lane 2 task between Phases 1 and 2.

The owner likes the new scenes and can tell the circuits apart. Preserve that work. The remaining problem is conspicuous expanses of generic grey paving, particularly in daylight, between the scenes and beyond the barriers. Make the land continuous from the road edge to the distant scenery. A good open space has a recognizable surface, a believable boundary and a reason to be open. Keep views of the water, mountains, machinery, landmarks and landing zones.

**Deliver three things together** — a reusable way to give exposed ground a local material, real changes in the shape of the land, and deliberate uses for the empty plots. Tinting the plane, adding more scattered props or covering the problem with fog would leave the task unfinished. Every circuit needs all three treatments.

## 1. Find the gaps before building

Use the current working tree, including untracked scene files. Preserve all existing changes. The old images in public/circuits are unsuitable for this audit. Inspect the existing art, reservations, elevations and camera views before choosing exact footprints. The locations below are inspection targets. Confirm the actual gaps in the current build.

- Start in forced daylight. For example, open `?mute&track=c7-sakuragi-canal&look=daylight&gfx=high&seed=7&autopilot` on the dev server. Always include `mute`. Other IDs are `c2-kurogane-ridge` and `c8-kazan-steelworks`. Use docs/CONTROLS.md for available review hooks.
- Follow every legal edge, both sides, in roughly 100 m intervals. Inspect viewpoints from the chase camera first, especially outside bends, insides of hairpins, split islands, ramps, jump approaches, bridge exits and gaps between buildings. Use an elevated view to trace where a patch starts and ends. Avoid shipping changes to the camera or a debug viewer.
- Keep a short working list of the conspicuous patches by edge, side of travel, approximate distance along edge, visible surface, intended use and protected view. Distinguish the global floor from raised sidewalk strips, authored concrete slabs, terrain seams and distant empty land. Verify which mesh is responsible before changing it. A temporary local diagnostic material on the floor can help. Remove diagnostics before handoff.
- Prioritize broad patches visible for several seconds, then the visible seams immediately beyond the road, then small details. Check the same approaches again after building. If live inspection is unavailable, use route samples, plan footprints and terrain bounds to identify candidates, proceed with the work and label the unverified views.

## 2. Build the shared foundation

### Ground material and transitions

In `src/render/environment.ts`, inspect `groundTexture()`, `floorGeometry()` and the ground mesh creation. The 6 km plane at y = −0.15 repeats urban paving every 24 m. Its triangulation preserves waterfront and ground cutouts. There is separate pavement in `networkCity.ts` generated from `cityPlan.ts`, plus slabs and water in individual kits.

- Keep the existing floor footprint, UV behavior for unaffected tracks, holes and shadow reception. Opt in only these three circuits via the existing route and decorator lookup. Keep fixtures, showroom and the five other tracks unchanged. Use the original floor as a safety net with a local base surface suited to each circuit. Where paving belongs under an urban block or machinery, author the paved area explicitly.
- Suggested approach — select a deterministic procedural base texture per circuit at build time. Use world-space variation at two scales, broad uneven patches across tens of metres and finer aggregate, soil, moss or joints at car scale. Carry the look into adjacent terrain. Reuse existing material and shader helpers where useful. Avoid a huge unique texture, a dense grid over 6 km, conspicuous square repetition and a separate material per plot.
- Define district surfaces with irregular bounded polygons, verge ribbons or compact masks. Use different edge treatments for hard and soft boundaries. Stone paving should end in edging, a step or drain. Dirt should feather into gravel or grass. Use shoulder wear, foundation darkening, shadows under spans and subtle variation where land meets structures. Keep material scale consistent across neighbouring meshes. Never conceal an incorrect elevation with polygon offset.
- Test a representative daylight section of each circuit early. The three base surfaces should already look distinct before adding props. Shared helpers should be usable by later circuits without prebuilding their assets.

### Shape the land and protect clearances

- Concentrate geometry in the first 50–100 m beside the course and any farther land visible from elevated decks. Work outward from actual road edges, retaining walls, foundations and waterlines. Use `edgeFrame` from `cityPlanning.ts` and local section extents. Shape banks with toes, crowns and irregular contours. Join them to existing terrain with shared boundary heights or hidden skirts. Keep foundations level and support objects at the sampled finished height.
- Preserve the visible barrier at the collision boundary. Check complete triangles and object extents against neighbouring roads, junctions, blocked arms, tunnel mouths, stacked branches, rail/tram motion, piers and the airborne car and chase camera. Avoid physical-looking obstacles on the driveable surface. Leave guidance and landing sightlines clear.
- A depressed mesh below the uncut floor will be hidden. Form relief above the base where appropriate, reuse existing cutouts, or clip the affected **visual** floor locally. Do not modify route definitions. Exclude water, canal basins, sunken lanes and pit openings from all new surface layers, including protruding triangles whose vertices happen to be outside the opening. Join shores and exposed sides deliberately.
- Under viaducts, inspect the actual vertical gap. Use ground-level drainage, ballast, low planting or service paving where clear. Keep the underside of the deck and supports visible. If data is incomplete, author this area manually. A 2D empty-space check cannot certify vertical clearance.

### Use the remaining plots deliberately

- Audit `src/render/districtPasses/sceneryLots.ts` first. `SceneryLots` already has 2 m cells, footprint blocking, triangle blocking and road samples. It marks road projections conservatively regardless of height. Its fixed bounds and inputs matter. A free cell does not account for every custom mesh, animated path, view corridor or water surface. Likewise a reserved plot may still need a better ground material.
- Reuse or extend existing placement logic for small residual gaps. Include actual footprints from the kit, city plan and new terrain, preserve authored exclusions and reserve new plots before dressing them. Avoid a second general-purpose city generator. Keep placement deterministic with a local seed independent of race RNG. Fit a whole cluster and its access path before accepting it. Reject unsuitable placements instead of shrinking every object to fit.
- As a guide, use narrow slivers for drainage and edge wear, 3–8 m pockets for planted banks or utility strips, 8–20 m plots for gardens or service bays, and larger plots for authored groups linked to nearby land uses. Big openings visible from multiple approaches deserve an individually composed scene. Preserve deliberate negative space. Avoid repeated rectangular islands and rows of unrelated objects.

## 3. Finish the three circuits

For each row below, inspect all named sections and close the visible gaps. Adapt the footprint to current geometry. Preserve existing good scenes and explain any substantive substitutions. The acceptance column describes what should be visible at speed.

### C7 · A town of connected gardens, lanes and canal banks

Use spring grass, warm earth and garden gravel beyond developed plots. Give built-up areas worn stone, narrow cobbled lanes and plaster-walled yards. Inspect `sakuragiKit.ts` and `districtPasses/sakuragi{Streets,Canal,District,Scenes,Plan}.ts`. Check both the street and town batches. The canal has its own water mesh in addition to the route's ground cutouts.

| Sections | Build or extend | Acceptance |
|---|---|---|
| `s0TramAve`, `s1OldTownEast` | Set blossom trees in raised, irregular planted beds with exposed roots and petals at the edges. Ground the tram line with appropriate paving or ballast. Connect homes behind the shops by narrow stone paths, low garden walls and staggered garden plots. | No broad slab between tram, trees and frontages. The tram remains unobstructed. |
| `s1MarketApproach`, `marketArcade`, `canalEmbankment` | Give stalls a believable stone apron, drains and delivery alleys. Develop a canal-side park with step-down paths, lawn, willow groups and seating. Join the path to mooring steps and waterline masonry. | The sunny branch looks consciously open. The market has a visible back side from the opposite bank. |
| `s3WarehouseIn`, `s3WarehouseLink` | Complete the existing courtyard walls with gravel interiors, planted corners, small sheds and gates leading to lanes. Extend the pagoda's existing hill where visible into a wooded temple precinct with landings, stone stairs and a secondary roof. | The warehouse block and temple meet their surroundings without bare rectangular margins. |
| `canalUnderpass`, `canalOverpass`, `s5DrawbridgeJump` | Finish cutting lips, bridge abutments and the land behind the waterfront houses. Put rear gardens and connected alleys in the overhead view. Keep the basin, waterbus path and reveal open. | Looking down shows a town and canal, with no floor across the cutting or water. |
| `s6DepotHairpin`, `s6PreJ8`, `s6CanalReturn` | Compose the hairpin interior as a depot service garden or yard with paving transitions, tracks that terminate credibly, a fence and a landscaped edge. Continue the bank toward the start. | The last turn feels as finished as Blossom Avenue. |

### C2 · A road cut into an existing coastal mountain

Use mossy soil, leaf litter, grey rock and loose gravel. Confine paving to deliberate developed plots. Inspect `kuroganeKit.ts` and `districtPasses/kurogane{Terrain,Ridge,Coast,Headland,Village,Paddock,Scenes}.ts`. Account for terrain emitted separately from the earlier scene and building passes.

| Sections | Build or extend | Acceptance |
|---|---|---|
| `s0Causeway`, `s1ViaductClimb`, `s2CliffGallery` | Join the shore to sloping land with weathered rock shelves. Continue forested banks beneath exposed viaducts and around supports. Anchor cedar trunks in soil, with near ferns, root flares and boulder clusters, middle forest masses and a far tree line. | The forest rises from terrain, with water visible through selected openings. |
| `s3aRidgeClimb`, `ridgeUpper`, `ridgeLower`, `s3bSplitExit` | Give the overlook a finite gravel shoulder, drain and retaining edge. Shape the split interior into a ridge, exposed above and damp below. Route a shallow drainage run toward a culvert where grades permit. Protect railway and meet views. | Both branches read as different sides of the same landform. |
| `s4aSwitchback1`, `s4bChute`, `s4cSwitchback2` | Prioritize actual relief inside bends. Build connected forested slopes and rock cuts. Terrace village homes onto level pads with short stairs, winding access paths and retaining walls. | A downhill view shows depth and supported homes. Keep the bridge hidden until its intended reveal. |
| `s5BridgeJump`, `s5bCoastalTurn`, `s6Promenade` | Anchor the abutments into the headland, transition to broken rock, beach pockets and a finished marina edge. Give the promenade a distinct paved limit. | Keep low cloud, open sea and ferries intact. No broad land sheet visible through gaps even in daylight. |

### C8 · A functioning industrial site around a deep excavation

Use compacted charcoal earth with rusty mineral variation, basalt gravel and dusty haul tracks. Restrict stained concrete to actual working aprons. Inspect `kazanKit.ts` and `districtPasses/kazan{Terrain,District,Scenes,Structures}.ts`. The existing district uses terrain triangles to block lots. Preserve the quarry cutout, negative elevations, existing slag and water.

| Sections | Build or extend | Acceptance |
|---|---|---|
| `s0FoundryStraight`, `s1QuarryClimb` | Give the mill defined hardstanding, service trenches, stained foundations and a rail or pipe storage yard with loading access. Transition to aggregate beyond the apron. | The hall sits within a working facility, with coherent ground even outside the orange light. |
| `s2aCrusherHairpin`, `s2bViaductClimb` | Stage uneven ore and dark aggregate stockpiles in retaining bays below conveyors. Link crusher and stockyard with dusty access tracks and tyre wear. Under spans use ballast, pier footings and shadow. | Stockpiles have volume and a plausible loading route. Piers reach finished ground. |
| `conveyorJump`, `slagTunnel` | Build cooled slag margins with dark crust and muted heat seams around existing hot surfaces. Finish the tunnel mantle down to the portal edges and give the split island a material purpose. | Hot channels stay exposed. No terrain intrudes into the bore or airborne view. |
| `s4QuarryPlunge`, `s5PitHairpin`, `s6PitExitReturn` | Tie the excavator and truck to a loading pad. Continue haul tracks along benches with dust, wheel ruts, rockfall toes and spoil heaps. Carry service infrastructure back toward the foundry. Keep access routes visually separate from racing lanes. | From above, the open pit reads as stepped, worked land. Preserve the broad excavation and machine silhouettes. |

## 4. Engineering limits and review

- Render-only changes. Leave track definitions, road geometry, colliders, simulation, handling, camera, HUD, race rules, audio, menus and other circuits alone. Preserve Phase 1 lighting, weather and motion. No new dependencies expected. Keep Node-safe planning separate from browser materials. Keep circuit assets lazy and helpers small.
- Use existing city batches, spatial chunks, instancing, surface shaders and the composer. Allocate at build time. Dispose new resources through existing teardown. Avoid a draw call per lot, dense transparent grass, all-world tessellation or scanning occupancy every frame. Keep landforms, surface boundaries and major masses on low graphics. Thin small dressing only.
- Add focused tests appropriate to the implementation. Exercise actual cutout exclusion, valid finite terrain and indices, representative clearances or heights, stable seeded placement, low-detail coverage and fallback behavior for an unaffected route. Use existing kit tests and `test/environmentFoundation.test.ts` where applicable. A count of new objects cannot prove coverage.
- Run touched tests while working, then `npm test` once at the end per Lane 2. No parity, goldens or performance measurements for this visual-only task. Follow AGENTS.md for docs and diff review. No commit or push.
- Revisit the gap list in forced daylight, including both branches of both Sakuragi forks. Check default atmosphere, low graphics, elevated sightlines, restart, switching among the three and one unaffected circuit. Look for seams, floating props, buried scenery, clipping, repetitive tiling, shader errors, accidental routes and blocked reveals. Use at most three screenshots total, ideally one daylight trouble spot per circuit. Inspect each and give a one-line verdict. Use live views for other checks.
- Report the worst gap fixed per circuit with edge, side and approximate position, the ground and relief changes, remaining visible issues, shared files, test outcomes and anything unverified. Distinguish a code-based inference from an observed result. Leave a reviewable diff.
