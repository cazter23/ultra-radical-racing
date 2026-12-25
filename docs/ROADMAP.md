# Roadmap

Each phase should end with something you can drive and judge. Status: ⬜ not started, 🟨 in progress, ✅ done. Keep this file short: **one line per step** (what's done, and what's next). Measurements, screenshots and long explanations go in the task's summary or commit message, not here. The detailed history up to 2026-12-07 is in git: `git show def4f71:docs/ROADMAP.md`.

✅ Track identity overhaul (Phases 1–5): 8 bespoke road/wet-reflection/kerb themes, per-edge surface inlays & bridge expansion joints, circuit road-paint dialects (ETC bands, optical slowdown bars, hazard hatches, jump chevrons), luminous cat's-eyes, split-gore crash attenuators, 8 border themes with per-edge mid-lap switching, 8 start/finish portals, themed street lamps, gantry palettes, viaduct materials, and native jump/chevron/barricade/kerbside props across C1–C8. Next, live desktop playtest review across all 8 circuits.

✅ All-circuit visual polish pass adds shared triplanar PBR surface & terrain shaders, lit tiled tunnel vaults, multi-font storefront/portal typography, 6 Akiba shopfront styles, varied building massing, distant horizon rings, upgraded C4 conifers / C7 drawbridge towers / C8 haul truck & mills, plus crowds and parked cars across C4/C6/C7/C8. Next, review GPU frame timings on integrated graphics across all 8 circuits.

✅ C6 marina, C7 merchant streets and C8 ore transfer line add close roadside detail. Next, review the full laps on lower-end GPUs.

✅ C6–C8 add bay development, old-town canal streets and a working quarry. Next, review the new environments at race speed on lower-end GPUs.

✅ C3 adds port service yards and varied cargo. C5 adds six facade families and four-sided skyline windows. Next, check night lighting at race speed.

✅ C3–C5 fill open plots with freight terminals, slope forests and metro blocks, with both branches checked for scenery gaps. Next, review at race speed on lower-end GPUs.

✅ C3–C5 background & midground detail pass adds Minato interchange tank/RTG staging yards, offshore breakwaters/vessels and customs crowds, Arashi canyon boulders, denser alpine groves, outer ridges and hydro transmission pylons, plus Yotsuba Civic Plaza park/fountains, mid-rise urban infill, 360° golden-hour skyline ring and concourse/plaza crowds. Next, apply the parallel detail pass to C6–C8.

✅ C1–C8 have individual circuit panoramas, revised race posters and 32 fresh in-game images. Next, review the artwork on handheld displays.

✅ C3–C5 scenery pass adds Minato freight yards, Arashi canyon and bore lighting, and Yotsuba transit architecture with 26 individually branded market shops. Next, review the alternate routes at race pace.

✅ Distinct arcade and radio posters, garage model lettering, lobby driver passes and circuit newspaper results. Next, create headlines with new circuit prints.

✅ Menu performance pass: paused 3D showroom behind opaque 2D screens, eliminated Time-of-Day/Home shader compile stalls, throttled puddle & garage reflectors, simplified parked display car wheels & light count, hydrated Circuit Select tickets lazily, and removed wasted CSS blur / `<foreignObject>` repaints. Next, verify live feel on high-DPI and integrated GPUs.

✅ Courses 3–5 UI & print parity: 4-look screen-printed loading posters (`coursePrints.ts`), clean car-free/HUD-free landscape `.webp` shots, C3–C5 loading wordmark & C5 Circuit Select title/tips/headlines fixes. Next, human cold-lap playtest across all five circuits.

✅ Garage catalogue, relay lobby, illustrated settings, pause timing and results prints. Next, verify a full online room with live peers.

✅ Home cover navigation and illustrated Local / Online Battle posters. Next, carry the print treatment into the garage.

✅ Solo and local circuit selectors share custom landscape prints, lettering and route previews. Next, add a print when each new course lands.

