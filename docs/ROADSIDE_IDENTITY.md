# Roadside identity overhaul

## Prompt for the implementation agent

Make each circuit recognizable from a cropped view of the roadside with the HUD, asphalt and skyline hidden. Focus on the first 15 metres beyond the driving surface. A driver should feel the difference between a mountain pass and a shopping street even at speed.

**C2 and C7 are integrated.** Preserve the autumn ridge and festival streets. Start the next assignment in section 5 and work on one pair at a time. Follow AGENTS.md. Leave commits and pushes to the owner.

### 1. Audit before editing

- Use the current project as the baseline and record the revision. The shared barrier renderer now includes circuit-specific railings for C2 and C7. Preserve these and the road surface work.
- Open each assigned circuit with `?mute&autopilot&seed=1234&rivals=0&track=<id>`. Inspect a straight, a bend and a district transition from chase view. Record one specific weak location per track, what already works there and what to remove or replace. Save pilot camera positions for comparison.
- Check existing district passes, barrier overrides and scenery placement before adding assets. Look for repeated wall heights, identical treatment on both sides, bare ground behind rails and scenery hidden by barriers.

### 2. Pilot locations for reference

| Location | Direction |
| --- | --- |
| C2 Kurogane · `s2CliffGallery` | On the uphill side, run a drainage channel along damp retaining stone. Let exposed rock and ferns interrupt the masonry. Keep the drop side open behind galvanized rail. |
| C2 · `s4aSwitchback1` through `s4cSwitchback2` | Tighten the rock cut on entry, then reveal the valley on exit. Place marker poles selectively on exposed bends. Preserve chevrons and views across stacked roads. |
| C2 · `s5bCoastalTurn` | Thin the vegetation and open a long coastal view. Use weathered rail and sparse wind-shaped planting. |
| C7 Sakuragi · `s0TramAve` and `s1OldTownEast` | Bring paving to the shop thresholds. Give the collision line a low stone base with open timber railing. Frame shop entrances with short runs of planters and lanterns. |
| C7 · `s1MarketApproach` | Group awnings, crates and bicycles by storefront. Leave quieter gaps and clear views into the junction. |
| C7 · `s5DrawbridgeJump` and `s6CanalReturn` | Transition from functional bridge hardware to stone coping, waterside posts and garden walls. Reveal the water between clusters. Keep takeoff and landing visible. |

### 3. Connect the scenery

Follow each assigned lap through the remaining sections and every legal branch. Join kerbs to verges, paths or retaining walls without gaps. Finish rail ends, seat posts on slopes and make changes in material coincide with real boundaries such as bridge abutments. Keep every collision boundary visually legible. Remove redundant props before adding more.

### 4. Polish and verify

- Use existing city and harbour batches, seeded build-time placement and race disposal. Keep changes local to the assigned circuits. Other circuits borrow the same barrier themes. Preserve route geometry, colliders, handling, road surfaces and markings.
- Check daylight and night in motion, low and high graphics, and a split view. Inspect junctions, jumps and stacked decks for clipping, shimmer, floating props and false openings. Keep the important silhouettes on low.
- Follow Lane 2 checks. Add focused coverage for placement and isolation, run touched tests, then `npm test` once. Measure final draw calls, triangles and median GPU time against the same baseline views and settings. Target no new draw calls and under 2% GPU overhead. Flag inconclusive measurements.
- Return the pair’s audit findings, up to three inspected screenshots with one-line verdicts, test results and performance deltas. Include one ordinary stretch per circuit where the roadside alone identifies the place. Flag anything still generic.

### 5. Remaining circuits

Use the saved daylight audit views as starting points. Distances below are metres along the named edge. Recheck them in the current game before building. Work in the normal project checkout and keep unrelated edits intact.

**For each pair**, build one ordinary stretch on each circuit first. Compare the two roadside crops in daylight with colour turned down. If the silhouettes still look interchangeable, change the shapes and spacing before adding detail. Extend the winning designs around both laps, run section 4, then stop for owner review. Leave the next pair untouched.

#### Pass A · C1 Shinkai Bay and C6 Tatsumi Wangan

The bay views share pale concrete edges and glass screens. Give Shinkai a human scale and Tatsumi long, uninterrupted lines that emphasize speed.

##### C1 · A waterfront city after rain
Start at `shinkaiBlvd` near 55 m. The storefronts already carry plenty of colour. Bring the life of the pavement closer to the car.

- **Boulevard and station.** Break the concrete frontage into low granite planter seats, clipped greenery and stainless rails. Group umbrellas and bike racks at existing entrances on `stationSouth`. Leave clear stretches between groups.
- **Skyway.** Keep the bridge engineered and sparse. At `skywaySweeper` near 50 m, frame the cranes through clear bays between slim supports. Use existing glass and preserve the crossing below.
- **Pier and return.** Keep black rubber fenders at `pierHairpin` and `dockExit`. Change to a planted promenade at `waterfrontS`, with shallow steps facing the water and occasional fan-shaped shade canopies. Pick out their undersides in cyan at night. Keep the harbour jump landing open.

##### C6 · An exposed bay expressway
Start at `s0BayStraight` near 70 m. The repetitive white wall and city frontage make this stretch easy to confuse with C1.

