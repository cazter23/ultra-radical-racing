# Roadmap

Status: ⬜ not started, 🟨 in progress, ✅ done, ❌ retired. Keep this file short: **one short line per milestone or active step** (what's done, and what's next). Detailed phase history through 2026-12-31 is in git: `git show f1acfe2:docs/ROADMAP.md` (pre-2026-12-07 in `git show def4f71:docs/ROADMAP.md`).

## ✅ Completed Milestones

- **Car Meet realistic pavement & 3D apron hardware (Lane 2)** — Upgraded tarmac/puddle shaders with mipmapped 3–5 mm stone aggregate, shared 3-zone moisture + Schlick Fresnel + wet-only rain ripples, bitumen tar seams and linear thermoplastic lines (`meetRain.ts`), plus 3D trench drains, storm grates, perimeter curbs and twin precast wheel stops at +0 draw calls (`meetVenue.ts`). Next up is visual polish check on live GPU.

- **Idle Power-Saver (Lane 2)** — Unfocused/AFK menus throttle or enter low-power standby and solo races auto-pause without driving input, with selectable timing presets (`Off · 1 min · 3 min · 5 min · 10 min`) in Settings. Next up is real-device power verification.

- **Online Battle (Lane 2)** — Illustrated room entry, live four-car meet, race setup and rematches are in place. Next up is connection reliability.

- **Settings artwork (Lane 2)** — 30 reactive arcade illustrations and updated control diagrams across five tabs. Additional vehicle portraits are optional.

- **In-game Developer Console (Lane 2):** Stylized drop-down Override Deck (`` ` ``, `?dev` only) across menus and live races with keyboard/menu isolation, lazy `F2`/`gui` tuning panel, scene/spatial/garage/config commands, autocomplete, and session history.
- **Car Meet crew identities** — Six crew wordmarks, three outdoor stands and three workshop fronts share the existing sign atlas. The workshop, night shop, ramen cart and waterfront skyline are in place. Rotating lineups remain optional.

- **Loading posters** — Eight distinct SVG camera compositions across four lighting presets. Next up is a device check of portrait crops.

- **Core engine & Rapier physics (Phases 0–2):** 120 Hz fixed-step `Game` + event bus, Rapier dynamic car bodies with arcade grip/drift/nitro ([0009](decisions/0009-rapier-car-bodies.md)), f64 `GroundIndex` + 3D elevation/air rules ([0011](decisions/0011-elevation-and-ground-contact.md), [0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)), and bit-exact flat-route parity gate.
- **8 playable 3D circuits (Phases 3, 7–13):** `c1-shinkai-bay`..`c8-kazan-steelworks` with multi-edge `NetworkRoute`s ([0010](decisions/0010-city-track-format.md)), legal splits, jumps, tunnels, bespoke road/barrier/portal themes, biome ground continuity, GPU-instanced foliage, race-clock transit/activity rigs, and localized landmark audio.
- **Roadside identity (C1–C8)** — Built circuit-specific roadside passes across all 8 circuits (C2 autumn ridge, C7 festival/canal streets, C1 planted waterfront, C6 exposed expressway, C3 freight courts, C8 furnace-to-quarry transition, C4 dam crest/canyon works, C5 station frontage).
- **Road surfaces (C1–C8)** — Distinct circuit pavement relief, aggregate grain, route-aware corner/braking wear, and C6 wheel-polish alignment across all 8 tracks; iGPU `< 2%` frame-timing check remains under Playtest & hardware QA.
- **15-car roster & Bay 07 Garage (Phase 6):** 15 procedural cars across Street/Tuner/Super (`ROSTER_DEFS` + `CAR_MODEL_META`), 2-stage Bay 07 Browse/Workshop customization (Paint/Wheels/Body/Tune), `urr.garage.v4` persistence + backup, and cash/risk/payout economy.
- **Competitive AI & racing structure (Phase 5):** 20 named rivals across 6 crews with 5 driving personalities, Easy/Normal/Hard pace presets, bounded catch-up ([0015](decisions/0015-bounded-rival-catchup.md)) + race-local DDA, lap intervals, wrong-way detection, and full driving/camera FX.
- **Audio:** 12-track time-of-day OST playlists, recorded petrol engine loops with per-car `RaceStage` shaping, procedural race SFX, Bay 07 foley, and shell/pause/results UI SFX.
- **Game shell & multiplayer (Phases 6, 8):** Midnight Car Meet showroom, Circuit Select atlas/prints, Race Setup live-lighting preview, 5-tab Settings, 2–4p shared-keyboard/gamepad splitscreen, and host-authoritative Multi-PC online rooms via Cloudflare Workers/Durable Objects relay.
- **Extensibility, modularity & performance (Phase 14):** Lazy circuit art plugins, `ModeSimPlugin`/`ModeUiPlugin` vertical slice + fast in-world restart, declarative `ScreenOptions` + `configGuard` lifecycle hardening, 240 m spatial chunking + single-resolve post-FX, zero static import cycles, and split `unit`/`sim-fast`/`slow` test suites.
- **UI & Car Meet craft pass (Lane 2):** Unified UI colour tokens onto the electric-blue/hot-pink/warm-ivory/deep-navy palette with Signal Yellow launch CTAs (`shellBase.css`–`results.css`); upgraded Settings to a full-bleed Bay 07 Works Console with reactive per-tab SVG instruments (`settingsInstruments.ts`) and Keyboard/Gamepad/4P Splitscreen schematics (`controlsSchematics.ts`); upgraded all 15 Local Battle car SVGs onto 5 chassis archetypes + Assemble live keyboard zone map (`battlePrint.ts`, `splitSetup.ts`); upgraded 36 Car Meet guests at +0 draw calls (`meetKit.ts`, `meetGuests.ts`).

## ❌ Retired

- **Civilian traffic (old Phase 4 / [0012](decisions/0012-traffic-and-crashes.md)):** Purged to focus on pure player-vs-rival street racing; racer-vs-racer `carHit` and near-miss nitro/bonuses remain.
- **Track Aces & Crew Turf:** Removed (`turf.ts`, `aceDuel.ts`, `aceOnly` locks); all 16 cosmetics are in the standard Garage economy and all 20 rivals remain active.
- **Legacy synth & EV engine voices ([0008](decisions/0008-electric-motor-voice.md)):** Removed `electric`/`synth` oscillators, `evCurves.ts`, and `E`/`engineVoice` toggle; recorded petrol loops (`samples`) are the sole engine voice.

## ⬜ Next / Backlog

- **Competitive AI pace (Lane 3):** Three-tier braking, apex lines, corner-entry drifts and exit boost are in place. Human pace and fairness playtesting is next.
- **New game modes:** 🟨 Time Trial Phases 1–2 (core rolling-start/3-sector sim, calibrated 24-board medals, `urr.garage.v4` persistence/rewards, 20 Hz ghost engine + `urr.ghosts.v1`) are done; Phase 3 hologram ghost & HUD is next (plus future Challenge modes on `ModeSimPlugin` / `ModeUiPlugin`).
- **New content:** Circuit #9+, Car #16+, and optional Career / progression.
- **Playtest & hardware QA:** Live desktop/iGPU frame-timing review across C1–C8 (including `< 2%` road-surface GPU delta on iGPU), real-GPU Car Meet pavement check, physical multi-gamepad splitscreen verification, and real-device audio mix balance.