✅ Local Battle adds seat assignment, illustrated independent car picks, Ready and a shared circuit/rules screen. Next, verify with physical controllers.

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
- ✅ Expanded rival roster & driving personalities (`src/game/rivals.ts`, `src/ai/personality.ts`): 20 named rivals across 6 crews (+ independents) with custom-built class cars, 5 authored driving styles wired into `AIDriver`, fresh grid selection up to 7 rivals, and pre-race style tags. Next: circuit home turf/Track Aces and on-track/meta rival hooks.

## ✅ Phase 6: Game shell ([EXTENSIBILITY.md](EXTENSIBILITY.md))
- ✅ G1–G4: track registry and `RaceSetup`, per-car stats ([0013](decisions/0013-per-car-stats.md)), disposable `Game`, and procedural models/customization.
- ✅ G6 and circuit extensibility: Profile v2 migrates Garage saves and tracks reward unlocks and personal bests; city passes and race defaults are ready for the next authored circuit.
- ✅ Race reset and teardown cleanup: deterministic rerolls, teleport-safe state, FX gating and shared world construction. Next: verify the finish-to-restart transition in a playtest.
- ✅ G7: Title/Menu, track/car/setup flow, Garage, Settings, pause, results, loading posters and Shinkai Summer identity.
- ✅ Six-car, three-class roster with class-matched rivals, Garage navigation and car-select ratings; Garage 2.0 adds Paint/Wheels/Body/Tune categories, loadout parts and performance tiers.
- ✅ Fifteen-car roster expansion (5 per class: Street, Tuner, Super) adds 9 procedural models (`streetShapes.ts`, `tunerShapes.ts`, `superShapes.ts`), distinct engine voices, marque crests, 3/4 Local Battle prints, vinyl glyphs, and compact 5-card Garage trays (5 distinct rivals per class). Next: human feel pass and custom paint/body-kit gallery review across all 9 new cars.
- ✅ Garage 2-stage flow & UX polish: separated Car Bay (`browse` with compact spec panel, build summary, class counts, comparison ghost bars, live telemetry & `Customize & Tune` CTA) from Bay 07 Workshop (`customize` full-height mod panel with hidden car tray, `← Change Car` / `Esc` step-back, 4-step Tune tier strips, mini color/glow swatches, context-aware Vinyl Color hint, per-item Work Order `×` revert, honest pending-discard CTA, and `[L]` lighting shortcut). Next: human playtest with keyboard and gamepad.
- ✅ Cash economy: starting balance, race purses, style bonuses, risk multipliers, and car/part/tune purchases.
- ✅ In-race HUD ("Shinkai Street Spec"): swept segmented SVG tach/speedo/nitro cluster, borderless floating minimap with car-colored rivals, kinetic rank/callouts, and a top-right live lap timing tower for player and rivals.
- ✅ Settings redesign (Phases 1–3): tabbed Settings screen (`Graphics`, `Audio`, `Camera & HUD`, `Controls`, `Gameplay`) with Q/E + LB/RB tab switching, fullscreen, speed units (`KM/H`/`MPH`), HUD layout, FPS counter, reduced motion, Quick Race defaults, save export/import/reset, gamepad layout presets, and click-to-rebind keyboard controls.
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
- ✅ Car models, paints & liveries: per-axle tight wheel arches, spline-smoothed bodies, translucent cockpit glass with interior/roll-cage, burnt-titanium exhausts, 6 forged rims with two-tone lips & slotted rotors, tyre sidewall rings/lettering, 4 body kits, 24 paints with finish/flop/accent overrides, and 1024 px anti-aliased mixed-finish liveries.
- ✅ Shinkai C1 atlas and race entry use current location photos, route data, time-of-day prints and the actual starting grid. Next up is original branding for the next course.
- ✅ Shinkai readability pass & Course Two (`c2-kurogane-ridge`) spec: per-junction honest signage with steel-truss/corrugated gantry backs, T-wall directional LED chevrons, `150 m / 75 m` braking boards, competitive-timed `Shuto Express`, and `docs/tracks/city-circuit-2/CONCEPT.md` locked; next is dual-branch legal splits + Course Two greybox.
- ✅ Recorded race audio, six engine profiles, positional traffic, workshop ambience and mix controls. Next up is listening feedback on real devices.
- ✅ Full 12-track OST (`shinkai-menu[-2,-3].mp3`, `shinkai-night-1..3.mp3`, `shinkai-dusk-1..3.mp3`, `shinkai-day-1..3.mp3`) wired as 3-track shuffled playlists per mode/time-of-day with Bay 07 / Bay Tunnel lowpass, `N` track skip, and Settings music volume control. Next up is listening balance feedback on real devices.
- ✅ Procedural in-race gameplay SFX (`raceSfx.ts`): jump takeoff/landing, lap/final-lap chimes, wrong-way radar pulse, layered countdown/go/finish stabs, nitro-full ping, and car-reset whoosh. Next up is Garage and Results UI SFX.
- ✅ Bay 07 Garage & customization SFX (`garageSfx.ts`): CC0 recorded workshop foley (`public/audio/garage/`), reused car/engine recordings, and FM-glass room chimes. Next up is Menu/Pause/Results SFX.
- ✅ Cinematic nitro audio adds a bass hit, speed-sensitive turbine, mix ducking and pressure release. Next up is listening feedback across cars.
- ✅ Shell UI, Pause & Post-Race Results SFX (`uiSfx.ts`): FM-glass menu navigation, pitch-stepped options, Bay 07 transitions, Pause/Resume cues, and podium/payout/record stings on a shell-lifetime `AudioContext`. Next up is live playtest mix balance across all SFX passes.

