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
- ⬜ Traffic tuning pass (next): two-way crash rate, near-miss nitro fill, AI passing on narrow decks (elevation seed 7 stuck case), then traffic on Shinkai.
- ⬜ T6: civilians use junctions (turn off, give way, rejoin).
- ⬜ Decide whether traffic is on by default after a hand-driven playtest.

## 🟨 Phase 5: Racing structure
- ✅ Handling feel: snappier deliberate drift controls with more tyre bite, 20% stronger descent after the apex, clearer airborne pitch and landing compression; next: human playtest of sharpness and perceived weight.
- ✅ Competitive Shinkai rivals: distance-aware braking, stronger sustained pace, braking-aware attack/defence nitro, gradual pursuit intent and stable squeeze priority; next: human playtest of later-lap pressure and banked-nitro passes.
- ✅ Gameplay fixes 1–2: fully funded nitro steps and refill paused while boosting (live toggle); next: traffic queue recovery and controlled Shinkai encounters.
- ✅ A1–A3, A5: race rules system, race HUD, exact restart and cool-down, checkpoints and wrong-way.
- ✅ A7, A10: AI rivals with character, overtaking, mistakes, nitro; no rival contact on narrow streets.
- ✅ Driving feedback: tyre smoke, skid marks, wall/car-contact sparks, landing dust, drift lean and squat, camera drift swing (visual only, `render/fx/`); next: hand-driven playtest of amounts, traffic cars don't emit yet.
- ✅ FX polish (visual only, `render/fx/`): per-car FX anchors (`carAnchors.ts`, glTF-ready `fx_*` hook), shader exhaust flames, backfire, light trails, heat-cooling bouncing sparks with contact flashes, wall scuffs, race-long slip-driven skid marks with tread; next: radial blur while boosting (skipped), traffic cars still emit nothing.
- ✅ FX speed (visual only, `render/fx/` + `postfx.ts`): screen-edge radial blur with nitro punch/flash and exhaust heat haze (one post pass, off on Low), streaks cut to a top-speed accent, wake debris and wingtip vapour, nitro light on road and car rear plus embers, spark light pulses with wall ricochet and underbody scrapes, slip-width skids, seeded old street marks, start burnouts, drift haze; next: traffic cars still emit nothing, re-measure the blur pass on the Intel UHD 770.
- ⬜ Next ideas: start sequence polish, results screen (overlaps G7).