- **Bay straight and bridge.** Use long silver rails on narrow concrete toes, dark joints and sparse green distance plates. At `s1RainbowViaduct` near 490 m, keep the water side low and let the bridge towers dominate.
- **Tube to island.** Carry a recessed amber service strip through `s3ImmersedTube`. Step the acoustic panels down into `s4IslandSBends`. Cut the glare on the inside of the bend and expose the bay on exit.
- **Final split.** Give `tollExpress` concrete equipment islands and overhead toll hardware. Use a fenced service court and cool vending lights beside `paBypass`. Keep service recesses visibly closed to racing. Let `s6WanganReturn` run quiet for several seconds.

**Review cue** — Shinkai should feel like somewhere you could walk along the water. Tatsumi should feel suspended above it.

#### Pass B · C3 Minato Interchange and C8 Kazan Steelworks

Both have gantries, heavy machinery and hazard paint. Let the player look sideways across Minato’s working port. Use the contrast between enclosure and open sky to define Kazan.

##### C3 · A freight terminal in motion
Start at `s6aTerminalHairpin` near 25 m. The broad apron behind the rail needs a visible purpose.

- **Terminal and customs.** Set wheel stops, trailer legs and painted loading bays behind short stretches of mesh fence. At `s0CustomsStraight` near 80 m, reveal the feet of the existing red crane and break the container rows at working gates. Use blue bay numbers and white floodlights.
- **Split.** Keep `portFlyover` open to the yard below. Run ballast, switch cabinets and striped crossing arms alongside `portRailYard` near 110 m. Angle arms away from the driving line so they never suggest a blocked route.
- **Drydock and quay.** Follow `s4bDrydockChicane` with stepped dock walls and stair landings. Use short black fender runs, thick rope loops and mooring posts at `s5QuayJump`. Leave a clear view of the vessel and landing.

##### C8 · From furnace heat to quarry dust
Start at `s2aCrusherHairpin` near 110 m. The long rail below the conveyor reads like a generic highway. Tie it into the machinery.

- **Crusher and foundry.** Seat the conveyor on braced steel feet with guarded inspection platforms and ochre dust at their bases. At `s0FoundryStraight` near 75 m, connect the existing furnace hall to the edge with grated walks, black pipe saddles and brief orange glimpses through vents.
- **Split.** Frame `conveyorJump` with heavy trusses ending before takeoff. Use insulated pipe elbows and small pools of work light in `slagTunnel`. Reserve the brightest glow for the existing pour.
- **Quarry.** At `s4QuarryPlunge` near 60 m, replace the shiny highway edge with dusty impact blocks and rough rock berms where terrain allows. Drop the enclosure on the pit side to reveal the terraced cut. Keep the hairpin chevrons dominant.

**Review cue** — Minato should read through horizontal bays and gaps between cargo. Kazan should read through steel braces, pipework and abrupt changes in enclosure.

#### Pass C · C4 Arashi Dam and C5 Yotsuba Metro

Both already have strong architecture. Carry its scale down to the kerb. Arashi needs huge, widely spaced structural forms. Yotsuba needs small, closely spaced details built around people.

##### C4 · A monumental hydroelectric dam
Start at `s3DamCrest` near 65 m. The repeating narrow rail gives little indication of the drop beyond it.

- **Crest.** Set deep concrete pier caps at the existing structural joints. Use pale mineral streaks, blue enamel depth markers and recessed maintenance gates. Keep the reservoir side open between piers. On the downstream side, show ladder heads and the tops of the existing inspection balconies.
- **Intake and rim.** At `s2aIntakeHairpin`, let the penstock supports meet the retaining wall. Transition to fractured slate and damp drainage channels on `s2bRimClimb` near 170 m. Keep the palette cool and leave the rock exposed.
- **Tunnels and spillway.** Carry bolted service ledges through `damTunnelWest` and raw cut stone through `damTunnelEast`. End both treatments at the portals. Frame `s5SpillwayJump` with low abutments so the water and landing stay visible.

##### C5 · A city built around the last train
Start at `s4OverpassJump` near 270 m. The station has a strong identity, but the elevated approach loses it.

- **Overpass.** Echo the station canopy with slim enamel uprights, perforated lower panels and a continuous mustard trim. Keep the clock and jump sightline clear. Avoid overhead decoration here.
- **Concourse and shops.** At `s0Concourse` near 75 m, carry tiled paving and tactile strips to the entrances behind the rail. Group ticket gates, map cases and queue rails under existing clocks. At `s3StationHairpin`, open gaps onto recessed stairways with warm light below street level.
- **Split and return.** Give `trenchLower` exposed cable ducts and glimpses of ballast. Use glazed walkway feet and shop shutters on `arcadeUpper`. Repeat the enamel trim in short runs on `s6TwilightReturn`. Keep station graphics visually separate from race arrows.

**Review cue** — A few metres of Arashi should suggest the mass of the dam. The same distance on Yotsuba should suggest where commuters enter the station.

#### Final review

Compare ordinary stretches from all eight circuits under the same light. Pay special attention to C1 versus C5 shopfronts, C2 versus C4 rock cuts and C3 versus C8 industrial fencing. If two crops still look alike, change the foreground structure first. Keep the review within the screenshot allowance by comparing live views.