## 🟨 Phase 8: Course Two — Kurogane Ridge & Viaduct
- ✅ C2 Milestone 1: dual-branch legal splits engine (`legalSplits[]`), `c2-kurogane-ridge` greybox (`2.85 km`), planner (`plan-course-2.mjs`), and greybox telemetry/sightline gate. Next: Milestone 2 `kurogane-ridge` art pass (`kuroganeKit.ts`) and 1080p loading poster.
- ✅ C2 Milestone 2: `kuroganeKit.ts` & `kuroganeMotion.ts` art pass (terraced retaining walls, S2 cliff colonnade, S3 split divider & gantry, S5 cable-stayed span, 95 m Observatory Spire, coastal bay/ferries, Ridge Express, wind turbines), `kurogane-ridge.webp` 1080p poster, C2 UI wordmark, and High/Low/Night/Daylight/Dusk visual sign-off. Next: human cold-lap playtest.
- ✅ C2 District Passes K0–K7 (`DISTRICTS.md`): zoning/height caps (`kuroganePlan.ts`), S0 Midnight Paddock & grandstand, S1 basalt escarpment & substation, S2 Touge PA & gallery fans/lighting wave, S3 Interchange Station & split core, S4 terraced village & drift rubber, S5–S6 Observatory plaza/sweep, Strait Marina/yachts & promenade hotels, full C2 Atlas (`atlas.ts`) + 3 location photos. Next: cold-lap review.
- ✅ C2 Visual Parity Correction ([VISUAL-PARITY.md](tracks/city-circuit-2/VISUAL-PARITY.md)): continuous sculpted volcanic terrain (`kuroganeTerrain.ts`), composed inner-bay downtown skyline with bespoke hero towers, 32-tile Kurogane canvas atlas (`kuroganeArt.ts`) + procedural architectural shaders, detailed S4 village shopfronts/workshops/striped awnings/rafters, curved-corner S6 coastal hotels/cafés, S0 crew-branded paddock/timing tower, bespoke Track Select photography (`public/circuits/kurogane-*.webp`) and multi-look loading screen illustration (`kuroganePrint.ts`). Next: human cold-lap visual review.
- ✅ Pure racing refactor: purged civilian traffic (`src/traffic/`, `two-way`, UI/economy/audio/AI traffic paths) and removed `legacy` from the playable registry (kept test-only for handling/parity); next is Kurogane Ridge Milestone 2 art pass.
- ✅ Local & Multi-PC Multiplayer ([MULTIPLAYER_SPEC.md](MULTIPLAYER_SPEC.md)): generalized multi-player simulation (`world.players[]`), 2–4p shared-keyboard/gamepad splitscreen with single-pass viewports, and host-authoritative Multi-PC room-code netcode + port-443 relay (`relay/`, `scripts/mp-relay.mjs`, GitHub Pages `./` build).
- ✅ School room hosting: one-address Cloudflare game/relay deployment, WebSocket connectivity checks, bounded retries, guest correction and stale-control fixes; next is authenticated deployment and playtesting on actual school PCs.
- ✅ SP & MP menu polish (Passes 1–3): in-place online lobby updates, `?room=` invite links & host rematch, SP Results → Garage shortcut, splitscreen draft persistence & live active-player showroom/pad badges, compact MP track SVG previews, guest time-of-day sync, Stock Equal vs Garage Builds car rules, and Settings splitscreen control reference; next is live multi-PC/splitscreen playtest feedback.
- Kurogane finishing pass: stronger climb rock relief and lower retaining toe, wrapped village facades/open balcony rails, local material grain and restrained wet-road sheen; next is owner driving feedback.
- ✅ C1/C2 polish Part A ([C1-C2-POLISH-SPEC.md](tracks/C1-C2-POLISH-SPEC.md)): opaque-backed directional chevrons, no Shinkai gantry copy on Kurogane, feathered lighthouse beam, lit `J2_REJOIN` truss arch and one-way Shinkai lane paint; A6 skyline trim skipped (too little to gain). Next: Part B (Lane 3 AI and route polish).
- ✅ C1/C2 polish Part B ([C1-C2-POLISH-SPEC.md](tracks/C1-C2-POLISH-SPEC.md)): car-aware competitive AI cornering (`B1`, 0 wall hits across all 6 stock ROSTER cars on easy/normal/hard), bounded hairpin handbrake drift pulses (`B2`, deterministic `S4a`/`S4c` slides with 0 walls and 0 rival contacts), barricaded Shinkai `J2-E` roadworks + `<<<` chevrons (`B3-1`), and tuned Kurogane `s5BridgeJump` `+7.5%` launch ramp (`B4`, ~1.10 s unboosted air with >= 95 m boosted braking runout). Next: human cold-lap sign-off.
- ✅ Pre-race menus Pass 1: open center 3D showroom viewport on Solo Options & MP screens, responsive 2-column grid with anchored primary CTA and focus help bar, inline Risk badges & podium/duration payout breakdown, paint swatches, compact 3–4P splitscreen grid, and redesigned Online Guest layout; next is Pass 2 (Risk presets & MP Match/Rules grouping).