## 🟨 Phase 6: Game shell ([EXTENSIBILITY.md](EXTENSIBILITY.md))
- ✅ G1 track registry + `RaceSetup`, G2 per-car stats ([0013](decisions/0013-per-car-stats.md)), G3 `Game.dispose()`.
- ✅ G4 done: three procedural car models, paint/loadout slots and dev showroom; next G7 menus.
- ✅ Street lineup tuned with distinct handling and car-select ratings. Next up is car selection in G7.
- ✅ G7 game shell, quick setup, Garage, Settings, pause and results done. Next G6 saves/unlocks, then G5 modes and G8 challenges.
- ✅ G7a Shinkai Summer menu identity, car previews and results done. Next G6 saves/unlocks.
- ✅ G7b–d waterfront menus, circuit loading posters and finish camera done. Next G6 saves/unlocks.
- ✅ G7e custom URR lettering, idle camera cuts, magazine car selection and shutter transitions done. Next G6 saves/unlocks.
- ✅ Main Menu polish: daytime ink contrast, upper/lower-left editorial layout with bottom-right car tag, seamless Title↔Home camera ease and idle attract dimming.
- ✅ Car look pass: crisp skyline reflection map, concave negative-camber tuner wheels, carbon-weave aero trim, and sculpted shells with flush recessed lamps and FMICs.
- ✅ Street culture pass: Garage wheel/livery/underglow tuner slots, Time-of-Day race option, Overlook car-meet lot (crew cars, burnout marks, cones/canopy), and grittier asphalt/barrier wear.
- ✅ Garage 2.0: per-car `localStorage` builds (`meta/garage.ts`), `Paint/Wheels/Body/Tune` category tabs, swappable rear wings/stance/calipers/headlight tints, and `resolveCarStats` performance upgrade tiers with live stat deltas.
- ✅ Cash economy & risk multipliers: race position purses, bus-driven style bonuses (fastest lap, near-misses, drift, clean laps), live Options Payout & Risk preview, and Garage car/part/tune purchasing (`meta/economy.ts`); next: Street Board flyers & multi-class roster.
- ✅ 3-class, 6-car roster: added `Kanjo R` (`Street`), `Strada EVO` (`Tuner`), and `Solstice LM` (`Super`) procedural silhouettes, class-matched AI rivals, and multi-class Garage navigation; next: Street Board flyers.
- ✅ Difficulty & economy rebalance: sharper `Hard` AI pace with difficulty-scaled rival upgrades (`Street`/`Pro`/`Radical` on Hard), `$500` starting cash, steeper car/part pricing, and tuned race purses (`+50%` Hard risk bonus).
- ✅ S1 Shinkai Summer daylight, painted signage and coastal colours done. Next up is building and street detail.
- ✅ K1 district rules and modular Akiba shops are in place. Next up is D1’s Akiba landmarks and crossings.
- ✅ D1 Akiba shopping canyon, commuter rail gateway, arcade bridge and individually named storefronts across 12 business types done. Next up is D2.
- ✅ D2 Shinkai Boulevard and Civic Plaza now host a street meet with a scaffold crowd, catalogue cars, murals and a varied downtown skyline.
- ✅ D2c extends downtown across the skyline with setback towers, curved façades and distinct crowns. Next up is D3.
- ✅ D3 adds Kuroshio Docks, Pier 7 and the Waterfront Promenade. D4 covers the station quarter, skyway rooftops and tunnel portal.
- � D4 completes the district passes with the station quarter, Shuto rooftops and Bay Tunnel portals. Next is a full-lap visual review.
- ✅ D4b opens the Shuto Skyway corridor with authored low/mid-rise height bands, rooftop kit and a low-kerb glazed boulevard crossing; next: full-lap visual review.

- ✅ Bounded Shinkai rival catch-up with live controls and braking/reset safeguards ([0015](decisions/0015-bounded-rival-catchup.md)); next: human A/B testing of pressure and pack compression.

- ✅ In-race Shinkai/default-car DDA learns clean sector pace with bounded shared assistance; next: human A/B testing of adaptation and close racing.

- ✅ Stronger Shinkai baseline (82), DDA corner planning up to 85, and airborne-rival avoidance; next: human testing against 40–41 s driving.

- ✅ Lane 2 daylight look pass: player-following, texel-snapped High sun shadows, restrained neon/blue fill and procedural asphalt patches/wear; next: driving A/B on the daytime street.
- ✅ Selectable Easy/Normal/Hard planning pace, competitive unassisted Normal rivals, lighter catch-up and recalibrated DDA; next: human fairness testing against 40–41 s laps.
- ✅ Shinkai 2045 adds three crew liveries, tuning garages, moving transit, digital signs, drones and reactive car details. Next is a human driving review of district readability.
- ✅ Shinkai 2045 Phase II F1 adds a race-synchronised gantry, crew compounds and wraparound grid displays. Next is F2, the six stock car silhouettes and lighting.
- ✅ Shinkai 2045 F2–F3 refreshes all six stock cars and adds fitted crew graphics with five grid numbers. Next is F4, district media displays.
- ✅ Shinkai 2045 F7 and F4 add six district landmarks and complete the eight major displays. F5 elevated transit is next.
- ✅ Shinkai 2045 F6 and F8 add three crew headquarters, drift-corner rubber, street technology, Shuto Skyway fittings and Bay Tunnel engineering with shader-driven fans and travel-direction light sequencing. Next is F5/F9 integration and F10.
- ✅ Shinkai 2045 F5 and F9 add three elevated rail lines (Naru Central Express with synchronised doors/signals, Akiba Commuter viaduct, Shuto AORA Airport Express), upgraded 4-drone silhouettes/routes, downtown flags/cameras and separated harbour motion (High full, Low simplified transit). Next is F10 speed and lighting.
- ✅ Shinkai 2045 F10 completes the speed, lighting and finishing pass (spatial brake heat, progressive tail lamps, model boost accents, smooth Bay Tunnel bodywork sweep, High heat haze, Skyway rhythm/delineators). Next is F11 profiling.
