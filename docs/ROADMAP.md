# Roadmap

Each phase should end with something you can drive and judge. Status: ⬜ not started, 🟨 in progress, ✅ done. Keep this file short: **one line per step** (what's done, and what's next). Measurements, screenshots and long explanations go in the task's summary or commit message, not here. The detailed history up to 2026-12-07 is in git: `git show def4f71:docs/ROADMAP.md`.

## ✅ Phase 0: Prototype
Loop track, arcade car with drift and nitro, 5 AI, chase camera, bloom, headless tests and agent docs.

## ✅ Prep: architecture for parallel work
`Game` with ordered systems, typed event bus, one config file per area.

## ✅ Phase 1: Speed-feel quick wins
Camera effects, wind streaks, procedural and recorded engine audio, F-key A/B. **Audio is a placeholder**, parked until the owner revives it.

## ✅ Phase 2: Rapier port
Cars are Rapier bodies with arcade handling on top ([0009](decisions/0009-rapier-car-bodies.md)); feel unchanged.

## ✅ Phase 3: City track
- ✅ Track format: road network with a closed race route ([0010](decisions/0010-city-track-format.md)); B2 route interface, B3 `?track=test`, A8 shared `SampledRoute`.
- ✅ Elevation ([0011](decisions/0011-elevation-and-ground-contact.md)): E1 parity gate + goldens, E2 ground probes, E3 ground following and air, E4 3D `NetworkRoute` + `?track=elevation`, E5 slope and air rules, E6 presentation.
- ✅ Daytime look: U1/U2 street look, building kit and city resource pack.
- ✅ C1a: junctions + validator (C1a-1), route overlay on O (C1a-2), street style on 3D routes (C1a-3), 3D city placer (C1a-4), Shinkai Bay art kit M1–M8 placed from route data (C1a-5).
- ✅ C1b: **Shinkai Bay** (`?track=c1-shinkai-bay`), 2.65 km, J1–J6, strict shortcut, skyway, Harbour Jump; AI laps it in about 52 s.
- ✅ Performance: iGPU post-fx fix and `?gfx=low|high` presets; Intel UHD 770 at 1080p runs High at about 15 ms, Low at about 9 ms.
- ⬜ Polish (vibe-time): revisit the speed lines now that the city is in; Expo Dome sightline from the Harbour Jump; a beige diagonal slab near the elevation bridge to check; watch the C1b checkpoint-on-road rule if a lap stops counting after running wide at a junction.

## 🟨 Phase 4: Traffic and crashes ([0012](decisions/0012-traffic-and-crashes.md))
- ✅ T0–T3: pooled civilians on flat routes, wrecks and racer yaw kick, AI avoidance and near-miss nitro. `?traffic` turns it on (off by default).
- ✅ T4: two-way traffic (`?track=two-way`), head-on CCD.
- ✅ T5: traffic on 3D routes (elevation, junction): follows the race route, stays on its own level, slows over crests.
- ✅ Traffic on Shinkai: forward lanes chain round the loop, rivals pass stopped civilians and wrecks, a pushed-off car recovers its checkpoint, the midtownBranch held lap shows WRONG WAY, 0-chain crash fixed. Next: traffic laps run 60–86 s (clean ~42 s), tune density and AI passing in Akiba.
- ⬜ Traffic tuning pass (next): two-way crash rate, near-miss nitro fill, AI passing on narrow decks (elevation seed 7 stuck case), then traffic on Shinkai.
- ⬜ T6: civilians use junctions (turn off, give way, rejoin).
- ⬜ Decide whether traffic is on by default after a hand-driven playtest.

## 🟨 Phase 5: Racing structure and rival behavior
- ✅ Handling pass: sharper deliberate drift, firmer descent, airborne pitch and landing compression; human feel review remains.
- ✅ Competitive Shinkai rivals: distance-aware braking, sustained pace, tactical nitro, pursuit intent and stable squeeze priority; pressure and pack-compression A/B remains.
- ✅ Nitro fixes: full funding per fixed step and refill paused during boost; traffic queue recovery and controlled encounters remain playtest items.
- ✅ A1–A3, A5, A7, A10: race rules/HUD, restart and cool-down, checkpoints, wrong-way warning, rival character, overtaking, mistakes and nitro.
- ✅ Driving feedback and FX: smoke, skids, sparks, landing dust, suspension/camera response, exhaust, debris, vapour, road lighting and screen-edge blur; traffic-car effects remain absent.
- ✅ Bounded rival catch-up ([0015](decisions/0015-bounded-rival-catchup.md)), race-local DDA, stronger Shinkai pace and airborne-rival avoidance.
- ✅ Easy/Normal/Hard competitive pace presets, lighter catch-up and recalibrated DDA; human fairness testing against 40–41 s laps remains.