## ✅ Phase 9: Course Three — Minato Freight & Interchange
- ✅ C3 Milestone 1: `c3-minato-interchange` greybox (`2.94 km`, 3-tier `0 / +9 / +18 m` vertical stack with `7.91 m` headroom, 8 sharp corners `50.0% L / 50.0% R`, asymmetric `portFlyover`/`portRailYard` legal split, S5 Container Quay jump + 75 m proxy Port Control Tower), planner (`plan-course-3.mjs` + `plan.svg`), and telemetry/sightline gate. Next: Milestone 2 `minato-interchange` daylight harbour art pass.
- ✅ C3 Milestone 2: `minatoKit.ts`, `minatoMotion.ts`, and `districtPasses/minato*.ts` daylight harbour art pass (3-tier concrete interchange girders/T-piers, Customs bays, S3 split portal & parallel rail siding/loco, sunlit container yards, S4 drydock hull frames, moored 210 m cargo ship, 5 quay gantry cranes + sliding trolleys, barge slip + tugboat under S5 jump, 75 m Port Control Tower + radar dish, backed chevrons & braking boards), C3 Atlas/wordmark + 4 `.webp` posters, 4-look/Low visual & GPU sign-off. Next: human cold-lap playtest.

## ✅ Phase 9: Course Four — Arashi Dam & Canyon
- ✅ C4 Milestone 1: `c4-arashi-dam` greybox (`2.72 km`, `0 -> +24.0 m`, 9 corners `51.7% L / 48.3% R`, opposing S2/S6 drift hairpins, `damTunnelWest`/`damTunnelEast` twin tunnel split, S5 spillway jump + proxy 68 m Relay Mast), planner (`plan-course-4.mjs` + `plan.svg`), and telemetry/sightline gate. Next: Milestone 2 `arashi-dam` dusk dam & canyon art pass (`arashiKit.ts`, `arashiMotion.ts`, `A0`–`A6`).
- ✅ C4 Milestone 2: `arashiKit.ts`, `arashiMotion.ts`, and `districtPasses/arashi*.ts` dusk dam & canyon art pass (curved +24 m Concrete Arch Dam with 4 spillway bays & UV-scrolling foam ribbons, crest intake towers + beacons, S0 Powerhouse Turbine Hall & gateway, S1 Gorge Suspension Footbridge + dusk aerial cable-car, twin `damTunnelWest` sodium rock bore + `tunnelLighting` sweep & fans vs open-arch `damTunnelEast`, 68 m Relay Mast & substation, rock-bolt retaining walls, S2/S6 drift rubber, backed chevrons & braking boards), C4 Atlas/wordmark + 4 `.webp` shots, 4-look/Low visual & GPU sign-off. Next: human cold-lap playtest.
- ✅ SP Track Selector & Local Splitscreen redesign: scalable left vertical circuit index with tag filters, hover preview, and fallback blueprint maps (`atlas.ts`); stylized Local Splitscreen setup with circuit poster/print cards, segmented match controls, shared garage builds, and visual P1–P4 splitscreen bays (`splitSetup.ts`). Next: extend custom `wordmark`/poster art to additional circuits.

