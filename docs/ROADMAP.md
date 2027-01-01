# Roadmap

Status: ⬜ not started, 🟨 in progress, ✅ done, ❌ retired. Keep this file short: **one short line per milestone or active step** (what's done, and what's next). Detailed phase history through 2026-12-31 is in git: `git show f1acfe2:docs/ROADMAP.md` (pre-2026-12-07 in `git show def4f71:docs/ROADMAP.md`).

## ✅ Completed Milestones

- **In-game Developer Console (Lane 2):** Stylized drop-down Override Deck (`` ` ``) across menus and live races with keyboard/menu isolation, lazy `F2`/`gui` tuning panel, scene/spatial/garage/config commands, autocomplete, and session history.
- **Car Meet crew identities** — Six crew wordmarks, three outdoor stands and three workshop fronts share the existing sign atlas. The workshop, night shop, ramen cart and waterfront skyline are in place. Rotating lineups remain optional.

- **Loading posters** — Eight distinct SVG camera compositions across four lighting presets. Next up is a device check of portrait crops.

- **Core engine & Rapier physics (Phases 0–2):** 120 Hz fixed-step `Game` + event bus, Rapier dynamic car bodies with arcade grip/drift/nitro ([0009](decisions/0009-rapier-car-bodies.md)), f64 `GroundIndex` + 3D elevation/air rules ([0011](decisions/0011-elevation-and-ground-contact.md), [0014](decisions/0014-airborne-checkpoints-and-air-nitro.md)), and bit-exact flat-route parity gate.
- **8 playable 3D circuits (Phases 3, 7–13):** `c1-shinkai-bay`..`c8-kazan-steelworks` with multi-edge `NetworkRoute`s ([0010](decisions/0010-city-track-format.md)), legal splits, jumps, tunnels, bespoke road/barrier/portal themes, biome ground continuity, GPU-instanced foliage, race-clock transit/activity rigs, and localized landmark audio.
- **15-car roster & Bay 07 Garage (Phase 6):** 15 procedural cars across Street/Tuner/Super (`ROSTER_DEFS` + `CAR_MODEL_META`), 2-stage Bay 07 Browse/Workshop customization (Paint/Wheels/Body/Tune), `urr.garage.v3` persistence + backup, and cash/risk/payout economy.
- **Competitive AI & racing structure (Phase 5):** 20 named rivals across 6 crews with 5 driving personalities, Easy/Normal/Hard pace presets, bounded catch-up ([0015](decisions/0015-bounded-rival-catchup.md)) + race-local DDA, lap intervals, wrong-way detection, and full driving/camera FX.
- **Audio:** 12-track time-of-day OST playlists, recorded petrol engine loops with per-car `RaceStage` shaping, procedural race SFX, Bay 07 foley, and shell/pause/results UI SFX.
- **Game shell & multiplayer (Phases 6, 8):** Midnight Car Meet showroom, Circuit Select atlas/prints, Race Setup live-lighting preview, 5-tab Settings, 2–4p shared-keyboard/gamepad splitscreen, and host-authoritative Multi-PC online rooms via Cloudflare Workers/Durable Objects relay.
- **Extensibility, modularity & performance (Phase 14):** Lazy circuit art plugins, `ModeSimPlugin`/`ModeUiPlugin` vertical slice + fast in-world restart, declarative `ScreenOptions` + `configGuard` lifecycle hardening, 240 m spatial chunking + single-resolve post-FX, zero static import cycles, and split `unit`/`sim-fast`/`slow` test suites.
- **UI & Car Meet craft pass (Lane 2):** Unified UI colour tokens onto the warm ivory/midnight-navy/signal-orange/yellow/mint/coral palette (`shellBase.css`–`results.css`); upgraded Settings to a full-bleed Bay 07 Works Console with reactive per-tab SVG instruments (`settingsInstruments.ts`) and Keyboard/Gamepad/4P Splitscreen schematics (`controlsSchematics.ts`); upgraded all 15 Local Battle car SVGs onto 5 chassis archetypes + Assemble live keyboard zone map (`battlePrint.ts`, `splitSetup.ts`); upgraded 36 Car Meet guests at +0 draw calls (`meetKit.ts`, `meetGuests.ts`).

## ❌ Retired

- **Civilian traffic (old Phase 4 / [0012](decisions/0012-traffic-and-crashes.md)):** Purged to focus on pure player-vs-rival street racing; racer-vs-racer `carHit` and near-miss nitro/bonuses remain.
- **Track Aces & Crew Turf:** Removed (`turf.ts`, `aceDuel.ts`, `aceOnly` locks); all 16 cosmetics are in the standard Garage economy and all 20 rivals remain active.
- **Legacy synth & EV engine voices ([0008](decisions/0008-electric-motor-voice.md)):** Removed `electric`/`synth` oscillators, `evCurves.ts`, and `E`/`engineVoice` toggle; recorded petrol loops (`samples`) are the sole engine voice.

## ⬜ Next / Backlog

- **[Roadside identity](ROADSIDE_IDENTITY.md)** — Audited C1–C8. C2 has autumn groves and coastal windsocks, C7 has festival lanterns and canal lights, and Pass A adds Shinkai’s planted waterfront and Tatsumi’s exposed expressway. Pass B adds Minato’s working freight courts and Kazan’s furnace-to-quarry transition. Pass C ties Arashi’s crest and canyon works to the dam and carries Yotsuba’s station frontage through both metro routes. Owner review before the final circuit comparison.
- **[Road surfaces](ROAD_SURFACE_OVERHAUL.md)** — Live visual review across C1–C8, 4-look/gfx/splitscreen pilot checks, 3 screenshots and C6 `wheelPolish` 3-lane/2-lane fix are done (`npm run build` + 4 focused suites 19/19 passed); Phase 4 remains open for a conclusive `< 2%` GPU delta (RTX 3060 clock jitter inconclusive; no Intel UHD 770) and a capped `npm test -- --maxWorkers=2` run after the C6 fix.

- **Competitive AI pace (Lane 3):** Three-tier braking, apex lines, corner-entry drifts and exit boost are in place. Human pace and fairness playtesting is next.
- **New game modes:** 🟨 Time Trial Phases 1–2 (core rolling-start/3-sector sim, calibrated 24-board medals, `urr.garage.v4` persistence/rewards, 20 Hz ghost engine + `urr.ghosts.v1`) are done; Phase 3 hologram ghost & HUD is next (plus future Challenge modes on `ModeSimPlugin` / `ModeUiPlugin`).
- **New content:** Circuit #9+, Car #16+, and optional Career / `v4` progression.
- **Playtest & hardware QA:** Live desktop/iGPU frame-timing review across C1–C8, physical multi-gamepad splitscreen verification, and real-device audio mix balance.