## ✅ Phase 6: Game shell ([EXTENSIBILITY.md](EXTENSIBILITY.md))
- ✅ G1–G4: track registry and `RaceSetup`, per-car stats ([0013](decisions/0013-per-car-stats.md)), disposable `Game`, and procedural models/customization.
- ✅ G6 and circuit extensibility: Profile v2 migrates Garage saves and tracks reward unlocks and personal bests; city passes and race defaults are ready for the next authored circuit.
- ✅ Race reset and teardown cleanup: deterministic rerolls, teleport-safe state, FX gating and shared world construction. Next: verify the finish-to-restart transition in a playtest.
- ✅ G7: Title/Menu, track/car/setup flow, Garage, Settings, pause, results, loading posters and Shinkai Summer identity.
- ✅ Six-car, three-class roster with class-matched rivals, Garage navigation and car-select ratings; Garage 2.0 adds Paint/Wheels/Body/Tune categories, loadout parts and performance tiers.
- ✅ Cash economy: starting balance, race purses, style bonuses, risk multipliers, and car/part/tune purchases.
- ✅ In-race HUD ("Shinkai Street Spec"): swept segmented SVG tach/speedo/nitro cluster, borderless floating minimap with car-colored rivals, kinetic rank/callouts, and a top-right live lap timing tower for player and rivals.
- ⬜ G5 modes/time trial and G8 challenges remain future progression work.

## 🟨 Phase 7: Shinkai 2045 city and district pass
- ✅ S1: Shinkai Summer daylight, painted signage and coastal colours.
- ✅ K1: district rules and modular Akiba shops.
- ✅ D1: Akiba shopping canyon, commuter rail gateway, arcade bridge and named storefronts across 12 business types.
- ✅ D2/D2c: Shinkai Boulevard and Civic Plaza street meet, scaffold crowd, catalogue cars, murals, skyline towers and sculpted crowns.
- ✅ D3: Kuroshio Docks, Pier 7 and Waterfront Promenade.
- ✅ D4/D4b: station quarter, Shuto rooftops, Bay Tunnel portals and Skyway corridor with authored height bands and glazed boulevard crossing.
- ✅ Daylight look pass: player-following texel-snapped High sun shadows, restrained neon/blue fill and procedural asphalt wear.
- ✅ Shinkai 2045: three crew liveries, tuning garages, moving transit, digital signs, drones, reactive car details and race-synchronised grid displays.
- ✅ F2–F4/F7: six refreshed car silhouettes and crew graphics, six district landmarks and eight major media displays.
- ✅ F5/F9: three elevated rail lines, upgraded drone routes, downtown flags/cameras and simplified Low transit.
- ✅ F6/F8: crew headquarters, drift-corner rubber, street technology, Skyway fittings and animated Bay Tunnel engineering.
- ✅ F10: spatial brake heat, progressive tail lamps, model boost accents, Bay Tunnel bodywork sweep, High heat haze and Skyway delineators.
- ⬜ Next: F11 profiling and a human full-lap review of district readability and visual quality.

✅ Race HUD: panel-less floating type, round rev/speed gauge with a nitro arc, round minimap, fading standings strips; crew standings and matching results. Next, tune readability from player feedback.

## ✅ Aesthetic Pass: NFS Heat × 2F2F × 2045 Futurism
- ✅ Pass 1 (atmosphere & wet night asphalt): teal night default, neon reflection envMap, wet puddle/streak asphalt shader, warm sodium lamps, grounded Palm City daylight, rebalanced time-of-day risk bonus.
- ✅ Pass 2 (cars & tuner culture): wide chassis neon underglow + side tubes, projected night headlight cones, crimson night taillight trails, night rim sheen, crew rival underglow, 4 new paints/underglows and 256 px dual-zone side-flank tuner liveries.
- ✅ Pass 3 (city materials & Akiba night): de-pastelled district/tower palettes and downtown atlas, nocturnal office/storefront lighting, neon-bordered Akiba signage, coastal palms, darker sidewalks, and warm sodium start-festival tent lighting.
- ✅ Pass 4 (showroom, Car Meet & panel-less menus): sleek chrome/cyan SVG logos, dedicated Midnight Underground Car Meet venue (`carMeetStage.ts`) with neon speed-shop bays, overpass, crowd & key/rim lighting, dark-neon floating Garage bay with Night/Day studio toggle, panel-less Title/Home, smoked-glass Options with live Time-of-Day 3D preview, and cohesive Pause/Results.
- ✅ Midnight Meet: Shinkai PA, three workshop bays, crew gatherings, wet reflections and continuous menu camera drift. Next up is player feedback on framing and readability.
- ✅ Bay 07 Garage now has a furnished after-hours workshop, raised project car, live setup displays and a wet expressway apron. Next up is player feedback on lighting and framing.
- ✅ Menu/Garage optimization: removed nested CSS blur, gated static shadow maps/sky dome/Garage `Reflector` updates, switched `carTransition` blits to on-demand, lazy-built Bay 07 with compact sign atlas & lighter floor textures.
- ✅ Recorded race audio, six engine profiles, positional traffic, workshop ambience and mix controls. Next up is listening feedback on real devices.
- ✅ Cinematic nitro audio adds a bass hit, speed-sensitive turbine, mix ducking and pressure release. Next up is listening feedback across cars.