## ✅ Phase 10: Course Five — Yotsuba Metro Circuit
- ✅ C5 Milestone 1: `NetworkRoute.projectWithBranches()` airborne tier-1 deck preference + `test/legalSplits.test.ts` §5.4 verification, `c5-yotsuba-metro` greybox (`2.22 km`, `-6.00 -> +7.97 m`, 10 balanced corners `50.0% L / 50.0% R`, `28.7%` narrow, 3D-stacked `trenchLower`/`arcadeUpper` split with `8.82 m` headroom, S4 viaduct jump + proxy 62 m Clock Tower, `groundCutouts`), planner (`plan-course-5.mjs` + `plan.svg`), telemetry & `goldenHour` sightline gate. Next: Milestone 2 `yotsuba-metro` golden-hour art pass (`yotsubaKit.ts`, `yotsubaMotion.ts`, `Y0`–`Y6`).
- ✅ C5 Milestone 2: `yotsubaKit.ts`, `yotsubaMotion.ts`, and `districtPasses/yotsuba*.ts` golden-hour metro art pass (S0 vaulted Glass Concourse + swaying banners + departure tickers, S1 sunlit market storefronts & canopies, S2 sunken dual-track rail trench/catenary + opposing commuter trains beneath `arcadeUpper` glass sky-deck & J1 split portal, S3 Central Station + S3/S5 drift rubber, Golden Skybridge, 62 m Clock Tower, plaza tree planters, backed chevrons & braking boards), C5 Atlas/wordmark/panorama + 4 `.webp` shots, 4-look/Low visual & GPU sign-off (`753k` tris, `356` calls, `4.02 ms` med on RTX 3060 vs C4 `5.20 ms`). Next: human cold-lap playtest.

## ✅ Phase 11: Course Six — Tatsumi Wangan Loop
- ✅ C6 Milestone 1: `c6-tatsumi-wangan` greybox (`3.15 km`, `-7.00 -> +14.02 m`, `min R = 52 m`, 6 balanced corners `49.0% L / 51.0% R`, `0.0%` wide-apron share, `298.5 m` curved immersed bay tube + `groundCutouts`, S2 Bay-Island Hop `0.86–0.98 s` air, late-lap `wanganFinalSplit` `tollExpress`/`paBypass` at `75.2%` lap), planner (`plan-course-6.mjs` + `plan.svg`), telemetry & parity gate. Next: Milestone 2 `tatsumi-wangan` golden-hour art pass.
- ✅ C6 Milestone 2: `tatsumiKit.ts`, `tatsumiMotion.ts`, and `districtPasses/tatsumi*.ts` golden-hour bay expressway art pass (S0 Tatsumi Start Portal & East Tokyo Bay seawall/water, S1/S2 Twin-Pylon Cable-Stayed Bay Gate, Bay LNG Spheres & Twin Refinery Truss Gate, S3 Immersed Tube concrete cutting walls & Vent Towers, S5 J1/J2 split portals + ETC Toll Canopy/scrolling chevrons + Tatsumi PA car-meet deck/rotating beacon, gliding bay hydrofoil & barge, braking boards & backed chevrons), `tatsumiPrint.ts` 4-look SVG + C6 Atlas/wordmark/panorama + 4 `.webp` shots, 4-look/Low visual & GPU sign-off. Next: human cold-lap playtest.

## ✅ Phase 12: Course Seven — Sakuragi Old Town & Canal
- ✅ C7 Milestone 1: `c7-sakuragi-canal` greybox (`2.58 km`, `-4.50 -> +9.00 m`, 9 sharp corners `50.0% L / 50.0% R`, `21.1%` wide `<= 28%`, 8 barricaded `blockedArms` across `J1`/`J2`/`J5`/`J8`, dual `legalSplits` `marketSplit` + 3D braided `canalSplit` with `11.33 m` headroom, S5 Drawbridge hop `1.02–1.11 s` air over S6 sunken quay `7.10 m` headroom, `groundCutouts`), planner (`plan-course-7.mjs` + `plan.svg`), and telemetry/parity gate (`selectable: false` until M2 UI wiring). Next: Milestone 2 daylight `neoTokyo` art pass (`sakuragiKit.ts`, `sakuragiMotion.ts`, `districtPasses/sakuragi*.ts`, `sakuragiPrint.ts`).
- ✅ C7 Milestone 2: `sakuragiKit.ts`, `sakuragiMotion.ts`, `districtPasses/sakuragi*.ts`, and `sakuragiPrint.ts` daylight old-town & canal art pass (S0 Tram Avenue catenary + parallel West streetcar track & vintage streetcar + Start Arch + sunlit shopfronts, S1 Old-Town shophouses, S2 `J3_MARKET_SPLIT` portal + Covered-Awning Market Arcade & swaying banners vs open Canal Embankment seawall, S3 Red-Brick Warehouses, S4 `J6_CANAL_SPLIT` portal + granite sunken cutting vs painted sage-teal steel Warren-truss bridge, S5 Twin Bascule Drawbridge Towers + turquoise Main Canal waterbus, S6 bespoke Red-Brick Tram Depot & Clock Archway, backed chevrons & braking boards), C7 Atlas/wordmark/panorama + 4 `.webp` posters (`selectable: true`), 4-look/Low visual & GPU sign-off (`350` calls, `788k` tris, `3.22 ms` med / `4.85 ms` p95 on RTX 3060). Next: human cold-lap playtest.

## ✅ Phase 13: Course Eight — Kazan Steelworks & Quarry
- ✅ C8 Milestone 1: `c8-kazan-steelworks` greybox (`2.84 km`, `-8.00 -> +20.00 m` `28 m` vertical range with `groundCutouts`, `19.2%` wide share, 8 sharp corners `50.0% L / 50.0% R`, opposing S2/S5 `R = 28 m` drift hairpins, asymmetric `furnaceSplit` `conveyorJump` vs `slagTunnel` with `0.21 s` solo delta & `1.17 s` air, `19.0 m` S2b/S0 headroom, `0` walls/contacts/resets across all 6 cars on 2 seeds), planner (`plan-course-8.mjs` + `plan.svg`), and telemetry gate. Next: Milestone 2 dusk steelworks & quarry art pass (`kazanKit.ts`, `kazanMotion.ts`, `districtPasses/kazan*.ts`, `kazanPrint.ts`, UI/Atlas wiring & visual/GPU QA).
- ✅ C8 Milestone 2: `kazanKit.ts`, `kazanMotion.ts`, and `districtPasses/kazan*.ts` dusk steelworks & quarry art pass (Twin Blast Furnaces & Cooling Stack, S0 Foundry Portal & pipe-bridges, Ore Crusher House, J1 fork gantry, `conveyorJump` Warren trusses over glowing molten Slag Canal, `slagTunnel` refractory bore with warm `tunnelLighting` & ceiling fans, sculpted `-8.0 m` terraced basalt open-pit quarry & sump floodlight tower, East Harbour Ore Pier/cranes, S2a/S5 drift rubber, animated conveyor buckets/beacons/fans/steam vents, backed chevrons & braking boards), `kazanPrint.ts` + C8 Atlas/wordmark/panorama + 4 `.webp` shots, 4-look/Low visual & GPU sign-off (`703k` tris, `343` calls, `3.63 ms` med on RTX 3060). Next: human cold-lap playtest.

## Phase 14: Track Aces & Crew Turf
- ✅ Track Aces M1 (Lane 2): Node-safe game/turf.ts (8 circuit turfs, Aces, duel rules, provisional per-class benchmarks, spoils) + meta/turf.ts (3-pip Turf Rep, crowns, VEX 3 / KURO 7 gates, rival W-L, spoil unlocks), GarageState v3 migration, ceOnly spoils in ccess.ts (liveries/glow:blue dropped from starter parts; owned saves keep them), selectRivals({ trackId }) Home Crew bias, 	est/turf.test.ts. Next: M2 Ace duel simulation and hard Ace AI; nothing calls 
ecordTurfRace yet (M3 wires results).
- ✅ Track Aces M2 (Lane 3): `RaceSetup.aceDuel` + `buildAceDuelSetup` (class match, per-slot tune parity, Stage 1/2/3 minimums), Node-safe `systems/aceDuel.ts` (gap / line-finish tiebreak / clean-line / express, resets on restart + dispose), `AI.ace` profile (one notch up, near-zero mistakes, standing assist, KURO no catch-up; Aces lap 0.3-2 s faster than grid rivals on all 8 circuits), `?ace` dev flag; `test/aceDuel.test.ts`; flat parity IDENTICAL. Next: M3 circuit select, VS card, HUD and results loop (wires `recordAceDuel`).
- ✅ Extensibility architecture upgrade (Lane 2 w/ sim): declarative tunnel/horizon metadata, two-layer `CircuitPlanPlugin` + lazy-split `CircuitArtPlugin` (`index-*.js` -39.5%), consolidated `CIRCUIT_UI_META` / `CarDef` / `CAR_MODEL_META`, first-class `ModeSimPlugin` + `ModeUiPlugin` + unified `Game.buildFrameSystems`, `configGuard`, stepped `v1→v3` garage migrations, `NET_PROTOCOL_VERSION`, modular `setup.ts`/`shell.css`, and `test/extensibilityContracts.test.ts`. Next: Track Aces M3 UI loop and future Time Trial / Challenges modes.
- ✅ Zero-visual-change performance pass (Lane 2): 240 m spatial chunking (`spatialChunk.ts`) for camera & 180 m shadow culling, sky dome Early-Z (`renderOrder = 100` + `xyww`), single-resolve post-FX (`DeferredBloomPass` + fused MotionBlur/GradeOutput + non-MSAA `writeBuffer`), one-sided car wheels + sub-texel car `noShadowCast` + race-only `iridescence` & static material sharing, hinted road wear projection, scanline waterfront rasterizer, and LRU `NetworkCityPlan` cache (`test/spatialChunk.test.ts`). Next: live GPU profiling (`scripts/gpu-profile.mjs`) on desktop/iGPU hardware and optional follow-up shader/HUD pass.
- ✅ Environment Overhaul Phase 1 (Lane 2, `docs/ENVIRONMENT_OVERHAUL_SPEC.md`): anti-slop foundation adds 140+ curated district brands (`brandRoster.ts`), orientation-aware multi-tenant `storefrontKit.ts` & `districtBuildings.ts` (zero 4-sided lobby cloning, back-alley walls, 10 massing archetypes), upgraded `streetFacades.ts`, reusable biome `roadsideKit.ts`, zero-leak non-Shinkai junction sign defaults (fixes C7 `AKIBA` leak), `scripts/scenery-audit.mjs`, upgraded `test/sceneryCoverage.ts`, and `test/environmentFoundation.test.ts`. Next: Phase 2 (C4 Arashi Dam & C8 Kazan Steelworks overhaul).
- ✅ Environment Overhaul Phase 2 (Lane 2): C4 Arashi Dam (`30%→2%` bare, 20+ hydro tiles, avalanche half-gallery, spillway monitoring/penstock overhead, 15 parked cars, 50 spectators) and C8 Kazan Steelworks (`19%→3%` bare, 22+ foundry/quarry tiles, floodlit `-8 m` quarry sump staging, hot-blast pipe viaducts, 15 parked cars, 44 spectators) pass strict audit & kit tests. Next: Phase 3 (C3 Minato Freight & Interchange overhaul).
- ✅ Environment Overhaul Phase 3 (Lane 2): C3 Minato Freight & Interchange (`26%→1%` bare, both `59%→90%`, 14 new port facade/signage tiles in `2048×2048` atlas, acoustic walls & overhead gantries on `portFlyover`/`s2bHelicalClimb`, rail-yard pipe/freight corridor, coastal windbreak pines, 20 parked cars, 73 spectators) passes strict audit & kit tests. Next: Phase 4 (C6 Tatsumi Wangan & C7 Sakuragi Old Town overhaul).
- ✅ Environment Overhaul Phase 4 (Lane 2): C6 Tatsumi Wangan (`87%→92%` both, 3 multi-tenant coastal sub-districts via `storefrontKit.ts`, Shuto viaduct gantries/acoustic walls, 20-car Tatsumi PA meet, 58 spectators, `3072 px` split atlases) and C7 Sakuragi Old Town (`96%→99%` both, orientation-aware heritage machiya + multi-tenant `sakuragi-town` split fixing `4608→3328 px` WebGL cap, vaulted glass-and-iron Shotengai arcade, 14 cars, 74 spectators, 0 Akiba sign leaks) pass strict audit & kit tests. Next: Phase 5 (C5 Yotsuba Metro, C2 Kurogane Ridge & C1 Shinkai Bay finishing pass).
- ✅ Environment Overhaul Phase 5 (Lane 2, spec complete): C5 Yotsuba Metro (`4352→4096 px` split `yotsuba-blocks`, orientation-aware blocks, 15 cars, 67 spectators), C2 Kurogane Ridge (`24%→9%` bare via S3a avalanche half-gallery & split dressing, 14 cars), and C1 Shinkai Bay (144-word curated Akiba brand roster replacing random syllable gibberish); all 8 playable circuits pass `scripts/scenery-audit.mjs --strict`. Next: live browser visual check at worst-3 spots on desktop GPU.
- ✅ Visual Polish V2 Phases A–D (Lane 2, `docs/VISUAL_POLISH_V2_SPEC.md`): eliminated building flickering (`Game.ts` `near=0.5/far=4500`, `buildingMaterials.ts` `fwidth` anti-aliasing/LOD fades, `buildingKit.ts`/`buildingPrefabs.ts` Z-fighting offsets), unified animated multi-preset `waterShader.ts` across all 5 water meshes, added 6 per-circuit road border profiles (`streetStyle.ts`/`networkCityMesh.ts`) + 5 bespoke tunnel architectures (`infrastructure.ts`/`surfaceShader.ts`/`arashiTunnels.ts`/`kazanStructures.ts`), closed C2 Kurogane Ridge empty stretches (`63%→91%` both, `9%→1%` bare), and reworked C8 Kazan Steelworks & Quarry (`77%→91%+` both, hero bucket-wheel excavators, 5 steelworks silhouettes, stratified iron-ore quarry benches). Next: in-browser visual playtest across all 8 circuits (`?mute`).
